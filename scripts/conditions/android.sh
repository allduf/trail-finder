#!/bin/bash
# Inside the Android simulator of conditions.yml, from the repository root. See native.mjs.
APP=com.allduf.trailfinder
adb wait-for-device
for i in $(seq 1 60); do [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && break; sleep 2; done
sleep 10
# The same phone (411 dp wide) with a quarter of the dots: this simulator draws the 3D map without a graphics card, and at
# full size a whole map took it 7 to 15 s, right at the app's own 15 s limit (20 opens in a row, 2026-12-27).
adb shell wm size 540x1200; adb shell wm density 210
adb install -r android-app/android/app/build/outputs/apk/debug/app-debug.apk
APP=$APP bash scripts/ci/android-build-check.sh || exit 1   # a tester's build number (293 and later), never versionCode 1
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant $APP android.permission.$p || true; done
adb reverse tcp:8080 tcp:8080
adb emu geo fix -122.95 50.11 700
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS || true
adb logcat -c -b crash || true
status=0
mkdir -p out/conditions-android
# The phone's log from the first step to the last: only its last minute and a half was kept, so why the 3D map gave no
# picture in the dark mode steps, 20 minutes earlier, couldn't be read (2026-12-25 and 26).
adb logcat -v time | grep --line-buffered -E "AndroidRuntime|$APP|chromium|Capacitor|TrailMap|MapLibre|Mbgl|Fatal|ANR|Choreographer|lowmemorykiller" | grep --line-buffered -v "methodName: addListener" | cut -c1-600 > out/conditions-android/logcat.txt &
LOG=$!
PLATFORM=android node scripts/conditions/native.mjs || status=$?
sleep 1; kill $LOG 2>/dev/null || true
exit $status
