package com.allduf.trailmap;

import static org.maplibre.android.style.expressions.Expression.raw;

import android.graphics.Bitmap;
import android.graphics.Color;
import java.util.Map;
import org.maplibre.android.maps.Style;
import org.maplibre.android.style.layers.LineLayer;
import org.maplibre.android.style.layers.Property;
import org.maplibre.android.style.layers.PropertyFactory;
import org.maplibre.android.style.layers.SymbolLayer;
import org.maplibre.android.style.sources.GeoJsonSource;

// Elevation lines on the Topo map, and the little trees over the woods on Map (alex 2026-12-04), as NativeContours.swift:
//   - the lines: the page works them out for this map's view (native-contours.js) and sends them as GeoJSON under
//     "contours" while Topo shows (an empty set otherwise); "ele" in metres, "level" 1 for the darker, labelled ones;
//   - the trees: a pattern the page sends with the styles (BaseStyles.setDrawn "images"), put in every style.
final class NativeContours implements NativeLayer {
    private TrailMapScreen screen;
    private String shape;
    private int round = 0;

    @Override public String key() { return "contours"; }
    @Override public void added(Style style, TrailMapScreen screen) {
        this.screen = screen;
        for (Map.Entry<String, Bitmap> e : BaseStyles.drawnImages().entrySet()) if (style.getImage(e.getKey()) == null) style.addImage(e.getKey(), e.getValue());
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
            GeoJsonSource src = st.getSourceAs("tf-ct");
            if (src != null) src.setGeoJson(fs == null ? NativeFishing.EMPTY : fs); else add(st);
        });
    }
    private void add(Style style) {
        if (shape == null || style.getSource("tf-ct") != null) return;
        style.addSource(new GeoJsonSource("tf-ct", shape));
        String major = "[\"==\", [\"get\", \"level\"], 1]";
        LineLayer l = new LineLayer("tf-ct-line", "tf-ct");
        l.setProperties(PropertyFactory.lineColor(Color.rgb(0xb8, 0x8a, 0x5c)),
            PropertyFactory.lineOpacity(raw("[\"case\", " + major + ", 0.95, 0.6]")),
            PropertyFactory.lineWidth(raw("[\"case\", " + major + ", 1.2, 0.6]")));
        l.setMinZoom(11);
        // Over the land and woods, under the roads and names (the style's "path" is its first road).
        String below = style.getLayer("path") != null ? "path" : style.getLayer("river") != null ? "river" : screen != null && style.getLayer(screen.trailsBottomLayer()) != null ? screen.trailsBottomLayer() : null;
        if (below != null) style.addLayerBelow(l, below); else style.addLayer(l);
        SymbolLayer t = new SymbolLayer("tf-ct-label", "tf-ct");
        t.setFilter(raw(major));
        t.setProperties(PropertyFactory.textFont(new String[] { "Noto Sans Regular" }), PropertyFactory.symbolPlacement(Property.SYMBOL_PLACEMENT_LINE),
            PropertyFactory.textField(raw("[\"concat\", [\"to-string\", [\"get\", \"ele\"]], \" m\"]")), PropertyFactory.textSize(10f),
            PropertyFactory.textColor(Color.rgb(0x8a, 0x62, 0x36)), PropertyFactory.textHaloColor(Color.WHITE), PropertyFactory.textHaloWidth(1f));
        t.setMinZoom(12);
        String over = style.getLayer("water-lbl") != null ? "water-lbl" : screen != null && style.getLayer(screen.trailsBottomLayer()) != null ? screen.trailsBottomLayer() : null;
        if (over != null) style.addLayerBelow(t, over); else style.addLayer(t);
    }
}
