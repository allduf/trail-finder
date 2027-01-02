// The Map and Topo styles drawn by the phone or computer (alex 2026-12-03, picked "Draw names live" after seeing road
// names upside down on a turned map: the names printed in OpenStreetMap's and OpenTopoMap's map pictures turn with the
// map). Drawn from OpenFreeMap's vector tiles (the same tiles as ADV topo, Offline maps and the 3D names), so names are
// placed again at every turn and always read the right way up, on the flat map, the 3D map and the phones' native 3D.
//   style("map"):   the Map style, in OpenStreetMap's own colours toned down like the old map pictures (.base-calm), with the
//                   mountains shaded.
//   style("topo"):  the same map with shaded mountains and elevation lines (Mapterhorn's heights, like ADV topo).
//   style("names"): only the names, roads and borders, over the satellite photos (Satellite + names).
// Loaded by index.html the first time one of them is shown. The 3D maps take the same layers (map3d.js).
(() => {
  "use strict";
  if (window.tfMapStyle) return;
  const DEM = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
  const N = ["Noto Sans Regular"], B = ["Noto Sans Bold"], I = ["Noto Sans Italic"];
  // OpenStreetMap's map colours (openstreetmap-carto), toned down the way .base-calm tones down its pictures.
  const MAP = {
    land: "#f2f1ed", wood: "#b3caa8", grass: "#d7e9c6", scrub: "#cfd8be", farm: "#f0f1e1", rock: "#ede8e2", ice: "#e4eded", sand: "#f2ebd6",
    wetland: "#d2e0d9", town: "#e4e3e1", building: "#d9d4d0", water: "#bbd3da", river: "#97bccb",
    motorway: "#d29fa9", motorwayCase: "#ad4468", trunk: "#e5bbae", trunkCase: "#a8604d", primary: "#f1dbbd", primaryCase: "#937435",
    secondary: "#f2f2d7", secondaryCase: "#788039", minor: "#ffffff", minorCase: "#bfbfbf", track: "#8d6f33", path: "#d0786e", bridle: "#2e7a2e",
    rail: "#9a9a9a", park: "#5b8a5b", border: "#a58bb0", text: "#333333", halo: "#ffffff", waterText: "#4f7d9e", peak: "#8a5a2b", contour: "#a8916f", contourText: "#7d6545",
  };
  // Topo: brighter woods and stronger elevation lines, the look of the old Topo pictures (OpenTopoMap).
  const TOPO = { ...MAP, land: "#f5f5ec", wood: "#c9e2a6", grass: "#e3efc8", scrub: "#d6e5b8", contour: "#b88a5c", contourText: "#8a6236" };
  const name = ["coalesce", ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
  // Borders: some boundary pieces (Lake Simcoe, Fishing review 2026-12-10) carry no admin_level; a bare ["get"] in the number
  // comparison wrote "Expected value to be of type number, but found null instead." to the console in every sport.
  const adminUpTo4 = ["<=", ["coalesce", ["get", "admin_level"], 99], 4];

  // Elevation lines for Topo: maplibre-contour (vendor/, see SOURCES.md), the same set-up as ADV topo (adv-map.js).
  let contourUrl = null;
  function contours() {
    if (contourUrl !== null) return contourUrl;
    contourUrl = "";
    try {
      if (window.mlcontour && window.maplibregl) {
        const dem = new window.mlcontour.DemSource({ url: DEM, encoding: "terrarium", maxzoom: 13, worker: true });
        dem.setupMaplibre(window.maplibregl);
        contourUrl = dem.contourProtocolUrl({ multiplier: 1, thresholds: { 11: [100, 500], 12: [50, 250], 13: [20, 100], 14: [10, 50], 15: [10, 50] },
          elevationKey: "ele", levelKey: "level", contourLayer: "contours" });
      }
    } catch { contourUrl = ""; }
    return contourUrl;
  }

  // The tree pattern (drawn here, our own): two small trees, offset, on a see-through 32 x 32 tile, at twice the pixels
  // for sharp screens. Given to each map that asks for it (styleimagemissing), and to the phones with the style.
  const TREES = "tf-trees";
  let treeImg = null;
  function trees() {
    if (treeImg) return treeImg;
    const r = 2, n = 32 * r, c = document.createElement("canvas");
    c.width = c.height = n;
    const x = c.getContext("2d");
    if (!x) return null;
    const tree = (cx, cy) => {
      x.fillStyle = "#86a77c";
      x.fillRect((cx - 0.6) * r, (cy + 1.2) * r, 1.2 * r, 2.4 * r);   // trunk
      x.beginPath(); x.arc(cx * r, cy * r, 2.6 * r, 0, Math.PI * 2); x.fill();   // crown
    };
    tree(8, 8); tree(24, 24);
    treeImg = { width: n, height: n, data: new Uint8Array(x.getImageData(0, 0, n, n).data.buffer), ratio: r, png: c.toDataURL("image/png") };
    return treeImg;
  }
  // Lets a MapLibre map draw the patterns this style uses.
  function addImages(gl) {
    if (!gl || gl._tfImages) return;
    gl._tfImages = true;
    const add = (id) => {
      if (id !== TREES || (gl.hasImage && gl.hasImage(id))) return;
      const t = trees();
      if (t) try { gl.addImage(id, { width: t.width, height: t.height, data: t.data }, { pixelRatio: t.ratio }); } catch {}
    };
    gl.on("styleimagemissing", (e) => add(e && e.id));
  }
  // For the phones: the pattern as a PNG (base64) with its pixel ratio.
  function images() { const t = trees(); return t ? { [TREES]: { png: t.png.replace(/^data:image\/png;base64,/, ""), ratio: t.ratio } } : {}; }

  function style(kind = "map") {
    const sat = kind === "names", topo = kind === "topo";
    const C = topo ? TOPO : MAP;
    const W = (a, b, c, d) => ["interpolate", ["exponential", 1.4], ["zoom"], a, b, c, d];
    const T = "transportation", isLine = ["match", ["geometry-type"], ["LineString", "MultiLineString"], true, false];
    const cls = (...c) => ["match", ["get", "class"], c, true, false];
    const notTunnel = ["!=", ["get", "brunnel"], "tunnel"];
    const sources = { omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" } };
    const layers = [];
    // Over the photos: white names with a dark halo, roads as thin light lines (the old Esri names layer's look).
    const text = sat ? "#ffffff" : C.text, halo = sat ? "rgba(0,0,0,0.75)" : C.halo;
    if (!sat) {
      const fill = (id, layer, f, color, extra = {}) => ({ id, type: "fill", source: "omt", "source-layer": layer, filter: f, paint: { "fill-color": color, "fill-antialias": false, ...extra } });
      layers.push(
        { id: "bg", type: "background", paint: { "background-color": C.land } },
        fill("town", "landuse", cls("residential", "suburb", "neighbourhood", "commercial", "industrial", "retail"), C.town),
        fill("farm", "landcover", cls("farmland"), C.farm),
        fill("grass", "landcover", cls("grass"), C.grass),
        fill("scrub", "landcover", ["all", cls("grass"), ["==", ["get", "subclass"], "scrub"]], C.scrub),
        fill("wood", "landcover", cls("wood", "forest"), C.wood),
        // Little trees over the woods, as the old Map pictures had (alex 2026-12-04): from zoom 13, faded in.
        ...(topo ? [] : [{ id: "trees", type: "fill", source: "omt", "source-layer": "landcover", filter: cls("wood", "forest"), minzoom: 13,
          paint: { "fill-pattern": TREES, "fill-antialias": false, "fill-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0, 14, 1] } }]),
        fill("wetland", "landcover", cls("wetland"), C.wetland),
        fill("rock", "landcover", cls("rock"), C.rock),
        fill("sand", "landcover", cls("sand"), C.sand),
        fill("ice", "landcover", cls("ice"), C.ice));
      // Shaded mountains on Map too (alex 2026-12-07: "We don't see the relief"): a little stronger than Topo's, which
      // has its elevation lines to show the shape.
      // Its height pictures are asked one step coarser than they are made (tileSize 1024 for 512 px pictures): the
      // shading is this soft anyway, and at opening the map asked for 6 of them (0.7 to 1.3 MB, next to 83 KB of map)
      // where it now asks for 2. On real phones "Map pictures" went from 0.5 s to 1-2 s the day the relief came
      // (2026-12-08), and the phone's own map from 1.3 s to 2.8 s (pre-launch check B5, 2026-12-17).
      sources.dem = { type: "raster-dem", encoding: "terrarium", tileSize: 1024, maxzoom: 14, tiles: [DEM] };
      layers.push({ id: "shade", type: "hillshade", source: "dem", paint: { "hillshade-shadow-color": "#4f4636", "hillshade-highlight-color": "#ffffff", "hillshade-accent-color": "#4f4636",
        "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 7, topo ? 0.15 : 0.2, 12, topo ? 0.25 : 0.3], "hillshade-illumination-direction": 315, "hillshade-illumination-anchor": "map" } });
      layers.push(
        { id: "river", type: "line", source: "omt", "source-layer": "waterway", layout: { "line-cap": "round" },
          paint: { "line-color": C.river, "line-width": W(8, ["match", ["get", "class"], "river", 0.8, 0.3], 16, ["match", ["get", "class"], "river", 5, 2.4]) } },
        { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": C.water } },
        { id: "park", type: "line", source: "omt", "source-layer": "park", minzoom: 8, paint: { "line-color": C.park, "line-width": 1.4, "line-opacity": 0.55, "line-dasharray": [4, 2] } },
        { id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 14, paint: { "fill-color": C.building, "fill-outline-color": "#c4bcb5" } });
      const lines = topo ? contours() : "";
      if (lines) {
        sources.contours = { type: "vector", minzoom: 11, maxzoom: 15, tiles: [lines] };
        layers.push(
          { id: "contour", type: "line", source: "contours", "source-layer": "contours", minzoom: 11,
            paint: { "line-color": C.contour, "line-opacity": ["match", ["get", "level"], 1, 0.95, 0.6], "line-width": ["match", ["get", "level"], 1, 1.2, 0.6] } },
          { id: "contour-lbl", type: "symbol", source: "contours", "source-layer": "contours", minzoom: 12, filter: [">", ["get", "level"], 0],
            layout: { "symbol-placement": "line", "text-size": 10, "text-field": ["concat", ["number-format", ["get", "ele"], {}], " m"], "text-font": N },
            paint: { "text-color": C.contourText, "text-halo-color": C.halo, "text-halo-width": 1 } });
      }
    }
    const road = (id, f, color, width, extra = {}) => ({ id, type: "line", source: "omt", "source-layer": T, filter: ["all", isLine, notTunnel, ...f],
      ...extra, layout: { "line-cap": "round", "line-join": "round", ...(extra.layout || {}) }, paint: { "line-color": color, "line-width": width, ...(extra.paint || {}) } });
    if (sat) {
      layers.push(
        road("sat-minor", [cls("minor", "service", "track", "tertiary", "secondary")], "#ffffff", W(10, 0.5, 18, 4), { minzoom: 11, paint: { "line-opacity": 0.45 } }),
        road("sat-major", [cls("primary", "trunk", "motorway")], "#ffe7a8", W(6, 0.6, 18, 7), { paint: { "line-opacity": 0.6 } }),
        { id: "border", type: "line", source: "omt", "source-layer": "boundary", filter: adminUpTo4, paint: { "line-color": "#ffffff", "line-opacity": 0.6, "line-width": 1, "line-dasharray": [3, 2] } });
    } else {
      const minorCls = cls("minor", "service");
      layers.push(
        road("path", [cls("path"), ["!=", ["get", "subclass"], "bridleway"]], C.path, W(13, 0.7, 18, 2.2), { minzoom: 13, layout: { "line-cap": "butt" }, paint: { "line-dasharray": [1.2, 1.2] } }),
        road("bridleway", [cls("path"), ["==", ["get", "subclass"], "bridleway"]], C.bridle, W(13, 0.7, 18, 2), { minzoom: 13, layout: { "line-cap": "butt" }, paint: { "line-dasharray": [2, 1.5] } }),
        road("track-halo", [cls("track")], C.halo, W(11, 1.6, 18, 6), { minzoom: 11, paint: { "line-opacity": 0.6 } }),
        road("track", [cls("track")], C.track, W(11, 1, 18, 3.6), { minzoom: 11, layout: { "line-cap": "butt" }, paint: { "line-dasharray": [2.6, 1.3] } }),
        road("rail", [cls("rail")], C.rail, W(10, 0.6, 18, 3), { minzoom: 10, paint: { "line-dasharray": [3, 3] } }),
        road("minor-case", [minorCls], C.minorCase, W(11, 1.2, 18, 14), { minzoom: 11 }),
        road("minor", [minorCls], C.minor, W(11, 0.6, 18, 11), { minzoom: 11 }),
        road("tertiary-case", [cls("tertiary")], C.minorCase, W(8, 1.2, 18, 17), { minzoom: 8 }),
        road("tertiary", [cls("tertiary")], C.minor, W(8, 0.6, 18, 14), { minzoom: 8 }),
        road("secondary-case", [cls("secondary")], C.secondaryCase, W(7, 1.2, 18, 19)),
        road("secondary", [cls("secondary")], C.secondary, W(7, 0.7, 18, 16)),
        road("primary-case", [cls("primary")], C.primaryCase, W(6, 1.2, 18, 21)),
        road("primary", [cls("primary")], C.primary, W(6, 0.8, 18, 18)),
        road("trunk-case", [cls("trunk", "motorway")], ["match", ["get", "class"], "motorway", C.motorwayCase, C.trunkCase], W(5, 1.4, 18, 24)),
        road("trunk", [cls("trunk", "motorway")], ["match", ["get", "class"], "motorway", C.motorway, C.trunk], W(5, 1, 18, 20)),
        { id: "border", type: "line", source: "omt", "source-layer": "boundary", filter: adminUpTo4, paint: { "line-color": C.border, "line-width": W(3, 0.8, 12, 2.5), "line-dasharray": [4, 2] } });
    }
    // Names: placed again by the map at every turn, so they always read the right way up.
    layers.push(
      { id: "water-lbl", type: "symbol", source: "omt", "source-layer": "water_name", minzoom: 9, layout: { "text-field": name, "text-font": I, "text-size": 12, "text-max-width": 8 },
        paint: { "text-color": sat ? "#d4ecff" : C.waterText, "text-halo-color": halo, "text-halo-width": 1.2 } },
      { id: "river-lbl", type: "symbol", source: "omt", "source-layer": "waterway", minzoom: 12, filter: ["has", "name"],
        layout: { "symbol-placement": "line", "text-field": name, "text-font": I, "text-size": 11, "symbol-spacing": 400 },
        paint: { "text-color": sat ? "#d4ecff" : C.waterText, "text-halo-color": halo, "text-halo-width": 1.2 } },
      { id: "road-lbl", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 12,
        filter: ["any", cls("tertiary", "secondary", "primary", "trunk", "motorway"), ["all", cls("minor", "service", "track"), [">=", ["zoom"], 13]], ["all", cls("path"), [">=", ["zoom"], 15]]],
        layout: { "symbol-placement": "line", "text-field": name, "text-font": N, "text-size": W(12, 10, 18, 14), "symbol-spacing": 350 },
        paint: { "text-color": text, "text-halo-color": halo, "text-halo-width": 1.5 } },
      { id: "shield", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 8, filter: ["all", ["has", "ref"], cls("trunk", "motorway", "primary")],
        layout: { "symbol-placement": "line", "symbol-spacing": 400, "text-field": ["get", "ref"], "text-font": B, "text-size": 10.5, "text-rotation-alignment": "viewport" },
        paint: { "text-color": "#ffffff", "text-halo-color": C.trunkCase, "text-halo-width": 3 } },
      // A park's name once, at the point the map data gives for it: its outline comes cut into the map's squares, and a
      // name on every piece wrote "Showh Lakes-ancient Cedars Trail Recreation Site" three times in one view (alex's
      // recording 2027-01-01).
      { id: "park-lbl", type: "symbol", source: "omt", "source-layer": "park", minzoom: 10, filter: ["all", ["has", "name"], ["==", ["geometry-type"], "Point"]], layout: { "text-field": name, "text-font": I, "text-size": 11, "text-max-width": 8 },
        paint: { "text-color": sat ? "#d9f2db" : C.park, "text-halo-color": halo, "text-halo-width": 1.2 } },
      { id: "peak", type: "symbol", source: "omt", "source-layer": "mountain_peak", minzoom: 11, filter: ["has", "name"],
        layout: { "text-field": ["case", ["has", "ele"], ["concat", "▲ ", name, "\n", ["to-string", ["get", "ele"]], " m"], ["concat", "▲ ", name]], "text-font": N, "text-size": 11,
          "text-anchor": "bottom", "symbol-sort-key": ["-", 0, ["coalesce", ["get", "ele"], 0]] },
        paint: { "text-color": sat ? "#ffffff" : C.peak, "text-halo-color": halo, "text-halo-width": 1.3 } },
      { id: "place-sm", type: "symbol", source: "omt", "source-layer": "place", minzoom: 11, filter: cls("village", "hamlet", "suburb", "neighbourhood", "locality"),
        layout: { "text-field": name, "text-font": N, "text-size": 12, "text-max-width": 8 }, paint: { "text-color": text, "text-halo-color": halo, "text-halo-width": 1.6 } },
      { id: "place", type: "symbol", source: "omt", "source-layer": "place", filter: cls("city", "town"),
        layout: { "text-field": name, "text-font": B, "text-size": ["interpolate", ["linear"], ["zoom"], 6, 11, 14, 18] }, paint: { "text-color": text, "text-halo-color": halo, "text-halo-width": 2 } });
    return { version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources, layers };
  }

  window.tfMapStyle = { style, addImages, images };
})();
