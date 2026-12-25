// Two-finger measure (alex 2026-11-21, "small extras"): hold two fingers still on the map for a moment and a line
// joins them, with the straight-line distance and the height difference between the two spots of ground under them. Slide the fingers to measure
// something else; the map holds still meanwhile. Lift a finger and the result stays a moment, then fades.
// Works on the flat map and the web 3D map, in every sport, on phones and tablets (touch only). The iPhone's own 3D map
// does the same (ios-app/.../NativeFingers.swift; native-fingers.js sends it the words).
// Fingers that move before the moment is up are the map's own (pinch to zoom, twist to turn, slide up to tilt):
// nothing here touches those. Only once two fingers have stayed still does this take their moves.
(() => {
  "use strict";
  const map = window.tfLeaflet, L = window.L;
  const t = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);
  if (!map || !L) return;

  // ---------- the height difference between the two spots (alex 2026-12-25, "All four") ----------
  // From the same terrain heights as the rest of the app (AWS Terrain Tiles, zoom 12: a height about every 25 m, and what
  // Offline maps keep). An estimate, to 10 m; the sea counts as 0. Native 3D asks for the same words (native-fingers.js).
  const Z = 12, tiles = new Map();
  function tile(x, y) {
    const k = `${x}/${y}`;
    if (!tiles.has(k)) {
      if (tiles.size > 11) tiles.delete(tiles.keys().next().value);
      const p = fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${k}.png`).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); }).then(createImageBitmap).then((b) => {
        const c = document.createElement("canvas"); c.width = b.width; c.height = b.height;
        const x2 = c.getContext("2d", { willReadFrequently: true });
        x2.drawImage(b, 0, 0);
        return x2.getImageData(0, 0, c.width, c.height);
      });
      tiles.set(k, p);
      p.catch(() => tiles.delete(k));
    }
    return tiles.get(k);
  }
  async function heightAt(p) {
    const n = 2 ** Z, la = (p.lat * Math.PI) / 180, fx = ((((p.lng + 180) / 360) % 1) + 1) % 1 * n, fy = ((1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2) * n;
    const d = await tile(Math.floor(fx), Math.floor(fy)), i = (Math.floor((fy % 1) * d.height) * d.width + Math.floor((fx % 1) * d.width)) * 4;
    return Math.max(0, d.data[i] * 256 + d.data[i + 1] + d.data[i + 2] / 256 - 32768);
  }
  // The words for it ("about 240 m height difference"), or "" when the heights can't be had (no signal).
  async function rise(a, b) {
    try {
      const [x, y] = await Promise.all([heightAt(a), heightAt(b)]), m = Math.round(Math.abs(x - y) / 10) * 10, U = window.tfUnits;
      const h = U && U.imp() ? U.ele(m) : `${m.toLocaleString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA")} m`;
      return isFinite(m) ? t(m ? `about ${h} height difference` : "about the same height") : "";
    } catch { return ""; }
  }
  window.tfFingers = { rise };

  if (!("ontouchstart" in window)) return;
  // It showed while moving the map (alex 2026-11-22: "it appears when I don't really want to see it"): now both fingers
  // must come down together (TOGETHER_MS: a second finger added to a pan or a pinch never counts) and stay still
  // for 1 s (alex: "hold still for 1sec").
  const HOLD_MS = 1000, STILL_PX = 8, SHOW_MS = 2500, TOGETHER_MS = 250;
  let firstAt = 0;

  const css = document.createElement("style");
  css.textContent = `
.fm-layer { position: fixed; inset: 0; z-index: 3000; pointer-events: none; }
.fm-layer[hidden] { display: none; }
.fm-layer svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.fm-layer .fm-label { position: absolute; left: 0; top: 0; white-space: nowrap; padding: 5px 12px; border-radius: 14px; background: rgba(255,255,255,.96);
  color: #14211a; font: 700 14px/18px system-ui, -apple-system, sans-serif; box-shadow: 0 1px 4px rgba(0,0,0,.3); transition: opacity .4s; }
.fm-layer .fm-label small { display: block; text-align: center; font-size: 13px; font-weight: 600; }
.fm-layer.fm-fade { opacity: 0; transition: opacity .4s; }
`;
  document.head.append(css);
  const box = document.createElement("div");
  box.className = "fm-layer"; box.hidden = true; box.setAttribute("aria-hidden", "true");
  box.innerHTML = '<svg aria-hidden="true"><path class="fm-case" fill="#14211a" stroke="#14211a" stroke-opacity=".85" stroke-width="5" stroke-linecap="round"/>'
    + '<path class="fm-line" fill="#fff" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/></svg><div class="fm-label"></div>';
  document.body.append(box);
  const caseEl = box.querySelector(".fm-case"), lineEl = box.querySelector(".fm-line"), label = box.querySelector(".fm-label");

  // The web 3D map while it's showing (map3d.js), else the flat map.
  const gl = () => {
    const g = window.tf3dGl ? window.tf3dGl() : null;
    return g && map.getContainer().classList.contains("is3d") ? g : null;
  };
  const onMap = (el) => {
    if (!el || !el.closest) return false;
    const g = gl();
    if (g) return g.getCanvasContainer().contains(el);
    return map.getContainer().contains(el) && !el.closest(".leaflet-control-container, .leaflet-popup, .leaflet-marker-pane, .leaflet-tooltip-pane");
  };
  // The spot of ground under a point on the screen (MapLibre reads the mountains' heights under it in 3D).
  function ground(x, y) {
    const g = gl();
    if (g) {
      const r = g.getCanvasContainer().getBoundingClientRect();
      const p = g.unproject([x - r.left, y - r.top]);
      if (!p || !isFinite(p.lat) || !isFinite(p.lng) || Math.abs(p.lat) > 85) return null;
      // A point on the sky comes back as the horizon: only a spot that lands back under the finger is ground.
      const back = g.project(p);
      return back && Math.hypot(back.x - (x - r.left), back.y - (y - r.top)) <= 12 ? L.latLng(p.lat, p.lng) : null;
    }
    const r = map.getContainer().getBoundingClientRect();
    const p = map.containerPointToLatLng(L.point(x - r.left, y - r.top));
    return p && isFinite(p.lat) && isFinite(p.lng) ? p : null;
  }
  // Metres under 1 km (to 10 m past 100 m), then km: the same as NativeFingers.swift.
  const fmt = (m) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.dist(m, true) : (m < 1000 ? `${Math.round(m / (m < 100 ? 1 : 10)) * (m < 100 ? 1 : 10)} m` : `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km`));

  // active: the line shows and follows two fingers; held: this touch keeps its moves from the map until every finger
  // is up (a finger left on the map would otherwise move it from where it went down).
  let start = null, last = null, timer = 0, active = false, held = false, fadeT = 0;
  const pts = (e) => [[e.touches[0].clientX, e.touches[0].clientY], [e.touches[1].clientX, e.touches[1].clientY]];
  function draw(a, b) {
    const dot = (p) => `M${p[0] + 5} ${p[1]}a5 5 0 1 0 -10 0a5 5 0 1 0 10 0`;
    const d = `M${a[0]} ${a[1]}L${b[0]} ${b[1]}${dot(a)}${dot(b)}`;
    caseEl.setAttribute("d", d); lineEl.setAttribute("d", d);
    asked++;
    const ga = ground(a[0], a[1]), gb = ground(b[0], b[1]);
    // A finger on the sky (far tilted 3D views) has no ground under it: the line shows, with no distance.
    label.hidden = !(ga && gb);
    if (label.hidden) return;
    const far = fmt(ga.distanceTo(gb));
    label.textContent = `${window.tfLang && window.tfLang.lang === "fr" ? far.replace(".", ",") : far} ${t("straight line")}`;
    // The heights come a moment after the distance. While the fingers slide the last ones stay, for 0.3 s at most, so an
    // old height never stands beside a new distance on a slow signal.
    if (performance.now() - upAt > 300) up = "";
    showUp(a, b);
    const my = asked;
    rise(ga, gb).then((s) => { if (my === asked) { up = s; upAt = performance.now(); showUp(a, b); } });
  }
  let up = "", upAt = 0, asked = 0;
  function showUp(a, b) {
    const old = label.querySelector("small");
    if (old) old.remove();
    if (up) label.append(Object.assign(document.createElement("small"), { textContent: up }));
    const w = label.offsetWidth, h = label.offsetHeight;
    const x = Math.min(Math.max(8, (a[0] + b[0]) / 2 - w / 2), innerWidth - w - 8), y = Math.min(Math.max(8, Math.min(a[1], b[1]) - 70), innerHeight - h - 8);
    label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  const reset = () => { clearTimeout(timer); timer = 0; start = null; };
  function finish() {
    reset();
    if (!active) return;
    active = false;   // held stays until every finger is up
    clearTimeout(fadeT);
    fadeT = setTimeout(() => { box.classList.add("fm-fade"); fadeT = setTimeout(() => { box.hidden = true; box.classList.remove("fm-fade"); }, 400); }, SHOW_MS);
  }

  addEventListener("touchstart", (e) => {
    if (active) { if (e.touches.length > 2) finish(); return; }
    if (held) return;
    reset();
    if (e.touches.length === 1) firstAt = e.timeStamp;
    const together = e.changedTouches.length === 2 || e.timeStamp - firstAt <= TOGETHER_MS;
    if (e.touches.length !== 2 || !together || ![...e.touches].every((p) => onMap(p.target))) return;
    start = last = pts(e);
    timer = setTimeout(() => {
      timer = 0;
      if (!start) return;
      active = held = true;
      clearTimeout(fadeT); box.classList.remove("fm-fade"); box.hidden = false;
      draw(last[0], last[1]);
    }, HOLD_MS);
  }, { capture: true, passive: true });

  // Before the moment is up, moving fingers are the map's (left alone); once measuring, the moves are only the line's.
  // Lifting a finger always reaches the map, so its own pinch and twist end cleanly.
  addEventListener("touchmove", (e) => {
    if (held) {
      e.preventDefault(); e.stopPropagation();
      if (!active || e.touches.length < 2) return;
      const p = pts(e);
      draw(p[0], p[1]);
      return;
    }
    if (!start || e.touches.length !== 2) return;
    const p = pts(e);
    if (p.some((q, i) => Math.hypot(q[0] - start[i][0], q[1] - start[i][1]) > STILL_PX)) reset();
    else last = p;
  }, { capture: true, passive: false });
  const lifted = (e) => {
    const n = e.touches ? e.touches.length : 0;
    if ((active || start) && n < 2) finish();
    if (!n) held = false;
  };
  addEventListener("touchend", lifted, { capture: true, passive: true });
  addEventListener("touchcancel", lifted, { capture: true, passive: true });
})();
