import Foundation
import MapLibre

// Lifts drawn hanging in the air (alex 2026-12-13: Peak 2 Peak only, for now, to try it), as the web 3D map draws them
// (map3d.js, lifts.js air3d). The page (native-air-lifts.js) sends "airlifts": GeoJSON blocks, each standing on the
// ground under it, with "b" and "h" its bottom and top in metres above that ground and "c" its colour: the cable in
// short pieces at its height, the towers from the ground up to it, the cabins under it. Drawn as raised blocks
// (fill-extrusion), over the trails; the lift's own line on the ground (the page's trails) stays under it, so nothing
// goes missing where blocks can't be raised. An empty set takes them off. Nothing is drawn until the page sends some.
final class NativeAirLifts: NativeLayer {
    let key = "airlifts"
    private weak var screen: TrailMapScreen?
    private var shape: MLNShape?
    private var round = 0

    func added(to style: MLNStyle, screen: TrailMapScreen) {
        self.screen = screen
        add(style)
    }
    func setData(_ json: String, style: MLNStyle?) {
        round += 1
        let r = round
        DispatchQueue.global(qos: .userInitiated).async {
            let s = FishStyle.shape(json)
            DispatchQueue.main.async {
                guard r == self.round else { return }
                self.shape = s
                guard let style = self.screen?.readyStyle else { return }
                if let src = style.source(withIdentifier: "tf-air") as? MLNShapeSource { src.shape = s ?? MLNShapeCollectionFeature(shapes: []) } else { self.add(style) }
            }
        }
    }
    private func add(_ style: MLNStyle) {
        guard shape != nil, style.source(withIdentifier: "tf-air") == nil else { return }
        let src = MLNShapeSource(identifier: "tf-air", shape: shape, options: nil)
        style.addSource(src)
        let l = MLNFillExtrusionStyleLayer(identifier: "tf-air", source: src)
        l.fillExtrusionColor = FishStyle.json(["to-color", ["get", "c"]])
        l.fillExtrusionBase = FishStyle.json(["get", "b"])
        l.fillExtrusionHeight = FishStyle.json(["get", "h"])
        l.fillExtrusionOpacity = NSExpression(forConstantValue: 1)
        l.minimumZoomLevel = 10
        // Under the dots and pins (they stay easy to see and tap); the trail-tap code looks here too (TrailMapPlugin.swift),
        // so a tap on the cable, a tower or a cabin opens the lift's card ("i", "n" as its line on the ground).
        if let d = style.layer(withIdentifier: "tf-dots") { style.insertLayer(l, below: d) } else { style.addLayer(l) }
    }
}
