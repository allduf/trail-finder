import Foundation
import MapLibre

// Skiing's Winter map in native 3D (alex 2026-11-20, on the Native 3D test: "can we have the Winter map like that?"):
// the same pictures as the web 3D map's Winter, straight from their sites. Bottom to top: last winter's far-view photos
// of all of Canada (zooms 3-10, about 80 m a pixel, enlarged closer in), last winter's 10 m photos around ski spots
// (zooms 6-14) and the AI-sharpened ones (zooms 11-15). The web map also paints the cloudy holes and adds finer close-ups
// in its own workers; here a hole shows the far-view photo under it instead.
// The photos are spread over many sites by zoom-11 square (Cloudflare Pages takes 20,000 files a site), and the site
// is worked out from the square (as tfWinterShard and sharpBase in map3d.js). MapLibre can only fill {z}/{x}/{y} into
// one address, so the style asks a made-up address (Self.host) and this object, as MapLibre's URL rewriter, turns it
// into the real one. Lists of squares (~55 KB) are loaded once, before the Winter style is shown.
final class WinterTiles: NSObject {
    static let shared = WinterTiles()
    static let host = "winter.trailfinder.invalid"
    static let credit = "Winter: Copernicus Sentinel-2 data 2025-2026 (ESA), via AWS Open Data"
    private static let lists = [
        "https://trailfinder-w1-0.pages.dev/trail-finder-winter/blocks.json",
        "https://trailfinder-w2-0.pages.dev/trail-finder-winter2/blocks.json",
        "https://trailfinder-sharp-0.pages.dev/trail-finder-winter2/sharp.json",
        "https://trailfinderapp.ca/data/sharp-canada.json",
        // Sharpened squares on the R2 photo site (photos.trailfinderapp.ca, sharp-r2.yml, 2026-12-10): checked first,
        // so squares can move there from the Pages sites with no new app build.
        "https://trailfinderapp.ca/data/sharp-r2.json"
    ]
    static let sharpRev = "?r=4"   // SHARP_REV in map3d.js: bump both when the sharpened squares are rebuilt

    static let japanSharp = "sj" + sharpRev.filter(\.isNumber)   // "sj4": Japan's, asked for again after each rebuild (style, below)
    static func inJapan(_ lon: Double) -> Bool { lon > 100 }

    private let lock = NSLock()
    private var have: [Int: Int] = [:]         // zoom-11 square (x * 4096 + y) -> 0 (first site) or 1 (second)
    private var some: [String: (Int, Int)] = [:]   // zoom 6-10 tile "z/x/y" -> how many squares under it on each site
    private var sharpWest: Set<Int> = []       // sharpened squares on trailfinder-sharp-0..9
    private var sharpCa: Set<Int> = []         // sharpened squares on trailfinder-sharpca-0..47
    private var sharpR2: Set<Int> = []         // sharpened squares on photos.trailfinderapp.ca (R2)
    private var loaded = false
    private var waiting: [(Bool) -> Void] = []
    private var starting = false   // the load under way is loadFirst's

    private var stale = false                  // the lists came from the copy kept for no signal: fetched again next load
    var ready: Bool { lock.lock(); defer { lock.unlock() }; return loaded }
    var fresh: Bool { lock.lock(); defer { lock.unlock() }; return loaded && !stale }

    // MapLibre's address rewriter (TileRewriter, shared with Moto's dirt roads): set once a 3D screen opens (the
    // late-summer mountains need it too, no lists).
    private var installed = false
    func install() {
        lock.lock()
        let first = !installed
        installed = true
        lock.unlock()
        if first { TileRewriter.add(host: Self.host) { [unowned self] in self.rewrite($0) } }
        loadSummer()
        loadBackup()
    }

