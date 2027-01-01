// Japan's rain and snow radar in Skiing (alex 2026-12-16, Japan full check E12: "Hide them, add Japan radar"). While
// the map is in Japan, Layers drops the switches whose data is Canada's only (Environment Canada's radar and smoke,
// BC's snowmobile clubs and closures: they showed nothing there) and its Radar switch is this one instead: the Japan
// Meteorological Agency's high-resolution precipitation nowcast (radar, 1 km, every 5 minutes, the last 3 hours),
// read straight from jma.go.jp as map pictures (reuse allowed with credit, Government of Japan Standard Terms of Use,
// compatible with CC BY 4.0). On the flat map, the web 3D map and native 3D (through radar.js's native layer).
// Like every Japan feature, only in Skiing and only while the map is in Japan.
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L) return;
  const $ = (id) => document.getElementById(id);
  const isSki = () => document.body.classList.contains("sport-ski");
  const inJapan = (ll) => ll.lat > 24 && ll.lat < 46.5 && ll.lng > 122 && ll.lng < 146.5;
  const is3d = () => map.getContainer().classList.contains("is3d");
  const T = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v === "true"; } catch { return d; } };
  // "tf:setting" tells account.js (optional sign-in) to save it to the rider's account, as radar.js does
  const put = (k, v) => { try { localStorage.setItem(k, String(v)); window.dispatchEvent(new Event("tf:setting")); } catch {} };
  const BASE = "https://www.jma.go.jp/bosai/jmatile/data/nowc/";
  const ATTR = 'Radar: <a href="https://www.jma.go.jp/bosai/nowc/" target="_blank" rel="noopener">Japan Meteorological Agency</a>';
  const OPACITY = 0.7;
  // JMA draws the nowcast at zooms 4, 6, 8 and 10 only: the odd ones come back as empty pictures (checked 2026-12-16,
  // Fable review). Every map asks for the even zoom at or under its own and enlarges it.
  const levelOf = (z) => { z = Math.max(4, Math.min(10, Math.floor(z))); return z - (z % 2); };
  // JMA's own colours for the nowcast, mm of rain (or melted snow) per hour
  const KEY = [["#f2f2ff", "Under 1"], ["#a0d2ff", "1"], ["#218cff", "5"], ["#0041ff", "10"], ["#faf500", "20"], ["#ff9900", "30"], ["#ff2800", "50"], ["#b40068", "80+"]];

  // ---------- in Japan: Canada-only switches go, this one comes ----------
  const css = document.createElement("style");
  css.textContent = `body.tf-in-jp #radarBtn, body.tf-in-jp #smokeBtn, body.tf-in-jp #rdBar, body.tf-in-jp #smBar { display: none !important; }
body.tf-in-jp .sk-layer:has(input[data-k="club"]), body.tf-in-jp .sk-layer:has(input[data-k="sledzone"]) { display: none !important; }
/* (Canada's own: Rogers Pass permits, resorts' uphill routes and gates; Japan second look Z19, 2027-01-01) */
body.tf-in-jp #rogersBtn, body.tf-in-jp #uphillBtn, body.tf-in-jp #slackBtn { display: none !important; }
body.tf-in-jp #sbCard { display: none !important; }   /* (the Ski sheet's list of Canadian snowmobile clubs) */
#jrBar .cl-key i { border-color: #0002; }`;
  document.head.append(css);
  let jp = false;
  function where() {
    const now = isSki() && inJapan(map.getCenter());
    if (now === jp && btn.isConnected) return;
    jp = now;
    document.body.classList.toggle("tf-in-jp", jp);
    window.dispatchEvent(new Event("tf:jp"));   // radar.js and smoke.js go quiet in Japan, and come back out of it
    place();
    btn.hidden = !jp;
    apply();
  }

  // ---------- the frames ----------
  let times = [], timesAt = 0, timesP = null, frame = 0;   // validtime strings, oldest first
  function getTimes(force) {
    if (times.length && !force && Date.now() - timesAt < 120000) return Promise.resolve(times);
    if (timesP) return timesP;
    timesP = fetch(BASE + "targetTimes_N1.json", { cache: "no-cache" })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((a) => {
        const t = (Array.isArray(a) ? a : []).filter((x) => x && x.basetime === x.validtime && (x.elements || []).includes("hrpns")).map((x) => x.validtime).sort();
        if (!t.length) throw new Error("no radar times");
        times = t; timesAt = Date.now();
        return times;
      })
      .finally(() => { timesP = null; });
    return timesP;
  }
  const last = () => Math.max(0, times.length - 1);
  const msOf = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));   // JMA names times in UTC
  const tilesUrl = () => { const t = times[frame]; return t ? `${BASE}${t}/none/${t}/surf/hrpns/{z}/{x}/{y}.png` : ""; };
  const clock = (ms) => new Date(ms).toLocaleTimeString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])\.?m\.?/i, " $1m");
  const label = () => {
    if (!times.length) return T("Now");
    const ms = msOf(times[frame]);
    return frame === last() && Date.now() - ms < 15 * 60000 ? T("Latest") : clock(ms);
  };

  // ---------- flat map, web 3D, native 3D ----------
  map.createPane("jpradar").style.zIndex = 379;   // where radar.js's radar goes: over the photos, under trails and pins
  const EvenTiles = L.TileLayer.extend({ _clampZoom(z) { return levelOf(z); } });
  // Two layers in turn: the new frame loads under the shown one, which goes once it's in (no blink while it plays).
  let flat = null, old = null;
  const drop = (l) => { if (l && map.hasLayer(l)) map.removeLayer(l); };
  function draw2d() {
    const u = on && jp && !is3d() ? tilesUrl() : "";
    if (!u) { drop(flat); drop(old); flat = old = null; return; }
    if (flat && flat._url === u) { if (!map.hasLayer(flat)) flat.addTo(map); return; }
    drop(old);
    old = flat;
    const l = (flat = new EvenTiles(u, { pane: "jpradar", opacity: OPACITY, minZoom: 4, bounds: [[20, 118], [48, 150]], attribution: ATTR }));
    l.once("load", () => { if (old && old !== flat) { drop(old); old = null; } });
    l.addTo(map);
  }
  function sync3d() {
    const gl = window.trailMap3d;
    if (!gl || !window.maplibregl) return;
    const go = () => {
      const u = on && jp ? tilesUrl() : "", lv = levelOf(gl.getZoom() + 1);   // MapLibre's zoom is Leaflet's minus one
      const src = gl.getSource("jpradar");
      if (!u || (src && src._lv !== lv)) { if (gl.getLayer("jpradar")) gl.removeLayer("jpradar"); if (gl.getSource("jpradar")) gl.removeSource("jpradar"); }
      if (!u) return;
      if (src && src._lv === lv) { if (src._u !== u) { src._u = u; src.setTiles([u]); } return; }
      // Only that level's pictures, enlarged closer in (MapLibre asks for no other zoom)
      gl.addSource("jpradar", { type: "raster", tiles: [u], tileSize: 256, minzoom: lv, maxzoom: lv, attribution: ATTR });
      Object.assign(gl.getSource("jpradar"), { _u: u, _lv: lv });
      const before = ["clouds", "osm-roads", "lines"].find((id) => gl.getLayer(id));
      gl.addLayer({ id: "jpradar", type: "raster", source: "jpradar", paint: { "raster-opacity": OPACITY, "raster-fade-duration": 0 } }, before);
    };
    if (!gl._jrZoom) { gl._jrZoom = true; gl.on("zoomend", () => { if (on && jp) sync3d(); }); }
    try { go(); } catch { gl.once("style.load", () => { try { go(); } catch {} }); }
  }
  window.addEventListener("tf:map3d", () => setTimeout(sync3d, 0));
  // Flat map <-> web 3D: the flat layer goes under 3D and comes back after (map3d.js "tf:3d", both ways).
  window.addEventListener("tf:3d", () => { if (on && jp) draw(); });
  // Native 3D: radar.js's "radar" layer shows this one while the map is in Japan (its own radar has nothing there).
  // The native map asks for the zoom it shows up to maxzoom: the even level under the page's zoom, in the address too
  // so a new level reaches the native side (it skips a send with the same address).
  let nativeLv = 0;
  const nativeData = () => { nativeLv = levelOf(map.getZoom()); return on && jp && times.length
    ? JSON.stringify({ tiles: `${tilesUrl()}?lv=${nativeLv}`, maxzoom: nativeLv, opacity: OPACITY, credit: ATTR, caption: `${T("Radar")}: ${label()} · ${T("Japan Meteorological Agency")}` })
    : null; };
  const sendNative = () => { if (window.tfNative && window.tfNative.isOpen && window.tfNative.isOpen() && window.tfNative.send) window.tfNative.send("radar"); };
  let t3 = 0;
  function draw() { draw2d(); sendNative(); clearTimeout(t3); t3 = setTimeout(sync3d, playing ? 0 : 250); whenEl.textContent = label(); here(); }

  // ---------- the bar ----------
  const wrap = map.getContainer().parentElement;
  const bar = document.createElement("div");
  bar.className = "cl-bar"; bar.id = "jrBar"; bar.hidden = true; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", "Japan rain and snow radar");
  bar.innerHTML = `<div class="cl-row"><button type="button" id="jrPlay" aria-label="Play">▶</button>
<input type="range" id="jrFrame" min="0" max="36" step="1" value="36" aria-label="Radar time">
<span class="cl-when" id="jrWhen">Latest</span>
<button type="button" id="jrClose" aria-label="Turn radar off">✕</button></div>
<p class="cl-here" id="jrHere" aria-live="polite"></p>
<div class="cl-key" id="jrKey"><span><b>mm/h</b></span>${KEY.map(([c, w]) => `<span><i style="background:${c}"></i>${w}</span>`).join("")}</div>`;
  wrap.append(bar);
  const slider = $("jrFrame"), whenEl = $("jrWhen"), playBtn = $("jrPlay");
  let note = "";
  function here() {
    const el = $("jrHere");
    if (!times.length) { el.textContent = note || T("Loading the radar…"); return; }
    // Source and time next to the value (alex's rule 9): the newest picture's time, the reader's own clock.
    el.innerHTML = `<span>Rain or snow falling (snow melted), in mm per hour, a new picture every 5 minutes.</span> <span>Newest:</span> ${clock(msOf(times[last()]))} <span>(your time), from the Japan Meteorological Agency.</span>`;
  }
  function setFrame(f, from) {
    frame = Math.max(0, Math.min(last(), Math.round(f)));
    slider.max = String(last());
    if (from !== "slider") slider.value = String(frame);
    draw();
  }
  slider.addEventListener("input", () => setFrame(+slider.value, "slider"));
  let playing = 0;
  function stop() { clearInterval(playing); playing = 0; playBtn.textContent = "▶"; playBtn.setAttribute("aria-label", "Play"); }
  playBtn.addEventListener("click", () => {
    if (playing) return stop();
    if (frame >= last()) setFrame(0);
    playBtn.textContent = "❚❚"; playBtn.setAttribute("aria-label", "Pause");
    playing = setInterval(() => { if (frame >= last()) stop(); else setFrame(frame + 1); }, is3d() ? 1000 : 450);
  });
  $("jrClose").addEventListener("click", () => btn.click());
  // Clouds on too: their bar sits at the bottom, this one just above it (as radar.js does).
  function placeBar() {
    bar.hidden = !(on && jp);
    const other = [...wrap.querySelectorAll(".cl-bar:not(#jrBar)")].find((b) => !b.hidden && getComputedStyle(b).display !== "none");
    bar.style.bottom = "";
    if (!bar.hidden && other) bar.style.bottom = `${(parseFloat(getComputedStyle(bar).bottom) || 0) + other.offsetHeight + 8}px`;
  }

  // ---------- the switch, next to where Environment Canada's Radar sits ----------
  const btn = document.createElement("button");
  btn.id = "jpRadarBtn"; btn.type = "button"; btn.hidden = true; btn.setAttribute("aria-pressed", "false");
  btn.title = "Rain and snow radar for Japan: where it's falling now and the last 3 hours, every 5 minutes (Japan Meteorological Agency), on the flat and 3D maps";
  btn.textContent = "🌧 Radar";
  function place() {
    if (btn.isConnected) return;
    const list = document.querySelector("#layersMenu .lm-overlays"), rb = $("radarBtn");
    if (rb && rb.parentElement === list) rb.after(btn); else if (list) list.prepend(btn);
  }
  let on = get("tf:jpRadar", false);
  function apply() {
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", String(on));
    placeBar();
    if (on && jp) {
      here();
      getTimes(true).then(() => { note = ""; setFrame(last()); }, () => { note = T("Couldn't load the radar, try again soon."); here(); });
    } else {
      stop();
      draw2d(); sync3d(); sendNative();
    }
  }
  btn.addEventListener("click", () => { on = !on; put("tf:jpRadar", on); apply(); });
  // New pictures every 5 minutes: on the latest, it moves on with them.
  // The same picture time after new times come in (the list moves on by one every 5 minutes), or the newest.
  function refresh() {
    const atEnd = frame === last(), t = times[frame];
    getTimes(true).then(() => { const i = times.indexOf(t); setFrame(atEnd || i < 0 ? last() : i); }, () => {});
  }
  setInterval(() => { if (on && jp && !playing && document.visibilityState === "visible") refresh(); }, 300000);
  document.addEventListener("visibilitychange", () => { if (on && jp && document.visibilityState === "visible") refresh(); });
  map.on("moveend", () => { where(); if (on && jp && levelOf(map.getZoom()) !== nativeLv) sendNative(); });
  new MutationObserver(where).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", () => { if (on && jp) placeBar(); });
  // Clouds' bar shown or hidden: this one moves above it (as radar.js does).
  const mo = new MutationObserver(() => { if (on && jp) placeBar(); });
  const watch = () => wrap.querySelectorAll(".cl-bar:not(#jrBar)").forEach((b) => mo.observe(b, { attributes: true, attributeFilter: ["hidden"] }));
  watch();
  new MutationObserver(watch).observe(wrap, { childList: true });
  window.tfJpRadar = { nativeData, inJapan: () => jp };
  where();
})();
