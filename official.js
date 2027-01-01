// Official trails from government open data (data/official/, built weekly by scripts/build-official.mjs):
// Ontario Trail Network, Sépaq, Recreation Sites and Trails BC, Alberta designated trails, Parks Canada, City of Ottawa,
// Resort Municipality of Whistler, Columbia Shuswap Regional District.
// An OpenStreetMap trail counts as one of their trails when most of it runs along that trail's line.
// window.tfOfficial = { load(bounds) -> Promise (loads the squares in view), match(geom, name) -> { s, src, why } | null,
//   onChange(fn) (called with touches(geom) when new squares arrive: true for trails the new squares could change) }. s: 1 official + bikes allowed, 2 official, 3 official but not for bikes.

// Shared with ratings.js: an answer per trail shape and name, kept until a square it reaches arrives. key: the points' sum.
window.tfMemo = window.tfMemo || {
  remember(memo, geom, name, fn) {
    let x = 0, s = 90, n = -90, w = 180, e = -180;
    for (const q of geom) {
      const a = Array.isArray(q) ? q[0] : q.lat, o = Array.isArray(q) ? q[1] : q.lng;
      x = (x * 31 + a * 1e5 + o * 3e5) % 1e15;
      if (a < s) s = a; if (a > n) n = a; if (o < w) w = o; if (o > e) e = o;
    }
    const k = geom.length + "|" + x + "|" + (name || ""), hit = memo.get(k);
    if (hit) return hit.r;
    if (memo.size > 50000) memo.clear();
    const r = fn(geom, name);
    memo.set(k, { r, s, n, w, e });
    return r;
  },
  // A new half-degree square ("lat_lon", its south-west corner): forget the answers for trails whose box reaches it.
  forget(memo, key) {
    const [a, o] = key.split("_").map(Number);
    memo.forEach((m, k) => { if (m.s < a + 0.5 && m.n >= a && m.w < o + 0.5 && m.e >= o) memo.delete(k); });
  },
};
(function () {
  const { remember, forget } = window.tfMemo;
  const DIR = "data/official/";
  const CELL = 0.005;                 // index cells, degrees (~550 m north-south)
  const NEAR_M = 60, SHARE = 0.6;     // like the Recreation Sites and Trails BC match in scripts/build-mtb.mjs
  const NO_BIKE_M = 30, NO_BIKE_SHARE = 0.8;   // stricter before warning that bikes aren't listed
  let index = null;                   // Promise of index.json (or null)
  const squares = new Map();          // "lat_lon" -> Promise, then { lines, cells }
  const listeners = [];

  // A download that failed counts as empty for 10 s, or each pan and each card would wait on it again with a weak signal;
  // then, or when Mountain biking is picked, it's asked for again.
  const RETRY_MS = 10000, failed = new Set();   // squares, and "index"
  const fail = (k, drop) => { failed.add(k); setTimeout(() => { if (failed.delete(k)) drop(); }, RETRY_MS); };
  const getIndex = () => index || (index = fetch(DIR + "index.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject(new Error(r.status)))).catch(() => { fail("index", () => { index = null; }); return null; }));
  const sq = (v) => Math.floor(v * 2) / 2;   // half-degree squares, named by their south-west corner
  const keyOf = (lat, lon) => `${sq(lat)}_${sq(lon)}`;

  function prepare(f) {
    const cells = new Map(), lines = f.lines.map(([s, src, name, note, d]) => {
      const g = new Array(d.length);   // points come as 1e-5 degree differences (see scripts/build-official.mjs)
      for (let k = 0, a = 0, o = 0; k < d.length; k += 2) { a += d[k]; o += d[k + 1]; g[k] = a / 1e5; g[k + 1] = o / 1e5; }
      return { s, src, name, note, g };
    });
    lines.forEach((l) => {
      for (let k = 0; k + 3 < l.g.length; k += 2) {
        const la1 = Math.min(l.g[k], l.g[k + 2]), la2 = Math.max(l.g[k], l.g[k + 2]), lo1 = Math.min(l.g[k + 1], l.g[k + 3]), lo2 = Math.max(l.g[k + 1], l.g[k + 3]);
        for (let a = Math.floor((la1 - 0.001) / CELL); a <= Math.floor((la2 + 0.001) / CELL); a++)
          for (let b = Math.floor((lo1 - 0.0015) / CELL); b <= Math.floor((lo2 + 0.0015) / CELL); b++) {
            const c = a + "," + b; if (!cells.has(c)) cells.set(c, []); cells.get(c).push([l, k]);
          }
      }
    });
    return { lines, cells };
  }

  function load(bounds, all) {   // all: a square asked for before and still on its way is waited for too (Mountain biking picked)
    if (all && failed.delete("index")) index = null;
    return getIndex().then((ix) => {
      if (!ix && all === true && failed.has("index")) return load(bounds, 2);   // it was on its way, and failed
      if (!ix || ix.v !== 2 || !bounds) return;
      const s = bounds.getSouth(), n = bounds.getNorth(), w = bounds.getWest(), e = bounds.getEast();
      if ((n - s) * (e - w) > 4) return;   // zoomed far out (more than about 2 x 2 degrees): only load closer in
      const want = [], coming = [];
      for (let la = sq(s); la <= n; la += 0.5) for (let lo = sq(w); lo <= e; lo += 0.5) {
        const k = la + "_" + lo;
        if (!ix.squares[k]) continue;
        if (all && failed.delete(k)) squares.delete(k);
        if (squares.has(k)) { const q = squares.get(k); if (all && q && q.then) coming.push(q); continue; }
        const p = fetch(DIR + k + ".json").then((r) => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject(new Error(r.status)))).catch(() => "failed")
          .then((f) => { if (f === "failed") { fail(k, () => squares.delete(k)); f = null; } else p.in = true;
            squares.set(k, f && f.v === 2 ? prepare(f) : { lines: [], cells: new Map() }); forget(memo, k); });
        p.key = k; squares.set(k, p); want.push(p);
      }
      // One on its way that failed after all: asked for once more (all: 2).
      const wait = () => Promise.all(coming).then(() => (all === true && coming.some((p) => !p.in) ? load(bounds, 2) : undefined));
      if (!want.length) return wait();
      // touches(geom): could the new squares change this trail's match? (its box overlaps one of them)
      const fresh = want.map((p) => p.key.split("_").map(Number));
      const touches = (geom) => {
        let s = 90, n = -90, w = 180, e = -180;
        for (const q of geom) { const [a, o] = pt(q); if (a < s) s = a; if (a > n) n = a; if (o < w) w = o; if (o > e) e = o; }
        return fresh.some(([a, o]) => s < a + 0.5 && n >= a && w < o + 0.5 && e >= o);
      };
      return Promise.all(want).then(() => want.some((p) => p.in) && listeners.forEach((fn) => { try { fn(touches); } catch (err) { console.warn(err); } })).then(wait);
    });
  }

  // Distance in metres from point p to segment a-b (flat approximation, fine at these distances).
  function segDist(p, a0, a1, b0, b1) {
    const k = Math.cos(p[0] * Math.PI / 180) * 111320, K = 110540;
    const ax = (a1 - p[1]) * k, ay = (a0 - p[0]) * K, bx = (b1 - p[1]) * k, by = (b0 - p[0]) * K;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    let u = L2 ? -(ax * dx + ay * dy) / L2 : 0; u = Math.max(0, Math.min(1, u));
    const x = ax + u * dx, y = ay + u * dy;
    return Math.sqrt(x * x + y * y);
  }
  // Points along the trail, about every 20 m.
  function samples(geom) {
    const out = [];
    for (let i = 0; i < geom.length; i++) {
      out.push(geom[i]);
      if (i + 1 < geom.length) {
        const a = geom[i], b = geom[i + 1], m = segDist(a, b[0], b[1], b[0], b[1]), n = Math.floor(m / 20);
        for (let j = 1; j < n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]);
      }
    }
    return out;
  }
  const pt = (p) => (Array.isArray(p) ? p : [p.lat, p.lng]);

  // Towns' own trail lists name each trail: a line with another trail's name is a different trail on the same spot.
  // Words are kept per name: the same few names are checked against every point of every trail (a freeze of a second
  // or more on a phone when a new part of the map loaded, alex 2026-10-23).
  const NAMED = /^(wh|csrd)$/, wordsOf = new Map(), words = (s) => {
    s = s || "";
    let w = wordsOf.get(s);
    if (!w) { if (wordsOf.size > 20000) wordsOf.clear(); wordsOf.set(s, (w = new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g) || []))); }
    return w;
  };
  const sameName = (a, b) => { const A = words(a), B = words(b); return !A.size || !B.size || [...A].some((w) => B.has(w)); };
  // Local lists (a town's or regional district's) beat the province's when both say bikes are allowed.
  const LOCAL = /^(wh|csrd|csrd2|ott)$/;

  // The same trail is matched again and again (each search, each square of results, each list it's in): the answer only
  // changes when new squares arrive, so it's kept until then (alex, 2026-10-25: "trail research used to be quicker";
  // matching was over a third of a Find new trails on a phone).
  const memo = new Map();
  function match(geom, name) {
    if (!geom || geom.length < 2 || !squares.size) return null;
    return remember(memo, geom, name, matchNow);
  }
  function matchNow(geom, name) {
    const pts = samples(geom.map(pt));
    const hits = new Map();   // line -> [points within NEAR_M, points within NO_BIKE_M]
    const best = new Map(), skip = new Map();
    for (const p of pts) {
      const sq = squares.get(keyOf(p[0], p[1]));
      if (!sq || !sq.cells) continue;
      const list = sq.cells.get(Math.floor(p[0] / CELL) + "," + Math.floor(p[1] / CELL));
      if (!list) continue;
      best.clear();
      // A segment whose box is more than NEAR_M away north-south or east-west can't be near: skip the distance.
      const la = p[0], lo = p[1], dLa = NEAR_M / 110540, dLo = NEAR_M / (Math.cos(la * Math.PI / 180) * 111320);
      for (const [l, k] of list) {
        const g = l.g, a0 = g[k], a1 = g[k + 1], b0 = g[k + 2], b1 = g[k + 3];
        if ((a0 < b0 ? b0 : a0) < la - dLa || (a0 < b0 ? a0 : b0) > la + dLa || (a1 < b1 ? b1 : a1) < lo - dLo || (a1 < b1 ? a1 : b1) > lo + dLo) continue;
        const d = segDist(p, a0, a1, b0, b1);
        if (d > NEAR_M) continue;
        if (name && NAMED.test(l.src)) { let no = skip.get(l); if (no == null) skip.set(l, (no = !sameName(name, l.name))); if (no) continue; }
        if (!best.has(l) || d < best.get(l)) best.set(l, d);
      }
      best.forEach((d, l) => { const h = hits.get(l) || [0, 0]; h[0]++; if (d <= NO_BIKE_M) h[1]++; hits.set(l, h); });
    }
    // Lines of the same trail (name and source) count together: long trails come in many pieces.
    const byTrail = new Map();
    hits.forEach((h, l) => {
      const k = l.src + "|" + l.name + "|" + l.s, t = byTrail.get(k) || { l, near: 0, close: 0 };
      t.near = Math.max(t.near, h[0]); t.close = Math.max(t.close, h[1]);
      byTrail.set(k, t);
    });
    let pick = null;
    byTrail.forEach((t) => {
      const ok = t.l.s === 3 ? t.close >= NO_BIKE_SHARE * pts.length : t.near >= SHARE * pts.length;
      // Bikes allowed beats official beats not for bikes, when two sources overlap; then a local list, then the closer match.
      const rank = (s, src) => [9, 0, 2, 4][s] + (LOCAL.test(src) ? 0 : 1);
      if (ok && (!pick || rank(t.l.s, t.l.src) < rank(pick.s, pick.l.src) || rank(t.l.s, t.l.src) === rank(pick.s, pick.l.src) && t.near > pick.near)) pick = { s: t.l.s, l: t.l, near: t.near };
    });
    return pick ? { s: pick.s, src: pick.l.src, why: why(pick.l) } : null;
  }

  function why(l) {
    const src = NAMES[l.src] || l.src, name = l.name ? `“${l.name}”` : "";
    // Recreation Sites and Trails BC names the whole trail or trail system; the others name the trail.
    const as = !name ? "" : l.src === "bc" ? ` as part of ${name}` : ` as ${name}`;
    if (l.s === 1) return `listed by ${src}${as}${!l.note || l.src === "bc" ? "" : l.src === "qc" ? ` in the ${l.note}` : /^csrd/.test(l.src) ? ` in the ${l.note} trails` : `, run by ${l.note}`}, with bikes allowed`;
    if (l.s === 2) return `official trail${!name ? "" : l.src === "bc" ? " in " + name : " " + name}, listed by ${src}${l.src === "on" && l.note ? ` for ${l.note} (bikes aren't on its list)` : l.src === "ab" ? "" : "; it doesn't say whether bikes are allowed"}`;
    return `${src} lists this trail${name ? " (" + name + ")" : ""} for ${l.note || "other uses"}, not for bikes.`;
  }
  const NAMES = { on: "Ontario Trails", qc: "Sépaq", bc: "Recreation Sites and Trails BC", ab: "Alberta designated trails", pc: "Parks Canada", ott: "the City of Ottawa", wh: "the Resort Municipality of Whistler", csrd: "the Columbia Shuswap Regional District", csrd2: "the Columbia Shuswap Regional District" };

  window.tfOfficial = { load, match, onChange: (fn) => listeners.push(fn) };
})();
