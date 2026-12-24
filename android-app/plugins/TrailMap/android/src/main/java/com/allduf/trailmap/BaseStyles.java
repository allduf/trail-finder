package com.allduf.trailmap;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

// The native map's base maps, the same as the iPhone's (NativeBaseStyles.swift), built like the web 3D map's (map3d.js,
// its style in build()). Every 3D style has, bottom to top: its ground pictures, the roads and paths (OpenFreeMap, the
// web 3D's osm-roads / osm-paths), then the trails (added by the screen just under the names) and the lake, peak and
// town names (water-names / peaks / towns), sharp at any distance and drawn by the phone.
//   sat:    Esri's photo (through the app's own key, handed over by the page), with the late-summer mountains over it in
//           the Sea to Sky (the web's sumhi, through WinterTiles), and our own photos under it where Esri's can't come
//           (WinterTiles "back", once the site lists them).
//   topo:   OpenTopoMap from zoom 13; further out the ground from OpenFreeMap's data, with the hills shaded.
//   osm:    OpenStreetMap's map, toned down like the flat map's Map style.
//   winter: Skiing only (WinterTiles.java).
// Keep the colours and numbers here in step with NativeBaseStyles.swift and map3d.js.
final class BaseStyles {
    static final String KEYLESS_ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false&even=1";   // not found, instead of a grey "Map data not yet available" picture, as with the key
    static final String ESRI_CREDIT = "Imagery © Esri, Maxar, Earthstar Geographics";
    static final String OSM_CREDIT = "© OpenStreetMap contributors";
    // Heights: Mapterhorn (free, open), Terrarium-coded 512 px tiles, every spot down to zoom 12; deeper ones exist only
    // in some places and a missing one leaves a hole, so the map stops asking at 12.
    static final String DEM_TILES = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
    static final String DEM_CREDIT = "© Mapterhorn";
    // The first name layer: the screen puts the trails just under it, so names stay readable over the lines.
    static final String FIRST_NAME_LAYER = "water-names";
    private static final String[] OPENTOPO = {
        "https://a.tile.opentopomap.org/{z}/{x}/{y}.png", "https://b.tile.opentopomap.org/{z}/{x}/{y}.png", "https://c.tile.opentopomap.org/{z}/{x}/{y}.png"
    };

    // Small helpers for writing style JSON: o("k", v, "k2", v2...) and a(v, v2...).
    static JSONObject o(Object... kv) {
        JSONObject j = new JSONObject();
        try { for (int i = 0; i + 1 < kv.length; i += 2) j.put((String) kv[i], kv[i + 1]); } catch (JSONException ignored) {}
        return j;
    }
    static JSONArray a(Object... v) {
        JSONArray j = new JSONArray();
        for (Object x : v) j.put(x);
        return j;
    }

    // ---------- Map and Topo drawn by the phone (alex 2026-12-03) ----------
    // The page hands over map-style.js's Map and Topo (sources and layers, with OpenFreeMap as "names" and the heights as
    // "dem"), so a change of their look needs no new app build. Until it has come (older pages), the map pictures stay.
    // Same as the iPhone's (NativeBaseStyles.swift).
    private static JSONObject drawn = null;
    private static String drawnJson = "";
    // Its lake, peak and town names: 3D has its own (nameLayers), standing up and sharp at any distance.
    private static final java.util.Set<String> OWN_3D_NAMES = new java.util.HashSet<>(java.util.Arrays.asList("water-lbl", "peak", "place", "place-sm"));
    // true when it changed.
    private static java.util.Map<String, android.graphics.Bitmap> drawnImages = new java.util.HashMap<>();
    static synchronized java.util.Map<String, android.graphics.Bitmap> drawnImages() { return new java.util.HashMap<>(drawnImages); }
    static synchronized boolean setDrawn(String json) {
        if (json == null || json.equals(drawnJson)) return false;
        try {
            JSONObject in = new JSONObject(json), out = new JSONObject();
            for (java.util.Iterator<String> it = in.keys(); it.hasNext(); ) {
                String k = it.next();
                JSONObject v = in.optJSONObject(k);
                if (v == null || v.optJSONObject("sources") == null || v.optJSONArray("layers") == null || v.optJSONArray("layers").length() == 0) continue;
                out.put(k, v);
            }
            if (out.length() == 0) return false;
            // The patterns its layers use (the little trees over the woods), as PNGs: NativeContours puts them in each style.
            JSONObject imgs = in.optJSONObject("images");
            if (imgs != null) {
                java.util.Map<String, android.graphics.Bitmap> got = new java.util.HashMap<>();
                for (java.util.Iterator<String> it = imgs.keys(); it.hasNext(); ) {
                    String name = it.next();
                    JSONObject o = imgs.optJSONObject(name);
                    if (o == null) continue;
                    try {
                        byte[] b = android.util.Base64.decode(o.optString("png", ""), android.util.Base64.DEFAULT);
                        android.graphics.Bitmap bmp = android.graphics.BitmapFactory.decodeByteArray(b, 0, b.length);
                        if (bmp == null) continue;
                        bmp.setDensity((int) Math.round(android.util.DisplayMetrics.DENSITY_DEFAULT * Math.max(1, o.optDouble("ratio", 1))));
                        got.put(name, bmp);
                    } catch (IllegalArgumentException e) { /* not a picture: left out */ }
                }
                drawnImages = got;
            }
            drawn = out; drawnJson = json;
            return true;
        } catch (JSONException e) { return false; }
    }
    private static synchronized JSONObject drawnFor(String key) {
        String k = "topo".equals(key) ? "topo" : "osm".equals(key) ? "map" : null;
        return k == null || drawn == null ? null : drawn.optJSONObject(k);
    }

