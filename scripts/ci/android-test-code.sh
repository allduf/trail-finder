#!/bin/bash
# The version code (build number) for the Android test builds of the simulator and Test Lab checks (Signal test, Low power
# 3D, Tough conditions, side by side, slope card, Real phones). Without one, build.gradle gives versionCode 1, and the page
# (native-map.js) treats the app as a build older than ANDROID_FULL (293): native 3D then ran only through the admin
# switch, never the way testers' phones (build 293 and later) run it (coordinator 2026-12-14, after odd web 3D results on
# PRs 1289 and 1318). Prints the newest "Android app" build number, never below ANDROID_FULL.
# Uses GH_TOKEN when set (the repository is public, so a read without one works too, within GitHub's hourly limit).
cd "$(dirname "$0")/../.." || exit 1
floor=$(grep -oE 'const ANDROID_FULL = [0-9]+' native-map.js | grep -oE '[0-9]+$')
[ -n "$floor" ] || { echo "android-test-code: ANDROID_FULL not found in native-map.js" >&2; exit 1; }
auth=()
[ -n "$GH_TOKEN" ] && auth=(-H "Authorization: Bearer $GH_TOKEN")
repo=${GITHUB_REPOSITORY:-allduf/trail-finder}
newest=$(curl -fsS --max-time 20 --retry 2 "${auth[@]}" -H "Accept: application/vnd.github+json" \
  "https://api.github.com/repos/$repo/actions/workflows/android-app.yml/runs?per_page=1" 2>/dev/null \
  | grep -oE '"run_number": *[0-9]+' | head -1 | grep -oE '[0-9]+$')
code=$floor
[ -n "$newest" ] && [ "$newest" -gt "$floor" ] && code=$newest
echo "$code"
