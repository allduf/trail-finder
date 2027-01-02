// Moto adventure (ADV and dual sport), the fifth sport in the sport menu (MTB / Skiing / Hunting / Fishing / Moto).
// winter.js owns the menu and loads this file the first time Moto is picked (the other sports never load it). It
// sets body.sport-moto (and body.sport-alt, which hides the MTB parts) and sends "tf:sport".
// alex (2026-10-26): "the best app adapted for moto adventure ride", all of Canada, every kind of bike, the rider
// enters their own bike. From the forums (ADVrider, Reddit dual sport, reviews of REVER, Gaia, onX Offroad, Calimoto,
// Kurviger): before a ride riders ask four things, can my bike get through, am I allowed to ride there, will I have
// fuel, and where do I sleep. The panel, top to bottom:
//  - Buttons: Plan a route, Day ride, ADV routes, Trips (moto-trip.js), Fuel & camp, Open a GPX or KML file.
//  - My bike: the model (weight and tank filled in from a list, or typed), tires and dirt skill. The roads, the
//    routes and the fuel range all follow it: a road's grade (1 paved to 5 very rough) against what the bike and
//    rider can do gives "good for your bike", "hard for your bike" or "too hard".
//  - Dirt today: dry, dusty, slick, muddy or snow at the spot, from the rain of the last days, the soil moisture and
//    the snow on the ground (Open-Meteo), and tomorrow's.
//  - The road you tapped: its name, surface and grade for your bike, the BC Forest Service Road record, whether you
//    can ride there (national and provincial parks, reserves, BC motor vehicle closures, Quebec zecs, First Nation
//    land, from the Hunting rules outlines), the province's rules for a plated bike, the dirt today, and the nearest
//    gas and camping.
//  - A planned route: tap points; Most dirt, Mix or Paved back roads, for your bike; distance, time, km of dirt, the
//    hardest bits for your bike, gas stops and gaps longer than your range, camping near the end; save, GPX, save
//    the route's corridor offline, and Ride it with spoken turns.
// Map: dirt roads and tracks coloured for your bike (OpenFreeMap vector tiles, streamed, so nothing big is stored
// on the site), the dirt today card, gas stations with your fuel range ring, campsites and BC rec sites, hot springs,
// moto shops, ferries, and restricted riding areas. The same on the 3D map.
// Routes and turn-by-turn words: Valhalla (the FOSSGIS server behind openstreetmap.org's directions), motorcycle
// costing. Points: ca/moto/*.json (scripts/build-moto.mjs in the nightly Canada job), else OpenStreetMap live.
(() => {
  "use strict";
  const map = window.tfLeaflet, sel = document.getElementById("sport");
  if (!map || !sel || !window.L || window.tfMoto) return;
  const store = {
    get(k, d) { try { const v = localStorage.getItem("tf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) {
      try { const s = JSON.stringify(v); if (localStorage.getItem("tf:" + k) === s) return; localStorage.setItem("tf:" + k, s); window.dispatchEvent(new Event("tf:setting")); } catch {}
    },
  };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const $ = (id) => document.getElementById(id);
  const isMoto = () => document.body.classList.contains("sport-moto");
  const phone = () => matchMedia("(max-width: 760px)").matches;
  const timeout = (ms) => (AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);
  const getJ = (url, ms = 12000, opt = {}) => fetch(url, { signal: timeout(ms), ...opt }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  // A name mapped as "None", "null" or "unnamed" is no name (alex 2026-11-05: a campground card titled "None"): the card
  // and lists then say what the place is instead.
  const realName = (s) => { s = String(s || "").trim(); return /^(none|null|undefined|n\/?a|unnamed|no name|noname|-|\?)$/i.test(s) ? "" : s; };
  const cleanName = (p) => (p && p[2] && !realName(p[2]) ? [...p.slice(0, 2), "", ...p.slice(3)] : p);
  const postJ = (url, body, ms = 30000, signal) => getJ(url, ms, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...(signal ? { signal } : {}) });
  // Day ride's questions to the public route server about surfaces, heights and riding times: three at a time at most.
  // Nothing else waits behind them (a tapped road, a route being planned or ridden).
  // A new search drops what the one before still waits for (calmDrop): its first question would come after all of them.
  let asking = 0, calmN = 0;
  const askers = [], calmNow = new Set();
  const calmFor = () => {   // the questions of one search
    const mine = calmN, old = () => { if (mine !== calmN) throw new Error("dropped"); };
    return async (url, body, ms = 30000) => {
      old();
      if (asking >= 3) await new Promise((ok, no) => askers.push({ ok, no })); else asking++;
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
      calmNow.add(ctl);
      try { old(); return await postJ(url, body, ms, ctl.signal); } finally { clearTimeout(t); calmNow.delete(ctl); const next = askers.shift(); if (next) next.ok(); else asking--; }
    };
  };
  const calmDrop = () => { calmN++; askers.splice(0).forEach((a) => a.no(new Error("dropped"))); calmNow.forEach((c) => c.abort()); };
  const kmBetween = (a, b) => map.distance(a, b) / 1000;
  const fmtKm = (k) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.km(k) : (k < 1 ? `${Math.round(k * 1000)} m` : k < 10 ? `${k.toFixed(1)} km` : `${Math.round(k).toLocaleString()} km`));
  const fmtH = (s) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
  const ACC = "#d9480f";   // the Moto accent (burnt orange)
  const VALHALLA = "https://valhalla1.openstreetmap.de";
  // Routes with no signal (moto-roads.js) from the roads in the saved offline maps, loaded the first time they're needed.
  const ROADS_SRC = "moto-roads.js" + (window.tfVer && window.tfVer["moto-roads.js"] ? `?v=${window.tfVer["moto-roads.js"]}` : (document.currentScript && new URL(document.currentScript.src).search) || "");
  let roadsLoad = null;
  const loadRoads = () => window.tfMotoRoads ? Promise.resolve(window.tfMotoRoads) : roadsLoad || (roadsLoad = new Promise((ok, no) => {
    const el = document.createElement("script"); el.src = ROADS_SRC; el.onload = () => ok(window.tfMotoRoads); el.onerror = () => { roadsLoad = null; no(new Error("moto-roads.js")); };
    document.head.append(el);
  }));
  // Rider road reports (road-reports.js, alex 2026-12-07): gates, washouts, snow and trees down, loaded with Moto.
  const RR_SRC = "road-reports.js" + (window.tfVer && window.tfVer["road-reports.js"] ? `?v=${window.tfVer["road-reports.js"]}` : (document.currentScript && new URL(document.currentScript.src).search) || "");
  let rrLoad = null;
  const RR = () => window.tfRoadReports || null;
  const loadRR = () => RR() ? Promise.resolve(RR()) : rrLoad || (rrLoad = new Promise((ok) => {
    const el = document.createElement("script"); el.src = RR_SRC; el.async = true;
    el.onload = () => { const R = RR(); if (R) R.onChange(() => { if (isMoto()) drawPoints(); }); ok(R); };
    el.onerror = () => { rrLoad = null; ok(null); };
    document.head.append(el);
  }));
  const OFM = { type: "vector", url: "https://tiles.openfreemap.org/planet" };
  const WFS = "https://openmaps.gov.bc.ca/geo/pub/wfs";
  const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];

  // ---------- icons ----------
  const svg = (d, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC = {
    file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M12 18v-6M9 15l3-3 3 3"/>',
    moto: '<circle cx="4.5" cy="17.5" r="3.5"/><circle cx="19.5" cy="17.5" r="3.5"/><path d="M19.5 17.5 16 6.5M14.5 6.5h3M17.5 11.5H21M2.5 10H10l1.5-1.5h3M4.5 17.5 9 15.5"/><rect x="9" y="12" width="5" height="4" rx="1"/>',
    plan: '<path d="M4 20c4 0 4-6 8-6s4 6 8 6"/><circle cx="4" cy="20" r="1.5"/><circle cx="20" cy="20" r="1.5"/><path d="M12 3v7M9 6l3-3 3 3"/>',
    fuel: '<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M6 9h6"/><path d="M14 11h2a2 2 0 0 1 2 2v4a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
    camp: '<path d="M3 20 12 4l9 16z"/><path d="M12 20l-3-6h6z"/>',
    drop: '<path d="M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z"/>',
    ride: '<circle cx="12" cy="12" r="9"/><path d="M10 8v8l6-4z"/>',
    road: '<path d="M8 3 4 21M16 3l4 18M12 5v2M12 11v2M12 17v2"/>',
    rules: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    warn: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18v.5"/>',
    hot: '<path d="M8 4c-1 2 1 3 0 5M12 3c-1 2 1 3 0 5M16 4c-1 2 1 3 0 5"/><path d="M3 14h18c0 4-4 7-9 7s-9-3-9-7z"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3M8 21v-7h8v7"/>',
    dl: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    loop: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
    me: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 1v3M12 20v3M1 12h3M20 12h3"/>',
    safe: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    pin: '<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    peak: '<path d="m3 20 6-11 4 6 2-3 6 8z"/><path d="m8 11 1.5 1.5L11 11"/>',
    log: '<path d="M5 3h14v18H5z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    trips: '<path d="M4 19c3-6 6 2 9-4s5-6 7-10"/><circle cx="4" cy="19" r="1.6"/><circle cx="20" cy="5" r="1.6"/>',
    cell: '<path d="M5 20v-3M9 20v-6M13 20v-9M17 20V8M21 20V4"/>',
    fly: '<path d="M2 16 22 6l-6 14-3-6z"/><path d="m13 14 9-8"/>',
  };

  // ---------- bikes ----------
  // The kind of bike sets what it can ride: base = the roughest grade (1 to 5, below) it rides well with 50/50 tires
  // and some dirt experience. Skill and tires move it one up or down.
  const TYPES = {
    street: { label: "Street or touring", sub: "Paved roads, easy gravel", base: 1, l100: 5.5 },
    big: { label: "Big ADV", sub: "Over 220 kg: R 1300 GS, 1290 Super Adventure, Africa Twin AS", base: 2, l100: 5.5 },
    mid: { label: "Mid ADV", sub: "170 to 220 kg: Ténéré 700, 890 Adventure, KLR650", base: 3, l100: 4.6 },
    light: { label: "Light dual sport", sub: "Under 170 kg: DR650, CRF300L, XR650L", base: 4, l100: 3.6 },
    enduro: { label: "Plated enduro", sub: "Under 130 kg: EXC, FE, WR, plated dirt bikes", base: 5, l100: 4.2 },
  };
  const SKILL = { new: [-1, "New to dirt"], some: [0, "Some dirt"], expert: [1, "Lots of dirt"] };
  const TIRES = { street: [-1, "Street"], "5050": [0, "50/50"], knobby: [1, "Knobby"] };
  // Year, make and model (alex 2026-10-26: "make the search by year, mark, model", then "put every model of every
  // mark"): data/moto-models.json, made by scripts/build-moto-models.py, lists every common model line by make with the
  // model years it was sold and about the maker's numbers. Each row: [model, first year, last year (0 = still made),
  // kind, kg, tank litres, L/100 km, range km for electric bikes]. The rider checks the numbers for their own bike.
  let modelsLoading = null;
  const loadModels = () => modelsLoading || (modelsLoading = getJ("data/moto-models.json", 20000).then((j) => j.makes || {}).catch(() => { modelsLoading = null; return null; }));
  const SPEC = { street: [230, 18, 5.5], big: [245, 21, 5.4], mid: [205, 17, 4.5], light: [150, 10, 3.6], enduro: [115, 8.5, 4.4] };
  const typeOfKg = (kg) => (kg > 220 ? "big" : kg >= 170 ? "mid" : kg >= 130 ? "light" : "enduro");
  let bikes = store.get("motoBikes", []);
  let bikeId = store.get("motoBike", bikes[0] && bikes[0].id);
  const bike = () => bikes.find((b) => b.id === bikeId) || bikes[0] || null;
  const DEFAULT = { id: "", name: "", type: "mid", kg: 200, tank: 16, l100: 4.6, tires: "5050", skill: "some" };
  const cur = () => bike() || DEFAULT;
  // "your Tenere 700's" with a bike set up, "a Mid ADV's" without one (ADV review 2026-12-08: cards said "your Mid ADV"
  // for a bike nobody had entered).
  const whose = (b) => `${bike() ? "your" : "a"} ${esc(b.name || TYPES[b.type].label)}'s`;
  // The same for the fuel range lines and the map key: "your estimated" only once a bike is set up (ADV bug hunt M11).
  const yourEst = () => (bike() ? "your estimated" : "a typical bike's estimated");
  // Sidecar (alex 2026-12-17, after a sidecar rider's photo on a dual sport group): a rig is about 1.5 to 1.7 m wide on
  // three wheels, so a way mapped as a path or trail (singletrack) is likely too narrow for it, and the ruts and rocks of
  // grade 4 and 5 are much harder on three wheels. A bike with a sidecar (b.sc) rides grade 3 at most, its routes go
  // around ways mapped as paths or trails (closuresOf, type "narrow"), and a road's card says when its mapped width is
  // under 2 m.
  const SIDECAR_CAP = 3, SIDECAR_W = 2;
  // Not sidewalks, pedestrian streets or cycleways: those are often mapped right beside a road, and going around one there
  // would leave out the road itself (code review 2026-12-17).
  const NARROW_USE = new Set(["path", "footway", "mountain_bike", "bridleway", "steps"]);
  const capOf = (b) => Math.max(1, Math.min(b.sc ? SIDECAR_CAP : 5, TYPES[b.type].base + SKILL[b.skill][0] + TIRES[b.tires][0]));
  const rangeOf = (b) => (b.range ? +b.range : Math.round(((+b.tank || 0) / (+b.l100 || TYPES[b.type].l100)) * 100));
  const RESERVE = 0.2;   // plan to have this much of the tank left when you reach gas
  const usable = (b) => Math.round(rangeOf(b) * (1 - RESERVE));
  const bikeLine = (b) => `${esc(TYPES[b.type].label)}${b.sc ? " · Sidecar" : ""} · ${esc(TIRES[b.tires][1])} tires · about ${rangeOf(b).toLocaleString()} km a tank`;

  // ---------- grades ----------
  // How rough a road is, 1 to 5 (after OpenStreetMap's motorcycle:scale and riders' own scales: a route is as hard as
  // its hardest part you can't go around, and rain can make it a grade or two harder).
  const GRADES = {
    1: ["Paved", "Any bike"],
    2: ["Good gravel", "Graded gravel or packed dirt: usually fine on ADV bikes"],
    3: ["Rough gravel or two-track", "Loose gravel, potholes, a rough track: easier on a light bike than a big one"],
    4: ["Rough two-track", "Rocks, ruts, sand or mud: usually ridden on light bikes by skilled riders"],
    5: ["Very rough", "Big rocks, steep, washed out or deactivated: usually only plated dirt bikes and expert riders"],
  };
  const FIT = { ok: ["Within your bike's grade", "#2f9e44"], hard: ["A grade above your bike", "#f08c00"], no: ["Well above your bike's grade", "#e03131"] };
  const fitOf = (g, cap = capOf(cur())) => (g <= cap ? "ok" : g === cap + 1 ? "hard" : "no");
  // From the full OpenStreetMap tags of a road. Returns [grade, reasons].
  function gradeOfTags(t) {
    const why = [], sf = t.surface || "", sm = t.smoothness || "", tt = t.tracktype || "", hw = t.highway || "";
    let g = /^(asphalt|paved|concrete|chipseal|paving_stones)/.test(sf) ? 1 : /^(compacted|fine_gravel)$/.test(sf) ? 2 : /^(gravel|unpaved|pebblestone)$/.test(sf) ? 2 : /^(dirt|ground|earth|grass)$/.test(sf) ? 3 : /^(sand|mud|rock|stone)$/.test(sf) ? 4 : hw === "track" ? 3 : 2;
    if (sf) why.push(`surface ${sf.replace(/_/g, " ")}`);
    if (tt) { const n = +tt.slice(5); if (n) { g = Math.max(g, n <= 2 ? 2 : n === 3 ? 3 : 4); why.push(`track grade ${n} of 5`); } }
    if (sm) {
      const s = { excellent: 1, good: 1, intermediate: 2, bad: 3, very_bad: 4, horrible: 5, very_horrible: 5, impassable: 5 }[sm];
      if (s) { g = s >= 3 ? Math.max(g, s) : Math.min(g, Math.max(s, g === 1 ? 1 : 2)); why.push(`smoothness ${sm.replace(/_/g, " ")}`); }
    }
    if (t["4wd_only"] === "yes") { g = Math.max(g, 4); why.push("marked 4x4 only"); }
    const ms = t["motorcycle:scale"];
    if (ms != null && ms !== "" && !isNaN(+ms)) { g = Math.max(1, Math.min(5, Math.round(+ms) + 1)); why.push(`motorcycle scale ${ms}`); }
    if (t["disused:highway"] || t["abandoned:highway"]) { g = 5; why.push("mapped as disused or abandoned"); }
    if (/deactivat|washed? ?out|impassable/i.test([t.note, t.description].filter(Boolean).join(" "))) { g = 5; why.push("a note says it's deactivated or washed out"); }
    return [g, why];
  }
  // From the vector map tiles, which only say paved or unpaved and the road class.
  const gradeOfTile = (p) => (p.surface === "paved" ? 1 : p.class === "track" ? 3 : 2);
  // From Valhalla's trace attributes (a planned route).
  function gradeOfEdge(e) {
    let g = { paved_smooth: 1, paved: 1, paved_rough: 1, compacted: 2, gravel: 2, dirt: 3, path: 4, impassable: 5 }[e.surface] || (e.unpaved ? 2 : 1);
    if (e.use === "track") g = Math.max(g, 3);
    if (e.max_upward_grade >= 15 && g > 1) g = Math.min(5, g + 1);
    return g;
  }

  // ---------- map layers ----------
  const LAYERS = {
    roads: { g: "Roads", label: "Dirt roads for my bike", sub: "Gravel roads and tracks coloured for your bike (zoom in)", icon: ["#2f9e44", "line"] },
    rules: { g: "Roads", label: "Restricted riding areas", sub: "Parks, reserves and motor vehicle closures from public data, may be incomplete", minZoom: 7, icon: ["#e03131", "box"] },
    crown: { g: "Roads", label: "Crown land", sub: "Public land: green, private: yellow (ON, QC, NB, NS, SK, NL; zoom in)", minZoom: 9, icon: ["#2f9e44", "box"] },
    fuel: { g: "Stops", label: "Gas stations", sub: "All of Canada", minZoom: 7, icon: ["#1971c2", "dot"] },
    range: { g: "Stops", label: "My fuel range", sub: "Estimate of how far a tank takes you, as the crow flies (with 20% left)", icon: ["#1971c2", "ring"] },
    camp: { g: "Stops", label: "Campsites, huts and rec sites", sub: "Free BC rec sites marked", minZoom: 8, icon: ["#2b8a3e", "dot"] },
    hot: { g: "Stops", label: "Hot springs", sub: "", minZoom: 7, icon: ["#e64980", "dot"] },
    shop: { g: "Stops", label: "Moto shops", sub: "Dealers and repair", minZoom: 8, icon: ["#5f3dc4", "dot"] },
    ferry: { g: "Stops", label: "Ferries", sub: "Landings, inland ferries too", on: true, minZoom: 7, icon: ["#0b7285", "dot"] },
    reports: { g: "Roads", label: "Rider road reports", sub: "Locked gates, washouts, snow, trees down. From riders, may be out of date", on: true, minZoom: 7, icon: ["#b45309", "dot"] },
    cell: { g: "Signal", label: "Cell signal on roads", sub: "Likely LTE or 5G from any carrier (ISED data). No shading: likely no signal", minZoom: 8, icon: ["#4c6ef5", "box"] },
  };
  const GROUPS = ["Roads", "Stops", "Signal"];
  const VIEWS = {
    roads: { label: "Roads", sub: "for my bike", layers: ["roads", "rules", "fuel", "ferry"] },
    stops: { label: "Fuel & camp", sub: "range, sleep", layers: ["roads", "fuel", "range", "camp", "hot", "ferry", "crown"] },
    rules: { label: "Rules", sub: "riding access", layers: ["roads", "rules", "crown"] },
  };
  // The "Mud and dust today" squares layer is gone (alex 2026-11-08: not relevant); the Dirt today card stays.
  // First-open set (alex 2026-12-08, his Layers on the computer): Rider road reports and Ferries here, plus Forest roads and
  // Closures and warnings (index.html, closures.js keep ADV's own on/off for those). Every device got it once ("Reset everyone
  // once"): a new key, motoLayers2, so the old saved sets are left behind and a set saved after it syncs between devices as usual.
  const FIRST = Object.keys(LAYERS).filter((k) => LAYERS[k].on);
  let shown = new Set(store.get("motoLayers2", FIRST).filter((k) => LAYERS[k]));
  // The layers that colour the whole ground: one at a time (window.tfOneGround, winter.js).
  const GROUND = ["crown", "cell"];
  if (window.tfOneGround(shown, null, GROUND).length) store.set("motoLayers2", [...shown]);

  // ---------- look ----------
  const css = document.createElement("style");
  css.textContent = `
body:not(.sport-moto) #motoPane, body:not(.sport-moto) .lm-moto, body:not(.sport-moto) .mt-mapkey, body:not(.sport-moto) .mt-planbar { display: none !important; }
body.sport-moto .leaflet-allTrails-pane, body.sport-moto .leaflet-boxTrails-pane, body.sport-moto .leaflet-newTrails-pane, body.sport-moto .leaflet-onewayArrows-pane,
body.sport-moto .leaflet-ridesPane-pane { display: none; }
.lm-moto { display: flex; flex-direction: column; }
.lm-moto .mt-group { margin: 0; font-size: .66rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); padding-top: 6px; }
:is(#motoPane, .lm-moto) .mt-layer { display: grid; grid-template-columns: 22px 1fr auto; gap: 10px; align-items: center; padding: 5px 0; cursor: pointer; }
:is(#motoPane, .lm-moto) .mt-layer b { display: block; font-size: .86rem; }
:is(#motoPane, .lm-moto) .mt-layer small { display: block; color: var(--muted); font-size: .74rem; line-height: 1.25; }
:is(#motoPane, .lm-moto) .mt-ic { width: 22px; height: 22px; border-radius: 6px; display: block; box-sizing: border-box; }
:is(#motoPane, .lm-moto) .mt-sw { appearance: none; -webkit-appearance: none; width: 40px; height: 24px; border-radius: 999px; background: var(--sw-off, var(--line)); position: relative; cursor: pointer; margin: 0; flex: none; transition: background .15s; }
:is(#motoPane, .lm-moto) .mt-sw::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px #0004; transition: left .15s; }
:is(#motoPane, .lm-moto) .mt-sw:checked { background: #2f8a3e; }   /* every Layers switch is the same green in every sport (alex 2026-11-26) */
:is(#motoPane, .lm-moto) .mt-sw:checked::after { left: 19px; }
#motoPane { display: flex; flex-direction: column; gap: 12px; font-size: .9rem; }
#motoPane a { color: var(--accent); }
#motoPane .mt-note { color: var(--muted); font-size: .76rem; margin: 0; }
#motoPane .mt-actions { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
#motoPane .mt-act { font: inherit; font-size: .74rem; font-weight: 700; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 58px; padding: 6px 4px;
  border-radius: 12px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; text-align: center; line-height: 1.15; }
#motoPane .mt-act svg { color: ${ACC}; }
/* A few words under each planner's name (alex's pick 2026-12-08: four planners with close names). */
#motoPane .mt-act small { font-weight: 500; font-size: .66rem; line-height: 1.1; color: var(--muted); }
#motoPane .mt-act.on small { color: #fff; }
#motoPane .mt-act.on { background: ${ACC}; border-color: ${ACC}; color: #fff; }
#motoPane .mt-act.on svg { color: #fff; }
#motoPane .mt-act:active { transform: scale(.97); }
#motoPane .mt-bike { font: inherit; display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; gap: 2px 10px; align-items: center; text-align: left; width: 100%; padding: 10px 12px; border-radius: 12px;
  border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
#motoPane .mt-bike svg { color: ${ACC}; grid-row: 1 / span 2; }
#motoPane .mt-bike b { font-size: .9rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#motoPane .mt-bike small { grid-column: 2; color: var(--muted); font-size: .76rem; }
#motoPane .mt-bike em { grid-column: 3; grid-row: 1 / span 2; font-style: normal; font-size: .78rem; font-weight: 700; color: color-mix(in srgb, ${ACC} 75%, var(--fg)); }
#motoPane .mt-bike.setup { border: 2px dashed ${ACC}; background: color-mix(in srgb, ${ACC} 8%, var(--panel)); }
#motoPane .mt-now { font: inherit; display: flex; flex-wrap: wrap; gap: 4px 12px; align-items: center; text-align: left; width: 100%; padding: 9px 12px; border-radius: 12px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); font-size: .82rem; box-sizing: border-box; }
#motoPane .mt-now span { display: inline-flex; align-items: center; gap: 5px; }
#motoPane .mt-now .mt-note, #motoPane .mt-now ul { flex-basis: 100%; margin: 0; }
#motoPane .mt-now .mt-note span { display: inline; }
#motoPane .mt-card { border: 1px solid var(--line); border-radius: 14px; padding: 12px; background: var(--panel); display: flex; flex-direction: column; gap: 8px; box-shadow: var(--shadow-sm); }
#motoPane .mt-card header { display: flex; align-items: center; gap: 8px; }
#motoPane .mt-card header svg { color: ${ACC}; flex: none; }
#motoPane .mt-card h3 { margin: 0; font-size: .95rem; font-weight: 800; flex: 1; min-width: 0; }
#motoPane .mt-card h4 { margin: 4px 0 0; font-size: .72rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
#motoPane .mt-card p { margin: 0; font-size: .84rem; }
#motoPane .mt-x { font: inherit; border: 0; background: var(--chip); color: var(--muted); cursor: pointer; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; flex: none; }
#motoPane .mt-views { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
#motoPane .mt-view { font: inherit; font-size: .8rem; font-weight: 700; padding: 8px 4px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 1px; }
#motoPane .mt-view small { font-weight: 500; font-size: .68rem; color: var(--muted); }
#motoPane .mt-view.on { background: ${ACC}; border-color: ${ACC}; color: #fff; }
#motoPane .mt-view.on small { color: #fff; }
#motoPane .mt-pill { font: inherit; font-size: .78rem; font-weight: 700; padding: 6px 11px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; display: inline-flex; align-items: center; gap: 5px; }
#motoPane .mt-pill svg { color: ${ACC}; }
#motoPane .mt-pill.on { background: ${ACC}; border-color: ${ACC}; color: #fff; }
#motoPane .mt-pill.on svg { color: #fff; }
#motoPane .mt-pill.go { background: ${ACC}; border-color: ${ACC}; color: #fff; }
#motoPane .mt-pill.go svg { color: #fff; }
#motoPane .mt-pill:disabled { opacity: .5; cursor: default; }
#motoPane .mt-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
#motoPane .mt-badge { display: inline-flex; align-items: center; gap: 6px; font-weight: 800; font-size: .84rem; padding: 4px 10px; border-radius: 999px; color: #fff; background: var(--c); }
#motoPane .mt-light { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 1.5px #fff, 0 0 0 2.5px var(--c); flex: none; }
#motoPane ul.mt-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
#motoPane ul.mt-list li { border-left: 4px solid var(--c, var(--line)); padding-left: 9px; font-size: .84rem; }
#motoPane ul.mt-list li > b { display: block; }
#motoPane ul.mt-list li small { color: var(--muted); display: block; }
#motoPane ul.mt-list button.mt-go { font: inherit; text-align: left; width: 100%; border: 0; background: none; color: inherit; padding: 0; cursor: pointer; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 8px; }
#motoPane ul.mt-list button.mt-go b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#motoPane ul.mt-list button.mt-go small { grid-column: 1; }
#motoPane ul.mt-list button.mt-go em { grid-column: 2; grid-row: 1 / span 2; align-self: center; font-style: normal; font-size: .78rem; color: var(--muted); white-space: nowrap; }
#motoPane .mt-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; }
#motoPane .mt-stats div { background: var(--chip); border-radius: 10px; padding: 6px 4px; text-align: center; display: flex; flex-direction: column; gap: 1px; }
#motoPane .mt-stats b { font-size: .92rem; }
#motoPane .mt-stats span { font-size: .64rem; color: var(--muted); font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
#motoPane .mt-bar { display: flex; height: 10px; border-radius: 5px; overflow: hidden; background: var(--line); }
#motoPane .mt-bar i { display: block; height: 100%; }
#motoPane .mt-stop { margin: 4px 0 8px; }
#motoPane .mt-stop > b { display: block; color: var(--err, #c0392b); font-size: .92rem; }
#motoPane .mt-stop > span { display: block; font-weight: 700; margin-top: 4px; }
#motoPane .mt-stop > small { display: block; }
#motoPane .mt-warn { border-left: 4px solid #e03131; background: color-mix(in srgb, #e03131 8%, var(--panel)); padding: 6px 9px; border-radius: 0 8px 8px 0; font-size: .82rem; }
#motoPane .mt-warn.hard { border-left-color: #f08c00; background: color-mix(in srgb, #f08c00 9%, var(--panel)); }
#motoPane .mt-warn.ok { border-left-color: #2f9e44; background: color-mix(in srgb, #2f9e44 8%, var(--panel)); }
#motoPane .mt-warn.info { border-left-color: #8a929b; background: color-mix(in srgb, #8a929b 8%, var(--panel)); }
#motoPane .mt-leave { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: .82rem; }
#motoPane .mt-leave input { font: inherit; font-size: 16px; padding: 4px 6px; border: 1px solid var(--line, #ccc); border-radius: 8px; background: var(--panel); color: inherit; max-width: 100%; }
#motoPane .mt-warn button { font: inherit; border: 0; background: none; color: var(--accent); text-decoration: underline; padding: 0; cursor: pointer; }
#motoPane details.mt-fold { border-top: 1px solid var(--line); padding-top: 6px; }
#motoPane details.mt-fold summary { cursor: pointer; font-weight: 700; font-size: .82rem; }
#motoPane details.mt-fold[open] summary { margin-bottom: 6px; }
#motoPane .mt-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
#motoPane .mt-seg button { font: inherit; font-size: .78rem; font-weight: 700; padding: 7px 4px; border-radius: 9px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; line-height: 1.15; }
#motoPane .mt-seg button small { display: block; font-weight: 500; font-size: .66rem; color: var(--muted); }
#motoPane .mt-seg button.on { background: ${ACC}; border-color: ${ACC}; color: #fff; }
#motoPane .mt-seg button.on small { color: #fff; }
#motoPane .mt-safe { color: var(--muted); margin: 0; font-size: .76rem; line-height: 1.4; }
#motoPane .mt-safe summary { cursor: pointer; }
dialog.mt-dlg { border: 0; border-radius: 16px; padding: 0; width: min(440px, calc(100vw - 24px)); max-height: calc(100dvh - 40px); background: var(--panel); color: var(--fg); box-shadow: 0 12px 40px #0006; }
dialog.mt-dlg::backdrop { background: #0007; }
dialog.mt-dlg form { display: flex; flex-direction: column; gap: 10px; padding: 16px; font-size: .9rem; }
dialog.mt-dlg h2 { margin: 0; font-size: 1.05rem; display: flex; justify-content: space-between; align-items: center; }
dialog.mt-dlg label { display: flex; flex-direction: column; gap: 3px; font-weight: 700; font-size: .8rem; }
dialog.mt-dlg input, dialog.mt-dlg select { font: inherit; font-weight: 500; font-size: 1rem; padding: 9px 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--bg); color: var(--fg); min-width: 0; }
dialog.mt-dlg .mt-unit { display: inline-flex; margin-left: 4px; border: 1px solid var(--line); border-radius: 999px; overflow: hidden; vertical-align: middle; }
dialog.mt-dlg .mt-unit button { font: inherit; font-size: .7rem; font-weight: 700; border: 0; background: var(--panel); color: var(--muted); padding: 1px 7px; cursor: pointer; }
dialog.mt-dlg .mt-unit button.on { background: ${ACC}; color: #fff; }
dialog.mt-dlg .mt-ymm { grid-template-columns: 76px minmax(0, 1fr) minmax(0, 1.4fr); }
dialog.mt-dlg .mt-ymm select { padding: 9px 4px; font-size: .9rem; }
dialog.mt-dlg .mt-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
dialog.mt-dlg .mt-seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
dialog.mt-dlg #mtSide { grid-template-columns: repeat(2, 1fr); }
dialog.mt-dlg .mt-seg button { font: inherit; font-size: .82rem; font-weight: 700; padding: 9px 4px; border-radius: 9px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; }
dialog.mt-dlg .mt-seg button.on { background: ${ACC}; border-color: ${ACC}; color: #fff; }
dialog.mt-dlg .mt-types { display: flex; flex-direction: column; gap: 4px; }
dialog.mt-dlg .mt-types button { font: inherit; text-align: left; padding: 8px 10px; border-radius: 9px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; }
dialog.mt-dlg .mt-types button b { display: block; font-size: .86rem; }
dialog.mt-dlg .mt-types button small { color: var(--muted); font-size: .74rem; }
dialog.mt-dlg .mt-types button.on { border: 2px solid ${ACC}; background: color-mix(in srgb, ${ACC} 10%, var(--panel)); }
dialog.mt-dlg .mt-sum { background: var(--chip); border-radius: 10px; padding: 8px 10px; font-size: .84rem; }
dialog.mt-dlg .mt-bikes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
dialog.mt-dlg .mt-bikes button { font: inherit; width: 100%; text-align: left; padding: 9px 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; }
dialog.mt-dlg .mt-bikes button.on { border: 2px solid ${ACC}; }
dialog.mt-dlg .mt-bikes small { display: block; color: var(--muted); font-size: .76rem; }
dialog.mt-dlg .mt-btns { display: flex; gap: 8px; flex-wrap: wrap; }
/* Your bike is longer than a phone: Save stays in view (new riders took 1 to 5 minutes to reach it, 2026-12-28). */
dialog.mt-dlg .mt-btns.mt-stick { position: sticky; bottom: 0; margin: 0 -16px -16px; padding: 10px 16px 14px; background: var(--panel); border-top: 1px solid var(--line); }
dialog.mt-dlg .mt-btns button { font: inherit; font-weight: 700; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
dialog.mt-dlg .mt-btns button.go { background: ${ACC}; border-color: ${ACC}; color: #fff; flex: 1; }
dialog.mt-dlg .mt-btns button.del { color: var(--err, #c0392b); }
dialog.mt-dlg .mt-btns button.mt-delgo { background: #c92a2a; border-color: #c92a2a; }
dialog.mt-box h2 { font-size: 1rem; line-height: 1.3; }
dialog.mt-dlg .mt-note { color: var(--muted); font-size: .76rem; margin: 0; }
dialog.mt-dlg .mt-xb { font: inherit; border: 0; background: var(--chip); color: var(--muted); cursor: pointer; width: 32px; height: 32px; border-radius: 50%; }
.mt-mapkey .mt-keybtn { font: inherit; font-weight: 800; display: inline-flex; align-items: center; gap: 5px; padding: 7px 11px; border-radius: 999px; border: 0; background: #fff; color: #212529; box-shadow: 0 1px 4px #0004; cursor: pointer; font-size: 12px; }
.mt-mapkey .mt-keybtn svg { color: ${ACC}; }
.mt-mapkey .mt-keybox { margin-top: 6px; background: #fff; color: #212529; border-radius: 12px; padding: 8px 10px; box-shadow: 0 2px 10px #0004; width: min(250px, calc(100vw - 40px)); max-height: 45vh; overflow: auto; font: 500 11px/1.35 var(--font-body, system-ui); }
.mt-mapkey .mt-keybox b { display: block; margin: 4px 0 2px; font-size: 11px; }
.mt-mapkey .mt-keybox i { display: inline-block; width: 14px; height: 10px; border-radius: 3px; margin-right: 6px; vertical-align: -1px; }
.mt-mapkey .mt-keybox i.d { width: 10px; border-radius: 50%; }
.mt-mapkey .mt-keybox .tf-pin.mt-kpin { display: inline-grid; width: 18px; height: 18px; border-radius: 5px; border-width: 1.5px; margin-right: 6px; vertical-align: -4px; box-shadow: 0 0 0 1px #0002; cursor: inherit; }
.mt-mapkey .mt-keybox .tf-pin.mt-kpin > svg { width: 11px; height: 11px; }
.mt-layer .tf-pin.mt-kpin { flex: none; display: inline-grid; width: 22px; height: 22px; border-radius: 6px; box-shadow: 0 0 0 1px #0002; cursor: inherit; }
.mt-layer .tf-pin.mt-kpin > svg { width: 13px; height: 13px; }
.mapwrap.is3d .mt-mapkey { margin-bottom: 46px; }
/* The stops in the app's one pin look (line-icons.js tfPin, alex 2026-12-02): a rounded square, white edge, white line icon. */
.mt-pin { position: relative; box-sizing: border-box; width: 28px; height: 28px; margin: -14px 0 0 -14px; border-radius: 8px; border: 2px solid #fff; display: grid; place-items: center; color: #fff; font: 800 13px/1 system-ui, sans-serif; box-shadow: 0 1px 4px #0008; cursor: pointer; }
.mt-pin::before { content: ""; position: absolute; inset: -9px; border-radius: 50%; }
#motoPane .mt-facts { list-style: none; margin: 6px 0; padding: 0; display: flex; flex-wrap: wrap; gap: 5px; }
#motoPane .mt-facts li { font-size: .78rem; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: color-mix(in srgb, var(--c, #2b8a3e) 12%, var(--panel)); color: var(--ink, inherit); }
#motoPane .mt-facts li.no { background: color-mix(in srgb, #e03131 10%, var(--panel)); }
#motoPane .mt-dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 10px; margin: 6px 0; font-size: .82rem; }
#motoPane .mt-dl dt { font-weight: 700; opacity: .75; }
#motoPane .mt-dl dd { margin: 0; overflow-wrap: anywhere; }
.mt-wp { width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%; background: ${ACC}; color: #fff; display: grid; place-items: center; font: 800 12px/1 system-ui, sans-serif; box-shadow: 0 0 0 2.5px #fff, 0 1px 5px #0007; }
.mt-wp.end { background: #212529; }
.mt-wp.mt-wp3 { margin: 0; cursor: grab; }
#motoPane .mt-wps ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
#motoPane .mt-wps li { display: grid; grid-template-columns: 30px minmax(0, 1fr) repeat(3, 34px); align-items: center; gap: 5px; font-size: .84rem; }
#motoPane .mt-wps li > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#motoPane .mt-wps li > .mt-wp { margin: 0 0 0 3px; padding: 0; border: 0; cursor: pointer; }
#motoPane .mt-wps li > button:not(.mt-wp) { width: 34px; height: 34px; padding: 0; border-radius: 8px; border: 1px solid var(--line); background: var(--panel); color: inherit; font-size: 1rem; }
#motoPane .mt-wps li > button:disabled { opacity: .35; }
#motoPane details.mt-reg summary small { font-weight: 500; color: var(--muted); margin-left: 4px; }
#motoPane details.mt-reg summary svg { vertical-align: -2px; }
#motoPane .mt-tphoto { margin: 0 0 4px; border-radius: 10px; overflow: hidden; background: var(--line); }
#motoPane .mt-tphoto img { display: block; width: 100%; height: 180px; object-fit: cover; }
#motoPane .mt-tphoto figcaption { font-size: .7rem; padding: 3px 8px; text-align: right; }
#motoPane .mt-tphoto figcaption a { color: var(--muted); }
#motoPane .mt-tsec { font-size: .84rem; }
#motoPane .mt-tsec > b { display: block; font-size: .74rem; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); margin-top: 2px; }
#motoPane .mt-tsec p, #motoPane .mt-tsec ul { margin: 1px 0 0; }
#motoPane .mt-tsec ul { padding-left: 18px; }
#motoPane ul.mt-stops { margin: 0; padding-left: 4px; list-style: none; font-size: .82rem; display: grid; gap: 2px; }
#motoPane ul.mt-stops i { font-style: normal; color: var(--muted); display: inline-block; min-width: 54px; }
#motoPane ul.mt-stops li.far b { color: var(--err, #c0392b); }
#motoPane .mt-link { border: 0; background: none; padding: 0; color: ${ACC}; font: inherit; font-weight: 700; text-decoration: underline; cursor: pointer; }
.mt-mud { font: 800 10px/1.1 system-ui, sans-serif; color: #fff; text-shadow: 0 0 3px #000, 0 0 2px #000; white-space: nowrap; transform: translate(-50%, -50%); pointer-events: none; }
.mt-planbar { position: absolute; z-index: 1000; left: 50%; top: 12px; transform: translateX(-50%); display: flex; gap: 8px; align-items: center; white-space: nowrap;
  background: var(--panel); color: var(--fg); border: 2px solid ${ACC}; border-radius: 999px; box-shadow: 0 6px 18px rgba(0,0,0,.25); padding: 6px 6px 6px 14px; font-size: .86rem; font-weight: 700; }
.mt-planbar button { font: inherit; border: 1px solid var(--line); border-radius: 999px; background: var(--chip); color: var(--fg); padding: 6px 12px; cursor: pointer; }
.mt-planbar button.go { background: ${ACC}; border-color: ${ACC}; color: #fff; margin: 0; }
@media (max-width: 760px) { .mt-planbar { top: calc(env(safe-area-inset-top, 0px) + 84px); left: 12px; right: 12px; transform: none; justify-content: space-between; white-space: normal; } }
/* The ride typed in plain words (alex 2026-11-17: "the same ask box as skiing"), under the tip while there's no route. */
.mt-planbar.asking { flex-wrap: wrap; border-radius: 18px; white-space: normal; max-width: calc(100% - 24px); box-sizing: border-box; padding: 8px 8px 8px 14px; }
@media (min-width: 761px) { .mt-planbar.asking { width: 460px; } .mt-planbar.asking #mtPlanTip { flex: 1; } }
.mt-planbar .mt-ask { flex: 1 1 100%; display: flex; gap: 6px; margin: 0; }
.mt-planbar .mt-ask[hidden] { display: none; }
.mt-planbar .mt-ask input { flex: 1; min-width: 0; font: inherit; font-size: 16px; font-weight: 400; padding: 7px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--bg); color: var(--fg); }
.mt-planbar .mt-ask button { background: ${ACC}; border-color: ${ACC}; color: #fff; font-weight: 700; }
.mt-has-route .mt-stop { opacity: .45; }
#motoPane .mt-asked { font-size: .8rem; border-left: 4px solid ${ACC}; padding: 4px 0 4px 9px; display: flex; flex-direction: column; gap: 6px; }
body.sport-moto .nav-strip button { min-height: 48px; }
#motoPane .mt-saferow .mt-pill { flex: 1; justify-content: center; }
#motoPane .mt-saferow .mt-pill.armed { border-color: #2f9e44; color: #2b8a3e; }
#motoPane .mt-saferow .mt-pill.armed svg { color: #2f9e44; }
#motoPane .mt-chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
#motoPane .mt-chips button { font: inherit; font-size: .76rem; font-weight: 700; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; white-space: nowrap; }
#motoPane .mt-chips button.on { background: ${ACC}; border-color: ${ACC}; color: #fff; }
#motoPane .mt-g { display: inline-block; min-width: 18px; padding: 0 5px; border-radius: 6px; color: #fff; font-weight: 800; font-size: .72rem; text-align: center; background: var(--c); margin-right: 4px; }
.mt-alarm { position: fixed; inset: 0; z-index: 4000; background: #c92a2a; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 24px; text-align: center; font: 600 1rem/1.4 var(--font-body, system-ui); }
.mt-alarm h2 { margin: 0; font-size: 2rem; }
.mt-alarm .big { font: inherit; font-size: 1.4rem; font-weight: 800; padding: 18px 40px; border-radius: 999px; border: 0; background: #fff; color: #c92a2a; cursor: pointer; }
.mt-alarm a, .mt-alarm button.sec { font: inherit; color: #fff; background: #0003; border: 2px solid #fff; border-radius: 999px; padding: 10px 18px; text-decoration: none; cursor: pointer; }
.mt-alarm .count { font-size: 3rem; font-weight: 800; font-variant-numeric: tabular-nums; }
.mt-flybar { position: absolute; z-index: 1000; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; gap: 8px; align-items: center; background: var(--panel); color: var(--fg); border: 2px solid ${ACC}; border-radius: 999px; padding: 6px 6px 6px 14px; font-size: .86rem; font-weight: 700; box-shadow: 0 6px 18px rgba(0,0,0,.25); white-space: nowrap; }
.mt-flybar button { font: inherit; border: 1px solid var(--line); border-radius: 999px; background: var(--chip); color: var(--fg); padding: 6px 12px; cursor: pointer; }
.mt-flybar button.go { background: ${ACC}; border-color: ${ACC}; color: #fff; }
body:not(.sport-moto) .mt-flybar { display: none !important; }
/* Phones (alex 2026-12-08, Roads page tidy-up): Check-in alarm and Send my location are on the Ride page, saved routes
   and rides on the Saved page. A computer has no such pages, so they stay in the panel there. */
@media (max-width: 760px) { html body #motoPane #mtSafeRow, html body #motoPane #mtDesk { display: none !important; } }
#motoPane label.mt-act { cursor: pointer; }
@media (max-width: 760px) { .mt-flybar { bottom: calc(var(--sheet-peek, 140px) + 12px); } }`;
  document.head.append(css);

  // ---------- panel ----------
  const pane = document.createElement("section");
  pane.id = "motoPane";
  pane.setAttribute("aria-label", "Adventure moto");
  pane.innerHTML = `
    <div class="mt-actions sp-find" role="toolbar" aria-label="Find">
      <button type="button" class="mt-act" data-act="day">${svg(IC.loop)}<span>Day ride</span><small>A loop from here</small></button>
      <button type="button" class="mt-act" data-act="trips">${svg(IC.trips)}<span>ADV routes</span><small>Known routes</small></button>
      <button type="button" class="mt-act" data-act="stops">${svg(IC.fuel)}<span>Fuel &amp; camp</span><small>Gas and camping</small></button>
    </div>
    <div class="mt-actions sp-plan" role="toolbar" aria-label="Adventure moto tools">
      <button type="button" class="mt-act" data-act="plan">${svg(IC.plan)}<span>Plan a route</span><small>A to B, your way</small></button>
      <label class="mt-act mt-file" data-act="gpx">${svg(IC.file)}<span>Open a GPX or KML file</span><small>Your own line</small><input type="file" id="mtGpxIn" accept=".gpx,.kml,.kmz,.geojson,.json,application/gpx+xml" hidden></label>
    </div>
    <button type="button" class="mt-bike" id="mtBike"></button>
    <div class="mt-now" id="mtNow" role="status"><span>Checking today's dirt…</span></div>
    <div class="mt-row mt-saferow" id="mtSafeRow"></div>
    <div class="mt-card" id="mtTrips" hidden></div>
    <div class="mt-card" id="mtLog" hidden></div>
    <div class="mt-card" id="mtDay" hidden></div>
    <div class="mt-card" id="mtRoute" hidden></div>
    <div class="mt-card" id="mtSpot" hidden></div>
    <div class="mt-card" id="mtNear" hidden></div>
    <p class="mt-note" id="mtZoomNote"></p>
    <div class="mt-row" id="mtDesk"><button type="button" class="mt-pill" id="mtRoutesBtn">${svg(IC.save, 16)}Saved routes</button><button type="button" class="mt-pill" id="mtLogBtn">${svg(IC.log, 16)}My adventure rides</button></div>
    ${window.tfPartsHtml ? window.tfPartsHtml() : ""}${window.tfPhotosRow ? window.tfPhotosRow() : ""}
    <details class="mt-safe"><summary>A guide, not the law</summary>Road surfaces and grades come from OpenStreetMap and can be out of date: a road can wash out or be deactivated any day. Closures, parks and land rules come from the provinces' and Canada's open data and are simplified. Check posted signs, BC's resource road notices, Alberta's Public Land Use Zones, your province's off-highway vehicle rules, and ride to the conditions.</details>`;
  // Go to a place (place-search.js): a town, mountain, lake or region, and the map jumps there (alex 2026-10-26).
  if (window.tfPlaceSearch) pane.querySelector(".mt-actions").after(window.tfPlaceSearch.box({ placeholder: "Search or describe", label: "Go to a town, region or mountain, or describe the ride you want in plain words" }));
  const lmMoto = document.createElement("div");
  lmMoto.className = "lm-moto";
  lmMoto.innerHTML = `<div class="lm-head">Adventure moto layers</div><p class="mt-note" id="mtLayerNote" style="margin:0;font-size:.74rem;color:var(--muted)"></p><div id="mtLayerList"></div>`;
  const lmStyle = document.querySelector("#layersMenu .lm-style");
  if (lmStyle) lmStyle.after(lmMoto); else pane.append(lmMoto);
  const head = document.querySelector(".panel-head");
  const after = $("fishPane") || $("huntPane") || $("skiPane"), modes = head && head.querySelector(".modes");
  if (after) after.after(pane); else if (modes) modes.after(pane); else if (head) head.append(pane);
  let hintTimer = 0;
  function hint(text) {
    let el = $("mtHint");
    if (!el) { el = document.createElement("p"); el.id = "mtHint"; el.className = "mt-note"; el.setAttribute("role", "status"); pane.querySelector(".mt-actions").after(el); }
    el.textContent = text;
    clearTimeout(hintTimer); hintTimer = setTimeout(() => el.remove(), 7000);
    // From another page (the Ride page's Check-in alarm and Send my location): the panel's line isn't on screen there.
    if (!pane.getClientRects().length && window.tfToast) window.tfToast(window.tfLang && window.tfLang.t ? window.tfLang.t(text) : text);
  }
  const showCard = (el) => { if (window.tfPanelScrollTo) window.tfPanelScrollTo(el); };
  const toPanel = () => { const t = document.querySelector('#tabbar [data-nav="moto"]'); if (phone() && t && t.getAttribute("aria-current") !== "true") t.click(); };

  // ---------- my bike ----------
  function renderBike() {
    const b = bike(), el = $("mtBike");
    el.classList.toggle("setup", !b);
    el.innerHTML = b
      ? `${svg(IC.moto, 24)}<b>${esc(b.name || TYPES[b.type].label)}</b><small>${bikeLine(b)}</small><em>Change</em>`
      : `${svg(IC.moto, 24)}<b>Set up your bike</b><small>So the roads, routes and fuel range fit your bike and your riding</small><em>Start</em>`;
  }
  const dlg = document.createElement("dialog");
  dlg.className = "mt-dlg"; dlg.id = "mtBikeDlg";
  document.body.append(dlg);
  let edit = null;   // the bike in the form
  function openBikes() {
    if (!bikes.length) return editBike(null);
    dlg.innerHTML = `<form method="dialog"><h2>My bikes <button type="button" class="mt-xb" data-x aria-label="Close">✕</button></h2>
      <p class="mt-note">The one you pick sets the road colours, the routes and the fuel range.</p>
      <ul class="mt-bikes">${bikes.map((b) => `<li><button type="button" data-pick="${esc(b.id)}" class="${b.id === bike().id ? "on" : ""}"><b>${b.id === bike().id ? "✓ " : ""}${esc(b.name || TYPES[b.type].label)}</b><small>${bikeLine(b)} · ${esc(SKILL[b.skill][1])}</small></button></li>`).join("")}</ul>
      <div class="mt-btns"><button type="button" data-edit>Edit this bike</button><button type="button" data-add>+ Add a bike</button></div></form>`;
    dlg.querySelector("[data-x]").onclick = () => dlg.close();
    dlg.querySelectorAll("[data-pick]").forEach((x) => (x.onclick = () => { bikeId = x.dataset.pick; store.set("motoBike", bikeId); bikeChanged(); openBikes(); }));
    dlg.querySelector("[data-edit]").onclick = () => editBike(bike());
    dlg.querySelector("[data-add]").onclick = () => editBike(null);
    if (!dlg.open) dlg.showModal();
  }
  function editBike(b) {
    edit = b ? { ...b } : { ...DEFAULT, id: Date.now().toString(36), name: "" };
    const lb = () => store.get("motoLb", false), KG_LB = 2.20462;
    const kgShow = (kg) => (lb() ? Math.round(kg * KG_LB) : Math.round(kg));
    dlg.innerHTML = `<form method="dialog"><h2>${b ? "Edit your bike" : "Your bike"} <button type="button" class="mt-xb" data-x aria-label="Close">✕</button></h2>
      <div class="mt-3 mt-ymm"><label>Year<select id="mtYear">${Array.from({ length: new Date().getFullYear() + 2 - 1981 }, (_, i) => new Date().getFullYear() + 1 - i).map((y) => `<option value="${y}"${y === (edit.year || new Date().getFullYear()) ? " selected" : ""}>${y}</option>`).join("")}</select></label>
        <label>Make<select id="mtMake" disabled><option value="">Loading…</option></select></label>
        <label>Model<select id="mtModel" disabled><option value="">Make first</option></select></label></div>
      <p class="mt-note" id="mtSpecNote">Pick your bike to fill in its numbers, or just its kind below. You can change the rest later.</p>
      <label>Name<input id="mtName" maxlength="40" placeholder="My Ténéré" value="${esc(edit.name)}" autocomplete="off"></label>
      <div><b style="font-size:.8rem">Kind of bike</b><div class="mt-types" id="mtTypes">${Object.entries(TYPES).map(([k, t]) => `<button type="button" data-type="${k}"><b>${esc(t.label)}</b><small>${esc(t.sub)}</small></button>`).join("")}</div></div>
      <div class="mt-3"><label><span>Weight <span class="mt-unit" id="mtUnit"><button type="button" data-u="kg">kg</button><button type="button" data-u="lb">lb</button></span></span><input id="mtKg" type="number" inputmode="decimal" min="60" max="1000" value="${kgShow(edit.kg)}"></label>
        <label>Tank (litres)<input id="mtTank" type="number" inputmode="decimal" min="3" max="45" step="0.1" value="${edit.tank}"></label>
        <label>L / 100 km<input id="mtL100" type="number" inputmode="decimal" min="1.5" max="12" step="0.1" value="${edit.l100}"></label></div>
      <label>Range on a tank (km, optional: if you know it)<input id="mtRange" type="number" inputmode="numeric" min="40" max="1200" value="${edit.range || ""}" placeholder="Worked out from the tank"></label>
      <div><b style="font-size:.8rem">Tires</b><div class="mt-seg" id="mtTires">${Object.entries(TIRES).map(([k, t]) => `<button type="button" data-tire="${k}">${esc(t[1])}</button>`).join("")}</div></div>
      <div><b style="font-size:.8rem">Sidecar</b><div class="mt-seg" id="mtSide"><button type="button" data-sc="0">No sidecar</button><button type="button" data-sc="1">With a sidecar</button></div></div>
      <div><b style="font-size:.8rem">Your dirt riding</b><div class="mt-seg" id="mtSkill">${Object.entries(SKILL).map(([k, s]) => `<button type="button" data-skill="${k}">${esc(s[1])}</button>`).join("")}</div></div>
      <div class="mt-sum" id="mtSum"></div>
      <p class="mt-note">Weights and tanks in the list are about the makers' numbers: change them for your own bike (bigger tank, luggage).</p>
      <div class="mt-btns mt-stick"><button type="button" class="go" data-save>Save</button>${b && bikes.length > 1 ? `<button type="button" class="del" data-del>Delete</button>` : ""}</div></form>`;
    const q = (s) => dlg.querySelector(s);
    const sync = () => {
      dlg.querySelectorAll("[data-type]").forEach((x) => x.classList.toggle("on", x.dataset.type === edit.type));
      dlg.querySelectorAll("[data-tire]").forEach((x) => x.classList.toggle("on", x.dataset.tire === edit.tires));
      dlg.querySelectorAll("[data-skill]").forEach((x) => x.classList.toggle("on", x.dataset.skill === edit.skill));
      dlg.querySelectorAll("[data-sc]").forEach((x) => x.classList.toggle("on", (x.dataset.sc === "1") === !!edit.sc));
      const cap = capOf(edit);
      q("#mtSum").innerHTML = `<b>Rides well:</b> up to grade ${cap}, ${esc(GRADES[cap][0].toLowerCase())}${cap < 5 ? `; grade ${cap + 1} is hard, more is too hard` : ""}.${edit.sc ? `<br><b>Sidecar:</b> grade ${SIDECAR_CAP} at most, and routes go around ways mapped as paths or trails (likely too narrow).` : ""}<br><b>Range:</b> about ${rangeOf(edit).toLocaleString()} km a tank; routes warn when gas is more than ${usable(edit).toLocaleString()} km apart.`;
    };
    q("[data-x]").onclick = () => dlg.close();
    let makes = {};
    const rowsFor = (make, year) => (makes[make] || []).filter((r) => r[1] <= year && (!r[2] || r[2] >= year));
    const fillModels = () => {
      const make = q("#mtMake").value, year = +q("#mtYear").value, sel = q("#mtModel");
      edit.year = year;
      if (!make || make === "other") { sel.disabled = true; sel.innerHTML = `<option value="">${make ? "Type it in Name" : "Make first"}</option>`; if (make === "other") q("#mtName").focus(); return; }
      edit.make = make;
      const rows = rowsFor(make, year);
      sel.innerHTML = `<option value="">${rows.length ? `${rows.length} models…` : `None listed for ${year}`}</option>${rows.map((r) => `<option${r[0] === edit.model ? " selected" : ""}>${esc(r[0])}</option>`).join("")}<option value="other">Not listed: I'll type it</option>`;
      sel.disabled = false;
    };
    q("#mtYear").onchange = fillModels;
    q("#mtMake").onchange = () => { edit.model = ""; fillModels(); };
    q("#mtModel").onchange = (e) => {
      const model = e.target.value, make = q("#mtMake").value;
      if (!model) return;
      if (model === "other") { q("#mtName").focus(); return; }
      const r = rowsFor(make, +q("#mtYear").value).find((x) => x[0] === model);
      if (!r) return;
      const [, , , type, kg, tank, l100, km] = r, el = !tank;
      edit.model = model; edit.type = type; edit.kg = kg;
      edit.tank = el ? SPEC[type][1] : tank; edit.l100 = el ? +(SPEC[type][1] / km * 100).toFixed(1) : l100;
      if (el) edit.range = km; else delete edit.range;
      edit.name = `${q("#mtYear").value} ${make} ${model}`;
      q("#mtName").value = edit.name; q("#mtKg").value = kgShow(kg); q("#mtTank").value = edit.tank; q("#mtL100").value = edit.l100; q("#mtRange").value = edit.range || "";
      q("#mtSpecNote").textContent = el ? `Electric: about ${km} km on a charge (less on dirt and in the cold). Change it to your range.` : "Numbers filled in from the maker's specs (about): change them for your bike.";
      sync();
    };
    loadModels().then((m) => {
      if (!dlg.open || !q("#mtMake")) return;
      makes = m || {};
      const names = Object.keys(makes), sel = q("#mtMake");
      sel.innerHTML = `<option value="">${m ? "Pick…" : "Offline: type it"}</option>${names.map((n) => `<option${n === edit.make ? " selected" : ""}>${esc(n)}</option>`).join("")}<option value="other">Another make</option>`;
      sel.disabled = false;
      if (edit.make) fillModels();
    });
    q("#mtName").oninput = (e) => { edit.name = e.target.value.trim(); };
    const unitSync = () => dlg.querySelectorAll("[data-u]").forEach((x) => x.classList.toggle("on", (x.dataset.u === "lb") === lb()));
    unitSync();
    q("#mtUnit").onclick = (e) => { const x = e.target.closest("[data-u]"); if (!x) return; store.set("motoLb", x.dataset.u === "lb"); q("#mtKg").value = kgShow(edit.kg); unitSync(); };
    let own = !!b;   // numbers typed by the rider (or an own bike being edited) are never filled over
    ["#mtKg", "#mtTank", "#mtL100"].forEach((s) => q(s).addEventListener("input", () => { own = true; }));
    q("#mtKg").oninput = (e) => { const kg = +e.target.value / (lb() ? KG_LB : 1); if (kg > 50) { edit.kg = kg; if (edit.type !== "street") edit.type = typeOfKg(kg); sync(); } };
    q("#mtTank").oninput = (e) => { edit.tank = +e.target.value || edit.tank; sync(); };
    q("#mtL100").oninput = (e) => { edit.l100 = +e.target.value || edit.l100; sync(); };
    q("#mtRange").oninput = (e) => { const r = +e.target.value; if (r >= 40) edit.range = r; else delete edit.range; sync(); };
    q("#mtTypes").onclick = (e) => { const x = e.target.closest("[data-type]"); if (!x) return; edit.type = x.dataset.type;
      // Only the kind picked: that kind's usual weight, tank and use, or the fuel range was the Mid ADV's on a small enduro.
      if (!own && !edit.model) { [edit.kg, edit.tank, edit.l100] = SPEC[edit.type]; q("#mtKg").value = kgShow(edit.kg); q("#mtTank").value = edit.tank; q("#mtL100").value = edit.l100; }
      sync(); };
    q("#mtTires").onclick = (e) => { const x = e.target.closest("[data-tire]"); if (x) { edit.tires = x.dataset.tire; sync(); } };
    q("#mtSkill").onclick = (e) => { const x = e.target.closest("[data-skill]"); if (x) { edit.skill = x.dataset.skill; sync(); } };
    q("#mtSide").onclick = (e) => { const x = e.target.closest("[data-sc]"); if (!x) return; if (x.dataset.sc === "1") edit.sc = 1; else delete edit.sc; sync(); };
    q("[data-save]").onclick = () => {
      edit.ed = Date.now();   // the newer edit wins when two devices' bikes merge (account.js)
      const i = bikes.findIndex((x) => x.id === edit.id);
      if (i >= 0) bikes[i] = edit; else bikes.push(edit);
      bikeId = edit.id; store.set("motoBikes", bikes); store.set("motoBike", bikeId);
      dlg.close(); bikeChanged();
    };
    const del = q("[data-del]");
    if (del) del.onclick = async () => {
      if (!await box({ title: `Delete ${edit.name || "this bike"}?`, yes: "Delete", del: 1 })) return;
      if (window.tfAccount && window.tfAccount.gone) window.tfAccount.gone("motoBikes", edit.id);   // so the account doesn't bring it back
      bikes = bikes.filter((x) => x.id !== edit.id); bikeId = bikes[0] && bikes[0].id;
      store.set("motoBikes", bikes); store.set("motoBike", bikeId); dlg.close(); bikeChanged();
    };
    sync();
    if (!dlg.open) dlg.showModal();
  }
  $("mtBike").addEventListener("click", openBikes);
  function bikeChanged() {
    renderBike(); paintRoads(); drawRange(); renderKey(); renderTrips();
    if (route) renderRoute();
    if (spot) renderSpot();   // a road's card: "likely too narrow for a sidecar" comes and goes with the bike
    scCheck();
  }
  // Sidecar on or off (r.sc = the bike closuresOf last checked the route for): a planned route is planned again, around
  // paths and trails or back on them; a file's line, or any route while riding, only has its closures checked again (the
  // line never moves under a rider, as the 10-minute check). While a route is still planned or checked, nothing here: the
  // end of that check calls this again (code review 2026-12-17: a switch made then was lost).
  const scAction = (o) => (!o.route || o.busy || !!o.route.sc === o.sc ? "" : !o.route.file && o.planN >= 2 && !o.riding ? "plan" : "check");
  function scCheck() {
    const riding = !!(window.tfRide && window.tfRide.riding && window.tfRide.riding());
    const what = scAction({ route, busy: building || !!(route && route.checking), sc: !!cur().sc, planN: planPts.length, riding });
    if (what === "plan") buildRoute();
    else if (what === "check") {
      const r = route;
      r.checking = true; r.sc = !!cur().sc;
      closuresOf(r, r.file ? [] : r.pts).then((c) => { r.checking = false; if (route !== r) return; if (c) r.closures = c; renderRoute(); scCheck(); }).catch(() => { r.checking = false; });
    }
  }

  // ---------- dirt roads (vector tiles) ----------
  // OpenFreeMap's tiles have every road's class and whether it's paved: unpaved roads come at zoom 11-12, tracks at 13.
  const ROAD_CLASSES = ["track", "minor", "service", "tertiary", "secondary", "primary", "trunk"];
  const ROAD_FILTER = ["all", ["in", ["get", "class"], ["literal", ROAD_CLASSES]], ["any", ["==", ["get", "class"], "track"], ["==", ["get", "surface"], "unpaved"]], ["!=", ["get", "brunnel"], "tunnel"]];
  function roadPaint() {
    const cap = capOf(cur()), col = (g) => FIT[fitOf(g, cap)][1];
    return ["case", ["==", ["get", "class"], "track"], col(3), col(2)];
  }
  // The far dirt roads (index.html's tfdirt://, zoom 7 to 12): "c" is "t" for a track, "r" for a gravel road.
  function farPaint() {
    const cap = capOf(cur()), col = (g) => FIT[fitOf(g, cap)][1];
    return ["case", ["==", ["get", "c"], "t"], col(3), col(2)];
  }
  const DIRT = { type: "vector", minzoom: 7, maxzoom: 11, tiles: ["tfdirt://{z}/{x}/{y}"], attribution: "Dirt roads: OpenStreetMap" };
  // OpenFreeMap carries gravel roads only from zoom 13 and tracks from 14, so zoomed out (or far off in a tilted 3D
  // view, which draws the distance from zoomed-out tiles) the dirt roads went missing (alex 2026-11-17, recording: the
  // green dashed roads vanished as the 3D map tilted). Up to zoom 13 they come from our own far dirt-road tiles (far =
  // that source's id, when tfdirt:// is set up), as in ADV topo; from 13, OpenFreeMap's own.
  function roadLayers(src, prefix, far) {
    const width = ["interpolate", ["linear"], ["zoom"], 9, 1.2, 12, 2.6, 15, 4.5];
    const z = far ? { minzoom: 13 } : {};
    const farLayers = !far ? [] : [
      { id: prefix + "far-case", type: "line", source: far, "source-layer": "dirt", maxzoom: 13, minzoom: 9, layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#fff", "line-opacity": 0.7, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 2.2, 12.9, 4.4] } },
      { id: prefix + "far-road", type: "line", source: far, "source-layer": "dirt", maxzoom: 13, filter: ["!=", ["get", "c"], "t"], layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": farPaint(), "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 10, 1.1, 12.9, 2.5] } },
      { id: prefix + "far-track", type: "line", source: far, "source-layer": "dirt", maxzoom: 13, filter: ["==", ["get", "c"], "t"], layout: { "line-join": "round" },
        paint: { "line-color": farPaint(), "line-width": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 10, 1.1, 12.9, 2.5], "line-dasharray": [2, 1] } },
    ];
    return [...farLayers,
      { id: prefix + "case", type: "line", source: src, "source-layer": "transportation", filter: ROAD_FILTER, layout: { "line-cap": "round", "line-join": "round" }, ...z,
        paint: { "line-color": "#fff", "line-opacity": 0.85, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 2.6, 12, 4.6, 15, 7] } },
      { id: prefix + "road", type: "line", source: src, "source-layer": "transportation", filter: ["all", ROAD_FILTER, ["!=", ["get", "class"], "track"]], layout: { "line-cap": "round", "line-join": "round" }, ...z,
        paint: { "line-color": roadPaint(), "line-width": width } },
      { id: prefix + "track", type: "line", source: src, "source-layer": "transportation", filter: ["all", ROAD_FILTER, ["==", ["get", "class"], "track"]], layout: { "line-join": "round" }, ...z,
        paint: { "line-color": roadPaint(), "line-width": width, "line-dasharray": [2, 1] } },
    ];
  }
  const dirtOk = () => !!(window.tfDirtProtocol && window.tfDirtProtocol());
  map.createPane("motoGL").style.zIndex = 360;
  map.getPane("motoGL").style.pointerEvents = "none";
  let gl = null, glLoading = null;
  // While the 3D map is on, the flat map's roads are let go (its own graphics context and road tiles): kept hidden
  // under the 3D map, they were a second map's worth of phone memory, and drawn again all at once when going back to
  // the flat map. The usage page showed the iPhone app dying twice there, on the Roads tab just after the 3D map
  // (alex 2026-11-16). Back on the flat map they come again (map3d.js sends "tf:3d" once its memory is let go).
  // The same under the phone's own map once it draws Moto's roads itself (native-moto.js tells native3d(true)): a second
  // graphics context and road tiles nobody sees, moved with every move of the native map (native 3D lag review,
  // 2026-11-29). The road under a tap or under you on a ride then comes from OpenFreeMap's own tile there (ofmRoadAt).
  let natRoads = false, natHooked = false, natT = 0;
  const underNative = () => natRoads && !!(window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen());
  // Back on the flat map: its roads come again (right away on the native map's "closed"; within 2 s when it didn't open
  // after all, which sends no "closed").
  function natCheck() {
    clearTimeout(natT);
    if (!natRoads) return;
    if (underNative()) { natT = setTimeout(natCheck, 2000); return; }
    natRoads = false;
    showRoads(isMoto() && shown.has("roads"));
  }
  const flat3d = () => map.getContainer().classList.contains("is3d") || underNative();
  async function showRoads(on) {
    if (on && flat3d()) on = false;
    if (!on) { if (gl) { map.removeLayer(gl); gl = null; } return; }
    if (gl || glLoading) return;
    glLoading = window.tfLoadVectorLib ? window.tfLoadVectorLib().catch(() => null) : Promise.resolve(null);
    await glLoading; glLoading = null;
    if (!isMoto() || !shown.has("roads") || gl || !L.maplibreGL || flat3d()) return;
    gl = L.maplibreGL({ pane: "motoGL", interactive: false, attributionControl: false, style: { version: 8, sources: dirtOk() ? { m: OFM, d: DIRT } : { m: OFM }, layers: roadLayers("m", "mt-", dirtOk() ? "d" : null) } }).addTo(map);
  }
  // BC's forest service and other resource roads (DataBC FTEN), drawn from zoom 9: the OpenStreetMap tiles above only
  // carry dirt roads from zoom 13 and tracks from 14, too close in to plan a day. Coloured like a good gravel road for
  // your bike (most are), since the map image can't say which; tap one for its own details.
  const FTEN = "pub:WHSE_FOREST_TENURE.FTEN_ROAD_SECTION_LINES_SVW";
  // Thin and light when far out (alex 2026-11-17, "it looks weird with all the dirt roads": a whole island of 2 px green
  // lines), full width from zoom 13. DataBC draws each rule at its own map scale (zoom 11 and out, 12, 13 and in).
  const ftenSld = () => {
    const c = FIT[fitOf(2, capOf(cur()))][1];
    const rule = (min, max, w, o) => `<Rule>${min ? `<MinScaleDenominator>${min}</MinScaleDenominator>` : ""}${max ? `<MaxScaleDenominator>${max}</MaxScaleDenominator>` : ""}<LineSymbolizer><Stroke><CssParameter name="stroke">${c}</CssParameter><CssParameter name="stroke-width">${w}</CssParameter><CssParameter name="stroke-opacity">${o}</CssParameter></Stroke></LineSymbolizer></Rule>`;
    return `<StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld"><NamedLayer><Name>${FTEN}</Name><UserStyle><FeatureTypeStyle>${rule(200000, 0, 0.7, 0.45)}${rule(100000, 200000, 1.2, 0.65)}${rule(0, 100000, 2, 0.8)}</FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>`;
  };
  // The same forest roads as map images for a 3D map (map3d.js here, and the iPhone's native 3D through native-moto.js).
  const ftenTiles = (sld) => `https://openmaps.gov.bc.ca/geo/pub/wms?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=${encodeURIComponent(FTEN)}&STYLES=&FORMAT=image%2Fpng&TRANSPARENT=true&SRS=EPSG%3A3857&WIDTH=256&HEIGHT=256&SLD_BODY=${encodeURIComponent(sld)}&BBOX={bbox-epsg-3857}`;
  const ftenLayer = L.tileLayer.wms("https://openmaps.gov.bc.ca/geo/pub/wms", { layers: FTEN, styles: "", format: "image/png", transparent: true, SLD_BODY: ftenSld(), minZoom: 9, maxZoom: 19, pane: "motoGL", bounds: L.latLngBounds([48.2, -139.1], [60, -114]), attribution: "DataBC" });
  function paintRoads() {
    if (ftenLayer._map) ftenLayer.setParams({ SLD_BODY: ftenSld() });
    if (gl3 && gl3.getSource && gl3.getSource("mt-ften") && gl3.__mtSld !== ftenSld()) sync3d();
    const g = gl && gl.getMaplibreMap && gl.getMaplibreMap(), paint = roadPaint();
    for (const m of [g, gl3]) {
      if (!m || !m.getLayer) continue;
      for (const id of ["mt-road", "mt-track"]) if (m.getLayer(id)) m.setPaintProperty(id, "line-color", paint);
      for (const id of ["mt-far-road", "mt-far-track"]) if (m.getLayer(id)) m.setPaintProperty(id, "line-color", farPaint());
    }
  }
  // The dirt road under a point of the map, from the drawn tiles: { name, class, surface } or null.
  function tileRoadAt(lat, lon, px = 12) {
    const m = gl && gl.getMaplibreMap && gl.getMaplibreMap();
    if (!m || !m.getLayer("mt-road")) return null;
    try {
      const p = m.project([lon, lat]);
      const hits = m.queryRenderedFeatures([[p.x - px, p.y - px], [p.x + px, p.y + px]], { layers: ["mt-road", "mt-track"] });
      return hits.length ? { ...hits[0].properties } : null;
    } catch { return null; }
  }
  // The same from OpenFreeMap's zoom 14 tile at the point (read with moto-roads.js), with the roads layer's own filter,
  // for when the flat map's roads are let go under the phone's own map. Below zoom 13 the drawn roads are the far tiles,
  // which have no details: null there, as tileRoadAt. The last tile read is kept (a ride asks every 4 s).
  let ofmTmpl = null, ofmLast = null, ofmFail = 0;
  const segPx = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0; return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
  async function ofmRoadAt(lat, lon, px = 12, any = false) {
    const z = map.getZoom();
    // Tracks are drawn from zoom 14 (OpenFreeMap's zoom 13 tiles have none). After a failure (no signal and not saved:
    // the service worker answers saved maps), a rest of 30 s.
    if (z < 13 || (!any && !shown.has("roads")) || Date.now() - ofmFail < 30000) return null;
    try {
      const R = await loadRoads(), dec = R && (R.decode || R._decode);
      if (!dec) return null;
      if (!ofmTmpl) ofmTmpl = fetch(OFM.url).then((r) => r.json()).then((j) => j.tiles[0]).catch((e) => { ofmTmpl = null; throw e; });
      const tmpl = await ofmTmpl, n = 2 ** 14, sn = Math.sin((lat * Math.PI) / 180);
      const x = ((lon + 180) / 360) * n, y = (0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * n, tx = Math.floor(x), ty = Math.floor(y), key = tx + "/" + ty;
      if (!ofmLast || ofmLast.key !== key) {
        const r = await fetch(tmpl.replace("{z}", 14).replace("{x}", tx).replace("{y}", ty));
        if (!r.ok) { ofmFail = Date.now(); return null; }
        ofmLast = { key, t: dec(new Uint8Array(await r.arrayBuffer())) };
      }
      const t = ofmLast.t, e = t.extent, x0 = (x - tx) * e, y0 = (y - ty) * e;
      let best = null, bd = (px * 2 ** (14 - z) * e) / 256;   // screen pixels to tile units (256 px tiles)
      for (const f of t.transportation) {
        const g = f.tags;
        if (!ROAD_CLASSES.includes(g.class) || (g.class === "track" && z < 14) || !(g.class === "track" || g.surface === "unpaved") || g.brunnel === "tunnel") continue;
        for (const ln of f.lines) for (let i = 1; i < ln.length; i++) { const d = segPx(x0, y0, ln[i - 1], ln[i]); if (d < bd) { bd = d; best = g; } }
      }
      return best ? { ...best } : null;
    } catch { ofmFail = Date.now(); return null; }
  }

  // ---------- points: gas, camping, hot springs, shops, ferries ----------
  const PT = {
    fuel: { c: "#1971c2", t: "⛽", name: "Gas station" }, camp: { c: "#2b8a3e", t: "⛺", name: "Campsite" }, rec: { c: "#2b8a3e", t: "⛺", name: "BC rec site" },
    hot: { c: "#e64980", t: "♨", name: "Hot spring" }, shop: { c: "#5f3dc4", t: "🔧", name: "Moto shop" }, ferry: { c: "#0b7285", t: "⛴", name: "Ferry" },
    road: { c: "#b45309", t: "🚧", name: "Rider road report" },   // road-reports.js: [lat, lon, its line, its fade]
  };
  const pts = { fuel: null, camp: null, hot: null, shop: null, ferry: null };   // [[lat, lon, name, extra]] for all of Canada, or null
  const ptsGot = {}, live = { fuel: new Map(), camp: new Map(), hot: new Map(), shop: new Map(), ferry: new Map() };   // live = from OpenStreetMap, by 0.5° cell
  let liveMode = false;   // the nightly files aren't there yet: ask OpenStreetMap for what's on screen
  function loadPts(k) {
    if (!ptsGot[k]) ptsGot[k] = getJ(`ca/moto/${k}.json`, 20000).then((j) => { pts[k] = (j.list || []).map(cleanName); drawPoints(); }).catch(() => { liveMode = true; loadLive(); });
    return ptsGot[k];
  }
  const OP_Q = {
    fuel: 'nwr["amenity"="fuel"]', camp: 'nwr["tourism"~"^(camp_site|wilderness_hut|alpine_hut)$"]', hot: 'nwr["natural"="hot_spring"]',
    shop: 'nwr["shop"~"^(motorcycle|motorcycle_repair)$"]', ferry: 'nwr["amenity"="ferry_terminal"]',
  };
  // One ask for the view (up to about 130 km across, kept by 0.5° cell), to the main Overpass server first and, if it
  // hasn't answered in 2.5 s, the other one too: the first answer wins (same as planner.js).
  let liveBusy = false, liveState = "";   // "", "loading", "fail"
  // The kind and fee words of a campsite, as scripts/build-moto.mjs writes them ("walkin fee", "hut", "camp free").
  const campWord = (t) => [t.tourism === "camp_site" ? (t.backcountry === "yes" ? "walkin" : t.camp_site === "basic" ? "basic" : "camp") : t.tourism === "caravan_site" ? "rv" : "hut",
    t.fee === "no" ? "free" : t.fee === "yes" ? "fee" : ""].filter(Boolean).join(" ");
  async function loadLive() {
    if (!liveMode || liveBusy || !isMoto() || map.getZoom() < 8) return;
    const c = map.getCenter(), b = map.getBounds();
    const s = Math.max(b.getSouth(), c.lat - 0.6), n = Math.min(b.getNorth(), c.lat + 0.6), w = Math.max(b.getWest(), c.lng - 0.9), e = Math.min(b.getEast(), c.lng + 0.9);
    const cells = [];
    for (let la = Math.floor(s * 2) / 2; la < n; la += 0.5) for (let lo = Math.floor(w * 2) / 2; lo < e; lo += 0.5) cells.push(`${la},${lo}`);
    const kinds = Object.keys(OP_Q).filter((k) => pts[k] == null && (shown.has(k) || k === "fuel"));
    if (!kinds.length || cells.every((key) => kinds.every((k) => live[k].has(key)))) return;
    const S = Math.floor(s * 2) / 2, W = Math.floor(w * 2) / 2, N = Math.ceil(n * 2) / 2, E = Math.ceil(e * 2) / 2;
    const q = `[out:json][timeout:25];(${kinds.map((k) => `${OP_Q[k]}(${S},${W},${N},${E});`).join("")});out center tags;`;
    const ask = (u) => getJ(u, 30000, { method: "POST", body: "data=" + encodeURIComponent(q) });
    liveBusy = true; liveState = "loading"; zoomNote();
    let j = null;
    try { j = await Promise.any([ask(OVERPASS[0]), new Promise((ok) => setTimeout(ok, 2500)).then(() => ask(OVERPASS[1]))]); } catch {}
    liveBusy = false;
    if (!j) { liveState = "fail"; zoomNote(); return; }
    liveState = "";
    for (let la = S; la < N; la += 0.5) for (let lo = W; lo < E; lo += 0.5) for (const k of kinds) live[k].set(`${la},${lo}`, []);
    for (const el of j.elements || []) {
      const t = el.tags || {}, la2 = el.lat ?? (el.center && el.center.lat), lo2 = el.lon ?? (el.center && el.center.lon);
      if (la2 == null) continue;
      const k = t.amenity === "fuel" ? "fuel" : t.tourism ? "camp" : t.natural === "hot_spring" ? "hot" : t.shop ? "shop" : t.amenity === "ferry_terminal" ? "ferry" : null;
      const key = `${Math.floor(la2 * 2) / 2},${Math.floor(lo2 * 2) / 2}`;
      if (k && kinds.includes(k) && live[k].has(key)) live[k].get(key).push([la2, lo2, realName(t.name) || realName(t.brand) || "", k === "camp" ? campWord(t) : k === "fuel" && t.brand ? t.brand : "", `${el.type[0]}${el.id.toString(36)}`]);
    }
    zoomNote(); drawPoints(); drawRange(); renderNear();
  }
  // One point per place: the same name within 300 m is shown once (Riverside Resort Campground was mapped three
  // times, as an RV park and a campground, and listed three times under Near you, 2026-11-02).
  const SAME_M = 300, deduped = new WeakMap();
  function onePerPlace(list) {
    const far = (a, b) => Math.hypot(a[0] - b[0], (a[1] - b[1]) * Math.cos(a[0] * Math.PI / 180)) * 111320 >= SAME_M;
    const names = list.map((p) => String(p[2] || "").trim().toLowerCase()), times = new Map(), seen = new Map();
    for (const n of names) times.set(n, (times.get(n) || 0) + 1);
    return list.filter((p, i) => {
      const n = names[i];
      if (!n || times.get(n) < 2) return true;
      // Cells about 400 m wide: a 300 m twin is in this cell or the next.
      let cells = seen.get(n);
      if (!cells) seen.set(n, cells = new Map());
      const k = Math.round(p[0] / 0.004) * 1e6 + Math.round(p[1] / 0.006);
      for (const la of [-1e6, 0, 1e6]) for (let lo = -1; lo <= 1; lo++) { const near = cells.get(k + la + lo); if (near && near.some((q) => !far(q, p))) return false; }
      const own = cells.get(k);
      own ? own.push(p) : cells.set(k, [p]);
      return true;
    });
  }
  const liveOne = {};   // k -> [cells and points it was made from, list]
  // Campsites and BC rec sites, a site in both once, for the places to sleep and loop stops. Alpine and wilderness huts
  // and backcountry walk-in sites stay on the map but out of these lists: they're reached on foot, not by bike (deep
  // phone test 2026-11-21: Wedgemount's hut and lake campground were offered for a moto trip).
  const notHut = (p) => !/^(hut|walkin)\b/.test(String(p[3] || ""));
  // A campsite on OpenStreetMap that is a closed rec site (within 500 m, as recIdAt) leaves these lists with it.
  // (kept until either list changes, a closed site counted too: it was worked out again for all of Canada at each switch to
  // Adventure moto)
  let campsKept = [];
  const campsAll = () => {
    const camp = listOf("camp"), all = recAll(), key = `${recCells.size}:${all.length}`;
    if (campsKept[0] !== camp || campsKept[1] !== key) {
      const shut = all.filter((p) => p.shut), gone = (p) => shut.some((r) => Math.abs(r[0] - p[0]) < 0.005 && kmBetween([r[0], r[1]], [p[0], p[1]]) < 0.5);
      campsKept = [camp, key, onePerPlace([...camp.filter((p) => notHut(p) && !(shut.length && gone(p))), ...recList()])];
    }
    return campsKept[2];
  };
  const listOf = (k) => {
    if (!pts[k]) {
      const cells = [...live[k].values()], tag = cells.length + ":" + cells.reduce((n, c) => n + c.length, 0);
      if (!liveOne[k] || liveOne[k][0] !== tag) liveOne[k] = [tag, onePerPlace(cells.flat())];
      return liveOne[k][1];
    }
    if (!deduped.has(pts[k])) deduped.set(pts[k], onePerPlace(pts[k]));
    return deduped.get(pts[k]);
  };
  // BC rec sites (DataBC), asked for the view: many are free campsites on forest roads.
  const recCells = new Map();
  const inBCbox = (lat, lon) => lat > 48.2 && lat < 60 && lon > -139.1 && lon < -114;
  async function loadRec() {
    if (!isMoto() || !shown.has("camp") || map.getZoom() < 8) return;
    const b = map.getBounds(), todo = [];
    for (let la = Math.floor(b.getSouth()); la < b.getNorth(); la++) for (let lo = Math.floor(b.getWest()); lo < b.getEast(); lo++) if (inBCbox(la + 0.5, lo + 0.5) && !recCells.has(`${la},${lo}`)) todo.push([la, lo]);
    for (const [la, lo] of todo.slice(0, 4)) {
      recCells.set(`${la},${lo}`, []);
      const p = new URLSearchParams({ service: "WFS", version: "2.0.0", request: "GetFeature", typeName: "pub:WHSE_FOREST_TENURE.FTEN_REC_SITE_POINTS_SVW", outputFormat: "application/json", srsName: "EPSG:4326", count: "1000",
        propertyName: "PROJECT_NAME,NUM_CAMP_SITES,FOREST_FILE_ID,MAINTAIN_STD_DESC,CLOSURE_DESCRIPTION,GEOMETRY", CQL_FILTER: `BBOX(GEOMETRY,${lo},${la},${lo + 1},${la + 1},'EPSG:4326')` });
      const j = await getJ(`${WFS}?${p}`, 15000).catch(() => null);
      if (!j) { recCells.delete(`${la},${lo}`); continue; }
      recCells.set(`${la},${lo}`, (j.features || []).filter((f) => f.geometry && f.properties.NUM_CAMP_SITES > 0)
        .map((f) => Object.assign([f.geometry.coordinates[1], f.geometry.coordinates[0], titleCase(f.properties.PROJECT_NAME || "Rec site"), `${f.properties.NUM_CAMP_SITES} sites`, f.properties.FOREST_FILE_ID, f.properties.MAINTAIN_STD_DESC || ""], { rec: 1, shut: recShut(f.properties) })));
    }
    drawPoints();
  }
  const titleCase = (s) => String(s).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  // A site the province's record lists as closed keeps its pin (its card leads with the closure) and leaves the lists of
  // places to sleep, the loops and the trips (rules 9 and 13 check, 2027-01-01).
  const recShut = (r) => { const P = window.tfPointInfo, c = P && P.recShut ? P.recShut(r) : null; return !!(c && c.shut); };
  const recAll = () => [...recCells.values()].flat(), recList = () => recAll().filter((p) => !p.shut);

  map.createPane("moto").style.zIndex = 610;
  map.createPane("motoLines").style.zIndex = 430;
  map.createPane("motoRules").style.zIndex = 355;
  const ptLayer = L.layerGroup(), rangeLayer = L.layerGroup(), routeLayer = L.layerGroup(), wpLayer = L.layerGroup(), rulesLayer = L.layerGroup(), spotLayer = L.layerGroup();
  (window.tfToolLayers = window.tfToolLayers || {}).motoPlan = [routeLayer, wpLayer];   // native 3D draws them itself (native-tools.js)
  const lineRenderer = L.canvas({ pane: "motoLines", padding: 0.3, tolerance: L.Browser.touch ? 10 : 5 });
  const rulesRenderer = L.canvas({ pane: "motoRules", padding: 0.3 });
  const allMoto = [ptLayer, rangeLayer, routeLayer, wpLayer, rulesLayer, spotLayer];
  // The line icon written in (line-icons.js would swap the emoji a frame later), so native 3D's pins (native-pins.js),
  // read off these, never catch an emoji there and fall back to the app's plain square.
  const pinTx = (k) => { const d = window.tfLine ? window.tfLine(PT[k].t, "1.2em") : PT[k].t; return /^<svg/.test(d) ? d.replace(/^<svg/, '<svg class="tf-pin-line"') : d; };
  const pinIcon = (k) => L.divIcon({ className: "mt-stop", html: `<div class="mt-pin" style="background:${PT[k].c}">${pinTx(k)}</div>`, iconSize: [0, 0] });
  const ICONS = Object.fromEntries(Object.keys(PT).map((k) => [k, pinIcon(k)]));
  let pts3d = [], nativeWait = 0;
  // The phones' native 3D map (native-moto.js) gets Moto's roads again when they change while it's open (the stops go
  // as the flat map's pins, native-pins.js): not after every move, which only changes the stops.
  let natKey = null;
  const toNative = () => {
    const N = window.tfNative;
    if (!N || !N.isOpen || !N.send || !N.isOpen()) return;
    const cap = isMoto() ? capOf(cur()) : 0, key = isMoto() ? [shown.has("roads"), fitOf(2, cap), fitOf(3, cap)].join("|") : null;
    if (key != null && key === natKey) return;
    natKey = key;
    clearTimeout(nativeWait);
    nativeWait = setTimeout(() => N.send("moto"), 300);
  };
  function drawPoints() {
    ptLayer.clearLayers(); pts3d = [];
    if (!isMoto()) { sync3d(); toNative(); return; }   // left Moto: a native map still open clears its stops and roads (native-moto.js)
    const z = map.getZoom(), b = map.getBounds().pad(0.15);
    // Pins close together sit side by side, three or more as one pin with their count (pin-spread.js), on every map:
    // close up, none is left out any more (ADV bug hunt K4, 2026-12-17: a campsite beside a gas station vanished; alex
    // 2026-12-13 "if their is more you can separate them when we zoom closer"). Fuel first, then campsites, hot springs...
    // Zoomed out (under 11) crowded ones still wait for a closer zoom, as before (hundreds of pins there cost a tenth
    // of a second per move: speed rule); from 11 every pin is drawn and laid out.
    const room = [], GAP = z < 11 ? 24 : 0;
    const put = (k, p) => {
      if (!b.contains([p[0], p[1]])) return;
      if (k === "camp" && window.tfHiddenPlace && window.tfHiddenPlace({ n: p[2], lat: p[0], lon: p[1] })) return;   // hidden-places.js (Tom's Hut)
      pts3d.push({ k, p });
      if (GAP) {
        const q = map.latLngToContainerPoint([p[0], p[1]]);
        if (room.some((o) => Math.abs(o.x - q.x) < GAP && Math.abs(o.y - q.y) < GAP)) return;
        room.push(q);
      }
      // tfSub: what it is, for its card on the phones' native 3D map (native-pins.js).
      // a rider report's title is its own sentence: in the app's language for the native 3D card (K7, 2026-12-17)
      const ttl = p[2] && k === "road" && window.tfLang && window.tfLang.t ? window.tfLang.t(p[2]) : p[2];
      const m = L.marker([p[0], p[1]], { pane: "moto", icon: ICONS[k], keyboard: false, title: ttl || PT[k].name, tfSub: PT[k].name, opacity: k === "road" ? p[3] : 1 });
      m.on("click", (e) => { L.DomEvent.stopPropagation(e); openPoint(k, p); });
      ptLayer.addLayer(m);
    };
    for (const k of ["fuel", "camp", "hot", "shop", "ferry"]) {
      if (!shown.has(k) || z < (LAYERS[k].minZoom || 0)) continue;
      const list = listOf(k);
      let n = 0;
      for (const p of list) { if (n > 400) break; if (b.contains([p[0], p[1]])) { put(k, p); n++; } }
    }
    if (shown.has("camp") && z >= 8) for (const p of recAll()) put("rec", p);
    // Rider road reports first in line for room? No: after the stops, so a gas station is never hidden by one. Faded by age.
    const R = RR();
    if (R && shown.has("reports") && z >= LAYERS.reports.minZoom) R.inBox(b).forEach((r) => put("road", [r.lat, r.lon, R.label(r), R.fade(r), r.id]));
    sync3d();
    toNative();
  }
  // A tap on a dot: its card. On a phone the sheet comes up to half if it was down, with the card at its top, so the
  // tap visibly does something (it only filled a card under the closed sheet before).
  function openPoint(k, p) {
    // A rider road report opens the road's own card there, with the reports and the form (road-reports.js).
    if (k === "road") setSpot(p[0], p[1], "tap"); else
    setSpot(p[0], p[1], "pin", { k, p });
    spotUp();
  }
  // The spot's card at the top of the sheet, for a tap on a dot or anywhere on the map. The scroll comes after the tab
  // opens, which puts the panel back at its top: a map tap from the Map tab showed only "This spot" at the very bottom
  // of the screen, the card itself below it (phone test 2026-12-25).
  function spotUp() {
    toPanel(); showCard($("mtSpot"));
    // after this tap's copy on the flat map (in 3D), which lowers the sheet
    if (phone() && window.tfSnapTo) setTimeout(() => {
      if (document.querySelector(".panel.sheet-peek")) window.tfSnapTo("half");
      setTimeout(() => { const el = $("mtSpot"); if (isMoto() && el && !el.hidden) showCard(el); }, 350);   // (closed meanwhile: the panel stays put)
    }, 50);
  }

  // ---------- fuel range ----------
  let you = null;   // { lat, lon } from the map's location dot
  { const y = window.tfYouNow ? window.tfYouNow() : null; if (y) you = { lat: y.lat, lon: y.lon }; }   // a dot found before Moto loaded
  let youT = 0;   // when the dot's fix came (Send my location says it)
  window.addEventListener("tf:you", (e) => { you = { lat: e.detail.lat, lon: e.detail.lon }; youT = Date.now(); if (isMoto()) { drawRange(); if (!spot || spot.how === "centre") renderNear(); } });
  function drawRange() {
    rangeLayer.clearLayers();
    if (!isMoto() || !shown.has("range") || !bike()) return;
    const from = (route && route.pts[0]) || (you && [you.lat, you.lon]);
    if (!from) return;
    const r = usable(cur()) * 1000;
    rangeLayer.addLayer(L.circle(from, { renderer: lineRenderer, radius: r, color: "#1971c2", weight: 2.5, dashArray: "8 7", fill: false, interactive: false }));
    rangeLayer.addLayer(L.marker(L.latLng(from[0] + r / 111320, from[1]), { pane: "moto", interactive: false, keyboard: false,
      icon: L.divIcon({ className: "", html: `<div class="mt-mud" style="color:#1971c2;text-shadow:0 0 3px #fff,0 0 3px #fff">${window.tfLine ? window.tfLine("⛽", 14) : ""} ${usable(cur())} km</div>`, iconSize: [0, 0] }) }));
  }

  // ---------- dirt today (the card) ----------
  // Open-Meteo (free, no key), several squares per call: rain of the last 3 days and the next day, the top soil's
  // moisture, snow on the ground and the temperature.
  const MUD = {
    good: ["No mud signal", "#868e96", "Little rain in the last 24 h and no wet soil in the weather model"], dust: ["Dusty", "#d4a017", "Little rain and very low soil moisture in the weather model: may be dusty"], slick: ["Slick", "#f08c00", "Damp in the weather model: may be slick on clay and rock"],
    mud: ["Muddy", "#8b5a2b", "Wet in the weather model: may be muddy and rutted, can ride a grade harder"], snow: ["Snow", "#4dabf7", "Snow on the ground in the weather model"],
  };
  const mudCache = new Map();   // "lat,lon" (cell centre) -> { at, w }
  const MUD_TTL = 3600e3;
  function mudOf(w, tomorrow) {
    if (!w) return null;
    const h = w.hourly, now = Date.now();
    let i = h.time.findIndex((t) => new Date(t + "Z").getTime() - w.utc_offset_seconds * 1000 > now) - 1;
    if (i < 0) i = h.time.length - 1;
    if (tomorrow) i += 24;
    if (i >= h.time.length) return null;   // a kept forecast that ends before then
    const sum = (a, b) => h.precipitation.slice(Math.max(0, a), Math.max(0, b)).reduce((x, y) => x + (y || 0), 0);
    const r24 = sum(i - 24, i + 1), r72 = sum(i - 72, i + 1), soil = h.soil_moisture_0_to_1cm[i], snow = h.snow_depth[i], t = h.temperature_2m[i];
    const k = snow >= 0.03 ? "snow" : r24 >= 8 || soil >= 0.42 ? "mud" : r24 >= 2 || soil >= 0.34 ? "slick" : r72 < 0.5 && soil != null && soil < 0.14 && t >= 18 ? "dust" : "good";
    return { k, r24, r72, soil, snow, t };
  }
  // One call at a time, so a spot asked for twice at once (the map moving while the card fills) is fetched once and
  // Open-Meteo's rate limit is never hit.
  let weatherQ = Promise.resolve();
  const weatherAt = (cells) => (weatherQ = weatherQ.catch(() => {}).then(() => weatherNow(cells)));
  async function weatherNow(cells) {
    const need = cells.filter((c) => { const x = mudCache.get(c.join(",")); return !x || Date.now() - x.at > MUD_TTL; });
    for (let i = 0; i < need.length; i += 40) {
      const part = need.slice(i, i + 40);
      const p = new URLSearchParams({ latitude: part.map((c) => c[0].toFixed(3)).join(","), longitude: part.map((c) => c[1].toFixed(3)).join(","),
        hourly: "precipitation,soil_moisture_0_to_1cm,snow_depth,temperature_2m", past_days: "3", forecast_days: "2", timezone: "GMT" });
      const j = await getJ(`https://api.open-meteo.com/v1/forecast?${p}`, 15000).catch(() => null);
      if (!j) break;
      (Array.isArray(j) ? j : [j]).forEach((w, n) => { w.utc_offset_seconds = 0; mudCache.set(part[n].join(","), { at: Date.now(), w }); });
    }
    return cells.map((c) => (mudCache.get(c.join(",")) || {}).w || null);
  }
  // The card's own place is checked against three models (wxcheck.js: the middle of GEM, ECMWF and GFS) and names
  // them; the map's mud squares stay on the one-model call (many squares at once). ADV review 2026-12-08: the card
  // read one model and named no source.
  const cardCache = new Map();   // "lat,lon" -> { at, w }
  // The last soil read at 12 places, for a forecast kept on the phone (3 days at most, as the forecast): { k, at, t0, v }.
  const soils = () => { try { return JSON.parse(localStorage.getItem("tf:motoSoil") || "[]").filter((x) => Date.now() - x.at < 3 * 864e5); } catch { return []; } };
  const keptSoil = (k) => soils().find((x) => x.k === k) || null;
  function keepSoil(k, h) {
    const x = { k, at: Date.now(), t0: Date.parse(h.time[0] + "Z"), v: h.soil_moisture_0_to_1cm };
    try { localStorage.setItem("tf:motoSoil", JSON.stringify([x, ...soils().filter((y) => y.k !== k)].slice(0, 12))); } catch {}
    return x;
  }
  async function weatherCard(c) {
    const key = c.join(","), x = cardCache.get(key);
    if (x && Date.now() - x.at < MUD_TTL) return x.w;
    if (!(window.tfWx && window.tfWx.getChecked)) return (await weatherAt([c]))[0];
    const p = new URLSearchParams({ latitude: c[0].toFixed(3), longitude: c[1].toFixed(3),
      hourly: "precipitation,soil_moisture_0_to_1cm,snow_depth,temperature_2m", past_days: "3", forecast_days: "5", timezone: "GMT" });   // 5: kept 3 days, it still has a tomorrow
    // GEM, ECMWF and GFS give no top-centimetre soil moisture, so the three-model answer comes back without it and mud
    // was read from rain alone while the card spoke of "wet soil" (ADV bug hunt M6, 2026-12-11). Soil comes from the
    // map's one-model call (Open-Meteo's own pick, the same as the mud squares and MTB's loam), named on the card.
    // It is read next to the forecast, never waited for over a second: a late one changes the card when it comes in.
    const oneP = () => weatherAt([c]).then((a) => a[0], () => null);
    const soilP = getJ(`https://api.open-meteo.com/v1/forecast?${new URLSearchParams({ latitude: c[0].toFixed(3), longitude: c[1].toFixed(3), hourly: "soil_moisture_0_to_1cm", past_days: "3", forecast_days: "5", timezone: "GMT" })}`, 15000)
      .then((o) => (o.hourly && o.hourly.time ? keepSoil(key, o.hourly) : null)).catch(() => null);
    // The last one read is kept on the phone for when there is no signal (wxcheck.js), its soil too (keepSoil).
    const w = await window.tfWx.getChecked(`https://api.open-meteo.com/v1/forecast?${p}`, 15000, { saved: true }).catch(() => null);
    if (!w || !w.hourly) return oneP();
    w.utc_offset_seconds = 0;
    const H = w.hourly, sm = H.soil_moisture_0_to_1cm, day2 = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    if (w.check && w.check.splits) w.check.splits = w.check.splits.filter((s) => s.date <= day2);   // the card shows today and tomorrow
    if (!sm || !sm.some((v) => v != null)) {
      const put = (o) => { H.soil_moisture_0_to_1cm = H.time.map((t) => (o ? o.v[(Date.parse(t + "Z") - o.t0) / 36e5] ?? null : null)); w.soilOne = H.soil_moisture_0_to_1cm.some((v) => v != null); };
      const soon = await Promise.race([soilP, new Promise((r) => setTimeout(r, 1000))]);
      put(soon || (keptWx(w) ? keptSoil(key) : null));
      if (!soon) soilP.then((o) => { if (o && !keptWx(w) && (cardCache.get(key) || {}).w === w) { put(o); if (isMoto()) renderNow(); } });
    }
    cardCache.set(key, { at: Date.now() - (keptWx(w) ? MUD_TTL - 60000 : 0), w });   // a kept one is asked for again after a minute
    return w;
  }
  const keptWx = (w) => !!(window.tfWx && window.tfWx.savedOf && window.tfWx.savedOf(w));
  let nowSeq = 0;
  async function renderNow() {
    const el = $("mtNow"), at = spot || (you ? { lat: you.lat, lon: you.lon } : (() => { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; })());
    const c = [+(Math.round(at.lat / 0.05) * 0.05).toFixed(3), +(Math.round(at.lon / 0.05) * 0.05).toFixed(3)];
    const my = ++nowSeq;
    const place = spot && spot.how !== "centre" ? "At the spot you picked" : !spot && you ? "Near you" : "At the map's centre";
    const w = await weatherCard(c);
    if (my !== nowSeq) return;   // a slow answer for an earlier spot never lands over a later one (ADV bug hunt M4, 2026-12-11)
    if (keptWx(w)) window.tfWx.whenLate(w, () => { if (my === nowSeq && isMoto()) { cardCache.delete(c.join(",")); renderNow(); } }, true);
    const m = mudOf(w), t = mudOf(w, true);
    if (!m) { el.innerHTML = `<span>${svg(IC.drop, 16)} Dirt today: no forecast right now</span>`; return; }
    const [label, color, what] = MUD[m.k];
    // where it is for and when the forecast was read, next to the value (rule 9; ADV bug hunt K6, 2026-12-17)
    const got = (cardCache.get(c.join(",")) || {}).at || Date.now();
    const asOf = `<span class="mt-note">${place}${keptWx(w) ? "" : ` · forecast read ${new Date(got).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}</span>`;   // a kept one: its note below says when
    el.innerHTML = `<span><i class="mt-light" style="--c:${color}"></i><b>Dirt today: ${esc(label)}</b></span><span>${esc(what)}</span>
      <span>${m.r24 >= 0.5 ? `${m.r24.toFixed(0)} mm of ${m.t != null && m.t <= 0 ? "rain or snow (as water)" : "rain"} in 24 h` : m.r72 >= 0.5 ? `${m.r72.toFixed(0)} mm in 3 days` : "No rain in 3 days"}${m.t != null ? ` · ${Math.round(m.t)}°C` : ""}</span>
      ${t ? `<span>Tomorrow: <i class="mt-light" style="--c:${MUD[t.k][1]}"></i>${esc(MUD[t.k][0])}</span>` : ""}
      ${asOf}${window.tfWx && window.tfWx.noteHtml ? window.tfWx.noteHtml(w, { cls: "mt-note" }) : ""}${w.soilOne ? `<span class="mt-note">Soil moisture: Open-Meteo's best-match model only (the three models don't give it), estimate.</span>` : ""}`;
    if (window.tfWx && window.tfWx.dropRepeats) window.tfWx.dropRepeats($("motoPane"));   // Today card's same notes (T3)
  }

  // ---------- restricted riding areas (the layer once named "Where you can't ride": alex 2026-12-08) ----------
  // The Hunting rules outlines (hunting.js: parks, reserves, BC motor vehicle closures, Quebec zecs and wildlife
  // reserves, First Nation land, Alberta's Green Area), read for a motorcycle.
  const a0src = (a) => (a.k === "mvpr" ? "BC Motor Vehicle Prohibition Regulation, via DataBC" : a.k === "water" ? `${a.o === "mv" ? "Metro Vancouver" : "Capital Regional District"} (outline: DataBC community watersheds)` : !a.p || a.p === "bc" ? (a.k === "national" ? "Canada Lands Survey, via DataBC" : "DataBC (BC's parks and protected areas)") : a.k === "national" ? "the Canadian Protected and Conserved Areas Database or the province's data" : a.p === "ab" ? "Alberta's open data" : "the province's open data");
  const RULES = {
    no: { color: "#e03131", label: "No riding off public roads", kinds: {
      national: "National park: ride only the public roads. No off-road riding, and park passes apply.",
      qcpark: "Quebec national park (Sépaq): park roads only, with a day pass.",
      eco: "Ecological reserve: no motor vehicles.", wilderness: "Alberta wilderness area: no motor vehicles at all.",
      military: "Military land: closed to the public.", water: "Drinking water supply area: closed to the public.", mvpr: "Closed to motor vehicles (BC Motor Vehicle Prohibition Regulation): check the season and the vehicles it covers.",
    } },
    roads: { color: "#f08c00", label: "Park roads and marked trails only", kinds: {
      park: "Provincial park: stay on park roads; off-highway riding only where the park marks a trail for it.", protected: "Protected area: roads and marked trails only.",
      conservancy: "Conservancy: roads and marked trails only.", rec: "Recreation area: roads and marked trails only.", pra: "Alberta provincial recreation area: roads and designated trails only.",
      wildland: "Alberta wildland park: off-highway vehicles only on designated trails.", natural: "Alberta natural area: no off-highway vehicles off the roads.",
      nwa: "National wildlife area: roads open to the public only.", mbs: "Migratory bird sanctuary: public roads only.", refuge: "Wildlife refuge: public roads only.",
      consres: "Ontario conservation reserve: roads and trails open to vehicles only.", consarea: "Conservation area: the authority's roads only.", preserve: "Crown game preserve: public roads only.",
    } },
    fee: { color: "#f2b705", label: "Gate, fee or pass", kinds: {
      zec: "ZEC: register at the entry station and pay the day fee for the roads.", qcwres: "Quebec wildlife reserve (Sépaq): access fee at the gate, roads only.",
      outfit: "Outfitter's territory: the roads may be gated, ask the outfitter.",
    } },
    ask: { color: "#9c36b5", label: "Ask first", kinds: {
      reserve: "First Nation reserve: ride through only on public roads unless you have permission.", metis: "Metis settlement: ask the settlement before riding its roads.",
      settle: "Settlement land under a land claim agreement: ride through only on public roads unless you have the owner's permission.",
      rangeland: "Grazing land: ask the leaseholder.", pasture: "Provincial pasture: ask the pasture manager.",
    } },
    open: { color: "#2f9e44", label: "Public land", kinds: {
      provforest: "Manitoba provincial forest: Crown forest land. Public roads and trails are usually open to vehicles unless posted closed.",
      green: "Alberta Green Area: public forest land. Roads and designated trails; random camping is usually permitted (a Public Lands Camping Pass on the eastern slopes).",
      wmaopen: "Wildlife management area: public roads are usually open; gates may close for the season.", wild: "Wilderness area or biodiversity reserve: vehicles only on open roads.",
    } },
  };
  const ruleOf = (k) => { for (const [g, r] of Object.entries(RULES)) if (r.kinds[k]) return { g, color: r.color, label: r.label, text: r.kinds[k] }; return null; };
  // BC Motor Vehicle Prohibition Regulation areas (DataBC WAA_MVPR_AREAS_SP, built by build-hunting.mjs: t = its type,
  // d = its dates) read for a plated motorcycle on a given day. ADV video filming 2026-12-14: every route from Pavilion led
  // with "Closed to motor vehicles: Elephant Hills", even on Highway 99, on December 14; that area is an "ATV and Electric
  // Bicycle Hunting Closed Area", "Closed September 1 to December 10". So: snowmobile closures don't apply to a
  // motorcycle; a closure counts only on its dates ("Closed Year Round", "Closed April 1 to June 30 and September 1 to
  // February 28", "Seasonal Closure Jan 1 to April 15", "Open December 1 to May 31"; dates it can't read count as
  // closed); a Motor Vehicle Closed Area closes the roads it covers ("stop"); a hunting closure (no vehicle use for
  // hunting) and an ATV and e-bike closure are warnings with their rule. Returns null (doesn't apply to a motorcycle),
  // or { on, stop, label }.
  const MV_MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  function mvprOnDate(d, now = new Date()) {
    const s = String(d || "").toLowerCase().trim();
    if (!s || /year round|road closure/.test(s)) return true;
    const rx = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2}) to (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})/g;
    const ranges = [...s.matchAll(rx)];
    if (!ranges.length) return true;
    const md = (m, day) => MV_MON.indexOf(m) * 100 + +day, k = now.getMonth() * 100 + now.getDate();
    const inside = ranges.some((r) => { const a = md(r[1], r[2]), z = r[3] === "feb" && +r[4] === 28 ? 129 : md(r[3], r[4]); return a <= z ? k >= a && k <= z : k >= a || k <= z; });
    return /^open\b/.test(s) ? !inside : inside;
  }
  function mvprFor(a, now = new Date()) {
    const t = String(a.t || "");
    if (/^snowmobile/i.test(t)) return null;
    const on = mvprOnDate(a.d, now), hunt = /hunting/i.test(t), atv = /^atv/i.test(t) && !/motor vehicle/i.test(t), when = a.d ? ` (${String(a.d).trim().replace(/^closed\s+/i, "").replace(/^year round/i, "year round")})` : "";
    const label = hunt ? `${atv ? "ATV and e-bike hunting closure" : "Motor vehicle hunting closure"}${when}: no vehicle use for hunting` : atv ? `ATV and e-bike closure${when}: check whether it covers your bike` : `Closed to motor vehicles${when}`;
    return { on, stop: on && !hunt && !atv, label };
  }
  // A restricted area's rule for this bike: BC motor vehicle closures by their type and dates (mvprFor), the rest by kind.
  const ruleFor = (a, now = new Date()) => {
    if (a.k !== "mvpr" || !t0mv(a)) return ruleOf(a.k);
    const m = mvprFor(a, now);
    if (!m) return null;
    const src = "BC Motor Vehicle Prohibition Regulation: check it and the signs on site";
    if (m.stop) return { ...ruleOf("mvpr"), text: `${m.label}. ${src}.` };
    // A hunting or ATV closure, or one outside its dates today (by our reading of the regulation's dates): a warning, never
    // a green all-clear.
    return { g: "roads", color: RULES.roads.color, label: RULES.roads.label, text: `${m.label}${m.on ? "" : "; outside these dates today"}. ${src}.`, mvWarn: 1 };
  };
  const t0mv = (a) => a.t != null || a.d != null;   // older outline files carry no type or dates: read as before
  let rulesKey = "";
  const fnReady = () => !!(window.tfFnLand && window.tfFnLand.ready && window.tfFnLand.ready());
  window.addEventListener("tf:fnland", () => { if (isMoto() && shown.has("rules")) drawRules(); });
  async function drawRules() {
    if (!isMoto() || !shown.has("rules") || map.getZoom() < 7 || !window.tfHunt || !window.tfHunt.areasIn) { rulesLayer.clearLayers(); rulesKey = ""; return; }
    const b = map.getBounds().pad(0.2), z = map.getZoom();
    const list = await window.tfHunt.areasIn(b.getSouth(), b.getWest(), b.getNorth(), b.getEast()).catch(() => []);
    if (!isMoto() || !shown.has("rules")) return;
    const key = `${z}|${list.length}|${b.toBBoxString()}|${fnReady()}`;
    if (key === rulesKey) return;
    rulesKey = key;
    rulesLayer.clearLayers();
    const d = z >= 13 ? 0.0003 : z >= 11 ? 0.001 : z >= 9 ? 0.003 : 0.008, fnRow = fnReady();
    for (const a of list) {
      const r = ruleFor(a);
      // First Nation reserves and Metis settlements are the shared "First Nation land" row's to draw (index.html,
      // fn-land.js), in its one violet: here they would show twice, in a second purple. Only while that row really
      // shows them (fnReady): with it off, or its outlines not read (Data Saver, no signal), they are drawn here as before.
      // The spot card still gives their rule.
      if (fnRow && (a.k === "reserve" || a.k === "metis")) continue;
      if (!r || r.g === "open" || r.mvWarn) continue;   // a motor vehicle hunting or ATV closure, or one not in effect today: on the spot card, not drawn as closed
      const rings = a.g.map((g) => { const out = []; let lp = null; for (let i = 0; i < g.length; i += 2) { const p = [g[i], g[i + 1]]; if (!lp || Math.abs(p[0] - lp[0]) + Math.abs(p[1] - lp[1]) > d || i === g.length - 2) { out.push(p); lp = p; } } return out; }).filter((x) => x.length > 2);
      if (!rings.length) continue;
      const line = a.k === "mvpr";
      rulesLayer.addLayer(L.polygon(rings, { renderer: rulesRenderer, color: r.color, weight: r.g === "no" ? 2 : 1.5, dashArray: r.g === "no" ? null : "6 5", fillColor: r.color, fillOpacity: r.g === "no" && !line ? 0.12 : line ? 0.18 : 0.04, interactive: false, closure: r.g === "no" }));
    }
  }

  // ---------- province rules for a plated bike ----------
  const inAlberta = (lat, lon) => lat > 49 && lat < 60 && lon <= -110 && lon > -120 && (lat >= 53.8 || lon > -114.07 - (lat - 49) * 0.7);
  const PROV_BOX = { qc: [44.9, -79.8, 62.7, -57.1], on: [41.6, -95.2, 56.9, -74.3], mb: [48.9, -102.1, 60.1, -88.9], sk: [48.9, -110.1, 60.1, -101.3], nb: [44.5, -69.1, 48.1, -63.7], ns: [43.3, -66.5, 47.1, -59.6], pe: [45.9, -64.5, 47.1, -61.9], nl: [46.6, -67.9, 60.5, -52.5], yt: [59.9, -141.1, 69.7, -123.7], nt: [59.9, -136.5, 78.9, -101.9], nu: [51.6, -121.1, 83.2, -61.1] };
  // Real outlines (data/provinces.json, Natural Earth, simplified) once read; the boxes until then, or for a spot outside
  // every outline (a small island). US ground has no Canadian rules (ADV bug hunt M3: Jasper read as BC, Gatineau as
  // Ontario, Gaspé as Newfoundland, BC's rules south of the border).
  let provPolys = null, provLoading = null;
  const loadProvs = () => provLoading || (provLoading = getJ("data/provinces.json", 20000).then((j) => {
    provPolys = Object.entries(j.p || {}).map(([k, rs]) => rs.map((r) => {
      let s = 90, w = 180, n = -90, e = -180;
      for (let i = 0; i < r.length; i += 2) { w = Math.min(w, r[i]); e = Math.max(e, r[i]); s = Math.min(s, r[i + 1]); n = Math.max(n, r[i + 1]); }
      return { k, r, b: [s, w, n, e] };
    })).flat();
  }).catch(() => { provLoading = null; }));
  const inFlat = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
  function provOf(lat, lon) {
    if (provPolys) {
      const ins = (q) => lat >= q.b[0] && lat <= q.b[2] && lon >= q.b[1] && lon <= q.b[3] && inFlat(q.r, lon, lat);
      const hit = provPolys.find((q) => q.k !== "us" && ins(q)) || provPolys.find((q) => q.k === "us" && ins(q));   // Canada's finer outline wins at the border
      if (hit) return hit.k === "us" ? "" : hit.k;
      // On a coast the simplified outline can miss the spot by a few km (Gaspé, Tofino): the nearest outline within 0.2°.
      const c = Math.cos((lat * Math.PI) / 180);
      let best = null, bd = 0.04;
      for (const q of provPolys) {
        if (lat < q.b[0] - 0.2 || lat > q.b[2] + 0.2 || lon < q.b[1] - 0.3 || lon > q.b[3] + 0.3) continue;
        for (let i = 0; i < q.r.length - 2; i += 2) {
          const x1 = (q.r[i] - lon) * c, y1 = q.r[i + 1] - lat, dx = (q.r[i + 2] - q.r[i]) * c, dy = q.r[i + 3] - q.r[i + 1], L = dx * dx + dy * dy;
          const t = L ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / L)) : 0, d = (x1 + t * dx) ** 2 + (y1 + t * dy) ** 2;
          if (d < bd) { bd = d; best = q.k; }
        }
      }
      return best && best !== "us" ? best : "";   // out at sea or abroad: no province (the boxes only until the outlines are read)
    }
    if (inAlberta(lat, lon)) return "ab";
    if (lat > 48.2 && lat < 60 && lon > -139.1 && lon < -114) return "bc";
    const hit = Object.entries(PROV_BOX).filter(([, b]) => lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3]).sort((a, b) => (a[1][2] - a[1][0]) * (a[1][3] - a[1][1]) - (b[1][2] - b[1][0]) * (b[1][3] - b[1][1]));
    return hit.length ? hit[0][0] : "";
  }
  const PROV = {
    bc: ["British Columbia", "On a Forest Service Road your plated bike needs its ICBC registration and $200,000 of liability insurance (a road plate's insurance covers it). With no sign, the limit is 80 km/h. Uphill traffic yields to downhill; on active haul roads, call your kilometre on the posted radio channel or pull over for logging trucks.",
      [["BC resource road safety", "https://www2.gov.bc.ca/gov/content/industry/natural-resource-use/resource-roads/local-road-safety-information"], ["BC off-road vehicle rules", "https://www2.gov.bc.ca/gov/content/industry/crown-land-water/crown-land/crown-land-uses/off-road-vehicles/registration"]]],
    ab: ["Alberta", "On public land, ride the roads and designated trails only. In a Public Land Use Zone, off-highway riding is only on its designated trails, and some zones close trails for the season. Random camping on the eastern slopes needs a Public Lands Camping Pass, 100 m or more from water.",
      [["Alberta Public Land Use Zones", "https://alberta.ca/about-public-land-use-zones"]]],
    on: ["Ontario", "Your bike must be plated and insured. Crown land roads are generally open unless they're posted closed; many logging roads are gated, and private forests often ban motorcycles. No 400-series highways off a road bike's plate.", [["Ontario off-road vehicle rules", "https://www.ontario.ca/atv"]]],
    qc: ["Quebec", "Forest roads on public land are usually open, but ZECs and wildlife reserves charge at their gates. Off-road trails are run by clubs (FQMHR for motorcycles) and need their trail pass; most cross private land with the owners' permission.", []],
  };
  const PROV_OTHER = "Crown land roads are mostly open to plated, insured bikes; off-highway trails follow the province's off-highway vehicle rules. Watch for posted closures and private land.";
  const PROV_NAME = { mb: "Manitoba", sk: "Saskatchewan", nb: "New Brunswick", ns: "Nova Scotia", pe: "Prince Edward Island", nl: "Newfoundland and Labrador", yt: "Yukon", nt: "Northwest Territories", nu: "Nunavut" };

  // ---------- the spot: a road, a pin or a point on the map ----------
  let spot = null, spotSeq = 0;   // { lat, lon, how: "tap" | "pin" | "centre", pin, road }
  const spotMarker = L.marker([0, 0], { pane: "moto", interactive: false, keyboard: false, icon: L.divIcon({ className: "", html: `<div class="mt-pin" style="background:${ACC};width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%"></div>`, iconSize: [0, 0] }) });
  function setSpot(lat, lon, how, pin) {
    spot = { lat, lon, how, pin, road: how === "tap" ? tileRoadAt(lat, lon) : null };
    // A tapped dirt road gets its name and grade with "Dirt roads for my bike" off too (it is off on a first open, and
    // the card said "This spot": ADV bug hunt M9, 2026-12-11), read from the same map tile the roads layer uses.
    if (how === "tap" && !spot.road && (!gl || underNative() || !shown.has("roads"))) { const s = spot; ofmRoadAt(lat, lon, 12, true).then((r) => { if (r && spot === s) { s.road = r; renderSpot(); } }, () => {}); }
    if (how === "centre") spotLayer.removeLayer(spotMarker); else { spotMarker.setLatLng([lat, lon]); spotLayer.addLayer(spotMarker); }
    if (how !== "centre") { renderSpot(); showCard($("mtSpot")); }
    renderNow(); renderNear();
  }
  function nearest(list, lat, lon, n = 3, maxKm = 150) {
    const out = [];
    for (const p of list) {
      const dLat = Math.abs(p[0] - lat); if (dLat > maxKm / 111) continue;
      const d = kmBetween([lat, lon], [p[0], p[1]]);
      if (d <= maxKm) out.push([d, p]);
    }
    return out.sort((a, b) => a[0] - b[0]).slice(0, n);
  }
  // What a dot is, in words: "Campground · free", "RV park", "Hut or cabin", "Gas station · Shell 24/7"...
  const CAMP_KIND = { camp: "Campground", basic: "Basic campsite", walkin: "Walk-in campsite", rv: "RV park", hut: "Hut or cabin" };
  function kindLine(k, p) {
    const x = String(p[3] || "");
    if (k === "camp") {
      const [kind, fee] = x.split(" ");
      return [CAMP_KIND[kind] || PT.camp.name, fee === "free" ? "free" : fee === "fee" ? "fee" : ""].filter(Boolean).join(" · ");
    }
    if (k === "rec") return ["BC rec site", x].filter(Boolean).join(" · ");
    if (k === "shop") return x === "repair" ? "Moto shop · repairs" : PT.shop.name;
    return [PT[k].name, x].filter(Boolean).join(" · ");
  }
  // The top of a dot's card: what it is, and how far it is from you (and, for gas, whether a tank gets you there).
  function pinHead(k, p) {
    const d = you ? kmBetween([you.lat, you.lon], [p[0], p[1]]) : null, b = cur();
    const far = d == null ? "" : `${fmtKm(d)} from you as the crow flies${k === "fuel" && b ? (d > usable(b) ? `: <b style="color:var(--err, #c0392b)">past ${yourEst()} ${usable(b)} km range</b>` : `, within ${yourEst()} ${usable(b)} km range`) : ""}`;
    return `<p><b style="color:${PT[k].c}">${PT[k].t} ${esc(kindLine(k, p))}</b>${far ? `<br><span class="mt-note">${far}</span>` : ""}</p>`;
  }
  // The rest from OpenStreetMap (the id is in the nightly file: "n", "w" or "r" and the number in base 36) and the
  // height from the free terrain tiles (as Plan a route), else Open-Meteo, or BC's rec site record. Kept so a second tap is instant.
  const pinCache = new Map();
  const OSM_TYPE = { n: "node", w: "way", r: "relation" };
  const yes = (v) => v != null && v !== "no" && v !== "none";
  const urlOk = (u) => (/^https?:\/\//i.test(u) ? u : /^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u) ? "https://" + u : "");
  async function heightOf(p) {
    try { const [h] = window.tfPlan && window.tfPlan.heights ? await window.tfPlan.heights([[p[0], p[1]]]) : []; if (h != null) return h; } catch {}
    return getJ(`https://api.open-meteo.com/v1/elevation?latitude=${p[0].toFixed(4)}&longitude=${p[1].toFixed(4)}`, 8000).then((j) => j.elevation && j.elevation[0]).catch(() => null);
  }
  // A campsite from OpenStreetMap that is also a BC rec site (same place, within 500 m) gets the site's record too.
  function recIdAt(k, p) {
    if (k === "rec") return p[4] || "";
    if (k !== "camp") return "";
    let best = "", bestKm = 0.5;
    for (const r of recAll()) { const d = Math.abs(r[0] - p[0]) < 0.01 ? kmBetween([r[0], r[1]], [p[0], p[1]]) : 9; if (d < bestKm) { bestKm = d; best = r[4]; } }
    return best || "";
  }
  const heights = new Map();   // one height ask per point for the card and its weather
  const heightMemo = (p) => { const k = `${p[0]},${p[1]}`; if (!heights.has(k)) heights.set(k, heightOf(p)); return heights.get(k); };
  async function pinDetails(k, p) {
    const id = k === "rec" ? "" : String(p[4] || ""), key = id || `${p[0]},${p[1]}`;
    if (pinCache.has(key)) return pinCache.get(key);
    // The hand-checked site list (place-site.js) is asked for at once, next to OpenStreetMap, not after it.
    const PS = window.tfPlaceSite, osmId = /^[nwr][0-9a-z]+$/.test(id) ? id[0] + parseInt(id.slice(1), 36) : "", siteList = osmId && PS && PS.load ? PS.load() : null;
    const [osm, ele] = await Promise.all([
      /^[nwr][0-9a-z]+$/.test(id) ? getJ(`https://api.openstreetmap.org/api/0.6/${OSM_TYPE[id[0]]}/${parseInt(id.slice(1), 36)}.json`, 10000).catch(() => null) : null,
      heightMemo(p)]);
    const el = osm && osm.elements && osm.elements[0], t = (el && el.tags) || {};
    const facts = [], rows = [];
    const fact = (txt, no) => facts.push(`<li${no ? ' class="no"' : ""}>${esc(txt)}</li>`);
    const row = (dt, dd) => dd && rows.push(`<dt>${esc(dt)}</dt><dd>${dd}</dd>`);
    if (t.fee === "no") fact("Free"); else if (yes(t.fee)) fact(t.charge ? `Fee: ${t.charge}` : "Fee");
    if (t.reservation === "required") fact("Booking required"); else if (/^(yes|recommended)$/.test(t.reservation || "")) fact("Can book");
    if (t.capacity) fact(`${t.capacity} sites`);
    if (t.drinking_water === "yes" || t.water_point === "yes") fact("Drinking water"); else if (t.drinking_water === "no") fact("No drinking water", 1);
    if (yes(t.toilets)) fact(t["toilets:disposal"] === "flush" ? "Flush toilets" : /pitlatrine|chemical/.test(t["toilets:disposal"] || "") ? "Pit toilets" : "Toilets"); else if (t.toilets === "no") fact("No toilets", 1);
    if (yes(t.shower)) fact("Showers");
    if (yes(t.power_supply)) fact("Power");
    if (yes(t.sanitary_dump_station)) fact("Dump station");
    if (yes(t.fireplace) || yes(t.openfire) || yes(t.bbq)) fact("Fire pits"); else if (t.openfire === "no") fact("No fires", 1);
    if (yes(t.picnic_table)) fact("Picnic tables");
    if (t.tents === "no") fact("No tents", 1);
    if (yes(t.internet_access)) fact("Wi-Fi");
    if (k === "fuel") {
      if (t["fuel:diesel"] === "yes") fact("Diesel");
      if (yes(t["fuel:octane_91"]) || yes(t["fuel:octane_94"]) || yes(t["fuel:octane_95"]) || yes(t["fuel:octane_98"])) fact("Premium");
      if (t["fuel:octane_87"] === "yes" || t["fuel:octane_89"] === "yes") fact("Regular");
      if (yes(t.compressed_air)) fact("Air");
      if (t.self_service === "yes") fact("Self serve");
      if (t["payment:cash"] === "no") fact("No cash", 1);
    }
    if (k === "shop") {
      if (t.shop === "motorcycle_repair" || yes(t["service:vehicle:motorcycle_repair"]) || yes(t.repair)) fact("Repairs");
      if (yes(t["service:vehicle:tyres"]) || t.shop === "tyres") fact("Tires");
      if (t.second_hand === "yes" || t.shop === "motorcycle") fact("Sales");
    }
    // OpenStreetMap's own codes in plain words, never "Open …" as a promise (ADV bug hunt M19, 2026-12-11).
    if (t.seasonal && t.seasonal !== "no") fact(t.seasonal === "yes" ? "Seasonal" : `Season: ${t.seasonal.split(";").map((x) => x.trim()).filter(Boolean).join(", ")}`);
    if (k === "rec") { row("More", `<a href="https://www.sitesandtrailsbc.ca/search/search-result.aspx?site=${encodeURIComponent(p[4] || "")}" target="_blank" rel="noopener">BC rec site page</a> (fees, access, closures)`); }
    if (t.brand && t.brand !== p[2]) row("Brand", esc(t.brand));
    if (t.operator && t.operator !== p[2]) row("Run by", esc(t.operator));
    if (t.opening_hours) row("Hours", esc(hoursText(t.opening_hours)) + ` <span class="mt-note">(OpenStreetMap, may be out of date)</span>`);
    if (t.maxstay) row("Max stay", esc(t.maxstay));
    const ph = t.phone || t["contact:phone"];
    if (ph) row("Phone", `<a href="tel:${esc(ph.split(";")[0].replace(/[^\d+]/g, ""))}">${esc(ph.split(";")[0])}</a>`);
    // Its website as mapped, or for a place with a fee an official one checked by hand or its operator's (place-site.js;
    // alex 2026-12-07: "All the places that have fees add the link to their website").
    let web = urlOk(t.website || t["contact:website"] || t.url || ""), webLabel = "Website";
    if (!web && el && PS && PS.find) {
      if (siteList && PS.waits(osmId, t)) await siteList;
      const f = PS.find(osmId, t, k);
      if (f) { web = f.u; webLabel = PS.label(f); }
    }
    if (web) row(webLabel, `<a href="${esc(web)}" target="_blank" rel="noopener">${esc(web.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "").slice(0, 40))}</a>`);
    const h = t.ele ? Math.round(parseFloat(t.ele)) : ele != null ? Math.round(ele) : null;
    if (h != null && isFinite(h)) row("Height", `${h.toLocaleString()} m above sea level`);
    if (t.description) row("Notes", esc(t.description.slice(0, 300)));
    if (t.note && !t.description && !/fixme|todo/i.test(t.note)) row("Notes", esc(t.note.slice(0, 300)));
    const src = el ? `<p class="mt-note">From OpenStreetMap, as mapped by riders and locals: <a href="https://www.openstreetmap.org/${OSM_TYPE[id[0]]}/${parseInt(id.slice(1), 36)}" target="_blank" rel="noopener">see it or fix it</a>.</p>` : "";
    const out = (facts.length ? `<ul class="mt-facts" style="--c:${PT[k].c}">${facts.join("")}</ul>` : "") + (rows.length ? `<dl class="mt-dl">${rows.join("")}</dl>` : "")
      + (src || (facts.length || rows.length ? "" : `<p class="mt-note">No more details mapped for it.</p>`));
    if (el || k === "rec") pinCache.set(key, out);
    return out;
  }
  const goLink = (lat, lon) => `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(5)},${lon.toFixed(5)}`;
  // A road in a closed place: its fit badge goes grey with the rule's words, never green (K3). Stays once set.
  function closedBadge(el, words) {
    const b = el.querySelector(".mt-badge");
    if (!b) return;
    b.dataset.closed = "1"; b.style.setProperty("--c", "#868e96"); b.textContent = words;
  }
  async function renderSpot() {
    const el = $("mtSpot"), s = spot;
    if (!s || s.how === "centre") { el.hidden = true; return; }
    const my = ++spotSeq, b = cur(), cap = capOf(b);
    el.hidden = false;
    const title = s.pin ? (realName(s.pin.p[2]) || kindLine(s.pin.k, s.pin.p).split(" · ")[0]) : s.road ? (s.road.name || (s.road.class === "track" ? "Unnamed track" : "Unnamed gravel road")) : "This spot";
    const PIN_IC = { fuel: IC.fuel, hot: IC.hot, shop: IC.gear, ferry: IC.road, road: IC.road };   // each kind its own icon, not a tent on every stop (M16)
    const head = `<header>${svg(s.pin ? PIN_IC[s.pin.k] || IC.camp : IC.road)}<h3>${esc(title)}</h3>${window.tfShareBtn ? window.tfShareBtn(s.lat, s.lon, { sport: "moto", name: s.pin || s.road ? title : "" }) : ""}<button type="button" class="mt-x" data-back-close aria-label="Close">${svg(IC.x, 16)}</button></header>`;
    const pinLine = s.pin ? `${pinHead(s.pin.k, s.pin.p)}<div data-pin><p class="mt-note">Looking up its details…</p></div>
      <div class="mt-row"><a class="mt-pill" href="${goLink(s.lat, s.lon)}" data-go-name="${esc(title)}" target="_blank" rel="noopener">${svg(IC.ride, 16)}Directions</a>${planning || route ? `<button type="button" class="mt-pill" data-addpt>${svg(IC.plan, 16)}Add to my route</button>` : ""}</div>` : "";
    let gradeHtml = "";
    if (s.road) {
      const g = gradeOfTile(s.road), f = fitOf(g, cap);
      gradeHtml = `<p><span class="mt-badge" style="--c:${FIT[f][1]}">${esc(FIT[f][0])}</span></p><p><b>Grade ${g}: ${esc(GRADES[g][0])}</b> · ${esc(GRADES[g][1])}</p><p class="mt-note" data-osm>Looking up this road's details…</p>`;
    }
    el.innerHTML = head + `<div data-stop></div>` + pinLine + gradeHtml + (s.pin ? `<div data-here></div>` : `<div data-rr class="mt-rr"></div>`) + `<div data-can><p class="mt-note">Checking where you can ride…</p></div><div data-near></div>`;
    renderSpotNear(el.querySelector("[data-near]"), s);   // at once from the lists already here, again at the end once all is in
    if (!s.pin) loadRR().then((R) => { const box = my === spotSeq && el.querySelector("[data-rr]"); if (R && box) R.fill(box, { lat: s.lat, lon: s.lon, road: () => (s.road && s.road.name) || "", isCurrent: () => my === spotSeq }); });
    el.querySelector(".mt-x").onclick = () => { el.hidden = true; spot = null; spotLayer.removeLayer(spotMarker); spotSeq++; renderNear(); renderNow(); };   // Dirt today back to here, not the closed spot (M4)
    const ap = el.querySelector("[data-addpt]");
    if (ap) ap.onclick = () => addPoint([s.lat, s.lon]);
    if (s.pin) cardDrawn("pin", el, s.pin);
    // At this spot (point-info.js): the weather there for 3 days, checked across 3 models, at its own height, sunrise
    // and sunset, BC fire bans and wildfires, and a BC rec site's full record.
    if (s.pin && window.tfPointInfo) window.tfPointInfo.fill(el.querySelector("[data-here]"), s.lat, s.lon,
      { rec: recIdAt(s.pin.k, s.pin.p), isCurrent: () => my === spotSeq });
    if (s.pin) pinDetails(s.pin.k, s.pin.p).then((h) => { const box = my === spotSeq && el.querySelector("[data-pin]"); if (box) box.innerHTML = h; });
    // The road's own tags (OpenStreetMap), through the router's map: the way's id, then its tags.
    if (s.road) roadDetails(s.lat, s.lon).then((d) => {
      if (my !== spotSeq) return;
      const box = el.querySelector("[data-osm]");
      if (!box) return;
      if (!d) { box.textContent = "Grade from the map's road type only (no details for this road)."; return; }
      const f = fitOf(d.g, cap);
      const badge = el.querySelector(".mt-badge");
      if (badge && !badge.dataset.closed) { badge.style.setProperty("--c", FIT[f][1]); badge.textContent = FIT[f][0]; }
      const gl2 = badge && badge.parentElement.nextElementSibling;
      if (gl2) gl2.innerHTML = `<b>Grade ${d.g}: ${esc(GRADES[d.g][0])}</b> · ${esc(GRADES[d.g][1])}`;
      const t = d.tags || {};
      const wid = parseFloat(t.width), narrow = cur().sc && ((wid > 0 && wid < SIDECAR_W) || /^(path|footway|cycleway|bridleway|steps)$/.test(t.highway || ""));
      const bits = [...d.why, d.slope ? `steepest about ${Math.round(d.slope)}%` : "", narrow ? `<b style="color:var(--err, #c0392b)">likely too narrow for a sidecar (${wid > 0 ? `mapped ${wid} m wide` : "mapped as a path or trail"})</b>` : "", t.ford === "yes" ? "a ford (water crossing)" : "", t.seasonal && t.seasonal !== "no" ? "seasonal road" : "",
        /^(no|private)$/.test(t.motorcycle || t.motor_vehicle || t.access || "") ? `<b style="color:var(--err, #c0392b)">closed to motorcycles (${esc(t.motorcycle || t.motor_vehicle || t.access)})</b>` : ""].filter(Boolean);
      // the bold red facts last, so the plain words before them read as one line in French too (K7, 2026-12-17)
      bits.sort((x, y) => x.startsWith("<b") - y.startsWith("<b"));
      // closed to motorcycles: no green "within your bike's grade" leads the card (ADV bug hunt K3, 2026-12-17; rule 13)
      if (/^(no|private)$/.test(t.motorcycle || t.motor_vehicle || t.access || "")) closedBadge(el, "Closed to motorcycles (OpenStreetMap)");
      box.innerHTML = `${bits.length ? esc("From OpenStreetMap: ").replace(/$/, "") + bits.map((x) => (x.startsWith("<b") ? x : esc(x))).join(", ") + "." : "OpenStreetMap has no surface details for it."}${d.way ? ` <a href="https://www.openstreetmap.org/way/${d.way}" target="_blank" rel="noopener">See it on OpenStreetMap</a>` : ""}`;
      if (d.ften) box.insertAdjacentHTML("afterend", `<p class="mt-note"><b>BC ${esc(d.ften.FILE_TYPE_DESCRIPTION || "road")}</b> ${esc(d.ften.MAP_LABEL || "")}${d.ften.ROAD_SECTION_NAME ? ` (${esc(titleCase(d.ften.ROAD_SECTION_NAME))})` : ""}: ${d.ften.LIFE_CYCLE_STATUS_CODE === "RETIRED" ? "listed as <b>retired</b>, likely no longer maintained, often deactivated" : d.ften.LIFE_CYCLE_STATUS_CODE === "ACTIVE" ? "listed as active (held under a permit, so likely maintained; its condition isn't recorded)" : d.ften.LIFE_CYCLE_STATUS_CODE ? `listed as ${esc(d.ften.LIFE_CYCLE_STATUS_CODE.toLowerCase())}` : "no status listed"}${d.ften.CLIENT_NAME ? `, ${esc(titleCase(d.ften.CLIENT_NAME))}` : ""}. From BC's forest tenure road data (DataBC), which may be out of date.</p>`);
    });
    // Can I ride here: the land at the spot and the province's rules.
    // The outlines (at most 1.5 s on a weak signal) are read alongside the areas, never one after the other.
    const [, areas] = await Promise.all([provPolys ? null : Promise.race([loadProvs(), new Promise((ok) => setTimeout(ok, 1500))]),
      window.tfHunt && window.tfHunt.areasAt ? window.tfHunt.areasAt(s.lat, s.lon).catch(() => Object.assign([], { failed: true })) : Object.assign([], { failed: true })]);
    const pv = provOf(s.lat, s.lon);
    if (my !== spotSeq) return;
    const rs = areas.map((a) => ({ a, r: ruleFor(a) })).filter((x) => x.r).sort((x, y) => Object.keys(RULES).indexOf(x.r.g) - Object.keys(RULES).indexOf(y.r.g));
    const P = PROV[pv];
    // A spot in a place closed to riding off public roads leads the card with it, its rule and its source (alex 2026-11-30).
    const no = rs.filter((x) => x.r.g === "no");
    const stop = el.querySelector("[data-stop]");
    if (stop && no.length) stop.innerHTML = `<div class="mt-warn mt-stop" role="note"><b>Riding restricted here</b>${no.map(({ a, r }) => `<span>${esc(a.n || r.label)}</span><small>${esc(r.text)}</small>`).join("")}<small class="mt-note"><span>Source:</span> <span>${esc([...new Set(no.map((x) => a0src(x.a)))].join("; "))}</span></small><small class="mt-note">The outline may be off by a few metres; the regulations and signs on site decide.</small></div>`;
    const can = el.querySelector("[data-can]");
    // A closed place leads the card (above): not again here (ADV bug hunt K2, 2026-12-17, as Hunting's T1)
    const rest = stop && no.length ? rs.filter((x) => x.r.g !== "no") : rs;
    if (no.length) closedBadge(el, "Riding restricted here");
    can.innerHTML = `<h4>Riding access</h4>
      ${!rest.length && rs.length ? `<p class="mt-note">The restriction at the top of this card applies here.</p>` : rest.length ? rest.map(({ a, r }) => `<div class="mt-warn ${r.g === "no" ? "" : r.g === "open" ? "info" : "hard"}"><b>${esc(a.n || r.label)}</b><br>${esc(r.text)}</div>`).join("") : areas.failed ? `<div class="mt-warn hard">Couldn't load the park, reserve and closure outlines (weak or no signal), so this spot wasn't checked.</div>` : `<div class="mt-warn info">No park, reserve or closure mapped here.${areas.built ? ` <small class="mt-note"><span>Source: provinces' and Canada's open data</span>, <span>file built ${esc(areas.built)}</span></small>` : ""}</div>`}
      <details class="mt-fold"><summary>${esc(P ? P[0] : PROV_NAME[pv] || "Canada")}: riding rules</summary><p>${esc(P ? P[1] : PROV_OTHER)}</p><p class="mt-note">A summary in our own words: rules change, so check the province's current rules.</p>${P && P[2].length ? `<p>${P[2].map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(n)}</a>`).join(" · ")}</p>` : ""}</details>`;
    const land = await crownHtml(s.lat, s.lon, pv, no.length > 0);
    if (my !== spotSeq) return;
    if (land) can.querySelector("h4").insertAdjacentHTML("afterend", land);
    const c = await loadCell();
    if (my !== spotSeq) return;
    if (c) can.insertAdjacentHTML("afterend", `<p class="mt-note">${svg(IC.cell, 14)} ${cellNear(s.lat, s.lon) ? "Cell signal likely on the roads here (LTE or 5G, from ISED's coverage data)." : "<b>Likely no cell signal</b> on the roads here (ISED's coverage data)."}</p>`);
    renderSpotNear(el.querySelector("[data-near]"), s);
  }
  // The road under a tap: the router's map gives the OpenStreetMap way, its slopes and who may drive it, then its tags.
  async function roadDetails(lat, lon) {
    const out = { g: 2, why: [], tags: null, way: null, slope: 0, ften: null };
    const loc = await postJ(`${VALHALLA}/locate`, { locations: [{ lat, lon }], costing: "motorcycle", verbose: true }, 12000).catch(() => null);
    const e = loc && loc[0] && (loc[0].edges || []).filter((x) => x.distance < 80).sort((a, b) => a.distance - b.distance)[0];
    if (e && e.edge_info) {
      out.way = e.edge_info.way_id;
      const ga = e.edge && e.edge.geo_attributes;
      if (ga) out.slope = Math.max(Math.abs(ga.max_up_slope || 0), Math.abs(ga.max_down_slope || 0));
    }
    const [osm, ften] = await Promise.all([
      out.way ? getJ(`https://api.openstreetmap.org/api/0.6/way/${out.way}.json`, 10000).catch(() => null) : null,
      inBCbox(lat, lon) && !inAlberta(lat, lon) ? getJ(`${WFS}?${new URLSearchParams({ service: "WFS", version: "2.0.0", request: "GetFeature", typeName: "pub:WHSE_FOREST_TENURE.FTEN_ROAD_SECTION_LINES_SVW", outputFormat: "application/json", count: "1",
        propertyName: "MAP_LABEL,ROAD_SECTION_NAME,LIFE_CYCLE_STATUS_CODE,FILE_TYPE_DESCRIPTION,CLIENT_NAME", CQL_FILTER: `DWITHIN(GEOMETRY,SRID=4326;POINT(${lon} ${lat}),60,meters)` })}`, 10000).catch(() => null) : null]);
    const w = osm && osm.elements && osm.elements[0];
    if (w && w.tags) { out.tags = w.tags; [out.g, out.why] = gradeOfTags(w.tags); }
    if (out.slope >= 15 && out.g > 1) { out.g = Math.min(5, out.g + 1); }
    if (ften && ften.features && ften.features[0]) {
      out.ften = ften.features[0].properties;
      if (out.ften.LIFE_CYCLE_STATUS_CODE === "RETIRED") out.g = Math.max(out.g, 3);
    }
    return out.way || out.ften ? out : null;
  }
  const DAYS = { Mo: "Mon", Tu: "Tue", We: "Wed", Th: "Thu", Fr: "Fri", Sa: "Sat", Su: "Sun", PH: "holidays" };
  const hoursText = (h) => (h === "24/7" ? "24 hours" : String(h).replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d) => DAYS[d]).replace(/\s*;\s*/g, ", ").replace(/\b(holidays) off\b/g, "closed on $1").replace(/\boff\b/g, "closed").replace(/-/g, " to ").replace(/(\d) to (\d)/g, "$1-$2"));
  function renderSpotNear(box, s) {
    if (!box) return;
    // a pin's own card doesn't list the pin itself at 0 m (ADV bug hunt K8, 2026-12-17)
    const notSelf = (l) => (s.pin ? l.filter(([d]) => d > 0.05) : l).slice(0, 2);
    const f = notSelf(nearest(listOf("fuel"), s.lat, s.lon, 3)), c = notSelf(nearest(campsAll(), s.lat, s.lon, 3, 60));
    box.innerHTML = (f.length || c.length) ? `<h4>Nearest</h4><ul class="mt-list">${[...f.map((x) => ["fuel", x]), ...c.map((x) => [x[1].rec ? "rec" : "camp", x])].map(([k, [d, p]]) =>
      `<li style="--c:${PT[k].c}"><button type="button" class="mt-go" data-ll="${p[0]},${p[1]}"><b>${PT[k].t} ${esc(p[2] || PT[k].name)}</b><small>${esc(kindLine(k, p))}</small><em>${fmtKm(d)}</em></button></li>`).join("")}</ul>
      <p class="mt-note">As the crow flies.</p>` : "";
    box.querySelectorAll("[data-ll]").forEach((x) => (x.onclick = () => { const [la, lo] = x.dataset.ll.split(",").map(Number); if (phone() && window.tfSnapTo) window.tfSnapTo("peek"); map.setView([la, lo], Math.max(map.getZoom(), 12)); }));   // panel down, as Fuel & camp's list (M15)
  }
  // Near you (no spot picked): the closest gas, how far a tank goes, and camping.
  function renderNear() {
    const el = $("mtNear");
    // The Fuel & camp card shares this place: a location fix or a closed spot card redraws it, not "Near you" over it
    // (ADV bug hunt M1, 2026-12-11: hot springs, I just filled up and Camping rules vanished at the next fix).
    if (spot && spot.how !== "centre") { el.hidden = true; return; }
    if (el.dataset.k === "stops" && store.get("motoView", "") === "stops") { renderStops(true); return; }
    el.dataset.k = "near";
    const at = you ? [you.lat, you.lon] : null;
    if (!at) { el.hidden = true; return; }
    const f = nearest(listOf("fuel"), at[0], at[1], 3, 300), c = nearest(campsAll(), at[0], at[1], 3, 80);
    if (!f.length && !c.length) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<header>${svg(IC.fuel)}<h3>Near you</h3></header>
      ${f.length ? `<p>${f[0][0] > usable(cur()) ? `<b style="color:var(--err, #c0392b)">The nearest gas is ${fmtKm(f[0][0])} away as the crow flies: past ${yourEst()} range.</b>` : `Nearest gas ${fmtKm(f[0][0])} away as the crow flies. A tank takes you about ${usable(cur())} km with 20% left (estimate).`}</p>` : `<p class="mt-note">Gas stations are loading…</p>`}
      <ul class="mt-list">${[...f.map((x) => ["fuel", x]), ...c.map((x) => [x[1].rec ? "rec" : "camp", x])].map(([k, [d, p]]) =>
        `<li style="--c:${PT[k].c}"><button type="button" class="mt-go" data-ll="${p[0]},${p[1]}"><b>${PT[k].t} ${esc(p[2] || PT[k].name)}</b><small>${esc(kindLine(k, p))}</small><em>${fmtKm(d)}</em></button></li>`).join("")}</ul>`;
    el.querySelectorAll("[data-ll]").forEach((x) => (x.onclick = () => { const [la, lo] = x.dataset.ll.split(",").map(Number); if (phone() && window.tfSnapTo) window.tfSnapTo("peek"); map.setView([la, lo], Math.max(map.getZoom(), 12)); }));
  }

  // ---------- plan a route ----------
  // Tap points on the map; the router finds the road between them for the style and the bike. Each change asks again.
  const STYLES = {
    dirt: { label: "Most dirt", sub: "gravel first" },
    mix: { label: "Mix", sub: "some dirt" },
    paved: { label: "Paved", sub: "back roads" },
  };
  let building = false;   // a route is being planned and checked (buildRoute)
  let planning = false, planPts = store.get("motoPlan", []), planStyle = store.get("motoStyle", "dirt"), planLoop = store.get("motoLoop", false), useToday = store.get("motoNow", true) !== false, route = null, routeSeq = 0, routeErr = "";
  const planBar = document.createElement("div");
  planBar.className = "mt-planbar"; planBar.hidden = true;
  planBar.innerHTML = `<span id="mtPlanTip">Tap the map: start, then where you want to go</span><button type="button" id="mtPlanUndo">↶</button><button type="button" class="go" id="mtPlanDone">Done</button>
    <form class="mt-ask" role="search" hidden><input type="search" enterkeyhint="go" autocomplete="off" aria-label="Type the ride you want" placeholder="Or type the ride you want"><button type="submit">Plan it</button></form>`;
  document.querySelector(".mapwrap").append(planBar);
  L.DomEvent.disableClickPropagation(planBar);
  $("mtPlanUndo").onclick = () => { planPts.pop(); planChanged(); };
  $("mtPlanDone").onclick = () => setPlanning(false);
  // Or the ride in plain words, like Skiing's Plan a tour: Ask (ask.js) reads it ("Squamish to Pemberton, mostly dirt",
  // "200 km dirt loop from Kamloops") and planAsk() below plans it.
  const askBar = planBar.querySelector(".mt-ask");
  askBar.addEventListener("submit", (e) => { e.preventDefault(); const i = askBar.querySelector("input"), q = i.value.trim(); i.blur(); askRide(q); });
  function askRide(q) {
    if (!window.tfAsk) { hint("Ask isn't loaded yet: try again in a moment."); return; }
    window.tfAsk.open(q, { plan: true });
  }
  // Words that read like a ride, not one place: "to", "via", "loop", a length, dirt or paved.
  const rideLike = (q) => /\s(?:to|via|through|then|and back)\s|\bloop\b|\bround trip\b|\d\s*(?:km|h\b|hours?)|\b(?:dirt|gravel|paved|pavement|twisties|mix|mixed)\b/i.test(" " + q + " ");
  const repaintGL = () => requestAnimationFrame(() => map.eachLayer((l) => { const g = l.getMaplibreMap && l.getMaplibreMap(); if (g && g.triggerRepaint) { if (g.resize) g.resize(); g.triggerRepaint(); } }));   // resize first: a repaint alone left a stale band on Moto's own roads map
  // Moto's own road map kept a stale band under the top buttons after a route was planned straight from Ask (moto loop
  // check, 2026-12-01): resized and drawn again after each move in Moto (one frame).
  map.on("moveend", () => { if (isMoto() && gl && map.hasLayer(gl)) requestAnimationFrame(() => { const g = gl && gl.getMaplibreMap && gl.getMaplibreMap(); if (g) { g.resize(); g.triggerRepaint(); } }); });
  // A dialog closing over the map (Ask) leaves the same strip: drawn again then too.
  document.addEventListener("close", (e) => { if (isMoto() && e.target && e.target.tagName === "DIALOG") { repaintGL(); setTimeout(repaintGL, 400); } }, true);
  function setPlanning(on) {
    planning = on;
    planBar.hidden = !on;
    document.body.classList.toggle("mt-planning", on);
    pane.querySelector('[data-act="plan"]').classList.toggle("on", on || !!route);
    if (on) { if (phone() && window.tfSnapTo) window.tfSnapTo("peek"); tip(); prefetchLive(); }
    renderRoute(); drawWaypoints();
    // The plan bar sits over the map's own drawing (the vector base map and Moto's roads): once it hides, those are
    // drawn again, or a pale strip stayed where it was (video filming 2026-11-30, iPhone and Chrome).
    repaintGL(); setTimeout(repaintGL, 800);   // shown or hidden: the band showed with the plan bar up too
  }
  // The road events load in the background as soon as you plan (alex: "it can run in the background"), and every 10
  // minutes the open route is checked again: a new closure on it re-plans around it (not while you ride it: then it
  // says so).
  function prefetchLive() {
    const pts = planPts.length ? planPts : [[map.getCenter().lat, map.getCenter().lng]];
    roadLive(L.latLngBounds(pts).pad(0.3)).catch(() => {});
  }
  let liveNote = "";
  setInterval(async () => {
    if (!route || route.checking || document.hidden || !navigator.onLine || !document.body.classList.contains("sport-moto")) return;
    const r = route, before = r.closures;
    liveCache.clear();
    await freshFires();
    if (route !== r) return;
    const c = await closuresOf(r, r.file ? [] : r.pts).catch(() => null);
    if (!c || route !== r) return;
    // A rider report's words change with the day ("today", then "yesterday"): it is matched by kind and place, so it no
    // longer reads as new and re-plans the route (ADV bug hunt R16, 2026-12-11).
    const key = (x) => (x.type === "rider" && x.p ? `rider ${x.p[0].toFixed(4)},${x.p[1].toFixed(4)}` : x.label);
    const had = (x) => before && before.items.some((y) => key(y) === key(x));
    const fresh = c.items.filter((x) => goAround(x) && !x.atPoint && !had(x) && x.type !== "narrow");   // narrow: the bike changed, not the roads (bikeChanged)
    r.closures = c;
    if (fresh.length && !r.file && !(window.tfRide && window.tfRide.riding && window.tfRide.riding())) {
      liveNote = `${fresh.map((x) => x.label).join("; ")}. Planned again around it.`;
      buildRoute();
    } else {
      if (fresh.length) r.liveNote = `${fresh.map((x) => x.label).join("; ")}.${r.file ? "" : " Plan again when you can stop."}`;
      renderRoute();
    }
  }, 10 * 60000);
  const tip = () => {
    $("mtPlanTip").textContent = !planPts.length ? "Tap the map where you start" : planPts.length === 1 ? "Now tap where you want to go" : `${planPts.length} points · tap to add more`;
    const on = planPts.length < 2;
    if (askBar.hidden === on) { askBar.hidden = !on; planBar.classList.toggle("asking", on); if (planBox && !phone()) renderRoute(); }
  };
  function addPoint(ll) {
    planPts.push([+ll[0].toFixed(5), +ll[1].toFixed(5)]);
    if (!planning && planPts.length === 1) setPlanning(true);
    planChanged();
  }
  function planChanged() {
    store.set("motoPlan", planPts);
    if (planPts.length) prefetchLive();
    drawWaypoints(); tip();
    clearTimeout(planChanged.t);
    planChanged.t = setTimeout(buildRoute, 250);
  }
  // The route points: S, 1, 2... and E, on the flat map and the 3D map (alex: "can we see the point we add in the
  // route?"). Drag one to move it; tap one while planning to remove it; the route card lists them to reorder.
  const in3d = () => !!gl3 && !!document.querySelector(".mapwrap.is3d, #map.is3d");
  const goTo = (p) => {
    map.setView(p, Math.max(map.getZoom(), 13));
    if (in3d()) gl3.easeTo({ center: [p[1], p[0]], zoom: Math.max(gl3.getZoom(), 13) });
  };
  const wpLabel = (i) => (i === 0 ? "S" : i === planPts.length - 1 && !planLoop ? "E" : String(i));
  let wp3d = [];
  function drawWaypoints() {
    wpLayer.clearLayers();
    wp3d.forEach((m) => m.remove()); wp3d = [];
    if (!isMoto()) return;
    const dropAt = (i, lat, lon) => { planPts[i] = [+lat.toFixed(5), +lon.toFixed(5)]; planChanged(); renderRoute(); };
    const remove = async (i) => { const at = planPts[i]; if (planning && await box({ title: `Remove point ${wpLabel(i)}?`, yes: "Remove", del: 1 }) && planning && planPts[i] === at) { planPts.splice(i, 1); planChanged(); renderRoute(); } };
    planPts.forEach((p, i) => {
      const cls = `mt-wp${i === planPts.length - 1 && i > 0 ? " end" : ""}`;
      const m = L.marker(p, { pane: "moto", tfLabel: true, draggable: true, keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: "", html: `<div class="${cls}">${wpLabel(i)}</div>`, iconSize: [0, 0] }) });
      m.on("dragend", () => { const q = m.getLatLng(); dropAt(i, q.lat, q.lng); });
      m.on("click", (e) => { L.DomEvent.stopPropagation(e); remove(i); });
      wpLayer.addLayer(m);
      if (gl3 && window.maplibregl) {
        const el = document.createElement("div");
        el.className = cls + " mt-wp3"; el.textContent = wpLabel(i);
        el.addEventListener("click", (e) => { e.stopPropagation(); remove(i); });
        const mk = new window.maplibregl.Marker({ element: el, draggable: true }).setLngLat([p[1], p[0]]).addTo(gl3);
        mk.on("dragend", () => { const q = mk.getLngLat(); dropAt(i, q.lat, q.lng); });
        wp3d.push(mk);
      }
    });
    if (window.tfLabels3d) window.tfLabels3d(gl3, wp3d);
  }
  // Names for the points (Nominatim, one ask a second, kept for the visit).
  const wpNames = new Map(), wpQ = [], wpGiven = new Set();   // wpGiven: names the rider typed or picked, not looked up
  const wpKey = (p) => p[0].toFixed(3) + "," + p[1].toFixed(3);
  function wpName(p) {
    const k = wpKey(p);
    if (wpNames.has(k)) return wpNames.get(k);
    wpNames.set(k, "");
    wpQ.push(p);
    if (wpQ.length === 1) (async () => {
      while (wpQ.length) {
        const q = wpQ[0];
        const j = await getJ(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&lat=${q[0]}&lon=${q[1]}`, 8000).catch(() => null);
        const a = (j && j.address) || {};
        wpNames.set(wpKey(q), a.road || a.hamlet || a.village || a.town || a.city || a.locality || a.county || "");
        wpQ.shift();
        if (route || planning) renderRoute();
        if (wpQ.length) await new Promise((r) => setTimeout(r, 1100));
      }
    })();
    return "";
  }
  function wpListHtml() {
    if (!planPts.length) return "";
    const btn = (act, i, t, lbl, off) => `<button type="button" data-wp="${act}:${i}" aria-label="${lbl}"${off ? " disabled" : ""}>${t}</button>`;
    return `<details class="mt-fold mt-wps"${planning || planPts.length <= 4 ? " open" : ""}><summary>Route points (${planPts.length})</summary><ol>${planPts.map((p, i) => `<li><button type="button" class="${i === planPts.length - 1 && i > 0 ? "mt-wp end" : "mt-wp"}" data-wp="go:${i}" aria-label="Show point ${wpLabel(i)}">${wpLabel(i)}</button><span>${esc(wpName(p) || `${p[0].toFixed(4)}, ${p[1].toFixed(4)}`)}</span>${btn("up", i, "↑", "Move up", i === 0)}${btn("down", i, "↓", "Move down", i === planPts.length - 1)}${btn("del", i, "✕", "Remove")}</li>`).join("")}</ol></details>`;
  }
  // Router settings for the style and the bike: use_trails is Valhalla's taste for unpaved roads and tracks (0 to 1).
  // st: a style other than Plan a route's own (Day ride), never by changing planStyle while a search runs (ADV bug hunt T15).
  function costing(st = planStyle) {
    const b = cur(), cap = capOf(b);
    const trails = { dirt: cap >= 4 ? 1 : cap === 3 ? 0.85 : 0.6, mix: cap >= 3 ? 0.5 : 0.35, paved: 0 }[st];
    const o = { use_trails: trails, use_highways: st === "paved" ? 0.15 : 0.05, use_tolls: 0.2, use_ferry: 0.6, top_speed: 110 };
    if (st === "paved" || b.type === "street" && st !== "dirt") o.exclude_unpaved = true;
    return o;
  }
  const decode6 = (str) => {
    const out = []; let i = 0, lat = 0, lon = 0;
    while (i < str.length) {
      for (const k of [0, 1]) {
        let b, s = 0, r = 0;
        do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << s; s += 5; } while (b >= 0x20);
        const d = r & 1 ? ~(r >> 1) : r >> 1;
        if (k === 0) lat += d; else lon += d;
      }
      out.push([lat / 1e6, lon / 1e6]);
    }
    return out;
  };
  // One ask to the router, then the surfaces along it. excl: points whose roads it must not use (Valhalla's
  // exclude_locations: the road a point sits on is left out).
  async function routeOnce(locs, excl, cx, o = {}) {
    // A point on the way is "via": the route may turn round there. "through" forbids turning at it, so a point at the end of
    // a side road sent the route on past it to the next place it could turn, and back: a hook of about 1 km (alex's
    // error alert 2026-12-07, "Route doubles back (Moto route, back, 976 m)" on a Whistler, Gold Bridge, Lillooet loop).
    // o.mainEnds (Day ride): the start and end on the nearest bigger road (tertiary or more), not a side road a closure
    // covers (Pavilion, 2026-12-14: the start sat on a gravel village road inside a motor vehicle closure).
    const body = { locations: locs.map((p, i) => ({ lat: p[0], lon: p[1], type: i === 0 || i === locs.length - 1 ? "break" : "via", ...(o.mainEnds && (i === 0 || i === locs.length - 1) ? { search_filter: { min_road_class: "tertiary" } } : {}) })),
      costing: "motorcycle", costing_options: { motorcycle: { ...costing(o.style || planStyle), ...cx } }, directions_options: { units: "kilometers", language: "en-US" } };
    if (excl.length) body.exclude_locations = excl.map((p) => ({ lat: p[0], lon: p[1] }));
    const r = await postJ(`${VALHALLA}/route`, body, 40000);
    const legs = r.trip.legs, line = [], parts = [], legAt = [];
    for (const leg of legs) {
      const shape = decode6(leg.shape), base = line.length ? line.length - 1 : 0;
      if (line.length) line.pop();
      line.push(...shape);
      legAt.push([base, shape.length]);
      for (const m of leg.maneuvers) {
        if (m.type === 4 && leg !== legs[legs.length - 1]) continue;   // "you have arrived" at a point on the way
        parts.push({ name: (m.street_names && m.street_names[0]) || "the road", kind: "moto", lvl: null, color: ACC, say: m.verbal_transition_alert_instruction || m.instruction,
          text: m.instruction, km: m.length, a: base + m.begin_shape_index, b: base + m.end_shape_index });
      }
    }
    parts.forEach((x) => { x.pts = line.slice(x.a, Math.max(x.a + 2, x.b + 1)); });
    return { pts: locs, line, parts: parts.filter((x) => x.pts.length > 1), km: r.trip.summary.length, time: r.trip.summary.time, ferry: r.trip.summary.has_ferry, style: o.style || planStyle, edges: null, name: "",
      closures: null, avoided: [], excl: excl.slice(), legAt };
  }
  // The route server, or with no signal (or no answer from it) the roads of the saved offline maps (moto-roads.js,
  // alex 2026-10-27: plan and re-route with no signal). Errors: "far" (a point isn't near a saved road this bike can
  // ride), "nomap" (a point is outside the saved maps), "big", "none", "noway", or the server's own.
  let offProg = "";
  async function routeAny(locs, excl, cx, onProg) {
    let netErr = null;
    const saved = () => loadRoads().then((R) => (locs.every((p) => R.covered(p)) ? R : null), () => null);
    if (navigator.onLine) {
      // One bar of signal says "online" and then nothing comes: inside the saved maps, wait 12 s for the server at most.
      const on = routeOnce(locs, excl, cx).then((r) => ({ r }), (e) => ({ e }));
      const R0 = await saved();
      const got = R0 ? await Promise.race([on, new Promise((ok) => setTimeout(() => ok(null), 12000))]) : await on;
      if (got && got.r) return got.r;
      if (got && /HTTP 4/.test(got.e.message)) throw got.e;
      netErr = got ? got.e : new Error("slow");
    }
    const R = await saved();
    if (!R) throw netErr || new Error("nomap");
    const b = cur(), r = await R.route(locs, { style: planStyle, cap: capOf(b), street: b.type === "street", excl, color: ACC, onProg });
    return { ...r, style: planStyle, name: "", closures: null, avoided: [], excl: excl.slice() };
  }
  const offErr = (e) => e.message === "nomap" ? "No signal, and a point is outside your saved offline maps. Save the area in Offline maps (with Adventure moto on) before you ride out of signal, then plan inside it."
    : e.message === "far" ? `No signal: point ${(e.point || 0) + 1} isn't near a road your bike can ride in your saved maps. Move it onto a road.`
    : e.message === "big" ? "No signal: too much saved map around these points to plan in one go. Plan it in shorter pieces."
    : e.message === "none" ? "No signal, and the saved map tiles here couldn't be read. Save the area again in Offline maps when you have signal."
    : e.message === "noway" ? "No signal: no road joins those points in your saved maps for this style and bike. Try another style or move a point."
    : "";
  // The surfaces along a line, leg by leg. Valhalla's exact walk fails on some routes (a turn back at a point on the
  // way), which left the surfaces "reading" for good: then the leg is matched to the map instead, and its matched
  // line replaces it. Returns { edges, line } (edges index into line).
  const TRACE_ATTR = { attributes: ["edge.length", "edge.surface", "edge.unpaved", "edge.use", "edge.road_class", "edge.names", "edge.max_upward_grade", "edge.begin_shape_index", "edge.end_shape_index", "edge.density", "edge.speed"], action: "include" };
  // After the line is replaced: each turn's a and b, as the nearest points of the new line, in order.
  function reindexParts(parts, line) {
    let k = 0;
    const near = (p) => { let best = k, bd = Infinity; for (let i = k; i < Math.min(line.length, k + 4000); i++) { const d = Math.abs(line[i][0] - p[0]) + Math.abs(line[i][1] - p[1]); if (d < bd) { bd = d; best = i; } } return (k = best); };
    parts.forEach((x) => { x.a = near(x.pts[0]); x.b = near(x.pts[x.pts.length - 1]); });
  }
  async function edgesOf(line, legAt = [[0, line.length]], vias = [], ask = postJ) {
    const trace = (pts, how) => ask(`${VALHALLA}/trace_attributes`, { encoded_polyline: encode6(pts), shape_match: how, costing: "motorcycle",
      filters: how === "map_snap" ? { ...TRACE_ATTR, attributes: [...TRACE_ATTR.attributes, "shape"] } : TRACE_ATTR }, 40000);
    const legs = await Promise.all(legAt.map(async ([base, n]) => {
      const pts = line.slice(base, base + n);
      const whole = async () => { try { const at = await trace(pts, "edge_walk"); return at && at.edges ? { pts, edges: at.edges } : null; } catch (e) { return null; } };
      // Map matching takes at most 200 km at a time (a 229 km loop from Whistler had no surfaces, 2026-12-01): in pieces
      // of about 150 km, joined. A piece also ends where the line turns round (at a point you put in, part way along a
      // road): the exact walk can't turn round inside a road, and map matching then went on to the next corner and back,
      // a 1 km hook the router never drew (alex's error alert 2026-12-07, "Route doubles back" on a Whistler, Gold Bridge,
      // Lillooet loop). So each piece is walked exactly first, and only a piece that can't be is matched to the map. Only
      // turn-rounds within 500 m of a point put in count (a hairpin isn't one), 12 at most.
      const head = (a, b) => Math.atan2((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), b[0] - a[0]);
      const cutAt = new Set();
      for (let i = 1, prev = null; i < pts.length; i++) {
        if (pts[i][0] === pts[i - 1][0] && pts[i][1] === pts[i - 1][1]) continue;
        const h = head(pts[i - 1], pts[i]);
        if (prev && prev.h != null) { let t = Math.abs(h - prev.h); if (t > Math.PI) t = 2 * Math.PI - t; if (t > (150 * Math.PI) / 180 && cutAt.size < 12 && vias.some((v) => kmBetween(v, pts[i - 1]) < 0.5)) cutAt.add(i - 1); }
        prev = { h };
      }
      // A line that turns round part way fails that exact walk nearly every time: its pieces are asked for first (half a
      // second less on most Day ride loops, 2027-01-01).
      if (!cutAt.size) { const at = await whole(); if (at) return at; }
      const pieces = [];
      for (let i = 1, from = 0, run = 0; i < pts.length; i++) {
        run += kmBetween(pts[i - 1], pts[i]);
        if (run >= 150 || cutAt.has(i) || i === pts.length - 1) { if (i > from) pieces.push(pts.slice(from, i + 1)); from = i; run = 0; }
      }
      const got = await Promise.all(pieces.map(async (q) => {
        if (q.length < 2) return null;
        const w = await trace(q, "edge_walk").catch(() => null);
        if (w && w.edges && w.edges.length) return { edges: w.edges, shape: q };
        const m = await trace(q, "map_snap").catch(() => null);
        return m && m.edges && m.shape ? { edges: m.edges, shape: decode6(m.shape) } : null;
      }));
      if (pieces.length && got.every(Boolean)) {
        const all = [], eds = [];
        for (const at of got) {
          const base = all.length ? all.length - 1 : 0;
          if (all.length) all.pop();
          all.push(...at.shape);
          at.edges.forEach((e) => eds.push({ ...e, begin_shape_index: e.begin_shape_index + base, end_shape_index: e.end_shape_index + base }));
        }
        return { pts: all, edges: eds };
      }
      return (cutAt.size && (await whole())) || { pts, edges: [] };   // no edges: no surfaces for this leg
    }));
    if (!legs.some((l) => l.edges.length)) return { edges: null, line };
    const out = [], edges = [];
    for (const l of legs) {
      const base = out.length ? out.length - 1 : 0;
      if (out.length) out.pop();
      out.push(...l.pts);
      l.edges.forEach((e) => edges.push({ ...e, begin_shape_index: e.begin_shape_index + base, end_shape_index: e.end_shape_index + base }));
    }
    return { edges, line: out };
  }
  // Plan, then check the closures along it and plan again around the ones it can go around (alex: "are you
  // considering all the closure and fsr status? i want to have the most accurate route planner possible"). Up to 3
  // more tries; each try leaves out the roads with the closures found so far.
  async function buildRoute() {
    if (route && route.file && planPts.length < 2) { renderRoute(); return; }   // a GPX file's line is never planned again
    const locs = planLoop && planPts.length >= 2 ? [...planPts, planPts[0]] : planPts;
    const my = ++routeSeq, sc0 = !!cur().sc;   // the bike the router plans for: a switch after this is applied at the end (scCheck)
    // A plan this one replaces no longer counts as being built: with the points undone, or the route note turned down, the
    // card stayed on "Finding the roads…" for good (ADV bug hunt V1, 2026-12-25).
    routeErr = ""; building = false; offProg = "";
    if (locs.length < 2) { route = null; drawRoute(); renderRoute(); return; }
    if (window.tfRiskOk && !(await window.tfRiskOk("route"))) { if (my === routeSeq) { route = null; drawRoute(); renderRoute(); } return; }
    repaintGL(); setTimeout(repaintGL, 400);   // the terms card closed over the map: drawn again (see setPlanning)
    $("mtRoute").hidden = false;
    building = true;
    // The route before (another style, Today's road conditions, a moved point) goes: its numbers and buttons would read as
    // the new one's while the new one is checked.
    if (route && !route.file) { route = null; drawRoute(); }
    renderRoute(true);
    let excl = avoidMine.map((a) => [a[0], a[1]]), r, best = null, lastAdd = [], cx = null, win = null, cand = null, shown = false;
    // One answer per plan (alex 2026-12-07: Mix and Most dirt "keep changing" between a 336 km route over the Hurley and the
    // 457 to 507 km one around it; "fix the code so all the result will be the same"): a route shows once its closures are
    // checked and gone around, not first unchecked and then swapped. If that takes over 8 s, the newest one shows, marked
    // as still being checked.
    const slowT = setTimeout(() => { const x = best || cand; if (my === routeSeq && x) { shown = true; route = x; drawRoute(); renderRoute(); drawRange(); } }, 8000);
    const avoided = [], note = liveNote;
    liveNote = "";
    roadLive(L.latLngBounds(locs));   // the road events start loading while the router works
    for (let round = 0; round < 4; round++) {
      try { r = await routeAny(locs, excl, cx, (n, of) => { if (my === routeSeq && !best) { offProg = `Reading your saved maps: ${Math.round((100 * n) / of)}%`; renderRoute(true); } }); }
      catch (e) {
        offProg = "";
        if (my !== routeSeq) return;
        if (best) { best.noWay = true; break; }   // no way around: keep the last route and say so
        routeErr = /HTTP 4/.test(e.message) ? "No road found between those points for this style: move a point onto a road, or try another style." : offErr(e) || "The route server didn't answer. Check your signal and try again.";
        building = false; route = null; drawRoute(); renderRoute(); return;
      }
      offProg = "";
      if (my !== routeSeq) return;
      // A gate or barrier is one point a mapper put on the map, and can be wrong: when going around it alone is a long
      // way round (alex: 581 km instead of about 120), keep the shorter route and say what's on it.
      if (best && lastAdd.every((x) => LONG_OK.has(x.type)) && r.km > best.km * 1.4 + 20) { best.longWay = Math.round(r.km - best.km); best.noWay = true; avoided.splice(avoided.length - lastAdd.length); break; }
      r.avoided = avoided.slice();
      r.checking = true;
      // While nothing is drawn yet: what's being done, step by step, within a moment of tapping (alex's 2-second rule),
      // with no line that could be swapped for another.
      if (!shown) { offProg = round ? `Going around ${avoided.length === 1 ? "a closure" : `${avoided.length} closures`}: checking the new way…` : `Found a way of ${fmtKm(r.km)}: checking closures, gates and road reports along it…`; renderRoute(true); }
      cand = r;
      if (shown) { route = r; drawRoute(); renderRoute(); drawRange(); }
      if (!r.offline) {   // the saved maps' route already knows its surfaces
        const ed = await edgesOf(r.line, r.legAt, locs);
        if (ed.line !== r.line) { reindexParts(r.parts, ed.line); r.line = ed.line; }
        r.edges = ed.edges;
      }
      if (my !== routeSeq) return;
      // City traffic at the hour you'll be there (alex: "if you enter a city consider the traffic"): when it costs 8 min
      // or more, ask the router once more with the opposite taste for highways (the way around the city, or off the
      // jammed freeway) and keep the one that's faster at that hour, if it keeps the dirt.
      if (round === 0 && r.edges && !r.offline) {
        const t0 = trafficOf(r);
        if (t0 && t0.delay >= 480) {
          const c2 = { use_highways: costing().use_highways < 0.5 ? 1 : 0 };
          try {
            const alt = await routeOnce(locs, excl, c2), ae = await edgesOf(alt.line, alt.legAt, locs);
            if (ae.line !== alt.line) { reindexParts(alt.parts, ae.line); alt.line = ae.line; }
            alt.edges = ae.edges;
            const t1 = alt.edges && trafficOf(alt), tot = (x, t) => x.time + t.delay;
            if (my !== routeSeq) return;
            if (t1 && (planStyle === "paved" || routeStats(alt).dirt >= routeStats(r).dirt * 0.85) && tot(alt, t1) < tot(r, t0) - 300) {
              win = { min: Math.round((tot(r, t0) - tot(alt, t1)) / 60), city: t0.city };
              cx = c2; r = alt;
            }
          } catch (e) { /* keep the first route */ }
          if (my !== routeSeq) return;
        }
      }
      r.trafficWin = win;
      r.sc = sc0;
      r.closures = await closuresOf(r, locs).catch(() => null);
      if (my !== routeSeq) return;
      r.checking = false;
      best = r;
      const add = r.closures ? r.closures.items.filter((x) => goAround(x) && x.p && !x.atPoint && !excl.some((q) => kmBetween(q, x.p) < 0.05)) : [];
      if (!add.length || round === 3) break;
      lastAdd = add;
      add.forEach((x) => { excl.push(x.p); avoided.push(x); });
    }
    clearTimeout(slowT);
    offProg = ""; building = false;
    route = best;
    route.checking = false;
    route.liveNote = note;
    nameRoute(route, my);
    drawRoute(); renderRoute(); drawRange();
    if (gl3) sync3d();
    scCheck();   // the sidecar was switched while this was planned
    return best;
  }

  // ---------- closures along a route ----------
  // What can close a road to a plated bike, from the app's own data: BC and Alberta forest road status (DataBC Forest
  // Tenure and OpenStreetMap: closed to vehicles, impassable, heavily degraded), locked gates, barriers and bridges
  // out, BC motor vehicle closures, ecological reserves, wilderness and military land, wildfire area closures,
  // evacuation orders and fire perimeters; and DriveBC's road events. The ones that close the road ("stop") are gone
  // around; the rest are warnings with a Go around button. Parks, reserves and fire areas only count on dirt: public
  // highways through them stay open (DriveBC says when they close).
  // A road's name for a closure line. A bare road number ("R06128 402-1", BC's forest road id) reads "Forest road R06128
  // 402-1", upper case kept (ADV review 2026-12-08: the raw number alone looked like a code, not a road).
  const roadWord = (n) => { n = String(n || "").trim(); if (!n) return "A forest road"; return /^[A-Z]{0,2}\d{3,}[\w .-]*$/i.test(n) && !/[a-z]{3}|\b(rd|fs)\b/i.test(n) ? `Forest road ${n.toUpperCase()}` : titleCase(n).replace(/\b(Fsr|Fs|Rd)\b/g, (m) => ({ Fsr: "FSR", Fs: "FS", Rd: "Rd" })[m]); };
  const ROAD_ST = { closed: "closed to vehicles", impass: "impassable (washed out, deactivated or abandoned)", heavy: "heavily degraded" };
  const FEAT_STOP = { gate_locked: "Locked gate", impasse: "Barrier across the road", bridge_out: "Bridge out" };
  const AREA_STOP = { mvpr: "Closed to motor vehicles", eco: "Ecological reserve: no motor vehicles", wilderness: "Wilderness area: no motor vehicles", military: "Military land: closed" };
  const FIRE_STOP = { perim: true, restr: true, order: true };
  // "Today's road conditions" (alex 2026-12-07: "we should add if we want to take the current road condition or not ...
  // the route could be different"). On: the route goes around what closes a road today (511 closures and snow or ice,
  // wildfire closures, roads snowed in this time of year, and riders' recent reports of a washout, a locked gate or snow).
  // Off: only what lasts (forest road status, gates, barriers, bridges out, no-motor areas); today's items stay listed.
  const RIDER_STOP = { washout: 1, gate: 1, snow: 1 };   // riders' reports from the last 7 days that are gone around
  const NOW_T = new Set(["511", "cond", "fire", "season", "rider"]);
  // What may be wrong on the map, so a long way round it isn't taken (the route goes through and says so): one gate or
  // barrier, a snow report, a rider's report, and with a sidecar a short piece mapped as a path or trail.
  const LONG_OK = new Set(["feat", "cond", "rider", "narrow"]);
  const goAround = (x) => x.stop && (useToday || !NOW_T.has(x.type));
  let avoidMine = store.get("motoAvoid", []);   // [lat, lon, label]: what the rider chose to go around
  const inRing = (p, ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
    }
    return inside;
  };
  // Rings come as one flat list, holes and an area's separate parts together, drawn and tested even-odd (as hunting.js and
  // the fire layer do). Read as "one outline and its holes", a closure's other parts never counted (ADV bug hunt V3,
  // 2026-12-25). near: only the rings whose box touches the route's box, each with its box [s, w, n, e].
  const boxedRings = (rings, b) => rings.map((g) => {
    let s = 90, w = 180, n = -90, e = -180;
    for (const q of g) { if (q[0] < s) s = q[0]; if (q[0] > n) n = q[0]; if (q[1] < w) w = q[1]; if (q[1] > e) e = q[1]; }
    return { g, s, w, n, e };
  }).filter((x) => x.s <= b.getNorth() && x.n >= b.getSouth() && x.w <= b.getEast() && x.e >= b.getWest());
  const inBoxed = (p, rs) => { let c = false; for (const x of rs) if (p[0] >= x.s && p[0] <= x.n && p[1] >= x.w && p[1] <= x.e && inRing(p, x.g)) c = !c; return c; };
  // Metres from p to the segment a-b.
  const segM = (p, a, b) => {
    const kx = Math.cos((p[0] * Math.PI) / 180) * 111320, ky = 110540;
    const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * ky, dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy);
  };
  // Points every 40 m along the route: { p, i (line index), dirt }.
  function samplesOf(r) {
    const dirtAt = new Uint8Array(r.line.length);
    (r.edges || []).forEach((e) => { if (e.unpaved || gradeOfEdge(e) >= 2) for (let i = e.begin_shape_index; i <= e.end_shape_index && i < dirtAt.length; i++) dirtAt[i] = 1; });
    const out = [];
    for (let i = 1; i < r.line.length; i++) {
      const a = r.line[i - 1], b = r.line[i], n = Math.max(1, Math.ceil(kmBetween(a, b) / 0.04));
      for (let j = 0; j < n; j++) out.push({ p: [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n], i: i - 1, dirt: !r.edges || (dirtAt[i - 1] && dirtAt[i]) });
    }
    out.push({ p: r.line[r.line.length - 1], i: r.line.length - 1, dirt: false });
    return out;
  }
  // A 0.005° grid of line segments, for the nearest one to a point.
  function segGrid(items) {
    const g = new Map(), C = 0.005;
    items.forEach((it) => { for (let i = 1; i < it.geom.length; i++) {
      const a = it.geom[i - 1], b = it.geom[i];
      for (let x = Math.floor(Math.min(a[0], b[0]) / C); x <= Math.floor(Math.max(a[0], b[0]) / C); x++)
        for (let y = Math.floor(Math.min(a[1], b[1]) / C); y <= Math.floor(Math.max(a[1], b[1]) / C); y++) { const k = x + ":" + y; if (!g.has(k)) g.set(k, []); g.get(k).push([it, a, b]); }
    } });
    return (p, max) => {
      let best = null, bd = max;
      const x = Math.floor(p[0] / C), y = Math.floor(p[1] / C);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) (g.get(x + i + ":" + (y + j)) || []).forEach(([it, a, b]) => { const d = segM(p, a, b); if (d < bd) { bd = d; best = it; } });
      return best;
    };
  }
  const closureCache = new Map();   // the data for a box of the map, kept for the visit
  function closureData(r) {
    const b = L.latLngBounds(r.line).pad(0.05), key = b.toBBoxString();
    if (closureCache.has(key)) return closureCache.get(key);
    // Small boxes along the route, for the road files (they come by zone).
    const boxes = [];
    let from = 0;
    for (let i = 1; i < r.line.length; i++) if (kmBetween(r.line[from], r.line[i]) > 25 || i === r.line.length - 1) { boxes.push(L.latLngBounds(r.line.slice(from, i + 1)).pad(0.1)); from = i; }
    const nav = window.tfNav;
    // A part that didn't download (no signal) comes back marked failed: not ok, so the card says what wasn't
    // checked instead of "No closures… mapped on this route" (ADV bug hunt J2, 2026-12-17). What did come is still used.
    const done = (x) => x.then((v) => ({ ok: !(v && v.failed), v }), () => ({ ok: false, v: null }));
    const p = Promise.all([
      done(nav && nav.roadsAlong ? nav.roadsAlong(boxes) : Promise.reject()),
      done(window.tfHunt && window.tfHunt.areasIn ? window.tfHunt.areasIn(b.getSouth(), b.getWest(), b.getNorth(), b.getEast()) : Promise.reject()),
      done(nav && nav.firesNow ? nav.firesNow() : Promise.reject()),
    ]).then(([roads, areas, fires]) => ({ roads, areas, fires }));
    closureCache.set(key, p);
    p.then((d) => { if (!d.roads.ok || !d.areas.ok || !d.fires.ok) setTimeout(() => closureCache.delete(key), 60000); });
    return p;
  }
  // The 10-minute check reads the wildfire files again too: they were kept for the whole visit while the card said they
  // were checked again (ADV bug hunt V7, 2026-12-25). No answer (no signal): the last ones read stay.
  async function freshFires() {
    const nav = window.tfNav, v = nav && nav.firesNow ? await nav.firesNow(true).catch(() => null) : null;
    if (!v || v.failed) return;
    closureCache.forEach((p, k) => closureCache.set(k, p.then((d) => ({ ...d, fires: { ok: true, v } }))));
  }

  // ---------- live road events (alex 2026-10-26: "add all the road status, it can run in the background, and use it
  // to make the most accurate route") ----------
  // Highway closures, washouts, bridges out, incidents, roadwork and winter road conditions, from each province's
  // own 511: DriveBC (Open511) and Québec 511 (the ministry's WFS) straight from the browser; the others (Alberta,
  // Saskatchewan, Manitoba, Ontario, the Maritimes, Newfoundland and Labrador, Yukon) through the road events job
  // (cloudflare/road-events/worker.js), which reads each of their 511 sites about every 18 minutes. They load in the background as
  // soon as you plan, are kept 5 minutes, and are read again every 10 minutes while a route is open.
  // The other provinces' 511 list: read on Cloudflare every 2 minutes, one province a run (cloudflare/road-events/worker.js,
  // alex 2026-12-11). The older GitHub job and its copy were removed on 2026-12-12, after a day of fresh reads.
  const ROAD_EVENTS = "https://photos.trailfinderapp.ca/live/road-events.json";
  const QC_WFS = "https://ws.mapserver.transports.gouv.qc.ca/swtq";
  const liveCache = new Map();
  function liveGet(key, fn) {
    const c = liveCache.get(key);
    if (c && Date.now() - c.t < 5 * 60000) return c.p;
    const p = fn();
    liveCache.set(key, { t: Date.now(), p });
    p.catch(() => liveCache.delete(key));
    return p;
  }
  const cell = (b) => [Math.floor(b.getSouth()), Math.floor(b.getWest()), Math.ceil(b.getNorth()), Math.ceil(b.getEast())];   // whole degrees, so a box is asked once
  const inQC = (b) => b.getNorth() > 45 && b.getSouth() < 62.6 && b.getEast() > -79.8 && b.getWest() < -57.1;
  const inBC = (b) => b.getNorth() > 48.2 && b.getSouth() < 60 && b.getEast() > -139.1 && b.getWest() < -114;
  const geoPts = (g) => !g ? [] : g.type === "Point" ? [g.coordinates] : g.type === "LineString" ? g.coordinates : g.type === "MultiLineString" ? g.coordinates.flat() : g.type === "MultiPoint" ? g.coordinates : [];
  const shifted = (t) => /shifted|cross ?over|counterflow|contraflow|lanes? (will be |are )?closed|lane closure|single lane|alternating|one lane/i.test(t)
    && !/(road|highway|bridge|route) (is |will be |remains )?closed|fully closed|full closure|closed (in )?both directions|no access/i.test(t);
  // The other provinces' 511 list comes from a job's file: said when it is over an hour old, or when the job couldn't
  // read a province the route crosses (Plan a route and the day-ride cards).
  function old511Html(c) {
    let h = "";
    if (c && c.old511) h += `<p class="mt-note"><b>${c.old511 > 1 ? `The 511 list for the provinces and territories outside BC and Quebec was last read on ${esc(new Date(c.old511).toLocaleString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}:` : "The 511 list for the provinces and territories outside BC and Quebec has no read time:"}</b> newer closures may be missing, so check each province's 511.</p>`;
    if (c && c.missed511 && c.missed511.length) h += `<p class="mt-note"><b>Not read by the 511 list: ${esc(c.missed511.join(", "))}.</b> Check the province's own 511.</p>`;
    return h;
  }
  const ROAD_BOX = { ab: [48.9, -120.1, 60.1, -109.9], sk: [48.9, -110.1, 60.1, -101.3], mb: [48.9, -102.1, 60.1, -88.9], on: [41.6, -95.2, 57, -74.3], nb: [44.5, -69.1, 48.1, -63.7],
    ns: [43.3, -66.5, 47.1, -59.6], pe: [45.9, -64.5, 47.1, -61.9], nl: [46.5, -67.9, 60.5, -52.5], yt: [60, -141.1, 69.7, -123.7] };
  const ROAD_SRC = { ab: "511 Alberta", sk: "SK Highway Hotline", mb: "Manitoba 511", on: "Ontario 511", nb: "New Brunswick 511", ns: "511 Nova Scotia", pe: "PEI 511", nl: "511 NL", yt: "511 Yukon" };
  // Every event near the box as { pts: [[lat, lon]...], src, closed (1 closed, 3 closed at set times, 0 open), cond
  // (a winter road condition: 2 snow or ice, 1 partly), road, text }. Returns { list, failed: [source names] }.
  async function roadLive(b) {
    b = b.pad(0.05);
    const [s, w, n, e] = cell(b), out = [], failed = [];
    let old = 0;
    const missed = [];   // provinces the job itself couldn't read: no retry on the phone helps
    const jobs = [liveGet("ca", () => getJ(ROAD_EVENTS, 8000)).then((j) => {
      // The job's file says when it was read and which provinces it couldn't read (pre-launch check 2026-12-10: the
      // file was 28 hours old, the 511 sites had turned the job down for days, and the route card still said every
      // province's 511 was checked). A read over an hour old is said with its time, where the route leaves BC and Quebec.
      // The job's own province boxes, [south, west, north, east] (IN in cloudflare/road-events/worker.js), against the route's own
      // edges (not the whole-degree cell): Alberta's west edge follows the divide, Yukon starts at 60, and Newfoundland
      // and Labrador's box leaves out eastern Quebec.
      const rs = b.getSouth(), rw = b.getWest(), rn = b.getNorth(), re = b.getEast();
      const hit = (p) => { const x = ROAD_BOX[p]; return !!x && rn > x[0] && re > x[1] && rs < x[2] && rw < x[3] && (p !== "ab" || re > -114 || rn > 53.8) && (p !== "nl" || re > -59.6 || rn > 51.9); };
      const far = Object.keys(ROAD_BOX).some(hit), at = Date.parse(j.built || "");
      if (far && !(Date.now() - at < 3600e3)) old = at || 1;
      (j.failed || []).filter(hit).forEach((p) => missed.push(ROAD_SRC[p]));
      (j.ev || []).forEach(([la, lo, prov, kind, closed, road, text]) => {
        if (la < s || la > n || lo < w || lo > e || closed === 2) return;   // 2: a ramp or exit only
        if (!closed && kind === "work" && !/gravel|rough|delay|pilot|alternat|single lane|one lane|flag|lane closed|detour|bridge|washout/i.test(text)) return;
        out.push({ pts: [[la, lo]], src: ROAD_SRC[prov] || "511", closed, cond: 0, road, text });
      });
    }).catch(() => failed.push("the other provinces' 511"))];
    if (inBC(b)) jobs.push(liveGet(`bc:${s},${w},${n},${e}`, () => getJ(`https://api.open511.gov.bc.ca/events?${new URLSearchParams({ format: "json", status: "ACTIVE", limit: "500", bbox: [w, s, e, n].join(",") })}`, 15000)).then((j) => {
      (j.events || []).forEach((ev) => {
        // DriveBC says CLOSED for "existing eastbound lanes closed, traffic shifted to the other side" too: that's open.
        const desc = String(ev.description || ""), roads = ev.roads || [];
        const closed = roads.some((x) => /CLOSED/i.test(x.state || "")) && !roads.some((x) => /SINGLE|ALTERNAT|REDUCED/i.test(x.state || "")) && !shifted(desc);
        const cond = /ROAD_CONDITION|WEATHER_CONDITION/.test(ev.event_type || "");
        if (!closed && !cond && !/MAJOR/i.test(ev.severity || "")) return;
        out.push({ pts: geoPts(ev.geography).map((c) => [c[1], c[0]]), src: "DriveBC", closed: closed ? 1 : 0, cond: cond ? (/snow|\bice\b|icy|slush|compact/i.test(ev.description || "") ? 2 : 1) : 0,
          road: (roads[0] && roads[0].name) || "", text: `${ev.headline && !cond ? titleCase(String(ev.headline).toLowerCase()) + ": " : ""}${String(ev.description || "").replace(/\s*Last update:.*$/i, "")}` });
      });
    }).catch(() => failed.push("DriveBC")));
    if (inQC(b)) {
      const qc = (layer, extra = "") => liveGet(`qc:${layer}:${s},${w},${n},${e}`, () => getJ(`${QC_WFS}?service=wfs&version=2.0.0&request=GetFeature&outputFormat=geojson&srsName=EPSG:4326&typeNames=ms:${layer}${extra || `&bbox=${s},${w},${n},${e},urn:ogc:def:crs:EPSG::4326`}`, 20000));
      const lines = (f) => geoPts(f.geometry).map((c) => [c[1], c[0]]);
      jobs.push(qc("evenements").then((j) => (j.features || []).forEach((f) => {
        const x = f.properties || {}, ent = String(x.entrave || "").trim();
        if (!ent || ent.length > 60) return;   // ferry timetables
        out.push({ pts: lines(f), src: "Québec 511", closed: /^(fermeture|route fermée|pont fermé|autoroute fermée)$/i.test(ent) ? 1 : 0, cond: 0, road: x.numeroRoute ? `route ${x.numeroRoute}` : "",
          text: `${ent}: ${x.localisation || ""}${x.municipalite ? ` (${x.municipalite})` : ""}${x.cause ? `. ${x.cause}` : ""}` });
      })).catch(() => failed.push("Québec 511")));
      jobs.push(qc("chantiers_mtmdet").then((j) => (j.features || []).forEach((f) => {
        const x = f.properties || {}, ent = String(x.entrave || "");
        if (/^accès fermé/i.test(ent)) return;   // a ramp only
        const shut = /(route|pont|autoroute|chaussée) fermée/i.test(ent) && !/contresens/i.test(ent);
        const always = /en tout temps/i.test(ent) || !/(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|\d\s*h)/i.test(ent);
        out.push({ pts: lines(f), src: "Québec 511 roadwork", closed: shut ? (always ? 1 : 3) : 0, cond: 0, road: x.routeAutoroute ? `route ${x.routeAutoroute}` : "",
          text: String(x.descriptionAnglais || x.descriptionFrancais || ent).replace(/\n+/g, ". ") });
      })).catch(() => failed.push("Québec 511 roadwork")));
      const m = new Date().getMonth();
      if (m >= 9 || m <= 4) {   // winter road conditions, October to May: only the roads that aren't bare
        const filter = `<Filter xmlns="http://www.opengis.net/fes/2.0" xmlns:gml="http://www.opengis.net/gml/3.2"><And><Not><PropertyIsLike wildCard="*" singleChar="." escapeChar="!"><ValueReference>DescriptionEtatChausseeEN</ValueReference><Literal>Bare*</Literal></PropertyIsLike></Not><BBOX><ValueReference>msGeometry</ValueReference><gml:Envelope srsName="urn:ogc:def:crs:EPSG::4326"><gml:lowerCorner>${s} ${w}</gml:lowerCorner><gml:upperCorner>${n} ${e}</gml:upperCorner></gml:Envelope></BBOX></And></Filter>`;
        jobs.push(qc("conditions_routieres", `&FILTER=${encodeURIComponent(filter)}`).then((j) => (j.features || []).forEach((f) => {
          const x = f.properties || {}, st = String(x.DescriptionEtatChausseeEN || "");
          out.push({ pts: lines(f), src: "Québec 511", closed: 0, cond: /partly|partially|patches|sections/i.test(st) ? 1 : 2, road: x.NomRoute || "",
            text: `${st}${x.LocalisationDebutEN ? ` from ${x.LocalisationDebutEN} to ${x.LocalisationFinEN}` : ""}${x.DescriptionVisibiliteEN && !/good/i.test(x.DescriptionVisibiliteEN) ? `, visibility ${x.DescriptionVisibiliteEN.toLowerCase()}` : ""}` });
        })).catch(() => failed.push("Québec 511 road conditions")));
      }
    }
    await Promise.all(jobs);
    return { list: out, failed, old, missed };
  }
  // Does the event's road look like the route's road there? "HWY-1 Westbound" and "Trans-Canada Highway, 1": the
  // number; "Beersville Back Rd" and "Beersville Back Road": the first real word. Unknown either side: yes.
  const ROAD_WORDS = /^(old|new|north|south|east|west|the|chemin|rue|route|road|rd|ch|rang|boul|boulevard|avenue|ave|st|saint|sainte|lake|river|highway|hwy|autoroute|rte|trans|canada|de|du|des|la|le|les)$/;
  const plain = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  function roadLike(road, names) {
    const r = plain(road);
    if (!r || !names.length) return true;
    const ns = names.map(plain), num = r.match(/(?:^|[^a-z0-9])(\d{1,4}[a-z]?)(?![0-9])/);
    if (num) return ns.some((n) => new RegExp(`(^|[^0-9])${num[1]}([^0-9]|$)`).test(n));
    const w = r.split(/[^a-z0-9]+/).find((x) => x.length >= 3 && !ROAD_WORDS.test(x));
    return !w || ns.some((n) => n.includes(w));
  }
  // Metres from p to a line, or false past max.
  const nearLine = (p, g, max) => { for (let i = 1; i < g.length; i++) if (segM(p, g[i - 1], g[i]) <= max) return true; return false; };
  // Dirt roads that close with snow (months 0-11): stop = snowed in, warn = may be. Matched by the route's road names.
  const SEASONAL = [
    { re: /hurley/i, name: "Hurley River FSR (Pemberton to Gold Bridge)", stop: [11, 0, 1, 2, 3], warn: [9, 10, 4, 5],
      why: "it isn't plowed, so snow usually closes it from about November to June; Highway 99 by Duffey Lake and Highway 40 by Lillooet are usually maintained in winter (check DriveBC)" },
  ];
  function seasonalOn(r, when = closeDay()) {
    const m = when.getMonth(), out = [];
    SEASONAL.forEach((x) => {
      const on = x.stop.includes(m) ? "stop" : x.warn.includes(m) ? "warn" : "";
      if (!on || !r.edges) return;
      const es = r.edges.filter((e) => (e.names || []).some((n) => x.re.test(n)));
      if (!es.length) return;
      const a = es[0].begin_shape_index, b = es[es.length - 1].end_shape_index, mid = r.line[Math.min(r.line.length - 1, Math.round((a + b) / 2))];
      out.push({ type: "season", stop: on === "stop", name: x.name, why: x.why, label: `${x.name}: ${on === "stop" ? "likely snowed in" : "may be snowed in"} (${x.why})`, p: mid, a, b });
    });
    return out;
  }
  // With a sidecar: the ways along a route mapped as paths or trails (Valhalla's edge use), one item per run, gone around
  // (see SIDECAR_CAP).
  function narrowOf(r) {
    const out = [];
    let run = null;
    const close = () => { if (run) { const a = run[0].begin_shape_index, b = run[run.length - 1].end_shape_index, nm = run.map((e) => (e.names || [])[0]).find(Boolean); const st = Math.max(1, Math.ceil((b - a) / 60)), near = []; for (let i = a; i <= b && i < r.line.length; i += st) near.push(r.line[i]); if (b < r.line.length) near.push(r.line[b]);
      out.push({ type: "narrow", stop: true, label: `Mapped as a path or trail${nm ? `: ${nm}` : ""}`, p: r.line[Math.min(r.line.length - 1, Math.round((a + b) / 2))], a, b, near }); } run = null; };
    (r.edges || []).forEach((e) => { if (NARROW_USE.has(e.use)) (run || (run = [])).push(e); else close(); });
    close();
    return out;
  }
  // when: the day the dated closures (BC motor vehicle areas, snowed-in roads) are read for: the day picked under Leaving,
  // today while riding or for a Day ride.
  async function closuresOf(r, locs, when = closeDay()) {
    if (r.sc == null) r.sc = !!cur().sc;   // the bike this check is for (scCheck): set by the caller when the line was planned for it
    const liveP = roadLive(L.latLngBounds(r.line)).catch(() => ({ list: [], failed: ["road events"] }));
    loadRR().then((R) => R && R.prefetch(r.line)).catch(() => {});   // rider road reports: asked now, read while the rest is checked
    const d = await closureData(r), S = samplesOf(r), items = [], cap = capOf(cur());
    const rrP = loadRR().then((R) => {
      if (!R) return { list: [], failed: [] };
      const near = segGrid(S.slice(1).map((s, k) => ({ geom: [S[k].p, s.p], s, k: k + 1 })));
      return R.alongRoute(r.line, near);
    }).catch(() => ({ list: [], failed: ["rider road reports"] }));
    // A road's own report site (road-reports.js notesFor; today the Hurley's isurvivedthehurley.com): asked now too, so its
    // wait (at most 2 s) runs beside the rest of the check, not after it.
    const notesP = r.edges ? loadRR().then((R) => (R && R.notesFor ? R.notesFor([...new Set(r.edges.flatMap((e) => e.names || []))], r.line) : [])).catch(() => []) : Promise.resolve([]);
    const nearPoint = (p) => locs.some((q) => kmBetween(q, p) < 0.3);
    const add = (x) => { x.atPoint = !!x.p && nearPoint(x.p); items.push(x); };
    const zones = d.roads.v || [];
    // Forest roads with a bad status, in runs of 120 m or more on the route's dirt (a crossing is not a run).
    const bad = zones.flatMap((z) => z.list.filter((w) => ROAD_ST[w.st]));
    if (bad.length) {
      const near = segGrid(bad);
      let run = null;
      const close = () => { if (run && run.n >= 3) { const mid = run.s[Math.floor(run.s.length / 2)]; add({ type: "road", stop: run.w.st !== "heavy" || cap <= 1, label: `${roadWord(run.w.name)}: ${ROAD_ST[run.w.st]}`, why: run.w.why, p: mid.p, a: run.s[0].i, b: run.s[run.s.length - 1].i, km: run.n * 0.04 }); } run = null; };
      for (const s of S) {
        const w = s.dirt ? near(s.p, 20) : null;
        if (w && run && run.w === w) { run.n++; run.s.push(s); }
        else { close(); if (w) run = { w, n: 1, s: [s] }; }
      }
      close();
    }
    // Gates, barriers and bridges out on the route's dirt. They come from the dirt road files, so they sit on a side
    // road: one 15 m off a highway is on the track beside it, not across the highway (alex 2026-10-26: Whistler to
    // the Bridge River went round by Hope, 581 km, for bollards and blocks on pull-outs along Highway 99). So it only
    // counts where the route is on dirt and follows the road the gate is on for 40 m or more on each side.
    const feats = zones.flatMap((z) => (z.feats || []).filter((f) => FEAT_STOP[f.kind]));
    if (feats.length) {
      const near = segGrid(S.slice(1).map((s, k) => ({ geom: [S[k].p, s.p], s, k: k + 1 })));
      const roadNear = segGrid(zones.flatMap((z) => z.list));
      const seen = new Set();
      const follows = (w, k) => [-2, -1, 1, 2].every((o) => { const s = S[Math.max(0, Math.min(S.length - 1, k + o))]; return nearLine(s.p, w.geom, 25); });
      feats.forEach((f) => {
        const p = [f.lat, f.lon], hit = near(p, 12);
        if (!hit || seen.has(f.id) || !hit.s.dirt) return;
        const w = roadNear(p, 15);
        if (w && !follows(w, hit.k)) return;
        seen.add(f.id);
        const n = (f.tags && (f.tags.name || f.tags.description || f.tags.note)) || "";
        add({ type: "feat", stop: true, label: `${FEAT_STOP[f.kind]}${n ? `: ${n.slice(0, 80)}` : ""}`, p, a: hit.s.i, b: hit.s.i });
      });
    }
    if (r.sc) narrowOf(r).forEach(add);
    // Roads that snow closes for months (they aren't plowed): gone around in the deep of winter, a warning either side.
    const seasonal = seasonalOn(r, when);
    seasonal.forEach((x) => add(x));
    // Areas: the first place the route is on dirt inside one, as { s, q (120 m further in), dirt: true }: where it goes in,
    // or 120 m of dirt further on. A route that first crossed the area on a highway and took a closed dirt road in it
    // later was passed as clear (ADV bug hunt V2, 2026-12-25). Only pavement inside: { dirt: false }, where it first goes in.
    const lineBox = L.latLngBounds(r.line);
    const areaHit = (rings) => {
      const rs = boxedRings(rings, lineBox);
      if (!rs.length) return null;
      let was = false, first = null, run = 0;
      for (let k = 0; k < S.length; k++) {
        const s = S[k];
        if (!inBoxed(s.p, rs)) { was = false; run = 0; continue; }
        const q = S[Math.min(S.length - 1, k + 3)];
        if (!was && (s.dirt || q.dirt)) return { s, q, dirt: true };
        was = true;
        if (!first) first = { s, q, dirt: false };
        run = s.dirt ? run + 1 : 0;
        if (run === 3) return { s: S[k - 2], q: s, dirt: true };
      }
      return first;
    };
    const areaList = [];
    (d.areas.v || []).forEach((a) => {
      if (!AREA_STOP[a.k]) return;
      // A BC motor vehicle closure by its type and dates (mvprFor): a closure in effect stops the route, a hunting or ATV
      // closure in effect is a warning, one out of season or for snowmobiles only is left out.
      const m = a.k === "mvpr" && t0mv(a) ? mvprFor(a, when) : null;
      if (a.k === "mvpr" && t0mv(a) && (!m || !m.on)) return;
      const rings = a.g.map((g) => { const o = []; for (let i = 0; i < g.length; i += 2) o.push([g[i], g[i + 1]]); return o; });
      areaList.push({ rings, n: a.n, label: m ? m.label : AREA_STOP[a.k], warn: m ? !m.stop : false });
    });
    // The same DataBC closures again in the forest road files (motor-closures.json): one the Hunting outlines already have
    // (same name, read above with its type and dates) is left out; the others by their type when the file has it
    // (build-roads.mjs, from 2026-12-14) and their dates (code review 2026-12-14: these still closed Elephant Hills).
    const mvNames = new Set((d.areas.v || []).filter((a) => a.k === "mvpr" && t0mv(a)).map((a) => String(a.n || "").toLowerCase()));
    zones.forEach((z) => (z.areas || []).filter((a) => a.type === "mv").forEach((a) => {
      const m0 = a.m || {}, n = m0.n || m0.name || "";
      if (n && mvNames.has(n.toLowerCase())) return;
      const m = mvprFor({ t: m0.t || "", d: m0.d || "" }, when);
      if (!m || !m.on) return;
      areaList.push({ rings: a.rings, n, label: m.label, warn: !m.stop });
    }));
    areaList.forEach((a) => {
      const h = areaHit(a.rings);
      if (h && h.dirt) add({ type: "area", stop: !a.warn, label: `${a.label}${a.n ? `: ${a.n}` : ""}`, p: h.q.p, a: h.s.i, b: h.q.i });
    });
    // Wildfires.
    (d.fires.v || []).forEach((a) => {
      if (!a.rings || !a.rings.length) return;
      const h = areaHit(a.rings);
      if (h) {
        const { s, q, dirt } = h;
        add({ type: "fire", stop: !!FIRE_STOP[a.what] && dirt, label: `${a.label}${a.n ? `: ${a.n}` : ""}${!dirt && FIRE_STOP[a.what] ? " (the highway through it may stay open: check DriveBC)" : ""}`, at: a.at, p: q.p, a: s.i, b: q.i });
      }
    });
    // Road events within 60 m of the route (alex: "add all the road status ... to make the most accurate route"): a full
    // closure is gone around, snow or ice on the road too unless that's a long way round (a bike on snow is a crash),
    // the rest are warnings. A closure whose road isn't the route's road there (a crossing road) is only a warning.
    const live = await liveP;
    if (live.list.length) {
      const near = segGrid(S.slice(1).map((s, k) => ({ geom: [S[k].p, s.p], s, k: k + 1 })));
      const edgeAt = new Int32Array(r.line.length).fill(-1);
      (r.edges || []).forEach((e, k) => { for (let i = e.begin_shape_index; i <= e.end_shape_index && i < edgeAt.length; i++) edgeAt[i] = k; });
      const namesAt = (i, w = 1) => { const k = edgeAt[i], out = []; for (let j = Math.max(0, k - w); k >= 0 && j <= k + w && j < r.edges.length; j++) out.push(...(r.edges[j].names || [])); return out; };
      const seen = new Set();
      live.list.forEach((ev) => {
        let hit = null;
        for (const c of ev.pts) { const h = near(c, 60); if (h) { hit = h; break; } }
        if (!hit) return;
        const key = ev.src + ev.text.slice(0, 80);
        if (seen.has(key)) return;
        seen.add(key);
        let same = roadLike(ev.road, namesAt(hit.s.i));
        if (!same && ev.closed !== 1) return;
        // A closure given as one spot ("from Shell River to Highway 366") may be where the route only turns: it counts
        // when the route is on that road on both sides of the spot, else it's a warning.
        const end = ev.pts.length === 1 && same && ev.road && r.edges && ![-3, 3].every((o) => roadLike(ev.road, namesAt(S[Math.max(0, Math.min(S.length - 1, hit.k + o))].i, 0)));
        if (end) same = false;
        const last = ev.pts.length > 1 ? ev.pts.reduce((m, c) => { const h = near(c, 60); return h && h.s.i > m ? h.s.i : m; }, hit.s.i) : hit.s.i;
        const head = ev.cond ? `${ev.src}, road conditions` : ev.closed === 3 ? `${ev.src}, closed at set times` : ev.src;
        add({ type: ev.cond === 2 && same ? "cond" : "511", stop: same && (ev.closed === 1 || ev.cond === 2), label: `${head}: ${ev.road && !ev.text.toLowerCase().includes(ev.road.toLowerCase()) ? ev.road + ", " : ""}${ev.text.length > 200 ? ev.text.slice(0, 200).replace(/\s+\S*$/, "") + "…" : ev.text.replace(/[.\s]+$/, "")}${same ? "" : end ? " (your route only crosses or turns where it is: check)" : " (on a road beside yours: check it isn't your road)"}`,
          p: hit.s.p, a: Math.min(hit.s.i, last), b: Math.max(hit.s.i, last) });   // the route's own point: going around leaves out the route's road, not a side road the event's spot is nearer
      });
    }
    // Rider road reports within 60 m: dated and from riders. A washout, a locked gate or snow from the last 7 days counts
    // as a closure, gone around only while Today's road conditions is on (goAround, alex's pick 2026-12-07); the rest are
    // lines to check (Go around is the rider's choice).
    const rr = await rrP, R = RR();
    if (R) rr.list.forEach(({ r: x, hit }) => add({ type: "rider", stop: !!RIDER_STOP[x.kind] && Date.now() - Date.parse(x.created_at) < 7 * 864e5, label: R.label(x), p: hit.s.p, a: hit.s.i, b: hit.s.i }));
    // Its newest post, dated, as a line to check beside the road, never a closure the route goes around by itself. Its own
    // type ("site"): shown before the rider reports and never counted as one of them.
    (await notesP).forEach((x) => {
      const es = r.edges.filter((e) => (e.names || []).some((n) => x.re.test(n)));
      if (!es.length) return;
      const a = es[0].begin_shape_index, b = es[es.length - 1].end_shape_index;
      add({ type: "site", stop: false, label: x.label, p: r.line[Math.min(r.line.length - 1, Math.round((a + b) / 2))], a, b });
    });
    items.sort((x, y) => x.a - y.a);
    return { day: when.toDateString(), items, failed: [!d.roads.ok && "forest roads", !d.areas.ok && "parks and closures", !d.fires.ok && "wildfires", ...live.failed, ...rr.failed].filter(Boolean), fireGap: !!(d.fires.v && d.fires.v.gap), old511: live.old || 0, missed511: live.missed || [], at: Date.now(), riders: !!R && R.ready() && !rr.failed.length };
  }
  // ---------- city traffic ----------
  // No live traffic speeds are free and open in Canada (the 511 sites draw theirs as pictures, Google, HERE and TomTom
  // need a paid key), so this is the usual traffic at that hour: in the big cities only, on the busy roads (Valhalla's
  // density, 0 to 15), more at rush hour on a weekday, less at night than the router's average speeds. Each road gets
  // the hour you'll be on it, counted from when you leave.
  const METRO = [["Vancouver", 49.25, -122.98, 32, 1.25], ["Toronto", 43.72, -79.42, 48, 1.3], ["Montréal", 45.53, -73.65, 32, 1.25], ["Calgary", 51.04, -114.07, 22, 1.1],
    ["Edmonton", 53.54, -113.5, 22, 1.05], ["Ottawa", 45.38, -75.7, 22, 1.1], ["Québec", 46.8, -71.27, 18, 1], ["Winnipeg", 49.88, -97.14, 16, 1], ["Hamilton", 43.24, -79.86, 15, 1.05],
    ["Kitchener-Waterloo", 43.45, -80.49, 13, 1], ["Halifax", 44.67, -63.6, 15, 1], ["Victoria", 48.45, -123.4, 14, 1.05], ["London", 42.98, -81.25, 12, 1], ["Kelowna", 49.88, -119.47, 12, 1],
    ["Saskatoon", 52.13, -106.67, 11, 0.95], ["Regina", 50.45, -104.61, 10, 0.95], ["Gatineau", 45.48, -75.7, 12, 1], ["Oshawa", 43.9, -78.87, 12, 1], ["St. Catharines", 43.16, -79.24, 12, 0.95],
    ["Sherbrooke", 45.4, -71.9, 9, 0.9], ["Saint John", 45.27, -66.06, 8, 0.9], ["St. John's", 47.56, -52.73, 9, 0.9], ["Nanaimo", 49.17, -123.95, 9, 0.9], ["Abbotsford", 49.05, -122.3, 10, 0.95]];
  const metroAt = (p) => METRO.find((m) => kmBetween(p, [m[1], m[2]]) < m[3]);
  let planLeave = null;   // when you leave (ms), null = now
  const leaveAt = () => (planLeave && planLeave > Date.now() - 3600000 ? planLeave : Date.now());
  // A route planned in June for September read the closures of June (ADV bug hunt V6, 2026-12-25).
  const closeDay = () => new Date(window.tfRide && window.tfRide.riding && window.tfRide.riding() ? Date.now() : leaveAt());
  function rushOf(d) {
    const h = d.getHours() + d.getMinutes() / 60, wd = d.getDay() >= 1 && d.getDay() <= 5;
    if (!wd) return h >= 11 && h < 18 ? 1.2 : h >= 8 && h < 21 ? 1.05 : 0.9;
    return h >= 7 && h < 9.5 ? 1.65 : h >= 15 && h < 18.5 ? 1.75 : h >= 9.5 && h < 15 ? 1.15 : h >= 6 && h < 7 || h >= 18.5 && h < 20 ? 1.2 : h >= 20 && h < 22 ? 1 : 0.9;
  }
  function trafficOf(r, leave = leaveAt()) {
    if (!r.edges || !r.edges.length) return null;
    let raw = 0;
    r.edges.forEach((e) => { raw += (e.length || 0) / Math.max(5, e.speed || 50); });
    const scale = raw > 0 ? r.time / (raw * 3600) : 1;   // the router's own time, shared over its roads
    let clock = leave, delay = 0, km = 0, first = null;
    const byCity = new Map();
    for (const e of r.edges) {
      const t = ((e.length || 0) / Math.max(5, e.speed || 50)) * 3600 * scale, p = r.line[Math.min(r.line.length - 1, e.begin_shape_index || 0)], m = p && metroAt(p);
      let f = 1;
      if (m && e.use !== "ferry") {
        const w = Math.max(0, Math.min(1, ((e.density || 0) - 4) / 6)), k = /motorway|trunk/.test(e.road_class) ? 1 : /primary/.test(e.road_class) ? 0.9 : /secondary|tertiary/.test(e.road_class) ? 0.7 : 0.4;
        const rush = rushOf(new Date(clock));
        f = 1 + (rush - 1) * w * k * (rush > 1 ? m[4] : 1);
        if (w > 0) { km += e.length || 0; byCity.set(m[0], (byCity.get(m[0]) || 0) + t * (f - 1)); if (!first) first = { city: m[0], at: clock }; }
      }
      delay += t * (f - 1);
      clock += t * f * 1000;
    }
    if (!first) return { delay: 0, km: 0 };
    const city = [...byCity].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0][0];
    return { delay, km, city, at: first.at, cities: [...byCity.keys()] };
  }
  // The route's name on its card. In French a name the app made reads in French ("De Whistler à Pemberton", "Boucle à
  // partir de Squamish"); a name the rider typed or a file's name is shown as it is (ADV review pass 2, 2026-12-10).
  function routeTitle(r) {
    const o = r && r.nameOf, n = (r && r.name) || "Your route";
    if (!o || !(window.tfLang && window.tfLang.lang === "fr") || n === "My adventure route") return esc(n);
    return `<span translate="no">${esc(o.b ? `De ${o.a} à ${o.b}` : `${o.loop ? "Boucle à partir de" : "Autour de"} ${o.a}`)}</span>`;
  }
  function trafficHtml(r) {
    const t = r.edges && trafficOf(r);
    const d = new Date(leaveAt()), pad = (x) => String(x).padStart(2, "0");
    // Always a time in the box (now when none was picked): an empty box showed "mm/dd/yyyy, --:-- --" (ADV review pass 2, 2026-12-10).
    const val = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const when = `<div class="mt-leave"><label>Leaving <input type="datetime-local" data-leave value="${val}" aria-label="When you leave"></label>${planLeave ? `<button type="button" class="mt-link" data-leave-now>Now</button>` : `<span class="mt-note">now</span>`}</div>`;
    if (!t || !t.km) return when;
    const m = Math.round(t.delay / 60), hr = new Date(t.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const where = t.cities.length > 1 ? `${t.cities.slice(0, -1).join(", ")} and ${t.cities[t.cities.length - 1]}` : t.city;
    const say = m >= 3 ? `<b>City traffic: about +${m} min</b> through ${esc(where)} (there around ${hr}).` : m <= -3 ? `Little city traffic through ${esc(where)} at that hour (there around ${hr}): about ${-m} min faster than usual.` : `Normal city traffic through ${esc(where)} (there around ${hr}).`;
    return `${when}<div class="mt-warn ${m >= 10 ? "hard" : "ok"}">${say}${r.trafficWin ? ` Picked the way through ${esc(r.trafficWin.city)} that's ${r.trafficWin.min} min faster at that hour.` : ""} <span class="mt-note">Usual traffic for the day and hour: there's no free live traffic feed in Canada.</span></div>`;
  }
  const dot = (t) => (/[.…!?]$/.test(t) ? t : t + ".");
  // Each kind under its own head: snow or ice reports, "likely snowed in" estimates and fire areas all read "Closed on
  // this route" (ADV bug hunt R8, 2026-12-11).
  const stopHead = (x) => x.type === "narrow" ? "Likely too narrow for a sidecar" : x.type === "rider" ? "Reported on this route" : x.type === "cond" ? "Snow or ice reported on this route" : x.type === "season" ? "Likely snowed in (estimate)" : x.type === "fire" ? "Wildfire area on this route" : "Closed on this route";
  // A fire area kept from an earlier read, as its source didn't answer since (build-roads.mjs): "Checked" below isn't its time.
  const keptAt = (x) => x.at && window.tfAsOf ? ` <small>as of ${esc(window.tfAsOf(Date.parse(x.at)))}</small>` : "";
  function closuresHtml(r) {
    if (!r.avoided) return "";
    if (r.checking) return `<p class="mt-note">Checking closures, gates and forest road status along it…</p>`;
    const c = r.closures;
    if (!c) return `<div class="mt-warn hard">Couldn't check the closures on this route. Check the province's road reports before you go.</div>`;
    const show = (x) => `<button type="button" data-show="${x.a},${Math.max(x.a + 1, x.b)}">Show</button>`;
    // Rider road reports in their own list after the official warnings, so they never push one of those off the card.
    const stops = c.items.filter((x) => x.stop), warns = c.items.filter((x) => !x.stop && x.type !== "rider" && x.type !== "site"), riders = c.items.filter((x) => !x.stop && x.type === "rider");
    const sites = c.items.filter((x) => x.type === "site");
    let h = r.liveNote ? `<div class="mt-warn hard"><b>${r.file ? "Changed since you opened it" : "Changed since you planned it"}:</b> ${esc(r.liveNote)}</div>` : "";
    if (r.avoided.length) h += `<div class="mt-warn ok"><b>Went around:</b> ${r.avoided.map((x) => esc(x.label) + keptAt(x)).join("; ").replace(/([^.…])$/, "$1.")}</div>`;
    h += stops.map((x) => `<div class="mt-warn"><b>${stopHead(x)}:</b> ${esc(dot(x.label))}${keptAt(x)} ${r.file ? "" : x.atPoint ? "One of your points is right there: move it to go around." : !goAround(x) ? "Today's road conditions are off, so the route doesn't go around it." : r.longWay && LONG_OK.has(x.type) ? `Going around it adds ${r.longWay} km, so the route goes through: check it before you go.` : r.noWay ? "No way around it was found for this style." : ""} ${show(x)}</div>`).join("");
    const warnHtml = (x) => `<div class="mt-warn hard">${esc(dot(x.label))}${keptAt(x)} ${show(x)}${x.p && !x.atPoint && !r.file ? ` <button type="button" data-avoid="${x.p[0].toFixed(5)},${x.p[1].toFixed(5)}">Go around</button>` : ""}</div>`;
    h += warns.slice(0, 6).map(warnHtml).join("") + sites.map(warnHtml).join("") + riders.slice(0, 6).map(warnHtml).join("");
    if (riders.length > 6) h += `<p class="mt-note">${riders.length - 6} more rider road reports on this route: see the map.</p>`;
    // Something didn't load: never the all-clear line, but what wasn't checked (ADV bug hunt J2, 2026-12-17)
    if (c.failed.length) h += `<div class="mt-warn hard"><b>Not fully checked:</b> couldn't read ${esc(c.failed.join(", "))} for all of this route (weak or no signal, or a very long route). Closures there may be missing from this card.</div>`;
    if (c.fireGap) h += `<div class="mt-warn hard"><b>Not fully checked:</b> <span>one of the wildfire lists (BC, Alberta or national) couldn't be read this week. Fire closures may be missing from this card.</span></div>`;
    if (!c.failed.length && !c.fireGap && !stops.length && !warns.length && !riders.length && !sites.length) h += `<div class="mt-warn info">No ${r.avoided.length ? "other " : ""}closures, locked gates, washouts, bad forest roads or fire closures mapped on this route.</div>`;
    if (avoidMine.length) h += `<p class="mt-note">You chose to go around ${avoidMine.length} spot${avoidMine.length === 1 ? "" : "s"}. <button type="button" class="mt-link" data-r="unavoid">Stop going around them</button></p>`;
    h += `<p class="mt-note">${r.offline ? "Checked with what is saved on this phone (no signal)" : "Checked"}: forest road status and gates (BC and Alberta from the government and OpenStreetMap, the rest of Canada from OpenStreetMap), motor vehicle closures, reserves, wildfire closures and evacuations, and every province's 511 (highway closures, washouts, bridges out, incidents, roadwork, winter road conditions), checked again every 10 minutes while this route is open${c.at ? ` (last ${new Date(c.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })})` : ""}.${c.failed.length ? " It checks again with signal." : ""} Gates and washouts change faster than any map.</p>`;
    // The Northwest Territories' road list isn't one the job reads (ADV bug hunt V16): said, not covered by "every province's 511".
    h += old511Html(r.line && provsOf(r).includes("nt") ? { ...c, missed511: [...(c.missed511 || []), "Drive NWT"] } : c);
    if (c.riders) h += `<p class="mt-note">Rider road reports from the last 30 days are included: reported by riders, may be out of date.${useToday && !r.file ? " The route goes around washouts, locked gates and snow reported in the last 7 days." : ""}</p>`;
    if (!useToday && !r.file) h += `<p class="mt-note">Today's road conditions are off: the route goes around lasting closures only (forest road status, gates, barriers, bridges out, no-motor areas). Today's 511 events, fire closures, seasonal snow and rider reports are listed, not gone around.</p>`;
    return h;
  }
  function encode6(pts) {
    let out = "", la = 0, lo = 0;
    const enc = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
    for (const [a, b] of pts) { const A = Math.round(a * 1e6), B = Math.round(b * 1e6); out += enc(A - la) + enc(B - lo); la = A; lo = B; }
    return out;
  }
  // A name from the towns at both ends (OpenStreetMap's Nominatim, one ask each).
  // A regional district's electoral area is not a town: "Area A (Upper Bridge River Valley)" reads as the valley's name,
  // "Electoral Area C" and "... Regional District" as nothing (ADV review 2026-12-08: "Pemberton to Area A (Upper ...)").
  const placeWord = (s) => { s = String(s || "").trim(); const m = /^(?:Electoral )?Area [A-Z0-9]+\s*\((.+)\)$/i.exec(s); return m ? m[1] : /^(Electoral )?Area\b|Regional District|^Unorganized/i.test(s) ? "" : s; };
  async function nameRoute(r, my) {
    if (r.name) return;
    const town = (p) => getJ(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&lat=${p[0]}&lon=${p[1]}`, 8000).then((j) => { const d = j.address || {}; return [d.town, d.city, d.village, d.hamlet, d.county].map(placeWord).find(Boolean) || ""; }).catch(() => "");
    // An asked loop is named after the place typed ("4 hour loop from Squamish"), not the regional area there.
    const asked = askLoop && askLoop.name && !/^(Where you are|Your start)$/.test(askLoop.name) && kmBetween(askLoop.at, r.pts[0]) < 0.1 ? askLoop.name : "";
    // The place the rider typed or picked for an end comes before the map's own word for that spot (ADV review C18,
    // 2026-12-08: Squamish to Pemberton was named "Elaho/Garibaldi to Pemberton", the electoral area around Squamish).
    const given = (p) => { const k = wpKey(p), n = wpGiven.has(k) ? wpNames.get(k) || "" : ""; return /^(Where you are|Your start)$/.test(n) ? "" : n; };
    const a = asked || given(r.pts[0]) || await town(r.pts[0]), b = planLoop ? "" : given(r.pts[r.pts.length - 1]) || await town(r.pts[r.pts.length - 1]);
    if (my !== routeSeq || route !== r || r.name) return;
    r.name = a && b && a !== b ? `${a} to ${b}` : a ? `${planLoop ? "Loop from " : "Around "}${a}` : "My adventure route";
    r.nameOf = a && b && a !== b ? { a, b } : a ? { a, loop: !!planLoop } : null;   // the parts, for the name in French (routeTitle)
    renderRoute();
  }
  // What the route asks of the bike: km of dirt, the hard and too hard stretches, the gas on the way.
  function routeStats(r) {
    const cap = capOf(cur());
    const st = { km: r.km, dirt: 0, longest: 0, hard: [], byG: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } };
    if (!r.edges) return st;
    let run = 0, cur2 = null;
    for (const e of r.edges) {
      const g = gradeOfEdge(e), len = e.length || 0;
      st.byG[g] += len;
      if (e.unpaved || g >= 2) { st.dirt += len; run += len; st.longest = Math.max(st.longest, run); } else run = 0;
      const f = fitOf(g, cap);
      if (f !== "ok") {
        if (cur2 && cur2.f === f && e.begin_shape_index - cur2.b <= 3) { cur2.km += len; cur2.b = e.end_shape_index; cur2.g = Math.max(cur2.g, g); if (!cur2.name && e.names) cur2.name = e.names[0]; }
        else { cur2 = { f, g, km: len, a: e.begin_shape_index, b: e.end_shape_index, name: e.names ? e.names[0] : "" }; st.hard.push(cur2); }
      } else cur2 = null;
    }
    st.hard = st.hard.filter((h) => h.km >= 0.2).sort((a, b) => (a.f === b.f ? b.km - a.km : a.f === "no" ? -1 : 1));
    return st;
  }
  // Gas on the way: stations within 1.5 km of the line, in order, and the gaps between them (start and end count).
  // stops: one for each time the route passes a station (an out and back passes it twice: counted once, the way home read as
  // one long gap; ADV bug hunt V4, 2026-12-25). stations: each one once.
  function fuelPlan(r) {
    const list = listOf("fuel");
    if (!list.length) return null;
    const cum = [0];
    for (let i = 1; i < r.line.length; i++) cum.push(cum[i - 1] + kmBetween(r.line[i - 1], r.line[i]));
    const box = L.latLngBounds(r.line).pad(0.02), stops = [], stations = [];
    const step = Math.max(1, Math.floor(r.line.length / 3000));
    for (const p of list) {
      if (!box.contains([p[0], p[1]])) continue;
      // Measured to the line itself, not its points (a straight Prairie road can go kilometres between two), and one pass
      // for each stretch that comes within 1.5 km.
      const kx = Math.cos((p[0] * Math.PI) / 180) * 111.195, ky = 111.195;
      let best = Infinity, km = 0, n = 0, last = 0;
      const pass = () => { if (best < Infinity) { stops.push({ p, km, off: best }); n++; best = Infinity; } };
      for (let i = step; ; i += step) {
        const z = Math.min(i, r.line.length - 1), a = r.line[i - step], b = r.line[z];
        const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
        const k = cum[i - step] + t * (cum[z] - cum[i - step]);
        if (d > 1.5 || k - last > 3) pass();   // (over 3 km on from the last near spot: a long straight stretch ridden both ways)
        if (d <= 1.5) { last = k; if (d < best) { best = d; km = k; } }
        if (z === r.line.length - 1) break;
      }
      pass();
      if (n) stations.push(p);
    }
    stops.sort((a, b) => a.km - b.km);
    const total = cum[cum.length - 1], marks = [{ km: 0, name: "the start" }, ...stops.map((s) => ({ km: s.km, name: s.p[2] || "a gas station" })), { km: total, name: "the end" }];
    const gaps = [];
    for (let i = 1; i < marks.length; i++) gaps.push({ from: marks[i - 1], to: marks[i], km: marks[i].km - marks[i - 1].km });
    return { stops, stations, gaps, longest: gaps.reduce((m, g) => Math.max(m, g.km), 0), total };
  }
  function keepIdx(line, pts) {
    // The first point is where the line starts and the last where it ends (a loop's start and end are the same place).
    const n = (pts || []).length, out = [];
    let from = 0;
    for (let k = 0; k < n; k++) {
      const p = pts[k];
      if (k === 0 || k === n - 1) { out.push(k ? line.length - 1 : 0); continue; }
      const c = Math.cos((p[0] * Math.PI) / 180);
      let bi = from, bd = Infinity;
      for (let i = from; i < line.length - 1; i++) { const q = line[i], d = (q[0] - p[0]) ** 2 + ((q[1] - p[1]) * c) ** 2; if (d < bd) { bd = d; bi = i; } }
      out.push(bi); from = bi;
    }
    return out;
  }
  function drawRoute() {
    routeLayer.clearLayers();
    map.getContainer().classList.toggle("mt-has-route", !!(isMoto() && route && route.line && route.line.length > 1));
    if (!isMoto() || !route) { sync3d(); return; }
    const cap = capOf(cur());
    // No doubling back (noback.js, alex 2026-11-05 "everywhere"): what still turns round on itself goes to the error list.
    // The points put in are kept by where the line passes nearest each one, in order: a gas station or campsite off the
    // road is often more than 50 m from it, and a loop then read as one long stretch back on itself (alex 2026-11-30).
    if (window.tfNoBack && !route.file) window.tfNoBack.check("Moto route", route.line, { keep: keepIdx(route.line, route.pts) });
    // Easy to see on any map (alex 2026-11-30, "hard to see the route": a green route among green roads and campsite pins):
    // a dark edge, a white band, then the colours for your bike, a bit wider, and the stops dimmed while a route shows.
    routeLayer.addLayer(L.polyline(route.line, { renderer: lineRenderer, color: "#14213d", weight: 14, opacity: 0.55, interactive: false }));
    routeLayer.addLayer(L.polyline(route.line, { renderer: lineRenderer, color: "#fff", weight: 10, opacity: 1, interactive: false }));
    if (route.edges) {
      for (const e of route.edges) {
        const g = gradeOfEdge(e), seg = route.line.slice(e.begin_shape_index, e.end_shape_index + 1);
        if (seg.length < 2) continue;
        routeLayer.addLayer(L.polyline(seg, { renderer: lineRenderer, color: g === 1 ? "#495057" : FIT[fitOf(g, cap)][1], weight: 6.5, opacity: 1, interactive: false }));
      }
    } else routeLayer.addLayer(L.polyline(route.line, { renderer: lineRenderer, color: ACC, weight: 6.5, opacity: 1, interactive: false }));
    const fp = fuelPlan(route);
    if (fp) fp.stations.forEach((p) => routeLayer.addLayer(L.circleMarker([p[0], p[1]], { renderer: lineRenderer, radius: 7, color: "#fff", weight: 2.5, fillColor: PT.fuel.c, fillOpacity: 1, interactive: false })));
    sync3d();
  }
  // Type where you start or want to go (alex 2026-10-26: "add it in plan a route too so we can type where we want to
  // go"): a town, mountain or region from place-search.js becomes the next route point. One box kept for the visit, so
  // the card redrawing (a point's name arriving, the route coming back) doesn't wipe what's being typed: while the box
  // has the keyboard, the card waits.
  let planBox = null, renderLater = false;
  function planPlaceBox() {
    if (!window.tfPlaceSearch) return null;
    if (!planBox) {
      planBox = window.tfPlaceSearch.box({ button: "Add", label: "Type a place to add to the route", onPick: addPlace });
      planBox.classList.add("mt-place");
      // One box: a ride typed here ("to Lillooet via the Hurley, mostly dirt") goes to Ask, a place is added as a point.
      planBox.addEventListener("submit", (e) => { const q = planBox.tfInput.value.trim(); if (!q || !rideLike(q)) return; e.preventDefault(); e.stopImmediatePropagation(); planBox.tfInput.value = ""; planBox.tfInput.blur(); planBox.querySelector(".ps-msg").textContent = ""; planBox.querySelector(".ps-hits").innerHTML = ""; askRide(q); }, true);
      planBox.tfInput.addEventListener("input", () => { const b = planBox.querySelector(".ps-go"); if (b) b.textContent = rideLike(planBox.tfInput.value) ? "Plan it" : "Add"; });
      planBox.addEventListener("focusout", () => setTimeout(() => { if (renderLater && !planBox.contains(document.activeElement)) { renderLater = false; renderRoute(); } }, 300));
    }
    planBox.tfInput.placeholder = planPts.length >= 2 ? "Type where you want to go" : "Type a place or a ride";
    return planBox;
  }
  function addPlace(p) {
    const pt = [+p.lat.toFixed(5), +p.lon.toFixed(5)];
    wpNames.set(wpKey(pt), p.name); wpGiven.add(wpKey(pt));
    planPts.push(pt);
    if (!planning) setPlanning(true);
    planChanged();
    if (planPts.length === 1) window.tfPlaceSearch.go(p, { maxZoom: 12, sheet: false, pin: false });
    else map.fitBounds(L.latLngBounds(planPts).pad(0.15));
    renderRoute();
  }
  function renderRoute(loading) {
    const el = $("mtRoute"); el.dataset.k = "route";
    loading = loading || (building && !route);   // a route being planned and checked: its steps show until it's drawn
    if (planBox && planBox.contains(document.activeElement)) { renderLater = true; return; }
    if (!planning && !route && !routeErr && !loading) { el.hidden = true; return; }
    el.hidden = false;
    const r = route, b = cur();
    const styles = r && r.file ? "" : `<div class="mt-seg" role="group" aria-label="Route style">${Object.entries(STYLES).map(([k, s]) => `<button type="button" data-style="${k}" class="${k === planStyle ? "on" : ""}">${esc(s.label)}<small>${esc(s.sub)}</small></button>`).join("")}</div>`;
    const tools = r && r.file ? `<div class="mt-row"><button type="button" class="mt-pill" data-r="clear">${svg(IC.x, 16)}Clear</button></div>` : `<div class="mt-row"><button type="button" class="mt-pill${planLoop ? " on" : ""}" data-r="loop">${svg(IC.loop, 16)}Back to start</button>${!planning ? `<button type="button" class="mt-pill" data-r="edit">${svg(IC.plan, 16)}Change it</button>` : ""}<button type="button" class="mt-pill" data-r="me">${svg(IC.me, 16)}From where I am</button><button type="button" class="mt-pill" data-r="clear">${svg(IC.x, 16)}Clear</button><button type="button" class="mt-pill${useToday ? " on" : ""}" data-r="now" aria-pressed="${useToday}">${svg(IC.road, 16)}Today's road conditions</button></div>`;
    let body = "";
    if (loading && !r) body = `<p class="mt-note">${esc(offProg || "Finding the roads and checking closures…")}</p>`;
    else if (routeErr) body = `<div class="mt-warn">${esc(routeErr)}</div>`;
    else if (!r) body = `<p class="mt-note">${planPts.length ? planPts.length === 1 ? "Tap where you want to go, or type it or the ride you want." : "Tap where you want to go, or type it above." : "Type the ride you want above, like “Squamish to Pemberton, mostly dirt” or “200 km dirt loop from Kamloops”. Or tap the map where you start, or use From where I am."} Points can be dragged; tap one to remove it.</p>`;
    else {
      const st = routeStats(r), fp = fuelPlan(r), cap = capOf(b), tr = r.edges && trafficOf(r), dirtPct = r.edges ? Math.round((100 * st.dirt) / Math.max(0.1, r.km)) : null;
      const bar = r.edges ? `<div class="mt-bar" aria-label="Surfaces along the route">${[1, 2, 3, 4, 5].map((g) => st.byG[g] > 0 ? `<i style="width:${(100 * st.byG[g]) / r.km}%;background:${g === 1 ? "#495057" : FIT[fitOf(g, cap)][1]}" title="Grade ${g}: ${fmtKm(st.byG[g])}"></i>` : "").join("")}</div>
        <p class="mt-note">${[1, 2, 3, 4, 5].filter((g) => st.byG[g] >= 0.1).map((g) => `${esc(GRADES[g][0])} ${fmtKm(st.byG[g])}`).join(" · ")}</p>` : r.noSurf ? `<p class="mt-note">${r.noSurf === "off" ? "Surfaces not read: no signal, or the map server didn't answer." : "Surfaces not read: part of this line isn't on a road mapped in OpenStreetMap."}</p>` : `<p class="mt-note">Reading the surfaces…</p>`;
      const hard = st.hard.length ? st.hard.slice(0, 4).map((h) => `<div class="mt-warn ${h.f === "no" ? "" : "hard"}"><b>${esc(FIT[h.f][0])}:</b> ${fmtKm(h.km)} of ${esc(GRADES[h.g][0].toLowerCase())}${h.name ? ` on ${esc(h.name)}` : ""}. <button type="button" data-show="${h.a},${h.b}">Show</button></div>`).join("")
        : r.edges ? `<div class="mt-warn info">Every road on it is within ${whose(b)} grade, from the map's surface data.</div>` : "";
      // Most dirt picked, little dirt found (Squamish to Whistler: the highway is the only road between them).
      const fewDirt = !r.file && planStyle === "dirt" && dirtPct != null && dirtPct < 15 && r.km > 15 ? `<div class="mt-warn info">Little dirt on this route: the route planner found few dirt roads for your bike between these points. Add a point on a dirt road to go that way.</div>` : "";
      let fuel = "";
      if (!fp) fuel = `<p class="mt-note">Gas stations are still loading.</p>`;
      else {
        const over = fp.gaps.filter((g) => g.km > usable(b));
        fuel = over.length ? over.map((g) => `<div class="mt-warn"><b>${svg(IC.fuel, 14)} ${fmtKm(g.km)} with no mapped gas</b> from ${esc(g.from.name)} to ${esc(g.to.name)}: more than ${yourEst()} ${usable(b)} km range.</div>`).join("")
          : `<div class="mt-warn info">${svg(IC.fuel, 14)} Mapped gas stations are at most ${fmtKm(fp.longest)} apart (${bike() ? "your estimated range" : "estimated range of " + whose(b).replace(/'s$/, "")}: ${usable(b)} km with 20% left). ${fp.stations.length} station${fp.stations.length === 1 ? "" : "s"} on the way.</div>`;
      }
      const end = r.line[r.line.length - 1], camps = nearest(campsAll(), end[0], end[1], 3, 25);
      body = `<p><b>${routeTitle(r)}</b></p>
        <div class="mt-stats"><div><b>${fmtKm(r.km)}</b><span>distance</span></div><div><b>${fmtH(r.time + (tr ? tr.delay : 0))}</b><span>riding, estimate</span></div><div><b>${dirtPct == null ? (r.noSurf ? "–" : "…") : dirtPct + "%"}</b><span>dirt</span></div><div><b>${r.edges ? fmtKm(st.longest) : r.noSurf ? "–" : "…"}</b><span>longest dirt</span></div></div>
        <div class="mt-row"><button type="button" class="mt-pill go" data-r="ride">${svg(IC.ride, 16)}Ride it</button><button type="button" class="mt-pill" data-r="save">${svg(IC.save, 16)}Save</button><button type="button" class="mt-pill" data-r="gpx">${svg(IC.dl, 16)}GPX</button><button type="button" class="mt-pill" data-r="offline">${svg(IC.dl, 16)}Save offline</button><button type="button" class="mt-pill" data-r="fly">${svg(IC.fly, 16)}Fly it in 3D</button></div>
        ${r.file ? `<div class="mt-warn info">From your GPX file: its line is kept as it is, and read like a planned route for your bike.</div>` : ""}
        ${r.offline ? `<div class="mt-warn info">${svg(IC.cell, 14)} Planned with no signal, from the roads in your saved offline maps. Closures and road reports from today weren't checked: plan again when you have signal.</div>` : ""}
        ${askedHtml(r)}${bar}${fewDirt}${hard}${trafficHtml(r)}${closuresHtml(r)}${fuel}${highHtml(r)}${ferryHtml(r)}${roadsHtml(r)}${cellHtml(r)}
        ${camps.length ? `<details class="mt-fold"><summary>${svg(IC.camp, 14)} Camping near the end (${camps.length})</summary><ul class="mt-list">${camps.map(([d, p]) => [d, p, p.rec ? "rec" : "camp"]).map(([d, p, k]) => `<li style="--c:${PT[k].c}"><b>${esc(p[2] || PT[k].name)}</b><small>${esc(kindLine(k, p))} · ${fmtKm(d)} from the end</small></li>`).join("")}</ul></details>` : ""}
        ${r.wpts && r.wpts.length ? `<details class="mt-fold"><summary>${svg(IC.pin, 14)} Points in the file (${r.wpts.length})</summary><ul class="mt-list">${r.wpts.map((w) => `<li style="--c:${ACC}"><button type="button" class="mt-go" data-ll="${w.ll[0]},${w.ll[1]}"><b>${esc(w.name || "Point")}</b></button></li>`).join("")}</ul></details>` : ""}
        ${r.parts.length ? `<details class="mt-fold"><summary>Turns (${r.parts.length})</summary><ol class="mt-note" style="margin:0;padding-left:18px">${r.parts.map((x) => `<li>${esc(x.text)}${x.km >= 0.1 ? ` <i>${fmtKm(x.km)}</i>` : ""}</li>`).join("")}</ol></details>` : ""}`;
    }
    el.innerHTML = `<header>${svg(IC.plan)}<h3>Plan a route</h3>${window.tfTutorials && window.tfTutorials.has ? window.tfTutorials.button("moto-plan-route", "Watch how it works", { small: true }) : ""}<button type="button" class="mt-x" aria-label="Close">${svg(IC.x, 16)}</button></header><div class="mt-placeslot"></div>${styles}${tools}${wpListHtml()}${body}
      <p class="mt-note">For ${whose(b).replace(/'s$/, "")} (rides grade ${capOf(b)} well)${bike() ? "" : ": no bike is set up yet, so these numbers are for a typical one"}. ${r && r.file ? "Line from your file; surfaces matched to OpenStreetMap roads by Valhalla." : "Routes by Valhalla on OpenStreetMap roads."}</p>${window.tfRiskLine ? window.tfRiskLine() : ""}`;
    const slot = el.querySelector(".mt-placeslot"), pb = r && r.file ? null : planPlaceBox();   // a file's line takes no new points
    if (pb) slot.replaceWith(pb); else slot.remove();
    // On a computer, while the box on the map is there, it's the one box (a phone's sheet can cover the map: both stay).
    if (pb) pb.hidden = planning && !askBar.hidden && !phone();
    // X closes the route for good: its points go too, or the same route came back each time Moto opened (alex's
    // iPhone 2026-12-07: "Everytime I open moto that route shows up even when I click x"). Saved routes stay saved.
    el.querySelector(".mt-x").onclick = () => { setPlanning(false); dropPlan(); drawRange(); pane.querySelector('[data-act="plan"]').classList.remove("on"); };
    el.querySelectorAll("[data-style]").forEach((x) => (x.onclick = () => { planStyle = x.dataset.style; store.set("motoStyle", planStyle); renderRoute(); buildRoute(); }));
    el.querySelectorAll("[data-show]").forEach((x) => (x.onclick = () => { const [a, z] = x.dataset.show.split(",").map(Number); const seg = route.line.slice(a, z + 1); if (seg.length) { if (phone() && window.tfSnapTo) window.tfSnapTo("peek"); const bb = L.latLngBounds(seg).pad(0.6); map.fitBounds(bb, { maxZoom: 15 }); if (in3d()) gl3.fitBounds([[bb.getWest(), bb.getSouth()], [bb.getEast(), bb.getNorth()]], { maxZoom: 15, padding: 40 }); } }));
    el.querySelectorAll("[data-r]").forEach((x) => (x.onclick = () => routeAct(x.dataset.r, x)));
    // The box holds the time the card was drawn: brought up to now when it opens (no time picked yet).
    el.querySelectorAll("[data-leave]").forEach((x) => (x.onfocus = () => { if (!planLeave) { const d = new Date(), p = (v) => String(v).padStart(2, "0"); x.value = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; } }));
    el.querySelectorAll("[data-leave]").forEach((x) => (x.onchange = () => { const t = x.value ? new Date(x.value).getTime() : NaN; planLeave = isFinite(t) ? t : null; leaveChanged(); }));
    el.querySelectorAll("[data-leave-now]").forEach((x) => (x.onclick = () => { planLeave = null; leaveChanged(); }));
    el.querySelectorAll("[data-avoid]").forEach((x) => (x.onclick = () => { const [la, lo] = x.dataset.avoid.split(",").map(Number); avoidMine.push([la, lo]); store.set("motoAvoid", avoidMine); buildRoute(); }));
    el.querySelectorAll("[data-wp]").forEach((x) => (x.onclick = () => {
      const [act, k] = x.dataset.wp.split(":"), i = +k;
      if (act === "up" && i > 0) [planPts[i - 1], planPts[i]] = [planPts[i], planPts[i - 1]];
      else if (act === "down" && i < planPts.length - 1) [planPts[i + 1], planPts[i]] = [planPts[i], planPts[i + 1]];
      else if (act === "del") planPts.splice(i, 1);
      else if (act === "go") { if (phone() && window.tfSnapTo) window.tfSnapTo("peek"); goTo(planPts[i]); return; }
      planChanged(); renderRoute();
    }));
    el.querySelectorAll("[data-ll]").forEach((x) => (x.onclick = () => { const [la, lo] = x.dataset.ll.split(",").map(Number); if (phone() && window.tfSnapTo) window.tfSnapTo("peek"); map.setView([la, lo], Math.max(map.getZoom(), 12)); }));
    if (r) cardDrawn("route", el, r);
  }
  // Another day to leave: planned again, or for a file's line (never planned again) its closures read again for that day.
  function leaveChanged() {
    renderRoute();
    const r = route;
    if (!r || !r.file) { buildRoute(); return; }
    clearTimeout(leaveChanged.t);
    if (r.checking) { leaveChanged.t = setTimeout(leaveChanged, 400); return; }   // after the check under way, for the day picked last
    r.checking = true; renderRoute();
    closuresOf(r, []).then((c) => { r.closures = c; }, () => {}).then(() => { r.checking = false; if (route === r) { renderRoute(); scCheck(); } });
  }
  // A new plan or an opened route starts fresh: any search or plan still on its way can't land over it.
  function stopPlans() {
    askSeq++; routeSeq++; clearTimeout(planChanged.t);
    askLoop = null; dayStops = null; building = false; offProg = ""; routeErr = "";
  }
  // The route being planned, gone: its points (kept on this device so a plan survives a reload), the line, and any
  // route still being looked up (routeSeq: an answer coming back late can't draw it again).
  function dropPlan() {
    stopPlans();
    planPts = []; avoidMine = []; route = null;
    store.set("motoPlan", planPts); store.set("motoAvoid", avoidMine);
    drawWaypoints(); drawRoute(); renderRoute();
  }
  // A card drawn again (a planned route, an ADV route, a campsite): the Moto trip (moto-trip.js) adds its buttons to it.
  const cardDrawn = (kind, el, item) => window.dispatchEvent(new CustomEvent("tf:moto-card", { detail: { kind, el, item } }));
  function routeAct(a, btn) {
    if (a === "now") { useToday = !useToday; store.set("motoNow", useToday); buildRoute(); renderRoute(); }
    else if (a === "loop") { planLoop = !planLoop; store.set("motoLoop", planLoop); drawWaypoints(); buildRoute(); renderRoute(); }
    else if (a === "edit") setPlanning(true);
    else if (a === "reloop" && askLoop) { btn.disabled = true; planAsk({ pts: [{ ll: askLoop.at, name: askLoop.name }], loop: true, km: askLoop.km, h: askLoop.h, turn: askLoop.turn + 1 }); }
    else if (a === "unavoid") { avoidMine = []; store.set("motoAvoid", avoidMine); buildRoute(); }
    else if (a === "clear") { dropPlan(); drawRange(); if (!planning) setPlanning(true); else { tip(); renderRoute(); } }
    else if (a === "me") {
      if (!you) { hint("Turn on your location (◎ on the map) first."); return; }
      planPts.unshift([+you.lat.toFixed(5), +you.lon.toFixed(5)]);
      if (!planning) setPlanning(true);
      planChanged();
    } else if (a === "ride") rideRoute();
    else if (a === "fly") flyRoute();
    else if (a === "save") saveRoute();
    else if (a === "gpx") gpx(btn);
    else if (a === "offline") {
      if (!window.tfOffline || !window.tfOffline.saveCorridor) { hint("Offline maps aren't available in this browser."); return; }
      if (!window.tfOffline.saveCorridor(route.line, route.name || "My adventure route")) hint("This route is too long to save in one go: save it in two halves (plan each half).");
    }
  }
  function rideRoute() {
    if (!route || !window.tfRide) return;
    setPlanning(false);
    // Planned for another day and ridden today: today's closures, read now (code review 2026-12-25).
    const r = route, had = r.closures;
    if (had && had.day !== new Date().toDateString()) closuresOf(r, r.file ? [] : r.pts, new Date()).then((c) => {
      if (route !== r) return;
      const now = c.items.filter((x) => x.stop && !had.items.some((y) => y.stop && y.label === x.label)).map((x) => x.label);
      r.closures = c;
      if (now.length) { r.liveNote = `${now.join("; ")}.`; hint(`Closed on this route today: ${now.join("; ")}`); }
      renderRoute();
    }).catch(() => {});
    rideAt = { line: null, pos: 0 };   // a second ride of the same route starts at its start
    window.tfRide.follow([route.line], route.name || "your route", route.parts.map((x) => ({ ...x })), route.file ? {} : { reroute: rerouteFrom });   // a GPX file's line is never planned again, not even off it
  }
  // Off the route while riding it (navigate.js asks): from where you are to the planned points still ahead, with the
  // server or, with no signal, the saved offline maps (alex 2026-10-27: re-route with no signal).
  async function rerouteFrom(p, pos) {
    const r = route;
    if (!r || !r.line || r.line.length < 2) return null;
    const cum = [0];
    for (let i = 1; i < r.line.length; i++) cum.push(cum[i - 1] + map.distance(r.line[i - 1], r.line[i]));
    // The planned points still ahead, found on the line itself: middle points are sent as "via", which gives one leg
    // only, so legAt never held them and a missed turn went straight to the end (ADV bug hunt R1, 2026-12-11).
    const ends = (r.pts && r.pts.length > 1 ? keepIdx(r.line, r.pts).slice(1) : [r.line.length - 1]).filter((i, k, a) => cum[Math.min(i, cum.length - 1)] > pos + 50 && a.indexOf(i) === k);
    if (!ends.length) return null;
    const locs = [[+p[0].toFixed(5), +p[1].toFixed(5)], ...ends.map((i) => r.line[Math.min(i, r.line.length - 1)])];
    const nr = await routeAny(locs, r.excl || [], null).catch(() => null);
    if (!nr || route !== r) return null;
    nr.name = r.name; nr.nameOf = r.nameOf; nr.checking = !nr.offline && navigator.onLine;
    // what the plan went around still holds (the same points are left out): its list stays on the card (G hunt J12)
    if (r.avoided && r.avoided.length && !(nr.avoided && nr.avoided.length)) nr.avoided = r.avoided.slice();
    route = nr;
    drawRoute(); renderRoute();
    // The new way is checked for closures too, as a planned route is (it said "Couldn't check the closures": R1).
    // The surfaces come back on a line of their own (edgesOf always builds a new one): it takes that line, as
    // buildRoute does, instead of stopping there, which left "Checking closures…" up for the rest of the ride and the
    // new way never checked (ADV bug hunt J1, 2026-12-17).
    const check = async () => {
      if (route !== nr) return;
      const c = await closuresOf(nr, locs).catch(() => null);
      nr.checking = false;
      if (route !== nr) return;
      if (c) nr.closures = c;
      renderRoute(); scCheck();
    };
    if (!nr.offline) edgesOf(nr.line, nr.legAt, locs).then((ed) => {
      if (route !== nr) return;
      // The ride follows the line it was given: it never moves under the rider (scCheck's rule). Surfaces read on another
      // line are left out; the closures are checked on this one (review of the ADV bug hunt, 2026-12-17).
      if (ed.line === nr.line) { nr.edges = ed.edges; renderRoute(); }
      return check();
    }, check);
    else check();
    return { lines: [nr.line], name: nr.name || "your route", parts: nr.parts.map((x) => ({ ...x })) };
  }

  // A small box of the app's own for a yes/no or a name, in place of the browser's (review C7, 2026-12-08).
  // Resolves to the typed text (or true) on the main button, null on Cancel, Escape or a tap outside.
  function box(o) {
    return new Promise((done) => {
      const d = document.createElement("dialog"); d.className = "mt-dlg mt-box";
      d.innerHTML = `<form method="dialog"><h2>${esc(o.title)}</h2>${o.input != null ? `<label>${esc(o.label || "Name")}<input type="text" maxlength="60" autocomplete="off" enterkeyhint="done"></label>` : ""}
        <div class="mt-btns"><button type="button" data-no>Cancel</button><button type="submit" class="go${o.del ? " mt-delgo" : ""}">${esc(o.yes)}</button></div></form>`;
      const inp = d.querySelector("input"); if (inp) inp.value = o.input;
      let out = null;
      d.querySelector("form").addEventListener("submit", () => { out = inp ? inp.value : true; });
      d.querySelector("[data-no]").onclick = () => d.close();
      let downOut = false;   // a tap that starts and ends outside the box closes it (not a drag out of the name field)
      d.addEventListener("pointerdown", (e) => { downOut = e.target === d; });
      d.addEventListener("click", (e) => { if (e.target === d && downOut) d.close(); });
      d.addEventListener("close", () => { d.remove(); done(out); });
      document.body.appendChild(d); d.showModal(); if (inp) inp.select();
    });
  }

  // ---------- saved routes ----------
  let saved = store.get("motoRoutes", []);
  async function saveRoute() {
    if (!route) return;
    const name = await box({ title: "Name this route", label: "Route name", input: route.name || "My adventure route", yes: "Save" });
    if (name == null || !route) return;
    const entry = { id: Date.now().toString(36), name: name.trim() || route.name || "My adventure route", pts: planPts.slice(), loop: !route.file && planLoop, style: planStyle, km: Math.round(route.km), at: Date.now(),
      line: encode6(route.line), parts: route.parts.map((x) => [x.name, x.say, x.text, x.a, x.b, +(x.km || 0).toFixed(2)]), time: route.time,
      ...(route.file ? { file: 1, ends: route.pts.slice(0, 2), wpts: (route.wpts || []).slice(0, 60) } : {}) };
    const replaced = saved.filter((x) => x.name === entry.name).map((x) => x.id);   // same name: the new one takes its place
    const next = [entry, ...saved.filter((x) => x.name !== entry.name)].slice(0, 40);
    store.set("motoRoutes", next);
    // Storage full: nothing changes (no route dropped here or on other devices) and it says so; "Saved" was said anyway (R16).
    if ((store.get("motoRoutes", [])[0] || {}).id !== entry.id) { hint("Couldn't save: this phone's storage for the app is full. Remove a saved route or offline map, then try again."); return; }
    saved = next;
    if (replaced.length && window.tfAccount && window.tfAccount.gone) window.tfAccount.gone("motoRoutes", replaced);
    if (entry.name !== route.name) route.nameOf = null;   // a typed name shows as typed, in French too (R11)
    route.name = entry.name;
    hint(`Saved "${entry.name}". Find it under Saved routes.`); window.tfHappy && window.tfHappy("moto route");
    renderRoute();
  }
  function openSaved() {
    const el = $("mtRoute");
    el.hidden = false; el.dataset.k = "saved";
    el.innerHTML = `<header>${svg(IC.save)}<h3>Saved routes</h3><button type="button" class="mt-x" data-back-close aria-label="Close">${svg(IC.x, 16)}</button></header>
      <div class="mt-row"><label class="mt-pill mt-file">${svg(IC.file, 16)}Open a GPX or KML file<input type="file" accept=".gpx,.kml,.kmz,.geojson,.json,application/gpx+xml" hidden></label></div>
      ${saved.length ? `<ul class="mt-list">${saved.map((r) => `<li style="--c:${ACC}"><button type="button" class="mt-go" data-open="${esc(r.id)}"><b>${esc(r.name)}</b><small>${r.file ? "GPX file" : STYLES[r.style] ? esc(STYLES[r.style].label) : ""}${r.loop ? " · loop" : ""} · saved ${new Date(r.at).toLocaleDateString()}</small><em>${r.km.toLocaleString()} km</em></button></li>`).join("")}</ul>
        <p class="mt-note">Saved routes keep their line and turns, so you can ride one with no signal (save its map offline too).</p>` : `<p class="mt-note">No saved routes yet: plan one and tap Save.</p>`}`;
    el.querySelector(".mt-x").onclick = () => { el.hidden = true; renderRoute(); };
    el.querySelectorAll("[data-open]").forEach((x) => (x.onclick = () => openRoute(saved.find((r) => r.id === x.dataset.open))));
    const fi = el.querySelector(".mt-file input");
    fi.onchange = () => { const f = fi.files && fi.files[0]; fi.value = ""; openGpxFile(f); };
    showCard(el);
  }
  // Routes and bikes from the rider's other devices (account.js merges both lists).
  window.addEventListener("tf:settings-synced", (e) => {
    if (e.detail.includes("motoRoutes")) {
      saved = store.get("motoRoutes", []);
      const el = $("mtRoute");
      if (el && !el.hidden && el.dataset.k === "saved") openSaved();   // not the heading's words: they are French in French (R16)
    }
    if (e.detail.includes("motoBikes") || e.detail.includes("motoBike")) {
      bikes = store.get("motoBikes", []); bikeId = store.get("motoBike", bikes[0] && bikes[0].id);
      bikeChanged();
    }
  });
  function openRoute(r) {
    if (!r) return;
    // The same fresh start as a GPX file: an earlier plan's error, go-arounds, typed loop or Day ride stops no longer show
    // over the saved route, and a plan still on its way can't replace it (ADV bug hunt R6, 2026-12-11).
    stopPlans();
    avoidMine = []; store.set("motoAvoid", avoidMine);
    if (planning) setPlanning(false);
    planPts = r.pts.slice(); planLoop = !!r.loop; planStyle = r.style || "dirt";
    store.set("motoPlan", planPts); store.set("motoLoop", planLoop); store.set("motoStyle", planStyle);
    const line = decode6(r.line);
    route = { pts: r.file ? (r.ends || []) : planLoop ? [...planPts, planPts[0]] : planPts, line, km: r.km, time: r.time || 0, style: planStyle, edges: null, name: r.name, closures: null, avoided: [], sc: !!cur().sc, checking: navigator.onLine, file: !!r.file, wpts: r.wpts || [],
      parts: r.parts.map(([name, say, text, a, b, km]) => ({ name, say, text, a, b, km, kind: "moto", color: ACC, pts: line.slice(a, Math.max(a + 2, b + 1)) })).filter((x) => x.pts.length > 1) };
    drawWaypoints(); drawRoute(); renderRoute(); drawRange();
    map.fitBounds(L.latLngBounds(line).pad(0.1));
    if (in3d()) { const bb = L.latLngBounds(line); gl3.fitBounds([[bb.getWest(), bb.getSouth()], [bb.getEast(), bb.getNorth()]], { padding: 40 }); }   // as a file's line
    if (!navigator.onLine) { route.noSurf = "off"; renderRoute(); }   // no "Reading the surfaces…" for good (R7)
    if (navigator.onLine) {   // the surfaces again (they aren't saved): km of dirt and the hard bits for the bike you have now
      const my = ++routeSeq, rr = route;
      edgesOf(line, undefined, rr.file ? [] : rr.pts).then(async (at) => {
          // Another plan took over: this check ends here, never left "checking" (a sidecar switch would wait on it for good).
          if (my !== routeSeq || route !== rr) { rr.checking = false; return; }
          if (at.line !== rr.line) { reindexParts(rr.parts, at.line); rr.line = at.line; }
          if (rr.file) fileEdges(rr, at); else rr.edges = at.edges;
          drawRoute(); renderRoute();
          rr.closures = await closuresOf(rr, rr.file ? [] : rr.pts).catch(() => null);   // closures change: check them again for today
          rr.checking = false;
          if (my === routeSeq && route === rr) { renderRoute(); scCheck(); }
        }).catch(() => { rr.checking = false; if (!rr.edges) rr.noSurf = "off"; if (route === rr) { renderRoute(); scCheck(); } });
    }
  }
  // GPX: the route as a track and the gas stops as waypoints. Phones share the file (downloads don't work in the app).
  async function gpx(btn) {
    if (!route) return;
    const fp = fuelPlan(route), x = (s) => esc(s).replace(/&#39;/g, "&apos;");
    const name = route.name || "My adventure route";
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Trail Finder" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${x(name)}</name></metadata>
${(fp ? fp.stations : []).map((p) => `<wpt lat="${p[0]}" lon="${p[1]}"><name>${x(p[2] || "Gas")}</name><sym>Gas Station</sym></wpt>`).join("\n")}
<trk><name>${x(name)}</name><trkseg>
${route.line.map((p) => `<trkpt lat="${p[0].toFixed(6)}" lon="${p[1].toFixed(6)}"/>`).join("\n")}
</trkseg></trk>
</gpx>`;
    const file = (name.normalize("NFD").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "route") + ".gpx";   // é as e, not dropped
    const blob = new Blob([body], { type: "application/gpx+xml" });
    if (phone() && navigator.canShare) {
      for (const type of ["application/gpx+xml", "application/octet-stream", "text/xml"]) {
        const f = new File([body], file, { type });
        if (navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: name }); return; } catch (e) { if (e.name === "AbortError") return; } break; }
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = file; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    if (btn) btn.blur();
  }

  // ---------- GPX files (alex 2026-12-07: routes from clubs, friends and other apps) ----------
  // A file's line is kept as it is, never planned again, and read like a planned route: the surfaces for your bike, the
  // gas gaps against your range, closures, cell signal. Its tracks (<trk>) and routes (<rte>), and its points (<wpt>).
  // Flat-earth km, close enough between points metres apart and far quicker than Leaflet's on a file of 50,000 points.
  const nearKm = (a, b) => { const x = (b[1] - a[1]) * Math.cos(((a[0] + b[0]) * Math.PI) / 360), y = b[0] - a[0]; return Math.sqrt(x * x + y * y) * 111.195; };
  const lenKm = (pts) => { let k = 0; for (let i = 1; i < pts.length; i++) k += nearKm(pts[i - 1], pts[i]); return k; };
  // The roads matched to a file's line are used only where they follow it, within 150 m all along: a track on a double
  // track missing from OpenStreetMap stays the rider's own line, its surfaces left unread (code review 2026-12-07).
  const segKm = (p, a, b) => {
    const c = Math.cos((p[0] * Math.PI) / 180), ax = (a[1] - p[1]) * c, ay = a[0] - p[0], bx = (b[1] - p[1]) * c, by = b[0] - p[0];
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy) * 111.195;
  };
  function fileEdges(rr, at) {
    if (!at.edges) { rr.noSurf = true; return; }
    const step = Math.max(1, Math.floor(rr.line.length / 400)), m = at.line;
    for (let i = 0; i < rr.line.length; i += step) {
      const p = rr.line[i];
      let near = false;
      for (let j = 1; j < m.length && !near; j++) near = segKm(p, m[j - 1], m[j]) <= 0.15;
      if (!near) { rr.noSurf = true; return; }
    }
    rr.noSurf = false; rr.line = m; rr.edges = at.edges; rr.km = lenKm(m); rr.time = timeOf(at.edges, rr.km);
  }
  // Riding time from the roads matched along the line (Valhalla's speed for each), an estimate like a planned route's.
  const timeOf = (edges, km) => { let s = 0, k = 0; for (const e of edges) { const v = Math.min(90, Math.max(15, e.speed || 40)); s += ((e.length || 0) / v) * 3600; k += e.length || 0; } return s + (Math.max(0, km - k) / 40) * 3600; };
  async function openGpxFile(file) {
    if (!file) return;
    let got;
    try {
      if (!(window.tfRideFiles && window.tfRideFiles.lineFile)) throw new Error("bad");
      got = await window.tfRideFiles.lineFile(file, { pieces: true });   // GPX, KML, KMZ or GeoJSON (ride-files.js, shared with Skiing); a GPX track's pieces apart
    } catch (e) { hint(e.message === "big" ? "This file is too big to open (over 25 MB)." : "This file couldn't be read as a GPX, KML or GeoJSON file."); return; }
    if (!got.lines.length) { hint("No track or route in this file."); return; }
    const base = file.name.replace(/\.(gpx|kmz|kml|geojson|json)$/i, "").replace(/[_]+/g, " ").trim().slice(0, 80);
    got.lines.forEach((l) => { if (l.part) l.name = `${l.name || base || "GPX file"} (part ${l.part})`; });   // a track's pieces (ADV bug hunt R12)
    if (got.lines.length === 1) { openGpxLine(got.lines[0], got.wpts, base); return; }
    // Several lines (a route with its options, a trip day by day): pick one.
    const el = $("mtRoute");
    el.hidden = false;
    el.innerHTML = `<header>${svg(IC.plan)}<h3>${esc(base || "GPX file")}</h3><button type="button" class="mt-x" aria-label="Close">${svg(IC.x, 16)}</button></header>
      <p class="mt-note">Pick one of this file's lines to open.</p>
      <ul class="mt-list">${got.lines.slice(0, 50).map((l, i) => `<li style="--c:${ACC}"><button type="button" class="mt-go" data-gl="${i}"><b>${esc(l.name || "Unnamed line")}</b><em>${fmtKm(l.km)}</em></button></li>`).join("")}</ul>`;
    el.querySelector(".mt-x").onclick = () => { el.hidden = true; renderRoute(); };
    el.querySelectorAll("[data-gl]").forEach((x) => (x.onclick = () => { const l = got.lines[+x.dataset.gl]; openGpxLine(l, got.wpts, l.name ? "" : base); }));
    showCard(el);
  }
  async function openGpxLine(t, wpts, base) {
    if (window.tfRiskOk && !(await window.tfRiskOk("route"))) return;
    const line = t.pts;
    stopPlans();   // a route still being planned can't replace the file's
    avoidMine = []; store.set("motoAvoid", avoidMine);
    planPts = []; store.set("motoPlan", planPts);   // nothing to plan again: the file's line is the route
    if (planning) setPlanning(false);
    const km = lenKm(line), box = L.latLngBounds(line).pad(0.05);
    route = { pts: [line[0], line[line.length - 1]], line, km, time: (km / 40) * 3600, style: planStyle, edges: null, name: t.name || base || "My GPX route", closures: null, avoided: [], sc: !!cur().sc, checking: navigator.onLine,
      parts: [], file: true, wpts: (wpts || []).filter((w) => box.contains(w.ll)).slice(0, 60) };
    drawWaypoints(); drawRoute(); renderRoute(); drawRange();
    pane.querySelector('[data-act="plan"]').classList.add("on");
    showCard($("mtRoute"));
    map.fitBounds(L.latLngBounds(line).pad(0.1));
    if (in3d()) { const bb = L.latLngBounds(line); gl3.fitBounds([[bb.getWest(), bb.getSouth()], [bb.getEast(), bb.getNorth()]], { padding: 40 }); }
    const my = ++routeSeq, rr = route;
    if (!navigator.onLine) { rr.noSurf = "off"; renderRoute(); return; }
    edgesOf(line).then(async (at) => {
      if (my !== routeSeq || route !== rr) return;
      fileEdges(rr, at);
      drawRoute(); renderRoute();
      rr.closures = await closuresOf(rr, []).catch(() => null);
      // a sidecar switched while the file was checked is applied now, as for a saved route (ADV bug hunt J10, 2026-12-17)
      if (my === routeSeq && route === rr) { rr.checking = false; renderRoute(); scCheck(); }
    }).catch(() => { rr.checking = false; if (!rr.edges) rr.noSurf = "off"; if (route === rr) { renderRoute(); scCheck(); } });
  }

  // ---------- riding ----------
  // navigate.js asks for the bar's words on each GPS fix while riding in Moto: the road under you and how it rides for
  // your bike, then the gas: the next station on the route (or the nearest one) and what's left in the tank.
  let fill = store.get("motoFill", null);   // { km: ridden since the last fill-up, at }
  let lastP = null, rideRoad = { at: 0, name: "", g: 0 };
  // Where the ride is along its route: { line, cum (km at each point), pos (km), fp, n (stations it was read with) }.
  let rideAt = { line: null, pos: 0 };
  const cumOf = (line) => { const c = [0]; for (let i = 1; i < line.length; i++) c.push(c[i - 1] + kmBetween(line[i - 1], line[i])); return c; };
  // How far along the line p is: { at (km), on (within 150 m of it) }. An out and back passes the same road twice, and the
  // nearest point alone gave the gas of the way out on the way home (ADV bug hunt V5, 2026-12-25). So of the passes near
  // p, the one that goes least far from where the ride was (was, km), going back counting three times over: a U-turn
  // on the way out stays on the way out, the turnaround goes on to the way home.
  function posOn(line, cum, p, was) {
    const kx = Math.cos((p[0] * Math.PI) / 180) * 111.32, ky = 110.54, seg = [];
    let nd = Infinity;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, dx = (b[1] - a[1]) * kx, dy = (b[0] - a[0]) * ky, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < nd) nd = d;
      if (d < nd + 0.15) seg.push([d, cum[i - 1] + t * (cum[i] - cum[i - 1])]);
    }
    const near = nd < 0.15 ? 0.15 : nd + 0.15, cost = (at) => (at >= was ? at - was : (was - at) * 3);   // off the route: about its nearest points
    let best = was, bc = Infinity, run = null, last = 0;
    const end = () => { if (run && cost(run[1]) < bc) { bc = cost(run[1]); best = run[1]; } run = null; };
    for (const x of seg) {   // one pass: the closest point of a stretch near p
      if (x[0] >= near) continue;
      if (x[1] - last > 0.5) end();
      last = x[1];
      if (!run || x[0] < run[0]) run = x;
    }
    end();
    return { at: best < was && was - best < 1 ? was : best, on: nd < 0.15 };   // back a little: still where it was, so a missed turnaround sorts itself out
  }
  function rideInfo(p, speed, acc) {
    const b = cur();
    if (lastP && fill) { const d = kmBetween(lastP, p); if (d < 5) fill.km += d; }
    noteMove(p, acc);
    lastP = p;
    if (fill && Date.now() - (rideInfo.saved || 0) > 30000) { store.set("motoFill", fill); rideInfo.saved = Date.now(); }
    if (Date.now() - rideRoad.at > 4000) {
      const t = tileRoadAt(p[0], p[1], 16), at = Date.now(), set = (t) => { rideRoad = { at, name: t ? t.name || (t.class === "track" ? "Track" : "Gravel road") : "", g: t ? gradeOfTile(t) : 1 }; };
      set(t);
      if (!t && !gl && underNative()) ofmRoadAt(p[0], p[1], 16).then((r) => { if (r && rideRoad.at === at) set(r); });
    }
    let next = null;
    if (route && window.tfRide && window.tfRide.riding()) {
      const n = listOf("fuel").length;
      if (rideAt.line !== route.line) rideAt = { line: route.line, pos: 0, cum: cumOf(route.line) };
      if (rideAt.n !== n) { rideAt.n = n; rideAt.fp = fuelPlan(route); }   // once per route, not at each fix
      const fp = rideAt.fp;
      if (fp) {
        const w = posOn(route.line, rideAt.cum, p, rideAt.pos), pos = w.at;
        if (w.on) rideAt.pos = pos;
        const s = fp.stops.find((x) => x.km > pos + 0.3);
        if (s) next = { km: s.km - pos, name: s.p[2] };
      }
    }
    if (!next) { const n = nearest(listOf("fuel"), p[0], p[1], 1, 400)[0]; if (n) next = { km: n[0], name: n[1][2], straight: true }; }
    const left = fill ? Math.round(rangeOf(b) - fill.km) : null;
    const low = left != null && next && left < next.km * 1.15;
    const f = rideRoad.g > 1 ? fitOf(rideRoad.g, capOf(b)) : null;
    const sub = [f ? `<b>${esc(FIT[f][0])}</b>` : "", next ? `${window.tfLine ? window.tfLine("⛽", 14) : ""} ${esc(next.name || "gas")} ${fmtKm(next.km)}${next.straight ? " away" : " on the route"}` : "", left != null ? `about ${Math.max(0, left)} km in the tank` : ""].filter(Boolean).join(" · ");
    return { name: rideRoad.name, sub: low ? `<b>Low fuel:</b> ${sub}` : sub, color: low ? "#e03131" : f === "no" ? "#e03131" : f === "hard" ? "#f08c00" : ACC };
  }
  function filledUp() { fill = { km: 0, at: Date.now() }; store.set("motoFill", fill); hint(`Tank full: about ${rangeOf(cur())} km to go. The ride bar counts it down.`); }

  // ---------- quick actions, views, layers ----------
  pane.querySelectorAll(".mt-actions").forEach((row) => row.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act;
    if (act === "plan") { if (planning) setPlanning(false); else { setPlanning(true); if (route) renderRoute(); } }
    else if (act === "stops") stopsToggle();

    else if (act === "trips") openTrips();
    else if (act === "day") { if (window.tfMotoDay && window.tfMotoDay.open) window.tfMotoDay.open(); else hint("Day ride is still loading: try again in a moment."); }
  }));
  function renderStops(quiet) {
    const el = $("mtNear"), at = you ? [you.lat, you.lon] : (() => { const c = map.getCenter(); return [c.lat, c.lng]; })();
    const fold = quiet && el.querySelector(".mt-fold"), wasOpen = !!(fold && fold.open), top = el.scrollTop;   // a redraw on a GPS fix keeps Camping rules open
    const f = nearest(listOf("fuel"), at[0], at[1], 4, 300), c = nearest(campsAll(), at[0], at[1], 5, 80), h = nearest(listOf("hot"), at[0], at[1], 2, 120);
    el.hidden = false; el.dataset.k = "stops";
    el.innerHTML = `<header>${svg(IC.fuel)}<h3>Fuel &amp; camp ${you ? "near you" : "here"}</h3></header>
      <div class="mt-row"><button type="button" class="mt-pill" data-fill>${svg(IC.fuel, 16)}I just filled up</button><span class="mt-note">${fill ? `${Math.round(fill.km)} km since the last fill-up` : "Counts down your tank as you ride"}</span></div>
      ${!listOf("fuel").length ? `<p class="mt-note">${liveMode && map.getZoom() < 8 ? "Zoom in to load the gas stations." : "Gas stations are loading…"}</p>` : ""}
      <ul class="mt-list">${[...f.map((x) => ["fuel", x]), ...c.map((x) => [x[1].rec ? "rec" : "camp", x]), ...h.map((x) => ["hot", x])].map(([k, [d, p]]) =>
        `<li style="--c:${PT[k].c}"><button type="button" class="mt-go" data-ll="${p[0]},${p[1]}"><b>${PT[k].t} ${esc(p[2] || PT[k].name)}</b><small>${esc(kindLine(k, p))}</small><em>${fmtKm(d)}</em></button></li>`).join("")}</ul>
      <details class="mt-fold"><summary>Camping rules</summary><p>A summary of each province's rules, which change; closures and fire bans can apply. BC: free camping is usually permitted on most Crown land up to 14 days; rec sites are first come, some have fees. Alberta: random camping on public land, with a Public Lands Camping Pass on the eastern slopes. Ontario: usually free on Crown land for Canadian residents, up to 21 days in one spot. Quebec: in ZECs and wildlife reserves, ask at the gate. Parks: campgrounds only. Check the province's current rules.</p></details>`;
    el.querySelector("[data-fill]").onclick = () => { filledUp(); renderStops(); };
    el.querySelectorAll("[data-ll]").forEach((x) => (x.onclick = () => { const [la, lo] = x.dataset.ll.split(",").map(Number); if (phone() && window.tfSnapTo) window.tfSnapTo("peek"); map.setView([la, lo], Math.max(map.getZoom(), 12)); }));
    if (!quiet) showCard(el);
    else { const nf = el.querySelector(".mt-fold"); if (nf && wasOpen) nf.open = true; el.scrollTop = top; }
  }
  // Fuel & camp adds its layers to the ones the rider has on, and a second tap takes back only what it added (ADV
  // review U2, 2026-12-08: it replaced the rider's Layers setup, closures included, with no way back).
  let stopsAdded = store.get("motoStopsAdded", null);
  const stopsOpen = () => !$("mtNear").hidden && $("mtNear").dataset.k === "stops";   // its card is showing
  function stopsToggle() {
    if (stopsOpen()) {
      (stopsAdded || []).forEach((l) => shown.delete(l));
      stopsAdded = null; store.set("motoStopsAdded", null);
      view = ""; store.set("motoView", "roads"); $("mtNear").hidden = true;
      applyLayers();
      return;
    }
    // One ground colour at a time: the rider's own ground layer stays, Crown land is added only when none is on.
    const ground = GROUND.some((g) => shown.has(g));
    const add = VIEWS.stops.layers.filter((l) => !shown.has(l) && !(ground && GROUND.includes(l)));
    add.forEach((l) => shown.add(l));
    stopsAdded = [...new Set([...(stopsAdded || []).filter((l) => shown.has(l)), ...add])];   // with what it added before and is still on
    store.set("motoStopsAdded", stopsAdded);
    view = "stops"; store.set("motoView", "stops"); store.set("motoLayers2", [...shown]);
    renderStops();
    // The card first, its layers once it's on the screen: together they froze the page for 1.1 to 1.4 s (slowed computer, 2027-01-01).
    requestAnimationFrame(() => setTimeout(applyLayers, 0));
  }
  let view = store.get("motoView", "roads");
  if (!VIEWS[view] && view) { view = "roads"; store.set("motoView", view); }
  function setView(k) {
    view = k; store.set("motoView", k);
    shown = new Set(VIEWS[k].layers.concat(["shop", "reports"].filter((l) => shown.has(l))));
    applyLayers();
  }
  function renderLayers() {
    pane.querySelectorAll("[data-view]").forEach((b) => b.classList.toggle("on", VIEWS[b.dataset.view].layers.every((l) => shown.has(l)) && b.dataset.view === view));
    pane.querySelectorAll("[data-act]").forEach((b) => { if (b.dataset.act === "stops") b.classList.toggle("on", stopsOpen()); });
    const z = map.getZoom(), list = $("mtLayerList");
    if (list) list.innerHTML = GROUPS.map((g) => `<p class="mt-group">${esc(g)}</p>` + Object.entries(LAYERS).filter(([, l]) => l.g === g).map(([k, l]) => {
      const ic = l.icon[1] === "dot" ? `border-radius:50%;background:${l.icon[0]};width:14px;height:14px;margin:4px` : l.icon[1] === "ring" ? `border-radius:50%;border:2px dashed ${l.icon[0]}` : l.icon[1] === "line" ? `background:linear-gradient(90deg,#2f9e44 33%,#f08c00 33% 66%,#e03131 66%);height:6px;margin-top:8px` : `background:${l.icon[0]}55;border:2px solid ${l.icon[0]}`;
      // stops and rider reports: the app's pin, as on the map and in the Key, not a plain dot (ADV bug hunt K9, 2026-12-17)
      const pk = l.icon[1] === "dot" ? (k === "reports" ? "road" : k) : "";
      const pin = pk && PT[pk] && window.tfPin && window.tfLine ? window.tfPin(window.tfLine(PT[pk].t, 11), { c: PT[pk].c, size: "sm", cls: "mt-kpin" }) : "";
      return `<label class="mt-layer">${pin || `<i class="mt-ic" style="${ic}"></i>`}<span><b>${esc(l.label)}</b><small>${esc(l.sub)}${l.minZoom && z < l.minZoom ? " · zoom in" : ""}</small></span><input type="checkbox" class="mt-sw" data-layer="${k}"${shown.has(k) ? " checked" : ""}></label>`;
    }).join("")).join("");
    zoomNote();
  }
  function zoomNote() {
    zoomNote2();
    const a = $("mtZoomNote"), b = $("mtLayerNote");
    if (a && b) b.textContent = a.textContent;
  }
  function zoomNote2() {
    const z = map.getZoom(), el = $("mtZoomNote");
    if (!el) return;
    const stops = ["fuel", "camp", "hot", "shop", "ferry"].some((k) => shown.has(k));
    if (stops && liveMode && liveState === "loading") { el.textContent = "Loading gas, camping and shops from OpenStreetMap…"; return; }
    if (stops && liveMode && liveState === "fail") { el.textContent = "Couldn't reach OpenStreetMap for gas and camping: move the map to try again."; return; }
    if (stops && liveMode && z < 8) { el.textContent = "Zoom in to see gas stations, camping and shops."; return; }
    // Our far dirt-road tiles draw from zoom 7 (ADV bug hunt M17: the note asked to zoom in over roads already drawn).
    const bc = inBCbox(map.getCenter().lat, map.getCenter().lng), min = dirtOk() ? 7 : bc ? 9 : 13;
    el.textContent = shown.has("roads") && z < min ? (bc && !dirtOk() ? "Zoom in to see the forest roads." : "Zoom in to see the dirt roads.") : "";
  }
  $("mtLayerList").addEventListener("change", (e) => {
    const k = e.target.dataset.layer; if (!k) return;
    if (e.target.checked) shown.add(k); else shown.delete(k);
    if (e.target.checked) window.tfOneGround(shown, k, GROUND);   // one ground colour at a time
    // A layer switched by hand is the rider's own from then on: Fuel & camp's second tap leaves it alone.
    if (stopsAdded) { stopsAdded = stopsAdded.filter((l) => l !== k); store.set("motoStopsAdded", stopsAdded); }
    view = ""; applyLayers();
  });
  // Open a GPX or KML file sits with the planners (alex 2026-12-08, Roads page tidy-up: it was inside Saved routes only).
  $("mtGpxIn").addEventListener("change", (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; openGpxFile(f); });
  $("mtRoutesBtn").addEventListener("click", openSaved);
  $("mtLogBtn").addEventListener("click", () => openLog());
  window.addEventListener("tf:over-closed", () => { if (!$("mtLog").hidden) openLog(true); });
  function applyLayers() {
    store.set("motoLayers2", [...shown]);
    renderLayers(); renderKey();
    showRoads(isMoto() && shown.has("roads"));
    if (isMoto() && shown.has("roads")) { if (!ftenLayer._map) ftenLayer.addTo(map); } else if (ftenLayer._map) map.removeLayer(ftenLayer);
    drawPoints(); drawRange(); drawRules(); drawCell(); drawCrown();
    if (shown.has("camp")) loadRec();
    loadLive(); repsView();
  }
  // Map key: what the colours mean.
  const keyCtl = L.control({ position: "bottomleft" });
  keyCtl.onAdd = () => {
    const d = L.DomUtil.create("div", "mt-mapkey");
    L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
    d.innerHTML = `<button type="button" class="mt-keybtn" aria-expanded="false">${svg(IC.layers, 16)}Key</button><div class="mt-keybox" hidden></div>`;
    d.querySelector("button").addEventListener("click", (e) => { const box = d.querySelector(".mt-keybox"); box.hidden = !box.hidden; e.currentTarget.setAttribute("aria-expanded", String(!box.hidden)); renderKey(); });
    return d;
  };
  window.addEventListener("tf:key", () => renderKey());
  function renderKey() {
    const box = document.querySelector(".mt-mapkey .mt-keybox");
    if (!box || box.hidden) return;
    const i = (c, dot) => `<i class="${dot ? "d" : ""}" style="background:${c}"></i>`, cap = capOf(cur());
    box.innerHTML = (shown.has("roads") ? `<b>${bike() ? `Dirt roads for your ${esc(cur().name || TYPES[cur().type].label)}` : `Dirt roads for a typical ${esc(TYPES[cur().type].label)}`}</b>${Object.entries(FIT).map(([, [l, c]]) => `<div>${i(c)}${esc(l)}</div>`).join("")}<div style="color:var(--muted)">Dashed: a track (two-track). Solid: a gravel road. ${bike() ? "Your bike rides" : "A typical one rides"} grade ${cap} well.</div>` : "")
      + (shown.has("rules") ? `<b>Land</b>${["no", "roads", "fee", "ask"].map((k) => `<div>${i(RULES[k].color)}${esc(RULES[k].label)}</div>`).join("")}` : "")
      + (shown.has("crown") && window.tfCrown ? `<b>Crown land</b><div>${i(window.tfCrown.COL.crown)}Crown land: public</div><div>${i(window.tfCrown.COL.private)}Private land</div><div>${i(window.tfCrown.COL.lease)}Crown lease (SK farm land)</div>` : "")
      + (["fuel", "camp", "hot", "shop", "ferry"].some((k) => shown.has(k)) ? `<b>Stops</b>${["fuel", "camp", "hot", "shop", "ferry"].filter((k) => shown.has(k)).map((k) => `<div>${window.tfPin && window.tfLine ? window.tfPin(window.tfLine(PT[k].t, 11), { c: PT[k].c, size: "sm", cls: "mt-kpin" }) : i(PT[k].c, 1)}${esc(PT[k].name)}</div>`).join("")}` : "")
      + (shown.has("reports") ? `<b>Riders</b><div>${window.tfPin && window.tfLine ? window.tfPin(window.tfLine(PT.road.t, 11), { c: PT.road.c, size: "sm", cls: "mt-kpin" }) : i(PT.road.c, 1)}Rider road report (paler when older)</div>` : "")
      + (route ? `<b>Your route</b><div>${i("#495057")}Paved</div><div>Dirt in the colours above</div>` : "")
      + (window.tfKeyList ? window.tfKeyList() : "")   // Forest roads, Logging areas (index.html)
      || "<p>No layers on: turn some on in Layers.</p>";
  }

  // ---------- 3D map (map3d.js) ----------
  // The same dirt roads from the same tiles, the stops as dots and the planned route as a line.
  let gl3 = null, wait3d = false;
  function sync3d() {
    const g = gl3;
    if (!g || !window.maplibregl) return;
    const apply = () => {
      if (!g.getStyle()) return;
      const on = isMoto();
      // BC forest roads as map images, under the vector roads (the same DataBC layer as the flat map).
      const sld = ftenSld();
      if (g.getSource("mt-ften") && g.__mtSld !== sld) { if (g.getLayer("mt-ften")) g.removeLayer("mt-ften"); g.removeSource("mt-ften"); }
      if (!g.getSource("mt-ften")) {
        g.__mtSld = sld;
        g.addSource("mt-ften", { type: "raster", tileSize: 256, minzoom: 8, maxzoom: 17, bounds: [-139.1, 48.2, -114, 60], tiles: [ftenTiles(sld)] });
        g.addLayer({ id: "mt-ften", type: "raster", source: "mt-ften", minzoom: 8, paint: { "raster-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 11, 0.8, 13, 0.95] } });
      }
      g.setLayoutProperty("mt-ften", "visibility", on && shown.has("roads") ? "visible" : "none");
      // Crown land, under the roads as on the flat map (ADV bug hunt K5: it drew nothing in 3D).
      if (window.tfCrown && window.tfCrown.web3d) window.tfCrown.web3d(g, "mt-cl-", on && shown.has("crown"), "mt-ften", 0.28);
      if (!g.getSource("mt-ofm")) g.addSource("mt-ofm", OFM);
      const far = !g.getLayer("mt-case") || g.getLayer("mt-far-road") ? dirtOk() : false;   // not added under roads already drawn without them
      if (far && !g.getSource("mt-dirt")) g.addSource("mt-dirt", DIRT);
      for (const l of roadLayers("mt-ofm", "mt-", far ? "mt-dirt" : null)) {
        if (!g.getLayer(l.id)) g.addLayer(l);
        g.setLayoutProperty(l.id, "visibility", on && shown.has("roads") ? "visible" : "none");
      }
      paintRoads();
      const rdata = { type: "FeatureCollection", features: on && route ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route.line.map((p) => [p[1], p[0]]) } }] : [] };
      if (!g.getSource("mt-route")) {
        g.addSource("mt-route", { type: "geojson", data: rdata });
        g.addLayer({ id: "mt-route-case", type: "line", source: "mt-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#fff", "line-width": 10 } });
        g.addLayer({ id: "mt-route-edge", type: "line", source: "mt-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#14213d", "line-width": 14, "line-opacity": 0.55 } }, "mt-route-case");
        g.addLayer({ id: "mt-route", type: "line", source: "mt-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ACC, "line-width": 6 } });
      } else g.getSource("mt-route").setData(rdata);
      const pdata = pts3dData(g, on);
      if (!g.getSource("mt-pts")) {
        g.addSource("mt-pts", { type: "geojson", data: pdata });
        // Each stop as its pin (line-icons.js tfPinCanvas, the flat map's look: alex 2026-12-02), or a dot as before.
        if (pinPics(g)) g.addLayer({ id: "mt-pts", type: "symbol", source: "mt-pts", layout: { "icon-image": ["concat", "mt-pin-", ["get", "k"]], "icon-offset": ["get", "io"], "icon-allow-overlap": true, "icon-pitch-alignment": "viewport" }, paint: { "icon-opacity": ["coalesce", ["get", "o"], 1] } });
        else g.addLayer({ id: "mt-pts", type: "circle", source: "mt-pts", paint: { "circle-color": ["get", "c"], "circle-opacity": ["coalesce", ["get", "o"], 1], "circle-radius": 7, "circle-stroke-color": "#fff", "circle-stroke-width": 2, "circle-pitch-alignment": "viewport" } });
        if (pinsLayer3(g)) g.getSource("mt-pts").setData(pts3dData(g, on));   // every pin now, laid out by map3d.js (K4)
      } else g.getSource("mt-pts").setData(pdata);
    };
    if (g.style && (g.style._loaded || g.isStyleLoaded())) apply();
    else if (!wait3d) { wait3d = true; const go = () => { if (!wait3d) return; wait3d = false; apply(); }; g.once("style.load", go); g.once("load", go); g.once("idle", go); }
  }
  // The stops' pin pictures on a 3D map (once per map): true when every kind has one.
  const pinPic = (k) => (window.tfPinCanvas && window.tfLine ? window.tfPinCanvas(window.tfLine(PT[k].t, 16), PT[k].c, window.tfPinMin || 28) : null);
  function pinPics(g) {
    try {
      for (const k of Object.keys(PT)) {
        if (g.hasImage("mt-pin-" + k)) continue;
        const cv = pinPic(k);
        if (!cv) return false;
        g.addImage("mt-pin-" + k, cv.getContext("2d").getImageData(0, 0, cv.width, cv.height), { pixelRatio: 2 });
      }
      return true;
    } catch { return false; }
  }
  // The stops on the 3D map, one dot per spot of the screen: tilted, the far ground holds many dots in little room (alex
  // 2026-11-05, "see if anything else is too crowded": green campsite dots all over the mountains past Squamish).
  // The web 3D map's pins come apart as the flat map's do (map3d.js lays them out: tf3dExtPins, as Fishing's): side by
  // side, or in a count pin (ADV bug hunt K4). The plain-dot stand-in (no pin pictures) still leaves out crowded dots.
  let spread3 = {};
  const pin3dId = (x) => `${x.k}:${(+x.p[0]).toFixed(5)},${(+x.p[1]).toFixed(5)}`;
  const pinsLayer3 = (g) => !!(g && g.getLayer("mt-pts") && g.getLayer("mt-pts").type === "symbol");
  window.tf3dExtPins = window.tf3dExtPins || {};
  window.tf3dExtPins.moto = {
    source: "mt-pts",
    list: () => (isMoto() && pinsLayer3(gl3) && gl3.getZoom() >= 10 ? pts3d.map((x) => ({ id: pin3dId(x), c: [x.p[1], x.p[0]], s: window.tfPinMin || 28 })) : []),
    set: (st) => { spread3 = st || {}; const src = gl3 && isMoto() && gl3.getSource("mt-pts"); if (src) src.setData(pts3dData(gl3, true)); },
  };
  function pts3dData(g, on) {
    // (zoomed out, crowded ones still wait for a closer zoom, as on the flat map: speed)
    const room = [], GAP = 34, feats = [], pins = pinsLayer3(g) && g.getZoom() >= 10;   // 34: room for the 28 px pins and their dark ring
    if (on) pts3d.forEach((x, n) => {
      let o = [0, 0];
      if (pins) { const st = spread3[pin3dId(x)]; if (st && st.hide) return; if (st) o = [st.dx || 0, st.dy || 0]; }
      else {
        const q = g.project([x.p[1], x.p[0]]);
        if (room.some((r) => Math.abs(r.x - q.x) < GAP && Math.abs(r.y - q.y) < GAP)) return;
        room.push(q);
      }
      feats.push({ type: "Feature", properties: { n, c: PT[x.k].c, k: x.k, o: x.k === "road" ? x.p[3] : 1, io: o }, geometry: { type: "Point", coordinates: [x.p[1], x.p[0]] } });
    });
    return { type: "FeatureCollection", features: feats };
  }
  // moto.js loads only when Moto is picked, often after the 3D map was built: take the one already there too.
  function on3d(g) {
    if (!g || g === gl3) return;
    gl3 = g;
    gl3.on("moveend", () => { const src = isMoto() && gl3.getSource("mt-pts"); if (src) src.setData(pts3dData(gl3, true)); });
    gl3.on("click", (ev) => {
      if (!isMoto() || document.querySelector(".app.riding") || document.body.classList.contains("sp-picking") || document.body.classList.contains("cp-on")) return;
      const r = L.Browser.touch ? 18 : 10, near = (f) => { const q = gl3.project(f.geometry.coordinates); return Math.hypot(q.x - ev.point.x, q.y - ev.point.y); };
      const hit = gl3.getLayer("mt-pts") && gl3.queryRenderedFeatures([[ev.point.x - r, ev.point.y - r], [ev.point.x + r, ev.point.y + r]], { layers: ["mt-pts"] }).sort((a, b) => near(a) - near(b))[0];
      if (hit) { const x = pts3d[hit.properties.n]; if (x) openPoint(x.k, x.p); return; }
      if (ev.originalEvent && ev.originalEvent.target && ev.originalEvent.target.closest && ev.originalEvent.target.closest(".mt-wp3")) return;
      if (planning) { addPoint([ev.lngLat.lat, ev.lngLat.lng]); return; }
      const rd = gl3.getLayer("mt-road") && gl3.queryRenderedFeatures([[ev.point.x - 10, ev.point.y - 10], [ev.point.x + 10, ev.point.y + 10]], { layers: ["mt-road", "mt-track"] })[0];
      spot = null;
      setSpot(ev.lngLat.lat, ev.lngLat.lng, "tap");
      if (rd) { spot.road = { ...rd.properties }; renderSpot(); }
      spotUp();
    });
    if (window.tfLoadVectorLib) sync3d();
    drawWaypoints();
  }
  window.addEventListener("tf:map3d", (e) => on3d(e.detail));
  window.addEventListener("tf:3d", () => showRoads(isMoto() && shown.has("roads")));
  if (window.trailMap3d) on3d(window.trailMap3d);

  // ---------- snow on the route: the high points ----------
  // ADV upgrade 3 (alex 2026-12-07, "the pass still had snow in June" is the classic surprise on the forums). Valhalla's
  // heights along the line give the route's highest point and up to two more at 1,000 m and up, 25 km apart. At each:
  // - snow on the ground now: Environment Canada's snow analysis (CaLDAS, 2.5 km, from snow observations and satellites;
  //   the same reading as a trail's card, index.html tfLoam) where it has the point, else the weather models' snow depth;
  // - new snow and the lowest temperature at the point's own height over the next 3 days: the middle value of GEM,
  //   ECMWF and GFS (wxcheck.js tfWx.getChecked), with a note where the models disagree.
  // Plus the roads that snow closes for months (SEASONAL above). All estimates, sources named; the card shows the
  // usable parts first and fills in each source as it answers.
  async function snowCheck(line, km, redraw) {
    const step = Math.max(250, Math.round((km * 1000) / 1500));
    const h = await postJ(`${VALHALLA}/height`, { encoded_polyline: encode6(line), resample_distance: step }, 30000);
    const sh = h.shape ? h.shape.map((p) => [p.lat, p.lon]) : h.encoded_polyline ? decode6(h.encoded_polyline) : [], hh = h.height || [];
    const pts = sh.map((p, i) => ({ p, m: hh[i], km: (i * step) / 1000 })).filter((x) => Number.isFinite(x.m));
    if (!pts.length) return null;
    const byH = [...pts].sort((a, b) => b.m - a.m), top = [byH[0]];
    for (const x of byH) {
      if (x.m < 1000 || top.length >= 3) break;
      if (top.every((t) => Math.abs(t.km - x.km) > 25)) top.push(x);
    }
    // The three-model forecast counts three times against Open-Meteo's free daily allowance: asked for routes that reach
    // 1,000 m, and for lower ones from October to April (snow down low). The snow analysis is asked for every route.
    const m = new Date().getMonth(), ask = byH[0].m >= 1000 || m >= 9 || m <= 3;
    const o = { max: byH[0].m, top: top.sort((a, b) => a.km - b.km), wx: ask ? "loading" : "skip", ec: "loading", note: "" };
    const done = () => redraw && redraw(o);
    done();
    const Lm = window.tfLoam;
    const ecP = (Lm && Lm.snowReady && Lm.snowLL ? Lm.snowReady(top.map((t) => `${t.p[0]},${t.p[1]}`)).then(() => {
      top.forEach((t) => { const v = Lm.snowLL(t.p[0], t.p[1], t.m); t.ec = v == null ? null : v; t.st = Lm.measuredLL ? Lm.measuredLL(t.p[0], t.p[1], t.m) : null; });
    }) : Promise.resolve()).catch(() => {}).then(() => { o.ec = "done"; done(); });
    const q = new URLSearchParams({ latitude: top.map((t) => t.p[0].toFixed(3)).join(","), longitude: top.map((t) => t.p[1].toFixed(3)).join(","), elevation: top.map((t) => Math.round(t.m)).join(","),
      hourly: "snow_depth,snowfall,temperature_2m", forecast_days: "4", timezone: "auto" });
    const url = `https://api.open-meteo.com/v1/forecast?${q}`;
    const wxP = !ask ? Promise.resolve() : (window.tfWx && window.tfWx.getChecked ? window.tfWx.getChecked(url, 15000) : getJ(url, 15000)).then((j) => {
      const arr = Array.isArray(j) ? j : [j], now = Date.now();
      top.forEach((t, n) => {
        const w = arr[n]; if (!w) return;
        // From this hour on, 72 hours (the hours are the place's local time: timezone auto).
        const H = w.hourly, off = (w.utc_offset_seconds || 0) * 1000;
        if (!H || !Array.isArray(H.time)) return;
        let i = H.time.findIndex((x) => Date.parse(x + "Z") - off > now) - 1; if (i < 0) i = 0;
        const next = (k) => (Array.isArray(H[k]) ? H[k].slice(i, i + 72).filter((x) => typeof x === "number") : []);
        if (Array.isArray(H.snow_depth) && typeof H.snow_depth[i] === "number") t.model = Math.round(H.snow_depth[i] * 100);
        const f = next("snowfall"), l = next("temperature_2m");
        if (f.length) t.fall = f.reduce((a, b) => a + b, 0);
        if (l.length) t.low = Math.min(...l);
        t.split = !!(w.check && (w.check.splits || []).some((x) => x.key === "snow" || x.key === "rain"));
      });
      // Which models, once for the card; each point's row says where its models disagree.
      o.note = window.tfWx && window.tfWx.noteHtml && arr[0] && arr[0].check ? window.tfWx.noteHtml({ ...arr[0], check: { ...arr[0].check, splits: [] } }, { cls: "mt-note" }) : "";
      o.wx = "done";
    }).catch(() => { o.wx = "fail"; }).then(done);
    await Promise.all([ecP, wxP]);
    return o;
  }
  function lookHigh(r) {
    r.high = "loading";
    snowCheck(r.line, r.km, (o) => { r.high = o; if (route === r) renderRoute(); })
      .then((o) => { if (!o) { r.high = null; if (route === r) renderRoute(); } })
      .catch(() => { r.high = null; if (route === r) renderRoute(); });
  }
  // One high point: snow on the ground (cm) and where it comes from.
  const groundOf = (t) => (t.st ? { cm: t.st.cm, src: `Environment Canada snow station nearby${window.tfAsOf ? `, measured ${window.tfAsOf(t.st.at)}` : ""}` } : t.ec != null ? { cm: t.ec, src: "Environment Canada analysis" } : t.model != null ? { cm: t.model, src: "weather models" } : null);
  function snowRowHtml(t, o) {
    const g = groundOf(t), fall = t.fall != null ? Math.round(t.fall) : null, low = t.low != null && isFinite(t.low) ? Math.round(t.low) : null;
    const snowy = (g && g.cm >= 3) || (fall != null && fall >= 1), cold = low != null && low <= 0;
    const parts = [];
    if (g) parts.push(`<span>Snow on the ground now:</span> ${g.cm} cm <small>(<span>${g.src}</span>)</small>`);
    else if (o.ec === "loading" || o.wx === "loading") parts.push(`<span>Checking snow on the ground…</span>`);
    if (fall != null) parts.push(`<span>New snow, next 3 days:</span> ${fall === 0 && t.fall >= 0.1 ? "<span>under 1 cm</span>" : `${fall} cm`}${t.split ? ` <small>(<span>the models disagree, less certain</span>)</small>` : ""}`);
    if (low != null) parts.push(`<span>Lowest temperature, next 3 days:</span> ${low}°C${cold && !snowy ? ` <small>(<span>ice possible in the shade</span>)</small>` : ""}`);
    if (!parts.length) parts.push(`<span>No snow estimate for this point right now.</span>`);
    return `<div class="mt-warn ${snowy ? "" : cold ? "hard" : "info"}">${svg(IC.peak, 14)} <b>${Math.round(t.m).toLocaleString()} m</b> <span>at km</span> ${Math.round(t.km)} <button type="button" data-ll="${t.p[0]},${t.p[1]}">Show</button><br>${parts.join("<br>")}</div>`;
  }
  function highHtml(r) {
    if (!r.edges && !r.high) return "";
    if (r.high === undefined && navigator.onLine) { lookHigh(r); return ""; }
    // The roads snow closes for months, in short: their full line, Show and Go around are in the closures above.
    const season = seasonalOn(r).map((x) => `<div class="mt-warn ${x.stop ? "" : "hard"}">${svg(IC.warn, 14)} <b>${esc(x.name)}</b>: <span>${x.stop ? "likely snowed in" : "may be snowed in"}</span> (${esc(x.why)})</div>`).join("");
    if (r.high === "loading") return `<h4>Snow on the route</h4>${season}<p class="mt-note">Checking the route's high points…</p>`;
    if (!r.high) return season ? `<h4>Snow on the route</h4>${season}` : "";
    const o = r.high, src = [o.top.some((t) => t.ec != null && !t.st) && "Environment Canada's snow analysis (CaLDAS, 2.5 km grid)", o.top.some((t) => t.ec == null && t.model != null) && "the weather models' snow depth"].filter(Boolean);
    return `<h4>Snow on the route</h4>${season}${o.top.map((t) => snowRowHtml(t, o)).join("")}`
      + (o.wx === "fail" ? `<p class="mt-note">The snow forecast couldn't load right now.</p>` : "")
      + `<p class="mt-note"><span>The route's highest point${o.top.length > 1 ? "s" : ""}.</span>${src.length ? ` <span>Snow on the ground for ${o.top.length > 1 ? "each point's" : "its"} grid square, from</span> <span>${src.join(" and ")}</span><span>.</span>` : ""} <span>New snow and lows at ${o.top.length > 1 ? "each point's" : "its"} own height.</span> <span>Estimates: drifts, shade and plowing aren't in them.</span></p>${o.note || ""}`;
  }
  // Road conditions and ferries: the province's own sites (511 and friends), for each province the route crosses.
  const ROAD511 = { bc: ["DriveBC", "https://www.drivebc.ca/"], ab: ["511 Alberta", "https://511.alberta.ca/"], sk: ["SK Highway Hotline", "https://hotline.gov.sk.ca/"], mb: ["Manitoba 511", "https://www.manitoba511.ca/"],
    on: ["Ontario 511", "https://511on.ca/"], qc: ["Québec 511", "https://www.quebec511.info/"], nb: ["New Brunswick 511", "https://511.gnb.ca/"], ns: ["511 Nova Scotia", "https://511.novascotia.ca/"],
    pe: ["PEI 511", "https://511.gov.pe.ca/"], nl: ["511 NL", "https://511nl.ca/"], yt: ["511 Yukon", "https://511yukon.ca/"], nt: ["Drive NWT", "https://drivenwt.ca/"] };
  const FERRY = { bc: [["BC Ferries (coast)", "https://www.bcferries.com/"], ["BC inland ferries", "https://www2.gov.bc.ca/gov/content/transportation/passenger-travel/water-travel/inland-ferries"]],
    qc: [["Société des traversiers du Québec", "https://www.traversiers.com/"]], on: [["Ontario ferries", "https://www.ontarioferries.com/"]], ns: [["Northumberland and Bay ferries", "https://www.ferries.ca/"], ["Marine Atlantic", "https://www.marineatlantic.ca/"]],
    pe: [["Northumberland Ferries", "https://www.ferries.ca/"]], nb: [["Bay Ferries", "https://www.ferries.ca/"]], nl: [["NL ferry services", "https://www.gov.nl.ca/ti/ferryservices/"], ["Marine Atlantic", "https://www.marineatlantic.ca/"]],
    yt: [["511 Yukon (ferry)", "https://511yukon.ca/"]], nt: [["Drive NWT (ferry status)", "https://drivenwt.ca/"]] };
  function provsOf(r) {
    if (!provPolys) loadProvs().then(() => { if (provPolys && route === r) renderRoute(); });   // the card again, with the outlines
    const out = [];
    for (let i = 0; i < r.line.length; i += Math.max(1, Math.floor(r.line.length / 40))) { const p = provOf(r.line[i][0], r.line[i][1]); if (p && !out.includes(p)) out.push(p); }
    const e = r.line[r.line.length - 1], pe = provOf(e[0], e[1]); if (pe && !out.includes(pe)) out.push(pe);
    return out;
  }
  function ferryHtml(r) {
    const names = r.edges ? [...new Set(r.edges.filter((e) => e.use === "ferry").map((e) => (e.names && e.names[0]) || ""))] : [];
    if (!r.ferry && !names.length) return "";
    const links = provsOf(r).flatMap((p) => FERRY[p] || []).filter((x, i, a) => a.findIndex((y) => y[1] === x[1]) === i);
    return `<div class="mt-warn hard">⛴ <b>It takes a ferry</b>${names.filter(Boolean).length ? `: ${esc(names.filter(Boolean).join(", "))}` : ""}. Check the sailings and if bikes need a booking.${links.length ? ` ${links.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(n)}</a>`).join(" · ")}` : ""}</div>`;
  }
  function roadsHtml(r) {
    const ps = provsOf(r).filter((p) => ROAD511[p]);
    return ps.length ? `<p class="mt-note">Road closures and conditions: ${ps.map((p) => `<a href="${ROAD511[p][1]}" target="_blank" rel="noopener">${esc(ROAD511[p][0])}</a>`).join(" · ")}</p>` : "";
  }

  // ---------- cell signal on roads ----------
  // ISED's National Broadband Data: the road pieces with LTE or 5G from at least one carrier, as 2 km squares
  // (data/moto-cell.json, built once from ISED's open data; see scripts/build-moto-cell.py). A route lists the km with no
  // signal, and the layer shades the squares that have it.
  let cellRows = null, cellLoading = null;
  const loadCell = () => cellLoading || (cellLoading = getJ("data/moto-cell.json", 20000).then((j) => {
    const step = j.step || 0.02, rows = new Map();
    for (const [a, runs] of Object.entries(j.rows || {})) { const set = []; for (let i = 0; i < runs.length; i += 2) set.push([runs[i], runs[i] + runs[i + 1] - 1]); rows.set(+a, set); }
    cellRows = { step, rows }; return cellRows;
  }).catch(() => { cellLoading = null; return null; }));
  function hasCell(lat, lon) {
    if (!cellRows) return null;
    const runs = cellRows.rows.get(Math.floor(lat / cellRows.step));
    if (!runs) return false;
    const b = Math.floor(lon / cellRows.step);
    let lo = 0, hi = runs.length - 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (b < runs[m][0]) hi = m - 1; else if (b > runs[m][1]) lo = m + 1; else return true; }
    return false;
  }
  // Squares next to a covered one count as covered: towers reach a little past the road pieces ISED lists.
  const cellNear = (lat, lon) => { const s = cellRows.step; for (const d of [[0, 0], [s, 0], [-s, 0], [0, s], [0, -s]]) if (hasCell(lat + d[0], lon + d[1])) return true; return false; };
  function cellStats(r) {
    if (!cellRows) return null;
    let none = 0, run = 0, longest = 0, from = 0, at = 0;
    for (let i = 1; i < r.line.length; i++) {
      const d = kmBetween(r.line[i - 1], r.line[i]);
      if (!cellNear(r.line[i][0], r.line[i][1])) { none += d; run += d; if (run > longest) { longest = run; at = from; } } else { run = 0; from = i; }
    }
    return { none, longest, at };
  }
  function cellHtml(r) {
    if (!cellRows) { loadCell().then((c) => { if (c && route === r) renderRoute(); }); return ""; }
    const c = cellStats(r);
    if (!c) return "";
    if (c.none < 2) return `<p class="mt-note">${svg(IC.cell, 14)} Cell signal likely on about all of it (LTE or 5G, ISED's coverage data).</p>`;
    return `<div class="mt-warn ${c.longest > 40 ? "" : "hard"}">${svg(IC.cell, 14)} <b>About ${fmtKm(c.none)} likely with no cell signal</b>, the longest ${fmtKm(c.longest)} (ISED's coverage data, an estimate). <button type="button" data-ll="${r.line[c.at][0]},${r.line[c.at][1]}">Show</button></div>`;
  }
  // ---------- Crown land ----------
  // Each province's own Crown land map (crownland.js), as pictures under the roads.
  const crownLayer = window.tfCrown ? window.tfCrown.leaflet("motoRules", 0.28) : null;
  let crownSent = null;   // the last native answer (text), so the same one isn't sent again
  const FC0 = { type: "FeatureCollection", features: [] };
  function drawCrown() {
    if (!crownLayer) return;
    const want = isMoto() && shown.has("crown");
    if (want && !map.hasLayer(crownLayer)) crownLayer.addTo(map); else if (!want && map.hasLayer(crownLayer)) map.removeLayer(crownLayer);
    // The 3D maps too (K5): the web 3D map's layers, and native 3D's (native-fishing.js sends tfMoto.crown3d, drawn by
    // NativeFishing in any sport) when it changes.
    try { if (gl3 && gl3.getStyle() && gl3.isStyleLoaded() && window.tfCrown.web3d) window.tfCrown.web3d(gl3, "mt-cl-", want, "mt-ften", 0.28); } catch {}
    const n = crown3d();
    if (n !== crownSent) { crownSent = n; window.dispatchEvent(new Event("tf:fishnative")); }
  }
  // Native 3D's Crown land in Adventure moto: NativeFishing's "main" with only the Crown land list (no fills, names or
  // water), null outside Adventure moto (Fishing's own then).
  function crown3d() {
    if (!isMoto()) return null;
    const crown = shown.has("crown") && window.tfCrown && window.tfCrown.tiles3d ? window.tfCrown.tiles3d(0.28) : [];
    return JSON.stringify({ fills: FC0, names: FC0, pin: FC0, water: {}, crown, depth: null });
  }
  // The land at the spot, for a motorcycle.
  const CROWN_SAY = {
    crown: "Public land: riding is usually permitted on existing roads and trails open to vehicles, and random camping is usually allowed (each province limits how long; closures can apply).",
    // Said as facts, not as what to do (ADV review W3, 2026-12-08: "stay on the public road, and ask the owner...").
    private: "Private land: riding or camping off the public road needs the owner's permission.",
    lease: "Leased Crown land: someone holds a lease here. Camping or riding off the road may need the leaseholder's permission.",
  };
  // closed: the spot is inside a reserve, park or closure (its rule leads the card): no green, no "usually permitted"
  // under it, only that the area's rule applies (ADV bug hunt K1, 2026-12-17; rule 13, closed means closed).
  async function crownHtml(lat, lon, pv, closed) {
    const x = window.tfCrown && window.tfCrown.has(pv) ? await window.tfCrown.at(lat, lon, pv).catch(() => null) : null;
    if (x && closed && x.k === "crown") return `<div class="mt-warn"><b>${esc(x.t)}</b><br>Public land, inside the restricted area above: its rule applies here.</div>`;
    return x ? `<div class="mt-warn ${x.k === "crown" ? "ok" : x.k === "private" || x.k === "lease" ? "hard" : ""}"><b>${esc(x.t)}</b><br>${esc(CROWN_SAY[x.k] || x.d)}</div>` : "";
  }

  const cellLayer = L.layerGroup();
  allMoto.push(cellLayer);
  function drawCell() {
    cellLayer.clearLayers();
    if (!isMoto() || !shown.has("cell")) return;
    if (!cellRows) { loadCell().then((c) => { if (c) drawCell(); }); return; }
    if (map.getZoom() < 8) return;
    const b = map.getBounds(), s = cellRows.step;
    for (let a = Math.floor(b.getSouth() / s); a <= Math.floor(b.getNorth() / s); a++) {
      const runs = cellRows.rows.get(a); if (!runs) continue;
      const w = Math.floor(b.getWest() / s), e = Math.floor(b.getEast() / s);
      for (const [x0, x1] of runs) {
        if (x1 < w || x0 > e) continue;
        cellLayer.addLayer(L.rectangle([[a * s, Math.max(x0, w) * s], [(a + 1) * s, (Math.min(x1, e) + 1) * s]], { renderer: rulesRenderer, weight: 0, fillColor: "#4c6ef5", fillOpacity: 0.22, interactive: false, fill3d: true }));
      }
    }
  }

  // ---------- 3D fly-through ----------
  // The camera rides the route on the 3D map, looking ahead, so you see the climbs and the valleys before the day.
  let fly = null;
  const flyBar = document.createElement("div");
  flyBar.className = "mt-flybar"; flyBar.hidden = true;
  flyBar.innerHTML = `<span id="mtFlyKm"></span><button type="button" id="mtFlyPause">Pause</button><button type="button" class="go" id="mtFlyStop">Stop</button>`;
  map.getContainer().parentElement.append(flyBar);
  const stopFly = () => { if (fly) { cancelAnimationFrame(fly.raf); fly = null; } flyBar.hidden = true; };
  $("mtFlyStop").onclick = stopFly;
  $("mtFlyPause").onclick = () => { if (!fly) return; fly.paused = !fly.paused; $("mtFlyPause").textContent = fly.paused ? "Resume" : "Pause"; if (!fly.paused) fly.last = performance.now(); };
  async function flyRoute() {
    if (!route) return;
    const r = route;
    // An iPhone with native 3D (native-flyover.js): it flies the route there.
    if (!map.getContainer().classList.contains("is3d") && window.tfNativeFly && window.tfNative && window.tfNative.full && window.tfNative.full()
      && (await window.tfNativeFly(r.line.map(([lat, lon]) => ({ lat, lon, e: 0 })), r.name || ""))) return;
    if (window.tfNative && window.tfNative.full && window.tfNative.full()) { hint("The 3D map isn't available here."); return; }   // no web 3D map on this app build
    if (!map.getContainer().classList.contains("is3d")) { const b = $("btn3d"); if (b) b.click(); }
    const ready = () => { try { return gl3 && gl3.getStyle() && map.getContainer().classList.contains("is3d"); } catch { return false; } };
    for (let i = 0; i < 80 && !ready(); i++) await new Promise((ok) => setTimeout(ok, 250));
    if (!gl3 || !map.getContainer().classList.contains("is3d")) { hint("The 3D map isn't available here."); return; }
    if (route !== r) return;
    if (phone() && window.tfSnapTo) window.tfSnapTo("peek");
    stopFly();
    const line = r.line, cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + kmBetween(line[i - 1], line[i]));
    const total = cum[cum.length - 1], secs = Math.min(240, 30 + total * 0.5), speed = total / secs;   // km a second
    const at = (d) => { let i = fly.i; while (i < cum.length - 2 && cum[i + 1] < d) i++; fly.i = i; const t = (d - cum[i]) / Math.max(1e-6, cum[i + 1] - cum[i]); return [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t]; };
    const ahead = (d) => { let i = fly.i; while (i < cum.length - 1 && cum[i] < d) i++; return line[Math.min(i, line.length - 1)]; };
    const brg = (a, b) => { const y = Math.sin((b[1] - a[1]) * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180), x = Math.cos(a[0] * Math.PI / 180) * Math.sin(b[0] * Math.PI / 180) - Math.sin(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.cos((b[1] - a[1]) * Math.PI / 180); return (Math.atan2(y, x) * 180) / Math.PI; };
    fly = { d: 0, i: 0, last: performance.now(), paused: false, bearing: 0 };
    fly.bearing = brg(line[0], ahead(1.5));
    flyBar.hidden = false; $("mtFlyPause").textContent = "Pause";
    const stopOnTouch = () => stopFly();
    gl3.once("mousedown", stopOnTouch); gl3.once("touchstart", stopOnTouch);
    const step = (now) => {
      if (!fly) return;
      if (!fly.paused) { fly.d = Math.min(total, fly.d + ((now - fly.last) / 1000) * speed); }
      fly.last = now;
      const p = at(fly.d), want = brg(p, ahead(fly.d + 1.5));
      let diff = ((want - fly.bearing + 540) % 360) - 180;
      fly.bearing += diff * 0.04;
      gl3.jumpTo({ center: [p[1], p[0]], bearing: fly.bearing, pitch: 62, zoom: 12.6 });
      $("mtFlyKm").textContent = `${fmtKm(fly.d)} of ${fmtKm(total)}`;
      if (fly.d >= total) { stopFly(); return; }
      fly.raf = requestAnimationFrame(step);
    };
    fly.raf = requestAnimationFrame(step);
  }

  // ---------- my moto rides ----------
  // The rides recorded in Moto (navigate.js saves them with sport "moto" next to My rides): the day, km, time, the km
  // of dirt (Valhalla matches the track to the roads once, kept in tf:motoRideDirt), the weather when it started
  // (Open-Meteo, kept in tf:motoRideWx), and this year's totals. A tap shows the ride on the map.
  const rideLayer = L.layerGroup(); allMoto.push(rideLayer);
  let rideDirt = store.get("motoRideDirt", {}), rideWx = store.get("motoRideWx", {});
  function loadMotoRides() {
    return new Promise((resolve) => {
      let r;
      try { r = indexedDB.open("trail-finder-rides", 1); } catch { resolve([]); return; }
      r.onupgradeneeded = () => { const db = r.result; db.createObjectStore("rides", { keyPath: "id" }); db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId"); db.createObjectStore("current", { keyPath: "id" }); };
      r.onerror = () => resolve([]);
      r.onsuccess = () => {
        const db = r.result;
        try {
          const q = db.transaction("rides").objectStore("rides").getAll();
          q.onsuccess = () => { db.close(); resolve((q.result || []).filter((x) => x.sport === "moto" && x.points && x.points.length > 1).sort((a, b) => b.start - a.start)); };
          q.onerror = () => { db.close(); resolve([]); };
        } catch { db.close(); resolve([]); }
      };
    });
  }
  // A recorded point is [lat, lon, height, time, accuracy], which the map's own distance can't read (it takes 2 or 3
  // numbers): the list stayed on "Loading…" for every recorded ride (ADV bug hunt V22, 2026-12-25).
  const ptKm = (a, b) => kmBetween([a[0], a[1]], [b[0], b[1]]);
  const rideKm = (x) => { let k = 0; for (let i = 1; i < x.points.length; i++) { const d = ptKm(x.points[i - 1], x.points[i]); if (d < 5) k += d; } return k; };
  const rideSecs = (x) => { const a = x.points[0][3] || x.start, b = x.points[x.points.length - 1][3] || x.end || x.start; return Math.max(0, (b - a) / 1000); };
  const utcDay = (t) => new Date(t).toISOString().slice(0, 10);
  // The weather still to read for a ride: none yet, one that summed the whole UTC day (no mark), or one that stopped at
  // midnight UTC, 4 or 5 PM in BC, on a ride that went past it (mark 1; ADV bug hunt V12, 2026-12-25).
  const wxOwed = (x) => { const w = rideWx[x.id]; return !w || !w[2] || (w[2] < 2 && utcDay(x.start) !== utcDay(x.start + rideSecs(x) * 1000)); };
  async function lookRide(x) {
    const km = rideKm(x);
    if (rideDirt[x.id] == null) {
      const pts = [], gap = Math.max(0.05, km / 1500);
      let acc = 0; pts.push(x.points[0]);
      for (let i = 1; i < x.points.length; i++) { acc += ptKm(x.points[i - 1], x.points[i]); if (acc >= gap) { pts.push(x.points[i]); acc = 0; } }
      try {
        const at = await postJ(`${VALHALLA}/trace_attributes`, { encoded_polyline: encode6(pts.map((p) => [p[0], p[1]])), shape_match: "map_snap", costing: "motorcycle", filters: { attributes: ["edge.length", "edge.surface", "edge.unpaved", "edge.use", "edge.road_class"], action: "include" } }, 40000);
        rideDirt[x.id] = +(at.edges || []).reduce((s, e) => s + (e.unpaved || gradeOfEdge(e) >= 2 ? e.length || 0 : 0), 0).toFixed(1);
        store.set("motoRideDirt", rideDirt);
      } catch {}
    }
    if (wxOwed(x)) {
      const [lat, lon] = x.points[0], old = Date.now() - x.start > 80 * 864e5, day = utcDay(x.start), day2 = utcDay(x.start + rideSecs(x) * 1000);
      const url = `https://${old ? "archive-api" : "api"}.open-meteo.com/v1/${old ? "archive" : "forecast"}?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=temperature_2m,precipitation&timeformat=unixtime&timezone=GMT&start_date=${day}&end_date=${day2}`;
      try {
        const j = await getJ(url, 15000), h = j.hourly, i = Math.max(0, h.time.findIndex((t) => t * 1000 > x.start) - 1);
        // Rain during the ride's own hours, not the whole UTC day (ADV bug hunt R15, 2026-12-11).
        const end = x.start + rideSecs(x) * 1000, rain = h.time.reduce((a, t, k) => (t * 1000 + 3600e3 > x.start && t * 1000 < end ? a + (h.precipitation[k] || 0) : a), 0);
        rideWx[x.id] = [Math.round(h.temperature_2m[i]), +rain.toFixed(1), 2];
        store.set("motoRideWx", rideWx);
      } catch {}
    }
  }
  // again: a page over the map closed (page-over.js), where a ride may have been renamed or deleted.
  async function openLog(again) {
    const el = $("mtLog");
    if (!again) toPanel();
    el.hidden = false;
    if (!again) el.innerHTML = `<header>${svg(IC.log)}<h3>My adventure rides</h3><button type="button" class="mt-x" data-back-close aria-label="Close">${svg(IC.x, 16)}</button></header><p class="mt-note">Loading…</p>`;
    el.querySelector(".mt-x").onclick = () => { el.hidden = true; rideLayer.clearLayers(); };
    if (!again) showCard(el);
    const rides = await loadMotoRides();
    const fill = () => {
      const year = new Date().getFullYear(), yr = rides.filter((x) => new Date(x.start).getFullYear() === year);
      const tot = yr.reduce((s, x) => s + rideKm(x), 0), dirt = yr.reduce((s, x) => s + (rideDirt[x.id] || 0), 0);
      const read = yr.reduce((s, x) => s + (rideDirt[x.id] == null ? 0 : rideKm(x)), 0);   // the share of the rides whose surfaces are read
      el.innerHTML = `<header>${svg(IC.log)}<h3>My adventure rides</h3><button type="button" class="mt-x" data-back-close aria-label="Close">${svg(IC.x, 16)}</button></header>
        ${rides.length ? `<div class="mt-stats"><div><b>${yr.length}</b><span>rides ${year}</span></div><div><b>${fmtKm(tot)}</b><span>ridden</span></div><div><b>${fmtKm(dirt)}</b><span>of dirt</span></div><div><b>${read ? `${Math.round((100 * dirt) / read)}%` : tot ? "…" : "0%"}</b><span>dirt</span></div></div>
        <ul class="mt-list">${rides.slice(0, 60).map((x) => { const km = rideKm(x), d = rideDirt[x.id], w = rideWx[x.id];
          return `<li style="--c:${ACC}"><button type="button" class="mt-go" data-ride="${esc(x.id)}"><b>${esc(x.title || new Date(x.start).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }))}</b><small>${new Date(x.start).toLocaleDateString()} · ${fmtH(rideSecs(x))}${d != null ? ` · ${fmtKm(d)} dirt` : ""}${w ? ` · ${w[0]}°C${w[1] >= 0.5 ? `, ${w[1]} mm rain` : ""}` : ""}</small><em>${fmtKm(km)}</em></button></li>`; }).join("")}</ul>`
        : `<p class="mt-note">No adventure rides yet. Tap Ride (or Ride it on a route) to record one; it lands here with its km of dirt and the weather.</p>`}
        ${rides.length ? `<p class="mt-note">Weather at the start of each ride: Open-Meteo's past weather (model estimate), rain during the ride.</p>` : ""}
        <p class="mt-note"><a href="ride.html#rides">All rides, GPX files and photos</a></p>`;
      el.querySelector(".mt-x").onclick = () => { el.hidden = true; rideLayer.clearLayers(); };
      el.querySelectorAll("[data-ride]").forEach((b) => (b.onclick = () => {
        const x = rides.find((y) => String(y.id) === b.dataset.ride); if (!x) return;
        rideLayer.clearLayers();
        const ll = x.points.map((p) => [p[0], p[1]]);
        rideLayer.addLayer(L.polyline(ll, { renderer: lineRenderer, color: "#fff", weight: 8, interactive: false }));
        rideLayer.addLayer(L.polyline(ll, { renderer: lineRenderer, color: ACC, weight: 4.5, interactive: false }));
        if (phone() && window.tfSnapTo) window.tfSnapTo("peek");
        map.fitBounds(L.latLngBounds(ll).pad(0.15));
      }));
    };
    fill();
    for (const x of rides.filter((x) => rideDirt[x.id] == null || wxOwed(x)).slice(0, 30)) { await lookRide(x); if (!el.hidden) fill(); }
  }

  // ---------- ride safe: check-in alarm and send my location ----------
  // Riding alone off the pavement, ADV riders' first worry. While a ride records in Moto, if you haven't moved for the
  // minutes you set, the phone rings and asks "Are you OK?"; with no answer in 2 minutes it opens a text to your
  // contact with where you are. A web app can't send the text by itself, and phones pause it when the screen locks:
  // the card says so, and points to Crash Detection and satellite messengers for the real thing.
  let safe = store.get("motoSafe", { on: false, mins: 30, name: "", phone: "" });
  let moveAt = Date.now(), moveP = null, moveT = 0, fixP = null, rideOnAt = 0, alarm = null, alarmEnd = null, alarmNative = false, safeTimer = 0;
  function renderSafe() {
    document.dispatchEvent(new Event("tf:motosafe"));   // the Ride page's row (index.html)
    const el = $("mtSafeRow"); if (!el) return;
    el.innerHTML = `<button type="button" class="mt-pill${safe.on ? " armed" : ""}" data-s="set">${svg(IC.safe, 16)}${safe.on ? `Check-in: ${safe.mins} min` : "Check-in alarm"}</button><button type="button" class="mt-pill" data-s="send">${svg(IC.pin, 16)}Send my location</button>`;
    el.querySelector('[data-s="set"]').onclick = openSafe;
    el.querySelector('[data-s="send"]').onclick = () => sendWhere(false);
  }
  function openSafe() {
    dlg.innerHTML = `<form method="dialog"><h2>Check-in alarm <button type="button" class="mt-xb" data-x aria-label="Close">✕</button></h2>
      <p class="mt-note">While you record a ride in Adventure moto: if you haven't moved for this long, the phone rings and asks if you're OK. No answer in 2 minutes and it opens a text to your contact with where you are, ready to send. With no connection the phone still rings, but no text opens by itself.</p>
      <label>Ring after<select id="mtSafeMins">${[15, 30, 45, 60, 90].map((m) => `<option value="${m}"${m === safe.mins ? " selected" : ""}>${m} minutes without moving</option>`).join("")}</select></label>
      <label>Contact's name<input id="mtSafeName" maxlength="40" value="${esc(safe.name)}" placeholder="Sam" autocomplete="off"></label>
      <label>Their phone<input id="mtSafePhone" type="tel" inputmode="tel" maxlength="20" value="${esc(safe.phone)}" placeholder="+1 604 555 0123"></label>
      <p class="mt-note">${naOf() ? "In the app, this phone plays a repeating alarm sound and vibrates when the time runs out, with the screen locked too. It follows the phone's volume, so it may not be heard with the volume down." : lnOf() ? `In the app, this phone also shows a notification with its sound when the time runs out, with the screen locked too, if notifications are allowed for Trail Finder${safePhone === "off" ? " (they are off in this phone's settings now)" : safePhone === "ask" ? " (not allowed yet: the phone asks when you tap the button below)" : ""}. The text to your contact is prepared only once you open the app. Phones can delay or silence notifications (Focus, battery saving), so it may not ring.` : "Keep Trail Finder open on the screen: phones pause web apps when they lock."} For a crash far from signal, use your phone's Crash Detection or Emergency SOS via satellite, or a satellite messenger (inReach, ZOLEO, SPOT).</p>
      <div class="mt-btns"><button type="button" class="go" data-on>${safe.on ? "Save" : "Turn on"}</button>${safe.on ? `<button type="button" data-off>Turn off</button>` : ""}</div></form>`;
    const q = (s) => dlg.querySelector(s);
    q("[data-x]").onclick = () => dlg.close();
    const read = () => ({ mins: +q("#mtSafeMins").value, name: q("#mtSafeName").value.trim(), phone: q("#mtSafePhone").value.replace(/[^\d+]/g, "") });
    q("[data-on]").onclick = () => { const v = read(); if (!v.phone) { q("#mtSafePhone").focus(); return; } safe = { ...v, on: true }; store.set("motoSafe", safe); dlg.close(); renderSafe(); watchSafe(); phoneSafe(true); hint(`Check-in alarm on: ${safe.mins} minutes without moving while you ride.`); };
    const off = q("[data-off]"); if (off) off.onclick = () => { safe = { ...read(), on: false }; store.set("motoSafe", safe); dlg.close(); renderSafe(); watchSafe(); };
    if (!dlg.open) dlg.showModal();
  }
  const whereText = () => {
    // The live position first: moveP is the last spot the check-in alarm saw while recording, and it stayed after the
    // ride ended, so the text could carry where the last ride stopped with today's time (ADV bug hunt R3, 2026-12-11).
    // While a ride records, its own fixes (moveP) are the live ones: the map dot may be off or stale then.
    // The time said is the fix's own, and an old one says so: the dot from before the phone was locked, or location
    // turned off since (the map's dot is read now, tfYouNow), was sent stamped with the time now (ADV bug hunt J4).
    const riding = window.tfRide && window.tfRide.riding();
    const y = window.tfYouNow ? window.tfYouNow() : you;
    const fromRide = riding && fixP && moveT;
    const p = fromRide ? fixP : y ? [y.lat, y.lon] : null;
    if (!p) return null;
    const at = fromRide ? moveT : youT, old = !at || Date.now() - at > 2 * 60e3;
    const hm = at ? `, ${new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "";
    return `${old ? "My last known location" : "My location"} (Trail Finder${hm}): https://maps.google.com/?q=${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  };
  let smsTest = null;   // the phone test's stand-in for the phone's Messages app
  const smsHref = (to, body) => `sms:${to}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(body)}`;
  async function sendWhere(help) {
    const t = whereText();
    if (!t && !help) { hint("Turn on your location (◎ on the map) first."); return; }
    // The message goes out in the app's language (pre-launch check 2026-12-23: with the app in French, the contact
    // got it in English, and the copy note showed it in English). Patterns: scripts/i18n/rules.d/prelaunch-23.js.
    const inLang = (x) => (window.tfLang && window.tfLang.t ? window.tfLang.t(x) : x);
    const body = inLang(help ? `I may need help: I haven't moved for ${safe.mins} minutes on my moto ride. ${t || "Trail Finder doesn't have my location right now."}` : t);   // no fix: the text still opens, and says so (alarms test 2027-01-02: only a hint showed, and nobody was told)
    if (help && safe.phone) { const h = smsHref(safe.phone, body); if (smsTest) smsTest(h); else location.href = h; return; }
    if (navigator.share) { try { await navigator.share({ text: body }); return; } catch (e) { if (e.name === "AbortError") return; } }
    if (safe.phone) location.href = smsHref(safe.phone, body);
    else { try { await navigator.clipboard.writeText(body); hint("Copied your location: paste it in a message."); } catch { hint(body); } }
  }
  // The page back on screen (unlocked): the first new fix is waited for, up to 30 s, before the alarm can ring, since the
  // last fix is from before the lock (ADV bug hunt R14: it rang on unlock though the rider had ridden on).
  // Hidden (locked, another app), the page rings only if fixes still come in after it was hidden (a computer); a phone's
  // page that kept its timers but no GPS waits until it is back on screen (code review 2026-12-15). A tick long after the
  // last one (a frozen page, a sleeping laptop: no visibilitychange comes) counts as coming back.
  let fixAt = 0, backAt = 0, hiddenAt = 0, lastTick = 0;
  const back = () => { backAt = Date.now(); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") back(); else hiddenAt = Date.now(); });
  window.addEventListener("pageshow", back);
  const waitingFix = () => {
    const now = Date.now();
    if (lastTick && now - lastTick > 45e3) backAt = now;
    lastTick = now;
    if (document.hidden && fixAt < hiddenAt) return true;
    return backAt > fixAt && now - backAt < 30e3;
  };
  // A weak fix (over 100 m) neither counts as moving nor becomes the spot that is sent, and a move must be more than
  // the two fixes' own error, as the phones' engines do (ADV bug hunt J6, 2026-12-17: GPS drift kept the website's alarm
  // from ringing).
  let moveAcc = 0;
  function noteMove(p, acc) {
    const a = isFinite(acc) && acc > 0 ? acc : 0;
    fixAt = Date.now();
    // A weak fix still counts as moving when it is farther than both fixes' error (riding under cover for half an hour
    // must not ring), but it is never the spot that is sent.
    if (a > 100) { if (moveP && kmBetween(moveP, p) * 1000 > Math.max(80, a + moveAcc)) { moveAt = Date.now(); if (alarm && alarmEnd && !alarmNative) alarmEnd(true); } return; }
    moveT = Date.now(); fixP = p;
    if (!moveP || kmBetween(moveP, p) * 1000 > Math.max(80, a + moveAcc)) { moveP = p; moveAcc = a; moveAt = Date.now(); if (alarm && alarmEnd && !alarmNative) alarmEnd(true); }   // riding again: the page's own alarm stops, counting or past an unanswered no-connection screen, as the phone's engine does (R4)
    else moveP = moveP || p;
  }
  // In the phone apps the alarm is also a notification set on the phone itself (Capacitor LocalNotifications, already in
  // the apps for Hunting's alarms and I'm back): it shows with sound with the screen locked or the app in a pocket, with
  // no signal, and nothing goes to a server (alex 2026-12-08, ADV review: the in-app ring only worked with the app on
  // screen, and iPhones play no web sound without a tap). It is set for "last moved + the minutes", and moved forward
  // each time the rider moves (at most once a minute); stopping the ride or the alarm takes it off.
  const CAPS = window.Capacitor;
  const LN0 = CAPS && CAPS.isNativePlatform && CAPS.isNativePlatform() && (CAPS.PluginHeaders || []).some((h) => h.name === "LocalNotifications")
    ? (CAPS.registerPlugin ? CAPS.registerPlugin("LocalNotifications") : (CAPS.Plugins || {}).LocalNotifications) : null;
  const HP0 = CAPS && CAPS.isNativePlatform && CAPS.isNativePlatform() && (CAPS.PluginHeaders || []).some((h) => h.name === "Haptics")
    ? (CAPS.registerPlugin ? CAPS.registerPlugin("Haptics") : (CAPS.Plugins || {}).Haptics) : null;
  // A real alarm (alex 2026-12-08: "it is an alarm not a notification"): app builds whose ride engine has "checkin"
  // (TrailGps: CheckInAlarm.swift, GpsEngine.java) watch for no movement themselves while the ride records, with the
  // phone locked too, and play a repeating alarm tone until the rider answers here or moves. The page then only
  // shows the "Are you OK?" screen (no beep of its own) and sets no notifications. Older builds keep the notifications.
  const NA0 = CAPS && CAPS.nativePromise && (CAPS.PluginHeaders || []).some((h) => h.name === "TrailGps" && (h.methods || []).some((x) => x.name === "checkin"))
    ? (o) => CAPS.nativePromise("TrailGps", "checkin", o) : null;
  // A ride started in Adventure moto keeps its alarm when another sport is opened (alarms test 2027-01-02: a look at the
  // ski map mid-ride turned it off without a word). rideMoto: the ride going on was started here.
  let rideMoto = (() => { try { const R = window.tfRide; return !!(R && R.riding() && R.sport && R.sport() === "moto"); } catch { return false; } })();
  const motoOn = () => isMoto() || rideMoto;
  // fed: the ride gives its fixes here whatever sport is open (navigate.js, rideFix). Without them (an older navigate.js) the
  // alarm listens by itself while the page is on screen (sideFix), and sets no notification on the phone: with the phone
  // locked nothing would move it forward, and it would show on a moving rider (Fable's look, 2027-01-02).
  let fed = false;
  // t, more: a fix the page slept through, with newer ones behind it: counted at its own time, not now.
  function rideFix(p, acc, t, more) { fed = true; if (sideWatch != null) sideFix(); if (!isMoto()) noteMove(p, acc, more ? t : 0); }
  let NAtest = null, naOff = false;   // the phone test's stand-in; the engine said it isn't recording: the page's own way
  const naOf = () => (naOff ? null : NAtest || NA0);
  let naSeq = 0;
  function nativeSafe(reset = false) {
    const NA = naOf();
    if (!NA) return Promise.resolve();
    const my = reset ? (naSeq += 2) : naSeq + 1;   // an answer asked for before the rider's I'm OK is not acted on
    const want = safe.on && motoOn() && window.tfRide && window.tfRide.riding() ? safe.mins : 0;
    const tr = (t) => (window.tfLang && window.tfLang.t ? window.tfLang.t(t) : t);
    return Promise.resolve(NA({ mins: want, reset, title: tr("Are you OK?"), body: tr(`You haven't moved for ${safe.mins} minutes. Open Trail Finder to answer or to text your contact.`) })).then((r) => {
      if (my < naSeq) return;
      // (not in the first 20 s of a ride: the engine may still wait on the location question, and the whole ride would
      // fall back to the page's own alarm: review of the ADV bug hunt, 2026-12-17)
      // kept: the engine holds the minutes for when its ride starts (builds from the ADV bug hunt pass 4). Still not
      // started after 20 s (location turned off, the question left unanswered): the page's own alarm, and the engine
      // drops the wish so the two never ring together (Fable review, 2026-12-18).
      if (want && r && (!r.mins || r.kept)) {
        if (Date.now() - rideOnAt > 20e3) { naOff = true; if (r.kept) Promise.resolve(NA({ mins: 0 })).catch(() => {}); }
        return;
      }
      if (r && r.ringing && want && !alarm) ring();
      else if (r && !r.ringing && alarm && alarmEnd && alarmNative) alarmEnd(true);   // the rider moved on: the engine stopped ringing
    }, () => { naOff = true; });
  }
  if (NA0 && CAPS.addListener) { try { CAPS.addListener("TrailGps", "checkin", () => nativeSafe()); } catch {} }
  let LNtest = null;   // the phone test's stand-in
  const lnOf = () => LNtest || LN0;
  // One notification buzzed once, like any other (alex 2026-12-08, locked-phone test: "it might have vibrate like a
  // notification but not like a call"): it now comes again every 12 s for 2 minutes, until the rider answers or moves.
  const SAFE_NID = 713001, SAFE_N = 10, SAFE_GAP = 12e3;
  const safeIds = () => Array.from({ length: SAFE_N }, (_, i) => ({ id: SAFE_NID + i }));
  let safeCleared = false;
  let safeAt = 0, safePhone = "";   // when the phone's notification is set for; "on" or "off" (notifications not allowed)
  let safeBusy = Promise.resolve();
  function phoneSafe(ask = false) {
    const LN = lnOf();
    if (!LN) return safeBusy;
    safeBusy = safeBusy.then(async () => {
      try {
        const riding = safe.on && (isMoto() || (rideMoto && fed)) && window.tfRide && window.tfRide.riding();
        // Not riding: taken off, once a page load too (one set before the app was closed must not show later).
        if (!riding) { if (safeAt || !safeCleared) { safeAt = 0; safeCleared = true; await LN.cancel({ notifications: safeIds() }); } if (!ask) return; }
        let p = await LN.checkPermissions();
        if (/^prompt/.test(p.display) && ask) p = await LN.requestPermissions();   // only on the rider's own Turn on tap
        safePhone = p.display === "granted" ? "on" : /^prompt/.test(p.display) ? "ask" : "off";
        if (!riding || safePhone !== "on") return;
        if (naOf()) { if (safeAt) { safeAt = 0; await LN.cancel({ notifications: safeIds() }); } return; }   // the engine's alarm shows its own
        const due = moveAt + safe.mins * 60e3;
        if (due <= Date.now() && safeAt) return;   // already shown for this stop: once, not again every minute
        const at = Math.max(due, Date.now() + 5000);
        if (Math.abs(at - safeAt) < 60e3) return;
        const tr = (t) => (window.tfLang && window.tfLang.t ? window.tfLang.t(t) : t);
        const title = tr("Are you OK?"), body = tr(`You haven't moved for ${safe.mins} minutes. Open Trail Finder to answer or to text your contact.`);
        await LN.schedule({ notifications: safeIds().map((n, i) => ({ id: n.id, title, body,
          schedule: { at: new Date(at + i * SAFE_GAP), allowWhileIdle: true }, extra: { tfMotoSafe: 1 } })) });   // the same ids: they replace the ones before
        safeAt = at;
      } catch {}
    });
    return safeBusy;
  }
  // A ride starts or ends: the last ride's spot is forgotten (it was sent in the first minute of the next one: J5) and the
  // alarm is set on the phone at once, before the phone is locked (J3, 2026-12-17).
  window.addEventListener("tf:ride", (e) => {
    moveP = null; fixP = null; moveT = 0; moveAcc = 0; moveAt = Date.now();
    const on = !!(e.detail && e.detail.on), was = motoOn();
    const sp = (e.detail && e.detail.sport) || "";   // the sport the ride is recorded as (navigate.js), when it says so
    if (!on) fed = false;
    rideMoto = on && (sp ? sp === "moto" : isMoto() || rideMoto);
    if (on) { rideOnAt = Date.now(); naOff = false; }
    if ((was || rideMoto) && safe.on) watchSafe();
  });
  // With another sport open the ride's fixes don't come here (navigate.js gives them to Adventure moto's strip only), so
  // the alarm listens by itself until the ride ends or Adventure moto is back: with none it would ring on a moving rider.
  let sideWatch = null;
  function sideFix() {
    const want = safe.on && rideMoto && !fed && !isMoto() && !!navigator.geolocation;
    if (want && sideWatch == null) { moveAt = Date.now(); sideWatch = navigator.geolocation.watchPosition((p) => noteMove([p.coords.latitude, p.coords.longitude], p.coords.accuracy), () => {}, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }); }
    else if (!want && sideWatch != null) { navigator.geolocation.clearWatch(sideWatch); sideWatch = null; }
  }
  function watchSafe() {
    clearInterval(safeTimer); safeTimer = 0;
    sideFix();
    if (!safe.on || !motoOn()) { phoneSafe(); nativeSafe(); return; }
    const tick = () => {
      const riding = window.tfRide && window.tfRide.riding();
      if (!riding) naOff = false;   // the next ride asks the engine again
      nativeSafe();
      if (!riding) { moveAt = Date.now(); phoneSafe(); if (alarm === -1 && alarmEnd) alarmEnd(); return; }
      phoneSafe();
      if (!naOf() && !alarm && !waitingFix() && Date.now() - moveAt > safe.mins * 60e3) ring();
    };
    safeTimer = setInterval(tick, 15000);
    tick();
  }
  // No connection when the 2 minutes run out (alex 2026-12-08, testing the alarm: "i dont think we should send anything
  // if we lose signal"): no text opens by itself, since it could not go out. The ring stops and the screen stays, with
  // Text now and Call 911 still there.
  // The number for where the rider is, not for where the map was left (a map moved to Japan showed 110 on a ride in BC).
  const sosTel = () => { if (!window.tfSOS) return "911"; const y = fixP || (window.tfYouNow && window.tfYouNow()); return (y ? window.tfSOS(y.lat == null ? y[0] : y.lat, y.lat == null ? y[1] : y.lon) : window.tfSOS()).tel; };
  function ring(secs = 120) {
    let left = secs, ctx = null, beep = 0;
    const el = document.createElement("div");
    el.className = "mt-alarm"; el.setAttribute("role", "alertdialog");
    el.innerHTML = `<h2>Are you OK?</h2><p>You haven't moved for ${safe.mins} minutes.</p><div class="count" id="mtAlarmLeft">${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}</div>
      <button type="button" class="big" data-ok>I'm OK</button><p data-wait>No answer and a text to ${esc(safe.name || "your contact")} opens with where you are.</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center"><button type="button" class="sec" data-help>Text now</button>${((n) => `<a href="tel:${n}">Call ${n}</a>`)(sosTel())}</div>`;
    document.body.append(el);
    const mine = !naOf();   // the engine's alarm is ringing: no beep from the page
    alarmNative = !mine;
    if (mine) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch {} }
    // iPhones have no navigator.vibrate (alex 2026-12-08, alarm test on his iPhone on silent: "i did not notice if it
    // vibraded"): in the apps the buzz comes from the phone itself (Haptics plugin, already in both apps).
    const tone = () => { if (navigator.vibrate) navigator.vibrate([400, 200, 400]); else if (HP0) { try { Promise.resolve(HP0.vibrate({ duration: 400 })).catch(() => {}); } catch {} } if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; g.gain.value = 0.25; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.35); };
    const end = (moved) => { clearInterval(alarm); alarm = null; alarmEnd = null; clearInterval(beep); el.remove(); try { ctx && ctx.close(); } catch {} moveAt = Date.now(); phoneSafe(); if (moved !== true) nativeSafe(true); };   // answered: the phone's repeats left move forward too
    alarmEnd = end;
    if (mine) { beep = setInterval(tone, 1500); tone(); }
    alarm = setInterval(() => {
      if (!mine && document.hidden) return;   // the engine is ringing with the phone locked: the 2 minutes count once the rider sees this
      left--; const m = el.querySelector("#mtAlarmLeft"); if (m) m.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
      if (left > 0) return;
      if (navigator.onLine) { end(!mine); sendWhere(true); return; }   // the engine's alarm rings on until the rider answers or moves
      clearInterval(alarm); alarm = -1; clearInterval(beep); try { ctx && ctx.close(); } catch {} ctx = null;   // alarm stays set: no second ring over this screen
      if (m) m.remove();
      const w = el.querySelector("[data-wait]"); if (w) w.textContent = "No connection: no text was opened, since it may not send from here.";
    }, 1000);
    el.querySelector("[data-ok]").onclick = end;
    el.querySelector("[data-help]").onclick = () => { end(); sendWhere(true); };
  }

  // ---------- ADV routes across Canada ----------
  // A list of known adventure routes in every province and territory (data/moto-routes.json, gathered from the
  // riders' route guides, traced on OpenStreetMap roads), sorted by distance from you, with the ones that suit your
  // bike first. One opens on the map; "Plan it" makes it your route, with turns, surfaces and gas for your bike.
  // In region folders (alex: "grouped in region folders, with all the info for each"): regions:[{id, n}] in display
  // order, and on each route its region, desc, hi[], hard, water, ferries[], permits, best, stops[], camps[], photo, links[].
  let trips = null, tripsLoading = null, tripRegions = [], tripFit = true, tripOpen = null, tripFolders = null;
  const tripLayer = L.layerGroup(); allMoto.push(tripLayer);
  const loadTrips = () => tripsLoading || (tripsLoading = (window.tfFrDesc || ((n, p) => p))("moto-routes", getJ("data/moto-routes.json", 20000)).then((j) => { tripRegions = j.regions || []; return (trips = (j.routes || []).filter((t) => t && t.n && t.start)); }).catch(() => { tripsLoading = null; trips = null; return null; }));
  const tripFits = (t, b) => (t.grade || 2) <= capOf(b) && (!t.bikes || !t.bikes.length || t.bikes.includes(b.type) || (t.grade || 2) <= capOf(b) - 1);
  const tripLine = (t) => (typeof t.line === "string" ? decode6(t.line) : Array.isArray(t.line) ? t.line : [t.start, t.end].filter(Boolean));
  async function openTrips() {
    const el = $("mtTrips");
    toPanel();
    el.hidden = false;
    el.innerHTML = `<header>${svg(IC.trips)}<h3>ADV routes</h3><button type="button" class="mt-x" data-back-close aria-label="Close">${svg(IC.x, 16)}</button></header><p class="mt-note">Loading…</p>`;
    el.querySelector(".mt-x").onclick = closeTrips;
    showCard(el);
    await loadTrips();
    renderTrips();
  }
  function closeTrips() { $("mtTrips").hidden = true; tripOpen = null; tripLayer.clearLayers(); }
  function renderTrips() {
    const el = $("mtTrips"), b = cur();
    if (el.hidden) return;
    if (!trips) { el.innerHTML = `<header>${svg(IC.trips)}<h3>ADV routes</h3><button type="button" class="mt-x" data-back-close aria-label="Close">${svg(IC.x, 16)}</button></header><p class="mt-note">The route list isn't here yet: it comes with the next update.</p>`; el.querySelector(".mt-x").onclick = closeTrips; return; }
    const at = you ? [you.lat, you.lon] : (() => { const c = map.getCenter(); return [c.lat, c.lng]; })();
    let list = trips.map((t) => ({ t, d: kmBetween(at, t.start), fit: tripFits(t, b) }));
    if (tripFit) list = list.filter((x) => x.fit);
    list.sort((x, y) => x.d - y.d);
    const g = (t) => { const f = fitOf(t.grade || 2, capOf(b)); return `<span class="mt-g" style="--c:${(t.grade || 2) === 1 ? "#495057" : FIT[f][1]}">${t.grade || 2}</span>`; };
    const open = tripOpen && trips.find((t) => t.id === tripOpen);
    // Folders in the file's order, then any region it doesn't name; the one with the route nearest you is open.
    const regs = [...tripRegions, ...[...new Set(trips.map((t) => t.region || ""))].filter((id) => !tripRegions.some((r) => r.id === id)).map((id) => ({ id, n: id ? id.replace(/-/g, " ") : "Other routes" }))];
    const byReg = regs.map((r) => ({ r, l: list.filter((x) => (x.t.region || "") === r.id) })).filter((x) => x.l.length);
    // The folders go nearest first (alex's pick 2026-12-08: a rider in Quebec scrolled past six BC folders): nearest the
    // rider, or with location off nearest the map's centre (the distance the list shows; pre-launch check 2026-12-11: a
    // rider in Quebec with location off still saw BC first).
    byReg.sort((x, y) => x.l[0].d - y.l[0].d);
    if (!tripFolders && byReg.length) tripFolders = new Set([byReg.slice().sort((x, y) => x.l[0].d - y.l[0].d)[0].r.id]);
    const row = ({ t, d }) => `<li style="--c:${FIT[fitOf(t.grade || 2, capOf(b))][1]}"><button type="button" class="mt-go" data-trip="${esc(t.id)}"><b>${g(t)}${esc(t.n)}</b><small>${esc((t.prov || "").toUpperCase())} · ${fmtKm(t.km || 0)}${t.dirtPct != null ? ` · ${t.dirtPct}% dirt` : ""}${t.best || t.season ? ` · ${esc(t.best || t.season)}` : ""}</small><em>${fmtKm(d)}</em></button></li>`;
    el.innerHTML = `<header>${svg(IC.trips)}<h3>ADV routes</h3>${window.tfTutorials && window.tfTutorials.has ? window.tfTutorials.button("moto-adv-routes", "Watch how it works", { small: true }) : ""}<button type="button" class="mt-x" data-back-close aria-label="Close">${svg(IC.x, 16)}</button></header>
      ${open ? tripHtml(open, b)
      : `<div class="mt-chips"><button type="button" data-fit class="${tripFit ? "on" : ""}">Fits my bike</button><span class="mt-note" style="align-self:center">${list.length} of ${trips.length} routes</span></div>
        ${byReg.length ? byReg.map(({ r, l }) => `<details class="mt-fold mt-reg" data-reg="${esc(r.id)}"${tripFolders.has(r.id) ? " open" : ""}><summary>${svg(IC.trips, 14)} ${esc(r.n)} <small>${l.length} · ${fmtKm(l[0].d)} away</small></summary><ul class="mt-list">${l.map(row).join("")}</ul></details>`).join("")
        : `<p class="mt-note">${tripFit ? "None fit your bike: turn off Fits my bike to see them all." : "No routes here."}</p>`}
        <p class="mt-note">The grade is for the roughest part, coloured for ${whose(b).replace(/'s$/, "")}. Distance is from ${you ? "you" : "the map's centre"} to the start.</p>`}`;
    el.querySelectorAll("details[data-reg]").forEach((x) => x.addEventListener("toggle", () => { if (x.open) tripFolders.add(x.dataset.reg); else tripFolders.delete(x.dataset.reg); }));
    el.querySelector(".mt-x").onclick = closeTrips;
    const fb = el.querySelector("[data-fit]"); if (fb) fb.onclick = () => { tripFit = !tripFit; renderTrips(); };
    el.querySelectorAll("[data-trip]").forEach((x) => (x.onclick = () => showTrip(x.dataset.trip)));
    const pb = el.querySelector('[data-t="plan"]'); if (pb) pb.onclick = () => planTrip(open);
    const bb = el.querySelector('[data-t="back"]'); if (bb) bb.onclick = () => { tripOpen = null; tripLayer.clearLayers(); renderTrips(); };
    if (open) cardDrawn("adv", el, open);
    // Its road's own report site, if it has one (road-reports.js; today the Hurley).
    if (open) loadRR().then((R) => { const box = tripOpen === open.id && el.querySelector("[data-roadnote]"); if (R && R.noteFill && box) R.noteFill(box, { route: open.id }); });
  }
  // One route with all it has: photo, what it is, highlights, the hardest part, water, ferries, permits, best months,
  // gas stops (gaps longer than your range in red) and camps along it, trip reports.
  // Outside a route's usual months ("Jun-Sep" in the routes file) the card leads with that, and the grade line loses its
  // green (ADV review 2026-12-08: the Hurley's card in December led with a green "Within your bike's grade").
  const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  function offSeason(t, now = new Date()) {
    const m = /^([A-Za-z]{3})\w*\s*-\s*([A-Za-z]{3})/.exec(t.season || "");
    if (!m) return false;
    const a = MON.indexOf(m[1].toLowerCase()), z = MON.indexOf(m[2].toLowerCase()), k = now.getMonth();
    if (a < 0 || z < 0) return false;
    return a <= z ? k < a || k > z : k < a && k > z;
  }
  function tripHtml(t, b) {
    const f = fitOf(t.grade || 2, capOf(b)), gap = t.fuelGap, use = usable(b), off = offSeason(t);
    const sec = (title, body) => (body ? `<div class="mt-tsec"><b>${title}</b>${body}</div>` : "");
    const ul = (items) => (items && items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>` : "");
    const stops = (t.stops || []).slice().sort((x, y) => x.km - y.km);
    const stopRows = stops.map((s, i) => { const gp = i ? s.km - stops[i - 1].km : 0; return `<li${gp > use ? ' class="far"' : ""}><i>km ${Math.round(s.km)}</i> ${esc(s.n || "Gas")}${s.at ? ` · ${esc(s.at)}` : ""}${s.c > 1 ? ` · ${s.c} stations` : ""}${gp > use ? ` <b>${fmtKm(gp)} since the last gas</b>` : ""}</li>`; });
    const photo = t.photo && t.photo.img ? `<figure class="mt-tphoto"><img src="${esc(t.photo.img)}" alt="${esc(t.n)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()">${t.photo.page ? `<figcaption><a href="${esc(t.photo.page)}" target="_blank" rel="noopener">${t.photo.by ? `Photo: ${esc(t.photo.by)}, ${esc(t.photo.lic || "")}, Wikimedia Commons` : "Photo: Wikimedia Commons"}</a></figcaption>` : ""}</figure>` : "";
    return `${photo}<p><b>${esc(t.n)}</b></p>
      <div class="mt-stats"><div><b>${fmtKm(t.km || 0)}</b><span>${t.loop ? "loop" : "distance"}</span></div><div><b>${t.dirtPct != null ? t.dirtPct + "%" : "…"}</b><span>dirt</span></div><div><b style="color:${(t.grade || 2) === 1 || (off && f === "ok") ? "#495057" : FIT[f][1]}">${t.grade || 2} of 5</b><span>grade</span></div><div><b>${gap ? fmtKm(gap) : "…"}</b><span>longest no gas</span></div></div>
      ${off ? `<div class="mt-warn hard" data-offseason><b>Outside this route's usual season (${esc(t.season)}).</b> Snow or a seasonal closure is likely on it now. An estimate from the route's notes, not a live report.</div>` : ""}
      <div class="mt-warn ${f === "ok" ? (off ? "info" : "ok") : f === "hard" ? "hard" : ""}"><b>${esc(FIT[f][0])}</b> (${esc(GRADES[t.grade || 2][0].toLowerCase())}).${gap && gap > use ? ` <b>${fmtKm(gap)} with no mapped gas</b> is more than ${yourEst()} ${use} km range.` : ""}</div>
      ${t.desc ? `<p style="font-size:.86rem;margin:2px 0">${esc(t.desc)}</p>` : ""}
      ${sec("Best months", t.best || t.season ? `<p>${esc(t.best || t.season)}${t.season && t.best && t.season !== t.best ? ` (usually open ${esc(t.season)})` : ""}</p>` : "")}
      ${sec("Highlights", ul((t.hi || []).map(esc)))}
      ${sec("Hardest part", t.hard ? `<p>${esc(t.hard)}</p>` : "")}
      ${sec("Water crossings", `<p>${t.water ? esc(t.water) : "None known."}</p>`)}
      ${sec("Ferries", t.ferries && t.ferries.length ? ul(t.ferries.map(esc)) : t.ferry ? "<p>It takes a ferry.</p>" : "<p>None.</p>")}
      ${sec("Permits and passes", t.permits ? `<p>${esc(t.permits)}</p>` : "")}
      ${t.notes ? sec("Road notes", `<p>${esc(t.notes)}</p>`) : ""}
      <div data-roadnote></div>
      ${stops.length ? `<details class="mt-fold"><summary>${svg(IC.fuel, 14)} Gas on the way (${stops.length})</summary><ul class="mt-stops">${stopRows.join("")}</ul></details>` : ""}
      ${t.camps && t.camps.length ? `<details class="mt-fold"><summary>${svg(IC.camp, 14)} Camping on the way (${t.camps.length})</summary><ul class="mt-stops">${t.camps.slice().sort((x, y) => x.km - y.km).map((c) => `<li><i>km ${Math.round(c.km)}</i> ${esc(c.n)}</li>`).join("")}</ul></details>` : ""}
      ${t.links && t.links.length ? sec("Trip reports and guides", ul(t.links.filter((l) => /^https?:/.test(l.u || "")).map((l) => `<a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.t || l.u)}</a>`))) : ""}
      <div class="mt-row"><button type="button" class="mt-pill go" data-t="plan">${svg(IC.plan, 16)}Plan it for my bike</button><button type="button" class="mt-pill" data-t="back">All routes</button>${t.src ? `<a class="mt-pill" href="${esc(t.src)}" target="_blank" rel="noopener">Source</a>` : ""}</div>`;
  }
  function showTrip(id) {
    const t = trips && trips.find((x) => x.id === id); if (!t) return;
    tripOpen = id; tripLayer.clearLayers();
    const ll = tripLine(t);
    if (ll.length > 1) {
      tripLayer.addLayer(L.polyline(ll, { renderer: lineRenderer, color: "#fff", weight: 8, interactive: false }));
      tripLayer.addLayer(L.polyline(ll, { renderer: lineRenderer, color: "#7048e8", weight: 4.5, dashArray: "10 6", interactive: false }));
      map.fitBounds(L.latLngBounds(ll).pad(0.1));
    } else map.setView(t.start, 10);
    renderTrips(); showCard($("mtTrips"));
  }
  // The route's own line, as up to 14 stops along it, so the router follows it and adds turns, surfaces and gas.
  function planTrip(t) {
    if (!t) return;
    const ll = tripLine(t);
    if (ll.length < 2) return;
    const cum = [0]; for (let i = 1; i < ll.length; i++) cum.push(cum[i - 1] + kmBetween(ll[i - 1], ll[i]));
    const total = cum[cum.length - 1], n = Math.min(14, Math.max(2, Math.round(total / 40) + 1)), pts = [];
    for (let k = 0; k < n; k++) { const want = (total * k) / (n - 1); let i = cum.findIndex((c) => c >= want); if (i < 0) i = ll.length - 1; pts.push([+ll[i][0].toFixed(5), +ll[i][1].toFixed(5)]); }
    // A search, a Day ride's stops or go-arounds from the plan before stayed on this one (ADV bug hunt V8, 2026-12-25).
    stopPlans(); avoidMine = []; store.set("motoAvoid", avoidMine);
    planPts = t.loop ? pts.slice(0, -1) : pts; planLoop = !!t.loop; planStyle = "dirt";
    store.set("motoPlan", planPts); store.set("motoLoop", planLoop); store.set("motoStyle", planStyle);
    route = null;
    closeTrips();
    // The name goes on this trip's own route, not on another one planned or opened meanwhile.
    drawWaypoints(); renderRoute(true); buildRoute().then((r) => { if (r && route === r) { r.name = t.n; r.nameOf = null; renderRoute(); } });
    showCard($("mtRoute"));
  }

  // ---------- a ride typed in plain words (Ask, ask.js) ----------
  // alex 2026-11-17: "one you click on plan a route i want to see the same ask box as skiing so the user can tell the
  // app what ride they want to do". Ask reads the words (start, places on the way, finish, loop, length, dirt or
  // paved) and finds the places; here they become the route points and the style. A loop with only a start and a length
  // ("200 km dirt loop from Kamloops") gets two points on the way: mapped gas stations (and, for Most dirt, campsites
  // and BC rec sites, which sit on forest roads), picked so the loop comes out about that long. Another loop picks other
  // ones. The router then plans it the same as tapped points: the rider checks it and decides.
  // alex 2026-11-30: a 4 h loop came out at 12 h. Straight-line triangles don't fit mountain roads, so each pair of
  // points is now checked with the router, up to 5 times, and the closest to the length or the riding time asked is kept.
  let askLoop = null, askSeq = 0;   // { at, name, km, h, turn, kinds }
  const hLabel = (h) => (h % 1 ? fmtH(h * 3600) : `${h} h`);
  async function loopVias(o) {
    // What it is doing, in words that change (ADV review B8, 2026-12-08: the same line for 12 s read as stuck).
    const say = (t) => { try { if (o.say) o.say(t); } catch {} };
    say("Reading the gas stations and campsites around your start…");
    await Promise.all([loadPts("fuel"), loadPts("camp")].map((x) => Promise.resolve(x).catch(() => {})));
    const t0 = Date.now();
    const S = o.at, H = o.h || 0, want = H || o.km;
    if (!want) return null;
    const val = (r) => (H ? r.time / 3600 : r.km), off = (v) => Math.abs(Math.log(Math.max(0.01, v) / want));
    // About how far out the points can be: the length asked, or the time at a fast pace for the style.
    const reach = (H ? H * ({ dirt: 45, mix: 60, paved: 80 }[planStyle] || 60) : o.km) / 2, box = reach / 111.2 + 0.05;
    const inBox = (p) => Math.abs(p[0] - S[0]) < box && Math.abs(p[1] - S[1]) < box / Math.cos((S[0] * Math.PI) / 180);
    const brg = (p) => (Math.atan2((p[1] - S[1]) * Math.cos((S[0] * Math.PI) / 180), p[0] - S[0]) * 180 / Math.PI + 360) % 360;
    const ang = (x, y) => Math.abs(((x - y + 540) % 360) - 180);
    // Most dirt: campsites and BC rec sites only (they sit on forest roads; gas stations are in towns and pulled a 4 h
    // dirt loop from Squamish through Vancouver, video filming 2026-11-30). Mix: both. Paved: gas stations. RV parks
    // are in towns too.
    const camps = planStyle === "paved" ? [] : campsAll().filter((p) => !/^rv\b/.test(String(p[3] || ""))).filter(inBox);
    // Few campsites in reach (outside BC, or rec sites not loaded yet): gas stations too, so a loop can still be made.
    let cs = [...(planStyle === "dirt" && camps.length >= 12 ? [] : listOf("fuel").filter(inBox).map((p) => ({ p, k: "gas" }))), ...camps.map((p) => ({ p, k: "camp" }))]
      .map((c) => { const ll = [c.p[0], c.p[1]]; return { ...c, ll, r: kmBetween(S, ll), b: brg(ll) }; })   // Leaflet takes [lat, lon] only
      .filter((c) => c.r > 3);
    if (cs.length > 150) { const st = Math.ceil(cs.length / 150); cs = cs.filter((_, i) => i % st === 0); }
    // The router's own time (or length) from the start to each point, 25 at a time. A point whose nearest road is more
    // than 400 m away, or that it finds no road to, is left out (many campsites are reached on foot: Garibaldi Lake,
    // Elfin Lakes, Russet Lake). With no answer at all, the points stay, guessed from their distance. One call at a
    // time (the public route server asks for about one a second), and only points within its 150 km limit: points
    // further out (long loops) stay, guessed from their distance.
    const mv = (x) => (H ? x.time / 3600 : x.distance);
    const near = cs.filter((c) => c.r < 140), kept = cs.filter((c) => c.r >= 140);
    let i = 0;
    for (; i < near.length && Date.now() - t0 < 30000; i += 25) {
      const part = near.slice(i, i + 25);
      say(`Measuring the roads to ${near.length} stops: ${Math.round((100 * i) / near.length)}%`);
      const r = await postJ(`${VALHALLA}/sources_to_targets`, { sources: [{ lat: S[0], lon: S[1] }], targets: part.map((c) => ({ lat: c.ll[0], lon: c.ll[1] })), costing: "motorcycle", costing_options: { motorcycle: costing() } }, 20000).catch(() => null);
      const row = r && r.sources_to_targets && r.sources_to_targets[0];
      kept.push(...part.filter((c, j) => {
        const x = row && row[j]; if (!row) return true;
        if (!x || x.time == null) return c.r > 70;   // no answer: no road to it, or past the server's 150 km by road (kept, guessed, for long loops)
        if (Number.isFinite(x.end_lat) && Number.isFinite(x.end_lon) && kmBetween(c.ll, [x.end_lat, x.end_lon]) > 0.4) return false;
        c.t = mv(x); return true;
      }));
    }
    kept.push(...near.slice(i));   // not asked in time: guessed from their distance
    cs = kept;
    // Pairs of points that make a loop (not both the same way from the start). Their loop, estimated: the router's way
    // out to each, and between them at the pace of those two (time or length per km of straight line). A point with no
    // answer gets the pace the router gave elsewhere.
    let k = 1.3 / (H ? { dirt: 30, mix: 45, paved: 60 }[planStyle] || 45 : 1), corr = 1;
    const est = (a, b) => {
      const pa = a.t != null ? a.t / Math.max(1, a.r) : k, pb = b.t != null ? b.t / Math.max(1, b.r) : k;
      return (a.t != null ? a.t : k * a.r) + (b.t != null ? b.t : k * b.r) + ((pa + pb) / 2) * kmBetween(a.ll, b.ll);
    };
    // Free and rec sites sit on forest roads more often than campgrounds with a fee (BC rec sites: "12 sites").
    const wild = (c) => (/\bfree\b|\bbasic\b|\d+ sites?$/.test(String(c.p[3] || "")) ? 1 : 0);
    const pairs = [];
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j], g = ang(a.b, b.b);
      if (g < 25 || g > 150 || Math.min(a.r, b.r) < 0.35 * Math.max(a.r, b.r)) continue;   // not one point next to the start (an out and back)
      pairs.push({ a, b, guess: (a.t == null) + (b.t == null), wild: planStyle === "dirt" ? wild(a) + wild(b) : 0, mid: (a.b + ((((b.b - a.b) + 540) % 360) - 180) / 2 + 360) % 360 });
    }
    if (!pairs.length) return null;
    const score = (p, th) => off(corr * est(p.a, p.b)) + p.guess * 0.08 - p.wild * 0.12 + (th == null ? 0 : ang(p.mid, th) / 240);
    // First pairs facing different ways, so Another loop gives another loop.
    const seeds = [];
    for (const p of pairs.slice().sort((x, y) => score(x) - score(y))) { if (o.skip && o.skip.some((q) => kmBetween(q, p.a.ll) < 0.2 || kmBetween(q, p.b.ll) < 0.2)) continue; if (seeds.length >= 6) break; if (!seeds.some((q) => ang(q.mid, p.mid) < 60)) seeds.push(p); }
    // How good a loop is: how far from the time or length asked, and for Most dirt, a share of dirt under a third counts
    // against it (the surfaces from the router's own map, the same as the route's card).
    const dirtOf = async (r) => {
      if (planStyle !== "dirt") return null;
      // In pieces of about 100 km (the route server matches shorter lines only), asked together.
      const parts = [];
      let from = 0, run = 0;
      for (let i = 1; i < r.line.length; i++) { run += kmBetween(r.line[i - 1], r.line[i]); if (run >= 100 || i === r.line.length - 1) { parts.push(r.line.slice(from, i + 1)); from = i; run = 0; } }
      const got = await Promise.all(parts.map((pts) => postJ(`${VALHALLA}/trace_attributes`, { encoded_polyline: encode6(pts), shape_match: "walk_or_snap", costing: "motorcycle",
        filters: { attributes: ["edge.length", "edge.unpaved", "edge.use"], action: "include" } }, 30000).catch(() => null)));
      let d = 0, t = 0;
      for (const at of got) for (const e of (at && at.edges) || []) { t += e.length || 0; if (e.unpaved || e.use === "track") d += e.length || 0; }
      return t ? d / t : null;
    };
    // Dirt unknown (the router couldn't read the surfaces): counted as little, so it never wins on that alone.
    const fit = (x) => off(val(x.r)) + (planStyle === "dirt" ? Math.max(0, 0.33 - (x.dirt != null ? x.dirt : 0.1)) * 2 : 0);
    if (!seeds.length) return null;
    let w = seeds[o.turn % seeds.length], best = null, answered = false, busy = 0;
    const tried = [], bad = new Set(cs.filter((c) => o.skip && o.skip.some((q) => kmBetween(q, c.ll) < 0.2))), fixes = [];
    let th = w.mid;
    // A time limit (moto loop check 2026-12-01: a slow route server held a 4 h loop from Whistler for minutes): after
    // 40 s the best loop so far is kept, and after 75 s the search stops.
    const late = () => Date.now() - t0 > (best ? 40000 : 75000);
    for (let n = 0; n < 7 && w && !late(); n++) {
      tried.push(w);
      say(best ? `Closest so far: ${H ? fmtH(best.r.time) : fmtKm(best.r.km)}. Trying loop ${tried.length} for one nearer to ${H ? hLabel(H) : fmtKm(o.km)}…` : `Trying loop ${tried.length}…`);
      try {
        const e = est(w.a, w.b), r = await routeOnce([S, w.a.ll, w.b.ll, S], o.excl || [], null);
        answered = true;
        // A point the route passes more than 1 km from (no road to it), or a loop that takes a ferry: not used again.
        const far = [w.a, w.b].filter((c) => { let m = Infinity; for (let i = 0; i < r.line.length; i += 3) m = Math.min(m, kmBetween(c.ll, r.line[i])); return m > 1; });
        far.forEach((c) => bad.add(c));
        if (r.ferry) { bad.add(w.a); bad.add(w.b); }
        if (!far.length && !r.ferry) {
          const x = { w, r, dirt: await dirtOf(r) };
          if (!best || fit(x) < fit(best)) best = x;
          if (fit(x) < 0.17) break;   // within about 15%, and dirt enough
          fixes.push(Math.log(val(r) / e)); corr = Math.exp(fixes.reduce((p, q) => p + q, 0) / fixes.length);   // the estimates, corrected by what the router said
        }
      } catch (err) {
        const m = String(err && err.message);
        if (/HTTP 429/.test(m) && busy++ < 2) { await new Promise((ok) => setTimeout(ok, 1500)); n--; tried.pop(); continue; }   // busy: the same pair again
        if (!/HTTP 400/.test(m)) break;   // no road to a point (400): the next pair; slow or down: stop
        answered = true;
      }
      // The next pair: the closest to what's asked, the same way, not one already tried. Three tries with no good
      // loop that way: any way.
      if (n === 2 && (!best || fit(best) > 0.3)) th = null;
      let nx = null, bs = Infinity;
      for (const p of pairs) {
        if (bad.has(p.a) || bad.has(p.b)) continue;
        if (tried.some((t) => kmBetween(t.a.ll, p.a.ll) + kmBetween(t.b.ll, p.b.ll) < Math.max(3, 0.06 * (t.a.r + t.b.r + kmBetween(t.a.ll, t.b.ll))))) continue;
        const sc = score(p, th); if (sc < bs) { bs = sc; nx = p; }
      }
      w = nx;
    }
    if (!best) return answered ? null : { down: true };   // every loop tried missed a point or took a ferry, or no answer at all
    return { pts: [best.w.a, best.w.b] };
  }

  async function planAsk(o) {
    toPanel();
    // A typed loop: the risk note first, not after the search (ADV review 2026-12-08: it was asked 13 s later, once the
    // loop was found). Before anything is changed, so a "no" leaves the route that is showing as it was.
    if (o.loop && (o.pts || []).length === 1 && (o.km || o.h) && window.tfRiskOk && !(await window.tfRiskOk("route"))) return;
    if (o.style && STYLES[o.style]) { planStyle = o.style; store.set("motoStyle", planStyle); }
    planLoop = !!o.loop; store.set("motoLoop", planLoop);
    const pts = (o.pts || []).map((x) => { const q = [+x.ll[0].toFixed(5), +x.ll[1].toFixed(5)]; if (x.name) { wpNames.set(wpKey(q), x.name); wpGiven.add(wpKey(q)); } return q; });
    if (!pts.length) return;
    stopPlans();   // a plan already on its way came back over the new one (ADV bug hunt V9, 2026-12-25)
    route = null; avoidMine = []; store.set("motoAvoid", avoidMine);
    dayStops = o.stops && o.stops.length ? { at: pts[0], list: o.stops, title: o.title || "" } : null;
    const seq = ++askSeq;   // a newer ask or Clear while the loop is being picked wins
    if (planLoop && pts.length === 1 && (o.km || o.h)) {
      planPts = pts; drawWaypoints(); routeErr = ""; $("mtRoute").hidden = false; offProg = "Picking points on the way for your loop…"; renderRoute(true); showCard($("mtRoute"));
      const v = await loopVias({ at: pts[0], km: o.km || 0, h: o.h || 0, turn: o.turn || 0, excl: o.excl, skip: o.skip, say: (t) => { if (seq === askSeq) { offProg = t; renderRoute(true); } } });
      if (seq !== askSeq) return;
      offProg = "";
      if (v && v.down) { routeErr = "The route server didn't answer. Check your signal and try again."; setPlanning(true); renderRoute(); return; }
      if (!v) { routeErr = `No ${planStyle === "dirt" ? "campsites or rec sites" : planStyle === "mix" ? "gas stations or campsites" : "gas stations"} reached by road in the right places for a loop of about ${o.h ? hLabel(o.h) : `${Math.round(o.km)} km`} from here: tap the map where you want to go.`; setPlanning(true); renderRoute(); return; }
      v.pts.forEach((x) => { const q = [+x.p[0].toFixed(5), +x.p[1].toFixed(5)]; if (!wpGiven.has(wpKey(q))) wpNames.set(wpKey(q), realName(x.p[2]) || (x.k === "gas" ? "Gas station" : "Campsite")); pts.push(q); });
      askLoop = { at: pts[0], name: o.pts[0].name || "", km: o.km || 0, h: o.h || 0, turn: o.turn || 0, kinds: [...new Set(v.pts.map((x) => x.k))] };
    }
    planPts = pts;
    store.set("motoPlan", planPts);
    if (pts.length < 2) { drawWaypoints(); drawRoute(); setPlanning(true); map.setView(pts[0], Math.max(map.getZoom(), 10)); showCard($("mtRoute")); return; }
    if (planning) setPlanning(false);
    drawWaypoints(); drawRoute();
    map.fitBounds(L.latLngBounds(pts).pad(0.15));
    showCard($("mtRoute"));
    await buildRoute();
    // A picked loop that had to go around a closure (a fire perimeter, a closed forest road) can come out far longer
    // than asked (video filming 2026-11-30: 21 h for 4 h). Once: pick again, around those closures, without those points.
    const want = o.h || o.km, got = route && (o.h ? route.time / 3600 : route.km);
    if (askLoop && seq === askSeq && !o.excl && route && route.avoided && route.avoided.length && want && got && Math.abs(Math.log(got / want)) > Math.log(1.4)) {
      const excl = route.avoided.map((x) => x.p).filter(Boolean);
      return planAsk({ ...o, excl, skip: planPts.slice(1) });
    }
  }
  // On the route's card: what Ask did with the words, or the stops of a Day ride loop (moto-day.js).
  let dayStops = null;   // { at, title, list: [{ name, kind, ll, src, from }] }
  function stopsHtml() {
    if (!dayStops || !planPts.length || wpKey(planPts[0]) !== wpKey(dayStops.at)) return "";
    return `<div class="mt-asked"><span>${dayStops.title ? `<b>${esc(dayStops.title)}</b>. ` : ""}<span>Stops on this loop</span>:</span><ul class="mt-list">${dayStops.list.map((x) =>
      `<li><b>${esc(x.name)}</b><small><span>${esc(x.kind)}</span>${x.from ? ` · <span>${esc(x.from)}</span>` : ""}${x.src ? ` · <a href="${esc(x.src)}" target="_blank" rel="noopener">source</a>` : ""} · <button type="button" class="mt-link" data-ll="${x.ll[0]},${x.ll[1]}">Show</button></small></li>`).join("")}</ul></div>`;
  }
  function askedHtml(r) {
    if (dayStops) return stopsHtml();
    if (!askLoop || !planLoop || !planPts.length || wpKey(planPts[0]) !== wpKey(askLoop.at)) return "";
    const what = askLoop.kinds.length > 1 ? "a gas station or a campsite" : askLoop.kinds[0] === "camp" ? "a campsite" : "a gas station";
    // Riding time asked: compared with the router's time (an estimate). Far off: say so, it's the closest found.
    const tr = r.edges && trafficOf(r), sec = r.time + (tr ? tr.delay : 0);   // the same estimate as the card's riding time
    const asked = askLoop.h ? `${hLabel(askLoop.h)} of riding` : `${Math.round(askLoop.km)} km`, got = askLoop.h ? `about ${fmtH(sec)} of riding (estimate), ${fmtKm(r.km)}` : fmtKm(r.km);
    const ratio = askLoop.h ? sec / 3600 / askLoop.h : r.km / Math.max(1, askLoop.km), far = ratio < 0.75 || ratio > 1.33;
    return `<div class="mt-asked"><span>You asked for a loop of about ${asked}${askLoop.name ? ` from ${esc(askLoop.name)}` : ""}: this one is ${got}.</span> <span>${far
      ? `No loop closer to that was found through ${planStyle === "dirt" ? "mapped campsites and rec sites" : what === "a gas station" ? "mapped gas stations" : "mapped gas stations and campsites"} here: this is the closest. Drag points 1 and 2, try another, or tap the map to plan your own.`
      : `Points 1 and 2 are each ${what} the app picked to make the loop that long. Drag them, or try another.`}</span>
      <div class="mt-row"><button type="button" class="mt-pill" data-r="reloop">${svg(IC.loop, 16)}Another loop</button></div></div>`;
  }

  // ---------- for other scripts ----------
  window.tfMoto = {
    crown3d: () => crown3d(),   // native-fishing.js: Crown land in native 3D (K5)
    spot(lat, lon) { setSpot(lat, lon, "tap"); spotUp(); },   // a shared spot (ski-points.js #pin=)
    rideInfo,
    openLog,
    openTrip: async (id) => { await openTrips(); showTrip(id); },   // Ask in plain words (ask.js): one ADV route
    safeOn: () => (safe.on ? safe.mins : 0),   // the Ride page's Check-in alarm row (index.html): minutes when on
    naTest: (fn) => { NAtest = fn; naOff = false; return nativeSafe(); },   // the phone test: the app's own alarm engine
    old511Html,
    closuresTest: (c, line) => closuresHtml({ avoided: [], closures: c, line }),   // the phone test: the route check's card for a made-up answer
    rideFix,
    smsTest: (fn) => { smsTest = fn; },   // the phone test: the text the check-in alarm opens
    whereTest: () => whereText(),   // the phone test: Send my location's text
    liveTest: (box) => { liveCache.clear(); return roadLive(L.latLngBounds(box)); },   // the phone test: the 511 read for a box, read afresh
    ringTest: (secs) => { if (!alarm) ring(secs); },   // the phone test: the alarm screen with a short wait
    safeTest: (ln, on) => { if (LNtest !== ln) safeAt = 0; LNtest = ln; if (on) safe = { ...safe, ...on }; return phoneSafe(); },   // the phone test: the phone's own notification
    hub(what) {   // index.html's phone pages: Plan a moto route, saved routes, my bikes, my rides
      if (what === "plan") { const t = document.querySelector('#tabbar [data-nav="moto"]'); if (t) t.click(); setPlanning(true); }
      else if (what === "routes") { const t = document.querySelector('#tabbar [data-nav="moto"]'); if (t) t.click(); openSaved(); }
      else if (what === "bike") openBikes();
      else if (what === "safe") openSafe();
      else if (what === "send") sendWhere(false);
      else if (what === "log") openLog();
      else if (what === "trips") openTrips();
    },
    // The iPhone's native 3D map (native-moto.js): what web 3D draws for Moto (sync3d), as plain data. roads: the dirt
    // roads layer is on; road and track: their colours for your bike (the far tiles use the same two); ften: BC's forest
    // roads as a map image address; pts: always none (NativeMoto drew them as plain dots: the stops go as the flat map's
    // pins, native-pins.js). null outside Moto.
    // sent: native-moto.js sends it to a native map that draws Moto (its roads), so the flat map's roads are let go.
    native3d: (sent) => {
      if (!isMoto()) return null;
      if (sent && window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen()) {
        if (!natHooked && window.tfNative.on) { natHooked = true; window.tfNative.on("closed", natCheck); }
        if (!natRoads) { natRoads = true; natCheck(); }
        if (gl || glLoading) setTimeout(() => showRoads(isMoto() && shown.has("roads")), 0);
      }
      const cap = capOf(cur()), on = shown.has("roads");
      return { roads: on, road: FIT[fitOf(2, cap)][1], track: FIT[fitOf(3, cap)][1], ften: on ? ftenTiles(ftenSld()) : "",
        pts: [] };   // the stops go as the flat map's own pins (native-pins.js)
    },
  };
  // The Moto trip (moto-trip.js, on trip-core.js): the bikes, gas, camps, routes and cards it builds from.
  // A route as one of the trip's lines (ls: its points), and one line planned again here (turns, surfaces, Ride it).
  const planLine = (ll, name) => { planTrip({ n: name, line: ll }); };
  window.tfMoto.trip = {
    routeTitle,   // the phone test: a route's name on its card, in French
    ACC, svg, IC, TYPES, TIRES, SKILL, GRADES, RESERVE, rangeOf, usable, capOf, fitOf, loadModels, typeOfKg, kmBetween, fmtKm, realName, PT,
    bikes: () => bikes.slice(), myBike: () => bike(),
    fuelReady: () => listOf("fuel").length > 0,
    fuelPlan: (line) => (line && line.length > 1 ? fuelPlan({ line }) : null),
    // Campsites and BC rec sites near ll (the map's data: all of Canada for campsites, rec sites once the map has been there).
    sleepable: (p) => notHut(p),   // not a hut or a walk-in site (those are reached on foot)
    campsNear: (ll, km, n = 12) => nearest(campsAll(), ll[0], ll[1], n, km).map(([d, p]) => ({ d, p })),
    kindLine,
    routeItem: () => (route && route.line && route.line.length > 1 ? { name: route.name || "My adventure route", ls: [route.line], km: route.km, time: route.time } : null),
    advItem: (t) => { const ll = tripLine(t); return ll.length > 1 ? { rid: "adv:" + t.id, name: t.n, label: `grade ${t.grade || 2}`, ls: [ll] } : null; },
    advRoutes: () => loadTrips(),
    placeWord, roadWord, whose: () => whose(cur()),
    offSeason, cardOf: (t) => tripHtml(t, cur()),   // the phone test: a route's card outside its months
    openAdv: async (id) => { toPanel(); await openTrips(); showTrip(id); },
    planLine: (ll, name) => { toPanel(); planLine(ll, name); },
    planAsk,   // Ask (ask.js): { pts: [{ ll, name }], style, loop, km }; Day ride (moto-day.js) adds stops and title
    // For Day ride (moto-day.js): the points lists, the router with a given style, surfaces, closures and heights.
    ptsOf: async (k) => { await Promise.resolve(loadPts(k)).catch(() => {}); return listOf(k); },
    routeStyled: (locs, style, excl, o) => routeOnce(locs, excl || [], null, { ...(o || {}), style: STYLES[style] ? style : planStyle }),   // excl: closures to go around, o.mainEnds (Day ride)
    // The router's riding time (s) from S to each point for a style, 25 at a time (null: no answer for that part), and how
    // far from the point its road ends (km): Day ride sizes its loops with these.
    timesTo: async (S, list, style, o = {}) => {   // o.calm: Day ride
      const ask = o.calm ? calmFor() : postJ;
      const was = planStyle; planStyle = STYLES[style] ? style : was;
      let co; try { co = costing(); } finally { planStyle = was; }
      const parts = [];
      for (let i = 0; i < list.length; i += 25) parts.push(list.slice(i, i + 25));
      return (await Promise.all(parts.map(async (part) => {
        const r = await ask(`${VALHALLA}/sources_to_targets`, { sources: [{ lat: S[0], lon: S[1] }], targets: part.map((p) => ({ lat: p[0], lon: p[1] })), costing: "motorcycle", costing_options: { motorcycle: co } }, 20000).catch(() => null);
        const row = r && r.sources_to_targets && r.sources_to_targets[0];
        return part.map((p, j) => { const x = row && row[j]; return (!row ? null : !x || x.time == null ? { t: null } : { t: x.time, off: Number.isFinite(x.end_lat) ? kmBetween(p, [x.end_lat, x.end_lon]) : 0 }); });
      }))).flat();
    },
    // The same to one point with a full route: the router's quick table answers "no way" for most points over about 100 km
    // of road, though there is one. null: no answer (signal).
    provOf: (lat, lon) => { if (!provPolys) loadProvs(); return provPolys ? provOf(lat, lon) : ""; },   // "" until the outlines are read
    wayTo: async (S, p, style) => {
      const was = planStyle; planStyle = STYLES[style] ? style : was;
      let co; try { co = costing(); } finally { planStyle = was; }
      try {
        const r = await postJ(`${VALHALLA}/route`, { locations: [S, p].map((q) => ({ lat: q[0], lon: q[1] })), costing: "motorcycle", costing_options: { motorcycle: co }, directions_type: "none" }, 12000);
        const l = decode6(r.trip.legs[0].shape);
        return { t: r.trip.summary.time, off: kmBetween(p, l[l.length - 1]) };
      } catch (e) { return /\b400\b/.test(e && e.message) ? { t: null } : null; }
    },
    // Day ride (Most dirt and Mix): the app's ADV routes this bike fits, with their lines.
    advFor: async () => (((await loadTrips()) || []).filter((t) => tripFits(t, cur())).map((t) => ({ id: t.id, n: t.n, pts: tripLine(t), dirtPct: t.dirtPct, src: t.src, season: t.season, desc: t.desc, ferry: !!(t.ferries && t.ferries.length) || !!t.ferry }))),
    closuresOf, routeNow: () => route, addPoint, openRoute, freshFires,   // the phone test (scripts/adv5/check.mjs)
    narrowOf, scAction,   // the phone test: a sidecar's routes go around paths and trails
    mvprFor, mvprOnDate,   // the phone test: BC motor vehicle closures by type and date
    campsOf: async () => { await Promise.resolve(loadPts("camp")).catch(() => {}); return campsAll(); },   // campsites and rec sites (Day ride's Most dirt)
    // Surfaces (OpenStreetMap through Valhalla) and closures along a routed loop: { pct (dirt %), longest, closures }.
    checkLoop: async (r, locs, o = {}) => {   // o.calm: Day ride, several loops in a row
      closureData(r); roadLive(L.latLngBounds(r.line)).catch(() => {});   // asked now, kept for closuresOf: not after the surfaces
      const ed = await edgesOf(r.line, r.legAt, locs, o.calm ? calmFor() : postJ).catch(() => ({ edges: null, line: r.line }));
      if (ed.line !== r.line) { reindexParts(r.parts, ed.line); r.line = ed.line; }
      r.edges = ed.edges;
      const st = r.edges ? routeStats(r) : null, c = await closuresOf(r, locs, new Date()).catch(() => null);
      return { pct: st ? Math.round((100 * st.dirt) / Math.max(0.1, r.km)) : null, longest: st ? st.longest : null, closures: c };
    },
    snowCheck: (line, km) => snowCheck(line, km),   // the snow at a route's high points, and its card part (phone test)
    snowHtml: (o) => highHtml({ high: o, edges: [], line: [] }),
    calmDrop,   // Day ride: a new search starts
    heightsOf: async (line, km) => { const step = Math.max(250, Math.round((km * 1000) / 1500)); const h = await calmFor()(`${VALHALLA}/height`, { encoded_polyline: encode6(line), resample_distance: step }, 30000); const sh = h.shape ? h.shape.map((p) => [p.lat, p.lon]) : h.encoded_polyline ? decode6(h.encoded_polyline) : []; return sh.map((p, i) => ({ p, m: (h.height || [])[i], km: (i * step) / 1000 })).filter((x) => x.m != null); },
    // A blue dot found before Moto loaded sent its last "tf:you" too early: ask the map (index.html tfYouNow).
    youOff: (on) => { if (on) you = null; },   // the phone test: location off (folders nearest the map's centre)
    you: () => { if (!you && window.tfYouNow) { const y = window.tfYouNow(); if (y) you = { lat: y.lat, lon: y.lon }; } return you ? [you.lat, you.lon] : null; },
    fmtH, VALHALLA,
    planNow: () => ({ pts: planPts.map((p) => ({ ll: p, name: wpNames.get(wpKey(p)) || "" })), style: planStyle, loop: planLoop, planning }),
    STYLES,
    planFrom: (ll) => { toPanel(); planPts = ll ? [[+ll[0].toFixed(5), +ll[1].toFixed(5)]] : []; stopPlans(); route = null; store.set("motoPlan", planPts); drawWaypoints(); drawRoute(); setPlanning(true); renderRoute(); showCard($("mtRoute")); },
    openSpot: (lat, lon) => { map.setView([lat, lon], Math.max(map.getZoom(), 12)); setSpot(lat, lon, "tap"); spotUp(); },
    cellNear: async (lat, lon) => { const c = await loadCell(); return c ? cellNear(lat, lon) : null; },
    showCard, toPanel, hint, getJ, postJ, OVERPASS,
    goesAround: (x) => !!goAround(x),   // a closure found on a route: gone around with Today's road conditions as set (phone test)
  };
  // Offline maps (offline.js) saved in Moto keep the gas, camping and hot spring lists too.
  window.tfMotoOffline = () => (isMoto() ? [...["fuel", "camp", "hot", "ferry"].map((k) => `ca/moto/${k}.json`), "data/moto-cell.json", "data/moto-routes.json", "data/moto-models.json"] : []);

  // ---------- map taps and switching sport ----------
  map.on("click", (e) => {
    if (!isMoto() || document.querySelector(".app.riding") || document.body.classList.contains("sp-picking") || document.body.classList.contains("cp-on")) return;
    // In 3D the tap is handled by the 3D map's own click above (dots first): the flat map gets a copy of it, which
    // used to come last and put "This spot" over the dot's card (alex 2026-10-26: "i want to click on the dots").
    if (in3d()) return;
    if (planning) { addPoint([e.latlng.lat, e.latlng.lng]); return; }
    setSpot(e.latlng.lat, e.latlng.lng, "tap");
    spotUp();
  });
  // The rider road reports in view (zoom 7 and in), read once every 5 minutes per box; the pins come when they're in.
  let repsOk = false;   // not before Moto's map has shown (sync's first start)
  function repsView() {
    if (!repsOk || !isMoto() || !shown.has("reports") || map.getZoom() < LAYERS.reports.minZoom) return;
    loadRR().then((R) => { if (R && isMoto()) R.load(map.getBounds().pad(0.15)); });
  }
  let moveTimer = 0;
  map.on("moveend", () => {
    if (!isMoto()) return;
    drawPoints(); zoomNote();
    clearTimeout(moveTimer);
    moveTimer = setTimeout(() => { drawRules(); drawCell(); loadRec(); loadLive(); repsView(); if (!spot) renderNow(); }, 500);
  });
  map.on("zoomend", () => { if (isMoto()) renderLayers(); });
  let started = false;
  function sync() {
    const on = isMoto();
    for (const l of allMoto) { if (on && !map.hasLayer(l)) l.addTo(map); else if (!on && map.hasLayer(l)) map.removeLayer(l); }
    if (on && !keyCtl._map) keyCtl.addTo(map); else if (!on && keyCtl._map) keyCtl.remove();
    // BC forest road status pictures and the 3D map's route point markers go too (ADV bug hunt M7, 2026-12-11: both
    // stayed in other sports, the markers still draggable).
    if (!on) { if (planning) setPlanning(false); if (ftenLayer._map) map.removeLayer(ftenLayer); drawWaypoints(); showRoads(false); drawPoints(); drawCrown(); stopFly(); watchSafe(); sync3d(); return; }
    if (!started) { started = true; ["fuel", "camp", "hot", "shop", "ferry"].forEach(loadPts); setTimeout(() => { repsOk = true; repsView(); }, 1500); }   // after the map shows
    renderBike(); renderLayers(); applyLayers(); drawWaypoints(); drawRoute(); renderRoute(); renderNow(); renderNear(); renderSafe(); watchSafe(); renderTrips();
    if (planPts.length >= 2 && !route) buildRoute();
  }
  window.addEventListener("tf:sport", sync);
  sync();
})();
