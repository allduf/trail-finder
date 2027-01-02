#!/usr/bin/env bash
# Builds and runs harness.cpp against the engine's own headers, and store.py on the engine's store code, at the commit
# the iPhone engine is built from
# (the Android engine's file is the same: engine.yml checks it). Needs g++ (C++20) and curl.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
src=${ENGINE_SRC:-https://raw.githubusercontent.com/kaiuhl/maplibre-native/337f1b4ba8a360ed42734b73305d393e4b7732b8}
w=$(mktemp -d); trap 'rm -rf "$w"' EXIT
mkdir -p "$w/inc/mln/tile" "$w/inc/mln/util" "$w/a/src/mln/algorithm"
for f in tile/tile_id.hpp tile/tile_necessity.hpp util/range.hpp; do curl -sfL "$src/include/mln/$f" -o "$w/inc/mln/$f"; done
# tile_id.hpp needs only these two numbers from constants.hpp (which pulls in much more)
printf '#pragma once\n#include <cstdint>\nnamespace mln { namespace util { constexpr double tileSize_D = 512; constexpr int32_t EXTENT = 8192; } }\n' > "$w/inc/mln/util/constants.hpp"
curl -sfL "$src/src/mln/algorithm/update_renderables.hpp" -o "$w/a/src/mln/algorithm/update_renderables.hpp"
cp "$w/a/src/mln/algorithm/update_renderables.hpp" "$w/orig.hpp"
(cd "$w/a" && git apply "$here/../update-renderables.patch")   # git apply, strict, as the build does
# the two copies side by side in one program: own namespaces, no #pragma once
sed -e 's/^#pragma once//' -e 's/^namespace algorithm {/namespace algorithm_orig {/' "$w/orig.hpp" > "$w/orig_body.hpp"
sed -e 's/^#pragma once//' -e 's/^namespace algorithm {/namespace algorithm_patched {/' "$w/a/src/mln/algorithm/update_renderables.hpp" > "$w/patched_body.hpp"
grep -q 'namespace algorithm_orig {' "$w/orig_body.hpp" && grep -q 'namespace algorithm_patched {' "$w/patched_body.hpp"
g++ -std=c++20 -O2 -I"$w/inc" -I"$w" "$here/harness.cpp" -o "$w/harness"
"$w/harness"

# store-size.patch: the map store's size without reading the whole store (store.py)
db=platform/default/src/mln/storage/offline_database.cpp
mkdir -p "$w/a/$(dirname $db)"
curl -sfL "$src/$db" -o "$w/a/$db"
cp "$w/a/$db" "$w/store_orig.cpp"
(cd "$w/a" && git apply "$here/../store-size.patch")
python3 "$here/store.py" "$w/store_orig.cpp" "$w/a/$db"

# quick-open.patch: reading a kept picture again writes nothing (marks.py), and the store's threads aren't slowed down
cp "$w/a/$db" "$w/store_before.cpp"
for f in platform/darwin/core/nsthread.mm platform/android/src/thread.cpp; do mkdir -p "$w/a/$(dirname $f)"; curl -sfL "$src/$f" -o "$w/a/$f"; done
(cd "$w/a" && git apply "$here/../quick-open.patch")
python3 "$here/marks.py" "$w/store_before.cpp" "$w/a/$db"
grep -A6 'void makeThreadLowPriority' "$w/a/platform/darwin/core/nsthread.mm" | grep -q 'NSQualityOfServiceUserInitiated;'
grep -A12 'void makeThreadLowPriority' "$w/a/platform/android/src/thread.cpp" | grep -q 'setpriority(PRIO_PROCESS, 0, 4);'
echo "✓ the store's and downloads' threads run at a normal priority (iPhone, Android)"
