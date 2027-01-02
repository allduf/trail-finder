# Our own MapLibre Native engines

The native 3D map in the iPhone and Android apps (the TrailMap plugin) draws with MapLibre Native. Since 2026-12-16 the
apps use our own builds of the same two community terrain engines they used before, with four fixes of ours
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
500 MB (MapMemory.swift / .java): about 40,000 reads. With no saved area (the home area and saved maps are by choice),
every tile in the store is a kept one, so the patch takes the size from SQLite's own page counts: 12 reads. The page count
is up to 5% above the engine's sum for big tiles and up to about 40% for small ones (it counts SQLite's own room too, as
the engine's running count already does), so a full store drops that much of its oldest tiles once after the update. With
a saved area the engine's own sum stays: three estimates of the saved tiles' share were tried and second looks broke each
one, and too high a kept size makes the engine drop every kept tile. Since tf4 (alex 2026-11-30: "i dont want anything to
take more than 2sec") that sum is read from an index on the very same expression, made once at the first start with a saved
area: the same number to the byte, about 100 reads and not 40,000. That first start is as slow as before. It needs SQLite
3.43 or later (checked: 3.43 and 3.45 use the index, 3.39 reads the store as before): Android's is 3.45 (inside the engine),
the iPhone's comes with iOS, so on iOS 16 no index is made and the start stays as it was.

## The third fix: `center-altitude.patch`

alex, December 2026: soft photos near you in tilted 3D. When the map is tilted, MapLibre keeps full detail round the point
at the middle of the screen, but it looked for that point at sea level. Over high ground that lies height x tan(tilt) too
far ahead (3.5 km for 2,000 m at 60 degrees, 7.5 km at 75), so the ground looked at got coarse squares, and many
full-detail squares were asked far away. The patch takes the point at the height the map already knows for the ground
there. Counted with the engine's own code on an iPhone-size screen, for one layer of photos (8 squares, x1.5):

| Ground | Tilt, zoom | Zoom of the photo at the middle | Squares asked |
| --- | --- | --- | --- |
| Sea level | any | unchanged | unchanged |
| 700 m | 75, 14.6 | 16, as before | 94 -> 56 |
| 2,000 m | 75, 14.6 | 13 -> 16 | 150 -> 58 |
| 2,000 m | 80, 14.6 | 12 -> 16 | 201 -> 58 |

Only the default detail mode changes; the terrain's own squares (Adaptive) stay as they were.

## The fourth fix: `quick-open.patch`

alex's iPhone in Low Power Mode, 2027-01-01: Skiing's map took 5 to 6 s to come, with 46 of its 47 pictures already on the
phone (1.6 s with Low Power Mode off). Two causes in the engine:

- The threads that read the kept pictures and download the others ran at the system's low "Utility" level (nice 19 on
  Android), which the phone slows down in Low Power Mode. They now run one step under the screen and touches
  (UserInitiated; nice 4).
- Every picture read was marked "used now" in the store with a write of its own, through to the disk (about 17 KB), and the
  next picture waited behind it. A picture marked in the last 3 days is now only read. When the store is full the oldest
  still go first, counted to within 3 days.

## Checks

- `test/cover.sh` builds the engine's own tile cover and camera code (not a copy), as it is and patched, and looks at 96
  views: the ground at the middle of the screen must have a full-detail square at any height, nothing may change at sea
  level, nor for the terrain's own squares. `cover.sh orig` shows it failing on the engine as it was. Runs on both engines.

- `test/store.py` runs the engine's code and the patched one, read from the engine's source, on a 500 MB store: with no
  saved area the size within 6% in at least 100 times fewer reads; with a 100 MB saved area, or a saved font only, the
  engine's own sum to the byte, from the index; once the saved area is deleted, the page counts again; a store made again
  gets its index again; reading a kept tile writes no more than before. It fails on the original.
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
