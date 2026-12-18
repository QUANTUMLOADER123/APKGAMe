#!/usr/bin/env bash
# Run inside reactivecircus/android-emulator-runner from the repository root.
set -euo pipefail

STAGE=bootstrap
cleanup() {
  status=$?
  trap - EXIT
  adb logcat -d -t 500 > logcat.txt || true
  if [ "$status" -ne 0 ]; then
    echo "::error::Smoke failure at ${STAGE} (exit ${status})"
    if [ -f logcat.txt ]; then
      tail -60 logcat.txt | sed 's/%/%25/g' | while IFS= read -r line; do
        printf '::error::%s\n' "$line"
      done
    fi
  fi
  exit "$status"
}
trap cleanup EXIT

adb wait-for-device
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
PACKAGE=ru.lastlight.beacon

STAGE=install
adb install -r -t artifacts/app-release.apk
adb shell pm list packages | grep -Fx "package:${PACKAGE}"

STAGE=launch
adb shell am force-stop "$PACKAGE" || true
adb shell am start -W -n "$PACKAGE/.MainActivity"
STAGE=menu-screenshot
sleep 4
adb exec-out screencap -p > menu.png
test -s menu.png

STAGE=keyboard-input
adb shell input keyevent KEYCODE_ENTER
sleep 2
SIZE=$(adb shell wm size | awk '/Physical size:/ {print $3; exit}' | tr -d '\r')
if [ -z "$SIZE" ]; then
  SIZE=$(adb shell wm size | tail -1 | awk '{print $3}' | tr -d '\r')
fi
W=${SIZE%x*}
H=${SIZE#*x}
if ! [[ "$W" =~ ^[0-9]+$ && "$H" =~ ^[0-9]+$ ]]; then
  echo "::error::Unable to read emulator resolution: ${SIZE}"
  exit 1
fi

# If Enter did not reach the custom View, this tap hits the campaign button.
STAGE=target-input
adb shell input tap $((W / 2)) $((H * 568 / 1000))
STAGE=gameplay-input
sleep 4
adb shell input touchscreen swipe $((W / 2)) $((H * 55 / 100)) $((W / 2)) $((H * 30 / 100)) 450
sleep 2
STAGE=gameplay-screenshot
adb exec-out screencap -p > gameplay.png
test -s gameplay.png

STAGE=activity-verification
adb shell dumpsys activity activities > activity.txt
grep -E "${PACKAGE}|MainActivity" activity.txt
adb logcat -d -t 400 > logcat.txt
grep -q 'run_started' logcat.txt
grep -q 'state=RUNNING' logcat.txt
if grep -q 'FATAL EXCEPTION' logcat.txt; then
  echo '::error::Android reported a fatal exception during the smoke test'
  exit 1
fi
echo "SMOKE_TEST_OK package=${PACKAGE} resolution=${SIZE}"
