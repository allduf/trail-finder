// Two Japan-only Skiing layers from Japan's government (alex 2026-11-01: "Look for other reference sources for Japan ski
// trip"), shown only while the map is in Japan, like the other Japan features:
//  - ❄ Snow depth (JMA): the Japan Meteorological Agency's AMeDAS stations that measure snow (about 300, many in the
//    ski valleys: Hakuba, Nozawa, Kutchan for Niseko, Furano, Asahikawa), with today's depth and the snow of the last
//    6, 12 and 24 hours, every 10 minutes. Read straight from jma.go.jp (open to other sites; reuse allowed with credit,
//    Government of Japan Standard Terms of Use, compatible with CC BY 4.0). Circle markers, so the 3D map copies them.
//  - 🗾 Japan topo map (GSI): the Geospatial Information Authority of Japan's standard map, Japan's official 1:25,000
//    topo with summer trails, huts, contours and place names, over the photos on the flat map (credit GSI).
// JMA's warnings file for one office (bosai/warning/data/r8/<office>.json: one report per kind of hazard) -> per town
// code, the codes in force (any status but lifted 解除 or none なし: a downgrade still counts), and the newest report's
// time. An empty or odd file throws, so the saved copy stays (never "none" from a file that said nothing); a town the
// file doesn't name has no entry (the card says "not in JMA's file", never "none"). Outside the page's guard so
// scripts/jan-test.mjs can check it.
// Is the point (x = lon, y = lat) inside a GeoJSON Polygon or MultiPolygon (holes left out)? JMA's town outlines,
// camper stop cards (tfJpAlerts.town). Outside the page's guard so scripts/jan-test.mjs can check it.
// JMA's newest AMeDAS time (latest_time.txt, every 10 min) -> the map file that has snow depth, and its time. Snow is only in
// the on-the-hour file (2026-12-16: 05:00 had 336 stations with snow, 05:10 none), so the layer was empty 50 minutes of
// every hour (Japan report E1). Named in Japan time: 2026-11-02T03:00:00+09:00 -> 20261102030000. Outside the page's
// guard so scripts/jan-test.mjs can check it.
window.tfJpSnowFile = (latest) => {
  const d = new Date(String(latest || "").trim()), p = (n) => String(n).padStart(2, "0");
  if (isNaN(d)) return null;
  const hr = Math.floor(d.getTime() / 3600e3) * 3600e3, j = new Date(hr + 9 * 3600e3);
  return { name: `${j.getUTCFullYear()}${p(j.getUTCMonth() + 1)}${p(j.getUTCDate())}${p(j.getUTCHours())}0000`, at: new Date(hr).toISOString() };
};
window.tfJpInShape = (g, x, y) => {
  const inRing = (ring, cx, cy) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > cy) !== (yj > cy) && cx < ((xj - xi) * (cy - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const polys = !g ? [] : g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  return polys.some((pl) => inRing(pl[0], x, y) && !pl.slice(1).some((h) => inRing(h, x, y)));
};
window.tfJmaParse = (list) => {
  if (!Array.isArray(list) || !list.length) throw new Error("empty");
  // Oldest report first, so a newer report's word on a code (lifted 解除 included) is the one that stays.
  const towns = {}; let latest = "";
  for (const rep of list.filter(Boolean).slice().sort((a, b) => String(a.reportDatetime).localeCompare(String(b.reportDatetime)))) {
    if (rep.reportDatetime > latest) latest = rep.reportDatetime;
    for (const it of (rep.warning && rep.warning.class20Items) || []) {
      const t = towns[it.areaCode] || (towns[it.areaCode] = []);
      for (const k of it.kinds || []) {
        if (!k.code || !k.status) continue;
        const i = t.indexOf(k.code), on = k.status !== "解除" && !/なし/.test(k.status);
        if (on && i < 0) t.push(k.code); else if (!on && i >= 0) t.splice(i, 1);
      }
    }
  }
  if (!latest) throw new Error("no reports");
  return { towns, latest };
};
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const isSki = () => document.body.classList.contains("sport-ski");
  const inJapan = (b) => b.getNorth() > 24 && b.getSouth() < 46.5 && b.getEast() > 122 && b.getWest() < 146.5;
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v === "true"; } catch { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };
  let snowOn = get("tf:jpSnow", true), topoOn = get("tf:jpTopo", false);
  const JMA = "https://www.jma.go.jp/bosai/amedas/";

  // ---------- switches in Skiing's Layers menu ----------
  const snowBtn = document.createElement("button");
  snowBtn.type = "button"; snowBtn.id = "jpSnowBtn";
  snowBtn.title = "Japan: snow depth now and new snow in the last 24 hours at the weather stations (Japan Meteorological Agency)";
  const topoBtn = document.createElement("button");
  topoBtn.type = "button"; topoBtn.id = "jpTopoBtn";
  topoBtn.title = "Japan: the official topo map (GSI), with summer trails, huts and contours, on the flat map";
  function place() {
    if (window.tfSkiSlot) {
      if (!snowBtn.isConnected) window.tfSkiSlot("wx", snowBtn, { label: "Snow depth (Japan)", sym: "❄", bg: "#1c7ed6" });
      if (!topoBtn.isConnected) window.tfSkiSlot("places", topoBtn, { label: "Japan topo map (GSI)", sym: "🗾", bg: "#c92a2a" });
    }
    const jp = inJapan(map.getBounds());
    snowBtn.hidden = topoBtn.hidden = !jp;
    snowBtn.setAttribute("aria-pressed", String(snowOn)); snowBtn.classList.toggle("on", snowOn);
    topoBtn.setAttribute("aria-pressed", String(topoOn)); topoBtn.classList.toggle("on", topoOn);
  }
  snowBtn.addEventListener("click", () => { snowOn = !snowOn; put("tf:jpSnow", snowOn); sync(); });
  topoBtn.addEventListener("click", () => { topoOn = !topoOn; put("tf:jpTopo", topoOn); sync(); });

  // ---------- GSI topo ----------
  map.createPane("jptopo").style.zIndex = 250;   // over the photos (tile pane 200), under every line and dot
  const topo = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png", {
    pane: "jptopo", minZoom: 5, maxZoom: 18, maxNativeZoom: 18, bounds: [[20, 122], [46.5, 154]],
    attribution: '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">GSI Japan</a> (国土地理院)',
  });

  // ---------- JMA snow depth ----------
  map.createPane("jpsnow").style.zIndex = 430;
  const renderer = L.canvas({ pane: "jpsnow", padding: 0.3, tolerance: 8 });
  if (window.tfSkiTapThrough) window.tfSkiTapThrough(renderer);
  const layer = L.layerGroup();
  let stations = null, obs = null, obsAt = 0, obsTime = "", loading = null;
  const load = () => {
    if (loading) return loading;
    if (obs && Date.now() - obsAt < 10 * 60e3) return Promise.resolve();
    loading = Promise.all([
      stations ? Promise.resolve(stations) : fetch(JMA + "const/amedastable.json").then((r) => r.json()),
      fetch(JMA + "data/latest_time.txt", { cache: "no-cache" }).then((r) => r.text()),
    ]).then(([st, t]) => {
      stations = st;
      const f = window.tfJpSnowFile(t);
      if (!f) throw new Error("no time");
      obsTime = f.at;
      return fetch(`${JMA}data/map/${f.name}.json`, { cache: "no-cache" }).then((r) => r.json());
    }).then((o) => { obs = o; obsAt = Date.now(); }).catch(() => {}).finally(() => { loading = null; });
    return loading;
  };
  const deg = (a) => a[0] + a[1] / 60;
  const val = (o, k) => (o && Array.isArray(o[k]) && o[k][1] === 0 && o[k][0] != null ? o[k][0] : null);   // [value, quality flag 0 = good]
  // (dark enough for the pin's white snowflake: the light blues of the old dots hid it)
  const colour = (cm) => cm >= 200 ? "#862e9c" : cm >= 100 ? "#5f3dc4" : cm >= 50 ? "#1864ab" : cm >= 10 ? "#1c7ed6" : "#5c7cfa";
  let selected = null;
  function draw() {
    layer.clearLayers();
    if (!stations || !obs) return;
    const b = window.tfSeen ? window.tfSeen(0.2) : map.getBounds().pad(0.2), z = map.getZoom();   // the ground a tilted 3D map shows too (Japan report N4)
    for (const [id, o] of Object.entries(obs)) {
      const cm = val(o, "snow"), s = stations[id];
      if (cm == null || !s) continue;
      const ll = [deg(s.lat), deg(s.lon)];
      if (!b.contains(ll)) continue;
      const fresh = val(o, "snow24h");
      // Each station is a snowflake pin in its depth's colour (alex 2026-12-12: "why in japan i still see dot?"), with its
      // depth beside it in 3D once zoomed in.
      const m = window.tfPinDot
        ? window.tfPinDot(ll, { renderer, icon: "snow", c: colour(cm), side: z >= 10 ? 30 : 28, on: selected === id, title: s.enName, tfSub: "Snow depth station", label: `${cm} cm`, labelZoom: 12 })
        : L.circleMarker(ll, { renderer, radius: z >= 10 ? 9 : 7, color: selected === id ? "#ffe14d" : "#fff", weight: selected === id ? 3 : 2, fillColor: colour(cm), fillOpacity: 1 });
      // Zoomed in, each station keeps a short label (depth, and new snow in 24 h); further out, on hover only.
      m.bindTooltip(z >= 11 ? `${cm} cm${fresh ? ` (+${fresh})` : ""}` : `${esc(s.enName)}: ${cm} cm${fresh ? `, +${fresh} cm in 24 h` : ""}`, { direction: "top", offset: [0, -(z >= 10 ? 11 : 9)], permanent: z >= 11, className: "jp-snow-tip" });
      m.on("click", (e) => { L.DomEvent.stopPropagation(e); open(id); });
      layer.addLayer(m);
    }
  }
  const css = document.createElement("style");
  css.textContent = `.leaflet-tooltip.jp-snow-tip { padding: 1px 5px; font-size: .72rem; font-weight: 700; }
dialog.jps-dlg { border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 16px; width: min(420px, calc(100vw - 24px)); box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; font-size: .92rem; box-sizing: border-box; }
dialog.jps-dlg::backdrop { background: rgba(0,0,0,.55); }
dialog.jps-dlg h2 { margin: 0 38px 2px 0; font-family: var(--font-display); font-size: 1.2rem; }
dialog.jps-dlg .jps-x { position: absolute; top: 10px; right: 10px; width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 18px; cursor: pointer; }
dialog.jps-dlg dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 10px 0; }
dialog.jps-dlg dt { color: var(--muted); } dialog.jps-dlg dd { margin: 0; font-weight: 700; }
dialog.jps-dlg .jps-small { font-size: .78rem; color: var(--muted); }
dialog.jps-dlg a { color: var(--accent); font-weight: 600; }`;
  document.head.appendChild(css);
  const dlg = document.createElement("dialog");
  dlg.className = "jps-dlg"; dlg.setAttribute("aria-label", "Snow depth");
  document.body.appendChild(dlg);
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { selected = null; draw(); });
  function open(id) {
    const s = stations[id], o = obs[id];
    selected = id; draw();
    const row = (k, n) => { const v = val(o, k); return v == null ? "" : `<dt>${n}</dt><dd>${v} cm</dd>`; };
    const temp = val(o, "temp");
    const at = new Date(obsTime).toLocaleString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
    dlg.innerHTML = `<button type="button" class="jps-x" aria-label="Close">✕</button>
      <h2>❄ ${esc(s.enName)}</h2>
      <div class="jps-small"><span lang="ja">${esc(s.kjName)}</span> · weather station at ${esc(s.alt)} m</div>
      <dl>${row("snow", "Snow on the ground")}${row("snow24h", "New snow, 24 h")}${row("snow12h", "New snow, 12 h")}${row("snow6h", "New snow, 6 h")}${temp != null ? `<dt>Temperature</dt><dd>${temp}°C</dd>` : ""}</dl>
      <p class="jps-small">Measured ${esc(at)} (your time), in the valley where the station is: the slopes above usually have more. From the <a href="https://www.jma.go.jp/bosai/amedas/#amdno=${esc(id)}&elem=snow" target="_blank" rel="noopener">Japan Meteorological Agency</a> (AMeDAS).</p>`;
    dlg.querySelector(".jps-x").onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
  }

  function sync() {
    place();
    const jp = isSki() && inJapan(map.getBounds());
    const wantTopo = jp && topoOn;
    if (wantTopo && !map.hasLayer(topo)) topo.addTo(map);
    if (!wantTopo && map.hasLayer(topo)) map.removeLayer(topo);
    const wantSnow = jp && snowOn && map.getZoom() >= 6;
    if (wantSnow && !map.hasLayer(layer)) layer.addTo(map);
    if (!wantSnow && map.hasLayer(layer)) map.removeLayer(layer);
    if (wantSnow) load().then(draw); else layer.clearLayers();
  }
  // ---------- JMA advisories and volcano alert levels, on Japan's avalanche cards ----------
  // alex's Japan trip (2026-12-10, "the best and safest data possible"). The Japan Meteorological Agency's warnings and
  // advisories for the ski towns (avalanche advisory, heavy snow, blizzard, snow accretion), read from its own files
  // (jma.go.jp/bosai/warning/data/r8/<office>.json, the address since JMA's May 2026 rework; one report per kind of
  // hazard, so a town's state is every report together), and its volcano alert levels (volcano/data/warning.json: only
  // volcanoes above Level 1 are listed). Shown as JMA gives them, by town, with the time; never turned into a rating.
  // The last answer is kept on the device, shown with its time when there's no signal. winter.js calls
  // tfJpAlerts.html(lat, lon) on its avalanche cards and redraws them on "tf:jp-alerts".
  // Ski towns: [JMA town code, office file, English name, lat, lon] (codes from JMA's area.json, 2026-12-10).
  const TOWNS = [["0140000", "016000", "Kutchan", 42.86, 140.70], ["0139500", "016000", "Niseko", 42.86, 140.66], ["0139700", "016000", "Rusutsu", 42.75, 140.89],
    ["0139600", "016000", "Makkari", 42.77, 140.80], ["0140900", "016000", "Akaigawa (Kiroro)", 43.08, 140.98],
    ["0145800", "012000", "Higashikawa (Asahidake)", 43.66, 142.80], ["0145900", "012000", "Biei", 43.52, 142.58], ["0146000", "012000", "Kamifurano", 43.42, 142.65],
    ["0122900", "012000", "Furano", 43.32, 142.35], ["2048500", "200000", "Hakuba", 36.70, 137.84], ["2048600", "200000", "Otari", 36.79, 137.87], ["2021200", "200000", "Omachi (Kashimayari)", 36.62, 137.80],
    ["2056300", "200000", "Nozawa Onsen", 36.92, 138.44], ["2056100", "200000", "Yamanouchi (Shiga Kogen)", 36.74, 138.50], ["1521700", "150000", "Myoko", 36.88, 138.18],
    ["1546100", "150000", "Yuzawa", 36.86, 138.78]];
  // JMA's codes for the kinds that matter on snow (from its warning page, 2026-12-10), with its Japanese name.
  const KIND = { "22": ["Avalanche advisory", "なだれ注意報"], "12": ["Heavy snow advisory", "大雪注意報"], "06": ["Heavy snow warning", "大雪警報"],
    "36": ["Heavy snow emergency warning", "大雪特別警報"], "13": ["Snowstorm advisory", "風雪注意報"], "02": ["Blizzard warning", "暴風雪警報"],
    "32": ["Blizzard emergency warning", "暴風雪特別警報"], "15": ["Strong wind advisory", "強風注意報"], "05": ["Storm warning", "暴風警報"],
    "35": ["Storm emergency warning", "暴風特別警報"], "26": ["Snow accretion advisory", "着雪注意報"], "25": ["Icing advisory", "着氷注意報"],
    "20": ["Dense fog advisory", "濃霧注意報"], "17": ["Snowmelt advisory", "融雪注意報"], "10": ["Heavy rain advisory", "大雨注意報"], "03": ["Heavy rain warning", "大雨警報"],
    "33": ["Heavy rain emergency warning", "大雨特別警報"], "14": ["Thunderstorm advisory", "雷注意報"], "23": ["Low temperature advisory", "低温注意報"] };
  // Volcano alert levels in JMA's English words (codes 11-15 = Levels 1-5).
  const VLEVEL = ["", "Potential for increased activity", "Do not approach the crater", "Do not approach the volcano", "Evacuation of the elderly and others", "Evacuate"];
  const NEAR_KM = 15;
  const km = (a, b, c, d) => Math.hypot(a - c, (b - d) * Math.cos((a * Math.PI) / 180)) * 111;
  const saved = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  // tried: the last ask per file, so a failed one (no signal) waits 2 minutes before the next (cards redraw on each answer).
  const alerts = {}, asking = {}, tried = {};
  const getOffice = (o) => {
    // A saved copy only in today's shape and under a day old (older: as good as none, like the Niseko report).
    if (!alerts[o]) { const v = saved("tf:jpWarn:" + o); alerts[o] = v && v.towns && typeof v.towns === "object" && v.at > 0 ? v : null; }
    if (alerts[o] && Date.now() - alerts[o].at > 24 * 3600e3) alerts[o] = null;
    const c = alerts[o];
    if (asking[o] || (c && Date.now() - c.at < 10 * 60e3) || Date.now() - (tried[o] || 0) < 2 * 60e3) return asking[o] || Promise.resolve();
    tried[o] = Date.now();
    asking[o] = fetch(`https://www.jma.go.jp/bosai/warning/data/r8/${o}.json`, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((list) => {
      const { towns, latest } = window.tfJmaParse(list);
      const same = c && JSON.stringify(c.towns) === JSON.stringify(towns) && c.report === latest;
      alerts[o] = { at: Date.now(), report: latest, towns }; keep("tf:jpWarn:" + o, alerts[o]);
      if (!same) window.dispatchEvent(new CustomEvent("tf:jp-alerts"));
    }).catch(() => {}).finally(() => { asking[o] = null; });
    return asking[o];
  };
  let volc = ((v) => (v && Array.isArray(v.items) && v.at > 0 ? v : null))(saved("tf:jpVolc")), volcAsk = null;
  const getVolc = () => {
    if (volcAsk || (volc && Date.now() - volc.at < 60 * 60e3) || Date.now() - (tried.volc || 0) < 2 * 60e3) return volcAsk || Promise.resolve();
    tried.volc = Date.now();
    const V = "https://www.jma.go.jp/bosai/volcano/";
    volcAsk = Promise.all([fetch(V + "const/volcano_list.json").then((r) => r.json()), fetch(V + "data/warning.json", { cache: "no-cache" }).then((r) => r.json())]).then(([vl, w]) => {
      const where = new Map(vl.map((v) => [String(v.code), v])), items = [];
      for (const rep of w) for (const vi of rep.volcanoInfos || []) {
        if (!/対象火山/.test(vi.type || "")) continue;
        for (const it of vi.items || []) for (const a of it.areas || []) {
          const v = where.get(String(a.code));
          if (v) items.push({ code: it.code, name: it.name, en: v.name_en, ja: v.name_jp, lat: +v.latlon[0], lon: +v.latlon[1], since: rep.reportDatetime });
        }
      }
      volc = { at: Date.now(), items }; keep("tf:jpVolc", volc);
      window.dispatchEvent(new CustomEvent("tf:jp-alerts"));
    }).catch(() => {}).finally(() => { volcAsk = null; });
    return volcAsk;
  };
  // Times in Japan's own time, and said so: at home before the trip, the phone's time read as Japan's (alex 2026-12-30).
  const when = (t, bare) => { const fr = window.tfLang && window.tfLang.lang === "fr"; return new Date(t).toLocaleString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Tokyo" }) + (bare ? "" : fr ? " (heure du Japon)" : " (Japan time)"); };
  // ---------- The JMA town of any point in Japan (camper stops, alex's camper van trip 2026-12-10) ----------
  // B7 of the Japan report: warnings for the places on the drive, not only the ski towns. data/jma-towns.json (built
  // by scripts/jma-towns.mjs from JMA's own lists) gives each town's office and box; where boxes overlap, JMA's own
  // outline of each town (common/const/geojson/class20s/<code>.json, open to other sites) settles it. Answers are kept
  // on the device, so a stop's town is known with no signal after the first look.
  let townIdx = null, townAsk = null;
  const townList = () => townIdx ? Promise.resolve(townIdx) : townAsk || (townAsk = fetch(new URL("data/jma-towns.json", location.href).href).then((r) => r.json()).then((d) => (townIdx = d && d.towns) || {}).catch(() => { townAsk = null; return {}; }));
  const inShape = window.tfJpInShape;
  const shapes = {}, townOf = saved("tf:jpTownAt") || {};
  const townAt = (lat, lon) => {
    const key = lat.toFixed(3) + "," + lon.toFixed(3);
    if (townOf[key] && townIdx && townIdx[townOf[key]]) return Promise.resolve([townOf[key]]);
    return townList().then((idx) => {
      const c = Object.keys(idx).filter((k) => { const t = idx[k]; return lat >= t[2] && lat <= t[4] && lon >= t[3] && lon <= t[5]; });
      if (!c.length) return [];
      const done = (code) => { townOf[key] = code; const ks = Object.keys(townOf); if (ks.length > 400) delete townOf[ks[0]]; keep("tf:jpTownAt", townOf); return [code]; };
      if (c.length === 1) return done(c[0]);
      return Promise.all(c.map((k) => shapes[k] || (shapes[k] = fetch(`https://www.jma.go.jp/bosai/common/const/geojson/class20s/${k}.json`).then((r) => r.json()).catch(() => { delete shapes[k]; return null; }))))
        .then((gs) => {
          const hit = c.find((k, i) => gs[i] && (gs[i].features || []).some((f) => inShape(f.geometry, lon, lat)));
          if (hit) return done(hit);
          // No outline to ask (no signal): every town it may be in (never a guess shown as its town), not kept, so the
          // next look with signal settles it.
          return c;
        });
    });
  };
  // One town's warnings line, as JMA gives them, with the report time and source.
  const townRow = (code) => {
    const f = townIdx && townIdx[code] && townIdx[code][0], o = f && alerts[f];
    if (!o) return `<span>${tried[f] && !asking[f] ? "couldn't be read (no connection, or JMA didn't answer)" : "loading…"}</span>`;
    if (!Array.isArray(o.towns[code])) return "<span>not in JMA's file</span>";
    const codes = o.towns[code], named = codes.filter((c) => KIND[c]).map((c) => `<b>${esc(KIND[c][0])}</b> <span lang="ja">(${KIND[c][1]})</span>`), other = codes.filter((c) => !KIND[c]);
    return named.length || other.length ? named.join(", ") + (other.length ? `${named.length ? ", " : ""}<span>JMA codes</span> ${esc(other.join(", "))}` : "") : "<span>no JMA warning or advisory listed</span>";
  };
  const volcHtml = (vs) => vs.map((v) => { const n = +v.code - 10; return `<div class="av-warn"><b>${esc(v.en)} (${esc(v.ja)})</b>: <b>${n >= 1 && n <= 5 ? `<span>volcanic alert level</span> ${n}` : "<span>volcanic information</span>"}</b> <span lang="ja">${esc(v.name)}</span>${n >= 1 && n <= 5 ? `<br><span>JMA's words for this level:</span> “${esc(VLEVEL[n])}”` : ""}<br><span>Japan Meteorological Agency</span> ${Date.parse(v.since) > 0 ? ` (<span>since</span> ${esc(when(v.since))})` : ""}.${volc && Date.now() - volc.at > 24 * 3600e3 ? ` <span>Saved copy from</span> ${esc(when(volc.at))}.` : ""} <a href="https://www.data.jma.go.jp/vois/data/tokyo/STOCK/activity_info/map_0.html" target="_blank" rel="noopener">JMA volcano page</a></div>`; }).join("");
  // Volcano levels only, for hut and tour cards (Japan report E4, 2026-12-16: Tokachidake's Level 2 showed on the spot and
  // avalanche cards but not on the huts and tours beside the crater). Same 15 km as the avalanche cards.
  const volcNear = (lat, lon) => { if (lat == null || !(lat > 24 && lat < 46.5 && lon > 122 && lon < 146.5)) return ""; getVolc(); const vs = ((volc && volc.items) || []).filter((v) => km(lat, lon, v.lat, v.lon) <= NEAR_KM); return vs.length ? volcHtml(vs) : ""; };
  window.tfJpAlerts = {
    volcano: volcNear,
    // A camper stop's town: JMA's warnings and advisories there (heavy snow, blizzard, storm, icing...), with the time
    // of JMA's report and a link. Facts as JMA gives them: no driving advice. into = the card's element to fill; it is
    // filled again when JMA's answer comes in (only while it is still on the page).
    town: (lat, lon, into) => {
      if (!into || lat == null || !(lat > 24 && lat < 46.5 && lon > 122 && lon < 146.5)) return;
      const H = `<h3 style="margin:12px 0 4px;font-size:.9rem">Weather warnings and advisories (JMA)</h3>`;
      into.innerHTML = H + "<p><span>loading…</span></p>";
      const fill = (codes) => {
        if (!into.isConnected) return;
        const ts = codes.filter((c) => townIdx && townIdx[c]);
        if (!ts.length) { into.innerHTML = ""; return; }
        // None could be read (no signal): one line, not one a town and another on which town it is (alex 2026-12-30, Niseko).
        if (ts.every((c) => { const f = townIdx[c][0]; return !alerts[f] && tried[f] && !asking[f]; })) {
          into.innerHTML = H + `<p><span>Couldn't be read (no connection, or JMA didn't answer).</span> <a href="https://www.jma.go.jp/bosai/warning/" target="_blank" rel="noopener">jma.go.jp</a></p>`;
          return;
        }
        const os = ts.map((c) => alerts[townIdx[c][0]]).filter(Boolean), at = os.length ? Math.min(...os.map((x) => x.at)) : 0;
        const rep = os.map((x) => x.report).filter(Boolean).sort().pop(), old = at && Date.now() - at > 3 * 3600e3;
        into.innerHTML = H + (ts.length > 1 ? "<p><span>Which town this is couldn't be checked (no connection): the towns it may be in.</span></p>" : "")
          + ts.map((c) => `<p><b>${esc(townIdx[c][1])}</b>: ${townRow(c)}</p>`).join("")
          + `<p class="cv-small">${rep ? `<span>JMA's latest report</span> ${esc(when(rep))} (<span>read</span> ${esc(when(at, true))}). ` : ""}${old ? "<span>Newer ones may be out.</span> " : ""}<span>For the whole town, as the Japan Meteorological Agency gives them.</span> <a href="https://www.jma.go.jp/bosai/warning/" target="_blank" rel="noopener">jma.go.jp</a></p>`;
      };
      townAt(lat, lon).then((codes) => {
        fill(codes);
        [...new Set(codes.filter((c) => townIdx && townIdx[c]).map((c) => townIdx[c][0]))].forEach((o) => getOffice(o).then(() => fill(codes)));
      }).catch(() => { if (into.isConnected) into.innerHTML = ""; });
    },
    // The cards' part for a spot: JMA's advisories in each ski town within 15 km, and any volcano above Level 1 within
    // 15 km. Empty away from those towns and volcanoes. Asks JMA in the background when the saved answer is old.
    html: (lat, lon) => {
      if (lat == null || !(lat > 24 && lat < 46.5 && lon > 122 && lon < 146.5)) return "";
      const near = TOWNS.filter((t) => km(lat, lon, t[3], t[4]) <= NEAR_KM);
      [...new Set(near.map((t) => t[1]))].forEach(getOffice); getVolc();
      const vs = ((volc && volc.items) || []).filter((v) => km(lat, lon, v.lat, v.lon) <= NEAR_KM);
      let html = "";
      if (vs.length) html += volcHtml(vs);
      if (near.length) {
        // None of them could be read (no signal): said once, not once a town (rehearsal 2026-12-23).
        const allOut = near.length > 1 && near.every((t) => !alerts[t[1]] && tried[t[1]] && !asking[t[1]]);
        const rows = allOut ? `<li><b>${near.map((t) => esc(t[2])).join(", ")}</b>: <span>couldn't be read (no connection, or JMA didn't answer)</span></li>` : near.map((t) => {
          const o = alerts[t[1]];
          if (!o) return `<li><b>${esc(t[2])}</b>: <span>${tried[t[1]] && !asking[t[1]] ? "couldn't be read (no connection, or JMA didn't answer)" : "loading…"}</span></li>`;
          if (!Array.isArray(o.towns[t[0]])) return `<li><b>${esc(t[2])}</b>: <span>not in JMA's file</span></li>`;
          const codes = o.towns[t[0]];
          const named = codes.map((c) => KIND[c] ? `<b>${esc(KIND[c][0])}</b> <span lang="ja">(${KIND[c][1]})</span>` : "").filter(Boolean);
          const other = codes.filter((c) => !KIND[c]).length;
          return `<li><b>${esc(t[2])}</b>: ${named.length ? named.join(", ") : other ? "" : "<span>no JMA warning or advisory listed</span>"}${other ? `${named.length ? ", " : ""}<span>JMA codes</span> ${esc(codes.filter((c) => !KIND[c]).join(", "))}` : ""}</li>`;
        }).join("");
        const ats = near.map((t) => alerts[t[1]]).filter(Boolean), at = ats.length ? Math.min(...ats.map((x) => x.at)) : 0;
        const old = at && Date.now() - at > 3 * 3600e3, rep = ats.map((x) => x.report).filter(Boolean).sort().pop();
        html += `<h5>Weather warnings and advisories (JMA)</h5><ul class="av-adv">${rows}</ul><p class="sk-note">${rep ? `<span>JMA's latest report</span> ${esc(when(rep))} (<span>read</span> ${esc(when(at, true))}) ` : ""}${old ? `<span>Newer ones may be out.</span> ` : ""}<span>By town, as the Japan Meteorological Agency gives them. An avalanche advisory is JMA's, for the town; it is not a danger rating.</span> <a href="https://www.jma.go.jp/bosai/warning/" target="_blank" rel="noopener">jma.go.jp</a></p>`;
      }
      return html;
    },
  };
  // This file loads with Skiing's extras, maybe after the avalanche card is drawn: draw it again with this part.
  window.dispatchEvent(new CustomEvent("tf:jp-alerts"));

  map.on("moveend zoomend", sync);
  window.addEventListener("tf:seen", sync);   // the 3D map moved by itself (a tilt, a flight): stations on the far ground (map3d.js)
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  setInterval(() => { if (map.hasLayer(layer)) load().then(draw); }, 10 * 60e3);
  sync();
})();
