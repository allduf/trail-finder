#!/bin/bash
# Run inside the Android simulator job of android-app.yml, from android-app/. See phone-check.mjs.
set -e
APP=com.allduf.trailfinder
mkdir -p shots
adb wait-for-device
# The live site's Whistler data files (not in the repo), so the test site shows and names the trails
for f in mtb trails names roads access; do curl -sf --max-time 60 "https://trailfinderapp.ca/data/$f-wh.json" -o "../data/$f-wh.json" || echo "(no $f-wh.json)"; done
# Wait for the phone to finish starting (launcher up), or the app can open before it and be closed again.
for i in $(seq 1 60); do [ "$(adb shell getprop sys.boot_completed | tr -d '\r')" = 1 ] && break; sleep 2; done
sleep 10
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant $APP android.permission.$p || true; done
adb emu geo fix -122.95 50.11 700
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS || true
adb shell am start -W -n $APP/.MainActivity
sleep 20
# Not in front (closed, or a system popup took over)? Open it once more.
if ! adb shell dumpsys activity activities | grep -E "topResumedActivity|mResumedActivity" | grep -q $APP; then
  echo "(the app wasn't open: opening it again)"
  adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS || true
  adb shell am start -W -n $APP/.MainActivity
  sleep 20
fi
status=0
node test/phone-check.mjs || status=$?
timeout 30 adb logcat -d -v time | grep -E "AndroidRuntime|$APP|chromium|Capacitor|TrailGps|MapLibre|Mbgl|libc|DEBUG|Fatal" | tail -400 > shots/logcat.txt || true
# The native 3D map's shaders (near-names.gradle changes some of MapLibre's): none may fail to compile or link.
if timeout 30 adb logcat -d -v time | grep -iE -A4 "Mbgl.*failed to (compile|link)" > shots/shader-errors.txt; then
  echo "✗ a native 3D shader failed to compile or link:"; head -30 shots/shader-errors.txt; status=1
fi
# A failed check: the app's crashes and the map engine's own lines in the log too (no artifact download needed).
[ $status = 0 ] || grep -E "FATAL|Fatal signal|AndroidRuntime|MapLibre|Mbgl|backtrace|#0[0-9] pc" shots/logcat.txt | tail -60 || true
[ $status = 0 ] && { node test/fgs-video.mjs || true; }
# Google Play's video for the connected-device foreground service (Group with no signal, Bluetooth): made even when a
# check above failed, since it only records the app.
node test/fgs-mesh-video.mjs || true
# The offline map save video: offline maps need a secure page (the browser's file storage), which http://10.0.2.2 isn't
# and http://localhost is. A second test build opens localhost, sent to this runner's site with adb reverse.
if [ $status = 0 ]; then
  ( node -e 'const fs = require("fs"), c = JSON.parse(fs.readFileSync("capacitor.config.json")); c.server.url = "http://localhost:8080/"; c.server.allowNavigation.push("localhost"); fs.writeFileSync("capacitor.config.json", JSON.stringify(c, null, 2));' \
    && npx cap sync android >/dev/null && (cd android && ./gradlew assembleDebug --no-daemon -q) \
    && adb reverse tcp:8080 tcp:8080 && adb install -r android/app/build/outputs/apk/debug/app-debug.apk \
    && for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant $APP android.permission.$p || true; done \
    && node test/fgs-save-video.mjs ) || echo "(no offline save video)"
fi
exit $status
