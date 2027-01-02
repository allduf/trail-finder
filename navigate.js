// Ride mode: the main map follows you while you ride, with an arrow for the way you're facing, the screen kept on,
// the ride recorded, and a strip at the bottom saying which trail you're on, how much of it is left, and which
// trails branch off at the next junction (alex, 2026-10-16: "what does my app miss to be a great navigation app").
// The ride is recorded into the same IndexedDB store as ride.html ("trail-finder-rides", "current"), so Stop and
// save hands it to ride.html#save for the title, photos and My rides.
// Needs window.tfNav from index.html: { map, ways(), load(), difficulty(tags), DIFF, diffColor(d), youLayer }.
(() => {
  "use strict";
  const nav = window.tfNav, STATS = window.tfRideStats;   // STATS: ride-stats.js, the numbers shared with ride.html
  if (!nav || !STATS) return;
  const map = nav.map;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // Same rules as ride.html, so a ride recorded here gives the same numbers there.
  const MAX_ACC_M = 30, MIN_STEP_M = 5, MAX_SPEED_MS = 33;
  const ON_TRAIL_M = 25;      // within this of a trail line counts as on it (GPS under trees is often 10-20 m out)
  const STAY_M = 40;          // keep the trail you're on until you're this far from it, so a side trail doesn't steal it
  const AHEAD_M = 2000;       // look this far ahead for the next junction
  const RIDE_ZOOM = 16;
  // The GPS that records: the iPhone app's own (keeps going with the phone locked) or the browser's (native-gps.js).
  const GPS = window.tfGps || { native: false, watch(onFix, onError) {
    const id = navigator.geolocation.watchPosition(onFix, onError, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
    return { native: false, stop: () => navigator.geolocation.clearWatch(id), catchUp: async () => {} };
  } };
  const IN_APP = GPS.native;
  const pocketHint = () => (IN_APP ? "" : " Tap Pocket instead of locking the phone.");
  const ASK_REST_MS = 700;
  const RESUME_MS = 6 * 3600000;   // a ride whose last point is older than this is over: offer to save it, not to carry on

  // ---------- storage: the ride being recorded, shared with ride.html ----------
  // iOS can drop the page's connection to its storage while the app is in the background: every write after that failed, in
  // silence, until the page was opened again (long-use test 2027-01-01: the rest of the ride was gone at Save). So the
  // connection is opened again when it is lost, and a failed step is tried once more on a new one.
  let dbP = null;
  const openDb = () => dbP || (dbP = new Promise((resolve, reject) => {
    const r = indexedDB.open("trail-finder-rides", 1);
    r.onupgradeneeded = () => {                 // first ride on this device: make ride.html's stores
      const db = r.result;
      db.createObjectStore("rides", { keyPath: "id" });
      db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId");
      db.createObjectStore("current", { keyPath: "id" });
    };
    r.onsuccess = () => { r.result.onclose = () => { dbP = null; }; resolve(r.result); };
    r.onerror = () => { dbP = null; reject(r.error); };
  }));
  const dropDb = () => { const p = dbP; dbP = null; if (p) p.then((db) => db.close()).catch(() => {}); };
  const twice = async (fn) => { try { return await fn(); } catch { dropDb(); return fn(); } };
  const done = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const store = async (mode) => (await openDb()).transaction("current", mode).objectStore("current");
  const getCurrent = async () => { try { return await twice(async () => done((await store("readonly")).get("current"))); } catch { return null; } };
  // Writes wait for the whole transaction to be on disk: Safari drops one still in flight when the page moves on to
  // ride.html#save, which then found the ride unfinished and showed the Record screen instead of the save form.
  const commit = (os, req) => new Promise((res, rej) => { const t = os.transaction; req.onerror = () => rej(req.error); t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); });
  const putCurrent = async (v) => { try { await twice(async () => { const os = await store("readwrite"); await commit(os, os.put(v)); }); return true; } catch { return false; } };   // false: it isn't stored
  const delCurrent = async () => { try { await twice(async () => { const os = await store("readwrite"); await commit(os, os.delete("current")); }); } catch {} };
  // "Don't save" keeps the ride on this phone for 7 days ("dropped-<start>", listed in My rides, ride.html), so a wrong tap
  // can be undone (alex's ski day 2026-12-27: Stop then Don't save 0.3 s apart, and the tour was gone for good).
  const DROP_KEEP_MS = 7 * 86400000;
  async function dropCurrent(r) {
    if (!r || r.drive || !r.points || r.points.length < 2) { await delCurrent(); return null; }
    const kept = { ...r, id: "dropped-" + r.start, end: r.end || r.points[r.points.length - 1][3], dropped: Date.now() };
    if (kept.paused) { kept.breaks = [...(r.breaks || []), r.points.length]; delete kept.paused; }   // carried on later: the pause is no part of it
    try { await twice(async () => { const os = await store("readwrite"); os.put(kept); await commit(os, os.delete("current")); }); return kept; }   // one step: kept and no longer "being recorded"
    catch { return null; }                         // couldn't be kept: the ride stays as it was and is offered again
  }
  const NO_DROP = "Couldn't drop the ride: this device's storage may be full. The ride is still here.";
  const END_ANYWAY = "Couldn't keep a copy of this ride: this device's storage may be full. End the ride anyway? It is then gone for good. Cancel keeps it going.";
  const NO_SAVE = "Couldn't save the ride: this device's storage may be full. The ride is still here: free up some space, then tap Save ride again.";
  async function dropOld() {
    try { const os = await store("readwrite"); for (const k of await done(os.getAll())) if (k.dropped && Date.now() - k.dropped > DROP_KEEP_MS) os.delete(k.id); } catch {}
  }

  // ---------- Save: straight into My rides, no save page (alex 2026-11-09: "just save the ride and that's it") ----------
  // Same ride as ride.html's save form makes with nothing typed in: the name it gives ("Morning ride"), no photos.
  // A name, notes and photos can still be added any time from My rides. The ride goes to the account the next time
  // My rides opens (ride.html uploads rides saved on this device before).
  const NOUN = { ski: "ski tour", hunt: "hunt", fish: "fishing", moto: "moto ride", hike: "hike" };
  // Where a recording is kept, by the name its sport uses for it (index.html REC_ROW, ride.html): Skiing's note said
  // "saved to My rides", a list Skiing doesn't have (alex 2026-12-27).
  const LISTED = { ski: "My tours", hunt: "My hunts", fish: "My fishing days", moto: "My adventure rides", hike: "My hikes" };
  const listOf = (sport) => LISTED[sport] || "My rides";
  function rideTitle(t, sport) {
    const h = new Date(t).getHours();
    const part = h < 5 ? "Night" : h < 12 ? "Morning" : h < 17 ? "Afternoon" : h < 21 ? "Evening" : "Night";
    return `${part} ${NOUN[sport] || "ride"}`;
  }
  // breaks: no climb across a Pause (a lift or a shuttle up is not climbing; MTB bug hunt pass 5, 2026-12-18, D6)
  async function mapClimb(pts, breaks) {      // when the phone gave no GPS height: heights from Open-Meteo's terrain model
    const n = Math.min(100, pts.length), sample = [], cuts = new Set();
    for (let k = 0, was = 0; k < n; k++) {
      const i = Math.round(k * (pts.length - 1) / Math.max(1, n - 1));
      if (k && (breaks || []).some((b) => b > was && b <= i)) cuts.add(k);
      sample.push(pts[i]); was = i;
    }
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
    try {
      const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${sample.map((p) => p[0].toFixed(5)).join(",")}&longitude=${sample.map((p) => p[1].toFixed(5)).join(",")}`, { signal: ctl.signal });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return STATS.upDown((await res.json()).elevation || [], cuts);
    } finally { clearTimeout(t); }
  }
  async function saveRide(r) {
    const end = r.end || (r.points.length ? r.points[r.points.length - 1][3] : Date.now());
    const ride = { id: "ride-" + r.start, start: r.start, end, points: r.points, stats: STATS.statsOf(r.points, r.start, end, r.breaks, r.sport), saved: Date.now() };
    if (r.breaks && r.breaks.length) ride.breaks = r.breaks;
    if (r.sport in NOUN || r.sport === "mtb") ride.sport = r.sport;   // MTB too: never read as a ski tour (bug hunt H3)
    ride.title = rideTitle(r.start, ride.sport);
    ride.description = "";
    ride.photoCount = 0;
    if (ride.stats.climb == null && r.points.length > 1) { try { const ud = await mapClimb(r.points, r.breaks); ride.stats.climb = ud.up; ride.stats.descent = ud.down; ride.stats.climbFrom = "map"; } catch {} }
    await addBattery(ride);
    await twice(async () => {
      const t = (await openDb()).transaction(["rides", "current"], "readwrite");   // one step: the ride is in My rides and no longer "being recorded"
      t.objectStore("rides").put(ride);
      t.objectStore("current").delete(r.dropped ? r.id : "current");   // a ride saved after all (droppedNote): only its kept copy goes
      await new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
    });
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch {}
    window.dispatchEvent(new CustomEvent("tf:rides-imported", { detail: [ride.id] }));   // My rides on the map (rides.js) draws it
    savedNote(ride);
    if (window.tfHappy) window.tfHappy("recorded " + (ride.sport || "ride"));   // rate.js: a happy moment for the store rating ask
    return ride;
  }
  function savedNote(ride) {
    let el = $("navSaved");
    if (!el) {
      el = document.createElement("div"); el.id = "navSaved"; el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    const n = NOUN[ride.sport] || "ride";
    el.innerHTML = `<span>✓ ${esc(n[0].toUpperCase() + n.slice(1))} saved to ${listOf(ride.sport)}</span> <a href="ride.html#ride/${encodeURIComponent(ride.id)}">See it</a>`;
    el.classList.add("on");
    clearTimeout(savedNote.t); savedNote.t = setTimeout(() => el.classList.remove("on"), 6000);
  }
  // Not saved: said at once, with a way back (dropCurrent).
  function droppedNote(kept) {
    let el = $("navSaved");
    if (!el) { el = document.createElement("div"); el.id = "navSaved"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    const n = NOUN[kept.sport] || "ride";
    el.innerHTML = `<span>${esc(n[0].toUpperCase() + n.slice(1))} not saved. Kept on this device for 7 days.</span> <button type="button" id="navUndrop">Save it</button>`;
    el.classList.add("on");
    clearTimeout(savedNote.t); savedNote.t = setTimeout(() => el.classList.remove("on"), 12000);
    $("navUndrop").addEventListener("click", async (e) => { e.target.disabled = true; clearTimeout(savedNote.t); if (!(await saveOrSay(kept))) el.classList.remove("on"); });
  }
  // Battery used per hour while recording (an estimate, from the phone's own level once a minute), kept with the ride
  // and counted on the usage page for phones that share usage, so the app can say how much recording uses (ADV moto
  // upgrade, 2026-12-07).
  async function addBattery(ride) {
    try {
      const S = window.tfRideStats, G = window.tfGps;
      if (!S || !S.batteryUse || !G || !G.battery) return;
      const b = S.batteryUse(await G.battery(), ride.start, ride.end);
      if (!b) return;
      ride.battery = b;
      if (window.tfUse) window.tfUse("speed", "ride battery", Math.round(b.ph * 10));
    } catch {}
  }
  async function saveOrSay(r) {
    try { await saveRide(r); return true; }
    catch (e) { console.warn(e); alert(r && r.dropped ? "Couldn't save the ride. It's still kept on this device, under Not saved in your list of rides." : "Couldn't save the ride. It's still kept on this phone: open the map again to save it."); return false; }
  }

  // ---------- geometry: metres on a flat patch around the rider (fine over a few km) ----------
  const R = 6371008.8, RAD = Math.PI / 180;
  function metres(a, b) {
    const dLat = (b[0] - a[0]) * RAD, dLon = (b[1] - a[1]) * RAD;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function bearing(a, b) {
    const y = Math.sin((b[1] - a[1]) * RAD) * Math.cos(b[0] * RAD);
    const x = Math.cos(a[0] * RAD) * Math.sin(b[0] * RAD) - Math.sin(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.cos((b[1] - a[1]) * RAD);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }
  // Nearest point of a line to p: { d metres, i segment index, t 0-1 along it, along metres from the line's start }.
  function project(geom, p) {
    const kx = Math.cos(p[0] * RAD) * R * RAD, ky = R * RAD;
    let best = { d: Infinity, i: 0, t: 0, along: 0 }, run = 0;
    for (let i = 0; i < geom.length - 1; i++) {
      const ax = (geom[i][1] - p[1]) * kx, ay = (geom[i][0] - p[0]) * ky;
      const bx = (geom[i + 1][1] - p[1]) * kx, by = (geom[i + 1][0] - p[0]) * ky;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy, len = Math.sqrt(len2);
      const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best.d) best = { d, i, t, along: run + t * len };
      run += len;
    }
    return best;
  }
  function lengthOf(w) {
    if (w._len == null) { let s = 0; for (let i = 1; i < w.geom.length; i++) s += metres(w.geom[i - 1], w.geom[i]); w._len = s; }
    return w._len;
  }
  function boxOf(w) {
    if (!w._bb) {
      let s = 90, n = -90, west = 180, e = -180;
      w.geom.forEach(([la, lo]) => { if (la < s) s = la; if (la > n) n = la; if (lo < west) west = lo; if (lo > e) e = lo; });
      w._bb = [s, west, n, e];
    }
    return w._bb;
  }
  const key = (p) => p[0].toFixed(5) + "," + p[1].toFixed(5);
  // One-way for bikes: 1 along the line, -1 against it, 0 both ways. oneway:bicycle wins over oneway.
  function onewayOf(tags) {
    const v = tags["oneway:bicycle"] != null ? tags["oneway:bicycle"] : tags["oneway:mtb"] != null ? tags["oneway:mtb"] : tags.oneway;
    return v === "yes" || v === "1" || v === "true" ? 1 : v === "-1" || v === "reverse" ? -1 : 0;
  }
  const nameOf = (w) => (w.tags.name || w.tags["mtb:name"] || "").trim();

  // ---------- the trails around you, with their shared points (junctions) ----------
  // Rebuilt when you've moved 1 km from where it was built, or more trail files have loaded.
  const near = { at: null, n: -1, ways: [], nodes: new Map() };
  function nearby(p) {
    const all = nav.ways();
    if (near.at && metres(near.at, p) < 1000 && all.length === near.n) return near;
    const dLat = 3000 / 111000, dLon = dLat / Math.cos(p[0] * RAD), seen = new Set();
    near.ways = all.filter((w) => {
      if (seen.has(w.id)) return false;
      const b = boxOf(w);
      if (b[0] > p[0] + dLat || b[2] < p[0] - dLat || b[1] > p[1] + dLon || b[3] < p[1] - dLon) return false;
      seen.add(w.id); return true;
    });
    near.nodes = new Map();
    near.ways.forEach((w) => w.geom.forEach((q, i) => {
      const k = key(q);
      if (!near.nodes.has(k)) near.nodes.set(k, []);
      near.nodes.get(k).push({ w, i });
    }));
    near.at = p; near.n = all.length;
    return near;
  }

  // ---------- which trail you're on, which way you're going, and what's ahead ----------
  const ride = { on: null, along: null, dir: 0, last: null };   // on: the way; dir: +1 toward its end, -1 toward its start
  function findTrail(p, acc) {
    const n = nearby(p), reach = Math.max(ON_TRAIL_M, Math.min(acc || 0, 50));
    let best = null;
    n.ways.forEach((w) => {
      const b = boxOf(w), pad = 60 / 111000;
      if (p[0] < b[0] - pad || p[0] > b[2] + pad || p[1] < b[1] - pad / Math.cos(p[0] * RAD) || p[1] > b[3] + pad / Math.cos(p[0] * RAD)) return;
      const pr = project(w.geom, p);
      if (!best || pr.d < best.pr.d) best = { w, pr };
    });
    // Stick with the trail you're on while you're still close to it.
    if (ride.on && n.ways.includes(ride.on)) {
      const pr = project(ride.on.geom, p);
      if (pr.d <= STAY_M && (!best || pr.d <= best.pr.d + 10)) best = { w: ride.on, pr };
    }
    return best && best.pr.d <= (best.w === ride.on ? STAY_M : reach) ? best : { nearest: best };
  }
  // The point of the line at a distance along it.
  function pointAt(w, along) {
    let run = 0;
    for (let i = 1; i < w.geom.length; i++) {
      const s = metres(w.geom[i - 1], w.geom[i]);
      if (run + s >= along) { const t = s ? (along - run) / s : 0; return [w.geom[i - 1][0] + t * (w.geom[i][0] - w.geom[i - 1][0]), w.geom[i - 1][1] + t * (w.geom[i][1] - w.geom[i - 1][1])]; }
      run += s;
    }
    return w.geom[w.geom.length - 1];
  }
  // Walk ahead from where you are: along this way, then on through same-name pieces that carry on from its end.
  // Returns the metres left on the trail and the first junction ahead, with the trails that branch off there.
  function lookAhead(w, along, dir) {
    const name = nameOf(w);
    let left = 0, junction = null, cur = w, pos = along, d = dir, hops = 0, prevPt = pointAt(w, along);
    const visited = new Set([w.id]);
    while (cur && hops < 20) {
      const g = cur.geom, idx = [];
      // the vertices ahead of pos, in riding order
      let run = 0; const at = [0];
      for (let i = 1; i < g.length; i++) { run += metres(g[i - 1], g[i]); at.push(run); }
      if (d > 0) { for (let i = 0; i < g.length; i++) if (at[i] > pos - 5) idx.push(i); }      // from just behind you: a junction you're at
      else { for (let i = g.length - 1; i >= 0; i--) if (at[i] < pos + 5) idx.push(i); }
      for (const i of idx) {
        const gone = left + Math.max(0, d > 0 ? at[i] - pos : pos - at[i]);
        if (!junction && gone <= AHEAD_M) {
          const others = (near.nodes.get(key(g[i])) || []).filter((o) => o.w !== cur);
          const branches = [];
          others.forEach((o) => {
            [-1, 1].forEach((s) => {                  // a way through the junction branches both ways; one ending there, one way
              const j = o.i + s;
              if (j < 0 || j >= o.w.geom.length) return;
              branches.push({ w: o.w, b: bearing(g[i], o.w.geom[j]) });
            });
          });
          const prev = d > 0 ? g[i - 1] : g[i + 1], inB = bearing(prev || prevPt, g[i]);
          const offs = branches.filter((x) => !(name && nameOf(x.w) === name)).map((x) => {
            const turn = ((x.b - inB + 540) % 360) - 180;       // -180..180, negative = left
            return { name: nameOf(x.w) || "unnamed trail", w: x.w, side: Math.abs(turn) < 30 ? "straight" : Math.abs(turn) > 150 ? "back" : turn < 0 ? "left" : "right" };
          });
          if (offs.length) {
            const uniq = new Map();
            offs.forEach((o) => { const k = o.side + "|" + o.name; if (!uniq.has(k)) uniq.set(k, o); });
            junction = { m: gone, at: g[i], offs: [...uniq.values()] };
          }
        }
        prevPt = g[i];
      }
      left += d > 0 ? lengthOf(cur) - pos : pos;
      // carry on into a same-name piece that starts or ends where this one ends
      const endPt = d > 0 ? g[g.length - 1] : g[0];
      if (!name) break;
      const next = (near.nodes.get(key(endPt)) || []).find((o) => !visited.has(o.w.id) && nameOf(o.w) === name && (o.i === 0 || o.i === o.w.geom.length - 1));
      if (!next) break;
      cur = next.w; visited.add(cur.id); hops++;
      d = next.i === 0 ? 1 : -1;
      pos = d > 0 ? 0 : lengthOf(cur);
    }
    return { left, junction };
  }

  // ---------- map pieces ----------
  const layer = L.layerGroup();
  (window.tfToolLayers = window.tfToolLayers || {}).ride = [layer];   // native 3D draws it itself (native-tools.js)
  const track = L.polyline([], { color: "#d1245f", weight: 5, opacity: 0.9, interactive: false });
  const onGlow = L.polyline([], { color: "#ffe14d", weight: 11, opacity: 0.55, lineCap: "round", interactive: false });
  const jDot = L.circleMarker([0, 0], { radius: 7, color: "#fff", weight: 3, fillColor: "#ff9f1c", fillOpacity: 1, interactive: false });
  const youIcon = (deg) => L.divIcon({ className: "nav-you", iconSize: [44, 44], iconAnchor: [22, 22],
    html: `<svg viewBox="0 0 44 44" width="44" height="44" aria-hidden="true">${deg == null ? "" : `<g transform="rotate(${Math.round(deg)} 22 22)"><path d="M22 2 31 18 22 14 13 18z" fill="#2b7de9" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></g>`}<circle cx="22" cy="22" r="8" fill="#2b7de9" stroke="#fff" stroke-width="3"/></svg>` });
  let you = null, youDeg = undefined;

  // ---------- the strip and its styles ----------
  const css = document.createElement("style");
  css.textContent = `
.app.riding { grid-template-columns: 1fr !important; grid-template-rows: 1fr !important; }
.app.riding .panel, .app.riding .tabbar, .app.riding .map-actions, .app.riding #locate, .app.riding #fullBtn, .app.riding #navRideBtn { display: none !important; }
.app.riding .mapwrap { grid-column: 1; grid-row: 1; }
.nav-strip { position: fixed; z-index: 1200; left: 8px; right: 8px; bottom: calc(8px + env(safe-area-inset-bottom, 0px)); max-width: 560px; margin: 0 auto; background: var(--panel, #fff); color: var(--fg, #14211a); border-radius: 18px; box-shadow: 0 6px 24px rgba(0,0,0,.28); padding: 12px 14px; font-size: 1rem; }
.nav-strip[hidden] { display: none; }
.nav-row { display: flex; align-items: center; gap: 10px; }
.nav-bar { width: 6px; align-self: stretch; border-radius: 3px; background: #8a8f98; flex: none; }
.nav-main { flex: 1; min-width: 0; }
.nav-name { font-weight: 800; font-size: 1.2rem; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nav-sub { color: var(--muted, #5b6660); font-size: .92rem; }
.nav-nums { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; margin: 0 0 10px; text-align: center; font-variant-numeric: tabular-nums; }
.nav-nums b { display: block; font-size: 1.25rem; line-height: 1.1; white-space: nowrap; }
.nav-nums span { display: block; font-size: .72rem; text-transform: uppercase; letter-spacing: .05em; color: var(--muted, #5b6660); white-space: nowrap; }
.nav-nums .paused b { color: #c25e00; }
.nav-tip { margin: 0 0 10px; padding: 7px 10px; border-radius: 10px; background: #e8f1ff; color: #123a6b; font-size: .9rem; }
.nav-tip[hidden] { display: none; }
.nav-tip button { font: inherit; font-weight: 700; border: 0; background: none; color: inherit; text-decoration: underline; padding: 0 0 0 6px; cursor: pointer; }
.nav-resume { position: fixed; z-index: 1200; left: 8px; right: 8px; bottom: calc(76px + env(safe-area-inset-bottom, 0px)); max-width: 560px; margin: 0 auto; background: var(--panel, #fff); color: var(--fg, #14211a); border-radius: 18px; box-shadow: 0 6px 24px rgba(0,0,0,.28); padding: 12px 14px; font-size: .98rem; }
.nav-resume[hidden] { display: none; }
.nav-pocket { position: fixed; inset: 0; z-index: 5000; background: #000; color: #8a8a8a; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 24px; text-align: center; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.nav-pocket[hidden] { display: none; }
.nav-pocket .big { font-size: 2.4rem; font-weight: 800; color: #bdbdbd; font-variant-numeric: tabular-nums; }
.nav-pocket .unlock { position: relative; overflow: hidden; margin-top: 30px; border: 1px solid #444; border-radius: 999px; padding: 16px 28px; color: #bdbdbd; font-weight: 700; }
.nav-pocket .unlock i { position: absolute; left: 0; top: 0; bottom: 0; width: 0; background: #2b7de9; opacity: .45; }
.nav-pocket .unlock.hold i { width: 100%; transition: width 1s linear; }
.nav-next { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--line, #e3e6e0); font-size: .95rem; }
.nav-next[hidden] { display: none; }
.nav-next .dist { font-weight: 800; color: #c25e00; }
.nav-btns { display: flex; gap: 8px; margin-top: 10px; }
.nav-btns button { flex: 1; font: inherit; font-weight: 700; padding: 11px 6px; white-space: nowrap; border-radius: 12px; border: 1px solid var(--line, #d6dad3); background: var(--bg, #f4f5f0); color: inherit; cursor: pointer; }
.nav-btns .nav-voice { flex: 0 0 auto; padding: 11px 13px; }
.nav-btns .stop { background: #d6202a; border-color: #d6202a; color: #fff; }
.nav-btns .on { background: #ff9f1c; border-color: #ff9f1c; color: #1d1200; }
.nav-btns .nav-cta { background: var(--cta, #c6f05a); border-color: transparent; color: var(--cta-fg, #10230f); }
.nav-btns [hidden] { display: none; }
.nav-gps { position: fixed; z-index: 1200; top: calc(10px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); background: #fff3cd; color: #5c4400; border-radius: 999px; padding: 6px 12px; font-size: .85rem; box-shadow: 0 2px 8px rgba(0,0,0,.18); max-width: calc(100vw - 24px); }
.nav-gps[hidden] { display: none; }
.nav-strip .nav-gps { position: static; transform: none; max-width: none; margin: 0 0 10px; border-radius: 10px; box-shadow: none; padding: 7px 10px; }
.nav-you, .oneway-arrow { background: none; border: 0; }
.nav-route { margin-top: 8px; padding: 8px 10px; border-radius: 10px; background: color-mix(in srgb, #7b2ff7 12%, transparent); font-size: .95rem; }
.nav-route[hidden] { display: none; }
.nav-route.off { background: #d6202a; color: #fff; font-weight: 700; }
.nav-parts { margin-top: 6px; }
.nav-parts[hidden] { display: none; }
.np-head { display: flex; width: 100%; gap: 8px; align-items: baseline; font: inherit; font-size: .9rem; text-align: left; border: 0; background: none; color: inherit; padding: 2px 2px 4px; cursor: pointer; }
.np-head .np-tog { margin-left: auto; color: var(--muted, #5b6660); white-space: nowrap; }
.np-list { list-style: none; margin: 0; padding: 0; max-height: 7.4em; overflow: auto; font-size: .92rem; position: relative; }
.np-list[hidden] { display: none; }
.np-list li { display: flex; align-items: center; gap: 7px; padding: 3px 4px; border-radius: 8px; cursor: pointer; line-height: 1.25; }
.np-list li i { width: 9px; height: 9px; border-radius: 50%; flex: none; }
.np-n { width: 20px; flex: none; text-align: center; font-weight: 800; font-variant-numeric: tabular-nums; }
.np-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.np-name small { color: var(--muted, #5b6660); }
.np-m { flex: none; font-variant-numeric: tabular-nums; color: var(--muted, #5b6660); font-size: .85rem; }
.np-list li.done { opacity: .5; }
.np-list li.done .np-n { color: #2e8b3d; }
.np-list li.now { background: #7b2ff7; color: #fff; font-weight: 700; }
.np-list li.now .np-m, .np-list li.now small { color: #fff; }
.np-list li.next { background: color-mix(in srgb, #7b2ff7 14%, transparent); font-weight: 700; }
.route-num { box-sizing: border-box; border-radius: 50%; background: #fff; color: #7b2ff7; border: 2px solid #7b2ff7; box-shadow: 0 1px 3px rgba(0,0,0,.3); }
.route-num b { display: block; text-align: center; font: 800 11px/18px system-ui, sans-serif; }
.route-num.next { background: #7b2ff7; color: #fff; border-color: #fff; }
.nav-route .x { float: right; font: inherit; font-size: .85rem; border: 0; background: none; color: inherit; text-decoration: underline; cursor: pointer; padding: 0 0 0 8px; }
#navRideBtn { font-weight: 700; }
@media (max-width: 760px) { #navRideBtn { display: none; } }
body.sport-hunt #navRideBtn, body.sport-fish #navRideBtn { display: none; }
#navSaved { box-sizing: border-box; position: fixed; left: 50%; bottom: calc(84px + env(safe-area-inset-bottom)); transform: translate(-50%, 20px); z-index: 3000; width: max-content; max-width: calc(100vw - 32px);
  display: flex; gap: 14px; align-items: center; padding: 12px 16px; border-radius: 12px; background: var(--fg, #1d2521); color: var(--panel, #fff); font-weight: 600;
  box-shadow: 0 6px 20px rgba(0,0,0,.25); opacity: 0; pointer-events: none; transition: opacity .2s, transform .2s; }
#navSaved.on { opacity: 1; transform: translate(-50%, 0); pointer-events: auto; }
#navSaved a, #navSaved button { color: inherit; text-decoration: underline; white-space: nowrap; padding: 6px 0; }
#navSaved button { font: inherit; border: 0; background: none; cursor: pointer; min-height: 40px; }
`;
  document.head.appendChild(css);
  const strip = document.createElement("div");
  strip.className = "nav-strip"; strip.hidden = true; strip.setAttribute("role", "region"); strip.setAttribute("aria-label", "Ride");
  strip.innerHTML = `<div class="nav-tip" id="navTip" hidden></div>
    <div class="nav-nums"><div id="navTimeBox"><b id="navTime">0:00</b><span id="navTimeK">Moving</span></div><div><b id="navDist">0.00</b><span id="navDistK">km</span></div><div><b id="navClimb">0</b><span id="navClimbK">m climb</span></div><div><b id="navSpeed">0.0</b><span>km/h</span></div></div>
    <div class="nav-row"><span class="nav-bar" id="navBar"></span><div class="nav-main"><div class="nav-name" id="navName">Finding you…</div><div class="nav-sub" id="navSub">Waiting for GPS</div></div></div>
    <div class="nav-next" id="navNext" hidden></div>
    <div class="nav-route" id="navRoute" hidden></div>
    <div class="nav-parts" id="navParts" hidden><button type="button" class="np-head" id="navPartsHead"></button><ol class="np-list" id="navPartsList"></ol></div>
    <div class="nav-btns" id="navBtns"><button type="button" id="navFollow" hidden>◎ Follow</button><button type="button" id="navPause" title="Pause recording (stops counting time and distance)">Ⅱ Pause</button><button type="button" id="navPocket" title="Black screen that ignores touches, so the phone can go in your pocket without locking it (a locked phone stops the GPS)">🔒 Pocket</button><button type="button" class="nav-voice" id="navVoice" aria-label="Spoken directions" aria-pressed="true">🔊</button><button type="button" class="stop" id="navStop">■ Stop</button></div>
    <div class="nav-btns" id="navAsk" hidden><button type="button" class="nav-cta" id="navSave">Save ride</button><button type="button" id="navKeep">Keep riding</button><button type="button" id="navDrop">Don't save</button></div>`;
  document.body.appendChild(strip);
  const gpsMsg = document.createElement("div");
  gpsMsg.className = "nav-gps"; gpsMsg.hidden = true; gpsMsg.setAttribute("role", "status");
  strip.prepend(gpsMsg);   // at the top of the strip, so it never covers the map buttons

  // A ride left recording when the phone closed the page (it does that to pages in the background): offer to carry
  // on with it, or save it, as soon as the map opens again.
  const resumeBox = document.createElement("div");
  resumeBox.className = "nav-resume"; resumeBox.hidden = true; resumeBox.setAttribute("role", "region"); resumeBox.setAttribute("aria-label", "Unfinished ride");
  resumeBox.innerHTML = `<div id="navResumeText"></div><div class="nav-btns"><button type="button" class="nav-cta" id="navResumeGo">▶ Carry on</button><button type="button" id="navResumeSave">Save it</button><button type="button" id="navResumeDrop">Don't save</button></div>`;
  document.body.appendChild(resumeBox);

  // ---------- riding ----------
  let rec = null, gps = null, wakeLock = null, ticker = 0, lastSave = 0, following = true, lastFix = null;
  const pad2 = (n) => String(n).padStart(2, "0");
  const hms = (s) => { s = Math.floor(s); return `${Math.floor(s / 3600)}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`; };
  const fmtM = (m) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.dist(m) : (m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1) + " km"));
  function distOf(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += metres(pts[i - 1], pts[i]); return s; }

  async function keepAwake() {
    try { if (rec && "wakeLock" in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => { wakeLock = null; }); } } catch {}
  }
  function letSleep() { try { wakeLock && wakeLock.release(); } catch {} wakeLock = null; }

  // Compass for the arrow when you're standing still (moving, the GPS heading is better).
  let compass = null;
  function onOrient(e) {
    const h = e.webkitCompassHeading != null ? e.webkitCompassHeading : e.absolute && e.alpha != null ? 360 - e.alpha : null;
    if (h != null) { compass = (h + (screen.orientation ? screen.orientation.angle || 0 : 0)) % 360; drawYou(); }
  }
  function startCompass() {
    const D = window.DeviceOrientationEvent;
    if (!D) return;
    const on = () => { window.addEventListener("deviceorientationabsolute", onOrient); window.addEventListener("deviceorientation", onOrient); };
    if (typeof D.requestPermission === "function") D.requestPermission().then((s) => { if (s === "granted") on(); }, () => {});   // iPhone: must be asked from the tap
    else on();
  }
  function stopCompass() { window.removeEventListener("deviceorientationabsolute", onOrient); window.removeEventListener("deviceorientation", onOrient); compass = null; }

  function drawYou() {
    if (!lastFix) return;
    const c = lastFix.c, ll = [c.latitude, c.longitude];
    const deg = c.heading != null && !isNaN(c.heading) && (c.speed || 0) > 1 ? c.heading : compass;
    if (!you) { you = L.marker(ll, { icon: youIcon(deg), interactive: false, keyboard: false, zIndexOffset: 1000, rotateWithView: true }).addTo(layer); youDeg = deg; }
    else {
      you.setLatLng(ll);
      if (deg == null ? youDeg != null : youDeg == null || Math.abs(deg - youDeg) > 4) { you.setIcon(youIcon(deg)); youDeg = deg; }
    }
    faceTo(deg);
  }

  // ---------- which way the map faces: north up, or the way you're going (rotate.js) ----------
  // The compass button switches it while riding; the choice is kept for the next ride. Turning the map by hand
  // goes back to north up... until the button is tapped again.
  const canTurn = !!(map.setBearing && map.compass);
  let faceWay = false, lastFace = 0, faceTemp = false;   // faceTemp: turned on for directions only, not kept
  try { faceWay = localStorage.getItem("tf:rideFace") === "1"; } catch {}
  const turnNorm = (d) => ((d % 360) + 540) % 360 - 180;
  function faceTo(deg) {
    if (!canTurn || !faceWay || !rec || deg == null || isNaN(deg)) return;
    const now = Date.now();
    if (Math.abs(turnNorm(-deg - map.getBearing())) < 3 || now - lastFace < 150) return;   // the compass sends many small changes
    lastFace = now;
    map.setBearing(-deg);
  }
  function syncCompass() {
    if (!canTurn) return;
    if (!rec) { map.compass.setMode(null, false); return; }
    map.compass.setMode(faceWay ? "Map faces the way you're going. Tap for north up" : "North up. Tap to turn the map the way you're going", faceWay);
  }
  function setFace(on, keep = true) {
    faceWay = on; faceTemp = false;
    if (keep) try { localStorage.setItem("tf:rideFace", on ? "1" : "0"); } catch {}
    syncCompass();
    if (!on) map.turnTo(0);
    else if (lastFix) { lastFace = 0; const c = lastFix.c; faceTo(c.heading != null && !isNaN(c.heading) && (c.speed || 0) > 1 ? c.heading : compass); map.fire("rotateend"); }
  }
  if (canTurn) {
    window.tfRotate.onCompass = () => { if (!rec) return false; setFace(!faceWay); return true; };
    map.on("rotatestart", (e) => { if (rec && faceWay && e.user) { faceWay = false; syncCompass(); } });
  }

  // The map centre that puts p in the middle of the map you can see above the ride strip (it covers the bottom half
  // of a phone), so the way ahead isn't hidden under it.
  function aboveStrip(p) {
    const box = map.getContainer().getBoundingClientRect(), top = strip.hidden ? box.bottom : strip.getBoundingClientRect().top;
    const visH = Math.max(box.height * 0.35, Math.min(box.height, top - box.top));
    const c = map.latLngToContainerPoint(p), want = L.point(box.width / 2, visH / 2);
    return map.containerPointToLatLng(L.point(box.width / 2, box.height / 2).add(c.subtract(want)));
  }
  // Driving to a place: the zoom follows the speed (further out on the highway) unless you zoomed by hand.
  let autoZ = null, zWant = null;
  function wantZoom() {
    if (!(route && route.drive)) return Math.max(map.getZoom(), RIDE_ZOOM);
    const v = rec ? speedNow() : 0, t = v > 22 ? 14 : v > 11 ? 15 : 16;
    if (autoZ != null && map.getZoom() !== autoZ) return map.getZoom();   // zoomed by hand: keep it
    if (autoZ == null) { autoZ = t; return t; }
    // A new speed band only once it has held for 6 s (a stop at a light, a GPS hiccup don't zoom the map in and out).
    if (t === autoZ) zWant = null;
    else if (!zWant || zWant.t !== t) zWant = { t, at: Date.now() };
    else if (Date.now() - zWant.at >= 6000) { autoZ = t; zWant = null; }
    return autoZ;
  }
  // more: a fix the page slept through, with newer ones right behind it (native-gps.js catchUp). It is recorded and counted
  // along the route, and nothing is drawn or said until the newest one: drawing each of them froze the map when the app was
  // opened again after hours in a pocket (long-use test 2027-01-01: 10 min locked took 10 s in Skiing on a fast computer).
  let trackOld = false;
  function onFix(pos, more) {
    const c = pos.coords, t = pos.timestamp || Date.now(), p = [c.latitude, c.longitude];
    lastFix = { c, t };
    // A moto ride's check-in alarm follows its GPS whatever sport is on screen (moto.js; t and more: a fix from while the page slept).
    try { if (rec && !rec.paused && rec.sport === "moto" && window.tfMoto && window.tfMoto.rideFix) window.tfMoto.rideFix(p, c.accuracy, t, !!more); } catch {}
    if (more) {
      if (route && routeAlong(p, c.accuracy).best.d <= OFF_M) { route.on = true; route.offSince = 0; route.alerted = false; }
      ride.on = null;   // the trail and the way ridden on it are worked out again from the newest fix
      if (document.body.classList.contains("sport-moto") && window.tfMoto && window.tfMoto.rideMore) window.tfMoto.rideMore(p, c.accuracy, t);
      keepFix(c, t, true);
      return;
    }
    if (Date.now() - nightAt > 30000) nightCheck();   // light by day, dark after sunset (every 30 s)
    drawYou();
    const g = map.touchGestures || map.touchZoom || {}, busy = map._animatingZoom || g._zooming || g._rotating || L.Draggable._dragging || map._tfHeld3d;
    if (following && !busy) {                     // a short slide, not a jump, while the zoom stays put; never mid-pinch
      const z = wantZoom(), glide = z === map.getZoom() && !document.hidden;
      map.setView(z === map.getZoom() ? aboveStrip(p) : p, z, glide ? { animate: true, pan: { duration: 0.6, easeLinearity: 1, noMoveStart: true } } : { animate: false });
    }
    if (c.accuracy > MAX_ACC_M) { gpsMsg.textContent = `Weak GPS (±${Math.round(c.accuracy)} m). Waiting for a better fix…`; gpsMsg.hidden = false; }
    else gpsMsg.hidden = true;
    nav.load();
    updateTrail(p, c.accuracy);
    updateRoute(p, c.accuracy);
    keepFix(c, t, false);
    if (trackOld) { trackOld = false; drawTrack(); if (rec) { lastSave = Date.now(); storeRide(); } }
  }
  let storeSaid = null;   // the ride already told it isn't being stored
  function storeRide() {
    const r = rec;
    putCurrent(r).then((ok) => {
      if (ok || rec !== r || storeSaid === r) return;
      storeSaid = r;
      showTip("Your ride isn't being stored on this device right now. Its storage may be full: free up some space to keep the ride.", 0, () => {});
    });
  }
  let held = null;   // the fixes that come while Don't save is at work: back in the ride if it goes on
  function keepFix(c, t, more) {
    if (held) { held.push([c, t]); return; }
    if (!rec || rec.paused || (c.accuracy > MAX_ACC_M && !(STATS.weakOk && STATS.weakOk(c.accuracy, t, rec.points[rec.points.length - 1])))) return;
    const q = [+c.latitude.toFixed(6), +c.longitude.toFixed(6), c.altitude == null ? null : +c.altitude.toFixed(1), t, Math.round(c.accuracy)];
    const last = rec.points[rec.points.length - 1], fresh = (rec.breaks || []).includes(rec.points.length);
    if (last) {
      const d = metres(last, q), dt = (t - last[3]) / 1000;
      if (d < MIN_STEP_M) return;
      if (dt > 0 && dt < 10 && d / dt > (STATS.maxMs ? STATS.maxMs(rec.sport) : MAX_SPEED_MS)) return;   // Moto: 120 km/h on a highway isn't a GPS jump (ADV bug hunt V17, 2026-12-25)
      if (!fresh && dt >= STATS.GAP_S && d > 30) fillGap(last, q, dt, more);   // the phone stopped the GPS (locked, page closed)
    }
    rec.points.push(q);
    rec.lastReal = t;
    if (more) { trackOld = true; return; }
    if (trackOld) return;                         // drawn and stored in one go, right after (onFix)
    if (fresh || !last) drawTrack(); else track.addLatLng([q[0], q[1]], lastRing());
    if (Date.now() - lastSave > 5000) { lastSave = Date.now(); storeRide(); }
  }

  // ---------- the track: one line per piece between pauses ----------
  function pieces() {
    const out = [], brk = new Set(rec ? rec.breaks || [] : []);
    (rec ? rec.points : []).forEach((q, i) => { if (!out.length || brk.has(i)) out.push([]); out[out.length - 1].push([q[0], q[1]]); });
    return out;
  }
  function drawTrack() { const p = pieces(); track.setLatLngs(p.length ? p : []); }
  function lastRing() { const l = track.getLatLngs(); return Array.isArray(l[0]) ? l[l.length - 1] : l; }

  // ---------- gaps: the phone stopped the GPS, so draw the missing stretch along the trails if one fits ----------
  // The shortest way along the mapped trails from a to b, if it's believable: not much longer than the straight
  // line and not faster than riding pace for the time it took. Otherwise the gap stays a straight line.
  function trailPath(a, b, dt) {
    const straight = metres(a, b), pad = 0.01;
    const s = Math.min(a[0], b[0]) - pad, n = Math.max(a[0], b[0]) + pad, wd = pad / Math.cos(a[0] * RAD);
    const west = Math.min(a[1], b[1]) - wd, e = Math.max(a[1], b[1]) + wd;
    const G = new Map(), P = new Map(), seen = new Set();
    const link = (k1, k2, d) => { if (!G.has(k1)) G.set(k1, []); G.get(k1).push([k2, d]); };
    nav.ways().forEach((w) => {
      if (seen.has(w.id)) return;
      seen.add(w.id);
      const bb = boxOf(w);
      if (bb[0] > n || bb[2] < s || bb[1] > e || bb[3] < west) return;
      for (let i = 1; i < w.geom.length; i++) {
        const k1 = key(w.geom[i - 1]), k2 = key(w.geom[i]), d = metres(w.geom[i - 1], w.geom[i]);
        P.set(k1, w.geom[i - 1]); P.set(k2, w.geom[i]);
        link(k1, k2, d); link(k2, k1, d);
      }
    });
    const snapTo = (p) => { let best = null, bd = 80; P.forEach((q, k) => { const d = metres(p, q); if (d < bd) { bd = d; best = k; } }); return best; };
    const from = snapTo(a), to = snapTo(b);
    if (!from || !to) return null;
    // Dijkstra with a small binary heap
    const dist = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]];
    const push = (x) => { heap.push(x); let i = heap.length - 1; while (i) { const j = (i - 1) >> 1; if (heap[j][0] <= heap[i][0]) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
    const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
    const limit = Math.max(straight * 2.2, straight + 400);
    while (heap.length) {
      const [d, k] = pop();
      if (d > (dist.get(k) ?? Infinity)) continue;
      if (k === to || d > limit) break;
      (G.get(k) || []).forEach(([k2, w]) => { const nd = d + w; if (nd < (dist.get(k2) ?? Infinity)) { dist.set(k2, nd); prev.set(k2, k); push([nd, k2]); } });
    }
    const len = dist.get(to);
    if (len == null || len > limit || len / dt > 15) return null;
    const path = [];
    for (let k = to; k; k = prev.get(k)) path.unshift(P.get(k));
    return { path, len };
  }
  function fillGap(a, b, dt, more) {
    let got = null;
    try { if (!document.body.classList.contains("sport-ski") && !document.body.classList.contains("sport-moto") && !document.body.classList.contains("sport-hike")) got = trailPath(a, b, dt); } catch {}   // ski tours and moto rides don't follow bike trails
    const min = Math.round(dt / 60), when = min >= 1 ? `${min} min` : `${Math.round(dt)} s`;
    if (got && got.path.length > 1) {
      // points along the trail at an even pace, between the two real fixes; heights unknown
      const all = [a, ...got.path, b];
      let run = 0;
      for (let i = 1; i < all.length - 1; i++) {
        run += metres(all[i - 1], all[i]);
        if (metres(rec.points[rec.points.length - 1], all[i]) < MIN_STEP_M) continue;
        const t = Math.round(a[3] + (b[3] - a[3]) * Math.min(1, run / (got.len + metres(all[all.length - 2], b) + metres(a, all[1]))));
        rec.points.push([+all[i][0].toFixed(6), +all[i][1].toFixed(6), null, t, 0, 1]);
      }
      showTip(`GPS stopped for ${when} (${IN_APP ? "no signal?" : "phone locked?"}). I filled in ${fmtM(got.len)} along the trails.${pocketHint()}`, 20000);
    } else showTip(`GPS stopped for ${when} (${IN_APP ? "no signal?" : "phone locked?"}), so that stretch is a straight line.${pocketHint()}`, 20000);
    rec.gaps = (rec.gaps || 0) + 1;
    if (!more) drawTrack();
  }

  // ---------- tips in the strip ----------
  let tipTimer = 0;
  function showTip(html, ms, onOk) {
    const el = $("navTip");
    clearTimeout(tipTimer);
    el.innerHTML = html + (onOk ? '<button type="button">OK</button>' : "");
    el.hidden = false;
    if (onOk) el.querySelector("button").addEventListener("click", () => { el.hidden = true; onOk(); });
    if (ms) tipTimer = setTimeout(() => { el.hidden = true; }, ms);
  }
  function onGpsError(err) {
    if (err.code === 1) { gpsMsg.textContent = "Location is blocked for this site. Allow location in your browser settings to ride with the map."; gpsMsg.hidden = false; }
    else { gpsMsg.textContent = "Looking for GPS… Being outside with a view of the sky helps."; gpsMsg.hidden = false; }
  }

  // Skiing (winter.js): no bike trails to name. The strip says what you're doing, your height and the slope under
  // you, and warns on avalanche terrain (30° and steeper).
  let skiAt = null;
  function updateSki(p) {
    ride.on = null; onGlow.setLatLngs([]); layer.removeLayer(jDot); $("navNext").hidden = true;
    $("navName").textContent = route ? `Following ${route.name}` : "Recording your ski tour";
    if (skiAt && metres(skiAt, p) < 15) return;
    skiAt = p;
    const S = window.tfSki;
    if (!S) { $("navBar").style.background = "#1f5fe0"; return; }
    S.slopeAt(p[0], p[1]).then(({ slope, e }) => {
      if (!rec || skiAt !== p) return;
      const steep = slope >= 30;
      $("navBar").style.background = steep ? "#e8590c" : "#1f5fe0";
      $("navSub").innerHTML = `${Math.round(e).toLocaleString()} m high · slope about ${Math.round(slope)}°${steep ? ` · <b>likely avalanche terrain</b>` : ""} (terrain map estimate)`;
    }).catch(() => { $("navSub").textContent = "Heights not available here"; });
  }
  // A moto ride (moto.js): the road you're on, how it rides for your bike, and the next fuel.
  function updateMoto(p, acc) {
    ride.on = null; onGlow.setLatLngs([]); layer.removeLayer(jDot); $("navNext").hidden = true;
    const M = window.tfMoto, info = M && M.rideInfo ? M.rideInfo(p, speedNow(), acc) : null;
    $("navName").textContent = info && info.name ? info.name : route ? `Following ${route.name}` : "Recording your ride";
    $("navSub").innerHTML = info ? info.sub : "";
    $("navBar").style.background = (info && info.color) || "#1f5fe0";
  }
  function updateTrail(p, acc) {
    if (document.body.classList.contains("sport-ski")) { updateSki(p); return; }
    if (document.body.classList.contains("sport-moto")) { updateMoto(p, acc); return; }
    const found = findTrail(p, acc);
    if (!found.w) {
      ride.on = null; onGlow.setLatLngs([]); layer.removeLayer(jDot); voice.trail = "";
      $("navBar").style.background = "#8a8f98";
      $("navName").textContent = "Not on a mapped trail";
      const n = found.nearest;
      $("navSub").textContent = n ? `Nearest: ${nameOf(n.w) || "an unnamed trail"}, ${fmtM(n.pr.d)} away` : nav.ways().length ? "No mapped trails nearby" : "Loading trails…";
      $("navNext").hidden = true;
      return;
    }
    const { w, pr } = found;
    if (ride.on !== w) { ride.on = w; ride.along = null; ride.dir = 0; onGlow.setLatLngs(w.geom); }
    // Which way you're riding: from how your spot along the trail moves (at least 8 m), else your heading.
    if (ride.along != null && Math.abs(pr.along - ride.along) >= 8) { ride.dir = pr.along > ride.along ? 1 : -1; ride.along = pr.along; }
    else if (ride.along == null) ride.along = pr.along;
    if (!ride.dir && lastFix && lastFix.c.heading != null && !isNaN(lastFix.c.heading) && (lastFix.c.speed || 0) > 1) {
      const g = w.geom, b = bearing(g[pr.i], g[pr.i + 1]), diff = Math.abs(((lastFix.c.heading - b + 540) % 360) - 180);
      ride.dir = diff < 90 ? 1 : -1;
    }
    const d = nav.difficulty(w.tags), lvl = d ? nav.DIFF[d] : null;
    $("navBar").style.background = nav.diffColor(d);
    $("navName").textContent = nameOf(w) || "Unnamed trail";
    if (!ride.dir) {
      $("navSub").textContent = `${lvl ? lvl.sym + " " + lvl.label : "Not rated"} · ${fmtM(lengthOf(w))} long`;
      $("navNext").hidden = true; layer.removeLayer(jDot);
      return;
    }
    const ahead = lookAhead(w, pr.along, ride.dir), free = !(route && route.parts), nm = nameOf(w);
    const wrong = onewayOf(w.tags) && onewayOf(w.tags) !== ride.dir;
    if (free && nm && nm !== voice.trail && !wrong) say(`${nm}${lvl ? ", " + lvl.label.toLowerCase() : ""}. ${sayM(ahead.left)} to the end.`, "t" + nm, NAME_AGAIN_MS);
    if (nm) voice.trail = nm;
    $("navSub").textContent = `${lvl ? lvl.sym + " " + lvl.label : "Not rated"} · ${fmtM(ahead.left)} to the end`;
    if (wrong) {
      $("navSub").innerHTML = `<b style="color:#d6202a">⚠ One-way trail: you're going the wrong way</b>`;
      if (ride.warned !== w.id) { ride.warned = w.id; alarm(); say(`Wrong way: ${nm || "this trail"} is one-way.`); }
    }
    const j = ahead.junction;
    if (!j) { $("navNext").hidden = true; layer.removeLayer(jDot); return; }
    const ARROW = { left: "←", right: "→", straight: "↑", back: "↩" };
    $("navNext").innerHTML = (j.m < 15 ? `<span class="dist">Junction here</span>: ` : `Next junction in <span class="dist">${fmtM(j.m)}</span>: `) +
      j.offs.slice(0, 4).map((o) => `${ARROW[o.side]} ${esc(o.name)}`).join(" · ") + (j.offs.length > 4 ? ` · +${j.offs.length - 4} more` : "");
    $("navNext").hidden = false;
    jDot.setLatLng(j.at).addTo(layer);
    if (free && j.m >= JUNC_MIN && j.m <= JUNC_MAX) junctionVoice(j);
  }

  // ---------- following a trail or a planned ride ----------
  // route: { name, lines, total, on: been on it yet, offSince: when you first went off it, alerted }.
  // Ride this trail (no parts): points count as ridden when you pass within 30 m of them (pts, done: Set of points passed).
  // A planned ride comes with its trails in order, parts: [{ name, color, lvl, kind, pts }]. Then the route is one line
  // (seq: [{ q, at metres along, n part }]) and you are route.pos metres along it: the first place past where you were
  // that you're on, so a ride that crosses or rides back over itself doesn't tick off the later pass. The map shows the
  // ridden part faded, the next stretch bold with arrows and numbered trail starts, the rest light; the strip lists the
  // trails in order (alex: "When i start a route I want to see where I'm going").
  const OFF_M = 40, OFF_MS = 15000, PASS_M = 30, BACK_M = 60, JUMP_M = 300, JUMP_FIXES = 3, NEXT_MIN_M = 600, NEXT_MAX_M = 2500;
  const ROUTE_ARROW_PX = 90, MAX_ROUTE_ARROWS = 60, MAX_NUMS = 25;
  let route = null;
  const routeCase = L.polyline([], { color: "#fff", weight: 12, opacity: 0.9, lineCap: "round", lineJoin: "round", interactive: false });
  const routeLine = L.polyline([], { color: "#7b2ff7", weight: 7, opacity: 0.9, lineCap: "round", lineJoin: "round", interactive: false });
  const routeDone = L.polyline([], { color: "#5b6068", weight: 4, opacity: 0.6, dashArray: "1 9", lineCap: "round", lineJoin: "round", interactive: false });
  const routeRest = L.polyline([], { color: "#7b2ff7", weight: 4, opacity: 0.35, lineCap: "round", lineJoin: "round", interactive: false });
  const routeMarks = L.layerGroup();
  (window.tfToolLayers = window.tfToolLayers || {}).rideMarks = [routeMarks];
  function setRoute(lines, name, parts) {
    clearRoute();
    parts = (parts || []).filter((x) => x && x.pts && x.pts.length > 1);
    if (parts.length) {
      const seq = [];
      let at = 0;
      parts.forEach((x, n) => {
        x.from = at;
        x.pts.forEach((q, i) => {
          const last = seq[seq.length - 1];
          if (last && metres(last.q, q) < 0.5) return;
          if (last) at += metres(last.q, q);
          seq.push({ q, at, n });
        });
        x.to = at;
      });
      route = { name, lines, parts, seq, total: at, pos: 0, jump: null, on: false, offSince: 0, alerted: false, drawn: null, listN: -1 };
      [routeDone, routeRest, routeCase, routeLine, routeMarks].forEach((l) => l.addTo(layer));
      drawProgress();
      return;
    }
    const pts = [];
    lines.forEach((g) => g.forEach((q, i) => pts.push({ q, m: i ? metres(g[i - 1], q) : 0 })));
    route = { name, lines, pts, done: new Set(), total: pts.reduce((a, x) => a + x.m, 0), on: false, offSince: 0, alerted: false };
    routeCase.setLatLngs(lines); routeLine.setLatLngs(lines);
    [routeCase, routeLine].forEach((l) => l.addTo(layer));
  }
  function clearRoute() {
    route = null;
    [routeLine, routeRest].forEach((l) => l.setStyle({ color: "#7b2ff7" })); routeCase.setStyle({ color: "#fff" });
    [routeCase, routeLine, routeDone, routeRest].forEach((l) => { l.setLatLngs([]); layer.removeLayer(l); });
    routeMarks.clearLayers(); layer.removeLayer(routeMarks);
    $("navRoute").hidden = true; $("navParts").hidden = true; turnBox.hidden = true; turnH();
    ["start", "end"].forEach((k) => voice.said.delete(k));
    sendCues();
  }

  // Where you are along a planned ride: the nearest point of it (near), and the first pass near you that's not behind
  // where you were (hit). Passes come in order along the line, so the first one wins over a later pass on the same spot.
  function locate(p) {
    const s = route.seq, kx = Math.cos(p[0] * RAD) * R * RAD, ky = R * RAD;
    let near = { d: Infinity }, hit = null, ended = false;
    for (let i = 0; i < s.length - 1; i++) {
      const a = s[i].q, b = s[i + 1].q;
      const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * ky;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy), along = s[i].at + t * (s[i + 1].at - s[i].at);
      if (d < near.d) near = { d, i, t, along };
      if (ended) continue;
      if (d <= OFF_M && s[i + 1].at >= route.pos - BACK_M) { if (!hit || d < hit.d) hit = { d, along }; }
      else if (hit) ended = true;   // that pass is over: a later one on the same spot is for later
    }
    return { near, hit };
  }
  // The ride's line from a to b metres along it.
  function sliceSeq(a, b) {
    const s = route.seq, out = [];
    const mid = (x, y, at) => { const t = (at - x.at) / (y.at - x.at || 1); return [x.q[0] + t * (y.q[0] - x.q[0]), x.q[1] + t * (y.q[1] - x.q[1])]; };
    for (let i = 0; i < s.length; i++) {
      const x = s[i];
      if (x.at < a) { const y = s[i + 1]; if (y && y.at > a) out.push(mid(x, y, a)); continue; }
      if (x.at > b) { if (i && s[i - 1].at < b) out.push(mid(s[i - 1], x, b)); break; }
      out.push(x.q);
    }
    return out;
  }
  const partAt = (pos) => { const i = route.parts.findIndex((x) => pos < x.to - 1); return i < 0 ? route.parts.length - 1 : i; };
  // Faded behind you, bold for the rest of this trail and the next one (600 m to 2.5 km), light after that.
  function drawProgress(force) {
    if (!route || !route.parts) return;
    const pos = route.pos, cur = partAt(pos), z = map.getZoom(), d = route.drawn;
    if (!force && d && d.z === z && Math.abs(d.pos - pos) < 15 && d.cur === cur) return;
    route.drawn = { pos, cur, z };
    const nx = route.parts[cur + 1], end = Math.min(route.total, Math.max(pos + NEXT_MIN_M, Math.min(pos + NEXT_MAX_M, nx ? nx.to : route.total)));
    const bold = sliceSeq(pos, end);
    routeDone.setLatLngs(pos > 0 ? sliceSeq(0, pos) : []);
    routeCase.setLatLngs(bold); routeLine.setLatLngs(bold);
    routeRest.setLatLngs(end < route.total ? sliceSeq(end, route.total) : []);
    routeMarks.clearLayers();
    // Arrows along the bold part, the way you ride it.
    const px = bold.map((q) => map.latLngToLayerPoint(q));
    let run = ROUTE_ARROW_PX / 2, n = 0;
    for (let i = 1; i < px.length && n < MAX_ROUTE_ARROWS; i++) {
      const seg = px[i].distanceTo(px[i - 1]);
      while (run <= seg && n < MAX_ROUTE_ARROWS) {
        const t = run / seg, at = map.layerPointToLatLng(L.point(px[i - 1].x + t * (px[i].x - px[i - 1].x), px[i - 1].y + t * (px[i].y - px[i - 1].y)));
        const deg = Math.atan2(px[i].y - px[i - 1].y, px[i].x - px[i - 1].x) * 180 / Math.PI;
        routeMarks.addLayer(L.marker(at, { pane: "onewayArrows", interactive: false, keyboard: false, rotateWithView: true, icon: L.divIcon({ className: "oneway-arrow", iconSize: [20, 20], iconAnchor: [10, 10],
          html: `<svg viewBox="0 0 20 20" width="20" height="20" style="transform: rotate(${Math.round(deg)}deg)" aria-hidden="true"><path d="M4 3 17 10 4 17 7.5 10z" fill="#4b0fb0" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>` }) }));
        n++; run += ROUTE_ARROW_PX;
      }
      run -= seg;
    }
    // Each trail ahead: its number from the list where it starts.
    route.parts.slice(cur + 1, cur + 1 + MAX_NUMS).forEach((x, k) => {
      routeMarks.addLayer(L.marker(x.pts[0], { pane: "onewayArrows", interactive: false, keyboard: false, icon: L.divIcon({ className: "route-num" + (k ? "" : " next"), iconSize: [22, 22], iconAnchor: [11, 11], html: `<b>${cur + 2 + k}</b>` }) }));
    });
  }
  map.on("zoomend", () => drawProgress(true));

  // The trails of a planned ride, in order: done ones ticked, the one you're on, the next one highlighted.
  const listOpen = () => { try { return localStorage.getItem("tf:navParts") !== "0"; } catch { return true; } };
  function renderParts() {
    const box = $("navParts");
    if (!route || !route.parts || route.parts.length < 2) { box.hidden = true; return; }
    const pos = route.pos, cur = partAt(pos), all = route.parts, finished = route.total - pos < 30, open = listOpen();
    const lvl = (x) => (x.lvl ? ` <small>${esc(x.lvl)}</small>` : "");
    $("navPartsHead").innerHTML = finished ? `<b>All ${all.length} done</b>` : (open ? `<b>${document.body.classList.contains("sport-moto") ? "Road" : "Trail"} ${cur + 1} of ${all.length}</b>`
      : `<b>${cur + 1}/${all.length}</b> ${esc(all[cur].name)}${all[cur + 1] ? ` · next <b>${esc(all[cur + 1].name)}</b>` : ""}`) + `<span class="np-tog">${open ? "Hide ▴" : "List ▾"}</span>`;
    const list = $("navPartsList");
    list.hidden = !open;
    if (open) {
      const keep = list.scrollTop;
      list.innerHTML = all.map((x, i) => {
        const st = finished || i < cur ? "done" : i === cur ? "now" : i === cur + 1 ? "next" : "";
        const m = st === "now" && route.on ? `${fmtM(Math.max(0, x.to - pos))} left` : st === "next" ? `in ${fmtM(Math.max(0, x.from - pos))}` : fmtM(x.to - x.from);
        return `<li class="${st}" data-n="${i}"><span class="np-n">${st === "done" ? "✓" : i + 1}</span><i style="background:${x.color || "#7b2ff7"}"></i><span class="np-name">${esc(x.name)}${lvl(x)}</span><span class="np-m">${m}</span></li>`;
      }).join("");
      if (route.listN !== cur) {   // keep the one you're on in sight (the panel itself never scrolls into view)
        route.listN = cur;
        const row = list.children[Math.max(0, cur - 1)];
        list.scrollTop = row ? row.offsetTop : 0;
      } else list.scrollTop = keep;
    }
    box.hidden = false;
  }
  function showPart(n) {
    const x = route && route.parts && route.parts[n];
    if (!x) return;
    following = false; $("navFollow").hidden = false;
    map.fitBounds(L.latLngBounds(x.pts), { padding: [40, 40], maxZoom: 17 });
  }

  let audio = null;
  function alarm() {
    try { navigator.vibrate && navigator.vibrate([400, 150, 400, 150, 400]); } catch {}
    try {                                          // two short beeps, for phones that can't vibrate (iPhone)
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.3].forEach((t) => {
        const o = audio.createOscillator(), g = audio.createGain();
        o.frequency.value = 880; g.gain.value = 0.25;
        o.connect(g); g.connect(audio.destination);
        o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.18);
      });
    } catch {}
  }

  // ---------- spoken directions (alex, 2026-10-24: "spoken directions in Ride mode") ----------
  // A planned ride's turns ("In 200 metres, turn left onto Crank It Up, blue", then "Turn left onto Crank It Up" at the
  // turn), off the route and back on it, the end. Riding free: the trail you're on and the next junction's branches.
  // Always: a one-way trail ridden the wrong way, and every 5 km the distance, climb and moving time. 🔊 in the strip
  // turns it off (kept on this device). In the iPhone app the phone's own voice speaks, over the music (which dips
  // meanwhile), and a planned ride's turns are handed to the app too, so they're still said with the phone locked and the
  // page asleep (TrailGps cues). Elsewhere the browser's voice.
  const CAP = window.Capacitor;
  const NATIVE_VOICE = !!(IN_APP && CAP && CAP.nativePromise &&
    (CAP.PluginHeaders || []).some((h) => h.name === "TrailGps" && (h.methods || []).some((x) => x.name === "speak")));   // builds before 12 can't
  // The ride on the iPhone's lock screen and Dynamic Island (TrailGps activity, builds with the RideActivity extension):
  // the clock counts by itself; km, climb and the trail you're on are sent every 10 s while the page is awake, and
  // the app's GPS keeps adding up km and climb with the phone locked.
  const LOCK_SCREEN = !!(IN_APP && CAP && CAP.nativePromise &&
    (CAP.PluginHeaders || []).some((h) => h.name === "TrailGps" && (h.methods || []).some((x) => x.name === "activity")));
  let lockSent = 0;
  function lockScreen(action, st) {
    if (!LOCK_SCREEN || !rec) return;
    const args = { action };
    if (action === "start") {
      const sp = rec.sport || "mtb";
      Object.assign(args, { sport: sp, start: rec.start, title: { ski: "Ski tour", hunt: "Hunting", fish: "Fishing", moto: "Moto ride", hike: "Hike" }[sp] || "Riding" });
      if (route && route.drive) Object.assign(args, { sport: route.mode === "moto" ? "moto" : route.mode === "walk" ? "walk" : route.mode === "bike" ? "mtb" : "drive", title: `To ${route.name}`.slice(0, 60) });
    }
    Object.assign(args, turnState());
    if (st) {
      const next = $("navNext").hidden ? "" : $("navNext").textContent.trim(), name = $("navName").textContent.trim();
      Object.assign(args, { km: +(st.dist / 1000).toFixed(2), climb: st.climb == null ? 0 : Math.round(st.climb), paused: !!rec.paused,
        pausedText: rec.paused ? `${mins(st.moving)} · paused` : "", line: next || (/^Finding you/.test(name) ? "" : name) });
    }
    lockSent = Date.now();
    CAP.nativePromise("TrailGps", "activity", args).catch(() => {});
  }
  // The next turn for the lock screen and Dynamic Island (builds with turns, TrailGps "turns"): what, how far, the arrow,
  // and the km and arrival time left. With the phone locked the app works these out from the list sendTurns() gives it.
  const LOCK_TURNS = !!(LOCK_SCREEN && (CAP.PluginHeaders || []).some((h) => h.name === "TrailGps" && (h.methods || []).some((x) => x.name === "turns")));
  function turnState() {
    if (!LOCK_TURNS) return {};
    if (!route || !route.parts || !roadRoute() || !route.on) return { turn: "", turnM: -1, arrow: "", leftKm: 0, eta: 0 };
    const t = nextTurn(), trip = tripLeft();
    return { turn: t ? shown(turnWords(t.x)) : shown("Arrived"), turnM: t ? Math.round(t.m) : 0, arrow: t ? arrowOf(t.x, t.n) : "arrive",
      leftKm: +(trip.m / 1000).toFixed(2), eta: Date.now() + trip.sec * 1000 };
  }
  let turnsSent = "";
  function sendTurns() {
    if (!LOCK_TURNS) return;
    let list = [], total = 0, mps = 0;
    if (rec && route && route.parts && roadRoute()) {
      const t = route.on ? nextTurn() : { n: 1 };
      if (t) for (let n = Math.max(1, t.n); n < route.parts.length && list.length < 300; n++) {
        const x = route.parts[n], q = n === route.parts.length - 1 && x.arrow === "arrive" ? route.seq[route.seq.length - 1].q : x.pts[0];
        list.push([+q[0].toFixed(6), +q[1].toFixed(6), Math.round(n === route.parts.length - 1 && x.arrow === "arrive" ? route.total : x.from), shown(turnWords(x)), arrowOf(x, n)]);
      }
      const trip = tripLeft();
      total = Math.round(route.total); mps = trip && trip.sec > 0 ? trip.m / trip.sec : 13;
    }
    const k = JSON.stringify([list, total]);
    if (k === turnsSent && !document.hidden) return;
    turnsSent = k;
    CAP.nativePromise("TrailGps", "turns", { list, total, mps: +mps.toFixed(2), asleep: !!document.hidden }).catch(() => {});
  }
  const PRE_MIN = 100, PRE_MAX = 260, PRE_M = 200, AT_M = 40, JUNC_MIN = 25, JUNC_MAX = 80, SUM_M = 5000, NAME_AGAIN_MS = 180000, JUNC_AGAIN_MS = 600000;
  const voice = { said: new Map(), trail: "", km: null };
  const voiceOn = () => { try { return localStorage.getItem("tf:navVoice") !== "0"; } catch { return true; } };
  // In French the words are said in French (ADV review C15, 2026-12-10): the browser's voice always; the app's own voice
  // from the builds that can pick a French voice (TrailGps "voice"), older builds keep English (an English voice reading
  // French can't be understood).
  const FR = !!(window.tfLang && window.tfLang.lang === "fr" && window.tfLang.say);
  const NATIVE_LANG = NATIVE_VOICE && (CAP.PluginHeaders || []).some((h) => h.name === "TrailGps" && (h.methods || []).some((x) => x.name === "voice"));
  const SAY_FR = FR && (!NATIVE_VOICE || NATIVE_LANG);
  // Both ways: the phone keeps the last language it was told, so going back to English must say so too (Fable review 2026-12-18).
  if (NATIVE_LANG) CAP.nativePromise("TrailGps", "voice", { lang: SAY_FR ? "fr-CA" : "en-CA" }).catch(() => {});
  const spoken = (text) => (SAY_FR ? window.tfLang.say(text) : text);
  // Lock screen and Dynamic Island: 90 characters at most, cut between words (French turns are longer).
  const shown = (text) => { const s = FR && window.tfLang.t ? window.tfLang.t(text) : text; return s.length <= 90 ? s : s.slice(0, 89).replace(/\s+\S*$/, "") + "…"; };
  function sayNow(text) {
    text = spoken(text);
    if (NATIVE_VOICE) { CAP.nativePromise("TrailGps", "speak", { text }).catch(() => {}); return; }
    try { const u = new SpeechSynthesisUtterance(text); u.lang = SAY_FR ? "fr-CA" : "en-CA"; window.speechSynthesis.speak(u); } catch {}
  }
  // key: say it once per ride (a turn), or again after again ms (a junction, a trail's name); no key: every time.
  function say(text, key, again) {
    if (!rec || !text || !voiceOn()) return;
    if (key) {
      const at = voice.said.get(key);
      if (at != null && !(again && Date.now() - at > again)) return;
      voice.said.set(key, Date.now());
    }
    sayNow(text);
  }
  // iPhones only let a page speak after a tap: a silent word from the tap that starts the ride.
  function primeVoice() {
    if (NATIVE_VOICE) return;
    try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; window.speechSynthesis.speak(u); } catch {}
  }
  const sayM = (m) => {
    if (m < 950) return `${Math.max(50, Math.round(m / 50) * 50)} metres`;
    const k = (m / 1000).toFixed(1).replace(/\.0$/, "");
    return k === "1" ? "1 kilometre" : `${k} kilometres`;
  };
  const sayTime = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? `${h} hour${h > 1 ? "s" : ""} ` : "") + `${m} minute${m === 1 ? "" : "s"}`; };
  const GENERIC = { "forest road": "the forest road", street: "the street", path: "a path", "unnamed trail": "an unnamed trail", connector: "a connector", trail: "the trail" };
  const generic = (s) => GENERIC[String(s || "").toLowerCase()];
  const spokenPart = (x) => (generic(x.name) || x.name) + (x.lvl && !generic(x.lvl) ? `, ${x.lvl.toLowerCase()}` : "");
  // Which way the ride goes where trail n starts: the line 25 m before it against the line 25 m after it.
  function turnWord(n) {
    const from = route.parts[n].from, a = sliceSeq(Math.max(0, from - 25), from), b = sliceSeq(from, Math.min(route.total, from + 25));
    if (a.length < 2 || b.length < 2) return "Continue";
    const t = ((bearing(b[0], b[b.length - 1]) - bearing(a[0], a[a.length - 1]) + 540) % 360) - 180, s = t < 0 ? "left" : "right", u = Math.abs(t);
    return u < 25 ? "Continue" : u < 60 ? `Bear ${s}` : u < 135 ? `Turn ${s}` : u < 165 ? `Turn sharp ${s}` : "Turn around";
  }
  function turnText(n, pre) {
    const x = route.parts[n];
    // A moto route (moto.js) brings its own words for each turn, from the router.
    if (x.arrow === "arrive" && pre) return `In ${sayM(pre)}, ${x.name && x.name !== "Destination" ? x.name : "your destination"}.`;
    if (x.say) return pre ? `In ${sayM(pre)}, ${x.say[0].toLowerCase() + x.say.slice(1)}` : x.say;
    const what = x.kind === "drive" ? "the shuttle" : x.kind === "gap" ? "a stretch off the mapped trails" : null;
    const w = what ? "" : turnWord(n);
    if (w === "Continue" && route.parts[n - 1].name === x.name) return "";    // the same trail carries on: nothing to say
    const onto = what ? `${pre ? "" : "Here, "}${what}` : `${w} onto ${spokenPart(x)}`;
    return pre ? `In ${sayM(pre)}, ${onto[0].toLowerCase() + onto.slice(1)}.` : `${onto}.`;
  }
  // A planned ride: the start, each turn (ahead, then at it), the end.
  function routeVoice(left) {
    if (!route.on) return;
    if (!route.parts) { if (left < 30 && route.total > 200) say(`End of ${route.name}.`, "end"); return; }
    if (document.hidden && voice.cues) return;     // the phone is locked: the app says the turns
    const all = route.parts, pos = route.pos, cur = partAt(pos);
    const picked = all.filter((x) => x.kind === "pick").length || all.length;
    const moto = all[0].kind === "moto" || all[0].kind === "road";   // a moto route or directions: roads, faster, so the turns are said further ahead
    const fin = all[all.length - 1].arrow === "arrive" ? all[all.length - 1] : null;   // directions: "You have arrived at …" 
    if (!voice.said.has("start")) say(moto ? `Starting your route: ${sayM(route.total)}. ${all[0].say || ""}` : pos < 150 ? `Starting your ride: ${picked > 1 ? `${picked} trails, ` : ""}${sayM(route.total)}. First, ${spokenPart(all[0])}.` : `On ${spokenPart(all[cur])}.`, "start");
    if (route.total - pos < (moto ? 60 : 30)) { voice.said.set("at" + (all.length - 1), Date.now()); say(fin ? fin.say || fin.text : moto ? "You have arrived. Nice ride!" : "End of the route. Nice ride!", "end"); return; }
    const preMin = moto ? 250 : PRE_MIN, preMax = moto ? 900 : PRE_MAX, atM = moto ? 70 : AT_M;
    for (let n = Math.max(1, cur); n < all.length && n <= cur + 2; n++) {
      const d = all[n].from - pos;
      if (d > preMax) break;
      if (d >= preMin) { if (all[n].from - all[n - 1].from > preMax + 100) say(turnText(n, d), "pre" + n); }
      else if (d <= atM && d > -15) say(turnText(n), "at" + n);
    }
  }
  // The planned ride's turns from where you are on, for the app to say with the phone locked (it says them in order).
  let cuesSent = "";
  function sendCues() {
    sendTurns();
    if (!NATIVE_VOICE) return;
    const list = [];
    if (rec && route && route.parts && voiceOn()) {
      const all = route.parts, pos = route.pos;
      // Roads are faster: said 500 m ahead, as routeVoice does with the screen on (at 90 km/h 200 m is 8 seconds; ADV bug
      // hunt V18, 2026-12-25).
      const road = all[0].kind === "moto" || all[0].kind === "road";
      for (let n = 1; n < all.length; n++) {
        const x = all[n], gap = x.from - all[n - 1].from, preM = road && gap > 800 ? 500 : PRE_M;   // turns close together keep the 200 m
        if (x.from < pos - 15 || voice.said.has("at" + n)) continue;
        if (gap > PRE_MAX + 100 && x.from - preM > pos && !voice.said.has("pre" + n)) {
          const q = sliceSeq(x.from - preM, x.from - preM)[0];
          if (q && turnText(n, preM)) list.push([q[0], q[1], 35, spoken(turnText(n, preM))]);
        }
        if (turnText(n)) list.push([x.pts[0][0], x.pts[0][1], 30, spoken(turnText(n))]);
      }
      const e = route.seq[route.seq.length - 1];
      if (route.total > 500 && !voice.said.has("end")) list.push([e.q[0], e.q[1], 30, spoken("End of the route. Nice ride!")]);
    }
    const k = JSON.stringify(list);
    if (k === cuesSent) return;
    cuesSent = k;
    voice.cues = list.length > 0;
    CAP.nativePromise("TrailGps", "cues", { list }).catch(() => {});
  }
  function junctionVoice(j) {
    const SIDE = { left: "left", right: "right", straight: "straight on", back: "back" };
    const offs = j.offs.slice(0, 3).map((o) => `${SIDE[o.side]}, ${o.name}`).join("; ");
    say(`Junction in ${sayM(j.m)}: ${offs}${j.offs.length > 3 ? `; and ${j.offs.length - 3} more` : ""}.`, "j" + key(j.at), JUNC_AGAIN_MS);
  }
  function setVoice(on) {
    try { localStorage.setItem("tf:navVoice", on ? "1" : "0"); } catch {}
    const b = $("navVoice");
    b.textContent = on ? "🔊" : "🔇"; b.setAttribute("aria-pressed", String(on));
    b.title = on ? "Spoken directions are on (tap to turn off)" : "Spoken directions are off (tap to turn on)";
    if (on) { primeVoice(); sayNow("Voice on."); }
    else { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch {} }
    sendCues();
  }

  // ---------- the next turn, on top of the map (routes with turn words: directions to a place, moto routes) ----------
  // Like Google Maps: the arrow, how far, the words, and "Then" when the turn after comes right after it.
  const ARROW_SVG = {
    straight: '<path d="M12 21V4M6 10l6-6 6 6"/>',
    right: '<path d="M6 21v-7a5 5 0 0 1 5-5h9M15 4l5 5-5 5"/>',
    "slight-right": '<path d="M8 21v-7l9-9M10 5h7v7"/>',
    "sharp-right": '<path d="M7 3v10a3 3 0 0 0 5 2l7-7M19 15V8h-7" transform="rotate(25 12 12)"/>',
    uturn: '<path d="M7 21V9a5 5 0 0 1 10 0v6M13 11l4 4 4-4"/>',
    roundabout: '<circle cx="12" cy="9" r="4"/><path d="M12 21v-8M16 9h4M17 5l3 4-3 4" />',
    arrive: '<path d="M6 21V4h12l-3 4 3 4H6"/>',
    ferry: '<path d="M3 18c3 2 6 2 9 0s6-2 9 0M5 15l1-5h12l1 5M12 4v6"/>',
  };
  // A turn's arrow: the router's, else from its words, else from the line's bend.
  function arrowOf(x, n) {
    if (x.arrow) return x.arrow;
    const t = String(x.text || x.say || "").toLowerCase(), side = /\bleft\b/.test(t) ? "left" : /\bright\b/.test(t) ? "right" : "";
    if (/arriv|destination/.test(t)) return "arrive";
    if (/u-turn|turn around/.test(t)) return "uturn";
    if (/roundabout/.test(t)) return "roundabout";
    if (/ferry/.test(t)) return "ferry";
    if (side) return /slight|bear|keep|stay|exit|ramp/.test(t) ? `slight-${side}` : /sharp/.test(t) ? `sharp-${side}` : side;
    if (route && route.parts && n > 0) { const w = turnWord(n).toLowerCase(), s2 = /left/.test(w) ? "left" : /right/.test(w) ? "right" : ""; if (s2) return /bear/.test(w) ? `slight-${s2}` : /sharp/.test(w) ? `sharp-${s2}` : s2; if (/around/.test(w)) return "uturn"; }
    return "straight";
  }
  const arrowSvg = (a, size) => {
    const left = /left/.test(a), base = a.replace("left", "right");
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${left ? ' style="transform:scaleX(-1)"' : ""}>${ARROW_SVG[base] || ARROW_SVG.straight}</svg>`;
  };
  const turnBox = document.createElement("div");
  turnBox.className = "nav-turn"; turnBox.hidden = true; turnBox.setAttribute("role", "status"); turnBox.setAttribute("aria-live", "polite");
  document.body.appendChild(turnBox);
  const turnCss = document.createElement("style");
  // The look of Apple Maps' navigation (alex 2026-11-05, a screenshot: "Like that"): a dark card with the next turn and a
  // lighter "Then" line under it, and a dark card at the bottom with the arrival time, the time and the km left.
  turnCss.textContent = `
.nav-turn { position: fixed; z-index: 1210; left: 8px; right: 8px; top: calc(8px + env(safe-area-inset-top, 0px)); max-width: 560px; margin: 0 auto; background: #fafaf7; color: #14211a; border-radius: 26px; box-shadow: 0 8px 28px rgba(0,0,0,.35); overflow: hidden; }
.nav-turn[hidden] { display: none; }
.nav-turn .nt-main { display: flex; align-items: center; gap: 16px; padding: 16px 18px; }
.nav-turn .nt-arrow { flex: none; display: grid; place-items: center; }
.nav-turn .nt-d { font-size: 1.15rem; font-weight: 700; line-height: 1; opacity: .8; font-variant-numeric: tabular-nums; }
.nav-turn .nt-t { font-size: 1.45rem; font-weight: 800; line-height: 1.18; margin-top: 4px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.nav-turn .nt-then { display: flex; align-items: center; gap: 16px; padding: 10px 18px 12px 26px; background: #eeeee9; font-size: 1.05rem; font-weight: 600; color: rgba(20,33,26,.8); }
.nav-turn .nt-then span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.nav-turn .nt-arrow { color: #2f7cf6; }
.nav-turn.off { background: #b3261e; color: #fff; }
.nav-turn.off .nt-arrow { color: #fff; }
.nav-strip.driving .nav-row, .nav-strip.driving .nav-parts, .nav-strip.driving .nav-route { display: none; }
.nav-strip.driving { border-radius: 26px; }
.nav-strip.driving .nav-nums { grid-template-columns: repeat(3, 1fr); margin-bottom: 12px; }
.nav-strip.driving .nav-nums > div:nth-child(4) { display: none; }
.nav-strip.driving .nav-nums b { font-size: 1.9rem; font-weight: 700; }
.nav-strip.driving .nav-nums span { font-size: .95rem; text-transform: none; letter-spacing: 0; }
.nav-strip.driving .nav-btns .stop { background: #e5484d; border-color: #e5484d; }
/* After sunset where you are: dark cards and a dark map (alex: "depending of the time of the day it turn dark at night") */
body.nav-night .nav-turn:not(.off) { background: #1c262e; color: #fff; }
body.nav-night .nav-turn .nt-arrow { color: #c7f061; }
body.nav-night .nav-turn .nt-then { background: #2c3740; color: rgba(255,255,255,.88); }
body.nav-night .nav-strip.driving { background: #1c262e; color: #fff; }
body.nav-night .nav-strip.driving .nav-nums span { color: rgba(255,255,255,.7); }
body.nav-night .nav-strip.driving .nav-btns button:not(.stop) { background: rgba(255,255,255,.12); border-color: transparent; color: #fff; }
body.nav-night .nav-strip.driving .nav-tip { background: rgba(255,255,255,.12); color: #fff; }
body.nav-night:not(.base-adv) .leaflet-tile-pane { filter: invert(1) hue-rotate(180deg) brightness(.85) contrast(.9) saturate(.6); }
.app.riding .leaflet-top { margin-top: var(--nav-turn-h, 0px); }
`;
  document.head.appendChild(turnCss);
  // "Turn right onto Sea to Sky Highway" -> "Turn right", for the Then line.
  const shortTurn = (x) => { const w = turnWords(x); const m = w.match(/^(.*?)\s+(onto|on|toward|towards)\s+/i); return (m ? m[1] : w).slice(0, 60); };
  // The map's buttons (compass) sit under the turn card while it shows.
  function turnH() { document.documentElement.style.setProperty("--nav-turn-h", turnBox.hidden ? "0px" : `${turnBox.offsetHeight + 4}px`); }
  const roadRoute = () => !!(route && route.parts && route.parts.some((x) => x.text || x.say));
  // The next turn ahead of where you are: { n, x, m metres to it } (null when the route is done).
  function nextTurn() {
    const all = route.parts, pos = route.pos;
    for (let n = Math.max(1, partAt(pos)); n < all.length; n++) if (all[n].from > pos + 5) return { n, x: all[n], m: all[n].from - pos };
    const last = all[all.length - 1];
    return last && last.arrow === "arrive" && route.total - pos > 30 ? { n: all.length - 1, x: last, m: route.total - pos } : null;
  }
  const turnWords = (x) => String(x.text || x.say || x.name || "").replace(/\.$/, "");
  const roundM = (m) => (m < 1000 ? `${m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} km`);
  function renderTurn() {
    if (!rec || !route || !roadRoute()) { turnBox.hidden = true; turnH(); return; }
    if (!route.on) {
      turnBox.classList.remove("off");
      turnBox.innerHTML = `<div class="nt-main"><span class="nt-arrow">${arrowSvg("straight", 44)}</span><div><div class="nt-d">Head to the route</div><div class="nt-t">${esc(route.parts[0] ? turnWords(route.parts[0]) : route.name)}</div></div></div>`;
      turnBox.hidden = false; turnH(); return;
    }
    const t = nextTurn();
    if (!t) { turnBox.classList.remove("off"); turnBox.innerHTML = `<div class="nt-main"><span class="nt-arrow">${arrowSvg("arrive", 44)}</span><div><div class="nt-d">Arrived</div><div class="nt-t">${esc(route.name)}</div></div></div>`; turnBox.hidden = false; turnH(); return; }
    const after = route.parts[t.n + 1];
    turnBox.classList.toggle("off", !!route.alerted);
    turnBox.innerHTML = `<div class="nt-main"><span class="nt-arrow">${arrowSvg(route.alerted ? "uturn" : arrowOf(t.x, t.n), 56)}</span><div><div class="nt-d">${route.alerted ? (route.rerouting ? "Finding a new way" : "Off route") : roundM(t.m)}</div><div class="nt-t">${esc(turnWords(t.x))}</div></div></div>`
      + (after && !route.alerted ? `<div class="nt-then">${arrowSvg(arrowOf(after, t.n + 1), 28)}<span>Then ${esc(shortTurn(after).replace(/^./, (c) => c.toLowerCase()))}</span></div>` : "");
    turnBox.hidden = false;
    turnH();
  }
  // Night where you are: the sun below the horizon (about -0.8° with the air's bending), from the date and your position.
  function sunUp(lat, lon, t) {
    const d = (t / 86400000) - 10957.5, g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    const L2 = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
    const dec = Math.asin(Math.sin(e) * Math.sin(L2)), ra = Math.atan2(Math.cos(e) * Math.sin(L2), Math.cos(L2));
    const gmst = (18.697374558 + 24.06570982441908 * d) % 24, ha = (gmst * 15 + lon) * RAD - ra;
    const alt = Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(ha));
    return alt / RAD > -0.83;
  }
  let nightAt = 0;
  function nightCheck() {
    nightAt = Date.now();
    const on = !!(rec && route && route.drive && lastFix && !sunUp(lastFix.c.latitude, lastFix.c.longitude, Date.now()));
    document.body.classList.toggle("nav-night", on);
  }
  // How long and how far to the end: the router's time for each piece left, the one you're on in part.
  function tripLeft() {
    const all = route.parts, pos = route.pos;
    if (!all) return null;
    let sec = 0;
    all.forEach((x) => { const len = x.to - x.from; if (!len || x.to <= pos) return; const f = x.from >= pos ? 1 : (x.to - pos) / len; sec += (x.sec || len / 13) * f; });
    return { m: Math.max(0, route.total - pos), sec };
  }
  const clockAt = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).replace(/\s?[ap]\.?m\.?$/i, "");

  // How far along the route p is (kept in route.pos, or route.done for a plain line), and the route's nearest point.
  function routeAlong(p, acc) {
    let best = { d: Infinity }, aim = null, left;
    if (route.parts) {
      const at = locate(p), h = at.hit;
      if (h && !(acc > MAX_ACC_M * 2)) {
        if (route.on && h.along - route.pos > JUMP_M) {   // well ahead: only after a few fixes there, not a GPS blip or a crossing
          const j = route.jump;
          route.jump = j && h.along >= j.along - BACK_M ? { along: h.along, n: j.n + 1 } : { along: h.along, n: 1 };
          if (route.jump.n >= JUMP_FIXES) { route.pos = h.along; route.jump = null; }
        } else { route.pos = Math.max(route.pos, h.along); route.jump = null; }
      }
      best = at.near;
      aim = best.d < Infinity ? sliceSeq(best.along, best.along)[0] : null;
      left = Math.max(0, route.total - route.pos);
    } else {
      let near = null;
      route.lines.forEach((g) => { const pr = project(g, p); if (pr.d < best.d) best = pr, near = g; });
      aim = near ? pointOnLine(near, best) : null;
      route.pts.forEach((x, i) => { if (!route.done.has(i) && metres(x.q, p) <= PASS_M) route.done.add(i); });
      left = Math.max(0, route.total - [...route.done].reduce((a, i) => a + route.pts[i].m, 0));
    }
    return { best, aim, left };
  }
  function updateRoute(p, acc) {
    if (!route) return;
    const { best, aim, left } = routeAlong(p, acc);
    const box = $("navRoute"), now = Date.now();
    const x = '<button type="button" class="x" id="navUnfollow">Stop following</button>';
    if (best.d <= OFF_M) {
      if (route.alerted) say("Back on the route.");
      if (!route.on && !following) { following = true; $("navFollow").hidden = true; const z = wantZoom(); map.setView(map.getZoom() === z ? aboveStrip(p) : p, z); }   // reached it: follow you again
      route.on = true; route.offSince = 0; route.alerted = false;
      box.classList.remove("off");
      box.innerHTML = `${x}Following <b>${esc(route.name)}</b> · ${fmtM(left)} left of ${fmtM(route.total)}`;
    } else if (!route.on) {
      // Not there yet: how far to the nearest point of it, and which way.
      const at = aim, dirs = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
      box.classList.remove("off");
      box.innerHTML = `${x}<b>${esc(route.name)}</b> is ${fmtM(best.d)} away${at ? `, to the ${dirs[Math.round(bearing(p, at) / 45) % 8]}` : ""}`;
    } else {
      if (!route.offSince) route.offSince = now;
      if (now - route.offSince >= OFF_MS && !route.alerted) {
        route.alerted = true; alarm();
        const dirs = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
        say(`Off route. The route is ${sayM(best.d)} away${aim ? `, to the ${dirs[Math.round(bearing(p, aim) / 45) % 8]}` : ""}.${route.reroute ? " Finding a new route." : ""}`);
      }
      if (route.alerted && route.reroute) reroute(p);
      box.classList.toggle("off", route.alerted);
      box.innerHTML = `${x}${route.alerted ? (route.rerouting ? "Off route, finding a new way" : "Off route") : "Leaving the route?"}: ${fmtM(best.d)} from <b>${esc(route.name)}</b>`;
    }
    box.hidden = false;
    $("navUnfollow").addEventListener("click", clearRoute);
    drawProgress(); renderParts(); renderTurn();
    routeVoice(left);
  }
  function pointOnLine(g, pr) {
    const a = g[pr.i], b = g[Math.min(pr.i + 1, g.length - 1)];
    return [a[0] + pr.t * (b[0] - a[0]), a[1] + pr.t * (b[1] - a[1])];
  }
  // Off route on a ride that can plan again (opts.reroute(p, pos) from moto.js: from here to the rest of the route,
  // online or from the saved offline maps): every 30 s at most, until you're back on a route.
  function reroute(p) {
    const r = route, now = Date.now();
    if (r.rerouting || now - (r.rerouteAt || 0) < 30000) return;
    r.rerouting = true; r.rerouteAt = now;
    Promise.resolve(r.reroute(p, r.pos || 0)).then((n) => {
      r.rerouting = false;
      if (route !== r || !n || !n.lines || !n.lines.length) return;
      setRoute(n.lines, n.name || r.name, n.parts);
      route.reroute = r.reroute; route.rerouteAt = Date.now(); route.drive = r.drive; route.mode = r.mode;
      if (r.drive) { [routeLine, routeRest].forEach((l) => l.setStyle({ color: "#2f7cf6" })); routeCase.setStyle({ color: "#0b4fb3", opacity: 0.9 }); }
      [...voice.said.keys()].forEach((k) => { if (/^(pre|at)\d/.test(k)) voice.said.delete(k); });
      say("New route.");
      if (lastFix) updateRoute([lastFix.c.latitude, lastFix.c.longitude], lastFix.c.accuracy);
      sendCues();
    }, () => { r.rerouting = false; });
  }
  // parts (optional, from Plan a route): the ride's trails in order, [{ name, color, lvl, kind, pts }].
  // opts.reroute (optional): plan again when you leave the route, see reroute().
  async function follow(lines, name, parts, opts) {
    if (!lines || !lines.length) return;
    if (!rec) { await start({ drive: !!(opts && opts.drive) }); if (!rec) return; }
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}   // from the tap, so iPhones allow the beep later
    primeVoice();
    setRoute(lines, name || "this trail", parts);
    if (opts && opts.reroute) route.reroute = opts.reroute;
    if (opts && opts.drive) {
      route.drive = true; route.mode = opts.mode || "drive"; autoZ = null;
      if (canTurn && !faceWay) { faceWay = true; faceTemp = true; syncCompass(); }   // like Google Maps: the way you're going is up
      [routeLine, routeRest].forEach((l) => l.setStyle({ color: "#2f7cf6" })); routeCase.setStyle({ color: "#0b4fb3", opacity: 0.9 });   // a blue route, like Apple Maps
      if (rec.drive) lockScreen("start", STATS.statsOf(rec.points, rec.start, Date.now(), rec.breaks, rec.sport));   // "To <place>" on the lock screen
    }
    driveButtons();
    [...voice.said.keys()].forEach((k) => { if (/^(pre|at)\d/.test(k)) voice.said.delete(k); });
    const here = lastFix && [lastFix.c.latitude, lastFix.c.longitude];
    if (!here || Math.min(...lines.map((g) => project(g, here).d)) > 300) {   // far from it: show the whole trail and you
      const b = L.latLngBounds(lines.flat());
      if (here) b.extend(here);
      following = false; $("navFollow").hidden = false;
      map.fitBounds(b, { padding: [40, 40], maxZoom: RIDE_ZOOM });
    }
    if (lastFix) updateRoute([lastFix.c.latitude, lastFix.c.longitude], lastFix.c.accuracy);
    sendCues();
    if (!lastFix) { $("navRoute").hidden = false; $("navRoute").innerHTML = `Following <b>${esc(route.name)}</b> · waiting for GPS`; renderParts(); }
  }

  // Numbers: moving time (stops don't count), distance, climb, speed now. Paused / Stopped show in place of Moving.
  let lastStats = null, statsAt = 0;
  const mins = (s) => { s = Math.floor(s); return s >= 3600 ? hms(s) : `${Math.floor(s / 60)}:${pad2(s % 60)}`; };
  function speedNow() {
    if (!lastFix || Date.now() - lastFix.t > 10000 || rec.paused) return 0;
    if (lastFix.c.speed != null && lastFix.c.speed >= 0 && !isNaN(lastFix.c.speed)) return lastFix.c.speed;
    const pts = rec.points.filter((q) => !q[5]).slice(-4);
    if (pts.length < 2) return 0;
    const dt = (pts[pts.length - 1][3] - pts[0][3]) / 1000;
    return dt > 0 && Date.now() - pts[pts.length - 1][3] < 10000 ? distOf(pts) / dt : 0;
  }
  function tick() {
    if (!rec) return;
    if (!lastStats || Date.now() - statsAt > 2000) { lastStats = STATS.statsOf(rec.points, rec.start, Date.now(), rec.breaks, rec.sport); statsAt = Date.now(); }
    const st = lastStats, v = speedNow(), stopped = !rec.paused && v < STATS.MOVING_MS && (!rec.lastReal || Date.now() - rec.lastReal > 10000);
    $("navTime").textContent = mins(st.moving);
    $("navTimeK").textContent = rec.paused ? "Paused" : stopped && rec.points.length ? "Stopped" : "Moving";
    $("navTimeBox").classList.toggle("paused", !!rec.paused || (stopped && rec.points.length > 0));
    const trip = route && route.drive ? tripLeft() : null;
    if (trip) {            // directions to a place: when you get there, how long, how far
      $("navTime").textContent = clockAt(Date.now() + trip.sec * 1000);
      $("navTimeK").textContent = "Arrive";
      $("navTimeBox").classList.remove("paused");
      $("navDist").textContent = trip.sec >= 3600 ? `${Math.floor(trip.sec / 3600)}:${pad2(Math.round(trip.sec / 60) % 60)}` : Math.max(1, Math.round(trip.sec / 60));
      $("navDistK").textContent = trip.sec >= 3600 ? "h left" : "min left";
      $("navClimb").textContent = trip.m >= 9500 ? Math.round(trip.m / 1000) : (trip.m / 1000).toFixed(1);
      $("navClimbK").textContent = "km left";
    } else {
      $("navDist").textContent = (st.dist / 1000).toFixed(2);
      $("navClimb").textContent = st.climb == null ? "–" : Math.round(st.climb);
      $("navDistK").textContent = "km"; $("navClimbK").textContent = "m climb";
    }
    $("navSpeed").textContent = (v * 3.6).toFixed(1);
    if (Date.now() - lockSent > 10000 && document.visibilityState === "visible") lockScreen("update", st);
    const k = Math.floor(st.dist / SUM_M);
    if (voice.km == null || k < voice.km) voice.km = k;
    else if (k > voice.km) { voice.km = k; say(`${k * SUM_M / 1000} kilometres. ${st.climb == null ? "" : `${Math.round(st.climb)} metres of climbing. `}${sayTime(st.moving)} riding.`); }
    if (!pocket.hidden) {
      $("pkTime").textContent = mins(st.moving);
      $("pkInfo").textContent = `${(st.dist / 1000).toFixed(2)} km · ${st.climb == null ? "–" : Math.round(st.climb)} m climb · ${rec.paused ? "paused" : lastFix && lastFix.c.accuracy <= MAX_ACC_M && Date.now() - lastFix.t < 15000 ? "recording" : "waiting for GPS"}`;
    }
  }

  // ---------- Pause ----------
  function setPaused(on) {
    if (!rec) return;
    if (!on && rec.paused && rec.points.length) rec.breaks = [...(rec.breaks || []), rec.points.length];   // the next point starts a new piece
    rec.paused = on;
    $("navPause").textContent = on ? "▶ Resume" : "Ⅱ Pause";
    $("navPause").classList.toggle("on", on);
    lastStats = null; tick();
    lockScreen("update", lastStats);
    putCurrent(rec);
  }
  $("navPause").addEventListener("click", () => setPaused(!rec.paused));
  $("navPartsHead").addEventListener("click", () => {
    try { localStorage.setItem("tf:navParts", listOpen() ? "0" : "1"); } catch {}
    if (route) route.listN = -1;
    renderParts();
  });
  $("navPartsList").addEventListener("click", (e) => { const li = e.target.closest("li[data-n]"); if (li) showPart(+li.dataset.n); });

  // ---------- Pocket: a black screen that ignores touches, so the phone stays unlocked (and the GPS on) ----------
  const pocket = document.createElement("div");
  pocket.className = "nav-pocket"; pocket.hidden = true; pocket.setAttribute("role", "dialog"); pocket.setAttribute("aria-label", "Pocket mode");
  pocket.innerHTML = `<div class="big" id="pkTime">0:00</div><div id="pkInfo"></div>
    <div class="unlock" id="pkUnlock"><i></i><span style="position:relative">Hold here to unlock</span></div>
    <div style="font-size:.85rem;max-width:300px">Keeps recording with the screen black. Don't press the phone's lock button: a locked phone stops the GPS.</div>`;
  document.body.appendChild(pocket);
  let holdTimer = 0;
  const stopAll = (e) => { e.preventDefault(); e.stopPropagation(); };
  ["touchstart", "touchmove", "touchend", "click", "contextmenu", "wheel"].forEach((ev) => pocket.addEventListener(ev, (e) => { if (!e.target.closest("#pkUnlock")) stopAll(e); }, { passive: false }));
  const unlockEl = pocket.querySelector("#pkUnlock");
  unlockEl.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    unlockEl.classList.add("hold");
    holdTimer = setTimeout(() => setPocket(false), 1000);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => unlockEl.addEventListener(ev, () => { clearTimeout(holdTimer); unlockEl.classList.remove("hold"); }));
  unlockEl.addEventListener("contextmenu", stopAll);
  function setPocket(on) {
    pocket.hidden = !on;
    if (on) { keepAwake(); tick(); }
  }
  $("navPocket").addEventListener("click", () => setPocket(true));
  $("navVoice").addEventListener("click", () => setVoice(!voiceOn()));
  if (!voiceOn()) { $("navVoice").textContent = "🔇"; $("navVoice").setAttribute("aria-pressed", "false"); }
  $("navVoice").title = voiceOn() ? "Spoken directions are on (tap to turn off)" : "Spoken directions are off (tap to turn on)";

  // In the iPhone app (native-gps.js) the GPS keeps going with the phone locked, so there's no Pocket there.
  $("navPocket").hidden = IN_APP;

  // ---------- coming back: the screen was off, so the phone stopped the GPS ----------
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", async () => {
    if (!rec) return;
    if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
    if (gps) await gps.catchUp();                 // the app's GPS kept going: the fixes the page slept through
    if (!rec) return;
    if (hiddenAt && Date.now() - hiddenAt > 20000 && !rec.paused && !(rec.lastReal > hiddenAt + 15000))   // no fixes came while it was off
      showTip(`The phone stopped the GPS for ${Math.max(1, Math.round((Date.now() - hiddenAt) / 60000))} min while the screen was off. It's back on now.${IN_APP ? "" : " Next time tap Pocket instead of locking the phone."}`, 20000);
    hiddenAt = 0;
  });

  const appEl = () => document.querySelector(".app");
  function setRiding(on) {
    const before = $("map").getBoundingClientRect();
    appEl().classList.toggle("riding", on);
    strip.hidden = !on;
    map.invalidateSize({ pan: false });
    const after = $("map").getBoundingClientRect();
    map.panBy([after.left - before.left, after.top - before.top], { animate: false });
  }

  async function start(o) {
    if (rec) return;
    const drive = !!(o && o.drive === true);
    if (!navigator.geolocation && !IN_APP) { alert("This browser can't share your location, so Ride mode can't follow you."); return; }
    startCompass();                               // first, while the tap still counts (iPhone asks here)
    if (o && o.carried) document.addEventListener("pointerdown", startCompass, { once: true, capture: true });   // carried on with no tap: ask at the next one
    primeVoice();
    voice.said.clear(); voice.trail = ""; voice.km = null;
    let cur = await getCurrent();
    if (cur && cur.drive) { await delCurrent(); cur = null; }   // an old trip to a place, not a ride
    const lastT = cur && (cur.points.length ? cur.points[cur.points.length - 1][3] : cur.start);
    if (cur && !cur.end && Date.now() - lastT > RESUME_MS) cur.end = lastT;   // left running long ago: that ride is over
    if (cur && cur.end) {
      // Cancel never drops the earlier ride by itself: it is dropped only after a second, plain "Drop it?" (MTB bug hunt P8,
      // 2026-12-17: Cancel meant "not now" to riders and deleted the ride)
      if (confirm(`You have an earlier ride that isn't saved. Save it to ${listOf(cur.sport)} now?`)) { if (!(await saveOrSay(cur))) return; }
      else if (confirm("Drop the earlier ride and start a new one? It won't be saved.")) { if (!(await dropCurrent(cur)) && cur.points.length > 1) { alert(NO_DROP); return; } }
      else return;
      cur = null;
      await delCurrent();
    }
    rec = cur && !cur.end ? cur : { id: "current", start: Date.now(), points: [], from: "ride" };
    if (drive && !rec.points.length) rec.drive = true;   // directions to a place: End just ends it, nothing to save
    if (!rec.points.length) { const b = document.body.classList; const sp = b.contains("sport-ski") ? "ski" : b.contains("sport-hunt") ? "hunt" : b.contains("sport-fish") ? "fish" : b.contains("sport-moto") ? "moto" : b.contains("sport-hike") ? "hike" : "mtb"; rec.sport = sp; }   // a ski tour, a hunt (My hunts), a day fishing or a moto ride
    rec.from = "ride";             // ride.html's Keep riding sends it back here
    resumeBox.hidden = true;
    drawTrack();
    lastStats = null; setPaused(!!rec.paused);
    try {
      if (o && o.carried) showTip("The app closed while you were recording. Your ride carried on recording, and it goes on from here.", 12000);
      else if (IN_APP) { if (!localStorage.getItem("tf:lockTip")) showTip("You can lock your phone while you ride: the app keeps recording. The blue pill at the top of the screen shows the GPS is on.", 0, () => { try { localStorage.setItem("tf:lockTip", "1"); } catch {} }); }
      else if (!localStorage.getItem("tf:pocketTip")) showTip("Don't lock your phone while you ride: a locked phone stops the GPS for websites. Tap <b>🔒 Pocket</b> to put it away with a black screen.", 0, () => { try { localStorage.setItem("tf:pocketTip", "1"); } catch {} });
    } catch {}
    [track, onGlow].forEach((l) => l.addTo(layer));
    layer.addTo(map);
    if (nav.youLayer) map.removeLayer(nav.youLayer);   // the plain blue dot: Ride mode has its own arrow
    following = true; $("navFollow").hidden = true;
    $("navBtns").hidden = false; $("navAsk").hidden = true;
    driveButtons();
    setRiding(true);
    syncCompass();
    if (map.getZoom() < RIDE_ZOOM) map.setZoom(RIDE_ZOOM);
    gps = GPS.watch(onFix, onGpsError, { after: rec.points.length ? rec.points[rec.points.length - 1][3] : rec.start });
    keepAwake();
    lockScreen("start", STATS.statsOf(rec.points, rec.start, Date.now(), rec.breaks, rec.sport));
    ticker = setInterval(tick, 1000); tick();
    putCurrent(rec);
    // Said at once, so a check-in alarm is set on the phone before it is locked (ADV bug hunt J3, 2026-12-17: it waited
    // for a 15 s timer on the page, which stops when the phone locks).
    try { window.dispatchEvent(new CustomEvent("tf:ride", { detail: { on: true, sport: rec.sport } })); } catch {}
  }
  function stopWatching() {
    lockScreen("end");
    if (gps) gps.stop();
    gps = null; clearInterval(ticker); ticker = 0; letSleep(); stopCompass();
  }
  function leave() {
    stopWatching();
    clearRoute();
    rec = null; lastFix = null; ride.on = null; lastStats = null;
    try { window.dispatchEvent(new CustomEvent("tf:ride", { detail: { on: false } })); } catch {}
    setPocket(false); $("navTip").hidden = true;
    layer.clearLayers(); map.removeLayer(layer); you = null;
    track.setLatLngs([]); onGlow.setLatLngs([]);
    gpsMsg.hidden = true;
    if (nav.youLayer) nav.youLayer.addTo(map);
    setRiding(false);
    if (faceTemp) { faceWay = false; faceTemp = false; }
    turnBox.hidden = true; turnH(); document.body.classList.remove("nav-night");
    if (canTurn) { syncCompass(); if (faceWay) map.turnTo(0); }
  }
  // A drag, or a tap anywhere on the map (alex, 2026-10-30), stops following; "◎ Follow" brings it back.
  const unfollow = () => { if (rec) { following = false; $("navFollow").hidden = false; } };
  map.on("dragstart", unfollow);
  window.tfOnMapTap(map.getContainer(), unfollow);
  // A pinch or a wheel zoom too: the next fix zoomed the map back in to the ride's zoom, so you couldn't look further.
  const onMap = (e) => !(e.target && e.target.closest && e.target.closest(".leaflet-control, .leaflet-popup"));
  map.getContainer().addEventListener("touchstart", (e) => { if (e.touches.length > 1 && onMap(e)) unfollow(); }, { passive: true });
  map.getContainer().addEventListener("wheel", (e) => { if (onMap(e)) unfollow(); }, { passive: true });
  // The phone's own map under the page (native-map.js): moved or tapped by hand there (alex 2026-12-05, recording a ski
  // tour on the iPhone: "When I record I still want to be able to look on the map. It keeps bringing me back to my location").
  window.addEventListener("tf:handmove", unfollow);
  // On the 3D map too (it never reached the flat map, so every fix flew it back to you), and a hand zoom off you.
  const grab3d = (g) => {
    if (!g || g.tfNavGrab) return;   // once per 3D map ("tf:map3d" comes again after a pause, map3d.js afterRestore)
    g.tfNavGrab = true;
    g.on("dragstart", (ev) => { if (ev.originalEvent) unfollow(); });
    window.tfOnMapTap(g.getCanvasContainer(), unfollow);
    g.on("zoomstart", (ev) => { if (window.tfByHand3d(ev)) unfollow(); });
  };
  if (window.trailMap3d) grab3d(window.trailMap3d);
  window.addEventListener("tf:map3d", (e) => grab3d(e.detail));
  $("navFollow").addEventListener("click", () => {
    following = true; $("navFollow").hidden = true;
    if (lastFix) { const p = [lastFix.c.latitude, lastFix.c.longitude], z = wantZoom(); map.setView(map.getZoom() === z ? aboveStrip(p) : p, z); }
  });
  $("navStop").addEventListener("click", async () => {
    if (rec && rec.drive) { await delCurrent(); leave(); return; }   // directions: End ends it
    $("navBtns").hidden = true; $("navAsk").hidden = false;
    // Counted from when they are really on screen: a busy phone can take a second to show them and hand over the second tap.
    askAt = Infinity;
    const shown = () => { askAt = Math.min(askAt, performance.now()); };
    requestAnimationFrame(() => requestAnimationFrame(shown)); setTimeout(shown, 1500);
  });
  // Don't save shows where Stop was, so a double tap on Stop dropped the ride (alex 2026-12-27): the new buttons take no
  // tap for their first moment.
  let askAt = 0;
  $("navAsk").addEventListener("click", (e) => { if (!(e.timeStamp - askAt >= ASK_REST_MS)) { e.preventDefault(); e.stopPropagation(); } }, true);
  const askBusy = (on) => ["navSave", "navKeep", "navDrop"].forEach((id) => { $(id).disabled = on; });
  // The fixes the phone kept while the page slept, before the GPS stops (stopping deletes them): at most 1.5 s.
  const lastFixes = () => (gps ? Promise.race([gps.catchUp(), new Promise((ok) => setTimeout(ok, 1500))]).catch(() => {}) : null);
  // Directions to a place (go-there.js): End instead of Stop, no Pause, the trip's numbers instead of the ride's.
  function driveButtons() {
    const d = !!(rec && rec.drive);
    $("navStop").textContent = d ? "End" : "■ Stop";
    $("navPause").hidden = d;
    strip.classList.toggle("driving", !!(route && route.drive));
  }
  $("navKeep").addEventListener("click", () => { $("navBtns").hidden = false; $("navAsk").hidden = true; });
  $("navDrop").addEventListener("click", async () => {
    if (rec && rec.points.length > 1 && !confirm("Drop this ride? It won't be saved.")) return;
    askBusy(true);                               // no second tap while it works
    await lastFixes();
    if (!rec) { askBusy(false); return; }
    const r = rec; rec = null; held = [];         // nothing may write the ride back as "being recorded"
    const kept = await dropCurrent(r), stuck = !kept && !r.drive && r.points.length > 1;
    askBusy(false);
    const late = held; held = null; rec = r;
    // Couldn't be kept: it goes on, with the phone's own copy of its GPS points, unless it is ended for good.
    if (stuck && !confirm(END_ANYWAY)) { late.forEach((f) => keepFix(f[0], f[1], true)); drawTrack(); trackOld = false; return; }
    leave();                                      // the GPS stops only now: stopping it deletes the phone's copy
    if (stuck) delCurrent();
    if (kept) droppedNote(kept);
  });
  $("navSave").addEventListener("click", async () => {
    if (!rec) return;
    const btn = $("navSave"); askBusy(true); btn.textContent = "Saving…";
    await lastFixes();
    if (!rec || rec.points.length < 2) { askBusy(false); btn.textContent = "Save ride"; }
    if (!rec) return;
    if (rec.points.length < 2) { alert("Nothing recorded yet: the GPS hasn't had a good fix. Keep riding or choose Don't save."); return; }
    rec.end = Date.now();
    // Stored first, kept even if saving fails. Not stored: the GPS goes on, as stopping it deletes the phone's own copy.
    if (!(await putCurrent(rec))) { if (rec) delete rec.end; askBusy(false); btn.textContent = "Save ride"; alert(NO_SAVE); return; }
    stopWatching();
    const ok = await saveOrSay(rec);
    askBusy(false); btn.textContent = "Save ride";
    leave();
    if (!ok) offerResume();                       // still kept on this phone: the Save / Don't save box comes back
  });
  document.addEventListener("visibilitychange", () => {
    if (!rec) return;
    if (document.visibilityState === "hidden") { putCurrent(rec); sendCues(); }
    else keepAwake();
  });
  window.addEventListener("pagehide", () => { if (rec) putCurrent(rec); });

  // ---------- one-way arrows on the trails, from zoom 14 ----------
  map.createPane("onewayArrows").style.zIndex = 396;
  map.getPane("onewayArrows").style.pointerEvents = "none";
  const arrows = L.layerGroup().addTo(map);
  // Native 3D draws them too, flat on the ground and turning with the map, as the route's arrows (native-tools.js; alex
  // 2026-12-21 "Both", MTB bug hunt E3: native 3D showed no one-way arrows).
  (window.tfToolLayers = window.tfToolLayers || {}).trailArrows = [arrows];
  const ARROW_ZOOM = 14, ARROW_EVERY_PX = 140, MAX_ARROWS = 400, NATIVE_ARROWS = 150;
  let arrowTimer = 0, arrowN = -1, arrowView = "";
  // How many trails are loaded. Only a count (wayCount, guarded for a page older than this script): a copy of every
  // trail on each check, every 3 s in every sport and on each map move, was steady garbage collection (battery).
  const wayN = () => (nav.wayCount ? nav.wayCount() : nav.ways().length);
  // A climbing trail with no one-way tag (directions.js: a club, a resort, its name or the trail data says it's a climb)
  // gets an arrow up it too, drawn open (white inside, the trail's colour round it): the way it is ridden up, not a
  // one-way rule; its card says who says so (alex 2026-12-22, "Search and add arrows": "add it to the arrow"). Only
  // where the way up is known (the nightly file works it out from the ground's height).
  const climbs = new Map();
  const climbOf = (w) => {
    if (!window.tfDir || !window.tfDir.of) return 0;
    let v = climbs.get(w.id);
    if (v == null) { const r = window.tfDir.of(w.tags, w.geom, w.id); v = r && r.dir === "climb" && Math.abs(r.along) === 1 ? r.along : 0; climbs.set(w.id, v); }
    return v;
  };
  if (window.tfDir && window.tfDir.onChange) window.tfDir.onChange(() => { climbs.clear(); arrowView = ""; queueArrows(); });
  function drawArrows() {
    // Under native 3D (the apps): the ground its camera shows, turned and tilted (index.html tfSeenOf), not the hidden
    // flat map's north-up box, and fewer arrows (they go to the phone with the tools' shapes, native-tools.js).
    const seen = window.tfNativeSeen ? window.tfNativeSeen() : null;
    const z = map.getZoom(), view = seen ? seen.bounds : map.getBounds(), count = wayN();
    const k = z + "|" + view.toBBoxString() + "|" + count + "|" + document.body.className;
    if (k === arrowView) return;
    arrowView = k; arrowN = count;
    arrows.clearLayers();
    if (z < ARROW_ZOOM || document.body.classList.contains("sport-alt")) return;
    const all = nav.ways();
    const shown = nav.shown ? new Set(nav.shown()) : null;   // only on trails drawn on the map now
    const done = new Set(), pad = view.pad(0.1), max = seen ? NATIVE_ARROWS : MAX_ARROWS, inView = (at) => (seen ? seen.contains(at) : pad.contains(at));
    let n = 0;
    for (const w of all) {
      if (n >= max) break;
      if (done.has(w.id)) continue;
      done.add(w.id);
      if (shown && !shown.has(w.id)) continue;
      const one = onewayOf(w.tags);
      if (!one && !window.tfDir) continue;
      const b = boxOf(w);
      if (!pad.intersects([[b[0], b[1]], [b[2], b[3]]])) continue;
      const dir = one || climbOf(w);
      if (!dir) continue;
      const color = nav.diffColor(nav.difficulty(w.tags));
      const look = one ? `fill="${color}" stroke="#fff"` : `fill="#ffffff" stroke="${color}" data-climb="1"`;
      let run = ARROW_EVERY_PX / 2;
      const px = w.geom.map((q) => map.latLngToLayerPoint(q));
      for (let i = 1; i < px.length && n < max; i++) {
        const seg = px[i].distanceTo(px[i - 1]);
        while (run <= seg && n < max) {
          const t = run / seg, at = map.layerPointToLatLng(L.point(px[i - 1].x + t * (px[i].x - px[i - 1].x), px[i - 1].y + t * (px[i].y - px[i - 1].y)));
          if (inView(at)) {
            const deg = Math.atan2(px[i].y - px[i - 1].y, px[i].x - px[i - 1].x) * 180 / Math.PI + (dir > 0 ? 0 : 180);
            arrows.addLayer(L.marker(at, { pane: "onewayArrows", interactive: false, keyboard: false, rotateWithView: true, icon: L.divIcon({ className: "oneway-arrow", iconSize: [22, 22], iconAnchor: [11, 11],
              html: `<svg viewBox="0 0 22 22" width="22" height="22" style="transform: rotate(${Math.round(deg)}deg)" aria-hidden="true"><path d="M4 3.5 19 11 4 18.5 8.5 11z" ${look} stroke-width="2" stroke-linejoin="round"/></svg>` }) }));
            n++;
          }
          run += ARROW_EVERY_PX;
        }
        run -= seg;
      }
    }
  }
  const queueArrows = () => { clearTimeout(arrowTimer); arrowTimer = setTimeout(drawArrows, 120); };
  map.on("moveend zoomend", queueArrows);
  // A sport picked with no move: its own arrows (none in Skiing) at once, never the sport before's.
  window.addEventListener("tf:sport", () => { arrowView = ""; queueArrows(); });
  // Trail files still loading.
  setInterval(() => { if (document.visibilityState === "visible" && wayN() !== arrowN) queueArrows(); }, 3000);
  queueArrows();

  async function offerResume() {
    const cur = await getCurrent();
    // Nothing to carry on: if the app's GPS still records by itself (it carries on after the app was closed mid-ride,
    // alex's ski day 2026-12-05), stop it (native-gps.js).
    const freeGps = () => { if (!rec && window.tfGps && tfGps.release) tfGps.release(); };
    if (rec) return;
    if (!cur) { freeGps(); return; }
    if (cur.drive) { await delCurrent(); freeGps(); return; }   // directions to a place (go-there.js): not a ride to save
    // What the app's GPS kept after the page closed (the app closed mid-ride): part of this ride, also if it's saved now.
    // Not while the ride is on Pause: what the phone's GPS kept during the pause (the drive home, a shuttle) is no part
    // of the ride, as the fixes dropped while paused with the page open (MTB bug hunt pass 5, 2026-12-18, D9).
    if (window.tfGps && tfGps.leftover && !cur.end && !cur.paused && await tfGps.leftover(cur.points, cur.sport)) await putCurrent(cur);
    if (rec) return;
    const lastT = cur.points.length ? cur.points[cur.points.length - 1][3] : cur.start;
    if (!cur.points.length && !cur.end && Date.now() - lastT > RESUME_MS) { await delCurrent(); freeGps(); return; }   // nothing recorded, long ago
    const over = !!cur.end || Date.now() - lastT > RESUME_MS;
    // The app's GPS is still recording this ride by itself (the app or the page was closed mid-ride and came back):
    // carry on at once, no question, as the ride never stopped (alex 2026-12-07, "never lose a recorded ride").
    if (!over && window.tfGps && tfGps.recording && await tfGps.recording()) {
      const go = () => {
        if (!rec && document.visibilityState !== "visible") return;
        document.removeEventListener("visibilitychange", go);   // once: a ride started some other way meanwhile ends it too
        if (!rec) start({ carried: true });
      };
      document.addEventListener("visibilitychange", go);
      go();
      return;
    }
    const st = STATS.statsOf(cur.points, cur.start, cur.end || lastT, cur.breaks, cur.sport);
    const at = new Date(cur.start).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    const day = new Date(cur.start).toDateString() === new Date().toDateString() ? "" : new Date(cur.start).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + " ";
    $("navResumeText").innerHTML = over ? `<b>Your ride from ${esc(day + at)} isn't saved yet</b> (${(st.dist / 1000).toFixed(2)} km).`
      : `<b>You were recording a ride</b> (started ${esc(day + at)}, ${(st.dist / 1000).toFixed(2)} km so far) when the page closed.`;
    $("navResumeGo").hidden = over;
    resumeBox.hidden = false;
    $("navResumeSave").onclick = async () => { if (!cur.end) cur.end = lastT; if (await saveOrSay(cur)) { resumeBox.hidden = true; freeGps(); } };
    $("navResumeDrop").onclick = async () => { if (!confirm("Drop this ride? It won't be saved.")) return; const kept = await dropCurrent(cur); if (!kept && cur.points.length > 1) { alert(NO_DROP); return; } resumeBox.hidden = true; freeGps(); if (kept) droppedNote(kept); };
    $("navResumeGo").onclick = () => start();
  }
  offerResume();
  dropOld();
  // My rides closed over the map (page-over.js): a ride saved, dropped or to carry on there.
  window.addEventListener("tf:over-closed", () => { if (!rec) { resumeBox.hidden = true; offerResume(); } });

  const rideBtn = $("navRideBtn");
  if (rideBtn) rideBtn.addEventListener("click", start);
  window.tfRide = { start, follow, riding: () => !!rec, sport: () => (rec && rec.sport) || "" };   // sport: the ride's own, which may not be the one on screen
})();
