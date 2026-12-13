// One saved ride on the main map (alex 2026-12-07: "The map we see now should be only a picture and when you click on
// it it brings you on the map and highlight the trail"). ride.html shows a ride's map as a still picture; a tap on it
// opens index.html#showride=<id>, and here that ride is drawn on top of everything (white edge, the ride's pink, start
// and finish dots), framed above the phone's sheet, with a bar naming it and a button to close it. Every sport: ride.html
// lists the rides of the sport that is on, so a ride usually opens in the sport it was recorded in. The phone's native
// map copies the flat map's lines (native-map.js snapshot), so the ride shows in native 3D too, with no app build.
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L) return;
  const TRACK = "#ff5c93";   // ride.html's --track (dark), the colour the rider saw on the ride's page
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const phone = () => matchMedia("(max-width: 760px)").matches;
  const LOC = window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA";
  const fmtDay = (t) => new Date(t).toLocaleDateString(LOC, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const km = (m) => (m == null ? "" : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString(LOC, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km`);

  function loadRide(id) {
    return new Promise((ok) => {
      let r;
      try { r = indexedDB.open("trail-finder-rides", 1); } catch { ok(null); return; }
      r.onupgradeneeded = () => {   // same stores as ride.html and rides.js
        const db = r.result;
        db.createObjectStore("rides", { keyPath: "id" });
        db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId");
        db.createObjectStore("current", { keyPath: "id" });
      };
      r.onerror = () => ok(null);
      r.onsuccess = () => {
        const db = r.result;
        try {
          const q = db.transaction("rides").objectStore("rides").get(id);
          q.onsuccess = () => { db.close(); ok(q.result || null); };
          q.onerror = () => { db.close(); ok(null); };
        } catch { db.close(); ok(null); }
      };
    });
  }

  if (!map.getPane("rideShow")) map.createPane("rideShow").style.zIndex = 455;   // above the trails and My rides
  const renderer = L.svg({ pane: "rideShow", padding: 0.3 });
  let shown = null, coming = false, sportAt = null;
  const sportNow = () => { try { const v = localStorage.getItem("tf:sport"); return v && v[0] === '"' ? JSON.parse(v) : v; } catch { return null; } };
  const bar = document.createElement("div");
  bar.className = "rs-bar"; bar.hidden = true;
  map.getContainer().append(bar);
  L.DomEvent.disableClickPropagation(bar);
  // My rides (lines and lime glow), ✓ Ridden (glow and lines) and ★ To ride: hidden while a ride shows, as they were before.
  const OTHER = ["ridesPane", "riddenTrailsHalo", "riddenTrails", "toRide"];
  let hidPanes = [];
  function hide() {
    if (shown) { map.removeLayer(shown); shown = null; }
    hidPanes.forEach(([p, was]) => { p.style.display = was; }); hidPanes = [];   // (removing the ride's lines makes the 3D maps copy again)
    bar.hidden = true; coming = false;
  }
  const START = "#1f9d55", FINISH = "#d92b2b", INK = "#2a0614";
  // Chevrons along the ride pointing the way it went: about 12 over the whole ride (at least 250 m apart), each a small
  // "V" of two short lines (lines, so the flat map, the web 3D map and native 3D all draw them).
  function arrows(parts) {
    const K = Math.cos(parts[0][0][0] * Math.PI / 180), M = 111195;
    const dist = (a, b) => Math.hypot((b[0] - a[0]) * M, (b[1] - a[1]) * M * K);
    let total = 0;
    parts.forEach((pc) => { for (let i = 1; i < pc.length; i++) total += dist(pc[i - 1], pc[i]); });
    const step = Math.max(250, total / 12), arm = Math.min(60, Math.max(20, step * 0.1)), out = [];
    let next = step / 2;
    let along = 0;
    parts.forEach((pc) => {
      for (let i = 1; i < pc.length; i++) {
        const a = pc[i - 1], b = pc[i], d = dist(a, b);
        while (d > 0 && along + d >= next) {
          const t = (next - along) / d, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          const ux = (b[1] - a[1]) * K * M / d, uy = (b[0] - a[0]) * M / d;   // the way it went, east and north, unit
          const tip = (rx, ry) => [p[0] + ry / M, p[1] + rx / (M * K)];
          // the two arms go back from the tip at 40 degrees each side
          const c = Math.cos(0.7), s = Math.sin(0.7);
          const back1 = [-(ux * c - uy * s) * arm, -(uy * c + ux * s) * arm], back2 = [-(ux * c + uy * s) * arm, -(uy * c - ux * s) * arm];
          out.push([tip(back1[0], back1[1]), p, tip(back2[0], back2[1])]);
          next += step;
        }
        along += d;
      }
    });
    return out;
  }
  // A labelled button, not a bare "x" (alex 2026-12-07: "make it easy to unclick it").
  const closeBtn = (label) => `<button type="button" class="rs-hide"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>${label}</button>`;
  function say(html, label = "Hide ride") { bar.innerHTML = html + closeBtn(label); bar.querySelector("button").addEventListener("click", hide); bar.hidden = false; }
  function show(r) {
    hide();
    // Split at Pause, as on the ride's page.
    const brk = new Set(r.breaks || []), parts = [];
    r.points.forEach((p, i) => { if (!parts.length || brk.has(i)) parts.push([]); parts[parts.length - 1].push([p[0], p[1]]); });
    const ll = parts.flat();
    if (ll.length < 2) return false;
    // alex 2026-12-07 (his Pemberton ride on the computer's 3D map): "it is not clear where i went". The ride was a thin
    // pink line among the trail colours, under My rides' lime glow over every trail he has ever ridden. Now, while it
    // shows: My rides' lines and glow are hidden, the ride is a wide pink line with a white edge drawn over everything
    // (z3d: over the web 3D map's other lines too), arrows along it show which way it went, and the start and finish
    // dots are bigger, named in the bar.
    const o = { renderer, pane: "rideShow", interactive: false, z3d: 3 };
    hidPanes = OTHER.map((n) => map.getPane(n)).filter(Boolean).map((p) => { const was = p.style.display; p.style.display = "none"; return [p, was]; });
    shown = L.layerGroup([
      L.polyline(parts, { ...o, color: "#fff", weight: 13, opacity: 1, lineJoin: "round", lineCap: "round" }),
      L.polyline(parts, { ...o, color: TRACK, weight: 8, opacity: 1, lineJoin: "round", lineCap: "round" }),
      ...arrows(parts).map((a) => L.polyline(a, { ...o, color: INK, weight: 3.5, opacity: 1, lineJoin: "round", lineCap: "round" })),
      L.circleMarker(ll[0], { ...o, radius: 10, color: "#fff", weight: 3, fillColor: START, fillOpacity: 1 }),   // pins-ok: a ride's start (o holds interactive: false)
      L.circleMarker(ll[ll.length - 1], { ...o, radius: 10, color: "#fff", weight: 3, fillColor: FINISH, fillOpacity: 1 }),   // pins-ok: a ride's finish (o holds interactive: false)
    ]).addTo(map);
    const st = r.stats || {};
    const meta = [r.start ? fmtDay(r.start) : "", km(st.dist)].filter(Boolean).join(" · ");
    say(`<span><b>${esc(r.title || "Ride")}</b><small>${esc(meta)}</small><small class="rs-key"><i style="background:${START}"></i>Start point <i style="background:${FINISH}"></i>End point</small></span>`);
    sportAt = sportNow();
    if (phone()) { const b = document.querySelector('#tabbar [data-nav="map"]'); if (b) b.click(); }
    // The sheet down to its lowest, then the ride framed under the bar (index.html's fitBounds leaves out the sheet).
    if (phone() && window.tfSnapTo) window.tfSnapTo("peek");
    const b = L.latLngBounds(ll);
    setTimeout(() => {
      // The computer's web 3D map: the camera flies to the whole ride as to a picked trail (index.html focusTrail).
      if (map.getContainer().classList.contains("is3d") && window.tf3dSearchView) {
        const c = b.getCenter();
        const pad = window.tfMapPad ? window.tfMapPad() : { tl: [0, 0], br: [0, 0] };
        window.tf3dSearchView({ lat: c.lat, lon: c.lng, dy: (pad.br[1] - pad.tl[1]) / 2, km: Math.max(1, b.getNorthWest().distanceTo(b.getSouthEast()) / 1000) });
      }
      map.fitBounds(b, phone() ? { paddingTopLeft: [24, 150], paddingBottomRight: [24, 24], maxZoom: 17 } : { paddingTopLeft: [60, 90], paddingBottomRight: [60, 60], maxZoom: 17 });
    }, 350);
    return true;
  }
  // Another sport picked: the ride goes (a sport set again to the same one, as a settings sync does, keeps it).
  window.addEventListener("tf:sport", (e) => { if (shown && e.detail !== sportAt) hide(); });
  window.tfRideShow = {
    show: (id) => loadRide(id).then((r) => {
      coming = false;
      if (r && r.points && show(r)) return true;
      say(`<span><b>This ride couldn't be shown on the map</b><small>It may have been deleted, or it has no GPS points.</small></span>`, "Close");
      return false;
    }),
    hide,
    active: () => coming || !!shown,   // index.html: the first GPS fix doesn't move the map off the ride
  };

  const css = document.createElement("style");
  css.textContent = `
.rs-bar { position: absolute; z-index: 800; top: 12px; left: 50%; transform: translateX(-50%); max-width: calc(100% - 140px); display: flex; align-items: center; gap: 10px;
  padding: 7px 8px 7px 14px; border-radius: 14px; background: var(--bg, #fff); color: var(--fg); box-shadow: 0 2px 10px rgba(0,0,0,.25); border-left: 5px solid ${TRACK}; }
.rs-bar[hidden] { display: none; }
.rs-bar span { display: flex; flex-direction: column; min-width: 0; font-size: .86rem; }
.rs-bar b, .rs-bar small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rs-bar small { color: var(--muted); }
.rs-bar .rs-key { display: flex; align-items: center; gap: 4px; }
.rs-bar .rs-key i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.3); margin-left: 4px; }
.rs-bar .rs-key i:first-child { margin-left: 0; }
.rs-bar .rs-hide { flex: none; height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip, #eee); color: var(--fg); font: inherit; font-weight: 600; font-size: .86rem; line-height: 1; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
@media (max-width: 760px) { .rs-bar { top: calc(env(safe-area-inset-top, 0px) + 84px); left: 12px; right: 12px; transform: none; max-width: none; } .rs-bar span { flex: 1; } }`;
  document.head.append(css);

  // ride.html's picture: #showride=<id>
  const m = location.hash.match(/^#showride=(.+)$/);
  if (m) {
    history.replaceState(null, "", location.pathname + location.search);
    let id = null;
    try { id = decodeURIComponent(m[1]); } catch {}
    coming = !!id;
    const go = () => setTimeout(() => window.tfRideShow.show(id), 600);
    if (id) { if (document.readyState === "complete") go(); else window.addEventListener("load", go); }
  }
})();
