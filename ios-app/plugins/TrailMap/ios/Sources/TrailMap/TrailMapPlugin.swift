import Capacitor
import CoreLocation
import Foundation
import MapLibre
import Metal
import UIKit
import WebKit

// A trail map drawn by the iPhone itself (MapLibre Native) instead of the web page: a test, to feel whether a native map
// pans and zooms smoother than the web one (alex 2026-10-30, Upgrade 3 of the review: "Native map trial in MTB").
// The website (native-map.js) opens it from Layers > Native map (test) in MTB and hands it what the flat map shows:
// open({ lat, lon, zoom, bearing, base, lines, dots, dashes }) and update({ lines, dots, dashes }) as it moves.
//   lines, dots: GeoJSON FeatureCollections as text. Lines carry c (colour), w (width), o (opacity), d (dash key, "" for
//   solid); dots carry r (radius), c, w, f (fill), fo (fill opacity). A named trail or dot carries n (its name), and
//   i (its number on the page) when it has its own tap handler there.
//   dashes: the dash keys in use, joined by "|", each a dash pattern in line widths ("2.00,1.20"; "0,2.2" is dots).
// threeD: true opens it in 3D instead (alex 2026-11-16, "Small native 3D trial"): satellite photos draped over the
// mountains (Mapterhorn heights), tilted, with the same trails, to feel whether a 3D map drawn by the iPhone turns and
// tilts smoother than the web one. Since 2026-11-20 it's on its way to being the main 3D on phones (alex): base maps and
// names in NativeBaseStyles.swift, each further feature in its own file (NativeLayers.swift).
// winter: true (Skiing only) adds Skiing's Winter map to 3D, first in the list (WinterTiles below), and opens on it when
// the page's map is on Winter.
// In 3D a "Layers" button closes it with layers: true in "closed": the page opens its own 3D map there, with its Layers
// open, for what only the web map draws (avalanche, slopes, planning...): "native for viewing, web for tools" (alex
// 2026-11-20).
// layer({ key, data }): one feature's data (NativeLayers.swift; open may carry them too as layers: { key: data }).
// offline({ areas }): the iPhone's own copies of the saved offline areas (NativeOffline.swift).
// Events back to the page: "moved" { lat, lon, zoom, bearing, hand } after each move (hand: by finger; the page loads the trails there and
// sends them with update), "fingers" as a finger starts moving the map, and "closed" { lat, lon, zoom, bearing, details, open, tapLat, tapLon } when it's left:
// details is true when "Details" was pressed on a trail's card, open is that trail's i (-1 when it has none) and
// tapLat/tapLon where it was tapped (the page opens the trail there). Zoom is MapLibre's (the web map's minus 1).
@objc(TrailMapPlugin)
public class TrailMapPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TrailMapPlugin"
    public let jsName = "TrailMap"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "layer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "offline", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "features", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "network", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "health", returnType: CAPPluginReturnPromise)
    ]

    private var screen: TrailMapScreen?

    // network(): { online, wifi } (NetworkKind.swift), for the home area that saves itself on Wi-Fi (offline.js).
    @objc func network(_ call: CAPPluginCall) {
        call.resolve(NetworkKind.now())
    }

    // health(): whether this app process outlived the page, and iOS's memory warnings (AppHealth.swift), for usage.js's crash line.
    @objc func health(_ call: CAPPluginCall) {
        call.resolve(AppHealth.now(withDiags: call.getBool("diags") ?? false))
    }

    override public func load() {
        NetworkKind.start()   // the first answer is ready by the time the page asks
        AppHealth.start()
        // The map's own store is opened as the app starts, not with the first map: MapLibre first adds up everything in the store,
        // with every picture waiting behind it (alex's iPhone, 2026-12-22: 3-8 s for pictures the phone already had, 0.05 s the
        // second time; "Map load slowly", "3D opens blank" 2026-12-23). A turn later, so the page's own start isn't held.
        DispatchQueue.main.async { MapMemory.setUp(); WinterTiles.shared.loadFirst() }   // (Winter's lists: a phone without them yet)
    }

    @objc func open(_ call: CAPPluginCall) {
        let askedAt = CACurrentMediaTime()   // where the open's times start (NativeTiming.swift)
        let center = CLLocationCoordinate2D(latitude: call.getDouble("lat") ?? 50.1, longitude: call.getDouble("lon") ?? -122.95)
        let zoom = call.getDouble("zoom") ?? 12, bearing = call.getDouble("bearing") ?? 0
        let base = call.getString("base") ?? "osm", threeD = call.getBool("threeD") ?? false, winter = call.getBool("winter") ?? false
        let esri = call.getString("esri"), fr = call.getString("lang") == "fr"
        // drawn: the page's Map and Topo, drawn by the phone (map-style.js), so names read the right way up at any turn.
        let drawnNew = call.getString("drawn").map { TrailMapScreen.setDrawn($0) } ?? false
        let trails = NativeTrailDiff.Sent(call)
        // under: the page's buttons, menus and cards stay on top, this map under them (see TrailMapScreen.under). Only
        // with an app whose web view lets touches through to it (App/TFBridge.swift); otherwise the screen goes on top.
        let underData = call.getString("under")
        // flat: open seen straight down, and stay so (no tilt in): the one map on Winter (alex 2026-11-22, "Can we just do
        // that with the winter map for now?"), where 2D is this map from above and 3D only tips it (applyUnder "tilt").
        // Only under the page: over it, a flat 3D map would cover the page's own flat map for nothing.
        let flat = call.getBool("flat") ?? false
        var extra: [String: String] = [:]
        for (k, v) in call.getObject("layers") ?? [:] { if let t = v as? String { extra[k] = t } }
        DispatchQueue.main.async {
            if let s = self.screen { s.setTrails(trails); extra.forEach { s.setLayer($0.key, $0.value) }; if drawnNew { s.setLayer("drawn", "") }; call.resolve(); return }
            guard let host = self.bridge?.viewController else { call.reject("No screen to show the map on"); return }
            let web = self.bridge?.webView
            let under = underData != nil && threeD && web?.responds(to: NSSelectorFromString("setTfUnderlay:")) == true
            if flat && !under { call.reject("A flat map opens only under the page"); return }
            let s = TrailMapScreen(center: center, zoom: zoom, bearing: bearing, base: base, threeD: threeD, winter: winter, esri: esri, fr: fr, under: under)
            s.timing.start("open", at: askedAt)
            if flat { s.noTiltIn() }
            s.onEvent = { [weak self] name, data in
                self?.notifyListeners(name, data: data)
                if name == "closed" { self?.screen = nil }
            }
            // The page under the map: hidden while the map covers it all (nothing drawn twice, as when this screen was
            // a full-screen modal), shown while a tool's own bar from the page is open above or below the map. Its
            // scroll view (what draws the page), not the web view: in Capacitor the host's view IS the web view, and
            // this screen sits inside it.
            if !under { s.showWeb = { [weak self] on in self?.bridge?.webView?.scrollView.isHidden = !on } }
            s.setTrails(trails)
            extra.forEach { s.setLayer($0.key, $0.value) }
            self.screen = s
            // Over the page as a child screen, not a modal (native 3D parity step 4, alex 2026-11-20): a tool's bar from
            // the page (Plan a route, Record, Compass, Measure) shows and takes taps above or below the map, where the
            // screen lets touches through (TrailMapScreen.setToolInsets).
            host.addChild(s)
            s.view.frame = host.view.bounds
            s.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            if under, let wv = web {
                // Under the page: behind the web view's own drawing, which turns see-through where its map was (the page
                // hides its flat map once open() answers). Touches where the page shows nothing come here (TFWebView).
                s.view.alpha = 1
                // Solid once this map closes, whatever it says now: Capacitor has it see-through during the page's first load.
                s.webWas = (true, wv.backgroundColor, wv.scrollView.backgroundColor)
                wv.isOpaque = false
                wv.backgroundColor = .clear
                wv.scrollView.backgroundColor = .clear
                wv.insertSubview(s.view, belowSubview: wv.scrollView)
                // Touches come to this map once the page has hidden its flat map (show, below): until then the flat map
                // the person sees takes them.
                s.web = wv
                if let u = underData { s.setLayer("under", u) }
            } else {
                s.view.alpha = 0.011   // not seen, but it takes the touches (alpha 0 lets them through to the flat map)
                host.view.addSubview(s.view)
            }
            s.didMove(toParent: host)
            // Seamless from the flat map (alex 2026-11-21: "tilt from the 2d directly and it transition seamless to 3d"):
            // the screen stays invisible over the page's flat map until its own map has drawn the same spot, in the same
            // style, then shows in a quick fade and (3D) tilts up from flat. At most 2.5 s (no signal, slow tiles).
            // Seen from above under the page (the one map, flat) it waits for that drawing, up to 15 s: the page hides
            // its own flat map once this answers, and on a slow connection (alex's iPhone on LTE, 2026-11-28) the 2.5 s
            // answer left a blank white map under the page's buttons while the tiles came. drawn: false (nothing drawn in
            // 15 s): the page closes it and keeps its own flat map. 3D asked for (a tap) answers after 2.5 s once some ground is
            // in (the rest fills in as it comes), without drawn when it hasn't drawn yet. With none in, the page's flat map
            // stays, still taking the touches, until the first is or 8.5 s have gone (alex 2026-12-23: "3D opens blank"),
            // so a weak signal never keeps 3D shut. No signal at all, or over the page (not under; this map has the touches then): 2.5 s as before.
            var shown = false
            let show = { [weak s] (drawn: Bool?) in
                if shown { return }
                shown = true
                guard let s = s, !s.left else { call.resolve(); return }
                s.onReady = nil
                if s.under {
                    // The page hides its flat map as soon as this answers (under: true); the tilt starts once it has.
                    // Touches come to this map from then on (until then the flat map the person sees takes them).
                    if drawn != false, let wv = s.web { wv.setValue(s.view, forKey: "tfUnderlay"); s.seeThrough(force: true) }
                    var r: [String: Any] = ["under": true]
                    if let d = drawn { r["drawn"] = d }
                    if drawn == true { s.timing.mark("ready") }
                    r["times"] = s.timing.snapshot()   // where the time went (NativeTiming.swift)
                    s.openAnswered()
                    call.resolve(r)
                    if drawn != false { DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak s] in s?.tiltIn() } }
                    return
                }
                UIView.animate(withDuration: 0.18, animations: { s.view.alpha = 1 }) { _ in
                    if s.parent != nil && !s.left && !s.toolOpen && !s.aside { s.showWeb?(false) }
                    s.tiltIn()
                    call.resolve()
                }
            }
            s.onReady = { show(true) }
            // Closed while it waited (the page's own close, "notDrawn"): answered at once, with nothing opened.
            let onEvent = s.onEvent
            s.onEvent = { name, data in
                onEvent?(name, data)
                if name == "closed" { show(false) }
            }
            if under && flat {
                DispatchQueue.main.asyncAfter(deadline: .now() + 15) { show(false) }
                // Shown as soon as the ground covers the screen (flatIn), not once the very last picture is in (alex 2026-12-23, build
                // 441: 67 pictures ready in about a second, 7.7 s waiting for one more from a slow network). Nearly all of
                // the pictures asked for in, or half of them 0.6 s after the first was asked for (2 s until alex 2026-12-25: build 457 had
                // its first picture at 0.7 s and showed the map at 2.8 s): the rest sharpens as it comes.
                func early(_ s: TrailMapScreen?, _ after: Double) {
                    DispatchQueue.main.asyncAfter(deadline: .now() + after) { [weak s] in
                        guard let s = s, !shown, !s.left else { return }
                        if s.flatIn() { show(true) } else { early(s, 0.1) }
                    }
                }
                early(s, 0.4)
            }
            else {
                let limit = CACurrentMediaTime() + (under && (NetworkKind.now()["online"] as? Bool) != false ? 8.5 : 2.5)   // no signal: nothing more comes.  8.5: after "notDrawn" (8 s, below) has had its say
                func answer(_ s: TrailMapScreen?, _ after: Double) {
                    DispatchQueue.main.asyncAfter(deadline: .now() + after) { [weak s] in
                        if shown { return }
                        guard let s = s, !s.groundIn, CACurrentMediaTime() < limit else { show(nil); return }
                        answer(s, 0.2)
                    }
                }
                answer(s, 2.5)
            }
            // Still not one frame drawn 8 s after opening (slow tiles still draw the background and what's in): the page
            // is told ("notDrawn") and goes back to its own flat map with a note, instead of buttons over a black screen.
            // Counted only while the app is on screen: in the background or under Control Center nothing draws.
            func check(_ s: TrailMapScreen?) {
                DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak s] in
                    guard let s = s, !s.left, s.framesDrawn == 0 else { return }
                    if UIApplication.shared.applicationState != .active || s.view.window == nil { check(s); return }
                    s.onEvent?("notDrawn", ["lowPower": TrailMapScreen.lowPower])
                }
            }
            check(s)
            // Halfway there, a Low Power Mode map with no frame yet is asked for fewer (nothingDrawn).
            func fewer(_ s: TrailMapScreen?, _ after: Double) {
                DispatchQueue.main.asyncAfter(deadline: .now() + after) { [weak s] in
                    guard let s = s, !s.left, s.framesDrawn == 0 else { return }
                    if s.onScreen { s.nothingDrawn() } else { fewer(s, 1) }   // a question of the phone's over the app: asked again
                }
            }
            fewer(s, 4)
        }
    }

    @objc func update(_ call: CAPPluginCall) {
        let trails = NativeTrailDiff.Sent(call)
        DispatchQueue.main.async {
            // Changes that weren't taken (no screen) are said, so the page sends all of them again next time (trailDiff).
            guard let s = self.screen else { if trails.diff { call.reject("No map to update") } else { call.resolve() }; return }
            s.setTrails(trails)
            call.resolve()
        }
    }

    @objc func layer(_ call: CAPPluginCall) {
        let key = call.getString("key") ?? "", data = call.getString("data") ?? ""
        DispatchQueue.main.async {
            self.screen?.setLayer(key, data)
            call.resolve()
        }
    }

    // The native 3D features this app build has (NativeLayers.all keys): the page asks before relying on one that does
    // something by itself (a Flyover), since an older build quietly ignores keys it doesn't know.
    @objc func features(_ call: CAPPluginCall) {
        DispatchQueue.main.async { call.resolve(["keys": NativeLayers.all.map { $0().key }]) }
    }

    // offline({ areas: [{ id, box, boxes, ski }] }): the saved areas the iPhone keeps its own copy of for native 3D
    // (NativeOffline.swift); answers { areas: { id: { pct, saved, active, bytes } } }, and "offlinePacks" with the same
    // as the copies download.
    @objc func offline(_ call: CAPPluginCall) {
        let areas: [[String: Any]] = (call.getArray("areas") ?? []).compactMap { $0 as? [String: Any] }
        DispatchQueue.main.async {
            OfflinePacks.shared.onChange = { [weak self] s in self?.notifyListeners("offlinePacks", data: s) }
            OfflinePacks.shared.sync(areas) { call.resolve($0) }
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.screen?.leave(details: false)
            call.resolve()
        }
    }
}

