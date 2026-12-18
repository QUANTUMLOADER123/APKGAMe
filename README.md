# NEON VOID — Arena Survivor

A neon twin-stick arena survival roguelike for Android. Pure HTML5 Canvas + vanilla JS,
wrapped in a native WebView shell. No frameworks, no build step for the game itself.

## Gameplay

- **Left thumb** — move, **right thumb** — aim & fire (auto-fire at nearest enemy when idle)
- **DASH button** — dodge through danger with i-frames
- Collect XP shards, level up, pick **1 of 3** upgrades: 7 weapons (Pulse Blaster, Spread
  Cannon, Rail Lance, Seeker Missiles, Orbital Blades, Tesla Arc, Nova Pulse) and 8
  passives, each upgradable to level 5
- 7 enemy types (chasers, speeders, tanks, splitters, shooters, dashers, elites) with
  escalating difficulty, and a **Void Reaper boss every 2 minutes**
- Kill-streak **combo multiplier**, coins, and a **permanent upgrade shop** between runs
  (meta-progression saved on device)
- Synthesized SFX + procedural music (WebAudio, zero audio assets), particles, screen
  shake, slow-mo, damage numbers

## Build the APK

The Android shell is a minimal hand-written project (`android/`). The game in `www/` is
packaged directly as app assets — no copy step.

```bash
# needs JDK 17 + Android SDK
keytool -genkeypair -keystore android/release.keystore -alias neonvoid \
  -keyalg RSA -keysize 2048 -validity 10000 -storepass neonvoid -keypass neonvoid \
  -dname "CN=NeonVoid"
gradle -p android assembleRelease
# -> android/app/build/outputs/apk/release/app-release.apk
```

CI (`.github/workflows/build-apk.yml`) does exactly this on every push and uploads the
APK as a workflow artifact.

## Play in a browser

```bash
cd www && python3 -m http.server 8000
# open http://localhost:8000 — WASD/arrows to move, mouse to aim, Space to dash
```

## Project layout

```
www/            the game (index.html + game.js)
android/        native WebView shell (MainActivity, manifest, gradle files)
tools/          icon generator (node tools/make-icon.js)
.github/        CI: builds the release APK
```
