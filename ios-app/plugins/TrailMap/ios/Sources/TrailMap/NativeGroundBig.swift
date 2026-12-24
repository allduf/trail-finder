import Foundation
import MapLibre

// Ground pictures four at a time (2026-12-23, alex 2026-11-30: "i dont want anything to take more than 2sec"): with the
// elevation lines on, a tipped map held some 300 pictures of 256 px, and on a hot iPhone 16 Pro 3D fell from 55 to 45 frames
// a second. From this build on a layer can come in squares of 512 px (its "size" in "ground"): the same four pictures side
// by side, so the same look from a quarter of the requests and draws. This entry only tells the page this build can
// (TrailMap.features has "groundBig"; NativeGround.swift does the work). Same as Android's NativeGroundBig.java.
final class NativeGroundBig: NativeLayer {
    let key = "groundBig"
    func added(to style: MLNStyle, screen: TrailMapScreen) {}
    func setData(_ json: String, style: MLNStyle?) {}
}
