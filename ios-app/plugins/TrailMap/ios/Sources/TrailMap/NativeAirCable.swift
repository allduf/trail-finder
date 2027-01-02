import Foundation
import MapLibre
import MetalKit
import simd

// Lifts hanging in the air as a real thin cable (alex 2026-12-19, his pick "Real 3D line (new app build)": the raised
// blocks of NativeAirLifts still read as a row of boxes on his iPhone). The page (native-air-cable.js) sends "aircable"
// once, and again when the lifts change: each lift's cable, towers and chairs, heights in metres above sea over the
// ground this map draws. They are drawn here with Metal, as thin lines a few points wide at those heights (stretched
// like the mountains), hidden behind the mountains by the terrain's own depth, under the dots and pins. Blocks are no
// longer sent to a build that has this key (native-air-lifts.js), and the lift's line on the ground stays under it,
// thin, and takes the taps (native-map.js). An empty set takes them off. Nothing is drawn until the page sends some.
final class NativeAirCable: NativeLayer {
    let key = "aircable"
    private weak var screen: TrailMapScreen?
    private var lifts: [AirCableLayer.Lift] = []
    private var round = 0
    private weak var layer: AirCableLayer?

    func added(to style: MLNStyle, screen: TrailMapScreen) {
        self.screen = screen
        add(style)
    }
    func setData(_ json: String, style: MLNStyle?) {
        round += 1
        let r = round
        DispatchQueue.global(qos: .userInitiated).async {
            let l = AirCableLayer.parse(json)
            DispatchQueue.main.async {
                guard r == self.round else { return }
                self.lifts = l
                if let layer = self.layer, layer.style != nil { layer.lifts = l; layer.setNeedsDisplay() }
                else if let style = self.screen?.readyStyle { self.add(style) }
            }
        }
    }
    private func add(_ style: MLNStyle) {
        guard !lifts.isEmpty, style.layer(withIdentifier: "tf-air-cable") == nil else { return }
        let l = AirCableLayer(identifier: "tf-air-cable")
        l.lifts = lifts
        l.minimumZoomLevel = 10
        if let d = style.layer(withIdentifier: "tf-dots") { style.insertLayer(l, below: d) } else { style.addLayer(l) }
        layer = l
    }
}

class AirCableLayer: MLNCustomStyleLayer {   // (NativeSky.swift draws the sky with the same shader and buffers)
    struct Lift {
        var color: SIMD4<Float>
        var cabin: Bool
        var p: [SIMD4<Double>]   // the cable: mercator x, y (0...1), metres above sea, metres above the ground
        var t: [SIMD4<Double>]   // the towers: x, y, foot m, top m
        var s: [SIMD4<Double>]   // the chairs or cabins: x, y, m (the cable there), metres above the ground
        var lo = SIMD4<Double>(repeating: .infinity), hi = SIMD4<Double>(repeating: -.infinity)   // its box (x, y, m, up)
    }
    var lifts: [Lift] = []

    struct Vertex { var p: SIMD4<Float>; var c: SIMD4<Float> }
    private var pipeline: MTLRenderPipelineState?
    private var depth: MTLDepthStencilState?
    private var buffers: [MTLBuffer] = []
    private var frame = 0
    private var device: MTLDevice?

