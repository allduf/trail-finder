import Foundation
import MapLibre
import simd

// The sky over the 3D map: a blue sky, paler toward the horizon, in every sport and on every base map, as on the website
// (map3d.js "sky": the same two colours and the same blend). The map engine draws no sky of its own: the background's
// cream or pale grey showed there (alex 2026-12-22, Fishing: "Should we put the sky blue?", his pick "Stronger blue").
// Drawn right after the ground, under every name, line and pin, and only where no ground is: at the far end of the
// depth, so a mountain always hides it. Android's is the same (air_cable.cpp, Sky): keep the numbers in step.
final class SkyLayer: AirCableLayer {
    static let id = "tf-sky"
    private static let top = SIMD4<Float>(0x5d, 0x9b, 0xe0, 255) / 255, low = SIMD4<Float>(0xd8, 0xe6, 0xf2, 255) / 255
    private static let blend = 0.5      // full blue a quarter of the screen above the horizon (the website's "sky-horizon-blend")
    private static let haze = (full: 1.0, end: 1.6)   // the ground stops short of the horizon: pale haze over the gap, faded out well below it

    static func add(to style: MLNStyle) {
        guard style.layer(withIdentifier: id) == nil, let ground = style.layers.first(where: { $0 is MLNBackgroundStyleLayer }) else { return }
        style.insertLayer(SkyLayer(identifier: id), above: ground)
    }

    // The horizon's height on the screen (-1 the bottom, 1 the top): where the flat ground straight ahead ends, far away.
    // nil looking straight down.
    static func horizon(_ m: simd_double4x4) -> Double? {
        let x = m.columns.0.w, y = m.columns.1.w, w = x * x + y * y
        guard w > 1e-6 else { return nil }
        return (m.columns.0.y * x + m.columns.1.y * y) / w
    }

    override func draw(in mapView: MLNMapView, with context: MLNStyleLayerDrawingContext) {
        guard let enc = renderEncoder, let h = SkyLayer.horizon(AirCableLayer.mat(context.projectionMatrix)), h - SkyLayer.haze.end < 1 else { return }
        var rows: [(y: Double, c: SIMD4<Float>)] = [(h - SkyLayer.haze.end, .zero), (h - SkyLayer.haze.full, SkyLayer.low)]
        for i in 0...12 {
            let t = Double(i) / 12
            rows.append((h + t * SkyLayer.blend, simd_mix(SkyLayer.top, SkyLayer.low, SIMD4(repeating: Float((1 - t) * (1 - t))))))
        }
        if h + SkyLayer.blend < 1 { rows.append((1, SkyLayer.top)) }
        var v: [Vertex] = []
        for (a, b) in zip(rows, rows.dropFirst()) where b.y > -1 && a.y < 1 {
            let at = { (x: Float, r: (y: Double, c: SIMD4<Float>)) in Vertex(p: SIMD4(x, Float(r.y), 1, 1), c: r.c) }
            v += [at(-1, a), at(1, a), at(-1, b), at(1, a), at(1, b), at(-1, b)]
        }
        submit(v, enc)
    }
}
