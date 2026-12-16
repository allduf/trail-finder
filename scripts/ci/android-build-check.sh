#!/bin/bash
# Inside an Android simulator check, after the test build is installed: fails when the build reports a build number below
# ANDROID_FULL (native-map.js), so the check runs native 3D the way testers' phones (build 293 and later) do and never an
# older build's path (coordinator 2026-12-14: the test builds had versionCode 1; see android-test-code.sh).
APP=${APP:-com.allduf.trailfinder}
floor=$(grep -oE 'const ANDROID_FULL = [0-9]+' native-map.js | grep -oE '[0-9]+$')
code=$(adb shell dumpsys package "$APP" | grep -oE 'versionCode=[0-9]+' | head -1 | grep -oE '[0-9]+$')
echo "Test build number: ${code:-none} (testers' native 3D from $floor)"
if [ -z "$floor" ] || [ -z "$code" ] || [ "$code" -lt "$floor" ]; then
  echo "::error::The Android test build reports build ${code:-none}, below $floor: the page would treat it as an older build than testers have (set ANDROID_VERSION_CODE with scripts/ci/android-test-code.sh)."
  exit 1
fi
