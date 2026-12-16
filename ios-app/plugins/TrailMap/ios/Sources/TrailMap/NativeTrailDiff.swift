import Capacitor
import Foundation
import MapLibre

// Only the trails that changed (alex 2026-12-11, "Speed up trails in native 3D"): the page (native-map.js) sent the
// whole 0.7-1.5 MB of trails around the view each time one came or went, and the iPhone read all of it again. From this
// build on it sends what changed: addLines / addDots ("k<tab>feature" a line: k is the page's number for that trail, one
// already here is replaced), gone ("k,k,..." taken off), reset (start from nothing) and dashes as before. The screen
// keeps the trails it has, already read, and reads only the new ones. This entry only tells the page this build can
// (TrailMap.features has "trailDiff"). Same as Android's NativeTrailDiff.java.
final class NativeTrailDiff: NativeLayer {
    let key = "trailDiff"
    func added(to style: MLNStyle, screen: TrailMapScreen) {}
    func setData(_ json: String, style: MLNStyle?) {}

    // What the page sent with open() or update(): the whole text (diff false: older pages) or the changes.
    struct Sent {
        let diff: Bool, reset: Bool
        let lines: String, dots: String, addLines: String, addDots: String, gone: String, dashes: String
        init(_ c: CAPPluginCall) {
            diff = c.getBool("diff") ?? false; reset = c.getBool("reset") ?? false
            lines = c.getString("lines") ?? ""; dots = c.getString("dots") ?? ""
            addLines = c.getString("addLines") ?? ""; addDots = c.getString("addDots") ?? ""
            gone = c.getString("gone") ?? ""; dashes = c.getString("dashes") ?? ""
        }
    }

    // The trails the screen has, by the page's number, read once. Used only on its own queue (one change at a time, in
    // the order sent); shapes() gives them in the page's order (lowest first: the flat map's own drawing order).
    final class Store {
        let queue = DispatchQueue(label: "ca.trailfinderapp.trails", qos: .userInitiated)
        private var lines: [Int: MLNShape & MLNFeature] = [:], dots: [Int: MLNShape & MLNFeature] = [:]
        func whole(_ s: Sent) -> (MLNShape?, MLNShape?) {
            lines = [:]; dots = [:]
            return (Store.read(s.lines), Store.read(s.dots))
        }
        func apply(_ s: Sent) -> (MLNShape?, MLNShape?) {
            if s.reset { lines = [:]; dots = [:] }
            for k in s.gone.split(separator: ",") { if let n = Int(k) { lines[n] = nil; dots[n] = nil } }
            Store.put(&lines, s.addLines)
            Store.put(&dots, s.addDots)
            return (Store.collection(lines), Store.collection(dots))
        }
        private static func read(_ json: String) -> MLNShape? {
            guard !json.isEmpty, let data = json.data(using: .utf8) else { return nil }
            return try? MLNShape(data: data, encoding: String.Encoding.utf8.rawValue)
        }
        // "k<tab>feature" lines, read together as one collection (each feature carries its own k too, as on the line).
        // Should MapLibre refuse the batch, each line is read on its own, so one it can't read doesn't lose the others.
        private static func put(_ into: inout [Int: MLNShape & MLNFeature], _ text: String) {
            guard !text.isEmpty else { return }
            let rows = text.split(separator: "\n", omittingEmptySubsequences: true).compactMap { line -> (Int, Substring)? in
                guard let tab = line.firstIndex(of: "\t"), let k = Int(line[..<tab]) else { return nil }
                return (k, line[line.index(after: tab)...])
            }
            var body = ""
            body.reserveCapacity(text.utf8.count + 48)
            body += "{\"type\":\"FeatureCollection\",\"features\":["
            for (n, row) in rows.enumerated() { if n > 0 { body += "," }; body += row.1 }
            body += "]}"
            let found = features(read(body))
            if found.count == rows.count {
                for (n, f) in found.enumerated() { into[(f.attribute(forKey: "k") as? NSNumber)?.intValue ?? rows[n].0] = f }
                return
            }
            for (k, json) in rows { if let f = features(read("{\"type\":\"FeatureCollection\",\"features\":[" + json + "]}")).first { into[k] = f } }
        }
        private static func features(_ shape: MLNShape?) -> [MLNShape & MLNFeature] {
            (shape as? MLNShapeCollectionFeature)?.shapes ?? ((shape as? MLNShape & MLNFeature).map { [$0] } ?? [])
        }
        private static func collection(_ m: [Int: MLNShape & MLNFeature]) -> MLNShape {
            MLNShapeCollectionFeature(shapes: m.keys.sorted().compactMap { m[$0] })
        }
    }
}
