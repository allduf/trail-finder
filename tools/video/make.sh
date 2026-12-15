#!/usr/bin/env bash
# Video maker: film, voice, real footage, plan, edit (Remotion), check. One command per video:
#   bash tools/video/make.sh tools/video/videos/<name>.json [out dir]
# Steps can be run again on their own (see README.md); voice lines that didn't change are kept.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SPEC="$(realpath "$1")"; NAME="$(basename "$SPEC" .json)"
OUT="$(realpath -m "${2:-out/video/$NAME}")"; mkdir -p "$OUT"
PY="${PY:-python3}"   # a Python with chatterbox-tts, faster-whisper, scipy, numpy, pillow
CHROME="${CHROME:-$(ls -d /opt/pw-browsers/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell 2>/dev/null | tail -1)}"
if grep -q '"native"' "$SPEC"; then
  # frames filmed in the iPhone simulator (native 3D): native.py writes the same film.json, and a copy of the shot
  # list with the frame folders filled in, which every later step reads
  "$PY" "$HERE/native.py" "$SPEC" "$OUT"; SPEC="$OUT/spec.native.json"
else
  # film.mjs exits 2 when something couldn't be filmed: carry on, so check.py lists every problem in check.md
  [ "${SKIP_FILM:-}" ] || node "$HERE/film.mjs" "$SPEC" "$OUT" || [ $? -eq 2 ]
fi
"$PY" "$HERE/voice.py" "$SPEC" "$OUT"
"$PY" "$HERE/clip.py" "$SPEC" "$OUT"
"$PY" "$HERE/plan.py" "$SPEC" "$OUT"
[ -d "$HERE/remotion/node_modules" ] || (cd "$HERE/remotion" && npm ci --no-audit --no-fund)
(cd "$HERE/remotion" && npx remotion render src/index.ts Video "$OUT/video.mp4" --props="$OUT/plan.json" --public-dir="$OUT" \
  ${CHROME:+--browser-executable="$CHROME"} --codec=h264 --crf=17 --concurrency=4 --log=warn
  # the same video for Instagram (1080 x 1920, captions clear of Instagram's own buttons)
  npx remotion render src/index.ts Instagram "$OUT/instagram.mp4" --props="$OUT/plan.json" --public-dir="$OUT" \
  ${CHROME:+--browser-executable="$CHROME"} --codec=h264 --crf=18 --concurrency=2 --log=warn)   # 4 at once crashed the browser on long videos
"$PY" "$HERE/check.py" "$SPEC" "$OUT"
echo "Video: $OUT/video.mp4 (check: $OUT/check.md)"
