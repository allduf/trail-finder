import CoreGraphics
import Foundation
import ImageIO
import MapLibre

// Zoomed out (zoom 11 and below) Esri sends a different, much darker photo (15 m) than from zoom 12: forest was almost
// black, so the far hills in native 3D turned black behind the near ones (alex 2026-12-22, Fishing 3D at Squamish). Its
// green land is lifted on the phone, as the picture arrives, to the brightness of the photo from zoom 12. Water, snow and
// ice already match and stay as they are (blue at least as strong as green). The website does the same with the same
// numbers (index.html, tfFarPhoto) and Android in EsriFar.java: change all three together (scripts/photo-far/check.mjs).
// One of the protocols of GroundTiles' URL session, as PhotoKeepProtocol. Works off the main thread. A picture that can't
// be read goes on as it came.
final class EsriFarProtocol: URLProtocol {
    static let farZoom = 11
    // Esri's photo, zoomed out: .../World_Imagery/MapServer/tile/{z}/{y}/{x}, through the app's key or without.
    static func far(_ u: URL?) -> Bool {
        guard let u = u, let h = u.host, h == "ibasemaps-api.arcgis.com" || h == "server.arcgisonline.com" else { return false }
        let p = u.path.components(separatedBy: "/World_Imagery/MapServer/tile/")
        guard p.count == 2, let z = Int(p[1].prefix(while: { $0 != "/" })) else { return false }
        return z <= farZoom
    }

