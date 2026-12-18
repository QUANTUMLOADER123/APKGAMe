#!/usr/bin/env python3
"""
VoidRift APK build pipeline.

Steps:
  1. apktool builds the APK from apk/project  (smali -> classes.dex, res -> resources.arsc)
  2. pure-Python zipalign (4-byte alignment of stored entries, standard extra-field padding)
  3. keytool generates the release keystore (once)
  4. apksigner signs with APK Signature Schemes v1+v2+v3
  5. apksigner verifies the result

Requires: JAVA_HOME pointing to a JDK/JRE with keytool (e.g. pip install jdk4py),
and the tool jars (apktool.jar, apksigner.jar) in apk/tools/.
"""
import os, sys, struct, subprocess, zipfile, shutil, random, string

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TOOLS = os.path.join(HERE, "tools")
PROJECT = os.path.join(HERE, "project")
DIST = os.path.join(HERE, "dist")
KEYSTORE = os.path.join(HERE, "keystore", "voidrift.jks")
KS_PASS = "voidrift"
ALIAS = "voidrift"

JAVA_HOME = os.environ.get("JAVA_HOME", "/usr/local/lib/python3.11/dist-packages/jdk4py/java-runtime")
JAVA = os.path.join(JAVA_HOME, "bin", "java")
KEYTOOL = os.path.join(JAVA_HOME, "bin", "keytool")
APKTOOL = os.path.join(TOOLS, "apktool.jar")
APKSIGNER = os.path.join(TOOLS, "apksigner.jar")


def run(cmd, **kw):
    print("+", " ".join(cmd))
    r = subprocess.run(cmd, **kw)
    if r.returncode != 0:
        sys.exit(f"command failed: {cmd[0]}")
    return r


def zipalign(src, dst, align=4):
    """Align uncompressed entry data offsets to `align` bytes by padding extra fields."""
    zin = zipfile.ZipFile(src, "r")
    infos = zin.infolist()
    raw = open(src, "rb")
    out = bytearray()
    records = []  # (info, fn, extra_written, header_off, data_off)
    for info in infos:
        # raw compressed bytes (do NOT decompress — headers keep original sizes)
        raw.seek(info.header_offset)
        hdr = raw.read(30)
        _, _, _, _, _, _, _, _, _, fnl, exl = struct.unpack("<IHHHHHIIIHH", hdr)
        raw.seek(info.header_offset + 30 + fnl + exl)
        data = raw.read(info.compress_size)
        fn = info.filename.encode("utf-8")
        extra0 = info.extra or b""
        extra = extra0
        header_off = len(out)
        if info.compress_type == zipfile.ZIP_STORED:
            base = header_off + 30 + len(fn) + len(extra0)
            pad = (align - (base % align)) % align
            extra = extra0 + b"\x00" * pad
        flags = info.flag_bits & ~0x08
        y, mo, d, h, mi, s = info.date_time
        dos_date = ((max(1980, y) - 1980) << 9) | (mo << 5) | d
        dos_time = (h << 11) | (mi << 5) | (s // 2)
        out += struct.pack("<IHHHHHIIIHH", 0x04034b50, info.create_version, flags,
                           info.compress_type, dos_time, dos_date,
                           info.CRC, info.compress_size, info.file_size,
                           len(fn), len(extra))
        out += fn + extra
        data_off = len(out)
        out += data
        records.append((info, fn, extra, header_off, data_off))
    raw.close()

    cd_start = len(out)
    for info, fn, extra, header_off, data_off in records:
        y, mo, d, h, mi, s = info.date_time
        dos_date = ((max(1980, y) - 1980) << 9) | (mo << 5) | d
        dos_time = (h << 11) | (mi << 5) | (s // 2)
        ver_made = ((info.create_system or 0) << 8) | (info.create_version or 20)
        out += struct.pack("<IHHHHHHIIIHHHHHII", 0x02014b50, ver_made,
                           info.create_version or 20, info.flag_bits & ~0x08, info.compress_type,
                           dos_time, dos_date,
                           info.CRC, info.compress_size, info.file_size,
                           len(fn), len(extra), 0, 0, 0, info.external_attr, header_off)
        out += fn + extra
    cd_size = len(out) - cd_start
    out += struct.pack("<IHHHHIIH", 0x06054b50, 0, 0, len(records), len(records),
                       cd_size, cd_start, 0)
    zin.close()
    with open(dst, "wb") as f:
        f.write(out)
    # verify alignment + content integrity
    z = zipfile.ZipFile(dst)
    zs = zipfile.ZipFile(src)
    for zi in z.infolist():
        if z.read(zi.filename) != zs.read(zi.filename):
            raise SystemExit(f"content mismatch for {zi.filename}")
        if zi.compress_type == zipfile.ZIP_STORED:
            with open(dst, "rb") as f:
                f.seek(zi.header_offset)
                hdr = f.read(30)
                sig, _, _, _, _, _, _, _, _, fnl, exl = struct.unpack("<IHHHHHIIIHH", hdr)
                assert sig == 0x04034b50
                off = zi.header_offset + 30 + fnl + exl
                if off % align != 0:
                    raise SystemExit(f"align failed for {zi.filename}: {off}")
    z.close(); zs.close()
    print(f"zipalign ok ({len(records)} entries, align={align})")


def ensure_keystore():
    os.makedirs(os.path.dirname(KEYSTORE), exist_ok=True)
    if os.path.exists(KEYSTORE):
        print("keystore exists")
        return
    run([KEYTOOL, "-genkeypair", "-keystore", KEYSTORE, "-alias", ALIAS,
         "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
         "-storepass", KS_PASS, "-keypass", KS_PASS,
         "-dname", "CN=VoidRift, OU=Game, O=VoidRift, C=RU"])
    print("keystore generated:", KEYSTORE)


def main():
    os.makedirs(DIST, exist_ok=True)
    unsigned = os.path.join(DIST, "voidrift-unsigned.apk")
    aligned = os.path.join(DIST, "voidrift-aligned.apk")
    signed = os.path.join(DIST, "VoidRift.apk")

    # 1) resources/manifest/dex via apktool
    run([JAVA, "-jar", APKTOOL, "b", PROJECT, "-o", unsigned])

    # 2) align
    zipalign(unsigned, aligned)

    # 3) key
    ensure_keystore()

    # 4) sign (v1+v2+v3)
    if os.path.exists(signed):
        os.remove(signed)
    run([JAVA, "-jar", APKSIGNER, "sign",
         "--ks", KEYSTORE, "--ks-key-alias", ALIAS,
         "--ks-pass", "pass:" + KS_PASS, "--key-pass", "pass:" + KS_PASS,
         "--out", signed, aligned])

    # 5) verify
    run([JAVA, "-jar", APKSIGNER, "verify", "--verbose", "--print-certs", signed])

    size = os.path.getsize(signed)
    print(f"\nOK: {signed} ({size/1024:.1f} KB)")


if __name__ == "__main__":
    main()
