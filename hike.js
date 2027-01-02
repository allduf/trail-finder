// Hiking, the sixth sport in the sport menu (MTB / Skiing / Hunting / Fishing / Adventure moto / Hiking).
// alex (2026-11-02): "would it help adding hiking to our app? it will go reach more people?", then picked "Build a lean
// version now": a Hiking mode built on what the app already has, with the Canadian extras the big hiking apps do poorly.
// winter.js owns the sport menu and loads this file the first time Hiking is picked (the other sports never load it).
// It sets body.sport-hike (and body.sport-alt, which hides the MTB parts) and sends "tf:sport".
// The panel, top to bottom (the same order as every sport's tab):
//  - A place search, the Today line (weather here, the snow line, sunset) and four buttons: Hikes here, Snow line,
//    Passes, Saved.
//  - The hike you tapped: grade (the hardest part, from OpenStreetMap's sac_scale), length, loop or one way, heights
//    and time (Open-Meteo elevation), the snow at its highest point today, the park it's in and the pass it needs, and
//    the closures, warnings and wildfires near it (the nightly closures.json and fires files the app already has).
//  - Hikes in view: every named hiking trail and hiking route in view, nearest first, by grade.
// Map: hiking trails coloured by grade as MTB trails are (green easy, blue moderate, black hard, red dashed expert, grey not graded),
// fetched from OpenStreetMap (Overpass) for the squares in view at zoom 11 and up, kept on the phone for a week. They
// are ordinary Leaflet lines, so the 3D map copies them (with their names and taps) by itself (map3d.js).
// Recording a hike: the Hike tab (navigate.js) saves the track with sport "hike"; My hikes lists them.
// Up to the other sports (alex 2026-11-02: "i want hiking to be as good as all the other sports"):
//  - Hiking's own layers in Layers (like Moto and Fishing): trailheads and parking, huts, shelters and campsites,
//    viewpoints and waterfalls, water and toilets, slope angle. The places come with the trails: the weekly job's
//    data/hike-places-<zone>.json for the home zones, the same Overpass ask for the squares elsewhere. They're
//    Leaflet circle dots, so the 3D map shows and taps them too.
//  - Today: where to hike today near the middle of the map: the nearest hikes' highest points (Open-Meteo
//    elevation, a few points each) and the snow there right now (Open-Meteo, all of them in one ask), with the
//    closures and wildfires near each: snow-free first.
//  - The hike card: a height profile, where to start (the nearest trailhead or parking) and what's along it.
//  - Plan a hike: tap points on the map (2D or 3D) and the route follows the footpaths and hiking trails (Valhalla's
//    pedestrian routing, the same server Moto plans on), up to the grade you pick; distance, climb, time, profile and
//    the snow at its top; save it (synced), follow it (navigate.js tfRide.follow) or send it as a GPX file.
(() => {
  "use strict";
  const map = window.tfLeaflet, sel = document.getElementById("sport");
  if (!map || !sel || !window.L || window.tfHike) return;
  const store = {
    get(k, d) { try { const v = localStorage.getItem("tf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) {
      try { const s = JSON.stringify(v); if (localStorage.getItem("tf:" + k) === s) return; localStorage.setItem("tf:" + k, s); window.dispatchEvent(new Event("tf:setting")); } catch {}
    },
  };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (id) => document.getElementById(id);
  const isHike = () => document.body.classList.contains("sport-hike");
  const phone = () => matchMedia("(max-width: 760px)").matches;
  const timeout = (ms) => (AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);
  const getJ = (url, ms = 15000, opt = {}) => fetch(url, { signal: timeout(ms), ...opt }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  // Weather checked across three models (wxcheck.js): the middle value of Environment Canada, ECMWF and NOAA.
  const wxGet = (url, opts) => (window.tfWx ? window.tfWx.getChecked(url, undefined, opts) : getJ(url));
  const kmTo = (a, b) => Math.hypot((a[1] - b[1]) * 111.32 * Math.cos((a[0] * Math.PI) / 180), (a[0] - b[0]) * 110.57);
  const fmtKm = (k) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.km(k) : (k < 1 ? `${Math.round(k * 1000)} m` : k < 10 ? `${k.toFixed(1)} km` : `${Math.round(k)} km`));
  const fmtM = (m) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.ele(m) : `${Math.round(m).toLocaleString()} m`);
  const fmtH = (h) => { const m = Math.max(15, Math.round((h * 60) / 15) * 15); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}`; };
  // A clock time the weather gives ("2026-12-25T16:20", the spot's own clock), in the app's language (clockOf, below).
  const hm = (iso) => (iso ? clockOf(String(iso)) : "");
  // A link as people typed it on the map: only a web address is used ("www.kcts.ca" opened a page that doesn't exist on
  // our own site, Fable bug hunt 2026-12-25), cleaned by place-site.js.
  const siteUrl = (v) => (window.tfPlaceSite && window.tfPlaceSite.url ? window.tfPlaceSite.url(v) : /^https?:\/\/[^\s"<>]+$/i.test(String(v || "").trim()) ? String(v).trim() : "");
  // A number as people typed it on the map ("2504m", "1,250", "13;10"): read from the start, or null.
  const numOf = (v) => { const t = String(v == null ? "" : v).trim(), n = parseFloat(/^\d{1,3}(,\d{3})+(\.\d+)?\b/.test(t) ? t.replace(/,/g, "") : t.replace(",", "."));
    return isFinite(n) && n > 0 ? (/^[\d.,\s]+(ft|feet|')/i.test(t) ? Math.round(n * 0.3048) : n) : null; };   // "8200 ft" is 2,499 m
  const ACC = "#2b8a3e";   // the Hiking accent (forest green)
  const FILL = "#28823a";   // the same green under white words, a touch darker so they read (4.5 to 1)
  const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
  const MIN_ZOOM = 11;

  // ---------- grades ----------
  // OpenStreetMap's sac_scale (the Swiss Alpine Club hiking scale), in the words Canadian parks use, with the mountain
  // bike colours and marks (alex 2026-12-01: "the same color grading as the mtb"): easy green, moderate blue, hard black,
  // expert double black (red, dashed on the map: alpine routes), not graded grey, as index.html's DIFF and UNRATED.
  const GRADES = [
    { k: "none", label: "Not graded", sub: "No grade on the map yet", c: "#8a8f98", sym: "" },
    { k: "easy", label: "Easy", sub: "A clear path, easy footing", c: "#2f9e44", sym: "●" },
    { k: "moderate", label: "Moderate", sub: "Mountain trail: steep or rough in parts", c: "#1c6fe0", sym: "■" },
    { k: "hard", label: "Hard", sub: "Demanding: exposed bits, sure footing needed", c: "#1b1b1b", sym: "◆" },
    { k: "expert", label: "Expert", sub: "Alpine route or scramble: hands needed, route finding", c: "#d6202a", sym: "◆◆" },
  ];
  const gLabel = (g) => (g.sym ? g.sym + " " : "") + g.label;   // "◆ Hard", as the MTB chips write "◆ Black"
  const SAC = { hiking: 1, mountain_hiking: 2, demanding_mountain_hiking: 3, alpine_hiking: 4, demanding_alpine_hiking: 4, difficult_alpine_hiking: 4 };
  const gradeOf = (t) => {
    const s = String(t.sac_scale || "").trim();
    if (SAC[s]) return SAC[s];
    const m = /^T([1-6])/i.exec(s);
    return m ? Math.min(4, Math.max(1, +m[1] === 1 ? 1 : +m[1] === 2 ? 2 : +m[1] === 3 ? 3 : 4)) : 0;
  };

  // ---------- icons ----------
  const svg = (d, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    link: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>',   // a globe: a website
    boot: '<path d="M7 3h5v8l6 3c1.5.7 2 1.8 2 3v2H4V3z"/><path d="M4 19h16M7 7h3M7 11h4"/>',
    snow: '<path d="M12 2v20M4.9 6.5l14.2 11M19.1 6.5 4.9 17.5"/><path d="m9 4 3 2 3-2M9 20l3-2 3 2"/>',
    pass: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M8 6v12M12 10h5M12 14h3"/>',
    star: '<path d="M12 3.2l2.6 5.5 6 .7-4.4 4.1 1.1 5.9L12 16.5l-5.3 2.9 1.1-5.9-4.4-4.1 6-.7z"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    peak: '<path d="m3 20 6-11 4 6 2-3 6 8z"/>',
    warn: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18v.5"/>',
    car: '<path d="M5 17h14v-5l-2-5H7l-2 5z"/><circle cx="8" cy="17" r="1.6"/><circle cx="16" cy="17" r="1.6"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="M10 8v8l6-4z"/>',
    zoom: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5M11 8v6M8 11h6"/>',
    log: '<path d="M5 3h14v18H5z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    today: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>',
    pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
    hut: '<path d="M3 11 12 4l9 7M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
    plan: '<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6"/>',
  };

  // ---------- places along the trails ----------
  // Kinds of place (the weekly job's placeKind, scripts/build-hike.mjs), their dot colours and the layer they're in.
  // One colour per layer, the same on the map, in Layers and on the place card (alex 2026-11-04: "why not the same color?").
  const PLACES = {
    th: { label: "Trailhead", c: "#7c3aed", ic: "signpost", layer: "start" },
    park: { label: "Parking", c: "#7c3aed", ic: "pletter", layer: "start" },
    hut: { label: "Hut or shelter", c: "#b5651d", ic: "hut", layer: "sleep" },
    camp: { label: "Campsite", c: "#b5651d", ic: "tent", layer: "sleep" },
    view: { label: "Viewpoint", c: "#f08c00", ic: "binoculars", layer: "see" },
    fall: { label: "Waterfall", c: "#f08c00", ic: "waterfall", layer: "see" },
    peak: { label: "Summit", c: "#495057", ic: "peak", layer: null },   // the base map names the summits already: on the hike card only
    water: { label: "Drinking water", c: "#0284c7", ic: "drop", layer: "need" },
    wc: { label: "Toilets", c: "#0284c7", ic: "toilet", layer: "need" },
    // Climbing crags and bouldering areas (alex 2026-12-01, after a tester said the approaches were easy to follow here).
    climb: { label: "Climbing area", c: "#0f766e", ic: "carabiner", layer: "climb" },
  };
  // A crag or bouldering area outdoors (not a climbing gym, not a single route): OpenStreetMap's climbing tags.
  const isClimb = (t) => (t.sport === "climbing" || /^(crag|area|boulder|sector)$/.test(t.climbing || ""))
    && !/^(route|route_bottom|route_top)$/.test(t.climbing || "") && t.indoor !== "yes" && !t.building && !t.shop && !t.club && !t.office && !t.amenity
    && !/^(sports_centre|fitness_centre|sports_hall|pitch)$/.test(t.leisure || "");
  function placeKind(t) {
    if (t.highway === "trailhead") return "th";
    if (t.amenity === "parking") return "park";
    if (/^(alpine_hut|wilderness_hut)$/.test(t.tourism || "") || t.amenity === "shelter") return "hut";
    if (t.tourism === "camp_site") return "camp";
    if (t.tourism === "viewpoint") return "view";
    if (/^(peak|volcano)$/.test(t.natural || "")) return "peak";
    if (t.waterway === "waterfall") return "fall";
    if (isClimb(t)) return "climb";
    if (t.amenity === "drinking_water") return "water";
    if (t.amenity === "toilets") return "wc";
    return null;
  }
  // ---------- Hiking's own layers (in Layers, like Moto's and Fishing's) ----------
  const LAYERS = {
    trails: { g: "Trails", label: "Hiking trails", sub: "Coloured by grade (zoom in)", on: true, icon: ["#1c6fe0", "line"] },
    start: { g: "Places", label: "Trailheads and parking", sub: "Where hikes start", on: true, icon: ["#7c3aed", "dot", "signpost"] },
    sleep: { g: "Places", label: "Huts, shelters and campsites", sub: "Backcountry huts too, with booking from the clubs", on: true, icon: ["#b5651d", "dot", "hut"] },
    see: { g: "Places", label: "Viewpoints and waterfalls", sub: "", on: true, icon: ["#f08c00", "dot", "binoculars"] },
    need: { g: "Places", label: "Drinking water and toilets", sub: "Near the trails", on: false, icon: ["#0284c7", "dot", "drop"] },
    climb: { g: "Places", label: "Climbing crags", sub: "Crags and bouldering areas from OpenStreetMap", on: false, icon: ["#0f766e", "dot", "carabiner"] },
    bikes: { g: "Trails", label: "Mountain bike trails", sub: "Trails built mainly for bikes, left off the hiking map", on: false, icon: ["#6b7280", "bar"] },
    slope: { g: "Terrain", label: "Slope angle", sub: "Steep ground: 25-35° yellow, 35-45° orange, over 45° red", on: false, icon: ["#e8590c", "box"] },
  };
  const LAYER_GROUPS = ["Trails", "Places", "Terrain"];
  let shown = new Set(store.get("hikeLayers", Object.keys(LAYERS).filter((k) => LAYERS[k].on)));

  // ---------- look ----------
  const css = document.createElement("style");
  css.textContent = `
body:not(.sport-hike) #hikePane, body:not(.sport-hike) .leaflet-hike-pane { display: none !important; }
#hikePane { display: flex; flex-direction: column; gap: 12px; font-size: .9rem; }
#hikePane a { color: var(--accent); }
#hikePane .hk-note { color: var(--muted); font-size: .76rem; margin: 0; }
#hikePane .hk-actions { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
#hikePane .hk-act { font: inherit; font-size: .74rem; font-weight: 700; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 58px; padding: 6px 4px;
  border-radius: 12px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; text-align: center; }
#hikePane .hk-act svg { color: ${ACC}; }
#hikePane .hk-act.on { background: ${FILL}; border-color: ${FILL}; color: #fff; }
#hikePane .hk-act.on svg { color: #fff; }
#hikePane .hk-now { font: inherit; display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; text-align: left; width: 100%; padding: 9px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; font-size: .82rem; box-sizing: border-box; }
#hikePane .hk-now span { display: inline-flex; align-items: center; gap: 5px; }
#hikePane .hk-now svg { color: ${ACC}; flex: none; }
#hikePane .hk-card { border: 1px solid var(--line); border-radius: 14px; padding: 12px; background: var(--panel); display: flex; flex-direction: column; gap: 8px; box-shadow: var(--shadow-sm); }
#hikePane .hk-card header { display: flex; align-items: center; gap: 8px; }
#hikePane .hk-card header svg { color: ${ACC}; flex: none; }
#hikePane .hk-card h3 { margin: 0; font-size: .95rem; font-weight: 800; flex: 1; min-width: 0; }
#hikePane .hk-card h4 { margin: 4px 0 0; font-size: .72rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
#hikePane .hk-card p { margin: 0; font-size: .84rem; }
#hikePane .hk-x { font: inherit; border: 0; background: var(--chip); color: var(--muted); cursor: pointer; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; flex: none; }
#hikePane .hk-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
#hikePane .hk-pill { font: inherit; font-size: .78rem; font-weight: 700; padding: 6px 11px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; display: inline-flex; align-items: center; gap: 5px; text-decoration: none; }
#hikePane .hk-pill svg { color: ${ACC}; }
#hikePane .hk-pill.on, #hikePane .hk-pill.go { background: ${FILL}; border-color: ${FILL}; color: #fff; }
#hikePane .hk-pill.on svg, #hikePane .hk-pill.go svg { color: #fff; }
/* A place card's buttons in one line: the page's ".detail .go" top margin moved to the row, so Directions and Website line up. */
#hikePane [data-acts] { margin-top: 10px; }
#hikePane [data-acts] > .go { margin-top: 0; }
#hikePane .hk-badge { display: inline-flex; align-items: center; gap: 6px; font-weight: 800; font-size: .8rem; padding: 3px 10px; border-radius: 999px; color: #fff; background: var(--c); box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }
#hikePane .hk-fact { display: inline-flex; align-items: center; font-weight: 700; font-size: .8rem; padding: 3px 10px; border-radius: 999px; background: var(--chip); }
#hikePane .hk-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--c); flex: none; box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }
#hikePane .hk-warn { border-left: 4px solid #e8590c; padding: 4px 0 4px 9px; font-size: .82rem; }
#hikePane .hk-warn.bad { border-color: #c92a2a; }
#hikePane .hk-warn.ok { border-color: #8a929b; }
#hikePane .hk-warn small { display: block; color: var(--muted); }
#hikePane .hk-ph { margin: 8px 0 4px; }
#hikePane .hk-ph-big { display: block; position: relative; width: 100%; padding: 0; border: 0; border-radius: 10px; overflow: hidden; background: var(--chip, #eee); cursor: zoom-in; }
#hikePane .hk-ph-big img { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
#hikePane .hk-ph-n { position: absolute; right: 8px; bottom: 8px; padding: 2px 8px; border-radius: 999px; background: rgba(0,0,0,.6); color: #fff; font-size: 12px; font-weight: 700; }
#hikePane .hk-ph-row { display: flex; gap: 6px; margin-top: 6px; overflow-x: auto; scrollbar-width: none; }
#hikePane .hk-ph-row button { flex: 0 0 auto; padding: 0; border: 0; border-radius: 8px; overflow: hidden; background: var(--chip, #eee); cursor: zoom-in; }
#hikePane .hk-ph-row img { display: block; width: 72px; height: 54px; object-fit: cover; }
#hikePane .hk-ph-near { margin: 4px 0 0; font-size: 12px; font-weight: 600; }
#hikePane .hk-ph-credit { margin: 4px 0 0; font-size: 11px; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
#hikePane ul.hk-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
#hikePane ul.hk-list button { font: inherit; text-align: left; width: 100%; border: 0; border-bottom: 1px solid var(--line); background: none; color: inherit; padding: 9px 2px; cursor: pointer;
  display: grid; grid-template-columns: 12px minmax(0, 1fr) auto; gap: 1px 10px; align-items: center; }
#hikePane ul.hk-list b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .88rem; }
#hikePane ul.hk-list small { grid-column: 2; color: var(--muted); font-size: .76rem; }
#hikePane ul.hk-list em { grid-column: 3; grid-row: 1 / span 2; font-style: normal; font-size: .78rem; color: var(--muted); white-space: nowrap; }
#hikePane ul.hk-list .hk-dot { grid-row: 1 / span 2; }
#hikePane .hk-days { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
#hikePane .hk-days div { background: var(--chip); border-radius: 10px; padding: 8px 6px; text-align: center; font-size: .78rem; display: flex; flex-direction: column; gap: 2px; }
#hikePane .hk-days b { font-size: .84rem; }
#hikePane .hk-key { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: .74rem; color: var(--muted); }
#hikePane .hk-key span { display: inline-flex; align-items: center; gap: 5px; }
#hikePane .hk-safe { color: var(--muted); font-size: .76rem; }
#hikePane .hk-safe summary { cursor: pointer; font-weight: 700; }
#hikePane .hk-actions.five { grid-template-columns: repeat(5, 1fr); }
/* Phones: saved hikes have one home, the Saved tab (My hikes, Saved hikes). */
@media (max-width: 760px) { #hikePane .hk-actions.five { grid-template-columns: repeat(4, 1fr); } #hikePane .hk-act[data-act="saved"] { display: none !important; } }
#hikePane .hk-prof { width: 100%; height: auto; max-height: 110px; display: block; }
#hikePane .hk-prof text { font-size: 10px; fill: var(--muted); }
#hikePane .hk-along { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: .82rem; }
#hikePane .hk-along li { display: flex; gap: 8px; align-items: baseline; }
#hikePane .hk-along li .hk-dot { transform: translateY(1px); }
#hikePane .hk-along small { color: var(--muted); }
#hikePane .hk-today-h { margin: 6px 0 0; font-size: .74rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; }
body:not(.sport-hike) .lm-hike, body:not(.sport-hike) .hk-mapkey, body.sport-hike #accessBtn, body:not(.hk-planning) #hkPlanBar { display: none !important; }
#hkPlanBar { position: fixed; z-index: 1200; left: 50%; transform: translateX(-50%); top: calc(env(safe-area-inset-top, 0px) + 72px); width: min(560px, calc(100% - 24px)); box-sizing: border-box;
  display: flex; align-items: center; gap: 8px; padding: 8px 8px 8px 14px; border-radius: 14px; background: var(--panel); color: var(--fg); box-shadow: 0 4px 16px #0003; font-size: .84rem; }
#hkPlanBar span { flex: 1; min-width: 0; }
#hkPlanBar button { font: inherit; font-weight: 700; font-size: .8rem; padding: 7px 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; }
#hkPlanBar button.go { background: ${FILL}; border-color: ${FILL}; color: #fff; }
.hk-mapkey .hk-keybtn { font: inherit; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; padding: 7px 11px; border-radius: 999px; border: 0; background: #fff; color: #212529; box-shadow: 0 1px 4px #0004; cursor: pointer; font-size: 12px; }
.hk-mapkey .hk-keybtn svg { color: ${ACC}; }
.hk-mapkey .hk-keybox { margin-top: 6px; background: #fff; color: #212529; border-radius: 12px; padding: 8px 10px; box-shadow: 0 2px 10px #0004; width: min(240px, calc(100vw - 40px)); max-height: 45vh; overflow: auto; font: 500 11px/1.35 var(--font-body, system-ui); }
.hk-mapkey .hk-keybox b { display: block; margin: 4px 0 2px; font-size: 11px; }
.hk-mapkey .hk-keybox i { display: inline-block; width: 14px; height: 4px; border-radius: 2px; margin-right: 6px; vertical-align: 2px; }
.hk-mapkey .hk-keybox i.dash { background: repeating-linear-gradient(90deg, var(--c) 0 5px, transparent 5px 8px) !important; }
.hk-mapkey .hk-keybox i.d { width: 10px; height: 10px; border-radius: 50%; vertical-align: -1px; border: 1.5px solid #fff; box-shadow: 0 0 0 1px #0002; }
.hk-avy { display: flex; flex-wrap: wrap; gap: 2px 10px; margin: 3px 0 2px; font-size: .8rem; }
.hk-avy .hk-avb { display: inline-flex; align-items: center; gap: 4px; }
.hk-avy .hk-avb i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; box-shadow: inset 0 0 0 1px #0003; }
.hk-mapkey .hk-keybox i.box { height: 10px; vertical-align: -1px; }
.hk-mapkey .hk-keybox p { margin: 6px 0 0; color: #666; }
.mapwrap.is3d .hk-mapkey { margin-bottom: 46px; }
body.sport-hike .leaflet-bottom.leaflet-right { max-width: calc(100% - 120px); }   /* the map credits stop short of the Key button (computer size) */
#hikePane ul.hk-list li.hk-wait { display: grid; gap: 6px; padding: 11px 2px; border-bottom: 1px solid var(--line); }
#hikePane ul.hk-list li.hk-wait span { display: block; height: 11px; width: 62%; border-radius: 6px; background: linear-gradient(90deg, var(--chip) 0 40%, var(--line) 50%, var(--chip) 60% 100%) 0 0 / 300% 100%; animation: hkWait 1.4s linear infinite; }
#hikePane ul.hk-list li.hk-wait span + span { width: 38%; height: 9px; }
@keyframes hkWait { from { background-position: 100% 0; } to { background-position: 0 0; } }
@media (prefers-reduced-motion: reduce) { #hikePane ul.hk-list li.hk-wait span { animation: none; } }
.lm-hike { display: flex; flex-direction: column; }
.lm-hike .hk-group { margin: 0; font-size: .66rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); padding-top: 6px; }
.lm-hike .hk-layer { display: grid; grid-template-columns: 22px 1fr auto; gap: 10px; align-items: center; padding: 5px 0; cursor: pointer; }
.lm-hike .hk-layer b { display: block; font-size: .86rem; }
.lm-hike .hk-layer small { display: block; color: var(--muted); font-size: .74rem; line-height: 1.25; }
.lm-hike .hk-ic { width: 22px; height: 22px; border-radius: 6px; display: block; box-sizing: border-box; }
/* A kind of place in Layers and the Key: a small copy of its map pin (line-icons.js tfPin). */
.tf-pin.hk-kpin { flex: none; width: 22px; height: 22px; border-radius: 6px; box-shadow: 0 0 0 1px #0002; cursor: inherit; }
.tf-pin.hk-kpin > svg { width: 13px; height: 13px; }
.hk-mapkey .hk-keybox .tf-pin.hk-kpin { display: inline-grid; width: 18px; height: 18px; border-radius: 5px; border-width: 1.5px; margin-right: 6px; vertical-align: -4px; }
.hk-mapkey .hk-keybox .tf-pin.hk-kpin > svg { width: 11px; height: 11px; }
.hk-gl { z-index: 2; }
.lm-hike .hk-sw { appearance: none; -webkit-appearance: none; width: 40px; height: 24px; border-radius: 999px; background: var(--sw-off, var(--line)); position: relative; cursor: pointer; margin: 0; flex: none; transition: background .15s; }
.lm-hike .hk-sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px #0004; transition: left .15s; }
.lm-hike .hk-sw:checked { background: #2f8a3e; }   /* every Layers switch is the same green in every sport (alex 2026-11-26) */
.lm-hike .hk-sw:checked::after { left: 19px; }`;
  document.head.append(css);

  // ---------- panel ----------
  const pane = document.createElement("section");
  pane.id = "hikePane";
  pane.setAttribute("aria-label", "Hiking");
  pane.innerHTML = `
    <div class="hk-actions sp-find" role="toolbar" aria-label="Find">
      <button type="button" class="hk-act" data-act="list">${svg(IC.boot)}Hikes here</button>
      <button type="button" class="hk-act" data-act="snow">${svg(IC.snow)}Snow line</button>
    </div>
    <div class="hk-actions sp-today" role="group" aria-label="Today">
      <button type="button" class="hub-card" data-act="today"><span class="ic" aria-hidden="true">${svg(IC.today)}</span><span class="tx"><b>Where to hike today</b><small>Snow and weather at the top of the hikes near here</small></span><span class="go" aria-hidden="true">›</span></button>
    </div>
    <div class="hk-actions five sp-plan" role="toolbar" aria-label="Hiking tools">
      <button type="button" class="hk-act" data-act="plan">${svg(IC.plan)}Plan</button>
      <button type="button" class="hk-act" data-act="saved">${svg(IC.star)}Saved</button>
    </div>
    <button type="button" class="hk-now" id="hkNow" hidden></button>
    <div class="hk-card" id="hkToday" hidden></div>
    <div class="hk-card" id="hkPlan" hidden></div>
    <div class="hk-card" id="hkPlace" hidden></div>
    <div class="hk-card" id="hkHike" hidden></div>
    <div class="hk-card" id="hkSnow" hidden></div>
    <div class="hk-card" id="hkPasses" hidden></div>
    <div class="hk-card" id="hkSaved" hidden></div>
    <div class="hk-card" id="hkLog" hidden></div>
    <div class="hk-card" id="hkListCard"><header>${svg(IC.boot)}<h3 id="hkCount">Hikes in view</h3></header>
      <div class="hk-row" id="hkGrades" role="group" aria-label="Grade"></div>
      <p class="hk-note" id="hkMsg" role="status"></p>
      <ul class="hk-list" id="hkList"></ul>
      <div class="hk-key">${GRADES.map((g) => `<span><span class="hk-dot" style="--c:${g.c}"></span>${esc(g.label)}</span>`).join("")}</div>
</div>
    ${window.tfPartsHtml ? window.tfPartsHtml() : ""}${window.tfPhotosRow ? window.tfPhotosRow() : ""}
    <div class="hk-row sp-rules"><button type="button" class="hk-pill" id="hkPassBtn">${svg(IC.pass, 16)}Parks and passes</button></div>
    <details class="hk-safe"><summary>A guide, not a guarantee</summary>Trails, grades and heights come from OpenStreetMap and Open-Meteo and can be wrong or out of date. Snow amounts are a weather model's guess. Parks change their passes and closures often: check the park's own page. AdventureSmart lists what to bring and how to leave a trip plan: <a href="https://www.adventuresmart.ca/the-essentials/" target="_blank" rel="noopener">The essentials (AdventureSmart)</a></details>`;
  if (window.tfPlaceSearch) pane.querySelector(".hk-actions").after(window.tfPlaceSearch.box({ placeholder: "Search or ask", label: "Go to a hike, town, park or mountain, or ask in plain words", local: (q) => localHits(q),
    onPick: (p) => { if (p.hike && hikes.has(p.hike)) openHike(p.hike, true); else window.tfPlaceSearch.go(p); } }));
  const head = document.querySelector(".panel-head");
  const after = $("motoPane") || $("fishPane") || $("huntPane") || $("skiPane"), modes = head && head.querySelector(".modes");
  if (after) after.after(pane); else if (modes) modes.after(pane); else if (head) head.append(pane);
  const lmHike = document.createElement("div");
  lmHike.className = "lm-hike";
  lmHike.innerHTML = `<div class="lm-head">Hiking layers</div><div id="hkLayerList"></div>`;
  const lmStyle = document.querySelector("#layersMenu .lm-style");
  if (lmStyle) lmStyle.after(lmHike); else pane.append(lmHike);
  // Phones: a card opened from the map lifts the sheet to half when it's down (as Skiing's cardInView does).
  const showCard = (el) => {
    el.hidden = false;
    const p = document.querySelector(".panel"), low = phone() && window.tfSnapTo && p && p.classList.contains("sheet-peek");
    if (low) window.tfSnapTo("half");
    setTimeout(() => { if (window.tfPanelScrollTo) window.tfPanelScrollTo(el); }, low ? 320 : 0);
  };
  const toPanel = () => { const t = document.querySelector('#tabbar [data-nav="hike"]'); if (phone() && t && t.getAttribute("aria-current") !== "true") t.click(); };
  // data-back-close: Android's Back closes it (native.js); not Plan a hike, whose close ends the planning.
  const closeX = (id) => `<button type="button" class="hk-x" data-close="${id}"${id === "hkPlan" ? "" : " data-back-close"} aria-label="Close">${svg(IC.x, 16)}</button>`;
  pane.addEventListener("click", (e) => {
    const c = e.target.closest("[data-close]");
    if (c) { $(c.dataset.close).hidden = true; if (c.dataset.close === "hkHike") select(null); if (c.dataset.close === "hkPlace") { curPlace = null; drawPlaces(); } if (c.dataset.close === "hkPlan") setPlanning(false); }
  });

  // ---------- the trails from OpenStreetMap ----------
  // Squares of 0.1° by 0.15° (about 11 by 11 km here), fetched two at a time and kept a week in the phone's cache.
  const T_LAT = 0.1, T_LON = 0.15, WEEK = 7 * 864e5;
  const tKey = (s, w) => `${s.toFixed(2)},${w.toFixed(2)}`;
  const tiles = new Map();    // key -> "loading" | "done" | "error"
  const ways = new Map();     // id -> { id, g: [[lat, lon]...], t: tags }
  const rels = new Map();     // id -> { id, n, t, m: [way ids] }
  const relOf = new Map();    // way id -> [rel ids]
  const KEEP_TAGS = ["name", "highway", "hiking", "sac_scale", "surface", "trail_visibility", "foot", "access", "bicycle", "mtb:scale", "mtb:scale:imba", "mtb:type", "footway", "lit", "operator", "website", "description", "incline", "ref", "seasonal", "informal", "wikimedia_commons", "image", "wikidata"];
  function query(b) {
    const bb = b.map((n) => n.toFixed(4)).join(",");
    return `[out:json][timeout:40];
(
  way["highway"~"^(path|footway|bridleway)$"]["name"](${bb});
  way["highway"~"^(path|footway|bridleway|track)$"]["sac_scale"](${bb});
  way["highway"="track"]["name"~"(^|[^a-z])(sentier|trail|portage)([^a-z]|$)",i](${bb});
)->.a;
rel["route"~"^(hiking|foot)$"](${bb})->.r;
way(r.r)["highway"](${bb})->.b;
(.a; .b;);
out tags geom qt;
.r out body qt;
(
  nwr["highway"="trailhead"](${bb});
  nwr["tourism"~"^(alpine_hut|wilderness_hut|viewpoint|camp_site)$"](${bb});
  nwr["amenity"="shelter"]["shelter_type"~"^(basic_hut|lean_to|weather_shelter|rock_shelter)$"](${bb});
  node["natural"~"^(peak|volcano)$"]["name"](${bb});
  node["waterway"="waterfall"](${bb});
  nwr["amenity"="parking"]["access"!~"^(private|no|customers|permit|delivery)$"](${bb});
  node["amenity"~"^(drinking_water|toilets)$"](${bb});
  nwr["sport"="climbing"]["climbing"!~"^route"](${bb});
  nwr["climbing"~"^(crag|area|boulder|sector)$"](${bb});
);
out center tags qt;`;
  }
  let mirror = 0;
  async function ask(q, ms = 45000) {
    const url = OVERPASS[mirror % OVERPASS.length];
    try {
      const r = await fetch(url, { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: timeout(ms) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      if (j.remark && /error/i.test(j.remark)) throw new Error(j.remark);
      return j;
    } catch (e) { mirror++; throw e; }   // the other server next time
  }
  const CACHE = "tf-hikes-v4", cacheUrl = (k) => `https://trail-finder.local/hikes/${k}`;
  if (window.caches) ["tf-hikes-v2", "tf-hikes-v3"].forEach((c) => caches.delete(c).catch(() => {}));   // older tags (v4: the hiking tag)
  async function cacheGet(k) {
    try { const c = await caches.open(CACHE), r = await c.match(cacheUrl(k)); if (!r) return null; const j = await r.json(); return Date.now() - j.at < WEEK ? j : null; } catch { return null; }
  }
  async function cachePut(k, j) { try { const c = await caches.open(CACHE); await c.put(cacheUrl(k), new Response(JSON.stringify(j), { headers: { "Content-Type": "application/json" } })); } catch {} }
  const PLACE_EXTRA = ["ele", "fee", "charge", "capacity", "operator", "website", "contact:website", "url", "reservation:website", "reservation", "shelter_type", "backcountry", "drinking_water", "opening_hours", "seasonal", "description", "height",
    "image", "wikimedia_commons", "wikidata", "official_name", "loc_name", "alt_name",
    "climbing", "climbing:sport", "climbing:trad", "climbing:toprope", "climbing:boulder", "climbing:ice", "climbing:multipitch", "climbing:routes", "climbing:rock", "climbing:orientation"];
  // Parking, water, toilets and unnamed campsites only near a hiking trail (about 400 m), as the weekly job does.
  function nearTrails(list, wayList) {
    const C = 0.004, cells = new Set(), cell = (a, b) => `${Math.floor(a / C)},${Math.floor(b / C)}`;
    wayList.forEach((w) => w.g.forEach((p) => cells.add(cell(p[0], p[1]))));
    const near = (lat, lon) => { const y = Math.floor(lat / C), x = Math.floor(lon / C); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (cells.has(`${y + i},${x + j}`)) return true; return false; };
    return list.filter((x) => !(/^(park|water|wc)$/.test(x[1]) || (x[1] === "camp" && !x[4])) || near(x[2], x[3]));
  }
  function compact(json) {
    const out = { at: Date.now(), w: [], r: [], p: [] };
    for (const e of json.elements || []) {
      if (e.center || e.type === "node") {
        const t = e.tags || {}, k = placeKind(t), lat = e.lat != null ? e.lat : e.center.lat, lon = e.lon != null ? e.lon : e.center.lon;
        if (!k || /^(private|no)$/.test(t.access || "")) continue;
        const x = {}; PLACE_EXTRA.forEach((key) => { if (t[key] != null) x[key] = String(t[key]).slice(0, 200); });
        out.p.push([e.type[0] + e.id, k, +lat.toFixed(5), +lon.toFixed(5), t.name || "", x]);
      } else if (e.type === "way" && e.geometry && e.geometry.length > 1) {
        const t = {}; KEEP_TAGS.forEach((k) => { if (e.tags && e.tags[k] != null) t[k] = e.tags[k]; });
        out.w.push({ id: e.id, t, g: e.geometry.map((p) => [+p.lat.toFixed(5), +p.lon.toFixed(5)]) });
      } else if (e.type === "relation") {
        const t = e.tags || {};
        out.r.push({ id: e.id, n: t.name || t.ref || "", t: { network: t.network, operator: t.operator, website: t.website, description: t.description, distance: t.distance, roundtrip: t.roundtrip, wikimedia_commons: t.wikimedia_commons, image: t.image, wikidata: t.wikidata },
          m: (e.members || []).filter((m) => m.type === "way").map((m) => m.ref) });
      }
    }
    out.p = nearTrails(out.p, out.w);
    return out;
  }
  const places = new Map();   // id -> { id, k, ll: [lat, lon], n, x }
  // Places taken off by hand (hidden-places.js: Tom's Hut) never come in.
  const gonePlace = (p) => !!window.tfHiddenPlace && window.tfHiddenPlace({ id: p[0], n: p[4], lat: p[2], lon: p[3] });
  function absorbPlaces(list) { (list || []).forEach((p) => { if (PLACES[p[1]] && !places.has(p[0]) && !gonePlace(p)) places.set(p[0], { id: p[0], k: p[1], ll: [p[2], p[3]], n: p[4], x: p[5] || {} }); }); }
  function zoneParks(j) {
    if (Array.isArray(j.pk)) j.w.forEach((w) => { if (Array.isArray(w.k)) w.pk = w.k.map((i) => j.pk[i]).filter(Boolean).map(([name, operator]) => ({ name, operator })); });
    return j;
  }
  // A zone file built before bk 2 (rules under 8, or no rules at all) can't tell a bike park trail: its bike trails are read
  // as bk 2, so walker tags don't bring them onto the hiking map until the file is rebuilt (code review 2026-12-07).
  function oldBikes(j) { if (!(j.rules >= 8)) j.w.forEach((w) => { if (w.bk) w.bk = 2; }); return j; }
  function absorb(j) {
    absorbPlaces(j.p);
    // The parks each trail is in, saved by the weekly job (pk on the file, k on each trail): no live question needed.
    zoneParks(j);
    oldBikes(j);
    j.w.forEach((w) => ways.set(w.id, w));
    j.r.forEach((r) => {
      if (rels.has(r.id)) { const o = rels.get(r.id); o.m = [...new Set([...o.m, ...r.m])]; return; }
      rels.set(r.id, r);
    });
    relOf.clear();
    rels.forEach((r) => r.m.forEach((id) => { if (!relOf.has(id)) relOf.set(id, []); relOf.get(id).push(r.id); }));
  }
  async function loadTile(k, b) {
    tiles.set(k, "loading");
    let j = await cacheGet(k);
    if (!j) {
      try { j = compact(await ask(query(b))); cachePut(k, j); }
      catch { tiles.set(k, "error"); return false; }
    }
    absorb(j);
    tiles.set(k, "done");
    return true;
  }
  // The home zones (Vancouver to Calgary) come ready-made from the weekly job (data/hike-<zone>.json,
  // scripts/build-hike.mjs). Elsewhere the nightly Canada chunks below (ca/h/), and where no chunk file loads: Overpass, one square at a time (two at most), nearest the middle of the
  // map first, at most MAX_SQ squares for a view, and a pause that grows after each failure (alex 2026-11-02: asked
  // live for dozens of squares at once, the server refused or queued them and the panel sat on "Finding…" for good).
  const MAX_SQ = 9, zoneFiles = new Map();   // zone id -> "loading" | "done" | "none"
  let queue = [], active = 0, fails = 0, pauseUntil = 0, pumpT = 0;
  const zoneAt = (lat, lon) => ((window.tfToday && window.tfToday.zones) || []).find((z) => z.bounds && z.bounds.contains([lat, lon]));
  function loadZone(z) {
    zoneFiles.set(z.id, "loading");
    nightly(`hike-${z.id}.json`).then((j) => {
      if (j && j.v === 1 && Array.isArray(j.w) && j.w.length) { absorb(j); zoneFiles.set(z.id, "done"); }
      else zoneFiles.set(z.id, "none");
    }).catch(() => zoneFiles.set(z.id, "none")).finally(() => { regroup(); loadView(); });
    nightly(`hike-places-${z.id}.json`).then((j) => { if (j && j.v === 1) { absorbPlaces(j.p); drawPlaces(); } }).catch(() => {});
  }
  // Outside the home zones: every hiking trail in Canada, built each night (ca/h/<chunk>.json, 1° x 1.2° chunks,
  // scripts/build-canada-hike.mjs; alex 2026-11-04 in Saint-Donat: "i though we had all the hiking trail in canada").
  // Overpass only for squares whose chunk file doesn't load (no network to the site, or before the first night's run).
  const CH_LAT = 1, CH_LON = 1.2, chunkFiles = new Map();   // chunk id -> "loading" | "done" | "none" | "fail"
  const chunkOf = (lat, lon) => `${Math.floor(lat / CH_LAT) * CH_LAT}_${(Math.floor(lon / CH_LON) * CH_LON).toFixed(1)}`;
  let chunkIdx = null;
  const chunkList = () => (chunkIdx = chunkIdx || (/^https?:$/.test(location.protocol) ? getJ("ca/h/index.json", 15000, { cache: "no-cache" }) : Promise.reject(new Error("file")))
    .then((d) => new Set((d && d.chunks) || [])).catch(() => { chunkIdx = null; return null; }));
  const decode = (e) => {
    const g = []; let i = 0, y = 0, x = 0;
    const num = () => { let r = 0, sh = 0, b; do { b = e.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20); return r & 1 ? ~(r >> 1) : r >> 1; };
    while (i < e.length) { y += num(); x += num(); g.push([y / 1e5, x / 1e5]); }
    return g;
  };
  function loadChunk(id) {
    chunkFiles.set(id, "loading");
    chunkList().then((have) => {
      if (!have) return "fail";
      if (!have.has(id)) return "none";   // no hiking trails mapped there
      return getJ(`ca/h/${id}.json`, 30000).then((j) => {
        if (!j || j.v !== 1 || !Array.isArray(j.w)) return "fail";
        absorb({ pk: j.pk, w: j.w.map((w) => ({ id: w.id, t: w.t, g: w.g || decode(w.e), k: w.k })), r: j.r || [], p: j.p || [] });
        drawPlaces();
        return "done";
      });
    }).catch(() => "fail").then((st) => { chunkFiles.set(id, st); regroup(); loadView(); });
  }
  const pending = () => active + queue.length + [...zoneFiles.values(), ...chunkFiles.values()].filter((v) => v === "loading").length;
  function pump() {
    clearTimeout(pumpT);
    if (!isHike()) return;
    const wait = pauseUntil - Date.now();
    if (wait > 0) { pumpT = setTimeout(pump, wait + 50); return; }
    while (active < 2 && queue.length) {
      const t = queue.shift();
      if (tiles.get(t.k) === "done" || tiles.get(t.k) === "loading") continue;
      active++;
      loadTile(t.k, t.b).then((ok) => {
        active--;
        if (ok) fails = 0;
        else { fails++; pauseUntil = Date.now() + Math.min(60000, 4000 * 2 ** Math.min(fails - 1, 4)); queue.unshift(t); }
        regroup(); pump();
      });
      if (fails) break;   // after a failure, one at a time
    }
  }
  function loadView() {
    if (!isHike()) return;
    if (map.getZoom() < MIN_ZOOM) { queue = []; renderList(); return; }
    const v = map.getBounds(), c = map.getCenter(), want = [];
    for (let s = Math.floor(v.getSouth() / T_LAT) * T_LAT; s < v.getNorth(); s += T_LAT)
      for (let w = Math.floor(v.getWest() / T_LON) * T_LON; w < v.getEast(); w += T_LON) {
        const k = tKey(s, w), mid = [s + T_LAT / 2, w + T_LON / 2];
        if (tiles.get(k) === "done") continue;
        const z = zoneAt(mid[0], mid[1]);
        if (z) {
          const st = zoneFiles.get(z.id);
          if (!st) loadZone(z);
          if (st !== "none") continue;   // the zone's file has it, or is on its way
        } else {
          const cid = chunkOf(mid[0], mid[1]), st = chunkFiles.get(cid);
          if (!st) loadChunk(cid);
          if (st !== "fail") continue;   // the chunk has it (or has none), or is on its way
        }
        want.push({ k, b: [s, w, s + T_LAT, w + T_LON], d: kmTo(mid, [c.lat, c.lng]) });
      }
    queue = want.sort((a, b) => a.d - b.d).slice(0, MAX_SQ);
    pump();
    renderList();
  }
  // ---------- ways into hikes ----------
  // A hike is a hiking route (a route=hiking relation: all its trails together) or the trail pieces that share a name
  // within about 2 km of each other. Paved city paths, sidewalks, lit paths and bike-park lines are left out.
  const FOOT_OK = /^(yes|designated|permissive)$/;
  function keepWay(w, inRel) {
    const t = w.t;
    if (/^(no|private)$/.test(t.foot || "")) return false;
    if (/^(no|private)$/.test(t.access || "") && !FOOT_OK.test(t.foot || "")) return false;
    if (/^(sidewalk|crossing|access_aisle|traffic_island)$/.test(t.footway || "")) return false;
    if (inRel || t.sac_scale) return true;
    if (/^(asphalt|concrete|paving_stones|paved|sett|concrete:plates|metal|unhewn_cobblestone|cobblestone)$/.test(t.surface || "")) return false;
    if (t.lit === "yes") return false;
    const bikeHeavy = +t["mtb:scale"] >= 3 || +t["mtb:scale:imba"] >= 3 || /downhill|freeride|bike ?park/i.test(t["mtb:type"] || "");
    if (bikeHeavy && !FOOT_OK.test(t.foot || "")) return false;
    return true;
  }
  const lenKm = (g) => { let k = 0; for (let i = 1; i < g.length; i++) k += kmTo(g[i - 1], g[i]); return k; };
  const bbOf = (g) => { let s = 90, w = 180, n = -90, e = -180; for (const p of g) { if (p[0] < s) s = p[0]; if (p[0] > n) n = p[0]; if (p[1] < w) w = p[1]; if (p[1] > e) e = p[1]; } return [s, w, n, e]; };
  const bbJoin = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
  const bbNear = (a, b, pad) => !(b[0] > a[2] + pad || b[2] < a[0] - pad || b[1] > a[3] + pad * 1.5 || b[3] < a[1] - pad * 1.5);
  const nameKey = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  let hikes = new Map(), loose = [];
  function regroup() {
    const next = new Map(), byName = new Map(), lo = [];
    const ids = [...ways.keys()].sort((a, b) => a - b);
    for (const id of ids) {
      const w = ways.get(id);
      const rs = (relOf.get(id) || []).map((r) => rels.get(r)).filter((r) => r && r.n).sort((a, b) => a.m.length - b.m.length);
      if (!keepWay(w, rs.length > 0)) continue;
      if (!w.km) { w.km = lenKm(w.g); w.bb = bbOf(w.g); }
      let h;
      if (rs.length) {
        const r = rs[0], k = "r" + r.id;
        h = next.get(k) || { id: k, name: r.n, rel: r, ways: [], bb: w.bb };
        next.set(k, h);
      } else if (w.t.name) {
        const nk = nameKey(w.t.name), list = byName.get(nk) || [];
        h = list.find((x) => bbNear(x.bb, w.bb, 0.02));
        if (!h) { h = { id: "w" + id, name: w.t.name, ways: [], bb: w.bb }; list.push(h); byName.set(nk, list); next.set(h.id, h); }
      } else { lo.push(w); continue; }
      h.ways.push(w); h.bb = bbJoin(h.bb, w.bb);
    }
    for (const h of next.values()) {
      h.km = h.ways.reduce((a, w) => a + w.km, 0);
      h.g = Math.max(...h.ways.map((w) => gradeOf(w.t)));
      h.shared = h.ways.some((w) => w.t["mtb:scale"] != null || w.t["mtb:scale:imba"] != null || w.t.bicycle === "designated");
      h.c = [(h.bb[0] + h.bb[2]) / 2, (h.bb[1] + h.bb[3]) / 2];
      h.gFrom = null;
      if (!h.g) gradeFromGuide(h);
      officialGrade(h);
      bikeOf(h);
      const old = hikes.get(h.id);
      if (old && old.info) h.info = old.info;   // heights, snow and park already looked up
    }
    hikes = next; loose = lo;
    draw(); renderList();
    // Also while the facts are still on their way for a card opened first: those hikes were built without them, and
    // nothing graded them once the facts came (the card then had the manager's box but the map's own grade, 2026-12-30).
    // One wait at a time, however often the hikes are built meanwhile: the grading then runs once.
    if ((!tInfo || tInfo.then) && !tInfoWait) { tInfoWait = true; setTimeout(() => { if (!isHike()) { tInfoWait = false; return; }
      Promise.resolve(loadTInfo()).then((j) => { tInfo = j; officialAll(); }).catch(() => {}).then(() => { tInfoWait = false; }); }, 1200); }
    if (cur && hikes.has(cur.id)) { cur = hikes.get(cur.id); select(cur.id, true); }
    if (wantOpen && hikes.has(wantOpen)) { const id = wantOpen; wantOpen = null; openHike(id); }
  }

  // ---------- grades from hiking guides (data/hike-grades.json) ----------
  // Most trails have no grade on OpenStreetMap (Panorama Ridge did not). Well-known hikes get the grade a hiking guide
  // gives the whole hike, matched by name near the guide's trailhead. A grade on the map always wins.
  let guide = null;
  const guideKey = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\bmount\b/g, "mt").replace(/\b(the|trail|trails|hike|loop|route|path|via|to)\b/g, "").replace(/[^a-z0-9]+/g, "");
  function gradeFromGuide(h) {
    if (!guide) return;
    const e = guide.get(guideKey(h.name));
    const best = e && e.filter((x) => kmTo([x[1], x[2]], h.c) < 20).sort((a, b) => kmTo([a[1], a[2]], h.c) - kmTo([b[1], b[2]], h.c))[0];
    if (best) { h.g = best[3]; h.gFrom = { by: guide.src[best[4]] || best[4], url: best[5] || "" }; }
  }
  // Trail facts by hand (data/trail-info.json), loaded once: for grades here and for the hike card.
  let tInfo = null, tInfoWait = false;
  const loadTInfo = () => (tInfo = tInfo || (window.tfFrDesc || ((n, p) => p))("trail-info-hikes", fetch("data/trail-info.json?v=__V__").then((r) => r.json())).catch(() => { tInfo = null; return null; }));
  const fold = (x) => String(x || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  // The park's or resort's own grade wins over the map's (alex 2026-12-01, call A of the Hiking review: Garibaldi Lake
  // Trail showed "Easy" while BC Parks calls it strenuous with 900 m of climbing). From data/trail-info.json, only an entry
  // that names this hike itself, near it. Their words map to the four colours; a range ("Moderate to difficult") takes
  // its harder end. The card names the source and its own word.
  const levelOf = (w) => {   // wording-ok (grade words from the parks' pages)
    const s = String(w || "").toLowerCase(), parts = s.split(/\s*(?:\bto\b|\/|-|–)\s*/);
    const one = (x) => (/low difficulty/.test(x) ? 1 : /expert|extreme|double black/.test(x) ? 4 : /more difficult/.test(x) ? 2 : /most difficult|very difficult|difficult|strenuous|challenging|advanced|hard|black/.test(x) ? 3
      : /moderate|intermediate|more difficult|blue/.test(x) ? 2 : /easiest|easy|beginner|low difficulty|kids|green/.test(x) ? 1 : 0);
    return Math.max(...parts.map(one), 0);
  };
  function officialGrade(h) {
    const j = tInfo && !tInfo.then ? tInfo : null;
    if (!j || !j.hikes || !h.name) return;
    const own = fold(h.name), mid = h.c || [(h.bb[0] + h.bb[2]) / 2, (h.bb[1] + h.bb[3]) / 2];
    const e = j.hikes.find((e) => e.level && levelOf(e.level) && e.n.some((n) => fold(n) === own) && kmTo(e.c || (j.src[e.s] || {}).c, mid) * 1000 <= (e.r || (j.src[e.s] || {}).r || 3000));
    if (!e) return;
    const sr = j.src[e.s] || {};
    h.g = levelOf(e.level); h.gFrom = { by: sr.name || "", url: sr.url || "", word: e.level, own: true };
  }
  // Call B of the Hiking review (alex 2026-12-01): trails built mainly for bikes stay off the hiking map unless "Mountain bike
  // trails" is on in Layers (in Whistler, 36 of the hikes in view were bike trails). A trail is a bike trail when the weekly
  // job found it in the MTB map's own data as one (bk: in a bike network or lift-served, or not named like a hiking trail;
  // scripts/build-hike.mjs), or its own tags say so (a bike difficulty of 2 or more, a bike type, "bike" in its name or
  // description). Kept on the hiking map whatever the tags: a signed hiking route, a trail marked for walkers, and a trail
  // with the park's own hiking grade. alex's comment on the screenshots: two trails kept for their map hiking grade
  // (sac_scale) "are not hiking trail", so that grade no longer keeps a bike trail. alex 2026-12-07: "All the mtb trail that
  // are tagged as an hiking trail to should show as an hiking trail in hiking": a bike trail open to walkers in its own tags
  // (foot yes, designated or permissive, or hiking yes) is a hike too, unless it's a lift-served bike park trail (bk 2).
  // Kept when a way is marked foot=designated (as before), or when most of its ways are open to walkers. Files built before
  // bk 2 existed (rules < 8) can't tell a bike park trail, so absorb() reads their bike trails as bk 2 until rebuilt.
  const OPEN = /^(yes|designated|permissive)$/, footOk = (w) => w.bk !== 2 && (OPEN.test(w.t.foot || "") || OPEN.test(w.t.hiking || ""));
  const walkers = (h) => h.ways.some((w) => w.t.foot === "designated") || h.ways.filter(footOk).length * 2 >= h.ways.length;
  const bikeTag = (t) => +t["mtb:scale"] >= 2 || +t["mtb:scale:imba"] >= 2 || t["mtb:type"] != null || /mountain bik|\bbike\b|\bmtb\b/i.test(`${t.name || ""} ${t.description || ""}`);   // wording-ok
  function bikeOf(h) {
    h.bike = !h.rel && !(h.gFrom && h.gFrom.own) && !walkers(h) && h.ways.length > 0 && h.ways.every((w) => w.bk || bikeTag(w.t));
  }
  const hid = (h) => h.bike && !shown.has("bikes");
  function officialAll() {
    let any = false;
    for (const h of hikes.values()) { const g = h.g, b = h.bike, w = h.gFrom && h.gFrom.word; officialGrade(h); bikeOf(h); if (h.bike !== b || (h.gFrom && h.gFrom.word) !== w) any = true; if (h.g !== g) { any = true; const pl = lines.get(h.id); if (pl) pl.setStyle(styleOf(h, cur && cur.id === h.id, !!cur && cur.id !== h.id)); } }
    if (any) { draw(); renderList(); if (cur) renderHike(); }
  }
  getJ("data/hike-grades.json?v=__V__").then((d) => {
    if (!d || d.v !== 1) return;
    guide = new Map(); guide.src = d.src || {};
    for (const x of d.h) { const k = guideKey(x[0]); if (k) (guide.get(k) || guide.set(k, []).get(k)).push(x); }
    let any = false;
    for (const h of hikes.values()) if (!h.g) { gradeFromGuide(h); if (h.g) { any = true; const pl = lines.get(h.id); if (pl) pl.setStyle(styleOf(h, cur && cur.id === h.id, !!cur && cur.id !== h.id)); } }
    if (any) { renderList(); if (cur) renderHike(); }
  }).catch(() => {});

  // ---------- the map ----------
  map.createPane("hike").style.zIndex = 430;
  const rend = L.canvas({ pane: "hike", padding: 0.3, tolerance: L.Browser.touch ? 10 : 5 });
  const layer = L.layerGroup();
  const lines = new Map();   // hike id -> polyline
  let cur = null, wantOpen = null;
  // Each hike has a white edge under it (its own pane, so every edge sits under every line), so the colours read on
  // the photos and in 3D (alex 2026-11-04: "trail are hard to see"). The open hike is wide and on top; the others
  // stay readable around it. z3d: draw order in 3D (edges under all lines, the open hike over them).
  map.createPane("hikeCase").style.zIndex = 429;
  const caseRend = L.canvas({ pane: "hikeCase", padding: 0.3 });
  const cases = new Map();   // hike id -> white edge
  const styleOf = (h, on, dim) => {
    const g = GRADES[h.g];
    return { color: g.c, weight: on ? 7 : 4.5, opacity: on ? 1 : dim ? 0.7 : 0.95, dashArray: h.g === 4 ? "8 6" : null, lineCap: "round", z3d: on ? 1 : 0 };
  };
  const caseOf = (on, dim) => ({ color: "#fff", weight: on ? 12 : 7.5, opacity: on ? 1 : dim ? 0.6 : 0.8, lineCap: "round", lineJoin: "round", z3d: on ? 0.5 : -1 });
  function draw() {
    if (!isHike()) return;
    const seen = new Set();
    for (const h of hikes.values()) {
      if (hid(h)) continue;
      seen.add(h.id);
      if (lines.has(h.id)) continue;
      const edge = L.polyline(h.ways.map((w) => w.g), { renderer: caseRend, pane: "hikeCase", interactive: false, ...caseOf(false, !!cur) });
      cases.set(h.id, edge); layer.addLayer(edge);
      const pl = L.polyline(h.ways.map((w) => w.g), { renderer: rend, pane: "hike", label: h.name, labelZoom: 13, ...styleOf(h, false, false) });
      pl.on("click", (e) => { if (e.originalEvent) L.DomEvent.stop(e); if (plan.on) { planAdd(e.latlng); return; } openHike(h.id); toPanel(); });
      if (!L.Browser.touch) pl.bindTooltip(esc(h.name), { sticky: true, direction: "top", opacity: 0.9 });
      lines.set(h.id, pl); layer.addLayer(pl);
    }
    for (const [id, pl] of lines) if (!seen.has(id)) { layer.removeLayer(pl); lines.delete(id); layer.removeLayer(cases.get(id)); cases.delete(id); }
    looseLayer.clearLayers();
    if (loose.length) looseLayer.addLayer(L.polyline(loose.map((w) => w.g), { renderer: rend, pane: "hike", interactive: false, color: "#8d6e46", weight: 2.5, opacity: 0.75, dashArray: "2 5", lineCap: "round" }));
    drawNames();
  }
  const looseLayer = L.layerGroup();
  // Hike names on the flat map, like the MTB trail names (alex 2026-11-05: "we should add the name of the trail like
  // the other sport"): from zoom 13, each name once, on the part of the hike nearest the middle of the screen, in its
  // grade's colour. How many grows with the zoom, longest hikes first, never on top of each other. The 3D map writes
  // its own from the lines' label (map3d.js).
  const nameLayer = L.layerGroup();
  map.createPane("hikeNames").style.zIndex = 440;   // its own: the MTB names' pane is hidden in the other sports
  map.getPane("hikeNames").style.pointerEvents = "none";
  function drawNames() {
    nameLayer.clearLayers();
    if (!isHike() || !shown.has("trails") || map.getZoom() < 13) return;
    const size = map.getSize(), c = map.getCenter(), m = 0.08, z = map.getZoom(), list = [];
    const inView = (p) => { const q = map.latLngToContainerPoint(p); return q.x > size.x * m && q.x < size.x * (1 - m) && q.y > size.y * m && q.y < size.y * (1 - m); };
    for (const h of hikes.values()) {
      if (!h.name || !lines.has(h.id)) continue;
      let best = null, n = 0;
      for (const w of h.ways) for (const p of w.g) if (inView(p)) { n++; const d = c.distanceTo(p); if (!best || d < best.d) best = { d, p }; }
      if (best) list.push({ h, p: best.p, n: cur && cur.id === h.id ? 1e9 : n });
    }
    const cap = Math.round((z < 14 ? 8 : z < 15 ? 14 : z < 16 ? 22 : 34) * Math.max(1, (size.x * size.y) / (390 * 650)));
    const top = matchMedia("(max-width: 760px)").matches ? 70 : 10, placed = [];
    for (const { h, p } of list.sort((a, b) => b.n - a.n)) {
      if (placed.length >= cap) break;
      const xy = map.latLngToContainerPoint(p), half = h.name.length * 3.5 + 6;
      if (xy.x - half < 4 || xy.x + half > size.x - 4 || xy.y - 26 < top) continue;
      if (placed.some((q) => Math.abs(q.x - xy.x) < half + q.half + 10 && Math.abs(q.y - xy.y) < 26)) continue;
      placed.push({ x: xy.x, y: xy.y, half });
      nameLayer.addLayer(L.marker(p, { pane: "hikeNames", interactive: false, keyboard: false,
        icon: L.divIcon({ className: "trail-name", iconSize: null, html: `<span style="color: ${GRADES[h.g].c}">${esc(h.name)}</span>` }) }));
    }
  }
  function select(id, keep) {
    for (const [k, pl] of lines) {
      const h = hikes.get(k); if (!h) continue;
      const edge = cases.get(k);
      pl.setStyle(styleOf(h, k === id, !!id && k !== id));
      if (edge) edge.setStyle(caseOf(k === id, !!id && k !== id));
      if (k === id) { if (edge) edge.bringToFront(); pl.bringToFront(); }
    }
    if (!id) { cur = null; drawLink(); return; }
    if (!keep) cur = hikes.get(id) || null;
    drawLink();
  }

  // ---------- places on the map ----------
  // Dots (Leaflet circle markers, so map3d.js copies them to 3D, names and taps included) from zoom 12, only in view.
  map.createPane("hikePlaces").style.zIndex = 450;
  const placeRend = L.canvas({ pane: "hikePlaces", padding: 0.3, tolerance: L.Browser.touch ? 12 : 6 });
  const placeLayer = L.layerGroup();
  // Each place is a pin in the app's one pin look (line-icons.js tfPin; alex 2026-12-02, "can we standardize the icon
  // style on the map in every sport? i like the style in skiing"): a rounded square in the kind's colour with its line
  // icon, where it was a plain coloured dot. The pins are kept between moves (only new ones are made), and native 3D
  // reads them as it reads every pin (native-pins.js), so the phones show them too. The web 3D map doesn't show Leaflet
  // pins: it gets its own copies of the nearest ones (glPins), and the names it writes beside them come from a dot with
  // no colour (label below).
  const placePins = new Map();   // id -> { m, html }
  const glPins = new Map();      // id -> { m, html }: the web 3D map's copies, kept between moves too
  const PIN_GAP = 24, GL_MAX = 150;
  // Parking pins only once zoomed in close (alex 2026-12-02 picked "fewer parking pins": as pins they crowded Whistler
  // village at zoom 14); trailheads show from PLACE_ZOOM as before.
  const PARK_ZOOM = 15;
  const pinOf = (p) => {
    const k = PLACES[p.k], big = p.k === "hut" || p.k === "th";
    return window.tfPin ? window.tfPin(k.ic, { c: k.c, size: big ? "" : "sm", on: p === curPlace, cls: "hk-pin" })
      : `<span style="display:block;width:14px;height:14px;border-radius:50%;background:${k.c};border:2px solid #fff;box-sizing:border-box"></span>`;
  };
  const tapPlace = (p) => (e) => { if (e && e.originalEvent) L.DomEvent.stop(e); if (plan.on) { planAdd(L.latLng(p.ll)); return; } openPlace(p.id); toPanel(); };
  const clearGl = () => { glPins.forEach((x) => x.m.remove()); glPins.clear(); };
  window.addEventListener("tf:map3d", () => { clearGl(); drawPlaces(); });   // a new 3D map: new copies
  window.addEventListener("tf:3d", () => drawPlaces());   // 3D opened or closed
  window.addEventListener("tf:seen", () => { if (isHike()) drawPlaces(); });   // the 3D map moved by itself: huts on the far ground (map3d.js)
  const PLACE_ZOOM = 12;
  let curPlace = null;
  function drawPlaces() {
    placeLayer.eachLayer((l) => { if (l instanceof L.CircleMarker) placeLayer.removeLayer(l); });
    if (!isHike() || map.getZoom() < PLACE_ZOOM) { placeLayer.clearLayers(); placePins.clear(); clearGl(); return; }
    // Huts on all the ground a tilted 3D map shows, on the computer and in native 3D alike (index.html tfSeen; alex
    // 2026-12-10: "some cabin dont show on my computer but on my phone yes"); the many smaller places around the view.
    const v = map.getBounds().pad(0.25), vHut = window.tfSeen ? window.tfSeen(0.25) : v, z = map.getZoom();
    const inView = (p) => (p.k === "hut" ? vHut : v).contains(p.ll);
    let n = 0;
    const order = ["need", "climb", "start", "see", "sleep"];   // huts drawn last, on top
    const list = [...places.values()].filter((p) => { const L1 = PLACES[p.k].layer; return L1 && shown.has(L1) && (L1 !== "need" || z >= 13) && (p.k !== "park" || z >= PARK_ZOOM || p === curPlace) && inView(p); })
      .sort((a, b) => order.indexOf(PLACES[a.k].layer) - order.indexOf(PLACES[b.k].layer));
    // Huts the clubs list (data/huts.json) that OpenStreetMap doesn't have: shown as huts of their own.
    if (shown.has("sleep")) {
      const osmHuts = [...places.values()].filter((p) => p.k === "hut" && p.id[0] !== "j");
      for (let i = list.length - 1; i >= 0; i--) if (list[i].id[0] === "j") list.splice(i, 1);
      clubHuts.forEach((c) => {
        if (!vHut.contains(c.ll) || osmHuts.some((p) => hutFor(p, [c.club]))) return;
        places.set(c.id, c); list.push(c);
      });
    }
    // Dots that would sit on each other are left out until zoomed in (alex 2026-11-05, "see if anything else is too
    // crowded": the parking lots and trailheads were a purple pile over Whistler village). Huts first, then trailheads,
    // campsites, viewpoints, parking, water and toilets; the open place always stays.
    const RANK = ["hut", "th", "climb", "camp", "view", "fall", "park", "water", "wc"], room = [], keep = new Set(), GAP = window.tfPin ? PIN_GAP : 14;
    for (const p of [...list].sort((a, b) => RANK.indexOf(a.k) - RANK.indexOf(b.k))) {
      const q = map.latLngToContainerPoint(p.ll);
      if (p !== curPlace && room.some((o) => Math.abs(o.x - q.x) < GAP && Math.abs(o.y - q.y) < GAP)) continue;
      room.push(q); keep.add(p);
    }
    // Only while the web 3D map shows (it stays made after going back to 2D).
    const gl = window.trailMap3d && window.maplibregl && map.getContainer().classList.contains("is3d") ? window.trailMap3d : null, c = map.getCenter(), want = new Set(), near3d = [];
    for (const p of list) {
      if (!keep.has(p)) continue;
      if (++n > 400) break;
      const k = PLACES[p.k], html = pinOf(p), big = p.k === "hut" || p.k === "th", sz = window.tfPin ? (big ? 30 : 28) : 14;
      const label = p.n && p.k !== "park" && p.k !== "wc" && p.k !== "water" ? p.n : undefined;
      want.add(p.id);
      const had = placePins.get(p.id);
      if (!had || had.html !== html) {
        if (had) placeLayer.removeLayer(had.m);
        const m = L.marker(p.ll, { pane: "hikePlaces", keyboard: false, title: p.n || k.label, zIndexOffset: p === curPlace ? 1000 : big ? 100 : 0,
          icon: L.divIcon({ className: "", html, iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2] }) });
        m.on("click", tapPlace(p));
        placeLayer.addLayer(m);
        placePins.set(p.id, { m, html });
      }
      // The 3D map: the name beside the pin once zoomed in (an uncoloured dot carries it, as the hut dots did).
      if (gl) {
        if (label) placeLayer.addLayer(L.circleMarker(p.ll, { renderer: placeRend, pane: "hikePlaces", radius: 0.1, stroke: false, color: k.c, fillColor: k.c, fillOpacity: 0, interactive: false, label, labelZoom: p.k === "hut" ? 12 : p.k === "climb" ? 13 : 14 }));
        near3d.push({ p, html, d: map.distance(c, p.ll) });
      }
    }
    placePins.forEach((x, id) => { if (!want.has(id)) { placeLayer.removeLayer(x.m); placePins.delete(id); } });
    const want3d = new Set();
    if (gl) for (const { p, html } of near3d.sort((a, b) => a.d - b.d).slice(0, GL_MAX)) {
      want3d.add(p.id);
      const had3d = glPins.get(p.id);
      if (had3d && had3d.html === html) continue;
      if (had3d) had3d.m.remove();
      const el = document.createElement("div");
      el.className = "hk-gl"; el.title = p.n || PLACES[p.k].label; el.innerHTML = html;
      el.addEventListener("click", (e) => { e.stopPropagation(); tapPlace(p)(); });
      glPins.set(p.id, { m: new maplibregl.Marker({ element: el, anchor: "center", opacityWhenCovered: 1 }).setLngLat([p.ll[1], p.ll[0]]).addTo(gl), html });
    }
    glPins.forEach((x, id) => { if (!want3d.has(id)) { x.m.remove(); glPins.delete(id); } });
  }

  // ---------- hut facts (data/huts.json, the same file Skiing reads) ----------
  // Booking, price, beds, heat and water from the clubs and parks that run the huts.
  let hutsP = null, hutList = null, hutOps = [], clubHuts = [];
  const hutKey = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\b(the|and|hut|huts|cabin|lodge|shelter|refuge|chalet)\b/g, "").replace(/[^a-z0-9]+/g, "");
  function loadHuts() {
    if (!hutsP) hutsP = (window.tfFrDesc || ((n, p) => p))("huts", getJ("data/huts.json")).then((d) => {   // French notes (i18n.js)
      const list = (d && d.huts) || [];
      list.forEach((e) => { e.keys = [e.name, ...(e.aka || [])].map(hutKey).filter(Boolean); });
      hutOps = ((d && d.operators) || []).map((o) => ({ ...o, re: new RegExp(o.op, "i") }));
      hutList = list;
      clubHuts = list.filter((e) => e.lat != null && !(window.tfHiddenPlace && window.tfHiddenPlace(e))).map((e) => ({ id: "j" + hutKey(e.name), k: "hut", ll: [e.lat, e.lon], n: e.name, x: { ...(e.tags || {}) }, club: e }));
      drawPlaces();
      return list;
    }).catch(() => (hutList = hutList || []));
    return hutsP;
  }
  function hutFor(p, list) {
    const k = hutKey(p.n);
    let best = null, bestM = Infinity;
    for (const e of list) {
      if (e.lat == null) continue;
      const m = kmTo(p.ll, [e.lat, e.lon]) * 1000;
      const named = k && m < 5000 && e.keys.some((n) => n === k || (n.length >= 5 && k.length >= 5 && (n.includes(k) || k.includes(n))));
      if ((named || m < 250) && m < bestM) { best = e; bestM = m; }
    }
    return best;
  }

  // A hut's facts once data/huts.json is in: its own, over its club's rules (as Skiing does, winter.js withFacts), which
  // leave out what the map says otherwise. Put together each time: late French is swapped into the file's own texts.
  function clubOf(p) {
    if (p.k !== "hut" || !hutList) return null;
    const x = p.x || {}, e = p.club || hutFor(p, hutList), by = (e && e.tags && e.tags.operator) || x.operator || "", o = hutOps.find((r) => r.re.test(by));
    if (!e && !o) return null;
    const ot = (o && o.tags) || {}, rule = Object.entries(ot).filter(([k, v]) => x[k] == null || x[k] === v || ot["hut:overnight"] === "no");
    const tags = { ...Object.fromEntries(rule), ...(e && e.tags) };
    // First come, first served: the club's booking page is then only its page about the huts, never a Book link.
    if (tags.reservation === "no" && tags["reservation:website"]) { tags.website = tags.website || tags["reservation:website"]; delete tags["reservation:website"]; }
    return { src: (e && e.src) || (o && o.src), tags };
  }
  // A hut listed as closed, or a day lodge or warm-up cabin with no overnight stays: never offered for a night.
  const noNight = (p) => { const c = clubOf(p), t = (c && c.tags) || {}; return t["hut:closed"] === "yes" || t["hut:overnight"] === "no"; };

  // ---------- one place ----------
  const dirUrl = (ll) => `https://maps.apple.com/?daddr=${ll[0].toFixed(5)},${ll[1].toFixed(5)}`;
  // The hikes that pass within m metres of a point, nearest first.
  function hikesNear(ll, m) {
    const pad = m / 111000 + 0.002, out = [];
    for (const h of hikes.values()) {
      // Not the bike trails the hiking map hides (Fable bug hunt 2026-12-10: a Whistler trailhead's "Hikes from here"
      // listed two of them).
      if (hid(h)) continue;
      if (ll[0] < h.bb[0] - pad || ll[0] > h.bb[2] + pad || ll[1] < h.bb[1] - pad * 1.6 || ll[1] > h.bb[3] + pad * 1.6) continue;
      let d = Infinity;
      for (const w of h.ways) for (const p of w.g) { const k = kmTo(ll, p); if (k < d) d = k; }
      if (d * 1000 <= m) out.push({ h, d });
    }
    return out.sort((a, b) => a.d - b.d).map((x) => x.h);
  }
  // A crag's facts, each its own words (French by phrase): bouldering or the kinds of climbing, the number of routes, the
  // rock and the way the wall faces, all as mapped on OpenStreetMap (no grades, no topos: those are the guidebooks').
  const STYLES = [["climbing:sport", "Sport climbing"], ["climbing:trad", "Trad climbing"], ["climbing:toprope", "Top rope"], ["climbing:multipitch", "Multi-pitch"], ["climbing:ice", "Ice climbing"], ["climbing:boulder", "Bouldering"]];
  const FACES = { N: "north", NE: "north-east", E: "east", SE: "south-east", S: "south", SW: "south-west", W: "west", NW: "north-west" };
  function climbFacts(x) {
    const out = [];
    if (x.climbing === "boulder") out.push("Bouldering");
    // A style's value is "yes", "limited" or, as OpenStreetMap also allows, its number of routes ("climbing:sport=15":
    // Storybook Crag's card said "15 climbing routes" and never "Sport climbing", Hiking and Hunting bug hunt 2026-12-18).
    STYLES.forEach(([k, w]) => { if ((/^(yes|limited)$/.test(x[k] || "") || +x[k] > 0) && !out.includes(w)) out.push(w); });
    const n = /^\d+$/.test(x["climbing:routes"] || "") ? +x["climbing:routes"] : 0;   // a range ("20-30") isn't shown as one number
    if (n > 0) out.push(n === 1 ? "1 climbing route" : `${n} climbing routes`);
    if (x["climbing:rock"] && !/;/.test(x["climbing:rock"])) out.push(`Rock: ${String(x["climbing:rock"]).replace(/_/g, " ").toLowerCase()}`);
    const f = FACES[String(x["climbing:orientation"] || "").toUpperCase()];
    if (f) out.push(`Wall faces ${f}`);
    return out;
  }
  function placeFacts(p) {
    const x = p.x || {}, out = p.k === "climb" ? climbFacts(x) : [];
    // The map's values as people typed them (Fable bug hunt 2026-12-10: "NaN m high" for "2504m", "13;10 m drop",
    // "Open closed", "12 beds" on a campground and on a water tap, a fee of "0"): a number is read from the start of
    // the value, and a value that is not one is left out.
    const num = numOf;
    if (num(x.ele)) out.push(`${fmtM(num(x.ele))} high`);
    if (num(x.height) && p.k === "fall") out.push(`${num(x.height) < 10 && !(window.tfUnits && window.tfUnits.imp()) ? `${+num(x.height).toFixed(1)} m` : fmtM(num(x.height))} drop`);
    if (x.shelter_type) out.push(x.shelter_type === "lean_to" ? "Lean-to" : x.shelter_type.replace(/_/g, " "));
    // "1 space", never "1 spots"; and not "spots", which French reads as "endroits" (Hiking and Hunting bug hunt 2026-12-18).
    const cap = /^\d+$/.test(String(x.capacity || "")) ? +x.capacity : 0;
    if (cap > 0 && (p.k === "park" || p.k === "hut")) out.push(p.k === "park" ? (cap === 1 ? "1 parking space" : `${cap} parking spaces`) : cap === 1 ? "1 bed" : `${cap} beds`);
    // A charge as the map writes it ("2.50 CAD/hour", "18.00 CAD") in the app's words: "$2.50 an hour", "$18.00".
    const money = (v) => { const m = /^\$?\s*(\d+(?:\.\d{1,2})?)\s*(?:CAD|\$)?\s*(?:\/\s*(hour|hr|h|day|d|night))?$/i.exec(String(v).trim());
      // Anything else typed there ("Su-Sa 10:00-19:00 $2/hr", a sentence) isn't shown as typed: the card says a fee is charged.
      if (!m) return "";
      const u = m[2] ? { hour: 0, hr: 0, h: 0, day: 1, d: 1, night: 2 }[m[2].toLowerCase()] : -1;
      // French writes the amount first ("2,50 $ l'heure"); a bare amount has no words for the translator to catch.
      return window.tfLang && window.tfLang.lang === "fr" ? `${m[1].replace(".", ",")} $${["", " l'heure", " par jour", " par nuit"][u + 1]}` : `$${m[1]}${["", " an hour", " a day", " a night"][u + 1]}`; };
    // A charge counts when it holds an amount; "free" or "none" typed there is no fee, and other words say nothing.
    const paid = !!x.charge && /[1-9]/.test(x.charge), charge = paid ? money(x.charge) : "", nofee = x.fee === "no" || /^(free|none|no|gratuit)$/i.test(String(x.charge || "").trim());
    if (nofee) out.push("free"); else if (x.fee === "yes" || paid) out.push(charge || "Fee charged");
    if (x.reservation === "required") out.push("Must be booked");
    if (x.backcountry === "yes") out.push("Backcountry");
    if (x.drinking_water === "no" && p.k !== "water") out.push("No drinking water");
    if (x.seasonal && x.seasonal !== "no") out.push(x.seasonal === "yes" ? "Seasonal" : `Seasonal (${x.seasonal})`);
    const hrs = String(x.opening_hours || "").trim().replace(/^Mo-Su(,PH)? /, "");
    if (/^(closed|off)$/i.test(hrs)) out.push("Listed as closed");
    else if (hrs) {
      // OpenStreetMap's own hours code ("Mo-Su,PH 00:00+", "Oct 16-Mar 31 08:00-17:00; Sep-Jun Mo-Fr 12:00-13:00 off") was
      // shown as typed. Only the plain ones show: every day ("Mo-Su") is said by leaving it out; the rest is on the map's page.
      const h = hrs;
      if (/^24\/7$|^00:00-24:00$|^00:00\+$/.test(h)) out.push("Open at all hours");
      else if (/^dawn-dusk$/i.test(h)) out.push("Hours: dawn to dusk");
      else if (/^\d\d:\d\d-\d\d:\d\d$/.test(h)) out.push(`Hours: ${h}`);
      else out.push("Hours vary: see OpenStreetMap");   // seasons, weekdays, holidays: the card's OpenStreetMap link has them
    }
    // "None" or "unknown" typed as the operator isn't one (a Burnaby trailhead's card said "Free · None").
    if (x.operator && !/^(none|unknown|no|yes|private|public)$/i.test(x.operator.trim())) out.push(x.operator);
    // Each fact starts with a capital, as on the other sports' cards (alex 2026-12-07: "fee charged" in lower case).
    return out.map((f) => String(f).charAt(0).toUpperCase() + String(f).slice(1));
  }
  async function openPlace(id) {
    const p = places.get(id);
    if (!p) return;
    curPlace = p; drawPlaces();
    const el = $("hkPlace"), k = PLACES[p.k], kindRow = `<div class="hk-row" data-kind><span class="hk-badge" style="--c:${k.c}">${esc(k.label)}</span></div>`;
    const render = (club) => {
      const t = club ? club.tags || {} : {}, closed = !!t["hut:closed"];
      // The club's box gives the price, beds, booking and water: the facts line leaves those out, so they show once (Kees
      // and Claire Hut showed its price and 38 beds twice on one card, Hiking and Hunting bug hunt 2026-12-18).
      // Only what the box really says: "Book before you go" only for a required booking, "no drinking water" only for no.
      // A closed hut keeps none of the map's own, and a day lodge has no beds to book.
      const inBox = (k) => closed || (t["hut:overnight"] === "no" && /^(capacity|reservation)$/.test(k)) || (k === "fee" ? t.charge != null : k === "reservation" ? t.reservation === "required"
        : k === "drinking_water" ? t.drinking_water === "no" || t["drinking_water:note"] != null : t[k] != null);
      const facts = placeFacts(club ? { ...p, x: Object.fromEntries(Object.entries(p.x).filter(([k]) => !/^(capacity|charge|fee|reservation|drinking_water)$/.test(k) || !inBox(k))) } : p);
      const near = hikesNear(p.ll, p.k === "park" || p.k === "th" ? 600 : p.k === "climb" ? 500 : 300).slice(0, 6);
      // Book (the hut club's or the mapped booking page), else the place's website: its own as mapped, or for a place
      // with a fee, a hand-checked official site or its operator's (place-site.js; alex 2026-12-07).
      const PS = window.tfPlaceSite, bookOwn = closed || t.reservation === "no" ? "" : siteUrl(t["reservation:website"]) || (t["hut:overnight"] === "no" ? "" : siteUrl(p.x["reservation:website"])), book = closed ? "" : bookOwn || (club && siteUrl(t.website)) || "";
      const site = book || closed ? null : PS && PS.find ? PS.find(p.id, p.x, p.k) : (siteUrl(p.x.website) ? { u: siteUrl(p.x.website) } : null);
      const siteBtn = (f) => `<a class="hk-pill" data-site href="${esc(f.u)}" target="_blank" rel="noopener">${svg(IC.link, 16)}${PS && PS.label ? PS.label(f) : "Website"}</a>`;
      // The kind under a name ("Hut or shelter" under "Kees and Claire Hut"); a place with no name has the kind as its title,
      // so it isn't said twice ("Hut or shelter" over "Hut or shelter", Hiking and Hunting bug hunt 2026-12-18).
      const say = [t.charge, t.capacity && `${t.capacity} beds`, t.heating && `heat: ${t.heating}`, t["drinking_water:note"] || (t.drinking_water === "no" ? "no drinking water" : ""), t["booking:note"], t.season].filter(Boolean);
      const srcA = club && club.src ? `<a href="${esc(club.src)}" target="_blank" rel="noopener">Source</a>` : "";
      const boxHtml = closed ? `<div class="hk-warn bad" role="note"><b>Listed as closed</b><small><span>${esc(t["winter:closure"] || "")}</span>${srcA && ` · ${srcA}`}</small></div>`
        : say.length ? `<div class="hk-warn ${t.reservation === "required" ? "bad" : ""}"><b>${t.reservation === "required" ? "Book before you go" : "Hut facts from the club"}</b><small>${say.map(esc).join(" · ")}${srcA && ` · ${srcA}`}</small></div>` : "";
      el.innerHTML = `<header>${svg(p.k === "hut" ? IC.hut : IC.pin)}<h3>${esc(placeName(p) || k.label)}</h3>${closeX("hkPlace")}</header>
        ${placeName(p) ? kindRow : ""}
        ${closed ? boxHtml : ""}
        <div data-ph-slot>${Array.isArray(p.photos) ? hikePhHtml(p.photos, k.label) : ""}</div>
        ${facts.length ? `<p class="hk-note">${facts.map((f) => `<span>${esc(f)}</span>`).join(" · ")}</p>` : ""}
        ${closed ? "" : boxHtml}
        ${p.x.description ? `<p>${esc(p.x.description.slice(0, 260))}</p>` : ""}
        ${near.length ? `<h4>${p.k === "park" || p.k === "th" ? "Hikes from here" : p.k === "climb" ? "Trails nearby" : "On these hikes"}</h4><ul class="hk-list">${near.map((h) => `<li><button type="button" data-hike="${esc(h.id)}"><span class="hk-dot" style="--c:${GRADES[h.g].c}"></span><b>${esc(h.name)}</b><small>${subOf(h)}</small><em>›</em></button></li>`).join("")}</ul>` : ""}
        <div class="hk-row" data-acts>
          ${p.k === "climb" ? `<button type="button" class="hk-pill go" data-approach="${esc(p.id)}">${svg(IC.plan, 16)}Plan approach</button>` : ""}
          <a class="hk-pill${p.k === "climb" ? "" : " go"}" href="${dirUrl(p.ll)}" target="_blank" rel="noopener">${svg(IC.car, 16)}Directions</a>
          ${book ? `<a class="hk-pill" data-book href="${esc(book)}" target="_blank" rel="noopener">${svg(IC.link, 16)}${bookOwn ? "Book" : "Website"}</a>` : site ? siteBtn(site) : ""}
        </div>
        <div data-here></div>
        ${p.id[0] !== "j" ? `<p class="hk-note">On <a href="https://www.openstreetmap.org/${{ n: "node", w: "way", r: "relation" }[p.id[0]]}/${p.id.slice(1)}" target="_blank" rel="noopener">OpenStreetMap</a>.</p>` : ""}`;
      if (Array.isArray(p.photos)) bindHikePh(el, p.photos);
      // The hand-checked list loads once at idle; a card opened before it came adds (or swaps in) the link when it does.
      // A card redrawn meanwhile with a Book link (the hut club's) keeps just that one.
      if (!book && !closed && PS && PS.waits && PS.waits(p.id, p.x)) PS.load().then(() => {
        const f = curPlace === p && PS.find(p.id, p.x, p.k), row = f && el.querySelector("[data-acts]");
        if (!row || row.querySelector("[data-book]")) return;
        const old = row.querySelector("[data-site]");
        if (!old) row.insertAdjacentHTML("beforeend", siteBtn(f)); else if (old.getAttribute("href") !== f.u) old.outerHTML = siteBtn(f);
      });
      cardDrawn("place", el, p);
      // At this spot (point-info.js): weather there for 3 days (3 models checked), sunrise and sunset, BC fire bans and
      // wildfires, and a BC rec site's record when OpenStreetMap links the place to one.
      const rec = /\bREC\d{3,6}\b/i.exec([p.x.website, p.x.url, p.x.ref, p.x["ref:bc_rec"], t.website].filter(Boolean).join(" "));
      if (window.tfPointInfo) window.tfPointInfo.fill(el.querySelector("[data-here]"), p.ll[0], p.ll[1], { ele: numOf(p.x.ele), rec: rec ? rec[0] : "", isCurrent: () => curPlace === p });
    };
    render(clubOf(p));
    showCard(el);
    // The card is up at once; the photo (and a name from Wikidata) fills in when it comes.
    if (PL_NEAR[p.k] && !p.photos) {
      p.photos = "loading";
      placePhotos(p).catch(() => []).then((l) => {
        p.photos = l;
        if (curPlace !== p) return;
        // Only the photo and the title change, so the weather below isn't asked for again.
        const slot = el.querySelector("[data-ph-slot]"), h3 = el.querySelector("header h3");
        if (h3) h3.textContent = placeName(p) || k.label;
        if (h3 && placeName(p) && !el.querySelector("[data-kind]")) el.querySelector("header").insertAdjacentHTML("afterend", kindRow);
        if (slot && l.length) { slot.innerHTML = hikePhHtml(l, k.label); bindHikePh(el, l); }
      });
    }
    if (p.k === "hut" && !hutList) { await loadHuts(); if (curPlace === p) render(clubOf(p)); }   // (the trip button waits for it too)
  }
  $("hkPlace").addEventListener("click", (e) => {
    const b = e.target.closest("[data-hike]"); if (b) openHike(b.dataset.hike, true);
    const a = e.target.closest("[data-approach]"); if (a) planApproach(a.dataset.approach);
  });
  // Plan approach (a crag's card): Plan a hike from the nearest trailhead or parking lot within 3 km (OpenStreetMap's, as
  // loaded for the map) to the crag. With none near, the crag waits as the end and the first tap on the map is the start.
  function planApproach(id) {
    const p = places.get(id);
    if (!p) return;
    let start = null, best = 3;
    places.forEach((q) => { if (q.k !== "park" && q.k !== "th") return; const d = kmTo(p.ll, q.ll); if (d < best) { best = d; start = q; } });
    const end = [+p.ll[0].toFixed(5), +p.ll[1].toFixed(5)];
    plan.pts = start ? [[+start.ll[0].toFixed(5), +start.ll[1].toFixed(5)], end] : [];
    plan.end = start ? null : end;
    const tr = (x) => (window.tfLang && window.tfLang.t ? window.tfLang.t(x) : x);
    plan.route = null; plan.id = null; plan.err = ""; plan.busy = false; plan.seq++; plan.name = tr(`Approach: ${p.n || PLACES.climb.label}`);
    setPlanning(true);
    drawPlan();
    // The route is asked for only once the risk line is accepted (risk.js), as in Plan a hike.
    const pts = plan.pts;
    if (start) (window.tfRiskOk ? window.tfRiskOk("route") : Promise.resolve(true)).then((ok) => { if (ok && plan.on && plan.pts === pts) routePlan(); });
  }

  // ---------- slope angle (the same terrain tiles as Hunting's) ----------
  const DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/";
  const SLOPE_RGB = [[250, 204, 21], [240, 140, 0], [224, 49, 49]];
  const tileLat = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / 2 ** z; return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
  async function paintSlope(z, x, y) {
    const bmp = await fetch(`${DEM}${z}/${x}/${y}.png`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); }).then(createImageBitmap);
    const cv = document.createElement("canvas"); cv.width = cv.height = 256;
    const cx = cv.getContext("2d", { willReadFrequently: true });
    cx.drawImage(bmp, 0, 0, 256, 256);
    const px = cx.getImageData(0, 0, 256, 256).data, E = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) E[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
    // Pixels at low zoom are hundreds of metres wide, which flattens slopes: scale them up a little there.
    // Measured 2026-12-01 at Whistler, Pemberton, Squamish and Banff: these keep each colour's share of the ground the same as
    // at zoom 12 (the old 1.15, 1.4 and 1.8 showed 37% of the ground as over 45 degrees at zoom 9, against 5% zoomed in).
    const out = new ImageData(256, 256), o = out.data, k = z >= 12 ? 1 : z === 11 ? 1.03 : z === 10 ? 1.1 : z === 9 ? 1.25 : 1.5;
    for (let py = 0; py < 256; py++) {
      const lat = tileLat(y + (py + 0.5) / 256, z), m = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);
      const y0 = py > 0 ? py - 1 : py, y1 = py < 255 ? py + 1 : py;
      for (let pxx = 0; pxx < 256; pxx++) {
        const i = py * 256 + pxx;
        if (E[i] < 0) continue;
        const x0 = pxx > 0 ? pxx - 1 : pxx, x1 = pxx < 255 ? pxx + 1 : pxx;
        const dzdx = (E[py * 256 + x1] - E[py * 256 + x0]) / ((x1 - x0) * m), dzdy = (E[y1 * 256 + pxx] - E[y0 * 256 + pxx]) / ((y1 - y0) * m);
        const sl = ((Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI) * k;
        const b = sl >= 45 ? 2 : sl >= 35 ? 1 : sl >= 25 ? 0 : -1;
        if (b < 0) continue;
        const c = SLOPE_RGB[b], j = i * 4;
        o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = 115;
      }
    }
    return out;
  }
  const SlopeGrid = L.GridLayer.extend({
    createTile(c, done) {
      const cv = document.createElement("canvas"); cv.width = cv.height = 256;
      paintSlope(c.z, c.x, c.y).then((img) => { cv.getContext("2d").putImageData(img, 0, 0); done(null, cv); }, (e) => done(e, cv));
      return cv;
    },
  });
  map.createPane("hikeSlope").style.zIndex = 380;
  const slopeLayer = new SlopeGrid({ pane: "hikeSlope", minZoom: 9, maxNativeZoom: 14, maxZoom: 18, opacity: 1 });
  // The phone's native 3D map draws the same pictures (native-ground.js asks for them by tile), as Hunting's slope angle
  // (alex 2026-11-22: what works on the website must work on the phone too). The colours stay this file's own.
  (window.tfGround = window.tfGround || {})["hike-slope"] = {
    paint: (z, x, y) => paintSlope(z, x, y), on: () => isHike() && shown.has("slope"),
    ver: () => "2", min: 9, max: 14, opacity: 1, z: 355, credit: "Terrain: Mapzen Terrain Tiles", keep: true,
    key: () => { const t = (x) => (window.tfLang && window.tfLang.t ? window.tfLang.t(x) : x);
      return { t: t("Slope angle"), c: SLOPE_RGB.map((c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("")), l: ["25-35°", "35-45°", t("Over 45°")] }; },
  };

  // ---------- the layers list ----------
  function renderLayers() {
    const z = map.getZoom();
    $("hkLayerList").innerHTML = LAYER_GROUPS.map((g) => `<p class="hk-group">${esc(g)}</p>` + Object.entries(LAYERS).filter(([, l]) => l.g === g).map(([k, l]) => {
      // A kind of place: a small copy of its map pin (the app's one pin look, alex 2026-12-02), or the old dot.
      if (l.icon[1] === "dot" && window.tfPin) return row(k, l, window.tfPin(l.icon[2], { c: l.icon[0], size: "sm", cls: "hk-kpin" }), z);
      const ic = l.icon[1] === "dot" ? `border-radius:50%;background:${l.icon[0]};width:14px;height:14px;margin:4px;border:2px solid #fff;box-shadow:0 0 0 1px #0002` : l.icon[1] === "bar" ? `background:${l.icon[0]};height:6px;margin:8px 0;border-radius:3px` : l.icon[1] === "line" ? `background:linear-gradient(90deg,#2f9e44 0 25%,#1c6fe0 25% 50%,#1b1b1b 50% 75%,#d6202a 75%);height:6px;margin:8px 0;border-radius:3px` : `background:linear-gradient(135deg,#facc15,#f08c00,#e03131)`;
      return row(k, l, `<i class="hk-ic" style="${ic}"></i>`, z);
    }).join("")).join("");
  }
  function row(k, l, ic, z) {
      const minZ = k === "trails" || k === "bikes" ? MIN_ZOOM : k === "slope" ? 9 : PLACE_ZOOM;
      return `<label class="hk-layer">${ic}<span><b>${esc(l.label)}</b><small>${esc(l.sub)}${z < minZ ? `${l.sub ? " · " : ""}zoom in` : ""}</small></span><input type="checkbox" class="hk-sw" data-layer="${k}"${shown.has(k) ? " checked" : ""} aria-label="${esc(l.label)}"></label>`;
  }
  $("hkLayerList").addEventListener("change", (e) => {
    const k = e.target.dataset.layer; if (!k) return;
    if (e.target.checked) shown.add(k); else shown.delete(k);
    store.set("hikeLayers", [...shown]);
    if (k === "bikes") { if (cur && hid(cur)) { $("hkHike").hidden = true; select(null); } draw(); renderList(); }
    applyLayers();
  });
  let groundOn = false;
  function applyLayers() {
    const on = isHike();
    const want = (l, yes) => { if (yes && !map.hasLayer(l)) l.addTo(map); else if (!yes && map.hasLayer(l)) map.removeLayer(l); };
    want(layer, on && shown.has("trails")); want(looseLayer, on && shown.has("trails"));
    want(placeLayer, on); want(nameLayer, on); want(slopeLayer, on && shown.has("slope")); want(planLayer, on); want(linkLayer, on);
    const ground = on && shown.has("slope");
    if (ground !== groundOn) { groundOn = ground; window.dispatchEvent(new Event("tf:ground")); }   // native 3D: on or off
    if (!on && plan.on) setPlanning(false);
    if (on && shown.has("sleep")) loadHuts();
    if (on && !keyCtl._map) keyCtl.addTo(map); else if (!on && keyCtl._map) keyCtl.remove();
    drawPlaces(); drawNames(); renderLayers(); renderKey();
  }

  // ---------- map key ----------
  // "Key", bottom left, like every other sport (interface review 2026-11-02, item 6: Hiking had none): what the trail
  // colours and the dots mean, for the layers that are on.
  const keyCtl = L.control({ position: "bottomleft" });
  keyCtl.onAdd = () => {
    const d = L.DomUtil.create("div", "hk-mapkey");
    L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
    d.innerHTML = `<button type="button" class="hk-keybtn" aria-expanded="false">${svg('<path d="M12 3 2 8l10 5 10-5z M2 13l10 5 10-5 M2 17.5l10 5 10-5"/>', 16)}Key</button><div class="hk-keybox" hidden></div>`;
    d.querySelector("button").addEventListener("click", (e) => { const box = d.querySelector(".hk-keybox"); box.hidden = !box.hidden; e.currentTarget.setAttribute("aria-expanded", String(!box.hidden)); renderKey(); });
    return d;
  };
  window.addEventListener("tf:key", () => renderKey());
  function renderKey() {
    const box = document.querySelector(".hk-mapkey .hk-keybox");
    if (!box || box.hidden) return;
    const line = (c, dash) => `<i class="${dash ? "dash" : ""}" style="--c:${c};background:${c}"></i>`, dot = (c, ic) => (window.tfPin ? window.tfPin(ic, { c, size: "sm", cls: "hk-kpin" }) : `<i class="d" style="background:${c}"></i>`);
    const places = Object.values(PLACES).filter((p) => p.layer && shown.has(p.layer));
    box.innerHTML = (shown.has("trails") ? `<b>Hiking trails, by grade</b>${GRADES.slice(1).map((g, i) => `<div>${line(g.c, i === 3)}<span style="color:${g.k === "hard" ? "inherit" : g.c}">${g.sym}</span> ${esc(g.label)}</div>`).join("")}<div>${line(GRADES[0].c)}${esc(GRADES[0].label)}</div><div>${line("#8d6e46", true)}Other paths</div>` : "")
      + (places.length ? `<b>Places</b>${places.map((p) => `<div>${dot(p.c, p.ic)}${esc(p.label)}</div>`).join("")}` : "")
      + (shown.has("slope") ? `<b>Slope angle</b><div><i class="box" style="background:#facc15"></i>25-35°</div><div><i class="box" style="background:#f08c00"></i>35-45°</div><div><i class="box" style="background:#e03131"></i>Over 45°</div>` : "")
      + (plan.route || plan.pts.length ? `<b>Your plan</b><div>${line("#d6336c")}Planned hike</div>` : "")
      + ((plan.route && plan.route.off && plan.route.off.runs && plan.route.off.offM >= 10) || (cur && cur.link && cur.link.runs) ? `${plan.route || plan.pts.length ? "" : "<b>Your plan</b>"}<div>${line("#e8590c", true)}Off trail (estimate)</div>` : "")
      + (window.tfKeyList ? window.tfKeyList() : "")   // Forest roads, Logging areas (index.html)
      + (map.getZoom() < MIN_ZOOM ? `<p>Zoom in to see the trails.</p>` : "") + `<p>Tap any line or pin on the map to see what it is.</p>`;
  }

  // ---------- hikes in view ----------
  let gradeOn = store.get("hikeGrades", []);
  function renderGrades() {
    $("hkGrades").innerHTML = `<button type="button" class="hk-pill${gradeOn.length ? "" : " on"}" data-g="all">All</button>` +
      GRADES.slice(1).map((g, i) => `<button type="button" class="hk-pill${gradeOn.includes(i + 1) ? " on" : ""}" data-g="${i + 1}"><span class="hk-dot" style="--c:${g.c}"></span>${esc(g.label)}</button>`).join("");
  }
  $("hkGrades").addEventListener("click", (e) => {
    const b = e.target.closest("[data-g]"); if (!b) return;
    if (b.dataset.g === "all") gradeOn = [];
    else { const g = +b.dataset.g; gradeOn = gradeOn.includes(g) ? gradeOn.filter((x) => x !== g) : [...gradeOn, g]; }
    store.set("hikeGrades", gradeOn);
    renderGrades(); renderList();
  });
  // Real hikes first (1 km or more, with a grade or a signed hiking route, not a bike trail), then the graded ones
  // shared with bikes, then other trails of 1 km or more, then the short pieces; nearest first within each. The deep
  // test 2026-11-09 near Whistler opened on "Magic Chair Part 2", a 386 m piece with no grade, then the bike trails.
  const tierOf = (h) => (h.km < 1 ? 3 : !(h.g > 0 || h.rel) ? 2 : h.shared ? 1 : 0);
  const inView = () => {
    const v = map.getBounds(), c = [map.getCenter().lat, map.getCenter().lng];
    return [...hikes.values()].filter((h) => h.km >= 0.3 && !hid(h) && v.intersects(L.latLngBounds([h.bb[0], h.bb[1]], [h.bb[2], h.bb[3]])))
      .map((h) => ({ h, d: kmTo(h.c, c), t: tierOf(h) })).sort((a, b) => a.t - b.t || a.d - b.d).map((x) => x.h);
  };
  // Each part is its own piece of text: joined in one, French kept the grade in English ("Hard · 12 km de sentier",
  // Fable bug hunt 2026-12-25).
  const subOf = (h) => [GRADES[h.g].label, fmtKm(h.km) + " of trail", h.rel ? "hiking route" : "", h.shared ? "shared with bikes" : ""].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(" · ");
  function renderList() {
    if (!isHike()) return;
    const msg = $("hkMsg"), ul = $("hkList");
    if (map.getZoom() < MIN_ZOOM) {
      $("hkCount").textContent = "Hikes in view";
      msg.textContent = "Zoom in to a valley or a town to see its hikes.";
      ul.innerHTML = ""; return;
    }
    const all = inView(), list = gradeOn.length ? all.filter((h) => gradeOn.includes(h.g)) : all;
    $("hkCount").textContent = all.length ? `${all.length} hike${all.length > 1 ? "s" : ""} in view` : "Hikes in view";
    const left = pending();
    msg.textContent = left > 0 && fails && !all.length ? "OpenStreetMap's trail server is busy. Trying again…" : left > 0 ? (all.length ? "Finding more hiking trails…" : "Finding the hiking trails here…")
      : !all.length ? "No named hiking trails here on OpenStreetMap." : !list.length ? "None of that grade in view." : list.length > 40 ? "40 shown, hiking trails first. Zoom in to see the rest." : "";
    // Still finding them: grey rows where the hikes will be, not an empty card (interface review 2026-11-02 item 7).
    if (left > 0 && !all.length) { ul.innerHTML = `<li class="hk-wait" aria-hidden="true"><span></span><span></span></li>`.repeat(4); return; }
    ul.innerHTML = list.slice(0, 40).map((h) => `<li><button type="button" data-hike="${esc(h.id)}"><span class="hk-dot" style="--c:${GRADES[h.g].c}"></span><b>${esc(h.name)}</b><small>${subOf(h)}</small><em>${saved().some((s) => s.id === h.id) ? "★" : ""}</em></button></li>`).join("");
  }
  $("hkList").addEventListener("click", (e) => { const b = e.target.closest("[data-hike]"); if (b) openHike(b.dataset.hike, true); });
  function localHits(q) {
    const k = nameKey(q);
    if (k.length < 2) return [];
    // The name has the letters typed, or is one slip off ("garibaldy"): place-search.js slips.
    const P = window.tfPlaceSearch, slip = (n) => k.length >= 4 && P && P.slips && P.slips(k, n) >= 0;
    const all = [...hikes.values()].filter((h) => !hid(h)), exact = all.filter((h) => nameKey(h.name).includes(k));
    return (exact.length ? exact : all.filter((h) => slip(nameKey(h.name)))).slice(0, 4)
      .map((h) => ({ name: h.name, sub: `Hike · ${GRADES[h.g].label} · ${fmtKm(h.km)}`, ic: "🥾", lat: h.c[0], lon: h.c[1], bb: null, zoom: 14, hike: h.id }));
  }

  // ---------- one hike ----------
  const ptKey = (p) => p[0].toFixed(5) + "," + p[1].toFixed(5);
  // Loop, one way or several branches, from how many trail ends are left once the pieces are joined.
  function shapeOf(h) {
    const n = new Map();
    h.ways.forEach((w) => [w.g[0], w.g[w.g.length - 1]].forEach((p) => { const k = ptKey(p); n.set(k, (n.get(k) || 0) + 1); }));
    const ends = [...n.entries()].filter(([, c]) => c % 2 === 1).map(([k]) => k.split(",").map(Number));
    return { kind: ends.length === 0 ? "loop" : ends.length === 2 ? "line" : "network", ends };
  }
  // The pieces in walking order (for the climb), when they join up end to end.
  function chain(h, sh) {
    const left = h.ways.map((w) => w.g.slice());
    let start = sh.kind === "line" ? sh.ends[0] : left[0][0];
    const line = [];
    let at = ptKey(start);
    while (left.length) {
      const i = left.findIndex((g) => ptKey(g[0]) === at || ptKey(g[g.length - 1]) === at);
      if (i < 0) return null;
      let g = left.splice(i, 1)[0];
      if (ptKey(g[0]) !== at) g = g.reverse();
      line.push(...(line.length ? g.slice(1) : g));
      at = ptKey(g[g.length - 1]);
    }
    return line;
  }
  // A hike with side branches (a spur to a campsite, a hut or a lake) has no single line to add heights along. Its main
  // trail: from the end nearest a trailhead or parking (else the first loose end), the farthest loose end along the
  // trails, by the shortest way there (Hiking review 2026-12-01, upgrade 1: Garibaldi Lake, Wedgemount Lake and Rainbow
  // Lake showed "Several branches: pick your way on the map for a time"). Pieces join where one ends on another, at its
  // end or partway along it, or within about 60 m. Returns { line, km } or null.
  function mainLine(h, sh) {
    if (h.ways.length > 250 || !sh.ends.length) return null;
    const ends = new Set(h.ways.flatMap((w) => [ptKey(w.g[0]), ptKey(w.g[w.g.length - 1])]));
    // Split each piece where another piece ends on it, so every join is a node.
    const segs = [];
    for (const w of h.ways) {
      let cur = [w.g[0]];
      for (let i = 1; i < w.g.length; i++) { cur.push(w.g[i]); if (i < w.g.length - 1 && ends.has(ptKey(w.g[i]))) { segs.push(cur); cur = [w.g[i]]; } }
      segs.push(cur);
    }
    // Pieces of one hike often stop a few metres short of each other where another trail joins: ends within 60 m are one node.
    const nodes = new Map(), nodeOf = (p) => {
      const k = ptKey(p);
      if (nodes.has(k)) return k;
      for (const [k2, n] of nodes) if (Math.abs(n.p[0] - p[0]) < 0.0006 && Math.abs(n.p[1] - p[1]) < 0.0009 && kmTo(n.p, p) <= 0.06) return k2;
      nodes.set(k, { p, e: [] }); return k;
    };
    segs.forEach((g, i) => { const a = nodeOf(g[0]), b = nodeOf(g[g.length - 1]); if (a === b) return; const km = lenKm(g); nodes.get(a).e.push([b, km, i, false]); nodes.get(b).e.push([a, km, i, true]); });
    const keys = [...nodes.keys()];
    const loose = keys.filter((k) => nodes.get(k).e.length === 1);
    if (loose.length < 2) return null;
    let start = loose[0], bd = Infinity;
    for (const k of loose) { const pl = startPlace(h, nodes.get(k).p); if (pl) { const d = kmTo(pl.ll, nodes.get(k).p); if (d < bd) { bd = d; start = k; } } }
    // Shortest ways from the start (few nodes: a plain search is enough).
    const dist = new Map([[start, 0]]), prev = new Map(), todo = new Set([start]);
    while (todo.size) {
      let u = null; for (const k of todo) if (u == null || dist.get(k) < dist.get(u)) u = k;
      todo.delete(u);
      for (const [v, km, i, back] of nodes.get(u).e) { const d = dist.get(u) + km; if (!dist.has(v) || d < dist.get(v) - 1e-9) { dist.set(v, d); prev.set(v, [u, i, back]); todo.add(v); } }
    }
    let far = null; for (const k of loose) if (k !== start && dist.has(k) && (far == null || dist.get(k) > dist.get(far))) far = k;
    if (!far || dist.get(far) < 0.3) return null;
    const parts = [];
    for (let k = far; k !== start; ) { const [u, i, back] = prev.get(k); if (i >= 0) parts.unshift(back ? segs[i].slice().reverse() : segs[i]); k = u; }
    // Each part was stored from its own first point: walked from the start, a part entered at its far end is reversed.
    const line = [];
    for (const g0 of parts) { let g = g0; if (line.length && kmTo(line[line.length - 1], g[0]) > kmTo(line[line.length - 1], g[g.length - 1])) g = g.slice().reverse(); line.push(...(line.length ? g.slice(1) : g)); }
    return line.length > 1 ? { line, km: dist.get(far), placed: bd < Infinity } : null;
  }
  function sample(line, n) {
    const d = [0];
    for (let i = 1; i < line.length; i++) d.push(d[i - 1] + kmTo(line[i - 1], line[i]));
    const tot = d[d.length - 1], out = [];
    for (let k = 0; k < n; k++) {
      const want = (tot * k) / (n - 1);
      let i = d.findIndex((x) => x >= want); if (i < 0) i = line.length - 1;
      out.push(line[i]);
    }
    return out;
  }
  // The climb and the way down along a line of heights, evenly spaced over km kilometres. The heights are a coarse terrain
  // model's (about 90 m squares): on a trail cut across a steep hillside each sample lands a little up or down the slope,
  // and adding those up as climbing gave 2 to 4 times the real figure (feature review 2026-12-01: Cheakamus Lake Trail
  // "up 562 m", BC Parks 140 m). So the line is smoothed over about 200 m each way first, and a rise counts once it
  // passes 10 m. The smoothing can't take the climb below what the ends and the high and low points need.
  function climbOf(el, km) {
    if (!el || el.length < 2) return { up: 0, down: 0, sm: el ? el.slice() : [] };
    const step = (km * 1000) / (el.length - 1), w = Math.max(1, Math.min(6, Math.round(200 / Math.max(1, step))));
    const sm = el.map((_, i) => { let t = 0, n = 0; for (let j = Math.max(0, i - w); j <= Math.min(el.length - 1, i + w); j++) { t += el[j]; n++; } return t / n; });
    let up = 0, down = 0, last = sm[0];
    for (let i = 1; i < sm.length; i++) { const d = sm[i] - last; if (Math.abs(d) >= 10) { if (d > 0) up += d; else down -= d; last = sm[i]; } }
    const a = el[0], b = el[el.length - 1], hi = Math.max(...el), lo = Math.min(...el), iHi = el.indexOf(hi), iLo = el.indexOf(lo);
    up = Math.max(up, b - a, iLo < iHi ? hi - lo : 0); down = Math.max(down, a - b, iHi < iLo ? hi - lo : 0);
    return { up, down, sm };
  }
  async function heights(h) {
    const sh = shapeOf(h), main = sh.kind === "network" ? mainLine(h, sh) : null;
    const ordered = main ? main.line : sh.kind !== "network" && h.ways.length <= 60 ? chain(h, sh) : null;
    const all = h.ways.flatMap((w) => w.g);
    let pts, n;
    if (ordered && ordered.length > 1) {
      pts = sample(ordered, Math.min(main ? 80 : 100, Math.max(2, ordered.length))); n = pts.length;
      // A hike with branches: its high and low points can be on a branch (a spur up to a lookout), so a few more
      // heights from all its pieces go in the same ask. Only the main trail's own heights count for the climb.
      if (main) pts = pts.concat(sample(all, Math.min(20, Math.max(2, all.length))));
    } else { pts = sample(all, Math.min(100, Math.max(2, all.length))); n = pts.length; }
    const q = `latitude=${pts.map((p) => p[0].toFixed(4)).join(",")}&longitude=${pts.map((p) => p[1].toFixed(4)).join(",")}`;
    let el;
    try { el = (await getJ(`https://api.open-meteo.com/v1/elevation?${q}`)).elevation || []; }
    catch (e) { el = await demHeights(pts); if (!el.length) throw e; }   // no signal: the saved terrain tiles
    if (!el.length) return null;
    let lo = Infinity, hi = -Infinity, hiAt = pts[0], loAt = pts[0];
    el.forEach((m, i) => { if (m < lo) { lo = m; loAt = pts[i]; } if (m > hi) { hi = m; hiAt = pts[i]; } });
    const out = { lo, hi, hiAt, loAt, kind: sh.kind, ends: sh.ends };
    const elL = el.slice(0, n);
    if (ordered && elL.length > 1) {
      let { up, down, sm } = climbOf(elL, main ? main.km : h.km);
      // One way: walked from the low end. A loop: walked as drawn. The main trail of a hike with branches: from the end
      // nearest a trailhead, or from its low end when no trailhead is known.
      const flip = (sh.kind === "line" || (main && !main.placed)) && elL[0] > elL[elL.length - 1];
      if (flip) [up, down] = [down, up];
      out.up = up; out.down = down;
      if (main) out.main = main.km;
      // The height profile, walked from the start, stretched back to the line's own lowest and highest heights.
      const lLo = Math.min(...elL), lHi = Math.max(...elL);
      const sLo = Math.min(...sm), sHi = Math.max(...sm), prof = sHi - sLo > 1 ? sm.map((m) => lLo + ((m - sLo) * (lHi - lLo)) / (sHi - sLo)) : sm;
      out.prof = flip ? prof.slice().reverse() : prof;
      out.start = flip ? ordered[ordered.length - 1] : ordered[0];
    }
    return out;
  }
  async function snowTop(ht) {
    const q = new URLSearchParams({ latitude: ht.hiAt[0].toFixed(3), longitude: ht.hiAt[1].toFixed(3), elevation: Math.round(ht.hi), hourly: "snow_depth,temperature_2m,snowfall", daily: "sunset", forecast_days: "2", timezone: "auto" });
    const j = await wxGet(`https://api.open-meteo.com/v1/forecast?${q}`);
    const w = j.hourly; if (!w) return null;
    // The hours are in the place's own time (timezone=auto), not the phone's (Fable bug hunt 2026-12-10: a phone set
    // to Montreal read Whistler's snow three hours off).
    const now = Date.now(), off = (j.utc_offset_seconds || 0) * 1000;
    let i = w.time.findIndex((x) => Date.parse(x + ":00Z") - off > now) - 1; if (i < 0) i = 0;
    const t24 = w.temperature_2m.slice(i, i + 24).filter((x) => x != null);
    return { snow: w.snow_depth[i] || 0, fall: w.snowfall.slice(i, i + 24).reduce((a, b) => a + (b || 0), 0), low: t24.length ? Math.min(...t24) : null, high: t24.length ? Math.max(...t24) : null, sunset: j.daily && j.daily.sunset && j.daily.sunset[0] };
  }

  // ---------- snow on the road to the start ----------
  // alex 2027-01-01 (recording, Ancient Cedars Trail: "Can we reach there now? With the snow on the fsr?"): the card
  // said "About 64 cm of snow at the top" and offered "Drive to the start", with nothing about the start itself, 849 m
  // up a forest road. Facts only: the snow the weather models estimate at the start and, where the weekly forest roads
  // file has an unpaved road at the start, at that road's low end, with when it was read, and that the app doesn't
  // know whether the road is plowed. Never whether to drive it.
  const UNPAVED = /^(unpaved|gravel|fine_gravel|compacted|dirt|ground|earth|mud|sand|grass|pebblestone|rock)$/;
  const forestRoad = (t) => /^(track|service|unclassified|tertiary|residential)$/.test(t.highway || "") && t.motor_vehicle !== "no" && !/^(private|no)$/.test(t.access || "")
    && (/forest service road|\bfsr\b|\bforestry road\b/i.test(t.name || "") || UNPAVED.test(t.surface || "") || t.highway === "track");
  // How far p is from the piece a-b, in km (flat, fine over a few hundred metres).
  const segKm = (p, a, b) => {
    const kx = 111.32 * Math.cos((p[0] * Math.PI) / 180), ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * 110.57, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * 110.57;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  };
  const pairs = (g) => { const out = []; for (let i = 0; i + 1 < g.length; i += 2) out.push([g[i], g[i + 1]]); return out; };
  // Heights of a few points: the height service, else the terrain tiles (as Where to hike today).
  async function heightsAt(pts) {
    try {
      const j = await getJ(`https://api.open-meteo.com/v1/elevation?latitude=${pts.map((p) => p[0].toFixed(4)).join(",")}&longitude=${pts.map((p) => p[1].toFixed(4)).join(",")}`);
      if (j && j.elevation && j.elevation.length === pts.length) return j.elevation;
    } catch {}
    return demHeights(pts).catch(() => []);
  }
  // The unpaved road at the start (within 60 m), from the zone's forest roads file: its name and its points.
  async function roadAt(ll, h) {
    const z = zoneAt(ll[0], ll[1]);
    if (!z || z.chunk) return null;
    const f = await Promise.resolve(nightly(`roads-${z.id}.json`)).catch(() => null);
    if (!f && !navigator.onLine) throw new Error("no signal");   // asked again later (askRoad)
    if (!f || !f.osm) return null;
    let best = null, bd = 0.06;   // the start is on the road: not a road that only passes near
    // Never the hike's own trail (an old road mapped as a track is in both files), by its id or its name.
    const own = new Set(h.ways.map((w) => String(w.id))), mine = nameKey(h.name);
    const ways = Object.entries(f.osm).filter(([id, w]) => w && w.tags && w.g && forestRoad(w.tags) && !own.has(String(id).replace(/^\D+/, "")) && !(mine && nameKey(w.tags.name) === mine)).map(([, w]) => ({ t: w.tags, g: pairs(w.g) }));
    for (const w of ways) {
      if (!w.g.some((p) => Math.abs(p[0] - ll[0]) < 0.02 && Math.abs(p[1] - ll[1]) < 0.03)) continue;
      for (let i = 0; i + 1 < w.g.length; i++) { const d = segKm(ll, w.g[i], w.g[i + 1]); if (d < bd) { bd = d; best = w; } }
    }
    if (!best) return null;
    // The whole road by its name (it is stored in pieces), within 12 km of the start.
    const name = best.t.name || "", all = name ? ways.filter((w) => w.t.name === name).flatMap((w) => w.g).filter((p) => kmTo(p, ll) <= 12) : best.g;
    return { name, pts: sample(all, Math.min(16, all.length)) };
  }
  async function roadSnow(h, ht) {
    const start0 = ht.start || ht.loAt || h.ways[0].g[0], st = startPlace(h, start0), at = st ? st.ll : start0;
    const road = await roadAt(at, h);
    const pts = [at, ...(road ? road.pts : [])], el = await heightsAt(pts);
    const startM = el[0] != null ? el[0] : kmTo(at, ht.loAt || start0) <= 0.3 ? ht.lo : null;
    if (startM == null) { if (!el.length) throw new Error("no heights"); return null; }   // no heights at all: asked again later
    let low = null;
    if (road) road.pts.forEach((p, k) => { const m = el[k + 1]; if (m != null && (!low || m < low.m)) low = { m, at: p }; });
    if (low && low.m > startM - 50) low = null;   // a road that doesn't go much lower: the start's own estimate says it
    const where = [{ m: startM, at }, ...(low ? [low] : [])];
    const q = new URLSearchParams({ latitude: where.map((x) => x.at[0].toFixed(3)).join(","), longitude: where.map((x) => x.at[1].toFixed(3)).join(","), elevation: where.map((x) => Math.round(x.m)).join(","),
      hourly: "snow_depth", forecast_days: "1", timezone: "auto" });
    let wxs = await wxGet(`https://api.open-meteo.com/v1/forecast?${q}`);   // the middle of three models (wxcheck.js)
    if (!Array.isArray(wxs)) wxs = [wxs];
    const cm = (j) => { const w = j && j.hourly; if (!w || !w.snow_depth) return null;
      const off = (j.utc_offset_seconds || 0) * 1000; let i = w.time.findIndex((x) => Date.parse(x + ":00Z") - off > Date.now());
      i = i < 0 ? w.time.length - 1 : Math.max(0, i - 1);   // after the day's last hour: that hour, not midnight this morning
      return w.snow_depth[i] == null ? null : Math.round(w.snow_depth[i] * 100); };
    const sCm = cm(wxs[0]);
    if (sCm == null) return null;
    return { at: Date.now(), start: { m: startM, cm: sCm }, road: road ? { name: road.name, low: low && cm(wxs[1]) != null ? { m: low.m, cm: cm(wxs[1]) } : null } : null };
  }
  // Asked once the top is known to have snow (the start is lower: with none up top there is none to tell of).
  function askRoad(h) {
    const i = h.info, t = i && i.top, ht = i && i.ht;
    if (!t || t === "loading" || !ht || ht === "loading" || !(t.snow >= 0.01)) return;
    // A read that failed (no signal) is asked again after 20 s, as the heights are.
    if (i.road !== undefined && !(i.road === null && i.roadFail && Date.now() - i.roadFail > 20000)) return;
    i.road = "loading"; i.roadFail = 0;
    roadSnow(h, ht).catch(() => { i.roadFail = Date.now(); return null; }).then((r) => { i.road = r; if (cur && cur.id === h.id) renderHike(h); });
  }
  const clockAt = (ms) => new Date(ms).toLocaleTimeString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { hour: "numeric", minute: "2-digit" });
  function roadHtml(r) {
    if (!r || r === "loading" || !r.start) return "";
    const lowCm = r.road && r.road.low ? r.road.low.cm : null;
    if (!(r.start.cm >= 1 || lowCm >= 1)) return "";
    const bits = [];
    if (r.road) bits.push(r.road.name ? `<span>Road at the start:</span> <span>${esc(r.road.name)}</span>.` : `<span>The road at the start is unpaved.</span>`);
    if (r.road && r.road.low) bits.push(`<span>${lowCm >= 1 ? `About ${lowCm} cm estimated at its low end (${fmtM(r.road.low.m)}).` : `Little or none estimated at its low end (${fmtM(r.road.low.m)}).`}</span>`);
    bits.push(`<span>The app doesn't know whether the road or the parking is plowed.</span>`);
    bits.push(`<span>Read at ${esc(clockAt(r.at))} from the middle of three weather models; not a road report.</span>`);
    return `<div class="hk-warn" data-road-snow>${svg(IC.car, 14)} <b>${r.start.cm >= 1 ? `About ${r.start.cm} cm of snow estimated at the start (${fmtM(r.start.m)})` : "Little or no snow estimated at the start"}</b><small>${bits.join(" ")}</small></div>`;
  }

  // ---------- parks and passes ----------
  // The park a hike is in (OpenStreetMap's park outlines, asked at the hike's middle) and the pass or permit that park
  // asks for. The pass rules are kept short and point to the park's own page: they change every year.
  async function parksAt(ll) {
    const q = `[out:json][timeout:20];is_in(${ll[0].toFixed(5)},${ll[1].toFixed(5)})->.a;(area.a["boundary"~"^(national_park|protected_area)$"];area.a["leisure"="nature_reserve"];area.a["leisure"="park"]["operator"];);out tags;`;
    const j = await ask(q);
    return (j.elements || []).map((e) => e.tags || {}).filter((t) => t.name);
  }
  // The parks saved with the trails (Hiking review upgrade 5, 2026-12-01): those of the hike's trail nearest its middle,
  // when the weekly job saved them; else null and the card asks live. "In no park" is never taken from the saved data:
  // its first run missed parks a whole zone lies in (Banff, 2026-12-02), and a card saying no pass is needed there would
  // be wrong. So an empty answer asks live too.
  function savedParks(h) {
    let best = null, bd = Infinity;
    for (const w of h.ways) {
      if (!Array.isArray(w.pk) || !w.g || !w.g.length) continue;
      const m = w.g[Math.floor(w.g.length / 2)], d = kmTo(m, h.c);
      if (d < bd) { bd = d; best = w; }
    }
    return best && best.pk.length ? best.pk : null;
  }
  // A point on the hike for the live park lookup: the middle of its trail nearest the middle of its box (the box's own
  // middle can be off the trail, in no park at all: Fable bug hunt 2026-12-10).
  function onTrail(h) {
    let best = h.c, bd = Infinity;
    for (const w of h.ways) { if (!w.g || !w.g.length) continue; const m = w.g[Math.floor(w.g.length / 2)], d = kmTo(m, h.c); if (d < bd) { bd = d; best = m; } }
    return best;
  }
  // The parks saved with the loaded trail nearest a point (within 1 km), or null: for a hike trip's camp or middle.
  function parksBy(ll) {
    // Flat distances in degrees (a trip's park is looked up once, but over every trail loaded): 1 km is 0.009° of
    // latitude, and a degree of longitude is shorter by the cosine of the latitude.
    const kx = Math.cos(ll[0] * Math.PI / 180);
    let best = null, bd = 0.009 * 0.009;
    for (const w of ways.values()) {
      if (!Array.isArray(w.pk) || !w.g || !w.g.length || Math.abs(w.g[0][0] - ll[0]) > 0.3 || Math.abs(w.g[0][1] - ll[1]) > 0.45) continue;
      for (const q of w.g) { const dy = q[0] - ll[0], dx = (q[1] - ll[1]) * kx, d = dy * dy + dx * dx; if (d < bd) { bd = d; best = w; } }
    }
    // The nearest trail's own answer: one saved in no park asks live, as a hike's card does (savedParks).
    return best && best.pk.length ? best.pk : null;
  }
  // A trip's parks, for its notices: those at its camp or middle and those of its hikes' trails (by name, within about
  // 30 km), so a trip camped in one park with a hike in the next lists both parks' notices. null when none is saved.
  function tripParks(c, names) {
    const m = new Map(), mine = new Set((names || []).map(nameKey).filter(Boolean));
    (parksBy(c) || []).forEach((p) => m.set(p.name, p));
    if (mine.size) for (const w of ways.values()) {
      if (!Array.isArray(w.pk) || !w.pk.length || !w.g || !w.g.length || !w.t.name || Math.abs(w.g[0][0] - c[0]) > 0.3 || Math.abs(w.g[0][1] - c[1]) > 0.45 || !mine.has(nameKey(w.t.name))) continue;
      w.pk.forEach((p) => m.set(p.name, p));
    }
    return m.size ? [...m.values()] : null;
  }
  // Every park saved with any of the hike's trails (for matching the parks' notices), or null when none is saved.
  function hikeParks(h) {
    const m = new Map();
    h.ways.forEach((w) => (Array.isArray(w.pk) ? w.pk : []).forEach((p) => m.set(p.name, p)));
    return m.size ? [...m.values()] : null;
  }
  const PASSES = {
    pc: { name: "Parks Canada pass", what: "A daily admission per person or family, or a yearly Discovery Pass.", url: "https://parks.canada.ca/voyage-travel/admission" },
    bcday: { name: "BC Parks day-use pass", what: "Free, but booked online for some busy parks in summer (Joffre Lakes, Garibaldi, Golden Ears and a few others), from 7 am the day before.", url: "https://bcparks.ca/reservations/day-use-passes/" },
    bc: { name: "BC Parks", what: "No pass for most BC parks. A few busy ones need a free day-use pass in summer: check the park's page.", url: "https://bcparks.ca/reservations/day-use-passes/" },
    kan: { name: "Kananaskis Conservation Pass", what: "Needed for every vehicle parked in Kananaskis Country and the Bow Valley parks: daily or yearly.", url: "https://www.alberta.ca/kananaskis-conservation-pass" },
    sepaq: { name: "Sépaq access fee", what: "Quebec's parcs nationaux charge a daily access fee per person (free for children).", url: "https://www.sepaq.com/en/national-parks/access-fees" },
    on: { name: "Ontario Parks permit", what: "A daily vehicle permit for day use, bought online or at the gate.", url: "https://www.ontarioparks.ca/dayuse" },
    other: { name: "Park rules", what: "Check the park's own page for fees, permits and dogs.", url: "" },
  };
  const BC_DAY = /\b(joffre|garibaldi|golden ears|mount seymour|cypress)\b/i;
  // Fable bug hunt 2026-12-10: Ha Ling, Grassi Lakes and the Kananaskis hikes said "BC Parks: no pass for most BC
  // parks" (the BC rule took every "Provincial Park" west of -114, and Canmore is at -115.4), so no card named the
  // Kananaskis Conservation Pass. The rules now know which side of the BC and Alberta border the hike is on (the same
  // estimate of the border as moto.js), a Parks Canada park in Quebec named in French (Forillon, La Mauricie) no longer
  // gets Sépaq's fee, and a park south of the border gets no Canadian pass.
  const inAlberta = (ll) => ll[0] > 49 && ll[0] < 60 && ll[1] <= -110 && ll[1] > -120 && (ll[0] >= 53.8 || ll[1] > -114.07 - (ll[0] - 49) * 0.7);
  const inBC = (ll) => ll[0] > 48.2 && ll[0] < 60 && ll[1] < -114 && ll[1] > -139.1 && !inAlberta(ll) && !(ll[0] < 49 && ll[1] > -123.1);
  const inUS = (ll) => (ll[0] < 49 && ll[1] < -95.2 && !(ll[0] > 48.2 && ll[1] < -123.1)) || (ll[1] < -141 && ll[0] > 54);
  const inKan = (ll) => ll[0] > 50.4 && ll[0] < 51.3 && ll[1] > -115.7 && ll[1] < -114.5;
  const PC_QC = /\b(forillon|mauricie|mingan|kouchibouguac)\b/i;   // Parks Canada's, named "Parc national …" on the map
  function passFor(parks, ll) {
    if (inUS(ll)) return parks.length ? { park: parks[0].name, p: PASSES.other } : null;
    for (const t of parks) {
      const n = t.name, op = String(t.operator || "");
      if (/parks canada|parcs canada/i.test(op) || PC_QC.test(n) || /national park|parc national du canada|national park reserve/i.test(n) && !/^parc national (?!du canada)/i.test(n)) return { park: n, p: PASSES.pc };
      if (/s[ée]paq/i.test(op) || /^parc national (?!du canada)/i.test(n)) return { park: n, p: PASSES.sepaq };
      // BC's parks on the far side of the divide from Kananaskis are inside the same box on the map.
      const bcSide = /bc parks/i.test(op) || /\b(elk lakes|height of the rockies|mount assiniboine)\b/i.test(n);
      if (inKan(ll) && !bcSide && (/alberta parks|kananaskis/i.test(op + " " + n) || /provincial park|wildland|provincial recreation area/i.test(n))) return { park: n, p: PASSES.kan };
      if (bcSide || (/provincial park|ecological reserve|protected area/i.test(n) && inBC(ll))) return { park: n, p: BC_DAY.test(n) ? PASSES.bcday : PASSES.bc };
      if (/ontario parks/i.test(op) || (/provincial park/i.test(n) && ll[1] > -95.2 && ll[1] < -74.3 && ll[0] > 41.6)) return { park: n, p: PASSES.on };
    }
    if (inKan(ll) && parks.length) return { park: parks[0].name, p: PASSES.kan };
    return parks.length ? { park: parks[0].name, p: PASSES.other } : null;
  }

  // ---------- closures, warnings and wildfires near a hike ----------
  const nightly = (f) => (window.tfToday && window.tfToday.nightly ? window.tfToday.nightly(f) : getJ(`data/${f}`));
  let closeP = null, firesP = null;
  // BC Parks advisories that matter on a trail (not camping, permits, dogs or surveys).
  const BC_TYPES = /^(wildlife|park access|public safety|trail closure|wildfire|wildfire damage|trail conditions|hazard conditions|bridge outage|winter conditions|access restricted|hazard trees|flood|flood damage|landslide|area closure|rockfall hazard|trail construction|trail maintenance|private land|park closure|road closure|road inaccessible|road conditions|road hazards|trail access|icy conditions|windstorm damage|weather|freshet|hazard facility)/i;
  // Fable bug hunt 2026-12-25: BC Parks files its notices under some 45 types and the list above knew 19, so "Fish Ladder
  // Trail closed" (Windstorm damage), "Temporary trail closures and repairs, December 21 to January 15" at Shannon Falls
  // (Park maintenance), a park closed until further notice (Park closure) and washed-out access roads never reached a
  // hike card. Construction and maintenance notices count only when their title is about a trail, a closure or access.
  const BC_WORKS = /^(construction|park maintenance)/i, BC_WORKS_T = /\btrails?\b|clos|\baccess/i;
  // BC Parks' own "closed" mark is never set in its list, and only the types named "… closure" counted as one: "Rampart
  // Ponds Campground and the trail beyond Zig Zag Creek are closed" (Trail conditions) showed grey, and Today kept the
  // hike out of "Check first". A title that says a trail, park, area, road or bridge is closed is a closure; one that
  // says a closure is only possible is not.
  const BC_SHUT = /\bclos(ed|ures?)\b|\binaccessible\b/i, BC_SHUT_WHAT = /\btrails?\b|\bpark\b|\barea\b|\broute\b|\bbridge|\broad\b|\baccess\b|conservancy|\bcanyon|\blake\b|\bfalls\b/i;
  // Not a closure today: one that is only possible, one lifted, gates shut with the way in on foot left, and one whose
  // title gives its dates when today is outside them ("bridge closure October 5 to 15", "closed March 1 - August 31
  // annually", "Park closure from January 15 to March 15"): BC Parks' list gives no end date of its own. Those still
  // show, in grey. "may" the verb only: "closed until May 15" is a closure.
  const BC_MAYBE = /possible|potential|short notice|sewage|reassess|\bnow open\b|\bre-?open|\blifted\b|walk-in access/i, BC_MAY = /\bmay (be|close|occur|take)\b/;
  const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" "), MON_RE = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
  const BC_RANGE = new RegExp(`\\b${MON_RE} (\\d{1,2})(?:st|nd|rd|th)?(?:,? \\d{4})?\\s*(?:to|until|through|-|–)\\s*(?:${MON_RE} )?(\\d{1,2})\\b`, "i");
  // Is today inside the dates a title gives? null when it gives none we can read.
  function inDates(t, now = new Date()) {
    const m = BC_RANGE.exec(t); if (!m) return null;
    const a = MONTHS.indexOf(m[1].toLowerCase()) * 100 + +m[2], b = MONTHS.indexOf((m[3] || m[1]).toLowerCase()) * 100 + +m[4], d = now.getMonth() * 100 + now.getDate();
    return a <= b ? d >= a && d <= b : d >= a || d <= b;
  }
  const bcShut = (a) => {
    const t = a.title || "", type = a.type || "";
    // As before this hunt: BC Parks' own mark, and its "Trail closure" and "Area closure" kinds.
    if (a.closed || /^(trail|area) closure/i.test(type)) return true;
    if (!(/closure/i.test(type) || (BC_SHUT.test(t) && BC_SHUT_WHAT.test(t))) || BC_MAYBE.test(t) || BC_MAY.test(t)) return false;
    return inDates(t) !== false;
  };
  // "Dec 10, 2026" from a date the lists give (2026-12-10, or a full time): every notice says when it was posted, or
  // when its list was last read when the source gives no date (alex 2026-12-12: every condition shows how old it is).
  const dayFmt = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" });
  const dayOf = (iso) => { const at = iso ? Date.parse(String(iso).length <= 10 ? iso + "T12:00:00" : iso) : NaN; return isFinite(at) ? dayFmt.format(at) : ""; };
  const BC_SKIP = /permit|leash|dogs?\b|commercial|\bbats?\b|survey|monitoring|volunteer|campground|campsite|reservation|drone/i;
  // A park's name as its key: "Garibaldi Provincial Park" (the map) and "Garibaldi Park" (BC Parks) are one park.
  // Kept once worked out: every notice's parks are compared with the hike's each time a card or a trip asks.
  const parkKeys = new Map();
  const parkKey = (n) => { let k = parkKeys.get(n); if (k === undefined) { k = nameKey(n).replace("archipel de mingan", "mingan archipelago").replace(/\b(national historic site|haida heritage site|provincial|national|urban|park|parc|reserve|and|of canada|du canada|protected area|recreation area|wildland|de|du|des|la|le|les|l|d|the|of)\b/g, " ").replace(/\s+/g, " ").trim(); parkKeys.set(n, k); } return k; };
  const BC_TRAIL = /\btrails?\b|\bbridge|\broute\b/i;
  // What a closure's title covers (2026-12-25). ALL: the whole park ("Park closed due to wildfire", "Thorson Creek
  // Conservancy is closed to the public"), not its road, gate or a trail in it. PART: only a stretch of the trail it names.
  // ONLY_FOR: closed to dogs, bikes or vehicles, not to people on foot.
  const ALL_SHUT = /^(the )?((?!(?:road|access|trails?|camp\w*|gates?|lot|area|beach|to|of|in|at|for|and)\b)\w+ )*(park|conservancy|reserve)( (is|remains|temporarily|currently))* closed\b|^(full |temporary )?park closure\b/;
  const PART_SHUT = /partial|partly|\bsections?\b|\bportions?\b|\bbridge\b|\bbeyond\b|\bbetween\b|\bfrom .+ to\b|re-?route|campground|parking|\broad\b/i;
  const WITH_IT = /\b(trail|route|path)\s*(,|and|&)\s*(the )?(bridge|road|parking( lot| area)?|campground)\b/i;   // "Dog Lake Trail and Bridge": the trail too
  const SHUT_TO = /\bclos(?:ed|ures?) (?:to|for) ([^.;]*)/i, NOT_FEET = /\b(animals?|pets?|dogs?|vehicles?|motor\w*|bik\w+|bicycl\w*|cycl\w*|camping|campers|horses?|fishing|boats?|sewage)\b/i, ON_FEET = /\b(public|pedestrians?|hik\w+|visitors?|foot|walk\w*)\b/i;
  const onlyFor = (t) => { const m = SHUT_TO.exec(t); return !!m && NOT_FEET.test(m[1]) && !ON_FEET.test(m[1]); };
  const partShut = (t) => PART_SHUT.test(t.replace(WITH_IT, "$1"));
  // Is this trail named in the title, whole? "Lake Trail" isn't in "Moon Lake Trail closed" (the word before belongs to
  // the name), nor "Singing Creek" in "Singing Creek campground closed".
  const plain = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’]/g, "");
  const NOT_NAME = /^(trail|trails|closure|closures|closed|area|unit|and|the|on|of|to|at|along|partial|temporary|seasonal|full)$/i;
  function inTitle(name, title) {
    const w = plain(name).split(/[^A-Za-z0-9]+/).filter(Boolean);
    if (w.join(" ").length < 6) return false;
    const re = new RegExp(`(^|[^A-Za-z0-9])${w.join("[^A-Za-z0-9]+")}s?(?![A-Za-z0-9])(?!\\s+(campgrounds?|campsites?|road|parking|beach|picnic|day.use))`, "gi"), t = plain(title);
    for (let m; (m = re.exec(t)); ) {
      const before = /([A-Za-z0-9]+)\s$/.exec(t.slice(0, m.index + m[1].length));
      if (!before || !/^[A-Z0-9]/.test(before[1]) || NOT_NAME.test(before[1])) return true;
    }
    return false;
  }
  // "Trail closure: Wallace Brook" is about the Wallace Brook Trail: in a trail closure's title "Trail" may be left out.
  const names1 = (name, t) => { const short = plain(name).replace(/\s+trail$/i, ""); return inTitle(name, t) || (/\btrail clos/i.test(t) && /\s/.test(short) && short.length >= 8 && inTitle(short, t)); };
  const YEAR_MS = 365 * 864e5;
  // parks: the parks the hike is in when known (saved with the trails, or the live lookup), else null. Fable bug hunt
  // 2026-12-10: notices were matched by distance to a park's middle point only, so Garibaldi Lake (27 km from the
  // middle of Garibaldi Park) said "No closures reported" under BC Parks' notices, Lake Louise listed Yoho's closures
  // and none of Banff's, and Canmore hikes outside Banff listed Banff's. With the parks known, a notice is matched by
  // its park's name; the distance is kept for when they are not. Parks Canada keeps old bulletins on its list (Cape
  // Breton Highlands "closed until further notice" from 2022): each carries its date, and one over a year old is not
  // shown as a closure.
  async function warningsNear(h, parks, use) {   // use: the closures data to read instead (the phone test's)
    if (!closeP) closeP = nightly("closures.json").catch(() => { closeP = null; return null; });
    if (!firesP) firesP = Promise.all(["fires.json", "fires-ca.json"].map((f) => nightly(f).catch(() => null))).then((fs) => fs.flatMap((f) => ((f && f.fires) || []).map((x) => ({ ...x, at: f.builtAt }))));
    const [d, fires] = use ? [use, []] : await Promise.all([closeP, firesP]), c = h.c, out = [];
    const mine = new Set(h.ways.map((w) => nameKey(w.t.name)).concat(nameKey(h.name)).filter(Boolean));
    // An empty list is an answer too (the live lookup found the hike in no park): no park-wide notice is its own.
    const keys = parks ? new Set(parks.map((p) => parkKey(p.name)).filter(Boolean)) : null;
    // A national park the map names in words Parks Canada's list doesn't use: its bulletins by distance, as before.
    const pcKnown = !!keys && (d && d.pc || []).some((b) => keys.has(parkKey(b.park)));
    const pcFar = !!keys && !pcKnown && parks.some((p) => /national|parks canada|parcs canada/i.test(`${p.name} ${p.operator || ""}`));
    const inPark = (n) => !!keys && keys.has(parkKey(n));
    const trails = [...new Set([h.name, ...h.ways.map((w) => w.t.name)].filter(Boolean))];
    // What a closure means for this hike: own = it leads the card (it names one of its trails, or its park is closed
    // whole); all = the hike itself is closed, end to end, so no Start hike. A long route with only a part of its trails
    // in the closed park keeps Start hike.
    const inAll = (n) => h.ways.every((w) => !Array.isArray(w.pk) || w.pk.some((p) => parkKey(p.name) === parkKey(n)));
    const fit = (t, bad, park) => {
      const first = trails.some((n) => names1(n, t));
      if (!bad || onlyFor(t)) return { first };
      const whole = inPark(park) && ALL_SHUT.test(nameKey(t)) && !/partial/i.test(t);
      return { first, own: first || whole, all: (whole && inAll(park)) || (names1(h.name, t) && !partShut(t)) };
    };
    if (d) {
      (d.ab || []).forEach((a) => {
        if (!a.c || kmTo(a.c, c) > 15) return;
        (a.trails || []).filter((r) => mine.has(nameKey(r.n)) && !/^open$/i.test(r.st || "")).forEach((r) => out.push({ own: true, bad: /closed/i.test(r.st), all: /^closed/i.test(r.st) && nameKey(r.n) === nameKey(h.name), text: `${r.n}: ${r.st}`, sub: r.warn ? r.warn.split("\n")[0].slice(0, 160) : "", url: r.url || a.url, src: "Alberta Parks", when: a.updated ? `updated ${a.updated}` : "" }));
        (a.closures || []).slice(0, 4).forEach((x) => out.push({ bad: true, text: x, url: a.url, src: `Alberta Parks, ${a.name}`, when: a.updated ? `updated ${a.updated}` : "" }));
        if (a.note) out.push({ text: `${a.name} trail report`, sub: a.note.slice(0, 220) + (a.note.length > 220 ? "…" : ""), url: a.url, src: a.updated ? `Updated ${a.updated}` : "Alberta Parks" });
      });
      (d.bc || []).forEach((a) => {
        const ps = a.parks || [];
        const p = keys ? ps.find((x) => inPark(x.name)) || (a.c && kmTo(a.c, c) <= 5 ? ps[0] : null) : ps.find((x) => x.c && kmTo(x.c, c) <= 10);
        // A camping notice is left out unless it is about a trail too ("… Campground and the trail beyond … are closed").
        const t = a.title || "", skip = BC_SKIP.test(t) && !(BC_TRAIL.test(t) && /clos/i.test(t));
        if (!p || skip || !(BC_TYPES.test(a.type || "") || (BC_WORKS.test(a.type || "") && BC_WORKS_T.test(t)))) return;
        const day = dayOf(a.date), bad = bcShut(a);
        out.push({ bad, ...fit(t, bad, p.name), text: t, sub: p.name, url: p.url, src: day ? `BC Parks, posted ${day}` : "BC Parks", when: !day && dayOf(d.bcAt) ? `list read ${dayOf(d.bcAt)}` : "" });
      });
      (d.pc || []).forEach((b) => {
        if (!(keys && !pcFar ? inPark(b.park) : b.c && kmTo(b.c, c) <= 35) || !/closure|closed|warning|restriction|bear|wildlife/i.test(b.title)) return;
        const at = b.date ? Date.parse(b.date + "T12:00:00") : NaN, old = isFinite(at) && Date.now() - at > YEAR_MS;
        const day = dayOf(b.date), bad = !old && /closure|closed/i.test(b.title);
        out.push({ bad, old, ...fit(b.title, bad, b.park), text: b.title, sub: b.park, url: b.url, src: day ? `Parks Canada, posted ${day}` : "Parks Canada", when: !day && dayOf(d.pcAt) ? `list read ${dayOf(d.pcAt)}` : "" });
      });
      const onDay = dayOf(d.onAt);
      (d.on || []).forEach((a) => {
        if (!inPark(a.park) && !(a.c && kmTo(a.c, c) <= 15)) return;
        // An alert's "closed" can come from another of its lines: only its title says what is closed.
        const shut = a.closed && /clos/i.test(a.title) && !/\bnow open\b|\bre-?opened\b/i.test(a.title);
        out.push({ bad: a.closed, ...fit(a.title, shut, a.park), text: a.title, sub: a.park, url: a.url, src: "Ontario Parks", when: onDay ? `list read ${onDay}` : "" });
      });
    }
    (fires || []).forEach((f) => {
      if (f.lat == null || /^out$/i.test(f.st || "")) return;
      const k = kmTo([f.lat, f.lon], c);
      if (k <= 25) out.push({ bad: /out of control/i.test(f.st || "") && k <= 10, text: `Wildfire ${Math.round(k)} km away${f.name ? `: ${f.name}` : ""}`, sub: [f.st, f.ha ? `${f.ha} ha` : ""].filter(Boolean).join(" · "), src: "Wildfire report", when: dayOf(f.at) ? `list read ${dayOf(f.at)}` : "" });
    });
    const seen = new Set();
    const res = out.filter((w) => { const k = w.text.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
      // Notices naming this hike's own trails first, then closures, and Parks Canada's year-old ones last.
      .sort((a, b) => (b.own && b.bad ? 1 : 0) - (a.own && a.bad ? 1 : 0) || (a.old ? 1 : 0) - (b.old ? 1 : 0) || (b.first ? 1 : 0) - (a.first ? 1 : 0) || (b.bad ? 1 : 0) - (a.bad ? 1 : 0)).slice(0, 8);
    // Is there a list of notices the app reads for this park? Parks Canada's (the parks listed in the file), BC Parks',
    // Ontario Parks', and Alberta Parks' reports near the hike.
    res.read = !keys || parks.some((p) => { const n = `${p.name} ${p.operator || ""}`;
      return /ontario parks/i.test(n) || (/provincial park/i.test(n) && passFor([p], c).p === PASSES.on) || (inBC(c) && /bc parks|provincial|conservancy|marine park|heritage park|protected area/i.test(n))
        || (passFor([p], c) || {}).p === PASSES.pc && (!d || !d.pcParks || d.pcParks.some((x) => parkKey(x) === parkKey(p.name))); }) || !!(d && d.ab || []).some((a) => a.c && kmTo(a.c, c) <= 15);
    res.far = !keys;   // matched by distance only: the park isn't known
    // When the lists were last read, for the card's "none reported" line: the oldest of them (a source that failed
    // keeps its last list and its own time).
    res.at = dayOf([d && d.bcAt, d && d.abAt, d && d.pcAt, d && d.onAt, ...new Set((fires || []).map((f) => f.at))].filter(Boolean).sort()[0] || (d && d.builtAt));
    return res;
  }

  // ---------- what the trail's operator says (data/trail-info.json "hikes") ----------
  // alex 2026-11-03: anything found about a trail beyond OpenStreetMap goes on the trail (the Sea to Sky Gondola's
  // trails: difficulty, length, time, what it's like). An entry fits a hike with one of its names within r metres.
  // A closed season in a trail's own facts (data/trail-info.json "closed": from and to as month-day, the source's words
  // for it, who lists it, and "part" when it covers only a stretch): during it, the closure leads the card and Start
  // hike is left out (alex 2026-12-01: a closure leads its card, with no invite to do the activity). Feature review
  // 2026-12-01: Rainbow Lake's text said closed November to May while the card said "No closures reported".
  function seasonClosed(e, now = new Date()) {
    const c = e && e.closed;
    if (!c || !c.from || !c.to) return null;
    const md = String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
    const inside = c.from <= c.to ? md >= c.from && md <= c.to : md >= c.from || md <= c.to;
    return inside ? { by: c.by || (e.src && e.src.name) || "The trail's manager", what: c.what || "this trail", say: c.say || "at this time of year", part: !!c.part, src: e.src } : null;
  }
  function operatorFacts(h) {
    const j = tInfo && tInfo.then ? null : tInfo;
    if (!j || !j.hikes) return [];
    const names = new Set([h.name, ...h.ways.map((w) => w.t.name)].filter(Boolean).map(fold));
    const mid = h.c || [(h.bb[0] + h.bb[2]) / 2, (h.bb[1] + h.bb[3]) / 2];
    // The card shows the first one, so an entry for the hike's own name goes before one for a trail it only shares
    // ways with (a Panorama Ridge hike starts on the Garibaldi Lake Trail).
    const own = fold(h.name), mine = (e) => (e.n.some((n) => fold(n) === own) ? 0 : 1);
    return j.hikes.filter((e) => { const sr = j.src[e.s] || {}; return e.n.some((n) => names.has(fold(n))) && kmTo(e.c || sr.c, mid) * 1000 <= (e.r || sr.r || 3000); })
      .sort((a, b) => mine(a) - mine(b))
      .map((e) => ({ ...e, src: j.src[e.s] }));
  }
  // ---------- photos of the hike (alex 2026-11-04: "find pictures of each hike and add them to their info. if you
  // dont find any picture dont add any") ----------
  // Open licences only, credited, linked from where they live (nothing copied to the site). In order: files hand-picked
  // for the hike in data/trail-info.json "hikePhotos", the map's wikimedia_commons / image / wikidata tags on the trail
  // or its hiking route, then a live Wikimedia Commons search by the hike's name: a picture counts only when its title
  // or caption has every telling word of the name ("Garibaldi Lake" for the Garibaldi Lake Trail) and it was taken
  // on the trail (300 m). Words like "trail", "lake" or "creek" alone never match. No photo: the card shows nothing.
  // A photo found by name alone (search or a guessed "Category:<name>") must carry its own place, on the
  // trail: alex 2026-12-06 saw the Gargamel MTB trail's Hiking card show 11 photos of the cartoon Gargamel, filed under
  // Commons' "Category:Gargamel" with no place on them. Only files tagged on the map or hand-picked skip the place check.
  // (One of them stays on purpose, hand-picked in trail-info.json: alex 2026-12-06, "Yes you can leave one it is funny".)
  const PH_DROP = new Set(["the", "and", "of", "to", "via", "a", "trail", "trails", "trailhead", "route", "path", "track", "hike", "hiking", "walk", "loop", "connector",
    "access", "spur", "upper", "lower", "old", "new", "north", "south", "east", "west", "le", "la", "les", "de", "du", "des", "sentier", "piste", "chemin", "boucle", "mt", "st"]);
  const PH_WEAK = new Set(["lake", "lakes", "creek", "river", "falls", "fall", "mountain", "mount", "peak", "ridge", "park", "canyon", "valley", "meadow", "meadows", "forest",
    "beach", "point", "view", "lookout", "viewpoint", "bluff", "bluffs", "hill", "hills", "summit", "pass", "bypass", "road", "service", "rail", "community", "nature",
    "regional", "provincial", "national", "island", "bay", "cove", "glacier", "basin", "lac", "mont", "chute", "chutes", "riviere", "parc", "garden", "pond", "marsh", "woods"]);
  const PH_NOT = /\b(map|maps|diagram|chart|graph|logo|plan|sign|signage|poster|drawing|sketch|stamp|coat of arms|flag)\b/;   // photos only
  const phFold = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const phStem = (w) => w.length > 4 ? w.replace(/s$/, "") : w;
  function phCore(name) {
    const words = phFold(name).split(" ").filter((w) => w && !PH_DROP.has(w));
    return words.some((w) => w.length >= 4 && !PH_WEAK.has(w) && !/^\d+$/.test(w)) ? words : null;
  }
  function metresToHike(h, at) {
    let best = Infinity;
    for (const w of h.ways) { const step = Math.max(1, Math.floor(w.g.length / 40)); for (let i = 0; i < w.g.length; i += step) best = Math.min(best, kmTo(w.g[i], at)); }
    return best * 1000;
  }
  // A photo found by name only counts when it carries its own place, on the trail: within PH_ON metres of it (alex
  // 2026-12-06: "all the other picture needs to be take in the trail"), never "no place, so maybe".
  const PH_ON = 300;
  const phNear = (h, p) => !!p.at && metresOnHike(h, p.at) <= PH_ON;
  // Metres from a point to the hike's lines, segment by segment (metresToHike samples about 40 points per way, too few
  // for a 300 m check on a long way).
  function metresOnHike(h, at) {
    const cx = 111320 * Math.cos((at[0] * Math.PI) / 180), cy = 110570;
    let best = Infinity;
    for (const w of h.ways) for (let i = 0; i < w.g.length; i++) {
      const ax = (w.g[i][1] - at[1]) * cx, ay = (w.g[i][0] - at[0]) * cy;
      const b = w.g[i + 1] || w.g[i], bx = (b[1] - at[1]) * cx - ax, by = (b[0] - at[0]) * cy - ay, l = bx * bx + by * by;
      const t = l ? Math.max(0, Math.min(1, -(ax * bx + ay * by) / l)) : 0;
      best = Math.min(best, Math.hypot(ax + t * bx, ay + t * by));
    }
    return best;
  }
  function handPhotos(h) {
    const j = tInfo && tInfo.then ? null : tInfo;
    if (!j || !j.hikePhotos) return {};
    // The hike itself first; then a named part of a longer hike (Deeks Lake Trail on the Howe Sound Crest Trail).
    const own = new Set([h.name, h.rel && h.rel.n].filter(Boolean).map(fold)), parts = new Set(h.ways.map((w) => w.t.name).filter(Boolean).map(fold));
    const near = (e) => metresToHike(h, e.c) <= (e.r || 5000);
    const hits = j.hikePhotos.filter((e) => e.n.some((n) => own.has(fold(n)) || parts.has(fold(n))) && near(e));
    const isOwn = (e) => e.n.some((n) => own.has(fold(n)));
    return { main: hits.filter(isOwn).flatMap((e) => e.f), part: hits.filter((e) => !isOwn(e)).flatMap((e) => e.f) };
  }
  async function wikidataImages(ids) {
    if (!ids.length) return [];
    const q = new URLSearchParams({ action: "wbgetentities", format: "json", origin: "*", props: "claims", ids: ids.slice(0, 10).join("|") });
    const r = await fetch(`https://www.wikidata.org/w/api.php?${q}`);
    const j = await r.json();
    return Object.values(j.entities || {}).flatMap((e) => ((e.claims && e.claims.P18) || []).map((c) => c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value))
      .filter(Boolean).map((f) => "File:" + f);
  }
  async function hikePhotos(h) {
    const P = window.tfPhotos;
    if (!P) return [];
    const tags = [...h.ways.map((w) => w.t), h.rel ? h.rel.t : {}];
    const hand = handPhotos(h), files = [...(hand.main || [])], cats = [], qids = [];
    for (const t of tags) {
      const wc = t.wikimedia_commons || "";
      if (/^File:/i.test(wc)) files.push(wc); else if (/^Category:/i.test(wc)) cats.push(wc);
      const img = /commons\.wikimedia\.org\/wiki\/(File:[^?#]+)/i.exec(t.image || "");
      if (img) files.push(decodeURIComponent(img[1]).replace(/_/g, " "));
      else if (/^File:/i.test(t.image || "")) files.push(t.image);
      if (/^Q\d+$/.test(t.wikidata || "")) qids.push(t.wikidata);
    }
    const wd = await wikidataImages([...new Set(qids)]).catch(() => []);
    files.push(...wd);
    const uniq = [...new Set(files.map((f) => f.replace(/_/g, " ")))].slice(0, 20);
    const jobs = [uniq.length ? P.commons({ titles: uniq.join("|") }).then((l) => {
      const key = (p) => decodeURIComponent((p.page || "").split("/wiki/")[1] || "").replace(/_/g, " ").toLowerCase();
      const want = uniq.map((f) => f.toLowerCase()), at = (p) => { const i = want.indexOf(key(p)); return i < 0 ? 99 : i; };
      return l.sort((a, b) => at(a) - at(b));
    }).catch(() => []) : Promise.resolve([])];
    cats.slice(0, 2).forEach((c) => jobs.push(P.commons({ generator: "categorymembers", gcmtitle: c, gcmtype: "file", gcmlimit: "12" }).catch(() => [])));
    // By name: the hike's own name, and the route's if it has one.
    const names = [...new Set([h.name, h.rel && h.rel.n].filter(Boolean))];
    const cores = names.map(phCore).filter(Boolean);
    // The hike's own Commons category, when there is one ("Category:Brandywine Meadows Trail").
    const catNames = names.filter((n) => phCore(n)).map(phFold);
    names.filter((n) => phCore(n)).slice(0, 2).forEach((n) => jobs.push(P.commons({ generator: "categorymembers", gcmtitle: `Category:${n}`, gcmtype: "file", gcmlimit: "12" })
      .then((l) => l.filter((p) => !PH_NOT.test(phFold(p.title)) && phNear(h, p))).catch(() => [])));
    // Unquoted, so "Deek's Lake" turns up for the Deeks Lake Trail; the filter below does the matching.
    [...new Set(cores.map((c) => c.join(" ")))].slice(0, 2).forEach((q) => jobs.push(P.commons({ generator: "search", gsrsearch: `${q} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "40" }).then((l) => l.filter((p) => {
      const text = phFold(`${p.title} ${p.about}`), words = new Set(text.split(" ").map(phStem));
      if (PH_NOT.test(text)) return false;
      // Filed under the hike's own Commons category ("Norvan Falls Trail"), or every telling word of its name in the
      // title or caption: still only with its own place on the trail.
      if (!catNames.some((n) => (p.cats || "").split("|").some((c) => phFold(c) === n)) && !cores.some((c) => c.every((w) => words.has(phStem(w))))) return false;
      return phNear(h, p);
    })).catch(() => [])));
    const partFiles = (hand.part || []).slice(0, 10);
    if (partFiles.length) jobs.push(P.commons({ titles: partFiles.join("|") }).catch(() => []));
    const lists = await Promise.all(jobs), seen = new Set(), out = [];
    lists.forEach((l) => l.forEach((p) => { if (!seen.has(p.full)) { seen.add(p.full); out.push({ ...p, dist: p.at ? metresToHike(h, p.at) : null }); } }));
    return out.slice(0, 12);
  }
  function hikePhHtml(list, what) {
    const p = list && list[0];
    if (!p) return "";
    const credit = [p.author && `© ${p.author}`, p.licence, p.src].filter(Boolean).join(" · ");
    // A place's photo that isn't tagged on the map or named after it was only taken nearby: the card says so.
    const near = !what || p.of ? "" : p.hand ? `<p class="hk-note hk-ph-near">Picked for the view from here: it may not be taken from this exact spot.</p>`
      : `<p class="hk-note hk-ph-near">Taken near this point: it may not show the ${esc(what.toLowerCase())} itself.</p>`;
    return `<div class="hk-ph"><button type="button" class="hk-ph-big" data-ph="0" aria-label="${what ? "Open the photos" : "Open the hike's photos"}"><img src="${esc(p.big || p.thumb)}" alt="${esc(p.title)}" referrerpolicy="no-referrer">
        ${list.length > 1 ? `<span class="hk-ph-n">${list.length} photos</span>` : ""}</button>
      ${list.length > 1 ? `<div class="hk-ph-row">${list.slice(1, 8).map((x, i) => `<button type="button" data-ph="${i + 1}" aria-label="Photo ${i + 2}"><img src="${esc(x.thumb)}" alt="${esc(x.title)}" loading="lazy" referrerpolicy="no-referrer"></button>`).join("")}</div>` : ""}
      ${near}<p class="hk-note hk-ph-credit">${esc(p.title)}${credit ? ` · ${esc(credit)}` : ""}</p></div>`;
  }
  function bindHikePh(el, list) {
    const box = el.querySelector(".hk-ph");
    if (!box) return;
    box.querySelectorAll("[data-ph]").forEach((b) => b.addEventListener("click", () => window.tfPhotos.open(list, +b.dataset.ph)));
    box.querySelectorAll(".hk-ph-row img").forEach((img) => img.addEventListener("error", () => img.closest("button").remove()));
    const big = box.querySelector(".hk-ph-big img");
    big.addEventListener("error", () => { const p = list[0]; if (p.full && big.src !== p.full) big.src = p.full; else box.remove(); });
  }
  // ---------- photos and names of viewpoints, waterfalls and crags (alex 2026-12-04: "when i click a view point i would like
  // to see picture of it. and if there is a name of the view point i want to see it too", then "same for waterfalls", "same for crag") ----------
  // Same open sources as the hike photos, credited and linked, nothing copied to the site. First the map's own
  // wikimedia_commons / image / wikidata tags on the place (a photo of it), then Wikimedia Commons by the place's name
  // (title or caption has every telling word, and its own place within 500 m), then pictures taken near the point (labelled as such).
  const PL_NEAR = { view: 150, fall: 250, climb: 300 };
  const placeName = (p) => p.n || p.x.official_name || p.x.loc_name || (p.x.alt_name || "").split(";")[0] || p.wdName || "";
  async function wikidataFacts(id) {
    const q = new URLSearchParams({ action: "wbgetentities", format: "json", origin: "*", props: "claims|labels", languages: "en|fr", ids: id });
    const j = await (await fetch(`https://www.wikidata.org/w/api.php?${q}`)).json(), e = (j.entities || {})[id] || {};
    const lb = e.labels || {}, f = ((e.claims && e.claims.P18) || []).map((c) => c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value).filter(Boolean);
    return { name: (lb.en || lb.fr || {}).value || "", files: f.map((x) => "File:" + x) };
  }
  async function placePhotos(p) {
    const P = window.tfPhotos;
    if (!P) return [];
    const x = p.x || {}, files = [];
    const wc = x.wikimedia_commons || "";
    if (/^File:/i.test(wc)) files.push(wc);
    const img = /commons\.wikimedia\.org\/wiki\/(File:[^?#]+)/i.exec(x.image || "");
    if (img) files.push(decodeURIComponent(img[1]).replace(/_/g, " ")); else if (/^File:/i.test(x.image || "")) files.push(x.image);
    if (/^Q\d+$/.test(x.wikidata || "")) {
      const wd = await wikidataFacts(x.wikidata).catch(() => null);
      if (wd) { files.push(...wd.files); if (wd.name && !p.wdName) p.wdName = wd.name; }
    }
    const there = (q) => (q.at ? kmTo(p.ll, q.at) * 1000 : null);
    const uniq = [...new Set(files.map((f) => f.replace(/_/g, " ")))].slice(0, 10);
    // Hand-picked photos of what a viewpoint looks at (alex 2026-12-07: "There is a reason why it is mark as a view
    // point"): data/trail-info.json "placePhotos", files checked by eye, matched by the place's name within r metres.
    // They show the view, but may not be taken from this exact spot: the card says so.
    const nm = fold(placeName(p));
    const jobs = [
      Promise.resolve(loadTInfo()).then((j) => {
        if (j) tInfo = j;
        const hand = p.k === "view" && nm && j && Array.isArray(j.placePhotos) ? j.placePhotos.filter((e) => e.n.some((n) => fold(n) === nm) && kmTo(e.c, p.ll) * 1000 <= (e.r || 300)).flatMap((e) => e.f).slice(0, 4) : [];
        return hand.length ? P.commons({ titles: hand.join("|") }).then((l) => l.map((q) => ({ ...q, hand: true }))) : [];
      }).catch(() => []),
      uniq.length ? P.commons({ titles: uniq.join("|") }).then((l) => l.map((q) => ({ ...q, of: true }))).catch(() => []) : Promise.resolve([]),
      /^Category:/i.test(wc) ? P.commons({ generator: "categorymembers", gcmtitle: wc, gcmtype: "file", gcmlimit: "12" }).then((l) => l.map((q) => ({ ...q, of: true }))).catch(() => []) : Promise.resolve([]),
    ];
    const core = phCore(placeName(p));
    if (core) jobs.push(P.commons({ generator: "search", gsrsearch: `${core.join(" ")} filetype:bitmap`, gsrnamespace: "6", gsrlimit: "30", colimit: "max" }).then((l) => l.filter((q) => {
      const text = phFold(`${q.title} ${q.about}`), words = new Set(text.split(" ").map(phStem));
      if (PH_NOT.test(text) || !core.every((w) => words.has(phStem(w)))) return false;
      // Found by name only: it must carry its own place, within 500 m (a falls seen from its lookout; as for the hike photos).
      return !!q.at && there(q) <= 500;
    }).map((q) => ({ ...q, of: true }))).catch(() => []));
    jobs.push(P.commons({ generator: "geosearch", ggscoord: `${p.ll[0]}|${p.ll[1]}`, ggsradius: String(PL_NEAR[p.k]), ggsnamespace: "6", ggslimit: "30", colimit: "max" })
      .then((l) => l.filter((q) => !PH_NOT.test(phFold(`${q.title} ${q.about}`)))).catch(() => []));
    const lists = await Promise.all(jobs), seen = new Map(), out = [];
    // The same photo found by name and nearby counts as a photo of the place.
    lists.forEach((l) => l.forEach((q) => { const had = seen.get(q.full); if (had) { had.of = had.of || q.of; return; } const e = { ...q, dist: q.hand ? null : there(q), from: PLACES[p.k].label.toLowerCase() }; seen.set(q.full, e); out.push(e); }));
    // Photos of the place first, then the nearest (taken right there), then the hand-picked views.
    const rank = (q) => (q.of ? 0 : q.hand ? 2 : 1);
    return out.sort((a, b) => rank(a) - rank(b) || (a.dist == null ? 1e9 : a.dist) - (b.dist == null ? 1e9 : b.dist)).slice(0, 12);
  }

  // ---------- the hike card ----------
  function openHike(id, fly) {
    const h = hikes.get(id);
    if (!h) return;
    cur = h; select(id);
    if (fly) map.fitBounds(L.latLngBounds([h.bb[0], h.bb[1]], [h.bb[2], h.bb[3]]), { padding: [30, 30], maxZoom: 15 });
    $("hkSnow").hidden = $("hkPasses").hidden = true;
    renderHike();
    showCard($("hkHike"));
    if (!tInfo || tInfo.then) Promise.resolve(loadTInfo()).then((j) => { tInfo = j; renderHike(h); });
    if (!h.info || (h.info.ht === null && Date.now() - h.info.at > 20000)) {
      h.info = { at: Date.now(), ht: "loading", top: "loading", park: "loading", warn: "loading" };
      heights(h).then((ht) => { h.info.ht = ht; renderHike(h); if (ht) return snowTop(ht).then((s) => { h.info.top = s; avyFor(h); askRoad(h); }); h.info.top = null; })
        .catch(() => { if (h.info.ht === "loading") h.info.ht = null; h.info.top = null; }).finally(() => renderHike(h));
      askPark(h);
      renderHike(h);   // the "Checking…" notes, until the answers come (the card's first paint had neither)
    } else if (h.info.park === "error" && Date.now() - (h.info.parkAt || 0) > 20000) { askPark(h); renderHike(h); }
    askRoad(h);   // a card opened again with its top known and the road not yet asked   // a failed park lookup is asked again on the next open
    if (!h.photos) { h.photos = "loading"; Promise.resolve(loadTInfo()).then((j) => { tInfo = j; return hikePhotos(h); }).catch(() => []).then((l) => { h.photos = l; renderHike(h); }); }
  }
  // The hike's park (and its pass), then the parks' notices for it. Saved parks answer at once. Without them the
  // notices are first matched by distance, so they never wait on the live lookup, then again by park once it answers.
  function askPark(h) {
    const i = h.info, saved = savedParks(h);
    const warn = (ps) => warningsNear(h, ps).then((w) => { i.warn = w; }).catch(() => { if (!Array.isArray(i.warn)) i.warn = []; }).finally(() => renderHike(h));
    i.parkAt = Date.now();
    if (saved) { i.park = passFor(saved, h.c); warn(hikeParks(h)); return; }
    i.park = "loading";
    if (!Array.isArray(i.warn)) warn(null);
    parksAt(onTrail(h)).then((ps) => { i.park = passFor(ps, h.c); warn(ps); }).catch(() => { i.park = "error"; }).finally(() => renderHike(h));
  }
  // Under a notice: its park, who posted it and when (each its own piece of text, for French).
  // A notice of the card's own park doesn't name the park again: "Park and pass" just above has it (the phone test's
  // "twice on screen" check, 2026-12-25).
  const warnBits = (w, park) => [park && w.sub && parkKey(w.sub) === parkKey(park) ? "" : w.sub, w.src, w.when].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(" · ");
  function renderHike(only) {
    const h = cur, el = $("hkHike");
    if (!h || (only && only.id !== h.id)) return;
    const g = GRADES[h.g], i = h.info || {}, ht = i.ht, sh = ht && ht.kind ? ht.kind : shapeOf(h).kind, isSaved = saved().some((s) => s.id === h.id);
    const tags = h.ways.map((w) => w.t), first = (k) => (tags.find((t) => t[k]) || {})[k] || (h.rel && h.rel.t[k]) || "";
    const surf = [...new Set(tags.map((t) => t.surface).filter(Boolean))].slice(0, 3).join(", ").replace(/_/g, " ");
    const shapeWord = { loop: "Loop", line: "One way", network: "Several branches" }[sh];
    let heightHtml = "";
    if (ht === "loading") heightHtml = `<p class="hk-note">Working out the heights…</p>`;
    else if (ht === null && i.ht !== undefined) heightHtml = `<p class="hk-note">Heights and the snow at the top aren't available right now${navigator.onLine ? " (the weather service is busy): close and open the hike again in a minute" : " (no signal)"}.</p>`;
    else if (ht) {
      // A one-way hike (or the main trail of one with branches) also gets there and back: most hikers walk back the same
      // way (Hiking review 2026-12-01, upgrade 2). Same rule: 4 km/h plus 1 h for every 500 m up.
      // The main trail's own length is said only when it really differs from the length at the top of the card, and
      // then as a part of it (Wedgemount Lake Trail gave 5.6 km at the top and "5.5 km" along the main trail, alex's
      // recording 2026-12-30).
      const mainNote = ht.main && h.km - ht.main >= Math.max(0.3, 0.05 * h.km) && fmtKm(ht.main) !== fmtKm(h.km) ? `<p class="hk-note">${fmtKm(ht.main)} of it is the main trail, from the start to the far end; the rest is side branches.</p>` : "";
      // Without that note the card keeps to the one length at its top: the time, there and back and the profile use it.
      const km = mainNote ? ht.main : h.km, time = ht.up != null ? km / 4 + ht.up / 500 : null, back = time != null && sh !== "loop" ? (2 * km) / 4 + (ht.up + (ht.down || 0)) / 500 : null;
      // The climb itself is in the facts row at the top of the card ("up 920 m"), once: this line had it again (alex
      // 2026-12-12: never the same information twice on one screen; Fable bug hunt 2026-12-25). It keeps where the climb
      // is counted from.
      // There and back's own climb is said only when it differs from the climb in the facts row: a one-way hike with no
      // way down repeated it ("up 920 m" at the top, "up 920 m in all" here; seen live on Garibaldi Lake, 2026-12-25).
      heightHtml = `<p>${svg(IC.peak, 14)} From <b>${fmtM(ht.lo)}</b> to <b>${fmtM(ht.hi)}</b>${ht.up != null && (sh === "line" || ht.main) ? ` <span class="hk-note">(${sh === "line" ? "climb counted from the low end" : "climb counted from the start"})</span>` : ""}</p>
        ${mainNote}
        ${time != null ? `<p><b>About ${fmtH(time)}</b> ${sh === "loop" ? "for the loop" : "one way"} <span class="hk-note">(4 km/h plus 1 h for every 500 m up; add breaks)</span></p>` : `<p class="hk-note">Several branches: pick your way on the map for a time.</p>`}
        ${back != null ? `<p><b>About ${fmtH(back)}</b> there and back <span class="hk-note">(${fmtKm(2 * km)}${fmtM(ht.up + (ht.down || 0)) === fmtM(ht.up) ? "" : `, up ${fmtM(ht.up + (ht.down || 0))} in all`})</span></p>` : ""}
        ${ht.prof && ht.prof.length > 3 ? profileSvg(ht.prof, km) : ""}`;
    }
    let topHtml = "";
    const top = i.top;
    if (ht && top === "loading") topHtml = `<p class="hk-note">Checking the snow at the top…</p>`;
    else if (ht && top) {
      const cm = Math.round(top.snow * 100), cold = top.low != null && top.low <= 0;
      const cls = cm >= 10 || top.fall >= 5 ? "bad" : cm >= 1 || top.fall >= 1 || cold ? "" : "ok";
      const say = cm >= 1 ? `About ${cm} cm of snow at the top (${fmtM(ht.hi)}) now` : top.fall >= 1 ? `${Math.round(top.fall)} cm of snow coming at the top in the next day` : `Little or no snow at the top (${fmtM(ht.hi)})`;
      topHtml = `<div class="hk-warn ${cls}">${svg(IC.snow, 14)} <b>${esc(say)}</b><small>${top.low != null ? `Next 24 h up there: ${Math.round(top.low)} to ${Math.round(top.high)}°C${cold ? ", ice likely in the shade" : ""}` : ""}${top.sunset ? ` · sunset ${hm(top.sunset)}` : ""} · weather model, not a trail report</small></div>`;
    }
    const avyHtml = avyLineOf(i.avy, ht);
    let parkHtml = "";
    const pk = i.park;
    if (pk === "loading") parkHtml = `<p class="hk-note">Checking which park it's in…</p>`;
    else if (pk && pk !== "error") parkHtml = `<div class="hk-warn">${svg(IC.pass, 14)} <b>${esc(pk.park)}</b><small><b>${esc(pk.p.name)}:</b> ${esc(pk.p.what)}${pk.p.url ? ` <a href="${esc(pk.p.url)}" target="_blank" rel="noopener">Check</a>` : ""}</small></div>`;
    else if (pk === "error") parkHtml = `<p class="hk-note">${navigator.onLine ? "Couldn't check which park this is in right now (the map service didn't answer)." : "No signal: the park couldn't be checked."}</p><div class="hk-row"><button type="button" class="hk-pill" data-hk="passes">${svg(IC.pass, 16)}Parks and passes in Canada</button></div>`;
    else if (pk === null) parkHtml = `<p class="hk-note">Not in a park on the map: no pass needed that we know of. Watch for private land and posted signs.</p>`;
    // This hike's own trail listed as closed (Alberta Parks' report names it) leads the card (alex 2026-11-30), and since
    // 2026-12-25 one named closed by BC Parks, Parks Canada or Ontario Parks, or a hike in a park that is closed whole.
    const own = Array.isArray(i.warn) ? i.warn.filter((w) => w.own && w.bad) : [];
    // A closed season counts as this hike's own only when the entry names the hike itself. A hike that only shares ways
    // with a listed trail names that trail in the lead and keeps Start hike (code review 2026-12-01).
    const season = operatorFacts(h).map((e) => { const s = seasonClosed(e); if (!s || e.n.some((n) => fold(n) === fold(h.name))) return s;
      return { ...s, what: e.n[0], part: true }; }).find(Boolean) || null;
    const seasonHtml = season ? `<div class="hk-warn bad" role="note"><b>${esc(season.by)} lists ${esc(season.what)} as closed ${esc(season.say)}</b><small>A yearly closure, in the source's words. Dates can change: check its page for today's status.${season.src && season.src.url ? ` <a href="${esc(season.src.url)}" target="_blank" rel="noopener">${esc(season.src.name)}</a>` : ""}</small></div>` : "";
    const leadHtml = seasonHtml + own.map((w) => `<div class="hk-warn bad" role="note"><b>${esc(w.text)}</b><small>${warnBits(w, pk && pk.park)}${w.url ? ` · <a href="${esc(w.url)}" target="_blank" rel="noopener">More</a>` : ""}</small></div>`).join("");
    let warnHtml = "";
    if (i.warn === "loading") warnHtml = `<p class="hk-note">Checking closures and wildfires nearby…</p>`;
    else if (i.warn && i.warn.length > own.length) warnHtml = i.warn.filter((w) => !(w.own && w.bad)).map((w) => `<div class="hk-warn ${w.bad ? "bad" : ""}"><b>${esc(w.text)}</b><small>${warnBits(w, pk && pk.park)}${w.url ? ` · <a href="${esc(w.url)}" target="_blank" rel="noopener">More</a>` : ""}</small></div>`).join("");
    else if (i.warn) warnHtml = `<p class="hk-note">${season || own.length ? "No other closures or wildfires reported near it" : "No closures or wildfires reported near it"} in the parks' and wildfire services' lists. They post new ones often: check before you go.${i.warn.at ? ` <span>Lists last read ${esc(i.warn.at)}.</span>` : ""}</p>`;
    // Sépaq, Alberta outside Kananaskis, the other provinces, towns and clubs have no notices list the app reads: said
    // here, so that "none reported" isn't taken for the park's own word (2026-12-25).
    if (pk && pk !== "loading" && pk !== "error" && Array.isArray(i.warn) && i.warn.read === false) warnHtml += `<p class="hk-note">This park's own notices aren't in the lists the app reads. Check its page for closures.</p>`;
    // The park couldn't be checked: the notices are those of parks nearby, and may be another park's (Lake Agnes listed
    // Yoho's and none of Banff's, Fable bug hunt 2026-12-25).
    if (pk === "error" && Array.isArray(i.warn) && i.warn.far && i.warn.some((w) => /^(BC Parks|Parks Canada|Ontario Parks)/.test(w.src || ""))) warnHtml = `<p class="hk-note">The park this hike is in couldn't be checked, so these are notices from parks nearby: some may be about another park.</p>` + warnHtml;
    const start0 = ht && ht.start ? ht.start : ht && ht.loAt ? ht.loAt : h.ways[0].g[0];
    const st = startPlace(h, start0), start = st ? st.ll : start0;
    const along = alongHike(h);
    const web = siteUrl(first("website"));
    // The manager's facts box (data/trail-info.json). Its grade and length are said once on the card (alex's recording
    // 2026-12-30, Wedgemount Lake Trail: "Grade from the trail's manager: Difficult" with BC Parks' link, then a box
    // headed "Difficult · 6 km" with the same link, whose text gave the 6 km again): when the box is the entry the
    // hike's grade came from, the box alone names the grade and its source, and its heading leaves out a length that
    // its own text already gives. An entry for another trail the hike shares ways with says which trail it is about.
    const box = operatorFacts(h)[0] || null;
    const boxOwn = !!box && box.n.some((n) => fold(n) === fold(h.name));
    const boxHasGrade = !!(boxOwn && box.level && h.gFrom && h.gFrom.own && h.gFrom.word === box.level && h.gFrom.by === (box.src.name || ""));
    const boxKm = box && box.km && !new RegExp(`(^|[^\\d.,])${String(box.km).replace(/[\\^$*+?()[\]{}|]/g, "\\$&").replace(/[.]/g, "[.,]")}([.,]0)?\\s*km`).test(box.text || "") ? `${box.km} km` : "";
    const boxBits = box ? [box.level, boxKm].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(" · ") : "";
    const boxHead = !box ? "" : !boxBits ? "About this trail"
      : boxOwn ? `<span>${box.level && boxKm ? "From the trail's manager:" : box.level ? "Grade from the trail's manager:" : "Length from the trail's manager:"}</span> ${boxBits}`
      : `<span>${esc(box.n[0])}</span> · ${boxBits}`;
    const gradeBit = `${boxHasGrade ? "" : h.gFrom && h.gFrom.own ? `<span>Grade from the trail's manager:</span> "${esc(h.gFrom.word)}" · ${h.gFrom.url ? `<a href="${esc(h.gFrom.url)}" target="_blank" rel="noopener">${esc(h.gFrom.by)}</a>` : esc(h.gFrom.by)}` : esc(g.sub)}${h.gFrom && h.gFrom.own ? "" : h.gFrom ? ` · <span>Grade for the whole hike from</span> ${h.gFrom.url ? `<a href="${esc(h.gFrom.url)}" target="_blank" rel="noopener">${esc(h.gFrom.by)}</a>` : esc(h.gFrom.by)}` : h.g ? " (the hardest part)" : ""}`;
    const gradeNote = [gradeBit, surf ? esc(surf) : "", tags.some((t) => /^(bad|horrible|no)$/.test(t.trail_visibility || "")) ? "path hard to see in places" : ""].filter(Boolean).join(" · ");
    el.innerHTML = `<header>${svg(IC.boot)}<h3>${esc(h.name)}</h3><button type="button" class="hk-x" data-save="${esc(h.id)}" aria-label="${isSaved ? "Remove from Saved" : "Save this hike"}" title="${isSaved ? "Saved: tap to remove" : "Save this hike"}" style="${isSaved ? `color:#f59f00` : ""}">${svg(IC.star, 16)}</button>${closeX("hkHike")}</header>
      <div class="hk-row"><span class="hk-badge" style="--c:${g.c}">${esc(gLabel(g))}</span><span class="hk-fact">${fmtKm(h.km)}</span><span class="hk-fact">${esc(shapeWord)}</span>${ht && ht.up != null ? `<span class="hk-fact">up ${fmtM(ht.up)}</span>` : ""}${h.shared ? `<span class="hk-fact">Shared with bikes</span>` : ""}</div>${leadHtml}
      ${gradeNote ? `<p class="hk-note">${gradeNote}</p>` : ""}
      ${Array.isArray(h.photos) ? hikePhHtml(h.photos) : ""}
      ${first("description") ? `<p>${esc(String(first("description")).slice(0, 300))}</p>` : ""}
      ${box ? `<div class="hk-warn">${svg(IC.boot, 14)} <b>${boxHead}</b><small>${esc(box.text)} <a href="${esc(box.src.url)}" target="_blank" rel="noopener">${esc(box.src.name)}</a></small></div>` : ""}
      ${heightHtml}${topHtml}${avyHtml}
      ${st ? `<p>${svg(IC.pin, 14)} Start at <b>${esc(st.n || PLACES[st.k].label)}</b>${st.n ? ` <span class="hk-note">(${esc(PLACES[st.k].label.toLowerCase())})</span>` : ""}</p>` : ""}
      ${roadHtml(i.road)}
      ${linkHtml(h, st, start0)}
      ${along.length ? `<h4>Along the way</h4><ul class="hk-along">${along.map((p) => `<li><span class="hk-dot" style="--c:${PLACES[p.k].c}"></span><span><b>${esc(p.n || (p.count > 1 ? `${p.count} ${MANY[p.k] || PLACES[p.k].label}` : PLACES[p.k].label))}</b> <small>${esc([p.n && !SAYS[p.k].test(p.n) ? PLACES[p.k].label : "", p.x && numOf(p.x.ele) && !(p.count > 1) ? fmtM(numOf(p.x.ele)) : ""].filter(Boolean).join(" · "))}</small></span></li>`).join("")}</ul>` : ""}
      <h4>Park and pass</h4>${parkHtml}
      <h4>Closures and warnings</h4>${warnHtml}
      <div class="hk-row">
        ${(season && !season.part) || own.some((w) => w.all) ? "" : `<button type="button" class="hk-pill go" data-hk="start">${svg(IC.play, 16)}Start hike</button>`}
        <a class="hk-pill" href="${dirUrl(start)}&dirflg=d" target="_blank" rel="noopener">${svg(IC.car, 16)}Drive to the start</a>
        <button type="button" class="hk-pill" data-hk="zoom">${svg(IC.zoom, 16)}Show all of it</button>
        ${web ? `<a class="hk-pill" href="${esc(web)}" target="_blank" rel="noopener">Website</a>` : ""}
      </div>
      <p class="hk-note">${h.rel ? "Hiking route" : "Trail"} on <a href="https://www.openstreetmap.org/${h.rel ? "relation/" + h.rel.id : "way/" + h.ways[0].id}" target="_blank" rel="noopener">OpenStreetMap</a>. Wrong or missing? You can fix it there.</p>`;
    if (Array.isArray(h.photos)) bindHikePh(el, h.photos);
    cardDrawn("hike", el, h);
  }
  // A card drawn again (hike, place, plan): the hike trip (hike-trip.js) adds its "Add to hike trip" buttons to it.
  const cardDrawn = (kind, el, item) => window.dispatchEvent(new CustomEvent("tf:hike-card", { detail: { kind, el, item } }));
  // A small height profile (SVG): distance along, height up.
  function profileSvg(el, km) {
    const W = 320, H = 76, lo = Math.min(...el), hi = Math.max(...el), span = Math.max(50, hi - lo);
    const x = (i) => 28 + (i / (el.length - 1)) * (W - 34), y = (m) => 6 + (1 - (m - lo) / span) * (H - 22);
    const pts = el.map((m, i) => `${x(i).toFixed(1)},${y(m).toFixed(1)}`).join(" ");
    return `<svg class="hk-prof" viewBox="0 0 ${W} ${H}" role="img" aria-label="Height profile: ${Math.round(lo)} to ${Math.round(hi)} m">
      <polygon points="${x(0)},${H - 16} ${pts} ${x(el.length - 1)},${H - 16}" fill="${ACC}" opacity=".18"/><polyline points="${pts}" fill="none" stroke="${ACC}" stroke-width="2" vector-effect="non-scaling-stroke"/>
      <text x="0" y="12">${Math.round(hi)}</text><text x="0" y="${H - 18}">${Math.round(lo)}</text><text x="28" y="${H - 3}">0</text><text x="${W - 6}" y="${H - 3}" text-anchor="end">${esc(fmtKm(km))}</text></svg>`;
  }
  // The trailhead or parking nearest the hike's start (within 1.5 km), a trailhead winning a near tie.
  function startPlace(h, ll) {
    let best = null, bd = Infinity;
    for (const p of places.values()) {
      if (p.k !== "th" && p.k !== "park") continue;
      // Not a lot kept for some people only (Fable bug hunt 2026-12-10: "Start at Lake Louise handicap parking").
      if (p.k === "park" && (/handicap|accessible|disabled|staff|employee|private|residents?\b|permit/i.test(p.n || "") || /^(private|no|customers|permit)$/.test((p.x && p.x.access) || ""))) continue;
      if (Math.abs(p.ll[0] - ll[0]) > 0.02 || Math.abs(p.ll[1] - ll[1]) > 0.03) continue;
      const d = kmTo(p.ll, ll) - (p.k === "th" ? 0.15 : 0) - (p.n ? 0.05 : 0);
      if (d < bd && d <= 1.5) { best = p; bd = d; }
    }
    return best;
  }
  // Avalanche Canada on a snowy hike (alex 2026-12-01, call C of the Hiking review: in winter mountain hike cards said
  // "About 89 cm of snow at the top" and never named avalanches). Only when there is snow at the top (or coming) and
  // the top is inside one of their forecast areas: today's rating for each elevation band, exactly as they give it
  // (winter.js tfSki.avyToday, the same read Skiing and Today use), with a link to the full forecast. No slope colours,
  // no advice. Which band the top is in is our estimate of where treeline is there (ski-terrain.js), and says so.
  function avyFor(h) {
    const t = h.info && h.info.top, ht = h.info && h.info.ht;
    if (!t || !(t.snow >= 0.01 || t.fall >= 1) || !ht || !ht.hiAt || !(window.tfSki && window.tfSki.avyToday)) return;
    h.info.avy = "loading";
    window.tfSki.avyToday(ht.hiAt[0], ht.hiAt[1]).catch(() => ({ none: "load" })).then((a) => { h.info.avy = a; if (cur && cur.id === h.id) renderHike(h); });
  }
  const AVY_NONE = {
    forecast: "There is no avalanche rating for today here, so none is shown.",
    later: "The avalanche forecast here is now for the next day, so no rating is shown for today.",
    old: "The last avalanche forecast here has run out, so no rating is shown.",
    early: "Avalanche Canada's early season bulletin here gives no danger rating.",
    load: "The avalanche forecast didn't load, so no rating is shown.",
  };
  // When the bulletin was issued, in the app's language (alex 2026-12-12: every condition shows how old it is; the hike
  // card's ratings had no time, Fable bug hunt 2026-12-25).
  const issuedAt = (t) => { const d = new Date(t); return !t || isNaN(d) ? "" : d.toLocaleString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\.$/, ""); };   // "4:00 p.m" before the sentence's own full stop
  function avyLineOf(a, ht) {
    // Nothing in Japan: the ratings there are the Japan Avalanche Network's, and this line names Avalanche Canada.
    if (!a || a === "loading" || a.jp || (a.none && !AVY_NONE[a.none])) return "";   // outside their areas (or the example forecast on): nothing
    const link = `<a href="${esc((a && a.url) || "https://avalanche.ca/map")}" target="_blank" rel="noopener">${a.none ? "avalanche.ca" : "Full forecast"}</a>`;
    if (a.none) return `<div class="hk-warn">${svg(IC.snow, 14)} <b>Avalanche forecast</b><small>${esc(AVY_NONE[a.none])} ${link}</small></div>`;
    const TT = window.tfTerrain, bb = TT && TT.bandsFor ? TT.bandsFor(a.area) : null, top = ht && ht.hi;
    const at = bb && top != null ? (top >= bb.hi ? "alp" : top >= bb.lo ? "tln" : "btl") : "";
    const bands = a.bands.map((b) => `<span class="hk-avb"><i style="background:${b.color}"></i><span>${esc(b.name)}:</span> <b>${esc(b.label)}</b></span>`).join("");
    const where = at ? `<span>The top (${fmtM(top)}) is likely ${at === "btl" ? "below treeline" : at === "tln" ? "at treeline" : "in the alpine"}: an estimate of where treeline is here.</span> ` : "";
    // The heading names no forecaster: the bulletin can be Avalanche Québec's, Parks Canada's or Kananaskis Country's,
    // and the line under the ratings names whose it is (avalanche audit 2026-12-25).
    return `<div class="hk-warn">${svg(IC.snow, 14)} <b>Avalanche danger today</b><div class="hk-avy">${bands}</div>`
      + `<small>${where}<span>${esc(a.owner)}</span>, <span>${esc(a.area)}</span>${issuedAt(a.issued) ? `, <span>issued</span> <span>${esc(issuedAt(a.issued))}</span>` : ""}. ${link}${a.stale ? " · Saved copy: a newer forecast may be out." : ""}</small></div>`;
  }
  // A name that already says what the place is ("Piccolo Summit", "Barrier Viewpoint") isn't followed by the word again.
  const SAYS = { hut: /\b(hut|cabin|shelter|refuge)\b/i, camp: /\b(camp\w*)\b/i, peak: /\b(summit|peak|mount|mountain|mt\.?|mont)\b/i, view: /\b(view\w*|lookout|belv[ée]d[èe]re)\b/i, fall: /\b(falls?|waterfall|chutes?)\b/i, water: /\bwater\b/i };
  const MANY = { hut: "huts or shelters", camp: "campsites", peak: "summits", view: "viewpoints", fall: "waterfalls", water: "drinking water points" };
  // Huts, campsites, viewpoints, waterfalls, summits and water within about 250 m of the hike.
  function alongHike(h) {
    const pad = 0.004, out = [];
    for (const p of places.values()) {
      if (!/^(hut|camp|view|fall|peak|water)$/.test(p.k)) continue;
      if (p.ll[0] < h.bb[0] - pad || p.ll[0] > h.bb[2] + pad || p.ll[1] < h.bb[1] - pad * 1.6 || p.ll[1] > h.bb[3] + pad * 1.6) continue;
      let d = Infinity;
      for (const w of h.ways) { for (const q of w.g) { const k = kmTo(p.ll, q); if (k < d) d = k; } if (d < 0.25) break; }
      if (d < 0.25 && !out.some((o) => o.k === p.k && o.n && o.n === p.n)) out.push(p);
    }
    const rank = { hut: 0, camp: 1, peak: 2, view: 3, fall: 4, water: 5 };
    // Places with no name on the map are counted on one line ("7 viewpoints"), not listed one by one (feature review
    // 2026-12-01: Joffre Lakes showed "Viewpoint" seven times).
    const named = out.filter((p) => p.n), bare = new Map();
    out.filter((p) => !p.n).forEach((p) => { const g = bare.get(p.k); if (g) g.count++; else bare.set(p.k, { ...p, count: 1 }); });
    return [...named, ...bare.values()].sort((a, b) => rank[a.k] - rank[b.k] || (a.n ? 0 : 1) - (b.n ? 0 : 1)).slice(0, 10);
  }
  $("hkHike").addEventListener("click", (e) => {
    const s = e.target.closest("[data-save]");
    if (s) { toggleSave(cur); renderHike(); renderList(); return; }
    const b = e.target.closest("[data-hk]"); if (!b) return;
    if (b.dataset.hk === "passes") { renderPasses(); showCard($("hkPasses")); return; }
    if (!cur) return;
    const lk = linkOf(cur), lkLines = lk ? lk.runs.map((x) => x.pts) : [];
    if (b.dataset.hk === "zoom") { const bb = L.latLngBounds([cur.bb[0], cur.bb[1]], [cur.bb[2], cur.bb[3]]); lkLines.forEach((l) => bb.extend(l)); map.fitBounds(bb, { padding: [30, 30], maxZoom: 15 }); }
    else if (b.dataset.hk === "link") linkStart(cur);
    else if (b.dataset.hk === "start" && window.tfRide) { if (window.tfRide.follow) window.tfRide.follow([...lkLines, ...cur.ways.map((w) => w.g)], cur.name); else window.tfRide.start(); }
  });

  // ---------- saved hikes ----------
  const saved = () => store.get("hikeSaved", []);
  function toggleSave(h) {
    if (!h) return;
    const list = saved();
    if (list.some((s) => s.id === h.id)) { if (window.tfAccount && window.tfAccount.gone) window.tfAccount.gone("hikeSaved", h.id); store.set("hikeSaved", list.filter((s) => s.id !== h.id)); }
    else { store.set("hikeSaved", [{ id: h.id, n: h.name, c: h.c, bb: h.bb, km: +h.km.toFixed(2), g: h.g, at: Date.now() }, ...list].slice(0, 200)); window.tfHappy && window.tfHappy("hike saved"); }
    if (!$("hkSaved").hidden) renderSaved();
  }
  function renderSaved() {
    const list = saved();
    $("hkSaved").innerHTML = `<header>${svg(IC.star)}<h3>Saved hikes</h3>${closeX("hkSaved")}</header>
      ${list.length ? `<ul class="hk-list">${list.map((s) => `<li><button type="button" data-open="${esc(s.id)}"><span class="hk-dot" style="--c:${GRADES[s.g || 0].c}"></span><b>${esc(s.n)}</b><small>${esc(GRADES[s.g || 0].label)} · ${fmtKm(s.km)}</small><em>›</em></button></li>`).join("")}</ul>`
        : `<p class="hk-note">Tap a hike on the map, then ☆ on its card to keep it here for later.</p>`}
      <h4>Planned hikes</h4>
      ${plans().length ? `<ul class="hk-list">${plans().map((r) => `<li><button type="button" data-plan="${esc(r.id)}"><span class="hk-dot" style="--c:${ACC}"></span><b>${esc(r.n)}</b><small>${fmtKm(r.km)}${r.up ? ` · ${fmtM(r.up)} up` : ""} · ${esc(new Date(r.at).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}</small><em>›</em></button></li>`).join("")}</ul>`
        : `<p class="hk-note">Tap Plan, then points on the map: the route follows the trails. Save it and it's here.</p>`}
      <button type="button" class="hk-pill" data-log="1">${svg(IC.log, 16)}My hikes (recorded)</button>`;
    showCard($("hkSaved"));
  }
  $("hkSaved").addEventListener("click", (e) => {
    if (e.target.closest("[data-log]")) { openLog(); return; }
    const pb = e.target.closest("[data-plan]");
    if (pb) { const r = plans().find((x) => x.id === pb.dataset.plan); if (r) loadPlan(r); return; }
    const b = e.target.closest("[data-open]"); if (!b) return;
    const s = saved().find((x) => x.id === b.dataset.open); if (!s) return;
    map.fitBounds(L.latLngBounds([s.bb[0], s.bb[1]], [s.bb[2], s.bb[3]]), { padding: [30, 30], maxZoom: 15 });
    if (hikes.has(s.id)) openHike(s.id); else wantOpen = s.id;
  });

  // ---------- my hikes (tracks recorded in Hiking, same database as ride.html) ----------
  function loadHikes() {
    return new Promise((resolve) => {
      let r;
      try { r = indexedDB.open("trail-finder-rides", 1); } catch { resolve([]); return; }
      r.onupgradeneeded = () => { const db = r.result; db.createObjectStore("rides", { keyPath: "id" }); db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId"); db.createObjectStore("current", { keyPath: "id" }); };
      r.onerror = () => resolve([]);
      r.onsuccess = () => {
        const db = r.result;
        try {
          const q = db.transaction("rides").objectStore("rides").getAll();
          q.onsuccess = () => { db.close(); resolve((q.result || []).filter((x) => x.sport === "hike").sort((a, b) => b.start - a.start)); };
          q.onerror = () => { db.close(); resolve([]); };
        } catch { db.close(); resolve([]); }
      };
    });
  }
  // again: a page over the map closed (page-over.js), where a hike may have been renamed or deleted.
  async function openLog(again) {
    const el = $("hkLog");
    if (!again) el.innerHTML = `<header>${svg(IC.log)}<h3>My hikes</h3>${closeX("hkLog")}</header><p class="hk-note">Loading…</p>`;
    if (!again) { toPanel(); showCard(el); }
    const list = await loadHikes();
    const tot = list.reduce((a, r) => ({ d: a.d + ((r.stats && r.stats.dist) || 0), c: a.c + ((r.stats && r.stats.climb) || 0) }), { d: 0, c: 0 });
    el.innerHTML = `<header>${svg(IC.log)}<h3>My hikes</h3>${closeX("hkLog")}</header>
      ${list.length ? `<p class="hk-note">${list.length} hike${list.length > 1 ? "s" : ""} · ${fmtKm(tot.d / 1000)} · ${fmtM(tot.c)} up</p>
        <ul class="hk-list">${list.slice(0, 60).map((r) => `<li><button type="button" data-ride="${esc(r.id)}"><span class="hk-dot" style="--c:${ACC}"></span><b>${esc(r.title || "Hike")}</b><small>${esc(new Date(r.start).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }))}${r.stats ? ` · ${fmtKm(r.stats.dist / 1000)}${r.stats.climb ? ` · ${fmtM(r.stats.climb)} up` : ""}` : ""}</small><em>›</em></button></li>`).join("")}</ul>`
        : `<p class="hk-note">No hikes yet. Tap Start hike on a hike, or the Hike tab, and the map follows you and records your track.</p>`}
      <div class="hk-row"><button type="button" class="hk-pill go" data-hk="rec">${svg(IC.play, 16)}Start hike</button></div>`;
  }
  window.addEventListener("tf:over-closed", () => { if (!$("hkLog").hidden) openLog(true); });
  $("hkLog").addEventListener("click", (e) => {
    const r = e.target.closest("[data-ride]");
    if (r) { const u = "ride.html#ride/" + r.dataset.ride; if (window.tfOver) window.tfOver.open(u); else location.href = u; return; }
    if (e.target.closest('[data-hk="rec"]') && window.tfRide) window.tfRide.start();
  });

  // ---------- the weather here, the snow line ----------
  // Open-Meteo at the middle of the map: the next 3 days, with the freezing level at noon. The snow line is about 300 m
  // under the freezing level.
  const wxCache = new Map();
  let wx = null, wxSeq = 0;
  async function loadWx() {
    if (!isHike()) return;
    const my = ++wxSeq;   // a slow answer, or failure, for an earlier place never lands over a later one
    const c = map.getCenter(), k = `${c.lat.toFixed(1)},${c.lng.toFixed(1)}`, got = wxCache.get(k);
    if (got && Date.now() - got.at < 30 * 60000) { wx = got; renderNow(); return; }
    try {
      const q = new URLSearchParams({ latitude: c.lat.toFixed(2), longitude: c.lng.toFixed(2), current: "temperature_2m,precipitation,weather_code", hourly: "freezing_level_height,temperature_2m,precipitation,weather_code",   // the last three: "now" in a forecast kept on the phone
        daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,snowfall_sum,sunset", forecast_days: "3", timezone: "auto" });
      const j = await wxGet(`https://api.open-meteo.com/v1/forecast?${q}`, { saved: true });
      if (my !== wxSeq) return;
      const days = (j.daily.time || []).map((d, i) => {
        const at = j.hourly.time.findIndex((t) => t === `${d}T12:00`);
        const fl = at >= 0 ? j.hourly.freezing_level_height[at] : null;
        return { d, max: j.daily.temperature_2m_max[i], min: j.daily.temperature_2m_min[i], pop: j.daily.precipitation_probability_max[i] == null ? null : Math.round(j.daily.precipitation_probability_max[i]), rain: j.daily.precipitation_sum[i], snow: j.daily.snowfall_sum[i], sunset: j.daily.sunset[i], line: fl == null ? null : Math.max(0, Math.round((fl - 300) / 100) * 100) };
      });
      wx = { at: Date.now(), k, cur: j.current, days, elev: j.elevation, check: j.check };
      const X = window.tfWx, mine = wx;
      if (X && X.savedOf && X.savedOf(wx)) {   // a kept one is asked for again after a minute
        wx.at -= 29 * 60000;
        X.whenLate(j, () => { if (wx === mine) { wxCache.delete(k); loadWx(); } }, true);
      }
      wxCache.set(k, wx);
    } catch { if (my !== wxSeq) return; wx = null; }
    renderNow();
  }
  const lineWord = (m) => (m == null ? "" : m < 200 ? "snow down to the valley" : `snow above about ${fmtM(m)}`);
  // The chance of rain or snow, named for the day's warmest hour (Fable bug hunt 2026-12-10: "Rain 70%" at -8°C).
  const wetWord = (max) => (max != null && max <= 0 ? "Snow" : "Rain");
  // The weather's own clock time at the spot (Open-Meteo timezone=auto), as Hunting and Fishing write it.
  const clockOf = (t) => new Date(Date.UTC(2000, 0, 1, +t.slice(11, 13), +t.slice(14, 16) || 0)).toLocaleTimeString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  // The line names its source and time (alex picked "Yes, small grey source and time" 2026-12-18, rule 9).
  function renderNow() {
    const b = $("hkNow");
    if (!wx || !wx.days.length) { b.hidden = true; return; }
    const d = wx.days[0], t = wx.cur ? Math.round(wx.cur.temperature_2m) : Math.round(d.max);
    b.hidden = false;
    b.innerHTML = `<span>${svg(IC.sun, 15)}<b>${t}°C here</b></span>${d.pop != null ? `<span>${wetWord(d.max)} ${d.pop}%</span>` : ""}${d.line != null ? `<span>${svg(IC.snow, 15)}${esc(lineWord(d.line))}</span>` : ""}${d.sunset ? `<span>Sunset ${hm(d.sunset)}</span>` : ""}${window.tfWx && window.tfWx.nowSrc ? window.tfWx.nowSrc(wx, wx.cur && wx.cur.time ? clockOf(wx.cur.time) : "") : ""}`;
    if (!$("hkSnow").hidden) renderSnow();
  }
  function renderSnow() {
    const el = $("hkSnow");
    if (!wx) { el.innerHTML = `<header>${svg(IC.snow)}<h3>Snow line</h3>${closeX("hkSnow")}</header><p class="hk-note">${navigator.onLine ? "Getting the forecast…" : "No signal: the forecast needs a connection."}</p>`; return; }
    const day = (s, i) => (i === 0 ? "Today" : new Date(s + "T12:00:00").toLocaleDateString("en-US", { weekday: "short" }));
    el.innerHTML = `<header>${svg(IC.snow)}<h3>Snow line, next 3 days</h3>${closeX("hkSnow")}</header>
      <div class="hk-days">${wx.days.map((d, i) => `<div><b>${esc(day(d.d, i))}</b><span>${d.line == null ? "–" : d.line < 200 ? "Valley" : fmtM(d.line)}</span><small>${Math.round(d.min)} to ${Math.round(d.max)}°C</small><small>${d.snow >= 0.5 ? `${Math.round(d.snow)} cm snow` : d.pop != null ? `${wetWord(d.max).toLowerCase()} ${d.pop}%` : ""}</small></div>`).join("")}</div>
      <p class="hk-note">Around the middle of the map (the valley here is about ${fmtM(wx.elev || 0)}). The snow line is a model estimate: above it, snow on the trail is likely. Snow already on the ground can stay well below it into early summer: tap a hike for the snow at its top. Weather: Open-Meteo.</p>${window.tfWx ? window.tfWx.noteHtml(wx, { cls: "hk-note" }) : ""}`;
  }

  // ---------- plan a hike ----------
  // Points tapped on the map; the route between them along footpaths and hiking trails (Valhalla pedestrian routing,
  // max_hiking_difficulty from the grade picked: OpenStreetMap's sac_scale 1-6), with heights every 30 m along it.
  const VALHALLA = "https://valhalla1.openstreetmap.de";
  const UPTO = [{ k: 2, label: "Moderate" }, { k: 3, label: "Hard" }, { k: 6, label: "Expert" }];
  const plan = { on: false, pts: [], route: null, busy: false, err: "", seq: 0, name: "", id: null, end: null };
  const plans = () => store.get("hikePlans", []);
  map.createPane("hikePlan").style.zIndex = 460;
  const planRend = L.canvas({ pane: "hikePlan", padding: 0.3 });
  const planLayer = L.layerGroup();
  (window.tfToolLayers = window.tfToolLayers || {}).hikePlan = [planLayer];   // native 3D draws it itself (native-tools.js)
  const linkLayer = L.layerGroup();   // a hike card's way from its start place to where its trail starts (linkHtml)
  window.tfToolLayers.hikeLink = [linkLayer];
  const decode6 = (str) => {
    let i = 0, lat = 0, lon = 0; const out = [];
    while (i < str.length) {
      for (const k of [0, 1]) {
        let b, shift = 0, res = 0;
        do { b = str.charCodeAt(i++) - 63; res |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
        const d = res & 1 ? ~(res >> 1) : res >> 1;
        if (k === 0) lat += d; else lon += d;
      }
      out.push([lat / 1e6, lon / 1e6]);
    }
    return out;
  };
  function setPlanning(on) {
    plan.on = on;
    // Opening Plan a hike: the person accepts once that the route and its risks are theirs (risk.js), as in Plan a route
    // (MTB, Moto) and Plan a tour (feature review 2026-12-01: Hiking's planner had no such step); Cancel closes it.
    if (on && window.tfRiskOk) window.tfRiskOk("route").then((ok) => { if (!ok && plan.on) { setPlanning(false); renderPlan(); } });
    document.body.classList.toggle("hk-planning", on);
    if (on) { toPanel(); renderPlan(); showCard($("hkPlan")); if (map.getZoom() < 12) map.setZoom(13); }
    else { $("hkPlan").hidden = true; plan.end = null; }
    pane.querySelectorAll('[data-act="plan"]').forEach((b) => b.classList.toggle("on", on));
    drawPlan();
  }
  map.on("click", (e) => { if (isHike() && plan.on) planAdd(e.latlng); });
  // On the map while planning (the phone sheet drops when the map is tapped): the total so far, Undo and Done.
  const planBar = document.createElement("div");
  planBar.id = "hkPlanBar"; planBar.setAttribute("role", "status");
  document.body.append(planBar);
  planBar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pb]"); if (!b) return;
    if (b.dataset.pb === "undo") { plan.pts.pop(); plan.id = null; routePlan(); drawPlan(); }
    else { setPlanning(false); renderPlan(); showCard($("hkPlan")); toPanel(); }
  });
  function renderBar() {
    const r = plan.route;
    planBar.innerHTML = `<span>${plan.busy ? "Finding the way…" : plan.err ? esc(plan.err) : r ? (() => { const t = planTotals(r), o = offOf(r); return `<b>${fmtKm(t.km)}</b> · up ${fmtM(t.up)} · about ${fmtH(t.h)}${o && o.offM >= 10 ? ` · <span>${fmt10(o.offM)} off trail</span>` : ""}`; })() : plan.pts.length ? "Now tap where you want to go" : plan.end ? "Tap the map where you start: the route ends at the crag" : "Tap the map where you start"}</span>
      ${plan.pts.length ? `<button type="button" data-pb="undo">Undo</button>` : ""}<button type="button" class="go" data-pb="done">Done</button>`;
  }
  function planAdd(ll) {
    plan.pts.push([+ll.lat.toFixed(5), +ll.lng.toFixed(5)]);
    if (plan.end && plan.pts.length === 1) plan.pts.push(plan.end);   // Plan approach with no parking near: start, then the crag
    plan.end = null;
    plan.id = null;
    drawPlan(); routePlan();
  }
  // When the route server is busy, down or out of reach (go-public checklist item 17: valhalla1.openstreetmap.de is a
  // volunteer server that doesn't allow heavy app traffic), the route is found on the phone along the hiking trails
  // already loaded for the map (the weekly zone files, or the Overpass squares kept a week), shortest way with a small
  // extra cost for climbing, and only on trails up to the grade picked. Heights come from Open-Meteo when there's signal.
  const nodeKey = (p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  function localRoute(pts, upto) {
    const G = new Map();   // key -> [[key, metres, point]...]
    const at = new Map();  // key -> [lat, lon]
    const link = (a, b) => {
      const ka = nodeKey(a), kb = nodeKey(b), d = kmTo(a, b) * 1000;
      if (ka === kb) return;
      at.set(ka, a); at.set(kb, b);
      if (!G.has(ka)) G.set(ka, []); if (!G.has(kb)) G.set(kb, []);
      G.get(ka).push([kb, d]); G.get(kb).push([ka, d]);
    };
    ways.forEach((w) => {
      if (/^(private|no)$/.test(w.t.access || "") || /^(private|no)$/.test(w.t.foot || "")) return;
      if (upto < 6 && gradeOf(w.t) > upto) return;
      for (let i = 1; i < w.g.length; i++) link(w.g[i - 1], w.g[i]);
    });
    if (!G.size) return null;
    const snapTo = (p) => {
      let best = null, bd = 300;   // within 300 m of a loaded trail
      at.forEach((q, k) => { const d = kmTo(p, q) * 1000; if (d < bd) { bd = d; best = k; } });
      return best;
    };
    const keys = pts.map(snapTo);
    if (keys.some((k) => !k)) return { far: true };
    const line = [];
    for (let i = 1; i < keys.length; i++) {
      const from = keys[i - 1], to = keys[i];
      const dist = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]];
      const push = (x) => { heap.push(x); let j = heap.length - 1; while (j) { const u = (j - 1) >> 1; if (heap[u][0] <= heap[j][0]) break; [heap[j], heap[u]] = [heap[u], heap[j]]; j = u; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let j = 0; for (;;) { const l = 2 * j + 1, r = l + 1; let m = j; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === j) break; [heap[j], heap[m]] = [heap[m], heap[j]]; j = m; } } return top; };
      while (heap.length) {
        const [d, k] = pop();
        if (k === to) break;
        if (d > dist.get(k)) continue;
        for (const [n, m] of G.get(k) || []) {
          const nd = d + m;
          if (nd < (dist.has(n) ? dist.get(n) : Infinity)) { dist.set(n, nd); prev.set(n, k); push([nd, n]); }
        }
      }
      if (!dist.has(to)) return { gap: true };
      const leg = [];
      for (let k = to; k; k = prev.get(k)) { leg.push(at.get(k)); if (k === from) break; }
      leg.reverse();
      line.push(...(line.length ? leg.slice(1) : leg));
    }
    if (line.length < 2) return { gap: true };
    let km = 0;
    for (let i = 1; i < line.length; i++) km += kmTo(line[i - 1], line[i]);
    return { line, km };
  }
  // Heights every ~30 m along a line found on the phone (at most 300 points, Open-Meteo's 90 m terrain). With no
  // signal, from the terrain tiles an offline map saved (demHeights).
  async function heightsOf(line, km) {
    const n = Math.min(300, Math.max(2, Math.round((km * 1000) / 30))), pts = sample(line, n), el = [];
    try {
      for (let k = 0; k < pts.length; k += 100) {
        const part = pts.slice(k, k + 100);
        const j = await getJ(`https://api.open-meteo.com/v1/elevation?latitude=${part.map((p) => p[0].toFixed(4)).join(",")}&longitude=${part.map((p) => p[1].toFixed(4)).join(",")}`);
        el.push(...(j.elevation || []));
      }
    } catch (e) { const d = await demHeights(pts); if (d.length) return d; throw e; }
    return el.length === pts.length ? el : [];
  }
  // Heights from the terrain tiles (zoom 12, about 25 m apart, the ones Offline maps saves for Hiking): for planning a
  // hike with no signal (alex 2026-11-04: "if i save a area for off line. am i able to create tour or route").
  const OFF_Z = 12, demHt = new Map();
  async function demHeights(pts) {
    const n = 2 ** OFF_Z, out = [];
    for (const p of pts) {
      const r = (p[0] * Math.PI) / 180, xf = ((p[1] + 180) / 360) * n, yf = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
      const x = Math.floor(xf), y = Math.floor(yf), k = `${x}/${y}`;
      if (!demHt.has(k)) demHt.set(k, fetch(`${DEM}${OFF_Z}/${x}/${y}.png`).then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); return res.blob(); }).then(createImageBitmap).then((bmp) => {
        const cv = document.createElement("canvas"); cv.width = cv.height = 256;
        const cx = cv.getContext("2d", { willReadFrequently: true }); cx.imageSmoothingEnabled = false; cx.drawImage(bmp, 0, 0);
        const px = cx.getImageData(0, 0, 256, 256).data, E = new Float32Array(65536);
        for (let i = 0; i < E.length; i++) E[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
        return E;
      }).catch(() => { demHt.delete(k); return null; }));
      const E = await demHt.get(k);
      if (!E) return [];
      out.push(E[Math.min(255, Math.floor((yf - y) * 256)) * 256 + Math.min(255, Math.floor((xf - x) * 256))]);
    }
    return out;
  }
  // What Offline maps saves for Hiking (offline.js): the hiking trails and places of the home zones in the box, the
  // Canada chunks over it, the grades and trail facts, and the terrain tiles for heights.
  window.tfHikeOffline = async (box) => {   // box = [south, west, north, east]
    const abs = (u) => new URL(u, location.href).href, data = ["data/hike-grades.json?v=__V__", "data/trail-info.json?v=__V__", "ca/h/index.json"];
    for (const z of window.tfZones || []) if (z.box[0] < box[2] && z.box[2] > box[0] && z.box[1] < box[3] && z.box[3] > box[1]) data.push(`data/hike-${z.id}.json`, `data/hike-places-${z.id}.json`);
    const have = await chunkList();
    for (let la = Math.floor(box[0] / CH_LAT) * CH_LAT; la < box[2]; la += CH_LAT)
      for (let lo = Math.floor(box[1] / CH_LON) * CH_LON; lo < box[3]; lo += CH_LON) {
        const id = chunkOf(la + CH_LAT / 2, lo + CH_LON / 2);
        if (!have || have.has(id)) data.push(`ca/h/${id}.json`);
      }
    const tiles = [], tx = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
    const ty = (lat, z) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
    for (let x = tx(box[1], OFF_Z); x <= tx(box[3], OFF_Z); x++) for (let y = ty(box[2], OFF_Z); y <= ty(box[0], OFF_Z); y++) tiles.push(`${DEM}${OFF_Z}/${x}/${y}.png`);
    return { data: [...new Set(data)].map(abs), tiles };
  };
  // kept: a saved plan's own line (loadPlan). It stays on the map when the fresh route can't be had (no signal, the
  // route server down, the trails not loaded here): Fable bug hunt 2026-12-10, a saved hike opened with no signal lost
  // its line and said to add the point again.
  // Avalanche Canada's ratings for a planned hike with snow at its top, as on a hike's card (avyFor): planned hikes
  // said "About 120 cm of snow at the top now" and never named avalanches (Fable bug hunt 2026-12-25).
  function planAvy(r) {
    const t = r && r.top;
    if (!t || t === "loading" || !(t.snow >= 0.01 || t.fall >= 1) || !r.hiAt || !(window.tfSki && window.tfSki.avyToday)) return;
    r.avy = "loading";
    window.tfSki.avyToday(r.hiAt[0], r.hiAt[1]).catch(() => ({ none: "load" })).then((a) => { r.avy = a; if (plan.route === r) renderPlan(); });
  }
  async function routePlan(kept) {
    const seq = ++plan.seq;
    plan.err = "";
    if (plan.pts.length < 2) { plan.route = null; renderPlan(); drawPlan(); return; }
    plan.busy = true; renderPlan();
    const upto = store.get("hikeUpto", 3);
    try {
      const r = await fetch(`${VALHALLA}/route`, { method: "POST", headers: { "Content-Type": "application/json" }, signal: timeout(40000),
        body: JSON.stringify({ locations: plan.pts.map((p) => ({ lat: p[0], lon: p[1], radius: 60 })), costing: "pedestrian",
          costing_options: { pedestrian: { max_hiking_difficulty: upto, use_hills: 0.5, walkway_factor: 1.5, sidewalk_factor: 2, use_tracks: 0.6 } },
          elevation_interval: 30, directions_options: { units: "kilometers", language: "en-US" } }) });
      const j = await r.json();
      if (seq !== plan.seq) return;
      if (!r.ok || !j.trip) throw new Error((j && j.error) || `HTTP ${r.status}`);
      // ends: where each leg ends on the line, the route server's own place for each point put in (up to 60 m from the
      // tap, so the noback check below can't find it from the tap alone).
      const line = [], el = [], ends = [0];
      j.trip.legs.forEach((leg) => { const g = decode6(leg.shape); line.push(...(line.length ? g.slice(1) : g)); ends.push(line.length - 1); (leg.elevation || []).forEach((m) => el.push(m)); });
      const { up, down } = climbOf(el, j.trip.summary.length);
      let hi = -Infinity, hiAt = line[0];
      if (el.length) { const k = el.indexOf(Math.max(...el)); hi = el[k]; hiAt = line[Math.min(line.length - 1, Math.round((k / Math.max(1, el.length - 1)) * (line.length - 1)))]; }
      plan.route = { line, el, ends, km: j.trip.summary.length, up, down, hi, hiAt, top: "loading" };
      if (el.length) snowTop({ hi, hiAt }).then((t) => { if (plan.route && plan.route.line === line) { plan.route.top = t; planAvy(plan.route); renderPlan(); } }).catch(() => { if (plan.route) plan.route.top = null; renderPlan(); });
    } catch (e) {
      if (seq !== plan.seq) return;
      plan.route = null;
      const noPath = /no path|no suitable edges|unreachable|disconnected/i.test(String(e.message));
      const loc = noPath ? null : localRoute(plan.pts, upto);
      if (loc && loc.line) {
        const { line, km } = loc;
        let el = [];
        try { el = await heightsOf(line, km); } catch {}
        if (seq !== plan.seq) return;
        const { up, down } = climbOf(el, km);
        let hi = -Infinity, hiAt = line[0];
        if (el.length) { const k = el.indexOf(Math.max(...el)); hi = el[k]; hiAt = line[Math.min(line.length - 1, Math.round((k / Math.max(1, el.length - 1)) * (line.length - 1)))]; }
        plan.route = { line, el, km, up, down, hi, hiAt, top: el.length ? "loading" : null, local: true };
        if (el.length) snowTop({ hi, hiAt }).then((t) => { if (plan.route && plan.route.line === line) { plan.route.top = t; planAvy(plan.route); renderPlan(); } }).catch(() => { if (plan.route) plan.route.top = null; renderPlan(); });
      } else if (kept) {
        // The saved line stays; when the trails no longer join its points, the card says so beside it.
        plan.route = kept;
        if (noPath || (loc && loc.gap)) plan.err = "Showing the saved line. No trail joins its points at this grade now: allow harder trails, or plan it again.";
      } else {
        plan.err = noPath || (loc && loc.gap) ? "No trail joins those points at this grade: move a point onto a trail, or allow harder trails."
          : loc && loc.far ? "Put each point on or near a trail on the map."
          : !navigator.onLine ? "No signal, and no trails saved here yet: zoom in while you have signal, or save an offline map."
          : "The route server is busy: tap Undo then add the point again in a moment.";
      }
    } finally {
      if (seq === plan.seq) { plan.busy = false; renderPlan(); drawPlan(); }
    }
    if (seq === plan.seq && plan.route) offStretch(seq);
  }

  // ---------- the off-trail last stretch ----------
  // When no trail on the map reaches the last point (alex 2026-12-02, Moaning Tree Wall: Plan approach stopped on the Sea
  // to Sky Trail and never reached the crag), the last stretch, from where the trails end to the point, is worked out over
  // the ground with Fishing's walk-in finder (fish-route.js: terrain heights, OpenStreetMap's ground cover, trails it
  // finds on the way; open water and cliffs left out) and drawn dashed. Only once the off-trail risk line is accepted
  // (risk.js), and only up to OFF_MAX_M in a straight line; the trail route stays as it is (alex's pick: last stretch only).
  const OFF_MIN_M = 50, OFF_MAX_M = 3000, OFF_C = "#e8590c", PLAN_C = "#d6336c";
  async function offStretch(seq, ask) {
    const r = plan.route, to = plan.pts[plan.pts.length - 1];
    if (!r || !r.line.length || plan.pts.length < 2) return;
    const from = r.line[r.line.length - 1], gap = kmTo(from, to) * 1000;
    if (gap < OFF_MIN_M) return;
    const live = () => seq === plan.seq && plan.route === r;
    const done = (off) => { if (!live()) return; r.off = off; renderPlan(); drawPlan(); };
    if (gap > OFF_MAX_M) return done({ gap, fail: "far" });
    // Worked out straight away once the off-trail note was agreed to; else a button asks for it (code review: the sheet
    // popped up by itself after every point added).
    const agreed = !window.tfRiskOk || (window.tfRiskAccepted && window.tfRiskAccepted("offtrail"));
    if (!agreed && !ask) return done({ gap, ask: true });
    done({ gap, busy: true });
    const ok = agreed || (await window.tfRiskOk("offtrail"));
    if (!live()) return;
    if (!ok) return done({ gap, ask: true });
    done({ gap, ...(await offWay(from, to)) });
    if (live() && plan.id && offOf(r)) savePlan();   // saved while it was being worked out: saved again with it
  }
  // The way over the ground between two points (fish-route.js, loaded the first time): its pieces (off trail, or a path
  // or road it found on the way), lengths, climb, time and ground. { fail } when it can't be worked out.
  async function offWay(from, to) {
    try {
      const T = window.tfSki && window.tfSki.trip;
      if (!window.tfFishRoute && T && T.loadJs) await T.loadJs("fish-route");
      const FR = window.tfFishRoute;
      if (!FR || !FR._build || !FR._describe) return { fail: "net" };
      const out = await FR._build(to, { you: from, pads: (d) => [Math.max(300, d * 0.5), Math.max(1200, d * 1.2)] });
      if (out.fail) return { fail: out.fail === "water" ? "water" : "noway" };
      const d = FR._describe(out.g, out.res), g = out.g, every = Math.max(1, Math.round(30 / g.cellM)), el = [];
      out.res.cells.forEach((c, i) => { if ((i % every === 0 || i === out.res.cells.length - 1) && g.h[c] === g.h[c]) el.push(g.h[c]); });
      // Ground names, most first; "the bush" (ground the map doesn't describe) only when it's all there is.
      const by = [...d.offBy].sort((a, b) => b[1] - a[1]).filter(([, m]) => m >= 30), known = by.filter(([k]) => k !== 0);
      const what = (known.length ? known : by).slice(0, 2).map(([k]) => FR.groundName(k));
      // The search stops within 30 m of the start: the first piece starts at it, so the two lines meet.
      const runs = d.runs.map((x) => ({ kind: x.kind, pts: x.pts }));
      if (runs.length && runs[0].pts.length) runs[0].pts = [from, ...runs[0].pts];
      return { runs, m: d.total, offM: d.offM, up: d.up, down: d.down, h: d.time / 3600, steep: d.steep, creeks: d.creeks, rivers: d.rivers || 0, noH: !!d.noH, what, el };
    } catch {
      return { fail: "net" };
    }
  }
  const fmt10 = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : fmtKm(m / 1000));
  // An off-trail piece's facts, for a card: steepest ground, creeks (terrain facts only, no advice).
  const offFacts = (o) => `${o.steep >= 25 ? ` <span>Steepest ground on it about ${o.steep}°.</span>` : ""}${o.creeks ? ` <span>${o.creeks === 1 ? "One creek" : `${o.creeks} creeks`} on it.</span>` : ""}${o.rivers ? ` <span>${o.rivers === 1 ? "Crosses a river with no bridge on the map." : "Crosses rivers with no bridge on the map."}</span>` : ""}${o.noH ? " <span>Heights didn't load, so the climb and steepness aren't shown.</span>" : ""}`;
  // What the dashed part is: o.offM against o.m says whether the way also found paths or roads on the map (drawn solid).
  const offWhy = (o, solid) => `${o.offM < o.m * 0.9 ? `${solid}: paths and roads on the map. Dashed: no trail on the map` : "Dashed on the map: no trail on the map there"}, an estimate from terrain heights and OpenStreetMap's ground cover, not a known way. It can cross private land, cliffs, high water or closed areas the map doesn't show.`;
  const offFail = (f) => (f === "far" ? "Too far from the trails for an off-trail estimate." : f === "no" ? "No trail on the map reaches it." : f === "water" ? "It's on open water on the map." : f === "noway" ? "No way over the ground found on the map (open water or cliffs)." : "The terrain didn't load: try again with signal.");
  // ---------- a hike whose trail on the map starts away from its start place ----------
  // alex 2026-12-02 (Old Office Space Approach): the card said "Start at Lower Chek Parking" while the trail on the map is
  // 165 m in the forest, nowhere near the parking, so the hike looked not fully laid out. When the trail starts more
  // than LINK_M from the start place, the card says how far, and "Estimate the way between them" (after the off-trail
  // agreement, risk.js) works out the way over the ground (offWay) and draws it dashed, as Plan a hike's last stretch.
  const LINK_M = 150;
  const linkOf = (h) => (h && h.link && h.link.runs ? h.link : null);
  function linkHtml(h, st, start0) {
    h.linkAt = null;
    if (!st) return "";
    const gap = kmTo(st.ll, start0) * 1000;
    if (gap < LINK_M) return "";
    h.linkAt = { id: st.id, from: st.ll, to: start0, gap };
    const k = h.link && h.link.id === st.id ? h.link : null, nm = esc(st.n || `the ${PLACES[st.k].label.toLowerCase()}`);
    if (!k) return `<div class="hk-warn"><b>The trail on the map starts ${fmt10(gap)} from ${nm}</b><small>This hike's own trail on the map doesn't reach it.</small></div>
      <div class="hk-row"><button type="button" class="hk-pill" data-hk="link">${svg(IC.plan, 16)}Estimate the way between them</button></div>`;
    if (k.busy) return `<p class="hk-note">The trail on the map starts ${fmt10(gap)} from ${nm}: estimating the way between them over the ground…</p>`;
    if (k.fail) return `<div class="hk-warn"><b>The trail on the map starts ${fmt10(gap)} from ${nm}</b><small>${offFail(k.fail)}</small></div>`;
    const ground = k.what.length ? ` (${k.what.join(", ")})` : "";
    return `<div class="hk-warn"><b>${esc(k.offM >= 10 ? `About ${fmt10(k.m)} from ${st.n || `the ${PLACES[st.k].label.toLowerCase()}`} to the trail, ${k.offM >= k.m * 0.9 ? "all" : `about ${fmt10(k.offM)}`} off trail${ground}` : `About ${fmt10(k.m)} from ${st.n || `the ${PLACES[st.k].label.toLowerCase()}`} to the trail, on paths and roads on the map`)}</b><small><span>${k.offM >= 10 ? offWhy(k, "Grey") : "Shown on the map: paths and roads OpenStreetMap has between them, an estimate."}</span>${offFacts(k)}</small></div>`;
  }
  async function linkStart(h) {
    const a = h && h.linkAt;
    if (!a) return;
    const id = a.id, live = () => h.link && h.link.id === id && h.link.busy;
    const done = (k) => { if (!live()) return; h.link = { id, ...k }; renderHike(h); drawLink(); };
    if (a.gap > OFF_MAX_M) { h.link = { id, fail: "far" }; renderHike(h); return; }
    h.link = { id, busy: true }; renderHike(h);
    const ok = window.tfRiskOk ? await window.tfRiskOk("offtrail") : true;
    if (!ok) { if (live()) { h.link = null; renderHike(h); } return; }
    done(await offWay(a.from, a.to));
  }
  function drawLink() {
    linkLayer.clearLayers();
    const k = isHike() ? linkOf(cur) : null;
    renderKey();
    if (!k) return;
    k.runs.forEach((x) => linkLayer.addLayer(L.polyline(x.pts, { renderer: planRend, pane: "hikePlan", color: "#fff", weight: 8, opacity: 0.9, interactive: false })));
    k.runs.forEach((x) => linkLayer.addLayer(L.polyline(x.pts, x.kind === "off" ? { renderer: planRend, pane: "hikePlan", color: OFF_C, weight: 4, opacity: 1, interactive: false, dashArray: "8 7", lineCap: "butt" }
      : { renderer: planRend, pane: "hikePlan", color: "#495057", weight: 4, opacity: 1, interactive: false, lineCap: "round" })));
  }
  // The whole route's numbers: the trails (4 km/h plus 1 h for every 500 m up) and the off-trail stretch (its own time,
  // from the ground and the slope).
  const offOf = (r) => (r && r.off && r.off.runs ? r.off : null);
  function planTotals(r) {
    const o = offOf(r);
    return { km: r.km + (o ? o.m / 1000 : 0), up: r.up + (o ? o.up : 0), down: r.down + (o ? o.down : 0), h: r.km / 4 + r.up / 500 + (o ? o.h : 0),
      // The off-trail heights (terrain tiles) shifted to meet the route's own (the route server's), so the profile has no step.
      el: o && r.el.length && o.el.length ? r.el.concat(o.el.map((x) => x - o.el[0] + r.el[r.el.length - 1])) : r.el };
  }
  const planLines = (r) => { const o = offOf(r); return o ? [r.line, ...o.runs.map((x) => x.pts)] : [r.line]; };
  function offHtml(r) {
    const o = r.off;
    if (!o) return "";
    const end = `The trails on the map end ${fmt10(o.gap)} from your last point`;
    if (o.busy) return `<p class="hk-note">${end}: estimating the last stretch over the ground…</p>`;
    if (o.ask) return `<div class="hk-warn"><b>${end}</b><small>No trail on the map reaches it.</small></div><div class="hk-row"><button type="button" class="hk-pill" data-pl="off">${svg(IC.plan, 16)}Estimate the last stretch</button></div>`;
    if (o.fail) return `<div class="hk-warn"><b>${end}</b><small>${offFail(o.fail)}</small></div>`;
    const ground = o.what.length ? ` (${o.what.join(", ")})` : "";
    const head = o.offM < 10 ? `Last ${fmt10(o.m)} on paths the route server doesn't use` : o.offM >= o.m * 0.9 ? `Last ${fmt10(o.m)} off trail${ground}` : `Last ${fmt10(o.m)}: about ${fmt10(o.offM)} off trail${ground}`;
    return `<div class="hk-warn"><b>${esc(head)}</b><small><span>${o.offM >= 10 ? offWhy(o, "Solid") : "From OpenStreetMap's paths and the terrain heights: an estimate."}</span>${offFacts(o)}</small></div>`;
  }
  function drawPlan() {
    planLayer.clearLayers();
    renderKey();
    if (!isHike()) return;
    if (plan.route) {
      // No doubling back (noback.js, alex 2026-11-05 "everywhere"): what still turns round on itself goes to the error list.
      // Out and back to a point the person put in is their own route: kept at the route server's place for it (alex's
      // computer, 2026-12-02 5:46 PM: an 822 m out and back to a point put in off the trail was sent as an error).
      if (window.tfNoBack) window.tfNoBack.check("Plan a hike", plan.route.line, { stops: plan.pts, keep: plan.route.ends || [] });
      planLayer.addLayer(L.polyline(plan.route.line, { renderer: planRend, pane: "hikePlan", color: "#fff", weight: 9, opacity: 0.9, interactive: false }));
      planLayer.addLayer(L.polyline(plan.route.line, { renderer: planRend, pane: "hikePlan", color: PLAN_C, weight: 5, opacity: 1, interactive: false, lineCap: "round" }));
      // The last stretch: off trail dashed orange (as Fishing's walk in), trails it found solid. Native 3D draws dashes too.
      const o = offOf(plan.route);
      if (o) {
        o.runs.forEach((x) => planLayer.addLayer(L.polyline(x.pts, { renderer: planRend, pane: "hikePlan", color: "#fff", weight: 9, opacity: 0.9, interactive: false })));
        o.runs.forEach((x) => planLayer.addLayer(L.polyline(x.pts, x.kind === "off" ? { renderer: planRend, pane: "hikePlan", color: OFF_C, weight: 5, opacity: 1, interactive: false, dashArray: "8 7", lineCap: "butt" }
          : { renderer: planRend, pane: "hikePlan", color: PLAN_C, weight: 5, opacity: 1, interactive: false, lineCap: "round" })));
      }
    }
    if (plan.on && plan.end && !plan.pts.length) planLayer.addLayer(L.circleMarker(plan.end, { renderer: planRend, pane: "hikePlan", radius: 6, color: "#fff", weight: 2, fillColor: "#d6336c", fillOpacity: 1, interactive: false }));
    if (plan.on || plan.route) plan.pts.forEach((p, i) => planLayer.addLayer(L.circleMarker(p, { renderer: planRend, pane: "hikePlan", radius: i === 0 ? 8 : 6, color: "#fff", weight: 2, fillColor: i === 0 ? "#2f9e44" : "#d6336c", fillOpacity: 1, interactive: false })));
  }
  function renderPlan() {
    renderBar();
    const el = $("hkPlan"), r = plan.route, upto = store.get("hikeUpto", 3);
    const head = `<header>${svg(IC.plan)}<h3>Plan a hike</h3>${closeX("hkPlan")}</header>`;
    const chips = `<div class="hk-row" role="group" aria-label="Trails up to">${UPTO.map((u) => `<button type="button" class="hk-pill${u.k === upto ? " on" : ""}" data-upto="${u.k}">Up to ${esc(u.label.toLowerCase())}</button>`).join("")}</div>`;
    let body = "";
    if (!plan.pts.length) body = `<p class="hk-note">${plan.on ? plan.end ? "Tap the map where you start: the route ends at the crag. It follows the footpaths and hiking trails." : "Tap the map where you start, then where you want to go. The route follows the footpaths and hiking trails." : "Tap Plan to start."}</p>`;
    else if (plan.pts.length === 1) body = `<p class="hk-note">Start set. Now tap where you want to go (a summit, a lake, a hut).</p>`;
    if (plan.busy) body += `<p class="hk-note">Finding the way along the trails…</p>`;
    if (plan.err) body += `<div class="hk-warn bad"><b>${esc(plan.err)}</b></div>`;
    if (r) {
      const tot = planTotals(r), o = offOf(r), t = r.top;
      body += `<div class="hk-row"><span class="hk-fact">${fmtKm(tot.km)}</span><span class="hk-fact">up ${fmtM(tot.up)}</span>${r.saved ? "" : `<span class="hk-fact">down ${fmtM(tot.down)}</span>`}<span class="hk-fact">about ${fmtH(tot.h)}</span>${o && o.offM >= 10 ? `<span class="hk-fact" style="color:${OFF_C}">${fmt10(o.offM)} off trail</span>` : ""}</div>
        ${tot.el.length > 3 ? profileSvg(tot.el, tot.km) : ""}
        ${r.hi > -Infinity ? `<p class="hk-note"><span>Highest point ${fmtM(o && tot.el.length ? Math.max(r.hi, ...tot.el) : r.hi)}.</span> <span>Time: 4 km/h plus 1 h for every 500 m up; add breaks.</span>${o ? " <span>Off trail: slower, by the ground and slope.</span>" : ""}</p>` : ""}
        ${offHtml(r)}
        ${t === "loading" ? `<p class="hk-note">Checking the snow at the top…</p>` : t ? `<div class="hk-warn ${t.snow >= 0.1 ? "bad" : t.snow > 0 || t.fall >= 1 ? "" : "ok"}">${svg(IC.snow, 14)} <b>${t.snow >= 0.01 ? `About ${Math.round(t.snow * 100)} cm of snow at the top now` : t.fall >= 1 ? `${Math.round(t.fall)} cm of snow coming at the top` : "Little or no snow at the top"}</b><small>Weather model, not a trail report${t.sunset ? ` · sunset ${hm(t.sunset)}` : ""}</small></div>` : ""}${avyLineOf(r.avy, r.hi > -Infinity ? { hi: o && tot.el.length ? Math.max(r.hi, ...tot.el) : r.hi } : null)}
        <label class="hk-note" style="display:flex;gap:6px;align-items:center">Name <input id="hkPlanName" maxlength="60" value="${esc(plan.name)}" placeholder="My hike" style="flex:1;font:inherit;padding:6px 8px;border-radius:8px;border:1px solid var(--line);background:var(--panel);color:var(--fg)"></label>`;
    }
    const btns = `<div class="hk-row">
      ${plan.pts.length ? `<button type="button" class="hk-pill" data-pl="undo">Undo</button><button type="button" class="hk-pill" data-pl="loop">Back to the start</button><button type="button" class="hk-pill" data-pl="clear">Clear</button>` : ""}
      ${r ? `<button type="button" class="hk-pill go" data-pl="save">${svg(IC.star, 16)}${plan.id ? "Saved" : "Save"}</button><button type="button" class="hk-pill go" data-pl="follow">${svg(IC.play, 16)}Follow it</button><button type="button" class="hk-pill" data-pl="gpx">GPX file</button>` : ""}
      ${plan.on ? "" : `<button type="button" class="hk-pill" data-pl="edit">Add points</button>`}${plan.id ? `<button type="button" class="hk-pill" data-pl="del">Delete</button>` : ""}</div>`;
    el.innerHTML = head + chips + body + btns + `<p class="hk-note">${r && r.local ? "<span>Found on your phone along the trails on the map (the route server didn't answer).</span> <span>Check the route on the map: a path on the map isn't always a trail on the ground.</span>" : "Routing: Valhalla on OpenStreetMap. Check the route on the map: a path on the map isn't always a trail on the ground."}${offOf(r) ? " <span>Off-trail part: Trail Finder's estimate from AWS Terrain Tiles heights and OpenStreetMap's ground cover (OpenFreeMap).</span>" : ""}</p>`;
    if (r && window.tfRiskLine) el.insertAdjacentHTML("beforeend", window.tfRiskLine());
    cardDrawn("plan", el, plan);
  }
  $("hkPlan").addEventListener("input", (e) => { if (e.target.id === "hkPlanName") plan.name = e.target.value; });
  $("hkPlan").addEventListener("click", (e) => {
    const u = e.target.closest("[data-upto]");
    if (u) { store.set("hikeUpto", +u.dataset.upto); routePlan(); return; }
    const b = e.target.closest("[data-pl]"); if (!b) return;
    const a = b.dataset.pl;
    if (a === "undo") { plan.pts.pop(); plan.id = null; routePlan(); drawPlan(); }
    else if (a === "clear") { plan.pts = []; plan.end = null; plan.route = null; plan.id = null; plan.name = ""; plan.seq++; plan.busy = false; plan.err = ""; renderPlan(); drawPlan(); }
    else if (a === "loop" && plan.pts.length > 1) planAdd(L.latLng(plan.pts[0]));
    else if (a === "edit") setPlanning(true);
    else if (a === "off" && plan.route) offStretch(plan.seq, true);
    else if (a === "save") savePlan();
    else if (a === "follow" && plan.route && window.tfRide && window.tfRide.follow) { setPlanning(false); const o = offOf(plan.route);
      window.tfRide.follow(planLines(plan.route), plan.name || "your hike", o ? [{ name: plan.name || "Trails", color: PLAN_C, lvl: "", kind: "pick", pts: plan.route.line },
        ...o.runs.map((x) => ({ name: x.kind === "off" ? "Off trail" : "Trail", color: x.kind === "off" ? OFF_C : PLAN_C, lvl: "", kind: x.kind === "off" ? "gap" : "pick", pts: x.pts }))] : undefined); }
    else if (a === "gpx") gpxOut();
    else if (a === "del" && plan.id) {
      if (window.tfAccount && window.tfAccount.gone) window.tfAccount.gone("hikePlans", plan.id);
      store.set("hikePlans", plans().filter((x) => x.id !== plan.id));
      plan.pts = []; plan.end = null; plan.route = null; plan.id = null; plan.name = ""; plan.seq++; plan.busy = false; plan.err = ""; renderPlan(); drawPlan();
      if (!$("hkSaved").hidden) renderSaved();
    }
  });
  function savePlan() {
    const r = plan.route; if (!r) return;
    const id = plan.id || "p" + Date.now().toString(36);
    const n = (plan.name || "").trim() || `Hike of ${fmtKm(planTotals(r).km)}`;
    const tot = planTotals(r), all = planLines(r).flat();
    const keep = all.filter((p, i) => i % 2 === 0 || i === all.length - 1).map((p) => [+p[0].toFixed(5), +p[1].toFixed(5)]);
    const trailN = offOf(r) ? Math.ceil(r.line.length / 2) : 0;   // the trail part's points in keep (every other point)
    const item = { id, n, pts: plan.pts, line: keep, km: +tot.km.toFixed(2), up: Math.round(tot.up), at: Date.now(), ...(trailN ? { trailN } : {}) };
    store.set("hikePlans", [item, ...plans().filter((x) => x.id !== id)].slice(0, 100));
    plan.id = id; plan.name = n;
    renderPlan();
    window.tfHappy && window.tfHappy("hike plan");
    if (!$("hkSaved").hidden) renderSaved();
  }
  function loadPlan(r) {
    plan.pts = r.pts.slice(); plan.name = r.n; plan.err = "";
    // A saved off-trail stretch (after trailN points) is drawn again once the route comes back, not as a trail meanwhile.
    plan.route = { line: r.trailN ? r.line.slice(0, r.trailN) : r.line, el: [], km: r.km, up: r.up || 0, down: 0, hi: -Infinity, hiAt: r.line[0], top: null, saved: true };   // saved: the way down wasn't kept, so the card leaves it out
    plan.id = r.id;
    plan.on = false; document.body.classList.remove("hk-planning");
    map.fitBounds(L.latLngBounds(r.line), { padding: [30, 30], maxZoom: 15 });
    renderPlan(); showCard($("hkPlan")); drawPlan();
    // Fresh heights and snow. Only while this plan is still the one open: Clear (or Delete) tapped before the route came
    // back left "Tap Plan to start." with a Delete button that removed the saved plan (Fable bug hunt 2026-12-25).
    const seq = plan.seq + 1;
    routePlan(plan.route).then(() => { if (plan.seq !== seq || !plan.route) return; plan.id = r.id; renderPlan(); });
  }
  function gpxOut() {
    const r = plan.route; if (!r) return;
    const n = plan.name || "Hike";
    const x = (s) => esc(s);
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Trail Finder" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${x(n)}</name></metadata><trk><name>${x(n)}</name><trkseg>${planLines(r).flat().map((p) => `<trkpt lat="${p[0]}" lon="${p[1]}"/>`).join("")}</trkseg></trk></gpx>`;
    const file = `${n.replace(/[^\w\- ]+/g, "").trim() || "hike"}.gpx`;
    const blob = new Blob([gpx], { type: "application/gpx+xml" });
    try {
      const f = new File([blob], file, { type: "application/gpx+xml" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f], title: n }).catch(() => {}); return; }
    } catch {}
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ---------- where to hike today ----------
  // The hikes (1 to 40 km) within 25 km of the middle of the map, nearest 24: the highest point of each (Open-Meteo
  // elevation, 8 points spread along it), the snow on the ground and the weather up there now (Open-Meteo, one ask for
  // all of them) and the closures and wildfires near each (warningsNear). Snow-free and open first, then snow up high,
  // then the ones to check first. Kept 30 minutes.
  let todaySeq = 0;
  const todayCache = new Map();   // hike id -> { at, hi, snow, t, pop, warn }
  // The nearest hikes to c (1 to 40 km long, within 25 km): Where to hike today, and the Today card (today.js).
  // Real hikes first (graded or a signed hiking route, not a bike trail), nearest first within each (Hiking review
  // 2026-12-01, upgrade 3: Today near Whistler was mostly bike trails and valley paths).
  const todayList = (c) => [...hikes.values()].filter((h) => !hid(h) && h.km >= 1 && h.km <= 40).map((h) => ({ h, d: kmTo(h.c, c), t: tierOf(h) })).filter((x) => x.d <= 25)
    .sort((a, b) => a.t - b.t || a.d - b.d).slice(0, 24).map((x) => x.h);
  // The snow and weather at the top of each hike, kept 30 minutes. Throws when the weather can't be read.
  async function fillToday(list) {
    const todo = list.filter((h) => { const t = todayCache.get(h.id); return !t || Date.now() - t.at > 30 * 60000; });
    if (!todo.length) return;
    const pts = [];
    todo.forEach((h, i) => { const all = h.ways.flatMap((w) => w.g); sample(all, Math.min(8, Math.max(2, all.length))).forEach((p) => pts.push({ i, p })); });
    let el2 = [];
    try {
      for (let k = 0; k < pts.length; k += 100) {
        const part = pts.slice(k, k + 100);
        const j = await getJ(`https://api.open-meteo.com/v1/elevation?latitude=${part.map((x) => x.p[0].toFixed(4)).join(",")}&longitude=${part.map((x) => x.p[1].toFixed(4)).join(",")}`);
        el2.push(...(j.elevation || []));
      }
    } catch (e) {
      // The height service refused or there is no signal: the terrain tiles, as on the hike card (Fable bug hunt
      // 2026-12-10: Today stopped at "the weather service is busy" while the cards still had heights).
      el2 = await demHeights(pts.map((x) => x.p));
      if (!el2.length) throw e;
    }
    const tops = todo.map(() => ({ hi: -Infinity, lo: Infinity, at: null }));
    pts.forEach((x, k) => { const m = el2[k]; if (m != null && m > tops[x.i].hi) { tops[x.i].hi = m; tops[x.i].at = x.p; } if (m != null && m < tops[x.i].lo) tops[x.i].lo = m; });
    const ok = tops.map((t, i) => ({ t, h: todo[i] })).filter((x) => x.t.at);
    const q = new URLSearchParams({ latitude: ok.map((x) => x.t.at[0].toFixed(3)).join(","), longitude: ok.map((x) => x.t.at[1].toFixed(3)).join(","), elevation: ok.map((x) => Math.round(x.t.hi)).join(","),
      hourly: "snow_depth,temperature_2m,precipitation,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm", daily: "precipitation_probability_max",
      past_days: "2", forecast_days: "1", timezone: "auto" });
    let wxs = await wxGet(`https://api.open-meteo.com/v1/forecast?${q}`);   // the middle of three models (wxcheck.js)
    if (!Array.isArray(wxs)) wxs = [wxs];
    const warns = await Promise.all(ok.map((x) => warningsNear(x.h, hikeParks(x.h)).catch(() => [])));
    ok.forEach((x, i) => {
      const w = wxs[i] || {}, hr = w.hourly || { time: [] }, off = (w.utc_offset_seconds || 0) * 1000, ms = (t) => Date.parse(t + ":00Z") - off;
      let at = hr.time.findIndex((t) => ms(t) > Date.now());
      at = at < 0 ? Math.max(0, hr.time.length - 1) : Math.max(0, at - 1);   // after the day's last hour: that hour, not the first of two days ago
      const today = new Date(Date.now() + off).toISOString().slice(0, 10), di = w.daily && w.daily.time ? w.daily.time.indexOf(today) : -1;
      const rain2 = hr.precipitation ? hr.time.reduce((s, t, k) => (ms(t) > Date.now() - 2 * 864e5 && ms(t) <= Date.now() ? s + (hr.precipitation[k] || 0) : s), 0) : null;
      const lo24 = hr.temperature_2m ? Math.min(...hr.time.map((t, k) => (ms(t) > Date.now() - 864e5 && ms(t) <= Date.now() + 864e5 ? hr.temperature_2m[k] : Infinity)).filter((v) => v != null)) : null;
      const sm = ["soil_moisture_0_to_1cm", "soil_moisture_1_to_3cm", "soil_moisture_3_to_9cm"].map((k) => (hr[k] ? hr[k][at] : null));
      todayCache.set(x.h.id, { at: Date.now(), hi: x.t.hi, lo: x.t.lo, snow: hr.snow_depth && hr.snow_depth[at] != null ? hr.snow_depth[at] : null,   // no value for the hour: not read, never "no snow"
        t: hr.temperature_2m ? hr.temperature_2m[at] : null,
        pop: di >= 0 && w.daily.precipitation_probability_max && w.daily.precipitation_probability_max[di] != null ? Math.round(w.daily.precipitation_probability_max[di]) : null, warn: warns[i] || [],
        rain2, lo24: isFinite(lo24) ? lo24 : null, hot: (() => { const l = (hr.temperature_2m || []).slice(-24).filter((v) => v != null); return l.length ? Math.max(...l) : null; })(), /* today's warmest hour up top: rain or snow */ soil: sm.every((v) => v != null) ? 0.5 * sm[0] + 0.3 * sm[1] + 0.2 * sm[2] : null });
    });
  }
  async function openToday() {
    const el = $("hkToday"), seq = ++todaySeq;
    const head = `<header>${svg(IC.today)}<h3>Where to hike today</h3>${closeX("hkToday")}</header>`;
    showCard(el);
    if (map.getZoom() < MIN_ZOOM) { el.innerHTML = head + `<p class="hk-note">Zoom in to a valley or a town: Today ranks the hikes around the middle of the map.</p>`; return; }
    const c = [map.getCenter().lat, map.getCenter().lng];
    const list = todayList(c);
    if (!list.length) { el.innerHTML = head + `<p class="hk-note">${pending() > 0 ? "Still finding the hikes here: try again in a moment." : "No hikes of 1 km or more near the middle of the map."}</p>`; return; }
    el.innerHTML = head + `<p class="hk-note">Checking the snow and weather at the top of ${list.length} hikes near here…</p>`;
    try { await fillToday(list); } catch {
      if (seq !== todaySeq) return;
      if (!list.some((h) => todayCache.has(h.id))) { el.innerHTML = head + `<p class="hk-note">${navigator.onLine ? "The weather service is busy: tap Today again in a minute." : "No signal: Today needs a connection."}</p>`; return; }
    }
    if (seq !== todaySeq) return;
    renderToday(list, head);
  }
  // Each hike's group: a closure, warning or fire near it first ("check"), then snow up top, else neither found.
  // Snow from 1 cm, the same as the trail's own line (trailCond): 2 cm of snow listed under "No snow" said two things
  // at once (deep phone test 2026-11-21).
  const snowCm = (t) => (t.snow != null ? Math.round(t.snow * 100) : 0);
  const todayState = (t) => (t.warn.some((w) => w.bad) ? "check" : t.snow != null && Math.round(t.snow * 100) >= 1 ? "snow" : "good");
  // The ground up top today, an estimate (alex 2026-11-19: "you can go hike when there is snow ... make sure the user
  // knows and maybe add the trail condition"): snow on the ground (snow depth), ice likely (wet in the last 2 days and
  // freezing within a day), mud likely, damp (prime) or firm, from the soil moisture in the top 9 cm on the same
  // 0.08 to 0.42 m³/m³ scale as the MTB loam (40 to 59 = damp, 60 and up = wet). Middle of three weather models.
  function trailCond(t) {
    const cm = t.snow != null ? Math.round(t.snow * 100) : null;
    if (cm >= 1) return `Snow on the ground, about ${cm} cm`;
    if (t.lo24 != null && t.lo24 <= 0 && t.rain2 != null && t.rain2 >= 1) return "Ice likely (wet, then freezing)";
    const idx = t.soil != null ? Math.round((t.soil - 0.08) / 0.34 * 100) : null;
    if ((idx != null && idx >= 60) || (t.rain2 != null && t.rain2 >= 15)) return "Mud likely";
    if ((idx != null && idx >= 40) || (t.rain2 != null && t.rain2 >= 3)) return "Damp ground likely";
    if (idx != null || t.rain2 != null) return "Firm ground likely, little recent rain";
    return "";
  }
  const todayBits = (h, t) => {
    const bad = t.warn.find((w) => w.bad);
    return [GRADES[h.g].label, fmtKm(h.km), `top ${fmtM(t.hi)}`, t.t != null ? `${Math.round(t.t)}°C up top` : "", t.pop >= 50 && t.t != null ? `${wetWord(t.hot != null ? t.hot : t.t).toLowerCase()} ${t.pop}%` : "",
      bad ? bad.text : ""].filter(Boolean);
  };
  // The Today card (today.js): the nearest hikes to the middle of the map, snowy ones too (their line says so), the ones
  // with a closure, warning or fire near them last.
  async function todayPicks(n = 3) {
    if (map.getZoom() < MIN_ZOOM) return null;
    const c = [map.getCenter().lat, map.getCenter().lng], list = todayList(c);
    if (!list.length) return [];
    try { await fillToday(list); } catch {}
    const order = { good: 0, snow: 1, check: 2 };
    return list.map((h) => ({ h, t: todayCache.get(h.id) })).filter((x) => x.t)
      .sort((a, b) => order[todayState(a.t)] - order[todayState(b.t)] || snowCm(a.t) - snowCm(b.t) || kmTo(a.h.c, c) - kmTo(b.h.c, c)).slice(0, n)
      .map(({ h, t }) => ({ name: h.name, lat: h.c[0], lon: h.c[1], d: kmTo(h.c, c), why: [trailCond(t), todayBits(h, t).join(" · ")], open: () => { toPanel(); openHike(h.id, true); } }));
  }
  function renderToday(list, head) {
    const rows = list.map((h) => ({ h, t: todayCache.get(h.id) })).filter((x) => x.t);
    const state = ({ t }) => todayState(t);
    const groups = { good: [], snow: [], check: [] };
    rows.forEach((r) => groups[state(r)].push(r));
    const c = [map.getCenter().lat, map.getCenter().lng];
    Object.values(groups).forEach((g) => g.sort((a, b) => kmTo(a.h.c, c) - kmTo(b.h.c, c)));
    // Winter (upgrade 3): least snow first, so the hikes with a few centimetres come before the deep ones.
    groups.snow.sort((a, b) => snowCm(a.t) - snowCm(b.t) || kmTo(a.h.c, c) - kmTo(b.h.c, c));
    const row = ({ h, t }) => {
      const bits = todayBits(h, t);
      return `<li><button type="button" data-hike="${esc(h.id)}"><span class="hk-dot" style="--c:${GRADES[h.g].c}"></span><b>${esc(h.name)}</b><small>${((cd) => (cd ? `<span>${esc(cd)}</span> · ` : ""))(trailCond(t))}<span>${esc(bits.join(" · "))}</span></small><em>${fmtKm(kmTo(h.c, c))}</em></button></li>`;
    };
    const sec = (k, title, color, sub) => groups[k].length ? `<p class="hk-today-h" style="color:${color}">${esc(title)} (${groups[k].length})</p>${sub ? `<p class="hk-note">${esc(sub)}</p>` : ""}<ul class="hk-list">${groups[k].slice(0, 12).map(row).join("")}</ul>` : "";
    const d = wx && wx.days[0];
    $("hkToday").innerHTML = head
      + (d ? `<p class="hk-note">Here today: ${Math.round(d.min)} to ${Math.round(d.max)}°C${d.pop != null ? `, ${wetWord(d.max).toLowerCase()} ${d.pop}%` : ""}${d.line != null ? `, ${esc(lineWord(d.line))}` : ""}${d.sunset ? `, sunset ${hm(d.sunset)}` : ""}${wx.check && wx.check.saved ? ` ${window.tfWx.nowSrc(wx)}` : ""}</p>` : "")
      + sec("good", "No snow or closures found today", "#495057", "Snow and trail condition: estimates from weather models; closures, warnings and fires from the feeds the app reads. Not a trail report.")
      + sec("snow", "Snow on the trail", "#1c7ed6", "Least snow first. Snow from a weather model, not a trail report.")
      + sec("check", "Check first", "#c92a2a", "A closure, warning or wildfire is reported near these: tap one for the details.")
      + `<p class="hk-note">Nearest ${list.length} hikes within 25 km of the middle of the map. Move the map and tap Today again for another area.</p>`;
  }
  $("hkToday").addEventListener("click", (e) => { const b = e.target.closest("[data-hike]"); if (b) openHike(b.dataset.hike, true); });

  // ---------- passes (all of Canada) ----------
  function renderPasses() {
    const list = [PASSES.pc, PASSES.bcday, PASSES.kan, PASSES.sepaq, PASSES.on];
    $("hkPasses").innerHTML = `<header>${svg(IC.pass)}<h3>Parks and passes in Canada</h3>${closeX("hkPasses")}</header>
      ${list.map((p) => `<div class="hk-warn"><b>${esc(p.name)}</b><small>${esc(p.what)} <a href="${esc(p.url)}" target="_blank" rel="noopener">Check</a></small></div>`).join("")}
      <p class="hk-note">Tap a hike and its card says which park it's in and the pass it needs. Rules and prices change every season: the park's own page is the final word.</p>`;
  }

  // ---------- buttons ----------
  pane.querySelectorAll(".hk-actions").forEach((row) => row.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const a = b.dataset.act;
    if (a === "today") { if (!wx) loadWx(); openToday(); }
    else if (a === "list") showCard($("hkListCard"));
    else if (a === "snow") { renderSnow(); showCard($("hkSnow")); if (!wx) loadWx(); }
    else if (a === "pass") { renderPasses(); showCard($("hkPasses")); }
    else if (a === "plan") { setPlanning(!plan.on || $("hkPlan").hidden); }
    else if (a === "saved") renderSaved();
  }));
  $("hkNow").addEventListener("click", () => { renderSnow(); showCard($("hkSnow")); });
  $("hkPassBtn").addEventListener("click", () => { renderPasses(); showCard($("hkPasses")); });

  // ---------- for other scripts ----------
  window.tfHike = {
    openLog,
    hub(what) {   // index.html's Saved page: My hikes, Saved hikes
      const t = document.querySelector('#tabbar [data-nav="hike"]');
      if (phone() && t && t.getAttribute("aria-current") !== "true") t.click();
      if (what === "log") openLog(); else if (what === "saved") renderSaved(); else if (what === "today") openToday(); else if (what === "plan") setPlanning(true);
    },
    hikeParks, onTrail, warningsNear, hikesNear, bikeOf, oldBikes, todayPicks, trailCond, climbOf, seasonClosed, levelOf, avyLineOf, mainLine: (h) => mainLine(h, shapeOf(h)), zoneParks, savedParks, passFor,
    placeKind, climbFacts,   // the phone test reads them (climbing crags, 2026-12-01)
    photosOf: hikePhotos, placePhotosOf: placePhotos, photoHtml: hikePhHtml,   // the phone test reads them (wrong photos by name, 2026-12-06)
    // The Today card (today.js): a saved hike on the map with its card open (or just the map there, if its trails aren't loaded).
    // Ask in plain words (ask.js, Hiking review upgrade 6): the hikes within r km of c that are loaded, real hikes only
    // (1 km or more, not a bike trail), with what is along each; busy while trails are still loading there.
    near: (c, r, withKinds) => [...hikes.values()].filter((h) => !hid(h) && h.name && h.km >= 1 && tierOf(h) < 2 && kmTo(h.c, c) <= r).map((h) => ({
      id: h.id, name: h.name, t: tierOf(h), g: h.g, grade: GRADES[h.g].label, km: h.km, shape: shapeOf(h).kind, d: kmTo(h.c, c), c: h.c, from: h.gFrom ? h.gFrom.by : "",
      kinds: withKinds ? [...new Set(alongHike(h).map((p) => p.k))] : [] })),   // what's along: only when the question names one (it reads every place)
    // Ask (ask.js): the top and low end and the snow at the top of these hikes, from Where to hike today's read (kept
    // 30 minutes). A hike whose weather couldn't be read is left out.
    tops: async (ids) => { const list = ids.map((i) => hikes.get(i)).filter(Boolean).slice(0, 24); try { await fillToday(list); } catch {}
      return new Map(list.filter((h) => todayCache.has(h.id)).map((h) => { const t = todayCache.get(h.id); return [h.id, { hi: t.hi, lo: isFinite(t.lo) ? t.lo : null, cm: t.snow != null ? Math.round(t.snow * 100) : null, cond: trailCond(t), at: t.at }]; })); },
    named: (q) => { const k = fold(q); return !!k && [...hikes.values()].some((h) => h.name && fold(h.name) === k); },
    busy: () => pending() > 0,
    open: (id) => { if (!hikes.has(id)) return false; toPanel(); openHike(id, true); return true; },
    openSaved: (id, c) => { toPanel(); if (!hikes.has(id)) { map.setView(c, 14); return; } openHike(id, true); },
  };

  // The hike trip (hike-trip.js, on trip-core.js): the places, hikes, planned hikes, weather and park rules it builds from.
  window.tfHike.trip = {
    ACC, PLACES, svg, IC, GRADES, kmTo, placeFacts,
    place: (id) => places.get(id) || null,
    // Huts, shelters and campsites (or any kinds) within km of ll that the map has loaded, nearest first.
    placesNear: (ll, km, kinds) => [...places.values()].filter((p) => kinds.includes(p.k) && p.n).map((p) => ({ p, d: kmTo(ll, p.ll) })).filter((x) => x.d <= km).sort((a, b) => a.d - b.d),
    allPlaces: () => [...places.values()],
    openPlace: (id) => { toPanel(); openPlace(id); },
    noNight, clubOf, huts: loadHuts, hutsIn: () => !!hutList,
    club: (p) => loadHuts().then(() => clubOf(p)),
    hike: (id) => hikes.get(id) || null,
    openHike: (id) => { if (!hikes.has(id)) return false; toPanel(); openHike(id, true); return true; },
    hikeItem: (h) => ({ rid: h.id, name: h.name, label: GRADES[h.g].label, ls: h.ways.map((w) => w.g), c: h.c }),
    // The hike being planned as a line for the trip (saved to Saved first, so the trip keeps its id).
    planItem: () => { const r = plan.route; if (!r || !r.line || r.line.length < 2) return null; if (!plan.id) savePlan(); return { tour: plan.id, name: plan.name || "My hike", ls: planLines(r) }; },
    planOn: () => plan.on,
    plan: (from) => { plan.pts = from ? [[+from[0].toFixed(5), +from[1].toFixed(5)]] : []; plan.end = null; plan.route = null; plan.id = null; plan.name = ""; plan.err = ""; setPlanning(true); },
    openPlan: (id) => { const r = plans().find((x) => x.id === id); if (!r) return false; toPanel(); loadPlan(r); return true; },
    // The parks saved with the trails first (as a hike's card), the live lookup only when none is saved near the trip:
    // a trip to Garibaldi Lake said "Couldn't check which park" and "No closures or wildfires reported" while the lake's
    // own hike card listed BC Parks' notices for Garibaldi Park (Fable bug hunt 2026-12-25).
    parks: (ll) => { const s = parksBy(ll); return s ? Promise.resolve(passFor(s, ll)) : parksAt(ll).then((ps) => passFor(ps, ll)); },
    warnings: (c, names) => warningsNear({ c, name: "", ways: (names || []).map((n) => ({ t: { name: n } })) }, tripParks(c, names)),
    siteUrl,
    wx: (url) => wxGet(url),
    showCard, toPanel,
  };

  // ---------- switching sport ----------
  let moveT = 0;
  map.on("moveend", () => {
    if (!isHike()) return;
    renderList(); drawPlaces(); drawNames(); renderLayers();
    clearTimeout(moveT);
    moveT = setTimeout(() => { loadView(); loadWx(); }, 600);
  });
  function sync() {
    const on = isHike();
    applyLayers();
    if (!on) return;
    renderGrades(); draw(); renderList(); loadView(); loadWx();
  }
  window.addEventListener("tf:sport", sync);
  sync();
})();
