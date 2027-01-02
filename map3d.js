// 3D view for the trail finder: the "⛰ 3D" button swaps the map for satellite photos over real terrain,
// like changing the map layer. Everything else (search panel, tabs, filters, trail details) stays the same,
// because this view draws whatever the 2D map is showing: it copies the Leaflet trail lines, colours and
// dashes, and passes taps back to them. No API key: MapLibre GL, Esri World Imagery, Mapterhorn + AWS terrain, OpenFreeMap names.
(() => {
  "use strict";
  const map = window.tfLeaflet, btn = document.getElementById("btn3d");
  if (!map || !btn || !window.L) return;
  const LIB = "vendor/maplibre-gl-5.24.1";
  // Town, peak and lake names in letters the user can read (alex 2026-10-30, in Japan: "Can we have the map in
  // English"): a name written in another script (Japanese, Korean, Russian...) shows its English name, or the
  // Latin-letter one from OpenMapTiles; French users get the French name first. Names already in Latin letters stay as
  // written, so Canada's maps don't change (Montréal, Chute-aux-Outardes).
  const PLACE_NAME = ["case", ["has", "name:nonlatin"],
    ["coalesce", ...(window.tfLang && window.tfLang.lang === "fr" ? [["get", "name:fr"]] : []), ["get", "name:en"], ["get", "name:latin"], ["get", "name"]],
    ["get", "name"]];
  const store = {
    get(k, d) { try { const v = localStorage.getItem("tf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) {   // "tf:setting" tells account.js (optional sign-in) to save settings to the rider's account
      try { const s = JSON.stringify(v); if (localStorage.getItem("tf:" + k) === s) return; localStorage.setItem("tf:" + k, s); window.dispatchEvent(new Event("tf:setting")); } catch {}
    },
  };
  // The app reopens on the map it was closed on, for each sport (alex 2026-10-25: "next time they open it, open with
  // the map style they closed it at"): 3D or flat, and the 3D photos, kept per sport in "map3dBy" and "3dPhotosBy".
  // Not Skiing's photos: Skiing always opens on Winter (alex 2026-11-21, see savedPhotos).
  // The sport itself is saved by winter.js; before it has set the body class, the saved one is the sport.
  const sportNow = () => ["mtb", "ski", "hunt", "fish", "moto", "hike"].find((s) => document.body.classList.contains("sport-" + s)) || store.get("sport", window.tfFirstSport || "mtb");
  const bySport = (k, s, v) => { const o = store.get(k, null) || {}; if (v === undefined) return o[s]; if (o[s] !== v) store.set(k, { ...o, [s]: v }); };

  // Phones have far less memory for the 3D map than a computer, and iPhone Safari kills the whole page when it
  // runs out ("A problem repeatedly occurred", alex 2026-10-19). So on phones: no edge smoothing, the picture
  // drawn at 2x instead of 3x, fewer photos kept in memory and fewer far-away ones.
  const PHONE = matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600;
  // A finger covers more of the screen than a mouse pointer: trail lines take taps from further away.
  const TOUCH = matchMedia("(pointer: coarse)").matches, TAP = TOUCH ? 18 : 8;
  // Crash guard: "tf:3dOpen" holds the time, renewed every few seconds while the 3D map is on screen, and is cleared
  // when the page is hidden or closed normally. If the page opens on screen less than a minute after it, the page
  // died in 3D (out of memory) and was reloaded, so it opens on the flat map instead of going straight back into 3D
  // and crashing again. An older time is iPhone closing the app in the background, where the clearing doesn't
  // always reach the disk before the app is stopped (alex 2026-10-26: left on 3D, came back on the flat map), so
  // that reopens in 3D as normal. Not a synced setting.
  const OPEN = "tf:3dOpen", CRASH_MS = 60000;
  const mark = (v) => { try { v && !window.tfReloading ? localStorage.setItem(OPEN, String(Date.now())) : localStorage.removeItem(OPEN); } catch {} };
  let crashed = false;
  try { const t = +localStorage.getItem(OPEN); crashed = t > 0 && Date.now() - t < CRASH_MS && document.visibilityState === "visible"; } catch {}
  // For alex's usage page (usage.js): 3D restarts after a crash and how long the mountains take to first draw.
  const logUse = (...a) => (window.tfUse ? window.tfUse(...a) : (window.tfUseQ = window.tfUseQ || []).push(a));
  // What the 3D map was showing, kept with the mark (alex 2026-11-02: "Somewhere else" / "In the 3D map" said too
  // little): the sport, the photos and the ground layers on, how long the 3D map had been open and how many times
  // the app came back to it from the background. Sent with the crash, so the usage page says what was on.
  const CTX = "tf:3dCtx";
  let since3d = 0, resumes = 0, baseIds = null;
  const ctxNow = () => {
    if (!gl) return "";
    try {
      const vis = (id) => gl.getLayer(id) && gl.getLayoutProperty(id, "visibility") !== "none";
      const photo = vis("winter") ? "Winter" : vis("live") ? "Latest" : "Summer";
      const extra = baseIds ? gl.getLayersOrder().filter((id) => !baseIds.has(id) && /raster|hillshade/.test(gl.getLayer(id).type) && vis(id)) : [];
      return [sportNow(), photo, extra.join("+"), `${Math.round((Date.now() - since3d) / 60000)} min`, resumes ? `back ${resumes}x` : ""].filter(Boolean).join(" · ");
    } catch { return ""; }
  };
  let crashCtx = "";
  try { crashCtx = crashed ? localStorage.getItem(CTX) || "" : ""; } catch {}
  if (crashed) logUse("crash", crashCtx ? `3d · ${crashCtx}` : "3d");
  mark(false);
  setInterval(() => { if (on && document.visibilityState === "visible") { mark(true); try { localStorage.setItem(CTX, ctxNow()); } catch {} } }, 5000);
  // Where the 3D map was looking, kept while it's open: after a crash the page opens there on the flat map, not on
  // the whole area (alex 2026-10-24: "it lag and jump somewhere in the 2d map"). Not a synced setting either.
  const VIEW = "tf:3dView";
  const keepView = () => { if (!gl) return; const c = gl.getCenter(); try { localStorage.setItem(VIEW, JSON.stringify([c.lat, c.lng, gl.getZoom() + 1])); } catch {} };
  let crashView = null;
  try { crashView = crashed && JSON.parse(localStorage.getItem(VIEW)); } catch {}

  // Photo tiles drawn at 128 px: one zoom deeper, as sharp as the screen up close. Phones too (2026-10-23, alex:
  // "more realistic with a good resolution"): measured in a phone test, the photos are only ~15-60 MB of the
  // 3D map's memory; most of it (~400-500 MB) is the buffers the photos are painted into on the mountains (see
  // trimPaintBuffers). At 256 px the photos were half as sharp as those buffers, so the detail was just lost.
  const PHOTO_TILE = 128;

  const LINE_SCALE = 1.15;    // trails a little bolder than in 2D, so they read against the photos
  let on = false, gl = null, box = null, libLoading = null, copiedNear = null;
  let netChange = null;   // the open 3D map's switch between photos and the saved map (offGround)
  window.addEventListener("online", () => netChange && netChange());
  window.addEventListener("offline", () => netChange && netChange());
  // Opening 3D starts looking straight down, like the flat map, and tilts up to the mountains and the sky (the way
  // Outmap does it, alex 2026-10-25 "I really like the 3d map like that"): 70 degrees shows the horizon, it was 60.
  // Coming back to 3D tilts to where it was left.
  const TILT = 70, TILT_MS = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900;
  let tilt = TILT, tiltEnd = 0;
  // Far out (a whole region on screen) the tilt stays lower: at 70° the view ran to the horizon, Prince George from
  // Squamish, and the first 3D open fetched ~7 MB of mountain heights for it on a phone's 4G (alex 2026-11-09: "took so
  // long to load"). Zoomed in as usual, the usual tilt.
  const WIDE_Z = 9, WIDE_TILT = 50;
  const tiltUp = () => { if (!gl) return; tiltEnd = Date.now() + TILT_MS + 100; let p = searchTilt ? Math.min(tilt, 55) : tilt; if (gl.getZoom() < WIDE_Z) p = Math.min(p, WIDE_TILT); searchTilt = false; gl.easeTo({ pitch: p, duration: TILT_MS, easing: (t) => 1 - (1 - t) ** 3 }); };
  let airHits = false;        // a line in hits is drawn in the air (lifts.js air3d)
  let hits = [];              // Leaflet layers that react to clicks, by index (the "id" of the 3D hit lines)
  let hitParts = [];          // their lines as [lng, lat] points, same index (nearestHit)
  let hitAreas = [];          // filled areas (fill3d) that react to clicks: { l, polys } ([lng, lat] rings), tapped anywhere inside
  let hitDots = [];           // round markers that react to clicks (huts in Skiing...): { l, c: [lng, lat], r }
  let dashLayers = new Set(); // dashed line layers made so far, one per dash pattern
  let drawn = false;          // trails copied at least once
  let last2d = null;          // the flat map's view as the 3D map last set it
  let syncing = 0;            // >0 while one map is moving the other, so the moves don't echo back

  const css = document.createElement("style");
  css.textContent = `
#map3d { position: absolute; inset: 0; z-index: 450; background: #9fb3c8; }
.mapwrap.is3d #basemap, .mapwrap.is3d #mapNote { display: none; }
#map.is3d .leaflet-pane, #map.is3d .leaflet-control-zoom, #map.is3d .leaflet-control-attribution { visibility: hidden; }
.map-tools #btn3d.on { background: var(--fg); border-color: var(--fg); color: var(--panel); }
/* Gloves (app review 2026-11-02): zoom, compass and Summer/Winter/Live were 29 pt, Apple asks for 44. */
@media (pointer: coarse) { #map3d .maplibregl-ctrl-group button { height: 40px; min-width: 40px; } }
#map3d .maplibregl-popup-content { background: var(--panel); color: var(--fg); font: 600 .85rem var(--font-body, system-ui); padding: 4px 8px; border-radius: 6px; }
#map3d .maplibregl-popup-tip { display: none; }
#map3d .g3-wait { position: absolute; left: 50%; top: 38%; transform: translateX(-50%); z-index: 2; pointer-events: none; padding: 8px 14px; border-radius: 999px; background: rgba(15,30,25,.78); color: #fff; font: 600 .9rem var(--font-body, system-ui); white-space: nowrap; }
#map3d .maplibregl-marker.tf-crowd { visibility: hidden !important; pointer-events: none; }
.maplibregl-marker.tf-off { display: none !important; }
#map3d .maplibregl-ctrl-bottom-right { margin-bottom: 6px; }
/* The photo switch's words are dark on MapLibre's white box in every theme: with the app in dark mode they took the
   page's white text and the box read as empty (alex's screenshot 2026-12-08, above the zoom buttons). */
#map3d .maplibregl-ctrl-group button { color: #1d2a24; }
/* Phones: the photo switch folds to the picked one, with a small mark that there are more. On Map or ADV topo (no button
   of their own here) it folds to Topo, unpicked, so it can still be opened. */
#map3d .g3-styles:not(.open) > button:not([data-on]) { display: none !important; }
#map3d .g3-styles.none-on:not(.open) > button:last-of-type { display: block !important; }
#map3d .g3-styles:not(.open) > button[data-on]::after { content: ""; display: inline-block; margin-left: 6px; vertical-align: middle; border: 4px solid transparent; border-top-color: currentColor; border-bottom-width: 0; }
/* Phones: above the sheet like the flat map's buttons; the zoom/compass box was half under it (alex's recording 2026-11-05). */
/* Never higher than 330 px under the top of the map, so with the sheet up half way they don't climb into the top buttons.
   (A fixed 200 px cap hid Skiing's Winter switch under its taller peek, with Today's avalanche rating: test 2026-11-29.) */
@media (max-width: 760px) { #map3d .maplibregl-ctrl-bottom-right { bottom: min(var(--sheet-vis, 0px), max(0px, calc(100% - 330px))); transition: bottom .28s cubic-bezier(.2, .8, .2, 1); } }`;
  document.head.append(css);

  function loadLib() {
    if (window.maplibregl) return Promise.resolve();
    if (libLoading) return libLoading;
    const link = document.createElement("link");
    link.rel = "stylesheet"; link.href = LIB + ".css";
    document.head.append(link);
    // The flat map's loader (index.html) when it's there, so the library is never loaded twice at once: a second copy
    // replaced the first, and what was set up on it (ADV topo's dirt roads, elevation lines) was lost in 3D.
    if (window.tfLoadMaplibre) return (libLoading = window.tfLoadMaplibre().catch(() => { libLoading = null; throw new Error("3D map library didn't load"); }));
    libLoading = new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = LIB + ".js"; s.onload = ok; s.onerror = () => { libLoading = null; fail(new Error("3D map library didn't load")); };
      document.head.append(s);
    });
    return libLoading;
  }
  // The 3D library (about 1 MB) is downloaded, not run, once the app has settled, so the first ⛰ 3D tap doesn't wait
  // on the network (alex 2026-10-25: "I want the app go as quick as this", Outmap's 3D comes up at once). The
  // service worker and the browser keep it; running it waits for the tap.
  // On the website, the heights under the view come with it (the tilt waits for the one under the middle, then the ground; 2 s target,
  // alex 2026-11-30): the 3 by 3 Mapterhorn tiles around the middle, at the zoom the 3D map opens at (512 px tiles,
  // one zoom under the flat map's). The browser keeps them for the 3D map's own download of the same address.
  // Not in the iPhone and Android apps (their 3D map is the phone's own, with its own heights) nor with Data Saver on.
  const demAhead = () => {
    const m = window.tfLeaflet, C = window.Capacitor;
    if (!m || !m.getCenter || (C && C.isNativePlatform && C.isNativePlatform()) || (navigator.connection && navigator.connection.saveData)) return;
    const c = m.getCenter(), z = Math.max(5, Math.min(16, Math.floor(m.getZoom() - 1))), n = 2 ** z;
    const x0 = Math.floor(((c.lng + 180) / 360) * n), r = (c.lat * Math.PI) / 180;
    const y0 = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const x = (x0 + dx + n) % n, y = y0 + dy;
      if (y >= 0 && y < n) fetch(MAPTERHORN(z, x, y)).catch(() => null);
    }
  };
  const prefetch = () => { if (window.maplibregl || libLoading) return; [".js", ".css"].forEach((x) => fetch(LIB + x, { mode: "no-cors" }).catch(() => null)); if (navigator.onLine !== false) demAhead(); };
  // A first open: not behind the welcome screens, where it raced the picked sport's own files (Skiing's 3D loads it then anyway).
  // 3 s after the page loaded and the phone is idle (8 s before 2026-11-30: a 3D tap in the first seconds waited for it).
  const idlePrefetch = () => setTimeout(() => (window.requestIdleCallback || setTimeout)(prefetch), 3000);
  addEventListener("load", () => (window.tfWelcome && window.tfWelcome.pending ? document.addEventListener("tf:welcomed", idlePrefetch, { once: true }) : idlePrefetch()), { once: true });

  // ---------- copy what the 2D map shows ----------
  const ll = (p) => [p.lng, p.lat];
  function circleRing(c, m) {
    const pts = [], dLat = m / 110540, dLng = m / (111320 * Math.cos((c.lat * Math.PI) / 180));
    for (let i = 0; i <= 64; i++) { const a = (i / 64) * 2 * Math.PI; pts.push([c.lng + dLng * Math.cos(a), c.lat + dLat * Math.sin(a)]); }
    return pts;
  }
  // Leaflet dashes are in pixels, MapLibre's in line widths.
  const dashKey = (d, w) => String(d).trim().split(/[\s,]+/).map((n) => Math.max(0.1, +n / Math.max(w, 1)).toFixed(2)).join(",");
  // Dotted lines (unofficial trails: round dots in the trail's colour) vanish against the photos at 2D size, so in 3D the
  // dots are bigger and closer together, on a dark see-through band that keeps them reading as one trail.
  const DOT_GROW = 1.3, DOT_STEP = 2.2, DOT_BAND = 2.5;
  const dotKey = (d, w) => { const n = String(d).trim().split(/[\s,]+/).map(Number); return n.length === 2 && n[0] <= 1 ? "dot:" + (n[0] + n[1]) + ":" + w : ""; };

  function snapshot() {
    const lines = [], dots = [], hitLines = [], names = [], fills = [], pinDots = [], towers = [];
    pinLayers = [];
    hits = []; hitParts = []; hitDots = []; hitAreas = []; airHits = false;
    let k = 0, pinOrder = 0;   // (pins: their own count, as tf3dPins, so the same pin stays on top either way)
    // A trail's details are open: the other trail lines fade, as in 2D.
    const focus = map.getContainer().classList.contains("trail-focus");
    const faded = (o) => focus && o.renderer && /^(allTrails|boxTrails)$/.test(o.renderer.options.pane);
    // Phones: only the trails around the view (the whole region is ~10,000 lines and 4-5 MB each copy, which the
    // 3D map keeps a tiled index of); they're copied again after each move.
    const near = PHONE && map.getBounds().pad(2);
    copiedNear = near;
    // Lines in a pane the 2D map hides (MTB-only layers like ✓ Ridden in Skiing and Hunting) stay off the 3D map too.
    const hidden = new Map(), altSport = document.body.classList.contains("sport-alt");
    const paneHidden = (o) => {
      const name = (o.renderer && o.renderer.options.pane) || o.pane || "overlayPane";
      if (!hidden.has(name)) { const el = map.getPane(name); hidden.set(name, !!el && getComputedStyle(el).display === "none"); }
      return hidden.get(name);
    };
    map.eachLayer((l) => {
      if (!(l instanceof L.Path) || paneHidden(l.options)) return;
      if (near) { const bb = l.getBounds ? l.getBounds() : L.latLngBounds([l.getLatLng()]); if (!bb.isValid() || !near.intersects(bb)) return; }
      const o = l.options, order = k++;
      if (l instanceof L.CircleMarker && !(l instanceof L.Circle)) {
        // A dot that opens something when tapped in 2D (a hut in Skiing) opens it in 3D too (alex 2026-10-24).
        if (o.interactive !== false && l.listens("click")) hitDots.push({ l, c: ll(l.getLatLng()), r: l.getRadius() + (o.weight || 0) });
        // A named dot (a hut) gets its name beside it once zoomed in to its labelZoom, like the trail names.
        // A pin's (tfPinDot) name sits farther from its point, clear of the bigger square, and each pin keeps its own even
        // when another has the same words (two snow stations at "120 cm").
        if (o.label) { const p = ll(l.getLatLng()); names.push({ n: o.label, c: o.fillColor || o.color, o: 1, s: -1e9, z: o.labelZoom || 12, p, dot: o.pin3d ? (o.pin3d.i === "hut" ? 3 : 2) : 1, id: o.pin3d ? o.label + "@" + p : "" }); }
        // A point the flat map draws as its pin (line-icons.js tfPinDot: Japan's camper stops, snow stations, huts) is the
        // same pin here, not a round dot (alex 2026-12-12: "why in japan i still see dot?").
        if (o.pin3d && o.pin3d.i) { pinLayers.push(l); const f = pinFeat(l, pinOrder++); if (f) pinDots.push(f); return; }
        dots.push({ type: "Feature", geometry: { type: "Point", coordinates: ll(l.getLatLng()) },
          properties: { r: l.getRadius(), c: o.color, w: o.stroke === false ? 0 : o.weight,   /* no outline on a shadow dot */ f: o.fillColor || o.color, fo: o.fillOpacity, k: order } });
        return;
      }
      let parts;
      if (l instanceof L.Circle) parts = [circleRing(l.getLatLng(), l.getRadius())];
      else {
        let lls = l.getLatLngs();
        if (!lls.length) return;
        if (!Array.isArray(lls[0])) lls = [lls];
        else if (Array.isArray(lls[0][0])) lls = lls.flat();   // multi-polygons
        parts = lls.map((p) => p.map(ll));
        if (l instanceof L.Polygon) parts.forEach((p) => p.length && p.push(p[0]));
        // An area that asks for it (fill3d: uphill.js closed areas, alex 2026-12-03 "should we fill it with red?") keeps
        // its fill in 3D, draped on the ground under the lines, as on the flat map and native 3D.
        if (o.fill3d && l instanceof L.Polygon && o.fill !== false && o.fillOpacity > 0) {
          const raw = l.getLatLngs(), polys = Array.isArray(raw[0]) && Array.isArray(raw[0][0]) ? raw : [raw];
          // (an area whose outer ring is too short is left out whole: a hole must never become the filled part)
          const coordinates = polys.map((pg) => pg.map((ring) => { const q = ring.map(ll); if (q.length) q.push(q[0]); return q; }))
            .filter((pg) => pg.length && pg[0].length > 3).map((pg) => pg.filter((q) => q.length > 3));
          if (coordinates.length) {
            fills.push({ type: "Feature", geometry: { type: "MultiPolygon", coordinates }, properties: { f: o.fillColor || o.color, fo: Math.min(1, +o.fillOpacity) * (faded(o) ? 0.6 : 1) } });
            if (o.interactive !== false && l.listens("click")) hitAreas.push({ l, polys: coordinates });
          }
        }
      }
      // A lift drawn in the air (lifts.js air3d, alex 2026-12-13: Peak 2 Peak): each point carries its height above sea
      // as a third number, which the crisp lines draw at (never under the ground), and its towers stand up to it.
      if (Array.isArray(o.air3d) && parts.length === 1 && parts[0].length === o.air3d.length) {
        parts = [parts[0].map((c, i) => [c[0], c[1], +o.air3d[i] || 0])];
        // Towers from their foot (or the ground drawn, if higher) to the cable, and cabins hanging under it: drawn as
        // short upright lines, a light edge under a dark middle (the lifts' own look), at their real heights.
        // mz: from that zoom only (the cabins, 157 m apart, would run together farther out).
        const up = (x, y, z0, z1, c, w, kk, mz) => towers.push({ type: "Feature", geometry: { type: "MultiLineString", coordinates: [[[x, y, z0], [x + 1e-7, y, z1]]] },
          properties: { c, w: w * LINE_SCALE, o: faded(o) ? 0.6 : 1, k: kk, d: "", mz } });
        if (o.stroke && o.opacity > 0) {
          // (alex 2026-12-19 "more a realistic line": every Whistler Blackcomb lift, towers with their cross-arm,
          // chairs on chairlifts and cabins on gondolas, each its own size; Peak 2 Peak's cabins are the big ones)
          const p0 = parts[0][0], p1 = parts[0][parts[0].length - 1], kx = Math.cos((p0[1] * Math.PI) / 180);
          const ex = (p1[0] - p0[0]) * kx, ey = p1[1] - p0[1], el = Math.hypot(ex, ey) || 1;
          const kd = o.airKind || "big", chair = kd === "chair", arm = (chair ? 3.5 : 4) / 111320;   // half the cross-arm (m)
          const ax = (-ey / el) * arm / kx, ay = (ex / el) * arm;
          for (const t of o.airTowers || []) {
            up(t[0], t[1], t[3], t[2] + 2, "#fff", 6, order - 0.6, 11.5); up(t[0], t[1], t[3], t[2], "#2f363c", 3.5, order - 0.5, 11.5);
            towers.push({ type: "Feature", geometry: { type: "MultiLineString", coordinates: [[[t[0] - ax, t[1] - ay, t[2] - 0.5], [t[0] + ax, t[1] + ay, t[2] - 0.5]]] },
              properties: { c: "#2f363c", w: 3 * LINE_SCALE, o: faded(o) ? 0.6 : 1, k: order - 0.4, d: "", mz: 13.5 } });
          }
          for (const c of o.airCabins || []) {
            if (chair) {
              up(c[0], c[1], c[2] - 3.4, c[2], "#2f363c", 1.2, order + 0.1, 14.5);            // the hanger
              up(c[0], c[1], c[2] - 4.4, c[2] - 3.2, "#2f363c", 5, order + 0.2, 14.5);        // the chair
            } else if (kd === "cabin") {
              up(c[0], c[1], c[2] - 2.6, c[2], "#2f363c", 1.2, order + 0.1, 14);             // the hanger
              up(c[0], c[1], c[2] - 5.6, c[2] - 2.4, "#2f363c", 5.5, order + 0.2, 14);       // the cabin, its dark edge
              up(c[0], c[1], c[2] - 5.2, c[2] - 2.8, "#e9ecef", 3.8, order + 0.3, 14);       // and light sides
            } else {
              up(c[0], c[1], c[2] - 6, c[2], "#2f363c", 1.5, order + 0.1, 13);                 // the hanger
              up(c[0], c[1], c[2] - 12, c[2] - 5.5, "#2f363c", 9, order + 0.2, 13);          // the cabin, its dark edge
              up(c[0], c[1], c[2] - 11.2, c[2] - 6.3, "#e9ecef", 6.5, order + 0.3, 13);      // and light sides
            }
          }
        }
      }
      parts = parts.filter((p) => p.length > 1);
      if (!parts.length) return;
      const geometry = { type: "MultiLineString", coordinates: parts };
      if (o.interactive !== false && l.listens("click")) {
        hits.push(l); hitParts.push(parts);
        // A line in the air takes its taps where it's drawn (nearestHit airOnly), never on the ground under it.
        if (parts[0][0][2] != null) airHits = true;
        else hitLines.push({ type: "Feature", geometry, properties: { i: hits.length - 1, w: Math.max(o.weight || 3, TOUCH ? 24 : 14) } });
      }
      if (!o.stroke || !(o.opacity > 0)) return;
      lines.push({ type: "Feature", geometry, properties: { c: o.color, w: o.weight * LINE_SCALE, o: faded(o) ? o.opacity * 0.6 : o.opacity, k: order + (o.z3d || 0) * 1e6,   /* z3d: a line drawn under or over the rest (hike edges, the open hike) */ d: o.dashArray ? (o.lineCap === "round" && dotKey(o.dashArray, o.weight)) || dashKey(o.dashArray, o.weight) : "",
      } });
      // MTB trail names stay off the 3D map in the other sports, as the 2D map hides them there (alex 2026-11-02:
      // bike trail names over Whistler in Skiing 3D read as clutter to a skier).
      if (o.label && !(altSport && o.renderer && /^(allTrails|boxTrails|newTrails)$/.test(o.renderer.options.pane)))
        nameSpots(o.label, parts, o.color, faded(o) ? o.opacity * 0.6 : o.opacity, names);
    });
    return { lines, dots, hitLines, names, fills, pinDots, towers };
  }
  // A point drawn as its pin (tfPinDot), as the 3D map's pin; null while it's hidden (a hut under its big pin).
  // Put beside another pin (o: its move on the screen, in pixels) or left out in a group (pinSpread3d below).
  function pinFeat(l, order) {
    const o = l.options, q = o.pin3d, st = pinState.get(l);
    if (!o.fillOpacity || (st && st.hide)) return null;
    const properties = { im: `tfpd:${q.i}:${q.c}:${q.s}:${q.on ? 1 : 0}`, k: order + (q.on ? 1e6 : 0) };
    if (st && st.shift) properties.o = [Math.round(st.shift.dx), Math.round(st.shift.dy)];
    return { type: "Feature", geometry: { type: "Point", coordinates: ll(l.getLatLng()) }, properties };
  }
  let pinLayers = [];               // the flat map's pins drawn in "pindots" (tfPinDot), as last copied
  let pinState = new WeakMap();     // pin -> { shift, hide } on the 3D map's screen (pinSpread3d)
  // Only the pins sent again (winter.js: a hut's small pin hidden or shown again under its big one), without copying
  // every line as a full sync does.
  window.tf3dPins = () => {
    if (!on || !gl || !gl.getSource("pindots")) return;
    const out = [], panes = new Map(), near = PHONE && copiedNear;
    let k = 0;
    pinLayers = [];
    map.eachLayer((l) => {
      if (!(l instanceof L.CircleMarker) || !l.options.pin3d) return;
      const name = (l.options.renderer && l.options.renderer.options.pane) || l.options.pane || "overlayPane";
      if (!panes.has(name)) { const el = map.getPane(name); panes.set(name, !!el && getComputedStyle(el).display === "none"); }
      if (panes.get(name) || (near && !near.contains(l.getLatLng()))) return;
      pinLayers.push(l);
      const f = pinFeat(l, k++);
      if (f) out.push(f);
    });
    pinImages(out); sendData("pindots", out);
  };
  // Each pin's picture, made once per look (line-icons.js tfPinPic) before its pins are sent.
  function pinImages(feats) {
    for (const f of feats) {
      const im = f.properties.im;
      if (gl.hasImage(im)) continue;
      const [, i, c, side, on] = im.split(":"), cv = window.tfPinPic ? window.tfPinPic(i, c, +side, on === "1") : null;
      if (cv) try { gl.addImage(im, cv.getContext("2d").getImageData(0, 0, cv.width, cv.height), { pixelRatio: cv.width / (+side + 2 * (window.tfPinPad || 3)) }); } catch {}   // (tfPinCanvas's margin on each side: 3 on an older cached line-icons.js)
    }
  }

  // Trail names (layer "trail-names"), each name once on the screen, as on the flat map (alex 2026-10-26: "I want
  // to see the names just ones by trail"). Every named line gives spots every NAME_STEP metres (one in the middle
  // of a shorter line); after each move the spot nearest the middle of the screen is kept for each name.
  // Names written along the lines themselves (MapLibre line labels) were mostly left out: a twisty trail, or a
  // short piece of one, has no stretch straight and long enough to hold the name (Cheakamus: 1 name in 3D, 12 in 2D).
  const NAME_STEP = 250;
  let nameCands = [];
  function nameSpots(n, parts, c, o, out) {
    const kx = Math.cos((parts[0][0][1] * Math.PI) / 180) * 111320;
    for (const pts of parts) {
      const d = [0];
      for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * kx, (pts[i][1] - pts[i - 1][1]) * 110540));
      const len = d[d.length - 1], at = [];
      if (len < NAME_STEP) at.push(len / 2); else for (let m = NAME_STEP / 2; m < len; m += NAME_STEP) at.push(m);
      let i = 1;
      for (const m of at) {
        while (i < d.length - 1 && d[i] < m) i++;
        const t = d[i] > d[i - 1] ? (m - d[i - 1]) / (d[i] - d[i - 1]) : 0;
        out.push({ n, c, o, s: -len, p: [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t] });
      }
    }
  }
  const nameKey = (n) => String(n).toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9à-ÿ']+/g, " ").trim();
  function placeNames() {
    const src = gl && gl.getSource("trailNames");
    if (!src) return;
    const cv = gl.getCanvas(), w = cv.clientWidth, h = cv.clientHeight, m = 0.06, box = gl.getBounds(), best = new Map();
    // A route's name is left out where a slackcountry pin already names the same line ("DOA (Down, Over, and Around)"
    // under "DOA", "Body Bag Bowl" under "Body Bag": alex 2026-11-05, the Spearhead read as over packed).
    const pinned = (window.tfSlack && window.tfSlack.names ? window.tfSlack.names() : []).map(nameKey).filter((x) => x.length > 2);
    const same = new Map();
    const dup = (n) => { if (!pinned.length) return false; let v = same.get(n); if (v === undefined) { const a = nameKey(n); v = pinned.some((b) => a === b || a.startsWith(b + " ") || b.startsWith(a + " ")); same.set(n, v); } return v; };
    if (gl.getZoom() >= 12) for (const k of nameCands) {
      if (!box.contains(k.p) || (k.z && gl.getZoom() < k.z) || dup(k.n)) continue;
      const q = gl.project(k.p);
      if (!(q.x > w * m && q.x < w * (1 - m) && q.y > h * m && q.y < h * (1 - m))) continue;
      const key = k.id || k.n, dd = (q.x - w / 2) ** 2 + (q.y - h / 2) ** 2, b = best.get(key);
      if (!b || dd < b.dd) best.set(key, { k, dd });
    }
    // At most about as many names as the flat map shows, with room around each, longest trails first (alex 2026-11-05,
    // "see if anything else is too crowded": MTB 3D over Whistler wrote ~45 trail names, the far ones in a pile).
    const cap = Math.round(20 * Math.max(1, (w * h) / (390 * 650))), put = [];
    for (const v of [...best.values()].sort((a, b) => a.k.s - b.k.s)) {
      if (put.length >= cap) { best.delete(v.k.id || v.k.n); continue; }
      const q = gl.project(v.k.p), half = String(v.k.n).length * 3.4 + 8;
      if (put.some((o) => Math.abs(o.x - q.x) < half + o.half && Math.abs(o.y - q.y) < 24)) { best.delete(v.k.id || v.k.n); continue; }
      put.push({ x: q.x, y: q.y, half });
    }
    src.setData({ type: "FeatureCollection", features: [...best.values()].map(({ k }) =>
      ({ type: "Feature", geometry: { type: "Point", coordinates: k.p }, properties: { n: k.n, c: k.c, o: k.o, s: k.s, dot: k.dot || 0 } })) });
  }

  function ensureDashLayer(d) {
    const id = "dash:" + d;
    if (dashLayers.has(id)) return;
    dashLayers.add(id);
    if (d.startsWith("dot:")) {
      // A zero-length dash with round caps draws a dot as wide as the line; dashes count in line widths.
      const w = +d.split(":")[2], dot = w * LINE_SCALE * DOT_GROW;
      const line = (lid, paint) => gl.addLayer({ id: lid, type: "line", source: "lines", filter: ["==", ["get", "d"], d],
        layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "k"] }, paint }, "hits");
      line(id + ":band", { "line-color": "#14201a", "line-width": dot + DOT_BAND, "line-opacity": ["*", ["get", "o"], 0.55] });
      line(id, { "line-color": ["get", "c"], "line-width": dot, "line-opacity": ["get", "o"], "line-dasharray": [0, DOT_STEP] });
      return;
    }
    gl.addLayer({ id, type: "line", source: "lines", filter: ["==", ["get", "d"], d],
      layout: { "line-sort-key": ["get", "k"] },
      paint: { "line-color": ["get", "c"], "line-width": ["get", "w"], "line-opacity": ["get", "o"], "line-dasharray": d.split(",").map(Number) } }, "hits");
  }

  // ---------- crisp lines (alex 2026-11-07: "Highlighted line are a bit blurry") ----------
  // MapLibre paints line layers into the same paint buffers as the photos and drapes them over the mountains, so on
  // phones (1024 px buffers, see phone memory) a route line came out as soft and wide as the ground photo under it,
  // with a fuzzy dark rim. The trail and route lines are drawn here instead, on top of the mountains, at the
  // screen's own sharpness: each point sits at the height of the ground actually drawn there (the same pieces of
  // terrain, same grid), hidden behind ridges like the ground. No extra paint buffers: the layer comes after the
  // draped ones. Widths are the 2D widths at the middle of the screen, a little wider nearer and narrower farther.
  // The draped copies ("lines", "dash:*") stay as they were, hidden, and come back if this can't run (no WebGL
  // feature, globe view, a MapLibre surprise).
  const CRISP_STEP = 18;        // metres between points along a line (the terrain grid is ~12-25 m up close)
  const CRISP_MAX = 40000;      // points at most in one build (~6 MB of line data on the graphics card); longer lines get coarser steps
  const CRISP_PULL = 0.004;     // lines drawn 0.4% nearer the eye than the ground (20 m at 5 km), so slopes don't cut them
  // How far from the camera lines are drawn (alex 2026-11-10, tilted Skiing 3D near Pemberton: runs near Merritt drawn
  // as pink specks on the horizon, "do we need to see the line that far?"). Out to CRISP_FAR_K times the camera's
  // distance to the middle of the view (so straight down the whole screen still has its lines), never under
  // CRISP_FAR_MIN; they fade out over the last CRISP_FADE of that. Lines past it aren't built at all: less work after
  // each move, and the near lines get the points the far ones used to take (CRISP_MAX).
  const CRISP_FAR_K = 1.6, CRISP_FAR_MIN = 20000, CRISP_FADE = 0.3;
  let crispFeats = [], crispOn = false, crispBuildT = 0, crispBox = null;
  const crispColors = new Map();
  const crispCtx = document.createElement("canvas").getContext("2d");
  function crispColor(c) {
    let v = crispColors.get(c);
    if (v) return v;
    crispCtx.fillStyle = "#000"; crispCtx.fillStyle = String(c || "#000");
    const s = crispCtx.fillStyle;   // "#rrggbb" or "rgba(r, g, b, a)"
    if (s[0] === "#") v = [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16), 1];
    else { const n = s.match(/[\d.]+/g).map(Number); v = [n[0], n[1], n[2], n.length > 3 ? n[3] : 1]; }
    crispColors.set(c, v);
    return v;
  }
  // The copied lines as what to draw: [{ parts, bb, c: [r,g,b,a], w, dash, gap, kind }] in drawing order.
  // kind 0 solid, 1 dashed (dash/gap in line widths), 2 round dots (gap = dot step in widths).
  function crispPrep(lines) {
    const out = [];
    for (const f of [...lines].sort((a, b) => a.properties.k - b.properties.k)) {
      const p = f.properties, parts = f.geometry.coordinates;
      let w = 180, s = 90, e = -180, n = -90;
      for (const q of parts) for (const [x, y] of q) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
      const bb = [w, s, e, n], col = crispColor(p.c), o = p.o == null ? 1 : p.o;
      if (String(p.d).startsWith("dot:")) {
        const [, , lw] = String(p.d).split(":").map(Number), dot = lw * LINE_SCALE * DOT_GROW;
        out.push({ parts, bb, c: [20, 32, 26, col[3] * o * 0.55], w: dot + DOT_BAND, dash: 0, gap: 0, kind: 0 });
        out.push({ parts, bb, c: [col[0], col[1], col[2], col[3] * o], w: dot, dash: 0, gap: DOT_STEP, kind: 2 });
      } else if (p.d) {
        const d = String(p.d).split(",").map(Number);
        out.push({ parts, bb, c: [col[0], col[1], col[2], col[3] * o], w: p.w, dash: d[0] || 1, gap: d[1] || 1, kind: 1 });
      } else out.push({ parts, bb, c: [col[0], col[1], col[2], col[3] * o], w: p.w, dash: 0, gap: 0, kind: 0, mz: p.mz || 0 });
    }
    return out;
  }
  // Height of the ground as drawn: the terrain piece on screen that holds the point, read on its 128 x 128 grid
  // and blended across the grid square like the drawn mesh. Off the drawn pieces: the best height known.
  // Kept between builds (see crispHeights and crispBuild): the height grids, and the arrays a build fills. Only grown,
  // never made again for each build; what's handed to the graphics card is a copy, so refilling them is safe.
  const crispGridPool = [];
  let crispGridUsed = null, crispVerts = null, crispIdx = null, crispPts = null;
  function crispGridsBack() {
    if (!crispGridUsed) return;
    for (const e of crispGridUsed.values()) if (crispGridPool.length < 300) crispGridPool.push(e.a);
    crispGridUsed = null;
  }
  // Let go of them all (lighten: the 3D map put away or the app in the background).
  function crispRelease() { crispStop(); crispGridPool.length = 0; crispVerts = crispIdx = crispPts = null; }
  function crispHeights() {
    const terrain = gl.terrain, tm = terrain && terrain.tileManager;
    if (!tm) return null;
    // Pieces by zoom, then by y * 2^z + x: a number, not a "z/x/y" text made for every point at every zoom (that was
    // most of a build's throwaway memory, ~15 MB each time, measured 2026-11-11).
    const mesh = terrain.meshSize || 128, byZ = [];
    let zMin = 99, zMax = -1;
    for (const t of tm.getRenderableTiles()) {
      const c = t.tileID.canonical;
      (byZ[c.z] || (byZ[c.z] = new Map())).set(c.y * 2 ** c.z + c.x, t.tileID);
      zMin = Math.min(zMin, c.z); zMax = Math.max(zMax, c.z);
    }
    // The height tiles downloaded so far, by z/x/y (MapLibre internals: none found just means height 0 off the view).
    const dems = new Map();
    let demMin = 99, demMax = -1;
    try {
      for (const t of Object.values(tm.tileManager._tiles || {})) {
        if (!t.dem || !t.tileID) continue;
        const c = t.tileID.canonical;
        dems.set(c.z + "/" + c.x + "/" + c.y, t.dem); demMin = Math.min(demMin, c.z); demMax = Math.max(demMax, c.z);
      }
    } catch {}
    // A height tile's height at mercator x, y (bilinear between its pixels, as MapLibre reads it), exaggerated.
    const ex = terrain.exaggeration || 1;
    const demAt = (dem, c, mx, my) => {
      const n = 2 ** c.z, fx = (mx * n - c.x) * dem.dim, fy = (my * n - c.y) * dem.dim;
      const x0 = Math.max(-1, Math.min(dem.dim - 1, Math.floor(fx))), y0 = Math.max(-1, Math.min(dem.dim - 1, Math.floor(fy))), u = fx - x0, v = fy - y0;
      return (dem.get(x0, y0) * (1 - u) * (1 - v) + dem.get(x0 + 1, y0) * u * (1 - v) + dem.get(x0, y0 + 1) * (1 - u) * v + dem.get(x0 + 1, y0 + 1) * u * v) * ex;
    };
    // Heights read once per grid corner per terrain piece (each corner serves many points), from the height tile
    // that piece is drawn with. Read straight from the tile's data: MapLibre's own lookup sets up a graphics texture
    // per piece as it goes (a build took up to 1.8 s with it, measured).
    // The grids come from a pool kept between builds (crispGridPool): a new one for each of the ~250 terrain pieces
    // every build made ~18 MB of throwaway memory each time, 20-40 builds a minute while looking around, and the
    // iPhone app restarted in Skiing 3D (alex 2026-11-11). crispBuild gives them back when it's done.
    const grids = new Map(), G = mesh + 1;
    crispGridUsed = grids;
    const at = (id, gx, gy) => {
      let e = grids.get(id.key);
      if (!e) {
        let src = null;
        try { src = tm.getSourceTile(id, true); } catch {}
        let a = crispGridPool.pop();
        if (!a || a.length !== G * G) a = new Float32Array(G * G);
        a.fill(NaN);
        e = { a, dem: src && src.dem, c: src && src.tileID && src.tileID.canonical };
        grids.set(id.key, e);
      }
      if (!e.dem) return 0;
      let v = e.a[gy * G + gx];
      if (v !== v) { const c = id.canonical, n = 2 ** c.z; v = demAt(e.dem, e.c, (c.x + gx / mesh) / n, (c.y + gy / mesh) / n); e.a[gy * G + gx] = v; }
      return v;
    };
    return (mx, my, lng, lat) => {   // mercator x, y in 0..1
      for (let z = zMax; z >= zMin; z--) {
        const m = byZ[z];
        if (!m) continue;
        const n = 2 ** z, tx = Math.floor(mx * n), ty = Math.floor(my * n), id = m.get(ty * n + tx);
        if (!id) continue;
        const fx = (mx * n - tx) * mesh, fy = (my * n - ty) * mesh, gx = Math.min(mesh - 1, Math.floor(fx)), gy = Math.min(mesh - 1, Math.floor(fy));
        const u = fx - gx, v = fy - gy;
        // The mesh's two triangles per square: (0,0)-(0,1)-(1,1) and (0,0)-(1,1)-(1,0).
        const h00 = at(id, gx, gy), h11 = at(id, gx + 1, gy + 1);
        if (v >= u) { const h01 = at(id, gx, gy + 1); return h00 + (h11 - h01) * u + (h01 - h00) * v; }
        const h10 = at(id, gx + 1, gy); return h00 + (h10 - h00) * u + (h11 - h10) * v;
      }
      // Off the drawn pieces (just outside the view): the finest height tile downloaded there.
      for (let z = demMax; z >= demMin; z--) {
        const n = 2 ** z, dem = dems.get(z + "/" + Math.floor(mx * n) + "/" + Math.floor(my * n));
        if (dem) return demAt(dem, { z, x: Math.floor(mx * n), y: Math.floor(my * n) }, mx, my);
      }
      return 0;
    };
  }
  // The lines in and around the view as triangles: every point twice (one per side), with the points before and
  // after it so the shader can turn the line's width to face the screen.
  const CRISP_FLOATS = 18;   // pos 3, prev 3, next 3, side 1, dist 1, colour 4 (0..1), width 1, dash 1, gap 1... kind packed in side
  // Built a few milliseconds at a time between frames (CRISP_SLICE_MS), never in one go: on alex's computer one build
  // took 89 ms, a stop in the turn that began right after a pause (lag check recording 2026-12-10). A move stops the
  // build; the move's end builds again. The lines already on the map stay until the new ones are uploaded.
  const CRISP_SLICE_MS = 6;
  let crispJob = null;
  function crispStop() { if (crispJob) crispJob.stop(); }
  function crispBuild() {
    crispBuildT = 0;
    // One already being built (map still): it finishes, then one more is built with what changed since. Starting over
    // each time would never finish while height tiles and trails keep arriving (each asks for a build).
    if (crispJob && gl && !gl.isMoving()) { crispJob.again = true; return; }
    crispStop();
    const L3 = crispLayer, t0 = performance.now();
    if (!crispOn || !gl || !L3.glc || !on) return;   // 3D switched off: nothing to build (back on builds again)
    if (gl.isMoving()) return;   // never while a finger moves the map: the move's end builds again
    const height = gl.terrain && crispHeights();
    if (!height) { L3.count = 0; crispDraped(true); return; }   // no mountains: the draped lines are right
    const it = crispFill(L3, height, t0);
    let over = false, work = 0, longest = 0, slices = 0;
    const job = { stop() { if (over) return; over = true; crispGridsBack(); if (crispJob === job) crispJob = null; } };
    crispJob = job;
    const slice = () => {
      if (over) return;
      if (!crispOn || !gl || !on || gl.isMoving()) return job.stop();
      const start = performance.now(), end = start + CRISP_SLICE_MS;
      let done = false;
      try {
        for (;;) {
          if (it.next().done) { done = true; break; }
          if (performance.now() >= end) break;
        }
      } catch (e) { job.stop(); throw e; }
      const ms = performance.now() - start;
      work += ms; longest = Math.max(longest, ms); slices++;
      if (!done) return void setTimeout(slice, 0);
      // For tests: the build's own time without the waits between slices, its longest slice, and how many.
      const k = crispLayer.took && crispLayer.took[crispLayer.took.length - 1];
      if (k) { k[0] = Math.max(0, Math.round(work) - k[1] - k[2]); k[4] = Math.round(longest); k[5] = slices; }
      job.stop();
      if (job.again) crispSoon(0);
    };
    slice();
  }
  function* crispFill(L3, height, t0) {
    const b = gl.getBounds(), pad = 0.35;
    const dx = (b.getEast() - b.getWest()) * pad, dy = (b.getNorth() - b.getSouth()) * pad;
    const box = [b.getWest() - dx, b.getSouth() - dy, b.getEast() + dx, b.getNorth() + dy];
    const c0 = gl.getCenter(), o = maplibregl.MercatorCoordinate.fromLngLat(c0), origin = [o.x, o.y];
    const kx = Math.cos((c0.lat * Math.PI) / 180) * 111320;
    // The camera on the ground (lng, lat) and how far lines go from it, in metres.
    const far = crispFar(c0);
    const camX = far.lng, camY = far.lat, R = far.m;
    const offM = (lng, lat) => Math.hypot((lng - camX) * kx, (lat - camY) * 110540);   // metres from the camera, flat
    // Nearest point of a segment to the camera, in metres.
    const segM = (a, b) => {
      const ax = (a[0] - camX) * kx, ay = (a[1] - camY) * 110540, dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * 110540, l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
      return Math.hypot(ax + t * dx, ay + t * dy);
    };
    const boxM = (bb) => offM(Math.max(bb[0], Math.min(bb[2], camX)), Math.max(bb[1], Math.min(bb[3], camY)));
    // Each line cut down to its stretches within reach: [{ q, d0 }] with d0 = metres along the whole line where the
    // stretch starts (dashes keep their place).
    const feats = [];
    let total = 0;
    let n0 = 0;
    const zNow = gl.getZoom();
    for (const f of crispFeats) {
      if (++n0 % 64 === 0) yield;
      if (f.mz && zNow < f.mz) continue;   // a lift's towers and cabins, only up close
      if (!(f.bb[0] <= box[2] && f.bb[2] >= box[0] && f.bb[1] <= box[3] && f.bb[3] >= box[1]) || boxM(f.bb) > R) continue;
      const runs = [];
      for (const q of f.parts) {
        let cur = null, along = 0;
        for (let i = 1; i < q.length; i++) {
          const m = Math.hypot((q[i][0] - q[i - 1][0]) * kx, (q[i][1] - q[i - 1][1]) * 110540);
          if (segM(q[i - 1], q[i]) <= R) {
            if (!cur) { cur = { q: [q[i - 1]], d0: along }; runs.push(cur); }
            cur.q.push(q[i]); total += m;
          } else cur = null;
          along += m;
        }
      }
      if (runs.length) feats.push({ f, runs });
    }
    const step = Math.max(CRISP_STEP, total / CRISP_MAX);
    // Straight into typed arrays that grow as needed (a plain array of numbers took ~4x the memory while building).
    // The same arrays every build (crispVerts...): made again each time they were ~20 MB of throwaway memory a build.
    let verts = crispVerts || new Float32Array(CRISP_FLOATS * 8192), idx = crispIdx || new Uint32Array(3 * 8192), nv = 0, ni = 0;
    const room = (v, i) => {
      if ((nv + v) * CRISP_FLOATS > verts.length) { const a = new Float32Array(Math.max(verts.length * 2, (nv + v) * CRISP_FLOATS)); a.set(verts.subarray(0, nv * CRISP_FLOATS)); verts = a; }
      if (ni + i > idx.length) { const a = new Uint32Array(Math.max(idx.length * 2, ni + i)); a.set(idx.subarray(0, ni)); idx = a; }
    };
    const airEx = (gl.terrain && gl.terrain.exaggeration) || 1;   // the mountains' stretch (1.15): heights in the air get the same
    const zPerM = (lat) => 1 / (2 * Math.PI * 6371008.8 * Math.cos((lat * Math.PI) / 180));   // mercator units per metre up (MapLibre's)
    for (const { f, runs } of feats) {
      const [r, g, bl, a] = f.c, kind = f.kind;
      for (const { q, d0 } of runs) {
        yield;
        // Points every `step` metres, at the drawn ground's height (+1.5 m so a line on a ridge isn't cut by it), as
        // [x, y, z, metres along] from the origin, in mercator units.
        let n = 1;
        for (let i = 1; i < q.length; i++) n += Math.max(1, Math.ceil(Math.hypot((q[i][0] - q[i - 1][0]) * kx, (q[i][1] - q[i - 1][1]) * 110540) / step));
        if (n < 2) continue;
        if (!crispPts || crispPts.length < n * 4) crispPts = new Float64Array(Math.max(n * 4, crispPts ? crispPts.length * 2 : 16384));
        const P = crispPts;
        let k = 0, dist = d0;
        // z: metres above sea for a point in the air (a lift's cable, lifts.js air3d), stretched like the mountains
        // (airEx) and never under the ground drawn.
        const put = (lng, lat, d, z) => {
          const mx = (lng + 180) / 360, my = (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
          const gz = (height(mx, my, lng, lat) || 0) + 1.5;
          P[k] = mx - origin[0]; P[k + 1] = my - origin[1]; P[k + 2] = (z != null && z * airEx > gz ? z * airEx : gz) * zPerM(lat); P[k + 3] = d; k += 4;
        };
        put(q[0][0], q[0][1], d0, q[0][2]);
        for (let i = 1; i < q.length; i++) {
          const segM = Math.hypot((q[i][0] - q[i - 1][0]) * kx, (q[i][1] - q[i - 1][1]) * 110540), m = Math.max(1, Math.ceil(segM / step));
          const za = q[i - 1][2], zb = q[i][2], both = za != null && zb != null;
          for (let j = 1; j <= m; j++) { const t = j / m; put(q[i - 1][0] + (q[i][0] - q[i - 1][0]) * t, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * t, dist + segM * t, both ? za + (zb - za) * t : t === 1 ? zb : za); }
          dist += segM;
        }
        const first = nv;
        room(n * 2, (n - 1) * 6);
        for (let i = 0; i < n; i++) {
          const p = i * 4, pv = Math.max(0, i - 1) * 4, nx = Math.min(n - 1, i + 1) * 4;
          for (let side = -1; side <= 1; side += 2) {
            const o = nv * CRISP_FLOATS;
            verts[o] = P[p]; verts[o + 1] = P[p + 1]; verts[o + 2] = P[p + 2];
            verts[o + 3] = P[pv]; verts[o + 4] = P[pv + 1]; verts[o + 5] = P[pv + 2];
            verts[o + 6] = P[nx]; verts[o + 7] = P[nx + 1]; verts[o + 8] = P[nx + 2];
            verts[o + 9] = side * (1 + kind * 2); verts[o + 10] = P[p + 3];
            verts[o + 11] = r / 255; verts[o + 12] = g / 255; verts[o + 13] = bl / 255; verts[o + 14] = a;
            verts[o + 15] = f.w; verts[o + 16] = f.dash; verts[o + 17] = f.gap;
            nv++;
          }
          if (i > 0) { const v = first + (i - 1) * 2; idx[ni] = v; idx[ni + 1] = v + 1; idx[ni + 2] = v + 2; idx[ni + 3] = v + 1; idx[ni + 4] = v + 3; idx[ni + 5] = v + 2; ni += 6; }
        }
      }
    }
    crispVerts = verts; crispIdx = idx;
    const t1 = performance.now();
    // (Only now: a build stopped by a move has drawn nothing, so the ground and reach of the lines on the map stay the last finished build's.)
    crispBox = box; L3.far = far;
    crispDraped(false);
    const t2 = performance.now();
    L3.upload(verts.subarray(0, nv * CRISP_FLOATS), nv > 65535 ? idx.subarray(0, ni) : Uint16Array.from(idx.subarray(0, ni)), origin);
    (crispLayer.took = crispLayer.took || []).push([Math.round(t1 - t0), Math.round(t2 - t1), Math.round(performance.now() - t2), nv]);   // for tests: ms building, ms handing over, points x 2
    if (crispLayer.took.length > 20) crispLayer.took.shift();
  }
  // The camera's spot on the ground and how far lines are drawn from it (metres). Camera from MapLibre's free camera;
  // if that isn't there, the middle of the view (lines then simply reach CRISP_FAR_MIN or more around it).
  function crispFar(c0) {
    c0 = c0 || gl.getCenter();
    let lng = c0.lng, lat = c0.lat, dist = 0;
    try {
      const tr = gl.transform, ll = tr.getCameraLngLat && tr.getCameraLngLat();   // MapLibre 5's camera (no getFreeCameraOptions)
      if (ll && Number.isFinite(ll.lng) && Number.isFinite(ll.lat)) {
        lng = ll.lng; lat = ll.lat;
        const flat = Math.hypot((lng - c0.lng) * Math.cos((c0.lat * Math.PI) / 180) * 111320, (lat - c0.lat) * 110540);
        const up = Math.max(0, (tr.getCameraAltitude ? tr.getCameraAltitude() : 0) - (tr.elevation || 0));
        dist = Math.hypot(flat, up);
      }
    } catch {}
    return { lng, lat, m: window.tf3dAllFar ? 1e8 : Math.max(CRISP_FAR_MIN, CRISP_FAR_K * dist) };   // tf3dAllFar: tests, the old look
  }
  window.tf3dFar = () => (crispLayer.far ? { ...crispLayer.far, took: (crispLayer.took || []).slice(), count: crispLayer.count } : null);   // for tests
  function crispSoon(ms) { if (crispOn && !crispBuildT) crispBuildT = setTimeout(crispBuild, ms == null ? 120 : ms); }
  const CRISP_VS = `
    uniform mat4 u_matrix; uniform vec2 u_vp; uniform float u_dpr, u_w0, u_pxm, u_zoff, u_mpx;
    uniform vec3 u_far;   // camera x, y from the build's origin (mercator) and how far lines go (mercator units)
    attribute vec3 a_pos, a_prev, a_next; attribute vec2 a_sd; attribute vec4 a_color; attribute vec3 a_style;
    varying vec4 v_color; varying float v_across, v_half, v_along, v_kind, v_dash, v_period;
    void main() {
      vec4 c = u_matrix * vec4(a_pos, 1.0), p = u_matrix * vec4(a_prev, 1.0), n = u_matrix * vec4(a_next, 1.0);
      if (c.w <= 0.0) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
      vec2 h = u_vp * 0.5;
      vec2 sc = c.xy / c.w * h;
      vec2 sp = p.w > 0.0 ? p.xy / p.w * h : sc, sn = n.w > 0.0 ? n.xy / n.w * h : sc;
      vec2 d1 = sc - sp, d2 = sn - sc;
      if (dot(d1, d1) < 1e-6) d1 = d2;
      if (dot(d2, d2) < 1e-6) d2 = d1;
      if (dot(d1, d1) < 1e-6) { d1 = vec2(1.0, 0.0); d2 = d1; }
      d1 = normalize(d1); d2 = normalize(d2);
      vec2 n1 = vec2(-d1.y, d1.x), n2 = vec2(-d2.y, d2.x), nm = n1 + n2;
      nm = dot(nm, nm) < 1e-4 ? n1 : normalize(nm);
      float miter = 1.0 / max(dot(nm, n1), 0.85);   // short corners: no spikes on a wiggly track
      // As wide as the line painted on the ground was: its 2D width on flat ground at the 3D zoom, seen from here
      // (thinner far off, and thinner where it runs across the view on tilted ground), but never under 70% of a
      // line facing the screen at that distance, so far routes still read.
      float s = clamp(u_w0 / c.w, 0.3, 1.6), side = sign(a_sd.x), kind = floor((abs(a_sd.x) - 1.0) * 0.5 + 0.5);
      float hwS = a_style.x * u_dpr * s * 0.5;
      vec2 g = a_next.xy - a_prev.xy;
      vec2 gp = dot(g, g) > 0.0 ? normalize(vec2(-g.y, g.x)) : vec2(0.0, 1.0);
      vec4 q = u_matrix * vec4(a_pos + vec3(gp * a_style.x * 0.5 * u_mpx, 0.0), 1.0);
      float hwD = q.w > 0.0 ? length(q.xy / q.w * h - sc) : hwS;
      float hw = max(clamp(hwD, 0.7 * hwS, a_style.x * u_dpr), 0.6);   // up close at most twice the 2D width
      float ext = hw + 1.0;
      vec2 off = nm * miter * ext * side;
      // Pulled a little toward the eye (same spot on the screen): a line on a slope isn't cut by the ground's mesh.
      gl_Position = vec4(c.xy + off / h * c.w, c.z + u_zoff, c.w);
      // Fades out toward the far edge of the lines' reach.
      float fd = length(a_pos.xy - u_far.xy) / max(u_far.z, 1e-9);
      v_color = vec4(a_color.rgb, a_color.a * (1.0 - smoothstep(1.0 - ${CRISP_FADE.toFixed(2)}, 1.0, fd))); v_across = ext * side; v_half = hw; v_kind = kind;
      v_along = a_sd.y * u_pxm * u_dpr * s;
      float wpx = hw * 2.0;
      v_dash = a_style.y * wpx; v_period = kind == 2.0 ? max(a_style.z * wpx, 1.0) : max((a_style.y + a_style.z) * wpx, 1.0);
    }`;
  const CRISP_FS = `
    precision highp float;   // the dash position runs to thousands of pixels: half floats (iPhone mediump) can't hold it
    varying vec4 v_color; varying float v_across, v_half, v_along, v_kind, v_dash, v_period;
    void main() {
      float a = clamp(v_half - abs(v_across) + 0.5, 0.0, 1.0);
      if (v_kind > 0.5) {
        float t = mod(v_along, v_period);
        if (v_kind > 1.5) { float d = min(t, v_period - t); a = clamp(v_half - length(vec2(d, v_across)) + 0.5, 0.0, 1.0); }
        else if (t > v_dash) discard;
      }
      a *= v_color.a;
      if (a <= 0.0) discard;
      gl_FragColor = vec4(v_color.rgb * a, a);
    }`;
  const crispLayer = {
    id: "crisp-lines", type: "custom", renderingMode: "3d",
    glc: null, prog: null, vbo: null, ibo: null, count: 0, big: false, origin: [0, 0], loc: {},
    onAdd(m, g) {
      try {
        const sh = (t, src) => { const s = g.createShader(t); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); return s; };
        const pr = g.createProgram();
        g.attachShader(pr, sh(g.VERTEX_SHADER, CRISP_VS)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, CRISP_FS)); g.linkProgram(pr);
        if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(pr));
        this.big = !!(typeof WebGL2RenderingContext !== "undefined" && g instanceof WebGL2RenderingContext) || !!g.getExtension("OES_element_index_uint");
        this.prog = pr; this.vbo = g.createBuffer(); this.ibo = g.createBuffer(); this.glc = g; this.count = 0;
        for (const n of ["u_matrix", "u_vp", "u_dpr", "u_w0", "u_pxm", "u_zoff", "u_mpx", "u_far"]) this.loc[n] = g.getUniformLocation(pr, n);
        for (const n of ["a_pos", "a_prev", "a_next", "a_sd", "a_color", "a_style"]) this.loc[n] = g.getAttribLocation(pr, n);
      } catch (e) { this.glc = null; crispFail(e); }
    },
    onRemove(m, g) { try { g.deleteBuffer(this.vbo); g.deleteBuffer(this.ibo); g.deleteProgram(this.prog); } catch {} this.glc = null; this.count = 0; },
    upload(v, i, origin) {
      const g = this.glc;
      if (!g) return;
      if (i instanceof Uint32Array && !this.big) i = new Uint16Array(0);
      // Fresh buffers each time: refilling ones the last frames still draw from can make the browser wait for the
      // graphics card to finish them (seconds in the test browser).
      const vbo = g.createBuffer(), ibo = g.createBuffer();
      g.bindBuffer(g.ARRAY_BUFFER, vbo); g.bufferData(g.ARRAY_BUFFER, v, g.STATIC_DRAW);
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, ibo); g.bufferData(g.ELEMENT_ARRAY_BUFFER, i, g.STATIC_DRAW);
      g.deleteBuffer(this.vbo); g.deleteBuffer(this.ibo);
      this.vbo = vbo; this.ibo = ibo;
      this.count = i.length; this.type32 = i instanceof Uint32Array; this.origin = origin;
      gl.triggerRepaint();
    },
    render(g, args) {
      if (!this.count || !this.glc || !on) return;   // never draw while the 3D map is hidden: the hidden map kept repainting, and turning 3D back on froze the page
      const pd = args.defaultProjectionData;
      if (!pd || (pd.fallbackMatrix && pd.fallbackMatrix !== pd.mainMatrix)) return;   // globe: not handled
      // The view's matrix moved to the build's origin in 64-bit, so the points (small numbers near 0) stay exact.
      const M = pd.mainMatrix, ox = this.origin[0], oy = this.origin[1], m = new Float32Array(16);
      (this.lastM = this.lastM || new Float64Array(16)).set(M);   // for taps on a lift drawn in the air (airPoint)
      for (let r = 0; r < 4; r++) { m[r] = M[r]; m[4 + r] = M[4 + r]; m[8 + r] = M[8 + r]; m[12 + r] = M[0 + r] * ox + M[4 + r] * oy + M[12 + r]; }
      // Distance to the middle of the view, to size the lines by distance like the ground does.
      const c = gl.getCenter(), mc = maplibregl.MercatorCoordinate.fromLngLat(c, gl.transform.elevation || 0);
      const w0 = M[3] * mc.x + M[7] * mc.y + M[11] * mc.z + M[15];
      const mpp = (40075016.686 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** gl.getZoom());
      const L = this.loc, dpr = g.drawingBufferWidth / Math.max(1, gl.getCanvas().clientWidth);
      g.useProgram(this.prog);
      g.uniformMatrix4fv(L.u_matrix, false, m);
      g.uniform2f(L.u_vp, g.drawingBufferWidth, g.drawingBufferHeight);
      g.uniform1f(L.u_dpr, dpr); g.uniform1f(L.u_w0, w0); g.uniform1f(L.u_pxm, 1 / mpp); g.uniform1f(L.u_mpx, 1 / (512 * 2 ** gl.getZoom()));
      // Every point moved CRISP_PULL of the way to the eye: in clip space that's one constant on z (the eye is
      // (0, 0, P[14], 0) there), so it costs nothing per point.
      const P = args.projectionMatrix, e = P ? P[14] : 0;
      g.uniform1f(L.u_zoff, (CRISP_PULL * e) / (1 - CRISP_PULL));
      // Reach from where the camera is now (it may have moved since the build), the distance from the build.
      const fr = this.far ? crispFar(c) : null;
      if (fr) {
        const cm = maplibregl.MercatorCoordinate.fromLngLat([fr.lng, fr.lat]), mPerU = 40075016.686 * Math.cos((fr.lat * Math.PI) / 180);
        g.uniform3f(L.u_far, cm.x - ox, cm.y - oy, this.far.m / mPerU);
      } else g.uniform3f(L.u_far, 0, 0, 1e9);
      g.bindBuffer(g.ARRAY_BUFFER, this.vbo); g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.ibo);
      const S = CRISP_FLOATS * 4, at = (n, size, off) => { if (L[n] < 0) return; g.enableVertexAttribArray(L[n]); g.vertexAttribPointer(L[n], size, g.FLOAT, false, S, off * 4); };
      at("a_pos", 3, 0); at("a_prev", 3, 3); at("a_next", 3, 6); at("a_sd", 2, 9); at("a_color", 4, 11); at("a_style", 3, 15);
      g.depthMask(false);   // lines on lines blend; the ground still hides them behind ridges
      g.drawElements(g.TRIANGLES, this.count, this.type32 ? g.UNSIGNED_INT : g.UNSIGNED_SHORT, 0);
      for (const n of ["a_pos", "a_prev", "a_next", "a_sd", "a_color", "a_style"]) if (L[n] >= 0) g.disableVertexAttribArray(L[n]);
      g.depthMask(true);
    },
  };
  // The draped copies on or off (off while the crisp ones draw).
  let crispShown = true;
  function crispDraped(show, again) {
    if (show === crispShown && !again) return;
    crispShown = show;
    try { for (const id of ["lines", ...dashLayers].flatMap((d) => (d.startsWith("dash:dot:") ? [d + ":band", d] : [d]))) if (gl.getLayer(id)) gl.setLayoutProperty(id, "visibility", show ? "visible" : "none"); } catch {}
    try { if (show && linesLater && gl && sendData("lines", linesLater)) linesLater = null; } catch {}   // the lines held back while hidden
  }
  function crispFail(e) {
    crispOn = false;
    if (gl) crispDraped(true);
    try { console.warn("crisp lines off:", e && e.message); } catch {}
  }
  // Back in the app after the phone dropped the 3D map's graphics (sleep3d): MapLibre rebuilds the map from its saved
  // style, which keeps every line, dot and name but leaves out this layer (it says so: custom layers "can't be
  // restored"). The draped copies were saved hidden, so every trail, route and planned tour vanished and only the
  // names stayed (alex 2026-11-09, Skiing 3D, tour by Spearhead). Add it again once the rebuilt style is in, on the
  // new context; if that can't happen, the draped lines come back instead.
  function crispRestored() {
    if (!crispOn || !gl) return;
    const L3 = crispLayer;
    L3.glc = null; L3.prog = null; L3.vbo = null; L3.ibo = null; L3.count = 0; L3.loc = {};
    crispBox = null;
    clearTimeout(crispBuildT); crispBuildT = 0; crispStop();
    let tries = 0;
    const again = () => {
      if (!crispOn || !gl) return;
      if (!gl.style || !gl.isStyleLoaded()) { if (++tries < 100) setTimeout(again, 100); else crispFail(new Error("style not back")); return; }
      try { if (!gl.getLayer("crisp-lines")) gl.addLayer(L3, gl.getLayer("dots") ? "dots" : undefined); } catch (e) { return crispFail(e); }
      if (!L3.glc) return crispFail(new Error("no program"));
      crispDraped(false, true);
      crispSoon(300);
    };
    again();
  }
  window.tf3dCrispCount = () => crispLayer.count;   // for the reopen test
  function crispStart() {
    if (crispOn || !gl || gl.getLayer("crisp-lines")) return;
    try {
      gl.addLayer(crispLayer, gl.getLayer("dots") ? "dots" : undefined);
      if (!crispLayer.glc) return;
      crispOn = true;
      gl.on("moveend", () => {
        if (!crispOn) return;
        const b = gl.getBounds(), x = crispBox;
        if (!x || b.getWest() < x[0] || b.getSouth() < x[1] || b.getEast() > x[2] || b.getNorth() > x[3]) crispSoon(0);
        else crispSoon(250);   // same ground, finer terrain pieces now under the camera
      });
      gl.on("sourcedata", (e) => { if (crispOn && e.sourceId === "dem" && e.tile) crispSoon(600); });
      crispSoon(0);
    } catch (e) { crispFail(e); }
  }

  let pending = 0, linesLater = null;
  // Only what changed goes to the 3D map: a source given new data is cut into tiles again and every piece of ground
  // it lies on is painted again (the tap lines too, though they don't show), the same lines or not. A short hash of
  // what was sent last is kept, not the data.
  const hashOf = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return str.length + ":" + (h >>> 0); };
  function sendData(id, features, json) {
    const src = gl.getSource(id);
    if (!src) return false;
    const h = hashOf(json || JSON.stringify(features));
    if (src.tfSent === h) return true;
    src.setData({ type: "FeatureCollection", features });
    src.tfSent = h;   // (a source made again with the style has none: it gets the data)
    return true;
  }
  // The tap lines in another order only (the flat map's lines removed and added back after a move, slackcountry.js):
  // the taps keep the order already sent, nothing is sent. Each tap line sent carries its layer's place in hits then
  // (hitSent), so each layer goes back to that place; the lines in the air, which have no tap line (they take taps
  // where they're drawn, nearestHit), fill the places left. (They used to be dropped here: a tap on Peak 2 Peak's
  // cable in the air did nothing once a lift's card had closed and the lifts were drawn again, 2026-12-19.)
  let hitOrder = null, hitSent = null;   // the key of each tap line sent, and its place in hits, by number
  function sendHits(feats) {
    const keys = feats.map((f) => f.properties.w + "|" + JSON.stringify(f.geometry.coordinates));
    const src = gl.getSource("hits");
    if (src && src.tfSent && hitOrder && hitSent && hitOrder.length === keys.length) {
      const at = new Map();
      keys.forEach((k, i) => { const q = at.get(k); if (q) q.push(i); else at.set(k, [i]); });
      const slots = [];
      for (let j = 0; j < hitOrder.length; j++) { const q = at.get(hitOrder[j]); if (!q || !q.length) break; slots.push([hitSent[j], q.shift()]); }
      if (slots.length === keys.length) {
        const nh = [], np = [], used = new Set();
        for (const [to, fi] of slots) { const i = feats[fi].properties.i; nh[to] = hits[i]; np[to] = hitParts[i]; used.add(i); }
        let free = 0;
        hits.forEach((l, i) => { if (used.has(i)) return; while (nh[free] !== undefined) free++; nh[free] = l; np[free] = hitParts[i]; });
        for (let i = 0; i < nh.length; i++) if (nh[i] === undefined) { nh[i] = null; np[i] = []; }   // (a place no layer has now)
        hits = nh; hitParts = np;
        return;
      }
    }
    if (sendData("hits", feats, keys.join("\n"))) { hitOrder = keys; hitSent = feats.map((f) => f.properties.i); }
  }
  function scheduleSync() { if (on && !pending) pending = setTimeout(syncData, 80); }
  function syncData() {
    pending = 0;
    if (!on || !gl || !gl.getSource("lines")) return;
    const s = snapshot();
    new Set(s.lines.map((f) => f.properties.d).filter(Boolean)).forEach(ensureDashLayer);
    // The draped copies of the lines are hidden while the crisp lines draw them: they get the new lines only when
    // they show again (crispDraped). Sending them every time froze a computer's 3D map ~0.85 s mid-turn (alex's
    // recording 2026-12-09, Skiing: the slackcountry lines redrawn on the flat map after a move sent all ~2,000
    // lines, 1.8 MB, to the 3D map again).
    if (crispOn && !crispShown) linesLater = s.lines; else { linesLater = null; sendData("lines", s.lines); }
    sendData("fills", s.fills);
    crispFeats = crispPrep(s.towers.length ? s.lines.concat(s.towers) : s.lines);   // towers: crisp lines only (on the ground they'd be specks)
    if (crispOn) { if (!crispShown) crispDraped(false, true); crispSoon(0); } else crispStart();
    sendData("dots", s.dots);
    if (gl.getSource("pindots")) { pinImages(s.pinDots); sendData("pindots", s.pinDots); }
    sendHits(s.hitLines);
    nameCands = s.names; placeNames();
    drawn = true;
    growCopied();
  }
  // Only lines and dots are copied: names and pins coming and going (the trail names redraw after every move) don't
  // need the whole region's trails sent to the 3D map again.
  map.on("layeradd layerremove", (e) => { if (e.layer instanceof L.Path) scheduleSync(); });
  map.on("trailfocus", scheduleSync);
  window.addEventListener("tf:sport", scheduleSync);   // panes shown or hidden by sport
  // After a move, only when the view has left the area copied last time (5 screens wide): in Skiing every copy walks
  // ~20,000 route lines and sends them all to the 3D map again, after every small move (testers 2026-11-05: slow).
  if (PHONE) map.on("moveend", () => { if (!copiedNear || !copiedNear.contains(map.getBounds().pad(0.5))) scheduleSync(); });
  // Selecting a trail restyles lines without adding or removing any.
  const setStyle = L.Path.prototype.setStyle;
  L.Path.prototype.setStyle = function (style) { const r = setStyle.call(this, style); scheduleSync(); return r; };
  // And redraws a line on the map with new points (Plan a route's lines after you change the route: alex, 2026-10-26, a
  // trail taken out stayed on the 3D map). Only lines already on the map: their points before they're added don't matter.
  const setLatLngs = L.Polyline.prototype.setLatLngs;
  // (a line with no points given no points again changes nothing: Ride mode clears its "on this trail" line at every
  // GPS point while off every trail, and each one copied every line again)
  L.Polyline.prototype.setLatLngs = function (lls) { const none = !this._latlngs || !this._latlngs.length, r = setLatLngs.call(this, lls); if (this._map && !(none && !this._latlngs.length)) scheduleSync(); return r; };
  // And a line that grows one point at a time (Ride mode's recorded line, navigate.js track.addLatLng): only setStyle and
  // setLatLngs were watched, so the pink line on the 3D map fell behind the rider until something else copied the lines
  // (MTB bug hunt pass 5, E4: 26 points on the flat map, 19 on the 3D map). Never a copy of every line for one new point
  // (about one a second for a whole ride: at Whistler each copy was ~70 ms of work and every line built and painted
  // again, review 2026-12-18): the points added since the lines were last copied are drawn as a small line of their own
  // ("grow": one short line sent to the 3D map per point, laid on the ground), and join the others at the next copy
  // (any other change, or every GROW_MAX points).
  const GROW_MAX = 300;
  const grow = new Map();   // line -> { n: its points at the last copy of the lines, was: at the copy before, at: its last new point }
  const growLen = (l) => { let n = 0; const q = l._latlngs || []; if (q.length && Array.isArray(q[0])) for (const r of q) n += r.length; else n = q.length; return n; };
  // After a copy of the lines (syncData): drawn from the copy before this one, since this copy's own lines are still
  // being built (the crisp lines, a moment later).
  function growCopied() {
    if (!grow.size) return;
    for (const [l, g] of grow) { if (!l._map) grow.delete(l); else { g.was = g.n; g.n = growLen(l); } }
    growSend();
  }
  function growSend() {
    if (!on || !gl || !gl.getSource("lines")) return;
    const feats = [];
    for (const [l, g] of grow) {
      const o = l.options, q = l._latlngs || [], rings = q.length && Array.isArray(q[0]) ? q : [q];
      if (!l._map || !o.stroke || !(o.opacity > 0)) continue;
      const pe = map.getPane((o.renderer && o.renderer.options.pane) || o.pane || "overlayPane");
      if (pe && getComputedStyle(pe).display === "none") continue;   // (a pane the flat map hides, as snapshot)
      // Its points past the first `was` (counted ring after ring), each stretch from the point before it.
      let off = 0;
      for (const r of rings) {
        const from = Math.max(0, g.was - off - 1);
        if (from < r.length - 1) feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: r.slice(from).map(ll) }, properties: { c: o.color, w: o.weight * LINE_SCALE, o: o.opacity } });
        off += r.length;
      }
    }
    try {
      if (!gl.getSource("grow")) {
        if (!feats.length) return;
        gl.addSource("grow", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        // (with the other lines, under the tap lines and the dots: see "hits" in the style)
        gl.addLayer({ id: "grow", type: "line", source: "grow", layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": ["get", "c"], "line-width": ["get", "w"], "line-opacity": ["get", "o"] } }, gl.getLayer("hits") ? "hits" : undefined);
      }
      sendData("grow", feats);
    } catch {}
  }
  const addLatLng = L.Polyline.prototype.addLatLng;
  L.Polyline.prototype.addLatLng = function (a, b) {
    const r = addLatLng.call(this, a, b);
    if (!on || !this._map) return r;
    let g = grow.get(this);
    if (!g) { const n = growLen(this) - 1; grow.set(this, (g = { n, was: n })); }   // (its points before this one: copied already, or a copy is on its way)
    if (growLen(this) - g.n > GROW_MAX) scheduleSync(); else if (!pending) growSend();
    return r;
  };

  // ---------- the flat map's pins on the 3D map ----------
  // The 3D map hides the flat map (every Leaflet pane, above) and copies its lines and round dots, not its markers: so
  // every pin with no 3D copy of its own was gone from the website's 3D map while Layers still showed it on (MTB bug hunt
  // pass 5, E2: Closures and warnings with 279 pins, 74 of them red "closed", bike parks, trailheads, parking, gates,
  // wildfires, riding-area names, rider-added trails' badges: rules 4 and 13). ONE copy for all of them, in every sport:
  // each of the app's pins people can tap on the flat map (picked as native-pins.js picks the pins it sends to the
  // phones' native 3D, its "tappable"; of those, the app's pin look and the riding areas' names) stands on the 3D map
  // as a MapLibre marker with the flat pin's own html, and a tap on it is a tap on the flat map's pin (its card, or
  // its popup shown here). Never a second copy of a pin a sport already draws in 3D itself:
  //  - a MapLibre marker that isn't one of these already stands on the same spot (webcams, huts, saved spots, hiking
  //    places, slackcountry, heli and cat, ski areas, Rogers Pass, Japan's resorts, the searched place);
  //  - or its pane is drawn by a 3D layer of its own (OWN_3D: Adventure moto's stops, moto.js "mt-pts").
  // Ride mode's arrow (.nav-you, navigate.js) comes too, though it takes no taps: recording on the 3D map showed no
  // position at all (E4). It follows each fix and turns with the heading and the map (rotationAlignment "map").
  // Being html pins inside #map3d, they are laid out by the 3D map's own pin layout (unclutter below, pin-spread.js's
  // tfPinLayout): side by side, or one count pin; and pins far off the screen are skipped by quickPins as any other.
  // Speed: only the pins on the ground the 3D map shows are copied (tfSeen, as native-pins.js), from a list of the flat
  // map's markers kept as they come and go (never a walk over the ~10,000 trail lines), at most every 300 ms. And at
  // most MAX_COPIES pins are DRAWN: each html pin shown is placed again by MapLibre on every frame of a turn. What is
  // drawn is counted after the pins are grouped (pin-spread.js's layout, as unclutter below: three or more that would
  // touch show as one pin with their count), so a crowd of 30 pins costs one; the pins inside a count pin are not placed
  // again on every frame (tfLazy, quickPins). Closures first (rule 13: the red "closed" pins are never left out, then
  // the other closure pins), then the other kinds, the nearest to the middle of the view first. Riding-area names are
  // words, not pins: they don't count (MAX_NAMES of their own).
  // Not copied: arrows that take no taps (one-way, riders' usual way, rider-added trails'): hundreds of html markers
  // would slow turning the map.
  const OWN_3D = /^(moto)$/, MAX_COPIES = 60, MAX_NAMES = 40;
  const flatMarkers = new Set();   // every Leaflet marker on the flat map now
  const gen = new Map();           // flat marker -> { l (the flat marker), mk (its MapLibre marker), el, sig, key, at, move }
  let genT = 0, genAt = 0, genPop = null, genSeeded = false, genCss = false;
  const isRideArrow = (l) => !!(l.options.icon && l.options.icon.options && l.options.icon.options.className === "nav-you");
  function pins3dSoon() { if (on && !genT) genT = setTimeout(pins3d, Math.max(60, 300 - (performance.now() - genAt))); }
  function pins3dOff() {
    clearTimeout(genT); genT = 0;
    pop3dHide();
    for (const [l, g] of gen) { l.off("move", g.move); g.mk.remove(); }
    gen.clear();
  }
  function pins3d() {
    genT = 0;
    if (!on || !gl || !box || !window.maplibregl || !maplibregl.Marker) return;
    genAt = performance.now();
    if (!genSeeded) { genSeeded = true; map.eachLayer((l) => { if (l instanceof L.Marker) flatMarkers.add(l); }); }
    if (!genCss) {
      // The 40 px tap area round each pin, as on the flat map (pin-spread.js); only to the pin's own edge when another
      // pin sits beside it (tf-near, set by unclutter), so a tap goes to the one under the finger. The popup: the flat
      // map's popup look (its own content box is moved in), with a close button big enough for a finger.
      genCss = true;
      const PINS = window.tfPinSel || ".tf-pin", st = document.createElement("style");
      st.textContent = `#map3d .tf-gen3d { cursor: pointer; }
#map3d .tf-gen3d:not(.tf-near) :is(${PINS})::before { content: ""; position: absolute; inset: -6px; border-radius: 12px; }
#map3d .tf-pop3d { z-index: 3; }
#map3d .tf-pop3d .maplibregl-popup-content { padding: 0 14px 0 0; font-weight: 400; border-radius: 16px; box-shadow: var(--shadow, 0 3px 14px rgba(0,0,0,.4)); overflow: hidden; }
#map3d .tf-pop3d .leaflet-popup-content { max-width: calc(100vw - 76px); box-sizing: border-box; }
#map3d .tf-pop3d .maplibregl-popup-close-button { width: 40px; height: 40px; font-size: 22px; line-height: 1; color: var(--muted, #5c6862); background: none; border: 0; }`;
      document.head.append(st);
    }
    // A sport's own 3D pin made or taken away later than this copy: looked at again, so a pin is never there twice.
    if (!gl.tfGenWatch) {
      gl.tfGenWatch = true;
      const own = (n) => n.classList && n.classList.contains("maplibregl-marker") && !n.classList.contains("tf-gen3d") && !n.classList.contains("tf-grp3d");
      try { new MutationObserver((list) => { if (list.some((m) => [...m.addedNodes, ...m.removedNodes].some(own))) pins3dSoon(); }).observe(gl.getCanvasContainer(), { childList: true }); } catch {}
    }
    const near = (window.tfSeen && window.tfSeen(1)) || map.getBounds().pad(2), panes = new Map(), taken = new Set(), keep = new Set();
    const COPIED = (window.tfPinSel || ".tf-pin") + ", .ride-area";
    const mid = gl.getCenter(), kx = Math.cos((mid.lat * Math.PI) / 180), cand = [], names = [];
    const spot = (lat, lng) => (+lat).toFixed(5) + "," + (+lng).toFixed(5);
    for (const el of box.querySelectorAll(".maplibregl-marker:not(.tf-gen3d):not(.tf-grp3d)")) { const q = el.tfMk && el.tfMk.getLngLat && el.tfMk.getLngLat(); if (q) taken.add(spot(q.lat, q.lng)); }
    for (const l of flatMarkers) {
      const o = l.options, ic = l._icon;
      if (!ic || !l._map || !o.icon) continue;
      const you = isRideArrow(l);
      // (native-pins.js "tappable", and what its pins() leaves out: a hidden pane, a pin faded to nothing, a name the
      // flat map hides in a crowd, the searched place's own pin, pin-spread.js's count pins: the 3D map makes its own)
      if (!you && (o.interactive === false || o.tfYou || o.tfGroupPin || o.draggable || o.opacity === 0 || !(l.listens("click") || l.getPopup()))) continue;
      const pane = o.pane || "markerPane";
      if (OWN_3D.test(pane)) continue;
      if (!panes.has(pane)) { const pe = map.getPane(pane); panes.set(pane, !pe || getComputedStyle(pe).display === "none"); }
      if (panes.get(pane)) continue;
      const a = l.getLatLng();
      // (the rider's arrow is never "taken": the My location dot's own 3D pin, index.html placeYou3d, glides to the
      // same spot, and the arrow came and went with it)
      if (!near.contains(a) || (!you && taken.has(spot(a.lat, a.lng))) || ic.querySelector(".ps-pin, .sc-crowd, .jr-crowd")) continue;
      // Only the app's pins (pin-spread.js's list: these are the ones the 3D pin layout keeps apart, at 28 px or more)
      // and the riding areas' names. Other words and buttons on the flat map stay as they were.
      if (!you && !ic.matches(COPIED) && !ic.querySelector(COPIED)) continue;
      const d = (a.lat - mid.lat) ** 2 + ((a.lng - mid.lng) * kx) ** 2;
      if (!you && ic.matches(".ride-area")) { names.push([0, d, l]); continue; }
      // 0: the rider's arrow and an open pin, always; 1: a red "closed" pin, always; 2: the other closure pins; 3: the rest.
      // (an open pin: picked, or the one whose notice is showing)
      const open = you || !!ic.querySelector(".on") || !!(genPop && genPop.l === l), cl = open ? null : ic.querySelector(".cl-pin");
      cand.push([open ? 0 : cl ? (cl.classList.contains("bad") ? 1 : 2) : 3, d, l]);
    }
    const byRank = (x, y) => x[0] - y[0] || x[1] - y[1];
    if (names.length > MAX_NAMES) names.sort(byRank).length = MAX_NAMES;
    let take = cand;
    if (cand.length > MAX_COPIES) {
      // Zoomed far out with Closures on (~280 pins across BC and Alberta), every pin copied more than doubled the 3D
      // map's work per frame (3.5 to 9 ms measured). Which pins would show as one count pin (their layout on the 3D
      // screen, worked out here as unclutter will): a count pin and its pins come as one. Zoomed in as people ride
      // (Whistler at zoom 12: 17 pins) nothing is left out and none of this runs.
      cand.sort(byRank);
      const PL = window.tfPinLayout, W = box.clientWidth, H = box.clientHeight, grp = new Map(), got = new Set(), shown = new Set();
      try {
        const items = cand.map(([r, , l]) => {
          const ic = l._icon, q = gl.project(ll(l.getLatLng())), w = parseFloat(ic.style.width) || 28, h = parseFloat(ic.style.height) || 28;
          return { x: q.x + (parseFloat(ic.style.marginLeft) || 0) + w / 2, y: q.y + (parseFloat(ic.style.marginTop) || 0) + h / 2, w, h, on: r === 0 };
        });
        // (pins off the screen are never grouped: unclutter leaves them as they are)
        const seen = items.map((it, i) => (it.x > -40 && it.y > -40 && it.x < W + 40 && it.y < H + 40 ? i : -1)).filter((i) => i >= 0);
        seen.forEach((i) => shown.add(i));
        if (PL) PL(seen.map((i) => items[i]), new Set(), () => "").shown.forEach(({ g }, k) => g.members.forEach((m) => grp.set(seen[m], k)));
      } catch { grp.clear(); }
      // MAX_COPIES drawn on the screen, and as many round it (off the screen they are placed only when a move brings
      // them near, quickPins: ready as the map is moved).
      let n = 0, off = 0;
      take = [];
      const rest = [];
      cand.forEach((c, i) => {
        const k = grp.get(i);
        if (k != null && got.has(k)) { take.push(c); return; }     // (its count pin is already drawn)
        if (c[0] > 1 && (shown.has(i) ? n : off) >= MAX_COPIES) { if (k != null) rest.push([c, k]); return; }
        if (shown.has(i)) n++; else off++;
        take.push(c);
        if (k != null) got.add(k);
      });
      for (const [c, k] of rest) if (got.has(k)) take.push(c);   // (a pin left out whose count pin came in after it: the count stays right)
    }
    // A layer that draws its pins again after every move (index.html drawRoadExtras: every gate, bridge and ford) takes
    // each flat pin off and puts an identical new one in its place: the copy of the old one, still here, becomes the
    // new one's (same spot, same look), so the pin on the 3D map is never made again: it keeps its place beside its
    // neighbours and its open notice (review 2026-12-18: with Roads on, every gate flashed and an open notice closed on
    // each pan).
    let gone = null;
    for (const [l, g] of gen) if (!map.hasLayer(l)) (gone || (gone = new Map())).set(g.key, g);
    for (const [, , l] of take.concat(names)) {
      keep.add(l);
      if (gone && !gen.has(l)) {
        const ic = l._icon, a = l.getLatLng(), g = gone.get(spot(a.lat, a.lng) + "|" + pinSig(ic));
        if (g) {
          gone.delete(g.key);
          g.l.off("move", g.move); gen.delete(g.l);
          if (genPop && genPop.l === g.l) genPop.l = l;
          g.l = l; gen.set(l, g); l.on("move", g.move);
        }
      }
      pin3dPlace(l);
    }
    for (const [l, g] of gen) if (!keep.has(l)) { l.off("move", g.move); g.mk.remove(); gen.delete(l); if (genPop && genPop.l === l) { const p = genPop.p; pop3dHide(); if (map.hasLayer(p)) map.closePopup(p); } }   // (its notice goes with it, on both maps)
    // (a notice whose flat pin was taken off for good, with no copy either: gone)
    if (genPop && !gen.has(genPop.l)) pop3dHide();
  }
  // What a flat pin looks like, as text: its copy is made again only when this changes.
  const pinCls = (ic) => ic.className.replace(/(^|\s)(leaflet-\S+|tf-grouped|tf-near)(?=\s|$)/g, " ").trim();
  const pinSig = (ic) => pinCls(ic) + "|" + ic.style.width + "|" + ic.style.height + "|" + ic.style.marginLeft + "|" + ic.style.marginTop + "|" + ic.title + "|" + ic.innerHTML;
  // One flat pin's copy, made or brought up to date (its look, its spot). Cheap when nothing changed.
  function pin3dPlace(l) {
    const ic = l._icon, a = l.getLatLng();
    if (!ic || !gl) return;
    let g = gen.get(l);
    if (!g) {
      const el = document.createElement("div"), you = isRideArrow(l);
      el.className = "tf-gen3d";
      // Placed as Leaflet places its icon: the top left corner at the spot, moved by the icon's own margins (its anchor).
      // Always solid: MapLibre fades a pin it thinks a ridge hides, and asks the graphics card for it (as the other 3D pins).
      // rotateWithView (Ride mode's arrow): turns with the map, as map-turn.js turns it on the flat map, but stays
      // facing the screen: laid on the tilted ground it was a thin blue sliver.
      // (g.l: the flat pin it copies now, see "gone" in pins3d)
      g = { l, el, sig: null, key: "", at: null, move: () => pin3dPlace(g.l),
        mk: new maplibregl.Marker({ element: el, anchor: "top-left", opacity: "1", opacityWhenCovered: "1", ...(l.options.rotateWithView ? { rotationAlignment: "map", pitchAlignment: "viewport" } : {}) }) };
      if (you) el.style.pointerEvents = "none";
      else el.addEventListener("click", (e) => { e.stopPropagation(); pin3dTap(g); });
      gen.set(l, g);
      l.on("move", g.move);   // moved in place (setLatLng: the rider's arrow at each fix)
    }
    const sig = pinSig(ic);
    if (sig !== g.sig) {
      g.sig = sig;
      // (a new box each time: the 3D pin layout keeps each pin's box by the marker's first child)
      const inner = document.createElement("div");
      inner.className = pinCls(ic); inner.style.width = ic.style.width; inner.style.height = ic.style.height; inner.innerHTML = ic.innerHTML;
      g.el.replaceChildren(inner);
      g.el.title = ic.title || ""; if (g.el.title) g.el.setAttribute("aria-label", g.el.title);
      // (its box as the 3D pin layout reads it while the pin sits inside a count pin, unplaced: unclutter, tfLazy)
      const w = parseFloat(ic.style.width) || 28, h = parseFloat(ic.style.height) || 28, off = [parseFloat(ic.style.marginLeft) || 0, parseFloat(ic.style.marginTop) || 0];
      g.el.tfBox = [off[0] + w / 2, off[1] + h / 2, w, h];
      g.mk.setOffset(off);
    }
    if (!g.at || g.at.lat !== a.lat || g.at.lng !== a.lng) { g.at = a; g.mk.setLngLat([a.lng, a.lat]); }
    g.key = a.lat.toFixed(5) + "," + a.lng.toFixed(5) + "|" + sig;
    if (g.mk._map !== gl) g.mk.addTo(gl);
  }
  // A new picture on a pin already copied (the rider's arrow turning to a new heading, a pin picked): its copy at once.
  const setIcon = L.Marker.prototype.setIcon;
  L.Marker.prototype.setIcon = function (icon) { const r = setIcon.call(this, icon); if (on && gen.has(this)) pin3dPlace(this); return r; };
  // A tap on a copy is a tap on the flat map's pin: its own click (a card in the panel, a fly-to), and its popup shown
  // on the 3D map, since the flat map's popup opens out of sight under it.
  function pin3dTap(g) {
    // (its flat pin just taken off and put back by its layer, drawRoadExtras: the new one, now)
    if (!map.hasLayer(g.l)) pins3d();
    const l = g.l;
    if (!map.hasLayer(l) || gen.get(l) !== g) return;
    // The popup this tap opens, the pin's own (bindPopup: closures, bike parks, gates, wildfires) or one its click
    // makes (a rider-added trail's). Meanwhile the flat map must not slide to fit a popup nobody sees there: the 3D
    // map follows the flat map's moves.
    // And a tap that flies the flat map somewhere (a riding area's name: areas.js map.flyTo) jumps it there instead: the
    // 3D map follows the flat map only once it has stopped, so nothing moved for the 1 to 2 s the hidden flat map took
    // to fly, about 3 s in all (review 2026-12-18). Now the 3D map's own flight starts with the tap (from2d, 1.2 s).
    let opened = null;
    const seen = (e) => { opened = e.popup; }, pan = L.Popup.prototype._adjustPan, fly = map.flyTo;
    map.on("popupopen", seen);
    L.Popup.prototype._adjustPan = function () {};
    map.flyTo = function (c, z) { return map.setView(c, z == null ? map.getZoom() : z, { animate: false }); };
    try { l.fire("click", { latlng: l.getLatLng() }); } finally { map.flyTo = fly; L.Popup.prototype._adjustPan = pan; map.off("popupopen", seen); }
    if (opened && map.hasLayer(opened)) pop3dShow(l, opened);
  }
  // The flat map's popup, on the 3D map: its own content box is moved into a MapLibre popup (so its links and buttons
  // work as they are) and put back when it closes, for the flat map's next use of it.
  function pop3dHide() {
    const q = genPop;
    if (!q) return;
    genPop = null;
    try { q.pop.remove(); } catch {}
    try { q.node.style.maxHeight = q.mh; q.node.style.overflowY = q.ov; if (q.home && q.node.parentNode !== q.home) q.home.appendChild(q.node); } catch {}
  }
  function pop3dShow(l, p) {
    pop3dHide();
    const node = p._contentNode, a = (p.getLatLng && p.getLatLng()) || l.getLatLng();
    if (!node || !gl || !maplibregl.Popup) return;
    const home = node.parentNode;
    // Moved sideways to stay on the screen (MapLibre's own choice of side ran a phone-width popup off the edge of the
    // map), and above the pin or under it, whichever has more room between the buttons at the top of the map and the
    // phone's sheet (index.html tfMapPad). Never taller than that room: a long notice (a closure naming 25 trails) ran
    // off the top of the map or under the sheet with its close button (review 2026-12-18). The words scroll inside,
    // the close button stays put.
    const pt = gl.project([a.lng, a.lat]), W = box.clientWidth, H = box.clientHeight, w = Math.min(344, W - 32), r = box.getBoundingClientRect();
    const pad = window.tfMapPad ? window.tfMapPad() : null;
    const top = pad ? Math.max(0, pad.tl[1] - r.top) : 0, bottom = H - (pad ? Math.max(0, r.bottom - (innerHeight - pad.br[1])) : 0);
    const GAP = 28;   // from the pin's spot to the popup's box (its tip and the pin's own half), and 8 px from the edge
    const above = pt.y - GAP - top - 8, below = bottom - 8 - (pt.y + GAP), up = above >= below;
    const dx = Math.round(Math.max(8 + w / 2 - pt.x, Math.min(W - 8 - w / 2 - pt.x, 0)));
    const mh = node.style.maxHeight, ov = node.style.overflowY;
    // (26: the words' own margins above and under them; at least a few lines, whatever the room)
    node.style.maxHeight = Math.max(96, Math.min(innerHeight * 0.6, up ? above : below) - 26) + "px"; node.style.overflowY = "auto";
    const pop = new maplibregl.Popup({ className: "tf-pop3d", closeButton: true, closeOnClick: true, focusAfterOpen: false, anchor: up ? "bottom" : "top", offset: [dx, up ? -18 : 18], maxWidth: w + "px" }).setLngLat([a.lng, a.lat]).setDOMContent(node).addTo(gl);
    const x = pop.getElement() && pop.getElement().querySelector(".maplibregl-popup-close-button");
    if (x) x.setAttribute("aria-label", window.tfLang && window.tfLang.t ? window.tfLang.t("Close") : "Close");
    genPop = { pop, l, p, node, home, mh, ov };
    // Closed here (its X, a tap on the map): the flat map's popup closes too.
    pop.on("close", () => { if (genPop && genPop.pop === pop) { pop3dHide(); if (map.hasLayer(p)) map.closePopup(p); } });
  }
  // Closed by the flat map (another popup opened): gone here too. Closed because its pin was taken off the flat map:
  // kept until the pins are looked at again, where an identical pin put back in its place keeps it open (pins3d "gone").
  map.on("popupclose", (e) => { if (genPop && e.popup === genPop.p) { if (map.hasLayer(genPop.l)) pop3dHide(); else pins3dSoon(); } });
  map.on("layeradd layerremove", (e) => {
    if (!(e.layer instanceof L.Marker)) return;
    if (e.type === "layeradd") flatMarkers.add(e.layer); else flatMarkers.delete(e.layer);
    pins3dSoon();
  });
  map.on("moveend zoomend", pins3dSoon);
  // The 3D map built or back after a pause, the ground it shows changed with no move of the flat map, panes shown or
  // hidden by a sport or a Skiing layer, slackcountry names hidden or shown in a crowd.
  ["tf:map3d", "tf:seen", "tf:sport", "tf:ski-layers", "tf:sc-declutter"].forEach((ev) => window.addEventListener(ev, pins3dSoon));

  // ---------- keep the two cameras together ----------
  // MapLibre zoom levels are one less than Leaflet's (512 px tiles against 256 px).
  let searchView = 0, searchAt = 0, searchTilt = false;   // (searchTilt: the first tilt up after opening keeps the search's 55°)
  let searchTo = null;
  // o: { lat, lon, dy } the place, and how far above the middle of the screen it should sit (the phone sheet covers the bottom)
  window.tf3dSearchView = (o) => {   // place-search.js: the next move is a search result
    searchAt = Date.now(); searchView = searchAt + 1500; searchTilt = true; searchTo = o || null; setTimeout(settle, 1500);
    // The ground's height at the place, asked right away (one small tile): the camera is aimed at it when it lands if
    // the view's own heights aren't in yet. Before, the camera kept the height of where it came from (alex's recording
    // 2026-11-09: Microwave Ridge, 2,000 m, searched from the valley, aimed at 770 m): it landed inside the ridge, a few
    // metres from a blurry slope, for about 10 s, until a later check moved it up.
    if (o && o.lat != null) o.h = heightAt(o.lat, o.lon).catch(() => null);
    if (o && o.km) turnToSee(o, searchAt);
  };
  // The ground's height at a point (m, as the 3D map draws it: its exaggeration included), from a zoom 12 heights tile.
  const heightTiles = new Map();
  async function heightAt(lat, lon, z = 12) {
    const n = 2 ** z, fx = ((lon + 180) / 360) * n, la = (lat * Math.PI) / 180, fy = ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n;
    const tx = Math.floor(fx), ty = Math.floor(fy), k = `${z}/${tx}/${ty}`;
    if (!heightTiles.has(k)) {
      if (heightTiles.size > 8) heightTiles.delete(heightTiles.keys().next().value);
      const t = demTile(z, tx, ty, new AbortController().signal).then((img) => {
        const cv = new OffscreenCanvas(img.width, img.height), cx = cv.getContext("2d", { willReadFrequently: true });
        cx.drawImage(img, 0, 0); return cx.getImageData(0, 0, img.width, img.height);
      });
      heightTiles.set(k, t); t.catch(() => heightTiles.delete(k));
    }
    const d = await heightTiles.get(k), px = Math.min(d.width - 1, Math.floor((fx - tx) * d.width)), py = Math.min(d.height - 1, Math.floor((fy - ty) * d.height)), i = (py * d.width + px) * 4;
    const e = d.data[i] * 256 + d.data[i + 1] + d.data[i + 2] / 256 - 32768, t = gl && gl.getTerrain && gl.getTerrain();
    return e * ((t && t.exaggeration) || 1);
  }
  // Turn the 3D camera to the side the place is seen from best (alex 2026-11-03: Sky Pilot was looked at from behind
  // its ridges; "rotate map so we can see better the location"): of 12 directions around it, the one where the
  // ground between the camera and the place stays lowest under the line of sight (55° tilt: 35° down to the place),
  // then the lower, open side (a valley rather than more mountains). North-up when it makes no real difference.
  async function turnToSee(o, at) {
    try {
      const z = o.km > 8 ? 9 : 10, n = 2 ** z, R = Math.max(1.5, o.km), sig = new AbortController().signal, tiles = new Map();
      const elev = async (lat, lon) => {
        const fx = ((lon + 180) / 360) * n, la = (lat * Math.PI) / 180, fy = ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n;
        const tx = Math.floor(fx), ty = Math.floor(fy), k = `${tx}/${ty}`;
        if (!tiles.has(k)) tiles.set(k, demTile(z, tx, ty, sig).then((img) => {
          const cv = new OffscreenCanvas(img.width, img.height), cx = cv.getContext("2d", { willReadFrequently: true });
          cx.drawImage(img, 0, 0); return cx.getImageData(0, 0, img.width, img.height);
        }));
        const d = await tiles.get(k), px = Math.min(d.width - 1, Math.floor((fx - tx) * d.width)), py = Math.min(d.height - 1, Math.floor((fy - ty) * d.height)), i = (py * d.width + px) * 4;
        return d.data[i] * 256 + d.data[i + 1] + d.data[i + 2] / 256 - 32768;
      };
      const at0 = await elev(o.lat, o.lon), tan = Math.tan((35 * Math.PI) / 180), cosL = Math.cos((o.lat * Math.PI) / 180);
      const dirs = [];
      for (let a = 0; a < 360; a += 30) {   // a: compass direction from the place to the camera
        let block = -Infinity, sum = 0, cnt = 0;
        for (const f of [0.35, 0.6, 0.9, 1.3, 1.8, 2.5]) {
          const d = f * R, la = o.lat + (d * Math.cos((a * Math.PI) / 180)) / 111.32, lo = o.lon + (d * Math.sin((a * Math.PI) / 180)) / (111.32 * cosL);
          const e = await elev(la, lo);
          block = Math.max(block, e - (at0 + d * 1000 * tan)); sum += e; cnt++;
        }
        dirs.push({ a, score: Math.max(0, block) + 0.15 * (sum / cnt - at0) });
      }
      const south = dirs.find((x) => x.a === 180), best = dirs.reduce((m, x) => (x.score < m.score ? x : m));
      const bearing = best.score > south.score - 60 ? 0 : ((best.a + 180) % 360 + 540) % 360 - 180;   // 0: nothing better than north-up
      const go = () => {
        if (!gl || searchAt !== at || Date.now() - handAt < 3000) return;
        if (gl.isMoving() || syncing) { setTimeout(go, 250); return; }
        if (Math.abs(((gl.getBearing() - bearing) % 360 + 540) % 360 - 180) < 5) return;
        gl.easeTo({ center: [o.lon, o.lat], ...(o.dy ? { offset: [0, -o.dy] } : {}), bearing, duration: 1400 });
        gl.once("moveend", () => { to2d(); settle(); });   // the flat map turns with it
      };
      go();
    } catch {}
  }
  // A move of the flat map while the 3D map is still flying to the last one isn't dropped: it's flown to as soon as
  // that flight's guard ends (alex 2026-11-16: picked Lord of the Loams from search in 3D and the 3D map stayed on all
  // of BC; the trail's own move came a moment after the search's first one and was lost).
  // The other way round too: the person's own move of the 3D map that ends while that guard is still on isn't dropped
  // either. The flat map takes it when the guard ends (missed3d). Before, a drag let go within 1.3 s of a flight (a
  // riding area's name tapped, a notice closed) never reached the flat map: the pins were still drawn for the place
  // the flight went to, and the 2D button opened the flat map there (found 2026-12-26, in the phone check's 3D steps).
  let flying2d = false, missed2d = false, missed3d = false;
  function from2d() {
    if (!gl) return;
    if (syncing) { if (flying2d) missed2d = true; return; }
    missed3d = false;   // (the flat map moved after it: the newer of the two)
    syncing++;
    const c = map.getCenter();
    // The flat map moving because the 3D map just moved it (its zoom rounded to a whole step) is not a new
    // place: flying there would zoom and turn the 3D map again after the person let go.
    if (last2d && map.getZoom() === last2d.zoom && Math.abs(bearing2d() - last2d.bearing) < 0.5 &&
        map.latLngToContainerPoint(c).distanceTo(map.latLngToContainerPoint(last2d.c)) < 2) { syncing--; return; }
    last2d = null;
    // (a move while it tilts up would stop the tilt halfway: this one finishes it)
    // A search result is looked at 55° down, not 70°: tilted all the way, the far valleys took the screen.
    const search = Date.now() < searchView, to = search && searchTo;
    const look = search ? { pitch: Math.min(tilt, 55) } : Date.now() < tiltEnd ? { pitch: tilt } : {};
    searchView = 0; searchTo = null;
    // (a search result: the place itself in the middle of what the sheet leaves showing)
    gl.flyTo({ center: to ? [to.lon, to.lat] : [c.lng, c.lat], ...(to && to.dy ? { offset: [0, -to.dy] } : {}), zoom: map.getZoom() - 1, bearing: bearing2d(), duration: 1200, ...look });
    flying2d = true; missed2d = false;
    setTimeout(() => {
      syncing--; flying2d = false;
      if (missed2d) { missed2d = false; if (on) from2d(); }
      else if (missed3d) { missed3d = false; if (on && gl && !gl.isMoving()) to2d(); }   // (still moving: its own end brings it)
    }, 1300);
    // A search result: aimed at the ground as soon as it lands, not at the next check (up to 10 s later when the map
    // was still moving then), from the place's height on the 3D map when it's in, else its own height (heightAt).
    // MapLibre's flight keeps the height it started from when the place's heights aren't in yet. Then the place is put
    // back where it should sit on the screen (aimed lower, it ended up above the top of the screen).
    if (to) gl.once("moveend", () => {
      const aim = (e) => {
        if (!gl || e == null || !isFinite(e) || gl.isMoving() || Date.now() - handAt < 3000 || !gl.setCenterElevation) return;
        if (Math.abs(e - gl.getCenterElevation()) > 30) gl.setCenterElevation(e);
        place(0);
      };
      // The place where it should sit (dy above the middle), measured on the screen and moved there: a move with an
      // offset counts the offset on the flat ground at the old height, and left the place off the top of the screen.
      const place = (n) => {
        if (!gl || gl.isMoving() || Date.now() - handAt < 3000) return;
        groundCenter();
        const cv = gl.getCanvas(), at = gl.project([to.lon, to.lat]), dx = at.x - cv.clientWidth / 2, dy = at.y - (cv.clientHeight / 2 - (to.dy || 0));
        if (n > 3 || Math.hypot(dx, dy) < 15) { if (n) to2d(); return; }
        gl.panBy([dx, dy], { duration: n ? 200 : 350 });
        gl.once("moveend", () => place(n + 1));
      };
      const e = gl.queryTerrainElevation([to.lon, to.lat]);
      if (e != null) aim(e); else if (to.h) to.h.then(aim);
    });
    settle();
  }
  // After a jump: aim at the ground (again as its heights come in: the 3D map is rarely still long enough to go idle),
  // and a search result is looked at 55° down even if the first tilt up after opening ran after it. Not once the
  // person has moved the 3D map themselves.
  let handAt = 0;
  function settle(n = 0) {
    if (!gl || Date.now() - handAt < 3000) return;
    if (!gl.isMoving()) {
      groundCenter();
      if (Date.now() - searchAt < 12000 && gl.getPitch() > 56) gl.easeTo({ pitch: 55, duration: 500 });
    }
    if (n < 6) setTimeout(() => settle(n + 1), 700 * (n + 1));
  }
  // After a long jump the camera can keep aiming at the height of the place it came from (alex 2026-11-03: searching
  // Bromont, 300 m high, from Whistler aimed at 2,200 m): tilted 70°, it then looks kilometres past the place and the
  // place sits at the bottom of the screen. Once the ground's heights there are in, aim at the ground itself.
  // Never after the person's own move (pan, tilt, turn, zoom): MapLibre has already put the middle back on the ground
  // there, keeping the camera where it was, and this moved the camera itself, up or down by the difference: after a
  // tilt up to the horizon, whose middle is far off, it dropped ~4.6 km at the next stop (alex 2026-11-10: "zoom out
  // or in when you move up and down").
  let byHand = false;
  function groundCenter() {
    if (!gl || !gl.setCenterElevation || byHand || gl.isMoving() || Date.now() - handAt < 3000) return;
    const e = gl.queryTerrainElevation(gl.getCenter());
    if (e != null && Math.abs(e - gl.getCenterElevation()) > 30) gl.setCenterElevation(e);
  }
  function to2d() {
    if (!gl) return;
    if (syncing) { if (flying2d) missed3d = true; return; }
    syncing++;
    const c = gl.getCenter();
    map.setView([c.lat, c.lng], Math.round(gl.getZoom() + 1), { animate: false });
    if (map.setBearing) { map.setBearing(-gl.getBearing()); map.fire("rotateend"); }
    last2d = { c: map.getCenter(), zoom: map.getZoom(), bearing: bearing2d() };
    setTimeout(() => syncing--, 0);
  }
  map.on("moveend rotateend", () => { if (on) from2d(); });
  // What the 3D map really shows, for the pins drawn on it (huts in Skiing, places in Hiking). Tilted, it reaches far
  // past the flat map under it, which only covers the middle of the view: pins drawn for the flat map's box left the
  // far huts out (alex 2026-12-10 at Rogers Pass on the computer: "some cabin dont show on my computer but on my phone
  // yes"; Sorcerer, Sunrise and Vista Lodge were on the ground in view with no pin). null while 3D isn't on screen.
  window.tf3dSeen = () => {
    if (!on || !gl) return null;
    // (worked out from the camera as for native 3D, index.html tfSeenOf, so both show the same pins for the same view)
    if (!window.tfSeenOf) return null;
    const c = gl.getCenter(), cv = gl.getCanvas();
    // (the map's own size, not the canvas's: reading clientWidth makes the browser work out the page's layout first)
    const t = gl.transform;
    return window.tfSeenOf({ lat: c.lat, lon: c.lng, zoom: gl.getZoom(), pitch: gl.getPitch(), bearing: gl.getBearing() }, (t && t.width) || cv.clientWidth, (t && t.height) || cv.clientHeight);
  };
  // A move the page made itself (the tilt as 3D opens, a search's or a card's flight, a flyover leg) doesn't move the flat
  // map, so pins drawn for what the 3D map shows (huts) are drawn again once it stops: "tf:seen" (winter.js, hike.js).
  let seenT = 0;
  function seenMoved() {
    clearTimeout(seenT);
    seenT = setTimeout(() => { if (on && gl && !gl.isMoving()) window.dispatchEvent(new Event("tf:seen")); }, 200);
  }
  // The flat map turned by b degrees (rotate.js) shows the compass direction -b at the top, which is MapLibre's bearing.
  function bearing2d() { return map.getBearing ? -map.getBearing() : 0; }

  // ---------- terrain heights ----------
  // Mapterhorn (free, open) has 2 m lidar heights for much of BC and 30 m everywhere else, as 512 px
  // Terrarium tiles. Where it has no tile at a zoom (outside the lidar areas) or can't be reached,
  // the same spot comes from AWS Terrain Tiles (four 256 px tiles one zoom deeper, stitched), or
  // else from the parent tile, enlarged. Both use the Terrarium colour code, so they mix freely.
  const MAPTERHORN = (z, x, y) => `https://tiles.mapterhorn.com/${z}/${x}/${y}.webp`;
  const AWS = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  const missing = new Set();    // Mapterhorn tiles that don't exist; their children don't either
  const isMissing = (z, x, y) => { for (; z >= 0; z--, x >>= 1, y >>= 1) if (missing.has(`${z}/${x}/${y}`)) return true; return false; };
  // Offline maps (offline.js, "3D map" ticked) keep Mapterhorn's heights down to zoom 12 (SAVED_DEM_Z), and since
  // 2026-11-21 (alex: "same quality off line") down to their own detail, zoom 15 at full detail (dz in the saved list).
  // With no signal a tile closer than the deepest saved one is cut from those straight away instead of trying sites
  // that can't answer.
  const SAVED_DEM_Z = 12;
  // Per tile: only inside an area saved that deep (elsewhere the sites can't answer, and on a weak signal waiting
  // for them would hold the near ground back).
  let deepAreas = null;
  const loadDeep = () => {
    if (!deepAreas) { try { deepAreas = (JSON.parse(localStorage.getItem("tf-offline-areas")) || []).filter((a) => +a.dz > SAVED_DEM_Z && Array.isArray(a.box)); } catch { deepAreas = []; } }
    return deepAreas;
  };
  window.addEventListener("tf:offline", () => { deepAreas = null; });
  window.addEventListener("storage", () => { deepAreas = null; });
  const tileLon = (x, z) => (x / 2 ** z) * 360 - 180;
  const tileLat = (y, z) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
  const offDeep = (z, x, y) => {
    if (navigator.onLine || z <= SAVED_DEM_Z) return false;
    const n = tileLat(y, z), s = tileLat(y + 1, z), w = tileLon(x, z), e = tileLon(x + 1, z);
    return !loadDeep().some((a) => +a.dz >= z && a.box[0] < n && a.box[2] > s && a.box[1] < e && a.box[3] > w);
  };
  async function image(url, signal) {
    const r = await fetch(url, { signal });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
    return createImageBitmap(await r.blob());
  }
  async function demTile(z, x, y, signal) {
    if (!isMissing(z, x, y) && !offDeep(z, x, y)) {
      try { return await image(MAPTERHORN(z, x, y), signal); }
      catch (e) { if (signal.aborted) throw e; if (e.status === 404 || e.status === 204) missing.add(`${z}/${x}/${y}`); }
    }
    const cv = new OffscreenCanvas(512, 512), cx = cv.getContext("2d");
    cx.imageSmoothingEnabled = false;   // blending pixels would scramble the colour-coded heights
    if (z + 1 <= 15 && navigator.onLine) {
      try {
        const parts = await Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => image(AWS(z + 1, 2 * x + dx, 2 * y + dy), signal)));
        parts.forEach((b, i) => cx.drawImage(b, (i % 2) * 256, (i >> 1) * 256));
        return cv;
      } catch (e) { if (signal.aborted) throw e; }
    }
    if (z === 0) throw new Error("no terrain");
    const parent = await demTile(z - 1, x >> 1, y >> 1, signal), size = parent.width / 2;
    return enlarge(parent, (x % 2) * size, (y % 2) * size, size);
  }
  // A quarter of the parent tile made into a whole tile, the heights blended smoothly between its points. Copying each
  // point as a block (as before 2026-11-21) made steps of up to 20 m every few metres, which the shaded 3D ground showed
  // as ripples all over the mountains with no signal (alex: "we are suppose to have the same quality off line").
  // Blending the colour-coded pixels themselves would scramble the heights, so they're decoded, blended, coded again.
  function enlarge(parent, sx, sy, size) {
    const src = new OffscreenCanvas(size + 1, size + 1), sc = src.getContext("2d", { willReadFrequently: true });
    sc.imageSmoothingEnabled = false;
    // one point more right and down (the edge one repeated past the tile's end), so the last pixels have a neighbour
    sc.drawImage(parent, sx, sy, size, size, 0, 0, size, size);
    sc.drawImage(src, size - 1, 0, 1, size, size, 0, 1, size);
    sc.drawImage(src, 0, size - 1, size + 1, 1, 0, size, size + 1, 1);
    const p = sc.getImageData(0, 0, size + 1, size + 1).data, w = size + 1;
    const h = new Float32Array(w * w);
    for (let i = 0; i < h.length; i++) h[i] = p[i * 4] * 256 + p[i * 4 + 1] + p[i * 4 + 2] / 256;
    const out = new OffscreenCanvas(512, 512), oc = out.getContext("2d"), img = oc.createImageData(512, 512), d = img.data, f = size / 512;
    for (let j = 0; j < 512; j++) {
      const v = (j + 0.5) * f - 0.5, y0 = Math.max(0, Math.floor(v)), ty = Math.min(1, Math.max(0, v - y0)), r0 = y0 * w, r1 = Math.min(size, y0 + 1) * w;
      for (let i = 0; i < 512; i++) {
        const u = (i + 0.5) * f - 0.5, x0 = Math.max(0, Math.floor(u)), tx = Math.min(1, Math.max(0, u - x0)), x1 = Math.min(size, x0 + 1);
        const e = (h[r0 + x0] * (1 - tx) + h[r0 + x1] * tx) * (1 - ty) + (h[r1 + x0] * (1 - tx) + h[r1 + x1] * tx) * ty;
        const k = (j * 512 + i) * 4, q = Math.round(e * 256);
        d[k] = q >> 16; d[k + 1] = (q >> 8) & 255; d[k + 2] = q & 255; d[k + 3] = 255;
      }
    }
    oc.putImageData(img, 0, 0);
    return out;
  }
  // The height under the view's centre comes first. The 3D map stays flat, "Loading the mountains…" up, until it's in,
  // and MapLibre only asks for it once its library has started and the map's style is in (deep test, alex 2026-11-09:
  // "if something is taking a long time to load or open I want to know so we can upgrade that"). It's fetched on the
  // flat map once it's been still a few seconds (a handful per visit, ~200 KB each, kept by sw.js for 7 days) and the
  // moment ⛰ 3D is tapped, so it's already here when MapLibre asks: the tilt starts ~1 s sooner.
  const warmDem = new Map();   // Mapterhorn address -> its bytes (a promise, null if it failed)
  let warmed2d = 0;
  const WARM_2D_MAX = 8;
  function centreTile(z) {
    const c = map.getCenter(), n = 2 ** z, lat = Math.max(-85, Math.min(85, c.lat)) * Math.PI / 180;
    const x = Math.floor((c.lng + 180) / 360 * n), y = Math.floor((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * n);
    return [z, Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, y))];
  }
  function warmCentre() {
    if (!navigator.onLine) return false;
    // The 3D map opens one zoom out from the flat map, and its heights come one zoom coarser than that (MapLibre).
    const [z, x, y] = centreTile(Math.max(0, Math.min(14, Math.floor(map.getZoom() - 2))));
    if (isMissing(z, x, y)) return false;
    const url = MAPTERHORN(z, x, y);
    if (warmDem.has(url)) return false;
    if (warmDem.size > 12) warmDem.delete(warmDem.keys().next().value);
    warmDem.set(url, fetch(url).then((r) => {
      if (r.status === 404 || r.status === 204) missing.add(`${z}/${x}/${y}`);
      return r.ok ? r.arrayBuffer() : null;
    }).catch(() => null));
    return true;
  }
  let warmDemT = 0;
  map.on("movestart", () => clearTimeout(warmDemT));
  map.on("moveend", () => {
    clearTimeout(warmDemT);
    if (on || warmed2d >= WARM_2D_MAX || map.getZoom() < 9 || (navigator.connection && navigator.connection.saveData)) return;
    warmDemT = setTimeout(() => { if (!on && warmCentre()) warmed2d++; }, 3000);
  });
  let demProtocol = false;
  function addDemProtocol() {
    if (demProtocol) return;
    demProtocol = true;
    maplibregl.addProtocol("tfdem", async (params, abort) => {
      const [z, x, y] = params.url.replace("tfdem://", "").split("/").map(Number);
      const warm = warmDem.get(MAPTERHORN(z, x, y));
      if (warm) { warmDem.delete(MAPTERHORN(z, x, y)); const b = await warm; if (b) return { data: b }; }
      if (!isMissing(z, x, y) && !offDeep(z, x, y)) {   // the usual case: Mapterhorn's own tile, passed on as it is
        const r = await fetch(MAPTERHORN(z, x, y), { signal: abort.signal }).catch((e) => { if (abort.signal.aborted) throw e; return null; });
        if (r && r.ok) return { data: await r.arrayBuffer() };
        if (r && (r.status === 404 || r.status === 204)) missing.add(`${z}/${x}/${y}`);
      }
      // Handed over as a picture, not PNG bytes: encoding a canvas on the page waits for the graphics card to finish
      // drawing the 3D map, which froze turning the map for a moment on every new tile (alex, 2026-10-24).
      const t = await demTile(z, x, y, abort.signal);
      return { data: t instanceof OffscreenCanvas ? t.transferToImageBitmap() : t };
    });
  }

  // ---------- winter photos ----------
  // tfwinter://full|live/z/x/y draws snow into the sharp Esri photo itself, pixel by pixel, so the
  // photo's texture stays. Where the snow goes: NASA's latest VIIRS snow map. "live" draws it everywhere, "fill"
  // only outside last winter's photos (it lies under them in Winter, so Winter has snow everywhere). Then, like real winter
  // photos: open ground, clearings and alpine go white, dark conifer forest keeps its trees with only a
  // dusting, and cliffs too steep to hold snow stay rock. The hillshade layer adds the relief.
  // Esri satellite photos through alex's ArcGIS Location Platform key (go-public checklist item 9, alex 2026-11-04): a
  // public-app key that only works from allduf.github.io and the iPhone app (capacitor://localhost), basemaps only, free
  // tier, pay-as-you-go off. It expires 2027-11-03: make a new one in the ArcGIS dashboard and replace it everywhere
  // (grep ESRI_KEY). The keyless server.arcgisonline.com is not licensed for apps.
  const ESRI_KEY = "AAPTaKR9-TZuN1eH02ABP_Bc5vw..xMXwwXkMDQjjAb6upb_kd_5vMlcLigPBWjvps-PK5ZIG3OO6KcxIe0Uf1nDiRYPXn8aWbYeu8vclWxP8ixOamgo8knt9spJ68YrIkl4_uYxkwhVBe2q2UmbwGV6TrGGUC6f--1S-Wl8amiPutWrCbgXFAEMKU67Z9HBb9W96-91gD8yhmr3GJCovCz1FDIwo5HRYbf35VT1pNMNH_UqJ9On9HCax9F82Nwfnb7eB-z8geDk1CqAXsRzoT6FIHJaKAT1_xZvTNIpw";
  const ESRI_NOW = "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=" + ESRI_KEY;
  // The iPhone's native 3D map (native-map.js) asks for the same keyed address: the keyless one isn't licensed for apps.
  window.tfEsriPhoto = () => ESRI_NOW;
  let summerTiles = ESRI_NOW;   // Esri's newest photos, or an older summer one here (summerHere below)
  const ESRI = (z, x, y) => summerTiles.replace("{z}", z).replace("{y}", y).replace("{x}", x);
  const LIVE_DAY = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);   // NASA posts with a delay
  // VIIRS on NOAA-20: MODIS Terra's snow map stopped in late November 2026 (every day answered 404, so the drawn snow was
  // gone, in Canada too: Japan check 2026-12-31). Same address, same colours. scripts/nasa-snow-check.mjs asks for a picture.
  const NASA_SNOW = (z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_NOAA20_NDSI_Snow_Cover/default/${LIVE_DAY}/GoogleMapsCompatible_Level8/${z}/${y}/${x}.png`;
  const cache = new Map();   // a few recent height / snow-map tiles, shared by neighbouring photo tiles (16 on phones: up to ~1 MB each)
  function cached(key, make) {
    if (!cache.has(key)) { const p = make(); cache.set(key, p); p.catch(() => cache.delete(key)); if (cache.size > (PHONE ? 16 : 48)) cache.delete(cache.keys().next().value); }
    return cache.get(key);
  }
  const pixels = (img) => { const cv = new OffscreenCanvas(img.width, img.height), cx = cv.getContext("2d", { willReadFrequently: true });
    cx.drawImage(img, 0, 0); return cx.getImageData(0, 0, img.width, img.height); };
  // The part of an ancestor tile (zoom pz) that lies under tile z/x/y, as [data, left, top, size].
  const under = async (pz, z, x, y, get) => {
    const k = z - pz, img = await get(pz, x >> k, y >> k), n = 1 << k, size = img.width / n;
    return [img, (x % n) * size, (y % n) * size, size];
  };
  // NASA's NDSI snow palette (gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_NDSI_Snow_Cover.xml) back to
  // the index, 1-100: 1-80 step green 240/210/180/150 every 20 with blue 128-147 inside each step, 81-99
  // are about (240,120-133,128-133), 100 is pure red. Clouds, night, water and bare land are transparent.
  const ndsi = (r, g, b) => r === 255 ? (g === 0 && b === 0 ? 100 : 0) : r !== 240 ? 0
    : g >= 150 && b >= 128 && b <= 147 && (240 - g) % 30 === 0 ? (240 - g) / 30 * 20 + b - 127 : g >= 120 && g <= 133 ? 90 : 0;
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  // The summer photo for a snow tile: the picked older summer photo, else (if Esri's archive won't send it) the newest
  // one, so a tile never comes back empty (that left holes in the 3D ground, alex 2026-10-24).
  // A photo that fails to download (a dropped connection, or Esri saying "too many requests" while hundreds of tiles
  // load at once) is asked again twice before giving up: a failed tile stays a blank square in the 3D ground.
  const getBytes = async (url, sig) => {
    for (let n = 0; ; n++) {
      try {
        const r = await fetch(url, { signal: sig });
        if (r.ok) return await r.arrayBuffer();
        if (r.status === 404 || n >= 2) throw new Error(`HTTP ${r.status}`);
      } catch (e) { if (sig.aborted || n >= 2 || /^HTTP/.test(e.message)) throw e; }
      await new Promise((ok) => setTimeout(ok, 600 * (n + 1) ** 2));
    }
  };
  // Which of Esri's photos each came from (summerTiles changes with the view): "evened" below needs to know.
  const photoFrom = new WeakMap();
  const from = (buf, tiles) => { photoFrom.set(buf, tiles); return buf; };
  const tileBytes = (z, x, y, sig) => {
    const tiles = summerTiles;
    return getBytes(ESRI(z, x, y), sig).then((buf) => from(buf, tiles), (e) => {
      if (sig.aborted || tiles === ESRI_NOW) throw e;
      return getBytes(ESRI_NOW.replace("{z}", z).replace("{y}", y).replace("{x}", x), sig).then((buf) => from(buf, ESRI_NOW));
    });
  };
  // Zoomed out, Esri's photo is a much darker one: lifted to match the photo from zoom 12 (index.html, tfFarPhoto).
  const farBytes = async (buf, sig) => {
    if (sig && sig.aborted) return buf;
    try {
      const pic = window.tfFarPhoto && await createImageBitmap(new Blob([buf]));
      const cv = pic ? window.tfFarPhoto(pic) : null;
      if (pic) pic.close();
      const blob = cv && await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.92));
      if (cv) cv.width = cv.height = 0;   // its memory freed now: an iPhone may keep a canvas until it runs out
      return blob ? await blob.arrayBuffer() : buf;
    } catch { return buf; }
  };
  // Esri's photos stop at a different zoom in each place (19 in town, 17-18 around Garibaldi Lake), and past that
  // Esri sends a grey "Map data not yet available" picture: zoomed in, most of the 3D ground was grey there (alex
  // 2026-10-26). Esri's tile map says which tiles exist (32 x 32 at a time, like EsriDeep on the flat map), so a
  // missing tile is cut from the deepest real photo above it and enlarged. The photo downloads while the tile map is
  // asked, so a tile that exists waits no longer than before.
  const ESRI_HAVE = "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tilemap";
  const haveBlocks = new Map();
  const esriHas = (z, x, y) => {
    const bx = x >> 5, by = y >> 5, k = `${z}/${bx}/${by}`;
    if (!haveBlocks.has(k)) {
      if (haveBlocks.size > 400) haveBlocks.delete(haveBlocks.keys().next().value);
      haveBlocks.set(k, fetch(`${ESRI_HAVE}/${z}/${by * 32}/${bx * 32}/32/32?token=${ESRI_KEY}`).then((r) => r.json())
        .then((j) => j.valid === false || !j.data || j.location?.left !== bx * 32 || j.location?.top !== by * 32 ? null : j.data).catch(() => null));
    }
    return haveBlocks.get(k).then((d) => d ? d[(y - by * 32) * 32 + (x - bx * 32)] === 1 : z <= 19);
  };
  // Up close: the patches in Esri's photo evened out (even-photo.js), as a picture. null: the photo as it came (a
  // province's own photo, or its colours aren't known yet: then that square is drawn again once they are).
  async function evened(buf, z, x, y, sig) {
    const tiles = photoFrom.get(buf);
    if (z <= 11 || !window.tfEven || !tiles) return null;
    let late = false;
    const grid = window.tfEven.later(z, x, y, tiles, ESRI_NOW, sig).then((g) => { if (late && g) evenLate(z, x, y); return g; });
    const g = await Promise.race([grid, new Promise((ok) => setTimeout(ok, 30))]);
    if (!g) late = true;
    if (!g || sig.aborted) return null;
    const pic = await createImageBitmap(new Blob([buf])), cv = window.tfEven.draw(pic, g, z, x, y, true);
    pic.close();
    return cv && cv.transferToImageBitmap();
  }
  // A square drawn before its colours were known is asked for again once they are. Only a tile that has its picture:
  // one still loading is looked at again a moment later, one that failed is left to "tileTries" (an "expired" tile with
  // no picture throws on every frame), and one off the screen waits for the end of the next move.
  const lateSquares = new Map();
  let lateSoon = 0, lateMap = null;
  function evenLate(z, x, y) {
    lateSquares.set(`${z}/${x}/${y}`, [z, x, y]);
    if (lateSquares.size > 400) lateSquares.delete(lateSquares.keys().next().value);
    if (gl && lateMap !== gl) { lateMap = gl; gl.on("moveend", lateLook); }
    lateLook();
  }
  function lateLook() {
    if (lateSoon || !lateSquares.size) return;
    lateSoon = setTimeout(() => {
      lateSoon = 0;
      const done = new Set(), again = [];
      let busy = false;
      for (const id of ["sat", "live", "fill", "winter"]) try {
        const src = gl && gl.getSource(id), m = gl && gl.style?.tileManagers?.[id], tiles = m?._inViewTiles;
        if (!src || !src.tiles || !tiles || typeof m._reloadTile !== "function") continue;
        const k = /^tfquad:/.test(src.tiles[0]) ? QUAD : 0, want = new Map();
        for (const [key, [z, x, y]] of lateSquares) { const t = `${z - k}/${x >> k}/${y >> k}`; want.set(t, [...(want.get(t) || []), key]); }
        for (const t of tiles.getAllIds()) {
          const tile = tiles.getTileById(t), c = tile?.tileID?.canonical, keys = c && want.get(`${c.z}/${c.x}/${c.y}`);
          if (!keys) continue;
          if (tile.state === "loaded") { again.push([m, t]); keys.forEach((key) => done.add(key)); }
          else if (tile.state !== "errored") busy = true;
        }
      } catch {}
      for (const key of done) lateSquares.delete(key);
      for (const [m, t] of again) try { m._reloadTile(t, "expired"); } catch {}
      if (busy) lateLook();
    }, 400);
  }
  // A photo ready to show: evened out where it can be.
  const photoPic = async (z, x, y, sig) => { const buf = await photoBytes(z, x, y, sig); return (await evened(buf, z, x, y, sig).catch(() => null)) || buf; };
  async function photoBytes(z, x, y, sig, asIs) {   // (asIs: a zoomed-out photo as Esri sends it)
    // Quebec's and New Brunswick's own air photos where Esri has only satellite (index.html, tfLocalPhoto).
    if (z >= 15 && window.tfLocalPhoto) { const local = await window.tfLocalPhoto(z, x, y, sig).catch((e) => { if (sig.aborted) throw e; return null; }); if (local) return local; }
    if (z > 11 && window.tfEven) window.tfEven.grid(z, x, y, summerTiles, ESRI_NOW, sig);   // (its colours, asked with the photo)
    // Handled at once: Esri answers "not found" for a missing tile while its tile map is still asked, and that waiting
    // promise was reported as an error (alex's computer 2026-12-02 5:51 PM, Hiking 3D near Squamish: 7 "HTTP 404"). The
    // caller still gets the failure when this tile is the one returned.
    const own = tileBytes(z, x, y, sig);
    own.catch(() => null);
    if (z <= 11 && !asIs) return own.then((buf) => farBytes(buf, sig));
    if (z <= 12 || await esriHas(z, x, y)) return own;
    let d = z - 1;
    while (d > 0 && d > z - 6 && !(await esriHas(d, x >> (z - d), y >> (z - d)))) d--;
    const k = z - d, n = 1 << k, buf = await tileBytes(d, x >> k, y >> k, sig);
    const big = await createImageBitmap(new Blob([buf]));
    const size = big.width / n, cv = new OffscreenCanvas(256, 256), cx = cv.getContext("2d");
    cx.imageSmoothingQuality = "high";
    cx.drawImage(big, (x % n) * size, (y % n) * size, size, size, 0, 0, 256, 256);
    big.close();
    return from(await (await cv.convertToBlob({ type: "image/jpeg", quality: 0.9 })).arrayBuffer(), photoFrom.get(buf));
  }
  // The photo tiles (summer, Live snow, Winter, Winter close-ups) arrive as pictures that MapLibre copies to the
  // graphics card and then forgets: each decoded picture (~0.25 MB) stays in memory until the browser cleans up,
  // which an iPhone may not do before it runs out. These ones are freed right after the copy instead (closeUploaded,
  // set up by fixDemLeak). Always a fresh picture here, never a shared one, so closing it can't blank another tile.
  const uploadOnce = new WeakSet();
  const photoFns = {};
  function photoProtocol(name, fn) {
    photoFns[name] = fn;
    maplibregl.addProtocol(name, async (params, abort) => {
      const r = await fn(params, abort);
      let d = r && r.data;
      if (d instanceof ArrayBuffer) { if (!d.byteLength) return r; d = await createImageBitmap(new Blob([d])); return { ...r, data: once(d) }; }
      return typeof ImageBitmap !== "undefined" && d instanceof ImageBitmap ? { ...r, data: once(d) } : r;
    });
  }
  const once = (bmp) => { uploadOnce.add(bmp); waiting.set(bmp, Date.now()); return bmp; };
  // ---------- four photos as one picture (computers) ----------
  // alex's recording, 2026-12-07 10:22 PM (Fishing in 3D on Satellite at Whistler, "other sport does it too"): 15 to 28
  // new frames a second while turning, with short stops. The photos are 256 px pictures shown at half size for
  // sharpness, so a wide screen holds ~1,450 of them (950 of Esri's, 490 of the late-summer mountains), and MapLibre
  // goes through every one of them several times a frame: ~21 ms of processor work a frame, more than the 16.7 ms a
  // frame may take. The same photos are now joined four at a time into one 512 px picture before MapLibre sees them
  // (a source one zoom up at twice the tile size: the very same pixels on the ground), so it juggles a quarter as many.
  // "tfquad://<photo protocol>/[...]/z/x/y" is that picture: its four pieces come from the protocol's own code above,
  // with all its rules (no download where there is no photo, enlarged where Esri has none, backups).
  // A piece that couldn't come (weak signal) fails the picture while it will be asked again once the map is still (the
  // Esri and Winter photos, up to 3 times: see "tileTries"). On the last try, with no connection, or for photos that
  // aren't asked again, the pieces that did come are shown and the missing one is left see-through, as its own tile
  // was before: three good photos are never lost to the fourth.
  // (Sixteen at a time, QUAD = 2, measured 15% less work again, but a picture then waits for sixteen downloads.)
  const QUAD = 1;
  const QUAD_AGAIN = { tfsat: 1, tfwinter: 1, tfwinterphoto: 1 }, quadTries = new Map();   // (the sources "tileTries" asks again)
  let quadProtocol = false;
  function addQuadProtocol() {
    if (quadProtocol) return;
    quadProtocol = true;
    maplibregl.addProtocol("tfquad", async (params, abort) => {
      const p = params.url.replace("tfquad://", "").split("/"), y = +p.pop(), x = +p.pop(), z = +p.pop(), name = p.shift(), mid = p.length ? p.join("/") + "/" : "";
      const fn = photoFns[name], sig = abort.signal;
      if (!fn) throw new Error("no photo source");
      const K = QUAD, N = 1 << K;
      const piece = async (i) => {
        const r = await fn({ ...params, url: `${name}://${mid}${z + K}/${x * N + (i % N)}/${y * N + Math.floor(i / N)}` }, abort);
        let d = r && r.data;
        if (d instanceof ArrayBuffer) d = d.byteLength ? await createImageBitmap(new Blob([d])) : null;
        if (d && !(d.width > 1)) { quadDrop(d); d = null; }   // the see-through tile of a place without a photo
        return d;
      };
      const got = await Promise.all(Array.from({ length: N * N }, (_, i) => i).map((i) => piece(i).then((d) => ({ d }), (e) => ({ failed: true, e }))));
      const bad = got.find((g) => g.failed), letGo = () => { for (const g of got) quadDrop(g.d); };
      if (sig.aborted) { letGo(); throw new DOMException("aborted", "AbortError"); }
      if (bad) {
        const tries = (quadTries.get(params.url) || 0) + 1, again = QUAD_AGAIN[name] && navigator.onLine !== false && tries < 3;
        if (quadTries.size > 2000) quadTries.clear();
        quadTries.set(params.url, tries);
        if (again || !got.some((g) => g.d)) { letGo(); throw bad.e || new Error("photo not loaded"); }
      } else quadTries.delete(params.url);
      if (!got.some((g) => g.d)) return { data: once(await createImageBitmap(new ImageData(1, 1))) };
      const size = Math.max(...got.map((g) => (g.d ? g.d.width : 0))), cv = new OffscreenCanvas(size * N, size * N), cx = cv.getContext("2d");
      got.forEach((g, i) => { if (g.d) cx.drawImage(g.d, (i % N) * size, Math.floor(i / N) * size, size, size); });
      letGo();
      return { data: once(cv.transferToImageBitmap()) };
    });
  }
  const quadDrop = (d) => { try { if (d && d.close) { waiting.delete(d); uploadOnce.delete(d); d.close(); } } catch {} };
  // A photo source for the 3D map: on a computer, the four-in-one pictures of the same photos.
  const quad = (s) => {
    if (PHONE || s.tileSize !== 128 || typeof OffscreenCanvas === "undefined") return s;
    addQuadProtocol();
    const K = QUAD;
    const o = { ...s, tileSize: 128 << K, maxzoom: s.maxzoom - K, tiles: s.tiles.map((u) => u.replace(/^(\w+):\/\//, "tfquad://$1/")) };
    if (s.minzoom) o.minzoom = Math.max(0, s.minzoom - K);
    return o;
  };
  // Every other picture layer on the 3D map is freed the same way (Skiing's snow and rain forecast, avalanche,
  // slope, heatmap; Hunting's and Fishing's painted layers; contours): all their tiles are new pictures too, and
  // with Snow and rain forecast on they were ~25 MB a view, made again each time new forecast points came in. A
  // phone ran out of memory again in Skiing 3D with it on, zoomed out over Whistler and Pemberton (alex, 2026-10-30).
  // A tile scrolled away before MapLibre took its picture never reaches the graphics card: it's let go right away
  // if the tile was already cancelled, else after WAIT_MS (a picture MapLibre takes is on the card at once).
  const waiting = new Map();   // picture -> when it was handed over, until it's on the graphics card
  const WAIT_MS = 20000;
  setInterval(() => {
    const old = Date.now() - WAIT_MS;
    for (const [bmp, t] of waiting) if (t < old) { waiting.delete(bmp); uploadOnce.delete(bmp); try { bmp.close(); } catch {} }
  }, 10000);
  function freeAllPictures() {
    if (maplibregl.addProtocol.tfFreed) return;
    const add = maplibregl.addProtocol;
    maplibregl.addProtocol = function (name, fn) {
      return add.call(this, name, async (params, abort) => {
        const r = await fn(params, abort), d = r && r.data;
        if (typeof ImageBitmap === "undefined" || !(d instanceof ImageBitmap) || uploadOnce.has(d)) return r;
        if (abort && abort.signal && abort.signal.aborted) { try { d.close(); } catch {} throw new DOMException("aborted", "AbortError"); }
        once(d);
        return r;
      });
    };
    maplibregl.addProtocol.tfFreed = true;
  }
  // Esri's photo couldn't come (weak or no signal): our own summer photo there, if there is one (index.html tfBackup),
  // enlarged past its deepest zoom as photoBytes does. Null where there's none: the tile stays empty as before.
  async function backupBytes(z, x, y, sig) {
    const B = window.tfBackup, b = B && B.tile ? await B.load() : null;
    let t = b ? B.tile(b, z, x, y) : null, r = null;
    // Past the zooms an area saved (no signal): the tile above it, down to zoom 11.
    while (t && !(r = await fetch(t.url, { signal: sig }).then((q) => (q.ok ? q : null), () => null)) && !sig.aborted) t = t.z > b.lo ? B.tile(b, t.z - 1, t.x >> 1, t.y >> 1) : null;
    if (!t || !r) return null;
    const buf = await r.arrayBuffer();
    if (t.z === z) return buf;
    const k = z - t.z, n = 1 << k, big = await createImageBitmap(new Blob([buf]));
    const size = big.width / n, cv = new OffscreenCanvas(256, 256), cx = cv.getContext("2d");
    cx.imageSmoothingQuality = "high";
    cx.drawImage(big, (x % n) * size, (y % n) * size, size, size, 0, 0, 256, 256);
    big.close();
    return (await cv.convertToBlob({ type: "image/jpeg", quality: 0.9 })).arrayBuffer();
  }
  let satProtocol = false;
  function addSatProtocol() {
    if (satProtocol) return;
    satProtocol = true;
    photoProtocol("tfsat", async (params, abort) => {
      const [z, x, y] = params.url.replace("tfsat://", "").split("/").map(Number);
      try { return { data: await photoPic(z, x, y, abort.signal) }; }
      catch (e) { if (abort.signal.aborted) throw e; const b = await backupBytes(z, x, y, abort.signal); if (b) return { data: b }; throw e; }
    });
  }
  let winterProtocol = false;
  function addWinterProtocol() {
    if (winterProtocol) return;
    winterProtocol = true;
    photoProtocol("tfwinter", async (params, abort) => {
      const [mode, zs, xs, ys] = params.url.replace("tfwinter://", "").split("/"), z = +zs, x = +xs, y = +ys, sig = abort.signal;
      // Inside last winter's photos nothing under them shows: no download at all. They come with their cloudy holes
      // already filled (winter-fill.js), so the ground is whole. Under the Winter photos these were ~210 tiles a view
      // at Whistler, twice the Winter photos, in the same download line, and each was painted with snow on the page:
      // the Winter photos arrived late and the map lagged (phone tests and alex, 2026-10-27).
      if (mode === "fill" && covered(await loadWinterBlocks(), z, x, y)) return noTile();
      const rawP = photoBytes(z, x, y, sig, true);   // (not lifted: trees and water are told by how dark they are, below)
      if (mode === "live") {   // a real recent photo first (liveRecent below)
        const recent = await liveRecent(z, x, y, z <= 11 ? await farBytes(await rawP, sig) : await rawP, sig).catch((e) => { if (sig.aborted) throw e; return null; });
        if (recent) { liveTiles++; liveSnowy++; return { data: recent }; }
      }
      const [raw, live] = await Promise.all([
        rawP,
        under(Math.min(z, 8), z, x, y, (a, b, c) => cached(`s${a}/${b}/${c}`, () => image(NASA_SNOW(a, b, c), new AbortController().signal).then(pixels))).catch(() => null)]);
      // How much snow NASA saw at each photo pixel (0 to 1), blended between its 500 m cells so edges
      // aren't blocky. The tile's colour is a code for the snow index (ndsi below), not a picture of snow:
      // pale yellow is the WEAKEST reading, red the strongest. Only a solid reading counts, so the faint
      // readings the satellite makes over bright rock, cloud edges and haze don't paint a mountain white.
      const W = 256, snowAt = new Float32Array(W * W);
      let any = false;
      if (live) {
        const [L, ll, lt, ls] = live, LW = L.width, cell = (cx, cy) => {
          cx = Math.min(LW - 1, Math.max(0, cx)); cy = Math.min(LW - 1, Math.max(0, cy));
          const i = (cy * LW + cx) * 4; if (!L.data[i + 3]) return 0;
          return smooth(35, 70, ndsi(L.data[i], L.data[i + 1], L.data[i + 2]));
        };
        for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
          const fx = ll + (px + 0.5) * ls / W - 0.5, fy = lt + (py + 0.5) * ls / W - 0.5, cx = Math.floor(fx), cy = Math.floor(fy), tx = fx - cx, ty = fy - cy;
          const v = (cell(cx, cy) * (1 - tx) + cell(cx + 1, cy) * tx) * (1 - ty) + (cell(cx, cy + 1) * (1 - tx) + cell(cx + 1, cy + 1) * tx) * ty;
          snowAt[py * W + px] = v; if (v > 0.02) any = true;
        }
      }
      if (mode === "live") { liveTiles++; if (any) liveSnowy++; }
      const plain = async () => ({ data: z <= 11 ? await farBytes(raw, sig) : (await evened(raw, z, x, y, sig).catch(() => null)) || raw });
      if (!any) return plain();   // no snow here today: the sharp photo exactly as it is
      const dz = Math.min(z, 13);
      const heights = await under(dz, z, x, y, (a, b, c) => cached(`d${a}/${b}/${c}`, () => demTile(a, b, c, new AbortController().signal).then(pixels))).catch(() => null);
      if (!heights) return plain();   // no heights for the slopes: the photo as it is rather than a hole
      const readOnce = (pic) => { const p = pixels(pic); pic.close(); return p; };   // (its memory freed now: an iPhone may run out first)
      const asSent = readOnce(await createImageBitmap(new Blob([raw]))), Q = asSent.data;   // Q: as Esri sent it, P: what is drawn
      const even = z > 11 ? await evened(raw, z, x, y, sig).catch(() => null) : null;
      const photo = even ? readOnce(even) : new ImageData(Q.slice(), asSent.width, asSent.height), P = photo.data;
      if (z <= 11 && window.tfFarPixels) window.tfFarPixels(P);
      const [dem, dl, dt, ds] = heights;
      const D = dem.data, DW = dem.width, h = (px, py) => {
        px = Math.min(DW - 1, Math.max(0, px | 0)); py = Math.min(DW - 1, Math.max(0, py | 0));
        const i = (py * DW + px) * 4; return D[i] * 256 + D[i + 1] + D[i + 2] / 256 - 32768;
      };
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / (1 << z))));
      const mpp = 40075016 * Math.cos(lat) / ((1 << dz) * DW);   // metres per height pixel
      for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
        const i = (py * W + px) * 4, r = Q[i], g = Q[i + 1], b = Q[i + 2];
        const hx = dl + (px + 0.5) * ds / W, hy = dt + (py + 0.5) * ds / W;
        let s = snowAt[py * W + px];
        if (s <= 0.02) continue;   // bare ground keeps the photo untouched
        const gx = h(hx + 1, hy) - h(hx - 1, hy), gy = h(hx, hy + 1) - h(hx, hy - 1);
        const slope = Math.atan(Math.hypot(gx, gy) / (2 * mpp)) * 57.3;
        s *= 1 - smooth(40, 55, slope);   // cliffs shed their snow
        const lum = 0.3 * r + 0.59 * g + 0.11 * b;
        const water = b > g + 8 && b > r + 15 && lum < 110;
        const forest = smooth(20, 6, lum - 55) * smooth(-4, 10, g - r);   // dark and green: trees
        const a = s * (water ? 0.15 : 0.95 - 0.75 * forest);   // trees keep their dark green, with a dusting
        const snow = 222 + (lum - 110) * 0.22;   // keeps the photo's light and shade in the snow
        P[i] += (snow - 6 - P[i]) * a; P[i + 1] += (snow - 2 - P[i + 1]) * a; P[i + 2] += (snow + 10 - P[i + 2]) * a;
      }
      return { data: await createImageBitmap(photo) };   // a picture, not JPEG bytes (see tfdem above)
    });
  }

  // ---------- summer photos without snow ----------
  // Esri's newest photo isn't always a summer one: at Bromont it's from May, with the ski runs still white, so
  // Summer showed spring snow and looked just like Live (alex, 2026-10-24). Esri keeps its older photos (World
  // Imagery Wayback, as in Old vs new photos): where the newest photo here wasn't taken June to September, the
  // newest older one that was is used instead (else one from October, then May). Picked for the zoom-11 square
  // (about 15 km) in the middle of the view; Live paints today's snow on the same photo. A new pick only changes
  // the tiles that load after it: swapping it into the whole map made every photo tile download again after each
  // move (hundreds at once), and the ones that failed stayed blank (alex, 2026-10-26).
  const WAYBACK = "https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json";
  const WB_TILEMAP = "https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tilemap";
  let waybackList = null, liveTiles = 0, liveSnowy = 0;
  const releases = () => waybackList || (waybackList = fetch(WAYBACK).then((r) => r.json()).then((j) => Object.entries(j).map(([k, v]) => ({
    num: +k, meta: v.metadataLayerUrl, pub: (/(\d{4}-\d{2}-\d{2})/.exec(v.itemTitle || "") || [, ""])[1],
    tiles: v.itemURL.replace("{level}", "{z}").replace("{row}", "{y}").replace("{col}", "{x}") })).sort((a, b) => b.pub.localeCompare(a.pub) || b.num - a.num))
    .catch(() => { waybackList = null; return null; }));
  // The month a release's photo here was taken (1-12), from Esri's photo metadata at zoom 15; 0 if unknown.
  async function photoMonth(r, lng, lat) {
    const q = new URLSearchParams({ f: "json", where: "1=1", outFields: "SRC_DATE2", returnGeometry: "false", geometryType: "esriGeometryPoint",
      spatialRel: "esriSpatialRelIntersects", inSR: "4326", geometry: `${lng},${lat}` });
    try {
      const a = (await (await fetch(`${r.meta}/8/query?${q}`)).json()).features?.[0]?.attributes, d = a && a.SRC_DATE2 ? new Date(a.SRC_DATE2) : null;
      return d && !isNaN(d) ? d.getUTCMonth() + 1 : 0;
    } catch { return 0; }
  }
  const SEASON = (m) => (m >= 6 && m <= 9 ? 3 : m === 10 ? 2 : m === 5 ? 1 : 0);
  // Walks back through the photos really taken here (each tile map answer names the release whose photo the tile
  // shows), at most 8. Resolves to a release, or null where the newest photo is the best one.
  async function findSummer(lng, lat) {
    const list = await releases();
    if (!list) return null;
    const n = 1 << 15, x = Math.floor((lng + 180) / 360 * n), y = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
    let i = 0, best = null, bestScore = -1;
    for (let k = 0; k < 8 && i < list.length; k++) {
      let j;
      try { j = await (await fetch(`${WB_TILEMAP}/${list[i].num}/15/${y}/${x}`)).json(); } catch { break; }
      if (!j || !j.data || j.data[0] !== 1) break;   // no photo this far back
      const r = list.find((q) => q.num === (j.select?.[0] ?? list[i].num)) || list[i], score = SEASON(await photoMonth(r, lng, lat));
      if (score > bestScore) { best = k ? r : null; bestScore = score; }
      if (score === 3) break;
      i = Math.max(i, list.indexOf(r)) + 1;
    }
    return best;
  }
  const summers = new Map();
  const summerAt = (lng, lat) => {
    const n = 2048, key = Math.floor((lng + 180) / 360 * n) + "/" + Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
    if (!summers.has(key)) summers.set(key, findSummer(lng, lat).catch(() => null));
    return summers.get(key);
  };
  async function summerHere() {
    if (!gl) return;
    const c = gl.getCenter(), r = await summerAt(c.lng, c.lat), tiles = r ? r.tiles : ESRI_NOW;
    if (gl) summerTiles = tiles;
  }

  // ---------- Live: the newest clear satellite photo ----------
  // Live used to be the Summer photo with NASA's snow map painted on: it could only add snow, never take away the
  // snow already in the photo. At Mount Brew the sharpest Esri photo is from July 2017, still white, while the
  // mountain was bare rock in October 2026, so Summer and Live looked the same (alex, 2026-11-02). Now Live is a
  // real photo taken in the last few weeks: NASA's Harmonized Landsat Sentinel-2 photos (30 m, every 2-3 days, on
  // GIBS like the snow map). NASA's search (CMR) says which passes over each ~40 km square were mostly cloud-free;
  // the newest is used, gaps in its strip filled from the next ones. Up close the photo is only 30 m, so the sharp
  // photo's fine detail (trees, rocks, roads) is laid over its colours. No clear pass in 60 days: the old way.
  const CMR = "https://cmr.earthdata.nasa.gov/search/granules.json";
  const HLS = (layer, day, z, x, y) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${day}/GoogleMapsCompatible_Level12/${z}/${y}/${x}.png`;
  const clearPasses = new Map();
  // Up to 3 passes [{layer, day}] over the point, newest first; [] when none was clear enough.
  const passesAt = (lng, lat) => {
    const n = 512, key = Math.floor((lng + 180) / 360 * n) + "/" + Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n);
    if (!clearPasses.has(key)) {
      if (clearPasses.size > 300) clearPasses.delete(clearPasses.keys().next().value);
      const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
      const q = `short_name=HLSS30&short_name=HLSL30&point=${lng.toFixed(3)},${lat.toFixed(3)}&temporal=${since}T00:00:00Z,&sort_key=-start_date&page_size=60`;
      const p = fetch(`${CMR}?${q}`).then((r) => r.json()).then((j) => {
        const all = (j.feed?.entry || []).map((e) => ({ layer: /HLS\.L30/.test(e.title) ? "HLS_L30_Nadir_BRDF_Adjusted_Reflectance" : "HLS_S30_Nadir_BRDF_Adjusted_Reflectance",
          day: (e.time_start || "").slice(0, 10), cloud: +(e.cloud_cover ?? 100) })).filter((g) => g.day);
        const seen = new Set(), pick = (max) => all.filter((g) => g.cloud <= max && !seen.has(g.layer + g.day) && seen.add(g.layer + g.day));
        let got = pick(30).slice(0, 3);   // newest first (CMR's order)
        if (!got.length) got = pick(60).sort((a, b) => a.cloud - b.cloud).slice(0, 2);
        return got;
      });
      p.catch(() => clearPasses.delete(key));
      clearPasses.set(key, p);
    }
    return clearPasses.get(key);
  };
  const tileLngLat = (z, x, y) => [(x + 0.5) / (1 << z) * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / (1 << z)))) * 180 / Math.PI];
  // ---------- Live, sharper: Sentinel-2 at 10 m (alex 2026-11-11: friend's tip, picked "Yes, switch Live to 10 m") ----------
  // The same satellites as half of NASA's HLS photos above, but at their full 10 m instead of 30 m. The phone reads the
  // true-colour picture (TCI.tif) of each pass straight from AWS Open Data (sentinel-cogs, free, CORS *, Copernicus data
  // that may be used commercially with the credit in credits.html): Element 84's Earth Search lists the passes, and each
  // file is a cloud-optimised GeoTIFF, so only the 512-1024 px squares under the view are downloaded, at the smallest of
  // its 5 sizes (10, 20, 40, 80, 160 m) that is still as sharp as the screen. No server, nothing to build or pay for.
  // Zoom 10 and up; further out, or when Earth Search or AWS don't answer, NASA's HLS as before.
  const S2_SEARCH = "https://earth-search.aws.element84.com/v1/search";
  const S2_MINZ = 12;
  const s2Lists = new Map();
  // The clear passes over the ~40 km square around the point: [{day, items: [{id, href, bbox, zone, cloud}]}], newest first.
  const s2PassesAt = (lng, lat) => {
    const n = 512, gx = Math.floor((lng + 180) / 360 * n), gy = Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n), key = gx + "/" + gy;
    if (!s2Lists.has(key)) {
      if (s2Lists.size > 300) s2Lists.delete(s2Lists.keys().next().value);
      const w = gx / n * 360 - 180, e = (gx + 1) / n * 360 - 180;
      const s = Math.atan(Math.sinh(Math.PI * (1 - 2 * (gy + 1) / n))) * 180 / Math.PI, nn = Math.atan(Math.sinh(Math.PI * (1 - 2 * gy / n))) * 180 / Math.PI;
      const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
      const body = { collections: ["sentinel-2-l2a"], bbox: [w, s, e, nn], datetime: `${since}T00:00:00Z/..`, limit: 40,
        query: { "eo:cloud_cover": { lt: 60 } }, sortby: [{ field: "properties.datetime", direction: "desc" }] };
      const p = fetch(S2_SEARCH, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then((j) => {
          // One square of the grid (S2B_10UEA_...) can be processed twice (_0_, _1_): keep the newest processing.
          const best = new Map();
          for (const f of j.features || []) {
            const m = /^S2[ABC]_(\d\d)([C-X])([A-Z]{2})_(\d{8})_(\d+)_L2A$/.exec(f.id), href = f.assets?.visual?.href;
            if (!m || !href || !/^https:\/\/sentinel-cogs\./.test(href) || m[2] < "N") continue;   // northern half only (Canada)
            const day = `${m[4].slice(0, 4)}-${m[4].slice(4, 6)}-${m[4].slice(6)}`, k = m[1] + m[2] + m[3] + day, old = best.get(k);
            if (!old || +m[5] > old.rev) best.set(k, { id: f.id, href, bbox: f.bbox, zone: +m[1], cloud: +(f.properties?.["eo:cloud_cover"] ?? 100), day, rev: +m[5] });
          }
          // By day, each grid square judged on its own clouds: on 2026-10-16 the square east of Whistler was 6% cloud
          // and the one west of it 60%, and the cloudy one was drawn over Whistler's west side.
          const days = (max) => {
            const byDay = new Map();
            for (const it of best.values()) if (it.cloud <= max) { if (!byDay.has(it.day)) byDay.set(it.day, []); byDay.get(it.day).push(it); }
            return [...byDay.entries()].map(([day, items]) => ({ day, items: items.sort((a, b) => a.cloud - b.cloud), cloud: Math.min(...items.map((i) => i.cloud)) }))
              .sort((a, b) => (a.day < b.day ? 1 : -1));
          };
          // Like HLS above: the 3 newest mostly clear days, else the 2 clearest of the cloudier ones.
          let got = days(30).slice(0, 3);
          if (!got.length) got = days(60).sort((a, b) => a.cloud - b.cloud).slice(0, 2);
          return got;
        });
      p.catch(() => s2Lists.delete(key));
      s2Lists.set(key, p);
    }
    return s2Lists.get(key);
  };
  // WGS84 to UTM metres (Krüger series, northern half), for zone `zone`.
  const utm = (lng, lat, zone) => {
    const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, n = f / (2 - f), A = a / (1 + n) * (1 + n * n / 4 + n ** 4 / 64);
    const al = [n / 2 - 2 * n * n / 3 + 5 * n ** 3 / 16, 13 * n * n / 48 - 3 * n ** 3 / 5, 61 * n ** 3 / 240];
    const phi = lat * Math.PI / 180, lam = (lng - (zone * 6 - 183)) * Math.PI / 180, e2 = 2 * Math.sqrt(n) / (1 + n);
    const t = Math.sinh(Math.atanh(Math.sin(phi)) - e2 * Math.atanh(e2 * Math.sin(phi)));
    const xi = Math.atan(t / Math.cos(lam)), eta = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
    let E = eta, N = xi;
    for (let j = 1; j <= 3; j++) { E += al[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); N += al[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); }
    return [500000 + k0 * A * E, k0 * A * N];
  };
  // A GeoTIFF's layout: for the full picture and each smaller copy, its size, square size and where each square is
  // in the file. All of it is in the first 16 KB of these files; one request each, kept for the session.
  const s2Heads = new Map();
  const s2Head = (href) => {
    if (!s2Heads.has(href)) {
      if (s2Heads.size > 40) s2Heads.delete(s2Heads.keys().next().value);
      const stop = new AbortController();
      const p = fetch(href, { headers: { Range: "bytes=0-16383" }, signal: stop.signal }).then((r) => { if (r.status !== 206) { stop.abort(); throw new Error(`HTTP ${r.status}`); } return r.arrayBuffer(); }).then((buf) => {
        const d = new DataView(buf), le = d.getUint16(0) === 0x4949, u16 = (o) => d.getUint16(o, le), u32 = (o) => d.getUint32(o, le);
        if (u16(2) !== 42) throw new Error("not a plain TIFF");
        const SZ = { 3: 2, 4: 4, 12: 8 }, levels = [];
        let ifd = u32(4), origin = null, px = null;
        while (ifd && ifd + 2 < buf.byteLength) {
          const n = u16(ifd), tag = {};
          for (let i = 0; i < n; i++) {
            const o = ifd + 2 + i * 12, t = u16(o), type = u16(o + 2), c = u32(o + 4), size = (SZ[type] || 1) * c;
            const at = size <= 4 ? o + 8 : u32(o + 8);
            const read = (k) => (type === 3 ? u16(at + k * 2) : type === 4 ? u32(at + k * 4) : type === 12 ? d.getFloat64(at + k * 8, le) : d.getUint8(at + k));
            tag[t] = { c, read, at };
          }
          const get = (t) => tag[t] && tag[t].read(0), arr = (t) => { const x = tag[t], out = new Float64Array(x.c); for (let k = 0; k < x.c; k++) out[k] = x.read(k); return out; };
          if (tag[33922]) origin = [tag[33922].read(3), tag[33922].read(4)];
          if (tag[33550]) px = tag[33550].read(0);
          if (get(259) !== 8 || get(277) !== 3 || !tag[324]) throw new Error("unexpected TIFF");
          levels.push({ w: get(256), h: get(257), tw: get(322), th: get(323), pred: get(317) || 1, offs: arr(324), counts: arr(325) });
          ifd = u32(ifd + 2 + n * 12);
        }
        if (!origin || !px || !levels.length) throw new Error("no position in TIFF");
        for (const L of levels) L.res = px * levels[0].w / L.w;   // metres a pixel
        return { origin, levels };
      });
      p.catch(() => s2Heads.delete(href));
      s2Heads.set(href, p);
    }
    return s2Heads.get(href);
  };
  // A square's packed bytes. A pass's picture never changes, so the squares are kept on the phone (Cache API, the
  // S2_KEEP newest, ~2.6 MB each at 10 m): coming back to an area costs no data. A view is ~6-15 MB the first time.
  const S2_CACHE = "tf-s2-squares", S2_KEEP = PHONE ? 60 : 160;
  let s2Puts = 0;
  async function s2Bytes0(href, off, len) {
    const key = `https://tf-s2.invalid/${encodeURIComponent(href)}/${off}`;
    const store = await caches.open(S2_CACHE).catch(() => null);
    const hit = store && await store.match(key).catch(() => null);
    if (hit) return hit.arrayBuffer();
    const stop = new AbortController(), r = await fetch(href, { headers: { Range: `bytes=${off}-${off + len - 1}` }, signal: stop.signal });
    if (r.status !== 206) { stop.abort(); throw new Error(`HTTP ${r.status}`); }   // never the whole 300 MB file
    const ab = await r.arrayBuffer();
    if (store) {
      store.put(key, new Response(ab)).then(async () => {
        if (++s2Puts % 8) return;   // now and then, drop the oldest beyond S2_KEEP
        const keys = await store.keys();
        for (const k of keys.slice(0, Math.max(0, keys.length - S2_KEEP))) await store.delete(k);
      }).catch(() => {});
    }
    return ab;
  }
  // Unpacked squares (RGB bytes), newest kept, up to a memory budget (phones crash on too much: [[iphone-crashes]]).
  const s2Blocks = new Map(), S2_BUDGET = (PHONE ? 48 : 160) * 1048576;
  let s2Bytes = 0;
  const s2Block = (href, head, li, bx, by) => {
    const key = `${href}|${li}|${bx}|${by}`;
    if (s2Blocks.has(key)) { const v = s2Blocks.get(key); s2Blocks.delete(key); s2Blocks.set(key, v); return v.p; }
    const L = head.levels[li], i = by * Math.ceil(L.w / L.tw) + bx, off = L.offs[i], len = L.counts[i];
    const entry = { p: null, size: L.tw * L.th * 3 };
    entry.p = !len ? Promise.resolve(null) : s2Bytes0(href, off, len)
      .then((zb) => new Response(new Blob([zb]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer()).then((ab) => {
        const b = new Uint8Array(ab), row = L.tw * 3;
        if (L.pred === 2) for (let y = 0; y < L.th; y++) for (let x = y * row + 3, e = y * row + row; x < e; x++) b[x] = (b[x] + b[x - 3]) & 255;
        return b;
      });
    entry.p.catch(() => { if (s2Blocks.get(key) === entry) { s2Blocks.delete(key); s2Bytes -= entry.size; } });
    s2Blocks.set(key, entry); s2Bytes += entry.size;
    while (s2Bytes > S2_BUDGET && s2Blocks.size > 1) { const [k, v] = s2Blocks.entries().next().value; s2Blocks.delete(k); s2Bytes -= v.size; }
    return entry.p;
  };
  // One map tile (256 px) from the passes' pictures, newest on top, older ones only where it has no data (the edge of
  // its strip). Returns [ImageData, metres a pixel of the source] or null when half the tile has nothing.
  const LIFT = Uint8Array.from({ length: 256 }, (_, i) => Math.round(255 * Math.pow(i / 255, 0.85)));
  async function s2Tile(z, x, y, sig) {
    const [lng, lat] = tileLngLat(z, x, y), days = await s2PassesAt(lng, lat).catch(() => null);
    if (!days || !days.length || sig.aborted) return null;
    const W = 256, G = 16, n = 1 << z;
    const lonAt = (px) => (x + px / W) / n * 360 - 180, latAt = (py) => Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + py / W) / n))) * 180 / Math.PI;
    const west = lonAt(0), east = lonAt(W), north = latAt(0), south = latAt(W);
    const mpp = 156543.034 * Math.cos(lat * Math.PI / 180) / n;   // the map tile's metres a pixel
    const out = new Uint8ClampedArray(W * W * 4);
    let srcRes = 0, left = W * W;
    for (const d of days) {
      for (const it of d.items) {
        if (left < W * W * 0.002) break;
        const [bw, bs, be, bn] = it.bbox;
        if (be < west || bw > east || bn < south || bs > north) continue;
        const head = await s2Head(it.href).catch(() => null);
        if (!head || sig.aborted) continue;
        // The smallest copy still about as sharp as the screen for close ground (looking straight down, or zoom 14+
        // tiles); further off in a tilted view, a pixel up to twice the tile's. The 10 m squares are ~2.6 MB each:
        // opening tilted 3D at Whistler was ~36-50 MB with 10 m everywhere, ~16 MB like this.
        const near = z >= 14 || !gl || (gl.getPitch() < 30 && z >= Math.floor(gl.getZoom()));
        let li = 0;
        while (li + 1 < head.levels.length && head.levels[li + 1].res <= mpp * (near ? 1.2 : 2)) li++;
        const L = head.levels[li], [ox, oy] = head.origin;
        // Picture pixel (column, row) at a G x G grid over the tile; in between, straight lines (UTM is smooth here).
        const gc = new Float64Array((G + 1) * (G + 1)), gr = new Float64Array((G + 1) * (G + 1));
        let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
        for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
          const [E, N] = utm(lonAt(i * W / G), latAt(j * W / G), it.zone), c = (E - ox) / L.res - 0.5, r = (oy - N) / L.res - 0.5, k = j * (G + 1) + i;
          gc[k] = c; gr[k] = r; c0 = Math.min(c0, c); c1 = Math.max(c1, c); r0 = Math.min(r0, r); r1 = Math.max(r1, r);
        }
        if (c1 < 0 || r1 < 0 || c0 > L.w - 1 || r0 > L.h - 1) continue;
        const bx0 = Math.max(0, Math.floor(c0 / L.tw)), bx1 = Math.min(Math.ceil(L.w / L.tw) - 1, Math.floor((c1 + 1) / L.tw));
        const by0 = Math.max(0, Math.floor(r0 / L.th)), by1 = Math.min(Math.ceil(L.h / L.th) - 1, Math.floor((r1 + 1) / L.th));
        if ((bx1 - bx0 + 1) * (by1 - by0 + 1) > 6) continue;   // never more than a few squares for one tile
        const nbx = bx1 - bx0 + 1, nby = by1 - by0 + 1, blocks = new Array(nbx * nby).fill(null);
        await Promise.all(blocks.map(async (_, q) => { blocks[q] = await s2Block(it.href, head, li, bx0 + q % nbx, by0 + Math.floor(q / nbx)).catch(() => null); }));
        if (sig.aborted) return null;
        const tw = L.tw, th = L.th;
        let hb = null, ho = 0;
        const hit = (c, r) => {   // picture pixel c, r: its square in hb, its place in ho; false where there's no data
          const i = Math.floor(c / tw) - bx0, j = Math.floor(r / th) - by0;
          if (c < 0 || r < 0 || c >= L.w || r >= L.h || i < 0 || j < 0 || i >= nbx || j >= nby) return false;
          hb = blocks[j * nbx + i];
          if (!hb) return false;
          ho = ((r % th) * tw + (c % tw)) * 3;
          return (hb[ho] | hb[ho + 1] | hb[ho + 2]) !== 0;
        };
        const v = new Float64Array(3), step = W / G;
        for (let py = 0; py < W; py++) {
          const gj = Math.min(G - 1, Math.floor(py / step)), fy = py / step - gj;
          for (let pxx = 0; pxx < W; pxx++) {
            const o = (py * W + pxx) * 4;
            if (out[o + 3]) continue;
            const gi = Math.min(G - 1, Math.floor(pxx / step)), fx = pxx / step - gi, k = gj * (G + 1) + gi;
            const c = (gc[k] * (1 - fx) + gc[k + 1] * fx) * (1 - fy) + (gc[k + G + 1] * (1 - fx) + gc[k + G + 2] * fx) * fy;
            const r = (gr[k] * (1 - fx) + gr[k + 1] * fx) * (1 - fy) + (gr[k + G + 1] * (1 - fx) + gr[k + G + 2] * fx) * fy;
            const ci = Math.floor(c), ri = Math.floor(r), ax = c - ci, ay = r - ri;
            // Bilinear between the 4 picture pixels around the point; all 4 must have data.
            if (!hit(ci, ri)) continue;
            const w00 = (1 - ax) * (1 - ay); v[0] = hb[ho] * w00; v[1] = hb[ho + 1] * w00; v[2] = hb[ho + 2] * w00;
            if (!hit(ci + 1, ri)) continue;
            const w10 = ax * (1 - ay); v[0] += hb[ho] * w10; v[1] += hb[ho + 1] * w10; v[2] += hb[ho + 2] * w10;
            if (!hit(ci, ri + 1)) continue;
            const w01 = (1 - ax) * ay; v[0] += hb[ho] * w01; v[1] += hb[ho + 1] * w01; v[2] += hb[ho + 2] * w01;
            if (!hit(ci + 1, ri + 1)) continue;
            const w11 = ax * ay; v[0] += hb[ho] * w11; v[1] += hb[ho + 1] * w11; v[2] += hb[ho + 2] * w11;
            // The satellite's true colour is darker than Esri's photos in the shadows: a gentle lift.
            for (let ch = 0; ch < 3; ch++) out[o + ch] = LIFT[Math.round(v[ch])];
            out[o + 3] = 255; left--;
          }
        }
        if (!srcRes) srcRes = L.res;   // the newest pass's sharpness
      }
    }
    if (!srcRes || left > W * W * 0.5) return null;
    return [new ImageData(out, W, W), srcRes];
  }
  let liveDay = "";   // the photo's day at the middle of the view, for the note under the buttons
  async function liveRecent(z, x, y, raw, sig) {
    if (!navigator.onLine) return null;
    if (z >= S2_MINZ) {   // Sentinel-2 at 10 m first (s2Tile above)
      const s2 = await s2Tile(z, x, y, sig).catch((e) => { if (sig.aborted) throw e; return null; });
      if (s2) {
        const ratio = s2[1] / (156543.034 * Math.cos(tileLngLat(z, x, y)[1] * Math.PI / 180) / (1 << z));   // > 1: the picture is blurrier than the screen
        return withDetail(s2[0], raw, ratio > 1.25 ? Math.max(1, Math.round(256 / ratio)) : 0, Math.min(0.85, 0.3 * Math.log2(Math.max(1, ratio))), false);
      }
    }
    const [lng, lat] = tileLngLat(z, x, y), passes = await passesAt(lng, lat).catch(() => null);
    if (!passes || !passes.length) return null;
    const hz = Math.min(z, 12), k = z - hz;
    const W = 256, cv = new OffscreenCanvas(W, W), cx = cv.getContext("2d", { willReadFrequently: true });
    cx.imageSmoothingQuality = "high";
    // Newest pass on top: each older one only shows where the ones above it have no data (edge of its strip).
    let any = false;
    for (const p of passes.slice().reverse()) {
      const part = await under(hz, z, x, y, (a, b, c) => cached(`h${p.layer[4]}${p.day}/${a}/${b}/${c}`, () => image(HLS(p.layer, p.day, a, b, c), new AbortController().signal)))
        .catch((e) => { if (sig.aborted) throw e; return null; });
      if (!part) continue;
      const [img, l, t, s] = part;
      cx.drawImage(img, l, t, s, s, 0, 0, W, W);
      any = true;
    }
    if (!any) return null;
    const H = cx.getImageData(0, 0, W, W), P = H.data;
    let filled = 0;
    for (let i = 3; i < P.length; i += 4) if (P[i] > 200) filled++;
    if (filled < P.length / 4 * 0.5) return null;   // mostly outside every clear pass: the old way for this tile
    return withDetail(H, raw, k > 0 ? Math.max(1, W >> k) : 0, Math.min(0.85, 0.3 * k), true);
  }
  // The satellite picture H (ImageData 256 px) with the sharp photo's fine detail laid over it: the sharp photo, whole
  // and blurred to the satellite's size (lo px across, 0 = no blur needed), adds what it has more (sharp - blurred),
  // amt of it. Where H has no data, the sharp photo itself. nasa: NASA's colours, a little dark beside Esri's.
  async function withDetail(H, raw, lo, amt, nasa) {
    const W = 256, P = H.data, cv = new OffscreenCanvas(W, W), cx = cv.getContext("2d");
    const photo = await createImageBitmap(new Blob([raw])).catch(() => null);
    let S = null, B = null;
    if (photo) {
      const pc = new OffscreenCanvas(W, W), px = pc.getContext("2d", { willReadFrequently: true });
      px.drawImage(photo, 0, 0, W, W); S = px.getImageData(0, 0, W, W).data;
      if (lo) {
        const sc = new OffscreenCanvas(lo, lo), sx = sc.getContext("2d");
        sx.imageSmoothingQuality = "high"; sx.drawImage(photo, 0, 0, lo, lo);
        px.imageSmoothingQuality = "high"; px.clearRect(0, 0, W, W); px.drawImage(sc, 0, 0, W, W); B = px.getImageData(0, 0, W, W).data;
      }
      photo.close();
    }
    for (let i = 0; i < P.length; i += 4) {
      if (P[i + 3] < 128) { if (S) { P[i] = S[i]; P[i + 1] = S[i + 1]; P[i + 2] = S[i + 2]; } P[i + 3] = 255; continue; }   // no data: the sharp photo
      for (let c = 0; c < 3; c++) {
        let v = nasa ? P[i + c] * 1.08 + 4 : P[i + c];
        if (B) v += Math.max(-45, Math.min(45, (S[i + c] - B[i + c]) * amt));
        P[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
      P[i + 3] = 255;
    }
    cx.putImageData(H, 0, 0);
    return createImageBitmap(cv);
  }
  // "Photo of Oct 11" under the buttons, for the middle of the view.
  // Which satellite it is too (liveSource), so the note always says where the photo comes from and when.
  let liveSource = "";
  async function liveDayHere() {
    if (!gl) return "";
    const c = gl.getCenter();
    if (gl.getZoom() >= S2_MINZ - 1) {
      const d = await s2PassesAt(c.lng, c.lat).catch(() => null);
      const hit = d && d.find((p) => p.items.some((i) => c.lng >= i.bbox[0] && c.lng <= i.bbox[2] && c.lat >= i.bbox[1] && c.lat <= i.bbox[3]));
      if (hit) { liveSource = "Sentinel-2"; liveDay = hit.day; return liveDay; }
    }
    const p = await passesAt(c.lng, c.lat).catch(() => null);
    liveSource = "NASA HLS"; liveDay = p && p.length ? p[0].day : "";
    return liveDay;
  }

  // Last winter's photos cover the riding areas from the Sunshine Coast to the Rockies, and since 2026-10-26 the
  // ski hills, ski tours and backcountry areas across Canada (alex: "fix winter map all over canada"; the whole
  // country at 10 m would be ~20 GB). blocks.json lists the zoom-11 squares that have them. They're their own site
  // (allduf/trail-finder-winter, same address, so no CORS): at ~590 MB they were most of this site's 1 GB Pages limit.
  // That one filled up (935 MB), so newer squares (Cumberland, Prince George, Whitehorse, Hardwood Hills: coverage
  // check, alex 2026-10-28) are on a third site, allduf/trail-finder-winter2, with its own blocks.json and tiles.
  // From the app's own address (trailfinderapp.ca, 2026-11-06) the photo sites stay on allduf.github.io: full address
  // there (GitHub Pages answers with CORS *), the short same-site one on allduf.github.io as before.
  const WSITE = location.hostname === "allduf.github.io" ? "../" : "https://allduf.github.io/";
  // GitHub suspended 2026-11-06: both photo sites rebuilt on Netlify (trailfinder-winter2.netlify.app holds both folders).
  const NSITE = location.hostname === "allduf.github.io" ? WSITE : "https://trailfinder-winter2.netlify.app/";
  const WINTER = NSITE + "trail-finder-winter/", WINTERS = [WINTER, NSITE + "trail-finder-winter2/"];
  // Canada, and Japan's ski areas (Hakuba, Myoko, Nozawa, Hokkaido, Hakkoda: alex's trip, 2026-10-30, on winter2). Tiles
  // with no square under them are never asked for, so the wide box costs nothing.
  // Winter photos on Cloudflare Pages (2026-11-07): Netlify's free credits ran out and Pages takes 20,000 files a site, so
  // each photo site is split by zoom-11 square: trail-finder-winter on trailfinder-w1-0..13, -winter2 on trailfinder-w2-0..3
  // (zooms under 11, blocks.json and sharp.json on -0). The netlify.app address stays the name used everywhere else.
  // AI-sharpened Winter photos, zooms 11-15 (2026-11-10, alex: "Make all the map you see ai resolution"): split by zoom-11
  // square over trailfinder-sharp-0..9 (Cloudflare Pages takes 20,000 files a site; sharp.json on -0).
  const tfSharpSite = (z, x, y) => `https://trailfinder-sharp-${z < 11 ? 0 : ((x >> (z - 11)) * 31 + (y >> (z - 11))) % 10}.pages.dev/trail-finder-winter2/`;
  const tfWinterShard = (u, z, x, y) => {
    const m = /^https:\/\/trailfinder-winter2\.netlify\.app\/(trail-finder-winter2?)\//.exec(u);
    if (!m) return u;
    const two = m[1].endsWith("2"), k = z < 11 ? 0 : (((x >> (z - 11)) * 31 + (y >> (z - 11))) % (two ? 4 : 14));
    // The AI-sharpened photos (zoom 15 and sharp.json) on their own sites since 2026-11-10: see tfSharpSite in map3d.js.
    if (two && (z >= 15 || u.slice(m[0].length).startsWith("sharp.json"))) return tfSharpSite(z, x, y) + u.slice(m[0].length);
    return `https://trailfinder-w${two ? 2 : 1}-${k}.pages.dev/${m[1]}/` + u.slice(m[0].length);
  };
  const WINTER_BOUNDS = [-141, 24, 146.5, 70];
  let winterBlocks = null, listAsk = {};   // listAsk: how the lists of photos are asked for (freshLists)
  const loadWinterBlocks = () => {
    if (winterBlocks) return winterBlocks;
    const mine = winterBlocks = Promise.all(WINTERS.map((w, i) => fetch(tfWinterShard(new URL(w + "blocks.json", location.href).href, 0, 0, 0), listAsk).then((r) => r.json())
    .catch(() => [])))   // a missing site only hides its squares
    .then((lists) => {
      // Each square and the site it's on, and every zoom 6-10 tile with any of them inside (how many on each site),
      // so tiles with no photos are never asked for.
      const have = new Map(), some = new Map();
      lists.forEach((a, i) => { for (const [x, y] of a) if (!have.has(x + "/" + y)) {
        have.set(x + "/" + y, i);
        for (let z = 6; z < 11; z++) { const k = `${z}/${x >> (11 - z)}/${y >> (11 - z)}`, n = some.get(k) || [0, 0]; n[i]++; some.set(k, n); }
      } });
      have.some = some;
      return have;
    }).catch(() => { if (winterBlocks === mine) winterBlocks = null; return null; });
    return mine;
  };
  // AI-sharpened Winter photos (alex 2026-11-03, "Sea to Sky first"): last winter's same photos sharpened 4x (10 m to
  // 2.5 m) by ESA's free SEN2SR model (scripts/winter-photos/sharpen.py), zoom 15 only, on the second site with their
  // own list of zoom-11 squares (sharp.json). SHARP_BOUNDS: since 2026-11-10 all of Canada (see sharpCaSite); it was the box of (Sea to Sky; Revelstoke, Rogers Pass and
  // Kicking Horse), so nothing is asked for elsewhere; squares in the box but not in sharp.json are never fetched.
  // SHARP_REV: bumped when sharpened squares are rebuilt, so phones don't keep last month's copies (kept 30 days, sw.js).
  // (and Japan's ski mountains since 2026-12-12, on R2: alex "is all japan can have the winter image?", data/sharp-r2.json)
  const SHARP = WINTERS[1], SHARP_REV = "?r=4", SHARP_BOUNDS = [-141, 24, 146.5, 70];
  // The rest of Canada (alex 2026-11-10: "After you can do all of Canada"): every other Winter photo square, listed in
  // data/sharp-canada.json and built by .github/workflows/sharp-canada.yml onto 48 sites, k = (x * 31 + y) % 48 of the
  // zoom-11 square. A square that came out empty (all cloud) just 404s: the plain Winter photo shows there.
  const sharpCaSite = (x11, y11) => `https://trailfinder-sharpca-${(x11 * 31 + y11) % 48}.pages.dev/trail-finder-winter2/`;
  // The mountains between ski spots (Outmap comparison I1, alex 2026-12-10: "start working on all the improvement"):
  // ~600 more squares (Coast Mountains, Cascades and Coquihalla, Monashees, Selkirks, Purcells, the Rockies up to
  // Jasper, the Chic-Chocs, the Laurentians), listed in data/sharp-r2.json and built by .github/workflows/sharp-r2.yml
  // onto the R2 photo site (no 20,000-file limit). Checked first, so squares can move there from the Pages sites.
  const SHARP_R2 = "https://photos.trailfinderapp.ca/trail-finder-winter2/";
  // ---------- Winter photos for all of Canada, far view ----------
  // alex 2026-11-11 (3D zoomed out over BC and the Yukon: "can we add winter map there", then "should we do the same
  // for the rest of Canada?"): the Winter photos above are only built in squares around ski spots, so zoomed out they
  // were one block in southern BC and specks near Whitehorse, Smithers or Jasper. Under them now: last winter's
  // Sentinel-2 photos over all of Canada south of 70 N (scripts/winter-photos/wide.py, zooms 3-10, about 80 m a pixel
  // at 55 N), on three Cloudflare Pages sites split by zoom-7 tile (zooms under 7 and wide.json, the list of zoom-7
  // tiles, on -0). Zooms 11-13 enlarge zoom 10; closer than that, outside the ski squares, today's snow shows as before.
  // Japan's too since 2026-12-28 (alex's Niseko recording: green summer photos for 3 s after a search, and one square that
  // stayed green): zoom-7 tiles WIDE_JP (the list of data/winter-wide-japan.json), on the R2 photo site.
  const WIDE_BOUNDS = [-141.1, 24, 146.5, 70], WIDE_TOP = 13;
  const WIDE_JP = [[110,50],[110,51],[110,52],[111,50],[111,51],[112,49],[112,50],[112,51],[113,46],[113,47],[113,48],[113,49],[113,50],[113,51],[114,45],[114,46],[114,47],[114,48],[114,49],[114,50],[115,46],[115,47]];
  const wideSite = (z, x, y) => (z > 0 && (x + 0.5) / 2 ** z > 280 / 360 ? "https://photos.trailfinderapp.ca/trail-finder-wide/" : `https://trailfinder-wide-${z < 7 ? 0 : ((x >> (z - 7)) * 31 + (y >> (z - 7))) % 3}.pages.dev/trail-finder-wide/`);
  let wideList = null;
  const loadWide = () => {
    if (wideList) return wideList;
    const mine = wideList = fetch(wideSite(0, 0, 0) + "wide.json", listAsk).then((r) => r.json())
    .catch(() => { setTimeout(() => { if (wideList === mine) wideList = null; }, 60000); return []; }).then((a) => {   // no list: asked again a minute later, Japan's own is here
    const s = new Set();
    for (const [x, y] of WIDE_JP.concat(Array.isArray(a) ? a : [])) for (let z = 3; z <= 7; z++) s.add(`${z}/${x >> (7 - z)}/${y >> (7 - z)}`);
    return s;
  });
    return mine;
  };
  const hasWide = (s, z, x, y) => z >= 3 && z <= WIDE_TOP && s.has(z <= 7 ? `${z}/${x}/${y}` : `7/${x >> (z - 7)}/${y >> (z - 7)}`);
  // For the page's own offline copies (offline.js): is there a far-view photo for this square? And its address.
  window.tfHasWide = async (z, x, y) => (z <= 10 && hasWide(await loadWide(), z, x, y) ? `${wideSite(z, x, y)}${z}/${x}/${y}.webp` : null);
  // Tile z/x/y's far-view winter photo (zooms 3-10), as bytes, or null (none there, or it couldn't come).
  // known: it was there at the last visit, so it doesn't wait for the list.
  const wideBytes = async (z, x, y, signal, known) => {
    if (z > 10 || (!known && !hasWide(await loadWide(), z, x, y))) return null;
    const r = await fetch(`${wideSite(z, x, y)}${z}/${x}/${y}.webp`, { signal }).catch((e) => { if (signal && signal.aborted) throw e; return null; });
    return r && r.ok ? r.arrayBuffer() : null;
  };
  // As a picture, zooms 3-13 (11-13 cut from the zoom-10 one and enlarged), for the flat map.
  const widePicture = async (z, x, y, signal) => {
    const d = Math.min(z, 10), k = z - d, b = await wideBytes(d, x >> k, y >> k, signal);
    if (!b) return null;
    const big = await createImageBitmap(new Blob([b]));
    if (!k) return big;
    const cut = widePart(big, z, x, y);
    big.close();
    return cut;
  };
  // Square z/x/y's part of its far-view photo (already decoded), enlarged.
  const widePart = (big, z, x, y) => {
    const n = 1 << (z - Math.min(z, 10)), size = big.width / n, cv = new OffscreenCanvas(256, 256), cx = cv.getContext("2d");
    cx.imageSmoothingQuality = "high";
    cx.drawImage(big, (x % n) * size, (y % n) * size, size, size, 0, 0, 256, 256);
    return cv.transferToImageBitmap();
  };
  let wideProtocol = false;
  function addWideProtocol() {
    if (wideProtocol) return;
    wideProtocol = true;
    photoProtocol("tfwinterwide", async (params, abort) => {
      const [z, x, y] = params.url.replace("tfwinterwide://", "").split("/").map(Number);
      const b = await wideBytes(z, x, y, abort.signal);
      return b ? { data: b } : noTile();
    });
  }
  // ---------- late-summer mountains on the Summer map ----------
  // alex 2026-11-09 ("use some image around september for the summer map"): Esri's sharp summer photo is from early
  // July in many alpine places (Brandywine and Metal Dome: July 5, 2017), so the meadows and ridges showed melting
  // snow all summer. Over the Sea to Sky, the mountains (fading in from about 1,250 to 1,450 m) are now late-August
  // 2025 Sentinel-2 photos, AI-sharpened to 2.5 m like Winter's (scripts/winter-photos/summer.py), on their own site;
  // below that they're see-through, so valleys, towns and forest keep Esri's sharper photo. Zooms 11 to 15 (each
  // zoom built from the one below); summer.json lists the zoom-11 squares, so nothing is asked for elsewhere.
  // SUMMER_REV: bump when the squares are rebuilt (sw.js keeps photos 30 days).
  // Cloudflare Pages takes 20,000 files a site: zooms 11-14 and the list on one, zoom 15 (~15,000 tiles) on another.
  const SUMMER = "https://trailfinder-summer.pages.dev/trail-finder-summer/", SUMMER15 = "https://trailfinder-summer-15.pages.dev/trail-finder-summer/";
  const SUMMER_REV = "?r=1", SUMMER_BOUNDS = [-123.58, 49.6, -122.17, 50.74];
  let summerBlocks = null;
  const loadSummer = () => summerBlocks || (summerBlocks = fetch(SUMMER + "summer.json").then((r) => r.ok ? r.json() : [])
    .then((a) => new Set(a.map(([x, y]) => x + "/" + y))).catch(() => new Set()));
  const hasSummer = (s, z, x, y) => z >= 11 && z <= 15 && !!s && s.has((x >> (z - 11)) + "/" + (y >> (z - 11)));
  // The tile's bytes, or null (not a mountain square, below the trees, or it couldn't come: Esri's photo shows).
  const summerBytes = async (z, x, y, signal) => {
    if (!hasSummer(await loadSummer(), z, x, y)) return null;
    const r = await fetch(`${z === 15 ? SUMMER15 : SUMMER}${z}/${x}/${y}.webp${SUMMER_REV}`, { signal }).catch((e) => { if (signal && signal.aborted) throw e; return null; });
    return r && r.ok ? r.arrayBuffer() : null;
  };
  // The flat map's Summer and Satellite styles (index.html summerPhotos): the same tiles as a picture, or null.
  window.tfSummerTile = async (z, x, y, signal) => {
    const b = await summerBytes(z, x, y, signal);
    return b ? createImageBitmap(new Blob([b])) : null;
  };
  let summerProtocol = false;
  function addSummerProtocol() {
    if (summerProtocol) return;
    summerProtocol = true;
    photoProtocol("tfsummer", async (params, abort) => {
      const [z, x, y] = params.url.replace("tfsummer://", "").split("/").map(Number);
      const b = await summerBytes(z, x, y, abort.signal);
      return b ? { data: b } : noTile();
    });
  }
  let sharpBlocks = null, r2Blocks = null;
  const sharpList = (u) => fetch(u, listAsk).then((r) => r.ok ? r.json() : []).then((a) => a.map(([x, y]) => x + "/" + y)).catch(() => []);
  // The R2 list alone (the site's own small file): enough for the squares with no 10 m Winter photo, so their empty
  // neighbours never wait on the Pages sites' lists.
  const loadR2 = () => r2Blocks || (r2Blocks = sharpList(new URL("data/sharp-r2.json", location.href).href).then((a) => new Set(a)));
  const loadSharp = () => sharpBlocks || (sharpBlocks = Promise.all([sharpList(tfWinterShard(new URL(SHARP + "sharp.json", location.href).href, 0, 0, 0)),
    sharpList(new URL("data/sharp-canada.json", location.href).href), loadR2()]).then(([west, ca, r2]) => {
    const all = new Set(west), more = new Set();
    for (const k of ca) if (!all.has(k)) { all.add(k); more.add(k); }
    for (const k of r2) all.add(k);
    all.ca = more;
    all.r2 = r2;
    return all;
  }));
  // Where tile z/x/y's sharpened photos are: the R2 photo site, the Sea to Sky / Revelstoke to Banff sites, or the rest of Canada's.
  const sharpBase = (sharp, z, x, y) => {
    const bx = x >> (z - 11), by = y >> (z - 11);
    if (sharp && sharp.r2 && sharp.r2.has(bx + "/" + by)) return SHARP_R2;
    return sharp && sharp.ca && sharp.ca.has(bx + "/" + by) ? sharpCaSite(bx, by) : (z >= 15 ? SHARP : tfSharpSite(z, x, y));
  };
  const hasSharp = (sharp, z, x, y) => z >= 15 && !!sharp && sharp.has((x >> (z - 11)) + "/" + (y >> (z - 11)));
  // The middle distance from the same sharpened photos (alex 2026-11-07, Kicking Horse 3D: "Map is blurry a bit"):
  // zooms 13 and 14 came from the plain Winter photos, built from far fewer passes, so in cloudy winters (Kicking
  // Horse, Golden, Revelstoke) much of them was a cloudy hole filled with a guess: grey squares and smeared snow
  // all the way up the mountain, with the sharp photo only right in front. Inside the sharpened squares those zooms
  // are now the zoom-15 sharpened photos shrunk together (4 for a zoom-14 tile, 16 for zoom 13, ~5 KB each, kept by
  // sw.js and reused when zooming in). Their few leftover holes get the filled Winter photo under them; if any piece
  // can't come (offline, a missing tile) the tile is the plain Winter photo as before.
  // Since 2026-11-10 those are made once and downloaded whole (scripts/winter-photos/sharp-mid.py), one download a
  // tile instead of 16 or 4: after looking at a new zone the phone asked for ~230 small photos and the ground in front
  // stayed plain grey-white for many seconds (alex's iPhone recording near Brandywine and Mount Fee: "Long time to
  // load when you look at a different zone"). Zooms 11 and 12 too, which were the plain Winter photo with Esri's photo
  // filled into its cloudy holes (a second download for many). Since 2026-11-10 on the same sites as the zoom-15 ones
  // (tfSharpSite: each square's zooms 11-15 together, ten sites as there are now ~390 squares).
  const SHARP_MID = [11, 12, 13, 14];
  // The site to take zoom-11-14 tile z/x/y from, or null (not a sharpened square).
  const sharpMid = (sharp, z, x, y) => SHARP_MID.includes(z) && !!sharp && sharp.has((x >> (z - 11)) + "/" + (y >> (z - 11))) ? sharpBase(sharp, z, x, y) : null;
  // Sharpened squares with no 10 m Winter photo under them (the mountains between ski spots, data/sharp-r2.json): zooms
  // 11-15 are the sharpened tile itself (closer in, the zoom-15 one cut and enlarged by the caller), its cloudy holes
  // see-through over the far-view photo. The tile's address, or null.
  // r2: loadR2()'s list.
  const sharpOnlyUrl = (r2, z, x, y) => z >= 11 && z <= 15 && !!r2 && r2.has((x >> (z - 11)) + "/" + (y >> (z - 11)))
    ? `${SHARP_R2}${z}/${x}/${y}.webp${SHARP_REV}` : null;
  // One download per tile even when several closer tiles are cut from it at once (zoom 16 on the flat map).
  const sharpOnlyAsked = new Map();
  const sharpOnlyBytes = async (z, x, y, signal) => {
    if (z < 11 || z > 15) return null;
    const u = sharpOnlyUrl(await loadR2(), z, x, y);
    if (!u) return null;
    let p = sharpOnlyAsked.get(u);
    if (!p) {
      p = fetch(u).then((r) => r.ok ? r.arrayBuffer() : null).catch(() => null);
      sharpOnlyAsked.set(u, p);
      p.then(() => setTimeout(() => sharpOnlyAsked.delete(u), 5000));
    }
    const b = await p;
    if (signal && signal.aborted) throw new DOMException("aborted", "AbortError");
    return b;
  };
  // The shrinking is done in the winter-fill.js workers (sharp: in their message), off the page: on the page it was
  // 16 pictures decoded and shrunk per tile while the map moved, and dragging the 3D map near Squamish and Whistler
  // drew about 2 frames a second (alex's recording, 2026-11-08: "really slow").
  // Which site has tile z/x/y: the square's own, or for a wider tile the site with most squares under it (each site
  // draws its own zooms 6-10 from its squares only).
  const winterSite = (have, z, x, y) => {
    if (!have) return WINTER;
    if (z >= 11) return WINTERS[have.get((x >> (z - 11)) + "/" + (y >> (z - 11))) || 0];
    const n = have.some.get(`${z}/${x}/${y}`);
    return WINTERS[n && n[1] > n[0] ? 1 : 0];
  };
  // Does tile z/x/y have any winter photo?
  const anyWinter = (have, z, x, y) => !!have && (z >= 11 ? have.has((x >> (z - 11)) + "/" + (y >> (z - 11))) : have.some.has(`${z}/${x}/${y}`));
  // A see-through tile, for places without winter photos: no download, and no 404 for each one. Made from one shared
  // 1-pixel picture, not a new canvas each time (~130 of them per move under Winter).
  const EMPTY = new ImageData(1, 1);
  const noTile = async () => ({ data: await createImageBitmap(EMPTY) });
  // A tile a worker finished after the map stopped wanting it (scrolled away): its picture is let go right away.
  const drop = (d) => { try { if (d && d.close) d.close(); } catch {} };
  let winterPhotoProtocol = false;
  function addWinterPhotoProtocol() {
    if (winterPhotoProtocol) return;
    winterPhotoProtocol = true;
    photoProtocol("tfwinterphoto", async (params, abort) => {
      const [z, x, y] = params.url.replace("tfwinterphoto://", "").split("/").map(Number);
      const have = await loadWinterBlocks();
      if (!anyWinter(have, z, x, y)) {
        const b = await sharpOnlyBytes(z, x, y, abort.signal);
        return b ? { data: b } : noTile();
      }
      const sharp = sharpMid(await loadSharp(), z, x, y);
      const m = await fillTile(z, x, y, covered(have, z, x, y), abort, winterSite(have, z, x, y), sharp).catch((e) => { if (abort.signal.aborted) throw e; return { none: true }; });
      if (m.miss14) { const b = (x >> 3) + "/" + (y >> 3); missing14.set(b, (missing14.get(b) || 0) + 1); }
      if (m.data) return { data: m.data };
      // No winter photo here after all, or it couldn't be read: the summer photo rather than a hole to the sky. But
      // not where the far-view winter photos of all of Canada are under it: a summer square over them (zoomed far out
      // over the Yukon and northern BC, 2026-11-11 test) looked like the gap alex had asked to fill.
      if (z <= WIDE_TOP && hasWide(await loadWide(), z, x, y)) return noTile();
      return covered(have, z, x, y) ? { data: await photoPic(z, x, y, abort.signal) } : noTile();
    });
  }
  // Workers that fetch the Winter photos and fill their cloudy holes (winter-fill.js), off the page.
  let fillWorkers = null, fillNext = 0, fillId = 0;
  const fillWaiting = new Map();
  // sharp: zooms 11-14 inside the sharpened squares, from the zoom-15 sharpened photos (see SHARP_MID).
  const fillStart = () => {
    if (!fillWorkers) fillWorkers = [0, 1].map(() => {
      const w = new Worker("winter-fill.js?v=4230");
      w.onmessage = ({ data: m }) => { const job = fillWaiting.get(m.id); if (!job) return drop(m.data); fillWaiting.delete(m.id); if (m.err) job.no(new Error(m.err)); else job.ok(m); };
      return w;
    });
  };
  const fillTile = (z, x, y, whole, abort, site, sharp) => new Promise((ok, no) => {
    fillStart();
    const id = ++fillId, w = fillWorkers[fillNext++ % fillWorkers.length];
    fillWaiting.set(id, { ok, no });
    abort.signal.addEventListener("abort", () => {   // scrolled away before it came
      if (!fillWaiting.delete(id)) return;
      w.postMessage({ cancel: id }); no(new DOMException("aborted", "AbortError"));
    });
    w.postMessage({ id, z, x, y, base: new URL(site, location.href).href, skip: no14(z, x, y), whole, sharp: sharp || null, rev: SHARP_REV });
  });
  // Since 2026-10-26 the newer squares (ski hills and tours across Canada) stop at zoom 13 to fit the site, and a few
  // tiles are missing where every pass was cloudy. Those came back see-through, so up close the hidden layer under
  // Winter showed instead: a blurry summer photo, or nothing while it loaded (alex's recording 2026-10-27). Now the
  // tile above is cut and enlarged, like the ground heights. After three missing zoom-14 tiles in a square, the
  // rest of that square isn't asked for.
  const missing14 = new Map();
  const no14 = (z, x, y) => z === 14 && (missing14.get((x >> 3) + "/" + (y >> 3)) || 0) >= 3;
  // Offline maps (offline.js) with "3D map" ticked: the heights for a box (Mapterhorn, zoom 6 to SAVED_DEM_Z, ~100 KB
  // a tile) and, in Skiing, last winter's photos there (zoom 6 to 14, only where they exist, ~6 KB a tile). sw.js
  // answers both from the saved copy. Esri's photos (Summer, Live) can't be saved: offline the ground is the saved map.
  const tileX = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
  const tileY = (lat, z) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
  // The lists in use can be the last visit's (sw.js listKept). An area being saved wants today's: read again, at most every
  // 10 minutes, and used once they're in; the ones in use stay meanwhile, and for good if a new one can't come.
  let listsAt = 0, listsNew = null;
  const freshLists = () => {
    if (!navigator.onLine || Date.now() - listsAt < 600000) return listsNew;
    listsAt = Date.now();
    const old = [winterBlocks, r2Blocks, sharpBlocks, wideList], more = (n, o) => (n && (!o || n.size >= o.size * 0.9));
    winterBlocks = r2Blocks = sharpBlocks = wideList = null; listAsk = { cache: "no-cache" };
    const got = [loadWinterBlocks(), loadR2(), loadSharp(), loadWide()];
    [winterBlocks, r2Blocks, sharpBlocks, wideList] = old; listAsk = {};
    return (listsNew = Promise.all([Promise.all(got), Promise.all(old)]).then(([n, o]) => {
      if (more(n[0], o[0])) winterBlocks = got[0];
      if (more(n[1], o[1])) r2Blocks = got[1];
      if (more(n[2], o[2])) sharpBlocks = got[2];
      if (more(n[3], o[3])) wideList = got[3];
    }).catch(() => {}));
  };
  // dz: the deepest heights to keep (offline.js picks it from the square's size: 15 is full detail, Mapterhorn's
  // finest here, 1.5 m a pixel; 12 as before 2026-11-21). At 15 in Skiing, the sharpened Winter photos (zoom 15, ~5 KB
  // each) come too: close up they're the photos the 3D map shows online, and the lidar light on the snow is drawn from
  // the saved heights (winter-hd.js). Esri's fine photo detail can't be saved (its terms).
  window.tf3dOffline = async (b, sport, dz = SAVED_DEM_Z) => {
    const tiles = [], data = [];
    dz = Math.max(SAVED_DEM_Z, Math.min(15, +dz || SAVED_DEM_Z));
    const each = (z0, z1, fn) => { for (let z = z0; z <= z1; z++) for (let x = tileX(b[1], z); x <= tileX(b[3], z); x++) for (let y = tileY(b[2], z); y <= tileY(b[0], z); y++) fn(z, x, y); };
    each(6, dz, (z, x, y) => tiles.push(MAPTERHORN(z, x, y)));
    let photos = 0;
    if (sport === "ski") {
      await Promise.race([freshLists(), new Promise((ok) => setTimeout(ok, 1500))]);
      const have = await loadWinterBlocks();
      if (have) {
        data.push(...WINTERS.map((w) => tfWinterShard(new URL(w + "blocks.json", location.href).href, 0, 0, 0)));
        // Zoom 6 to 10 with one tile more on every side (alex 2026-10-31, airplane mode: the ground just past the saved
        // square was plain green while online it's all winter photos): a blurry winter photo all around, ~25 to
        // 400 km out depending on the zoom, for about 50 small tiles.
        const add = (z, x, y) => { if (anyWinter(have, z, x, y)) { tiles.push(tfWinterShard(new URL(`${winterSite(have, z, x, y)}${z}/${x}/${y}.webp`, location.href).href, z, x, y)); photos++; } };
        for (let z = 6; z <= 10; z++) for (let x = tileX(b[1], z) - 1; x <= tileX(b[3], z) + 1; x++) for (let y = tileY(b[2], z) - 1; y <= tileY(b[0], z) + 1; y++) add(z, x, y);
        each(11, 14, add);
        const r2 = await loadR2();
        // Sharpened-only squares (no 10 m Winter photo there): their own zooms 11-14.
        let only = 0;
        each(11, 14, (z, x, y) => { const u = !anyWinter(have, z, x, y) && sharpOnlyUrl(r2, z, x, y); if (u) { tiles.push(u); photos++; only++; } });
        if (only && dz < 15) data.push(new URL("data/sharp-r2.json", location.href).href);
        if (dz >= 15) {
          const sharp = await loadSharp().catch(() => null);
          if (sharp) {
            data.push(tfWinterShard(new URL(SHARP + "sharp.json", location.href).href, 0, 0, 0), new URL("data/sharp-canada.json", location.href).href, new URL("data/sharp-r2.json", location.href).href);
            each(15, 15, (z, x, y) => { if (hasSharp(sharp, z, x, y)) { tiles.push(tfWinterShard(new URL(`${sharpBase(sharp, z, x, y)}${z}/${x}/${y}.webp${SHARP_REV}`, location.href).href, z, x, y)); photos++; } });
          }
        }
      }
    }
    return { data, tiles, heights: tiles.length - photos, photos, dz };
  };
  // Is tile z/x/y all inside the zoom-11 squares that have winter photos?
  const covered = (have, z, x, y) => {
    if (!have) return false;
    if (z >= 11) return have.has((x >> (z - 11)) + "/" + (y >> (z - 11)));
    const n = 1 << (11 - z);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (!have.has((x * n + i) + "/" + (y * n + j))) return false;
    return true;
  };

  // ---------- sharper Winter photos up close ----------
  // tfwinterhd://z/x/y (zooms 15-16): last winter's 10 m Sentinel-2 photos with finer detail added
  // from Mapterhorn's 2 m lidar and Esri's sharp photo (see winter-hd.js). Drawn by workers, so the page stays free
  // to move the map and load its terrain, and drawn as a layer over the plain Winter photos, which show right away
  // and sharpen as these arrive (alex, 2026-10-19: "that map is long to load", "try to not compromize the resolution").
  // Phones too since 2026-10-27 (alex picked "summer photos made wintry" from the side-by-side). A first try on
  // 2026-10-26 ran the iPhone out of memory at Blackcomb and held the mountains' heights back over 12 s; since then
  // the flat map rests under 3D (~290 MB back) and the hidden fill layer stopped downloading. On phones they're
  // also gentler: 2 workers with few parent photos, 256 px tiles (a quarter as many; the 1024 px phone buffers
  // couldn't show more detail anyway), only once the heights in view are all in and the map is still, and at most
  // PHONE_HD_SLOTS drawn at once, newest first, so they never crowd the terrain and Winter downloads.
  const PHONE_HD_CACHE = 12;   // parent photos kept per worker on phones (computers 160); up to ~1 MB each (24 before 2026-10-28)
  const PHONE_HD_SLOTS = 4;    // close-ups being drawn at once on phones (each downloads 1-4 photos)
  const hdBusy = new Set();     // ids of the close-ups being drawn (phones)
  const hdQueue = [];
  let hdWorkers = null, hdNext = 0, hdId = 0;
  const hdWaiting = new Map();
  let hdTile = null;   // (z, x, y, abort, site) -> { data }: one close-up, drawn by a worker (set below)
  // Has the ground under close-up z/x/y its heights yet? (a loaded height tile covering it; MapLibre internals, any
  // surprise counts as yes)
  const demHere = (z, x, y) => {
    try {
      const m = gl.style.tileManagers.dem, tiles = m._inViewTiles;
      for (const k of tiles.getAllIds()) {
        const t = tiles.getTileById(k), c = t && t.tileID.canonical;
        if (c && t.state === "loaded" && c.z <= z && x >> (z - c.z) === c.x && y >> (z - c.z) === c.y) return true;
      }
      return false;
    } catch { return true; }
  };
  // Close-ups wait for the heights of their own piece of ground (at most 3 s, 2.5 s on phones), so they don't hold up
  // the mountains. Phones waited for every height tile of the view before, out to the horizon: a close-up in front
  // started 6-7 s after zooming in and the snow stayed blurry ~10 s (alex's recording, 2026-11-06, measured).
  const terrainReady = (z, x, y) => new Promise((ok) => {
    const here = () => !gl || !gl.getSource("dem") || (z === undefined ? gl.isSourceLoaded("dem") : demHere(z, x, y));
    const done = () => { if (here()) { clearTimeout(t); if (gl) gl.off("sourcedata", done); ok(); } };
    const t = setTimeout(() => { if (gl) gl.off("sourcedata", done); ok(); }, PHONE ? 2500 : 3000);
    if (gl) gl.on("sourcedata", done);
    done();
  });
  const mapStill = () => new Promise((ok) => {
    if (!PHONE || !gl || !gl.isMoving()) return ok();
    gl.once("moveend", () => setTimeout(() => mapStill().then(ok), 150));   // a short pause, not between two flicks
  });
  function startHdWorkers() {
    if (hdWorkers) return;
    hdWorkers = [...Array(PHONE ? 2 : Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) >> 1)))].map(() => {
      const w = new Worker("winter-hd.js?v=4230" + (PHONE ? "&cache=" + PHONE_HD_CACHE : ""));
      w.onmessage = ({ data: m }) => {
        const job = hdWaiting.get(m.id);
        if (!job) return drop(m.data);
        hdWaiting.delete(m.id);
        if (m.data) job.ok({ data: m.data }); else job.no(new Error(m.err || "no tile"));
      };
      return w;
    });
  }
  // The Winter photo workers (and the photos they keep) let go once the 3D map is put away on a phone and none of
  // them is busy (the flat map's Winter style may still be using them: then they stay). Started again when needed.
  function stopPhotoWorkers() {
    if (fillWorkers && !fillWaiting.size) { fillWorkers.forEach((w) => w.terminate()); fillWorkers = null; }
    if (hdWorkers && !hdWaiting.size && !hdBusy.size) { hdWorkers.forEach((w) => w.terminate()); hdWorkers = null; hdQueue.length = 0; }
  }
  let sharpProtocol = false;
  function addWinterSharpProtocol() {
    if (sharpProtocol) return;
    sharpProtocol = true;
    photoProtocol("tfwintersharp", async (params, abort) => {
      const [z, x, y] = params.url.replace("tfwintersharp://", "").split("/").map(Number);
      const sharp = await loadSharp();
      if (!hasSharp(sharp, z, x, y)) return noTile();
      // Straight from the site, not through the Winter workers (winter-fill.js): four of these per Winter tile filled
      // the same two workers and held the Winter photos back too (alex 2026-11-03: "i like the quality but it way
      // longer to load"). The odd cloudy hole stays see-through, with the filled Winter photo under it.
      const r = await fetch(tfWinterShard(new URL(`${sharpBase(sharp, z, x, y)}${z}/${x}/${y}.webp${SHARP_REV}`, location.href).href, z, x, y), { signal: abort.signal }).catch((e) => { if (abort.signal.aborted) throw e; return null; });
      return r && r.ok ? { data: await r.arrayBuffer() } : noTile();
    });
  }
  let hdProtocol = false;
  function addWinterHdProtocol() {
    if (hdProtocol) return;
    hdProtocol = true;
    startHdWorkers();
    photoProtocol("tfwinterhd", async (params, abort) => {
      const [z, x, y] = params.url.replace("tfwinterhd://", "").split("/").map(Number);
      const have = await loadWinterBlocks();
      if (!anyWinter(have, z, x, y)) return noTile();
      const sharp = await loadSharp();
      return hdTile(z, x, y, abort, winterSite(have, z, x, y), hasSharp(sharp, z, x, y) ? sharpBase(sharp, z, x, y) : null);
    });
  }
  {
    // native: for the phone's own 3D map (below), which has its own terrain and movement: no waiting on the web 3D map's.
    hdTile = (z, x, y, abort, site, fine = null, native = false) => new Promise((ok, no) => {
      startHdWorkers();   // (let go while the 3D map was put away, stopPhotoWorkers)
      const id = ++hdId;
      const w = hdWorkers[hdNext++ % hdWorkers.length];
      hdWaiting.set(id, { ok, no });
      abort.signal.addEventListener("abort", () => {   // scrolled away before it was drawn
        if (!hdWaiting.delete(id)) return;
        hdFree(id);
        w.postMessage({ cancel: id }); no(new DOMException("aborted", "AbortError"));
      });
      // The terrain first: these wait until their own ground has its heights (terrainReady), then sharpen the photos
      // already showing. On phones they also wait for the map to
      // stop moving: the ones scrolled past meanwhile are dropped without being drawn.
      const send = () => { if (hdWaiting.has(id)) w.postMessage({ id, z, x, y, base: location.href, site, fine }); };
      if (native) { if (!PHONE) return send(); }
      else if (!PHONE) return terrainReady(z, x, y).then(send);
      if (hdQueue.length > 64) hdQueue.splice(0, hdQueue.length, ...hdQueue.filter((j) => hdWaiting.has(j.id)));
      hdQueue.push({ id, go: () => (native ? Promise.resolve() : terrainReady(z, x, y).then(mapStill)).then(() => hdWaiting.has(id) ? (send(), true) : false) });
      hdPump();
    });
    // Phones: start the newest waiting close-ups (the view now) while fewer than PHONE_HD_SLOTS are being drawn.
    const hdPump = () => {
      while (hdBusy.size < PHONE_HD_SLOTS && hdQueue.length) {
        const job = hdQueue.pop();
        if (!hdWaiting.has(job.id)) continue;   // scrolled away while waiting
        hdBusy.add(job.id);
        const job0 = hdWaiting.get(job.id);
        hdWaiting.set(job.id, { ok: (v) => { hdFree(job.id); job0.ok(v); }, no: (e) => { hdFree(job.id); job0.no(e); } });
        job.go().then((sent) => { if (!sent) hdFree(job.id); });
      }
    };
    const hdFree = (id) => { if (hdBusy.delete(id)) hdPump(); };
  }

  // ---------- Winter photos on the flat map (Skiing's "Winter" map style, index.html) ----------
  // alex 2026-11-03: "is there anyway to have a better winter map?" The flat map in Skiing only had the summer
  // styles; the same winter photos as the 3D map now draw there too: zooms 6-14 last winter's photos with their cloudy
  // holes filled (winter-fill.js), 15-16 with the finer detail added (winter-hd.js). null where there are none (the
  // summer photo under it shows). The flat map is light on memory, so phones get the close-ups too.
  // Since 2026-11-11 the far-view photos of all of Canada (wideBytes) are under them up to zoom 13, as on the 3D map.
  window.tfWinterTile = async (z, x, y, signal) => {
    const own = await winterOwnTile(z, x, y, signal);
    // Zoom 11 and up, a square's tile covers all of it; a sharpened-only square's keeps its cloudy holes see-through,
    // so the far-view photo still goes under it.
    if (z > WIDE_TOP || (own && z >= 11 && anyWinter(await loadWinterBlocks(), z, x, y))) return own;
    const wide = await widePicture(z, x, y, signal).catch((e) => { if (signal && signal.aborted) throw e; return null; });
    if (!wide || !own) return own || wide;
    const cv = new OffscreenCanvas(256, 256), cx = cv.getContext("2d");
    cx.drawImage(wide, 0, 0, 256, 256); cx.drawImage(own, 0, 0, 256, 256);
    drop(wide); drop(own);
    return createImageBitmap(cv);
  };
  // A Winter square's far-view photo on its own, enlarged, for the flat map to show while the square's own photo is still
  // coming (alex 2026-12-23: green summer squares beside the winter ones for 3 s while Skiing opened on a slow network).
  // One small far-view photo covers up to 64 squares across. null where the finished square would have no winter photo.
  // Each is decoded once, and one seen at the last visits is asked for without the lists: while the app starts, every extra
  // step waits for the page's other work (1.1 s from the squares to their photos on a slow phone, 2026-12-30).
  const soonKept = new Map();   // the last few far-view photos, decoded, by address
  let seenWide = [];   // "10/x/y": a far-view photo that was there; "11/x/y": a square with close photos
  try { const a = JSON.parse(localStorage.getItem("tf:wideSeen") || "[]"); if (Array.isArray(a)) seenWide = a; } catch {}
  // The far-view photos under the map now, for the next opening (index.html asks for them first of all: tfWideEarly).
  // The last used come first, also ones already in: the map may be back over an earlier place.
  const usedWide = new Map();
  let usedT = 0;
  const lastSeen = (k, url) => {
    usedWide.delete(k); usedWide.set(k, url);
    clearTimeout(usedT);
    usedT = setTimeout(() => {
      const a = [...usedWide].slice(-6);
      usedWide.clear(); a.forEach(([q, u]) => usedWide.set(q, u));
      try { localStorage.setItem("tf:wideLast", JSON.stringify(a.reverse())); } catch {}
    }, 500);
  };
  const sawWide = (k) => { if (seenWide.includes(k)) return; seenWide = [k, ...seenWide].slice(0, 40); try { localStorage.setItem("tf:wideSeen", JSON.stringify(seenWide)); } catch {} };
  window.tfWinterSoon = async (z, x, y) => {
    const sq = `11/${x >> Math.max(0, z - 11)}/${y >> Math.max(0, z - 11)}`;
    if (z > WIDE_TOP && !seenWide.includes(sq)) {
      const [have, r2] = await Promise.all([loadWinterBlocks(), loadR2()]);
      if (!anyWinter(have, z, x, y) && !(r2 && r2.has((x >> (z - 11)) + "/" + (y >> (z - 11))))) return null;
      sawWide(sq);
    }
    const d = Math.min(z, 10), k = z - d, key = `${d}/${x >> k}/${y >> k}`;
    let got = soonKept.get(key);
    if (!got) {
      const ask = () => wideBytes(d, x >> k, y >> k, undefined, seenWide.includes(key)).then((b) => (b ? createImageBitmap(new Blob([b])) : null));
      const early = window.tfWideEarly && window.tfWideEarly[key];
      if (early) delete window.tfWideEarly[key];
      got = early ? early.then((b) => b || ask()) : ask();
      soonKept.set(key, got);
      if (soonKept.size > 12) soonKept.delete(soonKept.keys().next().value);
      got.then((b) => {
        if (!b) { soonKept.delete(key); return; }   // none came: asked again next time
        sawWide(key);
      }, () => soonKept.delete(key));
    }
    const big = await got;
    if (big) lastSeen(key, `${wideSite(d, x >> k, y >> k)}${key}.webp`);
    return big && widePart(big, z, x, y);
  };
  // Skiing: the Winter lists are asked for as soon as this script runs (and on a switch to Skiing), while the page
  // still sets up, so the first Winter photos don't wait for them (alex's pick 2026-12-18, "Load Winter sooner").
  const warmWinter = () => {
    if (!document.body.classList.contains("sport-ski")) return;
    for (const f of [loadWinterBlocks, loadR2, loadSharp, loadWide]) { try { const p = f(); if (p && p.catch) p.catch(() => {}); } catch {} }
  };
  window.addEventListener("tf:sport", (e) => { if (e.detail === "ski") warmWinter(); });
  setTimeout(warmWinter, 0);
  const winterOwnTile = async (z, x, y, signal, native = false) => {
    if (z < 6) return null;
    // The sharpened lists and the photo workers start now too, not after the first lists came (Winter sooner, alex's
    // pick 2026-12-18: the flat Winter map waited for four steps one after the other, ~1.9 s for its first photos).
    if (!native) { loadSharp().catch(() => {}); fillStart(); }
    const [have] = await Promise.all([loadWinterBlocks(), loadR2()]);   // both small; asked together, not one after the other
    if (!anyWinter(have, z, x, y)) {
      // A sharpened-only square: zooms 11-15 as they are, closer in the zoom-15 tile cut and enlarged. Not for the
      // phones' own 3D map: its "sharp" layer already draws these photos.
      if (native) return null;
      const k = Math.max(0, z - 15), b = await sharpOnlyBytes(z - k, x >> k, y >> k, signal);
      const pic = b && await createImageBitmap(new Blob([b])).catch(() => null);   // not a picture (a bad answer): none
      if (!pic || !k) return pic || null;
      const n = 1 << k, size = pic.width / n, cv = new OffscreenCanvas(256, 256), cx = cv.getContext("2d");
      cx.imageSmoothingQuality = "high";
      cx.drawImage(pic, (x % n) * size, (y % n) * size, size, size, 0, 0, 256, 256);
      drop(pic);
      return createImageBitmap(cv);
    }
    const abort = { signal }, site = winterSite(have, z, x, y);
    if (z >= 15) {
      // The close-up keeps last winter's cloudy holes see-through (on the 3D map the filled Winter photo is under it):
      // here the filled zoom-14 photo goes under it, cut to this tile.
      // Where there are sharpened photos (Sea to Sky), the zoom-15 sharpened one goes under instead.
      startHdWorkers();
      const sharp = await loadSharp(), fine = hasSharp(sharp, z, x, y) ? sharpBase(sharp, z, x, y) : null, uz = fine ? 15 : 14;
      const k = z - uz, n = 1 << k;
      const [under, hd] = await Promise.all([
        fillTile(uz, x >> k, y >> k, covered(have, 14, x >> (z - 14), y >> (z - 14)), abort, fine || site).then((m) => m.data).catch((e) => { if (signal.aborted) throw e; return null; }),
        hdTile(z, x, y, abort, site, fine, native).then((m) => m.data).catch((e) => { if (signal.aborted) throw e; return null; }),
      ]);
      if (!under) return hd;
      const cv = new OffscreenCanvas(256, 256), cx = cv.getContext("2d"), size = under.width / n;
      cx.imageSmoothingQuality = "high";
      cx.drawImage(under, (x % n) * size, (y % n) * size, size, size, 0, 0, 256, 256);
      drop(under);
      if (hd) { cx.drawImage(hd, 0, 0, 256, 256); drop(hd); }
      return createImageBitmap(cv);
    }
    return (await fillTile(z, x, y, covered(have, z, x, y), abort, site, sharpMid(await loadSharp(), z, x, y))).data || null;
  };
  // The same close-ups in the phones' own 3D map (alex 2026-11-30, a tester asked for a sharper Winter map; alex picked
  // "match the website's close-up on phones"): native 3D's Winter style stops at the zoom-15 sharpened photos, so up
  // close it only enlarged them. It asks this page for zooms 15-16 as a ground layer (native-ground.js, the same way as
  // the slope layers, so app builds already on phones get it with no new build), drawn by the same workers, at most
  // PHONE_HD_SLOTS at once. Under every other ground layer (z), kept a day on the phone (the photos don't change).
  // Skiing on Winter only: the style native-map.js last sent it (Satellite tapped in Layers there shows Satellite).
  let nativeHd = false, hdClosedHook = false;   // painted some for native 3D since the workers were last let go; told when it closes
  const nativeWinter = () => document.body.classList.contains("sport-ski") && (window.tfNative && window.tfNative.base ? window.tfNative.base() === "winter"
    : /^(sat|sathybrid|winter)$/.test((document.getElementById("basemap") || {}).value || ""));
  (window.tfGround = window.tfGround || {}).winterhd = {
    paint: (z, x, y, signal) => {
      if (z < 15) return null;
      nativeHd = true;
      if (!hdClosedHook && window.tfNative && window.tfNative.on) { hdClosedHook = true; window.tfNative.on("closed", () => window.dispatchEvent(new Event("tf:ground"))); }
      return winterOwnTile(z, x, y, signal, true);
    },
    on: nativeWinter, ver: () => "1" + SHARP_REV.replace(/\W/g, ""), min: 15, max: 16, opacity: 1, z: 100, keep: true, photo: true,
    credit: "Winter close-ups: Copernicus Sentinel-2 (ESA), Mapterhorn heights, Esri photo detail",
  };
  for (const ev of ["tf:sport", "tf:basemap"]) window.addEventListener(ev, () => window.dispatchEvent(new CustomEvent("tf:ground", { detail: { fast: true } })));
  // Its workers (and the photos they keep) let go once native 3D is off Skiing's Winter or closed: on app builds that
  // never show the web 3D map, nothing else would.
  window.addEventListener("tf:ground", () => setTimeout(() => {
    if (nativeHd && !gl && !(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen() && nativeWinter())) { nativeHd = false; stopPhotoWorkers(); }
  }, 5000));

  // ---------- phone memory ----------
  // MapLibre paints the photos and lines for each piece of ground in view into a 2048 px buffer (about 32 MB with
  // its depth buffer) and drapes that over the mountains. It keeps every buffer it ever made: one tilted view
  // toward the horizon that needed 14 leaves 14 (~470 MB) for the rest of the visit, the main thing that can run
  // an iPhone out of memory. Once the map is still, the spare ones are let go (they're made again if needed).
  // MapLibre internals (pinned 5.24.1): any surprise just skips it.
  const PHONE_BUFFERS = 12;   // enough for a view tilted to 70-75° (measured)
  // Each buffer is 1024 px on phones instead of 2048: ~8 MB instead of ~32, so 12 are ~100 MB instead of ~380, and
  // the map draws about twice as many frames while moving (phone test at Blackcomb). 2048 and then 1536 px for every
  // buffer ran an iPhone out of memory in Skiing 3D at Whistler and Blackcomb (alex's recordings, 2026-10-26).
  // But a view that isn't tilted far needs only 2-5 buffers, and at 1024 px the ground right under the camera looks
  // soft (Outmap/FATMAP look sharper there). So the memory is a budget, not a size: 12 x 1024 px worth of buffers
  // (~100 MB). Once the map is still and needs few buffers, they're made bigger (1536 px for up to 5, 2048 px for up
  // to 3) inside that budget; as soon as a view needs more than fit, they go back to 1024 px. Never more memory
  // than before, sharper ground whenever the view allows it (2026-11-02).
  const PHONE_RTT = 1024;
  // Computers: the same budget idea, bigger (64 x 1024 px: 16 buffers at 2048 px when still), and
  // 1024 px whenever the map moves (deskBuffers below). alex's recording 2026-11-24 (Skiing 3D, Whistler, planning a
  // tour): stops of 0.3-0.5 s in the middle of a turn, again and again. While turning, the far ground toward the
  // horizon keeps changing pieces (5 to 10 new ones in one frame, at several sizes), and each new piece was painted
  // at 2048 px: 4 times a phone's pixels, several of them in one frame.
  const DESK_BUFFERS = 64;
  const DESK_SIZES = [2048, PHONE_RTT];   // one sharp size only: a change between two big sizes repainted the whole view
  const RTT_BUDGET = (PHONE ? PHONE_BUFFERS : DESK_BUFFERS) * PHONE_RTT * PHONE_RTT;   // pixels of paint buffer, all buffers together
  const RTT_SIZES = [2048, 1536, PHONE_RTT];
  const fitting = (size) => Math.floor(RTT_BUDGET / (size * size));   // how many buffers of this size fit the budget
  function setRtt(pool, size) {
    if (gl.terrain) gl.terrain.tileManager.freeRtt();   // every piece of ground paints again, into the new buffers
    pool.freeAllObjects();
    for (const o of pool._objects) o.fbo.destroy();   // the colour buffer and depth buffer
    pool._objects = []; pool._recentlyUsed = [];
    pool._tileSize = size; pool._size = fitting(size);
    gl.triggerRepaint();
  }
  // Paint buffers the view in front of the camera needs: one per piece of ground per layer stack.
  // The ground's pictures in one layer. MapLibre paints the layers that lie on the ground (fills, lines, photos, shading)
  // into one picture per piece of ground, but starts a second picture each time a layer that stands over the ground
  // (names, pins, the trail lines) sits between two of them in the style's order: twice the paint buffers and twice
  // the painting for every piece. The Map, Topo and ADV topo styles (drawn live since 2026-12-04) came with their road
  // and river names in the middle, and Adventure moto's routes were added above the names: two layers of pictures in
  // MTB, Hiking and Adventure moto (alex's recording 2026-12-07). Layers over the ground are drawn above it wherever
  // they are in the order, so every ground layer found after one of them is moved to just under the first of them:
  // the ground layers keep their own order, the others theirs. Checked when the list of layers changes.
  const DRAPED = { background: 1, fill: 1, line: 1, raster: 1, hillshade: 1, "color-relief": 1 };   // (MapLibre's own list)
  // Adventure moto's planned route is the one ground layer meant to lie over the trail lines, dots and names: while a
  // route is drawn it keeps its place on top (two layers of pictures then, each piece of ground painted twice as it
  // comes into view, never all of them every frame: see the buffer picker in deskSetUp). With no route it goes down
  // with the rest.
  const STACK_TOP = ["mt-route-edge", "mt-route-case", "mt-route"];
  const routeDrawn = () => { try { const s = gl.getSource("mt-route"), d = s && s._data && s._data.geojson; return !!(d && d.features && d.features.length); } catch { return false; } };
  let stackOrder = "";
  function oneStack() {
    const st = gl && gl.style;
    if (!st || !st._loaded || !Array.isArray(st._order) || !gl.terrain) return;
    const top = routeDrawn(), key = st._order.join() + (top ? "+" : "");
    if (key === stackOrder) return;
    stackOrder = key;
    try {
      const draped = (id) => { const l = st._layers[id]; return !!(l && DRAPED[l.type]); };
      const keep = (id) => top && STACK_TOP.includes(id);
      const order = st._order.slice();
      const first = order.findIndex((id) => !draped(id));
      if (first < 0) return;
      for (let i = first + 1; i < order.length; i++) if (draped(order[i]) && !keep(order[i])) gl.moveLayer(order[i], order[first]);
      // The route back over everything on the ground (under its own pins), when it was moved down before.
      if (top) {
        const over = (id) => st._order.slice(st._order.indexOf(id) + 1).some((x) => !draped(x) && x !== "mt-pts");
        if (STACK_TOP.some((id) => st._layers[id] && over(id))) for (const id of STACK_TOP) if (st._layers[id]) gl.moveLayer(id, st._layers["mt-pts"] ? "mt-pts" : undefined);
      }
      stackOrder = st._order.join() + (top ? "+" : "");
    } catch {}
  }
  function rttNeed() {
    const rtt = gl.painter.renderToTexture, terrain = gl.terrain;
    if (!rtt || !terrain) return 0;
    return terrain.tileManager.getRenderableTiles().length * Math.max(1, (rtt._stacks || []).length);
  }
  function phoneBuffers() {
    try {
      const pool = gl.painter.renderToTexture && gl.painter.renderToTexture.pool;
      if (!pool) return;
      if (!RTT_SIZES.includes(pool._tileSize)) return setRtt(pool, PHONE_RTT);   // MapLibre's own 2048 x 30
      if (pool._size !== fitting(pool._tileSize)) pool._size = fitting(pool._tileSize);
      // Bigger buffers and the view now needs more than fit (tilting, zooming out): back to 1024 px right away,
      // so the ground isn't painted in turns while moving.
      if (pool._tileSize > PHONE_RTT && rttNeed() > pool._size) setRtt(pool, PHONE_RTT);
    } catch {}
  }
  // Map still: the biggest buffers whose count still fits the budget for this view.
  function sharpenWhenStill() {
    try {
      const pool = gl.painter.renderToTexture && gl.painter.renderToTexture.pool;
      if (!pool || gl.isMoving() || document.hidden) return;
      const need = rttNeed();
      if (!need) return;
      const size = RTT_SIZES.find((s) => need <= fitting(s));
      if (size && size !== pool._tileSize) setRtt(pool, size);
    } catch {}
  }
  // ---------- computer paint buffers (alex's recordings 2026-11-24 and 11-25) ----------
  // While the map moves (by hand, a tour, a fly-to), new ground is painted at 1024 px; once it has been still for
  // DESK_SHARPEN_MS, the ground is painted again at the biggest size that fits the budget for the view.
  // Both sizes live side by side in MapLibre's one pool of paint buffers (each buffer paints at its own size), and only
  // the buffers of the size in use are handed out (pool._recentlyUsed). So:
  //  - a move starts with no repaint at all: the sharp pictures stay on the ground already shown, new ground comes in
  //    at 1024 px (11-24 the whole view was painted again at 1024 px in the first frame of every move);
  //  - sharpening paints a few pieces a frame, nearest first (spreadPaints), the 1024 px pictures showing until each
  //    piece's turn (11-25, alex: "rotation still lag sometime": the whole view, ~50 million pixels, was painted again
  //    in one frame 0.8 s after each pause, and a turn started right then stopped);
  //  - no buffer is made in the first frame of a turn (made ahead while still, warmPaintBuffers; the 2026-11-06 stop).
  // 2048 px is the one sharp size (up to 16 buffers, ~512 MB) next to up to 24 of 1024 px (~192 MB): under MapLibre's
  // own 2048 px x 30 (~960 MB). A view that needs more than 16 stays at 1024 px.
  const DESK_SHARPEN_MS = 800;
  let rttGen = 0;   // spreadPaints lets go of the pictures it held back when the buffers are rebuilt
  let spreadForget = null;   // spreadPaints: a source tile changed: the pictures kept for ground out of view over it are out of date
  let spreadHold = null;   // spreadPaints: keep showing this piece's picture until its turn to be painted again
  let spreadCancel = null;   // spreadPaints: pieces waiting to be sharpened keep their picture (a move began)
  const objSize = (o) => (o && o.fbo && o.fbo.width) || 0;
  // Hand out only the buffers of this size; room for up to the budget's count of them.
  function deskUse(pool, size) {
    const mine = pool._objects.filter((o) => objSize(o) === size).map((o) => o.id), has = new Set(pool._recentlyUsed);
    pool._tileSize = size;
    // MapLibre's least recently used first, as it keeps them (a buffer still showing a piece is handed out last).
    pool._recentlyUsed = pool._recentlyUsed.filter((id) => objSize(pool._objects[id]) === size).concat(mine.filter((id) => !has.has(id)));
    pool._size = pool._objects.length - mine.length + Math.max(fitting(size), mine.length);
  }
  // First set-up (and again after lighten): MapLibre's own 2048 px buffers go, every piece of ground paints again.
  function deskSetUp(pool) {
    if (pool.tfDesk) return;
    if (gl.terrain) gl.terrain.tileManager.freeRtt();
    rttGen++;
    pool.freeAllObjects();
    for (const o of pool._objects) o.fbo.destroy();
    pool._objects = []; pool._recentlyUsed = [];
    pool.tfDesk = true;
    deskUse(pool, PHONE_RTT);
    gl.triggerRepaint();
    // The buffers a turn paints with are made from now on, not only once every tile is in ("idle"): after a change of
    // sport the first turn came before that and made them itself (alex's recording 2026-12-10, Adventure moto: 4 in one
    // frame of a turn).
    clearTimeout(warmT); warmT = setTimeout(warmPaintBuffers, 300);
    if (pool.tfGet) return;
    pool.tfGet = true;
    // A free buffer of the size in use (least recently used first), else a new one within the budget for that size,
    // else any free buffer of the other size (that piece is painted at the other size: better than more memory),
    // else one more buffer (MapLibre would throw).
    // Never a buffer whose picture is still on the ground in view, while another can be had (alex's recording
    // 2026-12-07, Adventure moto 3D: "really tired about the rotation problem on my computer"). The ground of the Map,
    // Topo and ADV topo styles came in two layers of pictures, so a turn needed more buffers than were ready, and each
    // layer took the other's buffers: every piece of ground in view was painted again on every frame (10 to 11 a frame
    // against 1 to 2), for as long as the map moved. A buffer nothing shows is taken first, then a new one is made
    // (inside the budget), and only then one in view.
    let shownFor = null, shown = new Set();
    const onGround = (pool) => {
      const rtt = gl.painter.renderToTexture, tiles = rtt && rtt._renderableTiles;
      if (tiles !== shownFor) {   // (a new list each frame)
        shownFor = tiles; shown = new Set();
        for (const t of tiles || []) for (const r of (t && t.rtt) || []) { const o = r && pool._objects[r.id]; if (o && o.stamp === r.stamp) shown.add(r.id); }
      }
      return shown;
    };
    pool.getOrCreateFreeObject = function () {
      const size = this._tileSize, held = onGround(this);
      const take = (o) => { held.add(o.id); return o; };
      for (const id of this._recentlyUsed) { const o = this._objects[id]; if (o && !o.inUse && objSize(o) === size && !held.has(id)) return take(o); }
      if (this._objects.filter((o) => objSize(o) === size).length < fitting(size)) {
        const o = this._createObject(this._objects.length);
        this._objects.push(o); this._size = Math.max(this._size, this._objects.length);
        return take(o);
      }
      for (const id of this._recentlyUsed) { const o = this._objects[id]; if (o && !o.inUse && objSize(o) === size) return take(o); }
      for (const o of this._objects) if (!o.inUse) return o;
      const o = this._createObject(this._objects.length);
      this._objects.push(o); this._size = Math.max(this._size, this._objects.length);
      return o;
    };
  }
  function deskBuffers() {
    try {
      const pool = gl.painter.renderToTexture && gl.painter.renderToTexture.pool;
      if (!pool) return;
      if (!pool.tfDesk) return deskSetUp(pool);
      // MapLibre puts each buffer it reuses back in line, also a sharp one kept on the ground while moving.
      const size = pool._tileSize;
      if (pool._recentlyUsed.some((id) => objSize(pool._objects[id]) !== size)) pool._recentlyUsed = pool._recentlyUsed.filter((id) => objSize(pool._objects[id]) === size);
      // Still, sharp, and the view now needs more than fit (more ground came in): new pieces at 1024 px.
      if (size > PHONE_RTT && sharpNeed() > fitting(size)) deskUse(pool, PHONE_RTT);
    } catch {}
  }
  // A map drawn live from shapes (Map, Topo, ADV topo) gets sharp once still in the same views as before it was one
  // layer of pictures (oneStack): counted as the two layers it was. Its lines are as wide as the buffer makes them
  // (half as wide at 2048 px), so sharpening it in more views than before would change how the map looks there.
  const drawnMap = () => { try { return !!gl.getLayer("adv-bg"); } catch { return false; } };
  const sharpNeed = () => rttNeed() * (drawnMap() && (gl.painter.renderToTexture._stacks || []).length < 2 ? 2 : 1);
  let deskSharpT = 0;
  function deskMoving() {
    clearTimeout(deskSharpT);
    try {
      const pool = gl.painter.renderToTexture && gl.painter.renderToTexture.pool;
      if (pool && pool.tfDesk && pool._tileSize !== PHONE_RTT) { deskUse(pool, PHONE_RTT); if (spreadCancel) spreadCancel(); }
    } catch {}
  }
  function deskStill() {
    clearTimeout(deskSharpT);
    deskSharpT = setTimeout(() => {
      // The 1024 px buffers a turn paints with, made now if not yet (they were made only once all tiles were in, and
      // a view whose tiles kept coming made 13 in the first frames of the next turn: lag check recording 2026-12-10).
      warmPaintBuffers();
      try {
        const pool = gl.painter.renderToTexture && gl.painter.renderToTexture.pool, terrain = gl.terrain;
        if (!pool || !pool.tfDesk || !terrain || gl.isMoving() || document.hidden) return;
        const need = sharpNeed();
        const size = need && DESK_SIZES.find((s) => need <= fitting(s));
        if (!size || size === PHONE_RTT) return;
        deskUse(pool, size);
        // Only the pieces painted smaller than that are painted again, a few a frame (spreadPaints, nearest first),
        // each showing its 1024 px picture until its turn.
        let any = false;
        for (const t of terrain.tileManager.getRenderableTiles()) {
          if (!t || !t.rtt || !t.rtt.some((r) => r && objSize(pool._objects[r.id]) < size)) continue;
          if (spreadHold) spreadHold(t);
          t.rtt = []; t.tfSharpen = true; any = true;
        }
        if (any) gl.triggerRepaint();
      } catch {}
    }, DESK_SHARPEN_MS);
  }
  // Computers: the paint buffers are made ahead, while the map is still. MapLibre made each one the moment a turn
  // first needed it (~32 MB of graphics memory each, 2048 px + depth), so the start of a turn that showed new ground
  // stuck while the graphics card set them up (alex's recording, 2026-11-06: 0.1 s then 0.2 s stops in the first half
  // second of a turn, then smooth; one turn made 6 new ones, measured). One at a time, only while still, at most
  // WARM_BUFFERS of 1024 px, the size every move paints at (deskMoving), also while the sharp ones are in use.
  const WARM_BUFFERS = 24;
  let warmT = 0;
  function warmPaintBuffers() {
    clearTimeout(warmT);
    try {
      const pool = gl && gl.painter.renderToTexture && gl.painter.renderToTexture.pool;
      if (!pool || !pool.tfDesk || !gl.terrain || document.hidden) return;
      if (gl.isMoving()) { warmT = setTimeout(warmPaintBuffers, 400); return; }   // not during a move: again once it's over
      // (More when the view needs more: every piece in view and a few for the ground a turn brings in.)
      if (pool._objects.filter((o) => objSize(o) === PHONE_RTT).length >= Math.min(fitting(PHONE_RTT), Math.max(WARM_BUFFERS, rttNeed() + 8))) return;
      const size = pool._tileSize;
      pool._tileSize = PHONE_RTT;
      let obj;
      try { obj = pool._createObject(pool._objects.length); } finally { pool._tileSize = size; }
      pool._objects.push(obj);
      pool._size++;
      if (size === PHONE_RTT) pool._recentlyUsed.unshift(obj.id);   // free and first in line to be used
      warmT = setTimeout(warmPaintBuffers, 60);   // the next one a moment later: never a long stop
    } catch {}
  }
  function trimPaintBuffers() {
    try {
      const rtt = gl.painter.renderToTexture, pool = rtt && rtt.pool, terrain = gl.terrain;
      if (!pool || !terrain) return;
      const need = new Set(terrain.tileManager.getRenderableTiles().flatMap((t) => (t ? t.rtt : []).filter(Boolean).map((r) => r.id))).size;
      if (pool._objects.length <= need + 1) return;
      terrain.tileManager.freeRtt();   // every piece of ground paints again into the buffers left
      pool.freeAllObjects();
      while (pool._objects.length > need) pool._objects.pop().fbo.destroy();   // the colour buffer and depth buffer
      pool._recentlyUsed = pool._recentlyUsed.filter((id) => id < pool._objects.length);
      gl.triggerRepaint();
    } catch {}
  }

  // Let go of the graphics memory the 3D map can do without for now: every paint buffer, the tiles kept after they
  // left the view, and MapLibre's spare tile pictures. Done when the app goes to the background in 3D and when the
  // flat map is picked (the 3D map stays built underneath, so it kept all of it before). alex's iPhone restarted
  // 3D five times on 2026-10-30/31, three of them seconds after coming back to the app: iOS counts what an app holds
  // while away, and coming back redraws on top of it. Everything comes back on its own on the next draw (the
  // pictures from the photo caches, a second or two).
  function lighten() {
    if (!gl) return;
    crispRelease();
    try {
      const p = gl.painter, pool = p.renderToTexture && p.renderToTexture.pool;
      if (pool && gl.terrain) {
        gl.terrain.tileManager.freeRtt();
        pool.freeAllObjects();
        for (const o of pool._objects) o.fbo.destroy();
        pool._objects = []; pool._recentlyUsed = [];
        pool.tfDesk = false;   // computers: set up again at the next draw (1024 px, made ahead again once still)
        rttGen++;
      }
      for (const tm of Object.values(gl.style.tileManagers || {})) if (tm._outOfViewCache) tm._outOfViewCache.reset();
      if (p._tileTextures) { for (const k in p._tileTextures) for (const t of p._tileTextures[k]) t.destroy(); p._tileTextures = {}; }
    } catch {}
  }
  window.tf3dLighten = lighten;   // for the memory test

  // Away from the app, the 3D map gives back ALL its graphics memory (fix list item 29, 2026-11-02): lighten() alone
  // still left the ground, the photos and the heights on the graphics card, and alex's iPhone kept restarting the app
  // 5 to 25 s after coming back to Skiing 3D. On a phone, going to the background now drops the whole WebGL context
  // (WEBGL_lose_context); coming back gets it again and MapLibre rebuilds the same map from its saved style (sources,
  // layers, terrain, icons) and refetches the tiles, mostly from the browser's cache: a second or two of redraw
  // instead of a restart. Between the two, the map has no style, so the calls other parts of the app make on it
  // answer "nothing there" instead of throwing.
  let slept = null, lostSeen = false, wakeWanted = false;
  const QUIET = ["getSource", "getLayer", "addSource", "addLayer", "removeLayer", "removeSource", "setPaintProperty", "setLayoutProperty",
    "setFilter", "moveLayer", "getLayoutProperty", "getPaintProperty", "setTerrain", "getTerrain", "setSky", "hasImage", "addImage", "removeImage",
    "updateImage", "setFeatureState", "removeFeatureState", "queryRenderedFeatures", "querySourceFeatures", "setLight", "isSourceLoaded",
    "getLayersOrder"];   // the sport changed while asleep (Skiing 3D, ADV, then Hiking): ADV topo's layers were looked up on no style
  function quietWhileAsleep() {
    if (gl.tfQuiet) return;
    gl.tfQuiet = true;
    for (const k of QUIET) {
      const f = gl[k];
      if (typeof f !== "function") continue;
      gl[k] = function () { if (!this.style) return k === "queryRenderedFeatures" || k === "querySourceFeatures" || k === "getLayersOrder" ? [] : k === "hasImage" ? false : undefined; return f.apply(this, arguments); };
    }
    // No drawing while the context is away (a move or a resize then threw "shaderPreludeCode" in the test): the
    // camera still moves, and the first draw after the context comes back shows where it ended up.
    const live = (m) => { try { return !m.painter.context.gl.isContextLost(); } catch { return false; } };
    for (const k of ["_render", "resize", "triggerRepaint"]) {
      const f = gl[k];
      if (typeof f === "function") gl[k] = function () { return live(this) ? f.apply(this, arguments) : this; };
    }
    // A finger on the map in the moment the context comes back asked for the ground under it before the new painter
    // was ready (test: "shaderPreludeCode" from a mouseover): then the map's centre stands in.
    const unproject = gl.unproject;
    gl.unproject = function () { try { return unproject.apply(this, arguments); } catch { return this.getCenter(); } };
    gl.on("webglcontextlost", () => { lostSeen = true; if (wakeWanted) wake3d(); });
    gl.on("webglcontextrestored", () => { try { fixDemLeak(); gl.resize(); gl.triggerRepaint(); } catch {} crispRestored(); afterRestore(); });
  }
  // MapLibre brings the map back as it was when the context went away, but what changed in between was dropped (the
  // calls above answer "nothing there" while it's away). The sport changed on the flat map, for one: back in 3D,
  // MTB still had Skiing's winter photos and Skiing's trail lines (test, 2026-11-09). So once the style is back:
  // the photos for this sport, the trail lines copied again, and every layer of the other files drawn again for what
  // is on now (they all redraw on "tf:map3d", as for a new 3D map).
  const restoreHooks = [];
  function afterRestore() {
    const go = () => {
      if (!gl || !gl.style) return;
      for (const f of restoreHooks) try { f(); } catch {}
      drawn = false; scheduleSync();
      window.dispatchEvent(new CustomEvent("tf:map3d", { detail: gl }));
    };
    if (gl && gl.style && gl.style._loaded) go(); else if (gl) gl.once("style.load", go);
  }
  function sleep3d() {
    if (!PHONE || !gl || slept) return;
    try {
      const ext = gl.painter.context.gl.getExtension("WEBGL_lose_context");
      if (!ext) return;
      quietWhileAsleep();
      slept = ext; lostSeen = false; wakeWanted = false;
      ext.loseContext();
    } catch { slept = null; }
  }
  function wake3d() {
    if (!slept) return;
    if (!lostSeen) { wakeWanted = true; return; }   // MapLibre hasn't heard of the loss yet: right after it does
    const ext = slept;
    slept = null; wakeWanted = false;
    try { ext.restoreContext(); } catch {}
  }
  window.tf3dSleep = sleep3d; window.tf3dWake = wake3d;   // for the phone test
  // For tests: the 3D map, and the crisp lines off (the draped ones back) or on, for a before/after.
  window.tf3dGl = () => gl;
  // A computer's 3D map being turned or moved by hand right now (index.html sorts trails in smaller slices meanwhile).
  // Not a fly-to, a tour, the tilt on opening or a follow: nothing is held in the hand then, and the sorting keeps its pace.
  window.tf3dHandMove = () => !PHONE && !!gl && byHand && gl.isMoving();
  window.tf3dCrisp = (want) => { if (!gl || !gl.getLayer("crisp-lines")) return; gl.setLayoutProperty("crisp-lines", "visibility", want ? "visible" : "none"); crispDraped(!want, true); };

  // Mountain heights leak in MapLibre 5.24.1: when a neighbouring height tile arrives, the edges of the tiles
  // already drawn are filled in and each gets a NEW 1 MB picture on the graphics card, the old one never freed.
  // A 10-minute Blackcomb session piled up ~110 of them and the graphics memory kept climbing (120 -> 435 MB)
  // until the iPhone app restarted (phone test, 2026-10-27). So the new heights go into the tile's own picture.
  // MapLibre internals: any surprise just skips it.
  //
  // Only the edges are sent again (alex 2026-11-11, "rotation lag more by the second end of the video": turning
  // zoomed out over Whistler). A height tile already on the graphics card that gets a neighbour only changes in its
  // 1-pixel border (MapLibre's backfillBorder), but the whole 1 MB tile was sent again, up to 8 tiles for every new
  // one, and that happened in the middle of a frame, while the screen's tiles were being picked. 31 such re-sends in a
  // 60-step turn took 25 s of an 87 s test (software graphics). Now the four border lines go up (~8 KB); a tile
  // whose heights were replaced (reloaded) still goes up whole.
  function edgesOnly(t) {
    const tex = t.demTexture, s = t.dem.stride, data = t.dem.data;
    if (!tex.size || tex.size[0] !== s || tex.size[1] !== s || !data || !data.buffer) return false;
    const px = new Uint8Array(data.buffer, data.byteOffset, s * s * 4), col = (x) => {
      const out = new Uint8Array(s * 4);
      for (let y = 0; y < s; y++) out.set(px.subarray((y * s + x) * 4, (y * s + x) * 4 + 4), y * 4);
      return out;
    };
    const send = (x, y, w, h, bytes) => tex.update({ width: w, height: h, data: bytes }, { premultiply: false }, { x, y });
    send(0, 0, s, 1, px.subarray(0, s * 4));
    send(0, s - 1, s, 1, px.subarray((s - 1) * s * 4, s * s * 4));
    send(0, 0, 1, s, col(0));
    send(s - 1, 0, 1, s, col(s - 1));
    return true;
  }
  // ---------- smooth turning while new photos arrive ----------
  // MapLibre paints the photos and lines for each piece of ground into its own big buffer (2048 px on a computer)
  // and drapes it over the mountains. Each photo that arrives, and any change to a line, has every piece of ground it
  // touches painted again in the next frame; a wide photo (the far-view winter ones, the blurry ones under Winter)
  // touches all of them. While turning over new ground in Skiing 3D with Winter on, pieces of ground were painted
  // again 13 times a frame on average with 11 in view (headless test near Metal Dome, 2026-11-11): all of the ground,
  // every frame, so the map dropped to 6-11 frames a second with stops up to 0.3 s (alex's computer recording). Now at
  // most PAINTS_PER_FRAME pieces are painted again in one frame, nearest first; the others keep showing the picture
  // they had (a photo a few frames late) and get their turn in the next frames. Ground never painted before (new in
  // view) is always painted at once. MapLibre internals (pinned 5.24.1): any surprise leaves MapLibre as it is.
  const PAINTS_PER_FRAME = PHONE ? 4 : 3;
  // While the map is being turned or moved, a computer paints one piece again per frame (alex 2026-11-14: "rotation still
  // lag", desktop recording): ground new in view is still painted at once, a photo arriving for ground already shown
  // waits a few frames, so each frame of the turn is quicker. When the map stops, PAINTS_PER_FRAME again.
  const paintsNow = () => (!PHONE && gl && gl.isMoving && gl.isMoving() ? 1 : PAINTS_PER_FRAME);
  // Computers, while the map is turned or moved (alex's recording 2026-12-10 on the version without the graphics card
  // waits: "adv working better but skiing and mtb still laging", "i dont want any of them lagging"; the worst frames
  // were 54 to 60 ms with 4 to 8 pieces of ground painted in them, 15 in one frame tilting to the horizon, and 47 to 55
  // frames a second in between with a piece painted again in nearly every frame):
  //  - ground that left the view keeps its painted picture for as long as its buffer isn't needed for other ground
  //    (MapLibre drops the piece itself the frame it leaves): turned or tilted back into view, it shows that picture
  //    again instead of being painted from nothing, as long as MapLibre finds the same photos and lines under it;
  //  - ground already shown that only needs painting again (a photo that arrived, a finer or coarser photo as the
  //    camera's distance changes) waits while a turn by hand has frames running late (LATE times the screen's own
  //    pace or more apart), at least one every LATE_EVERY
  //    frames; with frames on time, one a frame as before. All of it is painted as soon as the map is still.
  // Ground never painted before is still painted in the frame it appears: nothing else can be shown in its place.
  const LATE = 1.2, LATE_EVERY = 3, GONE_MAX = 96;
  function spreadPaints() {
    const rtt = gl && gl.painter && gl.painter.renderToTexture, tm = gl && gl.terrain && gl.terrain.tileManager;
    if (!rtt || !tm || rtt.tfSpread || typeof rtt.prepareForRender !== "function" || typeof tm.freeRtt !== "function") return;
    rtt.tfSpread = true;
    let old = new WeakMap(), gen = rttGen;   // piece of ground -> the painted picture it showed before MapLibre let it go
    let gone = new Map(), last = [], rush = false;         // computers: ground that left the view (tile key) -> its picture; last frame's ground
    const live = (objs, r) => !!(r && r.length && objs && r.every((x) => x && objs[x.id] && objs[x.id].stamp === x.stamp));
    spreadForget = (id) => { if (!id) return gone.clear(); for (const [k, g] of gone) if (g.id.equals(id) || g.id.isChildOf(id) || id.isChildOf(g.id)) gone.delete(k); };
    spreadHold = (t) => { if (t.rtt && t.rtt.length) old.set(t, t.rtt); };
    // Computers: a move began before the sharpen was done (deskMoving): the pieces still waiting keep the 1024 px
    // picture they show (their buffers weren't handed out since), instead of being painted again at 1024 px.
    spreadCancel = () => {
      const objs = rtt.pool && rtt.pool._objects;
      for (const t of tm.getRenderableTiles()) {
        if (!t || !t.tfSharpen || !(t.tfWait || !(t.rtt && t.rtt.length))) continue;   // waiting, or emptied and not yet painted
        const had = old.get(t);
        if (!had || !objs || !had.every((r) => r && objs[r.id] && objs[r.id].stamp === r.stamp)) continue;
        t.rtt = had; t.tfWait = false; t.tfSharpen = false; old.delete(t);
      }
    };
    if (!tm.tfSpread) {
      tm.tfSpread = true;
      const free = tm.freeRtt;
      tm.freeRtt = function () {
        const had = [];
        try { for (const k in this._tiles) { const t = this._tiles[k]; if (t && t.rtt && t.rtt.length) { old.set(t, t.rtt); had.push(t); } } } catch {}
        // What changes the pictures in view changes the ones kept for ground out of view too.
        try {
          const id = arguments[0];
          if (!id) { gone.clear(); rush = true; }   // (a style or Layers change: all of the ground at full pace)
          else spreadForget(id);
        } catch { gone.clear(); }
        const out = free.apply(this, arguments);
        for (const t of had) if (!t.rtt.length) t.tfSharpen = false;   // something new to paint: no going back to the old picture
        return out;
      };
    }
    const prep = rtt.prepareForRender;
    // pace: the screen's own gap between frames, taken as a low one of the last 32 (not the lowest: this is timed
    // partway into each frame, so a single gap can come out short)
    let lastPrep = 0, lateRun = 0, pace = 16.7;
    const gaps = [];
    rtt.prepareForRender = function () {
      let before = null;
      const nowT = performance.now(), gap = nowT - lastPrep;
      lastPrep = nowT;
      if (gap > 4 && gap < 500) { gaps.push(gap); if (gaps.length > 32) gaps.shift(); if (gaps.length >= 8) pace = gaps.slice().sort((a, b) => a - b)[gaps.length >> 2]; }
      const late = gap > pace * LATE && gap < 500;
      // The buffers were rebuilt (computers, deskSetUp): the pictures held back point into buffers that now hold others.
      if (gen !== rttGen) { gen = rttGen; old = new WeakMap(); gone.clear(); last = []; }
      try {
        const now = tm.getRenderableTiles().filter(Boolean);
        if (!PHONE) {
          const objs = this.pool && this.pool._objects, here = new Set(now);
          // Left the view since the last frame: its picture is kept under its key (the piece itself is dropped).
          for (const t of last) {
            if (here.has(t)) continue;
            const r = t.tfWait ? null : t.rtt;   // (a piece that waited shows an older picture: not worth keeping)
            if (live(objs, r)) { gone.delete(t.tileID.key); gone.set(t.tileID.key, { id: t.tileID, rtt: r, fp: t.rttFingerprint, z: t.tfZ }); }
          }
          if (gone.size > GONE_MAX) for (const [k, g] of gone) { if (gone.size <= GONE_MAX / 2 && live(objs, g.rtt)) break; gone.delete(k); }
          // Back in view (a new piece under the same key): the picture kept for it, if its buffers still hold it.
          // MapLibre's own check right after this empties it again when the photos or lines under it changed. Painted
          // at another zoom (line widths and layers shown follow the zoom): only shown until its turn to be painted.
          for (const t of now) {
            if (t.tfMet) continue;
            t.tfMet = true;
            const g = gone.get(t.tileID.key);
            if (!g) continue;
            gone.delete(t.tileID.key);
            if (t.rtt.length || !live(objs, g.rtt)) continue;
            if (!(Math.abs(g.z - gl.getZoom()) <= 0.01)) { old.set(t, g.rtt.slice()); continue; }
            t.rtt = g.rtt.slice(); t.tfZ = g.z; t.rttFingerprint = Object.assign({}, g.fp); this.tfBack = (this.tfBack || 0) + 1;
          }
          last = now;
        }
        before = now.map((t) => {
          if (t.tfWait) t.rtt = [];   // put off last frame: its turn again
          return [t, t.rtt.length ? t.rtt : old.get(t)];
        });
        // Only pictures still in MapLibre's buffers (the phone code makes fewer or smaller ones when the map is still).
        const objs = this.pool && this.pool._objects;
        for (const e of before) if (e[1] && !(objs && e[1].every((r) => r && objs[r.id]))) e[1] = null;
      } catch {}
      const out = prep.apply(this, arguments);
      try {
        if (!before) return out;
        const redo = [];
        for (const [t, had] of before) {
          if (t.rtt.length || !had || !had.length) { t.tfWait = false; t.tfSharpen = false; old.delete(t); continue; }
          redo.push([t, had]);
        }
        let cap = paintsNow();
        // Computers, turning with frames running late: the repaints of ground already shown wait their turn.
        if (!redo.length) rush = false;
        if (!PHONE && late && !rush && byHand && gl.isMoving() && ++lateRun % LATE_EVERY) cap = 0;
        if (redo.length > cap) {
          redo.sort((a, b) => b[0].tileID.overscaledZ - a[0].tileID.overscaledZ);   // closer ground first
          redo.forEach(([t, had], i) => {
            if (i < cap) { t.tfWait = false; t.tfSharpen = false; old.delete(t); return; }
            t.rtt = had; t.tfWait = true; old.set(t, had);
          });
          gl.triggerRepaint();
        } else for (const [t] of redo) { t.tfWait = false; t.tfSharpen = false; old.delete(t); }
        if (!PHONE) { const z = gl.getZoom(); for (const [t] of before) if (!t.rtt.length) t.tfZ = z; }   // painted in this frame, at this zoom
      } catch {}
      return out;
    };
  }
  // Choosing which map pieces to show, every frame (alex 2026-11-27, ?lagcheck recording at Whistler on a computer: 3 to 14
  // frames a second while turning, the graphics card done in 2 to 17 ms a frame, and 90 to 250 ms in MapLibre's own frame
  // step on the processor). Half of that step went to MapLibre working out, for each of its ~15 map sources, which
  // pieces are in view: (1) it looked up the ground height of each candidate piece once per source, ~3,000 lookups a
  // frame for ~250 different pieces; now each piece's height is looked up once while the pieces are picked, and reused.
  // (2) Each piece starting to load told the map whether its whole source was loaded, which checks all that source's
  // pieces, dozens of times a frame while turning; a piece just starting to load means "not loaded", so that check is
  // skipped unless something listens for "sourcedataloading" (nothing in the app does).
  // MapLibre internals (pinned 5.24.1): any surprise leaves MapLibre as it is.
  // Computers only (alex 2026-11-25: computer recordings get computer fixes; phones draw 3D natively).
  let paintCoords = null;   // each source's drawable pieces, sorted once for the frame being painted (quickPieces, 6)
  let pieceBoxes = null;   // each candidate piece's box, kept while MapLibre picks the pieces of every source (quickPieces)
  // MapLibre's own formula for how detailed a piece should be (5.24.1, covering tiles: Te(a, b)), operation for
  // operation, with its two sums kept while the camera stays where it is (quickPieces, 5). One function per (a, b).
  const pieceZooms = {};
  const pieceZoom = (a, b) => pieceZooms[a + "/" + b] || (pieceZooms[a + "/" + b] = (() => {
    const MAX_PITCH = 89.25, rad = (x) => x * Math.PI / 180, log2 = (x) => Math.log(x) / Math.LN2;
    const sum = (e, t, i) => { let o = 0; const w = (i - t) / 10; for (let r = 0; r < 10; r++) o += w * Math.pow(Math.cos(t + (r + .5) / 10 * (i - t)), e); return o; };
    let kr, ks, kn, l = 0, half = 1, far = 0;
    return (zoom, dist, r, s, fov) => {
      if (r !== kr || s !== ks || fov !== kn) {
        kr = r; ks = s; kn = fov;
        l = 2 * ((a - 1) / log2(Math.cos(rad(MAX_PITCH - fov)) / Math.cos(rad(MAX_PITCH))) - 1);
        const c = Math.acos(r / s), h = 2 * sum(l - 1, 0, rad(fov / 2)), u = Math.min(rad(MAX_PITCH), c + rad(fov / 2)), d = sum(l - 1, Math.min(u, c - rad(fov / 2)), u);
        half = Math.max(.5, Math.cos(rad(fov / 2)));
        far = log2(Math.max(1, d / h / b)) / 2;
      }
      const tilt = Math.atan(dist / r), p = Math.hypot(dist, r);
      let m = zoom;
      m += log2(s / p / half); m += l * log2(Math.cos(tilt)) / 2; m -= far;
      return m;
    };
  })());
  window.tf3dPieceZoom = pieceZoom;   // for tests (compared with MapLibre's own)
  const sameMath = () => !PHONE && !!(window.maplibregl && typeof maplibregl.getVersion === "function" && maplibregl.getVersion() === "5.24.1");
  function quickPieces() {
    if (PHONE || !gl) return;
    const T = gl.terrain, st = gl.style;
    // (3) Skiing's Winter map is four stacks of small pictures, ~1,200 of them in view at Whistler, and every stack
    // walks the same tree of candidate pieces (alex's recording 2026-12-01: a steady 15 to 22 frames a second while
    // turning, no stops; ~55 ms of MapLibre's frame step on the processor in Skiing against ~15 ms in MTB). Each
    // candidate's box (its place and its ground heights: nothing in it depends on the source) is now worked out once
    // and reused by every stack. Only while MapLibre picks each source's pieces (style._updateSources): the camera's
    // own height reads after it, and lookups between frames (a tap's search), read the heights as they are.
    const prov = gl.transform && typeof gl.transform.getCoveringTilesDetailsProvider === "function" ? gl.transform.getCoveringTilesDetailsProvider() : null;
    const PP = prov && Object.getPrototypeOf(prov);
    if (PP && !PP.tfBoxes && typeof PP.getTileBoundingVolume === "function") {
      PP.tfBoxes = true;
      const box = PP.getTileBoundingVolume;
      PP.getTileBoundingVolume = function (id, wrap, elev, opts) {
        const m = pieceBoxes;
        if (!m || !m.on || !id || !opts || opts.terrain !== m.terrain || !(id.z >= 0 && id.z <= 22)) return box.apply(this, arguments);
        let w = m.by.get(wrap), f = m.frame.get(wrap);
        if (!w) m.by.set(wrap, w = new Map());
        const k = (id.x * (1 << id.z) + id.y) * 32 + id.z;
        let r = w.get(k) || (f && f.get(k));
        if (!r) {
          m.flat = false;
          r = box.apply(this, arguments);
          // (With no heights loaded there yet, the box depends on the camera: kept for this frame's sources only.)
          if (!m.flat) w.set(k, r);
          else { if (!f) m.frame.set(wrap, f = new Map()); f.set(k, r); }
        }
        return r;
      };
    }
    // The boxes are kept from frame to frame, since a turn tries nearly the same ~1,500 candidates each frame:
    // forgotten when a height tile arrives (quiet events, below), and after 2 s.
    if (T && st && typeof st._updateSources === "function" && st.tfQuick !== T) {
      const upd = st.tfQuickWrap ? st.tfQuickOrig : st._updateSources, mm = Object.getPrototypeOf(T).getMinMaxElevation;
      st.tfQuick = T; st.tfQuickOrig = upd; st.tfQuickWrap = true;
      const m = { terrain: T, on: false, flat: false, by: new Map(), frame: new Map(), since: 0 };
      st._updateSources = function () {
        const own = Object.prototype.hasOwnProperty.call(T, "getMinMaxElevation"), was = T.getMinMaxElevation, now = performance.now();
        if (now - m.since > 2000) { m.by = new Map(); m.since = now; }
        m.frame = new Map();
        if (typeof mm === "function") T.getMinMaxElevation = function () {
          const r = was.apply(this, arguments);
          if (!r || r.minElevation == null || r.maxElevation == null) m.flat = true;
          return r;
        };
        pieceBoxes = m; m.on = true;
        try { return upd.apply(this, arguments); } finally {
          m.on = false;
          if (typeof mm === "function") { if (own) T.getMinMaxElevation = was; else delete T.getMinMaxElevation; }
        }
      };
    }
    // (4) Before painting, MapLibre worked out for each of those ~1,200 pictures which pieces of ground it lies on, by
    // trying it against every piece of ground and making a new position for each try: ~15,000 a frame, a third of the
    // frame step. The answer for a picture only changes when the pieces of ground do, so it is kept until then.
    const ttm = T && T.tileManager;
    if (ttm && !ttm.tfCoords && typeof ttm._getTerrainCoordsForRegularTile === "function") {
      ttm.tfCoords = true;
      const own = ttm._getTerrainCoordsForRegularTile;
      let keys = null, sig = "", memo = new Map();
      ttm._getTerrainCoordsForRegularTile = function (id) {
        const k = id && id.key;
        if (k === undefined || !this._renderableTilesKeys) return own.apply(this, arguments);
        if (this._renderableTilesKeys !== keys) {
          keys = this._renderableTilesKeys;
          const now = keys.join();
          if (now !== sig || memo.size > 6000) { sig = now; memo = new Map(); }
        }
        let r = memo.get(k);
        if (!r) { r = own.apply(this, arguments); memo.set(k, r); }
        return r;
      };
    }
    const tms = gl && gl.style && gl.style.tileManagers;
    if (!tms) return;
    const pa = gl.painter;
    if (pa && !pa.tfCoords && typeof pa.render === "function") {
      pa.tfCoords = true;
      const paint = pa.render;
      pa.render = function () { paintCoords = new Map(); try { return paint.apply(this, arguments); } finally { paintCoords = null; } };
    }
    // (7) Under last winter's photos, Winter's snowy stand-in photos ("fill") are empty pictures that are never painted
    // (skipEmpty), yet they were the biggest stack at Whistler: ~470 of the ~1,200 pictures sorted every frame. Where
    // the Winter photos cover the ground, the stand-in has no pieces at all now.
    // (Asked for once Winter is on: the list of squares with Winter photos is only loaded for Winter.)
    const fill = tms.fill && tms.fill.used && tms.fill._source;
    if (fill && !fill.tfCovered && typeof fill.hasTile === "function") {
      fill.tfCovered = true;
      const has = fill.hasTile;
      loadWinterBlocks().then((have) => {
        if (!have || typeof have.has !== "function") { fill.tfCovered = false; return; }   // the list didn't load: tried again
        let known = new Map();
        fill.hasTile = function (id) {
          const c = id && id.canonical;
          if (!c) return has.apply(this, arguments);
          const k = (c.x * (1 << c.z) + c.y) * 32 + c.z;
          let under = known.get(k);
          if (under === undefined) { if (known.size > 20000) known = new Map(); known.set(k, under = covered(have, c.z, c.x, c.y)); }
          return !under && has.apply(this, arguments);
        };
        try { if (gl) gl.triggerRepaint(); } catch {}
      }).catch(() => { fill.tfCovered = false; });
    }
    // (5) How detailed a candidate piece should be, for how far it is from the camera: MapLibre's formula adds up two
    // curves in 20 steps for every candidate of every source, and both sums are the same for a whole frame (they depend
    // on the camera only). Here is the same formula, operation for operation (MapLibre 5.24.1, covering tiles), with
    // those sums worked out once per camera position (pieceZoom). Only on that exact version.
    // (The sources with their own detail setting get theirs where it is set: "lod" below.)
    const same = sameMath();
    for (const id in tms) {
      const tm = tms[id];
      if (same && tm && tm._source && tm._source.calculateTileZoom === undefined) tm._source.calculateTileZoom = pieceZoom(9.314, 3);
      if (!tm || tm.tfQuietEv || typeof tm.fire !== "function") continue;
      tm.tfQuietEv = true;
      // (6) The pieces of a source that can be drawn, in drawing order: MapLibre sorted them three times a frame, once
      // in the order names are drawn in, which a source of pictures never uses (and that sort makes two new points for
      // every comparison). A source of pictures gets no names order, and the plain order is sorted once per frame.
      const vis = tm.getVisibleCoordinates, pictures = !!tm._source && (tm._source.type === "raster" || tm._source.type === "raster-dem");
      if (typeof vis === "function") tm.getVisibleCoordinates = function (names) {
        if (names) return pictures ? [] : vis.apply(this, arguments);
        const f = paintCoords;
        if (!f) return vis.apply(this, arguments);
        let r = f.get(this);
        if (!r) f.set(this, r = vis.apply(this, arguments));
        return r;
      };
      const fire = tm.fire;
      tm.fire = function (ev) {
        const ty = ev && ev.type, d = this._eventedParentData;
        // A height tile arrived: the heights kept for the candidate pieces are looked up again.
        if (ty === "data" && pieceBoxes && gl.terrain && gl.terrain.tileManager && gl.terrain.tileManager.tileManager === this) pieceBoxes.by = new Map();
        // A piece starting to load: its source isn't loaded, so "false" is the right answer without checking every piece.
        // A piece dropped before it arrived (dozens a frame while turning Skiing's Winter map): nothing in the app
        // listens for that, so nothing is checked.
        if (typeof d === "function" && ((ty === "dataloading" && !gl.listens("sourcedataloading")) || (ty === "dataabort" && !gl.listens("sourcedataabort")))) {
          const self = this, loading = ty === "dataloading";
          this._eventedParentData = () => (loading ? { isSourceLoaded: false, source: self.serialize(), sourceId: self.id } : { sourceId: self.id });
          try { return fire.apply(this, arguments); } finally { this._eventedParentData = d; }
        }
        return fire.apply(this, arguments);
      };
    }
  }
  // The ground under a point of the screen, worked out on the processor (alex 2026-12-01, MTB 3D recording on a
  // computer: "it's been a few weeks that the rotation problem occurs on the computer"). MapLibre found it by drawing
  // every terrain piece again into a hidden picture of positions and reading one pixel of it back from the graphics
  // card, which makes the page wait until the card has finished everything it was given. That happened at the start of
  // every turn (the spot to turn around, see pivotOnPointer), at its end (MapLibre sets the camera's height again from
  // the ground in the middle) and for every lookup of a point (a click, the trail-name tip): ~0.1 s each in the test
  // browser, and the turn jumped as it began. Now the ray from the camera through the point is followed down until it
  // meets the heights MapLibre already holds (the same heights the mountains are drawn with): nothing is drawn or
  // read back. In the sky, or with no heights there yet, MapLibre's own answer is used. MapLibre internals (pinned 5.24.1).
  // Computers only (alex 2026-11-25: computer recordings get computer fixes; phones draw 3D natively).
  const GROUND_STEP_M = 40;   // metres across the ground between two looks along the ray (a ridge is wider), then halved 14 times
  function cpuGround() {
    const T = gl && gl.terrain;
    if (PHONE || !T || T.tfCpu || typeof T.pointCoordinate !== "function" || typeof T.getElevationForLngLatZoom !== "function") return;
    if (!maplibregl.MercatorCoordinate || typeof T._getOverscaledTileIDFromLngLatZoom !== "function" || !T.tileManager || typeof T.tileManager.getSourceTile !== "function") return;
    const own = T.pointCoordinate;
    T.tfCpu = true;
    T.tfGpuPoint = own;                          // (for tests)
    T.tfCpuPoint = (p) => groundAt(T, p);        // (for tests)
    T.pointCoordinate = function (p) {
      let g = null;
      try { g = groundAt(this, p); } catch { g = null; }
      return g || own.apply(this, arguments);
    };
  }
  // The lowest and highest ground in view, from the height pieces on screen (kept while the view stays put).
  let groundSpan = null, groundSpanKey = "";
  function groundRange(T, tr) {
    const c = tr.center, k = `${c.lng},${c.lat},${tr.zoom},${tr.pitch},${tr.bearing},${tr.width},${tr.height},${T.exaggeration}`;
    if (k === groundSpanKey && groundSpan) return groundSpan;
    let lo = Infinity, hi = -Infinity;
    for (const t of T.tileManager.getRenderableTiles()) {
      if (!t || !t.tileID) continue;
      const r = T.getMinMaxElevation(t.tileID);
      if (r && isFinite(r.minElevation) && isFinite(r.maxElevation)) { lo = Math.min(lo, r.minElevation); hi = Math.max(hi, r.maxElevation); }
    }
    groundSpanKey = k;
    groundSpan = lo <= hi ? [lo, hi] : null;
    return groundSpan;
  }
  function groundAt(T, p) {
    const tr = gl.transform, M = maplibregl.MercatorCoordinate;
    if (!tr || typeof tr.screenPointToMercatorCoordinateAtZ !== "function" || typeof tr.getCameraAltitude !== "function" || typeof tr.getCameraLngLat !== "function") return null;
    if (!(p.x >= 0 && p.y >= 0 && p.x <= tr.width && p.y <= tr.height)) return null;
    const span = groundRange(T, tr);
    if (!span) return null;
    const E = tr.elevation || 0, z = tr.tileZoom != null ? tr.tileZoom : Math.floor(tr.zoom);
    const camAlt = tr.getCameraAltitude(), camLL = tr.getCameraLngLat(), cam = M.fromLngLat(camLL);
    if (!isFinite(camAlt) || !isFinite(cam.x) || !isFinite(cam.y)) return null;
    // Which way the camera looks, across the ground (straight down, every ray goes down: no check needed).
    const b = ((tr.bearing || 0) * Math.PI) / 180, fx = Math.sin(b), fy = -Math.cos(b), tilted = (tr.pitch || 0) > 1;
    const top = Math.min(camAlt, span[1] + 20), low = span[0] - 20;
    if (!(top > low)) return null;   // the camera is down among the mountains: MapLibre's own answer
    // The ground's height under a point, or NaN where no heights have arrived yet (then MapLibre's own answer).
    const height = (ll) => {
      const r = T._getOverscaledTileIDFromLngLatZoom(ll, z), src = r && T.tileManager.getSourceTile(r.tileID, true);
      return src && src.dem ? T.getElevationForLngLatZoom(ll, z) : NaN;
    };
    const ray = (h) => {   // the ray's point at height h (metres), or null behind the camera (the ray goes up, into the sky)
      const a = tr.screenPointToMercatorCoordinateAtZ(p, h - E);
      if (!a || !isFinite(a.x) || !isFinite(a.y)) return null;
      if (tilted && (a.x - cam.x) * fx + (a.y - cam.y) * fy <= 0) return null;
      return a;
    };
    const A = ray(top), B = ray(low);
    if (!A || !B) return null;
    const perM = 1 / (40075016.686 * Math.cos((camLL.lat * Math.PI) / 180));   // mercator units per metre here
    const across = Math.hypot(B.x - A.x, B.y - A.y) / perM;
    const n = Math.max(24, Math.min(800, Math.ceil(across / GROUND_STEP_M)));
    const at = (h) => {
      const a = ray(h);
      if (!a) return null;
      const ll = a.toLngLat();
      if (!(ll.lat > -85 && ll.lat < 85)) return null;
      return { a, g: height(ll) };
    };
    let hiH = top, hi = at(top);
    if (!hi || hi.g !== hi.g || hi.g >= top) return null;
    for (let i = 1; i <= n; i++) {
      const h = top - ((top - low) * i) / n, s = at(h);
      if (!s || s.g !== s.g) return null;   // the sky, or ground with no heights yet
      if (s.g >= h) {
        // Between the last look above the ground and this one: halve the gap.
        let loH = h, lo = s;
        for (let k = 0; k < 14; k++) {
          const mh = (hiH + loH) / 2, m = at(mh);
          if (!m || m.g !== m.g) break;
          if (m.g >= mh) { loH = mh; lo = m; } else { hiH = mh; hi = m; }
        }
        return new M(lo.a.x, lo.a.y, lo.g);
      }
      hiH = h; hi = s;
    }
    return null;   // never met the ground
  }
  // And a piece of ground is only painted again when what arrived can change its picture. MapLibre did it for every
  // tile of every source, also the ones only written over the ground (the trail names, ~37 tiles a frame while
  // turning, as the names are placed again after each move) and the ones of a hidden layer: they are not in the
  // painted picture at all, nor an empty photo piece. The ground heights (the terrain's own source) go through as before.
  const PAINTED = { background: true, fill: true, line: true, raster: true, hillshade: true, "color-relief": true };
  function quietSources() {
    const cb0 = gl && gl._terrainDataCallback;
    if (!cb0 || cb0.tfQuiet || !gl.style || !gl.terrain) return;
    const painted = (id) => {
      try {
        const z = gl.getZoom();
        return gl.style._order.some((k) => { const l = gl.style._layers[k]; return l && l.source === id && PAINTED[l.type] && !l.isHidden(z); });
      } catch { return true; }
    };
    const cb = function (e) {
      try {
        // A source's data was replaced as a whole (lines or areas sent again): no tile is named, so the pictures kept
        // for ground out of view (spreadPaints) can't be matched to it: all of them go.
        if (e && e.dataType === "source" && !e.tile && e.sourceDataType !== "visibility" && spreadForget) spreadForget(null);
        if (e && e.dataType === "source" && e.tile && e.sourceId !== gl.terrain.options.source) {
          if (!painted(e.sourceId)) return;
          const z = e.tile.texture && e.tile.texture.size;   // an empty photo piece (see skipEmpty): nothing to paint
          if (z && z[0] <= 1 && z[1] <= 1) return;
        }
      } catch {}
      return cb0.apply(this, arguments);
    };
    cb.tfQuiet = true;
    try { gl.style.off("data", cb0); gl.style.on("data", cb); gl._terrainDataCallback = cb; } catch {}
  }
  // Empty photo pieces aren't painted. Where last winter's photos cover the ground, the blurry photos under them
  // ("fill", and the others outside their own area) are an empty 1-pixel picture, but MapLibre still painted each one
  // over the whole piece of ground: with Winter on, the hidden "fill" layer cost as much as the Winter photos themselves
  // (56 of ~140 photo pieces painted per full repaint near Whistler, headless count 2026-11-14). An empty piece draws
  // nothing, so leaving it out changes nothing on the screen.
  function skipEmpty() {
    const p = gl && gl.painter;
    if (!p || p.tfSkipEmpty || typeof p.renderLayer !== "function") return;
    p.tfSkipEmpty = true;
    const draw = p.renderLayer;
    p.renderLayer = function (painter, tm, layer, coords) {
      const args = Array.prototype.slice.call(arguments);
      try {
        if (layer && layer.type === "raster" && tm && typeof tm.getTile === "function" && coords && coords.length) {
          // A photo piece with no picture on the graphics card yet can't be painted (MapLibre would throw on it): left out.
          const keep = coords.filter((c) => { const t = tm.getTile(c), z = t && t.texture && t.texture.size; return !!z && (z[0] > 1 || z[1] > 1); });
          if (!keep.length) return;
          if (keep.length < coords.length) args[3] = keep;
        }
      } catch {}
      return draw.apply(this, args);
    };
  }
  window.tf3dSpreadPaints = () => PAINTS_PER_FRAME;   // for tests
  // ---------- lag check (?lagcheck in the address, or localStorage tfLagCheck = 1) ----------
  // alex's recordings show freezes while turning the 3D map (2026-11-13: 1.8 s mid-turn while planning a tour) that the
  // cloud test browser can't time: its graphics are software, so every frame is slow there. This small readout in the
  // corner of the 3D map says, for the worst frame of the last few seconds, how long it took and what happened in it:
  // the page's own work (long tasks), ground pictures painted again, new paint buffers made (~32 MB each on a
  // computer), tiles that arrived, ground lookups that wait for the graphics card, 3D line rebuilds. A screen recording
  // with it on shows what to fix. Off unless asked for; nothing is sent anywhere.
  function lagCheck() {
    let want = false;
    // ?lagcheck=off takes it away again (it stays on once asked for: alex's computer showed it on 2026-12-02).
    try {
      if (/[?&]lagcheck=(off|0)\b/.test(location.search)) localStorage.removeItem("tfLagCheck");
      else { want = /[?&]lagcheck\b/.test(location.search) || localStorage.getItem("tfLagCheck") === "1"; if (want) localStorage.setItem("tfLagCheck", "1"); }
    } catch {}
    if (!want || !gl || gl.tfLagCheck) return;
    gl.tfLagCheck = true;
    const el = document.createElement("div");
    el.style.cssText = "position:absolute;left:8px;bottom:86px;z-index:5;background:rgba(0,0,0,.72);color:#fff;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;padding:5px 7px;border-radius:6px;pointer-events:none;white-space:pre";
    box.append(el);
    const c = { paints: 0, made: 0, tiles: 0, reads: 0, crisp: 0 };
    let tilesBy = {};
    // (The browser reports a long task after it is over, so they are kept a few seconds and matched to the worst frame
    // by time: counted as they came in, a frame's own work showed up under the frame after it.)
    const tasks = [];
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) tasks.push({ t0: e.startTime, t1: e.startTime + e.duration }); while (tasks.length > 200) tasks.shift(); }).observe({ type: "longtask" }); } catch {}
    const pageWork = (f) => Math.round(tasks.reduce((n, x) => n + Math.max(0, Math.min(x.t1, f.at) - Math.max(x.t0, f.at - f.gap)), 0));
    // Which script the page work was (Chrome's long animation frames: the file and function that ran longest), so a
    // recording names it (alex 2026-11-27: 0.2 s of page work in many turning frames, with nothing else to say what).
    // Chrome reports a long frame after it is drawn, so they are kept a few seconds and matched to the worst frame by time.
    const loaf = [];
    try {
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) for (const x of e.scripts || []) {
          const file = String(x.sourceURL || "").split("/").pop().split("?")[0];
          loaf.push({ t0: x.startTime, t1: x.startTime + x.duration, ms: Math.round(x.duration),
            what: (file ? file + (x.sourceCharPosition >= 0 ? ":" + x.sourceCharPosition : "") + " " : "") + (x.sourceFunctionName || x.invoker || x.invokerType || "") });
        }
        const old = performance.now() - 6000;
        while (loaf.length && loaf[0].t1 < old) loaf.shift();
      }).observe({ type: "long-animation-frame" });
    } catch {}
    const slowest = (f) => { let b = null; for (const x of loaf) if (x.t1 > f.at - f.gap && x.t0 < f.at && (!b || x.ms > b.ms)) b = x; return b; };
    // How long the graphics card took for each frame (WebGL timer queries, where the browser offers them), split into the
    // terrain's depth and position passes (drawn again every moving frame: names hidden behind ridges, the ground under
    // the mouse) and the rest of the frame. Shown only in this readout; with no timer queries the line says so.
    const gpu = { ok: false, frame: 0, depth: 0, worst: 0, worstDepth: 0, name: "", got: 0 };
    try {
      const g2 = gl.painter.context.gl;
      let ext = g2.getExtension("EXT_disjoint_timer_query_webgl2");
      const dbg = g2.getExtension("WEBGL_debug_renderer_info");
      gpu.name = dbg ? String(g2.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "").replace(/^ANGLE \(|\)$/g, "").slice(0, 60) : "";
      if (ext && typeof g2.beginQuery === "function") {
        gpu.ok = true;
        let open = [], cur = null, parts = null, n = 0;
        // A lost and restored drawing context (a phone's memory saver, a graphics card reset): the extension is asked
        // for again and old queries are dropped; while it's lost, no timing.
        gl.getCanvas().addEventListener("webglcontextrestored", () => { ext = g2.getExtension("EXT_disjoint_timer_query_webgl2"); open = []; cur = null; gpu.frame = gpu.depth = gpu.worst = gpu.worstDepth = 0; gpu.got = 0; });
        const begin = (kind) => {
          if (!ext || g2.isContextLost()) return;
          const q = g2.createQuery();
          if (!q) return;
          g2.beginQuery(ext.TIME_ELAPSED_EXT, q); cur = { q, kind }; parts.push(cur);
        };
        const end = () => { if (cur) { g2.endQuery(ext.TIME_ELAPSED_EXT); cur = null; } };
        const fns = gl.painter.drawFunctions;
        if (fns && !fns.tfTimed) {
          fns.tfTimed = true;
          for (const k of ["terrainDepth", "terrainCoords"]) {
            const f = fns[k];
            if (typeof f === "function") fns[k] = function () { if (!parts) return f.apply(this, arguments); end(); begin("depth"); try { return f.apply(this, arguments); } finally { end(); begin("rest"); } };
          }
        }
        const poll = () => {
          if (!ext || g2.isContextLost()) { open = []; return; }
          // Results come a frame or two later; read every few frames, and drop a "disjoint" frame (the card's clock reset).
          while (open.length && open[0].every((p) => g2.getQueryParameter(p.q, g2.QUERY_RESULT_AVAILABLE))) {
            const f = open.shift(), bad = g2.getParameter(ext.GPU_DISJOINT_EXT);
            let rest = 0, depth = 0;
            for (const p of f) { const ns = g2.getQueryParameter(p.q, g2.QUERY_RESULT); g2.deleteQuery(p.q); if (p.kind === "depth") depth += ns; else rest += ns; }
            if (bad) continue;
            const t = (rest + depth) / 1e6, now = performance.now();
            gpu.frame = t; gpu.depth = depth / 1e6;
            if (t >= gpu.worst || now - gpu.got > 4000) { gpu.worst = t; gpu.worstDepth = depth / 1e6; gpu.got = now; }
            gpu.last = now;
          }
          while (open.length > 12) for (const p of open.shift()) g2.deleteQuery(p.q);
        };
        const render = gl._render;   // wrapped last: anything above failing leaves MapLibre's own
        gl._render = function () {
          parts = []; begin("rest");
          try { return render.apply(this, arguments); } finally {
            end(); if (parts.length) open.push(parts); parts = null;
            if (++n % 4 === 0) try { poll(); } catch {}
          }
        };
      }
    } catch { gpu.ok = false; }
    gl.on("data", (e) => { if (e && e.dataType === "source" && e.tile) { c.tiles++; tilesBy[e.sourceId] = (tilesBy[e.sourceId] || 0) + 1; } });
    try {
      const g = gl.painter.context.gl, rp = g.readPixels;
      g.readPixels = function () { c.reads++; return rp.apply(this, arguments); };
    } catch {}
    const hook = () => {
      const pool = gl.painter && gl.painter.renderToTexture && gl.painter.renderToTexture.pool;
      if (!pool || pool.tfLag) return;
      pool.tfLag = true;
      const st = pool.stampObject, mk = pool._createObject;
      pool.stampObject = function () { c.paints++; return st.apply(this, arguments); };
      if (typeof mk === "function") pool._createObject = function () { c.made++; return mk.apply(this, arguments); };
    };
    // Timed between the screen's own frames, not between the map's drawings: the map draws nothing while it is still
    // or while the mouse is held without moving, and those waits read as the worst "frame" with nothing in it (alex's
    // recording 2026-12-10, MTB: 214 and 536 ms with no page work, no repaints, no tiles).
    let last = performance.now(), worst = null, shown = 0, builds = 0, frames = 0, since = performance.now(), drawn = 0;
    gl.on("render", () => { hook(); drawn++; });
    const tick = () => {
      if (!gl || !el.isConnected) return;
      requestAnimationFrame(tick);
      const now = performance.now(), gap = now - last;
      last = now; frames++;
      const nb = (crispLayer.took || []).length;   // (at most 20 kept: counts new ones)
      if (nb !== builds) { c.crisp++; builds = nb; }
      const top = Object.entries(tilesBy).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => k + " " + n).join(", ");
      const f = { gap: Math.round(gap), paints: c.paints, made: c.made, tiles: c.tiles, top, reads: c.reads, crisp: c.crisp, at: now };
      c.paints = c.made = c.tiles = c.reads = c.crisp = 0; tilesBy = {};
      if (gap > 2000) return;   // the tab was hidden
      if (!worst || f.gap >= worst.gap || now - worst.at > 4000) worst = f;
      if (now - shown < 250) return;
      shown = now;
      let pool = null; try { pool = gl.painter.renderToTexture.pool; } catch {}
      const per = 1000 / Math.max(1, now - since), fps = Math.round(frames * per), maps = Math.round(drawn * per); frames = 0; drawn = 0; since = now;
      const mb = pool ? Math.round(pool._objects.reduce((n, o) => n + ((o && o.fbo && o.fbo.width) || pool._tileSize) ** 2 * 8, 0) / 1048576) : 0;
      el.textContent = `lag check  ${fps} fps (map drawn ${maps})  moving: ${gl.isMoving() ? "yes" : "no"}\n` +
        `worst frame (last 4 s): ${worst.gap} ms\n` +
        `  page work ${pageWork(worst)} ms · ground repaints ${worst.paints} · new buffers ${worst.made}\n` +
        ((sl) => sl ? `  longest script ${sl.ms} ms: ${sl.what}\n` : "")(slowest(worst)) +
        `  tiles in ${worst.tiles}${worst.top ? " (" + worst.top + ")" : ""}\n` +
        `  ground lookups ${worst.reads} · line rebuilds ${worst.crisp}\n` +
        `paint buffers ${pool ? pool._objects.length + " (painting at " + pool._tileSize + " px) ≈ " + mb + " MB" : "-"} · pitch ${Math.round(gl.getPitch())}° · zoom ${gl.getZoom().toFixed(1)}\n` +
        (!gpu.ok ? "graphics card time: not offered by this browser\n" : !gpu.last || now - gpu.last > 3000 ? "graphics card time: waiting\n"
          : `graphics card: last frame ${gpu.frame.toFixed(1)} ms (depth + position passes ${gpu.depth.toFixed(1)}) · worst ${gpu.worst.toFixed(1)} ms (${gpu.worstDepth.toFixed(1)})\n`) +
        `screen ${gl.painter.width}×${gl.painter.height} px (×${(devicePixelRatio || 1).toFixed(2)}) · smoothing ${(gl.painter.context.gl.getContextAttributes() || {}).antialias ? "on" : "off"}${gpu.name ? " · " + gpu.name : ""}`;
    };
    requestAnimationFrame(tick);
  }
  // No waiting on the graphics card in the middle of a turn: MapLibre's "is the new buffer complete?" is not asked of
  // the card (see index.html above loadVectorLib, which does the same for every map on the page; here for this map
  // also when another page builds it).
  function noGpuWait() {
    try { const g = gl.painter.context.gl; g.checkFramebufferStatus = function () { return this.isContextLost() ? this.FRAMEBUFFER_UNSUPPORTED : this.FRAMEBUFFER_COMPLETE; }; } catch {}
  }
  let demFixed = false;
  function fixDemLeak() {
    if (demFixed || !gl.terrain) return;
    demFixed = true;
    try {
      const proto = Object.getPrototypeOf(gl.terrain), orig = proto.getTerrainData;
      if (typeof orig !== "function") return;
      proto.getTerrainData = function (tileID) {
        let t = null;
        try {
          t = this.tileManager.getSourceTile(tileID, true);
          if (t && t.dem && t.demTexture && t.needsTerrainPrepare) {
            const gl2 = this.painter.context.gl;
            if (t.tfDemSent === t.dem && !edgesOnly(t)) t.tfDemSent = null;
            if (t.tfDemSent !== t.dem) t.demTexture.update(t.dem.getPixels(), { premultiply: false });
            t.demTexture.bind(gl2.NEAREST, gl2.CLAMP_TO_EDGE);
            t.needsTerrainPrepare = false;
          }
        } catch {}
        const out = orig.apply(this, arguments);
        // The same height tile as above (looked up once: each lookup makes new objects, every piece of ground, every frame).
        try { if (t && t.dem && t.demTexture && !t.needsTerrainPrepare) t.tfDemSent = t.dem; } catch {}
        if (!texFixed && this._emptyDemTexture) closeUploaded(Object.getPrototypeOf(this._emptyDemTexture));
        return out;
      };
    } catch {}
  }
  // Picture layers drawn again leak in MapLibre 5.24.1 too: when a raster source's address changes (setTiles: Snow
  // and rain forecast each time new forecast points come in, the radar's frames, the avalanche day) every tile in view
  // loads again and gets a new picture on the graphics card, and its old one is dropped without being freed. With
  // Snow and rain forecast on, the graphics memory climbed every move (76 -> 240 MB in 18 moves and still rising,
  // phone test at Whistler) and the iPhone app ran out of memory (alex, 2026-10-30). Now the old picture goes back
  // to MapLibre's own pool as the new one takes its place (reused for the next tile; past 50 spare ones it's freed),
  // also when two loads of the same tile overlap (forecast points coming in faster than the tiles are drawn).
  // MapLibre internals: any surprise just skips it.
  let reloadFixed = false;
  function fixReloadLeak() {
    const src = gl.getSource("sat");
    if (reloadFixed || !src) return;
    reloadFixed = true;
    try {
      const proto = Object.getPrototypeOf(src), orig = proto.loadTile;
      if (typeof orig !== "function" || orig.tfFixed) return;
      proto.loadTile = function (tile) {
        if (tile && !Object.prototype.hasOwnProperty.call(tile, "tfTexture")) {
          const painter = this.map.painter;
          tile.tfTexture = tile.texture;
          // MapLibre sets it twice per load: first to a spare picture from its pool or null, then (if null) to a new
          // one, so the old picture is kept through the null and handed back when the new one is in.
          Object.defineProperty(tile, "texture", { configurable: true, enumerable: true, get() { return this.tfTexture; }, set(t) {
            const old = this.tfTexture || this.tfOld;
            this.tfTexture = t;
            this.tfOld = t ? null : old;
            if (old && t && old !== t) try { painter.saveTileTexture(old); } catch {}
          } });
        }
        return orig.apply(this, arguments);
      };
      proto.loadTile.tfFixed = true;
    } catch {}
  }
  // MapLibre's picture-on-the-graphics-card class isn't exported: found from the terrain's own empty one.
  let texFixed = false;
  function closeUploaded(proto) {
    texFixed = true;
    try {
      const up = proto.update;
      if (typeof up !== "function") return;
      proto.update = function (image) {
        const out = up.apply(this, arguments);
        if (uploadOnce.has(image)) { uploadOnce.delete(image); waiting.delete(image); try { image.close(); } catch {} }
        return out;
      };
    } catch {}
  }

  // ---------- pins on the 3D map ----------
  // MapLibre fades a pin hidden behind a ridge by reading the ground's depth back from the graphics card, one or two
  // read-backs per pin, every 100 ms while the map moves. Each one makes the phone wait for the graphics card to finish
  // drawing. Skiing at Blackcomb has ~140 pins (slackcountry names and gates, resorts, webcams, parking...): ~37,000
  // read-backs in four finger drags, and the map lagged then ran out of memory (alex, 2026-10-25). All our pins stay
  // fully shown behind ridges anyway (opacityWhenCovered 1), so those skip the check. MapLibre internals (pinned
  // 5.24.1): any surprise keeps its own check.
  //
  // Pins past the end of the 3D ground float in the sky: MapLibre stops drawing the ground a bit short of the true
  // horizon (85%), and a far pin is lifted by its own height, so webcams, huts and lifts 50+ km away hung above the
  // mountains (alex, Skiing 3D looking east over Chilliwack, 2026-10-29). A pin whose spot on flat ground is beyond
  // the drawn ground, or in the last misty strip just before it, is hidden (and can't be tapped). Pins on slopes you
  // can see stay as they are. Cheap: one flat projection per pin, no read-back.
  function pinInSky(mk) {
    try {
      const tr = mk._map && mk._map.transform;
      if (!tr || !(mk._map.getPitch() > 45) || !maplibregl.Point) return false;
      const p = tr.locationToScreenPoint(mk._lngLat), mist = Math.max(8, tr.height * 0.04);
      return isFinite(p.y) && !tr.isPointOnMapSurface(new maplibregl.Point(p.x, p.y - mist));
    } catch { return false; }
  }
  function quickPins() {
    const M = maplibregl.Marker && maplibregl.Marker.prototype, check = M && M._updateOpacity;
    if (!check || check.quick) return;
    M._updateOpacity = function (force) {
      const el = this._element, sky = !!el && pinInSky(this);
      if (el && (el.style.visibility === "hidden") !== sky) el.style.visibility = sky ? "hidden" : "";
      if (sky) return;
      if (this._opacityWhenCovered !== this._opacity || !this._element) return check.call(this, force);
      if (this._element.style.opacity !== this._opacity) this._element.style.opacity = this._opacity;
    };
    M._updateOpacity.quick = true;
    // Pins far off the screen are not placed again on every frame of a move (testers 2026-11-05: "the app is slow",
    // Skiing). MapLibre moves every pin on every frame, each one asking the mountain heights where it stands, and
    // Skiing at Whistler has ~400 of them (webcams, road cams, slackcountry, heli/cat, parking, huts) with ~15 on the
    // screen: a phone-size test at 4x slower CPU drew 1 frame a second while the 3D map moved. A pin out of view
    // (with half a screen of margin) is hidden and skipped; it comes back as soon as a move brings it near.
    const add = M.addTo;
    if (add && !add.culled) {
      M.addTo = function (m) {
        // Its own name for screen readers ("Whistler Blackcomb: 2 webcams"), not MapLibre's "Map marker" on every pin.
        if (this._element && this._element.title && !this._element.hasAttribute("aria-label")) this._element.setAttribute("aria-label", this._element.title);
        if (this._element) this._element.tfMk = this;   // (unclutter: a count pin stands at a member's own spot)
        if (!this._tfCull && typeof this._update === "function") {
          this._tfCull = true;
          const place = this._update;
          this._update = (e) => {
            const el = this._element;
            if (this._map && el && this._lngLat && !nearView(this._map, this._lngLat)) {
              if (!this._tfOff) { this._tfOff = true; el.classList.add("tf-off"); }
              return;
            }
            if (this._tfOff) { this._tfOff = false; if (el) el.classList.remove("tf-off"); }
            // A copied flat pin inside a count pin (pins3d, unclutter): hidden, so not placed on every frame either
            // (unclutter works out where it is by itself, and places it again the moment it shows).
            if (el && el.tfLazy) return;
            return place(e);
          };
        }
        return add.call(this, m);
      };
      M.addTo.culled = true;
    }
  }
  // The part of the map near the screen, worked out once per camera position (not once per pin).
  let viewKey = "", viewBox = null;
  function nearView(m, p) {
    const tr = m.transform, c = tr.center;
    const key = `${c.lng},${c.lat},${tr.zoom},${tr.pitch},${tr.bearing},${tr.width},${tr.height}`;
    if (key !== viewKey) {
      viewKey = key;
      try {
        const b = m.getBounds(), dx = (b.getEast() - b.getWest()) * 0.5, dy = (b.getNorth() - b.getSouth()) * 0.5;
        viewBox = [b.getWest() - dx, b.getSouth() - dy, b.getEast() + dx, b.getNorth() + dy];
      } catch { viewBox = null; }
    }
    if (!viewBox) return true;
    const lng = p.lng, lat = p.lat;
    return lat >= viewBox[1] && lat <= viewBox[3] && lng >= viewBox[0] && lng <= viewBox[2];
  }
  // How high the ground is under a point: MapLibre 5.24 works out every tile on the screen again (coveringTiles) each
  // time it is asked, to pick which detail of heights to read. Each pin and each trail name asks on every frame, so
  // that pick is kept while the camera stays put (and for at most a quarter second, as height tiles come in).
  let elevFixed = false;
  function fastElevation() {
    if (elevFixed || !gl.terrain) return;
    elevFixed = true;
    try {
      const P = Object.getPrototypeOf(gl.terrain), ask = P.getElevationForLngLat, atZoom = P.getElevationForLngLatZoom;
      if (typeof ask !== "function" || typeof atZoom !== "function") return;
      let key = "", z = null, at = 0;
      P.getElevationForLngLat = function (lnglat, tr) {
        const c = tr && tr.center;
        if (!c) return ask.call(this, lnglat, tr);
        const k = `${c.lng},${c.lat},${tr.zoom},${tr.pitch},${tr.bearing},${tr.width},${tr.height}`, now = performance.now();
        if (k === key && z != null && now - at < 250) return atZoom.call(this, lnglat, z);
        let seen = null;
        this.getElevationForLngLatZoom = function (a, zz) { seen = zz; return atZoom.call(this, a, zz); };
        try { const v = ask.call(this, lnglat, tr); key = k; z = seen; at = now; return v; }
        finally { delete this.getElevationForLngLatZoom; }
      };
    } catch {}
  }

  // ---------- the flat map rests under the 3D map ----------
  // The flat map stays underneath, hidden, and follows every 3D move so its trail lines can be copied and tapped.
  // It used to keep drawing too: each of its line layers is a canvas ~3x the screen (36 MB on an iPhone; 4 of them
  // in Skiing at Blackcomb, ~145 MB) repainted after every 3D move, and its map pictures kept downloading under
  // the 3D photos (~110 per five moves). Measured 2026-10-26 in a phone test. While 3D is on screen, line canvases
  // shrink to 1 px and skip their repaint, and map pictures don't load; trail lines, taps and copying to 3D don't
  // use either. Back on the flat map everything draws again where it is. Leaflet internals (1.9.4): any surprise
  // just draws as before.
  // The phone apps' native map (native-map.js) covers the flat map the same way, and rests its line canvases through
  // window.tfRestFlat(on, pics): in Skiing 4 screen-size line canvases kept repainting under native 3D (page test,
  // 2026-11-27). Its map pictures rest only while the native map moves (pics), and load once it's still, so the flat map
  // shows at once after the native map's own Back (its screen fades out as the page learns it closed). While the lines
  // rest, their new spot isn't worked out either at each move (all of them, again, at each zoom): waking works it out
  // first, then draws them (as Leaflet does on a view reset).
  let restFlat = false, restPics = false, restWeb = false, restNative = false, restNativePics = false;
  function rest2d(on) { restWeb = !!on; restNow(); }
  // hold: the phone's own map is opening over this one and takes its place in a moment: lines added meanwhile are painted
  // together (Skiing's runs at most every HOLD_MS, the other lines once after LATE_MS), instead of screen after screen for a picture nobody keeps (alex's iPhone in Low Power
  // Mode, 2027-01-01: 8 to 10 s to a full map). What is painted stays; a move of the map, or a touch, paints at once.
  const HOLD_MS = 1500, LATE_MS = 2000;
  let hold = false, holdFrom = 0;
  const held = new Map();   // line canvas -> its timer
  const unhold = () => { hold = false; for (const [c, t] of [...held]) { clearTimeout(t); held.delete(c); if (c._map && c._redrawBounds && !restFlat) c._requestRedraw({}); } };
  (() => {
    const P = L.Canvas && L.Canvas.prototype, ask = P && P._requestRedraw;
    if (typeof ask !== "function" || !P._extendRedrawBounds) return;
    P._requestRedraw = function (layer) {
      if (!hold || restFlat || !this._map) return ask.call(this, layer);
      this._extendRedrawBounds(layer);
      if (held.has(this)) return;
      const runs = (this.options && this.options.pane) === "ski";
      const wait = Math.max(0, (runs ? 0 : holdFrom + LATE_MS) - performance.now(), (this._heldAt || 0) + HOLD_MS - performance.now());
      held.set(this, setTimeout(() => {
        held.delete(this);
        if (!this._map || restFlat || !this._redrawBounds) return;
        this._heldAt = performance.now();
        this._redraw();
      }, wait));
    };
    addEventListener("pointerdown", () => { if (hold) unhold(); }, { capture: true, passive: true });
  })();
  window.tfRestFlat = (on, pics, wait) => { restNative = !!on; restNativePics = !!on && !!pics; restNow(); if (on || !wait) unhold(); else if (!hold) { hold = true; holdFrom = performance.now(); } };
  function restNow() {
    const lines = restWeb || restNative, pics = restWeb || restNativePics, wakeLines = restFlat && !lines, wakePics = restPics && !pics;
    try { if (lines && !restFlat) map.eachLayer((l) => { if (l instanceof L.Canvas && l._container) { l._container.width = l._container.height = 1; } }); } catch {}
    restFlat = lines; restPics = pics;
    if (!wakeLines && !wakePics) return;
    try {
      map.eachLayer((l) => {
        if (l instanceof L.Canvas) { if (wakeLines) { if (l._reset) { l._postponeUpdatePaths = true; l._reset(); } else l._update(); } }
        else if (!wakePics) return;
        else if (l instanceof L.GridLayer && l._resetView) l._resetView();
        else if (l._glMap && l._update) l._update();   // the vector flat map (maplibre-gl-leaflet)
      });
    } catch {}
  }
  (() => {
    // A line layer that first appears while 3D is on sets itself up once (its lines need the area it covers).
    // resting: whether it rests now (line canvases, or map pictures: under the web 3D map, and while the native map moves).
    const pause = (P, name, also, resting = () => restFlat) => {
      const f = P && P[name];
      if (typeof f !== "function" || f.rests) return;
      P[name] = function () {
        if (resting() && (this._bounds || !(this instanceof L.Renderer))) { if (also) also.call(this); return; }
        const r = f.apply(this, arguments);
        if (resting() && also) also.call(this);
        return r;
      };
      P[name].rests = true;
    };
    pause(L.Canvas && L.Canvas.prototype, "_update", function () { if (this._container && this._container.width > 1) this._container.width = this._container.height = 1; });
    pause(L.Canvas && L.Canvas.prototype, "_redraw", function () { this._redrawRequest = null; this._redrawBounds = null; });
    pause(L.Canvas && L.Canvas.prototype, "_reset");
    pause(L.Canvas && L.Canvas.prototype, "_onZoomEnd");
    pause(L.GridLayer && L.GridLayer.prototype, "_update", null, () => restPics);
    // The vector flat map (maplibre-gl-leaflet: ADV topo, Moto's roads, Fishing's depths) loads its library later: paused
    // as soon as it's there, before its first layer is made (each layer keeps its own copy of _update for moves, made
    // with it: the first one kept following every move, page test 2026-11-27), and its zoom follow (_pinchZoom, at every
    // zoom step) with it. Waking (_update) puts it where the flat map is.
    const vec = () => { const P = L.MaplibreGL && L.MaplibreGL.prototype; pause(P, "_update", null, () => restPics); pause(P, "_pinchZoom", null, () => restPics); };
    try {
      if (L.MaplibreGL) vec();
      else { let v; Object.defineProperty(L, "MaplibreGL", { configurable: true, enumerable: true, get: () => v, set: (x) => { v = x; vec(); } }); }
    } catch {}
    addEventListener("load", vec);
    map.on("layeradd", (e) => { if (e.layer && e.layer._glMap !== undefined) vec(); });
  })();

  // ---------- the 3D map ----------
  // Turning and tilting go around the ground under the mouse (alex 2026-11-10, desktop recording: "when you rotate,
  // make it rotate around where your mouse point"), and on a phone around the ground between the two fingers.
  // MapLibre turned and tilted around the middle of the screen: with the mouse always, and with two fingers too once
  // the mountains are on (with terrain it drops the fingers' point as soon as they slide). Now the spot of ground
  // picked when the turn or tilt starts stays put on the screen: under the mouse where the button went down, under the
  // fingers while they twist (it follows them, so a twist can also slide and pinch, like a photo between the fingers),
  // and where the fingers started on a two-finger tilt. In the sky or near the horizon it keeps the middle as before:
  // turning around a spot 50 km away would swing the whole view across the valley.
  function pivotOnPointer() {
    const hm = gl.handlers, M = maplibregl.MercatorCoordinate;
    if (!hm || typeof hm._handleMapControls !== "function" || !M) return;
    const cc = gl.getCanvasContainer();
    let piv = null, down = null, mid = null, fingers = 0;
    const at = (x, y) => { const r = cc.getBoundingClientRect(); return new maplibregl.Point(x - r.left, y - r.top); };
    const touches = (e) => {
      fingers = e.touches.length;
      if (fingers === 2) mid = at((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
      if (fingers < 2) piv = null;
    };
    ["touchstart", "touchmove", "touchend", "touchcancel"].forEach((t) => box.addEventListener(t, touches, { capture: true, passive: true }));
    box.addEventListener("mousedown", (e) => { down = at(e.clientX, e.clientY); piv = null; }, true);
    addEventListener("mouseup", () => { piv = null; }, true);
    const live = (n) => { const h = hm._handlersById && hm._handlersById[n]; return !!(h && h.isActive && h.isActive()); };
    // The spot of ground under screen point p, with its height (MapLibre's own read of the ground under a point).
    function ground(p, tr) {
      if (p.x < 0 || p.y < 0 || p.x > tr.width || p.y > tr.height) return null;
      let g = null;
      try { g = gl.terrain ? gl.terrain.pointCoordinate(p) : tr.screenPointToMercatorCoordinate(p); } catch { return null; }
      if (!g || !isFinite(g.x) || !isFinite(g.y)) return null;
      const c = M.fromLngLat(tr.center), view = tr.height / tr.worldSize;   // screen height in world units, seen from above
      if (Math.hypot(g.x - c.x, g.y - c.y) > 3 * view) return null;        // near the horizon
      return { x: g.x, y: g.y, h: gl.terrain ? g.z || 0 : 0, view };       // h: metres, as the mountains are drawn
    }
    // Moves the view so the picked ground is at screen point p again (after MapLibre turned or tilted it).
    function place(tr, p) {
      // (MapLibre measures this height from the height of the middle of the view, in metres.)
      const a = tr.screenPointToMercatorCoordinateAtZ(p, piv.g.h - (tr.elevation || 0));
      if (!a || !isFinite(a.x) || !isFinite(a.y) || Math.hypot(a.x - piv.g.x, a.y - piv.g.y) > 4 * piv.g.view) return;
      const c = M.fromLngLat(tr.center);
      tr.setCenter(new M(c.x + piv.g.x - a.x, c.y + piv.g.y - a.y).toLngLat());
    }
    // Tilting swings the camera around the middle of the view at the same distance, so the spot in the middle keeps its
    // size (alex 2026-11-11, third recording: "it still does it the tilt thing"; asked, alex picked the middle spot staying
    // the same). History: MapLibre already swings around the middle, but #710 swung around the spot under the mouse,
    // often far up the screen (big swings), and #720 then held the camera's height instead, so tilting down dived in
    // close over the ground below (Parkhurst in the recording) and tilting up flew back out: a zoom both ways. Turning
    // still goes around the spot under the mouse or fingers. The camera never tilts down into the ground: once it's less
    // than FLOOR metres over the ground below it, tilting further up stops there.
    const FLOOR = 150;
    function aboveGround(tr) {
      if (!gl.terrain) return Infinity;
      const ll = tr.getCameraLngLat(), g = gl.terrain.getElevationForLngLatZoom(ll, tr.tileZoom);
      return tr.getCameraAltitude() - (isFinite(g) ? g : 0);
    }
    // A frame of a mouse drag is a tilt when it moves the view more up-down than around (MapLibre: ~0.5° of tilt and
    // ~0.8° of turn per pixel).
    const tiltFrame = (d) => !!d && !!d.pitchDelta && Math.abs(d.pitchDelta) * 1.6 >= Math.abs(d.bearingDelta || 0);
    const orig = hm._handleMapControls;
    hm._handleMapControls = function (args) {
      const mouse = live("mouseRotate") || live("mousePitch"), tilt = live("touchPitch"), twist = live("touchRotate");
      const d = args.deltasForHelper, tilting = (tilt || mouse) && tiltFrame(d);
      // The middle's height stays put while tilting (else each frame re-reads the ground there and the camera bobs).
      if (tilting && gl.terrain) { this._terrainMovement = true; gl._elevationFreeze = true; }
      // A tilt goes around the middle; the spot picked for turning is kept (it moves on the screen with the tilt, see
      // below). Picking it again after every tilt frame (#726) read the ground under the mouse back from the graphics
      // card each time: MapLibre redraws its whole depth and position pictures of the mountains and waits for the
      // card to hand one pixel back, which stalled every other frame of a turn (alex 2026-11-11: "it lag when i
      // rotate", ~15 frames a second with pauses). Now it is read once per drag.
      if (!tilting && piv === null && !tilt && (mouse || twist) && typeof args.tr.screenPointToMercatorCoordinateAtZ === "function") {
        // The ground under the point as it was drawn before this move (the fingers' point has already slid by panDelta).
        const p = mouse ? down : fingers === 2 && mid ? (args.panDelta ? mid.sub(args.panDelta) : mid) : null;
        const g = p && ground(p, args.tr);
        piv = g ? { g, p, follow: twist && !tilt } : false;   // false: this gesture keeps the middle
        if (g && gl.terrain) { this._terrainMovement = true; gl._elevationFreeze = true; }
      }
      // Scrolling zooms toward the middle of the view when the spot under the mouse is far off (alex 2026-11-11, desktop
      // recording, mouse wheel / trackpad: "it still does it"). Zooming in toward the mouse moves the camera toward the
      // ground under it; tilted up, with the mouse up near the horizon, that ground is 50-300 km away, so each scroll
      // flew the camera tens of kilometres sideways and down, landing it close over the snow in one or two frames. Now a
      // far spot (more than twice as far from the camera as the middle of the view) zooms straight ahead instead.
      if (live("scrollZoom") && args.deltasForHelper && args.deltasForHelper.zoomDelta && args.preZoomAroundLoc) {
        try {
          const tr = args.tr, cam = M.fromLngLat(tr.getCameraLngLat()), c = M.fromLngLat(tr.center), a = M.fromLngLat(args.preZoomAroundLoc);
          if (Math.hypot(a.x - cam.x, a.y - cam.y) > 2 * Math.max(Math.hypot(c.x - cam.x, c.y - cam.y), 1e-9)) {
            args.deltasForHelper.around = tr.centerPoint;
            args.preZoomAroundLoc = tr.center;
          }
        } catch {}
      }
      const before = tilting && d.pitchDelta > 0 ? args.tr.pitch : null;
      const r = orig.apply(this, arguments);
      // Tilting up lowers the camera: not into the ground below it.
      if (before !== null) { try { if (aboveGround(args.tr) < FLOOR) args.tr.setPitch(Math.max(before, args.tr.pitch - d.pitchDelta)); } catch {} }
      if (piv && !tilting) { try { place(args.tr, piv.follow ? mid : piv.p); } catch {} }
      // After a tilt frame the turning spot sits somewhere else on the screen: turning goes on around it from there.
      else if (piv && tilting) { try { const q = args.tr.locationToScreenPoint(new M(piv.g.x, piv.g.y).toLngLat(), gl.terrain || undefined); if (q && isFinite(q.x) && isFinite(q.y)) piv.p = q; } catch {} }
      return r;
    };
  }

  function build() {
    quickPins();
    box = document.createElement("div");
    box.id = "map3d";
    map.getContainer().append(box);   // inside the Leaflet map, under its controls (map key, clear button)
    // Gestures here belong to the 3D map, not to the Leaflet map underneath.
    L.DomEvent.disableClickPropagation(box);
    L.DomEvent.disableScrollPropagation(box);
    ["pointerdown", "touchstart", "contextmenu", "keydown"].forEach((t) => box.addEventListener(t, (e) => e.stopPropagation()));

    freeAllPictures();
    addDemProtocol();
    addWinterProtocol();
    addWinterPhotoProtocol();
    addWideProtocol();
    addSatProtocol();
    addWinterHdProtocol();
    addWinterSharpProtocol();
    addSummerProtocol();
    // Photo tiles downloaded at once: 16 by default. Ours come from several sites over HTTP/2 and each is small, so
    // 32 at once fills the ground after a move about twice as fast (phone test, 2026-10-27).
    // Computers 64 (2026-11-03): the close-ups (winterhd) keep their place in this queue while a worker draws them,
    // and over the Sea to Sky the sharpened photos waited behind them ("way longer to load").
    try { maplibregl.setMaxParallelImageRequests(PHONE ? 32 : 64); } catch {}
    const c = map.getCenter();
    // Tilted at most 84°: past 84.3° MapLibre gives up finding the ground in the middle of the view when a move ends, puts
    // that middle 10 km out in the air at the camera's height, and then the next picture drops it (and the camera with it)
    // onto the ground there: tilted to the horizon, the camera fell ~5 km a moment after letting go (headless test,
    // 2026-11-10). One degree less looks the same.
    gl = new maplibregl.Map({
      container: box, antialias: !PHONE, pixelRatio: PHONE ? Math.min(devicePixelRatio || 1, 2) : undefined,
      maxTileCacheSize: PHONE ? 12 : null,   // tiles kept per source after they leave the view (24 before 2026-10-26)
      center: [c.lng, c.lat], zoom: map.getZoom() - 1, pitch: 0, bearing: bearing2d(), maxPitch: 84,
      attributionControl: { compact: true },
      style: {
        version: 8,
        glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
        sources: {
          // Winter: last winter's real satellite photos, built once by scripts/winter-photos (Sentinel-2,
          // Feb-Mar 2026, clouds removed). Live: the sharp photos with today's snow drawn in (tfwinter).
          // tileSize 128 like the other photos: one zoom deeper, so the 10 m photos are at full detail up close
          // instead of the half-size zoom 12-13 ones (blurry and stretched on the slopes, alex 2026-10-19).
          // Phones: 256 px, half as many tiles a view (~55 instead of ~105 at Whistler) and they arrive about twice as
          // fast; the same zoom-14 photo right up close, so it looks the same (side-by-side phone test, 2026-10-27).
          winter: quad({ type: "raster", tileSize: PHONE ? 256 : PHOTO_TILE, minzoom: 6, maxzoom: 14, bounds: WINTER_BOUNDS, tiles: ["tfwinterphoto://{z}/{x}/{y}"],
            attribution: "Winter: Copernicus Sentinel-2 data 2026 (ESA), via <a href=\"https://registry.opendata.aws/sentinel-2-l2a-cogs/\">AWS Open Data</a>" }),
          // Under Winter: the same photos, zoom 9 at most (a tile is ~50 km across, ~20 tiles a whole 3D view). After a
          // move or zooming out, a spot whose Winter photo is still on its way showed plain grey or blank patches for
          // 1-3 s (alex's recording, 2026-10-29); these few big tiles are there long before, so it's a blurry winter
          // photo for that moment instead, sharpening when Winter's tile comes.
          winterlo: { type: "raster", tileSize: 256, minzoom: 6, maxzoom: 9, bounds: WINTER_BOUNDS, tiles: ["tfwinterphoto://{z}/{x}/{y}"] },
          // Under both: last winter's far-view photos of all of Canada (WIDE above), so zoomed out it's winter everywhere.
          winwide: { type: "raster", tileSize: 256, minzoom: 3, maxzoom: 10, bounds: WIDE_BOUNDS, tiles: ["tfwinterwide://{z}/{x}/{y}"],
            attribution: "Winter: Copernicus Sentinel-2 data 2025-2026 (ESA)" },
          // Sea to Sky + Revelstoke to Golden, from zoom 15: the AI-sharpened Winter photos (SHARP above), over Winter and under the close-ups.
          // Same tile size as the close-ups, so on a computer they come in from the same zoom (~14) and show as soon as
          // they're downloaded, while the close-ups are still being drawn (alex 2026-11-03: "way longer to load").
          winsharp: quad({ type: "raster", tileSize: PHONE ? 256 : 128, minzoom: 15, maxzoom: 15, bounds: SHARP_BOUNDS, tiles: ["tfwintersharp://{z}/{x}/{y}"] }),
          // Close up, over the Winter photos: the same photos with finer detail (tfwinterhd above).
          winterhd: quad({ type: "raster", tileSize: PHONE ? 256 : 128, minzoom: 15, maxzoom: 16, bounds: WINTER_BOUNDS, tiles: ["tfwinterhd://{z}/{x}/{y}"] }),
          live: quad({ type: "raster", tileSize: PHOTO_TILE, maxzoom: 19, tiles: ["tfwinter://live/{z}/{x}/{y}"],
            attribution: "Latest: contains modified Copernicus Sentinel data (ESA), via <a href=\"https://registry.opendata.aws/sentinel-2-l2a-cogs/\">AWS Open Data</a>; <a href=\"https://earthdata.nasa.gov/gibs\">NASA GIBS</a> HLS (Landsat, Sentinel-2), VIIRS snow" }),
          // Under the Winter photos instead of the summer ones: today's snow wherever last winter's photos don't reach.
          fill: quad({ type: "raster", tileSize: PHOTO_TILE, maxzoom: 19, tiles: ["tfwinter://fill/{z}/{x}/{y}"],
            attribution: "Snow cover: <a href=\"https://earthdata.nasa.gov/gibs\">NASA GIBS</a> VIIRS (NOAA-20)" }),
          shade: { type: "raster-dem", encoding: "terrarium", tileSize: 512, maxzoom: 14, tiles: ["tfdem://{z}/{x}/{y}"] },
          // Under the Summer photos, like winterlo under Winter: the same photos at zoom 11 at most, so a spot whose sharp
          // photo is still coming is a softer photo, not a hole to the sky (MTB, Hunting, Fishing, Moto; alex's
          // recordings, 2026-10-29). Zoom 9 until 2026-11-17: zooming out and tilting showed big blurry squares for a
          // few seconds around the sharp middle (alex's recording at Cumberland); zoom 11 is still only a few tiles.
          satlo: { type: "raster", tileSize: 256, maxzoom: 11, tiles: ["tfsat://{z}/{x}/{y}"] },
          sat: quad({ type: "raster", tileSize: PHOTO_TILE, maxzoom: 19, tiles: ["tfsat://{z}/{x}/{y}"],
            attribution: "Imagery © Esri, Maxar, Earthstar Geographics" }),
          // Over the Summer photo: the late-summer mountains (SUMMER above), see-through below the trees.
          sumhi: quad({ type: "raster", tileSize: PHONE ? 256 : 128, minzoom: 11, maxzoom: 15, bounds: SUMMER_BOUNDS, tiles: ["tfsummer://{z}/{x}/{y}"],
            attribution: "Mountains: Copernicus Sentinel-2 data 2025 (ESA)" }),
          // Topo (alex 2026-11-17: "can we have the topo map in 3d too?"): the flat map's Topo style (OpenTopoMap) laid
          // over the real mountains. Only fetched while Topo is picked (a hidden layer loads nothing). 256 px tiles: the
          // map's words are drawn into the pictures, so smaller tiles would make them too small to read.
          // From zoom 13 only: OpenTopoMap's zoom 10-12 pictures are orange shading and thick yellow roads, blurry and
          // blocky in the distance (alex 2026-11-17, circled). Farther away the ground is drawn from the same OpenFreeMap
          // data as the offline map (woods, open ground, rock, ice, water) with the hills shaded: sharp at any distance.
          // Map (alex 2026-11-17: "can we have all those mode in 3d?"): the flat map's Map style, OpenStreetMap's own map.
          osm: { type: "raster", tileSize: 256, maxzoom: 19, tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            attribution: "Map: &copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a> contributors" },
          topo: { type: "raster", tileSize: 256, minzoom: 13, maxzoom: 17, tiles: ["a", "b", "c"].map((s) => `https://${s}.tile.opentopomap.org/{z}/{x}/{y}.png`),
            attribution: "Topo: &copy; <a href=\"https://opentopomap.org\">OpenTopoMap</a> (CC-BY-SA), SRTM, &copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a> contributors" },
          // Sharp place, peak and lake names from OpenFreeMap (free, no key), instead of blurry label pictures.
          names: { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: "<a href=\"https://openfreemap.org\">OpenFreeMap</a>" },
          // Heights down to zoom 16 (2 m lidar where Mapterhorn has it): real gullies and rock bands up close, not
          // smoothed 10 m slopes. Only a few MB more on phones (measured), so phones get them too.
          dem: { type: "raster-dem", encoding: "terrarium", tileSize: 512, maxzoom: 16, tiles: ["tfdem://{z}/{x}/{y}"],
            attribution: "Terrain: <a href=\"https://mapterhorn.com/attribution\">© Mapterhorn</a>, <a href=\"https://registry.opendata.aws/terrain-tiles/\">Mapzen Terrain Tiles</a>" },
          fills: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          lines: { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Trails © <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a> contributors" },
          dots: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          pindots: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          hits: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
          trailNames: { type: "geojson", data: { type: "FeatureCollection", features: [] } },
        },
        layers: [
          // No signal: the ground from the saved map (offline.js saves OpenFreeMap's tiles) under the trails, as
          // woods, open ground, rock, ice and water with the hills shaded, where the photos can't come (offGround).
          // Winter: plain snow-grey ground under the photos, so a spot whose photo is still on its way looks like
          // snow, not a hole to the blue sky (alex, 2026-10-27).
          { id: "ground", type: "background", layout: { visibility: "none" }, paint: { "background-color": "#cdd5dc" } },
          { id: "off-bg", type: "background", layout: { visibility: "none" }, paint: { "background-color": "#dfe5d2" } },
          { id: "off-land", type: "fill", source: "names", "source-layer": "landcover", layout: { visibility: "none" },
            paint: { "fill-color": ["match", ["get", "class"], "wood", "#a7c496", "grass", "#d4e3b5", "rock", "#d3cfc6", "ice", "#f3f7fa", "sand", "#ece2c3", "wetland", "#c2dacb", "farmland", "#e3e6c3", "#d6e0c4"] } },
          { id: "off-water", type: "fill", source: "names", "source-layer": "water", layout: { visibility: "none" }, paint: { "fill-color": "#98c0e4" } },
          // Topo's far ground: the hills shaded under the land above (under Topo's own pictures nearer, which shade themselves).
          { id: "topo-shade", type: "hillshade", source: "shade", layout: { visibility: "none" },
            paint: { "hillshade-exaggeration": 0.45, "hillshade-shadow-color": "#5b5a45", "hillshade-highlight-color": "#ffffff", "hillshade-accent-color": "#6d6a52" } },
          { id: "satlo", type: "raster", source: "satlo", paint: { "raster-fade-duration": 0, "raster-contrast": 0.08, "raster-saturation": 0.12, "raster-brightness-min": 0.02 } },
          { id: "sat", type: "raster", source: "sat", paint: { "raster-contrast": 0.08, "raster-saturation": 0.12, "raster-brightness-min": 0.02 } },
          { id: "sumhi", type: "raster", source: "sumhi", paint: { "raster-fade-duration": 0 } },
          // Toned down like the flat map's Map style (index.html .base-calm).
          { id: "osm", type: "raster", source: "osm", layout: { visibility: "none" }, paint: { "raster-fade-duration": 0, "raster-saturation": -0.38, "raster-brightness-min": 0.05, "raster-contrast": -0.1 } },
          { id: "topo", type: "raster", source: "topo", layout: { visibility: "none" }, paint: { "raster-fade-duration": 0 } },
          // Every road, track and path from the basemap (OpenStreetMap via OpenFreeMap), under the trail lines.
          { id: "fill", type: "raster", source: "fill", layout: { visibility: "none" } },
          { id: "winwide", type: "raster", source: "winwide", maxzoom: WIDE_TOP + 1, layout: { visibility: "none" }, paint: { "raster-fade-duration": 0 } },
          { id: "winterlo", type: "raster", source: "winterlo", layout: { visibility: "none" }, paint: { "raster-fade-duration": 0 } },
          { id: "winter", type: "raster", source: "winter", layout: { visibility: "none" } },
          { id: "winsharp", type: "raster", source: "winsharp", layout: { visibility: "none" }, paint: { "raster-fade-duration": 0 } },
          { id: "winterhd", type: "raster", source: "winterhd", layout: { visibility: "none" }, paint: { "raster-fade-duration": 200 } },
          // Live is the satellite's own true-colour picture, which turns all snow pure white (it is made for land, so
          // anything brighter than bare ground is clipped): on a sunny November photo the alpine was one flat glare and
          // the slopes, names and lines were hard to read (alex 2026-11-19, "It is too white"). The photo is kept as it
          // is, only a little less bright at the top, and the slopes get the same soft hill shading as the offline map
          // (the "shade" layer below: soft shadows only while Live is on, close up), so the mountains' shape reads again.
          { id: "live", type: "raster", source: "live", layout: { visibility: "none" }, paint: { "raster-brightness-max": 0.93 } },
          // Soft sun and shadow on the slopes, so white mountains still read in winter.
          { id: "shade", type: "hillshade", source: "shade", layout: { visibility: "none" },
            paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#3a4a66", "hillshade-highlight-color": "#ffffff", "hillshade-accent-color": "#5a6a80" } },
          { id: "osm-roads", type: "line", source: "names", "source-layer": "transportation", minzoom: 9,
            filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service", "track"]]],
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": ["match", ["get", "class"], "track", "#c9a77a", "#f2efe6"], "line-opacity": 0.8,
              "line-width": ["interpolate", ["linear"], ["zoom"], 10, ["match", ["get", "class"], ["motorway", "trunk", "primary"], 2, 0.6], 15, ["match", ["get", "class"], ["motorway", "trunk", "primary"], 5, "track", 1.6, 2.2]] } },
          { id: "osm-paths", type: "line", source: "names", "source-layer": "transportation", minzoom: 11.5,
            filter: ["==", ["get", "class"], "path"],
            paint: { "line-color": "#fff6e0", "line-opacity": 0.75, "line-dasharray": [2, 1.5],
              "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.6, 16, 1.6] } },
          { id: "fills", type: "fill", source: "fills", paint: { "fill-color": ["get", "f"], "fill-opacity": ["get", "fo"], "fill-antialias": false } },
          { id: "lines", type: "line", source: "lines", filter: ["==", ["get", "d"], ""],
            layout: { "line-cap": "round", "line-join": "round", "line-sort-key": ["get", "k"] },
            paint: { "line-color": ["get", "c"], "line-width": ["get", "w"], "line-opacity": ["get", "o"] } },
          // The invisible tap lines sit with the other lines, under the dots: after the dots they made a second
          // set of paint buffers per piece of ground, more than MapLibre keeps, so every frame repainted all the
          // photos onto the mountains (2026-10-23).
          { id: "hits", type: "line", source: "hits", paint: { "line-color": "#000", "line-opacity": 0, "line-width": ["get", "w"] } },
          { id: "dots", type: "circle", source: "dots",
            paint: { "circle-radius": ["get", "r"], "circle-color": ["get", "f"], "circle-opacity": ["get", "fo"], "circle-stroke-color": ["get", "c"], "circle-stroke-width": ["get", "w"], "circle-pitch-alignment": "viewport" } },
          // Points drawn as their pins on the flat map (tfPinDot), upright, every one shown (as the flat map does).
          { id: "pindots", type: "symbol", source: "pindots",
            layout: { "icon-image": ["get", "im"], "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["get", "k"],
              "icon-offset": ["coalesce", ["get", "o"], ["literal", [0, 0]]],   // beside another pin (pinSpread3d)
              "icon-rotation-alignment": "viewport", "icon-pitch-alignment": "viewport" } },
          // Trail and route names along their lines, in the line's colour, as on the flat map (alex 2026-10-26: "can we
          // see the name like that on the 3d map"), from the same zoom (flat 13 = 3D 12). The lines' "label" option
          // (index.html, winter.js, rider-trails.js; slackcountry lines have their own name pins) is the name. One symbol layer on the lines already
          // copied: MapLibre places them on the ground and leaves out names that would overlap, no HTML markers.
          // One point per name in view (placeNames), longest trails first; a name that doesn't fit above its point
          // tries below, left and right before it's left out.
          { id: "trail-names", type: "symbol", source: "trailNames", minzoom: 12,
            layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Bold"], "symbol-sort-key": ["get", "s"],
              "text-size": ["interpolate", ["linear"], ["zoom"], 12, 11.5, 15, 13.5], "text-padding": 2, "text-max-width": 16,
              // A hut's name goes under or beside its pin, never behind it ("Soo🏠bin" for Sootip Cabin, alex's recording
              // 2026-11-05): its dot gets a house pin 36 px tall on top.
              // A pin's (dot 2: a square of 28 px or more, centred on its point) name goes clear of the square.
              // A hut's (dot 3): under its small pin, and above clear of the big house pin it may have (36 px tall).
              "text-variable-anchor-offset": ["case", ["==", ["get", "dot"], 2],
                ["literal", ["top", [0, 1.4], "left", [1.6, 0], "right", [-1.6, 0], "bottom", [0, -1.4]]],
                ["==", ["get", "dot"], 3],
                ["literal", ["top", [0, 1.0], "left", [1.4, -1.5], "right", [-1.4, -1.5], "bottom", [0, -3.4]]],
                ["==", ["get", "dot"], 1],
                ["literal", ["top", [0, 0.6], "left", [1.4, -1.5], "right", [-1.4, -1.5], "bottom", [0, -3.4]]],
                ["literal", ["bottom", [0, -0.4], "top", [0, 0.4], "left", [0.4, 0], "right", [-0.4, 0]]]],
              "text-rotation-alignment": "viewport", "text-pitch-alignment": "viewport" },
            paint: { "text-color": ["get", "c"], "text-opacity": ["get", "o"], "text-halo-color": "#fff", "text-halo-width": 1.8, "text-halo-blur": 0.3 } },
          { id: "water-names", type: "symbol", source: "names", "source-layer": "water_name", minzoom: 10,
            layout: { "text-field": PLACE_NAME, "text-font": ["Noto Sans Italic"], "text-size": 12 },
            paint: { "text-color": "#d4ecff", "text-halo-color": "rgba(10,30,50,.8)", "text-halo-width": 1.2 } },
          { id: "peaks", type: "symbol", source: "names", "source-layer": "mountain_peak", minzoom: 10.5, filter: ["has", "name"],
            layout: { "text-field": ["case", ["has", "ele"], ["concat", "▲ ", PLACE_NAME, "\n", ["to-string", ["get", "ele"]], " m"], ["concat", "▲ ", PLACE_NAME]],
              "text-font": ["Noto Sans Regular"], "text-size": 11.5, "text-anchor": "bottom", "symbol-sort-key": ["-", 0, ["coalesce", ["get", "ele"], 0]] },
            paint: { "text-color": "#fff", "text-halo-color": "rgba(0,0,0,.75)", "text-halo-width": 1.3 } },
          { id: "towns", type: "symbol", source: "names", "source-layer": "place", filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "hamlet", "suburb", "locality"]]],
            layout: { "text-field": PLACE_NAME, "text-font": ["Noto Sans Bold"],
              "text-size": ["match", ["get", "class"], "city", 17, "town", 15, "village", 13, 11.5], "symbol-sort-key": ["match", ["get", "class"], "city", 0, "town", 1, "village", 2, 3] },
            paint: { "text-color": "#fff", "text-halo-color": "rgba(0,0,0,.8)", "text-halo-width": 1.5 } },
        ],
        // Close to real heights: more exaggeration stretches the photos on steep slopes.
        terrain: { source: "dem", exaggeration: 1.15 },
        // A light blue haze over the far valleys and ridges, as on a real clear day (and it hides the far photos
        // being softer than the near ones).
        sky: { "sky-color": "#5d9be0", "horizon-color": "#d8e6f2", "fog-color": "#bfd2e4", "sky-horizon-blend": 0.5, "horizon-fog-blend": 0.5, "fog-ground-blend": 0.7, "atmosphere-blend": 0.9 },
      },
    });
    noGpuWait();   // (before its first frame)
    // Hidden behind the flat map, the 3D map draws nothing: it kept drawing the tiles still arriving (and asking for
    // more), ~0.5 s of a slowed phone in the moment after "▭ 2D map" was tapped, and the phone's memory saver
    // (sleep3d, 10 s later) then waited ~8 s for those drawings to finish (app test 2026-11-11, alex: "fix").
    // Shown again, the first move or resize draws it where it is now.
    {
      const render = gl._render;
      if (typeof render === "function") gl._render = function () { if (!on && box.hidden) { this._frameRequest = null; return this; } return render.apply(this, arguments); };
    }
    // Names and dots close to the camera stay near their normal size (alex's recording 2026-11-21 at Wedge Mountain:
    // "Wedge NW Couloir", "Wedge Mountain 2903 m" and "Parkhurst Mountain 2494 m" about 3 times their size at the bottom
    // of a tilted view, one running off the screen). MapLibre draws an upright name bigger the nearer it is than the
    // middle of the view, up to 4 times ("perspective_ratio" in its symbol shaders), and no style property changes that.
    // Here those names grow at most NEAR_MAX times; farther ones still get smaller as before, so distance still reads.
    // Names lying flat on the ground (u_pitch_with_map) and names written along a line (u_is_along_line, letters set out
    // one by one at the full size) are left as they were. A name that MapLibre moves off its spot (trail-names' "text-
    // variable-anchor-offset": above, below, left or right of its point) is moved by the full size on the processor, so
    // that move is shrunk the same way here, back towards the spot, or the smaller name would drift away from its line
    // (code review). MapLibre still keeps the room a near name would have taken at full size free of other names.
    // Upright dots ("dots", scaled with the map) grew without any limit, as many times as they are nearer than the
    // middle: they stop at NEAR_MAX too, so a hut's name 0.6 em under its dot stays clear of it (code review).
    // Changed in the shader text this map's own graphics context compiles, before its first picture. A MapLibre whose
    // shaders read differently is left as it is, with a warning in the console.
    {
      const NEAR_MAX = 1.25, CAP = NEAR_MAX.toFixed(2);
      const SIZE = "highp float perspective_ratio=clamp(0.5+0.5*distance_ratio,0.0,4.0);";
      const SIZE_TO = "highp float tf_full=0.5+0.5*distance_ratio;highp float perspective_ratio=clamp(tf_full,0.0," +
        `u_pitch_with_map || u_is_along_line ? 4.0 : ${CAP});`;
      // Where MapLibre puts a moved name: its spot on the screen plus the move, in screen pixels (a_projected_pos). The
      // spot is found again from projectedPoint and u_coord_matrix (screen pixels to the picture: a scale and a shift).
      const MOVE = "if (u_is_along_line || u_is_variable_anchor) {projected_pos=vec4(a_projected_pos.xy,ele,1.0);}";
      const MOVE_TO = "if (u_is_along_line || u_is_variable_anchor) {projected_pos=vec4(a_projected_pos.xy,ele,1.0);" +
        "if (u_is_variable_anchor && !u_is_along_line && !u_pitch_with_map && tf_full > perspective_ratio) {" +
        "vec2 tf_spot=(projectedPoint.xy/projectedPoint.w-u_coord_matrix[3].xy)/vec2(u_coord_matrix[0][0],u_coord_matrix[1][1]);" +
        "projected_pos.xy=tf_spot+(a_projected_pos.xy-tf_spot)*(perspective_ratio/tf_full);}}";
      // A dot's size on the screen is u_camera_to_center_distance / w times its size in the middle of the view.
      const DOT = "if (u_scale_with_map) {gl_Position.xy+=extrude*(radius+stroke_width)*u_extrude_scale*u_camera_to_center_distance;}";
      const DOT_TO = `if (u_scale_with_map) {gl_Position.xy+=extrude*(radius+stroke_width)*u_extrude_scale*min(u_camera_to_center_distance,${CAP}*gl_Position.w);}`;
      const warned = new Set();
      const warn = (why) => { if (!warned.has(why)) { warned.add(why); console.warn(`3D map: ${why}; names and dots near the camera grow as before`); } };
      try {
        const wgl = gl.painter && gl.painter.context && gl.painter.context.gl;
        if (!wgl || typeof wgl.shaderSource !== "function" || typeof wgl.compileShader !== "function") warn("no graphics context to change");
        else {
          const shaderSource = wgl.shaderSource, compileShader = wgl.compileShader;
          const changed = new WeakMap();   // shader -> MapLibre's own text, until it compiles
          wgl.shaderSource = function (shader, text) {
            const own = text;
            if (typeof text === "string" && text.includes("perspective_ratio")) {
              if (text.includes(SIZE) && text.includes(MOVE)) text = text.replace(SIZE, SIZE_TO).replace(MOVE, MOVE_TO);
              else warn("MapLibre's name shaders read differently");
            } else if (typeof text === "string" && text.includes("u_scale_with_map")) {
              if (text.includes(DOT)) text = text.replace(DOT, DOT_TO);
              else warn("MapLibre's dot shader reads differently");
            }
            if (text !== own) changed.set(shader, own); else changed.delete(shader);
            return shaderSource.call(this, shader, text);
          };
          // A graphics driver that refuses the changed text gets MapLibre's own back, so names and dots are still drawn
          // (bigger near the camera, as before) instead of none at all (code review). MapLibre asks whether the shader
          // compiled right after this, so the check here waits no longer than it already did.
          wgl.compileShader = function (shader) {
            const own = changed.get(shader);
            compileShader.call(this, shader);
            if (own === undefined) return;
            changed.delete(shader);
            if (!this.getShaderParameter(shader, this.COMPILE_STATUS) && !this.isContextLost()) {
              warn("the changed shaders didn't compile on this device");
              shaderSource.call(this, shader, own);
              compileShader.call(this, shader);
            }
          };
        }
      } catch (e) { console.warn("3D map: names and dots near the camera grow as before", e); }
    }
    // How sharp the photos are, near and far (alex, 2026-10-18: "it lag" and "i dont like the resolution make it
    // better"). The photos come one zoom deeper than MapLibre would pick for their size (tileSize 128 below), so
    // up close they're as sharp as the screen, and the far ones get a little softer with distance (6 zoom levels
    // at most on screen). One setting all the time: switching to a lighter one while moving and back once still
    // (as before) reloaded every photo after each move, up to 900 tiles each time, and showed blurry ones while
    // moving. Now about 150 to 380 tiles in a tilted view, against 500 to 900.
    // Phones the same since 2026-10-23 (they had 4 levels and fewer far tiles, which made the distance blurry).
    const lod = () => ["sat", "sumhi", "fill", "winter", "winsharp", "winterhd", "live", "topo", "osm"].forEach((id) => { try { if (gl.getSource(id)) { gl.setSourceTileLodParams(6, 3, id); if (sameMath()) gl.getSource(id).calculateTileZoom = pieceZoom(6, 3); } } catch {} });
    // Set as soon as the style is in, so the very first tiles already come at that setting.
    gl.once("style.load", lod); gl.once("load", lod);
    // The blurry photos under the sharp ones (winterlo, satlo) keep more tiles after they leave the view than the
    // others (12 on phones): they're few and small (256 px, ~16 MB for 64), and zooming back out or panning back over
    // ground already seen then shows them at once instead of a blank for 1-3 s while they come again (alex's
    // recordings, 2026-10-29: a zoom-out over Pemberton). MapLibre internals: any surprise just skips it.
    // The sharp ground photos and the heights stay at 12 on phones: 40/24 (2026-10-30, #550) made whole squares of the
    // 3D ground go black on alex's iPhone after a minute of moving around Whistler with Snow forecast on (recording
    // 2026-10-30): the graphics card ran out of room for the painted ground. Ground just seen comes back from the
    // phone's own tile cache now (sw.js TILES), not the network, so 12 costs little.
    const KEEP = { winterlo: 64, satlo: 64 };
    const keepLo = () => { for (const [id, n] of Object.entries(KEEP)) try { const m = gl.style.tileManagers[id]; if (m && "_maxTileCacheSize" in m) m._maxTileCacheSize = n; } catch {} };
    gl.once("style.load", keepLo); gl.once("load", keepLo);
    // Pins that would sit on top of each other are left out until zoomed in, like the names: at Whistler village in
    // Skiing 3D the webcams, heli pins, two parking P's and the Gate tag were a pile over the peak names (review
    // 2026-10-30). Bigger kinds win (your own spots, then huts, gates, slackcountry lines...), then the nearer pin
    // (lower on the screen). A tapped pin (.on) is always shown; pins of other kinds are not touched.
    const PIN_RANK = [[".on", 99], [".sp-gl", 90], [".sk-hutgl", 60], [".sc-gate", 50], [".sc-pin", 45], [".sc-resort", 44], [".jr-pin", 43], [".rp-pin", 40],
      [".sk-pin.park", 30], [".wc-gl", 20], [".hc-pin", 20],
      // Riding-area names (areas.js, copied from the flat map by pins3d): words, so they give way to pins and to each
      // other where the tilt brings them together, the bigger areas first.
      // (their span: the words themselves, centred on the spot from a box with no size)
      [".ride-area.t1 span", 12], [".ride-area span", 10]];
    // A pin's kind never changes (only whether it is the tapped one), so it is looked up once per pin: looking up all
    // eleven kinds for every pin, 4 times a second while the map turns, was part of 40 to 80 ms each time in Skiing.
    const pinKind = new WeakMap();
    const PINSEL = (window.tfPinSel || ".tf-pin") + ", .sp-gl, .sk-hutgl, .wc-gl";
    const pinRank = (el) => {
      // (its kind looked up first, also for a tapped pin: one drawn anew already tapped, a webcam opened from its card,
      // had no pin box and was laid out as a name, over the pins next to it; 2026-12-19 snowmobile hunt, Brandywine)
      const first = el.firstElementChild;
      let k = pinKind.get(el);
      if (!k || k.first !== first) {   // (looked up again if the pin's content was put in or swapped since)
        k = { n: 0, first, pin: null, lab: null };
        for (const [q, n] of PIN_RANK) if (n < 99 && (el.matches(q) || el.querySelector(q))) { k.n = n; k.lab = el.matches(q) ? el : el.querySelector(q); break; }
        k.pin = el.matches(PINSEL) ? el : el.querySelector(PINSEL);   // its pin box (pins come together, names give way)
        pinKind.set(el, k);
      }
      return el.matches(".on") || el.querySelector(".on") ? 99 : k.n;
    };
    const pinBox = (el) => { pinRank(el); const k = pinKind.get(el); return k ? k.pin : null; };
    let unclutterAt = 0, unclutterT = 0;
    // Pins that would touch (alex 2026-12-13: "When only two icons at almost same location put it side by side if their
    // is more you can separate them when we zoom closer"), as on the flat map (pin-spread.js): two side by side, three or
    // more one pin with their count (a tap zooms in until they come apart, or opens them in a ring at the closest zoom).
    // The html pins (each sport's 3D markers) move with a CSS translate; the flat map's canvas pins ("pindots") with
    // their icon offset. Names (slackcountry lines and gates, Japan's resorts) still give way as before: left out where
    // they would sit on a pin or a bigger name.
    const groups3d = [];   // the groups' pins (maplibregl markers), reused
    let fan3d = new Set(), glSig = "";
    const extSig = {}, extSent = {};   // tf3dExtPins: what each sport's own layer was last sent
    gl.on("zoomstart", () => { fan3d = new Set(); });
    const groupPin = (k) => {
      if (groups3d[k]) return groups3d[k];
      const el = document.createElement("div");
      el.className = "tf-grp3d";
      // (fully shown behind ridges, as the pins: MapLibre's covered check reads depth back from the graphics card)
      const mk = new maplibregl.Marker({ element: el, opacity: "1", opacityWhenCovered: "1" });
      mk.tfOpen = null;
      el.addEventListener("click", (e) => { e.stopPropagation(); if (mk.tfOpen) mk.tfOpen(); });
      return (groups3d[k] = mk);
    };
    const unclutter = () => {
      unclutterT = 0; unclutterAt = performance.now();
      const labels = [], items = [], cr = box.getBoundingClientRect(), W = cr.width, H = cr.height;
      for (const el of box.querySelectorAll(".maplibregl-marker:not(.tf-off)")) {   // (tf-off: far off the screen, nearView)
        if (el.classList.contains("tf-grp3d")) continue;
        const n = pinRank(el), pin = pinBox(el);
        if (!pin && !n) continue;
        // A copied flat pin inside a count pin isn't placed while it's hidden (tfLazy, quickPins): its box from its spot.
        if (el.tfLazy && el.tfMk && el.tfBox && window.tfPinLayout) {
          const p = gl.project(el.tfMk.getLngLat()), b = el.tfBox;
          items.push({ el, x: p.x + b[0], y: p.y + b[1], w: b[2], h: b[3], on: n === 99 });
          continue;
        }
        // A pin in the sky (pinInSky) is hidden already and keeps no room.
        if (el.style.visibility === "hidden") { el.classList.remove("tf-crowd"); continue; }
        let q = (pin || el).getBoundingClientRect();
        // (a name whose marker has no size of its own, a riding area's: its words' box)
        if (!q.width && !pin && n && n < 99) { const k = pinKind.get(el); if (k && k.lab && k.lab !== el) q = k.lab.getBoundingClientRect(); }
        if (!q.width) continue;
        if (pin && window.tfPinLayout) { const t = el.tfT || [0, 0]; items.push({ el, x: (q.left + q.right) / 2 - cr.left - t[0], y: (q.top + q.bottom) / 2 - cr.top - t[1], w: q.width, h: q.height, on: n === 99 }); }
        else if (el.tfN) labels.push({ el, n: n || 1, r: { left: q.left - el.tfN[0], right: q.right - el.tfN[0], top: q.top - el.tfN[1], bottom: q.bottom - el.tfN[1] } });   // (its own place, before it was moved below)
        else labels.push({ el, n: n || 1, r: { left: q.left, right: q.right, top: q.top, bottom: q.bottom } });   // (plain numbers: compared pin against pin below)
      }
      for (const l of pinLayers) {
        const o = l.options;
        if (!l._map || !o.fillOpacity) continue;
        const p = gl.project(ll(l.getLatLng()));
        if (p.x < -40 || p.y < -40 || p.x > W + 40 || p.y > H + 40) continue;
        items.push({ l, x: p.x, y: p.y, w: o.side || 28, h: o.side || 28, on: !!o.on });
      }
      // Pins a sport draws in a 3D layer of its own (Fishing's "fs-pts"): window.tf3dExtPins[name] = { list() -> [{ id, c:
      // [lng, lat], s: side }], set(states) }. They come apart the same way (fishing video thread 2026-12-17: Alice Lake's
      // pins sat on top of each other on the computer's 3D map after the flat map and native 3D spread them).
      const ext = window.tf3dExtPins ? Object.entries(window.tf3dExtPins) : [];
      for (const [name, src] of ext) {
        let arr = [];
        try { arr = src.list() || []; } catch {}
        for (const q of arr) {
          const p = gl.project(q.c);
          if (p.x < -40 || p.y < -40 || p.x > W + 40 || p.y > H + 40) continue;
          items.push({ ext: name, q, x: p.x, y: p.y, w: q.s || 28, h: q.s || 28, on: !!q.on });
        }
      }
      const sig = (m) => m.map((i) => { const it = items[i]; return it.l ? "l" + L.stamp(it.l) : it.ext ? "x" + it.ext + ":" + it.q.id : "e" + (it.el.tfId || (it.el.tfId = ++pinIds)); }).sort().join(";");
      if (window.tfPinButtons) items.avoid = window.tfPinButtons(cr);   // (no pin under Key)
      const PL = window.tfPinLayout, { want, shown } = PL ? PL(items, fan3d, sig) : { want: [], shown: [] };
      const next = new WeakMap(), kept = [], extOut = {};
      let gs = "";
      items.forEach((it, i) => {
        const w = want[i], d = w && w.shift ? [Math.round(w.shift.dx), Math.round(w.shift.dy)] : [0, 0];
        if (it.ext) {
          // (kept as sent while it moves under 3 px, as the canvas pins below: not sent again at every step of a turn)
          const o = extOut[it.ext] || (extOut[it.ext] = { sig: "", st: {} }), hide = !!(w && w.hide), was = (extSent[it.ext] || {})[it.q.id];
          const st = was && !hide && !was.hide && Math.abs(was.dx - d[0]) < 3 && Math.abs(was.dy - d[1]) < 3 ? was : { dx: d[0], dy: d[1], hide };
          o.st[it.q.id] = st;
          o.sig += it.q.id + (st.hide ? "h" : st.dx + "," + st.dy) + ";";
        } else if (it.el) {
          const t = it.el.tfT || [0, 0];
          if (t[0] !== d[0] || t[1] !== d[1]) { it.el.style.translate = d[0] || d[1] ? `${d[0]}px ${d[1]}px` : ""; it.el.tfT = d; }
          it.el.classList.toggle("tf-crowd", !!(w && w.hide));
          it.el.classList.toggle("tf-near", !!(w && w.near));   // another pin within reach: its tap area stops at its own edge (the copied flat pins' 40 px tap area, pins3d)
          // (a copied flat pin: not placed on every frame while it's inside a count pin, placed again as it comes out)
          if (it.el.tfBox && !!it.el.tfLazy !== !!(w && w.hide)) { it.el.tfLazy = !!(w && w.hide); if (!it.el.tfLazy && it.el.tfMk && it.el.tfMk._update) it.el.tfMk._update(); }
        } else if (w) {
          // (sent again only when a pin is hidden, shown or moved by 3 px or more: not at every step of a tilt)
          const was = pinState.get(it.l), wd = was && was.shift ? [Math.round(was.shift.dx), Math.round(was.shift.dy)] : null;
          const keep = wd && !w.hide && !was.hide && Math.abs(wd[0] - d[0]) < 3 && Math.abs(wd[1] - d[1]) < 3;
          next.set(it.l, keep ? was : w); gs += L.stamp(it.l) + (w.hide ? "h" : keep ? wd.join(",") : d.join(",")) + ";";
        }
        if (!(w && w.hide)) kept.push({ r: { left: cr.left + it.x + d[0] - it.w / 2, right: cr.left + it.x + d[0] + it.w / 2, top: cr.top + it.y + d[1] - it.h / 2, bottom: cr.top + it.y + d[1] + it.h / 2 } });
      });
      pinState = next;
      if (gs !== glSig) { glSig = gs; if (window.tf3dPins) window.tf3dPins(); }
      for (const [name, src] of ext) {   // (sent only when a pin moved, hid or showed: not at every step of a turn)
        const o = extOut[name] || { sig: "", st: {} };
        extSent[name] = o.st;
        if (extSig[name] !== o.sig) { extSig[name] = o.sig; try { src.set(o.st); } catch {} }
      }
      // The groups' pins.
      shown.forEach(({ g, sig: key }, k) => {
        const mk = groupPin(k), el = mk.getElement(), shut = !!window.tfPinShut && g.members.some((i) => window.tfPinShut(items[i].el)), html = window.tfPinGroupHtml ? window.tfPinGroupHtml(g.n, shut) : String(g.n);
        if (el.tfHtml !== html) { el.innerHTML = html; el.tfHtml = html; el.title = window.tfPinGroupName ? window.tfPinGroupName(g.n, shut) : `${g.n} places close together`; el.setAttribute("aria-label", el.title); }
        // Placed at one member's own spot, moved over by pixels: unproject would read the ground back from the
        // graphics card (on phones, and on computers wherever cpuGround finds no ground), 4 times a second while moving.
        const m0 = items[g.members[0]], mm = m0 && (m0.l || (m0.ext ? m0.q : m0.el.tfMk));
        const at = mm ? (m0.l ? ll(mm.getLatLng()) : m0.ext ? mm.c : mm.getLngLat()) : gl.unproject([g.x, g.y]);
        const p0 = mm ? gl.project(at) : null;   // (heights from the processor's copy: no read-back)
        mk.setOffset(p0 ? [Math.round(g.x - p0.x), Math.round(g.y - p0.y)] : [0, 0]);
        mk.setLngLat(at);
        if (!mk._map) mk.addTo(gl);
        mk.tfOpen = () => {
          const z = gl.getZoom(), to = Math.min(gl.getMaxZoom(), Math.ceil(z + g.zoom + 0.25));
          if (!isFinite(g.zoom) || to <= z) { fan3d.add(key); unclutter(); return; }
          gl.easeTo({ center: at, zoom: to, duration: 500 });
        };
        kept.push({ r: { left: cr.left + g.x - 17, right: cr.left + g.x + 17, top: cr.top + g.y - 17, bottom: cr.top + g.y + 17 } });
      });
      for (let k = shown.length; k < groups3d.length; k++) if (groups3d[k]._map) groups3d[k].remove();
      // Names: bigger kinds win, then the nearer one (lower on the screen); a little room between them, not only no
      // overlap (alex 2026-11-05: the slackcountry names touching at the Spearhead).
      labels.sort((a, b) => b.n - a.n || b.r.bottom - a.r.bottom);
      const gap = 5;
      // (no resort name under the Japanese button, Key or My location: second look Z23, 2027-01-01)
      const under = (items.avoid || []).map((k) => ({ r: { left: cr.left + k.x - k.w / 2, right: cr.left + k.x + k.w / 2, top: cr.top + k.y - k.h / 2, bottom: cr.top + k.y + k.h / 2 } }));
      for (const p of labels) {
        // A resort's name goes just beside what it would sit on, if there's room (pin-spread.js nameAt).
        let d = null;
        if (p.n === 43 && window.tfPinSpread && window.tfPinSpread.nameAt) {
          const bx = (r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, w: r.right - r.left, h: r.bottom - r.top });
          d = window.tfPinSpread.nameAt(bx(p.r), kept.concat(under).map((k) => bx(k.r)), gap, gl.isMoving() ? p.el.tfN : null);
          if (d && !d[0] && !d[1]) d = null;
          if (d) { p.r.left += d[0]; p.r.right += d[0]; p.r.top += d[1]; p.r.bottom += d[1]; }
        }
        if (String(p.el.tfN || "") !== String(d || "")) { p.el.tfN = d; p.el.style.translate = d ? `${d[0]}px ${d[1]}px` : ""; }
        const hit = p.n < 99 && (p.n === 43 ? kept.concat(under) : kept).some((k) => p.r.left < k.r.right + gap && k.r.left < p.r.right + gap && p.r.top < k.r.bottom + gap && k.r.top < p.r.bottom + gap);
        p.el.classList.toggle("tf-crowd", hit);
        if (!hit) kept.push(p);
      }
    };
    let pinIds = 0;
    window.tf3dUnclutter = unclutter;   // (the phone test's pins check lays the pins out once more before it reads them)
    // While the map moves, about 4 times a second (pins move with it); once more when it stops.
    gl.on("render", () => { if (!unclutterT) unclutterT = setTimeout(unclutter, Math.max(0, 250 - (performance.now() - unclutterAt))); });
    gl.on("idle", () => { clearTimeout(unclutterT); unclutter(); });
    const later = () => { if (!unclutterT) unclutterT = setTimeout(unclutter, 120); };   // pins added or taken away
    new MutationObserver((list) => { if (list.some((m) => [...m.addedNodes].some((n) => n.classList && n.classList.contains("maplibregl-marker")))) later(); })
      .observe(box, { childList: true, subtree: true });
    // The tilt starts as soon as the height under the first (flat) view's centre is in.
    // It waited for "load" before: every first tile of every source (photos, names, roads, the hidden ones) at the
    // flat view, which a phone loaded for 8-10 s with "Loading the mountains…" up, then loaded the tilted view all
    // over again (alex's recording, 2026-10-28). The height right under the centre must be known: the camera's
    // height is set from it when the tilt starts and kept until the map is next moved by hand (MapLibre), and from
    // 0 m it sat inside the mountains up close (phone test at Whistler).
    let tilted = false;
    // At sea level (height 0) it waits for "load", as before.
    let tiltAt = 0;   // (when the tilt started: a slow "3D mountains shown" report says which step took the time)
    const tiltNow = () => { if (tilted || !gl) return; tilted = true; tiltAt = performance.now(); gl.off("render", demIn); tiltUp(); };
    const demIn = () => { if (gl.queryTerrainElevation(gl.getCenter())) tiltNow(); };
    gl.on("render", demIn);
    gl.once("load", tiltNow);
    // The map credits start folded to their (i) on phones: lifted above the sheet, the open box covered the map.
    // Folded from the start: "load" waits for every first tile, and the open credits sat over the Key until then. MapLibre
    // opens them when the first credits come in (its compact mode), so they fold right then, once.
    if (PHONE) {
      const at = box.querySelector(".maplibregl-ctrl-attrib"), fold = () => { if (at) { at.classList.remove("maplibregl-compact-show"); at.removeAttribute("open"); } };
      let mo = null;
      if (at && at.classList.contains("maplibregl-compact")) fold();
      else if (at) { mo = new MutationObserver(() => { if (at.classList.contains("maplibregl-compact")) { mo.disconnect(); fold(); } }); mo.observe(at, { attributes: true, attributeFilter: ["class"] }); }
      gl.once("load", () => { if (mo) mo.disconnect(); fold(); });
    }
    gl.once("load", () => { try { baseIds = new Set(gl.getLayersOrder()); } catch {} });
    // Until the ground first draws the 3D map is only sky (several seconds on a phone with weak signal), which
    // looked broken: say it's coming. Gone once the tilted view has its heights and its photos (not every source:
    // names and the layers under the photos can come after), or after 20 s if some imagery never answers.
    const wait = document.createElement("div");
    wait.className = "g3-wait"; wait.setAttribute("role", "status"); wait.textContent = "Loading the mountains…";
    box.append(wait);
    // Time to the first draw of the ground; 30 s or more is counted as 30 s (usage page).
    const t3d = performance.now();
    // Only a wait someone watched is timed: if the app went to the background or back to the flat map before the
    // mountains were in, the clock kept running there (the 3D map is put to sleep then) and the usage page showed
    // 18 s "slow" loads that were mostly time away (alex 2026-11-16). Those loads aren't counted.
    let away = false;
    const goneAway = () => { away = true; };
    const awayHidden = () => { if (document.visibilityState === "hidden") goneAway(); };
    const awayFlat = (e) => { if (!e.detail) goneAway(); };
    document.addEventListener("visibilitychange", awayHidden);
    window.addEventListener("tf:3d", awayFlat);
    // And only while the 3D map was on screen: at 30 s the clock stops and sends 30 s (shown as "30 s+" on the usage
    // page), but a 3D map that was hidden or closed by then sent 30 s too, a wait nobody had (2026-11-24: one tester's
    // iPhone sent only 30 s, so the page's usual 3D time read exactly 30 s).
    const watched = () => !away && on && box && !box.hidden && document.visibilityState === "visible";
    let timed = false;
    const timeIt = () => {
      if (timed) return;
      timed = true;
      if (watched()) logUse("speed", "3d", Math.min(performance.now() - t3d, 30000));
      document.removeEventListener("visibilitychange", awayHidden); window.removeEventListener("tf:3d", awayFlat);
    };
    const photoSource = () => gl.getLayer("adv-bg") ? "names" : ["winter", "live", "topo", "osm", "sat"].find((id) => gl.getLayer(id) && gl.getLayoutProperty(id, "visibility") !== "none") || "sat";
    // The few big, blurry photos under the sharp ones (Winter: winterlo, Summer: satlo), there long before.
    const quickPhotos = () => { const lo = ({ winter: "winterlo", sat: "satlo" })[photoSource()]; return lo && gl.getSource(lo) ? lo : photoSource(); };
    // The note goes as soon as the mountains have their shape and a first (blurry) photo on them: the sharp photos
    // then come in, nearest first, while you look. It waited for every sharp photo of the view and for the map to
    // stop moving before, so on a phone it stayed up 5-6 s over mountains already drawn (alex's recording, 2026-11-05).
    // The mountains' shape is in once the tilt has started (the height under the centre); the far heights fill in
    // after, like the photos (all of them took 3-5 s more on a slow phone).
    // The usage page also times this moment ("3D mountains shown", alex 2026-11-13): what a person waits for, while
    // "3D mountains" below waits for every sharp photo of the view.
    // Timed on its own, also when the note went at 12 s before the ground was in (30 s or more counts as 30 s).
    let shaped = false;
    // Which step a slow open waited on (the daily report, 2026-12-19: first 3D opens of 5-6.5 s on Windows computers,
    // in Adventure moto and Fishing, that a test machine with no graphics card can't show): the tilt's start (the
    // height under the centre), the frames drawn and the longest wait between two, the photos (network). Sent with
    // the slow report only (sentry.js), never stored.
    let frames = 0, lastFrame = t3d, worstGap = 0;
    const frame = () => { const n = performance.now(); frames++; worstGap = Math.max(worstGap, n - lastFrame); lastFrame = n; };   // (MapLibre says only when a frame is done: the longest wait between two, drawing or waiting)
    gl.on("render", frame);
    const shapeTime = () => {
      if (shaped) return;
      shaped = true; gl.off("render", frame);
      const ms = Math.min(performance.now() - t3d, 30000);
      const asked = window.tf3dAsked || t3d; window.tf3dAsked = 0;   // (each open times its own wait)
      window.tf3dSteps = { tilt: tiltAt ? Math.round(tiltAt - t3d) : -1, frames, worstGap: Math.round(worstGap), photos: photoSource(), lib: Math.max(0, Math.round(t3d - asked)) };
      if (watched()) logUse("speed", "3dshape", ms);
      gl.off("sourcedata", shapeIn); gl.off("idle", shapeIn); gl.off("moveend", shapeIn);
    };
    const shapeIn = () => { if (tilted && gl.isSourceLoaded(quickPhotos())) shapeTime(); };
    gl.on("sourcedata", shapeIn); gl.on("idle", shapeIn); gl.on("moveend", shapeIn);
    setTimeout(shapeTime, 30000);
    const groundIn = () => {
      if (!tilted || !gl.isSourceLoaded(quickPhotos())) return;
      waited();
    };
    const waited = () => { wait.remove(); gl.off("sourcedata", groundIn); gl.off("idle", groundIn); gl.off("moveend", groundIn); };
    gl.on("sourcedata", groundIn); gl.on("idle", groundIn); gl.on("moveend", groundIn);
    // The usage page's 3D time stays what it always measured: every sharp photo of the first view in, map still.
    const allIn = () => {
      if (!tilted || gl.isMoving() || !["dem", photoSource()].every((id) => gl.isSourceLoaded(id))) return;
      timeIt(); gl.off("sourcedata", allIn); gl.off("idle", allIn); gl.off("moveend", allIn);
    };
    gl.on("sourcedata", allIn); gl.on("idle", allIn); gl.on("moveend", allIn);
    setTimeout(waited, 12000); setTimeout(timeIt, 30000);
    if (PHONE) {
      gl.on("idle", trimPaintBuffers);
      gl.on("idle", sharpenWhenStill);   // after the trim: bigger paint buffers when few are needed
      // At most PHONE_BUFFERS paint buffers, even while moving: with no limit (30) a long tilted ride across the
      // mountains kept up to 16 (~510 MB, measured) until the map stopped, and the iPhone app ran out of memory and
      // restarted on the flat map. A view that needs more paints its ground in turns: a little slower, never a crash.
      gl.on("render", phoneBuffers);
    } else {
      // Computers (alex's recording 2026-11-24): 1024 px paint buffers while moving, sharp again when still.
      gl.on("render", deskBuffers);
      gl.on("movestart", deskMoving);
      gl.on("idle", deskStill);
      gl.on("moveend", deskStill);   // also when some tile never finishes loading (no "idle"): sharp once still anyway
      gl.on("idle", warmPaintBuffers);
    }
    const demFix = () => { fixDemLeak(); fixReloadLeak(); fastElevation(); if (demFixed && reloadFixed && elevFixed) gl.off("render", demFix); };
    gl.on("render", demFix);
    gl.on("render", () => { oneStack(); spreadPaints(); quietSources(); skipEmpty(); try { quickPieces(); } catch {} try { cpuGround(); } catch {} });   // once its paint buffers exist (and again if the terrain is set up anew)
    lagCheck();   // only with ?lagcheck in the address
    gl.on("moveend", keepView);
    gl.on("idle", groundCenter);   // also after opening and tilting up: aim at the ground once its heights are in (a camera under the mountains drew nothing)
    gl.on("movestart", (e) => { byHand = !!e.originalEvent; if (byHand) { handAt = Date.now(); searchTilt = false; } });   // the person's own moves win
    gl.on("moveend", placeNames);
    // A ski tour on the map (winter.js routeFocus): the other names smaller and fainter, so the route reads first.
    const namesFocus = (e) => { try {
      const f = !!(e && e.detail);
      gl.setLayoutProperty("trail-names", "text-size", f ? ["interpolate", ["linear"], ["zoom"], 12, 9, 15, 10.5] : ["interpolate", ["linear"], ["zoom"], 12, 11.5, 15, 13.5]);
      gl.setPaintProperty("trail-names", "text-opacity", f ? ["*", ["get", "o"], 0.7] : ["get", "o"]);
    } catch {} };
    window.addEventListener("tf:routefocus", namesFocus);
    if (document.body.classList.contains("sk-route-focus")) gl.once("load", () => namesFocus({ detail: true }));
    window.trailMap3d = gl;   // handy for debugging in the browser console
    window.dispatchEvent(new CustomEvent("tf:map3d", { detail: gl }));   // winter.js adds its avalanche layer
    // Phones: no zoom and compass box (alex 2026-11-21: "crowded"). Pinch zooms, two fingers turn and tilt, and the
    // compass button at the top left turns the map back to north (the flat map's, rotate.js, which this one follows).
    if (!PHONE) gl.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");
    // Summer / Winter / Live: Summer = the sharp snow-free Esri photos, Winter = last winter's real
    // Sentinel-2 photos, Live = the newest clear satellite photo (liveRecent; else NASA's snow map on the sharp photos). Skiing has only Winter and
    // Live (alex, 2026-10-23), and MTB only Summer and Live.
    const mk = (label) => { const el = document.createElement("button"); el.type = "button"; el.textContent = label;
      el.style.cssText = "width:auto;padding:0 10px;font:600 12px var(--font-body, system-ui)"; return el; };
    const sumBtn = mk("Summer"), winBtn = mk("Winter"), liveBtn = mk("Latest"), topoBtn = mk("Topo");
    const moto = () => document.body.classList.contains("sport-moto");
    const ski = () => document.body.classList.contains("sport-ski");
    let photos = "sharp";
    // The 3D ground goes with the flat map's style (alex 2026-11-17: "can it stay in the same layer and tilt it", "can we
    // have all those mode in 3d?"): Map, ADV topo (Adventure moto) and Topo are those maps over the mountains; Satellite
    // (with or without names) is the photos (Summer, or Live if picked), Winter is Winter. The maps aren't kept as the sport's
    // 3D photos ("3dPhotosBy"): going back to Satellite gives the photos picked before.
    const flatStyle = () => (document.getElementById("basemap") || {}).value;
    const MAPS = { osm: "map", advtopo: "adv", topo: "topo" };
    const isMap = (m) => m === "map" || m === "adv" || m === "topo";
    // ADV topo (adv-map.js, loaded by the flat map): its land, shading, elevation lines and roads, drawn over the
    // mountains with the 3D map's own heights; its names are left out (the 3D map has its own, standing up). Day or night
    // colours from the sun where the map is, like the flat map. Map and Topo (map-style.js, alex 2026-12-03: drawn live,
    // so names read the right way up at any turn) go the same way, with their road, river and elevation names.
    let advNight = null;   // what's drawn: "adv-day", "adv-night", "map" or "topo"; null for nothing
    const advIds = () => gl.getLayersOrder().filter((id) => id.startsWith("adv-"));
    const live = () => !!(window.tfMapStyle && window.tfMapStyle.style);
    // While the 3D map sleeps (no style) both wait: the style MapLibre brings back still has the ADV layers it had, and
    // the restore hook (pick) then adds or drops them for the sport of the moment.
    const dropAdv = () => {
      if (advNight === null || !gl.style) return;
      for (const id of advIds()) gl.removeLayer(id);
      if (gl.getSource("adv-contours")) gl.removeSource("adv-contours");
      advNight = null;
    };
    const KEEP_NAMES = ["road-lbl", "river-lbl", "shield", "park-lbl", "contour-lbl"];
    const addAdv = () => {
      if (!isMap(photos) || !gl.style) return;
      let st, key;
      if (photos === "adv") {
        const A = window.tfAdvMap;
        if (!A) return;
        const c = gl.getCenter(), n = A.night(c.lat, c.lng);
        key = n ? "adv-night" : "adv-day"; if (key === advNight) return;
        st = A.style(n);
      } else {
        if (!live()) return;
        key = photos; if (key === advNight) return;
        st = window.tfMapStyle.style(photos === "topo" ? "topo" : "map");
        if (window.tfMapStyle.addImages) window.tfMapStyle.addImages(gl);
      }
      dropAdv();
      const src = (k) => (k === "omt" ? "names" : k === "dem" ? "shade" : "adv-" + k);
      for (const [k, v] of Object.entries(st.sources)) if (src(k).startsWith("adv-") && !gl.getSource(src(k))) gl.addSource(src(k), v);
      const before = gl.getLayer("shade") ? "shade" : "osm-roads";
      for (const l of st.layers) {
        if (l.type === "symbol" && (photos === "adv" || !KEEP_NAMES.includes(l.id))) continue;
        const o = { ...l, id: "adv-" + l.id };
        if (l.source) o.source = src(l.source);
        try { gl.addLayer(o, before); } catch {}
      }
      advNight = key;
    };
    const whenAdv = () => new Promise((ok) => {
      const have = () => (photos === "adv" ? !!window.tfAdvMap : live());
      if (have()) return ok();
      if (photos !== "adv" && window.tfLoadMapStyle) window.tfLoadMapStyle().catch(() => {});
      const t = setInterval(() => { if (have()) { clearInterval(t); ok(); } }, 250);
      setTimeout(() => { clearInterval(t); ok(); }, 15000);
    });
    gl.on("moveend", () => { if (photos === "adv") addAdv(); });
    setInterval(() => { if (photos === "adv" && on) addAdv(); }, 60000);
    // Skiing's 3D photos are always Winter at first (alex 2026-11-21: "winter should always be by default in skiing"):
    // Live picked there lasts until another sport is picked or the app is closed, and isn't kept ("3dPhotosBy" is the
    // other sports'). Native 3D opens Skiing on Winter too (native-map.js).
    let skiPhotos = "winter", photoSport = sportNow();
    window.addEventListener("tf:sport", (e) => {
      const was = photoSport;
      photoSport = e.detail;
      if (e.detail === "ski" && was !== "ski" && skiPhotos !== "winter") { skiPhotos = "winter"; if (gl && gl.style) pick(); }
    });
    const savedPhotos = () => { const s = sportNow(); return s === "ski" ? skiPhotos : bySport("3dPhotosBy", s) || store.get("3dPhotos", "sharp"); };
    // While the 3D map's style is (re)loading (a sport switch from More, the GPU giving the map back), its layers can't
    // change yet: the latest pick waits for the style (deep phone test 2026-11-27: "Style is not done loading").
    let photoWait = null, photoGl = null;
    const setPhotos = (mode) => {
      if (!gl) return;
      if (!gl.style || !gl.style._loaded) {
        photoWait = mode == null ? "" : mode;
        if (photoGl !== gl) {
          const m3 = photoGl = gl;
          const go = () => { if (m3 !== gl) return; if (!gl.style || !gl.style._loaded) { gl.once("styledata", go); return; } const m = photoWait; photoWait = null; photoGl = null; if (m !== null) setPhotos(m); };   // null: a later pick got through already (it went back to satellite: MTB opened on it, PR 1566, 2026-12-31)
          gl.once("styledata", go);
        }
        return;
      }
      photoWait = null;
      photos = ["sharp", "winter", "live", "topo", "map", "adv"].includes(mode) ? mode : "sharp";
      if (photos === "adv" && !moto()) photos = "sharp";   // ADV topo is Adventure moto's   // (an old saved "2023" choice becomes Summer)
      if (photos === "winter" && !ski()) photos = "sharp";   // last winter's snow photos are for Skiing only
      if (photos === "sharp" && ski()) photos = "winter";
      winBtn.style.display = ski() ? "" : "none";
      sumBtn.style.display = ski() ? "none" : "";
      for (const id of ["satlo", "sat", "sumhi"]) gl.setLayoutProperty(id, "visibility", photos === "sharp" ? "visible" : "none");
      gl.setLayoutProperty("fill", "visibility", photos === "winter" ? "visible" : "none");   // under Winter, outside its photos
      gl.setLayoutProperty("ground", "visibility", photos === "winter" ? "visible" : "none");
      for (const id of ["winwide", "winterlo", "winter", "winsharp", "winterhd"]) if (gl.getLayer(id)) gl.setLayoutProperty(id, "visibility", photos === "winter" ? "visible" : "none");
      gl.setLayoutProperty("live", "visibility", photos === "live" ? "visible" : "none");
      const topo = photos === "topo", drawn = isMap(photos);
      // Map and Topo drawn live once map-style.js is there; their old map pictures only stand in until then (or if it can't load).
      gl.setLayoutProperty("topo", "visibility", topo && !live() ? "visible" : "none");
      gl.setLayoutProperty("osm", "visibility", photos === "map" && !live() ? "visible" : "none");
      if (drawn) {
        if (advNight && advNight.replace(/-(day|night)$/, "") !== photos) dropAdv();   // another map was drawn: gone now
        // map-style.js came after the pick: the pick again, so the old map pictures it stood in with go.
        const wasLive = live();
        whenAdv().then(() => { if (!isMap(photos)) return; if (!wasLive && live() && photos !== "adv") setPhotos(photos); else { addAdv(); offGround(); } });
      } else dropAdv();
      // The maps draw their own roads and paths: the photos' road lines on top would draw each one twice.
      for (const id of ["osm-roads", "osm-paths"]) gl.setLayoutProperty(id, "visibility", drawn ? "none" : "visible");
      topoBtn.title = live() ? "Topographic map: elevation lines, roads, paths and names over the mountains" : "Topographic map (OpenTopoMap): elevation lines, roads, paths and names over the mountains";
      sumBtn.title = "Sharp photos, taken in summer where Esri has one";
      winBtn.title = "Real satellite photos from February and March 2026 (Sentinel-2, 10 m, so softer)";
      liveBtn.title = "The newest clear satellite photo (NASA Landsat and Sentinel-2, a few days to weeks old)";
      for (const [el, on] of [[sumBtn, photos === "sharp"], [winBtn, photos === "winter"], [liveBtn, photos === "live"], [topoBtn, topo]]) { el.style.background = on ? "#2f6f4f" : ""; el.style.color = on ? "#fff" : ""; el.toggleAttribute("data-on", on); }
      const sw = sumBtn.parentElement; if (sw) sw.classList.toggle("none-on", ![sumBtn, winBtn, liveBtn, topoBtn].some((b) => b.hasAttribute("data-on")));
      if (!drawn) { if (ski()) skiPhotos = photos; else bySport("3dPhotosBy", sportNow(), photos); }
      offGround();
      winterHere();
    };
    // No signal (alex 2026-10-27, offline maps for every sport): the photos can't come, so the ground is the saved map
    // with the hills shaded; Skiing's Winter photos saved with the area stay on top of it. Back online, the photos return.
    // Around Winter's saved photos the saved map takes their colours, snow-grey ground and dark water: in summer's green and
    // blue it stood in hard squares beside them (alex 2026-12-23, Niseko in airplane mode). As NativeOffline on the phones.
    const OFF = { "off-bg": ["background-color"], "off-land": ["fill-color"], "off-water": ["fill-color"] };
    const OFF_WINTER = { "off-bg": "#cfcdc9", "off-land": ["match", ["get", "class"], "wood", "#a5a3a0", "grass", "#dcdad6", "rock", "#c4c2be", "ice", "#f0f1f2", "sand", "#cfccc6", "wetland", "#c3c2be", "farmland", "#dcdad6", "#cfcdc9"], "off-water": "#1b2730" };
    const offGround = () => {
      const off = !navigator.onLine;
      for (const id in OFF) {
        if (!OFF[id][1]) OFF[id][1] = gl.getPaintProperty(id, OFF[id][0]);
        gl.setPaintProperty(id, OFF[id][0], off && photos === "winter" ? OFF_WINTER[id] : OFF[id][1]);
      }
      for (const id of ["off-bg", "off-land", "off-water", "shade"]) gl.setLayoutProperty(id, "visibility", off ? "visible" : "none");
      // Live online: the hill shading over the photo too (see the live layer), stronger than offline so it shows on snow.
      const liveShade = !off && photos === "live";
      if (liveShade) gl.setLayoutProperty("shade", "visibility", "visible");
      // Only soft shadows, no white highlight (that turned the forest a hazy blue-grey) and none at all far out, where
      // the coarse heights drew harsh streaks over whole valleys (alex 2026-11-19, "Live map look weird").
      gl.setPaintProperty("shade", "hillshade-exaggeration", liveShade ? ["interpolate", ["linear"], ["zoom"], 10, 0, 11.5, 0.2, 13, 0.32, 14, 0.36] : 0.35);
      gl.setPaintProperty("shade", "hillshade-shadow-color", liveShade ? "#4a5260" : "#3a4a66");
      gl.setPaintProperty("shade", "hillshade-highlight-color", liveShade ? "rgba(255,255,255,0)" : "#ffffff");
      gl.setPaintProperty("shade", "hillshade-accent-color", liveShade ? "rgba(0,0,0,0)" : "#5a6a80");
      // Summer with an area saved on Satellite: its saved summer photos (index.html tfBackup) over the saved map.
      const keepSat = off && photos === "sharp" && !!(window.tfOfflinePhotos && window.tfOfflinePhotos());
      if (off) for (const id of ["satlo", "sat", "sumhi", "fill", "live", "topo", "osm"]) if (!(keepSat && id === "sat")) gl.setLayoutProperty(id, "visibility", "none");
      // Topo: past its sharp pictures (and while one is still coming), the land drawn from OpenFreeMap with the hills
      // shaded, like the offline map (see the topo source).
      else if (photos === "topo" && !live()) for (const id of ["off-bg", "off-land", "off-water"]) gl.setLayoutProperty(id, "visibility", "visible");
      gl.setLayoutProperty("topo-shade", "visibility", !off && photos === "topo" && !live() ? "visible" : "none");
      // Topo with no signal: elevation lines from the saved heights over the saved map (contours.js), our own Topo
      // look, since OpenTopoMap's pictures can't be saved (alex 2026-11-21: "Topo is not working off line").
      if (window.tfContourForce) window.tfContourForce("offline-3d", off && photos === "topo");   // contours.js clears it with signal back
    };
    netChange = () => { if (gl && gl.getLayer("off-bg")) setPhotos(photos); };
    // Winter outside last winter's photos shows today's snow (NASA, as in Live): say so. Live where NASA sees no
    // snow today is the Summer photo as it is: say that too, so it doesn't look like the button did nothing.
    const noWinter = document.createElement("div");
    noWinter.textContent = "No winter photos here yet: NASA snow map";
    noWinter.style.cssText = "display:none;position:absolute;right:0;bottom:100%;margin-bottom:4px;white-space:nowrap;padding:3px 8px;border-radius:6px;background:rgba(20,30,25,.85);color:#fff;font:600 12px var(--font-body, system-ui)";
    const winterHere = async () => {
      if (!navigator.onLine) { noWinter.style.display = "none"; return; }   // offline.js says so, on every map
      if (photos === "live") {
        // The day of the satellite photo in the middle of the view, so Live never looks like Summer without saying why.
        const day = await liveDayHere();
        if (photos !== "live") return;
        if (day) {
          const d = new Date(day + "T12:00:00Z"), mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getUTCMonth()];
          noWinter.textContent = `${liveSource} photo of ${mon} ${d.getUTCDate()}`; noWinter.style.display = ""; return;
        }
        if (liveTiles) { noWinter.textContent = "No clear photo lately: NASA snow map"; noWinter.style.display = ""; }
        return;
      }
      noWinter.textContent = "No winter photos here yet: NASA snow map";
      if (photos !== "winter") { noWinter.style.display = "none"; return; }
      const have = await loadWinterBlocks(), c = gl.getCenter(), n = 2048;
      const x = Math.floor((c.lng + 180) / 360 * n), y = Math.floor((1 - Math.asinh(Math.tan(c.lat * Math.PI / 180)) / Math.PI) / 2 * n);
      // Not said where the far-view photos of all of Canada cover the ground (up to zoom 13).
      const wide = gl.getZoom() < WIDE_TOP + 1 && hasWide(await loadWide(), 7, Math.floor(x / 16), Math.floor(y / 16));
      // Nor in a sharpened-only square (the mountains between ski spots, data/sharp-r2.json).
      const sharpHere = (await loadR2()).has(x + "/" + y);
      noWinter.style.display = photos === "winter" && have && !have.has(x + "/" + y) && !wide && !sharpHere ? "" : "none";
    };
    gl.on("moveend", winterHere);
    gl.on("movestart", () => { liveTiles = liveSnowy = 0; });
    gl.on("idle", () => { if (photos === "live") winterHere(); });
    gl.on("moveend", summerHere);
    summerHere();
    // A photo tile that still failed (see getBytes) is asked again once the map is still, up to 3 times, instead of
    // staying a flat blue-grey square in the ground (alex, 2026-10-26: big empty squares zoomed out and at Sutton).
    const tileTries = new Map();
    gl.on("idle", () => {
      if (!navigator.onLine) return;
      for (const id of ["satlo", "sat", "fill", "winwide", "winterlo", "winter", "live", "topo", "osm"]) {
        const m = gl.style?.tileManagers?.[id], tiles = m?._inViewTiles;
        if (!tiles || typeof m._reloadTile !== "function") continue;
        for (const t of tiles.getAllIds()) {
          if (tiles.getTileById(t)?.state !== "errored") continue;
          const k = id + t, n = tileTries.get(k) || 0;
          if (n >= 3) continue;
          if (tileTries.size > 2000) tileTries.clear();
          tileTries.set(k, n + 1);
          // Asked again as "loading", never "expired": an expired tile counts as drawable, and this one has no picture
          // yet, so every frame until it came in threw "Cannot read properties of undefined (reading 'bind')" in
          // MapLibre (usage page 2026-11-24: 16 times on a computer, Topo in 3D, OpenTopoMap tiles that failed once).
          // A retry that never ends (an answer with no picture leaves it "loading") would hold the map's idle forever:
          // after 20 s it counts as failed again, for the next try.
          setTimeout(() => {
            try {
              const tile = tiles.getTileById(t);
              if (tile?.state !== "errored") return;
              m._reloadTile(t, "loading");
              setTimeout(() => { try { if (tiles.getTileById(t) === tile && tile.state === "loading") { tile.state = "errored"; gl.triggerRepaint(); } } catch {} }, 20000);
            } catch {}
          }, 1000 * (n + 1));
        }
      }
    });
    // A photo button while the flat map is on Topo moves the flat map to the photos too (Satellite, or Winter in
    // Skiing), so both maps stay on one style and leaving 3D doesn't jump back to Topo.
    const offTopo = (k) => { if (MAPS[flatStyle()] && window.tfSetBasemap) window.tfSetBasemap(k, true); };
    // Satellite with or without names, as the Names switch in Layers has it (index.html satPick).
    const satKey = () => (window.tfSatPick ? window.tfSatPick() : "sathybrid");
    sumBtn.addEventListener("click", () => { offTopo(satKey()); setPhotos("sharp"); });
    winBtn.addEventListener("click", () => { offTopo("winter"); setPhotos("winter"); });
    liveBtn.addEventListener("click", () => { offTopo(ski() ? "winter" : satKey()); setPhotos("live"); });
    topoBtn.addEventListener("click", () => { if (window.tfSetBasemap) window.tfSetBasemap("topo", true); setPhotos("topo"); });
    // Map style in Layers, picked while in 3D: Topo is Topo here too; Satellite and Winter are the photos.
    document.getElementById("lmTiles")?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-base]");
      if (!b || !on) return;
      const k = b.dataset.base;
      if (MAPS[k]) setPhotos(MAPS[k]);
      else if (k === "winter") setPhotos("winter");
      else if (k === "sat" || k === "sathybrid") setPhotos(photos === "live" ? "live" : ski() ? "winter" : "sharp");
      else if (isMap(photos)) setPhotos(savedPhotos());
    });
    // MTB opens on Summer and Skiing on Winter, unless the person picked something else in that sport (before
    // 2026-10-25 Hunting and Fishing shared MTB's choice: that's where they start).
    const pick = () => setPhotos(MAPS[flatStyle()] || savedPhotos());
    new MutationObserver(pick).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    gl.addControl({ onAdd() { const d = document.createElement("div"); d.className = "maplibregl-ctrl maplibregl-ctrl-group";
      d.style.cssText += ";display:flex;position:relative;overflow:visible"; d.append(sumBtn, winBtn, liveBtn, topoBtn, noWinter);
      // Phones: only the picked one shows, as a small button (alex 2026-11-21: "crowded"); a tap on it shows the others,
      // a pick or a touch on the map folds them away again.
      if (PHONE) {
        d.classList.add("g3-styles");
        d.addEventListener("click", (e) => {
          if (d.classList.contains("open")) { setTimeout(() => d.classList.remove("open"), 0); return; }
          if (!e.target.closest("button")) return;
          e.preventDefault(); e.stopImmediatePropagation();
          d.classList.add("open");
        }, true);
        gl.on("touchstart", () => d.classList.remove("open"));
        gl.on("movestart", (e) => { if (e && e.originalEvent) d.classList.remove("open"); });   // a finger, not a follow or Flyover
      }
      return d; }, onRemove() {} }, "bottom-right");
    gl.once("styledata", pick);
    restoreHooks.push(pick);
    window.addEventListener("tf:basemap", pick);   // a new flat map style (Layers, or another sport's own): the same here
    window.addEventListener("tf:3d", (e) => { if (e.detail) pick(); });   // back in 3D: the flat map's style may have changed
    // "load" waits for every first tile, and imagery that fails to load can hold it back, so the
    // trails go on as soon as the style itself is ready.
    gl.on("styledata", () => { if (!drawn && gl.getSource("lines")) scheduleSync(); });
    gl.on("styleimagemissing", (e) => { if (/^tfpd:/.test(e.id)) pinImages([{ properties: { im: e.id } }]); });   // a pin's picture asked before it was made
    gl.on("moveend", (e) => { if (e.originalEvent) to2d(); else seenMoved(); });   // the person moved the 3D map
    // A turn or tilt stops where the finger lets go. MapLibre otherwise keeps turning the map (up to 179°)
    // and tilting it after release; a slide still glides on.
    const inertia = gl.handlers && gl.handlers._inertia;
    if (inertia && inertia._onMoveEnd) {
      const onMoveEnd = inertia._onMoveEnd;
      inertia._onMoveEnd = function () {
        const ease = onMoveEnd.apply(this, arguments);
        if (!ease) return ease;
        delete ease.bearing; delete ease.pitch; delete ease.roll;
        return ease.center || ease.zoom !== undefined ? ease : undefined;
      };
    }
    pivotOnPointer();
    // Gentler trackpad scrolling than MapLibre's own (made for flat maps): a swipe keeps sending scrolls for a second after
    // the fingers lift, each zooming in the same frame, so the 3D view lurched toward the ground (alex 2026-11-11). Half
    // the rate; a mouse wheel notch stays as it was.
    try { gl.scrollZoom.setZoomRate(1 / 200); } catch {}
    new ResizeObserver(() => gl.resize()).observe(box);

    // Taps go to the same Leaflet trail lines (opening the same details panel); anywhere else is a
    // click on the 2D map at that spot, which looks up the nearest trail just like it does in 2D.
    const near = (p, pad) => gl.queryRenderedFeatures([[p.x - pad, p.y - pad], [p.x + pad, p.y + pad]], { layers: ["hits"] });
    // MapLibre finds what's under a tap on the mountains by reading back a picture of the ground from the graphics
    // card, and on some screens that comes back empty (alex 2026-10-24: ski routes drawn on Blackcomb in 3D, taps did
    // nothing). So when it finds no line, the tap is checked against the lines themselves, put on the screen at their
    // heights: the closest one within TAP px. Only lines whose box is in view are measured.
    // airOnly: only lines drawn in the air (a lift's cable, lifts.js air3d), placed on the screen at their own height:
    // a tap on the cable over the valley finds the lift, ahead of what's on the ground under it.
    function nearestHit(p, pad, airOnly) {
      const v = gl.getBounds(), w = v.getWest(), e = v.getEast(), s = v.getSouth(), n = v.getNorth();
      let best = -1, bestD = pad * pad;
      const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      const at = (c) => (c[2] != null ? airPoint(c) : gl.project(c));
      hits.forEach((l, i) => {
        if (!l) return;
        if (airOnly && !hitParts[i].some((part) => part[0][2] != null)) return;
        const bb = l.getBounds && l.getBounds();
        if (!bb || !bb.isValid() || (!airOnly && (bb.getWest() > e || bb.getEast() < w || bb.getSouth() > n || bb.getNorth() < s))) return;   // (high up, a cable can show with the ground under it off screen)
        // Placing a point at its height takes time: first skip lines whose box is nowhere near the tap (its corners
        // can sit at other heights than the line, hence the margin). A line in the air is measured whole (a few lifts).
        if (!airOnly) {
          const c = gl.project(bb.getCenter()), half = Math.max(...[bb.getSouthWest(), bb.getNorthEast(), bb.getNorthWest(), bb.getSouthEast()].map((q) => dist(c, gl.project(q))));
          if (dist(c, p) > half + pad + 150) return;
        }
        for (const part of hitParts[i]) {
          if (!part.length || (part[0][2] != null) !== !!airOnly) continue;
          let a = at(part[0]);
          for (let j = 1; j < part.length; j++) {
            const b = at(part[j]), dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
            const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
            const ex = a.x + t * dx - p.x, ey = a.y + t * dy - p.y, d = ex * ex + ey * ey;
            if (d < bestD) { bestD = d; best = i; }
            nearestHit.d = Math.sqrt(bestD);
            a = b;
          }
        }
      });
      return best;
    }
    // The closest tappable dot within pad px of its edge, placed at its height on the mountains. Dots win over
    // lines: a hut sits on the routes that lead to it.
    function nearestDot(p, pad) {
      const v = gl.getBounds();
      let best = null, bestD = Infinity;
      for (const d of hitDots) {
        if (!v.contains(d.c)) continue;
        const st = pinState.get(d.l);
        if (st && st.hide) continue;   // in a group: its group's pin takes the tap
        const q = gl.project(d.c);
        if (st && st.shift) { q.x += st.shift.dx; q.y += st.shift.dy; }
        const dd = Math.hypot(q.x - p.x, q.y - p.y);
        if (dd <= d.r + pad && dd < bestD) { bestD = dd; best = d; }
      }
      return best;
    }
    // The last-drawn filled area with the tapped ground spot inside it (outer ring in, not in a hole).
    function areaAt(p) {
      const inRing = (ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [x1, y1] = ring[i], [x2, y2] = ring[j]; if ((y1 > p.lat) !== (y2 > p.lat) && p.lng < ((x2 - x1) * (p.lat - y1)) / (y2 - y1) + x1) c = !c; } return c; };
      for (let k = hitAreas.length - 1; k >= 0; k--) if (hitAreas[k].polys.some((pg) => inRing(pg[0]) && !pg.slice(1).some(inRing))) return hitAreas[k].l;
      return null;
    }
    const toLL = (lngLat) => L.latLng(lngLat.lat, lngLat.lng);
    // A point at its own height (metres above sea) on the screen, with the matrix the crisp lines were last drawn with.
    function airPoint(c) {
      const M = crispLayer.lastM, cv = gl.getCanvas();
      if (!M || !crispOn || crispShown) return gl.project(c);   // the crisp lines aren't drawing: the lift is on the ground
      const mx = (c[0] + 180) / 360, my = (1 - Math.log(Math.tan(Math.PI / 4 + (c[1] * Math.PI) / 360)) / Math.PI) / 2;
      const mz = (c[2] * ((gl.terrain && gl.terrain.exaggeration) || 1)) / (2 * Math.PI * 6371008.8 * Math.cos((c[1] * Math.PI) / 180));
      const x = M[0] * mx + M[4] * my + M[8] * mz + M[12], y = M[1] * mx + M[5] * my + M[9] * mz + M[13], w = M[3] * mx + M[7] * my + M[11] * mz + M[15];
      if (!(w > 0)) return { x: -1e6, y: -1e6 };
      return { x: ((x / w + 1) / 2) * cv.clientWidth, y: ((1 - y / w) / 2) * cv.clientHeight };
    }
    window.tf3dAirAt = (c) => airPoint(c);   // for tests: where a point in the air shows on the 3D map
    const skiPlanning = () => map.getContainer().classList.contains("sk-planning");
    gl.on("click", (e) => {
      // Planning a route: every tap is for the planner (a trail to pick or take out, or where you start), as in 2D.
      // Planning a ski tour (winter.js): a tap is a point there, except on a freeride or slackcountry line, which asks
      // whether to add the whole line (alex 2026-11-04: lift cards and line names popped up instead).
      if (skiPlanning()) {
        const latlng = toLL(e.lngLat), f = near(e.point, TAP)[0], layer = f ? hits[f.properties.i] : null;
        to2d();
        if (layer && layer.options && layer.options.planOffer) layer.fire("click", { latlng, originalEvent: e.originalEvent });
        else map.fire("click", { latlng, layerPoint: map.latLngToLayerPoint(latlng), containerPoint: map.latLngToContainerPoint(latlng), originalEvent: e.originalEvent, from3d: true });
        return;
      }
      if (window.tfPlan && window.tfPlan.planning && window.tfPlan.planning()) {
        const latlng = toLL(e.lngLat);
        to2d();
        map.fire("click", { latlng, layerPoint: map.latLngToLayerPoint(latlng), containerPoint: map.latLngToContainerPoint(latlng), originalEvent: e.originalEvent, from3d: true });
        return;
      }
      const dot = nearestDot(e.point, TAP);
      if (dot) { dot.l.fire("click", { latlng: dot.l.getLatLng(), originalEvent: e.originalEvent }); return; }
      // A lift drawn in the air (lifts.js air3d) takes a tap on its cable, unless a line on the ground is under the
      // finger and the cable only passes near it.
      nearestHit.d = Infinity;
      const inAir = airHits ? hits[nearestHit(e.point, TAP, true)] : null, airD = nearestHit.d;
      const f = near(e.point, TAP)[0], latlng = toLL(e.lngLat);
      const layer = inAir && (!f || airD <= 8) ? inAir : f ? hits[f.properties.i] : inAir || hits[nearestHit(e.point, TAP + 4)];
      const area = !layer && areaAt(e.lngLat);
      if (layer) layer.fire("click", { latlng, originalEvent: e.originalEvent });
      else if (area) area.fire("click", { latlng, originalEvent: e.originalEvent });   // a tap inside a filled area (a closed zone), as on the flat map
      else {
        to2d();
        map.fire("click", { latlng, layerPoint: map.latLngToLayerPoint(latlng), containerPoint: map.latLngToContainerPoint(latlng), originalEvent: e.originalEvent });
      }
    });
    const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12 });
    gl.on("movestart", () => tip.remove());
    gl.on("mousemove", (e) => {
      if (gl.isMoving() || (e.originalEvent && e.originalEvent.buttons)) return;   // turning or tilting: no trail names under the mouse
      if (skiPlanning()) { tip.remove(); gl.getCanvas().style.cursor = "crosshair"; return; }   // a tap there is a point of the tour
      const dot = nearestDot(e.point, 2), f = !dot && near(e.point, 6)[0], air = !dot && !f && airHits ? hits[nearestHit(e.point, 6, true)] : null;
      const layer = dot ? dot.l : f ? hits[f.properties.i] : air, t = layer && layer.getTooltip && layer.getTooltip();
      gl.getCanvas().style.cursor = layer ? "pointer" : "";
      if (t) tip.setLngLat(e.lngLat).setHTML(String(t.getContent())).addTo(gl); else tip.remove();
    });
    gl.getCanvas().addEventListener("mouseleave", () => tip.remove());
    // The mouse passing over a pin or name ("mouseover"/"mouseout" between things inside the map): MapLibre turns each
    // one into a map event and looks up the ground under the mouse for it, which with the mountains on means
    // reading a pixel back from the graphics card and waiting for it to finish drawing. While turning, the pins sweep
    // under the mouse, so this happened again and again and the turn stuck for 0.1-0.3 s at a time (alex's
    // recording, 2026-11-06; 15 of 16 s of main-thread time in a turn, measured). Nothing listens for those
    // map events, so crossings inside the map stop here, and all of them while the map moves or a button is held
    // (the mouse running over the map's own buttons mid-turn); really leaving or entering a still map gets through.
    const inner = gl.getCanvasContainer();
    const skipCrossing = (e) => {
      if (gl.isMoving() || e.buttons || (e.relatedTarget && inner.contains(e.relatedTarget) && inner.contains(e.target))) e.stopPropagation();
    };
    inner.addEventListener("mouseover", skipCrossing, true);
    inner.addEventListener("mouseout", skipCrossing, true);
    // The same ground lookup ran on every mouse move and every finger move too. Each one made MapLibre draw the
    // mountains twice more off screen (for the depth and the ground under the pointer) and then wait for the graphics
    // card to finish all its drawing before going on: with a finger on a phone, 59 such waits in a 30-move drag,
    // 5 now (headless test, 2026-11-11; see also spreadPaints). Nothing needs that ground while the map moves (the trail-name tip under the mouse waits
    // for a still map, and no finger-move map event is listened to), so it's skipped then. Panning, turning and
    // tilting don't use these map events: they keep their own (MapLibre's handlers, untouched).
    // MapLibre internals (pinned 5.24.1): any surprise leaves MapLibre as it is.
    try {
      const byId = gl.handlers && gl.handlers._handlersById, mapEv = byId && byId.mapEvent, hover = byId && byId.blockableMapEvent;
      if (hover && typeof hover.mousemove === "function") {
        const move = hover.mousemove;
        // On a computer the mouse also runs over a still map on its way to the next drag, and each of those moves read
        // the ground back from the graphics card too (alex 2026-11-25 recording: the catches came as a drag began).
        // The trail-name tip is the only thing listening, so on a computer it now waits until the mouse rests for a
        // moment (80 ms): one lookup when the mouse stops instead of one per move.
        // A tip shown stays while the mouse stays near it; moved further off, it goes at once (and comes back at rest).
        // A mouse that stopped while the map was still gliding gets its lookup once the map stops.
        let rest = 0, last = null, shownAt = null, self = hover;
        const calm = (e) => !gl.isMoving() && !(e && e.buttons);
        const look = () => { const ev = last; last = null; if (ev && calm(ev) && gl.getCanvasContainer().isConnected) { shownAt = [ev.clientX, ev.clientY]; move.call(self, ev); } };
        const drop = () => { clearTimeout(rest); last = null; };
        hover.mousemove = PHONE
          ? function (e) { if (!calm(e)) return; return move.apply(this, arguments); }
          : function (e) {
            clearTimeout(rest); self = this;
            if (!gl.listens("mousemove") || (e && e.buttons)) { last = null; return; }
            last = e;
            if (shownAt && e && Math.hypot(e.clientX - shownAt[0], e.clientY - shownAt[1]) > 8) { shownAt = null; tip.remove(); gl.getCanvas().style.cursor = ""; }
            if (calm(e)) rest = setTimeout(look, 80);
          };
        gl.on("movestart", () => { clearTimeout(rest); });
        gl.on("moveend", () => { if (!PHONE && last) { clearTimeout(rest); rest = setTimeout(look, 80); } });
        for (const t of ["mousedown", "mouseleave"]) gl.getCanvasContainer().addEventListener(t, drop, true);
      }
      if (mapEv && typeof mapEv.touchmove === "function") {
        const move = mapEv.touchmove;
        mapEv.touchmove = function () { if (gl.listens("touchmove")) return move.apply(this, arguments); };
      }
      // And at both ends of every mouse drag (alex 2026-11-25, third computer recording: the turn still caught for
      // 0.1-0.3 s, mostly as a new drag began): MapLibre made a map event for the button going down, the button coming
      // up, the right-click menu (a right-drag turn) and the mouse coming over the map, and each one read the ground
      // under the mouse back from the graphics card (an extra off-screen drawing of the mountains, then a wait for the
      // card to finish everything). Nothing in the app listens for those four (clicks and double-clicks still come):
      // they're made only when something does.
      for (const k of ["mousedown", "mouseup", "mouseover", "mouseout"]) {
        const f = mapEv && mapEv[k];
        // (A skipped button press still notes where it went down: a click after a drag is no click.)
        if (typeof f === "function") mapEv[k] = function (e, p) { if (gl.listens(e && e.type ? e.type : k)) return f.apply(this, arguments); if (k === "mousedown") this._mousedownPos = p; };
      }
      if (hover && typeof hover.contextmenu === "function" && typeof hover.mouseup === "function") {
        const menu = hover.contextmenu, up = hover.mouseup;
        hover.contextmenu = function () { if (gl.listens("contextmenu")) return menu.apply(this, arguments); };
        hover.mouseup = function () { if (!gl.listens("contextmenu")) delete this._contextMenuEvent; return up.apply(this, arguments); };
      }
    } catch {}
  }

  // Each sport opens on the map it was last left on, 3D or flat, also after the app is closed. Skiing starts on 3D
  // (alex 2026-10-24: "when you enter in skiing mode make that the 3d map come up by default"); MTB starts flat (alex
  // 2026-10-27: "make the 2d map by default for the mtb mode"); the other sports start on the old shared "map3d" choice
  // until they're switched once.
  const saved3d = (s) => { const v = bySport("map3dBy", s); return typeof v === "boolean" ? v : s === "ski" ? true : s === "mtb" ? false : store.get("map3d", false); };
  const FLAT_SLEEP_MS = 10000;
  const heavyFlat = () => {
    if (document.body.classList.contains("sport-moto")) return true;
    let h = false;
    try { map.eachLayer((l) => { if (l._glMap !== undefined) h = true; }); } catch {}
    return h;
  };
  let flatSleepT = 0;
  let want3d = null, claimTok = 0;   // last asked for, so a switch back to 2D while the 3D library loads isn't undone when it arrives
  const inApp = () => { const C = window.Capacitor; return !!(C && C.isNativePlatform && C.isNativePlatform()); };
  function set3d(want, auto) {
    // An iPhone app build with native 3D for everything: no web 3D map on it (native-map.js tfNative3d).
    if (!want) { claimTok++; window.tf3dAsked = 0; }   // (an open given up while the library loads isn't timed into the next one)
    // In the phone apps native-map.js, loaded just after this file, answers first: 3D asked for while the page is still
    // loading (a sport reopening in 3D) waits for it, so a full native iPhone build can't get the web 3D map at start.
    if (want && !on && !window.tfNative3d && inApp() && document.readyState === "loading") {
      const tok = ++claimTok, s0 = sportNow();
      document.addEventListener("DOMContentLoaded", () => { if (tok === claimTok && sportNow() === s0) set3d(true, auto); }, { once: true });
      want3d = false; syncBtn(); return;
    }
    if (want && !on && window.tfNative3d && window.tfNative3d.claim) {
      // retry: asked again once this build's native features are known, unless 2D or another sport was picked since.
      const tok = ++claimTok, s0 = sportNow();
      if (window.tfNative3d.claim(!!auto, () => { if (tok === claimTok && sportNow() === s0) set3d(true, auto); })) { want3d = false; syncBtn(); return; }
    }
    want3d = want;
    if (want === on) { syncBtn(); return; }
    if (want) warmCentre();
    if (want && !on && !window.tf3dAsked) window.tf3dAsked = performance.now();   // (this open's wait for the library and the map, below)
    if (want && !window.maplibregl) {
      btn.textContent = "⛰ Loading 3D…";
      loadLib().then(() => { if (want3d) set3d(true, auto); }, () => { window.tf3dAsked = 0; btn.textContent = "⛰ 3D unavailable"; setTimeout(syncBtn, 3000); });
      return;
    }
    on = want; mark(on);
    clearTimeout(flatSleepT);
    if (on) { since3d = Date.now(); resumes = 0; }
    if (!auto) { bySport("map3dBy", sportNow(), on); if (on) crashed = false; }
    map.getContainer().classList.toggle("is3d", on);
    map.getContainer().parentElement.classList.toggle("is3d", on);   // hides the 2D map style menu
    // Back to 2D, the flat map's lines are drawn again just after the 3D map is hidden, not in the same moment: in
    // Adventure moto (thousands of roads) the tap froze the screen ~1.3 s on a slowed phone (deep test, 2026-11-09).
    if (on) { rest2d(true); window.dispatchEvent(new CustomEvent("tf:3d", { detail: true })); }
    if (on) {
      if (!gl) build();
      else { wake3d(); box.hidden = false; gl.resize(); const c = map.getCenter(); syncing++; gl.jumpTo({ center: [c.lng, c.lat], zoom: map.getZoom() - 1, bearing: bearing2d(), pitch: 0 }); syncing--; tiltUp(); }
      syncData(); keepView(); pins3dSoon();   // (the flat map's pins, copied for this 3D view)
    } else if (box) {
      pins3dOff();   // back on the flat map: its own pins show again, their 3D copies and popup go
      if (gl) tilt = Math.max(gl.getPitch(), 30);
      box.hidden = true; lighten();
      // Phones: a little while on the flat map and the hidden 3D map gives back ALL its memory, like going to the
      // background (sleep3d). lighten() alone left ~120-160 MB of graphics memory and the 3D map's tiles held while
      // the flat map was used; the usage page showed crashes on the flat map's tabs (MTB Find and Plus, Hunting Saved
      // and More) after 3D had been on (alex 2026-11-09). Tapping ⛰ 3D again rebuilds it (a second or two).
      clearTimeout(flatSleepT);
      if (PHONE) flatSleepT = setTimeout(() => { if (on) return; sleep3d(); setTimeout(() => { if (!on) stopPhotoWorkers(); }, 1000); }, FLAT_SLEEP_MS);
    }
    if (!on) {
      window.tf3dLeftAt = Date.now();   // usage.js: a crash in the next seconds is "flat map just after 3D"
      const flatBack = () => { if (on) return; rest2d(false); window.dispatchEvent(new CustomEvent("tf:3d", { detail: false })); };
      // A phone going back to a heavy flat map (Adventure moto's thousands of roads, or a flat map drawn by its own
      // graphics context: vector style, lake depths) lets the 3D map's memory go FIRST, then draws the flat map: the
      // flat map's lines and road tiles all came back while the hidden 3D map still held its ~400 MB, and the iPhone
      // app died there twice (usage page, Adventure moto Roads tab, alex 2026-11-16). Tapping ⛰ 3D again then
      // rebuilds it (a second or two) instead of showing it at once.
      if (PHONE && gl && !slept && heavyFlat()) {
        clearTimeout(flatSleepT);
        let done = false;
        const go = () => { if (done) return; done = true; requestAnimationFrame(() => setTimeout(flatBack, 0)); setTimeout(() => { if (!on) stopPhotoWorkers(); }, 1000); };
        gl.once("webglcontextlost", go); setTimeout(go, 300);
        sleep3d();
      } else requestAnimationFrame(() => setTimeout(flatBack, 0));
    }
    syncBtn();
  }
  function syncBtn() {
    btn.textContent = on ? "▭ 2D map" : "⛰ 3D";
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
    btn.title = on ? "Back to the flat map" : "Satellite photos over the real mountains, with the same trails";
  }
  btn.addEventListener("click", () => set3d(!on));
  syncBtn();
  // Tilt for 3D (alex 2026-11-17: "could we add the option if you tilt in the 2d map it turn 3d?"): two fingers slid up
  // on the flat map (rotate.js), or a right-drag / Ctrl+drag up with a mouse, opens 3D like the ⛰ 3D button, and the
  // 3D map then tilts up as usual. On unless turned off in Layers; kept on this device.
  const tiltBtn = document.getElementById("tilt3dBtn");
  const tiltOn = () => store.get("tilt3d", true) !== false;
  const syncTilt = () => { if (!tiltBtn) return; const v = tiltOn(); tiltBtn.setAttribute("aria-pressed", String(v)); tiltBtn.classList.toggle("on", v); };
  if (tiltBtn) tiltBtn.addEventListener("click", () => { store.set("tilt3d", !tiltOn()); syncTilt(); });
  syncTilt();
  window.tfTilt3d = { ok: () => !on && tiltOn(), go: () => { if (!on) set3d(true); } };
  // The crash guard wins: if the page died in 3D, this visit opens every sport flat until ⛰ 3D is tapped.
  let sport = null;
  // A first open's welcome (welcome.js) is up over the map, which still shows all of BC: Skiing's 3D waits for it to
  // close (and for the map to move to the person, if they allowed it). Opened behind the welcome it downloaded ~7 MB
  // of mountain heights for the whole province, then all over again near the person: ~20 s on a phone's 4G before
  // the mountains showed (alex 2026-11-09: "i showed my app to people and it ... took so long to load").
  let afterWelcome = false;
  const welcomeUp = () => !!(window.tfWelcome && window.tfWelcome.pending);
  const auto3d = (s) => {
    const want = !crashed && saved3d(s);
    if (want && !on && welcomeUp()) {
      if (!afterWelcome) { afterWelcome = true; document.addEventListener("tf:welcomed", () => { afterWelcome = false; setTimeout(() => auto3d(sportNow()), 400); }, { once: true }); }
      return;
    }
    set3d(want, true);
  };
  window.addEventListener("tf:sport", (e) => {
    const s = e.detail, was = sport;
    sport = s;
    if (s === was) return;
    auto3d(s);
  });
  // Hidden or closed normally: not a crash. Back on screen in 3D: watch again.
  document.addEventListener("visibilitychange", () => {
    const shown = document.visibilityState === "visible";
    mark(on && shown);
    if (!shown) { lighten(); sleep3d(); }
    else if (on) { resumes++; wake3d(); }
  });
  addEventListener("pagehide", () => mark(false));
  addEventListener("pageshow", () => mark(on));
  if (crashed) {
    bySport("map3dBy", sportNow(), false);   // the sport it died in reopens flat next time too, until 3D is picked again
    // Back where the 3D map was, once the page has set its first view, and say what happened.
    const back = () => {
      if (Array.isArray(crashView) && crashView.every(Number.isFinite) && !/^#(trail|route|pin)=/.test(location.hash)) map.setView([crashView[0], crashView[1]], Math.round(crashView[2]), { animate: false });
      if (window.tfToast) window.tfToast("3D ran out of memory: back on the flat map here. Tap 3D to return.");
    };
    if (document.readyState === "complete") setTimeout(back, 0); else addEventListener("load", () => setTimeout(back, 0), { once: true });
  }
  else if (saved3d(sportNow())) auto3d(sportNow());
})();
