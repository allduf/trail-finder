// Glaciers in Skiing, for touring and the Snowmobile view (alex 2026-12-14: "is there a source that is publishing the
// latest crevasse hazard? for skiing and snowmobile it could be a nice thing to have", then "yes" to a glacier layer).
// No agency in Canada or Japan publishes a crevasse hazard rating, so this shows where glaciers are, as a terrain fact:
// "Glacier: crevasses possible", with the outline's source and the year of the images it was drawn from. It never says
// where a glacier is or isn't safe, and gives no travel advice.
// From data/glaciers/ (scripts/build-glaciers.mjs, the "Glacier data" workflow): one file per 1° square, loaded only
// for the squares in view. Canada: the Randolph Glacier Inventory 6.0; Japan: the GLIMS glacier database (Tateyama).
//  - The "Glaciers" switch (winter.js key "glacier", in Backcountry; on with a first Ski touring or Snowmobile trails) draws them as
//    light blue areas on the flat map; the web 3D map and native 3D copy the filled areas from it (map3d.js fill3d,
//    native-map.js), so every device shows them. The areas take no taps: a tap on one opens This spot as anywhere.
//  - This spot (winter.js #skSpotGlac, and the native 3D slope card through tfSkiAvySpot) says when the spot is on a
//    glacier, whether the switch is on or not.
//  - A ski tour's or snowmobile trail's card says when it goes onto a glacier, under any closure line.
//  - Crevasse reports (alex 2026-12-15, a spot between Brandywine Mountain and Mount Cayley: "if there is the gps location
//    show it on the map"): trip reports that mention crevasses, slots, bergschrunds or snow bridges, from Avalanche
//    Canada's riders' reports and the ACMG's Mountain Conditions Report since October 1 of last season
//    (data/crevasse-reports.json, scripts/crevasse-reports.mjs). With the switch on, each is a pin at the spot its reporter
//    put on their map (map3d.js and native 3D copy the app's pins); a tap shows the sentence in the reporter's words, the
//    day, the source, how old the list is and a link to the full report. This spot and a route's card name the reports
//    near them, also off the glacier outlines (they are older than the glaciers' edges).
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const isSki = () => document.body.classList.contains("sport-ski");
  const on = () => isSki() && !!(window.tfSki && window.tfSki.layerOn && window.tfSki.layerOn("glacier"));
  const MIN_Z = 10;   // at 9 a computer's view over the Coast Mountains holds over 4,000 glaciers
  const C = { edge: "#1c6fb8", fill: "#74c0fc" };   // ice blue: not the tour line's blue (#1c9be6), nor a danger colour
  const RGI = { name: "Randolph Glacier Inventory 6.0 (RGI Consortium, 2017)", url: "https://doi.org/10.7265/4m1f-gd79" };
  const GLIMS = { name: "GLIMS Glacier Database (Niigata University outlines)", url: "https://www.glims.org/" };
  const MCR = "https://mountainconditions.ca/";
  const MIN = "https://avalanche.ca/mountain-information-network";
  const inJapan = (la, lo) => la > 24 && la < 46.5 && lo > 122 && lo < 146.5;

  // ---------- data ----------
  let index = null, indexP = null, gen = 0;   // gen: reload() drops answers asked for before it
  const sqs = new Map();   // "lat_lon" -> glaciers (null while loading)
  const waits = new Map();
  const file = (f) => { const v = window.tfVer && window.tfVer[f]; return `${f}${v ? `?v=${v}` : ""}`; };
  // A file, or null when it isn't there (404); a failed download (no signal, a server error) is thrown, so it's asked again later.
  const getJson = (f) => fetch(file(f), { cache: "no-cache" }).then((r) => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject(new Error(`HTTP ${r.status}`))));
  const NONE = { squares: [], has: new Set() };
  const loadIndex = () => {
    if (index) return Promise.resolve(index);
    if (indexP) return indexP;
    const g = gen;
    return (indexP = getJson("data/glaciers/index.json").then((d) => {
      if (g !== gen) return index || NONE;
      index = d && Array.isArray(d.squares) ? { ...d, has: new Set(d.squares) } : { squares: [], has: new Set() };
      return index;
    }, () => { if (g === gen) indexP = null; return NONE; }));   // not kept: the next look asks again
  };
  // A ring of whole-number steps (build-glaciers.mjs pack) back to [lat, lon] points.
  const unpack = (r) => { const o = []; let a = 0, b = 0; for (let i = 0; i + 1 < r.length; i += 2) { a += r[i]; b += r[i + 1]; o.push([a / 1e4, b / 1e4]); } return o; };
  function square(k) {
    if (sqs.has(k)) return waits.get(k) || Promise.resolve(sqs.get(k));
    sqs.set(k, null);
    const g0 = gen;
    const p = getJson(`data/glaciers/${k}.json`).then((d) => {
      const gs = d && Array.isArray(d.g) ? d.g.map((g) => ({ ...g, s: g.s.map((pg) => pg.map(unpack)) })) : [];
      if (g0 === gen) { sqs.set(k, gs); waits.delete(k); }
      return gs;
    }, () => { if (g0 === gen) { sqs.delete(k); waits.delete(k); } return []; });   // failed: asked again next time
    waits.set(k, p);
    return p;
  }
  const keysIn = (s, w, n, e) => {
    const out = [];
    for (let la = Math.floor(s); la <= Math.floor(n); la++) for (let lo = Math.floor(w); lo <= Math.floor(e); lo++) {
      const k = `${la}_${lo}`;
      if (index && index.has.has(k)) out.push(k);
    }
    return out;
  };
  // The glaciers of the squares around a spot (loaded first if needed).
  // The glacier line never waits long on the reports (a slow file on weak signal): at most 0.8 s more.
  const reportsSoon = () => Promise.race([loadReports(), new Promise((ok) => setTimeout(ok, 800))]);
  const ensure = (la, lo) => loadIndex().then(() => Promise.all(keysIn(la, lo, la, lo).map(square))).then(reportsSoon);

  // ---------- crevasse reports ----------
  let reportsD = null, reportsP = null;
  const loadReports = () => {
    if (reportsD) return Promise.resolve(reportsD);
    if (reportsP) return reportsP;
    const g = gen;
    return (reportsP = getJson("data/crevasse-reports.json").then((d) => {
      const list = d && Array.isArray(d.reports) ? d.reports.filter((r) => r && isFinite(r.lat) && isFinite(r.lon) && r.quote && /^\d{4}-\d{2}-\d{2}$/.test(r.date)) : [];
      if (g === gen) reportsD = { builtAt: d && d.builtAt, list };
      return { builtAt: d && d.builtAt, list };
    }, () => { if (g === gen) reportsP = null; return { list: [] }; }));
  };
  const SRC = { min: "Avalanche Canada riders' report", mcr: "ACMG Mountain Conditions Report" };
  const SRC_LONG = { min: "From Avalanche Canada's Mountain Information Network, written by the person who was there.", mcr: "From the ACMG's Mountain Conditions Report, written by the guide who was there." };
  const km = (a, b, c, d) => { const x = (d - b) * Math.cos(((a + c) / 2) * Math.PI / 180), y = c - a; return Math.sqrt(x * x + y * y) * 111.2; };
  const fmtDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : Math.round(m / 1440) === 1 ? "1 day ago" : `${Math.round(m / 1440)} days ago`; };
  // How far (km) a report is from a line's piece a-b (a flat map is near enough over a few km).
  const segKm = (x, a, b) => {
    const k = Math.cos((x.lat * Math.PI) / 180), ax = (a[1] - x.lon) * k, ay = a[0] - x.lat, bx = (b[1] - x.lon) * k, by = b[0] - x.lat;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
    return Math.hypot(ax + t * dx, ay + t * dy) * 111.2;
  };
  // The reports within r km of a spot ([[lat, lon]]) or of lines ([[[lat, lon], ...], ...]), newest first.
  const reportsNear = (where, r) => {
    if (!reportsD) return [];
    const lines = Array.isArray(where[0] && where[0][0]) ? where : [where];
    return reportsD.list.filter((x) => lines.some((ln) => ln.length === 1 ? km(ln[0][0], ln[0][1], x.lat, x.lon) <= r : ln.some((p, i) => i && segKm(x, ln[i - 1], p) <= r)));
  };
  // The reports named on a card: a button each (its box), with its day.
  const reportBtns = (rs) => `<span class="gl-crl">${rs.slice(0, 3).map((x) => `<button type="button" class="gl-cr" data-cr="${esc(x.id)}"><span translate="no">${esc(x.title || SRC[x.src])}</span> <span>${esc(fmtDay(x.date))}</span></button>`).join(" ")}${rs.length > 3 ? ` <span>${esc(`and ${rs.length - 3} more`)}</span>` : ""}</span> `;
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("button.gl-cr");
    if (!b || !reportsD) return;
    const x = reportsD.list.find((y) => y.id === b.dataset.cr);
    if (x) { e.preventDefault(); openReport(x); }
  });

  // ---------- where a spot is ----------
  const inRing = (la, lo, r) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ya, xa] = r[i], [yb, xb] = r[j];
      if ((ya > la) !== (yb > la) && lo < ((xb - xa) * (la - ya)) / (yb - ya) + xa) c = !c;
    }
    return c;
  };
  const inShape = (la, lo, g) => la >= g.b[0] && la <= g.b[2] && lo >= g.b[1] && lo <= g.b[3] && g.s.some((p) => inRing(la, lo, p[0]) && !p.slice(1).some((h) => inRing(la, lo, h)));
  // The glacier at a spot, from squares already loaded (null when none, or not loaded yet).
  function at(la, lo) {
    for (const k of keysIn(la, lo, la, lo)) for (const g of sqs.get(k) || []) if (inShape(la, lo, g)) return g;
    return null;
  }

  // ---------- drawing ----------
  map.createPane("glaciers").style.zIndex = 413;   // under the snowmobile closures (414) and the ski runs (415)
  const R = L.canvas({ pane: "glaciers", padding: 0.3, tolerance: 0 });
  // The areas take no taps, and their canvas lets every tap through to what's under it (Rogers Pass areas...; winter.js).
  if (window.tfSkiTapThrough) window.tfSkiTapThrough(R, { under: true });
  const layer = L.layerGroup();
  const made = new Map();   // id -> its polygon: a pan only adds the ones coming into view and takes out the ones leaving
  const boxIn = (b, v) => b[0] <= v.getNorth() && b[2] >= v.getSouth() && b[1] <= v.getEast() && b[3] >= v.getWest();
  const make = (g) => L.polygon(g.s, { renderer: R, interactive: false, color: C.edge, weight: 1.3, opacity: 0.85, dashArray: "5 3", fillColor: C.fill, fillOpacity: 0.28, fill3d: true });
  function clear() { layer.clearLayers(); made.clear(); }
  let drawSeq = 0;
  const want = () => on() && map.getZoom() >= MIN_Z;
  function draw(again) {
    const seq = ++drawSeq;
    if (!want()) { if (map.hasLayer(layer)) map.removeLayer(layer); if (made.size) clear(); keyCheck(); return; }
    loadIndex().then(() => {
      if (seq !== drawSeq || !want()) return;
      // Glaciers come in a third of a screen around the view and leave only past most of a screen (alex 2026-12-16, Winter map lag on his
      // iPhone): with 0.2 almost every pan added or took out a few, and each change is sent to the phone's own map,
      // which rebuilds its shapes. A short pan back and forth now changes nothing.
      const b = map.getBounds(), v = b.pad(0.3), out = b.pad(0.8);
      const ks = keysIn(v.getSouth(), v.getWest(), v.getNorth(), v.getEast());
      const missing = ks.filter((k) => !Array.isArray(sqs.get(k)));
      // Squares still coming are drawn when they're in; one that failed is asked once more on the next move, not in a loop.
      if (missing.length && !again) Promise.all(missing.map(square)).then(() => { if (seq === drawSeq) draw(true); });
      if (!map.hasLayer(layer)) layer.addTo(map);
      const keep = new Set();
      for (const k of ks) for (const g of sqs.get(k) || []) {
        if (keep.has(g.id) || !boxIn(g.b, v)) continue;
        keep.add(g.id);
        if (!made.has(g.id)) { const pg = make(g); pg.tfBox = g.b; layer.addLayer(pg); made.set(g.id, pg); }
      }
      for (const [id, pg] of made) if (!keep.has(id) && !boxIn(pg.tfBox, out)) { layer.removeLayer(pg); made.delete(id); }
      keyCheck();
    });
  }
  map.on("moveend", () => { if (on() || made.size) draw(); drawPins(); });

  // The reports' pins: from zoom 9 (a few across a mountain range), over the glaciers and the ski runs.
  const PIN_Z = 9, CR = "#1864ab";
  map.createPane("crevasses").style.zIndex = 426;
  const PR = L.canvas({ pane: "crevasses", padding: 0.3, tolerance: 8 });
  // While a tour is being planned, a tap there is a point of the plan (winter.js), not a report.
  const planning = () => !!document.querySelector(".sk-planbar:not([hidden])");
  if (window.tfSkiTapThrough) window.tfSkiTapThrough(PR, { skip: planning });
  const pins = L.layerGroup();
  let openId = null, pinSig = "";
  // Crevasses skiers and riders reported in the app (road-reports.js, set "hazard", alex 2026-12-16): pins beside the
  // trip reports', each one a rider's report not checked by Trail Finder. The script loads once the pins are wanted.
  let rr = null, rrAsked = false;
  const riderCrev = (v) => (rr && rr.inBox ? rr.inBox([v.getSouth(), v.getWest(), v.getNorth(), v.getEast()], false, "hazard").filter((r) => r.kind === "crevasse") : []);
  // The phone's own day (the server's time is UTC: an evening report in BC read as the next day).
  const localDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  let rrAt = 0;
  function askRiders(v) {
    if (!rr && !rrAsked && window.tfSkiLoadJs) {
      rrAsked = true;
      window.tfSkiLoadJs("road-reports").then(() => { rr = window.tfRoadReports || null; if (rr && rr.onChange) rr.onChange(() => drawPins()); drawPins(); }, () => { rrAsked = false; });
    }
    // At most every 3 s (a box that failed with no signal is asked again on the next move otherwise).
    if (rr && rr.load && !inJapan(v.getCenter().lat, v.getCenter().lng) && Date.now() - rrAt > 3e3) { rrAt = Date.now(); rr.load(v); }
  }
  function drawPins() {
    const want = on() && map.getZoom() >= PIN_Z;
    if (!want) { if (map.hasLayer(pins)) { map.removeLayer(pins); pins.clearLayers(); pinSig = ""; keyCheck(); } return; }
    loadReports().then((d) => {
      if (!(on() && map.getZoom() >= PIN_Z)) return;
      const v = map.getBounds().pad(0.3), shown = d.list.filter((x) => v.contains([x.lat, x.lon]));
      askRiders(v);
      const riders = riderCrev(v);
      const sig = shown.map((x) => x.id).join("|") + "|r" + riders.map((r) => r.id).join("|") + "#" + openId;
      if (sig === pinSig && map.hasLayer(pins)) return;
      pinSig = sig;
      pins.clearLayers();
      for (const x of shown) {
        const sel = openId === x.id;
        const dot = window.tfPinDot ? window.tfPinDot([x.lat, x.lon], { renderer: PR, icon: "crevasse", c: CR, side: sel ? 32 : 28, on: sel, title: x.title || "Crevasse report", tfSub: "Crevasse report" })
          : L.circleMarker([x.lat, x.lon], { renderer: PR, radius: sel ? 11 : 9, color: sel ? "#ffe14d" : "#fff", weight: 3, fillColor: CR, fillOpacity: 1 });   // pins-ok: only with an old cached line-icons.js
        dot.bindTooltip(esc(`Crevasse report, ${fmtDay(x.date)}`), { sticky: true });
        dot.on("click", (e) => { if (planning()) return; L.DomEvent.stopPropagation(e); openReport(x); });
        pins.addLayer(dot);
      }
      for (const r of riders) {
        const id = `r${r.id}`, sel = openId === id;
        const dot = window.tfPinDot ? window.tfPinDot([r.lat, r.lon], { renderer: PR, icon: "crevasse", c: CR, side: sel ? 32 : 28, on: sel, title: "Crevasse seen", tfSub: "Rider report" })
          : L.circleMarker([r.lat, r.lon], { renderer: PR, radius: sel ? 11 : 9, color: sel ? "#ffe14d" : "#fff", weight: 3, fillColor: CR, fillOpacity: 1 });   // pins-ok: only with an old cached line-icons.js
        dot.bindTooltip(esc(`Crevasse seen, rider report, ${fmtDay(localDay(r.created_at))}`), { sticky: true });
        dot.on("click", (e) => { if (planning()) return; L.DomEvent.stopPropagation(e); openRider(r); });
        pins.addLayer(dot);
      }
      if (!map.hasLayer(pins)) pins.addTo(map);
      keyCheck();
    });
  }

  // A report's box (the same box as the uphill routes', uphill.js uh-dlg).
  const dlg = document.createElement("dialog");
  dlg.className = "uh-dlg gl-dlg";
  dlg.setAttribute("aria-label", "Crevasse report");
  document.body.appendChild(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { openId = null; drawPins(); });
  function openReport(x) {
    openId = x.id;
    const built = reportsD && Date.parse(reportsD.builtAt || "");
    dlg.innerHTML = `<button type="button" class="uh-x" aria-label="Close">✕</button>
      <h2 translate="no">${esc(x.title || "Crevasse report")}</h2>
      <p class="uh-sub"><span>Crevasse report</span> · <span>${esc(SRC[x.src] || SRC.min)}</span></p>
      <div class="uh-state" style="--c:${CR}"><i></i><div><small class="uh-who">In the reporter's words</small><q translate="no">${esc(x.quote)}</q></div></div>
      <dl><dt>Trip day</dt><dd>${esc(fmtDay(x.date))}</dd><dt>Spot</dt><dd>Where the reporter put it on their map</dd></dl>
      <p class="uh-rule">Crevasses, sags and snow bridges change through the season, and most are never reported. Crevasses are possible on any glacier.</p>
      <p class="uh-foot"><span>${esc(SRC_LONG[x.src] || SRC_LONG.min)}</span>${built ? ` <span>${esc(`Report list updated ${ago(built)}.`)}</span>` : ""}<br>${linkA(x.url, "Full report")}</p>`;
    dlg.querySelector(".uh-x").onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
    drawPins();
  }
  // A skier's or rider's report: what they picked, their own note, the day, and that nobody checked it.
  function openRider(r) {
    openId = `r${r.id}`;
    const day = localDay(r.created_at);
    dlg.innerHTML = `<button type="button" class="uh-x" aria-label="Close">✕</button>
      <h2>Crevasse seen</h2>
      <p class="uh-sub"><span>Rider report</span> · <span>Not checked by Trail Finder</span></p>
      ${r.note ? `<div class="uh-state" style="--c:${CR}"><i></i><div><small class="uh-who">In the reporter's words</small><q translate="no">${esc(r.note)}</q></div></div>` : ""}
      <dl><dt>Reported</dt><dd>${esc(fmtDay(day))}</dd><dt>Spot</dt><dd>Where the reporter put it on the map</dd></dl>
      <p class="uh-rule">Crevasses, sags and snow bridges change through the season, and most are never reported. Crevasses are possible on any glacier.</p>
      <p class="uh-foot"><span>Reported by a skier or rider in Trail Finder, may be out of date. Each one shows for 30 days.</span><br>${window.tfMod && window.tfMod.buttons ? window.tfMod.buttons("road", r.id, r.user_id) : ""}</p>`;
    dlg.querySelector(".uh-x").onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
    drawPins();
  }
  window.addEventListener("tf:ski-layers", () => { draw(); drawPins(); keyCheck(); });
  window.addEventListener("tf:sport", () => setTimeout(() => { if (isSki()) { loadIndex(); loadReports(); } draw(); drawPins(); keyCheck(); }, 0));

  // ---------- the map key ----------
  // The glaciers drawn now: which sources and image years the Key's source line names.
  const drawn = () => {
    const v = map.getBounds(), out = [];
    for (const k of index ? keysIn(v.getSouth(), v.getWest(), v.getNorth(), v.getEast()) : []) for (const g of sqs.get(k) || []) if (boxIn(g.b, v)) out.push(g);
    return out;
  };
  const years = (gs) => {
    const ys = gs.flatMap((g) => String(g.y || "").split("-")).map(Number).filter((y) => y > 1900);
    if (!ys.length) return "";
    const a = Math.min(...ys), b = Math.max(...ys);
    return a === b ? String(a) : `${a} to ${b}`;
  };
  let lastKey = "";
  const pinsShown = () => map.hasLayer(pins) && pins.getLayers().length > 0;
  const keySig = () => { if (!on()) return ""; const gs = map.getZoom() < MIN_Z ? [] : drawn(); return (gs.length ? `${years(gs)}|${gs.some((g) => g.src === "glims")}|${gs.some((g) => g.src !== "glims")}` : "") + `|${pinsShown()}`; };
  function keyCheck() { const k = keySig(); if (k !== lastKey) { lastKey = k; if (window.tfSkiKeyRender) window.tfSkiKeyRender(); } }
  (window.tfSkiKeyExtra = window.tfSkiKeyExtra || []).push(() => {
    if (!on()) return "";
    const cr = pinsShown() ? `<li><span class="sk-kic">${window.tfPin ? window.tfPin("crevasse", { c: CR, size: "sm" }) : ""}</span>Crevasse report: a trip report that mentions crevasses there, or a skier's or rider's report (tap for the report)</li>` : "";
    const gs = map.getZoom() < MIN_Z ? [] : drawn();
    if (!gs.length) return cr;
    const y = years(gs), jp = gs.some((g) => g.src === "glims"), ca = gs.some((g) => g.src !== "glims");
    const src = [ca ? RGI.name : "", jp ? GLIMS.name : ""].filter(Boolean).join(" and ");
    return `<li><span class="sk-kic"><i class="uh-karea" style="background:color-mix(in srgb, ${C.fill} 40%, transparent);border:2px dashed ${C.edge}"></i></span>Glacier: crevasses possible</li>`
      + `<li class="lg-note" style="list-style:none"><span>${esc(y ? `Glacier outlines: ${src}, from images of ${y}.` : `Glacier outlines: ${src}.`)}</span></li>` + cr;
  });

  // ---------- This spot, and a route's card ----------
  const css = document.createElement("style");
  css.textContent = `
#skiPane .sk-wbst.glacier, #skDetail .sk-wbst.glacier, .sk-glac { background: #e7f5ff; color: #1864ab; }
.sk-glac { margin: 6px 0; padding: 6px 10px; border-radius: 8px; font-weight: 600; }
.sk-glac small, #skiPane .sk-wbst.glacier small { display: block; font-weight: 400; color: #1c3d5a; margin-top: 2px; }
.sk-glac a, #skiPane .sk-wbst.glacier a, #skDetail .sk-wbst.glacier a { color: #1864ab; }   /* (the browser's visited purple on light blue: alex's recording 2026-12-29) */
.sk-glac > b, #skiPane .sk-wbst.glacier > b { display: block; }
.gl-crl { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 2px; align-items: center; }
button.gl-cr { min-height: 40px; padding: 4px 10px; border-radius: 10px; border: 1px solid #a5d8ff; background: #fff; color: #1864ab; font: inherit; font-size: .84rem; font-weight: 600; text-align: left; cursor: pointer; }
button.gl-cr span + span { font-weight: 400; color: #1c3d5a; }
dialog.gl-dlg q { display: block; margin-top: 2px; font-size: .95rem; line-height: 1.4; quotes: "\\201C" "\\201D"; }
`;
  document.head.appendChild(css);
  const linkA = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener"><span>${esc(t)}</span> ↗</a>`;
  const srcLine = (g) => {
    const s = g.src === "glims" ? GLIMS : RGI;
    const y = g.y ? String(g.y).replace("-", " to ") : "";
    return `<span>${esc(y ? `Outline: ${s.name}, from images of ${y}.` : `Outline: ${s.name}.`)}</span> <span>Glaciers have changed since: the edge can be off by tens of metres or more.</span>`;
  };
  // Where recent crevasse and snow bridge reports may be: in Canada, the ACMG's Mountain Conditions Report and Avalanche
  // Canada's Mountain Information Network (reports from guides and riders, not a rating).
  // Then the links: the glacier data, and those reports.
  const reports = (g, la, lo) => (inJapan(la, lo) ? `<br>${linkA((g.src === "glims" ? GLIMS : RGI).url, "Glacier data")}`
    : ` <span>No agency publishes a crevasse rating. Recent trip reports can mention crevasses.</span><br>${linkA((g.src === "glims" ? GLIMS : RGI).url, "Glacier data")} · ${linkA(MCR, "Mountain Conditions Report (ACMG)")} · ${linkA(MIN, "Avalanche Canada riders' reports")}`);
  // The facts on one glacier (This spot).
  // Trip reports that mention crevasses within 2 km also show off the outlines (alex's spot by Mount Cayley sat in a
  // gap between two 2004-2006 outlines, where the ice has moved since).
  // With where they come from and how old the list is (every condition says so, next to it).
  const listAge = () => { const t = reportsD && Date.parse(reportsD.builtAt || ""); return t ? ` <span>${esc(`Report list updated ${ago(t)}.`)}</span>` : ""; };
  const crLine = (rs, where) => (rs.length ? `<span>${esc(`Crevasse reports ${where}: ${rs.length}.`)}</span> ${reportBtns(rs)}<span>Trip reports from Avalanche Canada and the ACMG.</span>${listAge()} ` : "");
  function spotHtml(la, lo) {
    const g = at(la, lo), near = reportsNear([[la, lo]], 2);
    if (!g) return near.length ? `<p class="sk-glac" role="note"><span>Crevasses reported nearby</span><small>${crLine(near, "within 2 km")} <span>Glaciers' edges have changed since their outlines were drawn.</span></small></p>` : "";
    const z = g.z ? ` <span>${esc(`From ${fmtM(g.z[0])} to ${fmtM(g.z[1])} high.`)}</span>` : "";
    return `<p class="sk-glac" role="note"><span>On a glacier: crevasses possible</span>${g.n ? ` <b>${esc(g.n)}</b>` : ""}<small><span>Crevasses can be hidden under snow, and the snow over them can be thin.</span>${z} ${crLine(near, "within 2 km")}${srcLine(g)}${reports(g, la, lo)}</small></p>`;
  }
  // Always "1,650 m" (scripts/i18n/rules.d/glaciers.js puts it in French), whatever the phone's language.
  const fmtM = (m) => (window.tfUnits && window.tfUnits.imp && window.tfUnits.imp() ? window.tfUnits.ele(m) : `${Math.round(m).toLocaleString("en-US")} m`);

  // A route's points, and the middle of each piece (a long straight piece can cross a small glacier).
  function glaciersOn(lines) {
    const hit = new Map();
    for (const ln of lines || []) for (let i = 0; i < ln.length; i++) {
      const p = ln[i], q = ln[i + 1];
      const pts = q ? [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]] : [p];
      for (const [la, lo] of pts) { const g = at(la, lo); if (g && !hit.has(g.id)) hit.set(g.id, g); }
    }
    return [...hit.values()];
  }
  const KINDS = new Set(["tour", "snowmobile", "other"]);
  let selSeq = 0;   // only the route picked last writes its line (a slower answer for an earlier one is dropped)
  window.addEventListener("tf:ski-select", (e) => {
    const seq = ++selSeq;
    const old = $("glLead"); if (old) old.remove();
    const r = e.detail && e.detail.item;
    if (!r || !KINDS.has(r.type) || !Array.isArray(r.lines) || !r.lines.length) return;
    let s = 90, w = 180, n = -90, ea = -180;
    for (const ln of r.lines) for (const [la, lo] of ln) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); ea = Math.max(ea, lo); }
    loadIndex().then(() => Promise.all(keysIn(s, w, n, ea).map(square))).then(reportsSoon).then(() => {
      const tag = $("skRcTag");
      if (seq !== selSeq || !tag || $("glLead")) return;
      const gs = glaciersOn(r.lines), near = reportsNear(r.lines, 0.5);
      if (!gs.length && !near.length) return;
      const names = [...new Set(gs.map((g) => g.n).filter(Boolean))];
      const el = document.createElement("p");
      el.id = "glLead"; el.className = "sk-wbst glacier"; el.setAttribute("role", "note");
      el.innerHTML = gs.length
        ? `<span>${r.type === "snowmobile" ? "Goes onto a glacier: crevasses possible" : "Crosses a glacier: crevasses possible"}</span>${names.length ? ` <b>${esc(names.join(", "))}</b>` : ""}<small class="sk-note"><span>Crevasses can be hidden under snow, and the snow over them can be thin.</span> ${crLine(near, "within 500 m")}${srcLine(gs[0])}${reports(gs[0], s, w)}</small>`
        : `<span>Crevasses reported near this route</span><small class="sk-note">${crLine(near, "within 500 m")} <span>Glaciers' edges have changed since their outlines were drawn.</span></small>`;
      // Under the closure line when there is one (closed means closed: the rule leads the card), and before the club's
      // grooming line (#sbTrail): closure, glacier, club, whichever file comes in first (2026-12-19 snowmobile hunt B2 review).
      const sz = $("szLead"), sb = $("sbTrail");
      if (sz) sz.after(el); else if (sb) sb.before(el); else tag.after(el);
    });
  });

  // An offline save's files for its box ([south, west, north, east], winter.js tfSkiOffline): the index and the squares in it.
  const files = (box) => ["data/glaciers/index", "data/crevasse-reports", ...(index ? keysIn(box[0], box[1], box[2], box[3]).map((k) => `data/glaciers/${k}`) : [])];
  if (isSki()) { loadIndex(); loadReports(); }   // small: the squares that have glaciers and the reports, so This spot and offline saves know them
  window.tfGlaciers = { ensure, at, spotHtml, files, openReport, reload: () => { gen++; indexP = null; index = null; reportsP = null; reportsD = null; sqs.clear(); waits.clear(); clear(); draw(); pinSig = ""; drawPins(); } };
  draw();
  drawPins();
})();
