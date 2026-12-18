#!/usr/bin/env python3
"""Build, align, sign, and verify the offline ORBITA Android APK.

The script intentionally uses only the Android command-line tools and a Java
runtime; Gradle is not required. Pass --ecj when using a JRE without javac.
"""
from __future__ import annotations

import argparse
import copy
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "android" / "app" / "src" / "main"
VERSION_NAME = "1.0.0"
VERSION_CODE = "1"
MIN_SDK = "23"
TARGET_SDK = "35"


def _display_command(command: list[str]) -> str:
    # Never put keystore passwords in logs, including when a command fails.
    return " ".join("***" if str(part).startswith("pass:") else str(part) for part in command)


def run(command: list[str], **kwargs) -> None:
    print("+", _display_command(command), flush=True)
    try:
        subprocess.run([str(part) for part in command], check=True, **kwargs)
    except subprocess.CalledProcessError as error:
        raise RuntimeError(f"command failed: {_display_command(command)}") from error


def java_command(java: str, jar: str, main_class: str, *args: str) -> list[str]:
    return [java, "-cp", jar, main_class, *args]


def compile_java(java: str, javac: str | None, ecj: str | None,
                 android_jar: str, classes: Path, sources: list[Path]) -> None:
    classes.mkdir(parents=True, exist_ok=True)
    if javac and Path(javac).exists():
        run([javac, "-source", "8", "-target", "8", "-encoding", "UTF-8",
             "-cp", android_jar, "-d", classes, *sources])
        return
    if not ecj:
        raise RuntimeError("No javac found; pass --ecj /path/to/ecj.jar with --java")
    run(java_command(java, ecj, "org.eclipse.jdt.internal.compiler.batch.Main",
                     "-1.8", "-encoding", "UTF-8", "-cp", android_jar,
                     "-d", classes, *map(str, sources)))


