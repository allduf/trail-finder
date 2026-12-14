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
  const ensure = (la, lo) => loadIndex().then(() => Promise.all(keysIn(la, lo, la, lo).map(square)));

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
    if (!want()) { if (map.hasLayer(layer)) map.removeLayer(layer); if (made.size) clear(); return; }
    loadIndex().then(() => {
      if (seq !== drawSeq || !want()) return;
      const v = map.getBounds().pad(0.2);
      const ks = keysIn(v.getSouth(), v.getWest(), v.getNorth(), v.getEast());
      const missing = ks.filter((k) => !Array.isArray(sqs.get(k)));
      // Squares still coming are drawn when they're in; one that failed is asked once more on the next move, not in a loop.
      if (missing.length && !again) Promise.all(missing.map(square)).then(() => { if (seq === drawSeq) draw(true); });
      if (!map.hasLayer(layer)) layer.addTo(map);
      const keep = new Set();
      for (const k of ks) for (const g of sqs.get(k) || []) {
        if (keep.has(g.id) || !boxIn(g.b, v)) continue;
        keep.add(g.id);
        if (!made.has(g.id)) { const pg = make(g); layer.addLayer(pg); made.set(g.id, pg); }
      }
      for (const [id, pg] of made) if (!keep.has(id)) { layer.removeLayer(pg); made.delete(id); }
      keyCheck();
    });
  }
  map.on("moveend", () => { if (on() || made.size) draw(); });
  window.addEventListener("tf:ski-layers", () => { draw(); keyCheck(); });
  window.addEventListener("tf:sport", () => setTimeout(() => { if (isSki()) loadIndex(); draw(); keyCheck(); }, 0));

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
  const keySig = () => { if (!on() || map.getZoom() < MIN_Z) return ""; const gs = drawn(); return gs.length ? `${years(gs)}|${gs.some((g) => g.src === "glims")}|${gs.some((g) => g.src !== "glims")}` : ""; };
  function keyCheck() { const k = keySig(); if (k !== lastKey) { lastKey = k; if (window.tfSkiKeyRender) window.tfSkiKeyRender(); } }
  (window.tfSkiKeyExtra = window.tfSkiKeyExtra || []).push(() => {
    if (!on() || map.getZoom() < MIN_Z) return "";
    const gs = drawn();
    if (!gs.length) return "";
    const y = years(gs), jp = gs.some((g) => g.src === "glims"), ca = gs.some((g) => g.src !== "glims");
    const src = [ca ? RGI.name : "", jp ? GLIMS.name : ""].filter(Boolean).join(" and ");
    return `<li><span class="sk-kic"><i class="uh-karea" style="background:color-mix(in srgb, ${C.fill} 40%, transparent);border:2px dashed ${C.edge}"></i></span>Glacier: crevasses possible</li>`
      + `<li class="lg-note" style="list-style:none"><span>${esc(y ? `Glacier outlines: ${src}, from images of ${y}.` : `Glacier outlines: ${src}.`)}</span></li>`;
  });

  // ---------- This spot, and a route's card ----------
  const css = document.createElement("style");
  css.textContent = `
#skiPane .sk-wbst.glacier, #skDetail .sk-wbst.glacier, .sk-glac { background: #e7f5ff; color: #1864ab; }
.sk-glac { margin: 6px 0; padding: 6px 10px; border-radius: 8px; font-weight: 600; }
.sk-glac small, #skiPane .sk-wbst.glacier small { display: block; font-weight: 400; color: #1c3d5a; margin-top: 2px; }
.sk-glac > b, #skiPane .sk-wbst.glacier > b { display: block; }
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
  function spotHtml(la, lo) {
    const g = at(la, lo);
    if (!g) return "";
    const z = g.z ? ` <span>${esc(`From ${fmtM(g.z[0])} to ${fmtM(g.z[1])} high.`)}</span>` : "";
    return `<p class="sk-glac" role="note"><span>On a glacier: crevasses possible</span>${g.n ? ` <b>${esc(g.n)}</b>` : ""}<small><span>Crevasses can be hidden under snow, and the snow over them can be thin.</span>${z} ${srcLine(g)}${reports(g, la, lo)}</small></p>`;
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
    loadIndex().then(() => Promise.all(keysIn(s, w, n, ea).map(square))).then(() => {
      const tag = $("skRcTag");
      if (seq !== selSeq || !tag || $("glLead")) return;
      const gs = glaciersOn(r.lines);
      if (!gs.length) return;
      const names = [...new Set(gs.map((g) => g.n).filter(Boolean))];
      const el = document.createElement("p");
      el.id = "glLead"; el.className = "sk-wbst glacier"; el.setAttribute("role", "note");
      el.innerHTML = `<span>${r.type === "snowmobile" ? "Goes onto a glacier: crevasses possible" : "Crosses a glacier: crevasses possible"}</span>${names.length ? ` <b>${esc(names.join(", "))}</b>` : ""}<small class="sk-note"><span>Crevasses can be hidden under snow, and the snow over them can be thin.</span> ${srcLine(gs[0])}${reports(gs[0], s, w)}</small>`;
      // Under the closure line when there is one (closed means closed: the rule leads the card).
      const sz = $("szLead");
      (sz || tag).after(el);
    });
  });

  // An offline save's files for its box ([south, west, north, east], winter.js tfSkiOffline): the index and the squares in it.
  const files = (box) => ["data/glaciers/index", ...(index ? keysIn(box[0], box[1], box[2], box[3]).map((k) => `data/glaciers/${k}`) : [])];
  if (isSki()) loadIndex();   // small: the squares that have glaciers, so This spot and offline saves know them
  window.tfGlaciers = { ensure, at, spotHtml, files, reload: () => { gen++; indexP = null; index = null; sqs.clear(); waits.clear(); clear(); draw(); } };
  draw();
})();
