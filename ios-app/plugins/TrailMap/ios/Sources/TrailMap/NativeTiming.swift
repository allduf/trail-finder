import Foundation
import MapLibre
import QuartzCore
import UIKit

// Where the phone's own map spends its time before it is drawn (alex 2026-12-21, the 2-second rule: alex's iPhone drew
// its map in 3.3 s typical, 1.3 s on Dec 7-8, and the page alone can't see why). From this build on:
//   - open() answers with times: ms from the moment open() reached the app to: style (the map style loaded), ask (the
//     first map picture asked for), askNet (the first asked from the network), tile (the first picture in), frame (the
//     first frame drawn), full (the first frame with everything in: MapLibre's fully rendered, which also waits for the
//     heights and the shading), ready (the open answered as drawn); cache / net / err: pictures in from the phone's
//     cache, from the network, failed, until then.
//   - a sport switch: the page sends the key "timing" with "switch" once it has sent the new sport's style and first
//     trails (or 1.5 s after the tap with no trail change), and the map sends "drawnTimes" { kind: "switch", style (when
//     a new style was still loading), trails (those trails on the map), frame, full, cache, net, err } with the first
//     frame with all of it in, or after 10 s with late: true. The page counts the switch from the tap. "switch:n" numbers
//     it (n comes back), so a late answer is never counted for the next switch. "Those trails" are what the page had
//     sent by then: trails still coming from the network after that are not waited for.
// Only timings: nothing on the map changes. This entry tells the page this build can (TrailMap.features has "timing");
// the screen takes the key itself (TrailMapScreen.setLayer). Same as Android's NativeTiming.java.
final class NativeTiming: NativeLayer {
    let key = "timing"
    func added(to style: MLNStyle, screen: TrailMapScreen) {}
    func setData(_ json: String, style: MLNStyle?) {}

    // One open or one switch at a time; each mark is kept the first time only. Tile news can come from MapLibre's own
    // threads, hence the lock.
    final class Clock {
        private let lock = NSLock()
        private var t0 = CACurrentMediaTime()
        private var marks: [String: Int] = [:]
        private var counts: [String: Int] = ["cache": 0, "net": 0, "err": 0]
        private var kindNow = "open"
        private var active = true   // false once nobody reads the times (stop): tile news no longer counted
        var kind: String { lock.lock(); defer { lock.unlock() }; return kindNow }
        func start(_ k: String, at t: CFTimeInterval = CACurrentMediaTime()) {
            lock.lock(); kindNow = k; t0 = t; marks = [:]; counts = ["cache": 0, "net": 0, "err": 0]; active = true; lock.unlock()
        }
        func stop() { lock.lock(); active = false; lock.unlock() }
        func mark(_ name: String) {
            lock.lock(); if marks[name] == nil { marks[name] = Int((CACurrentMediaTime() - t0) * 1000) }; lock.unlock()
        }
        func has(_ name: String) -> Bool { lock.lock(); defer { lock.unlock() }; return marks[name] != nil }
        func tile(_ op: MLNTileOperation) {
            lock.lock(); defer { lock.unlock() }
            guard active else { return }
            let ms = Int((CACurrentMediaTime() - t0) * 1000)
            switch op {
            case .requestedFromCache: if marks["ask"] == nil { marks["ask"] = ms }
            case .requestedFromNetwork:
                if marks["ask"] == nil { marks["ask"] = ms }
                if marks["askNet"] == nil { marks["askNet"] = ms }
            case .loadFromCache: if marks["tile"] == nil { marks["tile"] = ms }; counts["cache", default: 0] += 1
            case .loadFromNetwork: if marks["tile"] == nil { marks["tile"] = ms }; counts["net", default: 0] += 1
            case .error: counts["err", default: 0] += 1
            default: break
            }
        }
        func snapshot() -> [String: Any] {
            lock.lock(); defer { lock.unlock() }
            var r: [String: Any] = ["kind": kindNow]
            marks.forEach { r[$0.key] = $0.value }
            counts.forEach { r[$0.key] = $0.value }
            return r
        }
    }
}

#if DEBUG
// For the tests only (ios-test/, scripts/side-by-side/signal.mjs "fresh"), never in a tester's build: which pictures the
// opening map still waits for, and how far the phone's own download steps got (s started, n answered by the network,
// d handed to MapLibre). A brand-new phone's first Skiing map took 17 s in 2 of 3 runs (2026-12-24).
enum OpenDiag {
    private static let lock = NSLock()
    private static var pending: [String: Set<String>] = [:], done: [String: Int] = [:], steps: [String: Int] = [:], runLoops: Set<String> = []
    static func tile(_ source: String, _ k: String, _ op: MLNTileOperation) {
        lock.lock(); defer { lock.unlock() }
        switch op {
        case .requestedFromCache, .requestedFromNetwork: pending[source, default: []].insert(k)
        case .endParse, .error: if pending[source]?.remove(k) != nil { done[source, default: 0] += 1 }
        case .cancelled: pending[source]?.remove(k)
        default: break
        }
    }
    static func step(_ s: String) { lock.lock(); steps[s, default: 0] += 1; lock.unlock() }
    static func started(_ s: String, _ modes: [String]) {
        let q = String(cString: __dispatch_queue_get_label(nil))
        lock.lock(); steps[s, default: 0] += 1; runLoops.insert("\(s) \(Thread.current.name ?? "") \(q) \(modes.joined(separator: "+"))\(RunLoop.current.currentMode == nil ? " (no mode)" : "")"); lock.unlock()
    }
    static func reset() { lock.lock(); pending = [:]; done = [:]; steps = [:]; lock.unlock() }
    static func snapshot() -> [String: Any] {
        lock.lock(); defer { lock.unlock() }
        return ["pending": pending.filter { !$0.value.isEmpty }.mapValues { Array($0.sorted().prefix(12)) }, "done": done, "steps": steps, "loops": Array(runLoops).sorted(),
                "active": Thread.isMainThread ? UIApplication.shared.applicationState.rawValue : -1]
    }
}
#endif
