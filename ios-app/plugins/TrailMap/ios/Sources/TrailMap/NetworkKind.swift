import Foundation
import Network

// Whether the phone is on Wi-Fi (or wired) with no data limits, for the home area that saves itself (offline.js
// homeCheck, alex 2026-11-29): a web page on iPhone can't tell Wi-Fi from cellular. Not "expensive" (cellular, a phone's
// hotspot) and not "constrained" (Low Data Mode). One watcher for the app's whole life; TrailMap.network() reads it.
enum NetworkKind {
    private static let monitor = NWPathMonitor()
    private static var started = false
    private static var path: NWPath?
    private static let lock = NSLock()

    static func start() {
        lock.lock(); defer { lock.unlock() }
        if started { return }
        started = true
        monitor.pathUpdateHandler = { p in lock.lock(); path = p; lock.unlock() }
        monitor.start(queue: DispatchQueue(label: "tf.network"))
    }

    // { online, wifi }: wifi false until the first answer.
    static func now() -> [String: Any] {
        start()
        lock.lock(); let p = path; lock.unlock()
        guard let p = p, p.status == .satisfied else { return ["online": p == nil, "wifi": false] }
        return ["online": true, "wifi": !p.isExpensive && !p.isConstrained]
    }
}
