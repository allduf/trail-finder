import CoreGraphics
import Foundation

// Up close (zoom 12 and more) Esri's photo is a patchwork: a town's own air photo beside satellite photos of other years,
// with hard edges and other colours (alex 2026-12-22, Fishing 3D at Squamish). Its broad colours come from the even,
// zoomed-out photo (zoom 11, lifted as EsriFar does); every detail stays the sharp photo's own. The website does the same
// (even-photo.js, which explains how) and Android in EsriEven.java and EvenColours.java. Called by EsriFarProtocol, off
// the main thread. A photo never waits for its colours: it shows as it came, and the map asks for it again a moment
// later (Raw).

// The sums, with the same numbers as the website's and Android's: change all three together (scripts/photo-far/even.mjs).
enum EvenColours {
    static let C = 64, N = 192, M = 66, big = 4, reach = 14
    static let near = 1.25, broad = 6.25
    static let keep: Float = 0.75
    private static let k1 = kernel(near, 3), k2 = kernel(broad, reach)

    private static func kernel(_ sd: Double, _ r: Int) -> [Float] {
        let k: [Double] = (0...(2 * r)).map { i in
            let d = Double(i - r)
            return exp(-d * d / (2 * sd * sd))
        }
        let s = k.reduce(0, +)
        return k.map { Float($0 / s) }
    }
    // Blurs a grid of n x n with ch numbers a cell, for the cells from..<to only (both ways), edges repeated.
    private static func blur(_ src: [Float], _ n: Int, _ ch: Int, _ kernel: [Float], _ from: Int, _ to: Int) -> [Float] {
        let r = (kernel.count - 1) / 2, w = to - from
        var t = [Float](repeating: 0, count: n * w * ch), o = [Float](repeating: 0, count: n * n * ch)
        src.withUnsafeBufferPointer { a in kernel.withUnsafeBufferPointer { k in t.withUnsafeMutableBufferPointer { t in o.withUnsafeMutableBufferPointer { o in
            for y in 0..<n { for x in from..<to { for c in 0..<ch {
                var s: Float = 0
                for i in -r...r {
                    let X = max(0, min(n - 1, x + i))
                    s += k[i + r] * a[(y * n + X) * ch + c]
                }
                t[(y * w + x - from) * ch + c] = s
            } } }
            for y in from..<to { for x in from..<to { for c in 0..<ch {
                var s: Float = 0
                for i in -r...r {
                    let Y = max(0, min(n - 1, y + i))
                    s += k[i + r] * t[(Y * w + x - from) * ch + c]
                }
                o[(y * n + x) * ch + c] = s
            } } }
        } } } }
        return o
    }
    private static func lum(_ a: [Float], _ i: Int) -> Float {
        let r: Float = 0.3 * a[i], g: Float = 0.59 * a[i + 1], b: Float = 0.11 * a[i + 2]
        return r + g + b
    }
    // Read in between the bigger cells.
    private static func between(_ l: [Float], _ s: Int, _ x: Int, _ y: Int, _ c: Int) -> Float {
        let u = (Float(x) + 0.5) / Float(big) - 0.5, v = (Float(y) + 0.5) / Float(big) - 0.5
        let i = Int(u.rounded(.down)), j = Int(v.rounded(.down)), p = (j * s + i) * 4 + c
        let a = u - Float(i), b = v - Float(j)
        let top: Float = l[p] * (1 - a) + l[p + 4] * a
        let low: Float = l[p + s * 4] * (1 - a) + l[p + s * 4 + 4] * a
        return top * (1 - b) + low * b
    }
    // sharp: the 3 x 3 zoom-12 squares' average colours, far: the lifted zoomed-out photo's there (both N x N x 3).
    // Returns the middle square's difference with one cell more all round: M x M x 3.
    static func work(_ sharp: [Float], _ far: [Float]) -> [Float] {
        let a = blur(sharp, N, 3, k1, 0, N), b = blur(far, N, 3, k1, 0, N)
        var d = [Float](repeating: 0, count: N * N * 4)
        for i in 0..<(N * N) {
            let p = i * 3, q = i * 4
            let bright: Float = (max(lum(a, p), lum(b, p)) - 125) / 40
            let land: Float = 1 - min(1, max(0, bright))   // 0 on snow
            for c in 0..<3 { d[q + c] = (b[p + c] - a[p + c]) * land }
            d[q + 3] = land
        }
        let s = N / big, share = Float(big * big)
        var e = [Float](repeating: 0, count: s * s * 4)
        for y in 0..<N { for x in 0..<N {
            let q = (y * N + x) * 4, j = (y / big * s + x / big) * 4
            for c in 0..<4 { e[j + c] += d[q + c] / share }
        } }
        let l = blur(e, s, 4, k2, C / big - 1, 2 * C / big + 1)
        var out = [Float](repeating: 0, count: M * M * 3)
        for y in 0..<M { for x in 0..<M {
            let X = x + C - 1, Y = y + C - 1, q = (Y * N + X) * 4, o = (y * M + x) * 3
            let k: Float = keep * d[q + 3] / (between(l, s, X, Y, 3) + 0.001)
            for c in 0..<3 { out[o + c] = d[q + c] - k * between(l, s, X, Y, c) }
        } }
        return out
    }
    // A 256 x 256 picture's average colours (4 bytes a pixel: red, green, blue, unused) in cells of n x n pixels.
    static func cells(_ px: UnsafePointer<UInt8>, _ n: Int) -> [Float] {
        let w = 256, m = w / n
        var o = [Float](repeating: 0, count: m * m * 3)
        for y in 0..<w { for x in 0..<w {
            let i = (y * w + x) * 4, j = (y / n * m + x / n) * 3
            o[j] += Float(px[i]); o[j + 1] += Float(px[i + 1]); o[j + 2] += Float(px[i + 2])
        } }
        let share = Float(n * n)
        for i in 0..<o.count { o[i] /= share }
        return o
    }
    // Puts C x C cells of one square (m cells wide, from its cell fx, fy) at place tx, ty of the 3 x 3.
    static func put(_ to: inout [Float], _ tx: Int, _ ty: Int, _ from: [Float], _ m: Int, _ fx: Int, _ fy: Int) {
        for y in 0..<C {
            let a = ((y + fy) * m + fx) * 3, b = ((ty * C + y) * N + tx * C) * 3
            for i in 0..<(C * 3) { to[b + i] = from[a + i] }
        }
    }
    // Adds the difference to the picture (w x h) of tile z/x/y, in place.
    static func apply(_ px: UnsafeMutablePointer<UInt8>, _ w: Int, _ h: Int, _ d: [Float], _ z: Int, _ x: Int, _ y: Int) {
        let n = 1 << (z - 12), size = Float(C) / Float(n)
        var at = [Int](repeating: 0, count: w), part = [Float](repeating: 0, count: w)
        for i in 0..<w {
            let u: Float = (Float(x & (n - 1)) + (Float(i) + 0.5) / Float(w)) * size + 0.5
            at[i] = min(M - 2, Int(u)); part[i] = u - Float(at[i])
        }
        d.withUnsafeBufferPointer { d in
            for j in 0..<h {
                let v: Float = (Float(y & (n - 1)) + (Float(j) + 0.5) / Float(h)) * size + 0.5
                let r = min(M - 2, Int(v)), b = v - Float(r)
                for i in 0..<w {
                    let q = (r * M + at[i]) * 3, a = part[i], p = (j * w + i) * 4
                    for c in 0..<3 {
                        let top: Float = d[q + c] * (1 - a) + d[q + c + 3] * a
                        let low: Float = d[q + c + M * 3] * (1 - a) + d[q + c + M * 3 + 3] * a
                        let f: Float = Float(px[p + c]) + top * (1 - b) + low * b
                        px[p + c] = UInt8(max(0, min(255, f.rounded())))
                    }
                }
            }
        }
    }
}

