package com.allduf.trailmap;

import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;
import org.maplibre.android.maps.Style;
import org.maplibre.android.style.layers.BackgroundLayer;
import org.maplibre.android.style.layers.CustomLayer;
import org.maplibre.android.style.layers.Layer;

// Lifts hanging in the air as a real thin cable, as NativeAirCable.swift (alex 2026-12-19, his pick "Real 3D line (new
// app build)": the raised blocks of NativeAirLifts still read as a row of boxes). The page (native-air-cable.js) sends
// "aircable" once, and again when the lifts change: each lift's cable, towers and chairs, heights in metres above sea
// over the ground this map draws. Drawn by our own small OpenGL ES layer (src/main/cpp/air_cable.cpp, a MapLibre custom
// layer) as thin lines a few dp wide at those heights, stretched like the mountains and hidden behind them by the
// terrain's depth, under the dots and pins. The lift's line on the ground stays under it, thin, and takes the taps
// (native-map.js). An empty set takes them off. Nothing is drawn until the page sends some.
final class NativeAirCable implements NativeLayer {
    private static boolean loaded;
    static {
        try { System.loadLibrary("tfaircable"); loaded = true; } catch (Throwable t) { Log.w("TrailMap", "air cable: no native library", t); }
    }
    // The drawing data lives in the native library, shared by every layer made from it (a new style makes a new layer;
    // MapLibre owns and frees each layer's host, so nothing here keeps its pointer).
    private static native long host();
    private static native long sky();
    private static native void set(int[] starts, int[] towerStarts, int[] chairStarts, float[] colours, double[] cable, double[] towers, double[] chairs);

    private TrailMapScreen screen;
    private boolean any;
    private int round = 0;

    static boolean ready() { return loaded; }
    // The sky over the 3D map, in every sport and on every base map (air_cable.cpp Sky, as NativeSky.swift): right over the
    // background, so every name, line and pin is drawn over it.
    static void addSky(Style style) {
        if (!loaded || style.getLayer("tf-sky") != null) return;
        String ground = null;   // (its name differs: "background" here, "bg" in the page's own Map and Topo)
        for (Layer l : style.getLayers()) if (l instanceof BackgroundLayer) { ground = l.getId(); break; }
        long h = ground == null ? 0 : sky();
        if (h != 0) style.addLayerAbove(new CustomLayer("tf-sky", h), ground);
    }
    @Override public String key() { return "aircable"; }
    @Override public void added(Style style, TrailMapScreen screen) {
        this.screen = screen;
        add(style);
    }
    @Override public void setData(String json, Style style) {
        if (!loaded) return;
        final int r = ++round;
        new Thread(() -> {
            Parsed d;
            try { d = parse(json); } catch (Throwable t) { Log.w("TrailMap", "air cable data", t); d = new Parsed(); }
            final Parsed pd = d;
            NativeFishing.MAIN.post(() -> {
                if (r != round) return;   // (only the newest data reaches the native library)
                set(pd.starts, pd.towerStarts, pd.chairStarts, pd.colours, pd.cable, pd.towers, pd.chairs);
                any = pd.any;
                Style st = NativeFishing.ready(screen);
                if (st == null) return;
                if (st.getLayer("tf-air-cable") == null) add(st);
                else if (screen != null) screen.repaint();
            });
        }, "air-cable").start();
    }
    private void add(Style style) {
        if (!loaded || !any || style.getLayer("tf-air-cable") != null || screen == null) return;
        long h = host();
        if (h == 0) return;
        CustomLayer l = new CustomLayer("tf-air-cable", h);
        l.setMinZoom(10);
        if (style.getLayer("tf-dots") != null) style.addLayerBelow(l, "tf-dots"); else style.addLayer(l);
    }
    private static double y(double lat) {
        double s = Math.sin(Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180);
        return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
    }
    // [lng, lat, a, b, ...] (four numbers each) to [mercator x, y, a, b, ...], with one more (k) after each when k >= 0
    private static int fill(JSONArray a, double[] out, int at, double k) {
        if (a == null) return at;
        for (int i = 0; i + 3 < a.length(); i += 4) {
            out[at++] = (a.optDouble(i) + 180) / 360; out[at++] = y(a.optDouble(i + 1)); out[at++] = a.optDouble(i + 2); out[at++] = a.optDouble(i + 3);
            if (k >= 0) out[at++] = k;
        }
        return at;
    }
    private static final class Parsed {
        int[] starts = new int[0], towerStarts = new int[0], chairStarts = new int[0]; float[] colours = new float[0];
        double[] cable = new double[0], towers = new double[0], chairs = new double[0];
        boolean any;
    }
    private static Parsed parse(String json) throws Exception {
        JSONArray ls = json == null || json.isEmpty() ? new JSONArray() : new JSONObject(json).optJSONArray("lifts");
        if (ls == null) ls = new JSONArray();
        int n = ls.length(), np = 0, nt = 0, ns = 0;
        for (int i = 0; i < n; i++) {
            JSONObject l = ls.getJSONObject(i);
            np += l.optJSONArray("p") == null ? 0 : l.optJSONArray("p").length() / 4;
            nt += l.optJSONArray("t") == null ? 0 : l.optJSONArray("t").length() / 4;
            ns += l.optJSONArray("s") == null ? 0 : l.optJSONArray("s").length() / 4;
        }
        int[] starts = new int[n + 1], towerStarts = new int[n + 1], chairStarts = new int[n + 1];
        float[] colours = new float[n * 4];
        double[] cable = new double[np * 4], towers = new double[nt * 4], chairs = new double[ns * 5];
        int pc = 0, tc = 0, sc = 0;
        for (int i = 0; i < n; i++) {
            JSONObject l = ls.getJSONObject(i);
            int c = 0xe03131;
            try { String s = l.optString("c", "#e03131").replace("#", ""); if (s.length() == 3) s = "" + s.charAt(0) + s.charAt(0) + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2); c = Integer.parseInt(s, 16); } catch (Exception ignored) {}
            colours[i * 4] = ((c >> 16) & 255) / 255f; colours[i * 4 + 1] = ((c >> 8) & 255) / 255f; colours[i * 4 + 2] = (c & 255) / 255f; colours[i * 4 + 3] = 1f;
            starts[i] = pc / 4; towerStarts[i] = tc / 4; chairStarts[i] = sc / 5;
            pc = fill(l.optJSONArray("p"), cable, pc, -1);
            tc = fill(l.optJSONArray("t"), towers, tc, -1);
            sc = fill(l.optJSONArray("s"), chairs, sc, "chair".equals(l.optString("kd")) ? 0 : 1);
        }
        starts[n] = pc / 4; towerStarts[n] = tc / 4; chairStarts[n] = sc / 5;
        Parsed d = new Parsed();
        d.starts = starts; d.towerStarts = towerStarts; d.chairStarts = chairStarts; d.colours = colours; d.cable = cable; d.towers = towers; d.chairs = chairs; d.any = n > 0 && np > 1;
        return d;
    }
}
