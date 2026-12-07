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
  function hide() { if (shown) { map.removeLayer(shown); shown = null; } bar.hidden = true; coming = false; }
  const closeBtn = `<button type="button" aria-label="Close"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>`;
  function say(html) { bar.innerHTML = html + closeBtn; bar.querySelector("button").addEventListener("click", hide); bar.hidden = false; }
  function show(r) {
    hide();
    // Split at Pause, as on the ride's page.
    const brk = new Set(r.breaks || []), parts = [];
    r.points.forEach((p, i) => { if (!parts.length || brk.has(i)) parts.push([]); parts[parts.length - 1].push([p[0], p[1]]); });
    const ll = parts.flat();
    if (ll.length < 2) return false;
    const o = { renderer, pane: "rideShow", interactive: false };
    shown = L.layerGroup([
      L.polyline(parts, { ...o, color: "#fff", weight: 9, opacity: 0.95 }),
      L.polyline(parts, { ...o, color: TRACK, weight: 5, opacity: 1 }),
      L.circleMarker(ll[0], { ...o, radius: 7, color: "#fff", weight: 2.5, fillColor: "#1f9d55", fillOpacity: 1 }),
      L.circleMarker(ll[ll.length - 1], { ...o, radius: 7, color: "#fff", weight: 2.5, fillColor: "#d92b2b", fillOpacity: 1 }),
    ]).addTo(map);
    const st = r.stats || {};
    const meta = [r.start ? fmtDay(r.start) : "", km(st.dist)].filter(Boolean).join(" · ");
    say(`<span><b>${esc(r.title || "Ride")}</b><small>${esc(meta)}</small></span>`);
    sportAt = sportNow();
    if (phone()) { const b = document.querySelector('#tabbar [data-nav="map"]'); if (b) b.click(); }
    // The sheet down to its lowest, then the ride framed under the bar (index.html's fitBounds leaves out the sheet).
    if (phone() && window.tfSnapTo) window.tfSnapTo("peek");
    const b = L.latLngBounds(ll);
    setTimeout(() => map.fitBounds(b, phone() ? { paddingTopLeft: [24, 150], paddingBottomRight: [24, 24], maxZoom: 17 } : { paddingTopLeft: [60, 90], paddingBottomRight: [60, 60], maxZoom: 17 }), 350);
    return true;
  }
  // Another sport picked: the ride goes (a sport set again to the same one, as a settings sync does, keeps it).
  window.addEventListener("tf:sport", (e) => { if (shown && e.detail !== sportAt) hide(); });
  window.tfRideShow = {
    show: (id) => loadRide(id).then((r) => {
      coming = false;
      if (r && r.points && show(r)) return true;
      say(`<span><b>This ride couldn't be shown on the map</b><small>It may have been deleted, or it has no GPS points.</small></span>`);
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
.rs-bar button { flex: none; width: 34px; height: 34px; border-radius: 50%; border: 1px solid var(--line); background: var(--chip, #eee); color: var(--fg); cursor: pointer; display: grid; place-items: center; }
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
