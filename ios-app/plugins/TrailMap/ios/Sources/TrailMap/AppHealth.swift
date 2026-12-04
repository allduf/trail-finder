import Foundation
import UIKit
import os

// What the iPhone app knows when the page reports a crash (alex 2026-11-29: two restarts in Skiing's 3D map a few
// seconds after opening, with nothing to say why). The page's "crash" is only "the page opened again less than a minute
// after it was last alive": it can't tell the page's own process ending (iOS reloads the page, the app keeps running)
// from the whole app being closed by iOS. health() answers that, and whether iOS said memory was short just before:
//   { started: when this app process started (ms since 1970), warnings: memory warnings since then, lastWarning: the
//     last one's time (ms, 0 = none), freeAtWarning / freeNow: MB this app could still use then / now (0 = unknown),
//     lastCrash: the time (ms) the app before this one came to the screen, when it ended while still on screen (0 = it
//     ended normally), with lastCrashWarning / lastCrashFree: its last memory warning (ms, 0 = none) and MB free then }
// lastCrash (alex 2026-12-03, 3:11 PM: the app stopped while Skiing's 3D map opened and was reopened 2 minutes later,
// so the page's one-minute rule didn't count it and no alert came): "on screen" is kept on the phone from coming to
// the screen until going to the background, so an app that died on screen leaves it set, however late it reopens. A
// swipe-away from the app switcher comes after the background, so it isn't a crash. Nor is a phone that switched off
// (flat battery, cold): the phone's start time is kept with the mark, and a phone started since doesn't count. Given
// once, then cleared.
// Nothing is sent anywhere from here: the page adds it to its own crash line (usage.js).
enum AppHealth {
    private static let lock = NSLock()
    private static var started = 0.0, warnings = 0, lastWarning = 0.0, freeAtWarning = 0
    private static var lastCrash = 0.0, lastCrashWarning = 0.0, lastCrashFree = 0
    private static var watching = false
    private static let FG = "tfHealthOnScreen", BOOT = "tfHealthBoot", WARN = "tfHealthWarning", WARN_FREE = "tfHealthWarningFree"

    // When the phone itself started (ms since 1970, 0 = unknown).
    private static func bootMs() -> Double {
        var tv = timeval(), size = MemoryLayout<timeval>.stride, mib: [Int32] = [CTL_KERN, KERN_BOOTTIME]
        guard sysctl(&mib, 2, &tv, &size, nil, 0) == 0, tv.tv_sec > 0 else { return 0 }
        return Double(tv.tv_sec) * 1000 + Double(tv.tv_usec) / 1000
    }

    private static func nowMs() -> Double { Date().timeIntervalSince1970 * 1000 }

    static func start() {
        lock.lock()
        defer { lock.unlock() }
        guard !watching else { return }
        watching = true
        started = nowMs()
        let d = UserDefaults.standard
        let fg = d.double(forKey: FG)
        let boot = d.double(forKey: BOOT), bootNow = bootMs()
        let sameStart = boot > 0 && bootNow > 0 && abs(boot - bootNow) < 10_000
        if fg > 0 && sameStart {
            lastCrash = fg
            let w = d.double(forKey: WARN)
            if w >= fg { lastCrashWarning = w; lastCrashFree = d.integer(forKey: WARN_FREE) }
        }
        d.removeObject(forKey: FG); d.removeObject(forKey: BOOT); d.removeObject(forKey: WARN); d.removeObject(forKey: WARN_FREE)
        let nc = NotificationCenter.default
        nc.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: nil) { _ in
            lock.lock()
            warnings += 1
            lastWarning = nowMs()
            freeAtWarning = freeMB()
            let w = lastWarning, f = freeAtWarning
            lock.unlock()
            UserDefaults.standard.set(w, forKey: WARN)
            UserDefaults.standard.set(f, forKey: WARN_FREE)
        }
        nc.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil) { _ in onScreen(true) }
        nc.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil) { _ in onScreen(false) }
        nc.addObserver(forName: UIApplication.willTerminateNotification, object: nil, queue: nil) { _ in onScreen(false) }
        DispatchQueue.main.async { if UIApplication.shared.applicationState == .active { onScreen(true) } }
    }
    private static func onScreen(_ on: Bool) {
        let d = UserDefaults.standard
        if on { d.set(bootMs(), forKey: BOOT); d.set(nowMs(), forKey: FG) } else { d.removeObject(forKey: FG); d.removeObject(forKey: BOOT); d.removeObject(forKey: WARN); d.removeObject(forKey: WARN_FREE) }
    }
    static func freeMB() -> Int {
        if #available(iOS 13.0, *) { return Int(os_proc_available_memory() / (1024 * 1024)) }
        return 0
    }
    static func now() -> [String: Any] {
        lock.lock()
        defer { lock.unlock() }
        let r: [String: Any] = ["started": started, "warnings": warnings, "lastWarning": lastWarning, "freeAtWarning": freeAtWarning, "freeNow": freeMB(),
                                "lastCrash": lastCrash, "lastCrashWarning": lastCrashWarning, "lastCrashFree": lastCrashFree]
        lastCrash = 0; lastCrashWarning = 0; lastCrashFree = 0
        return r
    }
}
