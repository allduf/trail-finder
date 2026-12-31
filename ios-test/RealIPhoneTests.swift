import UIKit
import WebKit
import XCTest
import os

// Native 3D on a real iPhone (Firebase Test Lab, .github/workflows/real-iphone.yml; alex 2026-12-10: "Test on hardware
// like yours and your users'", iPhone first). Our other checks draw 3D on a server's software graphics, which hides the
// lag that real graphics chips show (alex's laptop, 2026-12-10). This test runs inside the app itself (a hosted test: the
// app is the normal app on the live website), like the Android one (android-app/.../RealPhoneTest.java). For each sport:
//   - the page opens at Whistler (time from the page's start to its map), then 3D is tapped and native 3D comes up;
//   - opened: native 3D on screen, or the flat map with the "couldn't draw" note (notDrawn);
//   - black: the share of near-black pixels in the middle of the screen (alex's iPhone, Low Power Mode, 2026-11-27);
//   - turning: the native map is turned twice like a finger would (its direction set every frame for 3 s, then back),
//     every screen frame timed: frames a second, the worst frame, and hitches (Apple's measure: milliseconds a frame
//     came late, per second of turning). MapLibre draws on the app's main thread, so a slow map frame shows as a late
//     frame here;
//   - memory: the app's own memory (iOS counts this against the app, and closes it when it gets too much) with native
//     3D open, and again after native 3D has closed: a leak keeps climbing from sport to sport, a cache levels off.
//   - tipped to the horizon close up (horizon, below): the map pictures held, the memory and the frames, in every sport.
// Each result is one "TFIPHONE {json}" line in the log, and the same lines in Documents/tf/results.jsonl with a
// screenshot per sport (the workflow pulls that folder). Fails on a black map, native 3D that didn't open or drew
// nothing, a map that holds far too many pictures tipped to the horizon, or a sport that couldn't run; never on slowness alone (the workflow's summary shows the numbers, and a
// later version can hold them to the build before).
// Low Power Mode can't be turned on by a test on a real iPhone: the simulator workflow "Low power 3D" covers it.
final class RealIPhoneTests: XCTestCase {
    private var problems: [String] = []
    private var rounds: [String: Int] = [:]
    private var lines = false, why = false, sharp = false, tour = false, roads = false, day = false, warnings = 0
    private var shotFromViews = false   // the screenshot is a copy of the app's views, not the screen: "black" isn't trusted
    private lazy var out: URL = {
        let d = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("tf")
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        return d
    }()

    func testNative3dInEverySport() throws {
        let env = ProcessInfo.processInfo.environment
        let sports = (env["sports"] ?? "ski:mtb:hike:fish:hunt:moto").split(whereSeparator: { $0 == ":" || $0 == "," }).map(String.init)
        var phone: [String: Any] = ["kind": "phone", "model": model(), "ios": UIDevice.current.systemVersion,
                                    "lowPower": ProcessInfo.processInfo.isLowPowerModeEnabled,
                                    "thermal": ProcessInfo.processInfo.thermalState.rawValue,
                                    "screenHz": UIScreen.main.maximumFramesPerSecond, "memStartMB": footprintMB()]
        guard waitFor("!!(window.tfLeaflet && document.getElementById('btn3d'))", 90) != nil else {
            phone["error"] = "the app's page didn't load in 90 s"
            report(phone); shot("no-page")
            XCTFail("the app's page didn't load"); return
        }
        report(phone)
        for s in sports where !s.isEmpty { 
            why = s.hasSuffix("-why"); lines = s.contains("-lines"); sharp = s.hasSuffix("-sharp"); tour = s.hasSuffix("-tour"); roads = s.hasSuffix("-roads"); day = s.hasSuffix("-day")
            autoreleasepool { run(s.replacingOccurrences(of: "-lines", with: "").replacingOccurrences(of: "-why", with: "").replacingOccurrences(of: "-sharp", with: "").replacingOccurrences(of: "-tour", with: "").replacingOccurrences(of: "-roads", with: "").replacingOccurrences(of: "-day", with: "")) }
        }
        report(["kind": "done", "problems": problems])
        XCTAssertTrue(problems.isEmpty, "Problems: \(problems)")
    }

