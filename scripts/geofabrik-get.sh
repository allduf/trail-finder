#!/usr/bin/env bash
# Download one Geofabrik extract, patiently: bash scripts/geofabrik-get.sh <parent>/<name> <out.pbf>
#   e.g. bash scripts/geofabrik-get.sh north-america/canada/british-columbia /tmp/osm/p.pbf
# Geofabrik sometimes can't be reached for a few minutes, or answers "not found" while it swaps in the day's files
# (data audit 2026-11-21 and 2026-11-23). Retry every 5 minutes, and check the file against Geofabrik's .md5
# before using it. All downloads in one job share one waiting budget (GEOFABRIK_WAIT_MIN, 40 minutes by default),
# so a long outage ends the job with a clear error before GitHub's time limit.
# Second source (2026-12-22): some runners can't connect to download.geofabrik.de at all for the whole job
# ("Failed to connect ... port 443" every try for 35 minutes: "Canada trail data" 2026-12-17 and 2026-12-21,
# "Dirt roads, all of Canada" 2026-12-20, each failing on its first province). Other runners reach it fine, so this
# is that runner's address being turned away, not Geofabrik being down. After Geofabrik fails twice for a file
# (or once, when it already turned this job away), the same extract comes from OpenStreetMap France's copy
# (download.openstreetmap.fr, same OpenStreetMap data, names with "_" for "-", refreshed every few days to two
# weeks). That copy has no .md5, so the file must read whole in osmium, and it must be under MIRROR_MAX_DAYS
# (21) days old. Geofabrik is still tried first for every file, since its copy is the day's.
set -u
path="$1"; out="$2"
name="${path##*/}"
url="https://download.geofabrik.de/$path/$name-latest.osm.pbf"
mirror="${GEOFABRIK_MIRROR:-https://download.openstreetmap.fr/extracts}/${path%/*}/${name//-/_}-latest.osm.pbf"
budget="${RUNNER_TEMP:-/tmp}/geofabrik-wait-until"
refused="${RUNNER_TEMP:-/tmp}/geofabrik-refused"
[ -f "$budget" ] || echo $(( $(date +%s) + ${GEOFABRIK_WAIT_MIN:-40} * 60 )) > "$budget"
whole() { osmium fileinfo -e "$1" > /dev/null 2>&1; }
try=0
while :; do
  try=$((try + 1))
  rm -f "$out" "$out.md5"
  if curl -sSfL --connect-timeout 30 --speed-limit 20000 --speed-time 120 -o "$out" "$url"; then
    if curl -sSfL --connect-timeout 30 --max-time 60 -o "$out.md5" "$url.md5"; then
      want=$(cut -d' ' -f1 "$out.md5"); got=$(md5sum "$out" | cut -d' ' -f1)
      [ "$want" = "$got" ] && ok=1 || { ok=0; echo "Geofabrik: $name download doesn't match its checksum"; }
    else
      whole "$out" && ok=1 || ok=0
    fi
    rm -f "$out.md5"
    if [ "$ok" = 1 ]; then rm -f "$refused"; ls -lh "$out"; exit 0; fi
  fi
  if [ "$try" -ge 2 ] || [ -f "$refused" ]; then
    touch "$refused"
    rm -f "$out"
    echo "Geofabrik: $name could not be downloaded from Geofabrik, trying OpenStreetMap France's copy"
    start=$(date +%s)
    if curl -sSfLR --connect-timeout 30 --speed-limit 20000 --speed-time 120 -o "$out" "$mirror" && whole "$out"; then
      # curl -R dates the file by the server's Last-Modified; a file dated now means no date was given: not used.
      made=$(stat -c %Y "$out"); age=$(( ( $(date +%s) - made ) / 86400 ))
      if [ "$made" -ge "$start" ]; then
        echo "Geofabrik: OpenStreetMap France's copy of $name gave no date, not used"
      elif [ "$age" -le "${MIRROR_MAX_DAYS:-21}" ]; then
        echo "::warning::Geofabrik: $name came from OpenStreetMap France's copy ($age days old), Geofabrik could not be reached"
        ls -lh "$out"; exit 0
      fi
      echo "Geofabrik: OpenStreetMap France's copy of $name is $age days old, too old to use"
    fi
    rm -f "$out"
  fi
  if [ $(( $(date +%s) + 300 )) -gt "$(cat "$budget")" ]; then
    echo "::error::Geofabrik: could not download $name (waited as long as this job allows)"
    exit 1
  fi
  echo "Geofabrik: $name not available yet (try $try), waiting 5 minutes"
  sleep 300
done