    // Our own satellite photos as Satellite's backup (alex 2026-11-29: "loading our own image for weak signal but I still
    // want to see the real satellite when we have signal"): drawn UNDER Esri's photo, so with signal Esri's covers them, and
    // where Esri's can't come (weak or no signal) ours show instead of an empty map. They're small (~7 KB), so the phone
    // keeps them (MapMemory) and an area saved for no signal can keep them too (NativeOffline.swift, part "back").
    // What and where comes from the site (BACKUP_URL), so photos built later need no new app build: until that file is
    // there, nothing is drawn or asked for. Its last copy is kept for the next start (and for no signal).
    //   { "tiles": "https://.../{k}/{z}/{x}/{y}.webp" ({k}: the site number, (x * 31 + y) % shards of the zoom-11 square,
    //     or of the tile itself below zoom 11), "shards": 48, "minzoom": 11, "maxzoom": 15, "credit": "...",
    //     "list": "https://.../squares.json" (optional: [[x, y], ...] zoom-11 squares that have photos) }
    struct Backup { let tiles: String; let shards: Int; let minZ: Int; let maxZ: Int; let credit: String; let squares: Set<Int>? }
    static let backupURL = URL(string: "https://trailfinderapp.ca/data/photo-backup.json")!
    private static let backupKey = "tf-photo-backup", backupListKey = "tf-photo-backup-list"
    private var backupCfg: Backup?
    private var backupAsked = false
    var backup: Backup? { lock.lock(); defer { lock.unlock() }; return backupCfg }

    private static func parseBackup(_ data: Data?, list: Data?) -> Backup? {
        guard let data = data, let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let t = o["tiles"] as? String, t.hasPrefix("https://"), t.contains("{z}"), t.contains("{x}"), t.contains("{y}") else { return nil }
        let n = (o["shards"] as? NSNumber)?.intValue ?? 1, lo = (o["minzoom"] as? NSNumber)?.intValue ?? 11, hi = (o["maxzoom"] as? NSNumber)?.intValue ?? 15
        guard n >= 1, lo >= 0, hi <= 18, lo <= hi else { return nil }
        var sq: Set<Int>?
        if let list = list, let a = (try? JSONSerialization.jsonObject(with: list)) as? [[Int]] { sq = Set(a.filter { $0.count == 2 }.map { $0[0] * 4096 + $0[1] }) }
        return Backup(tiles: t, shards: n, minZ: lo, maxZ: hi, credit: (o["credit"] as? String) ?? "Copernicus Sentinel-2 data (ESA)", squares: sq)
    }

    private func loadBackup() {
        lock.lock()
        if backupAsked { lock.unlock(); return }
        backupAsked = true
        if backupCfg == nil { backupCfg = Self.parseBackup(UserDefaults.standard.data(forKey: Self.backupKey), list: UserDefaults.standard.data(forKey: Self.backupListKey)) }
        lock.unlock()
        URLSession.shared.dataTask(with: Self.backupURL) { data, resp, _ in
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            if code == 404 {   // taken down on the site: none drawn from the next style on (areas already saved keep theirs)
                self.lock.lock(); self.backupCfg = nil; self.lock.unlock()
                return
            }
            guard code == 200, let data = data, Self.parseBackup(data, list: nil) != nil else {
                self.lock.lock(); self.backupAsked = false; self.lock.unlock()   // asked again next time a 3D screen opens
                return
            }
            let o = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
            let save = { (list: Data?) in
                UserDefaults.standard.set(data, forKey: Self.backupKey)
                if let list = list { UserDefaults.standard.set(list, forKey: Self.backupListKey) } else { UserDefaults.standard.removeObject(forKey: Self.backupListKey) }
                let b = Self.parseBackup(data, list: list)
                self.lock.lock(); self.backupCfg = b; self.lock.unlock()
            }
            guard let l = o?["list"] as? String, let lu = URL(string: l), l.hasPrefix("https://") else { save(nil); return }
            URLSession.shared.dataTask(with: lu) { ld, lr, _ in
                if (lr as? HTTPURLResponse)?.statusCode == 200, let ld = ld, (try? JSONSerialization.jsonObject(with: ld)) is [[Int]] { save(ld) }
                else { self.lock.lock(); self.backupAsked = false; self.lock.unlock() }
            }.resume()
        }.resume()
    }

