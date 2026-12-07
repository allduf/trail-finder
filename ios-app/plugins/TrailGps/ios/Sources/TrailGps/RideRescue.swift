import CoreLocation
import Foundation
import UIKit

// Keeps a ride recording when iOS closes the app in the middle of it (alex's ski day 2026-12-05: the app crashed in his
// pocket at about 11:25 and the ride lost 101 min, until he opened the app again).
// While a ride records, iOS 17 and later hold a "background activity session" for it and a live location stream. If
// the app is closed (a crash, or iOS needing the memory), iOS opens it again in the background as soon as there is a
// new position, and AppDelegate calls RideRescue.appLaunched(): the session is joined again and every fix goes into
// the same ride-fixes.jsonl file the plugin writes. When the page comes back (Carry on), the plugin hands them over
// like any fixes it kept with the phone locked. Older iPhones (iOS 16) record as before.
// All of it runs on the main thread, like the plugin.
public final class RideRescue {
    public static let shared = RideRescue()

    static let flagKey = "tfGpsRecording"                   // when the ride being recorded started (ms), or none
    static let keepMs: Double = 12 * 3600 * 1000            // a ride with nothing for 12 h was left behind

    private var session: Any?                               // CLBackgroundActivitySession (iOS 17+)
    private var stream: Task<Void, Never>?
    private(set) var rescuing = false                       // writing fixes itself: the app was opened again mid-ride
    private var rescuedAt: Double = 0
    private var forward: (([String: Any]) -> Void)?         // the plugin, once it's loaded again
    private var file: FileHandle?

