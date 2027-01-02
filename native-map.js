// Native map (test), inside the phone apps only, in MTB: Layers > "Native map (test)" opens the trail map drawn by the
// phone itself (MapLibre Native, the TrailMap plugin in ios-app/plugins/TrailMap, and in android-app/plugins/TrailMap
// since 2026-11-21: alex wanted native 3D on Android too) instead of this page, to feel whether
// it pans and zooms smoother (alex 2026-10-30, Upgrade 3 of the review). It shows what the flat map shows (trails, their
// colours and dashes, the dots), copied the way map3d.js copies them for 3D. As it moves, this page's map follows out of
// sight so the trails there load, and they're sent again. Tapping a trail shows its name; "Details" comes back here and
// opens that trail, as a tap on it here would. On the website, and in app builds without the plugin, this file does nothing.
// Only alex sees the button (go-public checklist item 25, Apple rule 2.2: no test features for the public). friends.js
// keeps "tf-admin" = "1" on alex's devices and fires "tf:admin" when that changes.
// "Native 3D (test)" next to it (alex 2026-11-16, "Small native 3D trial") opens the same screen in 3D: satellite photos
// over the mountains, tilted, with the same trails, to feel whether a 3D map drawn by the iPhone turns smoother than the
// web one. Photos and trails only, in every sport, also alex only. Needs an app build with the 3D engine (TrailMap's
// MapLibre with terrain); in older builds it opens flat. In Skiing it also has the Winter map (last winter's photos),
// first in its list, and opens on it when the page's map is on Winter (alex 2026-11-20: "can we have the Winter map like
// that?"); app builds before that show Satellite.
// "Native for viewing, web for tools" (alex 2026-11-20): on alex's iPhone, tapping the map's 3D button opens this native
// 3D for looking around, unless a layer only the web 3D map draws is on (avalanche; before a build with native-ground.js's
// layers, also slope angles and the other ground layers, elevation lines, sun and shade): then the web 3D map opens as before, so avalanche ratings are only ever
// drawn by one piece of code (avalanche-exact). The native screen's "Layers" button goes to the web 3D map at the same
// spot with its Layers open, for turning those on. Other ways into 3D (a tour, a plan, the app reopening in 3D) keep
// opening the web 3D map. Only alex for now; the "(test)" label goes once friends have tried it.
// Since 2026-11-21 (alex: the last step of the plan), on an iPhone app build that draws everything natively, native 3D
// is the only 3D map for everyone, with no "(test)" label and no web 3D map (FULL, tfNative3d below).
(() => {
  "use strict";
  const C = window.Capacitor, map = window.tfLeaflet, L = window.L;
  if (!C || !C.isNativePlatform || !C.isNativePlatform() || !map || !L) return;
  if (C.isPluginAvailable && !C.isPluginAvailable("TrailMap")) return;
  const TrailMap = C.registerPlugin ? C.registerPlugin("TrailMap") : (C.Plugins || {}).TrailMap;
  const tools = document.getElementById("offlineBtn");
  if (!TrailMap || !tools) return;

  const btn = document.createElement("button");
  btn.type = "button"; btn.id = "nativeMapBtn";
  btn.title = "Try the map drawn by the phone itself: does it move smoother?";
  btn.textContent = "Native map";
  const btn3d = document.createElement("button");
  btn3d.type = "button"; btn3d.id = "native3dBtn";
  btn3d.title = "Try the 3D map drawn by the phone itself: does it turn and tilt smoother?";
  btn3d.textContent = "Native 3D";
  tools.after(btn, btn3d);
  const isAdmin = () => { try { return localStorage.getItem("tf-admin") === "1"; } catch { return false; } };
  btn.hidden = btn3d.hidden = !isAdmin();
  window.addEventListener("tf:admin", () => { btn.hidden = btn3d.hidden = !isAdmin(); });
  const css = document.createElement("style");
  css.textContent = "body.sport-alt #nativeMapBtn, #nativeMapBtn[hidden], #native3dBtn[hidden] { display: none !important; }";   // 2D: MTB only; both alex only
  document.head.append(css);

  let open = false, hits = new Map(), pending = 0;
  // A sport switch timed by the native map (NativeTiming, below): when the sport was picked, and its mark not sent yet.
  // switchN numbers the switches (a late answer is never counted for the next one); switchTaps: tap time and whether the
  // mark went out with trails (false: the 1.5 s wait, no trail change) by number.
  let switchAt = 0, switchWait = 0, switchN = 0;
  const switchTaps = new Map();
  // Into or out of Skiing, and from a sport on the flat map, the phone's own map closes and opens again (oneMapSync), so
  // no "timing" mark ever comes back: that open's own answer is the switch's time (alex's iPhone 2026-12-23: 9 switches,
  // no row). pickedAt: the sport tapped, until a map took it; menuGone: when the menu over the map closed; bySwitch: the
  // open about to be asked comes from the page itself.
  // leftAt: when the app was last left (the wait for its return is no drawing time).
  let pickedAt = 0, menuGone = 0, bySwitch = false, leftAt = 0;
  document.addEventListener("visibilitychange", () => { if (document.hidden) leftAt = Date.now(); });
  // ---------- the flat map's lines rest while the native map covers it ----------
  // Hidden under (or behind) the native map, the flat map kept redrawing its trail lines as if they were on screen: in
  // Skiing 4 screen-size line canvases, after every move, none of it seen (page test, 2026-11-27). They rest as under the
  // web 3D map (map3d.js tfRestFlat); the trail lines, pins and taps this file sends don't use the canvases. shown: the
  // native map has opened and covers it; once it closes the lines are drawn once, where it was. Where native 3D opens
  // over the page as its own screen (older builds: see "und" below), the page shows at times (native-tools.js, tfNative.aside):
  // the native screen steps aside for a sheet of the page's, or a tool's bars take some of the screen and the page shows
  // there. The lines draw meanwhile.
  // Its map pictures rest too while the native map moves (moving), and load once it has been still STILL_MS: following
  // every move they downloaded pictures nobody saw (page test, 12 moves: MTB 2 MB, Skiing 2.7 MB, Moto 9 MB with ADV
  // topo's heights), while loading them when it stops keeps the flat map ready for the native map's own Back.
  const STILL_MS = 2000;
  // around: the page shows around the native screen, as of aside()'s own timer (a move or a stop in between keeps it).
  let shown = false, aside = false, around = false, asideT = 0, moving = false, stillT = 0;
  const rest = () => { try { if (window.tfRestFlat) window.tfRestFlat(open && shown && (under || !around), moving, open && !shown && underAsk); } catch {} };
  const moved = () => {
    clearTimeout(stillT);
    stillT = setTimeout(() => { moving = false; rest(); }, STILL_MS);
    if (!moving) { moving = true; rest(); }
  };
  // ---------- native 3D features, one file each (ios-app/.../NativeLayers.swift) ----------
  // A feature's page side (its own native-xxx.js) registers what it sends: window.tfNative.addLayer(key, get), where
  // get() returns its data as text (or null for nothing); it's sent with the 3D screen's opening, and again with
  // window.tfNative.send(key) whenever it changes while the screen is open. Load those files after this one, and guard
  // the call (window.tfNative && window.tfNative.addLayer) so an older cached copy of this file can't break them.
  // A feature's card (showFeatureCard in Swift) with Details pressed comes back as "closed" with feature: key and
  // open: the feature's own number; addLayer's third argument, onDetails(n, latlng), opens it here. tfNative.on(name, fn)
  // listens to a feature's own events from the native screen.
  // tfNative.skip(fn): fn(layer) true for a layer a feature sends itself (a tool's route, track or sight line,
  // native-tools.js): it's left out of the trails here. tfNative.hit(i): the trail whose Leaflet number is i, among those
  // around the view sent last (i is that number on every trail with its own tap here).
  const feats = new Map(), details = new Map(), skips = [];
  // Android (android-app/plugins/TrailMap, since 2026-11-21) gets its native 3D features one at a time: draws(key) says
  // whether this build draws a feature itself (TrailMap.features). On Android, nothing is worked out or sent for a
  // feature it doesn't draw, and what that feature would draw stays in the trails sent here. On the iPhone, always true
  // (as before: an older build ignores keys it doesn't know).
  const android = !!(C.getPlatform && C.getPlatform() === "android");
  const draws = (key) => !android || (!!nativeKeys && nativeKeys.has(String(key)));
  // A skip belongs to the feature that draws those layers itself (native-tools.js: "tools").
  const skipped = (l) => skips.some((s) => { try { return draws(s.key) && s.fn(l); } catch { return false; } });
  // A sport whose data lives inside its own file registers from there instead (hunting.js: "hunt").
  let open3d = false;
  // The native map is (or is being opened) under the page: the page's own colour keys (Skiing's #skBars) show over it,
  // so native-ground.js doesn't send them as the native map's own keys too (two keys for one layer, 2026-11-27).
  let underAsk = false;
  const featureData = (threeD) => {
    const out = {};
    if (!threeD) return out;
    for (const [k, get] of feats) { if (!draws(k)) continue; try { const d = get(); if (d != null) out[k] = String(d); } catch {} }
    return out;
  };
  window.tfNative = {
    addLayer(key, get, onDetails) {
      const late = !feats.has(String(key));
      if (typeof get === "function") feats.set(String(key), get);
      if (late) setTimeout(() => window.tfNative.send(key), 0);   // the app's opening map can go out before a later file is here
      if (typeof onDetails === "function") details.set(String(key), onDetails);
    },
    send(key) {
      const get = feats.get(String(key));
      if (!open || !open3d || !get || !TrailMap.layer || !draws(key)) return;
      let d = null; try { d = get(); } catch {}
      if (d != null) TrailMap.layer({ key: String(key), data: String(d) }).catch(() => {});
    },
    isOpen: () => open && open3d,
    // Whether this app build draws a feature (its key, TrailMap.features): false until the build has said.
    has: (key) => !!nativeKeys && nativeKeys.has(String(key)),
    // aside(on): the page shows around the native screen over it (a sheet of the page's, a tool's bars), or no more
    // (native-tools.js). The lines wake once the state that moves the native screen has gone (a full redraw can take a
    // moment), and rest again once that screen has faded back in (0.2 s).
    aside(on) {
      if (aside === !!on) return;
      aside = !!on;
      clearTimeout(asideT);
      asideT = setTimeout(() => { around = aside; rest(); }, aside ? 0 : 400);
    },
    // For a feature that talks with its native side (native-ground.js): its events from the 3D screen, and data sent
    // without waiting for its get().
    on(name, fn) { if (typeof fn === "function") TrailMap.addListener(String(name), (e) => { try { fn(e || {}); } catch {} }); },
    post(key, data) { if (open && open3d && TrailMap.layer && draws(key)) TrailMap.layer({ key: String(key), data: String(data) }).catch(() => {}); },
    // "Details" on a feature's own card (one it showed with open -1, at its own spot): fn({ tapLat, tapLon }) opens
    // it on the page and returns true; otherwise the page opens what's at that spot, as for a trail.
    onDetails(fn) { if (typeof fn === "function") detailFns.push(fn); },
    // has(key): this app build draws that feature itself (TrailMap.features; older builds have no such call).
    has: (key) => !!nativeKeys && nativeKeys.has(String(key)),
    // pageKeys(): the page's own map keys show over the native map (it's under the page), so it needs none of its own.
    pageKeys: () => underAsk,
    // shownNow(): the native map has shown (not only been asked for).
    shownNow: () => shown,
    // base(): the style the native map was last sent ("winter", "sat", "vector"...).
    base: () => nativeBase,
    // adv(): ADV topo is what the native map shows in Map's place (native-contours.js adds its elevation lines).
    adv: () => nativeBase === "osm" && drawnSig.startsWith("adv"),
    // draws(key): whether to send this feature's data at all (see draws above); a feature's page side checks it before
    // work done only for the native screen.
    draws,
    // full(): this app build draws everything natively (iPhone from build 150, Android from ANDROID_FULL), so native 3D
    // is its only 3D map (no web 3D on it).
    full: () => fullNative(),
    // moveWait(ms): how long the page waits after the native map moves before sending the trails again (500 ms); a
    // Flyover moves it every second, so it waits longer meanwhile. Nothing: back to 500.
    moveWait(ms) { moveWait = ms > 0 ? ms : 500; flySport = moveWait > 500 ? sportNow() : null; },
    skip(fn, key = "tools") { if (typeof fn === "function") skips.push({ fn, key: String(key) }); },
    hit: (i) => hits.get(i) || null,
    // pageGoes(): the page is about to move its map to show something (a picked trail above its card): that move goes
    // to the native map even right after a tap (whose own moves, a popup making room, are held back for a moment).
    pageGoes() { quietUntil = 0; },
    // frame(b, { left, force }): a picked trail's box shown above the phone's sheet on the native map (see frame below).
    frame: (b, o) => frame(b, o),
    // trails(): the trails the native map is given now, whole (the phone test checks a trailDiff build ends up the same).
    trails: () => whole(collect(false)),
    // backOut(): Android's Back with nothing of the page's left to close (native.js): native 3D under the page closes its
    // own card if one shows, else goes back to the flat map (true), as the 2D button does.
    // On the one map (Winter, below): flat is the 2D map, so Back goes on as on the flat map; tipped, Back tips it down.
    backOut: () => {
      if (!open || !under) return false;
      if (canFlat() && !cardUp && !tipped) return false;
      if (canFlat() && !cardUp && oneMap()) { tip(false); return true; }
      TrailMap.layer({ key: "under", data: JSON.stringify({ back: true }) }).catch(() => {}); return true;
    },
  };
  const detailFns = [];
  let nativeKeys = null, moveWait = 500, keysWait = [], flySport = null;   // flySport: the sport a Flyover started in, while it flies
  // Android: the app's build number (versionCode, the "Android app" run), known a moment after the page opens.
  let appBuild = android ? null : 0;
  const ready = () => !!nativeKeys && appBuild !== null;
  // When the app opens, in ms from the start of the page: this script, the app's answer on what it can draw, the map asked
  // for. In alex's own usage log, to see on the phone what the sharp map waits for (2026-12-30).
  // stuck: the longest time the page did nothing else until then, and all of them together (alex's recording on LTE,
  // 2026-12-30 6:51 PM: 5.5 s to a sharp map, the page standing still for half a second at a time).
  const startAt = { script: Math.round(performance.now()), keys: 0, asked: 0, stuck: 0, late: 0 };
  let beat = performance.now();
  const beats = setInterval(() => { const n = performance.now(), l = Math.round(n - beat - 50); beat = n; if (l > 50) { startAt.late += l; startAt.stuck = Math.max(startAt.stuck, l); } if (n > 10000) clearInterval(beats); }, 50);
  const flush = () => { if (!ready()) return; const w = keysWait; keysWait = []; w.forEach((f) => { try { f(); } catch {} }); };
  // What the app answered last time is taken at once, and the map asked for with it; today's answer takes its place as soon
  // as it comes (it is the same one until the app is updated; only from a build
  // that opens the map from above, the one thing it is kept for). alex's iPhone in Low Power Mode, 2027-01-01: the phone's map
  // was asked for 1.4 to 1.5 s after the page began, part of it only waiting for this answer.
  let leftGone = false;   // a map left from before this page loaded is gone (the end of this file)
  const KEPT = "tf:nativeKeys";
  let asked = false, built = !android;   // today's answers are in
  const keep = () => { if (asked && built && nativeKeys.size) try { localStorage.setItem(KEPT, JSON.stringify({ k: [...nativeKeys], b: appBuild })); } catch {} };
  try { const was = JSON.parse(localStorage.getItem(KEPT) || "null"); if (was && Array.isArray(was.k) && was.k.includes("flat") && (!android || was.b > 0)) { nativeKeys = new Set(was.k); if (android) appBuild = was.b; } } catch {}
  const keysIn = (k) => { nativeKeys = k; asked = true; startAt.keys = startAt.keys || Math.round(performance.now()); keep(); flush(); };
  const buildIn = (b) => { if (b > 0 || !appBuild) appBuild = b > 0 ? b : 0; built = b > 0; keep(); flush(); };
  try { Promise.resolve(TrailMap.features()).then((r) => keysIn(new Set((r && r.keys) || [])), () => keysIn(nativeKeys || new Set())); } catch { keysIn(nativeKeys || new Set()); }
  if (android) {
    try {
      const A = C.registerPlugin ? C.registerPlugin("App") : (C.Plugins || {}).App;
      const ask = () => Promise.resolve(A && A.getInfo ? A.getInfo() : null).then((i) => { const n = parseInt(i && i.build, 10) || 0; if (n > 0 || appBuild === null) buildIn(n); }, () => { if (appBuild === null) buildIn(0); });
      ask();
      // A slow answer is not an old build. The Signal test, 2026-12-14: on a cold start the app's answer came after 2 s,
      // the page took it for an old build and opened the web 3D map. Asked again at 2 s; only after 15 s with no answer
      // at all does the page go the old builds' way (never a dead 3D button). Meanwhile 3D waits (claim() below).
      setTimeout(() => { if (!built) ask(); }, 2000);
      setTimeout(() => { if (appBuild === null) buildIn(0); }, 15000);
    } catch { buildIn(0); }
  }
  // Native 3D for every iPhone tester, and no web 3D map on the iPhone (alex 2026-11-21, the last step of the native 3D
  // plan): only on an app build that draws every 3D feature itself (these keys, NativeLayers.all). Older builds keep the
  // web 3D map (and alex's own "native for viewing" as before) until they're updated.
  // Android testers too, from build ANDROID_FULL on (alex 2026-12-07, after Pixel, Samsung and Xiaomi phones in Firebase
  // Test Lab opened native 3D in every sport, Battery Saver included): older Android builds keep the web 3D map. Never
  // raise ANDROID_FULL: Android builds already on phones would go back to the web 3D map.
  // Never add a key to FULL: every iPhone build already on phones (150 and later) would lack it and go back to the web
  // 3D map after a website update. A newer native feature shows in native 3D from the build that has it (has(key) tells
  // the page). The phone test fails if FULL asks for more than build 150 has, or if NativeLayers.swift drops one.
  const FULL = ["avy", "fish", "flyover", "ground", "hunt", "moto", "offline", "pins", "radar", "search", "smoke", "tools"];
  const ios = !!(C.getPlatform && C.getPlatform() === "ios");
  const ANDROID_FULL = 293;
  const fullNative = () => (ios || (android && appBuild >= ANDROID_FULL)) && ready() && FULL.every((k) => nativeKeys.has(k));
  const nativeOn = () => isAdmin() || fullNative();
  const ll = (p) => [Math.round(p.lng * 1e5) / 1e5, Math.round(p.lat * 1e5) / 1e5];
  // Leaflet dashes are in pixels, MapLibre's in line widths; round-capped dots (unofficial trails) stay dots.
  // In 3D, lines are a little bolder than on the flat map and dots closer together, as on the web 3D map (map3d.js
  // LINE_SCALE, DOT_STEP), so they read against the photos; the iPhone draws the dots bigger, on a dark band.
  const LINE_SCALE = 1.15, DOT_STEP = 2.2;
  const dashKey = (d, w) => {
    const n = String(d).trim().split(/[\s,]+/).map(Number);
    if (n.length === 2 && n[0] <= 1) return "0," + (open3d ? DOT_STEP : Math.max(0.1, (n[0] + n[1]) / Math.max(w, 1))).toFixed(2);
    return n.map((x) => Math.max(0.1, x / Math.max(w, 1)).toFixed(2)).join(",");
  };
  // The name written along a line in native 3D (lb): only a line's own label, as on the web 3D map (map3d.js), and MTB
  // trail names stay off it in the other sports (alex 2026-11-02: bike trail names over Whistler read as clutter).
  const label = (l) => {
    const o = l.options, pane = o.renderer && o.renderer.options.pane;
    if (!o.label || (document.body.classList.contains("sport-alt") && /^(allTrails|boxTrails|newTrails)$/.test(pane || ""))) return "";
    return String(o.label);
  };
  const nameOf = (l) => {
    if (l.options.label) return String(l.options.label);
    const t = l.getTooltip && l.getTooltip();
    if (!t) return "";
    const d = document.createElement("div"); d.innerHTML = String(t.getContent());
    const n = d.textContent.trim();
    // A trail with no name of its own ("Unnamed path", "Possible unmapped trail") in the app's language: native 3D's card
    // showed them in English in French (MTB bug hunt E8, 2026-12-18). A trail's own name is never translated.
    return /^(Unnamed [a-z_]+|Possible unmapped trail)$/.test(n) && window.tfLang && window.tfLang.t ? window.tfLang.t(n) : n;
  };

  // What the flat map shows around the view (2 screens each way), for the native map: one GeoJSON feature per layer,
  // under its Leaflet number (k; i too when it has its own tap here, tfNative.hit). Each layer's feature text is kept
  // and made again only when the layer changed (its look, its points, its name, 2D/3D: points are told apart by their
  // array, count and bounds, so a line's points change through setLatLngs / addLatLng, never one edited in place), so a move that brings a few new
  // trails into the box costs only those few (alex 2026-12-11: a move sent the whole 0.7-1.5 MB again).
  const made = new WeakMap();
  const points = (a) => (!a.length || !Array.isArray(a[0]) ? a.length : a.reduce((n, x) => n + points(x), 0));
  // This lift is in the air on the phone now (native-air-lifts.js: not when cut by its block limit or out of its box, and
  // none for a while after a memory warning). z: the line's air3d.
  const airShown = (z) => (window.tfLiftAirShown ? !!window.tfLiftAirShown(z) : true);
  // A trail's card is open: the other trail lines fade, as on the flat map (index.html .trail-focus: its trail panes at
  // 0.6) and the web 3D map (map3d.js faded). alex 2026-12-21 ("Both", MTB bug hunt E9: native 3D kept them full).
  // The lines that fade carry fz: 1 (always, so nothing is sent again), and builds with "focus" (NativeFocus) get only
  // on / off and fade them themselves. Older builds keep them full, as before.
  const focusOn = () => map.getContainer().classList.contains("trail-focus");
  const fadesOf = (l) => /^(allTrails|boxTrails)$/.test((l.options.renderer && l.options.renderer.options.pane) || l.options.pane || "");
  let focusSent = false;
  const sendFocus = () => {
    const on = open && focusOn();
    if (on === focusSent || !nativeKeys || !nativeKeys.has("focus")) return;
    focusSent = on;
    TrailMap.layer({ key: "focus", data: on ? "1" : "0" }).catch(() => {});
  };
  map.on("trailfocus", sendFocus);
  function featureOf(l, tap) {
    const o = l.options, dot = l instanceof L.CircleMarker, lb = dot ? "" : label(l);
    const t = l.getTooltip && l.getTooltip(), tip = t ? t.getContent() : null;
    const geo = dot ? l.getLatLng() : l.getLatLngs();
    const look = [L.stamp(l), open3d, !!nativeKeys, Array.isArray(o.air3d) && map.getZoom() >= 11 && airShown(o.air3d), tap, o.color, o.weight, o.opacity, o.stroke, o.dashArray, o.fill, o.fillColor, o.fillOpacity, o.label, lb,
      o.nativeFill, dot ? l.getRadius() + "," + geo.lat + "," + geo.lng : points(geo) + "," + l.getBounds().toBBoxString()].join("|");
    const was = made.get(l);
    if (was && was.look === look && was.geo === geo && was.tip === tip) return was.f;
    const f = buildFeature(l, tap, dot, lb);
    made.set(l, { look, geo, tip, f });
    return f;
  }
  // { json, dot, d (its dash key) }, or null for a layer that draws nothing.
  function buildFeature(l, tap, dot, lb) {
    const o = l.options, k = L.stamp(l);
    const props = { k }, n = nameOf(l);
    if (!dot && fadesOf(l)) props.fz = 1;
    if (n) props.n = n;
    if (tap) props.i = k;
    if (dot) {
      return { dot: true, d: "", json: JSON.stringify({ type: "Feature", geometry: { type: "Point", coordinates: ll(l.getLatLng()) },
        properties: { ...props, r: l.getRadius(), c: o.color || "#fff", w: o.stroke === false ? 0 : o.weight || 0, f: o.fillColor || o.color || "#fff", fo: o.fill === false ? 0 : o.fillOpacity == null ? 0.2 : o.fillOpacity } }) };
    }
    // A filled area (Where you can't ride, hunting zones...) goes as a polygon with its fill (fc, fa): builds from
    // 2026-11-22 fill it as the flat map does (tf-fill); older ones draw its outline only, as before.
    // nativeFill: the native layer that fills it itself on builds that have it (Hunting's parks, closures and scent cone:
    // "hunt"), so only its outline goes: they were filled twice, darker than on the web 3D map. A fill that isn't a
    // plain colour (a closed area's stripes: a canvas pattern) never goes as one: fc {} drew 60% black (2026-12-25).
    const own = !!o.nativeFill && !!nativeKeys && nativeKeys.has(o.nativeFill), plain = typeof (o.fillColor || o.color || "") === "string";
    const fa = l instanceof L.Polygon && o.fill !== false && !own && plain ? (o.fillOpacity == null ? 0.2 : +o.fillOpacity) : 0;
    const stroke = !!o.stroke && o.opacity > 0 && o.weight !== 0;   // weight 0: no outline (Moto's cell signal squares)
    if (!stroke && !(fa > 0)) return null;
    // A lift this build draws in the air (native-air-lifts.js, lifts.js air3d): its line on the ground is a thin, half
    // see-through line under the cable in its own colour (and dash), still taking taps, and its white edge goes (alex
    // 2026-12-19, "more a realistic line": his iPhone showed the lift twice, on the ground and in the air).
    // (only where the native map draws the lifts in the air: from its zoom 10, the flat map's 11)
    const shade = open3d && Array.isArray(o.air3d) && !!nativeKeys && nativeKeys.has("airlifts") && map.getZoom() >= 11 && airShown(o.air3d);
    if (shade && !tap) return null;
    let lls = l.getLatLngs();
    if (!lls.length) return null;
    const d = stroke && o.dashArray ? dashKey(o.dashArray, o.weight) : "";
    const base = { ...props, c: o.color || "#3388ff", w: (shade ? 2 : o.weight || 3) * (open3d ? LINE_SCALE : 1), o: stroke ? o.opacity * (shade ? 0.5 : 1) : 0, d, ...(lb ? { lb } : {}) };
    if (fa > 0) {
      // Leaflet: one ring [LatLng], one area [[LatLng]] (outer ring, then holes), or several [[[LatLng]]].
      const polys = !Array.isArray(lls[0]) ? [[lls]] : !Array.isArray(lls[0][0]) ? [lls] : lls;
      // An area whose outer ring is too short is left out whole (a hole must never become the filled part).
      const coords = polys.filter((rings) => rings.length && rings[0].length > 2)
        .map((rings) => rings.filter((r) => r.length > 2).map((r) => { const c = r.map(ll); c.push(c[0]); return c; }));
      if (!coords.length) return null;
      return { dot: false, d, json: JSON.stringify({ type: "Feature", geometry: { type: "MultiPolygon", coordinates: coords }, properties: { ...base, fc: o.fillColor || o.color || "#3388ff", fa: Math.min(1, fa) } }) };
    }
    if (!Array.isArray(lls[0])) lls = [lls];
    else if (Array.isArray(lls[0][0])) lls = lls.flat();
    let parts = lls.map((p) => p.map(ll));
    if (l instanceof L.Polygon) parts.forEach((p) => p.length && p.push(p[0]));
    parts = parts.filter((p) => p.length > 1);
    if (!parts.length) return null;
    return { dot: false, d, json: JSON.stringify({ type: "Feature", geometry: { type: "MultiLineString", coordinates: parts }, properties: base }) };
  }
  // { lines, dots: Map of k -> feature text, in the flat map's own order (Leaflet numbers, lowest first), dashes }.
  // keep false: hits (what a tap opens) stay as last sent.
  // Zoomed in, 2 screens each way is a small piece of the map: after a fast zoom out the rest had no trails for about a
  // second, until the page sent them (alex's recording 2026-12-29 10:39 PM; filmed on the iPhone simulator 2026-12-31).
  // So a trailDiff build keeps the trails it was sent within a wider box (area) as the map zooms in, and once the map
  // rests gets the others there too (all), for a zoom out of up to 3 levels. Never before what's around the view.
  let area = null, restT = 0;
  const WIDE_FROM = 12, WIDE_MAX = 8e5;   // Leaflet zoom a wider box starts above; the most new trail text (characters) for it
  // The page's box round what the phone shows (away: the page's map is at a popup far up the tipped map).
  const viewBox = () => {
    const b = map.getBounds(), c = map.getCenter();
    if (!away || !nativeAt) return b;
    const y = nativeAt.lat - c.lat, x = nativeAt.lon - c.lng;
    return L.latLngBounds([b.getSouth() + y, b.getWest() + x], [b.getNorth() + y, b.getEast() + x]);
  };
  const wideBox = (part = 1) => viewBox().pad((5 * Math.max(1, part * 2 ** Math.min(3, map.getZoom() - WIDE_FROM)) - 1) / 2);
  function collect(keep = true, all = false) {
    const lines = new Map(), dots = new Map(), dashes = new Set(), tapped = new Map();
    // While a build that takes changes still opens, only the trails on the screen and just around it: the rest (1.7 MB of
    // text in Skiing at Whistler) follows once the map shows (later() in openNative).
    const first = open && !shown && flatOpening && diffs();
    const near = viewBox().pad(first ? 0.25 : 2), hidden = new Map();
    const s = first ? null : window.tfNativeSeen(), far = s && s.bounds;   // all the ground a tipped map shows: closures are sent for it
    if (!diffs()) area = null;
    else if (keep && !first && (!area || !area.contains(near))) area = wideBox();
    const has = (k) => !!had && (had.lines.has(k) || had.dots.has(k));
    const paneHidden = (o) => {
      const name = (o.renderer && o.renderer.options.pane) || o.pane || "overlayPane";
      if (!hidden.has(name)) { const el = map.getPane(name); hidden.set(name, !!el && getComputedStyle(el).display === "none"); }
      return hidden.get(name);
    };
    map.eachLayer((l) => {
      // tfYou: the flat map's own location dot (index.html). The native map draws yours itself, on the ground and moving
      // smoothly; a copy here was a second dot left behind, and changed the trails each fix (sent again every second).
      if (!(l instanceof L.Path) || l.options.tfYou || paneHidden(l.options) || (skips.length && skipped(l))) return;
      const bb = l.getBounds ? l.getBounds() : L.latLngBounds([l.getLatLng()]);
      if (!bb.isValid() || l instanceof L.Circle) return;   // circles (radius rings) aren't trails
      if (!near.intersects(bb) && !(far && l.options.closure && far.intersects(bb)) && !(area && (all || has(L.stamp(l))) && area.intersects(bb))) return;
      const tap = l.options.interactive !== false && l.listens("click");
      const f = featureOf(l, tap);
      if (!f) return;
      const k = L.stamp(l);
      (f.dot ? dots : lines).set(k, f.json);
      if (f.d) dashes.add(f.d);
      if (tap) tapped.set(k, l);
    });
    if (keep) hits = tapped;
    return { lines, dots, dashes: [...dashes].join("|") };
  }
  const fc = (m) => '{"type":"FeatureCollection","features":[' + [...m.values()].join(",") + "]}";
  // The whole of it as text (an app build before trailDiff, and alex's own checks).
  const whole = (c) => ({ lines: fc(c.lines), dots: fc(c.dots), dashes: c.dashes });
  // An app build with "trailDiff" (NativeTrailDiff.swift / .java) keeps the trails it was sent and takes only what
  // changed: addLines / addDots ("k<tab>feature" a line, a k already there is replaced), gone ("k,k,..." taken off),
  // reset (start from nothing) and dashes, as before. Same trails on screen, a few KB instead of the whole again.
  const diffs = () => !!nativeKeys && nativeKeys.has("trailDiff");
  const added = (now, was) => { const out = []; for (const [k, j] of now) if (!was || was.get(k) !== j) out.push(k + "\t" + j); return out.join("\n"); };
  function changes(c, was) {
    const gone = [];
    if (was) for (const m of [was.lines, was.dots]) for (const k of m.keys()) if (!c.lines.has(k) && !c.dots.has(k)) gone.push(k);
    return { diff: true, ...(was ? {} : { reset: true }), addLines: added(c.lines, was && was.lines), addDots: added(c.dots, was && was.dots), gone: gone.join(","), dashes: c.dashes };
  }

  // Trails come and go on the flat map as it follows (zones loading, names redrawn): sent once it settles. Only when
  // they changed: the native map redoes its whole trail index for each one sent (on the iPhone's main thread), and most
  // moves and layer changes leave the trails around the view as they were.
  // sent: the whole text last sent (older builds); had: what a trailDiff build was sent, null when it isn't known.
  let sent = "", had = null;
  const keyOf = (s) => s.lines + "\n" + s.dots + "\n" + s.dashes;
  const forget = () => { sent = ""; had = null; area = null; clearTimeout(restT); };
  // The trails for TrailMap.open/update, and what they leave the native map with.
  function trailsFor(c) {
    if (!diffs()) { const s = whole(c), k = keyOf(s); if (k === sent) return null; sent = k; had = null; return s; }
    // (After the whole text, sent with an open() made before the build's keys came, a reset with everything follows:
    // the app keeps no trails from a whole text.)
    const p = changes(c, had);
    if (had && !p.addLines && !p.addDots && !p.gone && p.dashes === had.dashes) return null;
    had = c; sent = "";
    return p;
  }
  function send() {
    pending = 0;
    if (!open) return;
    restSoon();
    const s = trailsFor(collect());
    if (!s) return;
    sentAt = performance.now();
    TrailMap.update(s).catch(forget);
    if (switchWait) setTimeout(() => switchMark(true), 0);   // a sport switch's first trails are sent: time from here (NativeTiming)
  }
  // The map has been still for a moment: the trails of the wider box (collect's area), unless what was sent still covers a
  // zoom out. In a dense place the biggest box whose new trails fit (3, 2 or 1 levels out).
  function restSoon(ms = 1200) {
    clearTimeout(restT);
    const may = () => open && (shown || !flatOpening) && diffs() && moveWait <= 500 && map.getZoom() > WIDE_FROM;
    if (!may()) return;
    restT = setTimeout(() => {
      if (!may() || !had || pending || (area && area.full && area.contains(wideBox(area.full / 2)))) return;
      for (const part of [1, 0.5, 0.25]) {
        area = wideBox(part); area.full = part;
        const c = collect(true, true);
        let n = 0;
        for (const [now, was] of [[c.lines, had.lines], [c.dots, had.dots]]) now.forEach((j, k) => { if (!was.has(k)) n += j.length; });
        if (n > WIDE_MAX) continue;
        const s = trailsFor(c);
        if (s) TrailMap.update(s).catch(forget);
        return;
      }
      area = wideBox(); area.full = 1;   // none fits: as sent, until the map goes elsewhere
    }, ms);
  }
  const later = (ms) => { if (open) { clearTimeout(pending); pending = setTimeout(send, ms); } };
  // Trails added or taken off (a sport picked, a Layers or Key switch): sent at once, then at most every 700 ms while
  // more keep coming (a zone's trails arriving), and once more when they stop. Waiting for them to stop held a new
  // sport's trails back by up to a second (alex 2026-12-07: "When I changed from hunting to mtb it took to long for the
  // trails to appear", "Test when you change the keys too").
  // A send already waiting (this or a move's) takes them along.
  let sentAt = -1e9;
  // The first at the next frame: a timer could wait behind the page's sorting of new trails (scheduler.yield goes first).
  // A timer too, for a page that draws no frames (hidden).
  const soon = () => {
    if (!open || pending) return;
    const wait = sentAt + 700 - performance.now();
    if (wait > 0) { pending = setTimeout(send, wait); return; }
    const t = (pending = setTimeout(send, 100));
    requestAnimationFrame(() => { if (pending === t) { clearTimeout(t); send(); } });
  };
  map.on("layeradd layerremove", (e) => { if (e.layer instanceof L.Path && !(skips.length && skipped(e.layer))) { if (area) area.full = 0; soon(); } });
  // The lifts in the air changed (native-air-lifts.js): their lines on the ground go thin or full again with them.
  window.addEventListener("tf:liftairshown", soon);

  // MapLibre's zoom is one less than Leaflet's (512 px tiles against 256).
  let following = false, nativeAt = null;
  // A popup on far ground took the (hidden) page's map there (the tap below): what's sent stays what the phone shows, and
  // once no popup is left the page's map goes back.
  let away = false;
  map.on("popupclose", () => { if (away) setTimeout(() => { if (away && open && under && nativeAt && !document.querySelector(".leaflet-popup")) { follow(nativeAt); later(0); } }, 400); });
  const follow = (e) => {
    following = true; away = false;
    // (the camera first: the flat map's move redraws pins for what the native map shows, tfNativeSeen below)
    nativeAt = { lat: e.lat, lon: e.lon, zoom: e.zoom, fz: null, pitch: e.pitch, bearing: e.bearing };
    try { map.setView([e.lat, e.lon], Math.max(3, Math.round(e.zoom + 1)), { animate: false }); } finally { following = false; }
    nativeAt.fz = map.getZoom();   // fz: the zoom the flat map could reach
  };
  // What the native map shows, for the pins sent to it (huts in Skiing, places in Hiking): the same box the computer's 3D
  // map gives for the same view (index.html tfSeenOf), the screen being the native map's size. null while it isn't open.
  window.tfNativeSeen = () => (open && nativeAt && window.tfSeenOf ? window.tfSeenOf(nativeAt, innerWidth, innerHeight) : null);
  // The native map's camera, so pins are kept apart as its tilted, turned screen shows them (pin-spread.js). null while it
  // isn't open, or until it has said its tilt (just opened).
  window.tfNativeCam = () => (open && nativeAt && Number.isFinite(nativeAt.pitch) ? nativeAt : null);
  // movedAt: when the native map last moved. A tap that comes with a move, or just after one (a short drag read as a
  // tap too, a touch that stops a fling) is not a tap on what's there: it opened a spot's or a pin's page while the
  // map was being moved (alex 2026-11-22: "When you navigate on the map often the page pops up").
  // Moves this page asked for (a search, a card, Me: camAt) don't count.
  let movedAt = 0, camAt = 0;
  const justMoved = () => Date.now() - movedAt < 450;
  // A move by hand on the native map (alex 2026-12-05, recording a ski tour: "When I record I still want to be able to
  // look on the map. It keeps bringing me back to my location"): those never reach the flat map as a drag, so the page
  // hears them as "tf:handmove" (Ride mode stops following you, navigate.js). Builds from 2026-12-05 say so (hand, and
  // "fingers" as a finger starts moving it); older ones: the native map ended up somewhere else than the page sent it.
  const handMove = (tap) => { try { window.dispatchEvent(new CustomEvent("tf:handmove", { detail: { tap: !!tap } })); } catch {} };
  const byHand = (e) => {
    if (typeof e.hand === "boolean") return e.hand;
    if (!nativeAt || !isFinite(e.lat) || !isFinite(e.lon) || !isFinite(e.zoom)) return false;
    if (Math.abs(e.zoom - nativeAt.zoom) >= 0.75) return true;
    return map.latLngToContainerPoint([nativeAt.lat, nativeAt.lon]).distanceTo(map.latLngToContainerPoint([e.lat, e.lon])) > 60;
  };
  let fingersSaid = false;   // "fingers" told the page already: the move's "moved" (hand) doesn't again
  TrailMap.addListener("fingers", () => { clearTimeout(restT); if (open) { fingersSaid = true; handMove(); } });
  TrailMap.addListener("moved", (e) => {
    if (Date.now() - camAt > 2500) movedAt = Date.now();
    if (!open) return;
    const hand = byHand(e || {});
    moved(); if (under) map.closePopup(); follow(e); later(moveWait);
    if (hand && !fingersSaid) handMove();
    fingersSaid = false;
  });
  TrailMap.addListener("closed", (e) => {
    if (!leftGone && open) return;   // a map left from before (end of this file), not the one just asked for
    open = away = false; clearTimeout(pending); pending = 0; moveWait = 500; flySport = null; forget(); focusSent = false;
    try {
      leaveUnder();
      // (let go of before it showed: the page's own map was on screen, and may have moved since this one was asked for)
      if (!dropped) follow(e);
      if (!dropped && map.setBearing) { map.setBearing(-(e.bearing || 0)); map.fire("rotateend"); }
    } finally { shown = false; moving = false; clearTimeout(stillT); rest(); }   // drawn once, where the native map was (whatever a listener above did)
    if (e.details) openDetails(e);
  });
  // Under the page (below): Details on a native card opens here while the native map stays; a trail tapped there opens
  // the page's own card, as a tap on the flat map.
  TrailMap.addListener("details", (e) => { if (open && e && !(under && justMoved())) openDetails(e); });
  let quietUntil = 0;
  TrailMap.addListener("tap", (e) => {
    if (!open || !e || justMoved()) return;
    // alex 2026-12-13 (iPhone, a snowmobile club's card with the sheet pulled up: "It's hard to click on buying a [pass]
    // because it lag and close the tab"): the native side picks map or page from the last grid the page sent, and a busy
    // page sends it late, so a tap on the card right after the sheet went up reached the native map: Skiing took it as a
    // tap on the map and lowered the sheet. A tap where the page now shows something of its own isn't the map's: it's
    // dropped and a fresh grid goes, so the next tap there reaches the page.
    if (under && isFinite(e.x) && isFinite(e.y)) {
      seen = new Map();
      if (!isMap(document.elementFromPoint(e.x, e.y))) { clearTimeout(gridT); gridKey = ""; sendGrid(); return; }
    }
    handMove(true);   // as a tap on the flat map: Ride mode stops following you (alex 2026-10-30)
    const latlng = L.latLng(e.tapLat, e.tapLon), l = e.open >= 0 && hits.get(e.open);
    // A popup opens where the finger is: the flat map (hidden) is moved so that spot is under it, and its own moves
    // for the next moment (a popup making room for itself) aren't sent back to the native map.
    quietUntil = Date.now() + 1000;
    if (isFinite(e.x) && isFinite(e.y)) {
      if (away && nativeAt) { map.closePopup(); follow(nativeAt); }   // a second far tap: the first's popup closes, as on the flat map, and this one is measured from what the phone shows
      const at = map.latLngToContainerPoint(latlng), r = mapEl.getBoundingClientRect();
      const put = () => {
        following = true;
        try {
          if (map._panAnim) map._panAnim.stop();   // the popup's own slide into view would take it back
          const p = map.latLngToContainerPoint(latlng);
          map.panBy([p.x - (e.x - r.left), p.y - (e.y - r.top)], { animate: false });
        } finally { following = false; }
      };
      // On a tipped map the ground under a finger near the top is far away, and the flat map went there with it: the runs,
      // lifts and gates on the screen were then outside what it sends, and vanished until the next move (alex's recording,
      // 2027-01-01 10:08 PM). That far it stays, unless a popup opens there; it goes back once that one closes (away, above).
      const size = map.getSize(), off = Math.hypot(at.x - (e.x - r.left), at.y - (e.y - r.top));
      if (off < Math.min(size.x, size.y) / 2) put();
      else {
        const pop = () => { put(); away = true; };
        map.once("popupopen", pop);
        setTimeout(() => map.off("popupopen", pop), 1000);
      }
    }
    if (l) l.fire("click", { latlng });
    else map.fire("click", { latlng, layerPoint: map.latLngToLayerPoint(latlng), containerPoint: map.latLngToContainerPoint(latlng) });
  });
  function openDetails(e) {
    if (e.feature) {   // a feature's own card: that feature opens it (native-xxx.js)
      const f = details.get(String(e.feature));
      if (f) try { f(e.open, L.latLng(e.tapLat, e.tapLon)); } catch {}
      return;
    }
    if (!(e.open >= 0)) for (const fn of detailFns) { try { if (fn(e)) return; } catch {} }
    // "Details" on a trail's card: the trail opens as if tapped there (most trails are found by the map's own tap).
    const latlng = L.latLng(e.tapLat, e.tapLon), l = e.open >= 0 && hits.get(e.open);
    if (l) l.fire("click", { latlng });
    else map.fire("click", { latlng, layerPoint: map.latLngToLayerPoint(latlng), containerPoint: map.latLngToContainerPoint(latlng) });
  }

  // ---------- native 3D under the page (alex 2026-11-22: "i want to keep the same interface for both i never want the
  // map to switch from web to native map") ----------
  // On an app build that can (TrailMap.features has "under": ios-app NativeUnder.swift + App/TFBridge in
  // SceneDelegate.swift, android-app NativeUnder.java), native 3D opens UNDER this page instead of over it: the page
  // keeps its own top buttons, Layers, bottom bar, sheets and cards, as on the flat map, and only the map changes (the
  // flat map's drawing is hidden and the page turns see-through there). The 3D button reads "2D map" and closes it, a
  // trail tapped on the native map opens this page's card, and a move of this page's map (a search, a card) moves the
  // native one. The native side lets through to the page every touch where the page shows something of its own: the page
  // sends a grid of that (1: map), again whenever what shows changes. Older builds keep the native screen over the page.
  const GRID = 12;   // CSS px per cell
  const mapEl = map.getContainer();
  // Something of the page's own at this element: it, or a holder of it up to the page, has a background or is a control.
  // Remembered per element for one grid (most cells hit the same few elements).
  let seen = new Map();
  const solid = (el) => {
    if (!el || el === document.body || el === document.documentElement || el === mapEl) return false;
    if (seen.has(el)) return seen.get(el);
    const cs = getComputedStyle(el);
    const own = cs.backgroundImage !== "none" || !/^(?:transparent|rgba\(\d+,\s*\d+,\s*\d+,\s*0\))$/.test(cs.backgroundColor) ||
      /^(BUTTON|INPUT|SELECT|TEXTAREA|A|LABEL|SVG|IMG|VIDEO|CANVAS)$/i.test(el.tagName);
    const v = own || solid(el.parentElement);
    seen.set(el, v);
    return v;
  };
  // The map at this element: the flat map itself (its drawing is hidden under the page), or a see-through holder.
  const isMap = (el) => !el || el === mapEl || el === document.body || el === document.documentElement || !solid(el);
  function underGrid() {
    // The flat map's drawing out of the way first, as it is under the page (the css at tf-under): finding what is at 2,600
    // points through its hundreds of trail lines held the page still for 3.4 s in Adventure moto and 2.5 s in Skiing at the
    // 3D tap (slowed computer, 2027-01-01). Nothing is drawn before it's back. Not the class itself: other scripts watch it.
    mapEl.setAttribute("data-grid", "");
    try { return gridNow(); } finally { mapEl.removeAttribute("data-grid"); }
  }
  function gridNow() {
    seen = new Map();
    const w = innerWidth, h = innerHeight, c = Math.ceil(w / GRID), r = Math.ceil(h / GRID);
    let m = "";
    for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) {
      m += isMap(document.elementFromPoint(Math.min(w - 1, x * GRID + GRID / 2), Math.min(h - 1, y * GRID + GRID / 2))) ? "1" : "0";
    }
    // The page's rows of buttons at the top and bottom, down the middle third: where the native map's own labels stop.
    const col = (x) => (y) => m[y * c + x] === "0";
    const xs = [Math.floor(c / 3), Math.floor(c / 2), Math.floor((2 * c) / 3)];
    const edge = (from, to, dir) => {
      let found = -1, gap = 0;
      for (let y = from; dir > 0 ? y < to : y > to; y += dir) {
        if (xs.some((x) => col(x)(y))) { found = y; gap = 0; } else if (++gap > (found < 0 ? 14 : 3)) break;
      }
      return found;
    };
    const t = edge(0, Math.floor(r * 0.5), 1), b = edge(r - 1, Math.floor(r * 0.3), -1);
    return { s: GRID, c, r, m, t: t < 0 ? 0 : (t + 1) * GRID, b: b < 0 ? 0 : h - b * GRID };
  }
  let under = false, gridKey = "", gridT = 0, gridObs = null, saved = [];
  // tipped: the native map under the page is in 3D (the 3D button reads "2D map"); false on the one map seen from above.
  let tipped = true, flatOpening = false, tipOnOpen = false;
  const sendGrid = () => {
    gridT = 0;
    if (!under || !open) return;
    const g = underGrid(), k = g.m + g.t + "," + g.b;
    for (const b of boxes.keys()) { if (b.isConnected) boxes.set(b, boxNow(b)); else boxes.delete(b); }   // as this grid saw them (idle, below)
    if (k === gridKey) return;
    gridKey = k;
    TrailMap.layer({ key: "under", data: JSON.stringify(g) }).catch(() => {});
  };
  let gridAt = 0;
  const gridSoon = () => { if (under && !gridT) gridT = setTimeout(() => { gridAt = Date.now(); sendGrid(); }, Math.max(120, 300 - (Date.now() - gridAt))); };
  const ownMap = (n) => { const el = n && n.nodeType === 1 ? n : n && n.parentElement; return !!el && (el === mapEl || (mapEl.contains(el) && !!el.closest(".leaflet-pane") && !el.closest(".leaflet-popup-pane"))); };
  // A change that can't change the grid. Each grid looks at every 12 px of the screen (~2,800 looks), and it ran after
  // nearly every move of the native map, for changes like these (page test, 2026-11-27):
  // - on something taken off the page since (its going is a change of what held it, seen there): the hidden flat map's
  //   own tiles and pins, after each move;
  // - inside something not drawn (a closed menu);
  // - the same again: an attribute set to the value it had, words replaced by the same words;
  // - new contents of a box of the page's own (a background or a button, taking touches) whose part on the screen is
  //   where the last grid saw it, with all of its contents there inside that part, then and now: every spot in it took
  //   touches before and still does, and nothing of it reaches out over the map (the Today button, and the avalanche
  //   card below the screen, redone after each move). The first change in a box counts, and a change of a box's own
  //   looks (class, style, hidden) always does.
  const CLEAR = /^(?:transparent|rgba\(\d+,\s*\d+,\s*\d+,\s*0\))$/, CONTROL = /^(BUTTON|INPUT|SELECT|TEXTAREA|A|LABEL)$/i;
  const boxes = new Map();   // box -> its part on the screen as the last grid saw it, all it holds inside it (null: not so)
  const ownBox = (el) => {
    for (let e = el; e && e !== document.body && e !== document.documentElement && e !== mapEl; e = e.parentElement) {
      if (CONTROL.test(e.tagName)) return e;
      const cs = getComputedStyle(e);
      if (cs.backgroundImage !== "none" || !CLEAR.test(cs.backgroundColor)) return e;
    }
    return null;
  };
  const boxNow = (box) => {
    const cs = getComputedStyle(box);
    if (cs.pointerEvents === "none" || cs.visibility !== "visible") return null;
    const all = box.getElementsByTagName("*");
    if (all.length > 800) return null;
    const W = innerWidth, H = innerHeight, on = (r) => [Math.max(0, r.left), Math.max(0, r.top), Math.min(W, r.right), Math.min(H, r.bottom)];
    const [l, t, rr, b] = on(box.getBoundingClientRect());
    // Its words reaching past it (no element of their own to look at): not idle, where it doesn't clip them.
    if (rr > l && b > t && ((cs.overflowX === "visible" && box.scrollWidth > box.clientWidth + 1) || (cs.overflowY === "visible" && box.scrollHeight > box.clientHeight + 1))) return null;
    for (const e of all) {
      const [x0, y0, x1, y1] = on(e.getBoundingClientRect());
      if (x1 > x0 && y1 > y0 && (x0 < l - 1 || y0 < t - 1 || x1 > rr + 1 || y1 > b + 1)) return null;
    }
    return rr > l && b > t ? `${Math.round(l)},${Math.round(t)},${Math.round(rr)},${Math.round(b)}` : "off";
  };
  const textOf = (nodes) => { let t = ""; for (const n of nodes) { if (n.nodeType !== 3 && n.nodeType !== 8) return null; t += n.nodeValue; } return t; };
  // memo: each box looked at once for the changes seen together (they all see the page as it is now).
  const idle = (r, memo) => {
    const el = r.target && r.target.nodeType === 1 ? r.target : r.target && r.target.parentElement;
    if (!el || !el.isConnected) return true;
    const h = (r.type === "childList" ? el : el.parentElement || el).closest("[hidden]");
    if (h && !h.getClientRects().length) return true;
    if (r.type === "attributes") return r.oldValue === el.getAttribute(r.attributeName);
    const added = textOf(r.addedNodes);
    if (added !== null && added === textOf(r.removedNodes)) return true;
    const box = ownBox(el);
    if (!box) return false;
    if (!boxes.has(box)) { boxes.set(box, null); return false; }   // first seen: the grid it brings takes note of it
    const was = boxes.get(box);
    if (!was) return false;
    if (!memo.has(box)) memo.set(box, boxNow(box));
    return memo.get(box) === was;
  };
  const b3 = document.getElementById("btn3d");
  let b3Was = null;
  function enterUnder() {
    if (under) return;
    under = true; gridKey = "";
    document.documentElement.classList.add("tf-under");
    if (window.tfStopFollow) window.tfStopFollow();   // the native map follows you itself (My location), not the page's
    // See-through from the flat map up to the page: each holder's own background goes while the native map is under it.
    saved = [];
    for (let e = mapEl; e; e = e.parentElement) { saved.push([e, e.style.background]); e.style.background = "transparent"; }
    if (b3) {
      b3Was = { h: b3.innerHTML, ti: b3.title, p: b3.getAttribute("aria-pressed"), on: b3.classList.contains("on") };
      b3Label();
    }
    gridObs = new MutationObserver((recs) => { const memo = new Map(); if (recs.some((r) => !ownMap(r.target) && !idle(r, memo))) gridSoon(); });
    gridObs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ["class", "hidden", "style", "open"] });
    addEventListener("resize", gridSoon);
    map.on("popupopen popupclose", gridSoon);
    document.addEventListener("transitionend", gridSoon, true);
    document.addEventListener("animationend", gridSoon, true);
    // Looking over the whole screen again (~2,800 looks) waits for the frame that shows the map (it has the grid it opened with).
    clearTimeout(gridT); gridT = setTimeout(sendGrid, 30);
    window.tfUnderAt = window.tfUnderAt || performance.now();   // usage.js: the page's own map is out of sight from here
  }
  // The 3D button over the native map: "2D map" while it's tipped into 3D, its own "3D" while seen from above (the one map).
  // The same dark button as on the flat map either way (alex 2026-11-21: "Why is not the same?").
  function b3Label() {
    if (!b3 || !b3Was) return;
    const t = (x) => (window.tfLang && window.tfLang.t ? window.tfLang.t(x) : x);
    if (tipped) { b3.textContent = "▭ " + t("2D map"); b3.title = t("Back to the flat map"); b3.setAttribute("aria-pressed", "true"); }
    else { b3.innerHTML = b3Was.h; b3.title = b3Was.ti; b3.setAttribute("aria-pressed", "false"); }
    b3.classList.remove("on");
  }
  function leaveUnder() {
    if (!under) return;
    under = false; clearTimeout(gridT); gridT = 0;
    if (gridObs) { gridObs.disconnect(); gridObs = null; }
    boxes.clear();
    removeEventListener("resize", gridSoon);
    map.off("popupopen popupclose", gridSoon);
    document.removeEventListener("transitionend", gridSoon, true);
    document.removeEventListener("animationend", gridSoon, true);
    for (const [e, bg] of saved) e.style.background = bg;
    saved = [];
    document.documentElement.classList.remove("tf-under");
    underAsk = false;
    if (b3 && b3Was) {
      b3.innerHTML = b3Was.h; b3.title = b3Was.ti; b3.setAttribute("aria-pressed", b3Was.p || "false"); b3.classList.toggle("on", b3Was.on);
      b3Was = null;
    }
  }
  {
    const css = document.createElement("style");
    // The flat map's drawing hides; its popups (a pin's card) stay, opened where the finger tapped (the "tap" event).
    css.textContent = ":is(html.tf-under #map, #map[data-grid]) :is(.leaflet-pane:not(.leaflet-map-pane):not(.leaflet-popup-pane), .leaflet-control-attribution) { visibility: hidden !important; }";
    document.head.append(css);
  }
  // This page's map moved by itself (a search, a card, My location): the native map goes there too.
  // While the native map still waits for its first ground (3D tapped, a slow signal) too: it stayed at the spot tapped, then
  // jumped to where the page's map had gone since, with no ground there yet. An app still making its map can miss one
  // sent then, so the page's place is sent again once it opens (sentWaiting).
  let sentWaiting = false;
  function pageMoved() {
    const again = under && sentWaiting;
    if (under) sentWaiting = false;
    if (!(under || underAsk) || !open || following || Date.now() < quietUntil) return;
    const c = map.getCenter();
    // Only a real move: the flat map follows the native one at whole zooms (up to its own deepest), and a resize nudges it.
    if (!again && nativeAt && Math.abs(map.getZoom() - (nativeAt.fz != null ? nativeAt.fz : nativeAt.zoom + 1)) < 0.75 &&
        map.latLngToContainerPoint([nativeAt.lat, nativeAt.lon]).distanceTo(map.latLngToContainerPoint(c)) < 40) return;
    nativeAt = { lat: c.lat, lon: c.lng, zoom: map.getZoom() - 1, fz: map.getZoom(), pitch: nativeAt && nativeAt.pitch, bearing: nativeAt && nativeAt.bearing };   // (the native map keeps its tilt)
    camAt = Date.now(); sentWaiting = !under;
    TrailMap.layer({ key: "under", data: JSON.stringify({ cam: { lat: c.lat, lon: c.lng, zoom: map.getZoom() - 1 } }) }).catch(() => {});
  }
  // frame(b, { left, force }): a picked trail's box shown in the room above the phone's sheet on the native map, as the
  // flat map's own focusTrail does (index.html). The flat map under it is seen from straight above and isn't turned
  // with it, so "in view" and "where to look" are worked out on the native map's own screen, from its last camera
  // (flat ground, MapLibre's field of view): alex 2026-12-21, iPhone native 3D in MTB, screen recording: tapped a
  // trail low on the map, its card came up over it and the map above showed other ground.
  // null: no native map under the page (or its camera isn't known yet), the page moves its own map; false: the trail
  // is in view already, nothing moves; true: the native map goes there. left: screen points kept free on the left.
  function frame(b, o = {}) {
    if (!under || !open || !nativeAt || !b || !b.isValid || !b.isValid() || !isFinite(nativeAt.zoom)) return null;
    const R = Math.PI / 180, turn = (nativeAt.bearing || 0) * R, tilt = Math.min(80, Math.max(0, nativeAt.pitch || 0)) * R;
    const sin = Math.sin(turn), cos = Math.cos(turn), size = map.getSize(), far = 1.5 * size.y;   // far: the camera's distance to the screen's middle, in screen points
    const pad = window.tfMapPad ? window.tfMapPad() : { tl: [0, 0], br: [0, 0] };
    const room = { l: o.left || 40, r: size.x - 40, t: pad.tl[1] + 40, b: size.y - pad.br[1] - 40 };
    const zn = nativeAt.zoom + 1, c0 = map.project([nativeAt.lat, nativeAt.lon], zn);   // (on the flat map's scale)
    // The box's corners on the native screen now, and its size along and across the way the map looks.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, a0 = Infinity, a1 = -Infinity, s0 = Infinity, s1 = -Infinity;
    for (const q of [b.getNorthWest(), b.getNorthEast(), b.getSouthEast(), b.getSouthWest()]) {
      const at = map.project(q, zn), vx = at.x - c0.x, vy = at.y - c0.y, along = vx * sin - vy * cos, side = vx * cos + vy * sin;
      const deep = far + along * Math.sin(tilt), k = deep > 1 ? far / deep : Infinity;   // (behind the camera: off the screen)
      const x = size.x / 2 + side * k, y = size.y / 2 - along * Math.cos(tilt) * k;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      a0 = Math.min(a0, along); a1 = Math.max(a1, along); s0 = Math.min(s0, side); s1 = Math.max(s1, side);
    }
    const w = Math.max(1, s1 - s0), h = Math.max(1, a1 - a0);
    const tiny = Math.max(w, h) < 120 && zn < 17;
    const clear = x0 >= room.l && y0 >= 40 && x1 <= room.r && y1 <= room.b;
    if (!(o.force || tiny || !clear)) return false;
    // The zoom: as it is when the trail fits the room at it (a tap never zooms the map out for nothing), else the
    // closest whole zoom that fits, to 16 at most (17 for a trail only a few points long).
    const fit = zn + Math.log2(Math.min((room.r - room.l) / w, Math.max(60, room.b - room.t) / h));
    let z = Math.min(Math.floor(fit + 1e-6), Math.max(tiny ? 17 : 16, o.force ? 0 : zn));
    if (!o.force && !tiny && fit >= zn) z = zn;
    z = Math.max(3, z);
    // Where the map's middle goes so the box's middle sits in the room's middle: up the screen from the middle by
    // "up", which is further on the ground the more the map is tilted (never out past the skyline).
    const up = size.y / 2 - (room.t + room.b) / 2, across = (room.l + room.r) / 2 - size.x / 2;
    const look = up > 0 ? Math.min(tilt + Math.atan(up / far), Math.max(85 * R, tilt + Math.atan(40 / far))) : tilt + Math.atan(up / far);
    const ground = far * Math.cos(tilt) * Math.tan(look) - far * Math.sin(tilt), wide = across * (far + ground * Math.sin(tilt)) / far;
    const f = map.project(b.getCenter(), z);
    const to = map.unproject([f.x - sin * ground - cos * wide, f.y + cos * ground - sin * wide], z);
    nativeAt = { lat: to.lat, lon: to.lng, zoom: z - 1, fz: null, pitch: nativeAt.pitch, bearing: nativeAt.bearing };   // (the native map keeps its turn and tilt)
    camAt = Date.now();
    // (the flat map with it, as after any move of the native map; not sent back)
    following = true;
    try { map.setView(to, Math.max(3, Math.round(z)), { animate: false }); } finally { following = false; }
    nativeAt.fz = map.getZoom();
    TrailMap.layer({ key: "under", data: JSON.stringify({ cam: { lat: to.lat, lon: to.lng, zoom: z - 1 } }) }).catch(() => {});
    return true;
  }
  map.on("moveend", pageMoved);
  // Map and Topo drawn by the phone (map-style.js, alex 2026-12-03: names read the right way up at any turn): the page
  // hands its style to the native map (builds that know "drawn"; older ones keep the map pictures). Its elevation lines
  // come from a library that only runs in the page, so they're left out; OpenFreeMap is the native map's "names".
  // ADV topo (adv-map.js, Adventure moto) goes the same way, in Map's place (alex 2026-12-07, screen recording: "Not
  // Staying in the same layer when transferring to 3d"; the phone has no ADV topo of its own and showed Satellite). Builds
  // from 2026-12-03 draw it; its far dirt roads (the page's own tfdirt://) are left out: the moto layers draw those.
  const advOn = () => (document.getElementById("basemap") || {}).value === "advtopo" && !!(window.tfAdvMap && window.tfAdvMap.style);
  const drawnStyles = () => {
    const S = window.tfMapStyle, A = advOn() ? window.tfAdvMap : null;
    // ADV topo was in Map's place and Map is back before map-style.js has come: the phone's own Map pictures meanwhile
    // (as before the drawn styles), so ADV topo never shows as Map, here or in another sport.
    if (!A && (!S || !S.style)) return drawnSig.startsWith("adv") ? JSON.stringify({ map: { sources: { osm: { type: "raster", tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"] } },
      layers: [{ id: "background", type: "background", paint: { "background-color": "#f2efe7" } }, { id: "osm", type: "raster", source: "osm", paint: { "raster-fade-duration": 0 } }] } }) : null;
    const live = !!(S && S.style);
    const pats = !!(live && nativeKeys && nativeKeys.has("contours") && S.images);
    const PAGE_ONLY = ["contours", "dirt"];
    const one = (st) => {
      const src = (k) => (k === "omt" ? "names" : k);
      const sources = {};
      // (Heights to zoom 12 on the phones: deeper ones are missing in places, and a missing one leaves a hole there.)
      for (const [k, v] of Object.entries(st.sources)) if (!PAGE_ONLY.includes(k)) sources[src(k)] = k === "dem" ? { ...v, maxzoom: 12 } : v;
      // The little trees over the woods: builds that draw the elevation lines (NativeContours, "contours") also take
      // their pattern (images below); older ones leave the layer out.
      // No hill shading on Android (Low power 3D, 2026-12-08: with Map's new shading (#1184) over native 3D's own
      // heights, the Android app froze in MTB with Battery Saver on, 306 -> 442 MB, and "isn't responding" covered every
      // sport after). iPhones keep it, a bit stronger than the flat map's (alex 2026-12-18, MTB 3D near Pemberton: "Would
      // be nice to see more the terrain contrast"; he chose iPhone only).
      // ADV topo's close dirt roads start at zoom 13 when its far ones (tfdirt://, page only) are there: from any zoom here.
      const layers = st.layers.filter((l) => !PAGE_ONLY.includes(l.source) && (l.type !== "hillshade" || ios) && (l.id !== "trees" || pats))
        .map((l) => { const o = l.source ? { ...l, source: src(l.source) } : { ...l };
          if (l.type === "hillshade") { const x = l.paint && l.paint["hillshade-exaggeration"];   // each style's own, x1.6 (Topo stays lighter than Map)
            if (Array.isArray(x) && x[0] === "interpolate") o.paint = { ...l.paint, "hillshade-exaggeration": x.map((v, i) => (i > 3 && i % 2 === 0 && typeof v === "number" ? Math.min(1, +(v * 1.6).toFixed(3)) : v)) }; }
          if (A && (l.id === "dirt" || l.id === "dirt-halo")) delete o.minzoom; return o; });
      return { sources, layers };
    };
    try {
      // ADV topo's day colours at all hours (alex 2026-12-01, #1085), as on the flat map.
      const out = { ...(A ? { map: one(A.style(false)) } : { map: one(S.style("map")) }), ...(live ? { topo: one(S.style("topo")) } : {}), ...(pats ? { images: S.images() } : {}) };
      return JSON.stringify(out);
    } catch { return null; }
  };
  // What the native map has in Map's place ("adv" or "map", "-" until map-style.js has come): sent again when that changes.
  const drawnSigNow = () => (advOn() ? "adv" : "map") + (window.tfMapStyle && window.tfMapStyle.style ? "" : "-") + (nativeKeys && nativeKeys.has("contours") ? "t" : "");
  let drawnWait = null, drawnSig = "";
  const sendDrawn = () => {
    if (!open || !TrailMap.layer || drawnSigNow() === drawnSig) return;
    const d = drawnStyles();
    if (d) { drawnSig = drawnSigNow(); TrailMap.layer({ key: "drawn", data: d }).catch(() => {}); }
  };
  // Only loaded for Map or Topo: Skiing's Winter (and the photos) never need the drawing library in the page.
  const whenDrawn = () => {
    if (drawnWait || !window.tfLoadMapStyle || (window.tfMapStyle && window.tfMapStyle.style)) return;
    drawnWait = window.tfLoadMapStyle().then(sendDrawn).catch(() => {}).finally(() => { drawnWait = null; });
  };
  // The map style: Layers' pick, or a new sport's own (Skiing's Winter), goes to the native map.
  const baseFor = (sel) => {
    const winter = document.body.classList.contains("sport-ski");
    return sel === "advtopo" ? (advOn() ? "osm" : "vector") : winter && /^(sat|sathybrid|winter)$/.test(sel) ? "winter" : sel === "winter" ? "sat" : sel;   // Winter is Skiing's only
  };
  // The new sport's style can come a moment after the sport (ADV topo loads its map first): sent again when it does,
  // or native 3D kept the sport before's style (sport switch test 2026-11-22: MTB's Map stayed in Adventure moto).
  let sportBase = false;   // a sport was picked and its style hasn't come yet
  // nativeBase: the style the native map was last sent (tfNative.base(): map3d.js draws Winter close-ups only on Winter).
  let nativeBase = "";
  const setBase = (b) => { if ((b === "osm" || b === "topo") && open) { whenDrawn(); sendDrawn(); } if (b === nativeBase) return; nativeBase = b; window.dispatchEvent(new CustomEvent("tf:ground", { detail: { fast: true } })); };
  // ("vector", the page's saved map with no signal: 3D has no such style and kept the one before, Skiing's Winter too)
  const sendBase = () => { if (under && open && !(canFlat() && !tipped && !oneMap())) { const b = baseNow(); setBase(b); TrailMap.layer({ key: "base", data: b === "vector" ? "sat" : b }).catch(() => {}); } };
  window.addEventListener("tf:basemap", (e) => {
    if (sportBase) { sportBase = false; setTimeout(sendBase, 0); return; }
    // ADV topo comes once adv-map.js has loaded, after Layers may have closed over native 3D with the style before.
    if (open && open3d && e.detail === "advtopo") setTimeout(() => {
      if (!open || (lmenu && !lmenu.hidden)) return;   // Layers open: its watcher sends it when it closes
      const b = baseFor("advtopo");
      if (b === nativeBase && (b !== "osm" || drawnSig.startsWith("adv"))) return;
      setBase(b); TrailMap.layer({ key: "base", data: b }).catch(() => {});
    }, 0);
  });
  window.addEventListener("tf:sport", () => {
    sportBase = true; pickedAt = switchAt = Date.now();
    if (!under || !open) return;
    // Builds that time it (NativeTiming): once the new sport's style and first trails are sent (or 1.5 s with no trail
    // change), the native map says when it has drawn them all, as "drawnTimes" (below).
    if (nativeKeys && nativeKeys.has("timing")) { clearTimeout(switchWait); switchWait = setTimeout(switchMark, 1500); }
    setTimeout(() => {
      // Out of Skiing, the new sport's own style is a moment away: sent once, when it comes (tf:basemap), not Satellite first.
      // It may never come (no signal): Skiing's Winter goes all the same.
      if (!document.body.classList.contains("sport-ski") && (document.getElementById("basemap") || {}).value === "winter") setTimeout(() => { if (sportBase) sendBase(); }, 1000);
      else sendBase();
    }, 0);
  });
  // map3d.js sets its own button for the flat map (a new sport's own 3D choice, now or once the welcome closes): over the
  // native map it reads "2D map" while that is tipped up, "3D" while seen from above. It read "3D" over native 3D after a
  // switch, and a tap then tipped the map down or closed it (sport switch test 2026-11-22).
  if (b3) new MutationObserver(() => { if (under && open && b3Was && tipped !== /2D/.test(b3.textContent)) b3Label(); }).observe(b3, { childList: true, characterData: true, subtree: true });

  // Where the phone's own map spent its time (builds from 2026-12-21, NativeTiming.swift / .java; alex's iPhone drew its
  // map in 3.3 s typical, 1.3 s on Dec 7-8): the open's style loaded, first picture in, first frame and everything in
  // (fully rendered also waits for the heights and the shading), once a visit, as speed rows on the usage page; the whole
  // breakdown in alex's own usage log. A sport switch's own "drawnTimes" the same way.
  function switchMark(withTrails) {
    if (!switchWait) return;
    clearTimeout(switchWait); switchWait = 0;
    if (!open || !under) return;
    const n = ++switchN;
    switchTaps.set(n, { at: switchAt, trails: withTrails === true });
    if (switchTaps.size > 4) switchTaps.delete(switchTaps.keys().next().value);
    TrailMap.layer({ key: "timing", data: "switch:" + n }).catch(() => {});
  }
  // Short names, so the whole line fits alex's usage log (usage.js keeps 120 characters): st style loaded, ask / net1 first
  // picture asked (from the network), pic first picture in, gr / wi the summer / far-view winter photo covers the screen, tr the new trails in, fr first frame, all fully drawn, rd
  // answered; c / n / x pictures from the phone's cache, the network, failed.
  const SHORT = { style: "st", ask: "ask", askNet: "net1", tile: "pic", far: "gr", wide: "wi", trails: "tr", frame: "fr", full: "all", ready: "rd" };
  const nativeTimes = (t, total, reopened = false) => {
    if (!t || typeof t !== "object" || !window.tfUse) return;
    const row = (k, v) => { if (typeof v === "number" && v >= 0 && v < 60000) window.tfUse("speed", k, v); };
    const n = (k) => (typeof t[k] === "number" ? t[k] : 0);
    const line = Object.keys(SHORT).filter((k) => typeof t[k] === "number").map((k) => `${SHORT[k]} ${t[k]}`).join(" ") + ` c${n("cache")} n${n("net")} x${n("err")}`;
    if (reopened) {
      if (!t.late) row("switch_native", total);
      if (isAdmin()) window.tfUse("view", `Native times switch opened again${t.late ? " late" : ""} ${line}`, total);
      return;
    }
    if (t.kind === "switch") {
      const tap = switchTaps.get(t.n);
      if (!tap) return;
      switchTaps.delete(t.n);
      if (pickedAt === tap.at) pickedAt = 0;   // the map stayed and timed it
      const end = Date.now() - tap.at;   // from the tap: the page's own sorting and sending counted too
      // A switch with no trail change waited 1.5 s for trails that never came: not a speed row (it would read as slow).
      if (!t.late && tap.trails) row("switch_native", end);
      if (isAdmin()) window.tfUse("view", `Native times switch${t.late ? " late" : ""}${tap.trails ? "" : " same trails"} ${line}`, end);
      return;
    }
    row("native_style", t.style); row("native_tile", t.tile); row("native_frame", t.frame); row("native_full", t.full);
    if (isAdmin()) window.tfUse("view", `Native times open ${line}`, total);
    if (isAdmin()) window.tfUse("view", `Opening steps · script ${startAt.script} · app answered ${startAt.keys} · map asked ${startAt.asked} · stuck ${startAt.late}, longest ${startAt.stuck}`, startAt.asked);
  };
  TrailMap.addListener("drawnTimes", (e) => nativeTimes(e, 0));
  let openSeq = 0, want3d = false, openWinter = false;   // openWinter: the open native map has Winter (it was opened with it)
  // The one map let go of while it still opens (dropOpening below): what its answer would have set is set here.
  let dropped = 0, ended = 0;   // that open's number; the last one that ended (its answer comes after "closed", with nothing)
  // tipOnOpen "auto": the 3D a sport opens on by itself. It stays for that sport's own map (autoFor: which sport asked),
  // and goes with the map of a sport left.
  let autoFor = "";
  // (not "sport-alt", the class every sport but MTB shares: Hiking and Skiing could read as the same sport)
  const sportNow = () => (document.body.className.match(/\bsport-(?!alt\b)\w+/) || [""])[0];
  const baseNow = () => baseFor((document.getElementById("basemap") || {}).value || "osm");
  const autoTip = () => { autoFor = sportNow(); if (!tipOnOpen) tipOnOpen = "auto"; };
  const dropEnds = () => {
    ended = dropped; dropped = 0; want3d = want3d || tipOnOpen === true; flatOpening = false; underAsk = false;
    tipOnOpen = !want3d && tipOnOpen === "auto" && autoFor === sportNow() ? "auto" : false;
    if (want3d) closing = false;   // 3D opens next, not the map seen from above
  };
  TrailMap.addListener("closed", () => { if (!leftGone) return; if (dropped) dropEnds(); if (!want3d) return; want3d = false; setTimeout(() => { if (!open && nativeOn() && !map.getContainer().classList.contains("is3d") && drawsAll() && !webOnly()) { bySwitch = true; native3d(); } }, 0); });
  let drawTimed = false;   // the native map's drawing time was sent this visit (usage.js Speed)
  function openNative(threeD, flat = false) {
    const close = document.getElementById("lmClose");
    if (close && !flat) close.click();
    const c = map.getCenter(), sel = (document.getElementById("basemap") || {}).value || "osm";
    open = true; open3d = threeD; nativeAt = { lat: c.lat, lon: c.lng, zoom: map.getZoom() - 1 };
    shown = false; aside = around = false; clearTimeout(asideT); moving = false; clearTimeout(stillT);
    // winter: Skiing's own Winter map in native 3D (alex 2026-11-20), never in other sports. Older app builds ignore it.
    const winter = threeD && document.body.classList.contains("sport-ski");
    // Skiing's 3D is always Winter when the flat map shows photos or Winter (alex 2026-11-21: "it should be winter",
    // "winter should always be by default in skiing"), as on the web 3D map, whatever was picked on an earlier visit;
    // Map and Topo picked in Skiing stay those maps. ADV topo goes in Map's place (drawnStyles above).
    const base = baseFor(sel);
    const drawn = drawnStyles();
    drawnSig = drawn ? drawnSigNow() : "";
    setBase(base);
    // The photo address with the app's own Esri key (map3d.js), and the page's language for place names (native 3D).
    const esri = window.tfEsriPhoto ? window.tfEsriPhoto() : null, lang = window.tfLang && window.tfLang.lang === "fr" ? "fr" : "en";
    flatOpening = flat;
    forget();
    const snap = trailsFor(collect());
    // Under the page on a build that can (above); older builds don't know "under" and open over the page. Everyone since
    // alex 2026-12-25 (it was his alone since its first build): over the page, a tap on the ground never reached the page,
    // so testers couldn't pick a Hunting or Fishing spot, or open Skiing's spot card, in native 3D (Fable bug hunt F29).
    // Testers only on a build with the later repairs under the page (drawn wait 11-28, see-through again 12-02): the
    // first builds that knew "under" lacked them, so a build that sends trail changes ("trailDiff", 12-11) stands for them.
    const und = threeD && !!nativeKeys && nativeKeys.has("under") && (isAdmin() || nativeKeys.has("trailDiff")) ? JSON.stringify(underGrid()) : undefined;
    tipped = !flat; underAsk = !!und; sentWaiting = false;
    rest();   // the page's line canvases paint less until the answer (map3d.js hold)
    const askedAt = Date.now(), seq = ++openSeq;
    startAt.asked = startAt.asked || Math.round(performance.now());
    // The first map of a visit is timed as an open, never as a switch. The menu over the map holds back only the one map.
    const tapped = bySwitch && seq > 1 && askedAt - pickedAt < 30000 ? pickedAt : 0, picked = tapped && flat ? Math.max(tapped, menuGone) : tapped;
    const again = () => { if (!pickedAt) pickedAt = tapped; };   // not drawn, tried again: still the same switch
    bySwitch = false; pickedAt = 0; clearTimeout(switchWait); switchWait = 0;   // (a mark sent now would restart the opening map's own clock)
    // How the native map opened, in alex's own usage log only (isAdmin: the admin phone; 2026-11-27 a fully black native
    // 3D map on that iPhone that no simulator shows): an answer before 2.5 s means it had drawn the spot.
    const note = (r) => { if (isAdmin() && window.tfUse) window.tfUse("view", `Native map ${threeD ? "3D" : "2D"}${flat ? " from above" : ""} · ${base} · ${r && r.under ? "under the page" : r === false ? "not opened" : "over the page"} · ${navigator.onLine ? "online" : "offline"}`, Date.now() - askedAt); };
    // Under the page every map has Winter to go to, so a sport switch into or out of Skiing changes the map that's there.
    openWinter = winter || !!und;
    if (base === "osm" || base === "topo") whenDrawn();   // map-style.js not loaded yet: sent once it is
    return TrailMap.open({ lat: c.lat, lon: c.lng, zoom: map.getZoom() - 1, bearing: map.getBearing ? -map.getBearing() : 0, base, threeD, winter: openWinter, layers: featureData(threeD), esri, lang, ...(drawn ? { drawn } : {}), ...(und ? { under: und } : {}), ...(flat ? { flat: true } : {}), ...snap })
      .then((r) => {
        // The visit's first opens, for the Real iPhone test's report: a new phone's first Skiing map took 17 s (2026-12-24).
        const log = window.tfNativeOpens = window.tfNativeOpens || [];
        if (log.length < 6) log.push({ asked: Math.round(performance.now() - (Date.now() - askedAt)), ms: Date.now() - askedAt, base, zoom: nativeAt && Math.round(nativeAt.zoom * 10) / 10, drawn: r && r.drawn, times: r && r.times });
        // An answer for a map closed since (it waited for its drawing, below) or replaced by a newer one: nothing opened.
        // null: no answer to give (no "didn't open" note: the close said what it had to, e.g. Low Power Mode's note).
        if (seq !== openSeq || seq === dropped || seq === ended) return null;
        note(r);
        flatOpening = false;
        if (!open) { underAsk = false; rest(); tipOnOpen = false; return null; }
        // Under the page, the native map must have drawn the spot before the page's flat map hides (alex's iPhone on LTE,
        // 2026-11-28: a blank white map under the buttons while its tiles came). Builds from 2026-11-28 wait for that
        // drawing (up to 15 s) and say drawn: false if it didn't come; older builds answer after 2.5 s whatever it drew,
        // so seen from above (the one map) an answer that slow leaves the page's own flat map, which already shows the
        // spot (a second try, below, finds the tiles loaded). Never a blank map. 3D asked for still opens after 2.5 s
        // (the sky and the ground fill in as they come; Low power 3D test 2026-11-28: closing it there kept 3D shut).
        if (und && !r) again();   // asked while the last map was still closing: it opens once more after that
        if (und && r && r.under && (r.drawn === false || (r.drawn === undefined && flat && Date.now() - askedAt >= 2500))) {
          // 3D tapped while the one map waited: native 3D opens once this one has closed (it answers after 2.5 s, the
          // ground filling in as it comes), as a 3D tap on the page's flat map does (tough conditions test 2026-11-28).
          want3d = flat && tipOnOpen; again();
          open = false; underAsk = false; rest(); tipOnOpen = false; if (flat) flatFails++;
          if (isAdmin() && window.tfUse) window.tfUse("view", "Native map not drawn in time · the 2D map stays", Date.now() - askedAt);
          TrailMap.close().catch(() => { want3d = false; });
          return false;
        }
        if (und && open && r && r.under) {
          enterUnder();
          if (base !== baseNow()) sendBase();   // a sport or style picked while 3D opened: it opened with the one before
          focusSent = false; sendFocus();   // a new native map starts with nothing faded
          // How long the phone's own map took to draw the spot, once a visit (usage page's Speed card, alex 2026-11-29:
          // weak signal plan, to see whether a bigger saved map helps). Builds from 2026-11-28 say drawn: true.
          if (r.drawn === true) { try { window.dispatchEvent(new Event("tf:mapdrawn")); } catch {} }   // the launch screen can go (native.js)
          // 3D that opened before all was in (r.drawn missing): "late" in alex's own log only, no time to count.
          if (picked && leftAt < tapped) nativeTimes({ ...r.times, late: r.drawn !== true }, Date.now() - picked, true);
          if (r.drawn === true && !drawTimed && window.tfUse) { drawTimed = true; window.tfUse("speed", "native", Date.now() - askedAt); nativeTimes(r.times, Date.now() - askedAt); }
          pageMoved();   // the page's map moved while the native one loaded
          shown = true; rest(); restSoon(3000); later(300);   // the trails further out (collect's first)
          if (flat) { flatFails = 0; if (tipOnOpen === true || (tipOnOpen && autoFor === sportNow())) tip(true); syncSoon(); }   // a sport or style picked while it opened
          tipOnOpen = false;
          return true;
        }
        tipOnOpen = false;
        // Opened over the page (an older build): the page's keys are hidden behind it, so the native map gets them.
        if (underAsk) { underAsk = false; window.tfNative.send("ground"); }
        // The one map must be under the page (never a native screen over it): anything else closes again, and after
        // twice the page's own flat map stays for this visit.
        if (flat && open) { flatFails++; rest(); TrailMap.close().catch(() => {}); return false; }
        shown = true; rest(); restSoon(3000);
        return true;
      }, () => { if (seq !== openSeq || seq === ended) return null; if (seq === dropped) { dropDone(); return null; } note(false); again(); open = false; shown = false; underAsk = false; rest(); forget(); flatOpening = false; tipOnOpen = false; if (flat) flatFails++; return false; });
  }
  btn.addEventListener("click", () => openNative(false));
  btn3d.addEventListener("click", () => openNative(true));

  // ---------- the map's 3D button opens native 3D (alex only, see the top) ----------
  const tf = (k, d) => { try { const v = localStorage.getItem("tf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const pressed = (id) => { const b = document.getElementById(id); return !!b && !b.hidden && b.getAttribute("aria-pressed") === "true"; };
  const GROUND = ["slope", "aspect", "flats", "elev", "fresh", "snowfc1", "snowfc2", "snowfc"];   // winter.js GROUND, but avalanche
  const HUNT_WEB = ["land", "lots", "reach", "forest", "burns", "cut", "wet", "slope", "aspect"];   // a hunting.js from before tfHunt.web3d
  // The ground layers (native-ground.js: elevation lines, sun and shade, Skiing's ground colours, Hunting's slope angle and
  // aspect) open in native 3D once this phone's app build has shown it draws them ("tf-native-ground", set the first
  // time a native 3D map with them opens); older builds keep the web 3D map for them.
  // Android: a build whose TrailMap.features lists "ground" / "avy" draws them (NativeGround.java, NativeAvalanche.java).
  // Waiting for the flag there kept Skiing (avalanche on) on the web 3D map for good, since only a native 3D map that
  // opened sets it (side-by-side test 2026-11-22; alex: the map never switches between web and native).
  const groundNative = () => { try { return localStorage.getItem("tf-native-ground") === "1" || (android && !!nativeKeys && nativeKeys.has("ground")); } catch { return false; } };
  const avyNative = () => { try { return localStorage.getItem("tf-native-avy") === "1" || (android && !!nativeKeys && nativeKeys.has("avy")); } catch { return false; } };
  // Hunting's picture layers the same way ("tf-native-huntpics": NativeHunting.swift says "huntPics" in any sport's native 3D).
  const huntPicsNative = () => { try { return localStorage.getItem("tf-native-huntpics") === "1" || (android && !!nativeKeys && nativeKeys.has("hunt")); } catch { return false; } };
  TrailMap.addListener("huntPics", () => { try { localStorage.setItem("tf-native-huntpics", "1"); } catch {} });   // here: hunting.js may not be loaded yet
  const webOnly = () => {
    if (fullNative()) return false;   // every layer is drawn natively on this build
    // Avalanche: native 3D only once this phone's build has shown its avalanche card (native-avalanche.js, "tf-native-avy"),
    // or, on Android, once the build lists "avy" and "ground" (avyNative, groundNative above).
    if ((tf("avy", false) === true || pressed("avyBtn")) && !(groundNative() && avyNative())) return true;
    const ground = groundNative();
    if (!ground && ["contourBtn", "shadeBtn"].some(pressed)) return true;
    // Hunting: what this build can't draw opens the web 3D map (hunting.js tfHunt.web3d; NativeHunting.swift and
    // native-ground.js draw the rest). Not stored yet = Hunting's first-time set (zones, parks, scent cone): all native.
    if (document.body.classList.contains("sport-hunt")) {
      const hunt = tf("huntLayers2", null);
      if (window.tfHunt && window.tfHunt.web3d) { if (window.tfHunt.web3d(ground, huntPicsNative())) return true; }
      else if (Array.isArray(hunt) && hunt.some((k) => HUNT_WEB.filter((x) => !ground || (x !== "slope" && x !== "aspect")).includes(k))) return true;
    }
    if (ground || !document.body.classList.contains("sport-ski")) return false;
    const shown = tf("skiLayers2", null);
    return Array.isArray(shown) && shown.some((k) => GROUND.includes(k));
  };
  // Another script showing something in 3D (a ski tour's Flyover, native-flyover.js) asks here first: native 3D opens
  // at { lat, lon, zoom } (MapLibre's zoom) where the 3D button would open it, and the answer is a promise of true once
  // it's open; false (now, or if it couldn't open) means the web 3D map is the one (not alex, a web-only layer on,
  // already in 3D).
  // Android (android-app/plugins/TrailMap, alex 2026-11-21): its native 3D is built up feature by feature, so the 3D
  // button opens it only once that build draws every feature this page sends to native 3D (TrailMap.features); until
  // then the web 3D map opens as before and nothing goes missing, and "Native 3D (test)" in Layers opens it to try.
  const drawsAll = () => !android || fullNative() || (!!nativeKeys && [...feats.keys()].every((k) => nativeKeys.has(k)));
  window.tfNative.view = (at) => {
    if (open && under && canFlat() && !tipped) {   // the one map: tipped up where asked, in one move
      let cam = null;
      if (at && isFinite(at.lat) && isFinite(at.lon)) {
        following = true;
        try { map.setView([at.lat, at.lon], Math.round((at.zoom || 13) + 1), { animate: false }); } finally { following = false; }
        cam = { lat: at.lat, lon: at.lon, zoom: at.zoom || 12 };
        nativeAt = { lat: at.lat, lon: at.lon, zoom: cam.zoom, fz: map.getZoom(), pitch: nativeAt && nativeAt.pitch, bearing: nativeAt && nativeAt.bearing };
      }
      tip(true, cam);
      return Promise.resolve(true);
    }
    if (open || !nativeOn() || map.getContainer().classList.contains("is3d") || !drawsAll() || webOnly()) return Promise.resolve(false);
    if (at && isFinite(at.lat) && isFinite(at.lon)) map.setView([at.lat, at.lon], Math.round((at.zoom || 13) + 1), { animate: false });
    return openNative(true);
  };
  // map3d.js asks here before it builds the web 3D map (set3d). On a full native build it never does: a tap on 3D, a
  // tilt, a tour or route that wants 3D, another script clicking 3D all open native 3D instead; the 3D a sport opens on
  // by itself (Skiing, or the app reopening in 3D) stays on the flat map, one tap away (native 3D covers the whole
  // screen). While this build's keys aren't known yet (a moment after the app opens), the 3D a sport opens on waits
  // for them: retry() asks again.
  // Never the web 3D map on a full native build (alex 2026-11-21, after an update seemed to bring back an old version:
  // "I don't want that to happen again"), not even when the native screen can't open: the flat map stays, with a note.
  // The phone test fails if any way into 3D builds the web 3D map here (scripts/phone-test.mjs, "App builds").
  const native3d = () => openNative(true).then((ok) => { if (ok === false && window.tfToast) window.tfToast("3D didn't open. Try again in a moment."); return ok; });
  // Opening the app in Skiing: seen from above, with 3D one tap away, whichever comes first, the phone's map or Skiing's
  // own 3D (that one isn't taken up until another sport is picked, or a first visit's welcome closes).
  let atStart = document.body.classList.contains("sport-ski");
  document.addEventListener("tf:welcomed", () => { atStart = false; }, { once: true });
  window.tfNative3d = {
    claim(auto, retry) {
      if (auto && atStart && oneMap()) return true;
      // The one map: 3D tips it (also Skiing's own 3D at start, as the 3D it remembers), once it's open.
      if (open && flatOpening) { if (!auto) tapOpening(); else autoTip(); return true; }
      if (open && under && canFlat()) { if (!tipped) tip(true); return true; }
      if (auto && !open && oneMap()) { autoTip(); return true; }
      // The phone's own map drew nothing this visit ("notDrawn" below): the 3D a sport opens on by itself stays on the
      // flat map (a tap on 3D tries native 3D again), never the web 3D map (Android's Skiing opened it, Low power 3D test).
      if (auto && notDrawn) return true;
      if (!ios && !android) return false;
      if (!ready()) { if (typeof retry === "function") keysWait.push(retry); return true; }
      if (!fullNative() || webOnly()) return false;
      if (!auto && !open) native3d();
      return true;
    },
  };
  const map3d = document.getElementById("btn3d");
  if (map3d) map3d.addEventListener("click", (e) => {
    // Only a real tap, going from the flat map into 3D: another script's click goes to map3d.js's set3d, which asks
    // claim() above (native 3D on a full native build, the web 3D map on older builds).
    if (open && !under && flatOpening) { e.stopImmediatePropagation(); e.preventDefault(); tapOpening(); return; }   // still opening
    if (open && under) {
      e.stopImmediatePropagation(); e.preventDefault();
      // The one map seen from above: 3D (a tap, or another script asking for 3D) tips it up in place.
      if (canFlat() && !tipped) { tip(true); return; }
      // "2D map": on Winter it tips back down (the one map); on another style, back to the page's own flat map.
      if (!e.isTrusted) return;
      if (canFlat() && oneMap()) tip(false); else TrailMap.close().catch(() => {});
      return;
    }
    if (!e.isTrusted || open || !nativeOn() || map.getContainer().classList.contains("is3d") || !drawsAll() || webOnly()) return;
    e.stopImmediatePropagation(); e.preventDefault();
    native3d();
  }, true);
  // "Layers" on the native 3D screen (builds from 2026-11-21): the page's own Layers over it; the native screen steps
  // aside while Layers is open (native-tools.js "cover") and comes back as it was, with the map style picked there. If
  // something now on can only be drawn by the web 3D map, the web 3D map takes over (nothing goes missing).
  let toWeb = false, layersWatch = null, layersPick = null;
  const lmenu = document.getElementById("layersMenu");
  TrailMap.addListener("layers", () => {
    const lb = document.getElementById("layersBtn");
    // Only with the page side that steps the screen aside (native-tools.js "tools"); otherwise no answer, and the
    // screen goes the old way after 1.5 s (the web 3D map with its Layers).
    if (!open || !open3d || !lb || !lmenu || !feats.has("tools")) return;
    TrailMap.layer({ key: "layers", data: "ok" }).catch(() => {});   // answered: the screen waits for the step aside
    watchLayers();
    if (lmenu.hidden) lb.click();
    window.tfNative.send("tools");   // steps aside now, not at the next look
  });
  // While Layers is open over native 3D: the style picked there goes to the native map once it closes, and a layer only
  // the web 3D map draws (older builds) hands over to it. Over native 3D under the page (enterUnder), the page's own
  // Layers button opens it, with nothing to step aside.
  function watchLayers() {
    const base0 = (document.getElementById("basemap") || {}).value;
    // A style tapped in Layers goes to the native map even when the flat map was on it already: Skiing's native 3D shows
    // Winter over a Satellite flat map, and Satellite tapped there must show Satellite.
    const tiles = document.getElementById("lmTiles");
    let picked = null;
    if (tiles && layersPick) tiles.removeEventListener("click", layersPick);
    layersPick = (e) => { const b = e.target.closest("[data-base]"); if (b) picked = b.dataset.base; };
    if (tiles) tiles.addEventListener("click", layersPick);
    if (layersWatch) layersWatch.disconnect();
    layersWatch = new MutationObserver(() => {
      if (!lmenu.hidden) return;
      layersWatch.disconnect(); layersWatch = null;
      if (tiles) tiles.removeEventListener("click", layersPick);
      layersPick = null;
      if (!open) return;
      if (webOnly()) { toWeb = true; TrailMap.close().catch(() => { toWeb = false; }); return; }
      const base = (document.getElementById("basemap") || {}).value;
      if (under && canFlat() && !tipped && !oneMap()) return;   // the one map seen from above, off Winter: closes (below)
      if (base && (picked || base !== base0)) { const b = base === "advtopo" ? baseFor(base) : base; setBase(b); TrailMap.layer({ key: "base", data: b }).catch(() => {}); }
    });
    layersWatch.observe(lmenu, { attributes: true, attributeFilter: ["hidden"] });
  }
  // The page's My location over native 3D under it: the native map follows you, as its own Me button did.
  const locBtn = document.getElementById("locate");
  if (locBtn) locBtn.addEventListener("click", (e) => {
    if (!open || !under) return;
    e.stopImmediatePropagation(); e.preventDefault();
    camAt = Date.now();
    TrailMap.layer({ key: "under", data: JSON.stringify({ me: true }) }).catch(() => {});
    // Location turned off: the native map does nothing, so the page says why (the tough conditions test, 2026-12-23).
    // The iPhone's map says so itself ("meDenied" below: the page's own question there is a second one). On Android the
    // page asks, and tells the map once that's answered: it couldn't follow before ("meAllowed").
    if (!android || !navigator.geolocation) return;
    const now = () => { if (open && under) TrailMap.layer({ key: "under", data: JSON.stringify({ meAllowed: true }) }).catch(() => {}); };
    navigator.geolocation.getCurrentPosition(now, (err) => { if (err.code !== 1) now(); if (window.tfLocOff) window.tfLocOff(err.code !== 1); }, { maximumAge: Infinity, timeout: 12000 });
  }, true);
  TrailMap.addListener("meDenied", () => { if (window.tfLocOff) window.tfLocOff(); });
  const lbtn = document.getElementById("layersBtn");
  if (lbtn && lmenu) lbtn.addEventListener("click", () => { if (open && under) setTimeout(() => { if (open && under && !lmenu.hidden) watchLayers(); }, 0); });
  // "Layers" on an older native 3D screen: the web 3D map here, with its Layers open.
  TrailMap.addListener("closed", (e) => {
    if (toWeb) { toWeb = false; if (map3d && !map.getContainer().classList.contains("is3d")) map3d.click(); return; }
    if (!e.layers || !map3d) return;
    if (fullNative()) { const lb = document.getElementById("layersBtn"); if (lb && lmenu && lmenu.hidden) lb.click(); return; }   // no web 3D here
    if (!map.getContainer().classList.contains("is3d")) map3d.click();
    const layers = document.getElementById("layersBtn");
    if (layers) setTimeout(() => { if (!lmenu || lmenu.hidden) layers.click(); }, 600);
  });
  // ---------- one map on Winter (alex 2026-11-22: "What to do think about having just one map? Using only the 3d map and
  // the 2d view is the a top view of 3d? ... the transition between the 2d map and 3d when you tilt is not smooth", then
  // "Can we just do that with the winter map for now?") ----------
  // On an app build that can (TrailMap.features has "flat": NativeFlat.swift, NativeFlat.java), Skiing's 2D on Winter is
  // the native map under the page seen straight down: the 3D button (or a tilt, a tour, another script asking for 3D)
  // tips it up in place and "2D map" tips it back down, with no change of map. Two fingers sliding on it tilt it too (the
  // native map's own gesture), and the button follows. Picking another style or sport, the page's own flat map comes
  // back as before (in 3D, other styles stay on native 3D, as today). alex only first (as 3D under the page was until 12-25).
  // If the native map can't open under the page, the page's own flat map stays.
  let flatFails = 0, syncT = 0, cardUp = false, notDrawn = false;
  function canFlat() { return !!nativeKeys && nativeKeys.has("under") && nativeKeys.has("flat"); }
  // Also Hiking, Fishing and Hunting on their summer photos (alex 2026-11-22: "it should be by default a satelite map like
  // skiing using the 3d map for the 2d too", Summer, "but not mtb, leave mtb like it is now").
  const ONE_SUMMER = ["sport-hike", "sport-fish", "sport-hunt"];
  function oneMapStyle() {
    const b = document.body.classList, sel = (document.getElementById("basemap") || {}).value;
    if (b.contains("sport-ski")) return sel === "winter";
    return ONE_SUMMER.some((c) => b.contains(c)) && (sel === "sat" || sel === "sathybrid");
  }
  function oneMap() {
    return isAdmin() && canFlat() && flatFails < 2 && oneMapStyle() && drawsAll() && !webOnly();
  }
  // cam: where to tip it (a tour or a route asking for 3D at its spot).
  function tip(on, cam) {
    tipped = on; b3Label(); camAt = Date.now();
    setTimeout(b3Label, 0);   // after map3d.js's own button update, when it asked (claim)
    TrailMap.layer({ key: "under", data: JSON.stringify({ tilt: on, ...(cam ? { cam } : {}) }) }).catch(() => {});
  }
  // The one map still waits for its pictures (up to 15 s) and nobody needs it any more: it closes now, and the new sport's
  // own map, or 3D if it was tapped, opens right after. Before, 3D tapped in MTB waited for Skiing's Winter map to give
  // up first (the tough conditions test, Android, 2026-12-26).
  function dropOpening() {
    if (dropped || !open || !flatOpening || under) return;
    const seq = dropped = openSeq;
    // (nothing to close, the open came while the last map was still closing: no "closed" comes, so it ends here)
    const ends = () => setTimeout(() => { if (dropped === seq) dropDone(); }, 500);
    TrailMap.close().then(ends, ends);
  }
  function dropDone() {
    open = false; forget(); dropEnds(); rest(); closing = false;
    if (want3d) { want3d = false; bySwitch = true; native3d(); } else syncNow();
  }
  // 3D tapped while the one map opens: it tips up once it's in. With no signal nothing more comes after the first moments:
  // 3D opens with what the phone has.
  let tapWait = 0;   // the open 3D was tapped in: a second tap doesn't start the wait again
  function tapOpening() {
    tipOnOpen = true;
    const seq = openSeq;
    if (tapWait === seq) return;
    tapWait = seq;
    setTimeout(() => { if (seq === openSeq && !navigator.onLine) dropOpening(); }, 1500);
  }
  let closing = false;   // closed for a sport switch, seen from above: opens again at once, not half a second later (tipped up: want3d does)
  function oneMapSync() {
    syncT = 0;
    if (open) {
      if (flatOpening && !under) {   // still opening, for a sport or style left since
        if (nativeBase !== baseNow() || !oneMap()) { closing = true; dropOpening(); }
        return;
      }
      // Into Skiing on a map opened without Winter (the app only has it when the map was opened with it; alex 2026-11-30,
      // from Hunting's Satellite to Skiing: 3D stayed on Satellite): it closes and opens again. A map under the page has it
      // since 2026-12-30: that closing left the screen dark, then white for 2 s (alex's recording 12-29 22:39, Skiing to
      // MTB), so the map that's there takes the new sport's style and trails (sendBase), as between the other sports.
      // A Flyover still flying a tour of the sport left ends with its map, as before: the app stops it only on a touch.
      if (under && open3d && !flatOpening && ((!openWinter && document.body.classList.contains("sport-ski")) || (flySport != null && flySport !== sportNow()))) {
        want3d = tipped && !mapEl.classList.contains("is3d");
        closing = !want3d; clearTimeout(switchWait); switchWait = 0; switchTaps.clear();   // the next map times this switch, not the one leaving
        TrailMap.close().catch(() => { want3d = false; });
        return;
      }
      // Seen from above on a style or sport without the one map now: the page's own flat map, as before.
      if (under && canFlat() && !tipped && !oneMap()) TrailMap.close().catch(() => {});
      return;
    }
    if (!oneMap() || document.hidden || mapEl.classList.contains("is3d") || (lmenu && !lmenu.hidden)) return;
    bySwitch = true;
    openNative(true, true);
  }
  // The flat map's own close photos wait while the phone's map opens over it (index.html photoGrid "hold"): until that one
  // has shown and had 2 s to sharpen, or 4 s in all (2.5 until 2027-01-02: in Low Power Mode both maps then fetched the same photos). The app hasn't said what it can draw yet: it may still come.
  // null: the phone's map isn't coming, or there's no signal (photos saved on the phone cost no network): no wait.
  let flatFrom = 0;   // when this opening was first waited for: squares made over 3 s later (a map moved meanwhile) don't wait
  window.tfNative.flatWait = () => {
    if (!flatOpening) flatFrom = 0; else if (!flatFrom) flatFrom = performance.now();
    const soon = () => (ready() ? oneMap() : isAdmin() && oneMapStyle());
    if (under || !navigator.onLine || !soon() || !(flatOpening ? performance.now() - flatFrom < 4500 : (!open && performance.now() < 6000))) return null;
    const end = Date.now() + 4000;
    return new Promise((ok) => {
      const look = () => { if (under) setTimeout(ok, 2000); else if (Date.now() > end || !soon()) ok(); else setTimeout(look, 100); };
      look();
    });
  };
  const syncSoon = () => { clearTimeout(syncT); syncT = setTimeout(oneMapSync, 500); };
  // A sport or map style picked: right away (alex 2026-12-07: "When I changed from hunting to mtb it took to long for the
  // trails to appear"); the sport and its style come one after the other, a moment apart, and are taken together.
  // At the next frame: a timer could wait behind the page's sorting of new trails (scheduler.yield goes first). A timer
  // too, for a page that draws no frames (hidden).
  const syncNow = () => {
    clearTimeout(syncT);
    const t = (syncT = setTimeout(oneMapSync, 100));
    requestAnimationFrame(() => { if (syncT === t) { clearTimeout(t); oneMapSync(); } });
  };
  TrailMap.addListener("moved", (e) => {
    // Seen from above off Skiing's Winter (a change it missed): the page's own flat map.
    if (open && under && canFlat() && !tipped && !flatOpening && !oneMap()) { syncSoon(); return; }
    if (!open || !under || !e || !isFinite(e.pitch) || !canFlat() || !oneMap()) return;
    const t = e.pitch > 8;
    if (t !== tipped) { tipped = t; b3Label(); }
  });
  TrailMap.addListener("closed", () => { if (!leftGone && open) return; tipped = true; cardUp = false; if (closing) syncNow(); else syncSoon(); closing = false; });
  // The phone's own map drew nothing 8 s after opening (builds from 2026-11-27: alex's iPhone showed the page's buttons
  // over a black screen in every sport): back to the page's own flat map, with a note, and it doesn't open again by
  // itself this visit (a tap on 3D tries again). Never the web 3D map.
  // lowPower: the phone's Low Power Mode (iPhone) or Battery Saver (Android) was on, the cause on alex's iPhone 2026-11-27.
  TrailMap.addListener("notDrawn", (e) => {
    if (!open) return;
    flatFails = 2; notDrawn = true;
    const low = !!(e && e.lowPower);
    if (isAdmin() && window.tfUse) window.tfUse("view", `Native map drew nothing${low ? " · power saving on" : ""}`, 0);
    TrailMap.close().catch(() => {});
    const m = !low ? "The map couldn't draw on this phone, so the 2D map is shown."
      : ios ? "The map may not draw while Low Power Mode is on. Turn it off in Settings to see 3D."
      : "The map may not draw while Battery Saver is on. Turn it off in Settings to see 3D.";
    if (window.tfToast) window.tfToast(window.tfLang && window.tfLang.t ? window.tfLang.t(m) : m);
  });
  // The phone warned that memory is short while its map was open (builds from 2026-12-02; alex's iPhone 2026-12-01 5:44 PM:
  // the map went black a moment after drawing): in alex's own usage log, with the memory the app could still use.
  TrailMap.addListener("memoryLow", (e) => {
    window.dispatchEvent(new Event("tf:nativememlow"));   // native-air-lifts.js takes its blocks off a while
    if (isAdmin() && window.tfUse) window.tfUse("view", `Native map memory warning${e && e.free > 0 ? ` · ${e.free} MB free` : ""}${e && e.graphics > 0 ? ` · map pictures ${e.graphics} MB${e.metal > 0 ? ` · all graphics ${e.metal} MB · app ${e.app} MB` : ""} · zoom ${(+e.zoom).toFixed(1)}` : ""}`, 0);
  });
  // The page wasn't see-through over the phone's map and the app set it again (builds from 2026-12-02; alex's iPhone
  // 2026-12-02 11:44 AM: plain white in Skiing after a quick reopen): in alex's own usage log.
  TrailMap.addListener("seeThrough", (e) => {
    if (isAdmin() && window.tfUse) window.tfUse("view", `Native map: page set see-through again${e && e.force ? " · on opening" : ""}`, 0);
  });
  TrailMap.addListener("card", (e) => { cardUp = !!(e && e.up); });   // Android's own card on the map (Back closes it first)
  ["tf:sport", "tf:basemap"].forEach((n) => window.addEventListener(n, syncNow));
  ["tf:admin", "tf:map3d"].forEach((n) => window.addEventListener(n, syncSoon));
  // The sport itself (the page's body class), however it changed: leaving Skiing never leaves its Winter map behind
  // (alex 2026-11-22: "I switched from skiing to hiking and still see all the skiing layer plus hiking points").
  let sportWas = document.body.className.match(/\bsport-\w+/g) || [];
  new MutationObserver(() => {
    const now = document.body.className.match(/\bsport-\w+/g) || [];
    if (now.join() !== sportWas.join()) { sportWas = now; if (!document.body.classList.contains("sport-ski")) atStart = false; syncNow(); }
  }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  // Back in the app: at once. Going away: after the usual pause, so a quick look at Control Center leaves it as it was.
  document.addEventListener("visibilitychange", () => (document.hidden ? syncSoon() : syncNow()));
  // The menu closed: at the next frame too (it waited half a second after a sport picked with the menu open). Opened
  // again: what comes next (a style picked) is no sport switch.
  if (lmenu) new MutationObserver(() => { if (lmenu.hidden) { menuGone = Date.now(); syncNow(); } else { pickedAt = 0; syncSoon(); } }).observe(lmenu, { attributes: true, attributeFilter: ["hidden"] });
  let was3d = mapEl.classList.contains("is3d");   // the web 3D map closing (older builds, Android's testers)
  new MutationObserver(() => { const now = mapEl.classList.contains("is3d"); if (now !== was3d) { was3d = now; syncSoon(); } }).observe(mapEl, { attributes: true, attributeFilter: ["class"] });
  // Opening the app: the phone's map 150 ms after it says what it can draw, not 500 ms (alex 2026-12-07: "If it can be
  // quicker than 2sec make it quicker"); the moment lets the page's sport and style settle first.
  // At once when Skiing's Winter is already set (alex's recording 2026-12-30: a blurry photo for half a second before the
  // phone's sharp map): nothing is left to settle, and the page's later scripts send their layers as they load.
  // A map left from before a reload (the end of this file) has to be gone first: its "closed" would end the new one.
  // The app just started (nothing loaded before in this window: sessionStorage is empty): there can't be one.
  let cleared = (() => { try { return !sessionStorage.getItem("tf:loadAt"); } catch { return false; } })();
  const skiNow = () => document.body.classList.contains("sport-ski");
  const syncStart = () => {
    clearTimeout(syncT);
    if (cleared && !open && skiNow() && oneMap()) { oneMapSync(); return; }
    syncT = setTimeout(oneMapSync, 150);
  };
  // First of all, before any open: a map left from before this page loaded goes (the end of this file). After the listeners
  // above: the app says "closed" to those that are there by then.
  let leftClose = null;
  try { leftClose = TrailMap.close ? Promise.resolve(TrailMap.close()) : null; } catch {}
  keysWait.push(syncStart);
  if (nativeKeys) syncStart();
  window.addEventListener("tf:basemap", () => { if (!startAt.asked && skiNow() && ready()) syncStart(); }, { once: true });   // Skiing's Winter, set a moment after this script

  // "Full map" (alex 2026-12-29: Skiing opens with a full map in 2 seconds, proven with times from alex's own phone): from the
  // start of the page to a sharp photo at every one of 35 points of the screen, on the map people see (the phone's own once
  // it shows, else the page's). "First photo" read fine that day with whole squares missing. The coarse pictures shown
  // meanwhile don't count since 2026-12-31: alex's recording of 12-30 4:59 PM was sharp 2.4 s after the tap, and this had said
  // 0.9 s, with the map still blurry. Sent as a load time (usage.js), with which map it was, and how long after the last load,
  // for alex's phone: a page that loads again by itself shows there.
  const photoAt = () => {
    const box = mapEl.getBoundingClientRect(), got = [], soft = [];   // soft: a winter square whose own photo hasn't come (index.html photoGrid)
    map.eachLayer((l) => {
      if (!l._tiles) return;
      for (const t of Object.values(l._tiles)) if (t.current && t.el._end === false) soft.push(t.el.getBoundingClientRect()); else if (t.loaded && ((t.el._end && t.el._pic) || (t.el.matches("img") ? t.el : t.el.querySelector("img") || {}).naturalWidth > 1)) got.push(t.el.getBoundingClientRect());
    });
    if (!got.length) return false;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) {
      const x = box.left + box.width * (i + 0.05) / 4.1, y = box.top + box.height * (j + 0.05) / 6.1;
      const on = (r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
      if (soft.some(on) || !got.some(on)) return false;
    }
    return true;
  };
  const fullMap = (how) => {
    const ms = Math.round(performance.now()), use = window.tfUse;
    if (!use) return;
    if (how) use("speed", "full map", ms);
    if (isAdmin()) use("view", `Full map: ${how || "not after 20 s"} · ${sportNow().replace("sport-", "")}`, ms);
  };
  try {
    const last = +sessionStorage.getItem("tf:loadAt") || 0, now = Date.now();
    sessionStorage.setItem("tf:loadAt", String(now));
    if (last && now - last < 120000 && isAdmin()) setTimeout(() => { if (window.tfUse) window.tfUse("view", "Page loaded again", now - last); }, 3000);
  } catch {}
  // Only an opening: another sport or map style picked by hand meanwhile isn't one.
  let touched = false, picked = false;
  window.addEventListener("pointerdown", () => { touched = true; }, { capture: true, passive: true, once: true });
  ["tf:sport", "tf:basemap"].forEach((n) => window.addEventListener(n, () => { if (touched) picked = true; }));
  const fullLook = () => {
    if (picked) return;
    if (document.hidden || !oneMapStyle() || mapEl.classList.contains("is3d")) { if (performance.now() < 20000) setTimeout(fullLook, 300); return; }
    if (under) { requestAnimationFrame(() => requestAnimationFrame(() => fullMap("the phone's map"))); return; }   // two frames on: shown, not only answered
    if (photoAt()) { fullMap("the page's map"); return; }
    if (performance.now() < 20000) setTimeout(fullLook, underAsk ? 400 : 150); else fullMap("");
  };
  setTimeout(fullLook, 300);

  // A native map this page opened before it reloaded (the language switch, a sign-in, an update) stays on the phone,
  // under or over the new page, which doesn't know about it: it's closed now (the "closed" above moves the flat map to
  // where it was). Otherwise the next 3D went to that old map without opening it under the page, the page stayed over
  // it, and the 3D button and the tilt seemed to do nothing (alex 2026-11-22, after switching to French).
  // At once, not in a timer: on a busy phone a timer waits behind every script still to run. (The apps send "closed" before
  // they answer close(), in order.)
  const gone = () => { leftGone = cleared = true; if (!startAt.asked && skiNow() && ready()) syncStart(); };
  if (leftClose) leftClose.then(gone, gone); else gone();
})();