    // summer.json, the late-summer squares (zoom 11), so tiles elsewhere in the box aren't asked for (as map3d.js).
    // Until it's in (or if it can't come), the site is asked and answers "not found" outside its squares.
    private var summer: Set<Int>?
    private var summerAsked = false
    private func loadSummer() {
        lock.lock()
        if summerAsked { lock.unlock(); return }
        summerAsked = true
        lock.unlock()
        guard let u = URL(string: "https://trailfinder-summer.pages.dev/trail-finder-summer/summer.json") else { return }
        URLSession.shared.dataTask(with: u) { data, resp, _ in
            guard let data = data, (resp as? HTTPURLResponse)?.statusCode == 200,
                  let list = (try? JSONSerialization.jsonObject(with: data)) as? [[Int]] else {
                self.lock.lock(); self.summerAsked = false; self.lock.unlock()   // asked again next time a 3D screen opens
                return
            }
            let set = Set(list.filter { $0.count == 2 }.map { $0[0] * 4096 + $0[1] })
            self.lock.lock(); self.summer = set; self.lock.unlock()
        }.resume()
    }

    // The late-summer mountains over Esri's photo in the Sea to Sky (map3d.js SUMMER, SUMMER15, SUMMER_REV, SUMMER_BOUNDS):
    // zooms 11-14 on one site, 15 on another. Outside its squares a tile is just "not found".
    static let summerBounds = [-123.58, 49.6, -122.17, 50.74]
    private static let summerRev = "?r=1"

    // The Winter style's sources and layers (NativeBaseStyles.swift adds the heights, roads and names): bottom to top,
    // Esri's photo far out only (where there's no winter photo, outside Canada), last winter's far-view photos of
    // Canada, the 10 m Winter photos, the sharpened ones.
    static func style(esri: String, credit: String) -> (sources: [String: Any], layers: [[String: Any]]) {
        let at = { (kind: String) -> [String] in ["https://\(host)/\(kind)/{z}/{x}/{y}"] }
        let canada = [-141.1, 41.6, -52, 70], japan = [122.8, 24, 146.5, 45.8]
        // "minzoom" 0 for the sharpened photos, though the first ones are at zoom 11: in tilted 3D MapLibre takes bigger squares
        // far away, but never bigger than a source's minzoom, so all the ground to the horizon was asked for in zoom 11 squares.
        // Tipped to 80° at Blackcomb a real iPhone held 9,306 pictures and drew 18 frames a second (2026-12-22, run 51164789930;
        // alex the same day: "Did not crash but it is really slow"). The big squares are answered on the phone as see-through;
        // the layer's own minzoom keeps it off where the flat map never had it.
        // "far": the same Esri photos far out (zoom 9 at most: a few pictures for a whole view) under everything, so ground whose
        // own squares aren't in yet shows blurred, never white (alex's Niseko recordings, 2026-12-23: "Map load slowly", big white
        // holes 8-10 s after a jump). Japan only here: in Canada "wide" already does this.
        // "sharpjp": Japan's sharpened photos, at a made-up address with their revision in it. MapLibre files a photo without its
        // ?r=, so photos seen before a rebuild stayed up to 30 days (alex 2026-12-22, Niseko: a summer patch in the winter photos).
        // "widejp": last winter's far-view photos of Japan, as "wide" is Canada's (a source has one box): after a search from
        // Whistler Niseko was green summer photos for 3 s, and one square stayed green (alex's recording, 2026-12-28).
        let sources: [String: Any] = [
            "far": ["type": "raster", "tileSize": 256, "maxzoom": 9, "bounds": japan, "tiles": [esri]],
            "esri": ["type": "raster", "tileSize": 256, "maxzoom": 12, "attribution": credit, "tiles": [esri]],
            "wide": ["type": "raster", "tileSize": 256, "minzoom": 3, "maxzoom": 10, "bounds": canada, "tiles": at("wide"), "attribution": WinterTiles.credit],
            "widejp": ["type": "raster", "tileSize": 256, "minzoom": 3, "maxzoom": 10, "bounds": japan, "tiles": at("wide"), "attribution": WinterTiles.credit],
            "winter": ["type": "raster", "tileSize": 256, "minzoom": 6, "maxzoom": 14, "bounds": [-141, 24, 146.5, 70], "tiles": at("w")],
            // Canada and Japan's ski mountains (R2 since 2026-12-12, alex: "is all japan can have the winter image?"), the
            // same box as "winter": a tile in no list goes to the tiny "not found" (none), which MapLibre doesn't ask again.
            "sharp": ["type": "raster", "tileSize": 256, "minzoom": 0, "maxzoom": 15, "bounds": [-141.1, 41.6, -52, 70], "tiles": at("s")],
            "sharpjp": ["type": "raster", "tileSize": 256, "minzoom": 0, "maxzoom": 15, "bounds": japan, "tiles": at(japanSharp)]
        ]
        let under: [[String: Any]] = [["id": "background", "type": "background", "paint": ["background-color": "#e8ebee"]],
                                      ["id": "far", "type": "raster", "source": "far", "minzoom": 8.5, "paint": ["raster-fade-duration": 0]]]
        let layers: [[String: Any]] = under
            + ["esri", "wide", "widejp", "winter", "sharp", "sharpjp"].map { (id: String) -> [String: Any] in id.hasPrefix("sharp") ? ["id": id, "type": "raster", "source": id, "minzoom": 9.5] : ["id": id, "type": "raster", "source": id] }
        return (sources, layers)
    }

