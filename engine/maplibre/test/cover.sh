#!/usr/bin/env bash
# Builds cover.cpp with the engine's own tile cover, as it is and with center-altitude.patch, and runs it.
# ENGINE_SRC as in run.sh. "cover.sh orig" runs the engine as it is: that must fail. Needs g++ (C++20), objcopy and curl.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
src=${ENGINE_SRC:-https://raw.githubusercontent.com/kaiuhl/maplibre-native/337f1b4ba8a360ed42734b73305d393e4b7732b8}
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
raw=https://raw.githubusercontent.com/mapbox
files=$(grep -v '^#' "$here/cover-files.txt")
if curl -sfL -o /dev/null "$src/src/mln/map/projection_base.hpp"; then files=$(sed 's/^android //' <<< "$files"); else files=$(grep -v '^android ' <<< "$files"); fi
while read -r f; do
  case $f in
    mapbox/variant*|mapbox/recursive_wrapper.hpp) u=$raw/variant/v1.2.0/include/$f o=include/$f ;;
    mapbox/*) u=$raw/geometry.hpp/v2.0.3/include/$f o=include/$f ;;
    *) u=$src/$f o=$f ;;
  esac
  printf 'url = "%s"\noutput = "%s"\n' "$u" "$w/$o"
done <<< "$files" > "$w/get"
curl -sSfL --retry 3 --create-dirs -Z --parallel-max 16 -K "$w/get"
cd "$w"
c=src/mln/util/tile_cover.cpp
sed 's/^std::vector<OverscaledTileID> tileCover(const TileCoverParameters/std::vector<OverscaledTileID> tileCoverOrig(const TileCoverParameters/; s/globe::tileCover(/globe::tileCoverOrig(/' $c > cover_orig.cpp
grep -q 'tileCoverOrig(' cover_orig.cpp
git apply "$here/../center-altitude.patch"   # strict, as the build does
flags=(-std=c++20 -O1 -Iinclude -Isrc -Ivendor/maplibre-native-base/include)
pids=()
for f in src/mln/map/*.cpp src/mln/util/*.cpp cover_orig.cpp "$here/cover.cpp"; do g++ "${flags[@]}" -c "$f" -o "$(basename "$f" .cpp).o" & pids+=($!); done
for p in "${pids[@]}"; do wait "$p"; done
objcopy --weaken cover_orig.o   # the rest of that file is in both copies
g++ ./*.o -o cover
if [ "${1:-}" = orig ]; then ORIG_ONLY=1 ./cover; else ./cover; fi
