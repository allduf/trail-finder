// Ride numbers shared by Ride mode (navigate.js) and My rides (ride.html), so a ride gives the same numbers in both.
// A point is [lat, lon, altitude or null, time ms, accuracy m, filled?]. filled = 1: the point was not from the GPS but
// drawn along the trails between two fixes, after the phone stopped the GPS (screen locked, page closed).
// breaks: indexes of points that start a new piece after Pause, so the jump across a pause doesn't count.
(() => {
  "use strict";
  const CLIMB_STEP_M = 4;      // count climbing only in steps of 4 m (GPS height is noisy)
  const MOVING_MS = 0.6;       // slower than ~2 km/h counts as stopped
  const MAX_SPEED_MS = 33;     // 120 km/h: faster than this is a GPS glitch
  const MOTO_MS = 60;          // Adventure moto: 216 km/h, so a highway at 125 isn't a glitch (ADV bug hunt V17, 2026-12-25)
  const maxMs = (sport) => (sport === "moto" ? MOTO_MS : MAX_SPEED_MS);
  const WEAK_ACC_M = 75;       // a weak fix (30 to 75 m) still counts, at most one each WEAK_EVERY_S, so a stretch of
  const WEAK_EVERY_S = 20;     // weak GPS (no cell signal, cloud, steep ground) is drawn instead of a straight line (alex 2026-12-04)
  const GAP_S = 45;            // no fix for this long: the GPS was stopped (locked phone, page closed)

  function metres(a, b) {
    const R = 6371008.8, rad = Math.PI / 180;
    const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  // Climb and descent from heights, in 4 m steps so GPS noise doesn't add up.
  // cuts: a Set of indexes in alts that start a new piece after Pause. The height gained or lost while paused (a lift,
  // a shuttle, a drive) is not climbing: 2 km flat at 600 m, Pause, on again at 1,100 m gave 500 m of climb (MTB bug
  // hunt pass 5, 2026-12-18, D6).
  function upDown(alts, cuts) {
    let up = 0, down = 0, ref = null;
    alts.forEach((a, i) => {
      if (cuts && cuts.has(i)) ref = null;
      if (a == null) return;
      if (ref == null) ref = a;
      else if (a - ref >= CLIMB_STEP_M) { up += a - ref; ref = a; }
      else if (ref - a >= CLIMB_STEP_M) { down += ref - a; ref = a; }
    });
    return { up, down };
  }
  const climbOf = (alts) => upDown(alts).up;

  function statsOf(pts, start, end, breaks, sport) {
    const brk = new Set(breaks || []);
    let dist = 0, moving = 0, max = 0;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      if (brk.has(i)) { cum.push(dist); continue; }        // after Pause: no distance or time across it
      const d = metres(pts[i - 1], pts[i]), dt = (pts[i][3] - pts[i - 1][3]) / 1000;
      dist += d; cum.push(dist);
      // A long gap with no GPS (a locked phone) counts as riding when you got somewhere at riding pace.
      if (dt > 0 && d / dt >= MOVING_MS) moving += dt;
    }
    // Max speed over stretches of 5 to 30 s of real GPS fixes, so one jumpy fix or a filled gap can't set it.
    for (let i = 1, j = 0; i < pts.length; i++) {
      while (j < i - 1 && pts[i][3] - pts[j + 1][3] >= 5000) j++;
      const dt = (pts[i][3] - pts[j][3]) / 1000;
      if (dt < 5 || dt > 30 || pts[i][5] || pts[j][5] || pts[i][4] > 30 || pts[j][4] > 30) continue;   // not over a weak fix
      let cross = false;
      for (let k = j + 1; k <= i; k++) if (brk.has(k)) { cross = true; break; }
      if (!cross) max = Math.max(max, (cum[i] - cum[j]) / dt);
    }
    const real = [], cuts = new Set();
    let cut = false, withAlt = 0;
    pts.forEach((p, i) => {
      if (brk.has(i)) cut = true;                           // a filled point right after Pause: the cut waits for a real one
      if (p[5]) return;
      if (cut && real.length) cuts.add(real.length);
      cut = false; real.push(p[2]);
      if (p[2] != null) withAlt++;
    });
    const ud = real.length > 1 && withAlt >= real.length / 2 ? upDown(real, cuts) : null;
    return { dist, moving, elapsed: Math.max(0, (end - start) / 1000), max: Math.min(max, maxMs(sport)), climb: ud ? ud.up : null, descent: ud ? ud.down : null };
  }

  // A fix less accurate than 30 m is kept only when the last point is WEAK_EVERY_S old: a rough line where the GPS is
  // weak (offline phones have no help from the cell network), without a weak fix's jitter when good ones keep coming.
  const weakOk = (acc, t, last) => acc <= WEAK_ACC_M && !!last && (t - last[3]) / 1000 >= WEAK_EVERY_S;

  // Gaps: stretches with no GPS fix for GAP_S or more (not Pause). filled: drawn along trails.
  function gapsOf(pts, breaks) {
    const brk = new Set(breaks || []), out = [];
    for (let i = 1; i < pts.length; i++) {
      if (brk.has(i)) continue;
      if (pts[i][5] && !pts[i - 1][5]) {                    // the start of a filled stretch
        let j = i; while (j < pts.length && pts[j][5]) j++;
        out.push({ from: i - 1, to: Math.min(j, pts.length - 1), s: (pts[Math.min(j, pts.length - 1)][3] - pts[i - 1][3]) / 1000, filled: true });
        i = j; continue;
      }
      const dt = (pts[i][3] - pts[i - 1][3]) / 1000;
      if (!pts[i][5] && !pts[i - 1][5] && dt >= GAP_S && metres(pts[i - 1], pts[i]) > 30) out.push({ from: i - 1, to: i, s: dt, filled: false });
    }
    return out;
  }

  // Heights along the ride for a profile: [{ m: metres from the start, a: height }], real GPS heights only.
  function profileOf(pts, breaks) {
    const brk = new Set(breaks || []), out = [];
    let run = 0;
    pts.forEach((p, i) => {
      if (i && !brk.has(i)) run += metres(pts[i - 1], p);
      if (p[2] != null && !p[5]) out.push({ m: run, a: p[2] });
    });
    return out;
  }

  // Ride time for a planned route (like onX's time estimates): an average trail rider covers about 14 km an hour on
  // the flat and climbs about 600 m an hour; the rider's own saved rides (moving time vs this guess) tune it to them.
  const FLAT_KMH = 14, CLIMB_MH = 600;
  const guess = (m, up) => m / 1000 / FLAT_KMH + (up || 0) / CLIMB_MH;   // hours
  let pace = { factor: 1, rides: 0 }, paceP = null;
  function loadPace() {
    if (paceP) return paceP;
    paceP = new Promise((resolve) => {
      let r;
      try { r = indexedDB.open("trail-finder-rides", 1); } catch { resolve(pace); return; }
      r.onupgradeneeded = () => {   // same stores as ride.html and rides.js
        const db = r.result;
        db.createObjectStore("rides", { keyPath: "id" });
        db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId");
        db.createObjectStore("current", { keyPath: "id" });
      };
      r.onerror = () => resolve(pace);
      r.onsuccess = () => {
        const db = r.result;
        try {
          const q = db.transaction("rides").objectStore("rides").getAll();
          q.onsuccess = () => {
            db.close();
            const ratios = [];
            (q.result || []).forEach((ride) => {
              try {
                const st = ride.stats && ride.stats.moving ? ride.stats : statsOf(ride.points || [], ride.start, ride.end, ride.breaks, ride.sport);
                if (st.dist >= 3000 && st.moving >= 900) ratios.push(st.moving / 3600 / guess(st.dist, st.climb));
              } catch {}
            });
            if (ratios.length) {
              ratios.sort((a, b) => a - b);
              pace = { factor: Math.max(0.5, Math.min(2.5, ratios[Math.floor(ratios.length / 2)])), rides: ratios.length };
            }
            resolve(pace);
          };
          q.onerror = () => { db.close(); resolve(pace); };
        } catch { db.close(); resolve(pace); }
      };
    });
    return paceP;
  }
  // { h: hours, rides: how many of your rides it learned from (0 = the average rider) }
  const timeFor = (m, up) => ({ h: guess(m, up) * pace.factor, rides: pace.rides });
  const fmtHours = (h) => {
    const mins = Math.max(5, Math.round(h * 12) * 5);
    return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h${mins % 60 ? ` ${String(mins % 60).padStart(2, "0")}` : ""}`;
  };

  // Phone battery used while recording, from the samples the app's GPS takes once a minute (native-gps.js battery()):
  // [[time ms, level 0-100, charging 0/1], ...]. Only stretches off the charger count, and only samples close together
  // (15 min), so a phone plugged in or asleep for a while doesn't skew it. { ph: % per hour, h: hours measured }, or null
  // when under 30 min could be measured. An estimate: phones report the level in 1% (some in 5%) steps.
  function batteryUse(log, start, end) {
    const pts = (log || []).filter((s) => Array.isArray(s) && s[0] >= start - 120000 && s[0] <= end + 120000 && s[1] >= 0 && s[1] <= 100)
      .sort((a, b) => a[0] - b[0]);
    let drop = 0, ms = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dt = b[0] - a[0];
      if (a[2] || b[2] || dt <= 0 || dt > 15 * 60000 || b[1] > a[1]) continue;   // going up: on a charger the phone didn't flag
      drop += a[1] - b[1];
      ms += dt;
    }
    const h = ms / 3600000;
    if (h < 0.5) return null;
    return { ph: Math.max(0, Math.round(drop / h * 10) / 10), h: Math.round(h * 10) / 10 };
  }

  window.tfRideStats = { weakOk, batteryUse, metres, climbOf, upDown, statsOf, gapsOf, profileOf, MOVING_MS, GAP_S, MAX_SPEED_MS, maxMs, loadPace, timeFor, fmtHours };
})();
