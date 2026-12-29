import Foundation

// A hard ski day on a real iPhone (alex 2026-12-28: "how we can make test more accurate?"). alex's iPhone lagged and closed
// the app after half an hour of Skiing 3D, close up, layer after layer on (2026-12-19, 12-22): the short runs of
// RealIPhoneTests never stay that long in one sport. Sport "ski-day" there: every Skiing layer on, elevation lines too,
// then Blackcomb, Revelstoke and Niseko, close up, turned round and tipped to the horizon, twice over. Each step is timed
// and its memory read by RealIPhoneTests' own step() (more than MOST pictures or MOST_MB fails there); here, one thing
// more: the second time round must not hold much more than the first, or a long day fills the phone up.
// Frames are written down, with how hot the phone is, and never fail alone: a hot phone is slower by itself.
enum HardSkiDay {
    static let places: [(name: String, lat: Double, lon: Double)] = [("Blackcomb", 50.0944, -122.9055), ("Revelstoke", 50.9580, -118.1180), ("Niseko", 42.8620, 140.6980)]
    static let layers = ["avyBtn", "camsBtn", "liftsBtn", "uphillBtn", "slackBtn", "freeBtn", "skiCamperBtn", "skiHeliCatBtn", "contourBtn"]
    static let GROWS_MB = 300.0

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
        let ids = layers.map { "'\($0)'" }.joined(separator: ",")
        // The layers that were off are named, to be put back: the choice is kept, and the next sport would run with them.
        let off = h.js("(function(){var n=[];[\(ids)].forEach(function(id){var e=document.getElementById(id);if(e&&String(e.getAttribute('aria-pressed')||e.checked)!=='true'){e.click();n.push(id)}});return n.join(',')})()") ?? ""
        let missing = h.js("[\(ids)].filter(function(id){return !document.getElementById(id)}).join(',')") ?? "the page didn't answer"
        if !missing.isEmpty { h.problem("ski day: layers not found: \(missing)") }
        defer { _ = h.js("'\(off)'.split(',').forEach(function(id){var e=id&&document.getElementById(id);if(e&&String(e.getAttribute('aria-pressed')||e.checked)==='true')e.click()});'ok'") }
        h.rest(8, {})
        var first: [String: Double] = [:]
        for lap in 1...2 {
            for p in places {
                _ = h.js("Capacitor.Plugins.TrailMap.layer({key:'under',data:JSON.stringify({cam:{lat:\(p.lat),lon:\(p.lon),zoom:12.7}})});'ok'")
                h.step("ski day \(lap), \(p.name): arrives") { look in h.rest(6, look) }
                h.step("ski day \(lap), \(p.name): close up, turned and tipped") { look in
                    h.tilt(60); h.slide("zoomLevel", 14.6, 1, look); h.rest(3, look)
                    h.slide("direction", h.direction() + 360, 5, look)
                    h.tilt(80); h.rest(3, look)
                    h.slide("zoomLevel", 13.4, 1, look); h.rest(2, look); h.tilt(60)
                }
                if lap == 1 { h.shot("ski-day-\(p.name)") }
                let mb = h.memory()
                if let was = first[p.name], mb > was + GROWS_MB { h.problem("ski day, \(p.name): \(Int(mb)) MB the second time, \(Int(was)) the first") }
                if lap == 1 { first[p.name] = mb }
            }
        }
    }
}