    // Lifts the pixels in place (4 bytes each: red, green, blue, unused).
    static func lift(_ d: UnsafeMutablePointer<UInt8>, _ count: Int) {
        var i = 0
        while i < count {
            let r = Float(d[i]), g = Float(d[i + 1]), b = Float(d[i + 2])
            let v = min(1, (g - b + 14) / 34)
            if v > 0 {
                if r < 130 { d[i] = UInt8(min(255, r + v * (30 - 0.23 * r) + 0.5)) }
                if g < 154 { d[i + 1] = UInt8(min(255, g + v * (37 - 0.24 * g) + 0.5)) }
                if b < 200 { d[i + 2] = UInt8(min(255, b + v * (36 - 0.18 * b) + 0.5)) }
            }
            i += 4
        }
    }
    // The picture's pixels (4 bytes each: red, green, blue, unused), or nil when it can't be read.
    static func read(_ data: Data) -> CGContext? {
        guard let src = CGImageSourceCreateWithData(data as CFData, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil) else { return nil }
        let w = img.width, h = img.height
        guard w > 0, h > 0, w <= 1024, h <= 1024 else { return nil }
        // Its own colours, not converted.
        let own = img.colorSpace.flatMap { $0.model == .rgb ? $0 : nil } ?? CGColorSpaceCreateDeviceRGB()
        guard let cx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: own,
                                 bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue) else { return nil }
        cx.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
        return cx
    }
    static func jpeg(_ cx: CGContext, _ quality: Double = 0.92) -> Data? {
        let out = NSMutableData()
        guard let done = cx.makeImage(), let dst = CGImageDestinationCreateWithData(out, "public.jpeg" as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(dst, done, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
        return CGImageDestinationFinalize(dst) ? out as Data : nil
    }
    // The lifted picture as a JPEG, or nil when it can't be read.
    static func lifted(_ data: Data) -> Data? {
        guard let cx = read(data), let px = cx.data else { return nil }
        lift(px.assumingMemoryBound(to: UInt8.self), cx.width * cx.height * 4)
        return jpeg(cx)
    }

    // MapLibre keeps the lifted picture and later asks "changed since?" with its ETag. A dark copy kept by an older build
    // would get "not changed" and stay dark for good, so ours carry their own mark: without it the picture is downloaded again.
    // From zoom 12 the photos are evened out instead (EsriEven.swift), with a mark of their own.
    static func mark(_ u: URL?) -> String { far(u) ? "far1-" : EsriEven.mark }
    static func ask(_ r: URLRequest) -> URLRequest {
        var q = r
        if let u = r.url, let real = URL(string: EsriEven.real(u.absoluteString)) { q.url = real }
        let mark = Self.mark(r.url)
        let tag = r.value(forHTTPHeaderField: "If-None-Match")
        q.setValue(nil, forHTTPHeaderField: "If-None-Match")
        q.setValue(nil, forHTTPHeaderField: "If-Modified-Since")
        if let t = tag, t.hasPrefix(mark) { q.setValue(String(t.dropFirst(mark.count)), forHTTPHeaderField: "If-None-Match") }
        return q
    }

    // The real download, with MapLibre's own settings (its app name) and no page cache: MapLibre keeps the photos itself.
    static let session: URLSession = {
        let c = (MLNNetworkConfiguration.sharedManager.sessionConfiguration.copy() as? URLSessionConfiguration) ?? .default
        c.protocolClasses = nil
        c.urlCache = nil
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }()
    private static let spell = ["etag": "ETag", "last-modified": "Last-Modified", "content-type": "Content-Type", "cache-control": "Cache-Control", "expires": "Expires"]

    private var dl: URLSessionDataTask?
    private var thread: Thread?
    private var modes: [String] = [RunLoop.Mode.default.rawValue]
    private var stopped = false

    override class func canInit(with request: URLRequest) -> Bool { far(request.url) || EsriEven.tile(request.url) != nil }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        thread = Thread.current
        if let m = RunLoop.current.currentMode { modes = [m.rawValue] }
        #if DEBUG
        OpenDiag.started("esri s", modes)
        #endif
        let url = request.url, tile = EsriEven.tile(url)
        if let u = url, let t = tile { EsriEven.grid(u, t.x >> (t.z - 12), t.y >> (t.z - 12)) { _ in } }   // asked with the photo, not after it
        // Up close: its colours if they're known, else as it came.
        let even: (Data, URL, (z: Int, x: Int, y: Int), URLResponse?) -> Void = { [weak self] data, url, t, res in
            EsriEven.grid(url, t.x >> (t.z - 12), t.y >> (t.z - 12)) { d in
                let new = d.flatMap { EsriEven.evened(data, $0, t) }
                self?.back { s in s.answer(new ?? data, new != nil, res, nil) }
            }
        }
        if let u = url, let t = tile, let had = EsriEven.raw(t) { even(had.data, u, t, had.res); return }   // asked again for its colours only
        dl = Self.session.dataTask(with: Self.ask(request)) { [weak self] data, res, err in
            // Here, on the download's own thread: the pixels.
            let ok = (res as? HTTPURLResponse)?.statusCode == 200
            if ok, let data = data, let url = url, let t = tile { even(data, url, t, res); return }
            let new = ok ? data.flatMap { Self.lifted($0) } : nil
            self?.back { s in s.answer(new ?? data, new != nil, res, err) }
        }
        dl?.resume()
    }
    override func stopLoading() {
        stopped = true
        dl?.cancel()
    }

    private func answer(_ data: Data?, _ isLifted: Bool, _ res: URLResponse?, _ err: Error?) {
        guard !stopped else { return }
        if let err = err { client?.urlProtocol(self, didFailWithError: err); return }
        guard let h = res as? HTTPURLResponse, let url = h.url ?? request.url else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        var f: [String: String] = [:]
        for (k, v) in h.allHeaderFields {
            guard let k = k as? String else { continue }
            // The body is already unpacked (and lifted) here: its packing and length would no longer match it.
            if ["content-encoding", "content-length"].contains(k.lowercased()) { continue }
            f[Self.spell[k.lowercased()] ?? k] = "\(v)"
        }
        // "Not changed" is only ever about a lifted one (ask above).
        if let t = f["ETag"], isLifted || h.statusCode == 304 { f["ETag"] = Self.mark(request.url) + t }
        // Its colours aren't known yet: shown as it came, not kept that way, and asked for again soon.
        if h.statusCode == 200, let t = EsriEven.tile(request.url) {
            if let keep = EsriEven.keep(t, data, h, known: isLifted) { f["Cache-Control"] = keep; f["Expires"] = nil }
        }
        let out = HTTPURLResponse(url: url, statusCode: h.statusCode, httpVersion: "HTTP/1.1", headerFields: f) ?? h
        client?.urlProtocol(self, didReceive: out, cacheStoragePolicy: .notAllowed)
        if let d = data, !d.isEmpty { client?.urlProtocol(self, didLoad: d) }
        client?.urlProtocolDidFinishLoading(self)
    }

    // Back on the thread that asked, as URLProtocol needs (as PhotoKeepProtocol).
    private final class Box: NSObject { let f: () -> Void; init(_ f: @escaping () -> Void) { self.f = f } }
    private func back(_ f: @escaping (EsriFarProtocol) -> Void) {
        #if DEBUG
        OpenDiag.step("esri n")
        #endif
        guard let t = thread else { return }
        let box = Box { [weak self] in if let s = self { f(s) } }
        perform(#selector(run(_:)), on: t, with: box, waitUntilDone: false, modes: modes)
    }
    @objc private func run(_ b: Any?) {
        #if DEBUG
        OpenDiag.step("esri d")
        #endif
        (b as? Box)?.f()
    }
}
