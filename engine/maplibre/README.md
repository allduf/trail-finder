# Our own MapLibre Native engines

The native 3D map in the iPhone and Android apps (the TrailMap plugin) draws with MapLibre Native. Since 2026-12-16 the
apps use our own builds of the same two community terrain engines they used before, with two fixes of ours
(alex 2026-12-16: "Yes, patch the map engine"):

| App | Engine source (unchanged except the patch) |
| --- | --- |
| iPhone | github.com/kaiuhl/maplibre-native `337f1b4ba8a3` (release glassing-terrain-20261109-337f1b4ba8a3) |
| Android | github.com/WxByte/maplibre-native `13bf4ec` (SatSquatch globe-terrain 2026.10.19 ss.13, OpenGL ES) |

## The fix: `update-renderables.patch`

alex's iPhone closed itself in Skiing native 3D (2026-12-14 three times, 2026-12-16 again): the iOS watchdog
(0x8BADF00D) found the main thread inside `TilePyramid::update`, in `algorithm::updateRenderables`. For every tile the
view needs that isn't drawable yet and has no drawable parent or child, its last loop ("Reuse prefetched tiles") walked
every tile the source holds, so a frame cost (tiles needed x tiles held): about 0.25 s per frame per source with 600
tiles loading and 20,000 held, frame after frame while tiles load at Whistler.

The patch finds the same tiles with range lookups in the sorted tile map: for each zoom below the needed tile, only the
strip of columns and rows under it. Same tiles, same order, same calls: 0.25 s becomes 0.3 ms.

## The second fix: `store-size.patch`

alex's iPhone, 2026-12-22: at the first map of each app start, pictures the phone already had took 3 to 8 s to show, and
0.05 s the second time (the usage page's "Native times"). MapLibre adds up the length of every kept tile at each start
(`OfflineDatabase::initAmbientCacheSize`), one database thread does that and every tile lookup, and our store holds up to
500 MB (MapMemory.swift / .java): about 40,000 reads. The patch takes the size from SQLite's own page counts, less the saved
areas' share: 10 reads with no saved area, and reads that grow with the saved areas' tiles (about 3,000 for 100 MB). A saved
tile's share is set at the most its row can take in 4 KB pages, so saved tiles are never counted as kept ones (too high a
kept size could make the engine drop every kept tile); the kept size can come out up to about 2 KB a saved tile low, so the
store can grow past its cap by that much for each saved tile. A store with another page size keeps the engine's own sum. With no saved area,
the page count is up to 5% above the engine's sum for big tiles and up to about 40% for small ones (it counts SQLite's own
room too), so a full store drops that much of its oldest tiles once after the update.

## Checks

- `test/store.py` runs both queries, read from the engine's source, on a 500 MB store: the size within 6%, at least 10
  times fewer reads (4 times with a 100 MB saved area). It fails on the original. 26 saved-area-only store shapes (tile
  lengths in bands, fixed, skewed, long etags, random order, two areas, resources, saved tiles left among evicted ones) must
  never count a saved tile as kept, and at most 2.5 KB under (the first try's flat 900 B was off by -729 to +1,736 B).
- `test/run.sh` builds `test/harness.cpp` against the engine's own headers and runs the original and the patched code
  side by side: 300 random tile sets and 400 edge sets (the world's last column, zoom 0-2, wraps -1 to 1, overscaled
  tiles; asserts on) must give the same tiles in the same order, and the freeze case must take under
  5 ms (it fails on the original). The "Map engine" workflow runs it on both engines' source.
- The apps check each engine file's sha256 before every build (Package.swift checksum, `checkMapLibre` in
  android-app/plugins/TrailMap/android/build.gradle), as before.

## Building

`.github/workflows/engine.yml` ("Map engine", run by hand or on a pull request labelled engine-build; other pull requests run only the check) clones each source at its fixed commit, applies the patch, builds with the
same commands as the source's own release workflow (Bazel for iPhone, make + Gradle for Android), and commits the
results to the `engine-builds` branch with their debug symbols. The run's summary has the lines for the apps' pins.
Raise `TF_REV` there for any new patch. Both engines are BSD-2-Clause; the licence goes inside each file.
