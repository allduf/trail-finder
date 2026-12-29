#!/usr/bin/env bash
# The iPhone map engine (MapLibre, our build on the engine-builds branch) brought through GitHub's own API with the job's
# token, before Xcode asks GitHub's public file site for it. That site said "too many requests" (429) to the build Macs on
# 2026-12-24 (Real iPhone runs 51593719402, 51639183173 and 51647185671, four tries in nine minutes). Same file, same
# checksum as in Package.swift; if anything goes wrong Package.swift stays as it is and Xcode downloads it as before.
# Run from the repository's top folder, before the packages are resolved. Needs GH_TOKEN.
set -uo pipefail
dir=ios-app/plugins/TrailMap pkg=$dir/Package.swift
url=$(grep -o 'https://raw.githubusercontent.com/[^"]*\.xcframework\.zip' "$pkg" | head -1)
sum=$(grep -o 'checksum: "[0-9a-f]*"' "$pkg" | head -1 | cut -d'"' -f2)
[ -n "$url" ] && [ -n "$sum" ] || { echo "Map engine: no download address in Package.swift, nothing to do"; exit 0; }
IFS=/ read -r _ _ _ owner repo sha path <<< "$url"
zip=$(mktemp -d)/engine.zip
if ! curl -fsSL --retry 3 --max-time 300 -H "Authorization: Bearer ${GH_TOKEN:-}" -H "Accept: application/vnd.github.raw+json" \
     "https://api.github.com/repos/$owner/$repo/contents/$path?ref=$sha" -o "$zip"; then
  echo "::warning::Map engine: GitHub's API didn't give it, Xcode downloads it itself"; exit 0
fi
got=$( (shasum -a 256 "$zip" 2>/dev/null || sha256sum "$zip") | cut -d' ' -f1)
[ "$got" = "$sum" ] || { echo "::warning::Map engine: the file's checksum isn't Package.swift's, Xcode downloads it itself"; exit 0; }
rm -rf "$dir/MapLibre.xcframework" && unzip -q "$zip" -d "$(dirname "$zip")/x" || exit 0
fw=$(find "$(dirname "$zip")/x" -maxdepth 2 -name '*.xcframework' -type d | head -1)
[ -n "$fw" ] || { echo "::warning::Map engine: no framework in the file, Xcode downloads it itself"; exit 0; }
mv "$fw" "$dir/MapLibre.xcframework"
python3 - "$pkg" <<'P' || { echo "::warning::Map engine: Package.swift doesn't read as expected, Xcode downloads it itself"; exit 0; }
import re, sys
p = sys.argv[1]; s = open(p).read()
n, k = re.subn(r'url: "https://raw\.githubusercontent\.com/[^"]*",\s*checksum: "[0-9a-f]*"', 'path: "MapLibre.xcframework"', s)
assert k == 1
open(p, "w").write(n)
P
echo "Map engine: in place ($got)"
