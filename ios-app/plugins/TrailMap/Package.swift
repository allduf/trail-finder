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
        // 2026-12-16 it is OUR build of that same source with two fixes (engine/maplibre: the Skiing 3D watchdog freeze in
        // TilePyramid::update, and a map store that opens without reading itself whole), made by the "Map engine" workflow and read from one fixed commit of the engine-builds
        // branch. Only the alex-only "Native map (test)" and "Native 3D (test)" screens use it. sha256 also in
        // vendor/SOURCES.md.
        .binaryTarget(
            name: "MapLibre",
            url: "https://raw.githubusercontent.com/allduf/trail-finder/f559f5648479aaa79baf8b7d3d5f465855dbb28d/ios/glassing-terrain-20261109-337f1b4ba8a3-tf4/MapLibre.dynamic.xcframework.zip",
            checksum: "ddb812b2e643148b553c6c929f1fcb3e6944e7a13ae952b5870128d6bfea9475"
        )
    ]
)