    // done(true) once the lists are in (on the main thread); done(false) when they couldn't come (offline).
    // atStart: loadFirst's own load. It gives up on a list after 5 s and counts only with all five in; whoever joined it
    // meanwhile (a map opening) then gets a load of its own, on the connection of that moment.
    func load(atStart: Bool = false, _ done: @escaping (Bool) -> Void) {
        if !atStart { install() }
        lock.lock()
        if loaded && !stale { lock.unlock(); DispatchQueue.main.async { done(true) }; return }
        let first = waiting.isEmpty
        if first { starting = atStart }
        if !first && starting {
            waiting.append({ [weak self] (ok: Bool) in if ok { done(true) } else { self?.load(done) } })
        } else { waiting.append(done) }
        lock.unlock()
        if !first { return }
        var got = [[[Int]]?](repeating: nil, count: Self.lists.count)
        var kept = false
        let gotLock = NSLock(), group = DispatchGroup()
        for (i, s) in Self.lists.enumerated() {
            guard let u = URL(string: s) else { continue }
            group.enter()
            URLSession.shared.dataTask(with: URLRequest(url: u, timeoutInterval: atStart ? 5 : 60)) { data, resp, _ in
                var list: [[Int]]?
                if let data = data, (resp as? HTTPURLResponse)?.statusCode == 200 {
                    list = (try? JSONSerialization.jsonObject(with: data)) as? [[Int]]
                    if list != nil, let f = Self.kept(i) { try? data.write(to: f, options: .atomic) }
                }
                // No signal: the copy from the last time (offline maps, NativeOffline.swift), so Winter still opens.
                var old = false
                if list == nil, let f = Self.kept(i), let d = try? Data(contentsOf: f) {
                    list = (try? JSONSerialization.jsonObject(with: d)) as? [[Int]]
                    old = list != nil
                }
                gotLock.lock(); got[i] = list; if old { kept = true }; gotLock.unlock()
                group.leave()
            }.resume()
        }
        group.notify(queue: .main) {
            // The two photo lists are needed; a missing sharpened list only leaves those photos out.
            let ok = atStart ? !got.contains { $0 == nil } : got[0] != nil || got[1] != nil
            self.lock.lock()
            let wasKept = self.loaded && self.stale
            let moved = ok && self.apply(got, stale: kept) && wasKept
            let calls = self.waiting
            self.waiting = []
            self.starting = false
            self.lock.unlock()
            calls.forEach { $0(ok) }
            if moved { NotificationCenter.default.post(name: Self.changed, object: nil) }
        }
    }

