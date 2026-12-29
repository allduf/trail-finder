#!/usr/bin/env bash
# Checks scripts/geofabrik-get.sh with stand-in curl, osmium and sleep (no network): bash scripts/ci/geofabrik-get-test.sh
# What went wrong (2026-12-17, 12-20, 12-21): a runner could not connect to download.geofabrik.de at all, waited its
# whole 40 minutes on Prince Edward Island and failed "Canada trail data" / "Dirt roads, all of Canada". Now the same
# extract comes from OpenStreetMap France's copy, if it reads whole and is under 21 days old.
set -u
script="$(cd "$(dirname "$0")/.." && pwd)/geofabrik-get.sh"
fails=0
t=$(mktemp -d)
mkdir -p "$t/bin"
cat > "$t/bin/curl" <<'EOF'
#!/usr/bin/env bash
out=""; url=""; keep=0
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift ;;
    --connect-timeout|--speed-limit|--speed-time|--max-time) shift ;;
    -*R*) keep=1 ;;
    -*) ;;
    *) url="$1" ;;
  esac
  shift
done
echo "$url" >> "$STUB/calls"
case "$url" in
  https://download.geofabrik.de/*)
    [ "$GEO" = up ] || { echo "curl: (7) Failed to connect to download.geofabrik.de port 443" >&2; exit 7; }
    case "$url" in
      *.md5) echo "$(printf data | md5sum | cut -d' ' -f1)  x.pbf" > "$out" ;;
      *) printf data > "$out" ;;
    esac ;;
  https://download.openstreetmap.fr/*)
    [ "$MIRROR" = none ] && { echo "curl: (22) 404" >&2; exit 22; }
    printf data > "$out"
    [ "$keep" = 1 ] && [ "$MIRROR_AGE" != undated ] && touch -d "@$(( $(date +%s) - MIRROR_AGE * 86400 - 60 ))" "$out"; true ;;
  *) exit 6 ;;
esac
EOF
cat > "$t/bin/osmium" <<'EOF'
#!/usr/bin/env bash
[ -s "${@: -1}" ]
EOF
# Waiting 5 minutes moves the job's deadline 5 minutes closer, so no test really waits.
cat > "$t/bin/sleep" <<'EOF'
#!/usr/bin/env bash
echo "sleep $1" >> "$STUB/calls"
f="$RUNNER_TEMP/geofabrik-wait-until"; echo $(( $(cat "$f") - $1 )) > "$f"
EOF
chmod +x "$t/bin/"*

run() { # run <label> <want exit> <want text> <GEO> <MIRROR> <MIRROR_AGE> [path]
  local label="$1" want="$2" text="$3"
  rm -f "$t/calls" "$t/p.pbf"
  out=$(PATH="$t/bin:$PATH" STUB="$t" RUNNER_TEMP="$t/run" GEO="$4" MIRROR="$5" MIRROR_AGE="$6" GEOFABRIK_WAIT_MIN=40 \
    bash "$script" "${7:-north-america/canada/prince-edward-island}" "$t/p.pbf" 2>&1)
  got=$?
  if [ "$got" = "$want" ] && grep -q -- "$text" <<< "$out"; then echo "✓ $label"
  else echo "✗ $label (exit $got, wanted $want and \"$text\")"; echo "$out" | sed 's/^/    /'; fails=$((fails + 1)); fi
}
fresh() { rm -rf "$t/run"; mkdir -p "$t/run"; }

fresh
run "Geofabrik reachable: its file is used, checked against its .md5" 0 "p.pbf" up any 0
grep -q openstreetmap.fr "$t/calls" && { echo "✗ OpenStreetMap France was asked while Geofabrik worked"; fails=$((fails + 1)); }

fresh
run "Geofabrik turns the runner away: OpenStreetMap France's copy is used after the second try" 0 "came from OpenStreetMap France's copy (3 days old)" refused fresh 3
grep -q "openstreetmap.fr/extracts/north-america/canada/prince_edward_island-latest.osm.pbf" "$t/calls" \
  || { echo "✗ the copy's name was not prince_edward_island"; fails=$((fails + 1)); }
[ "$(grep -c '^sleep' "$t/calls")" = 1 ] || { echo "✗ waited $(grep -c '^sleep' "$t/calls") times before the copy, wanted 1"; fails=$((fails + 1)); }
run "the next province in the same job goes to the copy without waiting" 0 "came from OpenStreetMap France's copy" refused fresh 3 north-america/canada/nova-scotia
grep -q '^sleep' "$t/calls" && { echo "✗ the next province waited 5 minutes again"; fails=$((fails + 1)); }

fresh
run "a copy over 21 days old is never used: the job fails with a clear error" 1 "30 days old, too old to use" refused fresh 30

fresh
run "a copy that gives no date is never used" 1 "gave no date, not used" refused fresh undated

fresh
run "no copy either: the job fails with a clear error once its waiting time is used" 1 "waited as long as this job allows" refused none 0

rm -rf "$t"
[ "$fails" = 0 ] && echo "Geofabrik download: all checks passed" || { echo "Geofabrik download: $fails failed"; exit 1; }
