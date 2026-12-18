#!/usr/bin/env bash
# Run inside reactivecircus/android-emulator-runner from the repository root.
set -euo pipefail

STAGE=bootstrap
stage() {
  STAGE=$1
  printf '::notice::SMOKE_STAGE %s\n' "$STAGE"
}
cleanup() {
  status=$?
  trap - EXIT
  if [ ! -s logcat.txt ]; then timeout 45s adb logcat -d > logcat.txt || true; fi
  if [ ! -s activity.txt ]; then timeout 45s adb shell dumpsys activity activities > activity.txt || true; fi
  if [ ! -s ps.txt ]; then timeout 45s adb shell ps > ps.txt || true; fi
  if [ "$status" -ne 0 ]; then
    echo "::error::Smoke failure at ${STAGE} (exit ${status})"
    if [ -f logcat.txt ]; then
      grep -E 'LastLight|lastlight|AndroidRuntime|FATAL EXCEPTION|ANR in|ActivityManager|PackageManager|WindowManager|InputDispatcher|Exception|Process:' logcat.txt | tail -120 | sed 's/%/%25/g' | while IFS= read -r line; do
        printf '::error::%s\n' "$line"
      done
    fi
  fi
  exit "$status"
}
trap cleanup EXIT
stage bootstrap

timeout 60s adb wait-for-device
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
PACKAGE=ru.lastlight.beacon

stage install
timeout 45s adb install -r -t artifacts/app-release.apk
adb shell pm list packages | grep -Fx "package:${PACKAGE}"

stage launch
# Start with a clean, app-focused log so a failure is actionable.
timeout 45s adb logcat -c
adb shell input keyevent KEYCODE_WAKEUP || true
adb shell wm dismiss-keyguard || true
adb shell am force-stop "$PACKAGE" || true
if ! timeout 60s adb shell am start -W -n "$PACKAGE/.MainActivity" > launch.txt 2>&1; then
  cat launch.txt
  echo '::error::am start -W failed or timed out'
  exit 1
fi
cat launch.txt
stage menu-screenshot
sleep 8
timeout 45s adb exec-out screencap -p > menu.png
test -s menu.png

stage keyboard-input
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
stage target-input
adb shell input tap $((W / 2)) $((H * 568 / 1000))
stage gameplay-input
sleep 4
adb shell input touchscreen swipe $((W / 2)) $((H * 55 / 100)) $((W / 2)) $((H * 30 / 100)) 450
sleep 2
stage gameplay-screenshot
timeout 45s adb exec-out screencap -p > gameplay.png
test -s gameplay.png

stage activity-dump
timeout 45s adb shell dumpsys activity activities > activity.txt
stage activity-check
if ! grep -E "${PACKAGE}|MainActivity" activity.txt; then
  echo '::error::Package or MainActivity absent from dumpsys activity activities'
  exit 1
fi
stage logcat-dump
timeout 45s adb logcat -d -t 1000 > logcat.txt
stage marker-check
if ! grep -q 'run_started' logcat.txt; then
  echo '::error::Game did not log run_started; menu input did not start a run'
  exit 1
fi
if ! grep -q 'state=RUNNING' logcat.txt; then
  echo '::error::Game did not reach RUNNING state'
  exit 1
fi
if grep -q 'FATAL EXCEPTION' logcat.txt; then
  echo '::error::Android reported a fatal exception during the smoke test'
  exit 1
fi
stage complete
printf '::notice::SMOKE_TEST_OK package=%s resolution=%s\n' "$PACKAGE" "$SIZE"