enum EsriEven {
    static let mark = "even1-"
    private static let path = "/World_Imagery/MapServer/tile/"

    // The zoom, x and y of an Esri photo from zoom 12: .../World_Imagery/MapServer/tile/{z}/{y}/{x}.
    static func tile(_ u: URL?) -> (z: Int, x: Int, y: Int)? {
        guard let u = u, let h = u.host, h == "ibasemaps-api.arcgis.com" || h == "server.arcgisonline.com" else { return nil }
        let p = u.path.components(separatedBy: path)
        guard p.count == 2 else { return nil }
        let n = p[1].split(separator: "/").compactMap { Int($0) }
        guard n.count == 3, n[0] >= 12, n[0] <= 23 else { return nil }
        return (n[0], n[2], n[1])
    }
    // The evened photos have an address of their own on the phone ("even=1", taken off before Esri is asked): MapLibre keeps
    // a photo a day without asking again, so one kept by an older build would show its old colours beside the new ones.
    static func own(_ u: String) -> String { u + (u.contains("?") ? "&" : "?") + "even=1" }
    static func real(_ u: String) -> String { u.replacingOccurrences(of: "&even=1", with: "").replacingOccurrences(of: "?even=1", with: "") }

    // A photo whose colours aren't known yet shows at once as it came. It's kept here in memory, and the map asks for it
    // again 1, 2, 4, then every 8 s: answered from here, with its colours once they're known, never downloaded twice.
    // After about a minute and a half (a signal too weak for the colours) it stays as it is until it's needed again.
    final class Raw {
        let data: Data, res: HTTPURLResponse
        var asked = 0
        init(_ data: Data, _ res: HTTPURLResponse) { self.data = data; self.res = res }
    }
    private static let lock = NSLock()
    private static let raws: NSCache<NSString, Raw> = {   // (~4 MB, let go when the phone runs short)
        let c = NSCache<NSString, Raw>()
        c.countLimit = 150
        return c
    }()
    private static func key(_ t: (z: Int, x: Int, y: Int)) -> NSString { "\(t.z)/\(t.x)/\(t.y)" as NSString }
    static func raw(_ t: (z: Int, x: Int, y: Int)) -> Raw? { raws.object(forKey: key(t)) }
    // How long the map may keep it as it came. nil once its colours are in it.
    static func keep(_ t: (z: Int, x: Int, y: Int), _ data: Data?, _ res: HTTPURLResponse, known: Bool) -> String? {
        if known { raws.removeObject(forKey: key(t)); return nil }
        guard let data = data else { return "no-cache" }
        lock.lock(); defer { lock.unlock() }
        let r = raw(t) ?? Raw(data, res)
        raws.setObject(r, forKey: key(t))
        r.asked += 1
        return r.asked <= 14 ? "max-age=\(1 << min(3, r.asked - 1))" : "no-cache"
    }