// The screen's own view lets touches through where nothing of it is (a tool's bar from the page shows there).
private final class PassView: UIView {
    // Under the page (TrailMapScreen.under): whether a point is the map's, not the page's (its buttons, bars, cards).
    var takes: ((CGPoint) -> Bool)?
    override func point(inside point: CGPoint, with event: UIEvent?) -> Bool {
        guard super.point(inside: point, with: event) else { return false }
        return takes?(point) ?? true
    }
    override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
        let v = super.hitTest(point, with: event)
        return v === self ? nil : v
    }
}

final class TrailMapScreen: UIViewController, MLNMapViewDelegate, UIGestureRecognizerDelegate {
    var onEvent: ((String, [String: Any]) -> Void)?
    var showWeb: ((Bool) -> Void)?
    // Room left for a tool's bar from the page (points from the top and the bottom of the screen); the map and its
    // buttons fit between (setToolInsets).
    private(set) var toolOpen = false
    private var mapTop: NSLayoutConstraint?
    private var mapBottom: NSLayoutConstraint?
    private var areaTop: NSLayoutConstraint?
    private var areaBottom: NSLayoutConstraint?
    private let area = UILayoutGuide()          // where the map's own buttons go: the map, inside the safe area
    private var insetTop: CGFloat = 0
    private var insetBottom: CGFloat = 0

    // The map styles, in the order the style button goes through them. Raster ones are the web map's own pictures;
    // "vector" is OpenFreeMap's outdoor map, drawn by the phone (sharp at every zoom).
    private static let flatStyles: [(key: String, name: String)] = [("osm", "Map"), ("topo", "Topo"), ("sat", "Satellite"), ("vector", "Sharp")]
    // In 3D the photo comes first; "vector" is left out (its own style has no room for the heights).
    private static let styles3D: [(key: String, name: String)] = [("sat", "Satellite"), ("topo", "Topo"), ("osm", "Map")]
    // Skiing's 3D: its own Winter map first.
    private var styles: [(key: String, name: String)] {
        let own: [(key: String, name: String)] = winter ? [(key: "winter", name: "Winter")] : []
        return threeD ? own + TrailMapScreen.styles3D : TrailMapScreen.flatStyles
    }
    private static let tilt: CGFloat = 65        // the web 3D map eases to 70
    private static let ink = UIColor(red: 0.08, green: 0.13, blue: 0.10, alpha: 1)
    private static let paper = UIColor(red: 0.95, green: 0.94, blue: 0.91, alpha: 1)
    private static let sky = UIColor(red: 0.62, green: 0.70, blue: 0.78, alpha: 1)   // #9fb3c8, the web 3D map's

    private let start: CLLocationCoordinate2D
    private let startZoom: Double
    private let startBearing: Double
    private let threeD: Bool
    private let winter: Bool
    private let esri: String?      // the page's Esri photo address (the app's own key), for the 3D photos
    private let fr: Bool           // names in French
    private var tilted = false
    // ---------- under the page (alex 2026-11-22: "i want to keep the same interface for both i never want the map to
    // switch from web to native map") ----------
    // The page's own buttons, menus, bottom bar and cards stay on top, as on the flat map; this map is drawn under the
    // web view and takes the touches where the page shows nothing (the page sends where that is, "under" below). Its
    // own Back, Layers, style and Me buttons and its trail card don't show: the page's do that (native-map.js). A
    // trail tapped here opens the page's own card ("tap"); Details on a feature's card opens on the page ("details")
    // and this map stays. Only the page closes it (its 2D button, or Android's Back).
    let under: Bool
    weak var web: WKWebView?
    var webWas: (Bool, UIColor?, UIColor?)?
    private var mask: (cell: CGFloat, cols: Int, rows: Int, bits: [UInt8])?
    private var uiTop: CGFloat = 0, uiBottom: CGFloat = 0
    // The first frame of the same spot and style as the page's flat map is drawn (open() then shows this screen).
    var onReady: (() -> Void)?
    // Frames this map has drawn. None a while after opening: MapLibre isn't drawing on this phone (2026-11-27: alex's
    // iPhone showed a black map in every sport, buttons over nothing), and the page goes back to its own flat map.
    private(set) var framesDrawn = 0
    // Where the time goes before the map is drawn, at open and after a sport switch (NativeTiming.swift).
    let timing = NativeTiming.Clock()
    // openTiming: the open's frame and full still to come; switchWaiting: a sport switch's (with switchStyle: its new
    // style still loading when it started). appliedRound: the newest trails sent are on the map (setTrails).
    private var openTiming = true, switchRound = 0, switchWaiting = false, switchStyle = false, appliedRound = 0, styleAsking = false, switchId = 0
    // Low Power Mode on. The iPhone simulator has none: the "Low power 3D" test (.github/workflows/low-power.yml) starts
    // the simulator's app with TF_TEST_LOW_POWER=1 to take this path, and TF_TEST_NO_DRAW=1 to stand in for a map that
    // draws nothing (black over the map, no frame counted), as alex's iPhone did 2026-11-27. Simulator builds only:
    // compiled out of every phone build.
    static var lowPower: Bool {
        #if targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["TF_TEST_LOW_POWER"] == "1" { return true }
        #endif
        return ProcessInfo.processInfo.isLowPowerModeEnabled
    }
    static var testNoDraw: Bool {
        #if targetEnvironment(simulator)
        return ProcessInfo.processInfo.environment["TF_TEST_NO_DRAW"] == "1"
        #else
        return false
        #endif
    }
    static var testQuestion: Bool {   // a question of iOS's own over the opening map (signal.mjs, "question")
        #if targetEnvironment(simulator)
        return ProcessInfo.processInfo.environment["TF_TEST_QUESTION"] == "1"
        #else
        return false
        #endif
    }
    private var listsObs: NSObjectProtocol?   // WinterTiles.changed (fresh photo lists after the kept ones)
    deinit { if let o = listsObs { NotificationCenter.default.removeObserver(o) } }
    private var waitWinter = false   // Skiing's Winter asked for but its lists still coming: not ready on Satellite
    // False from the moment a new map style is asked for until it has loaded. Meanwhile MapLibre swaps the old layers
    // out from under their objects, so a feature touching the style then can crash the app (alex's crash 2026-11-21:
    // Satellite picked in 3D with no signal). Features draw again in didFinishLoading.
    private(set) var styleReady = false
    private var base: String
    private var map: MLNMapView!
    private var lineShape: MLNShape?
    private var dotShape: MLNShape?
    private var dashKeys: [String] = []
    private var dashLayers: [String] = []      // ids of the dashed line layers on the current style
    private var parseRound = 0                 // newest data wins when two arrive close together
    private var picked = -1                    // the card's trail: its i on the page, and where it was tapped
    private var pickedAt = CLLocationCoordinate2D()
    private var pickedFeature: String?         // the card's feature key (NativeLayers.swift), nil for a trail
    private(set) var left = false

    private let styleBtn = UIButton(type: .system)
    private let card = UIView()
    private let cardName = UILabel()
    private let cardSwatch = UIView()
    private var cardDetails: UIButton?
    private let cardSub = UILabel()            // a feature card's second line (what it is: "Webcam", "Hut"...)
    private let toolStack = UIStackView()      // features' own buttons, top right across from Back (addToolButton)
    // The native 3D features (NativeLayers.swift), each with its own sources and layers; 3D only.
    private lazy var features: [NativeLayer] = threeD ? NativeLayers.all.map { $0() } : []

