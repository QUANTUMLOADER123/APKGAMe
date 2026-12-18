# AFTERGLOW

A small, fast arena-survival game built for phones and desktop. Move to keep a clean firing lane, collect sparks, and spend your dash carefully: the pulse clears shots and shatters nearby enemies. Every few levels, pick a new modification and adapt your build to the arena.

## Play on desktop
Open `app/src/main/assets/game/index.html` in a modern browser. Controls: **WASD / arrows** to move, **Space** to pulse, **P** to pause. Aiming is automatic; the nearest visible target is prioritized.

## Android
The Android app is a native WebView wrapper around the local game assets; it needs no network permission and works offline. Open the project in Android Studio, or build the debug APK with:

```sh
gradle assembleDebug
```

The APK is also built and attached to GitHub Releases by the `Android APK` workflow when a release is published.