    // The evened picture as a JPEG, or nil when it can't be read.
    static func evened(_ data: Data, _ d: [Float], _ t: (z: Int, x: Int, y: Int)) -> Data? {
        guard let cx = EsriFarProtocol.read(data), let px = cx.data else { return nil }
        EvenColours.apply(px.assumingMemoryBound(to: UInt8.self), cx.width, cx.height, d, t.z, t.x, t.y)
        return EsriFarProtocol.jpeg(cx, 0.85)
    }

    // ---------- the grids ----------
    // Asked once each; the latest used stay (~6 MB of grids, ~7 MB of average colours). One that failed isn't kept: it's
    // asked again the next time. Everything here runs on "line", the sums on "work".
    private final class Kept {
        let most: Int
        var done: [String: [Float]] = [:], waiting: [String: [([Float]?) -> Void]] = [:], order: [String] = []
        init(_ most: Int) { self.most = most }
        func get(_ key: String, _ then: @escaping ([Float]?) -> Void, _ make: (@escaping ([Float]?) -> Void) -> Void) {
            if let d = done[key] {
                if let i = order.firstIndex(of: key) { order.remove(at: i); order.append(key) }
                then(d)
                return
            }
            if waiting[key] != nil { waiting[key]?.append(then); return }
            waiting[key] = [then]
            make { d in
                EsriEven.line.async {
                    if let d = d {
                        self.done[key] = d
                        self.order.append(key)
                        if self.order.count > self.most { self.done[self.order.removeFirst()] = nil }
                    }
                    for f in self.waiting.removeValue(forKey: key) ?? [] { f(d) }
                }
            }
        }
    }
    private static let line = DispatchQueue(label: "ca.trailfinder.even", qos: .userInitiated)
    private static let work = DispatchQueue(label: "ca.trailfinder.even.work", qos: .userInitiated, attributes: .concurrent)
    private static let grids = Kept(120), sharp = Kept(90), far = Kept(14)