    init(center: CLLocationCoordinate2D, zoom: Double, bearing: Double, base: String, threeD: Bool = false, winter: Bool = false, esri: String? = nil, fr: Bool = false, under: Bool = false) {
        start = center; startZoom = zoom; startBearing = bearing
        self.under = under
        self.esri = esri.flatMap { $0.contains("{z}") && $0.hasPrefix("https://") ? EsriEven.own($0) : nil }
        self.fr = fr
        self.threeD = threeD
        let ski = threeD && winter
        self.winter = ski
        let b = base == "sathybrid" ? "sat" : base
        let list = threeD ? TrailMapScreen.styles3D : TrailMapScreen.flatStyles
        // 3D opens in the flat map's style where it has it (Topo, Map), so the change to 3D shows no other map.
        self.base = threeD ? (ski && b == "winter" ? "winter" : list.contains { $0.key == b } ? b : "sat") : (list.contains { $0.key == b } ? b : "osm")
        super.init(nibName: nil, bundle: nil)
        // Skiing: the photo lists kept from the last time, read now, so Winter is asked for from the start (WinterTiles
        // loadQuick: a cold start waited 2-3 s for them over the network, Sentry 2026-12-14).
        if ski {
            WinterTiles.shared.loadQuick { _ in }
            // Fresh lists unlike the kept ones: Winter's style again, so new or moved squares come from their right site.
            listsObs = NotificationCenter.default.addObserver(forName: WinterTiles.changed, object: nil, queue: .main) { [weak self] _ in
                guard let self = self, !self.left, self.base == "winter", self.styleReady else { return }
                self.showStyle()
            }
        }
        waitWinter = self.base == "winter" && !WinterTiles.shared.ready
        if threeD { WinterTiles.shared.install() }   // the photo address rewriter (Winter photos, late-summer mountains)
        // Names and dots near the camera stay near their size (NativeNearNames.swift). Before the map is made, as MapLibre
        // compiles its shaders when a map first draws; on the flat map too, where nothing changes (no tilt).
        NativeNearNames.install()
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func loadView() {
        let v = PassView()
        if under { v.takes = { [weak self] p in self?.mapTakes(p) ?? true } }
        view = v
    }
    // The page's map at this point (not a button, bar or card of its own): the page's grid of what's where.
    private func mapTakes(_ p: CGPoint) -> Bool {
        guard let m = mask, m.cell > 0 else { return p.y > 110 && p.y < view.bounds.height - 170 }   // until it comes
        let c = Int(p.x / m.cell), r = Int(p.y / m.cell)
        guard c >= 0, r >= 0, c < m.cols, r < m.rows, r * m.cols + c < m.bits.count else { return false }
        return m.bits[r * m.cols + c] == 1
    }
    // { s: cell size (points), c: columns, r: rows, m: "0101…" row by row (1: map), t, b: the page's rows of buttons from
    // the top and bottom (this map's own labels and cards go between), cam: { lat, lon, zoom, bearing } the page moved its
    // map to (a search, a card), me: true (the page's My location: follow you), back: true (Back) }.
    func applyUnder(_ json: String) {
        guard under, let d = json.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return }
        if let cell = (o["s"] as? NSNumber)?.doubleValue, let cols = (o["c"] as? NSNumber)?.intValue,
           let rows = (o["r"] as? NSNumber)?.intValue, let bits = o["m"] as? String, cols > 0, rows > 0 {
            mask = (CGFloat(cell), cols, rows, bits.utf8.map { $0 == 49 ? 1 : 0 })
        }
        if let t = (o["t"] as? NSNumber)?.doubleValue, let b = (o["b"] as? NSNumber)?.doubleValue,
           abs(CGFloat(t) - uiTop) >= 1 || abs(CGFloat(b) - uiBottom) >= 1 {
            uiTop = max(0, CGFloat(t)); uiBottom = max(0, CGFloat(b))
            if isViewLoaded { layoutArea() }
        }
        // The page's 3D / 2D button on the one map: tips this map up into 3D, or back down to straight above, at the spot
        // asked (cam) when there is one (a tour shown in 3D), in one move.
        if isViewLoaded, let t = o["tilt"] as? Bool {
            tilted = true
            var at: (CLLocationCoordinate2D, Double)?
            if let cam = o["cam"] as? [String: Any], let lat = (cam["lat"] as? NSNumber)?.doubleValue,
               let lon = (cam["lon"] as? NSNumber)?.doubleValue, let z = (cam["zoom"] as? NSNumber)?.doubleValue {
                at = (CLLocationCoordinate2D(latitude: lat, longitude: lon), z)
                map.userTrackingMode = .none
            }
            pitchTo(t ? TrailMapScreen.tilt : 0, at: at)
        } else if isViewLoaded, let cam = o["cam"] as? [String: Any], let lat = (cam["lat"] as? NSNumber)?.doubleValue,
           let lon = (cam["lon"] as? NSNumber)?.doubleValue, let z = (cam["zoom"] as? NSNumber)?.doubleValue {
            let to = CLLocationCoordinate2D(latitude: lat, longitude: lon)
            let dir = (cam["bearing"] as? NSNumber)?.doubleValue ?? map.direction
            if let alt = (cam["alt"] as? NSNumber)?.doubleValue, let p = (cam["pitch"] as? NSNumber)?.doubleValue {
                // Film branch only (never merged): a camera at one height above sea level, looking at a sea-level centre,
                // no animation, so a fly-over stays level whatever the ground below does. Photo detail: the app's own.
                endTilt()
                map.userTrackingMode = .none
                map.isCenterClampedToGround = false
                map.setCamera(MLNMapCamera(lookingAtCenter: to, altitude: alt, pitch: CGFloat(p), heading: dir), animated: false)
                return
            }
            // Sent again as this map opens (native-map.js sentWaiting) and there already: the tilt that has started goes on.
            let now = map.centerCoordinate
            let there = map.userTrackingMode == .none && abs(now.latitude - lat) < 1e-5 && abs(now.longitude - lon) < 1e-5 && abs(map.zoomLevel - z) < 0.01 && abs(map.direction - dir) < 0.1
            if !there {
                endTilt()
                map.userTrackingMode = .none
                // Not shown yet (open() waits for ground), or not tilted in yet: straight there. Ground is counted again if
                // that's another place, or much further out.
                let waiting = onReady != nil
                if waiting && (z < map.zoomLevel - 1 || !MLNCoordinateInCoordinateBounds(to, map.visibleCoordinateBounds)) { countAgain() }
                map.setCenter(to, zoomLevel: z, direction: dir, animated: !waiting && tilted)
            }
        }
        if isViewLoaded, o["me"] as? Bool == true { locateTapped() }
        // Back with nothing of the page's open (Android's; here for the same page): the card first, else back to 2D.
        if isViewLoaded, o["back"] as? Bool == true { if !card.isHidden { showCard(nil) } else { leave(details: false) } }
    }


    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = threeD ? TrailMapScreen.sky : TrailMapScreen.paper
        MapMemory.setUp()   // up to 500 MB of map kept after it's seen (MapMemory.swift)
        // Winter waits for its lists of photo squares (a moment, once a session): Satellite until then.
        #if DEBUG
        GpuCount.start()   // the real iPhone test's own count
        #endif
        map = MLNMapView(frame: view.bounds, styleURL: styleURL(base == "winter" && !WinterTiles.shared.ready ? "sat" : base))
        map.translatesAutoresizingMaskIntoConstraints = false
        map.delegate = self
        map.isPitchEnabled = threeD
        if threeD {
            map.maximumPitch = 80
            map.backgroundColor = TrailMapScreen.sky   // above the far mountains: sky, not a blank page (as the web 3D map)
            // New ground fills in over a few frames instead of all in one (which can stall a frame while turning), with
            // fewer pieces of ground far away. alex's iPhone, 2026-12-21 (Skiing 3D at Blackcomb, "It lag when you zoom
            // close", then closed, 23 low memory warnings in 30 s): the pictures laid over the 3D ground took 660 MB of
            // graphics memory zoomed in with .balanced, 345 MB with .performance, the ground near you the same (iPhone
            // simulator, scripts/side-by-side/close-zoom.mjs, which fails over its limit). Same on Android (TrailMapScreen.java).
            map.terrainLoadMode = .performance
            map.isCenterClampedToGround = true
            // Fewer, coarser squares far from the camera once the map is tilted past 20° (MapLibre: from 60°, distance
            // x1; the squares round the centre stay at full detail): alex's iPhone froze and was closed zooming in Skiing 3D (build
            // 348, 2026-12-14 11:59 AM PT), MapLibre comparing each square still loading with every square it holds, on
            // every frame. Same on Android (TrailMapScreen.java); phone test checks both.
            map.tileLodPitchThreshold = 20 * .pi / 180
            // 3 squares until 2026-12-29: the ground nearest you, away from the centre when tilted, was soft (alex, fishing 3D).
            // On a real iPhone (ios-test "-sharp") 8 made it sharp at the same frame rate; 12 showed no more detail, and a
            // zoom shift above 0 made it softer, below 0 dropped trails near you.
            map.tileLodMinRadius = 8
            map.tileLodScale = 1.5
            // Rough ground first (MapLibre's prefetch: each layer's pictures and the heights 4 zoom levels out, asked for before
            // the close ones). It was off from 2026-12-16 (build 373), when the search for a stand-in went through every
            // square held and froze Skiing 3D; our engine's own fix (update-renderables.patch, build 383) ended that search.
            // Without it a square whose heights weren't in lay at sea level, a striped wall next to its neighbours, and one
            // with no photo yet was blank (alex's iPhone, 2026-12-22 9:25 PM, Blackcomb). Same on Android.
            map.prefetchesTiles = true
        }
        map.logoView.isHidden = true
        // Low Power Mode: a set number of frames a second, asked for plainly (2026-11-27: with it on, alex's iPhone drew
        // no frame at all; the page's flat map comes back with a note when that still happens, "notDrawn" above).
        lowPowerFrames()
        NotificationCenter.default.addObserver(self, selector: #selector(powerChanged), name: .NSProcessInfoPowerStateDidChange, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(backOnScreen), name: UIApplication.didBecomeActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(drawOn), name: UIApplication.willResignActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(memoryLow), name: UIApplication.didReceiveMemoryWarningNotification, object: nil)
        map.setCenter(start, zoomLevel: startZoom, direction: startBearing, animated: false)
        map.showsUserLocation = true
        view.addSubview(map)
        if TrailMapScreen.testNoDraw {   // the simulator's test only (see lowPower): black over the map, as alex's iPhone showed
            let black = UIView(frame: view.bounds)
            black.backgroundColor = .black
            black.isUserInteractionEnabled = false
            black.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(black)
        }
        view.addLayoutGuide(area)
        let mt = map.topAnchor.constraint(equalTo: view.topAnchor), mb = map.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        let at = area.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor)
        let ab = area.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor)
        mapTop = mt; mapBottom = mb; areaTop = at; areaBottom = ab
        NSLayoutConstraint.activate([
            mt, mb, at, ab,
            map.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            map.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            area.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            area.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor)
        ])
        if base == "winter" && !WinterTiles.shared.ready { showStyle() }

        let tap = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))
        tap.delegate = self
        map.addGestureRecognizer(tap)

        let back = pill("← Back", #selector(backTapped))
        let tag = UILabel()
        tag.text = ""
        tag.isHidden = true   // no "(test)" label any more (alex 2026-11-25, "keep the app professional")
        tag.font = .systemFont(ofSize: 12, weight: .semibold)
        tag.textColor = .white
        tag.backgroundColor = UIColor(red: 0.08, green: 0.13, blue: 0.10, alpha: 0.75)
        tag.layer.cornerRadius = 11
        tag.clipsToBounds = true
        tag.translatesAutoresizingMaskIntoConstraints = false
        let locate = pill("◎ Me", #selector(locateTapped))
        styled(styleBtn, styleTitle(), #selector(styleTapped), icon: "map")
        [back, tag, locate, styleBtn].forEach { view.addSubview($0) }
        if under { [back, tag, locate, styleBtn, toolStack].forEach { $0.isHidden = true } }   // the page's own buttons do these (its search bar and Tools too: no Search or Tools pills over the page, alex 2026-11-21 "Why is not the same?")
        if threeD && !under {
            let layers = pill("Layers", #selector(layersTapped), icon: "layers")
            view.addSubview(layers)
            NSLayoutConstraint.activate([
                layers.trailingAnchor.constraint(equalTo: styleBtn.leadingAnchor, constant: -8),
                layers.centerYAnchor.constraint(equalTo: locate.centerYAnchor)
            ])
        }

        // The trail card: name, colour, Details (opens the trail's details on the page) and ✕.
        card.backgroundColor = .white
        card.layer.cornerRadius = 16
        card.layer.shadowColor = UIColor.black.cgColor
        card.layer.shadowOpacity = 0.25
        card.layer.shadowRadius = 10
        card.layer.shadowOffset = CGSize(width: 0, height: 2)
        card.isHidden = true
        card.translatesAutoresizingMaskIntoConstraints = false
        cardSwatch.layer.cornerRadius = 4
        cardSwatch.translatesAutoresizingMaskIntoConstraints = false
        cardName.font = .systemFont(ofSize: 17, weight: .bold)
        cardName.textColor = TrailMapScreen.ink
        cardName.numberOfLines = 2
        cardSub.font = .systemFont(ofSize: 13, weight: .semibold)
        cardSub.textColor = .darkGray
        cardSub.numberOfLines = 1
        cardSub.isHidden = true
        let cardText = UIStackView(arrangedSubviews: [cardName, cardSub])
        cardText.axis = .vertical
        cardText.spacing = 2
        cardText.translatesAutoresizingMaskIntoConstraints = false
        let details = pill("Details ›", #selector(detailsTapped))
        cardDetails = details
        let shut = UIButton(type: .system)
        shut.setTitle("✕", for: .normal)
        shut.titleLabel?.font = .systemFont(ofSize: 18, weight: .semibold)
        shut.tintColor = TrailMapScreen.ink
        shut.addTarget(self, action: #selector(cardClose), for: .touchUpInside)
        shut.translatesAutoresizingMaskIntoConstraints = false
        [cardSwatch, cardText, details, shut].forEach { card.addSubview($0) }
        view.addSubview(card)
        toolStack.axis = .vertical
        toolStack.alignment = .trailing
        toolStack.spacing = 8
        toolStack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(toolStack)

        let g = area
        NSLayoutConstraint.activate([
            back.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 12),
            back.topAnchor.constraint(equalTo: g.topAnchor, constant: 8),
            tag.centerXAnchor.constraint(equalTo: g.centerXAnchor),
            tag.centerYAnchor.constraint(equalTo: back.centerYAnchor),
            tag.heightAnchor.constraint(equalToConstant: 22),
            locate.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -12),
            locate.bottomAnchor.constraint(equalTo: card.topAnchor, constant: -12),
            styleBtn.trailingAnchor.constraint(equalTo: locate.leadingAnchor, constant: -8),
            styleBtn.centerYAnchor.constraint(equalTo: locate.centerYAnchor),
            card.leadingAnchor.constraint(equalTo: g.leadingAnchor, constant: 12),
            card.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -12),
            card.bottomAnchor.constraint(equalTo: g.bottomAnchor, constant: -12),
            cardSwatch.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14),
            cardSwatch.centerYAnchor.constraint(equalTo: card.centerYAnchor),
            cardSwatch.widthAnchor.constraint(equalToConstant: 8),
            cardSwatch.heightAnchor.constraint(equalToConstant: 34),
            cardText.leadingAnchor.constraint(equalTo: cardSwatch.trailingAnchor, constant: 10),
            cardText.topAnchor.constraint(equalTo: card.topAnchor, constant: 14),
            cardText.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -14),
            details.leadingAnchor.constraint(greaterThanOrEqualTo: cardText.trailingAnchor, constant: 8),
            toolStack.trailingAnchor.constraint(equalTo: g.trailingAnchor, constant: -12),
            toolStack.topAnchor.constraint(equalTo: back.topAnchor),
            details.centerYAnchor.constraint(equalTo: card.centerYAnchor),
            shut.leadingAnchor.constraint(equalTo: details.trailingAnchor, constant: 4),
            shut.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -8),
            shut.centerYAnchor.constraint(equalTo: card.centerYAnchor),
            shut.widthAnchor.constraint(equalToConstant: 36)
        ])
        details.setContentCompressionResistancePriority(.required, for: .horizontal)
        cardName.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        cardText.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
    }

    // ---------- buttons ----------
    private func styled(_ b: UIButton, _ title: String, _ action: Selector, icon: String? = nil) {
        var c = UIButton.Configuration.filled()
        c.title = title
        if let icon = icon { c.image = TrailMapScreen.lineIcon(icon); c.imagePadding = 6 }
        c.baseBackgroundColor = UIColor.white.withAlphaComponent(0.96)
        c.baseForegroundColor = TrailMapScreen.ink
        c.cornerStyle = .capsule
        c.contentInsets = NSDirectionalEdgeInsets(top: 10, leading: 14, bottom: 10, trailing: 14)
        b.configuration = c
        b.layer.shadowColor = UIColor.black.cgColor
        b.layer.shadowOpacity = 0.2
        b.layer.shadowRadius = 4
        b.layer.shadowOffset = CGSize(width: 0, height: 1)
        b.addTarget(self, action: action, for: .touchUpInside)
        b.translatesAutoresizingMaskIntoConstraints = false
    }
    // The screen's own words in Canadian French when the app is in French (MTB bug hunt 2026-12-15, N1: French phones
    // saw "← Back", "Details ›", "Unnamed trail" and the style names in English). The same words as the page's French.
    private static let frWords: [String: String] = ["← Back": "← Retour", "◎ Me": "◎ Moi", "Layers": "Couches", "Details ›": "Détails ›",
        "Unnamed trail": "Sentier sans nom", "Map": "Carte", "Topo": "Topo", "Satellite": "Satellite", "Sharp": "Nette", "Winter": "Hiver"]
    private func tr(_ s: String) -> String { fr ? (TrailMapScreen.frWords[s] ?? s) : s }
    // A name without emoji (a grade mark in a map name; the app shows line icons, never emoji). The same rule as
    // TrailMapScreen.java: pictographs, the symbol blocks except ★ ☆ ✓ ✔ (a ridden trail's mark, Japanese names), and
    // the joiners and keycaps that go with emoji.
    private static func isEmojiPart(_ v: UInt32) -> Bool {
        if v == 0x2605 || v == 0x2606 || v == 0x2713 || v == 0x2714 { return false }
        return (0x1F000...0x1FAFF).contains(v) || (0x2600...0x27BF).contains(v) || (0x2B00...0x2BFF).contains(v) || (0xE0020...0xE007F).contains(v)
            || v == 0xFE0F || v == 0x200D || v == 0x20E3
    }
    private static func noEmoji(_ s: String) -> String {
        String(String.UnicodeScalarView(s.unicodeScalars.filter { !isEmojiPart($0.value) })).trimmingCharacters(in: .whitespaces)
    }
    private func pill(_ title: String, _ action: Selector, icon: String? = nil) -> UIButton {
        let b = UIButton(type: .system)
        styled(b, tr(title), action, icon: icon)
        return b
    }
    private func styleTitle() -> String {
        tr(styles.first { $0.key == base }?.name ?? "Map")
    }
    // The app's own line icons (line-icons.js "map", index.html's Layers button: 24 x 24, 2 px stroke, round ends), drawn
    // here in the button's text colour (phone test round 5, B3, 2026-12-18: the style button showed a square sign before
    // its name and Layers a three-bar sign, while the page's own buttons have these drawings). The same lines as TrailMapScreen.java LineIcon.
    static let linePaths: [String: [[CGFloat]]] = [
        "map": [[3, 6.5, 9, 4, 15, 6.5, 21, 4, 21, 17.5, 15, 20, 9, 17.5, 3, 20, 3, 6.5], [9, 4, 9, 17.5], [15, 6.5, 15, 20]],
        "layers": [[12, 3, 2.5, 8, 12, 13, 21.5, 8, 12, 3], [2.5, 12, 12, 17, 21.5, 12], [2.5, 16, 12, 21, 21.5, 16]]
    ]
    static func lineIcon(_ name: String, size: CGFloat = 16) -> UIImage? {
        guard let lines = linePaths[name] else { return nil }
        let k = size / 24
        let img = UIGraphicsImageRenderer(size: CGSize(width: size, height: size)).image { _ in
            let p = UIBezierPath()
            for l in lines where l.count >= 4 {
                p.move(to: CGPoint(x: l[0] * k, y: l[1] * k))
                stride(from: 2, to: l.count - 1, by: 2).forEach { p.addLine(to: CGPoint(x: l[$0] * k, y: l[$0 + 1] * k)) }
            }
            p.lineWidth = 2 * k
            p.lineCapStyle = .round
            p.lineJoinStyle = .round
            UIColor.black.setStroke()
            p.stroke()
        }
        return img.withRenderingMode(.alwaysTemplate)   // takes the button's text colour
    }

    @objc private func backTapped() { leave(details: false) }
    // Layers (alex 2026-11-21: no jumping to the web 3D map and back): the page opens its own Layers over this screen,
    // which steps aside until Layers closes (NativeTools.swift "cover"), and comes back as it was. A page from before
    // this (no answer within 1.5 s): the old way, the web 3D map with its Layers.
    private var layersAsked = false
    @objc private func layersTapped() {
        layersAsked = true
        send("layers", [:])
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self = self, self.layersAsked, !self.left else { return }
            self.layersAsked = false
            self.leave(details: false, layers: true)
        }
    }
    @objc private func detailsTapped() { leave(details: true) }
    @objc private func cardClose() { showCard(nil) }
    @objc private func locateTapped() {
        endTilt()
        // Location turned off for the app: the map can't follow, so the page says why (native-map.js).
        let may = CLLocationManager().authorizationStatus
        if may == .denied || may == .restricted { onEvent?("meDenied", [:]); return }
        map.userTrackingMode = map.userTrackingMode == .none ? .follow : .none
    }
    @objc private func styleTapped() {
        let all = styles
        let at = all.firstIndex { $0.key == base } ?? 0
        base = all[(at + 1) % all.count].key
        styleBtn.configuration?.title = styleTitle()
        showStyle()
    }
    // The page's map style, picked in its Layers while this screen stepped aside: the same style here when it has it.
    private func setBase(_ b: String) {
        // As open() reads it: ADV topo is "vector" (flat only), the photos with names are the photos; another street
        // map is the Map.
        let k = b == "sathybrid" ? "sat" : b == "advtopo" ? "vector" : ["cyclosm", "hot", "voyager", "osmde", "osmfr"].contains(b) ? "osm" : b
        guard k != base, styles.contains(where: { $0.key == k }) else { return }
        base = k
        styleBtn.configuration?.title = styleTitle()
        showStyle()
    }
    private func showStyle() {
        styleAsking = true   // until a style loads (Winter's lists can come first): a sport switch then waits for it
        guard base == "winter", !WinterTiles.shared.ready else { if base == "winter" { waitWinter = false }; styleReady = false; map.styleURL = styleURL(base); return }
        WinterTiles.shared.loadQuick { [weak self] ok in
            guard let self = self, !self.left, self.base == "winter" else { return }
            self.waitWinter = false
            self.styleReady = false
            if ok { self.map.styleURL = self.styleURL("winter"); return }
            // The lists couldn't come (no connection): back to Satellite.
            self.base = "sat"
            self.styleBtn.configuration?.title = self.styleTitle()
            self.map.styleURL = self.styleURL("sat")
        }
    }

    // extra: a feature's own keys for the page ("closed"), e.g. avy: true for the avalanche card's "Full forecast".
    func leave(details: Bool, layers: Bool = false, extra: [String: Any] = [:]) {
        if left { return }
        // Under the page, Details (a card's, or a feature's own link such as the avalanche card's full forecast) opens
        // on the page over this map, which stays.
        if under && (details || !extra.isEmpty) {
            var e = camera()
            e["details"] = details && !card.isHidden && cardDetails?.isHidden != true
            extra.forEach { e[$0.key] = $0.value }
            e["open"] = picked
            e["tapLat"] = pickedAt.latitude
            e["tapLon"] = pickedAt.longitude
            if let k = pickedFeature, e["details"] as? Bool == true { e["feature"] = k }
            send("details", e)
            showCard(nil)
            return
        }
        left = true
        var e = camera()
        e["details"] = details && !card.isHidden && cardDetails?.isHidden != true
        e["layers"] = layers
        extra.forEach { e[$0.key] = $0.value }
        e["open"] = picked
        e["tapLat"] = pickedAt.latitude
        e["tapLon"] = pickedAt.longitude
        if let k = pickedFeature, e["details"] as? Bool == true { e["feature"] = k }
        onEvent?("closed", e)
        map.delegate = nil
        showWeb?(true)
        if let wv = web {   // the page's own map is back: the web view as it was
            if (wv.value(forKey: "tfUnderlay") as? UIView) === view { wv.setValue(nil, forKey: "tfUnderlay") }
            if let w = webWas { wv.isOpaque = w.0; wv.backgroundColor = w.1; wv.scrollView.backgroundColor = w.2 }
        }
        UIView.animate(withDuration: 0.2, animations: { self.view.alpha = 0 }) { _ in
            self.willMove(toParent: nil)
            self.view.removeFromSuperview()
            self.removeFromParent()
        }
    }

    // ---------- a tool's bar from the page (NativeTools.swift) ----------
    // top / bottom: how much of the screen, in points from its top and bottom edges, the page's bar takes (0: none).
    // The map shrinks to the space between, its buttons with it, and the page shows and takes taps there.
    func setToolInsets(top: CGFloat, bottom: CGFloat) {
        if under { return }   // the tool's bar is on the page, over this map: nothing to make room for
        let h = view.bounds.height
        let t = max(0, min(top, h * 0.6)), b = max(0, min(bottom, h * 0.75))
        if t + b > h - 160 { return }        // no room left for a map: keep it as it is
        if abs(t - insetTop) < 1 && abs(b - insetBottom) < 1 { return }
        insetTop = t; insetBottom = b
        toolOpen = t > 0 || b > 0
        if toolOpen { showWeb?(true) }
        view.backgroundColor = toolOpen ? .clear : threeD ? TrailMapScreen.sky : TrailMapScreen.paper
        layoutArea()
        UIView.animate(withDuration: 0.2, animations: { self.view.layoutIfNeeded() }) { _ in
            if !self.toolOpen && !self.left && !self.aside { self.showWeb?(false) }
        }
    }
    // A dialog of the page's over everything (the trip terms before a first plan, a Save box): this screen hides and
    // lets every touch through until it's answered, then comes back as it was.
    func stepAside(_ on: Bool) {
        if on { layersAsked = false }
        if under { return }   // the page's dialog is over this map already
        if aside == on { return }
        aside = on
        if on { showWeb?(true) }
        UIView.animate(withDuration: 0.2, animations: { self.view.alpha = on ? 0 : 1 }) { _ in
            self.view.isHidden = self.aside
            if !self.aside && !self.toolOpen && !self.left { self.showWeb?(false) }
        }
        if !on { view.isHidden = false }
    }
    private(set) var aside = false
    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        layoutArea()
    }
    private func layoutArea() {
        let s = view.safeAreaInsets
        mapTop?.constant = insetTop
        mapBottom?.constant = -insetBottom
        // Under the page: this map's own labels and cards go between the page's rows of buttons.
        let t = under ? uiTop : insetTop, b = under ? uiBottom : insetBottom
        areaTop?.constant = max(0, t - s.top)
        areaBottom?.constant = -max(0, b - s.bottom)
    }
    // How the map follows you: "follow" (centred on you), "heading" (also turned the way the phone points, Compass)
    // or "none".
    func followUser(_ how: String) {
        if how != "none" { endTilt() }
        switch how {
        case "heading": map.setUserTrackingMode(.followWithHeading, animated: true, completionHandler: nil)
        case "follow": map.setUserTrackingMode(.follow, animated: true, completionHandler: nil)
        default: if map.userTrackingMode != .none { map.userTrackingMode = .none }
        }
    }
    func hideCard() { showCard(nil) }

    var pose: (zoom: Double, pitch: Double, turn: Double) { (map.zoomLevel, Double(map.camera.pitch), map.direction) }   // NativePins
    private func camera() -> [String: Any] {
        let c = map.centerCoordinate
        return ["lat": c.latitude, "lon": c.longitude, "zoom": map.zoomLevel, "bearing": map.direction, "pitch": map.camera.pitch]
    }

    // ---------- the map styles ----------
    private func styleURL(_ key: String) -> URL? {
        if key == "vector" { return URL(string: "https://tiles.openfreemap.org/styles/liberty") }
        if threeD { return save(TrailMapScreen.style3D(key, esri: esri, fr: fr), key + "-3d") }
        if let d = TrailMapScreen.drawnStyle(key) { return save(d, key + "-drawn") }
        let osm = "© OpenStreetMap contributors"
        let (tiles, maxzoom, credit): ([String], Int, String) = {
            switch key {
            case "topo": return (["a", "b", "c"].map { "https://\($0).tile.opentopomap.org/{z}/{x}/{y}.png" }, 17, osm + ", SRTM | © OpenTopoMap")
            case "sat": return ([esri ?? TrailMapScreen.keylessEsri], 19, TrailMapScreen.esriCredit)
            default: return (["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], 19, osm)
            }
        }()
        let sources: [String: Any] = ["base": ["type": "raster", "tiles": tiles, "tileSize": 256, "maxzoom": maxzoom, "attribution": credit]]
        let style: [String: Any] = [
            "version": 8,
            "sources": sources,
            "layers": [["id": "background", "type": "background", "paint": ["background-color": "#f2efe7"]],
                       ["id": "base", "type": "raster", "source": "base"]]
        ]
        return save(style, key)
    }
    private func save(_ style: [String: Any], _ name: String) -> URL? {
        guard let data = try? JSONSerialization.data(withJSONObject: style) else { return nil }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("trail-map-\(name).json")
        do { try data.write(to: file, options: .atomic) } catch { return nil }
        return file
    }
    // A new style has no trails: they're added again on top of it.
    func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
        // The test's question comes when the real one did: the map drawing already, this style's pictures not asked for yet.
        if TrailMapScreen.testQuestion, onReady != nil { NotificationCenter.default.post(name: UIApplication.willResignActiveNotification, object: UIApplication.shared) }
        styleReady = true
        // (Satellite standing in while Skiing's Winter lists come is not the style asked for: not timed as it)
        if !(waitWinter && base == "winter") { styleAsking = false; timing.mark("style") }
        photos = [:]   // the photos' news from here on are this style's
        countAgain()
        dashLayers = []
        let lines = MLNShapeSource(identifier: "tf-lines", shape: lineShape, options: nil)
        let dots = MLNShapeSource(identifier: "tf-dots", shape: dotShape, options: nil)
        style.addSource(lines)
        style.addSource(dots)
        if threeD {
            // The ground is draped over the heights (a little taller than life, like the web 3D map).
            style.terrainSourceIdentifier = "dem"
            style.terrainExaggeration = 1.15
            SkyLayer.add(to: style)
        }
        // In 3D the trails go just under the place names (NativeBaseStyles.swift), so names stay readable over them.
        let names = style.layer(withIdentifier: TrailMapScreen.firstNameLayer)
        let put = { (l: MLNStyleLayer) in if let n = names { style.insertLayer(l, below: n) } else { style.addLayer(l) } }
        // Filled areas (native-map.js: polygons with fc, fa), see-through as on the flat map, under every trail line.
        let fill = MLNFillStyleLayer(identifier: "tf-fill", source: lines)
        fill.predicate = NSPredicate(format: "fa != nil AND fa > 0")
        fill.fillColor = NSExpression(forKeyPath: "fc")
        fill.fillOpacity = NSExpression(forKeyPath: "fa")
        fill.fillAntialiased = NSExpression(forConstantValue: false)
        put(fill)
        put(lineLayer(id: "tf-line", source: lines, dash: ""))
        let dot = MLNCircleStyleLayer(identifier: "tf-dots", source: dots)
        dot.circleRadius = NSExpression(forKeyPath: "r")
        dot.circleColor = NSExpression(forKeyPath: "f")
        dot.circleOpacity = NSExpression(forKeyPath: "fo")
        dot.circleStrokeColor = NSExpression(forKeyPath: "c")
        dot.circleStrokeWidth = NSExpression(forKeyPath: "w")
        put(dot)
        if threeD {
            // Trail and route names along their lines, in the line's colour (the web 3D map's trail-names), from the
            // same zoom; MapLibre leaves out names that would overlap.
            let label = MLNSymbolStyleLayer(identifier: "tf-names", source: lines)
            // lb: the line's own label only (native-map.js), never a tooltip like "Unnamed trail".
            label.predicate = NSPredicate(format: "lb != nil AND lb != ''")
            label.minimumZoomLevel = 12
            label.text = NSExpression(forKeyPath: "lb")
            label.textOpacity = NSExpression(forKeyPath: "o")
            label.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
            label.symbolPlacement = NSExpression(forConstantValue: "line")
            label.textFontSize = NSExpression(format: "mgl_interpolate:withCurveType:parameters:stops:($zoomLevel, 'linear', nil, %@)",
                                              [12: 11.5, 15: 13.5])
            label.textColor = NSExpression(forKeyPath: "c")
            label.textHaloColor = NSExpression(forConstantValue: UIColor.white)
            label.textHaloWidth = NSExpression(forConstantValue: 1.8)
            put(label)
        }
        addDashLayers()
        features.forEach { $0.added(to: style, screen: self) }
    }
    // 3D opens flat where the flat map was, then tilts in (as the web 3D map does), once it shows (open()).
    // Only the tilt changes: the middle of the map, its zoom and its heading stay exactly as on the flat map (alex
    // 2026-11-21: "Why it doesn't stay the same for 2d and 3d?"). A tilted MLNMapCamera, by its height or by its
    // distance, still flew out to the far mountains on the 3D ground (alex's recording 2026-11-21, after #878), so the tilt is stepped
    // frame by frame here and the same middle and zoom are set again at each step (as NativeFlyover sets its zoom).
    // A finger on the map, a Flyover, a search or the Me button stops it where it is; a camera set some other way
    // during those 1.2 s should call endTilt() first.
    private var tiltLink: CADisplayLink?
    private var tiltFrom: (at: CFTimeInterval, pitch: CGFloat, to: CGFloat, length: Double, center: CLLocationCoordinate2D, zoom: Double, heading: CLLocationDirection)?
    func tiltIn() {
        guard threeD, !tilted, !left else { return }
        tilted = true
        pitchTo(TrailMapScreen.tilt)
    }
    // Tips the map to this pitch in place, the same way (the one map's 3D and 2D, applyUnder "tilt"). A full tilt takes
    // 1.2 s, a part of one less.
    // at: a new middle and zoom to tip at (the map goes there first).
    func pitchTo(_ to: CGFloat, at: (CLLocationCoordinate2D, Double)? = nil) {
        guard threeD, !left else { return }
        endTilt(quiet: true)
        if let a = at { map.setCenter(a.0, zoomLevel: a.1, animated: false) }
        let from = map.camera.pitch, length = max(0.35, 1.2 * Double(abs(to - from)) / Double(TrailMapScreen.tilt))
        if abs(to - from) < 0.5 { var c = camera(); c["hand"] = false; onEvent?("moved", c); return }
        // Following you (Record, Compass): the middle is yours, so only the tilt is eased, as before.
        if map.userTrackingMode != .none {
            let now = map.camera
            let cam = MLNMapCamera(lookingAtCenter: now.centerCoordinate, fromDistance: now.viewingDistance, pitch: to, heading: now.heading)
            map.setCamera(cam, withDuration: length, animationTimingFunction: CAMediaTimingFunction(name: .easeInEaseOut))
            return
        }
        tiltFrom = (CACurrentMediaTime(), from, to, length, map.centerCoordinate, map.zoomLevel, map.direction)
        let link = CADisplayLink(target: TiltStep(self), selector: #selector(TiltStep.step))
        if #available(iOS 15.0, *) { link.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60) }
        link.add(to: .main, forMode: .common)
        tiltLink = link
    }
    private var stepping = false
    // Stops the tilt where it is (a Flyover or a search setting the camera itself; a finger on the map).
    // A feature that sets the camera itself as the screen opens (a Flyover): no tilt in at all, now or later.
    func noTiltIn() { tilted = true; endTilt() }
    func endTilt(quiet: Bool = false) {
        guard tiltLink != nil else { return }
        tiltLink?.invalidate(); tiltLink = nil; tiltFrom = nil
        if !left && !quiet { var c = camera(); c["hand"] = false; onEvent?("moved", c) }   // the page's flat map follows once, where the tilt ended
    }
    func mapView(_ mapView: MLNMapView, regionWillChangeWith reason: MLNCameraChangeReason, animated: Bool) {
        let finger = !reason.isDisjoint(with: TrailMapScreen.byFinger)
        // "fingers": a finger starts moving the map. The page stops following the rider right away (Ride mode, alex
        // 2026-12-05: "When I record I still want to be able to look on the map"), so its next fix doesn't pull the map
        // back from under the fingers.
        if finger && !fingerMoving && !left { onEvent?("fingers", [:]) }
        if finger { fingerMoving = true; fingerMovedAt = CACurrentMediaTime() }
        if tiltLink != nil && !stepping && finger { endTilt() }
    }
    // A move by finger, going on or just ended: a tap then is part of moving the map (a short drag also read as a tap,
    // a touch that stops a fling), not a tap on what's there (alex 2026-11-22: "When you navigate on the map often the
    // page pops up").
    private var fingerMoving = false, fingerMovedAt: CFTimeInterval = 0
    private var justMoved: Bool { fingerMoving || CACurrentMediaTime() - fingerMovedAt < 0.3 }
    private static let byFinger: MLNCameraChangeReason = [.gesturePan, .gesturePinch, .gestureRotate, .gestureZoomIn,
                                                          .gestureZoomOut, .gestureOneFingerZoom, .gestureTilt]
    fileprivate func tiltStep() {
        guard let f = tiltFrom, !left else { endTilt(); return }
        let t = min(1, (CACurrentMediaTime() - f.at) / f.length)
        let e = t < 0.5 ? 2 * t * t : 1 - pow(-2 * t + 2, 2) / 2   // ease in and out
        let cam = map.camera
        cam.pitch = f.pitch + (f.to - f.pitch) * CGFloat(e)
        stepping = true
        map.setCamera(cam, animated: false)
        map.setCenter(f.center, zoomLevel: f.zoom, direction: f.heading, animated: false)   // keeps the new tilt
        stepping = false
        if t >= 1 { endTilt() }
    }
    // Low Power Mode: 60 frames a second, as usual, no longer 30 (alex 2026-12-29: "Try it smoother"; the 30 made Skiing
    // 3D look jerky on alex's iPhone). A map that draws nothing at 60 there goes to 30 (halfRate), before the page is told.
    private static var halfRate = false
    private func lowPowerFrames() {
        map.preferredFramesPerSecond = !TrailMapScreen.lowPower ? .default
            : Self.halfRate ? .lowPower : MLNMapViewPreferredFramesPerSecond(rawValue: 60)
    }
    fileprivate func nothingDrawn() {
        guard TrailMapScreen.lowPower, !Self.halfRate else { return }
        Self.halfRate = true
        lowPowerFrames()
        map.triggerRepaint()
    }
    // Back on screen (Control Center, a call, another app): the map draws again at once. alex's iPhone, 2026-12-01 4:25 PM:
    // after Control Center opened to start a screen recording, Skiing's map under the page stayed white (the screen's
    // own paper colour, nothing drawn) until another style was picked. If no frame comes within 3 s, the style is loaded
    // again; if still none 5 s later, the page is told ("notDrawn") and shows its own flat map with a note: never a blank map.
    // One check at a time (memory warnings can come a second apart), and the style loaded again once a visit at most
    // (a reload takes memory too).
    private var redrawing = false, redrawReloaded = false
    // The web view see-through over this map. alex's iPhone, 2026-12-02 11:44 AM (video, Skiing, the app closed and
    // opened again within 2 s): this map said it had drawn in 1 s, the page hid its flat map, and the screen showed plain
    // white (the web view's own white: drawn as if not see-through) until another sport was picked, which opens the map
    // again and sets the web view see-through again. So: set again when the page hides its flat map (force: off and on,
    // so the web view's drawing is told again even when it already says see-through), checked 1 s and 3 s later and when
    // the app comes back on screen; the page is told when it had to be fixed (alex's usage log).
    func seeThrough(force: Bool = false) {
        guard under, !left, let wv = web else { return }
        let solid = { (c: UIColor?) in (c?.cgColor.alpha ?? 0) > 0.01 }
        // The scroll view's colour isn't counted: WebKit may set it itself from the page's colours.
        let wrong = wv.isOpaque || solid(wv.backgroundColor)
        if force || wrong {
            if !wv.isOpaque { wv.isOpaque = true }
            wv.isOpaque = false
            wv.backgroundColor = .clear
            wv.scrollView.backgroundColor = .clear
        }
        if wrong { onEvent?("seeThrough", ["force": force]) }
        if force {
            for t in [1.0, 3.0] { DispatchQueue.main.asyncAfter(deadline: .now() + t) { [weak self] in self?.seeThrough() } }
        }
    }
    // A question of iOS's own over the app ("Allow Trail Finder to use your location?" on a new phone's first open): MapLibre
    // stops drawing until it's answered, and a map that doesn't draw asks for no pictures. The first Skiing map of a real
    // iPhone stood still half loaded until its 15 s limit, 17 s in all (Real iPhone runs, 2026-12-24). A map still opening
    // draws on; once the app really leaves the screen MapLibre stops it as before (didEnterBackground). Setting isHidden,
    // even to what it is, is what starts MapLibre's drawing again. Android's draws on by itself (it stops in onStop only).
    @objc private func drawOn() {
        DispatchQueue.main.async { [weak self] in   // after MapLibre's own stop, whichever hears it first
            guard let s = self, !s.left, s.onReady != nil, UIApplication.shared.applicationState != .background else { return }
            s.map.isHidden = s.map.isHidden
            s.map.triggerRepaint()
        }
    }
    @objc private func backOnScreen() {
        DispatchQueue.main.async { [weak self] in
            guard let s = self, s.isViewLoaded, !s.left else { return }
            s.seeThrough()
            guard !s.redrawing else { return }
            s.redrawing = true
            let drawn = s.framesDrawn
            s.map.triggerRepaint()   // one new frame, even when nothing moves
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak s] in
                guard let s = s else { return }
                guard !s.left, s.framesDrawn == drawn, s.onScreen, !s.redrawReloaded else { s.redrawing = false; return }
                s.redrawReloaded = true
                s.nothingDrawn()
                s.showStyle()
                let again = s.framesDrawn
                DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak s] in
                    guard let s = s else { return }
                    s.redrawing = false
                    guard !s.left, s.framesDrawn == again, s.onScreen else { return }
                    s.onEvent?("notDrawn", ["lowPower": TrailMapScreen.lowPower])
                }
            }
        }
    }
    // iOS warned that memory is short. alex's iPhone, 2026-12-01 5:44 PM (LTE, Skiing at Whistler): the map drew, then went
    // black ~2 s later and stayed black until another sport was picked. MapLibre lets go of its pictures on a memory
    // warning, and a map that isn't moving isn't drawn again by itself. So: the page is told (alex's usage log), and the
    // map is drawn again as when the app comes back on screen (style loaded again if no frame comes, then notDrawn).
    @objc private func memoryLow() {
        DispatchQueue.main.async { [weak self] in
            guard let s = self, s.isViewLoaded, !s.left else { return }
            s.onEvent?("memoryLow", ["free": AppHealth.freeMB(), "graphics": s.picturesMB, "metal": s.metalMB, "app": Self.footprintMB(), "zoom": s.map.zoomLevel])
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak s] in s?.backOnScreen() }
        }
    }
    fileprivate var onScreen: Bool { UIApplication.shared.applicationState == .active && view.window != nil }
    @objc private func powerChanged() { DispatchQueue.main.async { [weak self] in Self.halfRate = false; if let s = self, s.isViewLoaded, !s.left { s.lowPowerFrames() } } }
    // MapLibre's own count of what this map holds, from its newest frame.
    private var lastStats: MLNRenderingStats?
    // The graphics memory of the map's pictures, heights and drawing surfaces, in MB: in alex's usage log with a memory
    // warning, and read by the close zoom test (the simulator leaves it out of the app's own footprint).
    private var picturesMB: Int { Int(UInt32(bitPattern: Int32(truncatingIfNeeded: lastStats?.memTextures ?? 0))) / 1_048_576 }
    // Everything the graphics card holds for this app in MB (Metal's own count: also depth surfaces and buffers, which
    // MapLibre's picture count leaves out), and all the memory iOS counts against the app. alex's iPhone, 2026-12-22 8:54 AM:
    // 60 low memory warnings in 10 s in Skiing 3D with only 83-347 MB of map pictures, so most of it was somewhere else.
    // (the system's one device, the map's too: asking the map for it makes it take its next picture to draw on)
    private static let device = MTLCreateSystemDefaultDevice()
    private var metalMB: Int { (Self.device?.currentAllocatedSize ?? 0) / 1_048_576 }
    private static func footprintMB() -> Int {
        var info = task_vm_info_data_t()
        var n = mach_msg_type_number_t(MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<natural_t>.size)
        let ok = withUnsafeMutablePointer(to: &info) { p in
            p.withMemoryRebound(to: integer_t.self, capacity: Int(n)) { task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &n) }
        }
        return ok == KERN_SUCCESS ? Int(info.phys_footprint / 1_048_576) : 0
    }
    #if DEBUG
    // For the tests (scripts/side-by-side/close-zoom.mjs, ios-test/), never in a tester's build: answers with the event "mapStats".
    private func sendStats() {
        guard let st = lastStats else { return }
        send("mapStats", ["zoom": map.zoomLevel, "pitch": Double(map.camera.pitch), "texMB": picturesMB,
                          "tex": Int(st.numActiveTextures), "texMade": Int(st.numCreatedTextures),
                          "metalMB": metalMB, "appMB": Self.footprintMB(), "bufMB": Int(st.memBuffers) / 1_048_576, "bufs": Int(st.numBuffers),
                          "totalBufs": Int(st.totalBuffers), "draws": Int(st.numDrawCalls), "encMs": st.encodingTime * 1000, "frames": framesDrawn,
                          "gpu": GpuCount.now()])
    }
    #endif
    func mapViewDidFinishRenderingFrame(_ mapView: MLNMapView, fullyRendered: Bool, renderingStats: MLNRenderingStats) {
        lastStats = renderingStats
        if TrailMapScreen.testNoDraw { return }
        framesDrawn += 1
        if openTiming || switchWaiting { timedFrame(fullyRendered) }
    }
    // The map's own photos (the base styles' picture sources): each one's last news, by "source/z/x/y" (true: its picture
    // came, false: its download failed), since the style last loaded. alex's iPhone on LTE, 2026-12-01 4:24 and 4:36 PM:
    // Skiing opened on a white map (the Winter style's pale background) although it said it had drawn in 1.6 s. MapLibre
    // counts a picture whose download failed as done, so "fully drawn" came with no photo on screen and the page hid its
    // own flat map. Now, while the open waits for its first drawing, a map fully drawn with photos failed and none come
    // loads its style again (asking for them again) after 2 s, twice at most; meanwhile the page keeps its flat map (up
    // to its 15 s, then it stays on it).
    private static let photoSources: Set<String> = ["esri", "wide", "widejp", "winter", "sharp", "sharpjp", "sat", "osm", "topo", "sumhi", "back"]
    private var photos: [String: Bool] = [:]
    private var photoRetries = 0, photoRetrying = false
    @objc(mapView:tileDidTriggerAction:x:y:z:wrap:overscaledZ:sourceID:)
    func mapView(_ mapView: MLNMapView, tileDidTriggerAction operation: MLNTileOperation, x: Int, y: Int, z: Int, wrap: Int, overscaledZ: Int, sourceID: String) {
        timing.tile(operation)
        if Self.photoSources.contains(sourceID) || sourceID == "names" || sourceID == "far" {
            if Thread.isMainThread { count(sourceID, z, x, y, operation) } else { DispatchQueue.main.async { [weak self] in self?.count(sourceID, z, x, y, operation) } }
        }
        // The saved map's own squares (NativeOffline), close enough to be the area's: ground too, with no signal (flatIn).
        if operation == .endParse, z >= 8, sourceID.hasPrefix("tf-off-ofm-") {
            if Thread.isMainThread { count("saved", z, x, y, operation) } else { DispatchQueue.main.async { [weak self] in self?.count("saved", z, x, y, operation) } }
        }
        if operation == .endParse, let n = Self.groundParts[sourceID] {
            if Thread.isMainThread { addGround(sourceID, n) } else { DispatchQueue.main.async { [weak self] in self?.addGround(sourceID, n) } }
        }
        let came: Bool
        switch operation {
        case .error: came = false
        case .loadFromNetwork, .loadFromCache, .endParse: came = true
        default: return
        }
        guard Self.photoSources.contains(sourceID) else { return }
        // The close-up photos' big squares far away are answered see-through on the phone (WinterTiles.swift): no photo came.
        if overscaledZ < 11 && (sourceID.hasPrefix("sharp") || sourceID == "back") { return }
        let k = "\(sourceID)/\(overscaledZ)/\(x)/\(y)/\(wrap)"
        if Thread.isMainThread { photos[k] = came; return }   // the last news wins (a cache miss, then its download failing)
        DispatchQueue.main.async { [weak self] in self?.photos[k] = came }
    }
    // Enough ground in to show 3D (open(), above): one far-out picture, which covers the view, or four of the closer ones.
    // Only pictures with no see-through parts count; the drawn Map and Topo ("names") only when they are the style.
    private static let groundParts = ["far": 4, "names": 4, "wide": 1, "widejp": 1, "esri": 1, "sat": 1, "osm": 1, "topo": 1]
    private var ground = 0
    private func addGround(_ source: String, _ n: Int) {
        if source == "names" && (base == "winter" || base == "sat") { return }
        ground += n
    }
    // The one map seen from above (open(), above) shows once pictures with no see-through parts cover the whole screen, and
    // at least a share (flatIn) of all the pictures asked for has come or failed. In Winter the green summer photo ("esri", "far")
    // doesn't cover: only the far-view winter photo does, or, where there is none (past our borders), the summer photo once nearly
    // every winter photo asked for has come (one see-through for "none here" counts, a failed one doesn't).
    private var askedAt: CFTimeInterval = 0, cameAt: CFTimeInterval = 0   // when the first of them was asked for, and the last one came
    private var asked: Set<String> = [], arrived: Set<String> = [], failed: Set<String> = []   // "source/z/x/y"
    private func count(_ source: String, _ z: Int, _ x: Int, _ y: Int, _ op: MLNTileOperation) {
        if onReady == nil { return }   // shown already
        let k = "\(source)/\(z)/\(x)/\(y)"
        switch op {
        case .requestedFromCache, .requestedFromNetwork: if asked.isEmpty { askedAt = CACurrentMediaTime() }; asked.insert(k)
        case .endParse: arrived.insert(k); failed.remove(k); cameAt = CACurrentMediaTime()
        case .error: failed.insert(k)
        case .cancelled: if !arrived.contains(k) { asked.remove(k); failed.remove(k) }
        default: break
        }
    }
    private func countAgain() { ground = 0; asked = []; arrived = []; failed = [] }
    private func covered(by sources: [String]) -> Bool {
        let b = map.bounds
        guard b.width > 0, b.height > 0 else { return false }
        for i in 0..<5 {
            for j in 0..<7 {
                let p = CGPoint(x: b.minX + b.width * (CGFloat(i) + 0.05) / 4.1, y: b.minY + b.height * (CGFloat(j) + 0.05) / 6.1)
                if !came(at: p, sources) { return false }
            }
        }
        return true
    }
    // Has a picture of one of these sources come at this point of the screen, at any zoom?
    private func came(at p: CGPoint, _ sources: [String], photo: Bool = false) -> Bool {   // photo: a real one, not see-through for "none here"
        let c = map.convert(p, toCoordinateFrom: map)
        let u = (c.longitude + 180) / 360, s = sin(c.latitude * .pi / 180), v = 0.5 - log((1 + s) / (1 - s)) / (4 * .pi)
        return (0...22).contains { z in
            let n = Double(1 << z), x = Int(floor((u - floor(u)) * n)), y = Int(floor(v * n))
            return sources.contains { arrived.contains("\($0)/\(z)/\(x)/\(y)") && (!photo || WinterTiles.shared.has($0, z, x, y)) }
        }
    }
    func flatIn() -> Bool {
        guard framesDrawn > 0, styleReady, !(waitWinter && base == "winter"), !noPhoto, !(asked.isEmpty && arrived.isEmpty) else { return false }
        // No signal: only what the phone has saved comes, and MapLibre keeps every other picture waiting for a signal, with no
        // "failed" news. So "the whole screen" or "fully drawn" never came, and the page gave up after 15 s (the "Tough conditions"
        // check, 2026-12-28, on Android: 40 saved pictures in, four tries, never shown). Shown once the saved ones are in: a photo
        // or the saved map at the middle of the screen, and no new one for 0.4 s.
        if (NetworkKind.now()["online"] as? Bool) == false {
            let saved: [String] = base == "winter" ? ["wide", "widejp", "winter", "saved"] : base == "sat" ? ["back", "saved"] : ["names", base, "saved"]
            return !arrived.isEmpty && CACurrentMediaTime() - cameAt >= 0.4 && came(at: CGPoint(x: map.bounds.midX, y: map.bounds.midY), saved, photo: true)
        }
        // When the photos first cover the screen, for the "Native times" line: the next slow opening then says what it waited for.
        let photo = base == "winter" || base == "sat"
        if photo && !timing.has("far") && covered(by: ["far", base == "sat" ? "sat" : "esri"]) { timing.mark("far") }
        if base == "winter" && !timing.has("wide") && covered(by: ["wide", "widejp"]) { timing.mark("wide") }
        // Of the pictures asked for: nearly all, or from 0.6 s on half; for the photo styles then only the whole screen covered
        // counts (alex 2026-12-28 10:36 PM, Low Power Mode: first picture at 0.28 s, 53 of 53 from the phone, shown at 2.5 to 3.1 s).
        let share = CACurrentMediaTime() - askedAt < 0.6 ? 0.9 : photo ? 0 : 0.5
        let done = asked.filter { arrived.contains($0) || failed.contains($0) }.count
        if Double(done) < share * Double(asked.count) { return false }
        if base == "sat" { return covered(by: ["far", "sat"]) }
        // The drawn Map and Topo; or their pictures, when those are asked for (nothing much shows under them).
        if base != "winter" { return covered(by: asked.contains { $0.hasPrefix(base + "/") } ? [base] : ["names"]) }
        // The summer photo is needed too: past the border a far-view square with no photo comes see-through.
        guard covered(by: ["far", "esri"]) else { return false }
        if covered(by: ["wide", "widejp"]) { return true }
        if Double(done) < 0.5 * Double(asked.count) { return false }   // no far-view winter photo here (yet): never green summer ground first
        let snow = asked.filter { $0.hasPrefix("winter/") || $0.hasPrefix("sharp") }
        if asked.contains(where: { $0.hasPrefix("wide") && !arrived.contains($0) && !failed.contains($0) }) { return false }   // one still to come
        return Double(snow.intersection(arrived).count) >= 0.95 * Double(snow.count)
    }
    var groundIn: Bool { ground >= 4 && framesDrawn > 0 && styleReady && !(waitWinter && base == "winter") }   // (not Satellite standing in for Winter)
    // Failed ones and none come: a blank map, whatever MapLibre says.
    private var noPhoto: Bool { photos.values.contains(false) && !photos.values.contains(true) }
    func mapViewDidFinishRenderingMap(_ mapView: MLNMapView, fullyRendered: Bool) {
        guard fullyRendered, styleReady, !(waitWinter && base == "winter"), onReady != nil else { return }
        // One turn of the main queue first: the tile news sent from another thread is in by then.
        DispatchQueue.main.async { [weak self] in
            guard let s = self, !s.left, s.styleReady, let ready = s.onReady else { return }
            if s.noPhoto && s.photoRetries < 2 {
                if s.photoRetrying { return }
                s.photoRetries += 1
                s.photoRetrying = true
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak s] in
                    guard let s = s else { return }
                    s.photoRetrying = false
                    if !s.left && s.onReady != nil && s.noPhoto && s.styleReady { s.showStyle() }
                }
                return
            }
            // Still none after two tries: not called drawn (the page keeps its flat map, as when nothing drew in 15 s).
            if s.noPhoto { return }
            s.onReady = nil
            ready()
        }
    }

    // A frame: the open's first frame and its first with everything in (fully rendered, on its loaded style), or a sport
    // switch's, once its trails are on the map (and its new style, when one was loading).
    private func timedFrame(_ fully: Bool) {
        if openTiming {
            timing.mark("frame")
            if fully && styleReady && !(waitWinter && base == "winter") { timing.mark("full"); openTiming = false }
            return
        }
        guard switchWaiting, timing.has("trails"), !switchStyle || timing.has("style") else { return }
        timing.mark("frame")
        guard fully && styleReady else { return }
        timing.mark("full")
        switchWaiting = false
        timing.stop()
        var r = timing.snapshot()
        r["n"] = switchId
        send("drawnTimes", r)
    }
    // The open has answered: its times were read (open()), nothing more to time until a sport switch.
    func openAnswered() { if openTiming { openTiming = false; timing.stop() } }
    // A sport switch: the page sends "timing" once it has sent the new sport's style and first trails (native-map.js
    // switchMark). "drawnTimes" comes with the first frame with all of them in, or after 10 s with what came by then (late).
    private func timeSwitch(_ id: Int) {
        switchId = id
        switchRound += 1
        let round = switchRound
        openTiming = false
        timing.start("switch")
        switchWaiting = true
        switchStyle = !styleReady || styleAsking
        if appliedRound == parseRound { timing.mark("trails") }   // nothing still being read: the trails sent are in
        if isViewLoaded { map.triggerRepaint() }   // a frame, even when nothing changed
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in
            guard let s = self, !s.left, s.switchWaiting, s.switchRound == round else { return }
            s.switchWaiting = false
            s.timing.stop()
            var r = s.timing.snapshot()
            r["late"] = true
            r["n"] = s.switchId
            s.send("drawnTimes", r)
        }
    }

    private func lineLayer(id: String, source: MLNSource, dash: String) -> MLNLineStyleLayer {
        let l = MLNLineStyleLayer(identifier: id, source: source)
        l.predicate = NSPredicate(format: "d == %@", dash)
        l.lineColor = NSExpression(forKeyPath: "c")
        l.lineWidth = NSExpression(forKeyPath: "w")
        l.lineOpacity = NSExpression(forKeyPath: "o")
        l.lineCap = NSExpression(forConstantValue: "round")
        l.lineJoin = NSExpression(forConstantValue: "round")
        if !dash.isEmpty {
            let parts = dash.split(separator: ",").compactMap { Double($0) }.map { NSNumber(value: $0) }
            if parts.count >= 2 { l.lineDashPattern = NSExpression(forConstantValue: parts) }
        }
        return l
    }

    // One layer per dash pattern (MapLibre can't take the pattern from each line), under the dots.
    // In 3D, dotted lines ("0,x": approach and uphill routes, unofficial trails) are drawn as the web 3D map draws them
    // (map3d.js DOT_GROW, DOT_BAND): dots 1.3 times wider, on a dark see-through band that keeps them reading as one line
    // against the photos (thin dots all but vanished on the Winter photos). The band isn't tappable: the dots are.
    private static let dotGrow = 1.3, dotBand = 2.5
    private func addDashLayers() {
        guard let style = readyStyle, let src = style.source(withIdentifier: "tf-lines"), let dots = style.layer(withIdentifier: "tf-dots") else { return }
        for d in dashKeys where !d.isEmpty {
            let id = "tf-dash:" + d
            if dashLayers.contains(id) { continue }
            dashLayers.append(id)
            let l = lineLayer(id: id, source: src, dash: d)
            if threeD && d.hasPrefix("0,") {
                let band = MLNLineStyleLayer(identifier: "tf-band:" + d, source: src)
                band.predicate = l.predicate
                band.lineColor = NSExpression(forConstantValue: UIColor(red: 0.08, green: 0.13, blue: 0.10, alpha: 1))   // #14201a
                band.lineWidth = NSExpression(format: "w * %f + %f", TrailMapScreen.dotGrow, TrailMapScreen.dotBand)
                band.lineOpacity = NSExpression(format: "o * 0.55")
                band.lineCap = NSExpression(forConstantValue: "round")
                band.lineJoin = NSExpression(forConstantValue: "round")
                style.insertLayer(band, below: dots)
                l.lineWidth = NSExpression(format: "w * %f", TrailMapScreen.dotGrow)
            }
            style.insertLayer(l, below: dots)
        }
        if focusFade { applyFocus() }
    }
    // A trail's card open on the page: the lines it marks (fz: 1) at 0.6 of their opacity, their fills and names too, as
    // the flat map fades its trail panes (NativeFocus.swift). Off: as sent.
    private var focusFade = false
    private func faded(_ base: Any) -> NSExpression {
        NSExpression(mglJSONObject: focusFade ? ["*", base, ["case", ["==", ["get", "fz"], 1], 0.6, 1]] : base)
    }
    private func applyFocus() {
        guard let style = readyStyle else { return }
        (style.layer(withIdentifier: "tf-fill") as? MLNFillStyleLayer)?.fillOpacity = faded(["get", "fa"])
        (style.layer(withIdentifier: "tf-names") as? MLNSymbolStyleLayer)?.textOpacity = faded(["get", "o"])
        for id in ["tf-line"] + dashLayers { (style.layer(withIdentifier: id) as? MLNLineStyleLayer)?.lineOpacity = faded(["get", "o"]) }
        for id in dashLayers where id.hasPrefix("tf-dash:") {
            (style.layer(withIdentifier: "tf-band:" + id.dropFirst(8)) as? MLNLineStyleLayer)?.lineOpacity = faded(["*", ["get", "o"], 0.55])
        }
    }

    // ---------- the native 3D features (NativeLayers.swift) ----------
    func setLayer(_ key: String, _ data: String) {
        if key == "base" { setBase(data); return }
        if key == "focus" { let on = data == "1"; if on != focusFade { focusFade = on; applyFocus() }; return }   // NativeFocus.swift
        if key == "timing" { if data.hasPrefix("switch") { timeSwitch(Int(data.dropFirst(7)) ?? 0) }; return }   // NativeTiming.swift ("switch:n")
        // The page's drawn Map and Topo came (map-style.js loaded after the screen opened): shown at once if on.
        // ("" : it came with a new open() while this screen showed.)
        if key == "drawn" { if data.isEmpty || TrailMapScreen.setDrawn(data), base == "osm" || base == "topo" { styleReady = false; map.styleURL = styleURL(base) }; return }
        if key == "layers" { layersAsked = false; return }   // the page opens its Layers over this screen (layersTapped)
        if key == "under" { applyUnder(data); return }
        #if DEBUG
        if key == "mapStats" { if isViewLoaded { sendStats() }; return }
        // iOS's own low memory warning, as the simulator's menu sends it (posted from outside with notifyutil, it never
        // reached the app: 2026-12-22): UIKit tells the app and MapLibre.
        if key == "testMemoryLow" {
            let warn = NSSelectorFromString("_performMemoryWarning"), app = UIApplication.shared
            if app.responds(to: warn) { app.perform(warn) }
            return
        }
        #endif
        guard let f = features.first(where: { $0.key == key }) else { return }
        f.setData(data, style: isViewLoaded && styleReady ? map.style : nil)
    }
    // The lowest trail layer: a feature drawn under the trails inserts its layers below this one. The filled areas
    // (tf-fill) count: they stay over ground pictures and radar, as the flat map's areas do.
    func trailsBottomLayer() -> MLNStyleLayer? { styleReady ? (map.style?.layer(withIdentifier: "tf-fill") ?? map.style?.layer(withIdentifier: "tf-line")) : nil }
    // The style a feature may change now: the one showing, once it has loaded (nil while a new one loads).
    var readyStyle: MLNStyle? { isViewLoaded && styleReady ? map.style : nil }
    var mapLibreView: MLNMapView { map }
    // Where a feature's own labels and buttons go: the map's part of the screen, inside the safe area (it shrinks while a
    // tool's bar from the page is open, setToolInsets).
    var mapArea: UILayoutGuide { area }
    // A feature's own card: the same card as a trail's (name, colour, and a second line saying what it is), with Details
    // coming back to the page: "closed" then carries feature: key and open: the feature's own number, and the feature's
    // page side opens it there (window.tfNative.addLayer's onDetails).
    // details: false for a feature with nothing more to open (the card has no Details then).
    func showFeatureCard(name: String, sub: String? = nil, colour: String?, open: Int, at: CLLocationCoordinate2D, key: String? = nil, details: Bool = true) {
        cardDetails?.isHidden = !details
        picked = open
        pickedAt = at
        pickedFeature = key
        cardName.text = name
        cardSub.text = sub
        cardSub.isHidden = (sub ?? "").isEmpty
        cardSwatch.backgroundColor = TrailMapScreen.color(colour) ?? .gray
        card.isHidden = false
        // Under the page, a tapped webcam, pin or stop opens its page right away, with no small card first (alex
        // 2026-11-22: "We dont need to have that step... Just open the page"). One with no details keeps its card.
        if under && details { leave(details: true) }
    }
    // A feature's own button, top right across from Back (3D only; the weather captions sit under Back); added once, kept across style changes.
    func addToolButton(_ title: String, handler: @escaping () -> Void) {
        let b = pill(title, #selector(noop))
        b.removeTarget(self, action: #selector(noop), for: .touchUpInside)
        b.addAction(UIAction { _ in handler() }, for: .touchUpInside)
        toolStack.addArrangedSubview(b)
    }
    @objc private func noop() {}
    // Events from a feature to the page (its native-xxx.js listens with TrailMap.addListener).
    func send(_ name: String, _ data: [String: Any]) { if !left { onEvent?(name, data) } }
    // The camera flies to a box (a searched place), as the web 3D map looks at a search: a little less tilted.
    func fly(to sw: CLLocationCoordinate2D, _ ne: CLLocationCoordinate2D) {
        let bounds = MLNCoordinateBounds(sw: sw, ne: ne)
        let pad = UIEdgeInsets(top: 90, left: 30, bottom: 110, right: 30)
        let cam = map.cameraThatFitsCoordinateBounds(bounds, edgePadding: pad)
        if threeD { cam.pitch = 55 }
        endTilt()
        map.userTrackingMode = .none
        map.fly(to: cam, withDuration: 1.6, completionHandler: nil)
    }

    // ---------- the trails ----------
    // The text is read off the main thread (a region's trails can be a few MB), then shown: the whole of it (older pages)
    // or only what changed, on top of the trails this screen has (NativeTrailDiff.swift). One at a time, in the order
    // sent; only the newest is shown.
    private let trailStore = NativeTrailDiff.Store()
    func setTrails(_ t: NativeTrailDiff.Sent) {
        parseRound += 1
        let round = parseRound, store = trailStore, dashes = t.dashes
        store.queue.async {
            let (l, d) = t.diff ? store.apply(t) : store.whole(t)
            DispatchQueue.main.async {
                guard round == self.parseRound else { return }
                self.lineShape = l
                self.dotShape = d
                self.appliedRound = round
                if self.switchWaiting { self.timing.mark("trails") }
                self.dashKeys = dashes.split(separator: "|").map(String.init)
                guard let style = self.readyStyle else { return }
                (style.source(withIdentifier: "tf-lines") as? MLNShapeSource)?.shape = l
                (style.source(withIdentifier: "tf-dots") as? MLNShapeSource)?.shape = d
                self.addDashLayers()
            }
        }
    }

    // By finger only: a ride being followed or a Flyover moves all the time, and the page lays its pins out once it stops.
    func mapViewRegionIsChanging(_ mapView: MLNMapView) { if !left && fingerMoving { for f in features { f.moving(screen: self) } } }
    // hand: the move was made with the fingers (the page stops following the rider then, alex 2026-12-05).
    func mapView(_ mapView: MLNMapView, regionDidChangeAnimated animated: Bool) {
        let hand = fingerMoving
        if fingerMoving { fingerMoving = false; fingerMovedAt = CACurrentMediaTime() }
        if !left && tiltLink == nil { var c = camera(); c["hand"] = hand; onEvent?("moved", c) }   // mid-tilt: once at its end (endTilt)
        if hand && !left { for f in features { f.rested(screen: self) } }
    }

    // A tap on a trail or a dot shows its card; a tap anywhere else closes it. Dots win: they sit on the trails.
    func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }
    @objc private func tapped(_ g: UITapGestureRecognizer) {
        guard g.state == .ended, !justMoved else { return }
        let p = g.location(in: map)
        let box = CGRect(x: p.x - 22, y: p.y - 22, width: 44, height: 44)
        pickedAt = map.convert(p, toCoordinateFrom: map)
        for f in features { f.tapBegan(screen: self) }
        // A tool that's on (planning, measuring, the compass's target) takes the tap first, with the trail under it.
        if features.contains(where: { $0.wantsTaps }) {
            let trails = Set(["tf-line"] + dashLayers)
            let trail = map.visibleFeatures(in: box, styleLayerIdentifiers: trails).compactMap { ($0.attribute(forKey: "i") as? NSNumber)?.intValue }.first ?? -1
            for f in features where f.wantsTaps { if f.mapTapped(pickedAt, trail: trail, screen: self) { return } }
        }
        // A feature's own layers first (icons sit over the trails).
        for f in features where !f.tapLayers.isEmpty {
            if let hit = map.visibleFeatures(in: box, styleLayerIdentifiers: Set(f.tapLayers)).first, f.tapped(hit, screen: self) { return }
        }
        let layers = Set(["tf-line", "tf-dots", "tf-air"] + dashLayers)   // tf-air: lifts in the air (NativeAirLifts.swift)
        let named = { (f: MLNFeature) -> Bool in f.attribute(forKey: "i") != nil || !((f.attribute(forKey: "n") as? String) ?? "").isEmpty }
        let found = map.visibleFeatures(in: box, styleLayerIdentifiers: layers).filter(named)
        // Beside every trail and dot: a feature's own card for that spot (a slope's avalanche card, NativeAvalanche).
        if found.isEmpty { for f in features where f.emptyTap(pickedAt, screen: self) { showCard(nil); return } }
        if under {
            // The page's own card, as a tap on its flat map there (or none: the page closes what it had open).
            showCard(nil)
            let f = found.first { $0 is MLNPointFeature } ?? found.first { $0.attribute(forKey: "i") != nil } ?? found.first
            let at = g.location(in: view)   // where on the screen (the page's CSS pixels): a popup of the page's opens there
            send("tap", ["open": (f?.attribute(forKey: "i") as? NSNumber)?.intValue ?? -1, "tapLat": pickedAt.latitude, "tapLon": pickedAt.longitude, "x": at.x, "y": at.y])
            return
        }
        showCard(found.first { $0 is MLNPointFeature } ?? found.first { $0.attribute(forKey: "i") != nil } ?? found.first)
    }
    private func showCard(_ f: MLNFeature?) {
        pickedFeature = nil
        cardSub.isHidden = true
        cardDetails?.isHidden = false
        guard let f = f else {
            picked = -1
            card.isHidden = true
            return
        }
        picked = (f.attribute(forKey: "i") as? NSNumber)?.intValue ?? -1
        let name = TrailMapScreen.noEmoji((f.attribute(forKey: "n") as? String) ?? "")
        cardName.text = name.isEmpty ? tr("Unnamed trail") : name
        let colour = (f is MLNPointFeature ? f.attribute(forKey: "f") : f.attribute(forKey: "c")) as? String
        cardSwatch.backgroundColor = TrailMapScreen.color(colour) ?? .gray
        card.isHidden = false
    }
    // "#rgb", "#rrggbb" (the colours the page uses); anything else shows grey.
    private static func color(_ s: String?) -> UIColor? {
        guard var h = s?.trimmingCharacters(in: .whitespaces), h.hasPrefix("#") else { return nil }
        h.removeFirst()
        if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return nil }
        return UIColor(red: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }
}

// The tilt's frame-by-frame step (TrailMapScreen.tiltIn). A display link holds its target strongly: this small
// object holds the screen weakly, so a screen that closes mid-tilt is let go.
private final class TiltStep: NSObject {
    private weak var screen: TrailMapScreen?
    init(_ s: TrailMapScreen) { screen = s }
    @objc func step(_ link: CADisplayLink) {
        guard let s = screen else { link.invalidate(); return }
        s.tiltStep()
    }
}