    // The lists into the squares the rewriter reads (called with the lock held). A second load (the first came from the
    // kept copy) starts over.
    @discardableResult private func apply(_ got: [[[Int]]?], stale old: Bool) -> Bool {
        let was = (have, sharpWest, sharpCa, sharpR2)
        have = [:]
        some = [:]
        for (site, list) in [got[0] ?? [], got[1] ?? []].enumerated() {
            for p in list where p.count == 2 {
                let k = p[0] * 4096 + p[1]
                if have[k] != nil { continue }
                have[k] = site
                for z in 6..<11 {
                    let t = "\(z)/\(p[0] >> (11 - z))/\(p[1] >> (11 - z))"
                    var n = some[t] ?? (0, 0)
                    if site == 0 { n.0 += 1 } else { n.1 += 1 }
                    some[t] = n
                }
            }
        }
        let west = (got[2] ?? []).filter { $0.count == 2 }.map { $0[0] * 4096 + $0[1] }
        sharpWest = Set(west)
        sharpCa = Set((got[3] ?? []).filter { $0.count == 2 }.map { $0[0] * 4096 + $0[1] }).subtracting(sharpWest)
        sharpR2 = Set((got[4] ?? []).filter { $0.count == 2 }.map { $0[0] * 4096 + $0[1] })
        loaded = true
        stale = old
        return was.0 != have || was.1 != sharpWest || was.2 != sharpCa || was.3 != sharpR2
    }
    // Fresh lists that differ from the kept ones drawn at start: open Winter maps load their style again, so squares added
    // or moved since come from their right site (TrailMapScreen listens).
    static let changed = Notification.Name("tfWinterListsChanged")

    // For the map: Winter shows at once from the lists kept from the last time (each ~2-20 KB, read from the phone in a
    // few ms) while the fresh ones come and replace them. Skiing's native map waited for all five lists from four sites
    // on every app start before it could ask for one photo: 2-3 s on a tester's iPhone (Sentry "Slow native: 3.0 s",
    // 25 times 2026-12-11..14; a reopen with the lists in memory took 0.7 s). First start (nothing kept): waits as before.
    // Saving a map for no signal still waits for fresh lists (load, fresh).
    func loadQuick(_ done: @escaping (Bool) -> Void) {
        if useKept() {
            DispatchQueue.main.async { done(true) }
            if !fresh { load { _ in } }   // fresh lists in the background (no signal: asked again next time)
            return
        }
        load(done)
    }
    // As the app starts, on a phone with no kept copy (new, or never in Skiing): the lists are on their way before the page
    // asks for the map, not after. Skiing's very first map waited 0.6 s for them (Real iPhone test 2026-12-26: 2.5 s in all).
    // The map's own loadQuick then joins this load. Offline, or failed: asked again when the map opens.
    func loadFirst() {
        if [0, 1].contains(where: { i in Self.kept(i).map { FileManager.default.fileExists(atPath: $0.path) } ?? false }) { return }
        load(atStart: true) { _ in }
    }
    // true once lists are in memory, from the kept copy if none were yet.
    // A first load still under way (nothing kept before it): false, so the caller waits for it (its files are being
    // written one by one). Files are read outside the lock (the tile rewriter takes it for every download).
    @discardableResult func useKept() -> Bool {
        lock.lock()
        let skip = loaded || !waiting.isEmpty, had = loaded
        lock.unlock()
        if skip { return had }
        let got: [[[Int]]?] = Self.lists.indices.map { i in
            guard let f = Self.kept(i), let d = try? Data(contentsOf: f) else { return nil }
            return (try? JSONSerialization.jsonObject(with: d)) as? [[Int]]
        }
        guard got[0] != nil || got[1] != nil else { return false }
        lock.lock()
        defer { lock.unlock() }
        if loaded { return true }
        if !waiting.isEmpty { return false }
        apply(got, stale: true)
        return true
    }

    // Where each list's last copy is kept on the phone.
    private static func kept(_ i: Int) -> URL? {
        guard let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
            .appendingPathComponent("trail-map", isDirectory: true) else { return nil }
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("winter-list-\(i).json")
    }

    // MapLibre's URL rewriter (TileRewriter, called off the main thread, for every download) for our made-up address.
    private func rewrite(_ url: URL) -> URL {
        let p = url.path.split(separator: "/").map(String.init)
        guard p.count == 4, let z = Int(p[1]), let x = Int(p[2]), let y = Int(p[3]) else { return Self.none }
        return real(p[0], z, x, y) ?? Self.none
    }
    // No photo there: the see-through tile answered on the phone (EmptyTile in NativeGround.swift), never a "not found"
    // (MapLibre then searched all tiles for a stand-in on every frame: the 3D freeze that closed the app) and never the
    // made-up address (that would fail to connect, and MapLibre keeps retrying failed downloads).
    private static let none = EmptyTile.url

