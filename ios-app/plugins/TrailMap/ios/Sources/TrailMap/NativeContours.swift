import Foundation
import MapLibre
import UIKit

// Elevation lines on the Topo map, and the little trees over the woods on Map (alex 2026-12-04: the website's Topo had
// elevation lines the phones' didn't). Both are part of the Map and Topo styles the page hands over (map-style.js):
//   - the lines: the page works them out for this map's view from Mapterhorn's heights, at the website's steps, and sends
//     them as GeoJSON under "contours" (native-contours.js), only while Topo shows (an empty set otherwise). Each line has
//     "ele" (metres) and "level" (1: the darker, labelled ones), drawn as on the website;
//   - the trees: a pattern the page sends with the styles ("images" in NativeBaseStyles.setDrawn), put in every style.
final class NativeContours: NativeLayer {
    let key = "contours"
    private weak var screen: TrailMapScreen?
    private var shape: MLNShape?
    private var round = 0

    func added(to style: MLNStyle, screen: TrailMapScreen) {
        self.screen = screen
        for (name, img) in TrailMapScreen.drawnImages where style.image(forName: name) == nil { style.setImage(img, forName: name) }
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
                if let src = style.source(withIdentifier: "tf-ct") as? MLNShapeSource { src.shape = s } else { self.add(style) }
            }
        }
    }
    private func add(_ style: MLNStyle) {
        guard shape != nil, style.source(withIdentifier: "tf-ct") == nil else { return }
        let src = MLNShapeSource(identifier: "tf-ct", shape: shape, options: nil)
        style.addSource(src)
        let major: [Any] = ["==", ["get", "level"], 1]
        let l = MLNLineStyleLayer(identifier: "tf-ct-line", source: src)
        l.lineColor = FishStyle.colour("#b88a5c")
        l.lineOpacity = FishStyle.json(["case", major, 0.95, 0.6])
        l.lineWidth = FishStyle.json(["case", major, 1.2, 0.6])
        l.minimumZoomLevel = 11
        // Over the land and woods, under the roads and names (the style's "path" is its first road).
        if let b = style.layer(withIdentifier: "path") ?? style.layer(withIdentifier: "river") { style.insertLayer(l, below: b) }
        else if let b = screen?.trailsBottomLayer() { style.insertLayer(l, below: b) } else { style.addLayer(l) }
        let t = MLNSymbolStyleLayer(identifier: "tf-ct-label", source: src)
        t.predicate = NSPredicate(mglJSONObject: major)
        t.textFontNames = NSExpression(forConstantValue: ["Noto Sans Regular"])
        t.symbolPlacement = NSExpression(forConstantValue: "line")
        t.text = FishStyle.json(["concat", ["to-string", ["get", "ele"]], " m"])
        t.textFontSize = NSExpression(forConstantValue: 10)
        t.textColor = FishStyle.colour("#8a6236")
        t.textHaloColor = NSExpression(forConstantValue: UIColor.white)
        t.textHaloWidth = NSExpression(forConstantValue: 1)
        t.minimumZoomLevel = 12
        if let b = style.layer(withIdentifier: "water-lbl") ?? screen?.trailsBottomLayer() { style.insertLayer(t, below: b) } else { style.addLayer(t) }
    }
}
