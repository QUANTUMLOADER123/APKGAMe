# ОРБИТА

Offline physics arcade game for Android. The game is a self-contained HTML5 Canvas application wrapped in a small WebView activity; it does not need a network connection, account, ads, or third-party runtime.

## Play

Install `releases/ORBITA-1.0.0.apk` on an Android device (Android 6.0+). From the main menu choose:

- **Кампания** — eight authored sectors with new mechanics and star ratings.
- **Бесконечность** — seeded procedural sectors with increasing pressure.
- **Ежедневная** — the same seed for everyone on the same day.

Drag to steer, release to coast, and make a short tap to dash. Collect shards to open the exit gate. Chain pickups quickly for a higher multiplier, use dashes to escape danger, and try to finish without losing a heart for three stars.

## Source layout

- `android/app/src/main/` — Android manifest, activity, theme, and packaged game assets.
- `android/app/src/main/assets/game/` — dependency-free HTML, CSS, and JavaScript game.
- `scripts/build_apk.py` — reproducible APK build/sign/verify pipeline.

## Build

A conventional Android SDK and JDK can be used:

```bash
export ANDROID_HOME=/path/to/android-sdk
export JAVA_HOME=/path/to/jdk
export PATH="$JAVA_HOME/bin:$PATH"
read -s ORBITA_KEYSTORE_PASS; echo; export ORBITA_KEYSTORE_PASS
python3 scripts/build_apk.py \
  --android-jar "$ANDROID_HOME/platforms/android-35/android.jar" \
  --aapt2 "$ANDROID_HOME/build-tools/35.0.0/aapt2" \
  --d8 "$ANDROID_HOME/build-tools/35.0.0/d8" \
  --apksigner "$ANDROID_HOME/build-tools/35.0.0/apksigner" \
  --keystore /path/to/release.keystore
```

The script writes the signed APK to `releases/`. Keep the release keystore private and back it up: it is required for future signature-compatible updates.

## Design notes

All artwork is drawn at runtime with Canvas or packaged as a simple vector drawable. Sound effects are synthesized with WebAudio after the first user gesture. Progress, settings, and best scores are stored locally with `localStorage`.