    private func run(_ asked: String) {
        // "happo-on" / "happo-off" (2026-12-24, lifts in the air at every resort): Skiing at Hakuba Happo One with the other
        // resorts' lifts in the air (tf:liftAirAll) or not, so frames, memory and the 3D opening time can be compared.
        let happo = asked.hasPrefix("happo-"), lifts = asked == "happo-on"
        let sport = happo ? "ski" : asked
        let round = (rounds[asked] ?? 0) + 1
        rounds[asked] = round
        let name = asked + (round > 1 ? "-\(round)" : "")
        var r: [String: Any] = ["kind": "sport", "sport": asked, "round": round]
        // A fresh page: the sport, alex's switch on, no welcome pop-ups (as the Android test).
        _ = js("""
            (function(){localStorage.setItem('tf-admin','1');localStorage.setItem('tf:sport',JSON.stringify('\(sport)'));
            localStorage.setItem('tf:todayAuto','false');localStorage.setItem('tf:appUpdateSeen','99999:'+Date.now());
            localStorage.setItem('tf:useOff','1');localStorage.removeItem('tfLagCheck');
            \(happo ? "localStorage.setItem('tf:liftAirAll','\(lifts ? 1 : 0)');" : "localStorage.removeItem('tf:liftAirAll');")
            var T=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.TrailMap;if(T&&window.tfNative&&tfNative.isOpen())T.close();
            window.__tfOld=1;location.reload();return 'ok'})()
            """)
        // The page's own time from its start to a usable map (the 2-second rule, alex 2026-11-30), on this iPhone: read
        // by the page itself the first time it is asked once ready (asked every 0.1 s).
        guard let ready = waitFor("!window.__tfOld && !!(window.tfLeaflet && document.getElementById('btn3d'))", 60, every: 0.1,
                                  answer: "Math.round(performance.now())") else {
            r["error"] = "the page didn't come back after reloading"
            finish(r, name: name); return
        }
        r["openMs"] = num(ready)
        // ...and to the phone's own map showing under the page (alex 2026-12-23, iPhone 441: 9 s, waiting for one last
        // picture). The first sport is a new phone's; the same sport again reads its pictures from the phone.
        r["mapMs"] = num(waitFor("document.documentElement.classList.contains('tf-under')", 20, every: 0.1, answer: "Math.round(performance.now())"))
        // Each try at opening it, with where the time went (native-map.js, tfNativeOpens).
        if let o = js("JSON.stringify(window.tfNativeOpens||[])"), let a = parse(o) as? [Any], !a.isEmpty {
            r["opens"] = a
            // Nobody answers the iPhone's own location question here: the map must still draw under it (17 s, 2026-12-24).
            if (a[0] as? [String: Any])?["drawn"] as? Bool == false { problems.append("\(name): the first map wasn't drawn at the first try") }
        }
        _ = js("""
            (function(){var b=document.querySelector('dialog.tf-terms [data-terms=ok]');if(b)b.click();
            document.querySelectorAll('dialog[open]').forEach(function(d){d.close()});
            window.__tf={moves:0,notDrawn:null};var T=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.TrailMap;
            if(T){T.addListener('moved',function(){window.__tf.moves++});T.addListener('notDrawn',function(e){window.__tf.notDrawn=e||{}})}
            window.tfLeaflet.setView(\(happo ? "[36.6975,137.829],14" : "[50.09,-122.95],13"));return 'ok'})()
            """)
        pause(5)
        // Into 3D. On the iPhone a page click opens native 3D (map3d.js asks native-map.js's claim()). Any pop-up still
        // over the page is closed first and named in the results; the trip sheet's OK when it shows.
        var pops: [String] = []
        var i = 0
        while i < 3 && !nativeOpen() {
            if let closed = js("""
                JSON.stringify((function(){var n=[];document.querySelectorAll('dialog[open]').forEach(function(d){
                var h=d.querySelector('h1,h2,h3');n.push(((h&&h.textContent)||d.id||d.className||'pop-up').trim().slice(0,60));d.close()});return n})())
                """), let a = parse(closed) as? [String] { pops += a }
            let t3 = CACurrentMediaTime()
            _ = js("(function(){var b=document.getElementById('btn3d');if(b)b.click();return 'ok'})()")
            if i == 0 { r["open3dMs"] = tippedSince(t3) }
            pause(3)
            _ = js("(function(){var b=document.querySelector('#tfRisk [data-rk=ok], #tfRisk .rk-ok');if(b&&b.offsetParent){b.click();return 'yes'}return 'no'})()")
            pause(4)
            i += 1
        }
        if !pops.isEmpty { r["popups"] = pops }
        // Open but seen from above: one more tap tips it up (alex's one map); never a tap that could close it.
        if nativeOpen() && !tipped() {
            pause(4)
            if nativeOpen() && !tipped() {
                let t3 = CACurrentMediaTime()
                _ = js("(function(){var b=document.getElementById('btn3d');if(b&&!/2D/.test(b.textContent))b.click();return 'ok'})()")
                r["open3dMs"] = tippedSince(t3)
            }
        }
        pause(20)   // the ground and photos come in; a map that draws nothing goes back to 2D after 8 s
        let notDrawn = parse(js("JSON.stringify(window.__tf&&window.__tf.notDrawn)"))
        let open = nativeOpen()
        r["opened"] = open ? (tipped() ? "native 3D" : "native, seen from above") : (notDrawn is [String: Any] ? "flat map with the note" : "not open")
        if let nd = notDrawn as? [String: Any] { r["notDrawn"] = nd }
        r["toast"] = js("(document.getElementById('tfToast')||{}).textContent||''") ?? ""
        let img = shot(name)
        r["black"] = open && !shotFromViews ? (img.map(blackShare) ?? -1) : -1
        weak var closed: UIView?   // the native map, once closed: nothing may hold on to it (a whole map's memory each time)
        if open { autoreleasepool { if let map = mapView() {
            closed = map
            _ = js("window.__tf.moves=0;'ok'")
            let meter = FrameMeter()
            meter.start()
            turn(map, by: 120, seconds: 3)
            pause(1)
            turn(map, by: -120, seconds: 3)
            pause(1)
            r["turning"] = meter.stop()
            r["moves"] = num(js("window.__tf.moves"))
            r["memMB"] = footprintMB()
            r["freeMB"] = Double(os_proc_available_memory()) / 1048576
            horizon(map, name, at: sharp && !name.hasPrefix("ski") ? "lat:49.683,lon:-123.145" : happo ? "lat:36.6975,lon:137.829" : "lat:50.0944,lon:-122.9055")
        } else {
            r["turning"] = "the native map's view wasn't found"
        } } }
        r["style"] = js("(document.getElementById('basemap')||{}).value||''") ?? ""
        // Native 3D closed again: what the native map gave back (a leak stays, a cache may too, but levels off).
        _ = js("(function(){var T=window.Capacitor&&Capacitor.Plugins&&Capacitor.Plugins.TrailMap;if(T)T.close();return 'ok'})()")
        pause(4)
        r["memAfterMB"] = footprintMB()
        pause(10)
        r["memLaterMB"] = footprintMB()
        r["memLaterParts"] = parts()
        if closed != nil { r["held"] = true; problems.append("\(name): the closed native map is still in memory") }
        finish(r, name: name)
    }

