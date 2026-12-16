Trail Finder's own builds of MapLibre Native (BSD-2-Clause) with the patch in engine/maplibre on main, made by
the "Map engine" workflow. The apps read them from one fixed commit of this branch and check their sha256.
ios/: MapLibre.dynamic.xcframework.zip (+ debug symbols when under 95 MB). org/: Maven repository for
Android. Larger debug symbols stay in the run's artifacts (90 days).
