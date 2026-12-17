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
  const put = (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} };
  const BASE = "https://www.jma.go.jp/bosai/jmatile/data/nowc/";
  const ATTR = 'Radar: <a href="https://www.jma.go.jp/bosai/nowc/" target="_blank" rel="noopener">Japan Meteorological Agency</a>';
  const OPACITY = 0.7, MAXZ = 10;
  // JMA's own colours for the nowcast, mm of rain (or melted snow) per hour
  const KEY = [["#f2f2ff", "Under 1"], ["#a0d2ff", "1"], ["#218cff", "5"], ["#0041ff", "10"], ["#faf500", "20"], ["#ff9900", "30"], ["#ff2800", "50"], ["#b40068", "80+"]];

  // ---------- in Japan: Canada-only switches go, this one comes ----------
  const css = document.createElement("style");
  css.textContent = `body.tf-in-jp #radarBtn, body.tf-in-jp #smokeBtn, body.tf-in-jp #rdBar, body.tf-in-jp #smBar,
body.tf-in-jp .sk-layer:has(input[data-k="club"]), body.tf-in-jp .sk-layer:has(input[data-k="sledzone"]) { display: none !important; }
#jrBar .cl-key i { border-color: #0002; }`;
  document.head.append(css);
  let jp = false;
  function where() {
    const now = isSki() && inJapan(map.getCenter());
    if (now === jp && btn.isConnected) return;
    jp = now;
    document.body.classList.toggle("tf-in-jp", jp);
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
  let flat = null;
  function draw2d() {
    const u = on && jp && !is3d() ? tilesUrl() : "";
    if (!u) { if (flat && map.hasLayer(flat)) map.removeLayer(flat); return; }
    if (!flat) flat = L.tileLayer(u, { pane: "jpradar", opacity: OPACITY, maxNativeZoom: MAXZ, minZoom: 4, bounds: [[20, 118], [48, 150]], attribution: ATTR });
    else if (flat._url !== u) flat.setUrl(u, false);
    if (!map.hasLayer(flat)) flat.addTo(map);
  }
  function sync3d() {
    const gl = window.trailMap3d;
    if (!gl || !window.maplibregl) return;
    const go = () => {
      const u = on && jp ? tilesUrl() : "";
      if (!u) { if (gl.getLayer("jpradar")) gl.removeLayer("jpradar"); if (gl.getSource("jpradar")) gl.removeSource("jpradar"); return; }
      const src = gl.getSource("jpradar");
      if (src) { if (src._u !== u) { src._u = u; src.setTiles([u]); } return; }
      gl.addSource("jpradar", { type: "raster", tiles: [u], tileSize: 256, maxzoom: MAXZ, attribution: ATTR });
      gl.getSource("jpradar")._u = u;
      const before = ["clouds", "osm-roads", "lines"].find((id) => gl.getLayer(id));
      gl.addLayer({ id: "jpradar", type: "raster", source: "jpradar", paint: { "raster-opacity": OPACITY, "raster-fade-duration": 0 } }, before);
    };
    try { go(); } catch { gl.once("style.load", () => { try { go(); } catch {} }); }
  }
  window.addEventListener("tf:map3d", () => setTimeout(sync3d, 0));
  // Native 3D: radar.js's "radar" layer shows this one while the map is in Japan (its own radar has nothing there).
  const nativeData = () => (on && jp && times.length
    ? JSON.stringify({ tiles: tilesUrl(), maxzoom: MAXZ, opacity: OPACITY, credit: ATTR, caption: `${T("Radar")}: ${label()} · ${T("Japan Meteorological Agency")}` })
    : null);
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
  setInterval(() => {
    if (!on || !jp || playing || document.visibilityState !== "visible") return;
    const atEnd = frame === last();
    getTimes(true).then(() => setFrame(atEnd ? last() : frame), () => {});
  }, 300000);
  map.on("moveend", where);
  new MutationObserver(where).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", () => { if (on && jp) placeBar(); });
  window.tfJpRadar = { nativeData, inJapan: () => jp };
  where();
})();
