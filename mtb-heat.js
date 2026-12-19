// Mountain biking "Rider heatmap" (alex 2026-12-10: a better heat map, from riders' own shared rides, chose "Yes, from
// shared rides"): where Trail Finder riders who share their rides ("Help improve Trail Finder", share.js) went, from
// data/rider-heat.json (built every night by scripts/build-community.mjs). Only ~11 m cells that 3 or more different riders
// passed through are in the file, so nothing shows one rider's line. Shared lines are already trimmed on the phone (no
// start or end, nothing near private places, only the month), and only bike rides are shared.
// A Layers switch, MTB only, off on a new device. Drawn the same way as Skiing's heatmap (violet, light to deep, smooth
// lines close up) on the flat map, the website's 3D map and the phone's native 3D (window.tfGround.mtbheat, painted here
// and asked for by native-ground.js, so no app build is needed).
(() => {
  "use strict";
  const map = window.tfLeaflet, btn = document.getElementById("riderHeatBtn");
  if (!map || !window.L || !btn) return;
  const KEY = "tf:riderHeat";
  let on = false, heat = null, loading = null, failed = false;
  try { on = JSON.parse(localStorage.getItem(KEY) || "false") === true; } catch {}
  const want = () => on && !document.body.classList.contains("sport-alt");

  // 3-4, 5-9, 10-24, 25+ riders. The same violets as Skiing's heatmap (winter.js HEAT), so a heatmap looks the same in
  // every sport.
  const RAMP = ["#a984ff", "#7c3aed", "#5b13c4", "#3b0764"];
  const LABELS = ["3 to 4 riders", "5 to 9", "10 to 24", "25 or more"];
  const RGB = RAMP.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const level = (v) => (v < 5 ? 1 : v < 10 ? 2 : v < 25 ? 3 : 4);

  function load() {
    if (heat || loading) return loading;
    loading = fetch("data/rider-heat.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        const [cl, co] = d.cell || [0.0001, 0.00015];
        heat = { builtAt: String(d.builtAt || "").replace(/\D/g, ""), squares: Object.values(d.tiles || {}).filter((t) => t && t.box && t.c && t.c.length).map((t) => ({ box: t.box, c: Int32Array.from(t.c), cl, co })) };
        failed = false; refresh();
      })
      .catch(() => { failed = true; sync(); })
      .finally(() => { loading = null; });
    return loading;
  }

  // ---------- painting one 256 px tile ----------
  const tileLat = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / 2 ** z; return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
  const tileLon = (x, z) => (x / 2 ** z) * 360 - 180;
  const mercY = (lat) => { const r = (lat * Math.PI) / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2; };
  const HK = [0.015, 0.219, 0.532, 0.219, 0.015];
  function paint(z, x, y) {
    const out = new ImageData(256, 256);
    if (!heat) return out;
    const n = 2 ** z * 256, top = tileLat(y, z), bottom = tileLat(y + 1, z), left = tileLon(x, z), right = tileLon(x + 1, z);
    const dots = [], smooth = [];
    for (const sq of heat.squares) {
      const [s, w, nn, e] = sq.box;
      if (s > top + 3 * sq.cl || nn < bottom - 3 * sq.cl || w > right + 3 * sq.co || e < left - 3 * sq.co) continue;
      ((sq.co / 360) * n >= 1.5 ? smooth : dots).push(sq);
    }
    if (dots.length) paintDots(out, dots, z, x, y, n, top, bottom, left, right);
    if (smooth.length) paintSmooth(out, smooth, z, x, y, top, bottom, left, right);
    return out;
  }
  // Zoomed out, a cell is under a pixel: each is drawn MIN_PX wide around its middle so one line still shows.
  function paintDots(out, squares, z, x, y, n, top, bottom, left, right) {
    const buf = new Uint16Array(65536), MIN_PX = z <= 10 ? 3 : 2.5, pad = (MIN_PX / n) * 360;
    let any = false;
    for (const sq of squares) {
      const [s, w] = sq.box, cl = sq.cl, co = sq.co, cw = (co / 360) * n, c = sq.c;
      for (let i = 0; i < c.length; i += 3) {
        const lat0 = s + c[i] * cl, lon0 = w + c[i + 1] * co;
        if (lat0 > top + pad || lat0 + cl < bottom - pad || lon0 > right + pad || lon0 + co < left - pad) continue;
        const pxc = ((lon0 + co / 2 + 180) / 360) * n - x * 256, pyc = mercY(lat0 + cl / 2) * n - y * 256;
        const hw = Math.max(MIN_PX, cw) / 2, hh = Math.max(MIN_PX, mercY(lat0) * n - mercY(lat0 + cl) * n) / 2;
        const xa = Math.max(0, Math.floor(pxc - hw)), xb = Math.min(256, Math.ceil(pxc + hw));
        const ya = Math.max(0, Math.floor(pyc - hh)), yb = Math.min(256, Math.ceil(pyc + hh));
        const v = c[i + 2];
        for (let yy = ya; yy < yb; yy++) for (let xx = xa; xx < xb; xx++) { const j = yy * 256 + xx; if (buf[j] < v) buf[j] = v; }
        any = true;
      }
    }
    if (!any) return;
    const o = out.data;
    for (let j = 0; j < 65536; j++) {
      if (!buf[j]) continue;
      const k = level(buf[j]) - 1;
      o[j * 4] = RGB[k][0]; o[j * 4 + 1] = RGB[k][1]; o[j * 4 + 2] = RGB[k][2]; o[j * 4 + 3] = k ? 235 : 200;
    }
  }
  // Close up: the cells blurred a little and blended between cell centres, so a line reads as a smooth line.
  function paintSmooth(out, squares, z, x, y, top, bottom, left, right) {
    const o = out.data, best = new Float32Array(65536), col = new Float32Array(65536);
    const latOf = new Float64Array(256), lonOf = new Float64Array(256);
    for (let p = 0; p < 256; p++) { latOf[p] = tileLat(y + (p + 0.5) / 256, z); lonOf[p] = tileLon(x + (p + 0.5) / 256, z); }
    // One grid for the whole tile, filled from every square it touches (the cells share one grid from 0, 0), then blurred
    // once, so a line crossing a square's edge keeps its width.
    const cl = squares[0].cl, co = squares[0].co;
    const r0 = Math.floor(bottom / cl) - 3, r1 = Math.ceil(top / cl) + 3, c0 = Math.floor(left / co) - 3, c1 = Math.ceil(right / co) + 3;
    const R = r1 - r0 + 1, C = c1 - c0 + 1, N = R * C;
    const occ = new Float32Array(N), lev = new Float32Array(N);
    let any = false;
    for (const sq of squares) {
      const c = sq.c, br = Math.round(sq.box[0] / cl) - r0, bc = Math.round(sq.box[1] / co) - c0;
      for (let i = 0; i < c.length; i += 3) {
        const r = c[i] + br, k = c[i + 1] + bc;
        if (r < 0 || k < 0 || r >= R || k >= C) continue;
        occ[r * C + k] = 1; lev[r * C + k] = level(c[i + 2]); any = true;
      }
    }
    if (!any) return;
    const blur = (f) => {
      const t = new Float32Array(N), u = new Float32Array(N);
      for (let r = 0; r < R; r++) for (let k = 0; k < C; k++) { let v = 0; for (let d = -2; d <= 2; d++) { const kk = k + d; if (kk >= 0 && kk < C) v += f[r * C + kk] * HK[d + 2]; } t[r * C + k] = v; }
      for (let r = 0; r < R; r++) for (let k = 0; k < C; k++) { let v = 0; for (let d = -2; d <= 2; d++) { const rr = r + d; if (rr >= 0 && rr < R) v += t[rr * C + k] * HK[d + 2]; } u[r * C + k] = v; }
      return u;
    };
    const O = blur(occ), Lv = blur(lev);
    for (let py = 0; py < 256; py++) {
      const fr = latOf[py] / cl - 0.5 - r0, ra = Math.floor(fr), ty = fr - ra;
      if (ra < 0 || ra + 1 >= R) continue;
      for (let px = 0; px < 256; px++) {
        const fc = lonOf[px] / co - 0.5 - c0, ca = Math.floor(fc), tx = fc - ca;
        if (ca < 0 || ca + 1 >= C) continue;
        const i0 = ra * C + ca, i1 = i0 + C, wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wc = (1 - tx) * ty, wd = tx * ty;
        const f = O[i0] * wa + O[i0 + 1] * wb + O[i1] * wc + O[i1 + 1] * wd, j = py * 256 + px;
        if (f < 0.2 || f <= best[j]) continue;
        best[j] = f; col[j] = (Lv[i0] * wa + Lv[i0 + 1] * wb + Lv[i1] * wc + Lv[i1 + 1] * wd) / f;
      }
    }
    for (let j = 0; j < 65536; j++) {
      const f = best[j];
      if (f < 0.22) continue;
      const edge = Math.min(1, (f - 0.22) / 0.1), lv = Math.max(0, col[j] - 1), k = Math.min(2, Math.floor(lv)), t = Math.min(1, lv - k), A = RGB[k], B = RGB[k + 1];
      const a = edge * (lv < 1 ? 200 + 35 * lv : 235);
      if (a <= o[j * 4 + 3]) continue;
      o[j * 4] = A[0] + (B[0] - A[0]) * t; o[j * 4 + 1] = A[1] + (B[1] - A[1]) * t; o[j * 4 + 2] = A[2] + (B[2] - A[2]) * t; o[j * 4 + 3] = a;
    }
  }

  // ---------- the flat map ----------
  if (!map.getPane("riderHeat")) map.createPane("riderHeat").style.zIndex = 380;   // under the trail lines
  const Grid = L.GridLayer.extend({
    createTile(c, done) {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 256;
      // Under the phone's own map (html.tf-under) the flat map is hidden: an empty tile, painted once it shows again,
      // so native 3D's own pictures aren't painted twice (as winter.js does).
      if (underNative()) { waiting = true; setTimeout(() => done(null, cv), 0); return cv; }
      setTimeout(() => { cv.getContext("2d").putImageData(paint(c.z, c.x, c.y), 0, 0); done(null, cv); }, 0);
      return cv;
    },
  });
  const underNative = () => document.documentElement.classList.contains("tf-under");
  let waiting = false;
  new MutationObserver(() => { if (waiting && !underNative()) { waiting = false; if (map.hasLayer(grid)) grid.redraw(); } })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  const grid = new Grid({ pane: "riderHeat", minZoom: 7, maxNativeZoom: 16, maxZoom: 20, opacity: 0.85, attribution: "Rider heatmap: Trail Finder riders' shared rides" });
  // Not in window.tfMtbLayers: winter.js puts those back on every switch to MTB, and this one waits for its own switch.

  // ---------- the website's 3D map ----------
  let protocol = false, ver = 0, pending = null;
  function sync3d() {
    const gl = window.trailMap3d;
    if (!gl || !window.maplibregl) return;
    if (!protocol) {
      protocol = true;
      maplibregl.addProtocol("tfriderheat", async (params) => {
        const [z, x, y] = params.url.replace("tfriderheat://", "").split("?")[0].split("/").map(Number);
        return { data: await createImageBitmap(paint(z, x, y)) };
      });
    }
    const apply = () => {
      const show = want() && !!heat;
      if (!gl.getStyle()) throw new Error("3D style not ready");
      const has = !!gl.getLayer("riderheat");
      if (!show) { if (has) gl.removeLayer("riderheat"); if (gl.getSource("riderheat")) gl.removeSource("riderheat"); return; }
      const tiles = [`tfriderheat://{z}/{x}/{y}?v=${ver}`];
      if (gl.getSource("riderheat")) gl.getSource("riderheat").setTiles(tiles);
      else gl.addSource("riderheat", { type: "raster", tiles, tileSize: 256, minzoom: 7, maxzoom: 16, attribution: "Rider heatmap: Trail Finder riders' shared rides" });
      if (!has) gl.addLayer({ id: "riderheat", type: "raster", source: "riderheat", paint: { "raster-fade-duration": 0, "raster-opacity": 0.85 } }, gl.getLayer("osm-roads") ? "osm-roads" : undefined);   // under the roads and trails, as on the flat map
    };
    try { apply(); } catch {
      // One waiting try at a time; it reads the switch when it runs.
      if (pending) return;
      pending = () => { try { apply(); } catch { return; } gl.off("styledata", pending); gl.off("idle", pending); pending = null; };
      gl.on("styledata", pending); gl.on("idle", pending);
    }
  }
  window.addEventListener("tf:map3d", sync3d);

  // ---------- the phone's native 3D (native-ground.js asks for the same pictures) ----------
  // The key's title and the credit go to the phones' own map as words, which the page's French never reaches: said in
  // the app's language here, as Hunting's, Hiking's and Sun and shade's keys are (they showed in English in French: MTB
  // bug hunt pass 5, E7). Read each time they're sent, so the language is the one picked.
  const tr = (x) => (window.tfLang && window.tfLang.t ? window.tfLang.t(x) : x);
  (window.tfGround = window.tfGround || {}).mtbheat = {
    paint: (z, x, y) => (heat ? paint(z, x, y) : null), on: () => want() && !!heat && heat.squares.length > 0,
    ver: () => (heat && heat.builtAt) || "0", min: 7, max: 16, opacity: 0.85, z: 345, get credit() { return tr("Rider heatmap: Trail Finder riders' shared rides"); }, keep: true,
    key: () => ({ t: tr("Rider heatmap"), c: RAMP, l: ["3", "5", "10", "25+"] }),
  };

  // ---------- the switch ----------
  const stat = () => {
    if (!on) return "";
    if (failed) return "Not ready yet";
    if (heat && !heat.squares.length) return "Fills in as riders share their rides";
    return "";
  };
  function sync() {
    btn.setAttribute("aria-pressed", String(on));
    btn.classList.toggle("on", on);
    const s = document.getElementById("riderHeatStat");
    if (s) s.textContent = stat();
  }
  let shownWas = "", wasMtb = false;
  function refresh() {
    wasMtb = want();
    sync();
    const show = want() && !!heat;
    if (show) { if (!map.hasLayer(grid)) grid.addTo(map); else grid.redraw(); }
    else if (map.hasLayer(grid)) map.removeLayer(grid);
    ver++; sync3d();
    const g = show ? "on:" + heat.builtAt : "";
    if (g !== shownWas) { shownWas = g; window.dispatchEvent(new Event("tf:ground")); }
    if (window.tfRenderKey) window.tfRenderKey();
  }
  btn.addEventListener("click", () => {
    on = !on;
    try { localStorage.setItem(KEY, JSON.stringify(on)); } catch {}
    if (on && !heat) load();
    refresh();
  });
  // A sport switch (winter.js setSport changes the body's sport-* classes; it sets the picker's value without a change event).
  wasMtb = want();
  new MutationObserver(() => { const w = want(); if (w === wasMtb) return; wasMtb = w; if (w && !heat) load(); refresh(); })
    .observe(document.body, { attributes: true, attributeFilter: ["class"] });
  if (want()) load();
  sync();

  // For index.html's map key.
  window.tfRiderHeat = {
    on: () => want() && !!heat && heat.squares.length > 0,
    // Fetch the file again (a long-open app after the nightly update; the phone test's stand-in file). Draws only if on.
    reload: () => { heat = null; failed = false; return (loading || Promise.resolve()).then(() => { heat = null; return load(); }); },
    keyItems: () => RAMP.map((c, i) => `<li><i style="background: ${c}"></i>${LABELS[i]}</li>`).join("")
      + `<li>Where Trail Finder riders who share their rides went (Help improve Trail Finder, in My rides). Only spots 3 or more different riders passed show. Not a list of open or allowed trails.</li>`,
  };
})();
