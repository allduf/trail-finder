import Foundation
import MapLibre
import UIKit

// The map's tap pins in native 3D (alex 2026-11-20, native 3D parity step 2): webcams, huts, parking, saved spots, the
// searched place, tour starts, trailheads and every other pin the page's flat map shows with a tap behind it. The page
// (native-pins.js) sends them as GeoJSON points: i (the pin's number on the page), n (its name), s (what it is, the
// card's second line), k (which picture: cam, hut, park, saved, search, ski, pin) and c (its colour, "#rrggbb"), r (how
// much it matters: a bigger one keeps its place when pins would overlap, as on the web 3D map).
// A tap shows the usual card (name, what it is) with Details: that goes back to the page and opens the pin's own card
// there, the same one a tap on the flat map opens (the live webcam, the hut's facts...). The searched place's pin (nd: 1)
// has no Details.
// Since 2026-11-22 (alex: "What are those point?", every pin looked the same here) a pin can carry its own picture, drawn
// by the page from its flat map pin (pk: its name, pic: the picture as base64 PNG at 2x, on the first pin with it), and a
// riding area's name (words on the flat map, no pin) comes as t: 1, drawn as words only (lb: the words, tc: colour, ts: size).
// A picture that can't be read here shows the app's own square for that pin instead.
// Since 2026-12-13 pins close together come as the page shows them (pin-spread.js): two side by side, three or more as one
// pin with their count and gb (its pins' box): a tap on it flies in.
// Lifts, trails and the dots under the MTB trailheads were already tappable here (TrailMapPlugin's trail card).
final class NativePins: NativeLayer {
    let key = "pins"
    private static let source = "tf-pins"
    private static let layer = "tf-pins"
    private static let names = "tf-pin-names"
    private var shape: MLNShape?
    private var round = 0
    private var made = Set<String>()       // pictures already on the current style
    private weak var screen: TrailMapScreen?

    var tapLayers: [String] { [NativePins.layer, NativePins.names] }

    func added(to style: MLNStyle, screen: TrailMapScreen) {
        made = []
        crowded = false
        self.screen = screen
        let src = MLNShapeSource(identifier: NativePins.source, shape: shape, options: nil)
        style.addSource(src)
        addPictures(style)
        let l = MLNSymbolStyleLayer(identifier: NativePins.layer, source: src)
        l.predicate = NSPredicate(format: "t == nil OR t != 1")
        l.iconImageName = NSExpression(format: "mgl_coalesce({pk, img})")
        // Pins are never hidden for touching another pin or a name (alex 2026-12-13, two recordings at Brandywine: the
        // club's pin showed only zoomed right in, hidden by the webcam pin's name, which takes room even while it is
        // see-through below zoom 13): the page already keeps pins apart (pin-spread.js), and a name that doesn't fit is
        // the one left out (textOptional).
        l.iconAllowsOverlap = NSExpression(forConstantValue: true)
        l.iconPitchAlignment = NSExpression(forConstantValue: "viewport")
        l.iconRotationAlignment = NSExpression(forConstantValue: "viewport")
        l.symbolSortKey = NSExpression(forKeyPath: "r")       // lower first: the page sends minus the rank
        // The name only from zoom 13, where it shows (a see-through name still took room and pushed other pins out).
        // tl: the words under the pin when not its name; "" when its picture already holds the name (a Japan resort chip,
        // a slackcountry chip): drawn twice from zoom 13 before (Japan report N2, 2026-12-16).
        l.text = NSExpression(format: "mgl_step:from:stops:($zoomLevel, '', %@)", [13: NSExpression(format: "mgl_coalesce({tl, n})")])
        l.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
        l.textFontSize = NSExpression(forConstantValue: 12)
        l.textOptional = NSExpression(forConstantValue: true)  // a name that doesn't fit is left out, the pin stays
        l.textAnchor = NSExpression(forConstantValue: "top")
        l.textOffset = NSExpression(forConstantValue: NSValue(cgVector: CGVector(dx: 0, dy: 1.3)))
        l.textColor = NSExpression(forConstantValue: UIColor(red: 0.08, green: 0.13, blue: 0.10, alpha: 1))
        l.textHaloColor = NSExpression(forConstantValue: UIColor.white)
        l.textHaloWidth = NSExpression(forConstantValue: 1.6)
        l.maximumTextWidth = NSExpression(forConstantValue: 9)
        // Names from zoom 13 (the flat map's 14), like the trail names; pins at every zoom the page shows them.
        l.textOpacity = NSExpression(format: "mgl_step:from:stops:($zoomLevel, 0, %@)", [13: 1])
        style.addLayer(l)   // over the trails and names: pins sit on top, as on the web 3D map
        // Names with no pin (riding areas): words in their own colour and size, as on the flat map.
        let w = MLNSymbolStyleLayer(identifier: NativePins.names, source: src)
        w.predicate = NSPredicate(format: "t == 1")
        w.text = NSExpression(forKeyPath: "lb")
        w.textFontNames = NSExpression(forConstantValue: ["Noto Sans Bold"])
        w.textFontSize = NSExpression(forKeyPath: "ts")
        w.textColor = NSExpression(forKeyPath: "tc")
        w.textHaloColor = NSExpression(forConstantValue: UIColor.white)
        w.textHaloWidth = NSExpression(forConstantValue: 1.8)
        w.textLetterSpacing = NSExpression(forConstantValue: 0.04)
        w.textPitchAlignment = NSExpression(forConstantValue: "viewport")
        w.symbolSortKey = NSExpression(forKeyPath: "r")
        style.addLayer(w)
    }

