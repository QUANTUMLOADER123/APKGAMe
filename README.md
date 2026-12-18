# PULSE//VOID

Offline neon arcade game for Android. The APK is a real, self-contained game: no account, ads, network requests, or external assets are required.

## Game

You are a small ship in a collapsing orbital system. Your ship auto-targets the nearest enemy; your job is to move, read the patterns, and spend the **PULSE** at the right moment.

- **Campaign:** 5 sectors, 3 waves per sector, a multi-phase final boss.
- **Endless:** unlocked after the campaign, with escalating waves and a boss every fifth wave.
- **Combat:** drones, shooters, orbiters, splitters, chargers, and boss summons.
- **Progression:** choose one of three modules after every wave.
- **Skill system:** kills and near misses build combo and charge PULSE. PULSE slows enemy time, clears bullets, damages nearby enemies, and briefly protects you.
- **Persistence:** best score, run count, victories, and sound preference are stored locally.
- **Controls:** drag the joystick or drag anywhere on the play field; `WASD` / arrow keys also work. `Space` activates PULSE, `P` / `Escape` pauses. On Android, the system Back button pauses or resumes.

The interface is in Russian. The game is designed for touch screens and also works with a mouse and keyboard in a browser.

## Android project

- Android application ID: `com.pulsevoid.game`
- Minimum Android: 6.0 (API 23)
- Target Android: 14 (API 34)
- The game code is in `app/src/main/assets/`; the native activity is only an offline WebView shell.
- Debug builds are signed by the Android debug key so the resulting APK can be installed directly. The release asset is therefore an installable debug-signed build, not a Play Store production-signed build.

## Build

Use JDK 17 and run:

```sh
./gradlew --no-daemon assembleDebug
```

The APK is written to:

```text
app/build/outputs/apk/debug/app-debug.apk
```

GitHub Actions (`.github/workflows/build-apk.yml`) builds the same project on every push to this branch and uploads the APK as the `pulsevoid-apk` artifact.

## Release

The installable APK is attached to the repository's GitHub Release as `PulseVoid-1.0.0.apk`. To install it on an Android device, allow installation from the source you downloaded it from, then open the APK. If Android asks about an unknown app source, that is the normal package-installer prompt.