    private func finish(_ r: [String: Any], name: String) {
        report(r)
        let opened = r["opened"] as? String ?? ""
        if let e = r["error"] as? String { problems.append("\(name): \(e)") }
        else if opened == "not open" { problems.append("\(name): native 3D didn't open and no note showed") }
        else if opened == "flat map with the note" { problems.append("\(name): the native map drew nothing (the flat map and its note showed)") }
        else if (r["black"] as? Double ?? 0) > 0.9 { problems.append("\(name): the map looks black") }
    }

    // ---------- the page ----------
    private func windows() -> [UIWindow] {
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }
    }
    private func find(_ v: UIView, _ ok: (UIView) -> Bool) -> UIView? {
        if ok(v) { return v }
        for s in v.subviews { if let f = find(s, ok) { return f } }
        return nil
    }
    private func webView() -> WKWebView? {
        for w in windows() { if let v = find(w, { $0 is WKWebView }) as? WKWebView { return v } }
        return nil
    }
    // The native map (MapLibre's MLNMapView, found by its class name: this test doesn't link MapLibre).
    // In its own pool, as is everything here that lists views: the lists would hold a closed map until the whole test ends,
    // and its memory looked like the app's (2026-12-22: 570 MB closed after the first sport, 1,077 after the seventh).
    private func mapView() -> UIView? {
        return autoreleasepool { () -> UIView? in
            guard let cls = NSClassFromString("MLNMapView") else { return nil }
            for w in windows() { if let v = find(w, { $0.isKind(of: cls) && $0.window != nil && !$0.isHidden }) { return v } }
            return nil
        }
    }
    // Runs page JavaScript and waits for its answer (a string or number), letting the app's main thread run meanwhile.
    private func js(_ code: String, timeout: Double = 20) -> String? {
        guard let w = autoreleasepool(invoking: { webView() }) else { return nil }
        var done = false, out: String?
        w.evaluateJavaScript(code) { r, _ in
            if let s = r as? String { out = s } else if let n = r as? NSNumber { out = n.stringValue } else if let b = r as? Bool { out = b ? "true" : "false" }
            done = true
        }
        let end = Date().addingTimeInterval(timeout)
        while !done && Date() < end { RunLoop.current.run(until: Date().addingTimeInterval(0.05)) }
        return out
    }
    // Waits until the page says cond; returns the page's answer to `answer` at that moment (nil: never).
    private func waitFor(_ cond: String, _ seconds: Double, every: Double = 0.5, answer: String = "'yes'") -> String? {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            if let a = js("(\(cond))?String(\(answer)):'__no'", timeout: 5), a != "__no" { return a }
            pause(every)
        }
        return nil
    }
    private func nativeOpen() -> Bool { js("(window.tfNative&&tfNative.isOpen())?'yes':'no'") == "yes" }
    private func tipped() -> Bool { js("(function(){var b=document.getElementById('btn3d');return b&&/2D/.test(b.textContent)?'yes':'no'})()") == "yes" || mapPitch() > 5 }
    // From a tap on 3D to the native map tipped up (the page calls it open at the tap itself); null when not in 4 s.
    private func tippedSince(_ t: Double) -> Any {
        while CACurrentMediaTime() - t < 4 {
            if mapPitch() > 5 { return ((CACurrentMediaTime() - t) * 1000).rounded() }
            pause(0.05)
        }
        return NSNull()
    }
    private func mapPitch() -> Double {
        guard let m = mapView(), let cam = m.value(forKey: "camera") as? NSObject else { return 0 }
        return (cam.value(forKey: "pitch") as? NSNumber)?.doubleValue ?? 0
    }
    private func parse(_ s: String?) -> Any? {
        guard let d = s?.data(using: .utf8) else { return nil }
        return try? JSONSerialization.jsonObject(with: d, options: [.fragmentsAllowed])
    }
    private func num(_ s: String?) -> Any { s.flatMap(Double.init) ?? NSNull() }
    private func pause(_ s: Double) { RunLoop.current.run(until: Date().addingTimeInterval(s)) }

    // ---------- turning ----------
    // A finger turning the map sets its direction once per touch move (about every screen frame); so does this, for
    // `seconds`, by `by` degrees in all.
    private func turn(_ map: UIView, by: Double, seconds: Double) {
        let start = (map.value(forKey: "direction") as? NSNumber)?.doubleValue ?? 0
        let t0 = CACurrentMediaTime()
        while true {
            let f = min(1, (CACurrentMediaTime() - t0) / seconds)
            map.setValue(start + by * f, forKey: "direction")
            if f >= 1 { break }
            RunLoop.current.run(until: Date().addingTimeInterval(1.0 / 120))
        }
    }

    // ---------- tipped to the horizon ----------
    // alex's iPhone 15 Pro Max, 2026-12-22 8:54 AM, Skiing 3D at Whistler Blackcomb: "Did not crash but it is really slow",
    // with 60 low memory warnings. Tipped right over (80°, as far as the map goes) close up, the test iPhone held 9,306
    // map pictures at 18 frames a second and the app closed: photo layers that start close up were asked for in small
    // squares to the horizon. So every sport is tipped over close up, turned and zoomed: more than MOST pictures, or more
    // than MOST_MB of memory, fails. A sport named "ski-lines" does it with the elevation lines on as well; "ski-why" (or "ski-lines-why")
    // then turns the parts of the 3D map off one at a time, to tell which one slows it.
    // Each step is one "TFIPHONE" line of kind "zoom": frames, the app's memory at its highest, what iOS says is left, the
    // low memory warnings, and everything Metal holds by kind (GpuCount.swift, in this test's build only).
    private static let MOST = 2000.0, MOST_MB = 1600.0
    // A tour as Skiing draws one (winter.js drawPlan): 21 km from Whistler's top over the Musical Bumps and down Singing Pass,
    // 40 stretches of 40 points, each drawn three times (dark edge, white, its colour), and eight numbered points.
    private static let tourOff = "(function(){if(window.__tour){tfLeaflet.removeLayer(window.__tour);tfToolLayers.testTour=[];window.__tour=null}return 'ok'})()"
    private static let tourOn = """
        (function(){if(window.__tour)return 'ok';if(!window.tfToolLayers)return 'no tools';
        var K=[[50.059,-122.957],[50.045,-122.945],[50.035,-122.93],[50.028,-122.905],[50.03,-122.89],[50.045,-122.9],[50.075,-122.925],[50.105,-122.95]],P=[],g=L.layerGroup();
        for(var i=0;i<1600;i++){var x=i/1600*(K.length-1),k=Math.floor(x),f=x-k,w=Math.sin(i/9)*0.0006;P.push([K[k][0]+(K[k+1][0]-K[k][0])*f+w,K[k][1]+(K[k+1][1]-K[k][1])*f-w])}
        [['#111',14,0.45],['#fff',10,1],[null,6,1]].forEach(function(s){for(var i=0;i<40;i++)g.addLayer(L.polyline(P.slice(i*40,i*40+41),{color:s[0]||['#6b7785','#4dabf7','#1b3a8c'][i%3],weight:s[1],opacity:s[2],interactive:false}))});
        K.forEach(function(q,i){g.addLayer(L.marker(q,{interactive:false,icon:L.divIcon({className:'',html:'<div>'+(i?i<7?i:'End':'Start')+'</div>',iconSize:[0,0]})}))});
        g.addTo(tfLeaflet);window.__tour=g;tfToolLayers.testTour=[g];return 'ok'})()
        """
    private func horizon(_ map: UIView, _ sport: String, at spot: String) {
        let seen = NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: nil) { [weak self] _ in self?.warnings += 1 }
        defer { NotificationCenter.default.removeObserver(seen) }
        _ = js("(function(){var T=Capacitor.Plugins.TrailMap;if(!window.__stOn){window.__stOn=1;T.addListener('mapStats',function(e){window.__st=JSON.stringify(e)})}T.layer({key:'under',data:JSON.stringify({cam:{\(spot),zoom:12.7}})});return 'ok'})()")
        pause(5)
        // One step: what is done while every frame is timed and the memory read five times a second.
        func step(_ name: String, _ work: (@escaping () -> Void) -> Void) {
            let was = warnings
            var top = 0.0, least = Double.infinity, next = 0.0
            let look = { [self] in
                let t = CACurrentMediaTime()
                if t < next { return }
                next = t + 0.2
                top = max(top, footprintMB()); least = min(least, Double(os_proc_available_memory()) / 1048576)
            }
            let meter = FrameMeter()
            meter.start()
            work(look)
            let frames = meter.stop()
            _ = js("window.__st=null;Capacitor.Plugins.TrailMap.layer({key:'mapStats',data:''});'ok'")
            pause(1)
            let stats = parse(js("window.__st"))
            let held = (((stats as? [String: Any])?["gpu"] as? [String: Any])?["tex"] as? NSNumber)?.doubleValue ?? 0
            if held > Self.MOST { problems.append("\(sport), \(name): the map holds \(Int(held)) pictures") }
            if top > Self.MOST_MB { problems.append("\(sport), \(name): the app took \(Int(top)) MB") }
            report(["kind": "zoom", "step": "\(sport), \(name)", "frames": frames, "memTopMB": top, "memMB": footprintMB(), "parts": parts(),
                    "freeLeastMB": least.rounded(), "warnings": warnings - was, "thermal": ProcessInfo.processInfo.thermalState.rawValue, "stats": stats ?? NSNull()])
        }
        let num = { (k: String) in (map.value(forKey: k) as? NSNumber)?.doubleValue ?? 0 }
        func rest(_ s: Double, _ look: () -> Void) { let e = CACurrentMediaTime() + s; while CACurrentMediaTime() < e { pause(0.1); look() } }
        func slide(_ key: String, to: Double, _ secs: Double, _ look: () -> Void) {
            let from = num(key), t0 = CACurrentMediaTime()
            while true {
                let f = min(1, (CACurrentMediaTime() - t0) / secs)
                map.setValue(from + (to - from) * f, forKey: key)
                look()
                if f >= 1 { break }
                RunLoop.current.run(until: Date().addingTimeInterval(1.0 / 120))
            }
        }
        func tilt(_ p: Double) {
            guard let cam = map.value(forKey: "camera") as? NSObject else { return }
            cam.setValue(p, forKey: "pitch")
            map.setValue(cam, forKey: "camera")
        }
        // "fish-sharp" (2026-12-28, alex: soft satellite photos near you in tilted 3D): the same views with the older detail
        // settings and sharper ones, one after the other in one run: a picture, the frames, the memory and the pictures held.
        if sharp {
            let keys = ["tileLodZoomShift", "tileLodMinRadius", "tileLodScale"]
            guard keys.allSatisfy({ map.responds(to: NSSelectorFromString("set" + $0.prefix(1).uppercased() + $0.dropFirst() + ":")) }) else {
                problems.append("\(sport): the map engine has no detail settings"); return
            }
            let was = keys.map { map.value(forKey: $0) }
            defer { for (k, v) in zip(keys, was) { map.setValue(v, forKey: k) } }
            // First run (2026-12-29, Fishing): radius 8 alone made the near ground sharp; a shift above 0 made it softer.
            // Skiing the same day: 8 as fast as 3, 12 no sharper with more memory, half a zoom lost the trails near you. The apps use 8.
            // Each setting twice, in turn: heat, and squares still loading, then show as a difference between the same two.
            for (name, shift, radius, scale) in [("radius 3", 0.0, 3.0, 1.5), ("radius 8", 0, 8, 1.5), ("radius 3 again", 0, 3, 1.5), ("radius 8 again", 0, 8, 1.5)] {
                for (k, v) in zip(keys, [shift, radius, scale]) { map.setValue(v, forKey: k) }
                for pitch in [60.0, 75.0] {
                    slide("zoomLevel", to: 13.6, 0.5, {}); tilt(pitch)
                    step("sharp: \(name), \(Int(pitch)) degrees, still") { look in rest(6, look) }
                    shot("\(sport)-sharp-\(name.replacingOccurrences(of: " ", with: "-").replacingOccurrences(of: ",", with: ""))-\(Int(pitch))")
                    step("sharp: \(name), \(Int(pitch)) degrees, turned and zoomed") { look in
                        let d = num("direction"); slide("direction", to: d + 360, 5, look)
                        for z in [14.6, 13.6] { slide("zoomLevel", to: z, 1, look); rest(1.5, look) }
                    }
                }
            }
            tilt(60)
            return
        }
        // "ski-roads", "hike-roads" (2026-12-29): close over high ground, the small roads and paths of the ground (osm-roads,
        // osm-paths) went missing where the photos are sharpest. The style's layers in order, then the same place closer and
        // closer, and at each stop: how many roads the map has there, a picture, and pictures with the roads wide, with the
        // photos off, and with everything else off.
        if roads {
            guard let style = map.value(forKey: "style") as? NSObject, let layers = style.value(forKey: "layers") as? [NSObject] else { return }
            let id = { (l: NSObject) in l.value(forKey: "identifier") as? String ?? "?" }
            report(["kind": "layers", "sport": sport, "layers": layers.map { l in
                "\(id(l)) \(((l.value(forKey: "visible") as? NSNumber)?.boolValue ?? true) ? "" : "off ")\((l.value(forKey: "minimumZoomLevel") as? NSNumber)?.doubleValue ?? 0)-\((l.value(forKey: "maximumZoomLevel") as? NSNumber)?.doubleValue ?? 0)" }])
            func count(_ which: String) -> Int {
                let sel = NSSelectorFromString("visibleFeaturesInRect:inStyleLayersWithIdentifiers:")
                guard let m = map.method(for: sel) else { return -1 }
                typealias F = @convention(c) (AnyObject, Selector, CGRect, NSSet) -> NSArray?
                return unsafeBitCast(m, to: F.self)(map, sel, map.bounds, NSSet(object: which))?.count ?? -1
            }
            let mine = layers.filter { ["osm-roads", "osm-paths"].contains(id($0)) }
            let widths = mine.map { $0.value(forKey: "lineWidth") }
            func only(_ keep: (NSObject) -> Bool, _ look: () -> Void) {
                let off = layers.filter { !keep($0) && (($0.value(forKey: "visible") as? NSNumber)?.boolValue ?? false) }
                for l in off { l.setValue(false, forKey: "visible") }
                look()
                for l in off { l.setValue(true, forKey: "visible") }
            }
            for (z, pitch) in [(13.6, 60.0), (14.6, 60), (15.6, 60), (15.6, 0)] {
                slide("zoomLevel", to: z, 0.5, {}); tilt(pitch); rest(5, {})
                let at = "\(sport)-roads-\(z)-\(Int(pitch))"
                // A photo above the roads hides them (Skiing's close-up winter photo did, until 2026-12-29).
                let now = (map.value(forKey: "style") as? NSObject)?.value(forKey: "layers") as? [NSObject] ?? []
                if let road = now.firstIndex(where: { id($0) == "osm-roads" }),
                   let over = now[road...].first(where: { id($0).hasPrefix("tfg-") && String(describing: type(of: $0)).contains("Raster") }) {
                    problems.append("\(at): \(id(over)) lies over the small roads")
                }
                report(["kind": "roads", "at": at, "zoom": num("zoomLevel"), "roads": count("osm-roads"), "paths": count("osm-paths")])
                shot(at)
                for l in mine { l.setValue(NSExpression(forConstantValue: 6), forKey: "lineWidth") }
                rest(2, {}); shot(at + "-wide")
                for (l, w) in zip(mine, widths) { l.setValue(w, forKey: "lineWidth") }
                only({ !String(describing: type(of: $0)).contains("Raster") }) { rest(2, {}); shot(at + "-nophotos") }
                only({ l in mine.contains { $0 === l } || id(l) == "background" }) { rest(2, {}); shot(at + "-alone") }
            }
            tilt(60)
            return
        }
        // "ski-tour" (alex's recording 2026-12-28 10:06 PM, Skiing 3D at Whistler with a planned tour, Low Power Mode on: 18
        // to 30 new pictures a second): the same moves with and without a tour drawn, at the app's normal rate and at the
        // rate the app asked for in Low Power Mode until 2026-12-29 (30; it asks for 60 since). Test Lab's iPhones have Low Power Mode off, so the slower chip it
        // brings isn't in this. "drawn" is what the map itself drew, not the screen's own rate.
        if tour {
            let rate = "preferredFramesPerSecond", was = map.value(forKey: rate)
            defer { map.setValue(was, forKey: rate); _ = js(Self.tourOff) }
            func drawn() -> Double {
                _ = js("window.__st=null;Capacitor.Plugins.TrailMap.layer({key:'mapStats',data:''});'ok'"); pause(0.5)
                return ((parse(js("window.__st")) as? [String: Any])?["frames"] as? NSNumber)?.doubleValue ?? -1
            }
            slide("zoomLevel", to: 12.4, 0.5, {}); tilt(62); rest(5, {})
            for turn in ["", ", again"] {
                for on in [false, true] {
                    let put = js(on ? Self.tourOn : Self.tourOff)
                    if put != "ok" { problems.append("\(sport): the tour wasn't drawn (\(put ?? "no answer"))"); return }
                    rest(2, {})
                    if turn.isEmpty { shot("\(sport)-tour-\(on ? "on" : "off")") }
                    for (name, fps) in [("normal", -1), ("Low Power rate", 30), ("60", 60)] {
                        map.setValue(fps, forKey: rate)
                        let what = "tour \(on ? "on" : "off"), \(name)\(turn)", from = drawn()
                        var secs = 0.0, to = -1.0
                        step(what) { look in
                            let d = num("direction"), t0 = CACurrentMediaTime()
                            slide("direction", to: d + 360, 5, look)
                            for z in [13.4, 12.4] { slide("zoomLevel", to: z, 1.5, look) }
                            secs = CACurrentMediaTime() - t0; to = drawn()   // (its half second still draws what comes in late)
                        }
                        report(["kind": "drawn", "step": "\(sport), \(what)", "drawnPerS": from < 0 || to < 0 ? -1 : ((to - from) / secs * 10).rounded() / 10, "secs": secs.rounded()])
                    }
                }
            }
            return
        }
        if day {   // "ski-day" (HardSkiDay.swift): every Skiing layer on, close up at three places, twice over
            HardSkiDay.run(.init(js: { self.js($0) }, step: { step($0, $1) }, slide: { slide($0, to: $1, $2, $3) }, direction: { num("direction") }, tilt: { tilt($0) },
                                 rest: { rest($0, $1) }, memory: { self.footprintMB() }, shot: { self.shot("\(sport)-\($0)") }, problem: { self.problems.append("\(sport), \($0)") }))
            return
        }
        step("tipped to the horizon") { look in tilt(80); rest(5, look) }
        shot("\(sport)-horizon")   // the sky and the far ground
        step("tipped, close up") { look in for z in [13.6, 14.5] { slide("zoomLevel", to: z, 1, look); rest(4, look) } }
        step("tipped, turned round") { look in let d = num("direction"); slide("direction", to: d + 360, 5, look); rest(1, look) }
        if lines {
            _ = js("(function(){var b=document.getElementById('contourBtn');if(b.getAttribute('aria-pressed')!=='true')b.click();return 'ok'})()")
            step("tipped, elevation lines on") { look in rest(12, look) }
            step("tipped, elevation lines on, zooms") { look in for z in [13.0, 14.5, 12.5] { slide("zoomLevel", to: z, 1, look); rest(3, look) } }
        }
        // off again at the end: the choice is kept, and every sport after this one ran with them on
        defer { if lines { _ = js("(function(){var b=document.getElementById('contourBtn');if(b.getAttribute('aria-pressed')==='true')b.click();return 'ok'})()") } }
        step("low memory warning, zooms") { look in
            _ = self.js("Capacitor.Plugins.TrailMap.layer({key:'testMemoryLow',data:''});'ok'"); rest(1, look)
            for z in [14.6, 13.4, 14.5, 12.7] { slide("zoomLevel", to: z, 1.2, look); rest(0.8, look) }
        }
        if why {
            let show = { (id: String, on: Bool) in
                guard let style = map.value(forKey: "style") as? NSObject,
                      let l = style.perform(NSSelectorFromString("layerWithIdentifier:"), with: id)?.takeUnretainedValue() as? NSObject else { return }
                l.setValue(on, forKey: "visible")
            }
            for (name, sky, far, rough) in [("as built", true, true, true), ("no sky", false, true, true), ("no far photo", true, false, true),
                                            ("no rough ground", true, true, false), ("no elevation lines", true, true, true), ("none of the three", false, false, false), ("as built again", true, true, true)] {
                if name == "no elevation lines" && !lines { continue }
                show("tf-sky", sky); show("far", far); show("tfg-contours", name != "no elevation lines"); map.setValue(rough, forKey: "prefetchesTiles")
                rest(3, {})
                step("why: \(name)") { look in
                    let d = num("direction"); slide("direction", to: d + 360, 4, look)
                    for z in [14.5, 13.2] { slide("zoomLevel", to: z, 1, look); rest(1, look) }
                }
            }
        }
        tilt(60)
    }
    // Where iOS counts the app's memory (task_vm_info): its own (internal), pressed small (compressed), the graphics card's.
    private func parts() -> [String: Double] {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let kr = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) }
        }
        guard kr == KERN_SUCCESS else { return [:] }
        let mb = { (n: Double) in (n / 1048576).rounded() }
        return ["internal": mb(Double(info.internal)), "compressed": mb(Double(info.compressed)), "external": mb(Double(info.external)),
                "graphics": mb(Double(info.ledger_tag_graphics_footprint)), "media": mb(Double(info.ledger_tag_media_footprint))]
    }

    // ---------- memory, screen ----------
    private func footprintMB() -> Double {
        var info = task_vm_info_data_t()
        var count = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
        let kr = withUnsafeMutablePointer(to: &info) {
            $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count) }
        }
        return kr == KERN_SUCCESS ? (Double(info.phys_footprint) / 1048576).rounded() : -1
    }
    private func model() -> String {
        var s = utsname()
        uname(&s)
        return withUnsafePointer(to: &s.machine) { $0.withMemoryRebound(to: CChar.self, capacity: 1) { String(cString: $0) } }
    }
    @discardableResult
    private func shot(_ name: String) -> UIImage? {
        autoreleasepool { shotOnce(name) }
    }
    private func shotOnce(_ name: String) -> UIImage? {
        // A copy of the app's views: a test inside the app (not a UI test) may not take a screen shot (Test Lab's iPhone,
        // 2026-12-16: XCUIScreen "Not authorized for performing UI testing actions", which failed the whole test). The native
        // map draws with Metal, which such a copy can miss, so "black" isn't trusted from it.
        guard let w = windows().first(where: { $0.isKeyWindow }) ?? windows().first else { return nil }
        let img = UIGraphicsImageRenderer(bounds: w.bounds).image { _ in _ = w.drawHierarchy(in: w.bounds, afterScreenUpdates: true) }
        shotFromViews = true
        if let png = img.pngData() { try? png.write(to: out.appendingPathComponent(name + ".png")) }
        let a = XCTAttachment(image: img)
        a.name = name
        a.lifetime = .keepAlways
        add(a)
        return img
    }
    // The share of near-black pixels in the middle of the screen (the page's own buttons sit at the top, bottom and sides).
    private func blackShare(_ img: UIImage) -> Double {
        guard let cg = img.cgImage else { return -1 }
        let w = 60, h = 120
        var px = [UInt8](repeating: 0, count: w * h * 4)
        guard let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return -1 }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
        var n = 0, dark = 0
        for y in Int(Double(h) * 0.3)..<Int(Double(h) * 0.7) {
            for x in Int(Double(w) * 0.15)..<Int(Double(w) * 0.85) {
                let i = (y * w + x) * 4
                let l = 0.299 * Double(px[i]) + 0.587 * Double(px[i + 1]) + 0.114 * Double(px[i + 2])
                n += 1
                if l < 25 { dark += 1 }
            }
        }
        return n > 0 ? (Double(dark) / Double(n) * 100).rounded() / 100 : -1
    }

    private func report(_ o: [String: Any]) {
        guard let d = try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys]), let s = String(data: d, encoding: .utf8) else { return }
        print("TFIPHONE " + s)
        NSLog("TFIPHONE %@", s)
        let f = out.appendingPathComponent("results.jsonl")
        if let h = try? FileHandle(forWritingTo: f) { h.seekToEndOfFile(); h.write((s + "\n").data(using: .utf8)!); h.closeFile() }
        else { try? (s + "\n").write(to: f, atomically: true, encoding: .utf8) }
    }
}

