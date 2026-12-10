#!/bin/bash
# Inside the Android simulator of slope-card.yml, from the repository root (as scripts/side-by-side/android.sh).
APP=com.allduf.trailfinder
OUT=out/slope-card
mkdir -p "$OUT"
adb wait-for-device
for i in $(seq 1 60); do [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && break; sleep 2; done
sleep 10
# Root, so Android's own "isn't responding" reports (/data/anr) can be copied out with the screenshots.
adb root >/dev/null 2>&1 || true; sleep 3; adb wait-for-device
# No "isn't responding" box (ours or Pixel Launcher's, 2026-12-10: one blocked the 3D taps) ever covers the screen: Android
# still writes each one down (logcat "ANR in", /data/anr), and check.mjs reports ours.
adb shell settings put global hide_error_dialogs 1 || true
adb shell rm -rf /data/anr/* >/dev/null 2>&1 || true
adb install -r android-app/android/app/build/outputs/apk/debug/app-debug.apk
# The app's main thread writes down every message that holds it 200 ms or more ("Slow dispatch ... h= c= m=" in logcat).
U=$(adb shell pm list packages -U $APP | sed -n 's/.*uid:\([0-9]*\).*/\1/p' | tr -d '\r' | head -1)
[ -n "$U" ] && adb shell setprop "log.looper.$U.$APP.slow" 200 || true
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION; do adb shell pm grant $APP android.permission.$p || true; done
adb reverse tcp:8080 tcp:8080
adb emu geo fix -122.95 50.11 700
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS || true
adb logcat -c || true
RC=0
PLATFORM=android node scripts/slope-card/check.mjs || RC=$?
timeout 30 adb logcat -d -v time > "$OUT/logcat-all.txt" || true
grep -E "AndroidRuntime|$APP|TrailMap|MapLibre|Mbgl|Fatal|ANR|Choreographer|Looper" "$OUT/logcat-all.txt" | tail -1500 > "$OUT/logcat.txt" || true
mkdir -p "$OUT/anr"; adb pull /data/anr "$OUT/anr" >/dev/null 2>&1 || true
exit $RC
