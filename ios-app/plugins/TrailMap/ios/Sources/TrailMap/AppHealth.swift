import Foundation
import UIKit
import os

// What the iPhone app knows when the page reports a crash (alex 2026-11-29: two restarts in Skiing's 3D map a few
// seconds after opening, with nothing to say why). The page's "crash" is only "the page opened again less than a minute
// after it was last alive": it can't tell the page's own process ending (iOS reloads the page, the app keeps running)
// from the whole app being closed by iOS. health() answers that, and whether iOS said memory was short just before:
//   { started: when this app process started (ms since 1970), warnings: memory warnings since then, lastWarning: the
//     last one's time (ms, 0 = none), freeAtWarning / freeNow: MB this app could still use then / now (0 = unknown) }
// Nothing is sent anywhere from here: the page adds it to its own crash line (usage.js).
enum AppHealth {
    private static let lock = NSLock()
    private static var started = 0.0, warnings = 0, lastWarning = 0.0, freeAtWarning = 0
    private static var watching = false

    static func start() {
        lock.lock()
        defer { lock.unlock() }
        guard !watching else { return }
        watching = true
        started = Date().timeIntervalSince1970 * 1000
        NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: nil) { _ in
            lock.lock()
            warnings += 1
            lastWarning = Date().timeIntervalSince1970 * 1000
            freeAtWarning = freeMB()
            lock.unlock()
        }
    }
    static func freeMB() -> Int {
        if #available(iOS 13.0, *) { return Int(os_proc_available_memory() / (1024 * 1024)) }
        return 0
    }
    static func now() -> [String: Any] {
        lock.lock()
        defer { lock.unlock() }
        return ["started": started, "warnings": warnings, "lastWarning": lastWarning, "freeAtWarning": freeAtWarning, "freeNow": freeMB()]
    }
}
