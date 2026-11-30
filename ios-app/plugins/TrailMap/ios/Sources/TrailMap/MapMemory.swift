import Foundation
import MapLibre

// How much map the iPhone keeps after it's seen (alex 2026-11-29: "make the app a bit bigger so it lag less on the phone
// when the signal is weak"). MapLibre keeps the map pictures, heights and data it downloads in its own store and uses
// them again before the network; its default is 50 MB, which a day of moving around one area fills, so places seen
// last week downloaded again. Up to 500 MB now, oldest dropped first, smaller when the phone is short of space.
// Saved offline areas (NativeOffline.swift) are kept apart and never count toward it. Set once per app start.
enum MapMemory {
    private static var done = false
    static let big: UInt = 500 * 1024 * 1024, mid: UInt = 200 * 1024 * 1024, small: UInt = 50 * 1024 * 1024

    // The size for this much free space: 500 MB with over 4 GB free, 200 MB with over 1.5 GB, else MapLibre's own 50 MB.
    static func size(free: Int64) -> UInt {
        free > 4_000_000_000 ? big : free > 1_500_000_000 ? mid : small
    }

    static func setUp() {
        guard !done else { return }
        done = true
        let home = URL(fileURLWithPath: NSHomeDirectory())
        let free = (try? home.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]))?.volumeAvailableCapacityForImportantUsage ?? 0
        MLNOfflineStorage.shared.setMaximumAmbientCacheSize(size(free: free)) { _ in }
    }
}