def make_classes_jar(classes: Path, destination: Path) -> None:
    with zipfile.ZipFile(destination, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(classes.rglob("*.class")):
            archive.write(path, path.relative_to(classes).as_posix())


def add_dex(base_apk: Path, dex: Path, destination: Path) -> None:
    with zipfile.ZipFile(base_apk) as source, zipfile.ZipFile(destination, "w") as target:
        for info in source.infolist():
            target.writestr(copy.copy(info), source.read(info.filename))
        info = zipfile.ZipInfo("classes.dex", (1980, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_STORED
        info.external_attr = 0o100644 << 16
        target.writestr(info, dex.read_bytes())


def _padding_extra(length: int) -> bytes:
    """Return a legal, inert ZIP extra field of exactly length bytes."""
    if length < 4:
        raise ValueError("ZIP extra fields need at least four bytes")
    return struct.pack("<HH", 0xFFFF, length - 4) + b"\0" * (length - 4)


def align_apk(source_apk: Path, destination: Path) -> None:
    """Align uncompressed entries to 4-byte boundaries before signing.

    Android only requires this for uncompressed resources and native libraries.
    classes.dex is stored too, which makes it cheap to inspect and load.
    """
    with zipfile.ZipFile(source_apk) as source, zipfile.ZipFile(destination, "w") as target:
        for original in source.infolist():
            info = copy.copy(original)
            data = source.read(original.filename)
            if info.filename == "resources.arsc" or info.filename == "classes.dex":
                info.compress_type = zipfile.ZIP_STORED
            # ZipFile uses the UTF-8 name when the UTF-8 flag is set. All current
            # names are ASCII, but this also handles future localized assets.
            name = info.filename.encode("utf-8" if info.flag_bits & 0x800 else "cp437")
            if info.compress_type == zipfile.ZIP_STORED:
                base = target.fp.tell() + 30 + len(name) + len(info.extra or b"")
                padding = (-base) % 4
                if padding and padding < 4:
                    padding += 4
                if padding:
                    info.extra = (info.extra or b"") + _padding_extra(padding)
            target.writestr(info, data)


def signer_command(apksigner: str, java: str, action: str, *args: str) -> list[str]:
    if apksigner.endswith(".jar"):
        return java_command(java, apksigner, "com.android.apksigner.ApkSignerTool", action, *args)
    return [apksigner, action, *args]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--android-jar", required=True)
    parser.add_argument("--aapt2", required=True)
    parser.add_argument("--d8", required=True, help="D8 executable or d8.jar")
    parser.add_argument("--apksigner", required=True, help="apksigner executable or apksigner.jar")
    parser.add_argument("--keystore", required=True)
    parser.add_argument("--keystore-pass", default=os.environ.get("ORBITA_KEYSTORE_PASS"))
    parser.add_argument("--key-pass", default=os.environ.get("ORBITA_KEY_PASS"))
    parser.add_argument("--java", default=os.environ.get("JAVA_HOME", ""))
    parser.add_argument("--javac", default="")
    parser.add_argument("--ecj", default=os.environ.get("ECJ_JAR", ""))
    parser.add_argument("--output", default=str(ROOT / "releases" / f"ORBITA-{VERSION_NAME}.apk"))
    args = parser.parse_args()

    java_home = Path(args.java) if args.java else None
    if java_home and java_home.is_dir():
        java = str(java_home / "bin" / "java")
        if not args.javac:
            candidate = java_home / "bin" / "javac"
            if candidate.exists():
                args.javac = str(candidate)
    else:
        java = args.java or shutil.which("java") or "java"
    if not args.javac:
        args.javac = shutil.which("javac") or ""
    if not args.keystore_pass:
        parser.error("provide --keystore-pass or ORBITA_KEYSTORE_PASS")
    key_pass = args.key_pass or args.keystore_pass
    for name in ("android_jar", "aapt2", "d8", "apksigner", "keystore"):
        value = getattr(args, name)
        if not Path(value).exists():
            parser.error(f"--{name.replace('_', '-')} does not exist: {value}")

    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    idsig = Path(str(output) + ".idsig")
    if idsig.exists():
        idsig.unlink()
    with tempfile.TemporaryDirectory(prefix="orbita-apk-") as temporary:
        work = Path(temporary)
        resources = work / "resources.zip"
        base = work / "base.apk"
        classes = work / "classes"
        classes_jar = work / "classes.jar"
        dex_dir = work / "dex"
        dex_dir.mkdir()
        with_dex = work / "with-dex.apk"
        aligned = work / "aligned.apk"

        run([args.aapt2, "compile", "--dir", APP / "res", "-o", resources])
        run([args.aapt2, "link", "-o", base, "-I", args.android_jar,
             "--manifest", APP / "AndroidManifest.xml", "--java", work / "gen",
             "--min-sdk-version", MIN_SDK, "--target-sdk-version", TARGET_SDK,
             "--version-code", VERSION_CODE, "--version-name", VERSION_NAME,
             "-A", APP / "assets", resources])
        compile_java(java, args.javac, args.ecj, args.android_jar, classes,
                     [APP / "java" / "com" / "orbita" / "game" / "MainActivity.java"])
        make_classes_jar(classes, classes_jar)
        if args.d8.endswith(".jar"):
            d8 = java_command(java, args.d8, "com.android.tools.r8.D8", "--lib", args.android_jar,
                              "--min-api", MIN_SDK, "--output", dex_dir, classes_jar)
        else:
            d8 = [args.d8, "--lib", args.android_jar, "--min-api", MIN_SDK,
                  "--output", dex_dir, classes_jar]
        run(d8)
        add_dex(base, dex_dir / "classes.dex", with_dex)
        align_apk(with_dex, aligned)
        run(signer_command(args.apksigner, java, "sign", "--ks", args.keystore,
                           "--ks-pass", f"pass:{args.keystore_pass}",
                           "--key-pass", f"pass:{key_pass}", "--out", output,
                           "--v4-signing-enabled", "false", aligned))
        run(signer_command(args.apksigner, java, "verify", "--verbose", output))
        run([args.aapt2, "dump", "badging", output])
    print(f"\nSigned APK: {output} ({output.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (RuntimeError, subprocess.CalledProcessError) as error:
        print(f"Build failed: {error}", file=sys.stderr)
        raise SystemExit(1)