    // Is there a photo in this square, for a source of the map's? (Where there is none the phone answers a see-through one.)
    func has(_ source: String, _ z: Int, _ x: Int, _ y: Int) -> Bool {
        let kind = source == "winter" ? "w" : source.hasPrefix("wide") ? "wide" : source == "back" ? "back" : ""
        return kind.isEmpty || real(kind, z, x, y) != nil
    }
    private func real(_ kind: String, _ z: Int, _ x: Int, _ y: Int) -> URL? {
        let bx = z >= 11 ? x >> (z - 11) : 0, by = z >= 11 ? y >> (z - 11) : 0, sq = bx * 4096 + by
        switch kind {
        case "wide":   // wideSite in map3d.js (Japan's on the R2 photo site)
            if Self.inJapan((Double(x) + 0.5) / Double(1 << z) * 360 - 180) { return URL(string: "https://photos.trailfinderapp.ca/trail-finder-wide/\(z)/\(x)/\(y).webp") }
            let k = z < 7 ? 0 : ((x >> (z - 7)) * 31 + (y >> (z - 7))) % 3
            return URL(string: "https://trailfinder-wide-\(k).pages.dev/trail-finder-wide/\(z)/\(x)/\(y).webp")
        case "w":      // winterSite + tfWinterShard in map3d.js
            lock.lock(); defer { lock.unlock() }
            var two = false
            if z >= 11 {
                guard let s = have[sq] else { return nil }
                two = s == 1
            } else {
                guard let n = some["\(z)/\(x)/\(y)"] else { return nil }
                two = n.1 > n.0
            }
            let k = z < 11 ? 0 : (bx * 31 + by) % (two ? 4 : 14)
            let site = two ? "trailfinder-w2-\(k).pages.dev/trail-finder-winter2" : "trailfinder-w1-\(k).pages.dev/trail-finder-winter"
            return URL(string: "https://\(site)/\(z)/\(x)/\(y).webp")
        case "s", _ where kind.hasPrefix("sj"):      // sharpBase in map3d.js ("sj4"...: Japan's, an earlier revision's too: a copy still being saved)
            guard z >= 11 && z <= 15 else { return nil }
            lock.lock(); defer { lock.unlock() }
            if sharpR2.contains(sq) { return URL(string: "https://photos.trailfinderapp.ca/trail-finder-winter2/\(z)/\(x)/\(y).webp\(Self.sharpRev)") }
            let site: String
            if sharpCa.contains(sq) { site = "trailfinder-sharpca-\((bx * 31 + by) % 48)" }
            else if sharpWest.contains(sq) { site = "trailfinder-sharp-\((bx * 31 + by) % 10)" }
            else { return nil }
            return URL(string: "https://\(site).pages.dev/trail-finder-winter2/\(z)/\(x)/\(y).webp\(Self.sharpRev)")
        case "back":
            lock.lock()
            let cfg = backupCfg
            lock.unlock()
            guard let b = cfg, z >= b.minZ, z <= b.maxZ else { return nil }
            if z >= 11, let sqs = b.squares, !sqs.contains(sq) { return nil }
            let k = (z >= 11 ? bx * 31 + by : x * 31 + y) % b.shards
            return URL(string: b.tiles.replacingOccurrences(of: "{k}", with: String(k)).replacingOccurrences(of: "{z}", with: String(z))
                .replacingOccurrences(of: "{x}", with: String(x)).replacingOccurrences(of: "{y}", with: String(y)))
        case "sum":
            guard z >= 11 && z <= 15 else { return nil }
            lock.lock()
            let known = summer
            lock.unlock()
            if let known = known, !known.contains(sq) { return nil }
            let site = z == 15 ? "trailfinder-summer-15" : "trailfinder-summer"
            return URL(string: "https://\(site).pages.dev/trail-finder-summer/\(z)/\(x)/\(y).webp\(Self.summerRev)")
        default: return nil
        }
    }
}
