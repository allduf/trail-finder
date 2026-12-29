package com.allduf.trailmap;

import org.maplibre.android.maps.Style;

// Ground pictures four at a time (2026-12-23, alex 2026-11-30: "i dont want anything to take more than 2sec"): from this
// build on a layer can come in squares of 512 px (its "size" in "ground"): the same four pictures side by side, so the
// same look from a quarter of the requests and draws. This entry only tells the page this build can (TrailMap.features has
// "groundBig"; NativeGround.java does the work). Same as the iPhone's NativeGroundBig.swift, which says why.
final class NativeGroundBig implements NativeLayer {
    @Override public String key() { return "groundBig"; }
    @Override public void added(Style style, TrailMapScreen screen) {}
    @Override public void setData(String data, Style style) {}
}
