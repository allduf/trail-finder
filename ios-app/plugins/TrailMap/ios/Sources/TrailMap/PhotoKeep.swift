import Foundation
import MapLibre

// Trail Finder's own map photos (Winter, sharpened, far-view, late-summer: the trailfinder-*.pages.dev sites) kept on the
// phone for a week. Cloudflare Pages answers every file "max-age=0, must-revalidate", so on each app start MapLibre asked
// the network again for every photo it already had before it called the map drawn: alex's iPhone drew Skiing's map in
// 2.4-3.1 s on a cold start and 0.9 s on a reopen a few seconds later (usage, 2026-12-05..15; the 2-second rule).
// MapLibre keeps a photo under the map's own made-up address (winter.trailfinder.invalid/s/..., no ?r=), so a rebuilt
// photo shows only once the kept one runs out: last winter's Winter and far-view photos (w1, w2, wide: not rebuilt in
// the season) are kept 7 days, the sharpened and late-summer ones (rebuilt with a new ?r=) 1 day. Saved offline areas
// use the same made-up addresses, so those stay as they are. Lists (.json), the dirt roads and "not found" pass as they come.
// One of the protocols of GroundTiles' URL session (MLNNetworkConfiguration's delegate), so every MapLibre download sees it.
// Android does the same in TileRewriter.java (PhotoKeep there).
final class PhotoKeepProtocol: URLProtocol {
    static let week = "public, max-age=604800", day = "public, max-age=86400"
    static func keep(_ host: String) -> String {
        ["trailfinder-w1-", "trailfinder-w2-", "trailfinder-wide-"].contains { host.hasPrefix($0) } ? week : day
    }
    // One spelling for the headers MapLibre reads back (an HTTP/2 answer has them in small letters).
    private static let spell = ["etag": "ETag", "last-modified": "Last-Modified", "content-type": "Content-Type"]
    static func mine(_ u: URL?) -> Bool {
        guard let u = u, let h = u.host, h.hasPrefix("trailfinder-"), h.hasSuffix(".pages.dev"), !h.hasPrefix("trailfinder-dirt"),
              u.path.hasSuffix(".webp") else { return false }
        return true
    }
    // Every map photo of ours, the sharpened ones on photos.trailfinderapp.ca too: one that isn't there ("not found") is
    // answered as the see-through tile (EmptyTile), never a "not found". MapLibre never counts a "not found" raster tile
    // as drawn, so on every frame it searched all tiles for a stand-in, once per missing square: alex's iPhone froze and
    // iOS closed it again on build 369 (2026-12-16 9:25 PM PT, Skiing native 3D; the watchdog in TilePyramid::update, as
    // on 2026-12-14). The lists answer most empty squares on the phone (WinterTiles), but the far-view photos have no list
    // and a listed square can still miss a photo at a closer zoom. Same on Android (TileRewriter.java).
    static func photo(_ u: URL?) -> Bool {
        guard let u = u, u.path.hasSuffix(".webp") else { return false }
        return mine(u) || u.host == "photos.trailfinderapp.ca"
    }
    // Not there ("not found", "gone"): kept 5 minutes, so a photo still being published shows soon. Any other refusal (a
    // block, an access error), a server error or no signal stays an error: MapLibre asks again, never saves a blank
    // square into a map kept for no signal, and the blank-map guard (TrailMapScreen's noPhoto) still sees it.
    static func missing(_ c: Int) -> Bool { c == 404 || c == 410 }
    static let brief = "max-age=300"
    // The real download, with MapLibre's own settings (its app name) and no page cache: MapLibre keeps the photos itself.
    private static let session: URLSession = {
        let c = (MLNNetworkConfiguration.sharedManager.sessionConfiguration.copy() as? URLSessionConfiguration) ?? .default
        c.protocolClasses = nil
        c.urlCache = nil
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }()

    private var dl: URLSessionDataTask?
    private var thread: Thread?
    private var modes: [String] = [RunLoop.Mode.default.rawValue]
    private var stopped = false

    override class func canInit(with request: URLRequest) -> Bool { photo(request.url) }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        thread = Thread.current
        if let m = RunLoop.current.currentMode { modes = [m.rawValue] }
        #if DEBUG
        OpenDiag.started("ours s", modes)
        #endif
        // MapLibre's own request, as it is: a photo it has comes with If-None-Match, and the site's "not changed" (304)
        // goes back with the week's keeping too.
        dl = Self.session.dataTask(with: request) { [weak self] data, res, err in
            self?.back { s in s.answer(data, res, err) }
        }
        dl?.resume()
    }
    override func stopLoading() {
        stopped = true
        dl?.cancel()
    }

    private func answer(_ data: Data?, _ res: URLResponse?, _ err: Error?) {
        guard !stopped else { return }
        if let err = err { client?.urlProtocol(self, didFailWithError: err); return }
        guard let h = res as? HTTPURLResponse, let url = h.url ?? request.url else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        if Self.missing(h.statusCode), let empty = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                headerFields: ["Content-Type": "image/png", "Cache-Control": Self.brief]) {
            client?.urlProtocol(self, didReceive: empty, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: EmptyTile.png)
            client?.urlProtocolDidFinishLoading(self)
            return
        }
        // (photos.trailfinderapp.ca says 30 days: 1 day here, so rebuilt photos show)
        let keepIt = Self.photo(url)
        var f: [String: String] = [:]
        for (k, v) in h.allHeaderFields {
            guard let k = k as? String else { continue }
            // The body is already unpacked here: its packing and length would no longer match it.
            if ["content-encoding", "content-length"].contains(k.lowercased()) { continue }
            if keepIt, (h.statusCode == 200 || h.statusCode == 304), ["cache-control", "expires"].contains(k.lowercased()) { continue }
            f[Self.spell[k.lowercased()] ?? k] = "\(v)"
        }
        if keepIt, h.statusCode == 200 || h.statusCode == 304 { f["Cache-Control"] = Self.keep(url.host ?? "") }
        let out = HTTPURLResponse(url: url, statusCode: h.statusCode, httpVersion: "HTTP/1.1", headerFields: f) ?? h
        client?.urlProtocol(self, didReceive: out, cacheStoragePolicy: .notAllowed)
        if let d = data, !d.isEmpty { client?.urlProtocol(self, didLoad: d) }
        client?.urlProtocolDidFinishLoading(self)
    }

    // Back on the thread that asked, as URLProtocol needs (as GroundTileProtocol).
    private final class Box: NSObject { let f: () -> Void; init(_ f: @escaping () -> Void) { self.f = f } }
    private func back(_ f: @escaping (PhotoKeepProtocol) -> Void) {
        #if DEBUG
        OpenDiag.step("ours n")
        #endif
        guard let t = thread else { return }
        let box = Box { [weak self] in if let s = self { f(s) } }
        perform(#selector(run(_:)), on: t, with: box, waitUntilDone: false, modes: modes)
    }
    @objc private func run(_ b: Any?) {
        #if DEBUG
        OpenDiag.step("ours d")
        #endif
        (b as? Box)?.f()
    }
}