    // The flat map's styles (Native map (test), MTB): the web map's own pictures; "vector" is OpenFreeMap's outdoor map.
    static String flat(String key, String esri) {
        JSONObject d = drawnFor(key);
        if (d != null) return o("version", 8, "glyphs", "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
            "sources", d.optJSONObject("sources"), "layers", d.optJSONArray("layers")).toString();
        String[] tiles; int maxzoom = 19; String credit;
        switch (key) {
            case "topo": tiles = OPENTOPO; maxzoom = 17; credit = OSM_CREDIT + ", SRTM | © OpenTopoMap"; break;
            case "sat": tiles = new String[] { esri != null ? esri : KEYLESS_ESRI }; credit = ESRI_CREDIT; break;
            default: tiles = new String[] { "https://tile.openstreetmap.org/{z}/{x}/{y}.png" }; credit = OSM_CREDIT;
        }
        return o(
            "version", 8,
            "sources", o("base", o("type", "raster", "tiles", a((Object[]) tiles), "tileSize", 256, "maxzoom", maxzoom, "attribution", credit)),
            "layers", a(o("id", "background", "type", "background", "paint", o("background-color", "#f2efe7")),
                        o("id", "base", "type", "raster", "source", "base"))
        ).toString();
    }

    // esri: the page's Esri photo address ({z}/{y}/{x}), or null for the keyless one. fr: names in French when they have one.
    static String threeD(String key, String esri, boolean fr) {
        String photo = esri != null ? esri : KEYLESS_ESRI;
        JSONObject sources = o(
            "dem", o("type", "raster-dem", "encoding", "terrarium", "tiles", a(DEM_TILES), "tileSize", 512, "maxzoom", 12, "attribution", DEM_CREDIT),
            "names", o("type", "vector", "url", "https://tiles.openfreemap.org/planet", "attribution", "OpenFreeMap " + OSM_CREDIT)
        );
        JSONArray ground = new JSONArray();
        // Map and Topo drawn by the phone from the page's own style: no OpenStreetMap or OpenTopoMap pictures, whose
        // printed names turned upside down with the map. Their own roads, so none of ours on top.
        JSONObject d = drawnFor(key);
        if (d != null) {
            JSONObject ds = d.optJSONObject("sources");
            try { for (java.util.Iterator<String> it = ds.keys(); it.hasNext(); ) { String k = it.next(); if (!sources.has(k)) sources.put(k, ds.get(k)); } } catch (JSONException ignored) {}
            JSONArray layers = new JSONArray(), dl = d.optJSONArray("layers"), names = nameLayers(fr);
            for (int i = 0; i < dl.length(); i++) { JSONObject l = dl.optJSONObject(i); if (l != null && !OWN_3D_NAMES.contains(l.optString("id"))) layers.put(l); }
            for (int i = 0; i < names.length(); i++) layers.put(names.opt(i));
            return o("version", 8, "glyphs", "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", "sources", sources, "layers", layers).toString();
        }
        try {
            switch (key) {
                case "winter": {
                    JSONObject w = WinterTiles.sources(photo, ESRI_CREDIT);
                    for (java.util.Iterator<String> it = w.keys(); it.hasNext(); ) { String k = it.next(); sources.put(k, w.get(k)); }
                    ground = WinterTiles.layers();
                    break;
                }
                case "topo":
                    sources.put("topo", o("type", "raster", "tileSize", 256, "minzoom", 13, "maxzoom", 17,
                        "attribution", "Topo: © OpenTopoMap (CC-BY-SA), SRTM, " + OSM_CREDIT, "tiles", a((Object[]) OPENTOPO)));
                    sources.put("shade", o("type", "raster-dem", "encoding", "terrarium", "tiles", a(DEM_TILES), "tileSize", 512, "maxzoom", 12));
                    ground = a(
                        o("id", "background", "type", "background", "paint", o("background-color", "#dfe5d2")),
                        o("id", "off-land", "type", "fill", "source", "names", "source-layer", "landcover",
                          "paint", o("fill-color", a("match", a("get", "class"), "wood", "#a7c496", "grass", "#d4e3b5", "rock", "#d3cfc6", "ice", "#f3f7fa",
                                                     "sand", "#ece2c3", "wetland", "#c2dacb", "farmland", "#e3e6c3", "#d6e0c4"))),
                        o("id", "off-water", "type", "fill", "source", "names", "source-layer", "water", "paint", o("fill-color", "#98c0e4")),
                        o("id", "topo-shade", "type", "hillshade", "source", "shade",
                          "paint", o("hillshade-exaggeration", 0.45, "hillshade-shadow-color", "#5b5a45", "hillshade-highlight-color", "#ffffff", "hillshade-accent-color", "#6d6a52")),
                        o("id", "topo", "type", "raster", "source", "topo", "paint", o("raster-fade-duration", 0))
                    );
                    break;
                case "osm":
                    sources.put("osm", o("type", "raster", "tileSize", 256, "maxzoom", 19, "attribution", OSM_CREDIT, "tiles", a("https://tile.openstreetmap.org/{z}/{x}/{y}.png")));
                    ground = a(
                        o("id", "background", "type", "background", "paint", o("background-color", "#f2efe7")),
                        o("id", "osm", "type", "raster", "source", "osm",
                          "paint", o("raster-fade-duration", 0, "raster-saturation", -0.38, "raster-brightness-min", 0.05, "raster-contrast", -0.1))
                    );
                    break;
                default:   // "sat"
                    // "far": the same photos far out (zoom 9 at most) under the close ones, as Winter's (WinterTiles.java): blurred, never pale.
                    sources.put("far", o("type", "raster", "tileSize", 256, "maxzoom", 9, "tiles", a(photo)));
                    sources.put("sat", o("type", "raster", "tileSize", 256, "maxzoom", 19, "attribution", ESRI_CREDIT, "tiles", a(photo)));
                    sources.put("sumhi", o("type", "raster", "tileSize", 256, "minzoom", 11, "maxzoom", 15, "bounds", WinterTiles.summerBounds(),
                        "tiles", a("https://" + WinterTiles.HOST + "/sum/{z}/{x}/{y}"), "attribution", "Mountains: Copernicus Sentinel-2 data 2025 (ESA)"));
                    ground = a(o("id", "background", "type", "background", "paint", o("background-color", "#f2efe7")),
                        o("id", "far", "type", "raster", "source", "far", "minzoom", 8.5,
                          "paint", o("raster-fade-duration", 0, "raster-contrast", 0.08, "raster-saturation", 0.12, "raster-brightness-min", 0.02)));
                    // Our own photos under Esri's, shown where Esri's can't come (weak or no signal): WinterTiles "back".
                    WinterTiles.Backup back = WinterTiles.shared.backup();
                    if (back != null) {
                        sources.put("back", o("type", "raster", "tileSize", 256, "minzoom", 0, "maxzoom", back.maxZ,   // (0 as Winter's "sharp")
                            "tiles", a("https://" + WinterTiles.HOST + "/back/{z}/{x}/{y}"), "attribution", back.credit));
                        ground.put(o("id", "back", "type", "raster", "source", "back", "minzoom", Math.max(0, back.minZ - 1.5), "paint", o("raster-fade-duration", 0)));
                    }
                    ground.put(o("id", "sat", "type", "raster", "source", "sat", "paint", o("raster-contrast", 0.08, "raster-saturation", 0.12, "raster-brightness-min", 0.02)));
                    ground.put(o("id", "sumhi", "type", "raster", "source", "sumhi", "paint", o("raster-fade-duration", 0)));
            }
        } catch (JSONException ignored) {}
        JSONArray layers = new JSONArray();
        for (JSONArray part : new JSONArray[] { ground, roadLayers(), nameLayers(fr) })
            for (int i = 0; i < part.length(); i++) layers.put(part.opt(i));
        return o(
            "version", 8,
            "glyphs", "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
            "sources", sources,
            "layers", layers
        ).toString();
    }