    static var fileURL: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("ride-fixes.jsonl")
    }

    static func fixOf(_ l: CLLocation) -> [String: Any] {
        var fix: [String: Any] = [
            "lat": l.coordinate.latitude,
            "lon": l.coordinate.longitude,
            "acc": l.horizontalAccuracy,
            "time": (l.timestamp.timeIntervalSince1970 * 1000).rounded()
        ]
        if l.verticalAccuracy >= 0 { fix["alt"] = l.altitude }
        if l.speed >= 0 { fix["speed"] = l.speed }
        if l.course >= 0 { fix["heading"] = l.course }
        return fix
    }

    /// From AppDelegate's didFinishLaunching: every launch, in the background or not. Does nothing unless a ride was
    /// still recording when the app was closed.
    public static func appLaunched() {
        // Right away (didFinishLaunching is on the main thread), so it's rescuing before the plugin loads and attaches.
        if Thread.isMainThread { shared.rescueIfRecording() } else { DispatchQueue.main.sync { shared.rescueIfRecording() } }
    }

    private func rescueIfRecording() {
        let d = UserDefaults.standard
        let started = d.double(forKey: RideRescue.flagKey)
        guard started > 0 else { return }
        let now = Date().timeIntervalSince1970 * 1000
        let touched = ((try? FileManager.default.attributesOfItem(atPath: RideRescue.fileURL.path)[.modificationDate]) as? Date)
            .map { $0.timeIntervalSince1970 * 1000 } ?? 0
        if now - max(started, touched) > RideRescue.keepMs { d.removeObject(forKey: RideRescue.flagKey); return }
        guard #available(iOS 17.0, *) else { return }
        rescuing = true
        rescuedAt = now
        hold()
    }

    /// A ride starts or carries on (the page's start, the app in front). The plugin's own GPS records it from here.
    func began() {
        if UserDefaults.standard.double(forKey: RideRescue.flagKey) <= 0 {
            UserDefaults.standard.set(Date().timeIntervalSince1970 * 1000, forKey: RideRescue.flagKey)
            RideRescue.dropOldBattery()
        }
        UIDevice.current.isBatteryMonitoringEnabled = true   // ready before the first sample
        handOver()
        if #available(iOS 17.0, *) { hold() }
    }

    /// The ride is over (saved, dropped or stopped).
    func ended() {
        UserDefaults.standard.removeObject(forKey: RideRescue.flagKey)
        RideRescue.lastMinute = 0   // the battery log stays: the page reads it when the ride is saved, after the stop
        handOver()
        stream?.cancel()
        stream = nil
        if #available(iOS 17.0, *) { (session as? CLBackgroundActivitySession)?.invalidate() }
        session = nil
    }

    /// The plugin is loaded again in a rescued app: the fixes go to it from now on (it keeps them and tells the page).
    func attach(_ to: @escaping ([String: Any]) -> Void) {
        guard rescuing else { return }
        closeFile()
        forward = to
    }

    /// The plugin's own GPS is on again: stop passing fixes on (the stream stays, so iOS can still bring the app back).
    func handOver() {
        rescuing = false
        forward = nil
        closeFile()
    }

    @available(iOS 17.0, *)
    private func hold() {
        // Made again on each launch: that joins the session started before the app was closed (WWDC23 "Discover
        // streamlined location updates"). A brand new one can only start with the app on screen.
        if session == nil { session = CLBackgroundActivitySession() }
        guard stream == nil else { return }
        stream = Task { @MainActor [weak self] in
            do {
                for try await u in CLLocationUpdate.liveUpdates(.fitness) {
                    guard let self = self, !Task.isCancelled else { return }
                    guard self.rescuing, let l = u.location, l.horizontalAccuracy >= 0 else { continue }
                    // Nobody came back to the ride in 12 h: it was left behind, so stop the GPS.
                    if Date().timeIntervalSince1970 * 1000 - self.rescuedAt > RideRescue.keepMs { self.ended(); return }
                    let fix = RideRescue.fixOf(l)
                    if let f = self.forward { f(fix) } else { self.write(fix) }
                }
            } catch {}
        }
    }

    private func write(_ fix: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: fix) else { return }
        if file == nil {
            let url = RideRescue.fileURL
            if !FileManager.default.fileExists(atPath: url.path) { FileManager.default.createFile(atPath: url.path, contents: nil) }
            file = try? FileHandle(forWritingTo: url)
            _ = try? file?.seekToEnd()
        }
        try? file?.write(contentsOf: data + Data("\n".utf8))
        RideRescue.minute(file)
    }

    // Once a minute while a ride records (alex 2026-12-07, "never lose a recorded ride"), from the plugin's keep() and
    // the rescue's write(): the fixes file is forced onto the phone's storage (so even the phone switching off keeps all
    // but the last minute), and the battery level is noted for the page (ride-stats.js batteryUse: % used per hour).
    static var lastMinute: Double = 0
    static var batteryURL: URL { fileURL.deletingLastPathComponent().appendingPathComponent("ride-battery.jsonl") }
    static func minute(_ file: FileHandle?) {
        let now = Date().timeIntervalSince1970 * 1000
        guard now - lastMinute >= 60000 else { return }
        lastMinute = now
        try? file?.synchronize()
        let dev = UIDevice.current
        if !dev.isBatteryMonitoringEnabled { dev.isBatteryMonitoringEnabled = true }
        let level = dev.batteryLevel
        guard level >= 0 else { return }   // unknown (the simulator)
        let charging = dev.batteryState == .charging || dev.batteryState == .full
        let line = "[\(Int(now)),\(Int((level * 100).rounded())),\(charging ? 1 : 0)]\n"
        let url = batteryURL
        if !FileManager.default.fileExists(atPath: url.path) { FileManager.default.createFile(atPath: url.path, contents: nil) }
        guard let h = try? FileHandle(forWritingTo: url) else { return }
        _ = try? h.seekToEnd()
        try? h.write(contentsOf: Data(line.utf8))
        try? h.close()
    }

    /// A new ride: a battery log last written over 12 h ago is from rides long saved (each ride reads its own times).
    static func dropOldBattery() {
        let url = batteryURL
        let at = (try? FileManager.default.attributesOfItem(atPath: url.path)[.modificationDate]) as? Date
        if let at = at, Date().timeIntervalSince(at) > RideRescue.keepMs / 1000 { try? FileManager.default.removeItem(at: url) }
    }

    /// The battery log of the ride being recorded: [[time ms, level 0-100, charging 0/1]], oldest first.
    static func batteryLog() -> [[Double]] {
        guard let text = try? String(contentsOf: batteryURL, encoding: .utf8) else { return [] }
        return text.split(separator: "\n").compactMap { line in
            (try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [NSNumber])?.map { $0.doubleValue }
        }
    }

    private func closeFile() {
        try? file?.close()
        file = nil
    }
}
