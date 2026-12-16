// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "TrailMap",
    platforms: [.iOS(.v15)],
    products: [
        .library(name: "TrailMap", targets: ["TrailMap"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", "8.0.0"..<"9.0.0"),
    ],
    targets: [
        .target(
            name: "TrailMap",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                "MapLibre"
            ],
            path: "ios/Sources/TrailMap"
        ),
        // MapLibre Native (free, open, no key) with 3D mountains: the official one has none yet (maplibre-native issue
        // #252), so this is a community build of its feature/terrain-3d branch, NOT an official MapLibre release
        // (github.com/kaiuhl/maplibre-native, release glassing-terrain-20261109-337f1b4ba8a3, 2026-11-09). Since
        // 2026-12-16 it is OUR build of that same source with one fix (engine/maplibre: the Skiing 3D watchdog freeze in
        // TilePyramid::update), made by the "Map engine" workflow and read from one fixed commit of the engine-builds
        // branch. Only the alex-only "Native map (test)" and "Native 3D (test)" screens use it. sha256 also in
        // vendor/SOURCES.md.
        .binaryTarget(
            name: "MapLibre",
            url: "https://raw.githubusercontent.com/allduf/trail-finder/ce846c3861f0c32662afad61cc5a8645c68495eb/ios/glassing-terrain-20261109-337f1b4ba8a3-tf1/MapLibre.dynamic.xcframework.zip",
            checksum: "dd8d36694ec27a34707fb7f135bac063bab28a774c959f0b360a531a26126ec4"
        )
    ]
)
