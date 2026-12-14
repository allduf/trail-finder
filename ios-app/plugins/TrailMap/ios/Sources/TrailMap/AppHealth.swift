import Foundation
import UIKit
import os
import MetricKit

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
// diags (alex 2026-12-13, after 3 Skiing 3D crashes with no TestFlight report): what crashed, from Apple's own crash
// diagnostics (MetricKit, delivered by iOS when the app next opens): the exception, the signal and the first frames of
// the crashed thread (binary name + offset, no names or places). Kept on the phone until the page asks for them
// (health({diags: true}), only with usage sharing on).
// Nothing is sent anywhere from here: the page adds it to its own crash line (usage.js).
enum AppHealth {
    private static let lock = NSLock()
    private static var started = 0.0, warnings = 0, lastWarning = 0.0, freeAtWarning = 0
    private static var lastCrash = 0.0, lastCrashWarning = 0.0, lastCrashFree = 0
    private static var watching = false
    private static let DIAGS = "tfHealthDiags"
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
        MXMetricManager.shared.add(CrashWatch.shared)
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
    // withDiags: the page asks for the crash records only when it can send them (usage sharing on); until then they stay.
    static func now(withDiags: Bool = false) -> [String: Any] {
        lock.lock()
        defer { lock.unlock() }
        let r: [String: Any] = ["started": started, "warnings": warnings, "lastWarning": lastWarning, "freeAtWarning": freeAtWarning, "freeNow": freeMB(),
                                "lastCrash": lastCrash, "lastCrashWarning": lastCrashWarning, "lastCrashFree": lastCrashFree]
        lastCrash = 0; lastCrashWarning = 0; lastCrashFree = 0
        var out = r
        let d = UserDefaults.standard
        if withDiags, let diags = d.array(forKey: DIAGS) as? [[String: Any]], !diags.isEmpty { out["diags"] = diags; d.removeObject(forKey: DIAGS) }
        return out
    }

    // A crash diagnostic in a few words: "EXC_BAD_ACCESS SIGSEGV · <reason> · MapLibre+0x7a9f0 < App+0x1234 < ..."
    static func describe(_ c: MXCrashDiagnostic) -> String {
        // The app build first: the frames' offsets can only be read against that build's symbols.
        var parts: [String] = ["build \(c.metaData.applicationBuildVersion)"]
        let type = c.exceptionType.map { exceptionName($0.intValue) } ?? ""
        let sig = c.signal.map { signalName($0.intValue) } ?? ""
        let head = [type, sig].filter { !$0.isEmpty }.joined(separator: " ")
        if !head.isEmpty { parts.append(head) }
        if #available(iOS 17.0, *), let why = c.exceptionReason {
            let t = [why.exceptionName, why.composedMessage].filter { !$0.isEmpty }.joined(separator: ": ")
            if !t.isEmpty { parts.append(String(t.prefix(80))) }
        } else if let why = c.terminationReason, !why.isEmpty { parts.append(String(why.prefix(80))) }
        let frames = topFrames(c.callStackTree.jsonRepresentation(), 10)
        if !frames.isEmpty { parts.append(frames.joined(separator: " < ")) }
        return parts.joined(separator: " · ")
    }
    // System libraries a crash usually passes through (abort, a Swift trap, an uncaught exception) before our code.
    private static let SYSTEM = ["libsystem_", "libc++", "libobjc", "libdispatch", "CoreFoundation", "Foundation", "libswiftCore", "libdyld", "dyld", "UIKitCore", "GraphicsServices"]
    // The crashed thread's frames, innermost first ("MapLibre+0x7a9f0"): the first frame; in each run of frames from one
    // library that isn't a system one, its first three and its last (where that library was entered); and the first frame
    // of every library after a change, system ones too, so the record shows what started the work (QuartzCore: the screen's
    // frame clock; FrontBoardServices: iOS moving the app on or off screen). alex's iPhone, 2026-12-14 8:31 PM: a watchdog
    // with six frames inside MapLibre's drawing and nothing about who asked it to draw.
    private static func topFrames(_ json: Data, _ n: Int) -> [String] {
        guard let o = try? JSONSerialization.jsonObject(with: json) as? [String: Any],
              let stacks = o["callStacks"] as? [[String: Any]] else { return [] }
        let st = stacks.first { ($0["threadAttributed"] as? Bool) == true } ?? stacks.first
        var frame = (st?["callStackRootFrames"] as? [[String: Any]])?.first, all: [(String, UInt64)] = []
        while let f = frame, all.count < 200 {
            all.append(((f["binaryName"] as? String) ?? "?", (f["offsetIntoBinaryTextSegment"] as? NSNumber)?.uint64Value ?? 0))
            frame = (f["subFrames"] as? [[String: Any]])?.first
        }
        return pick(all, n).map { "\($0.0)+0x\(String($0.1, radix: 16))" }
    }
    static func pick(_ all: [(String, UInt64)], _ n: Int) -> [(String, UInt64)] {
        var out: [(String, UInt64)] = [], run = 0
        for (i, f) in all.enumerated() where out.count < n {
            let system = SYSTEM.contains { f.0.hasPrefix($0) }
            let changed = i == 0 || all[i - 1].0 != f.0
            run = changed ? 0 : run + 1
            let lastOfRun = i + 1 == all.count || all[i + 1].0 != f.0
            // System libraries one after another take one place between them (an abort passes through six or more).
            let keptSystem = out.last.map { o in SYSTEM.contains { o.0.hasPrefix($0) } } ?? false
            if (changed && !(system && keptSystem)) || (!system && (run < 3 || lastOfRun)) { out.append(f) }
        }
        return out
    }
    private static func exceptionName(_ t: Int) -> String {
        switch t { case 1: return "EXC_BAD_ACCESS"; case 2: return "EXC_BAD_INSTRUCTION"; case 3: return "EXC_ARITHMETIC"; case 5: return "EXC_SOFTWARE"
        case 6: return "EXC_BREAKPOINT"; case 10: return "EXC_CRASH"; case 11: return "EXC_RESOURCE"; case 12: return "EXC_GUARD"; default: return "EXC_\(t)" }
    }
    private static func signalName(_ s: Int) -> String {
        switch s { case 4: return "SIGILL"; case 5: return "SIGTRAP"; case 6: return "SIGABRT"; case 8: return "SIGFPE"; case 9: return "SIGKILL"
        case 10: return "SIGBUS"; case 11: return "SIGSEGV"; default: return "SIG\(s)" }
    }
    // Apple's crash diagnostics from the last runs (iOS 15+: given right after the app opens again), kept until asked.
    static func keep(_ payloads: [MXDiagnosticPayload]) {
        var found: [[String: Any]] = []
        for p in payloads {
            for c in p.crashDiagnostics ?? [] {
                found.append(["at": p.timeStampEnd.timeIntervalSince1970 * 1000, "text": describe(c), "build": c.applicationVersion])
            }
        }
        guard !found.isEmpty else { return }
        lock.lock()   // MetricKit calls this on its own queue, often while the page asks now()
        defer { lock.unlock() }
        let d = UserDefaults.standard
        let old = (d.array(forKey: DIAGS) as? [[String: Any]]) ?? []
        d.set(Array((old + found).suffix(5)), forKey: DIAGS)
    }
}

final class CrashWatch: NSObject, MXMetricManagerSubscriber {
    static let shared = CrashWatch()
    func didReceive(_ payloads: [MXDiagnosticPayload]) { AppHealth.keep(payloads) }
}
