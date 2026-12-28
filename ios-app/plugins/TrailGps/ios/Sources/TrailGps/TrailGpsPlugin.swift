#if canImport(ActivityKit)
import ActivityKit
#endif
import AVFoundation
import Capacitor
import CoreLocation
import Foundation
import UIKit

// The iPhone app's own GPS for recording rides (the website reaches it through native-gps.js).
// Unlike the web page's GPS it keeps going with the phone locked or the app in the background
// (UIBackgroundModes "location" in the app's Info.plist; iOS shows the blue location pill meanwhile).
// Every fix is also written to a file, so the page can fetch the ones it missed while iOS held it
// asleep, reloaded it, or the app was closed mid-ride. If iOS closes the app mid-ride, RideRescue.swift (iOS 17+) has
// iOS open it again in the background and goes on writing fixes to that file.
// Spoken directions (navigate.js): speak(text) says it over the music (which dips meanwhile), and
// cues(list) hands over a planned ride's turns ([lat, lon, metres, text]) so they are still spoken
// with the phone locked, when the page itself is asleep: each one once, when a fix comes that close.
// Speaking in the background needs UIBackgroundModes "audio" in the app's Info.plist.
// Live location (live.js): live(config) sends where the phone is to the live location server every 20 s, from here,
// so it keeps going with the phone locked, ride or no ride. live({ grp: "" }) stops it. While only sharing (not
// recording a ride) the GPS asks for less (10 m), to save battery.
// Lock screen (navigate.js): activity({ action: "start" | "update" | "end", ... }) shows the ride on the lock screen
// and in the Dynamic Island (iOS 16.2+, the RideActivity extension in ios-app/ios/App draws it). The page sends the
// km, climb and the trail you're on while it's awake; with the phone locked, the km and climb carry on from the fixes here.
// Directions (go-there.js, like Google Maps): activity() also takes the next turn (turn, turnM, arrow, leftKm, eta), and
// turns({ list: [[lat, lon, metres along, text, arrow]...], total, mps, asleep }) hands over the turns still ahead, so
// with the phone locked the lock screen and Dynamic Island keep showing the next turn, how far, the km left and the
// arrival time, worked out here from each fix.
#if canImport(ActivityKit)
// The same as RideAttributes in ios-app/ios/App/RideActivity/RideActivity.swift (the lock screen matches them by name).
struct RideAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var km: Double
        var climb: Int
        var line: String
        var paused: Bool
        var pausedText: String
        // Directions (go-there.js): the next turn, metres to it (-1: none), its arrow, km left, arrival (s since 1970, 0: none)
        var turn: String
        var turnM: Int
        var arrow: String
        var leftKm: Double
        var eta: Double
    }
    var sport: String
    var title: String
    var start: Date
}
#endif

