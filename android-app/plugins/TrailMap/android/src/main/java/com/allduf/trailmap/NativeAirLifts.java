package com.allduf.trailmap;

import static org.maplibre.android.style.expressions.Expression.raw;

import org.maplibre.android.maps.Style;
import org.maplibre.android.style.layers.FillExtrusionLayer;
import org.maplibre.android.style.layers.PropertyFactory;
import org.maplibre.android.style.sources.GeoJsonSource;

// Lifts drawn hanging in the air (alex 2026-12-13: Peak 2 Peak only, for now, to try it), as NativeAirLifts.swift: the
// page (native-air-lifts.js) sends "airlifts", GeoJSON blocks standing on the ground under them, "b" and "h" their
// bottom and top in metres above that ground, "c" their colour (the cable in short pieces, the towers, the cabins).
// Raised blocks (fill-extrusion) over the trails; the lift's own line on the ground stays under them. An empty set takes
// them off; nothing is drawn until the page sends some.
final class NativeAirLifts implements NativeLayer {
    private TrailMapScreen screen;
    private String shape;
    private int round = 0;

    @Override public String key() { return "airlifts"; }
    @Override public void added(Style style, TrailMapScreen screen) {
        this.screen = screen;
        add(style);
    }
    @Override public void setData(String json, Style style) {
        final int r = ++round;
        final String fs = json == null || !json.trim().startsWith("{") ? null : json;
        NativeFishing.MAIN.post(() -> {
            if (r != round) return;
            shape = fs;
            Style st = NativeFishing.ready(screen);
            if (st == null) return;
            GeoJsonSource src = st.getSourceAs("tf-air");
            if (src != null) src.setGeoJson(fs == null ? NativeFishing.EMPTY : fs); else add(st);
        });
    }
    private void add(Style style) {
        if (shape == null || style.getSource("tf-air") != null) return;
        style.addSource(new GeoJsonSource("tf-air", shape));
        FillExtrusionLayer l = new FillExtrusionLayer("tf-air", "tf-air");
        l.setProperties(PropertyFactory.fillExtrusionColor(raw("[\"to-color\", [\"get\", \"c\"]]")),
            PropertyFactory.fillExtrusionBase(raw("[\"get\", \"b\"]")),
            PropertyFactory.fillExtrusionHeight(raw("[\"get\", \"h\"]")),
            PropertyFactory.fillExtrusionOpacity(1f));
        l.setMinZoom(10);
        // Under the dots and pins (they stay easy to see and tap); the trail-tap code looks here too (TrailMapScreen.java),
        // so a tap on the cable, a tower or a cabin opens the lift's card ("i", "n" as its line on the ground).
        if (style.getLayer("tf-dots") != null) style.addLayerBelow(l, "tf-dots"); else style.addLayer(l);
    }
}
