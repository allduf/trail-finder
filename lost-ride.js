// Looks for a ride dropped by mistake before unsaved rides were kept (alex's ski day 2026-12-27: a double tap on Stop hit
// Don't save). The iPhone app copies the page's ride storage at the first launch of the build that has LostRide.swift; a
// deleted ride's bytes are often still in it. My rides (ride.html) loads this once, and what it finds shows under "Not saved".
//   tfLostRide.read()              // the copy, one Uint8Array per file ([] when the app has none)
//   tfLostRide.find(files, saved)  // rides in it that aren't saved: [{ start, points }], newest first; saved = rides kept
(() => {
  // A point is stored by WebKit as an array of 5: tag 1, length, then each index and its value (10: a double, 5: a whole
  // number, 4: null, 6: 0, 7: 1). A ride's start comes after the word "start" (its length, then the letters).
  const HEAD = [1, 5, 0, 0, 0, 0, 0, 0, 0], START = [5, 0, 0, 128, 115, 116, 97, 114, 116, 10];
  const at = (b, i, what) => { for (let k = 0; k < what.length; k++) if (b[i + k] !== what[k]) return false; return true; };
  function pointAt(b, v, i) {
    const p = [];
    let o = i + 5;
    for (let k = 0; k < 5; k++) {
      if (o + 13 > b.length || v.getUint32(o, true) !== k) return null;
      const tag = b[o + 4]; o += 5;
      if (tag === 10) { p.push(v.getFloat64(o, true)); o += 8; }
      else if (tag === 5) { p.push(v.getInt32(o, true)); o += 4; }
      else if (tag === 4) p.push(null);
      else if (tag === 6 || tag === 7) p.push(tag - 6);
      else return null;
    }
    const [lat, lon, alt, t, acc] = p;
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (alt === null || (alt > -500 && alt < 9000)) && t > 1.7e12 && t < 4e12 && acc >= 0 && acc <= 1000 ? p : null;
  }
  function find(files, saved) {
    const points = new Map(), starts = new Set(), known = new Set();
    for (const r of saved || []) { known.add(r.start); for (const p of r.points || []) known.add(p[3]); }
    for (const b of files) {
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      for (let i = b.indexOf(5); i >= 0 && i + 18 <= b.length; i = b.indexOf(5, i + 1)) {   // both patterns have a 5 near their front
        if (i && b[i - 1] === 1 && at(b, i - 1, HEAD)) { const p = pointAt(b, v, i - 1); if (p && !known.has(p[3])) points.set(p[3], p); }
        else if (b[i + 3] === 128 && at(b, i, START)) { const t = v.getFloat64(i + 10, true); if (t > 1.7e12 && t < 4e12) starts.add(t); }
      }
    }
    // Each point belongs to the last unsaved ride started before it. A start is often gone (the first bytes of freed space
    // are the ones written over): then the ride starts at its first point found, and a gap over 3 hours starts another.
    const order = [...starts].filter((t) => !known.has(t)).sort((a, b) => a - b), rides = new Map();
    let loose = null, last = 0;
    for (const p of [...points.values()].sort((a, b) => a[3] - b[3])) {
      let s = null;
      for (const t of order) { if (t <= p[3]) s = t; else break; }
      if (s === null || p[3] - s > 24 * 3600000) { if (loose === null || p[3] - last > 3 * 3600000) loose = p[3]; s = loose; last = p[3]; }
      if (!rides.has(s)) rides.set(s, []);
      rides.get(s).push(p);
    }
    return [...rides].filter(([, l]) => l.length >= 10).map(([start, l]) => ({ start, points: l })).sort((a, b) => b.start - a.start);
  }
  async function read() {
    const C = window.Capacitor, ask = (o) => C.nativePromise("TrailGps", "rideCopy", o), out = [];
    const { files } = await ask({});
    for (const f of files || []) {
      if (f.size > 64e6) continue;
      const b = new Uint8Array(f.size);
      let n = 0;
      while (n < f.size) {
        const s = atob((await ask({ file: f.name, from: n })).data);
        if (!s.length) break;
        for (let i = 0; i < s.length && n + i < b.length; i++) b[n + i] = s.charCodeAt(i);
        n += s.length;
      }
      out.push(b);
    }
    return out;
  }
  window.tfLostRide = { find, read };
})();