    private static JSONArray roadLayers() {
        JSONArray big = a("motorway", "trunk", "primary");
        return a(
            o("id", "osm-roads", "type", "line", "source", "names", "source-layer", "transportation", "minzoom", 9,
              "filter", a("in", a("get", "class"), a("literal", a("motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service", "track"))),
              "layout", o("line-cap", "round", "line-join", "round"),
              "paint", o("line-color", a("match", a("get", "class"), "track", "#c9a77a", "#f2efe6"), "line-opacity", 0.8,
                         "line-width", a("interpolate", a("linear"), a("zoom"), 10, a("match", a("get", "class"), big, 2, 0.6),
                                         15, a("match", a("get", "class"), big, 5, "track", 1.6, 2.2)))),
            o("id", "osm-paths", "type", "line", "source", "names", "source-layer", "transportation", "minzoom", 11.5,
              "filter", a("==", a("get", "class"), "path"),
              "paint", o("line-color", "#fff6e0", "line-opacity", 0.75, "line-dasharray", a(2, 1.5),
                         "line-width", a("interpolate", a("linear"), a("zoom"), 12, 0.6, 16, 1.6)))
        );
    }

    private static JSONArray nameLayers(boolean fr) {
        // PLACE_NAME in map3d.js: a place with a non-Latin name shows its English (or French) one.
        JSONArray coalesce = a("coalesce");
        if (fr) coalesce.put(a("get", "name:fr"));
        coalesce.put(a("get", "name:en")); coalesce.put(a("get", "name:latin")); coalesce.put(a("get", "name"));
        JSONArray name = a("case", a("has", "name:nonlatin"), coalesce, a("get", "name"));
        return a(
            o("id", FIRST_NAME_LAYER, "type", "symbol", "source", "names", "source-layer", "water_name", "minzoom", 10,
              "layout", o("text-field", name, "text-font", a("Noto Sans Italic"), "text-size", 12),
              "paint", o("text-color", "#d4ecff", "text-halo-color", "rgba(10,30,50,0.8)", "text-halo-width", 1.2)),
            o("id", "peaks", "type", "symbol", "source", "names", "source-layer", "mountain_peak", "minzoom", 10.5, "filter", a("has", "name"),
              "layout", o("text-field", a("case", a("has", "ele"), a("concat", "▲ ", name, "\n", a("to-string", a("get", "ele")), " m"), a("concat", "▲ ", name)),
                          "text-font", a("Noto Sans Regular"), "text-size", 11.5, "text-anchor", "bottom",
                          "symbol-sort-key", a("-", 0, a("coalesce", a("get", "ele"), 0))),
              "paint", o("text-color", "#ffffff", "text-halo-color", "rgba(0,0,0,0.75)", "text-halo-width", 1.3)),
            o("id", "towns", "type", "symbol", "source", "names", "source-layer", "place",
              "filter", a("in", a("get", "class"), a("literal", a("city", "town", "village", "hamlet", "suburb", "locality"))),
              "layout", o("text-field", name, "text-font", a("Noto Sans Bold"),
                          "text-size", a("match", a("get", "class"), "city", 17, "town", 15, "village", 13, 11.5),
                          "symbol-sort-key", a("match", a("get", "class"), "city", 0, "town", 1, "village", 2, 3)),
              "paint", o("text-color", "#ffffff", "text-halo-color", "rgba(0,0,0,0.8)", "text-halo-width", 1.5))
        );
    }
}
