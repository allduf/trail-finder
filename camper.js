// Camper van stops in Japan, in Skiing only (alex 2026-10-30: "we rented a camper van so we will be on the road between
// Hokkaidō and hakuba"; "make sure it only in skiing"). Where to sleep, wash and fill up on the drive: Michi-no-eki
// roadside stations, expressway service and parking areas, RV parks, campsites, onsen and public baths, gas, coin
// laundries, dump stations and ferry terminals, plus the roads mapped as closed in winter. From OpenStreetMap, built
// weekly by scripts/build-japan.mjs into jp/c/<1° square>.json (only the squares the map shows are loaded, from zoom 8).
// Dots are Leaflet circle markers and lines, so the 3D map copies them by itself (map3d.js). A "🚐 Camper stops" switch
// in Skiing's Layers menu (Places and tracks) turns them on and off; they only show in Japan.
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const siteOf = (v) => (window.tfPlaceSite && window.tfPlaceSite.url ? window.tfPlaceSite.url(v) : "");   // a web address or nothing: anyone can edit the map's tags
  const isSki = () => document.body.classList.contains("sport-ski");
  const inJapan = (b) => b.getNorth() > 24 && b.getSouth() < 46.5 && b.getEast() > 122 && b.getWest() < 146.5;
  const MIN_Z = 8;
  let on = true;
  try { on = localStorage.getItem("tf:skiCamper") !== "false"; } catch {}

  // Kinds (build-japan.mjs campKind): colour, name, from which zoom, and what it means for a van.
  const KIND = {
    m: { i: "pletter", c: "#2f9e44", n: "Michi-no-eki (roadside station)", z: 8, what: "Free parking and 24 h toilets. They're rest stops: a rest or one night's sleep in the van is what most van travellers do, but camping isn't allowed (no chairs, tables, cooking or idling outside), and some stations forbid overnight stays or have a paid RV park." },
    sa: { i: "car", c: "#1971c2", n: "Expressway service or parking area", z: 9, what: "Only reachable from the expressway. Toilets 24 h; service areas also have food and often gas. Commonly used for a rest stop in the van." },
    rv: { i: "truck", c: "#e8590c", n: "RV park", z: 8, what: "A paid overnight spot made for campervans (RVパーク), often with power and toilets. Usually booked ahead." },
    cs: { i: "tent", c: "#a9743b", n: "Campsite", z: 10, what: "Many campsites close for the winter: check before you go." },
    o: { i: "spring", c: "#c2255c", n: "Onsen or public bath", z: 10, what: "A hot spring or bath house: the van life shower. Usually ¥500 to ¥1,500; some don't allow tattoos." },
    f: { i: "fuel", c: "#495057", n: "Gas station", z: 12, what: "Many in the countryside close in the evening and on some holidays." },
    l: { i: "drop", c: "#7048e8", n: "Coin laundry", z: 12, what: "" },
    d: { i: "trash", c: "#5c940d", n: "Dump station", z: 10, what: "To empty a van's toilet or grey water." },
    fe: { i: "boat", c: "#0c8599", n: "Ferry terminal", z: 8, what: "" },
  };
  // The car ferries between Hokkaido and Honshu (operator sites checked 2026-10-30). Niigata–Otaru is the one for Hakuba.
  const FERRIES = [
    ["Shin Nihonkai Ferry", "Niigata–Otaru (overnight, about 16 h; Niigata is about 3 h from Hakuba), also Maizuru/Tsuruga–Otaru and Akita/Niigata–Tomakomai", "https://www.snf.jp/"],
    ["Tsugaru Kaikyo Ferry", "Aomori–Hakodate (about 4 h), Oma–Hakodate, Aomori–Muroran", "https://www.tsugarukaikyo.co.jp/"],
    ["Seikan Ferry", "Aomori–Hakodate", "https://www.seikan-ferry.co.jp/"],
    ["Silver Ferry", "Hachinohe–Tomakomai", "https://www.silverferry.jp/"],
    ["Taiheiyo Ferry", "Nagoya–Sendai–Tomakomai", "https://www.taiheiyo-ferry.co.jp/"],
    ["MOL Sunflower", "Oarai (near Tokyo)–Tomakomai", "https://www.sunflower.co.jp/"],
  ];

  const css = document.createElement("style");
  css.textContent = `
dialog.cv-dlg { border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 16px; width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; font-size: .92rem; box-sizing: border-box; }
dialog.cv-dlg::backdrop { background: rgba(0,0,0,.55); }
dialog.cv-dlg h2 { margin: 0 38px 2px 0; font-family: var(--font-display); font-size: 1.2rem; overflow-wrap: anywhere; }
dialog.cv-dlg p { margin: 0 0 8px; line-height: 1.4; }
dialog.cv-dlg .cv-sub { color: var(--muted); font-size: .84rem; margin-bottom: 10px; display: flex; align-items: center; gap: 6px; }
dialog.cv-dlg .cv-sub i { width: 12px; height: 12px; border-radius: 50%; background: var(--c); border: 2px solid #fff; box-shadow: 0 0 0 1px #0004; flex: none; }
dialog.cv-dlg .cv-x { position: absolute; top: 10px; right: 10px; width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 18px; cursor: pointer; }
dialog.cv-dlg dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 8px 0; font-size: .86rem; }
dialog.cv-dlg dt { color: var(--muted); }
dialog.cv-dlg dd { margin: 0; overflow-wrap: anywhere; }
dialog.cv-dlg .cv-acts { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 4px; }
dialog.cv-dlg .cv-acts a { font-size: .86rem; font-weight: 700; padding: 8px 14px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); text-decoration: none; }
dialog.cv-dlg .cv-acts a.go { background: #1f5fe0; border-color: #1f5fe0; color: #fff; }
dialog.cv-dlg ul { margin: 4px 0 8px; padding-left: 18px; font-size: .86rem; }
dialog.cv-dlg li { margin: 3px 0; }
dialog.cv-dlg a { color: var(--accent); font-weight: 600; }
dialog.cv-dlg .cv-read { margin: -2px 0 6px; line-height: 1.35; }
dialog.cv-dlg .cv-small { font-size: .78rem; color: var(--muted); }
`;
  document.head.appendChild(css);

  // ---------- data ----------
  let idx = null, idxLoading = null;
  const got = new Map(), points = [], closed = [];
  const loadIdx = () => idx ? Promise.resolve(idx) : idxLoading || (idxLoading = fetch("jp/c/index.json", { cache: "no-cache" })
    .then((r) => (r.ok ? r.json() : null)).then((d) => (idx = d)).catch(() => null).finally(() => { idxLoading = null; }));
  function loadView() {
    if (!shownZone()) return;
    loadIdx().then((d) => {
      if (!d) return;
      // While a 3D map shows (tilted: far ground past the flat map's box), a wider box, so the stops drawn over that ground
      // have their squares (Japan report N4); in 3D at most 6 new squares per move, nearest first.
      const in3d = !!((window.tf3dSeen && window.tf3dSeen()) || (window.tfNativeSeen && window.tfNativeSeen()));
      const b = map.getBounds().pad(in3d ? 1 : 0.3), mid = map.getCenter();
      const todo = Object.entries(d.tiles || {}).filter(([k, t]) => !got.has(k) && b.intersects(L.latLngBounds([t.box[0], t.box[1]], [t.box[2], t.box[3]])))
        .sort((x, y) => Math.hypot((x[1].box[0] + x[1].box[2]) / 2 - mid.lat, (x[1].box[1] + x[1].box[3]) / 2 - mid.lng) - Math.hypot((y[1].box[0] + y[1].box[2]) / 2 - mid.lat, (y[1].box[1] + y[1].box[3]) / 2 - mid.lng)).slice(0, in3d ? 6 : 99);
      for (const [k] of todo) {
        got.set(k, fetch(`jp/c/${k}.json`, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((t2) => {
          points.push(...(t2.points || []));
          for (const c of t2.closed || []) { c.ll = []; for (let i = 0; i < c.g.length; i += 2) c.ll.push([c.g[i], c.g[i + 1]]); closed.push(c); }
          draw();
        }).catch(() => got.delete(k)));
      }
    });
  }

  // ---------- Layers switch ----------
  const btn = document.createElement("button");
  btn.type = "button"; btn.id = "skiCamperBtn";
  btn.title = "Japan: Michi-no-eki, expressway rest areas, RV parks, onsen, gas, laundries, ferries and roads closed in winter, for a camper van trip";
  const place = () => { if (!btn.isConnected && window.tfSkiSlot) window.tfSkiSlot("places", btn, { label: "Camper stops (Japan)", sym: "🚐", bg: "#2f9e44" }); btn.hidden = !inJapan(map.getBounds()); };
  const setBtn = () => { btn.setAttribute("aria-pressed", String(on)); btn.classList.toggle("on", on); };
  btn.addEventListener("click", () => {
    on = !on;
    try { localStorage.setItem("tf:skiCamper", String(on)); } catch {}
    sync();
  });

  // ---------- drawing ----------
  map.createPane("camper").style.zIndex = 425;
  const renderer = L.canvas({ pane: "camper", padding: 0.3, tolerance: 8 });
  if (window.tfSkiTapThrough) window.tfSkiTapThrough(renderer);
  const layer = L.layerGroup();
  let selected = null;
  // Older data has no h: a short piece with no name counts only among a crowd of them (10 more within 1.5 km), so a gap
  // never opens in a mountain road mapped in short pieces.
  const short = (c) => !c.n && !c.ref && !c.h && L.latLng(c.ll[0]).distanceTo(c.ll[c.ll.length - 1]) < 500;
  const small = (c) => {
    if (c.sm == null) c.sm = c.h ? !c.n && !c.ref && /^(residential|service)/.test(c.h)
      : short(c) && closed.filter((o) => Math.abs(o.g[0] - c.g[0]) < 0.0135 && Math.abs(o.g[1] - c.g[1]) < 0.0185 && short(o)).length > 10;
    return c.sm;
  };
  const shownZone = () => on && isSki() && map.getZoom() >= MIN_Z && inJapan(map.getBounds());
  function draw() {
    layer.clearLayers();
    if (!shownZone()) return;
    // Stops: all the ground a tilted 3D map shows (index.html tfSeen), as huts do; the flat box missed the far ones in
    // web and native 3D (Japan report N4, 2026-12-16). Closed roads keep the flat box (a line, not a pin).
    const z = map.getZoom(), b = map.getBounds().pad(0.2), seen = window.tfSeen ? window.tfSeen(0.2) : b;
    // A small street (h: residential or service road) waits for a close
    // zoom: the 51 lanes of one holiday village by Niseko were a red tangle on the whole valley (alex 2026-12-23).
    for (const c of closed) {
      if (z < 14 && small(c)) continue;
      if (!b.intersects(L.latLngBounds(c.ll))) continue;
      const ln = L.polyline(c.ll, { renderer, color: "#e03131", weight: z >= 11 ? 4 : 3, opacity: 0.9, dashArray: "6 5" });
      ln.bindTooltip(`Closed in winter${c.n ? `: ${esc(c.n)}` : ""}`, { sticky: true });
      ln.on("click", (e) => { L.DomEvent.stopPropagation(e); openRoad(c, e.latlng); });
      layer.addLayer(ln);
    }
    for (const p of points) {
      const k = KIND[p.c];
      if (!k || z < k.z || !seen.contains([p.lat, p.lon])) continue;
      const big = p.c === "m" || p.c === "rv" || p.c === "fe";
      // Each stop is its kind's pin (line icon in the kind's colour; alex 2026-12-12: "why in japan i still see dot?",
      // "it is not clear what it is"), with its name beside it in 3D once zoomed in.
      const side = (big ? 30 : 28) + (z >= 13 ? 2 : 0);
      const m = window.tfPinDot
        ? window.tfPinDot([p.lat, p.lon], { renderer, icon: k.i, c: k.c, side, on: selected === p, title: p.n || k.n, tfSub: k.n, label: p.n || "", labelZoom: 13 })
        : L.circleMarker([p.lat, p.lon], { renderer, radius: (big ? 7 : 5) + (z >= 13 ? 1 : 0), color: selected === p ? "#ffe14d" : "#fff", weight: selected === p ? 3 : 2, fillColor: k.c, fillOpacity: 1 });
      m.bindTooltip(esc(p.n || k.n), { direction: "top", offset: [0, -side / 2] });
      m.on("click", (e) => { L.DomEvent.stopPropagation(e); open(p); });
      layer.addLayer(m);
    }
  }
  function sync() {
    place(); setBtn();
    const want = shownZone();
    if (want && !map.hasLayer(layer)) layer.addTo(map);
    if (!want && map.hasLayer(layer)) map.removeLayer(layer);
    draw();
    if (want) loadView();
  }
  map.on("moveend", sync);
  window.addEventListener("tf:seen", sync);   // the 3D map moved by itself (a tilt, a flight): stops on the far ground (map3d.js)

  // ---------- the stop's box ----------
  const dlg = document.createElement("dialog");
  dlg.className = "cv-dlg";
  dlg.setAttribute("aria-label", "Camper stop");
  document.body.appendChild(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { selected = null; draw(); });
  const YES = { yes: "Yes", no: "No" };
  function show(html) {
    dlg.innerHTML = `<button type="button" class="cv-x" aria-label="Close">✕</button>${html}`;
    dlg.querySelector(".cv-x").onclick = () => dlg.close();
    const jp = dlg.querySelector("[data-jp]");
    if (jp) jp.onclick = (e) => { e.preventDefault(); dlg.close(); window.tfJapanese.open(); };
    if (!dlg.open) dlg.showModal();
  }
  // JMA's warnings for the town a stop or road is in (japan-snow.js, guarded: it loads with Skiing's extras).
  const townWarn = (lat, lon) => { const el = dlg.querySelector("[data-jp-town]"); try { if (el && window.tfJpAlerts && window.tfJpAlerts.town) window.tfJpAlerts.town(lat, lon, el); } catch {} };
  function open(p) {
    selected = p; draw();
    const k = KIND[p.c], t = p.t || {}, ll = `${p.lat},${p.lon}`;
    const rows = [
      t["name:ja"] && ["Japanese name", t["name:ja"]],
      t.opening_hours && ["Open", t.opening_hours === "24/7" ? "24 hours" : t.opening_hours],
      (t.charge || t.fee) && ["Price", t.charge || YES[t.fee] && (t.fee === "no" ? "Free" : "Paid") || t.fee],
      t["bath:type"] && ["Bath", t["bath:type"] === "onsen" ? "Hot spring (onsen)" : t["bath:type"]],
      t["bath:open_air"] === "yes" && ["Outdoor bath", "Yes (rotenburo)"],
      t.power_supply && ["Power", YES[t.power_supply] || t.power_supply],
      t.shower && ["Shower", YES[t.shower] || t.shower],
      t.toilets && ["Toilets", YES[t.toilets] || t.toilets],
      t.brand && ["Brand", t.brand],
      t.operator && ["Run by", t.operator],
      t.phone && ["Phone", t.phone],
      (t["description:en"] || t.description) && ["Notes", t["description:en"] || t.description],
    ].filter(Boolean);
    const ferries = p.c === "fe" ? `<h3 style="margin:12px 0 4px;font-size:.9rem">Car ferries between Hokkaido and Honshu</h3><ul>${FERRIES.map(([n, r, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${esc(n)} ↗</a>: ${esc(r)}</li>`).join("")}</ul><p class="cv-small">Book a camper van spot ahead in winter; times change with the season.</p>` : "";
    // p.r: a Japanese-only name read in letters when the data was built, so it is there with no signal (scripts/ja-romaji.mjs).
    show(`<h2>${esc(p.n || k.n)}</h2>
      ${p.r ? `<p class="cv-read"><b translate="no">${esc(p.r)}</b> <span class="cv-small">Name read automatically, may be wrong.</span></p>` : ""}
      <div class="cv-sub" style="--c:${k.c}">${window.tfPin ? window.tfPin(k.i, { c: k.c, size: "sm" }) : "<i></i>"}${esc(k.n)}</div>
      ${k.what ? `<p>${esc(k.what)}</p>` : ""}
      ${rows.length ? `<dl>${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl>` : ""}
      <div class="cv-acts">
        <a class="go" href="https://www.google.com/maps/dir/?api=1&destination=${ll}" target="_blank" rel="noopener">Directions</a>
        ${siteOf(t.website) ? `<a href="${esc(siteOf(t.website))}" target="_blank" rel="noopener">Website ↗</a>` : ""}
        ${window.tfJapanese ? `<a href="#" data-jp="1">🗣 Japanese help</a>` : ""}
        ${t["name:ja"] || /[\u3040-\u30ff\u4e00-\u9fff]/.test(p.n || "") ? `<a href="${window.tfJapanese ? window.tfJapanese.url(t["name:ja"] || p.n) : "#"}" target="_blank" rel="noopener">Translate the name ↗</a>` : ""}
      </div>
      <div data-jp-town></div>
      ${ferries}
      <p class="cv-small">From OpenStreetMap, updated weekly. Hours and winter closing change: check before you count on it.</p>`);
    townWarn(p.lat, p.lon);
  }
  function openRoad(c, at) {
    show(`<h2>${esc(c.n || "Road")}${c.ref && c.ref !== c.n ? ` (${esc(c.ref)})` : ""}</h2>
      <div class="cv-sub" style="--c:#e03131"><i></i>Closed in winter</div>
      <p>Mapped as closed to cars in winter.</p>
      ${c.why && !/[@;]|^(yes|no|winter)$/i.test(c.why) ? `<p class="cv-small">As mapped: ${esc(c.why)}</p>` : ""}
      <p class="cv-small">From OpenStreetMap. Not every winter closure is mapped: mountain passes like this are often shut from about November to late April or May. Today's closures: the road authority, JARTIC (jartic.or.jp) or, in Hokkaido, Hokkaido's road information (info-road.hdb.hkd.mlit.go.jp).</p>
      <div data-jp-town></div>`);
    if (at) townWarn(at.lat, at.lng);
  }

  // ---------- the map key ----------
  (window.tfSkiKeyExtra = window.tfSkiKeyExtra || []).push(() => {
    if (!shownZone()) return "";
    const z = map.getZoom();
    return Object.values(KIND).filter((k) => z >= k.z).map((k) => `<li><span class="sk-kic">${window.tfPin ? window.tfPin(k.i, { c: k.c, size: "sm" }) : `<i style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${k.c}"></i>`}</span>${esc(k.n)}</li>`).join("")
      + `<li><span class="sk-kic"><i style="display:inline-block;width:22px;border-top:3px dashed #e03131;vertical-align:middle"></i></span>Road closed in winter</li>`;
  });

  new MutationObserver(() => sync()).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  const lm = document.getElementById("layersMenu");
  if (lm) new MutationObserver(() => { if (!btn.isConnected) place(); }).observe(lm, { childList: true, subtree: true });
  window.tfCamper = { open, sync };
  // Offline maps (offline.js) saved in Skiing in Japan keep the camper stops of the area too (alex's camper van trip in
  // Hokkaido, 2026-12-10: no signal on many roads). box: [south, west, north, east].
  window.tfCamperOffline = async (box) => {
    if (!(box[2] > 24 && box[0] < 46.5 && box[3] > 122 && box[1] < 146.5)) return { data: [], tiles: [] };
    const d = await loadIdx();
    const keys = Object.entries((d && d.tiles) || {}).filter(([, t]) => t.box[0] <= box[2] && t.box[2] >= box[0] && t.box[1] <= box[3] && t.box[3] >= box[1]).map(([k]) => k);
    return { data: ["jp/c/index", ...keys.map((k) => "jp/c/" + k), "data/jma-towns"].map((n) => new URL(`${n}.json`, location.href).href), tiles: [] };
  };
  sync();
})();