    static func merc(_ lng: Double, _ lat: Double) -> (Double, Double) {
        let s = sin(max(-85.0511, min(85.0511, lat)) * .pi / 180)
        return ((lng + 180) / 360, 0.5 - log((1 + s) / (1 - s)) / (4 * .pi))
    }
    static func colour(_ hex: String) -> SIMD4<Float> {
        var h = hex.trimmingCharacters(in: .whitespaces)
        if h.hasPrefix("#") { h.removeFirst() }
        if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return SIMD4(0.88, 0.19, 0.19, 1) }
        return SIMD4(Float((v >> 16) & 255) / 255, Float((v >> 8) & 255) / 255, Float(v & 255) / 255, 1)
    }
    static func parse(_ json: String) -> [Lift] {
        guard let d = json.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
              let ls = o["lifts"] as? [[String: Any]] else { return [] }
        func nums(_ v: Any?) -> [Double] { (v as? [Any])?.compactMap { ($0 as? NSNumber)?.doubleValue } ?? [] }
        var out: [Lift] = []
        for l in ls {
            let p = nums(l["p"]), t = nums(l["t"]), s = nums(l["s"])
            guard p.count >= 8, p.count % 4 == 0 else { continue }
            var cable: [SIMD4<Double>] = []
            for i in stride(from: 0, to: p.count, by: 4) { let m = merc(p[i], p[i + 1]); cable.append(SIMD4(m.0, m.1, p[i + 2], p[i + 3])) }
            var towers: [SIMD4<Double>] = []
            if t.count % 4 == 0 { for i in stride(from: 0, to: t.count, by: 4) { let m = merc(t[i], t[i + 1]); towers.append(SIMD4(m.0, m.1, t[i + 2], t[i + 3])) } }
            var chairs: [SIMD4<Double>] = []
            if s.count % 4 == 0 { for i in stride(from: 0, to: s.count, by: 4) { let m = merc(s[i], s[i + 1]); chairs.append(SIMD4(m.0, m.1, s[i + 2], s[i + 3])) } }
            var lift = Lift(color: colour(l["c"] as? String ?? ""), cabin: (l["kd"] as? String ?? "") != "chair", p: cable, t: towers, s: chairs)
            for q in cable { lift.lo = simd_min(lift.lo, q); lift.hi = simd_max(lift.hi, q) }
            for q in towers { lift.lo = simd_min(lift.lo, SIMD4(q.x, q.y, q.z, 0)); lift.hi = simd_max(lift.hi, SIMD4(q.x, q.y, q.w, q.w - q.z)) }
            out.append(lift)
        }
        return out
    }

    private var lib: MTLLibrary?
    private static var compiled: (dev: MTLDevice, lib: MTLLibrary)?   // (didMove runs on the main thread)
    private var made: [UInt] = []
    private weak var view: MTKView?

    override func didMove(to mapView: MLNMapView) {
        let res = mapView.backendResource()
        guard let dev = res.device else { return }
        device = dev
        view = res.mtkView
        if let kept = AirCableLayer.compiled, kept.dev === dev { lib = kept.lib; return }   // compiled once: a style loads with it at once
        let src = """
        #include <metal_stdlib>
        using namespace metal;
        struct V { float4 p; float4 c; };
        struct R { float4 p [[position]]; float4 c; };
        vertex R tfCableV(uint i [[vertex_id]], const device V* v [[buffer(0)]]) { R r; r.p = v[i].p; r.c = v[i].c; return r; }
        fragment float4 tfCableF(R in [[stage_in]]) { return in.c; }
        """
        lib = try? dev.makeLibrary(source: src, options: nil)
        if let lib { AirCableLayer.compiled = (dev, lib) }
    }
    override func willMove(from mapView: MLNMapView) {
        pipeline = nil; depth = nil; buffers = []; device = nil; lib = nil; made = []
    }
    // The pipeline for the pass the map draws in: its colour, depth and stencil formats and samples (from the pass
    // itself when known, else the map view's, else MapLibre's own depth32Float_stencil8), made again only if they change.
    private func ready() -> Bool {
        guard let device, let lib else { return false }
        let pass = renderPassDesc, colourTex = pass?.colorAttachments[0].texture
        let colour = colourTex?.pixelFormat ?? view?.colorPixelFormat ?? .bgra8Unorm
        let samples = colourTex?.sampleCount ?? max(1, view?.sampleCount ?? 1)
        let dz = pass?.depthAttachment.texture?.pixelFormat ?? .depth32Float_stencil8
        let st = pass?.stencilAttachment.texture?.pixelFormat ?? (dz == .depth32Float_stencil8 ? dz : .invalid)
        let key = [colour.rawValue, dz.rawValue, st.rawValue, UInt(samples)]
        if pipeline != nil, key == made { return true }
        let d = MTLRenderPipelineDescriptor()
        d.vertexFunction = lib.makeFunction(name: "tfCableV")
        d.fragmentFunction = lib.makeFunction(name: "tfCableF")
        d.colorAttachments[0].pixelFormat = colour
        d.colorAttachments[0].isBlendingEnabled = true
        d.colorAttachments[0].sourceRGBBlendFactor = .one
        d.colorAttachments[0].destinationRGBBlendFactor = .oneMinusSourceAlpha
        d.colorAttachments[0].sourceAlphaBlendFactor = .one
        d.colorAttachments[0].destinationAlphaBlendFactor = .oneMinusSourceAlpha
        d.depthAttachmentPixelFormat = dz
        d.stencilAttachmentPixelFormat = st
        d.rasterSampleCount = samples
        guard let p = try? device.makeRenderPipelineState(descriptor: d) else { pipeline = nil; return false }
        let z = MTLDepthStencilDescriptor()
        z.depthCompareFunction = dz == .invalid ? .always : .lessEqual   // behind a mountain: hidden by the terrain's depth
        z.isDepthWriteEnabled = false
        depth = device.makeDepthStencilState(descriptor: z)
        pipeline = p; made = key
        return true
    }

    override func draw(in mapView: MLNMapView, with context: MLNStyleLayerDrawingContext) {
        guard !lifts.isEmpty, let enc = renderEncoder, ready() else { return }
        // Tile coordinates of one tile the terrain draws (0...8192, z the elevation in metres: MLNTerrainTile), or the
        // world in points at this zoom with the flat map's matrix when there's no terrain (then heights over the ground).
        let ter = terrain
        var m: simd_double4x4, scale: Double, ox = 0.0, oy = 0.0, ex = 1.0, flat = false
        if let ter, ter.tiles.isEmpty { return }   // terrain on, none drawn yet (first frames): no heights to stand on
        if let ter, let tile = ter.tiles.first(where: { $0.wrap == 0 }) ?? ter.tiles.first {
            m = AirCableLayer.mat(tile.matrix)
            let n = pow(2.0, Double(tile.zoomLevel))
            scale = n * 8192; ox = (Double(tile.x) + Double(tile.wrap) * n) * 8192; oy = Double(tile.y) * 8192
            ex = Double(ter.exaggeration)
        } else {
            m = AirCableLayer.mat(context.projectionMatrix)
            scale = 512 * pow(2.0, context.zoomLevel); flat = true
        }
        let w = max(1.0, Double(context.size.width)), h = max(1.0, Double(context.size.height))
        let zoom = context.zoomLevel
        // widths in points: the cable a little thicker close up, the towers thicker than the cable
        let cw = max(1.4, min(3.2, 1.4 + (zoom - 12) * 0.45)), tw = cw + 0.8
        let dark = SIMD4<Float>(0.18, 0.21, 0.24, 1)
        var v: [Vertex] = []
        v.reserveCapacity(4096)
        func clip(_ x: Double, _ y: Double, _ zAsl: Double, _ up: Double) -> SIMD4<Double> {
            let px = x * scale - ox, py = y * scale - oy, pz = flat ? up : zAsl * ex
            return m * SIMD4(px, py, pz, 1)
        }
        func seg(_ a: SIMD4<Double>, _ b: SIMD4<Double>, _ width: Double, _ c: SIMD4<Float>) {
            guard a.w > 1e-6, b.w > 1e-6 else { return }
            let na = SIMD2(a.x / a.w, a.y / a.w), nb = SIMD2(b.x / b.w, b.y / b.w)
            if (na.x < -1.3 && nb.x < -1.3) || (na.x > 1.3 && nb.x > 1.3) || (na.y < -1.3 && nb.y < -1.3) || (na.y > 1.3 && nb.y > 1.3) { return }
            var d = SIMD2((nb.x - na.x) * w, (nb.y - na.y) * h)
            let l = (d.x * d.x + d.y * d.y).squareRoot()
            d = l > 1e-9 ? d / l : SIMD2(1, 0)
            let off = SIMD2(-d.y * width / w, d.x * width / h)   // half the width each side, in clip units per w
            let a0 = SIMD4(a.x + off.x * a.w, a.y + off.y * a.w, a.z, a.w), a1 = SIMD4(a.x - off.x * a.w, a.y - off.y * a.w, a.z, a.w)
            let b0 = SIMD4(b.x + off.x * b.w, b.y + off.y * b.w, b.z, b.w), b1 = SIMD4(b.x - off.x * b.w, b.y - off.y * b.w, b.z, b.w)
            let fa0 = SIMD4<Float>(a0), fa1 = SIMD4<Float>(a1), fb0 = SIMD4<Float>(b0), fb1 = SIMD4<Float>(b1)
            v.append(Vertex(p: fa0, c: c)); v.append(Vertex(p: fa1, c: c)); v.append(Vertex(p: fb0, c: c))
            v.append(Vertex(p: fa1, c: c)); v.append(Vertex(p: fb1, c: c)); v.append(Vertex(p: fb0, c: c))
        }
        // How big things look at a spot against the middle of the map: one point there (at this zoom) measured on screen,
        // the longest of four ways across (east, north and the two between, so the map's turn hardly counts). About 1 near
        // the middle, less farther up a tilted map.
        func near(_ x: Double, _ y: Double, _ zAsl: Double, _ up: Double) -> Double {
            let k = 1 / (512 * pow(2.0, zoom)), r = k * 0.7071
            let c = clip(x, y, zAsl, up)
            guard c.w > 1e-6 else { return 0 }
            let cx = c.x / c.w, cy = c.y / c.w
            var best = 0.0
            for (dx, dy) in [(k, 0.0), (0.0, k), (r, r), (r, -r)] {
                let e = clip(x + dx, y + dy, zAsl, up)
                if e.w > 1e-6 { best = max(best, hypot((e.x / e.w - cx) * w / 2, (e.y / e.w - cy) * h / 2)) }
            }
            return best
        }
        // A lift whose whole box is off one side of the screen (all eight corners in front of the camera) is skipped.
        func offScreen(_ l: Lift) -> Bool {
            var left = true, right = true, below = true, above = true
            for i in 0..<8 {
                let x = i & 1 == 0 ? l.lo.x : l.hi.x, y = i & 2 == 0 ? l.lo.y : l.hi.y
                let c = i & 4 == 0 ? clip(x, y, l.lo.z, l.lo.w) : clip(x, y, l.hi.z, l.hi.w)
                if c.w <= 1e-6 { return false }
                let nx = c.x / c.w, ny = c.y / c.w
                left = left && nx < -1.1; right = right && nx > 1.1; below = below && ny < -1.1; above = above && ny > 1.1
            }
            return left || right || below || above
        }
        // The ground under a lift has come: five points along it, and each one whose ground is on screen lies in a 3D square
        // drawn with its heights (a square still waiting for them has a 1 x 1 height picture, at sea level). Until then the
        // lift would stand in the sky (alex's iPhone, 2026-12-22 8:54 AM, turning from Blackcomb to Whistler Mountain).
        // Ends off the screen don't count: no square is drawn there, and the rest of the lift still shows.
        let squares = (ter?.tiles ?? []).filter { $0.demTexture.width > 1 }.map { t -> (Double, Double, Double) in
            let n = pow(2.0, Double(t.zoomLevel))
            return (n, Double(t.x) + Double(t.wrap) * n, Double(t.y))
        }
        func grounded(_ l: Lift) -> Bool {
            if flat { return true }
            return (0...4).allSatisfy { k in
                let q = l.p[(l.p.count - 1) * k / 4], c = clip(q.x, q.y, q.z - q.w, 0)
                if c.w <= 1e-6 || abs(c.x) > c.w * 0.95 || abs(c.y) > c.w * 0.95 { return true }
                return squares.contains { floor(q.x * $0.0) == $0.1 && floor(q.y * $0.0) == $0.2 }
            }
        }
        for lift in lifts where !offScreen(lift) && grounded(lift) {
            var prev: SIMD4<Double>? = nil
            for q in lift.p {
                let c = clip(q.x, q.y, q.z, q.w)
                if let p = prev { seg(p, c, cw, lift.color) }
                prev = c
            }
            for t in lift.t { seg(clip(t.x, t.y, t.z, 0), clip(t.x, t.y, t.w, t.w - t.z), tw, dark) }
            if zoom >= 14 {
                // each chair or cabin: a short hanger from the cable, then the seat or the cabin under it
                let hang = lift.cabin ? 1.5 : 1.8, body = lift.cabin ? 2.6 : 1.4, bw = max(2.0, min(6.0, (lift.cabin ? 2.6 : 1.8) * pow(2.0, zoom - 15)))
                for s in lift.s {
                    let top = clip(s.x, s.y, s.z, s.w), mid = clip(s.x, s.y, s.z - hang, s.w - hang), bot = clip(s.x, s.y, s.z - hang - body, s.w - hang - body)
                    // Narrower the farther it hangs: far up a tilted map the chairs kept the width of close ones and piled up
                    // into black scribbles along the cable (alex's iPhone, Tremblant, 2027-01-01 11:54 PM). Too small to see:
                    // left out.
                    let seen = bw * min(1, near(s.x, s.y, s.z - hang, s.w - hang))
                    if seen < 1 { continue }
                    seg(top, mid, 0.6, dark)
                    seg(mid, bot, seen, dark)
                }
            }
        }
        submit(v, enc)
    }
    // Draws triangles (corners in clip space, premultiplied colours) in the map's own pass, hidden behind what stands nearer.
    func submit(_ v: [Vertex], _ enc: MTLRenderCommandEncoder) {
        guard !v.isEmpty, ready(), let pipeline, let device else { return }
        let bytes = v.count * MemoryLayout<Vertex>.stride
        frame = (frame + 1) % 3   // three buffers in turn: the GPU may still read the one before
        if buffers.count < 3 { buffers = (0..<3).compactMap { _ in device.makeBuffer(length: max(bytes, 1 << 16), options: .storageModeShared) } }
        if buffers.count < 3 { return }
        if buffers[frame].length < bytes { guard let b = device.makeBuffer(length: bytes * 3 / 2, options: .storageModeShared) else { return }; buffers[frame] = b }
        let buf = buffers[frame]
        v.withUnsafeBytes { buf.contents().copyMemory(from: $0.baseAddress!, byteCount: bytes) }
        enc.setRenderPipelineState(pipeline)
        if let depth { enc.setDepthStencilState(depth) }
        enc.setCullMode(.none)
        enc.setVertexBuffer(buf, offset: 0, index: 0)
        enc.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: v.count)
    }

    // MLNMatrix4 is column-major (m00...m03 the first column), as simd's columns.
    static func mat(_ a: MLNMatrix4) -> simd_double4x4 {
        simd_double4x4(columns: (SIMD4(a.m00, a.m01, a.m02, a.m03), SIMD4(a.m10, a.m11, a.m12, a.m13),
                                 SIMD4(a.m20, a.m21, a.m22, a.m23), SIMD4(a.m30, a.m31, a.m32, a.m33)))
    }
}