// Every screen frame's time while it runs (CADisplayLink on the main thread, where MapLibre draws).
final class FrameMeter: NSObject {
    private var link: CADisplayLink?
    private var last: CFTimeInterval = 0, first: CFTimeInterval = 0
    private var gaps: [Double] = [], late: Double = 0
    func start() {
        let l = CADisplayLink(target: self, selector: #selector(tick(_:)))
        if #available(iOS 15.0, *) { l.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 120, preferred: 120) }
        l.add(to: .main, forMode: .common)
        link = l
    }
    @objc private func tick(_ l: CADisplayLink) {
        if last > 0 {
            let gap = (l.timestamp - last) * 1000, want = max(1, l.duration * 1000)
            gaps.append(gap)
            if gap > want * 1.5 { late += gap - want }
        } else { first = l.timestamp }
        last = l.timestamp
    }
    func stop() -> [String: Any] {
        link?.invalidate()
        link = nil
        let s = gaps.sorted(), secs = max(0.001, last - first)
        guard !s.isEmpty else { return ["frames": 0] }
        return ["frames": s.count, "fps": (Double(s.count) / secs).rounded(),
                "p95Ms": s[Int(Double(s.count) * 0.95)].rounded(), "worstMs": s[s.count - 1].rounded(),
                "hitchMsPerS": (late / secs).rounded(), "over50Ms": s.filter { $0 > 50 }.count]
    }
}