@objc(TrailGpsPlugin)
public class TrailGpsPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate, AVSpeechSynthesizerDelegate {
    public let identifier = "TrailGpsPlugin"
    public let jsName = "TrailGps"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "fixes", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cues", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "live", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "activity", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "turns", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepGoing", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "battery", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "rideCopy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkin", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "voice", returnType: CAPPluginReturnPromise)
    ]

    private static let keepMs: Double = 12 * 3600 * 1000   // older fixes left in the file are from a ride long over

    private var manager: CLLocationManager?
    private var running = false
    private var waiting: [CAPPluginCall] = []              // start calls waiting for the permission answer
    private var saved: [[String: Any]] = []
    private var file: FileHandle?
    private let speaker = AVSpeechSynthesizer()
    private var voiceLang = "en-CA"                         // the page's language: "fr-CA" when the app is in French
    private var cueList: [(lat: Double, lon: Double, r: Double, text: String)] = []
    private var cueNext = 0                                 // cues come in riding order: the next one to say
    private var recording = false                           // a ride is recording (start ... stop)
    private var liveCfg: [String: Any]?                     // live location: where and as whom to send, or nil
    private var liveSent: Double = 0                        // when the last one went (ms)
    private var liveBusy = false
    // The last good fix and a beat that sends it again: a rider standing still with the phone locked gets no new fix
    // (10 m steps), so nothing went out and the group saw them red "No contact" after 3 min (ADV bug hunt G2, 2026-12-17).
    private var liveLast: CLLocation?
    private var liveBeat: Timer?
    // A check-in alarm asked for just before the ride's GPS is on (the page asks at Start, the location question may
    // still be up): set the moment recording starts, so it doesn't wait for the page, which sleeps once locked (J3).
    private var checkinWant: (mins: Double, title: String, body: String)?
    // The lock screen ride: what it shows, and the last fix it counted from
    private var actOn = false
    private var actKm: Double = 0
    private var actClimb: Double = 0
    private var actLine = ""
    private var actPaused = false
    private var actPausedText = ""
    private var actLast: CLLocation?
    private var actAltBase: Double?
    private var actPushed: Double = 0                       // when the lock screen was last updated (ms)
    private var actFromPage: Double = 0                     // when the page last sent numbers (ms)
    private var actRef: Any?                                // Activity<RideAttributes> (iOS 16.2+)
    // Directions: the next turn shown, and the turns ahead for when the page is asleep
    private var actTurn = ""
    private var actTurnM = -1
    private var actArrow = ""
    private var actLeftKm: Double = 0
    private var actEta: Double = 0                          // seconds since 1970
    private var turnList: [(lat: Double, lon: Double, at: Double, text: String, arrow: String)] = []
    private var turnNext = 0
    private var turnTotal: Double = 0
    private var turnMps: Double = 13

    private var fileURL: URL { RideRescue.fileURL }

    override public func load() {
        DispatchQueue.main.async {
            if let text = try? String(contentsOf: self.fileURL, encoding: .utf8) {
                let since = Date().timeIntervalSince1970 * 1000 - TrailGpsPlugin.keepMs
                self.saved = text.split(separator: "\n").compactMap { line in
                    guard let fix = try? JSONSerialization.jsonObject(with: Data(line.utf8)) as? [String: Any],
                          (fix["time"] as? Double ?? 0) > since else { return nil }
                    return fix
                }
                if self.saved.isEmpty { try? FileManager.default.removeItem(at: self.fileURL) }
            }
            // The app was closed mid-ride and iOS opened it again (RideRescue.swift): its fixes come here now, kept and
            // passed to the page like the plugin's own, until the page carries on with the ride (start).
            RideRescue.shared.attach { [weak self] fix in
                guard let self = self else { return }
                self.keep(fix)
                self.notifyListeners("fix", data: fix)
            }
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let m = self.manager ?? self.makeManager()
            switch m.authorizationStatus {
            case .notDetermined:
                self.waiting.append(call)
                m.requestWhenInUseAuthorization()
            case .denied, .restricted:
                call.reject("Location is turned off for Trail Finder", "DENIED")
            default:
                self.recording = true
                RideRescue.shared.began()
                self.begin()
                self.tune()
                self.armWanted()
                call.resolve(["running": true])
            }
        }
    }

    // keepGoing({ on }): an offline map is saving (offline.js, alex 2026-11-21: "can the app continue to download an
    // offline map if you quite the app?"). Leaving the app, iOS gives it the extra time it allows a finishing task
    // (usually under a minute) before pausing it; the area then finishes the next time the app opens.
    private var saveTask: UIBackgroundTaskIdentifier = .invalid
    @objc func keepGoing(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            if on && self.saveTask == .invalid {
                self.saveTask = UIApplication.shared.beginBackgroundTask(withName: "offline-map-save") { [weak self] in self?.endSaveTask() }
            } else if !on { self.endSaveTask() }
            call.resolve()
        }
    }
    private func endSaveTask() {
        guard saveTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(saveTask)
        saveTask = .invalid
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.recording = false
            self.checkinWant = nil
            CheckInAlarm.shared.off()
            RideRescue.shared.ended()
            self.turnList = []
            self.actTurn = ""; self.actTurnM = -1; self.actArrow = ""; self.actLeftKm = 0; self.actEta = 0
            self.endActivity()
            if self.liveCfg == nil { self.halt() } else { self.cueList = []; self.cueNext = 0; self.tune() }
            self.saved = []
            try? self.file?.close()
            self.file = nil
            try? FileManager.default.removeItem(at: self.fileURL)
            call.resolve()
        }
    }

    // The fixes kept since `after` (ms since 1970), oldest first.
    @objc func fixes(_ call: CAPPluginCall) {
        let after = call.getDouble("after") ?? 0
        DispatchQueue.main.async {
            call.resolve([
                "fixes": self.saved.filter { ($0["time"] as? Double ?? 0) > after },
                "running": self.running || RideRescue.shared.rescuing,
                "recording": self.recording || RideRescue.shared.rescuing
            ])
        }
    }

    // The phone's battery level once a minute while the ride records (RideRescue.minute): { log: [[time, level, charging]] }.
    @objc func battery(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(["log": RideRescue.batteryLog()]) }
    }

    // The copy of the page's ride storage, to look for a ride dropped by mistake (LostRide.swift, lost-ride.js):
    // rideCopy() lists its files, rideCopy({ file, from }) gives up to 1 MB of one in base64, rideCopy({ drop }) deletes it.
    @objc func rideCopy(_ call: CAPPluginCall) {
        let file = call.getString("file"), from = call.getInt("from") ?? 0, drop = call.getBool("drop") ?? false
        DispatchQueue.global(qos: .userInitiated).async {
            if drop { LostRide.drop(); call.resolve(["files": []]); return }
            guard let file = file else { call.resolve(["files": LostRide.files()]); return }
            guard let data = LostRide.part(file, from: from) else { call.reject("No such file"); return }
            call.resolve(["data": data.base64EncodedString()])
        }
    }

    // Adventure moto's check-in alarm (CheckInAlarm.swift): checkin({ mins, title, body, reset }) sets it while a ride
    // records (mins 0 takes it off; reset: the rider answered, count from now); checkin({ peek: true }) only asks.
    // Answers { ringing, rangAt }, and a "checkin" event says when it starts or stops ringing.
    @objc func checkin(_ call: CAPPluginCall) {
        let peek = call.getBool("peek") ?? false
        let mins = call.getDouble("mins") ?? 0
        let title = call.getString("title") ?? ""
        let body = call.getString("body") ?? ""
        let reset = call.getBool("reset") ?? false
        DispatchQueue.main.async {
            let a = CheckInAlarm.shared
            a.onChange = { [weak self] on in self?.notifyListeners("checkin", data: ["ringing": on]) }
            if !peek {
                a.set(mins: self.recording ? mins : 0, title: title, body: body, reset: reset)
                if !self.recording && mins > 0 { self.checkinWant = (mins: mins, title: title, body: body) } else { self.checkinWant = nil }
            }
            // A wish kept for the ride's start answers with its minutes and kept: the page then leaves the alarm to the
            // phone instead of reading "mins 0" as no native alarm and ringing its own too (Fable review, 2026-12-18).
            let w = self.checkinWant
            call.resolve(["ringing": a.ringing, "rangAt": a.rangAt, "mins": w?.mins ?? a.mins, "kept": w != nil])
        }
    }

    private func armWanted() {
        guard let w = checkinWant, recording else { return }
        checkinWant = nil
        CheckInAlarm.shared.set(mins: w.mins, title: w.title, body: w.body, reset: true)
    }

    // While live location is on: every `every` seconds the last good fix goes again if no new one came (sendLive keeps
    // its own pace, so moving riders send as before). Stops with live location.
    private func beatLive() {
        liveBeat?.invalidate()
        liveBeat = nil
        guard let cfg = liveCfg else { liveLast = nil; return }
        let every = cfg["every"] as? Double ?? 20
        liveBeat = Timer.scheduledTimer(withTimeInterval: every, repeats: true) { [weak self] _ in
            guard let self = self else { return }
            if self.liveCfg == nil { self.beatLive(); return }
            // Only while this phone's GPS runs: then no new fix means it hasn't moved 10 m. With the GPS off, the last
            // fix is no longer where the rider is, so nothing goes.
            if self.running, let l = self.liveLast, -l.timestamp.timeIntervalSinceNow < 1800 { self.sendLive(l, beat: true) }
        }
    }

    // The language the turns are said in (ADV review C15, 2026-12-10): the page sends "fr-CA" when the app is in French, and
    // from then on sends its words in French. Only en and fr are taken.
    @objc func voice(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "en-CA"
        DispatchQueue.main.async {
            self.voiceLang = lang.hasPrefix("fr") ? "fr-CA" : "en-CA"
            call.resolve(["lang": self.voiceLang])
        }
    }

    @objc func speak(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        DispatchQueue.main.async {
            if !text.isEmpty { self.say(text) }
            call.resolve()
        }
    }

    // A planned ride's turns, for when the phone is locked. An empty list clears them.
    @objc func cues(_ call: CAPPluginCall) {
        let list = call.getArray("list") ?? []
        DispatchQueue.main.async {
            self.cueList = list.compactMap { item in
                guard let a = item as? [Any], a.count >= 4,
                      let lat = (a[0] as? NSNumber)?.doubleValue, let lon = (a[1] as? NSNumber)?.doubleValue,
                      let r = (a[2] as? NSNumber)?.doubleValue, let text = a[3] as? String else { return nil }
                return (lat: lat, lon: lon, r: r, text: text)
            }
            self.cueNext = 0
            call.resolve(["count": self.cueList.count])
        }
    }

    // Live location on or off. On: the GPS starts (if it wasn't recording already) and each fix may be sent.
    @objc func live(_ call: CAPPluginCall) {
        let grp = call.getString("grp") ?? ""
        // Seconds between sends: 20, or 30 with the group ride battery saver (live.js), kept to 10-120. Worked out here, not
        // inside the list below (a long mixed list is slow for Swift to type-check).
        let askedEvery: Double = call.getDouble("every") ?? 20
        let every: Double = Swift.min(120, Swift.max(10, askedEvery))
        let cfg: [String: Any]? = grp.isEmpty ? nil : [
            "url": call.getString("url") ?? "", "key": call.getString("key") ?? "", "grp": grp,
            "id": call.getString("id") ?? "", "secret": call.getString("secret") ?? "",
            "name": call.getString("name") ?? "", "sport": call.getString("sport") ?? "",
            "due": call.getDouble("due") ?? 0, "until": call.getDouble("until") ?? 0, "every": every
        ]
        DispatchQueue.main.async {
            self.liveCfg = cfg
            self.liveSent = 0
            if !self.running { self.liveLast = nil }
            self.beatLive()
            if cfg == nil {
                if !self.recording { self.halt() } else { self.tune() }
                call.resolve(["live": false])
                return
            }
            let m = self.manager ?? self.makeManager()
            switch m.authorizationStatus {
            case .denied, .restricted:
                self.liveCfg = nil
                call.reject("Location is turned off for Trail Finder", "DENIED")
            case .notDetermined:
                m.requestWhenInUseAuthorization()   // the page's own GPS asks too; fixes start once allowed
                call.resolve(["live": true])
            default:
                self.begin()
                self.tune()
                call.resolve(["live": true])
            }
        }
    }

    @objc func activity(_ call: CAPPluginCall) {
        let action = call.getString("action") ?? ""
        let km = call.getDouble("km"), climb = call.getDouble("climb"), line = call.getString("line")
        let paused = call.getBool("paused"), pausedText = call.getString("pausedText")
        let sport = call.getString("sport") ?? "mtb", title = call.getString("title") ?? "Riding"
        let start = call.getDouble("start") ?? Date().timeIntervalSince1970 * 1000
        let turn = call.getString("turn"), turnM = call.getDouble("turnM"), arrow = call.getString("arrow")
        let leftKm = call.getDouble("leftKm"), eta = call.getDouble("eta")
        DispatchQueue.main.async {
            if let turn = turn { self.actTurn = String(turn.prefix(90)) }
            if let turnM = turnM { self.actTurnM = Int(turnM) }
            if let arrow = arrow { self.actArrow = arrow }
            if let leftKm = leftKm { self.actLeftKm = leftKm }
            if let eta = eta { self.actEta = eta > 0 ? eta / 1000 : 0 }
            if let km = km { self.actKm = km }
            if let climb = climb { self.actClimb = climb }
            if let line = line { self.actLine = String(line.prefix(80)) }
            if let paused = paused { self.actPaused = paused }
            if let pausedText = pausedText { self.actPausedText = pausedText }
            self.actFromPage = Date().timeIntervalSince1970 * 1000
            switch action {
            case "start":
                self.actLast = nil
                self.actAltBase = nil
                self.startActivity(sport: sport, title: title, start: Date(timeIntervalSince1970: start / 1000))
            case "end":
                self.endActivity()
            default:
                self.pushActivity()
            }
            call.resolve(["on": self.actOn])
        }
    }

    // The turns still ahead, in order, for when the phone is locked. An empty list clears them.
    @objc func turns(_ call: CAPPluginCall) {
        let list = call.getArray("list") ?? []
        let total = call.getDouble("total") ?? 0, mps = call.getDouble("mps") ?? 13, asleep = call.getBool("asleep") ?? false
        DispatchQueue.main.async {
            self.turnList = list.compactMap { item in
                guard let a = item as? [Any], a.count >= 5,
                      let lat = (a[0] as? NSNumber)?.doubleValue, let lon = (a[1] as? NSNumber)?.doubleValue,
                      let at = (a[2] as? NSNumber)?.doubleValue, let text = a[3] as? String, let arrow = a[4] as? String else { return nil }
                return (lat: lat, lon: lon, at: at, text: text, arrow: arrow)
            }
            self.turnNext = 0
            self.turnTotal = total
            self.turnMps = max(1, mps)
            if self.turnList.isEmpty { self.actTurn = ""; self.actTurnM = -1; self.actArrow = ""; self.actLeftKm = 0; self.actEta = 0 }
            if asleep { self.actFromPage = 0 }   // the page is going to sleep: the lock screen is worked out here from now on
            call.resolve(["count": self.turnList.count])
        }
    }

    // With the page asleep: the next turn from this fix (passed within 35 m: on to the one after), straight-line metres to
    // it, and the km and time left from where it sits along the route. Returns true when the turn changed.
    private func turnAt(_ l: CLLocation) -> Bool {
        guard !turnList.isEmpty, l.horizontalAccuracy <= 50 else { return false }
        let before = turnNext
        var i = turnNext
        while i < min(turnList.count, turnNext + 4) {
            if l.distance(from: CLLocation(latitude: turnList[i].lat, longitude: turnList[i].lon)) <= 35 { turnNext = i + 1 }
            i += 1
        }
        if turnNext >= turnList.count {
            actTurn = voiceLang == "fr-CA" ? "Vous êtes arrivé" : "You have arrived"; actTurnM = 0; actArrow = "arrive"; actLeftKm = 0
            actEta = Date().timeIntervalSince1970
        } else {
            let t = turnList[turnNext]
            let d = l.distance(from: CLLocation(latitude: t.lat, longitude: t.lon))
            let left = max(0, turnTotal - t.at) + d
            actTurn = t.text; actTurnM = Int(d.rounded()); actArrow = t.arrow; actLeftKm = left / 1000
            actEta = Date().timeIntervalSince1970 + left / turnMps
        }
        return turnNext != before
    }

    private func startActivity(sport: String, title: String, start: Date) {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        for a in Activity<RideAttributes>.activities { Task { await a.end(nil, dismissalPolicy: .immediate) } }
        let attrs = RideAttributes(sport: sport, title: title, start: start)
        do {
            actRef = try Activity.request(attributes: attrs, content: ActivityContent(state: actState(), staleDate: nil), pushType: nil)
            actOn = true
            actPushed = Date().timeIntervalSince1970 * 1000
        } catch {
            actOn = false
        }
        #endif
    }

    #if canImport(ActivityKit)
    @available(iOS 16.2, *)
    private func actState() -> RideAttributes.ContentState {
        RideAttributes.ContentState(km: actKm, climb: Int(actClimb.rounded()), line: actLine, paused: actPaused, pausedText: actPausedText,
                                    turn: actTurn, turnM: actTurnM, arrow: actArrow, leftKm: actLeftKm, eta: actEta)
    }
    #endif

    private func pushActivity() {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *), actOn, let a = actRef as? Activity<RideAttributes> else { return }
        actPushed = Date().timeIntervalSince1970 * 1000
        let content = ActivityContent(state: actState(), staleDate: nil)
        Task { await a.update(content) }
        #endif
    }

    private func endActivity() {
        #if canImport(ActivityKit)
        guard #available(iOS 16.2, *) else { return }
        actOn = false
        actRef = nil
        for a in Activity<RideAttributes>.activities { Task { await a.end(nil, dismissalPolicy: .immediate) } }
        #endif
    }

    // With the phone locked the page sleeps: add up the km and climb here and refresh the lock screen every 15 s.
    private func countActivity(_ l: CLLocation) {
        guard actOn, recording, !actPaused else { actLast = nil; return }
        let now = Date().timeIntervalSince1970 * 1000
        let pageAwake = now - actFromPage < 20000
        if l.horizontalAccuracy <= 30 {
            if let last = actLast {
                let d = l.distance(from: last)
                if d >= 5 {
                    if !pageAwake { actKm += d / 1000 }
                    actLast = l
                }
            } else { actLast = l }
        }
        if l.verticalAccuracy >= 0 && l.verticalAccuracy <= 15 {
            let alt = l.altitude
            if let base = actAltBase {
                if alt > base + 4 { if !pageAwake { actClimb += alt - base }; actAltBase = alt }
                else if alt < base - 4 { actAltBase = alt }
            } else { actAltBase = alt }
        }
        if !pageAwake && !turnList.isEmpty {
            // Directions: the distance to the turn changes all the time, so refresh more often (iOS may slow it down)
            let changed = turnAt(l)
            if changed || now - actPushed >= 4000 { pushActivity() }
            return
        }
        if !pageAwake && now - actPushed >= 15000 { pushActivity() }
    }

    // Full accuracy while recording; 10 m steps while only sharing.
    private func tune() {
        guard let m = manager else { return }
        m.desiredAccuracy = recording ? kCLLocationAccuracyBest : kCLLocationAccuracyNearestTenMeters
        m.distanceFilter = recording ? 2 : 10
    }

    private func sendLive(_ l: CLLocation, beat: Bool = false) {
        guard let cfg = liveCfg, !liveBusy, let url = URL(string: cfg["url"] as? String ?? "") else { return }
        let now = Date().timeIntervalSince1970 * 1000
        let until = cfg["until"] as? Double ?? 0
        if until > 0 && now > until {
            liveCfg = nil
            if !recording { halt() }
            return
        }
        let every = (cfg["every"] as? Double ?? 20) * 1000
        if now - liveSent < every - (beat ? 1500 : 0) { return }   // the beat's timer can fire a few ms early
        let iso = ISO8601DateFormatter()
        let due = cfg["due"] as? Double ?? 0
        let body: [String: Any] = [
            "p_grp": cfg["grp"] ?? "", "p_id": cfg["id"] ?? "", "p_secret": cfg["secret"] ?? "",
            "p_name": cfg["name"] ?? "", "p_sport": cfg["sport"] ?? "",
            "p_lat": l.coordinate.latitude, "p_lon": l.coordinate.longitude,
            "p_acc": l.horizontalAccuracy, "p_speed": l.speed >= 0 ? l.speed as Any : NSNull(),
            "p_due": due > 0 ? iso.string(from: Date(timeIntervalSince1970: due / 1000)) as Any : NSNull(),
            "p_until": until > 0 ? iso.string(from: Date(timeIntervalSince1970: until / 1000)) as Any : NSNull()
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: body) else { return }
        var req = URLRequest(url: url, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.httpBody = data
        let key = cfg["key"] as? String ?? ""
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue(key, forHTTPHeaderField: "apikey")
        req.setValue("Bearer \(key)", forHTTPHeaderField: "Authorization")
        liveBusy = true
        liveSent = now
        URLSession.shared.dataTask(with: req) { _, res, _ in
            DispatchQueue.main.async {
                self.liveBusy = false
                // No signal: try again with the next fix after 5 s instead of 20
                if (res as? HTTPURLResponse)?.statusCode != 200 { self.liveSent = now - every + 5000 }
            }
        }.resume()
    }

    private func say(_ text: String) {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
        try? session.setActive(true)
        speaker.delegate = self
        let u = AVSpeechUtterance(string: text)
        u.voice = voiceLang == "fr-CA"
            ? (AVSpeechSynthesisVoice(language: "fr-CA") ?? AVSpeechSynthesisVoice(language: "fr-FR"))
            : (AVSpeechSynthesisVoice(language: "en-CA") ?? AVSpeechSynthesisVoice(language: "en-US"))
        speaker.speak(u)
    }

    public func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        // Not while the check-in alarm rings: switching the shared session off would stop its tone.
        if !s.isSpeaking && !CheckInAlarm.shared.ringing { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) }
    }

    // With the app in the background (phone locked), the page can't speak: say the turns it handed over here.
    // Only the next few count, in order, so a ride that comes back past an earlier spot doesn't say a later turn there.
    private func cueAt(_ l: CLLocation) {
        if cueNext >= cueList.count || UIApplication.shared.applicationState == .active { return }
        for i in cueNext..<min(cueList.count, cueNext + 3) {
            let c = cueList[i]
            if l.distance(from: CLLocation(latitude: c.lat, longitude: c.lon)) <= c.r {
                cueNext = i + 1
                say(c.text)
                return
            }
        }
    }

    private func makeManager() -> CLLocationManager {
        let m = CLLocationManager()
        m.delegate = self
        m.desiredAccuracy = kCLLocationAccuracyBest
        m.distanceFilter = 2
        m.activityType = .fitness
        m.pausesLocationUpdatesAutomatically = false   // iOS would stop it for good during a long stop at the top
        manager = m
        return m
    }

    private func begin() {
        guard let m = manager, !running else { return }
        running = true
        m.allowsBackgroundLocationUpdates = true
        m.showsBackgroundLocationIndicator = true
        m.startUpdatingLocation()
    }

    private func halt() {
        cueList = []
        cueNext = 0
        guard let m = manager else { return }
        m.stopUpdatingLocation()
        m.allowsBackgroundLocationUpdates = false
        running = false
        liveLast = nil
    }

    private func keep(_ fix: [String: Any]) {
        saved.append(fix)
        guard let data = try? JSONSerialization.data(withJSONObject: fix) else { return }
        if file == nil {
            let url = fileURL
            if !FileManager.default.fileExists(atPath: url.path) {
                FileManager.default.createFile(atPath: url.path, contents: nil)
            }
            file = try? FileHandle(forWritingTo: url)
            _ = try? file?.seekToEnd()
        }
        try? file?.write(contentsOf: data + Data("\n".utf8))
        RideRescue.minute(file)
    }

    public func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        let status = m.authorizationStatus
        if status == .notDetermined { return }
        if waiting.isEmpty {   // asked for by live location only
            if liveCfg != nil && (status == .authorizedWhenInUse || status == .authorizedAlways) { begin(); tune() }
            return
        }
        let calls = waiting
        waiting = []
        if status == .denied || status == .restricted {
            calls.forEach { $0.reject("Location is turned off for Trail Finder", "DENIED") }
            return
        }
        recording = true
        RideRescue.shared.began()
        begin()
        tune()
        armWanted()
        calls.forEach { $0.resolve(["running": true]) }
    }

    public func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        for l in locations where l.horizontalAccuracy >= 0 {
            let fix = RideRescue.fixOf(l)
            if recording { keep(fix); countActivity(l); CheckInAlarm.shared.fix(l) }
            notifyListeners("fix", data: fix)
            cueAt(l)
        }
        if let l = locations.last(where: { $0.horizontalAccuracy >= 0 && $0.horizontalAccuracy < 100 }) { liveLast = l; sendLive(l) }
        // A newer fix too rough to send (tunnel, canyon): the last good one may no longer be where the rider is, so the
        // beat stops resending it until a good fix comes.
        else if let last = liveLast, let n = locations.last(where: { $0.horizontalAccuracy >= 0 }), n.timestamp > last.timestamp, n.distance(from: last) > 100 { liveLast = nil }
    }

    public func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {
        guard let e = error as? CLError, e.code == .denied else { return }   // .locationUnknown: still looking
        halt()
        liveCfg = nil
        notifyListeners("error", data: ["code": "DENIED"])
    }
}