    func setData(_ json: String, style: MLNStyle?) {
        round += 1
        let r = round
        DispatchQueue.global(qos: .userInitiated).async {
            var s: MLNShape?
            if let d = json.data(using: .utf8) { s = try? MLNShape(data: d, encoding: String.Encoding.utf8.rawValue) }
            DispatchQueue.main.async {
                guard r == self.round else { return }
                self.shape = s
                // The style showing now (a new base map may have come since the data left).
                guard let style = self.screen?.readyStyle else { return }
                self.addPictures(style)
                (style.source(withIdentifier: NativePins.source) as? MLNShapeSource)?.shape = s
                if !self.going { self.settled() }
            }
        }
    }

    // While fingers move the map, the pins stand as they were laid out before: zoomed out, 20 of them piled up around Niseko until
    // the fingers let go (alex 2026-12-23; pins never sit on top of each other). Once the view has changed enough to bring
    // them together, MapLibre leaves out those that would overlap (the one that matters most stays), until the page's new
    // layout is in, or a moment after the map stops when the same one still fits.
    private var laid: (zoom: Double, pitch: Double, turn: Double)?
    private var crowded = false
    private var going = false   // the map is moving: a layout that comes now was made for where it stood before
    private var last = 0.0, armed = false
    func moving(screen: TrailMapScreen) {
        going = true
        last = CACurrentMediaTime()
        arm()
        guard !crowded, let v = view(screen) else { return }
        guard let l = laid else { laid = v; return }
        let turn = abs((v.turn - l.turn + 540).truncatingRemainder(dividingBy: 360) - 180)
        if l.zoom - v.zoom > 0.3 || v.pitch - l.pitch > 8 || (turn > 25 && v.pitch > 20) { overlap(false) }
    }
    func rested(screen: TrailMapScreen) {
        going = false
        last = CACurrentMediaTime()
        arm()
    }
    // 1.5 s with no move: every pin shows again. The page sends its new layout about 1.1 s after the map stops, and nothing
    // when the same one still fits. One timer at a time, however many moves.
    private func arm() {
        guard !armed else { return }
        armed = true
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0.05, 1.5 - (CACurrentMediaTime() - last))) { [weak self] in
            guard let s = self else { return }
            s.armed = false
            if CACurrentMediaTime() - s.last < 1.45 { s.arm() } else { s.going = false; s.settled() }
        }
    }
    private func settled() {
        if let sc = screen { laid = view(sc) }
        if crowded { overlap(true) }
    }
    private func view(_ sc: TrailMapScreen) -> (zoom: Double, pitch: Double, turn: Double)? {
        sc.readyStyle == nil ? nil : sc.pose
    }
    private func overlap(_ on: Bool) {
        crowded = !on
        guard let l = screen?.readyStyle?.layer(withIdentifier: NativePins.layer) as? MLNSymbolStyleLayer else { return }
        l.iconAllowsOverlap = NSExpression(forConstantValue: on)
        // Only pins push pins out, never a name (their own, or a riding area's, placed before them).
        l.textIgnoresPlacement = NSExpression(forConstantValue: !on)
        (screen?.readyStyle?.layer(withIdentifier: NativePins.names) as? MLNSymbolStyleLayer)?.textIgnoresPlacement = NSExpression(forConstantValue: !on)
    }

    func tapped(_ f: MLNFeature, screen: TrailMapScreen) -> Bool {
        guard let i = (f.attribute(forKey: "i") as? NSNumber)?.intValue else { return false }
        // A group's pin (pins close together, the page's pin-spread.js; alex 2026-12-13): the camera flies in to its pins'
        // box (gb: south, west, north, east), where they come apart. Pins on one spot (a box too small to fly into) show
        // the card: its Details opens them in a ring on the page.
        if let gb = f.attribute(forKey: "gb") as? String {
            let v = gb.split(separator: ",").compactMap { Double($0.trimmingCharacters(in: .whitespaces)) }
            if v.count == 4, max(v[2] - v[0], v[3] - v[1]) > 0.0002 {
                screen.fly(to: CLLocationCoordinate2D(latitude: v[0], longitude: v[1]), CLLocationCoordinate2D(latitude: v[2], longitude: v[3]))
                return true
            }
        }
        let name = (f.attribute(forKey: "n") as? String) ?? ""
        screen.showFeatureCard(name: name.isEmpty ? "Pin" : name, sub: f.attribute(forKey: "s") as? String,
                               colour: f.attribute(forKey: "c") as? String, open: i, at: f.coordinate, key: key,
                               details: (f.attribute(forKey: "nd") as? NSNumber)?.intValue != 1)
        return true
    }

    // ---------- the pictures: a rounded square in the pin's colour with a white line icon, as on the page ----------
    // One per kind and colour in use, made once per style ("img" = "tfpin:kind:#rrggbb").
    private func addPictures(_ style: MLNStyle) {
        guard let feats = (shape as? MLNShapeCollectionFeature)?.shapes else { return }
        for f in feats {
            // The pin's own picture from the page.
            if let pk = f.attribute(forKey: "pk") as? String, !made.contains(pk) {
                if let pic = f.attribute(forKey: "pic") as? String, let d = Data(base64Encoded: pic), let im = UIImage(data: d, scale: 2) {
                    made.insert(pk)
                    style.setImage(im, forName: pk)
                } else if style.image(forName: pk) == nil, let img = f.attribute(forKey: "img") as? String {
                    // Not here yet, or unreadable: the app's own square until it comes.
                    let parts = img.split(separator: ":", maxSplits: 2).map(String.init)
                    if parts.count == 3 { style.setImage(NativePins.picture(kind: parts[1], colour: parts[2]), forName: pk) }
                }
            }
            guard let img = f.attribute(forKey: "img") as? String, !made.contains(img) else { continue }
            made.insert(img)
            let parts = img.split(separator: ":", maxSplits: 2).map(String.init)
            guard parts.count == 3 else { continue }
            style.setImage(NativePins.picture(kind: parts[1], colour: parts[2]), forName: img)
        }
    }

    private static let symbols: [String: [String]] = [
        "cam": ["camera"], "hut": ["house"], "saved": ["bookmark"], "search": ["mappin"],
        "ski": ["figure.skiing.downhill", "snowflake"], "pin": ["mappin"]
    ]
    static func picture(kind: String, colour: String) -> UIImage {
        let size: CGFloat = kind == "search" ? 34 : 28
        let fill = color(colour) ?? UIColor(red: 0.11, green: 0.11, blue: 0.12, alpha: 1)
        return UIGraphicsImageRenderer(size: CGSize(width: size + 4, height: size + 4)).image { _ in
            let box = CGRect(x: 2, y: 2, width: size, height: size)
            let path = kind == "search" ? UIBezierPath(ovalIn: box) : UIBezierPath(roundedRect: box, cornerRadius: 8)
            fill.setFill(); path.fill()
            UIColor.white.setStroke(); path.lineWidth = 2; path.stroke()
            if kind == "park" {
                let t = NSAttributedString(string: "P", attributes: [.font: UIFont.systemFont(ofSize: size * 0.55, weight: .heavy), .foregroundColor: UIColor.white])
                let ts = t.size()
                t.draw(at: CGPoint(x: box.midX - ts.width / 2, y: box.midY - ts.height / 2))
                return
            }
            let conf = UIImage.SymbolConfiguration(pointSize: size * 0.5, weight: .semibold)
            let names = symbols[kind] ?? ["mappin"]
            guard let sym = names.lazy.compactMap({ UIImage(systemName: $0, withConfiguration: conf) }).first?
                .withTintColor(.white, renderingMode: .alwaysOriginal) else { return }
            sym.draw(at: CGPoint(x: box.midX - sym.size.width / 2, y: box.midY - sym.size.height / 2))
        }
    }
    private static func color(_ s: String) -> UIColor? {
        var h = s.trimmingCharacters(in: .whitespaces)
        guard h.hasPrefix("#") else { return nil }
        h.removeFirst()
        if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
        guard h.count == 6, let v = UInt32(h, radix: 16) else { return nil }
        return UIColor(red: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255, blue: CGFloat(v & 255) / 255, alpha: 1)
    }
}
