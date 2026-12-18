#!/usr/bin/env bash
# Сборка ОРБИТА в APK без Android SDK:
#   smali -> dex (apktool SmaliBuilder), aapt2 (npm) + android.jar, подпись apk_sign_ts (node).
# Требования: tools/ (см. README), python-venv с jdk4py, npm-пакеты в tools/node_modules.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

AAPT2=tools/node_modules/aaptjs3/bin/x64/linux/aapt2
AJ=tools/android-platforms/android-33/android.jar
APKTOOL=tools/node_modules/apktool-jar/bin/apktool_2.4.1.jar
JH=$(tools/venv/bin/python -c "import jdk4py; print(jdk4py.JAVA_HOME)")

VERSION_CODE=${VERSION_CODE:-1}
VERSION_NAME=${VERSION_NAME:-1.0.0}

OUT=build
rm -rf "$OUT"
mkdir -p "$OUT"

echo "[1/5] smali -> classes.dex"
"$JH/bin/java" -cp tools/driver:$APKTOOL BuildDex apk/src/smali "$OUT/classes.dex" 23

echo "[2/5] aapt2: ресурсы + манифест + ассеты"
"$AAPT2" compile --dir apk/res -o "$OUT/res.zip"
"$AAPT2" link -I "$AJ" --manifest apk/AndroidManifest.xml -R "$OUT/res.zip" -A game \
  -o "$OUT/base.apk" \
  --min-sdk-version 23 --target-sdk-version 33 \
  --version-code "$VERSION_CODE" --version-name "$VERSION_NAME"

echo "[3/5] упаковка dex"
cp "$OUT/base.apk" "$OUT/unsigned.apk"
(cd "$OUT" && zip -q -j unsigned.apk classes.dex)

echo "[4/5] подпись v1+v2+v3"
node tools/sign_apk.mjs "$OUT/unsigned.apk" "$OUT/orbita-${VERSION_NAME}.apk"

echo "[5/5] проверки"
"$AAPT2" dump badging "$OUT/orbita-${VERSION_NAME}.apk" | head -8
python3 scripts/verify_apk.py "$OUT/orbita-${VERSION_NAME}.apk"
unzip -p "$OUT/orbita-${VERSION_NAME}.apk" classes.dex > "$OUT/check.dex"
python3 scripts/check_refs.py "$OUT/check.dex" "$AJ"

echo
echo "ГОТОВО: $OUT/orbita-${VERSION_NAME}.apk"
ls -la "$OUT/orbita-${VERSION_NAME}.apk"
