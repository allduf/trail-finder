import Foundation

// A hard ski day on a real iPhone (alex 2026-12-28: "how we can make test more accurate?"). alex's iPhone lagged and closed
// the app after half an hour of Skiing 3D, close up, layer after layer on (2026-12-19, 12-22): the short runs of
// RealIPhoneTests never stay that long in one sport. Sport "ski-day" there: the layers Skiing starts with, and avalanche risk, freeride, heli and elevation lines on top,
// then Blackcomb, Revelstoke and Niseko, close up, turned round and tipped to the horizon, three times over. Each step is timed
// and its memory read by RealIPhoneTests' own step() (more than MOST pictures or MOST_MB fails there); here, one thing
// more: the third time round must not hold much more than the second, or a long day fills the phone up.
// Frames are written down, with how hot the phone is, and never fail alone: a hot phone is slower by itself.
enum HardSkiDay {
    static let places: [(name: String, lat: Double, lon: Double)] = [("Blackcomb", 50.0944, -122.9055), ("Revelstoke", 50.9580, -118.1180), ("Niseko", 42.8620, 140.6980)]
    static let layers = ["avyBtn", "camsBtn", "liftsBtn", "uphillBtn", "slackBtn", "freeBtn", "skiCamperBtn", "skiHeliCatBtn", "jpSnowBtn", "contourBtn"]
    static let switches = ["tour", "snowmobile", "club", "sledzone", "glacier"]   // Skiing's own lines and areas, on from the start
    // The first time round fills the app's own stores (2026-12-30, two runs on an iPhone 16 Pro: 90 to 195 MB more the second
    // time), then it levels off: 18 to 39 MB more the third time.
    static let GROWS_MB = 150.0

    // What the test lends: the page's JavaScript, one timed step, a slide of zoom or direction, the tilt, a rest, the memory now.
    struct Hands {
        let js: (String) -> String?
        let step: (String, @escaping (@escaping () -> Void) -> Void) -> Void
        let slide: (String, Double, Double, () -> Void) -> Void
        let direction: () -> Double
        let tilt: (Double) -> Void
        let rest: (Double, () -> Void) -> Void
        let memory: () -> Double
        let shot: (String) -> Void
        let problem: (String) -> Void
    }

    static func run(_ h: Hands) {
        // Avalanche risk goes first, both ways: it turns every other layer off when it goes on, and brings them back when
        // it goes off (winter.js quietOthers). So how each one was is written down before the first tap, and put back so:
        // the choice is kept, and the next sport would run with them.
        let all = (layers.map { "#\($0)" } + switches.map { "input[data-k=\($0)]" }).map { "'\($0)'" }.joined(separator: ",")
        let on = "function(s){var e=document.querySelector(s);return !!e&&String(e.getAttribute('aria-pressed')||e.checked)==='true'}"
        func read() -> String { h.js("(function(on){return [\(all)].filter(on).join(',')})(\(on))") ?? "no answer" }
        func set(_ want: String) {
            for list in ["['#\(layers[0])']", "[\(all)].slice(1)"] {
                _ = h.js("(function(on){var w='\(want)'.split(',');\(list).forEach(function(s){var e=document.querySelector(s);if(e&&on(s)!==(w.indexOf(s)>=0))e.click()});return 'ok'})(\(on))")
                h.rest(1, {})
            }
        }
        let every = all.replacingOccurrences(of: "'", with: ""), before = read()
        set(every)
        defer { if before != "no answer" { set(before) } }
        h.rest(8, {})
        let now = Set(read().components(separatedBy: ",")), off = every.components(separatedBy: ",").filter { !now.contains($0) }
        if !off.isEmpty { h.problem("ski day: layers not on: \(off.joined(separator: ", "))") }
        var second: [String: Double] = [:]
        for lap in 1...3 {
            for p in places {
                _ = h.js("Capacitor.Plugins.TrailMap.layer({key:'under',data:JSON.stringify({cam:{lat:\(p.lat),lon:\(p.lon),zoom:12.7}})});'ok'")
                h.step("ski day \(lap), \(p.name): arrives") { look in h.rest(6, look) }
                h.step("ski day \(lap), \(p.name): close up, turned and tipped") { look in
                    h.tilt(60); h.slide("zoomLevel", 14.6, 1, look); h.rest(3, look)
                    h.slide("direction", h.direction() + 360, 5, look)
                    // Tipping keeps the camera's height, which takes the zoom out: close up again after it.
                    h.tilt(80); h.slide("zoomLevel", 14.6, 1, look); h.rest(3, look)
                    h.slide("direction", h.direction() + 360, 5, look)
                    h.slide("zoomLevel", 13.4, 1, look); h.rest(2, look); h.tilt(60)
                }
                if lap == 1 { h.shot("ski-day-\(p.name)") }
                let mb = h.memory()
                if lap == 3, let was = second[p.name], mb > was + GROWS_MB { h.problem("ski day, \(p.name): \(Int(mb)) MB the third time, \(Int(was)) the second") }
                if lap == 2 { second[p.name] = mb }
            }
        }
    }
}
