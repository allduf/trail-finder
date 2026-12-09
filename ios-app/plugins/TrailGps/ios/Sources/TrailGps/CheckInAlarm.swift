import AudioToolbox
import AVFoundation
import CoreLocation
import Foundation
import UserNotifications

// Adventure moto's check-in alarm (moto.js), as a real alarm (alex 2026-12-08, testing it on his iPhone: "it is an
// alarm not a notification"). While a ride records, the fixes that keep coming with the phone locked are watched
// here: no move of 80 m for the minutes the rider picked, and the phone plays a repeating alarm tone, buzzes and
// shows "Are you OK?" on the lock screen, until the rider answers in the app or moves on.
// The tone plays as the app's own sound (the same way the spoken directions do, UIBackgroundModes "audio"), so the
// silent switch doesn't mute it; it follows the phone's media volume, and goes to a paired helmet headset.
// The tone is made here (two short notes, then a rest): no sound file to ship.
// Everything runs on the main thread (the plugin calls it from DispatchQueue.main, as does the location manager).
final class CheckInAlarm {
    static let shared = CheckInAlarm()
    private static let moveM: CLLocationDistance = 80
    private static let noteId = "tf-checkin"

    private(set) var mins: Double = 0          // 0: off
    private(set) var ringing = false
    private(set) var rangAt: Double = 0        // ms since 1970, when it last started ringing
    var onChange: ((Bool) -> Void)?

    private var movedAt = Date()
    private var spot: CLLocation?
    private var timer: Timer?
    private var player: AVAudioPlayer?
    private var title = ""
    private var body = ""

    // mins > 0 sets it (again with the same minutes changes nothing); reset: the rider answered, count from now.
    func set(mins: Double, title: String, body: String, reset: Bool) {
        if mins <= 0 { off(); return }
        if !title.isEmpty { self.title = title }
        if !body.isEmpty { self.body = body }
        if self.mins <= 0 || reset { movedAt = Date(); quiet() }
        self.mins = mins
        if timer == nil {
            timer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in self?.tick() }
        }
    }

    func off() {
        mins = 0
        quiet()
        timer?.invalidate()
        timer = nil
        spot = nil
    }

    func fix(_ l: CLLocation) {
        guard mins > 0, l.horizontalAccuracy >= 0, l.horizontalAccuracy < 100 else { return }
        guard let s = spot else { spot = l; return }
        if l.distance(from: s) <= CheckInAlarm.moveM { return }
        spot = l
        movedAt = Date()
        quiet()
    }

    private func tick() {
        guard mins > 0 else { return }
        if ringing { AudioServicesPlaySystemSound(kSystemSoundID_Vibrate); return }
        if Date().timeIntervalSince(movedAt) >= mins * 60 { ring() }
    }

    private func ring() {
        ringing = true
        rangAt = Date().timeIntervalSince1970 * 1000
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [])
        try? session.setActive(true)
        player = try? AVAudioPlayer(data: CheckInAlarm.tone)
        player?.numberOfLoops = -1
        player?.volume = 1
        player?.play()
        AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        // The words on the lock screen (shown only if the rider allowed notifications; the tone doesn't need them).
        let c = UNMutableNotificationContent()
        c.title = title
        c.body = body
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: CheckInAlarm.noteId, content: c, trigger: nil))
        onChange?(true)
    }

    private func quiet() {
        guard ringing else { return }
        ringing = false
        player?.stop()
        player = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [CheckInAlarm.noteId])
        onChange?(false)
    }

    // 1.2 s of 16-bit mono sound as a WAV file in memory: a note, a higher note, a rest. Played in a loop.
    private static let tone: Data = {
        let rate = 22050
        let count = Int(Double(rate) * 1.2)
        var pcm = Data(capacity: count * 2)
        for i in 0..<count {
            let t = Double(i) / Double(rate)
            var v = 0.0
            if t < 0.25 { v = sin(2.0 * Double.pi * 880.0 * t) }
            else if t >= 0.35 && t < 0.6 { v = sin(2.0 * Double.pi * 1175.0 * t) }
            let s = Int16(v * 0.9 * 32767.0)
            pcm.append(UInt8(truncatingIfNeeded: s))
            pcm.append(UInt8(truncatingIfNeeded: s >> 8))
        }
        func le(_ x: Int, _ bytes: Int) -> Data {
            var d = Data()
            for b in 0..<bytes { d.append(UInt8((x >> (8 * b)) & 0xff)) }
            return d
        }
        var d = Data()
        d.append(Data("RIFF".utf8)); d.append(le(36 + pcm.count, 4)); d.append(Data("WAVEfmt ".utf8))
        d.append(le(16, 4)); d.append(le(1, 2)); d.append(le(1, 2)); d.append(le(rate, 4)); d.append(le(rate * 2, 4))
        d.append(le(2, 2)); d.append(le(16, 2))
        d.append(Data("data".utf8)); d.append(le(pcm.count, 4)); d.append(pcm)
        return d
    }()
}