    private static func cells(_ like: String, _ z: Int, _ x: Int, _ y: Int, _ then: @escaping ([Float]?) -> Void) {
        guard let cut = like.range(of: path) else { then(nil); return }
        let query = like.range(of: "?").map { String(like[$0.lowerBound...]) } ?? ""
        let isFar = z == 11
        (isFar ? far : sharp).get("\(z)/\(x)/\(y)", then) { made in
            guard let url = URL(string: like[..<cut.upperBound] + "\(z)/\(y)/\(x)" + query) else { made(nil); return }
            EsriFarProtocol.session.dataTask(with: URLRequest(url: url, timeoutInterval: 10)) { data, res, _ in
                guard (res as? HTTPURLResponse)?.statusCode == 200, let data = data, let cx = EsriFarProtocol.read(data),
                      cx.width == 256, cx.height == 256, let raw = cx.data else { made(nil); return }
                // (cx holds the pixels: kept until they're read)
                made(withExtendedLifetime(cx) { () -> [Float] in
                    let px = raw.assumingMemoryBound(to: UInt8.self)
                    if isFar { EsriFarProtocol.lift(px, 256 * 256 * 4) }
                    return EvenColours.cells(px, isFar ? 2 : 4)
                })
            }.resume()
        }
    }
    // Four squares worked out at a time, the latest asked for first: after a quick move, the ones on screen don't wait for
    // those left behind. More than 24 in line: the oldest is let go (asked again if its photos are needed again).
    private static var queue: [(key: String, go: () -> Void, drop: () -> Void)] = [], on = 0
    private static func next() {
        while on < 4, let s = queue.popLast() { on += 1; s.go() }
    }
    // The grid of the zoom-12 square x, y. "then" is called once, at once (nil: not known yet, it's being worked out).
    static func grid(_ url: URL, _ x: Int, _ y: Int, _ then: @escaping ([Float]?) -> Void) {
        let like = real(url.absoluteString)
        line.async {
            var told = false
            let tell: ([Float]?) -> Void = { d in
                if told { return }
                told = true
                work.async { then(d) }
            }
            let key = "\(x)/\(y)"
            if let i = queue.firstIndex(where: { $0.key == key }) { queue.append(queue.remove(at: i)) }
            grids.get(key, tell) { made in
                queue.append((key, { make(like, x, y) { d in made(d); line.async { on -= 1; next() } } }, { made(nil) }))
                if queue.count > 24 { queue.removeFirst().drop() }
                next()
            }
            tell(nil)
        }
    }
    // (on "line")
    private static func make(_ like: String, _ x: Int, _ y: Int, _ made: @escaping ([Float]?) -> Void) {
        let n = 4096, C = EvenColours.C, count = EvenColours.N * EvenColours.N * 3
        var near = [[Float]?](repeating: nil, count: 9), out = near, left = 18
        let one = {
            left -= 1
            if left > 0 { return }
            let a = near.compactMap { $0 }, b = out.compactMap { $0 }
            if a.count < 9 || b.count < 9 { made(nil); return }
            work.async {
                var A = [Float](repeating: 0, count: count), B = A
                for j in 0..<3 { for i in 0..<3 {
                    let X = (x + i - 1 + n) % n, Y = min(n - 1, max(0, y + j - 1))
                    EvenColours.put(&A, i, j, a[j * 3 + i], C, 0, 0)
                    EvenColours.put(&B, i, j, b[j * 3 + i], 2 * C, (X & 1) * C, (Y & 1) * C)
                } }
                made(EvenColours.work(A, B))
            }
        }
        for j in 0..<3 { for i in 0..<3 {
            let X = (x + i - 1 + n) % n, Y = min(n - 1, max(0, y + j - 1))
            cells(like, 12, X, Y) { d in near[j * 3 + i] = d; one() }
            cells(like, 11, X >> 1, Y >> 1) { d in out[j * 3 + i] = d; one() }
        } }
    }
}
