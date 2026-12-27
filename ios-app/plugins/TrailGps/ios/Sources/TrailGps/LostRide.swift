import Foundation

// A ride dropped by mistake before the app kept unsaved rides (alex's ski day 2026-12-27: a double tap on Stop hit Don't
// save). The page's database marks a deleted ride's space as free but leaves its bytes there until something new is
// written over them. So the first launch of this build copies that one database ("trail-finder-rides", the app's own),
// before the page opens; the page (lost-ride.js) then looks through the copy for the ride's points. The copy is made
// once, stays on the phone, is left out of iCloud backups, and is deleted after 14 days or when the rider signs out.
public enum LostRide {
    private static let flagKey = "tfRideCopyAt"             // when the copy was made (ms)
    private static let keepMs: Double = 14 * 86400 * 1000
    private static let partBytes = 1 << 20
    // WebKit names a database's folder by the SHA-256 of the database's name: "trail-finder-rides".
    private static let folder = "2950A0A8F386D6028C4AD67613A113A1C42E2EE243F4656C3D51C95452A655A0"
    private static let names = ["IndexedDB.sqlite3", "IndexedDB.sqlite3-wal"]

    private static var dir: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("ride-copy")
    }

    /// From AppDelegate's didFinishLaunching, before the page's web view exists.
    public static func appLaunched() {
        let d = UserDefaults.standard, at = d.double(forKey: flagKey), now = Date().timeIntervalSince1970 * 1000
        if at > 0 {
            if now - at > keepMs { DispatchQueue.global(qos: .utility).async { drop() } }
            return
        }
        let fm = FileManager.default
        drop()                                              // a copy cut short by the app closing
        let web = fm.urls(for: .libraryDirectory, in: .userDomainMask)[0].appendingPathComponent("WebKit")
        guard let all = fm.enumerator(at: web, includingPropertiesForKeys: nil) else { return }
        var n = 0, ok = true
        for case let url as URL in all where url.lastPathComponent == folder {
            all.skipDescendants()
            for name in names {
                let from = url.appendingPathComponent(name)
                guard fm.fileExists(atPath: from.path) else { continue }
                if n == 0 {
                    try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
                    var noBackup = URLResourceValues()
                    noBackup.isExcludedFromBackup = true
                    var to = dir
                    try? to.setResourceValues(noBackup)
                }
                do { try fm.copyItem(at: from, to: dir.appendingPathComponent("\(n)-\(name)")) } catch { ok = false }
                n += 1
            }
        }
        if ok { d.set(now, forKey: flagKey) }               // else tried again at the next launch
    }

    static func files() -> [[String: Any]] {
        let list = (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return list.map { ["name": $0.lastPathComponent, "size": (try? $0.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0] }
    }

    static func part(_ name: String, from: Int) -> Data? {
        guard from >= 0, files().contains(where: { $0["name"] as? String == name }),
              let h = try? FileHandle(forReadingFrom: dir.appendingPathComponent(name)) else { return nil }
        defer { try? h.close() }
        guard (try? h.seek(toOffset: UInt64(from))) != nil else { return nil }
        return (try? h.read(upToCount: partBytes)) ?? Data()
    }

    static func drop() { try? FileManager.default.removeItem(at: dir) }
}
