// Difficulty for trails with no MTB rating on OpenStreetMap (built by scripts/build-ratings.mjs, see there for sources):
//   off   official open data that rates trails (Sépaq, City of Ottawa, Whistler, Columbia Shuswap, Utah, Pennsylvania state parks, Squamish,
//         Kamloops and more: SRC below), matched by shape
//   same  another piece of the same named trail is rated on OpenStreetMap (data/ratings/osm.json)
//   hand  a rider who knows the trail rated it here (HAND below), for trails with no rating on OpenStreetMap
//   riders  riders' own grades given in the app (grades.js), before same and est
//   est   an estimate from the slope and a few map tags (data/ratings/osm.json for the region's all-trails lists, or
//         worked out here from the AWS terrain tiles when a trail's details open). Never shown as a real rating.
// window.tfRatings = { rate(id, geom, tags) -> { d, src, why } | null (sync, from what's loaded), hand(geom, tags) -> { mtb, off } | null, estimate(id, geom, tags) -> Promise,
//   load(bounds) (official squares in view), onChange(fn) } (fn gets touches(geom, id) when only some trails can change). d: green, blue, black, dbl, pro (pro line: bike park HAND entries only, incl. the Kamloops Bike Ranch).
(function () {
  const DIR = "data/ratings/";
  const LEVEL = { green: "green", blue: "blue", black: "black", dbl: "double black", pro: "pro line" };
  const listeners = [], fire = (touches) => listeners.forEach((fn) => { try { fn(touches); } catch (e) { console.warn(e); } });
  const est = new Map();   // way id -> estimate worked out here

  // ---------- data/ratings/osm.json ----------
  let osm = null;
  const osmReady = fetch(DIR + "osm.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((j) => { if (j && j.v === 1) { osm = j.ways; fire(); } });

  // ---------- official lines (like official.js) ----------
  const CELL = 0.005, NEAR_M = 40, SHARE = 0.6;
  let index = null;
  const squares = new Map(), onWay = new Map();   // onWay: square -> its download, until it's in
  // A download that failed counts as empty for 10 s, or each pan and each card would wait on it again with a weak signal;
  // then, or when Mountain biking is picked, it's asked for again.
  const RETRY_MS = 10000, failed = new Set();   // squares, and "index"
  const fail = (k, drop) => { failed.add(k); setTimeout(() => { if (failed.delete(k)) drop(); }, RETRY_MS); };
  const getIndex = () => index || (index = fetch(DIR + "index.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject(new Error(r.status)))).catch(() => { fail("index", () => { index = null; }); return null; }));
  const sq = (v) => Math.floor(v * 2) / 2;
  function prepare(f) {
    const cells = new Map();
    f.lines.forEach(([d, src, name, note, flat]) => {
      const g = new Array(flat.length);
      for (let k = 0, a = 0, o = 0; k < flat.length; k += 2) { a += flat[k]; o += flat[k + 1]; g[k] = a / 1e5; g[k + 1] = o / 1e5; }
      const l = { d, src, name, note, g };
      for (let k = 0; k + 3 < g.length; k += 2) {
        for (let a = Math.floor((Math.min(g[k], g[k + 2]) - 0.001) / CELL); a <= Math.floor((Math.max(g[k], g[k + 2]) + 0.001) / CELL); a++)
          for (let b = Math.floor((Math.min(g[k + 1], g[k + 3]) - 0.0015) / CELL); b <= Math.floor((Math.max(g[k + 1], g[k + 3]) + 0.0015) / CELL); b++) {
            const c = a + "," + b; if (!cells.has(c)) cells.set(c, []); cells.get(c).push([l, k]);
          }
      }
    });
    return cells;
  }
  function load(bounds, all) {   // all: as in official.js
    if (all && failed.delete("index")) index = null;
    return getIndex().then((ix) => {
      if (!ix && all === true && failed.has("index")) return load(bounds, 2);   // it was on its way, and failed
      if (!ix || ix.v !== 1 || !bounds) return;
      const s = bounds.getSouth(), n = bounds.getNorth(), w = bounds.getWest(), e = bounds.getEast();
      if ((n - s) * (e - w) > 4) return;
      const want = [], coming = [];
      for (let la = sq(s); la <= n; la += 0.5) for (let lo = sq(w); lo <= e; lo += 0.5) {
        const k = la + "_" + lo;
        if (!ix.squares[k]) continue;
        if (all && failed.delete(k)) squares.delete(k);
        if (squares.has(k)) { if (all && onWay.has(k)) coming.push(onWay.get(k)); continue; }
        const p = fetch(DIR + k + ".json").then((r) => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject(new Error(r.status)))).catch(() => "failed")
          .then((f) => { onWay.delete(k); if (f === "failed") { fail(k, () => squares.delete(k)); f = null; } else p.in = true;
            squares.set(k, f && f.v === 1 ? prepare(f) : new Map()); if (memo) memo.forget(offMemo, k); });
        p.key = k; squares.set(k, null); onWay.set(k, p); want.push(p);
      }
      // One on its way that failed after all: asked for once more (all: 2).
      const wait = () => Promise.all(coming).then(() => (all === true && coming.some((p) => !p.in) ? load(bounds, 2) : undefined));
      if (!want.length) return wait();
      // Only trails whose box overlaps a new square can change: rating every loaded trail again froze the map for a
      // moment on each pan into a new square (alex, 2026-10-23).
      const fresh = want.map((p) => p.key.split("_").map(Number));
      const touches = (geom) => {
        let s = 90, n = -90, w = 180, e = -180;
        for (const q of geom || []) { const [a, o] = pt(q); if (a < s) s = a; if (a > n) n = a; if (o < w) w = o; if (o > e) e = o; }
        return fresh.some(([a, o]) => s < a + 0.5 && n >= a && w < o + 0.5 && e >= o);
      };
      return Promise.all(want).then(() => want.some((p) => p.in) && fire(touches)).then(wait);
    });
  }
  function segDist(p, a0, a1, b0, b1) {
    const k = Math.cos(p[0] * Math.PI / 180) * 111320, K = 110540;
    const ax = (a1 - p[1]) * k, ay = (a0 - p[0]) * K, bx = (b1 - p[1]) * k, by = (b0 - p[0]) * K;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    let u = L2 ? -(ax * dx + ay * dy) / L2 : 0; u = Math.max(0, Math.min(1, u));
    return Math.hypot(ax + u * dx, ay + u * dy);
  }
  const pt = (p) => (Array.isArray(p) ? p : [p.lat, p.lng]);
  const metres = (a, b) => segDist(a, b[0], b[1], b[0], b[1]);
  function along(geom, step) {   // points every `step` metres
    const g = geom.map(pt), out = [g[0]];
    let carry = 0;
    for (let i = 1; i < g.length; i++) {
      const a = g[i - 1], b = g[i], L = metres(a, b);
      let t = step - carry;
      for (; t <= L; t += step) out.push([a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L]);
      carry = L - (t - step);
    }
    return out;
  }
  const SRC = { qc: "Sépaq", ott: "the City of Ottawa", ut: "Utah's trail data (UGRC)", pa: "Pennsylvania state parks", wh: "the Resort Municipality of Whistler", csrd: "the Columbia Shuswap Regional District",
    fta: "the Fernie Trails Alliance", rdos: "the Regional District of Okanagan-Similkameen", ccf: "the Cranbrook Community Forest Society trail map",
    tv: "the Greater Vernon trail map (City of Vernon, Tourism Vernon)", knps: "the Kimberley Nature Park Society trail guide",
    dos: "the District of Squamish", kam: "the City of Kamloops" };
  // Towns' own trail lists name each trail: a line with another trail's name is a different trail on the same spot.
  // Words are kept per name: the same few names are checked against every point of every trail (a freeze of a second
  // or more on a phone when a new part of the map loaded, alex 2026-10-23).
  const NAMED = /^(wh|csrd|tv|dos|kam)$/, wordsOf = new Map(), words = (s) => {
    s = s || "";
    let w = wordsOf.get(s);
    if (!w) { if (wordsOf.size > 20000) wordsOf.clear(); wordsOf.set(s, (w = new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g) || []))); }
    return w;
  };
  const sameName = (a, b) => { const A = words(a), B = words(b); return !A.size || !B.size || [...A].some((w) => B.has(w)); };
  // The City of Kamloops names nearly every line "... Trail": a shared "trail" or "loop" doesn't make two names the same trail.
  const GENERIC = new Set(["trail", "trails", "loop", "connector", "access", "upper", "lower", "middle", "north", "south", "east", "west", "the", "and", "path"]);
  const sameNameStrict = (a, b) => { const A = [...words(a)].filter((w) => !GENERIC.has(w)), B = words(b); return !A.length ? sameName(a, b) : !B.size || A.some((w) => B.has(w)); };
  // Kept until new squares arrive, like official.js's match: the same trail is rated again on every search (alex,
  // 2026-10-25: "trail research used to be quicker"; this was the biggest part of a Find new trails on a phone).
  const offMemo = new Map(), memo = window.tfMemo;   // official.js (loaded first)
  function official(geom, name) {
    if (!squares.size || !geom || geom.length < 2) return null;
    return memo ? memo.remember(offMemo, geom, name, officialNow) : officialNow(geom, name);
  }
  function officialNow(geom, name) {
    const pts = along(geom, 20), hits = new Map();
    for (const p of pts) {
      const cells = squares.get(`${sq(p[0])}_${sq(p[1])}`), list = cells && cells.get(Math.floor(p[0] / CELL) + "," + Math.floor(p[1] / CELL));
      if (!list) continue;
      const seen = new Set();
      // A segment whose box is more than NEAR_M away north-south or east-west can't be near: skip the distance (as in official.js).
      const la = p[0], lo = p[1], dLa = NEAR_M / 110540, dLo = NEAR_M / (Math.cos(la * Math.PI / 180) * 111320);
      for (const [l, k] of list) {
        if (seen.has(l)) continue;
        const g = l.g, a0 = g[k], a1 = g[k + 1], b0 = g[k + 2], b1 = g[k + 3];
        if ((a0 < b0 ? b0 : a0) < la - dLa || (a0 < b0 ? a0 : b0) > la + dLa || (a1 < b1 ? b1 : a1) < lo - dLo || (a1 < b1 ? a1 : b1) > lo + dLo) continue;
        if (segDist(p, a0, a1, b0, b1) <= NEAR_M && !(name && NAMED.test(l.src) && !(l.src === "kam" ? sameNameStrict : sameName)(name, l.name.split(", ")[0]))) seen.add(l);
      }
      seen.forEach((l) => { const key = l.src + "|" + l.name + "|" + l.d; hits.set(key, { l, n: ((hits.get(key) || {}).n || 0) + 1 }); });
    }
    let pick = null;
    hits.forEach((h) => { if (h.n >= SHARE * pts.length && (!pick || h.n > pick.n)) pick = h; });
    if (!pick) return null;
    const l = pick.l;
    return { d: l.d, src: "off", why: `Rated ${l.note ? `“${l.note}”` : LEVEL[l.d]} by ${SRC[l.src] || l.src}${l.name ? ` (${l.name})` : ""}`
      + (l.src === "pa" ? ". Their rating is for everyone on the trail, not only bikes."
        : l.src === "kam" ? ". It is the City's general park level for everyone on the trail, not a bike grade." : ".") };
  }

  // ---------- the slope estimate (same numbers as scripts/build-ratings.mjs: change both together) ----------
  const W = [0.3, 0.3, 0.2, 0.2], CUTS = [0.055, 0.175, 0.31], LEVELS = ["green", "blue", "black", "dbl"];
  function tagHint(t) {
    let a = 0;
    if (/demanding|alpine/.test(t.sac_scale || "")) a += 0.04;
    if (/^(bad|horrible|no)$/.test(t.trail_visibility || "")) a += 0.02;
    if (/very_bad|horrible|impassable/.test(t.smoothness || "")) a += 0.04;
    if (/^(gravel|fine_gravel|compacted|asphalt|paved|concrete)$/.test(t.surface || "")) a -= 0.04;
    if (parseFloat(t.width) >= 2) a -= 0.03;
    return a;
  }
  function slopeStats(z) {
    const g = [];
    for (let i = 0; i + 3 < z.length; i++) g.push(Math.abs(z[i + 3] - z[i]) / 30);
    g.sort((a, b) => a - b);
    const q = (p) => g[Math.min(g.length - 1, Math.floor(p * g.length))];
    let move = 0;
    for (let i = 1; i < z.length; i++) move += Math.abs(z[i] - z[i - 1]);
    const len = (z.length - 1) * 10;
    return { p50: q(0.5), p90: q(0.9), avg: Math.abs(z[z.length - 1] - z[0]) / len, relief: move / len };
  }
  const Z = 14, tiles = new Map();
  function tile(x, y) {
    const k = x + "/" + y;
    if (!tiles.has(k)) tiles.set(k, fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`)
      .then((r) => { if (!r.ok) throw new Error("elevation " + r.status); return r.blob(); })
      .then((b) => createImageBitmap(b))
      .then((img) => {
        const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
        const ctx = c.getContext("2d", { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data, e = new Float32Array(c.width * c.height);
        for (let i = 0; i < e.length; i++) e[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
        return { w: c.width, e };
      })
      .catch((err) => { tiles.delete(k); throw err; }));
    return tiles.get(k);
  }
  async function elevation(la, lo) {
    const n = 2 ** Z, fx = (lo + 180) / 360 * n, fy = (1 - Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)) / Math.PI) / 2 * n;
    const x = Math.floor(fx), y = Math.floor(fy), t = await tile(x, y), w = t.w;
    const px = (fx - x) * w - 0.5, py = (fy - y) * w - 0.5;
    const x0 = Math.max(0, Math.min(w - 2, Math.floor(px))), y0 = Math.max(0, Math.min(w - 2, Math.floor(py)));
    const u = Math.max(0, Math.min(1, px - x0)), v = Math.max(0, Math.min(1, py - y0)), E = (i, j) => t.e[j * w + i];
    return E(x0, y0) * (1 - u) * (1 - v) + E(x0 + 1, y0) * u * (1 - v) + E(x0, y0 + 1) * (1 - u) * v + E(x0 + 1, y0 + 1) * u * v;
  }
  const estWhy = (p90) => `Nobody has rated it, so this is a guess from the slope (steepest parts about ${p90}%). Slope can't see rocks,`
    + " roots or drops: the guess is right about half the time and within one level 96% of the time.";
  async function estimate(id, geom, tags) {
    if (id && est.has(id)) return est.get(id);
    const pts = along(geom, 10);
    if (pts.length < 7) return null;
    const z = await Promise.all(pts.map(([la, lo]) => elevation(la, lo)));
    const s = slopeStats(z), v = W[0] * s.p50 + W[1] * s.p90 + W[2] * s.avg + W[3] * s.relief + tagHint(tags || {});
    const r = { d: LEVELS[v < CUTS[0] ? 0 : v < CUTS[1] ? 1 : v < CUTS[2] ? 2 : 3], src: "est", why: estWhy(Math.round(s.p90 * 100)) };
    if (id) est.set(id, r);
    fire(id ? (g, i) => i === id : undefined);
    return r;
  }

  // ---------- rated by hand ----------
  // Trails a local rider rated (alex), matched by name within r metres of c. Remove one once OpenStreetMap has a rating.
  // Every trail listed is an MTB trail (the rider says so). d: their level (leave out to keep the estimate);
  // off: they say it's an official trail (shown as Official). unoff: why it's not official (shown dotted as Unofficial, even when
  // the map's tags say official). Unnamed trails are listed by OpenStreetMap way id (ids) instead of name;
  // named: the trail the rider says they're part of, so lists, search and details show and group them under that name.
  // Entries with src instead of who come from the weekly data audit's research (scripts/audit.mjs): src names the
  // resort, club or tourism page that gives the level or calls it a bike trail, url is that page. Never a trail map site whose terms forbid copying.
  const HAND = [
    // Lift-served bike parks: levels from the resort's own trail list or map (checked 2026-10-22), where OpenStreetMap has none
    // or a different one. Fernie's list marks black and double black the same, so its blacks may include double blacks.
    // Sun Peaks (OpenStreetMap rates every park trail; these four differ from the resort's list)
    { name: "DH", c: [50.895, -119.895], r: 2500, d: "dbl", src: "Sun Peaks Resort, bike trail status", url: "https://www.sunpeaksresort.com/bike-hike/bike/lift-trail-status" },
    { name: "High Octane", c: [50.895, -119.895], r: 2500, d: "black", src: "Sun Peaks Resort, bike trail status", url: "https://www.sunpeaksresort.com/bike-hike/bike/lift-trail-status" },
    { name: "Mach", c: [50.895, -119.895], r: 2500, d: "black", src: "Sun Peaks Resort, bike trail status", url: "https://www.sunpeaksresort.com/bike-hike/bike/lift-trail-status" },
    { name: "Sweet One", c: [50.895, -119.895], r: 2500, d: "black", src: "Sun Peaks Resort, bike trail status", url: "https://www.sunpeaksresort.com/bike-hike/bike/lift-trail-status" },
    // Panorama
    { name: "Let It Ride", c: [50.448, -116.235], r: 2500, d: "green", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Rocking Horse", c: [50.448, -116.235], r: 2500, d: "green", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Mercy Me", c: [50.448, -116.235], r: 2500, d: "blue", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Sanchez", c: [50.448, -116.235], r: 2500, d: "blue", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Bazooka Joe", c: [50.448, -116.235], r: 2500, d: "blue", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Stiffy", c: [50.448, -116.235], r: 2500, d: "blue", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Rusty Cage", c: [50.448, -116.235], r: 2500, d: "blue", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Hell's Bells", c: [50.448, -116.235], r: 2500, d: "black", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Look Out", c: [50.448, -116.235], r: 2500, d: "black", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Quadzilla", c: [50.448, -116.235], r: 2500, d: "black", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Bender", c: [50.448, -116.235], r: 2500, d: "black", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Get In Line", c: [50.448, -116.235], r: 2500, d: "black", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Moose Powder", c: [50.448, -116.235], r: 2500, d: "black", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Crazy Train", c: [50.448, -116.235], r: 2500, d: "dbl", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Insanity", c: [50.448, -116.235], r: 2500, d: "dbl", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    { name: "Punnisher", c: [50.448, -116.235], r: 2500, d: "dbl", src: "Panorama Mountain Resort, 2024 DH trail map", url: "https://www.panoramaresort.com/assets/Maps/2024-BikeMap.pdf" },
    // Revelstoke
    { name: "Big Easy", c: [50.958, -118.15], r: 3000, d: "blue", src: "Revelstoke Mountain Resort, trail report", url: "https://www.revelstokemountainresort.com/mountain/conditions/trail-report/" },
    { name: "Stoke Climb", c: [50.958, -118.15], r: 3000, d: "blue", src: "Revelstoke Mountain Resort, trail report", url: "https://www.revelstokemountainresort.com/mountain/conditions/trail-report/" },
    { name: "Pipe Wrench", c: [50.958, -118.15], r: 3000, d: "dbl", src: "Revelstoke Mountain Resort, trail report", url: "https://www.revelstokemountainresort.com/mountain/conditions/trail-report/" },
    // Vancouver Island local sources (2026-11-28): UROC (Cumberland) and North Cowichan / Cowichan Trail Stewardship Society maps
    // give levels for these trails, which OpenStreetMap leaves unrated or tags only as paths.
    { name: "Stub", c: [49.6168, -125.0752], r: 1500, d: "dbl", src: "United Riders of Cumberland, The EPIC 979 (2026)", url: "https://unitedridersofcumberland.com/the-epic-979/" },
    { name: "Pity the Fool", c: [49.6202, -125.0721], r: 1500, d: "dbl", src: "United Riders of Cumberland, The EPIC 979 (2026)", url: "https://unitedridersofcumberland.com/the-epic-979/" },
    { name: "Queso Grande", c: [49.6213, -125.0891], r: 1600, d: "dbl", src: "United Riders of Cumberland, The EPIC 979 (2026)", url: "https://unitedridersofcumberland.com/the-epic-979/" },
    { name: "Upper Queso Grande", c: [49.6213, -125.0891], r: 1600, d: "dbl", src: "United Riders of Cumberland, The EPIC 979 (2026)", url: "https://unitedridersofcumberland.com/the-epic-979/" },
    { name: "Middle Queso Grande", c: [49.6213, -125.0891], r: 1600, d: "dbl", src: "United Riders of Cumberland, The EPIC 979 (2026)", url: "https://unitedridersofcumberland.com/the-epic-979/" },
    { name: "Lower Queso Grande", c: [49.6213, -125.0891], r: 1600, d: "dbl", src: "United Riders of Cumberland, The EPIC 979 (2026)", url: "https://unitedridersofcumberland.com/the-epic-979/" },
    { name: "Chicken Run", c: [48.7813, -123.6238], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Chicken Run I", c: [48.7813, -123.6238], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Chicken Run II", c: [48.7813, -123.6238], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Danilyzer", c: [48.7827, -123.6278], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Upper Finality", c: [48.7814, -123.6157], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Middle Finality", c: [48.7814, -123.6157], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Lower Finality", c: [48.7814, -123.6157], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Loam Line", c: [48.7947, -123.6131], r: 1500, d: "dbl", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Lower Tea", c: [48.7864, -123.6204], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Resurrection", c: [48.791, -123.6287], r: 1500, d: "black", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Rocky Mountain Ridge", c: [48.7745, -123.6214], r: 1500, d: "black", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Showtime", c: [48.7819, -123.6222], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Showtime 2", c: [48.7819, -123.6222], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Twist & Shout", c: [48.7841, -123.6155], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "YBA Roadie", c: [48.7853, -123.6189], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "YBAR", c: [48.7853, -123.6189], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Tzouhalem Forest Reserve map (2023)", url: "https://northcowichan.ca/sites/default/files/2023-10/Tzouhalem_8p5x11_PrintableMap_Geo.pdf" },
    { name: "Story Trail", c: [48.8349, -123.6205], r: 1500, d: "blue", src: "North Cowichan and Cowichan Trail Stewardship Society, Maple Mountain Forest Reserve map (2024)", url: "https://northcowichan.ca/sites/default/files/2024-07/MapleMountain_PrintableMap_2024_Geo_0.pdf" },
    { name: "$1.87 DH", c: [48.8261, -123.755], r: 1500, d: "dbl", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Prevost Forest Reserve map (2024)", url: "https://northcowichan.ca/sites/default/files/2024-04/Prevost_PrintableMap.pdf" },
    { name: "Mr. T (lower)", c: [48.8332, -123.7429], r: 1500, d: "dbl", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Prevost Forest Reserve map (2024)", url: "https://northcowichan.ca/sites/default/files/2024-04/Prevost_PrintableMap.pdf" },
    { name: "Patchworx", c: [48.8326, -123.744], r: 1500, d: "dbl", src: "North Cowichan and Cowichan Trail Stewardship Society, Mount Prevost Forest Reserve map (2024)", url: "https://northcowichan.ca/sites/default/files/2024-04/Prevost_PrintableMap.pdf" },
    // Vancouver Island (alex chose 2026-11-28 to mark these unofficial): trails in areas the local club or town calls
    // unsanctioned. Listed by nh (nameHash of the lower-case name) and by way id, never by name. Names that are also
    // common words or other trails' names are listed by way id only, so the hidden-name check stays usable.
    // South Benson / Wolf Mountain, Nanaimo (south of Mount Benson Regional Park, off Nanaimo Lakes Road).
    { ids: [321394483, 321394485, 321394486, 321394722, 353731084, 368986565, 368986567, 368986569, 368986573, 368986575, 368986578, 506307865, 506307866, 506307868, 506586373, 527984687, 527984689, 527984690, 527984692, 527984694, 536244785, 536244786, 540768391, 540768392, 540768393, 540768395, 540768397, 546945391, 625578104, 985011203, 985011204, 985011205, 985011206, 985011207, 985011208, 985011209, 985011210, 985011211, 985011212, 985011213, 985011219, 1002390475, 1037867768, 1037867772, 1044497491, 1088051315, 1088051316, 1088051317, 1088051318, 1088051319, 1088051324, 1101628576, 1101628577, 1101628578, 1101628579, 1101628580, 1101628581, 1101628582, 1101628600, 1101628602, 1101628603, 1101628604, 1101628609, 1101628610, 1101628611, 1101628613, 1101628614, 1101628615, 1101628617, 1101628620, 1101628621, 1101628622, 1101628623, 1123518747, 1138381984, 1196685552, 1196685553, 1196685554, 1201830910, 1229581754, 1229581755, 1235940820, 1263380936, 1444786360], c: [49.11, -124.0], r: 4000,
      src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/",
      unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "unsanctioned trails, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1b8kwgl", c: [49.142, -124.0158], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "gng9o7", c: [49.096, -123.9884], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "iek4ix", c: [49.1232, -124.0041], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "tl5b5r", c: [49.0875, -123.974], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1vq56zm", c: [49.0998, -123.9964], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1adca5m", c: [49.1123, -123.9861], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "13tid7i", c: [49.0863, -123.9715], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1b6lexq", c: [49.1028, -123.9882], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "a964ns", c: [49.1035, -123.9998], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1xptlsk", c: [49.1255, -124.0039], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1elje3a", c: [49.1022, -123.973], r: 900, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "m7lo7w", c: [49.0907, -123.9724], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "l7ii4w", c: [49.1168, -123.9735], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1ovd4xl", c: [49.1172, -123.9843], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "tysaor", c: [49.0944, -123.9831], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "dkuqnw", c: [49.1029, -123.9813], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "3g7ja1", c: [49.1121, -124.0145], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "4gs5g7", c: [49.1268, -124.0181], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1htf0vq", c: [49.099, -123.9802], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "l5rrtk", c: [49.1346, -124.0275], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1logesl", c: [49.1379, -124.0125], r: 1000, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "10jt9rs", c: [49.0944, -123.9692], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "li8aww", c: [49.1157, -123.9854], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1uzj5ul", c: [49.1011, -123.9667], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1c5roy3", c: [49.1019, -123.9944], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1vdo3do", c: [49.1082, -124.0119], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "8gp9ko", c: [49.1118, -123.9965], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "x3e9u5", c: [49.1157, -124.0253], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "14ilfbn", c: [49.1151, -124.0178], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1r0t1kc", c: [49.1201, -123.9943], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1t0cg9o", c: [49.1143, -123.9822], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "qu3cys", c: [49.1227, -123.9952], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "sul1zk", c: [49.1198, -124.0241], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "10caowc", c: [49.1211, -124.0029], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "l7kqbg", c: [49.1242, -123.997], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "n31c9t", c: [49.0939, -123.9704], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "a7b41o", c: [49.0943, -123.9897], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1y7g85g", c: [49.1044, -123.9938], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "myoc45", c: [49.0909, -123.9669], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "17ldodn", c: [49.1053, -123.9918], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1tl2on1", c: [49.1185, -124.0068], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "wfxitg", c: [49.097, -123.9872], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "rwppq3", c: [49.1206, -124.0108], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "168xjiv", c: [49.1, -123.99], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "po8m2g", c: [49.0944, -123.9759], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "a3kfq9", c: [49.1065, -123.9891], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1bb5dnu", c: [49.0899, -123.9716], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "ro8ssn", c: [49.1201, -124.0153], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "ygf7zk", c: [49.1017, -123.983], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1fmuphn", c: [49.1025, -123.9828], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1qtwf5l", c: [49.0973, -123.9753], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1ugjq6s", c: [49.1175, -123.9873], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1s1zg01", c: [49.106, -123.9975], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "lps1sc", c: [49.1044, -123.9908], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "bg4ji2", c: [49.1333, -124.0228], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1to6nuc", c: [49.1039, -123.98], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1ymsdvk", c: [49.1388, -124.0065], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "14mue18", c: [49.1413, -124.0096], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "187cglk", c: [49.0921, -123.9779], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "14hkl2o", c: [49.0961, -123.9758], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "11hskai", c: [49.1144, -124.009], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1ncigsd", c: [49.1236, -124.029], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "mnht68", c: [49.1189, -124.0282], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "o5rjoh", c: [49.1159, -123.985], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "1tlykul", c: [49.1142, -123.986], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    { nh: "2iw0nz", c: [49.0898, -123.9664], r: 600, src: "Nanaimo Mountain Bike Club, trails (2026)", url: "https://nanaimomountainbikeclub.com/trails/", unoff: "The Nanaimo Mountain Bike Club calls the South Benson / Wolf Mountain network unsanctioned: the club has no land-use agreement there.", note: "an unsanctioned trail, South Benson / Wolf Mountain, Nanaimo" },
    // Mount Richards, North Cowichan: the municipality lists it as unsanctioned and unmaintained (hiking and horse riding).
    { nh: "gm4iho", ids: [423724156], c: [48.852, -123.6943], r: 1500, src: "Municipality of North Cowichan, trails", url: "https://www.northcowichan.ca/recreation-parks/trails",
      unoff: "North Cowichan lists Mount Richards among its unsanctioned and unmaintained trail areas, for hiking and horse riding.", note: "an unsanctioned trail, Mount Richards, North Cowichan" },
    // Big White (more below, from the audit; Rock Hammer and Rocket Science corrected there)
    { name: "Mop Up", c: [49.73, -118.927], r: 2000, d: "blue", src: "Big White Bike Park trail progression chart", url: "https://www.bigwhite.com/summer/bike-park-trail-map" },
    { name: "Knockout", c: [49.73, -118.927], r: 2000, d: "black", src: "Big White Bike Park trail progression chart", url: "https://www.bigwhite.com/summer/bike-park-trail-map" },
    { name: "Catapult Ranch", c: [49.73, -118.927], r: 2000, d: "black", src: "Big White Bike Park trail progression chart", url: "https://www.bigwhite.com/summer/bike-park-trail-map" },
    { name: "Stacked Deck", c: [49.73, -118.927], r: 2000, d: "black", src: "Big White Bike Park trail progression chart", url: "https://www.bigwhite.com/summer/bike-park-trail-map" },
    { name: "Hubba Bubba", c: [49.73, -118.927], r: 2000, d: "black", src: "Big White Bike Park trail progression chart", url: "https://www.bigwhite.com/summer/bike-park-trail-map" },
    { name: "Black Slabbath", c: [49.73, -118.927], r: 2000, d: "black", src: "Big White Bike Park trail progression chart", url: "https://www.bigwhite.com/summer/bike-park-trail-map" },
    { name: "The Joker", c: [49.73, -118.927], r: 2000, d: "dbl", src: "Big White Bike Park trail progression chart", url: "https://www.bigwhite.com/summer/bike-park-trail-map" },
    // Fernie Alpine Resort
    { name: "Ben's Big Rig", c: [49.462, -115.1], r: 3500, d: "green", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Boom Trail", c: [49.462, -115.1], r: 3500, d: "green", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Deer Trail", c: [49.462, -115.1], r: 3500, d: "green", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Duff Dynasty", c: [49.462, -115.1], r: 3500, d: "green", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Eville", c: [49.462, -115.1], r: 3500, d: "green", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Lil' Miss Buffit", c: [49.462, -115.1], r: 3500, d: "green", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "GT Racer", c: [49.462, -115.1], r: 3500, d: "blue", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Holo Bike", c: [49.462, -115.1], r: 3500, d: "blue", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Mr. Berms", c: [49.462, -115.1], r: 3500, d: "blue", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Top Gun", c: [49.462, -115.1], r: 3500, d: "blue", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Aggravated Assault", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Alternate Flight Pattern", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Bicycle Thief", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Case Closed", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Cats Pyjamas", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Kodiak Karnage", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Megasaurus", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Neverland", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Phat Larry's", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Playground", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Rubber Ducky", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Rumplestumpskin", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "TNT Lower", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "TNT Upper", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Trac III", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    { name: "Will Power", c: [49.462, -115.1], r: 3500, d: "black", src: "Fernie Alpine Resort, bike park trail descriptions (2026)", url: "https://skifernie.com/wp-content/uploads/2026/07/Bike-Trail-descriptions-2026.pdf" },
    // SilverStar (the 2022 map; Challenger is both a green and a blue line there, so it's left out)
    { name: "Paradise", c: [50.37, -119.05], r: 2500, d: "green", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Comet Trail", c: [50.37, -119.05], r: 2500, d: "blue", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Jedi Mind Trick", c: [50.37, -119.05], r: 2500, d: "blue", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "LTG", c: [50.37, -119.05], r: 2500, d: "blue", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Shazam", c: [50.37, -119.05], r: 2500, d: "blue", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Snake Pit", c: [50.37, -119.05], r: 2500, d: "blue", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Super Star", c: [50.37, -119.05], r: 2500, d: "blue", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "SuperStar", c: [50.37, -119.05], r: 2500, d: "blue", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Double Dog", c: [50.37, -119.05], r: 2500, d: "black", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Flow", c: [50.37, -119.05], r: 2500, d: "black", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Pipe Dream", c: [50.37, -119.05], r: 2500, d: "black", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Rockstar", c: [50.37, -119.05], r: 2500, d: "black", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Chainsaw Mullet", c: [50.37, -119.05], r: 2500, d: "dbl", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Dog's Downhill", c: [50.37, -119.05], r: 2500, d: "dbl", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    { name: "Gnar", c: [50.37, -119.05], r: 2500, d: "dbl", src: "SilverStar Bike Park downhill trail map (2022)", url: "https://gobybikebc.ca/vernon-north-okanagan/wp-content/uploads/sites/56/2022/09/2022SilverStar_bike_downhill.pdf" },
    // Kicking Horse
    { name: "Kranky Pants", c: [51.29, -117.06], r: 3000, d: "blue", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },
    { name: "Devil's Disco", c: [51.29, -117.06], r: 3000, d: "black", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },
    { nh: "eard2a", c: [49.845, -123.092], r: 3000, d: "black", who: "alex", note: "an unsanctioned trail on Brohm Ridge, Squamish" },
    { nh: "ricx6e", c: [49.823, -123.118], r: 2000, d: "black", who: "alex", note: "an unsanctioned trail on Brohm Ridge, Squamish" },
    // BC's Trail is tagged blue (mtb:scale:imba 2) on OpenStreetMap; a rider's level beats the map's (rateTags in index.html).
    { name: "BC's Trail", c: [50.088, -122.981], r: 1500, d: "dbl", who: "alex", note: "a Whistler Bike Park trail in Creekside, by Kadenwood" },
    // Whistler Bike Park trails whose OpenStreetMap level differs from the park's own 2026 map (or that have none).
    { name: "Dirt Merchant", c: [50.1, -122.958], r: 1500, d: "pro", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },   // Lower Dirt Merchant (alex: the pro line)
    { name: "1199", c: [50.093, -122.971], r: 1500, d: "pro", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    { name: "D1", c: [50.096, -122.955], r: 1500, d: "pro", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    { name: "Crabapple Hits", c: [50.101, -122.957], r: 1500, d: "pro", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    { name: "Dwayne Johnson", c: [50.105, -122.956], r: 1500, d: "pro", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    { name: "Drop in Clinic", c: [50.09, -122.965], r: 1500, d: "dbl", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    { name: "Miss Fire", c: [50.078, -122.968], r: 1500, d: "dbl", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    { name: "No Duff", c: [50.096, -122.963], r: 1500, d: "dbl", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    { name: "Too Tight", c: [50.096, -122.954], r: 1500, d: "black", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    { name: "Top of the World", c: [50.073, -122.966], r: 1500, d: "black", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    { name: "Fantastic", c: [50.101, -122.95], r: 1500, d: "blue", src: "the Whistler Mountain Bike Park map (2026)", url: "https://cdn.whistler.com/s3/pdf/maps/whistler-mountain-bike-park-trail-map-2026.pdf" },
    // Whistler valley trails WORCA (the club that builds and signs them) re-rated in 2026 under Recreation Sites and Trails
    // BC's newer rating standard (checked 2026-11-21); the Resort Municipality's open data and OpenStreetMap still say blue.
    { name: "A Cut Above", c: [50.1234, -122.9897], r: 1500, d: "black", src: "WORCA (trails update, July 24, 2026)", url: "https://www.worca.com/news/july24/26" },
    { name: "Danimal Middle", c: [50.0994, -123.008], r: 1500, d: "black", src: "WORCA (trails update, July 24, 2026)", url: "https://www.worca.com/news/july24/26" },   // WORCA's Mid-Danimal
    // ... and two it kept blue with 2026 reroutes (OpenStreetMap has no level for them)
    { name: "99er", c: [50.1066, -123.001], r: 1500, d: "blue", src: "WORCA (trails update, May 15, 2026)", url: "https://www.worca.com/news/may15/2026" },
    { name: "Cherry On Top", c: [50.1049, -123.0055], r: 1500, d: "blue", src: "WORCA (trails update, May 29, 2026)", url: "https://www.worca.com/news/may29/2026" },
    // WORCA's own re-ratings that OpenStreetMap doesn't have yet (checked 2026-11-27): Lower Sproatt (the old road up from
    // the bottom, with its short trail pieces) re-signed black in October 2025, too steep for blue in either direction;
    // Hot Dog Pass rebuilt as a blue trail in spring 2026 (OpenStreetMap spells it Hotdog Pass).
    { name: "Lower Sproatt", c: [50.103, -123.004], r: 2000, d: "black", src: "WORCA (trails update, October 10, 2025)", url: "https://www.worca.com/news/october10/2025-29s6p" },
    { name: "Lower Sproatt Trail", c: [50.096, -123.007], r: 1000, d: "black", src: "WORCA (trails update, October 10, 2025)", url: "https://www.worca.com/news/october10/2025-29s6p" },
    { name: "Hotdog Pass", c: [50.1211, -122.9875], r: 1000, d: "blue", src: "WORCA (trails update, May 1, 2026)", url: "https://www.worca.com/news/may1/2026" },
    // RED Mountain (its map ranks Red Riding Hood with the beginner trails; OpenStreetMap says blue)
    { name: "Red Riding Hood", c: [49.099, -117.823], r: 1500, d: "green", src: "RED Mountain Resort, bike park trail map", url: "https://www.redresort.com/wp-content/uploads/2020/09/red-mtn-bike-park-trail-map-website-v12.1.jpg" },
    // Riding hubs and MTB centres: levels from the club's, town's or park's own trail list or map (checked 2026-10-22),
    // where OpenStreetMap has none or a different one. Where the source has four levels (Easiest/Easier/More Difficult/
    // Most Difficult), the two easiest are green. Golden's club map also names unnamed ways it draws (named).
    // Coast Gravity Park
    { name: "Lower Dirt Wave", c: [49.503, -123.724], r: 1500, d: "blue", src: "Coast Gravity Park, trail guide", url: "https://www.coastgravitypark.ca/trails" },
    { name: "Sliver", c: [49.502, -123.724], r: 1500, d: "dbl", src: "Coast Gravity Park, trail guide", url: "https://www.coastgravitypark.ca/trails" },   // they say Expert
    { name: "Doggers", c: [49.502, -123.724], r: 1500, d: "blue", src: "Coast Gravity Park, trail guide", url: "https://www.coastgravitypark.ca/trails" },   // they say Intermediate/Advanced
    { name: "Red Dragon", c: [49.502, -123.717], r: 1500, d: "blue", src: "Coast Gravity Park, trail guide", url: "https://www.coastgravitypark.ca/trails" },   // they say Intermediate/Advanced
    { name: "Hand Job", c: [49.501, -123.721], r: 1500, d: "blue", src: "Coast Gravity Park, trail guide", url: "https://www.coastgravitypark.ca/trails" },   // they say Intermediate/Advanced
    { name: "Auto Pilot", c: [49.501, -123.722], r: 1500, d: "blue", src: "Coast Gravity Park, trail guide", url: "https://www.coastgravitypark.ca/trails" },   // they say Intermediate/Advanced
    { name: "Zig Zag", c: [49.503, -123.721], r: 1500, d: "blue", src: "Coast Gravity Park, trail guide", url: "https://www.coastgravitypark.ca/trails" },   // they say Intermediate/Advanced
    { name: "Lift Off", c: [49.502, -123.724], r: 1500, d: "black", src: "Coast Gravity Park, trail guide", url: "https://www.coastgravitypark.ca/trails" },   // they say Advanced
    { name: "Flight Deck", c: [49.504, -123.722], r: 1500, d: "pro", src: "Coast Gravity Park, trail guide", url: "https://www.coastgravitypark.ca/trails" },   // they say Pro line
    // Lost Lake
    { name: "I'm Not Satisifed", c: [50.134, -122.939], r: 1500, d: "blue", src: "Resort Municipality of Whistler, Lost Lake Park summer trail map (2024)", url: "https://www.whistler.ca/wp-content/uploads/2025/LostLake_Pamphlet-Map_Dec.2024.pdf" },
    { name: "Fountain of Love", c: [50.128, -122.944], r: 1500, d: "blue", src: "Resort Municipality of Whistler, Lost Lake Park summer trail map (2024)", url: "https://www.whistler.ca/wp-content/uploads/2025/LostLake_Pamphlet-Map_Dec.2024.pdf" },
    { name: "Packard Goose", c: [50.135, -122.941], r: 1500, d: "green", src: "Resort Municipality of Whistler, Lost Lake Park summer trail map (2024)", url: "https://www.whistler.ca/wp-content/uploads/2025/LostLake_Pamphlet-Map_Dec.2024.pdf" },
    // Kamloops Bike Ranch
    { name: "Fist Full of Dollars", c: [50.668, -120.264], r: 1500, d: "pro", src: "City of Kamloops, Kamloops Bike Ranch trail map", url: "https://kamloops.ca/sites/default/files/Trail%20Map_Facility%20Overview.pdf" },
    // #5 on the City's map, a blue (More Difficult) technical descent of about 1.4 km; OpenStreetMap has no level (checked 2026-11-27).
    { name: "Rattlesnake", c: [50.666, -120.263], r: 1000, d: "blue", src: "City of Kamloops, Kamloops Bike Ranch trail map", url: "https://kamloops.ca/sites/default/files/Trail%20Map_Facility%20Overview.pdf" },
    // Kenna Cartwright
    { name: "Prickly Pear Cactus", c: [50.664, -120.403], r: 1500, d: "blue", src: "City of Kamloops, Kenna Cartwright Nature Park map (2025)", url: "https://www.kamloops.ca/sites/default/files/2025-11/OPS_Signage_PKS_Maps_KennaCartwrightTrails_KioskSign_92x43_Aug2025_FINAL-WEB.pdf" },
    { name: "Sage Trail", c: [50.679, -120.39], r: 1500, d: "blue", src: "City of Kamloops, Kenna Cartwright Nature Park map (2025)", url: "https://www.kamloops.ca/sites/default/files/2025-11/OPS_Signage_PKS_Maps_KennaCartwrightTrails_KioskSign_92x43_Aug2025_FINAL-WEB.pdf" },
    { name: "Saskatoon", c: [50.667, -120.397], r: 1500, d: "blue", src: "City of Kamloops, Kenna Cartwright Nature Park map (2025)", url: "https://www.kamloops.ca/sites/default/files/2025-11/OPS_Signage_PKS_Maps_KennaCartwrightTrails_KioskSign_92x43_Aug2025_FINAL-WEB.pdf" },
    { name: "West Vista", c: [50.674, -120.413], r: 1500, d: "blue", src: "City of Kamloops, Kenna Cartwright Nature Park map (2025)", url: "https://www.kamloops.ca/sites/default/files/2025-11/OPS_Signage_PKS_Maps_KennaCartwrightTrails_KioskSign_92x43_Aug2025_FINAL-WEB.pdf" },
    // Sun Peaks: Family Man is a free multi-use (hike and bike) trail by the village, not lift access, on the resort's 2026 hike
    // map; without this it reads as a bike park trail because it lies inside the resort (checked 2026-11-27). The 2026
    // pedal-access map (SPRTA) marks Family Man West Easiest and Family Man East More Difficult (checked 2026-12-18).
    { name: "Family Man West", c: [50.882, -119.898], r: 1500, d: "green", src: "Sun Peaks Resort, Mt. Morrisey and Valley pedal-access map (2026)", url: "https://www.sunpeaksresort.com/sites/default/files/2026-05/SPR_2026_Pedal_Access_Map_Web.pdf" },
    { name: "Family Man East", c: [50.882, -119.898], r: 1500, d: "blue", src: "Sun Peaks Resort, Mt. Morrisey and Valley pedal-access map (2026)", url: "https://www.sunpeaksresort.com/sites/default/files/2026-05/SPR_2026_Pedal_Access_Map_Web.pdf" },
    { name: "Family Man", c: [50.882, -119.898], r: 1500, src: "Sun Peaks Resort", url: "https://www.sunpeaksresort.com/sites/default/files/2026-05/SPR-Hike-Map-2026-Web.pdf" },
    // Canmore benchlands (Cougar Creek to Harvie Heights): bike trails in the Alberta Parks trail reports, tagged only
    // bicycle=yes in OpenStreetMap, so they were missing from All trails (2026-10-25). No level: the reports give none.
    { name: "Montane Traverse", c: [51.1, -115.34], r: 2500, src: "Alberta Parks trail reports, Canmore and Area", url: "https://www.albertaparks.ca/parks/kananaskis/kananaskis-country/advisories-public-safety/trail-reports/canmore-and-area/" },
    { name: "Montane Cutoff", c: [51.1, -115.34], r: 2500, src: "Alberta Parks trail reports, Canmore and Area", url: "https://www.albertaparks.ca/parks/kananaskis/kananaskis-country/advisories-public-safety/trail-reports/canmore-and-area/" },
    { name: "Johnny's Trail", c: [51.1, -115.34], r: 2500, src: "Alberta Parks trail reports, Canmore and Area", url: "https://www.albertaparks.ca/parks/kananaskis/kananaskis-country/advisories-public-safety/trail-reports/canmore-and-area/" },
    { name: "Douglas Fir Bench (Closed Dec 1 - May 15)", c: [51.1, -115.34], r: 2500, src: "Alberta Parks trail reports, Canmore and Area", url: "https://www.albertaparks.ca/parks/kananaskis/kananaskis-country/advisories-public-safety/trail-reports/canmore-and-area/" },
    { name: "Benchlands", c: [51.1, -115.34], r: 2500, src: "Alberta Parks trail reports, Canmore and Area", url: "https://www.albertaparks.ca/parks/kananaskis/kananaskis-country/advisories-public-safety/trail-reports/canmore-and-area/" },
    // Lake Louise (Banff National Park): the bike trails on Parks Canada's list, plain paths in OpenStreetMap (coverage check
    // 2026-10-30: no MTB trails at Lake Louise). Every other path there is closed to bikes.
    { name: "Bow River Trail", c: [51.415, -116.177], r: 4000, d: "green", src: "Parks Canada, mountain biking in the Lake Louise area", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/LakeLouise" },
    { name: "Old Highway 1A", c: [51.44, -116.26], r: 6000, d: "green", src: "Parks Canada, mountain biking in the Lake Louise area", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/LakeLouise" },
    { name: "Moraine Lake Highline Trail", c: [51.38, -116.17], r: 4000, d: "black", src: "Parks Canada, mountain biking in the Lake Louise area", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/LakeLouise" },
    // Canmore Nordic Centre
    { name: "Canmore Trail", c: [51.09, -115.376], r: 1500, d: "green", src: "Alberta Parks, Canmore Nordic Centre summer trail map", url: "https://albertaparks.ca/media/3996277/summer-trails-map.pdf" },
    { name: "Narnia", c: [51.088, -115.374], r: 1500, d: "green", src: "Alberta Parks, Canmore Nordic Centre summer trail map", url: "https://albertaparks.ca/media/3996277/summer-trails-map.pdf" },
    { name: "Orchid Trail", c: [51.092, -115.379], r: 1500, d: "green", src: "Alberta Parks, Canmore Nordic Centre summer trail map", url: "https://albertaparks.ca/media/3996277/summer-trails-map.pdf" },
    { name: "Dipped Cone", c: [51.091, -115.384], r: 1500, d: "blue", src: "Alberta Parks, Canmore Nordic Centre summer trail map", url: "https://albertaparks.ca/media/3996277/summer-trails-map.pdf" },
    { name: "FYI", c: [51.093, -115.388], r: 1500, d: "blue", src: "Alberta Parks, Canmore Nordic Centre summer trail map", url: "https://albertaparks.ca/media/3996277/summer-trails-map.pdf" },
    { name: "Georgetown Climb", c: [51.103, -115.393], r: 1500, d: "black", src: "Alberta Parks, Canmore Nordic Centre summer trail map", url: "https://albertaparks.ca/media/3996277/summer-trails-map.pdf" },
    { name: "No Homers", c: [51.111, -115.398], r: 1500, d: "black", src: "Alberta Parks, Canmore Nordic Centre summer trail map", url: "https://albertaparks.ca/media/3996277/summer-trails-map.pdf" },
    { name: "Oven / Downhill", c: [51.089, -115.398], r: 1500, d: "black", src: "Alberta Parks, Canmore Nordic Centre summer trail map", url: "https://albertaparks.ca/media/3996277/summer-trails-map.pdf" },
    // Banff
    { name: "Fenland Trail", c: [51.184, -115.584], r: 1500, d: "green", src: "Parks Canada, mountain biking trails in the Banff area", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Surprise Corner to Hoodoos - Alternate", c: [51.17, -115.552], r: 1500, d: "blue", src: "Parks Canada, mountain biking trails in the Banff area", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Surprise Corner to Hoodoos", c: [51.175, -115.546], r: 1500, d: "blue", src: "Parks Canada, mountain biking trails in the Banff area", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    // Golden (club trails, plus Kicking Horse trails the club lists)
    { name: "CBT Mainline", c: [51.268, -116.978], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Gold Rush", c: [51.284, -116.987], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "The Mighty Quinn", c: [51.291, -116.989], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Kobe's", c: [51.277, -116.927], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Bear Claw", c: [51.24, -116.953], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Canyon Creek", c: [51.23, -116.966], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Sternwheeler", c: [51.239, -116.936], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Selkirk Slacker", c: [51.286, -116.94], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Reflection Lake", c: [51.282, -116.937], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Odonata", c: [51.273, -116.997], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Twisted Sister", c: [51.303, -117.03], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Wapiti Ridge", c: [51.243, -116.947], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Klahowya", c: [51.242, -116.948], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "French Connection", c: [51.298, -117.005], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { name: "Summit", c: [51.274, -116.89], r: 1500, d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    // Kicking Horse: unnamed ways that lie along one trail of the club's map, graded from the resort's bike trail report
    { ids: [550683444], c: [51.279, -117.08], r: 1000, named: "Dragon Chaser", d: "green", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },
    { ids: [550683470], c: [51.293, -117.05], r: 1000, named: "Easy Rider", d: "green", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },
    { ids: [550683463], c: [51.29, -117.065], r: 1000, named: "Road Runner", d: "blue", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },
    { ids: [550683472, 550683473], c: [51.294, -117.052], r: 1000, named: "Buffalo Jump", d: "blue", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },   // the resort says blue to black
    { ids: [550683475], c: [51.289, -117.054], r: 1000, named: "Superberm", d: "blue", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },
    { ids: [550683483], c: [51.297, -117.053], r: 1000, named: "Claim Jumper", d: "black", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },
    { ids: [550683461, 550683485], c: [51.297, -117.051], r: 1000, named: "It's a 10", d: "blue", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },   // the resort says green to blue
    { ids: [550683471], c: [51.297, -117.053], r: 1000, named: "Hop A Long", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683446], c: [51.282, -117.075], r: 1000, d: "blue", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },   // along It's a 10 and Chute to View, both blue
    // unnamed on OpenStreetMap; the club's map names them (way lies along the club's line)
    { ids: [491189967], c: [51.284, -116.93], r: 1000, named: "Cliff Side", d: "black", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [491189975], c: [51.272, -116.915], r: 1000, named: "Rock About", d: "black", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [491189971, 1210187388], c: [51.286, -116.934], r: 1000, named: "Roller Coaster", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550685730], c: [51.227, -116.981], r: 1000, named: "LSD (Little Sir Donald)", d: "black", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550693956], c: [51.273, -116.993], r: 1000, named: "Hymenoptera", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [491189977, 550667217], c: [51.295, -116.946], r: 1000, named: "Rotary Trail", d: "green", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550667212], c: [51.281, -116.909], r: 1000, named: "B52", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550667215], c: [51.287, -116.941], r: 1000, named: "Rodeo Drive", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550667219], c: [51.29, -116.945], r: 1000, named: "Connector", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683476], c: [51.286, -117.032], r: 1000, named: "Scalli Mag", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550693952], c: [51.236, -116.941], r: 1000, named: "Easy Out", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550693953], c: [51.235, -116.939], r: 1000, named: "Private Lands", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683469], c: [51.292, -117.055], r: 1000, named: "Stump Jumper", d: "black", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683454], c: [51.292, -117.061], r: 1000, named: "L.Y.M", d: "black", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [1562597863], c: [51.276, -117.081], r: 1000, named: "Rock Garden", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683448], c: [51.282, -117.076], r: 1000, named: "Gale Force", d: "blue", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },   // the club says black
    { ids: [550683479], c: [51.281, -117.078], r: 1000, named: "Training Wheels", d: "green", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683455], c: [51.293, -117.07], r: 1000, named: "Blaster", d: "blue", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },   // the club says black
    { ids: [550683453], c: [51.287, -117.062], r: 1000, named: "Rock n Roll", d: "black", src: "Kicking Horse Mountain Resort, bike trail report", url: "https://kickinghorseresort.com/conditions/trail-report/" },   // the club says dbl
    { ids: [550683457, 550683458], c: [51.292, -117.065], r: 1000, named: "Pioneer", d: "dbl", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683466], c: [51.29, -117.053], r: 1000, named: "Super Berm", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683459], c: [51.299, -117.06], r: 1000, named: "Claim Jumper", d: "black", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683474], c: [51.296, -117.05], r: 1000, named: "Easy Rider", d: "green", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683449, 550683450], c: [51.284, -117.071], r: 1000, named: "Magic Carpet Ride", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [170402117, 587796643, 587796644], c: [51.248, -116.951], r: 1000, named: "2% CRL Road", d: "green", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [645185433], c: [51.277, -116.897], r: 1000, named: "10K", d: "black", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [491189972], c: [51.285, -116.939], r: 1000, named: "Snake Hill/Tail Gate", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683441], c: [51.278, -117.084], r: 1000, named: "Excalibur", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683443, 1562597864], c: [51.278, -117.078], r: 1000, named: "Pipestone", d: "blue", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [550683465], c: [51.278, -117.044], r: 1000, named: "Swamp Donkey", d: "black", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    { ids: [1562597865], c: [51.28, -117.078], r: 1000, named: "Dragon Chaser", d: "green", src: "Golden Cycling Club, trail list and map", url: "https://goldencyclingclub.com/golden-cycling-club-trails/" },
    // Nelson Cycling Club trail progression lists (2026 riding zones page) and the Golden Cycling Club Mount 7 trail inventory
    // (Mount 7 Trail Plan, 2023, its own list of sanctioned trails): levels OpenStreetMap lacks or gives differently.
    { name: "Lefty", c: [49.4846, -117.3617], r: 1500, d: "black", src: "Nelson Cycling Club, Morning Mountain trail progression list", url: "https://www.nelsoncyclingclub.org/s/MMprog.gif" },
    { name: "Expresso", c: [49.4985, -117.259], r: 1500, d: "blue", src: "Nelson Cycling Club, Mountain Station trail progression list", url: "https://www.nelsoncyclingclub.org/s/STprog.gif" },
    { name: "Slingshot", c: [49.4924, -117.2666], r: 1500, d: "black", src: "Nelson Cycling Club, Mountain Station trail progression list", url: "https://www.nelsoncyclingclub.org/s/STprog.gif" },
    { name: "Boneyard Trail", c: [49.4995, -117.2665], r: 1500, d: "black", src: "Nelson Cycling Club, Mountain Station trail progression list", url: "https://www.nelsoncyclingclub.org/s/STprog.gif" },
    { name: "Schacher", c: [51.2745, -116.8949], r: 3000, d: "blue", src: "Golden Cycling Club, Mount 7 Trail Plan (2023)", url: "https://goldencyclingclub.com/cms/wp-content/uploads/2024/10/GCC-Mt.-7-Trail-Plan-Final-compressed-compressed.pdf" },
    { name: "B12", c: [51.294, -116.9258], r: 2500, d: "dbl", src: "Golden Cycling Club, Mount 7 Trail Plan (2023)", url: "https://goldencyclingclub.com/cms/wp-content/uploads/2024/10/GCC-Mt.-7-Trail-Plan-Final-compressed-compressed.pdf" },
    { name: "Bris", c: [51.2784, -116.9022], r: 1500, d: "dbl", src: "Golden Cycling Club, Mount 7 Trail Plan (2023)", url: "https://goldencyclingclub.com/cms/wp-content/uploads/2024/10/GCC-Mt.-7-Trail-Plan-Final-compressed-compressed.pdf" },
    // Albion Hills (Caledon, Ontario): TRCA's 2024 trail map rates each single-track bike trail; these three differ from OpenStreetMap.
    { name: "Gnarly Berms", c: [43.92094, -79.82362], r: 600, d: "blue", src: "TRCA, Albion Hills Conservation Park trail map (2024)", url: "https://trcaca.s3.ca-central-1.amazonaws.com/app/uploads/2016/02/11091107/3131-AH-SummerTrailheadsign-2024-p7.pdf" },
    { name: "Live and Learn", c: [43.93381, -79.83373], r: 600, d: "blue", src: "TRCA, Albion Hills Conservation Park trail map (2024)", url: "https://trcaca.s3.ca-central-1.amazonaws.com/app/uploads/2016/02/11091107/3131-AH-SummerTrailheadsign-2024-p7.pdf" },
    { name: "Rough Ride", c: [43.93297, -79.83594], r: 600, d: "dbl", src: "TRCA, Albion Hills Conservation Park trail map (2024)", url: "https://trcaca.s3.ca-central-1.amazonaws.com/app/uploads/2016/02/11091107/3131-AH-SummerTrailheadsign-2024-p7.pdf" },
    // Snowden Demonstration Forest (Campbell River): the 2010 BC Timber Sales / RSTBC / River City Cycle Club map rates every line
    // (green circle, blue square, black diamond); levels OpenStreetMap lacks (checked 2026-12-18).
    { name: "Alligator Rock", c: [50.04499, -125.34094], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Upper Deliverance", c: [50.05036, -125.35561], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Lower Deliverance", c: [50.05036, -125.35561], r: 800, d: "blue", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Sanitarium", c: [50.05602, -125.37001], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Three Pigs", c: [50.07055, -125.39284], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Vlad the Impaler", c: [50.0696, -125.39737], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Cinnamon Girl", c: [50.06941, -125.39454], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Aunt Nancy", c: [50.05956, -125.38068], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Jabberwocky", c: [50.0526, -125.4016], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Rusty Snapper", c: [50.05307, -125.38357], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Red", c: [50.05921, -125.36956], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Cheshire", c: [50.05977, -125.38541], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Wiley's Wood", c: [50.06848, -125.39852], r: 800, d: "black", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Lookout Loop", c: [50.06154, -125.41252], r: 800, d: "blue", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Oggies", c: [50.05956, -125.38068], r: 800, d: "blue", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Gun Barrel", c: [50.06389, -125.39427], r: 800, d: "blue", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    { name: "Old Rail Trail", c: [50.06898, -125.42154], r: 800, d: "green", src: "BC Timber Sales, Recreation Sites and Trails BC and River City Cycle Club, Snowden Demonstration Forest map (2010)", url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/forestry/bc-timber-sales/updates-information-releases/tsg-snowden_trail_map_mar2010.pdf" },
    // Sea to Sea Regional Park (Sooke): black diamonds on the CRD map (checked 2026-12-18).
    { name: "Quimper Connector", c: [48.41178, -123.67433], r: 800, d: "black", src: "Capital Regional District, Sea to Sea Regional Park: Mount Manuel Quimper section map (2022)", url: "https://www.crd.ca/media/file/rpssmmqwebsite74d4d955e7e16533860dff00001065ab" },
    { name: "Grouse Trail", c: [48.40674, -123.66878], r: 600, d: "black", src: "Capital Regional District, Sea to Sea Regional Park: Mount Manuel Quimper section map (2022)", url: "https://www.crd.ca/media/file/rpssmmqwebsite74d4d955e7e16533860dff00001065ab" },
    // Roberts Creek (Sunshine Coast): MTB Project rates DNZ Difficult (checked 2026-12-18).
    { name: "DNZ", c: [49.44104, -123.59237], r: 600, d: "black", src: "MTB Project (rated Difficult)", url: "https://www.mtbproject.com/trail/7039561/dnz" },
    // Hilton Falls (Milton, Ontario): Conservation Halton's 2026 map gives each bike trail group an IMBA Canada rating (all blue
    // squares: Single Track Bike Trails, Bent Rim, Wandering Lynx Backcountry); no Trailforks credit on the map (checked 2026-12-18).
    { name: "Bog'd Up", c: [43.50854, -79.98004], r: 600, d: "blue", src: "Conservation Halton, Hilton Falls trail map (IMBA Canada ratings, November 2026)", url: "https://www.conservationhalton.ca/wp-content/uploads/2026/11/Hilton-Falls-Updated-Nov-2026.pdf" },
    { name: "5 Bridges", c: [43.50926, -79.98916], r: 600, d: "blue", src: "Conservation Halton, Hilton Falls trail map (IMBA Canada ratings, November 2026)", url: "https://www.conservationhalton.ca/wp-content/uploads/2026/11/Hilton-Falls-Updated-Nov-2026.pdf" },
    { name: "Five Bridges", c: [43.50926, -79.98916], r: 600, d: "blue", src: "Conservation Halton, Hilton Falls trail map (IMBA Canada ratings, November 2026)", url: "https://www.conservationhalton.ca/wp-content/uploads/2026/11/Hilton-Falls-Updated-Nov-2026.pdf" },
    { name: "C.M. Rocks", c: [43.51768, -79.9857], r: 600, d: "blue", src: "Conservation Halton, Hilton Falls trail map (IMBA Canada ratings, November 2026)", url: "https://www.conservationhalton.ca/wp-content/uploads/2026/11/Hilton-Falls-Updated-Nov-2026.pdf" },
    { name: "Wally and the Beav", c: [43.51546, -79.98805], r: 600, d: "blue", src: "Conservation Halton, Hilton Falls trail map (IMBA Canada ratings, November 2026)", url: "https://www.conservationhalton.ca/wp-content/uploads/2026/11/Hilton-Falls-Updated-Nov-2026.pdf" },
    { name: "Teleline Lane", c: [43.51412, -79.98501], r: 600, d: "blue", src: "Conservation Halton, Hilton Falls trail map (IMBA Canada ratings, November 2026)", url: "https://www.conservationhalton.ca/wp-content/uploads/2026/11/Hilton-Falls-Updated-Nov-2026.pdf" },
    { name: "Bent Rim 1", c: [43.51327, -79.9693], r: 600, d: "blue", src: "Conservation Halton, Hilton Falls trail map (IMBA Canada ratings, November 2026)", url: "https://www.conservationhalton.ca/wp-content/uploads/2026/11/Hilton-Falls-Updated-Nov-2026.pdf" },
    { name: "Bent Rim 2", c: [43.52024, -79.97701], r: 600, d: "blue", src: "Conservation Halton, Hilton Falls trail map (IMBA Canada ratings, November 2026)", url: "https://www.conservationhalton.ca/wp-content/uploads/2026/11/Hilton-Falls-Updated-Nov-2026.pdf" },
    { name: "Wandering Lynx Backcountry", c: [43.51009, -79.97988], r: 600, d: "blue", src: "Conservation Halton, Hilton Falls trail map (IMBA Canada ratings, November 2026)", url: "https://www.conservationhalton.ca/wp-content/uploads/2026/11/Hilton-Falls-Updated-Nov-2026.pdf" },
    // Halton Region Forest tracts and Hilton Falls (Milton, Ontario): levels riders gave on MTB Project's Agreement Forest pages
    // (Easy, Intermediate, Difficult, Very Difficult), matched by name in the same area. alex chose to add them (2026-12-18);
    // Conservation Halton's own map wins where both rate a trail (the Hilton Falls entries above come first).
    { name: "Grinder", c: [43.50244, -79.98274], r: 600, d: "dbl", src: "MTB Project, Agreement Forest (rated Very Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Strangler", c: [43.50307, -79.99818], r: 600, d: "dbl", src: "MTB Project, Agreement Forest (rated Very Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Hammerhead", c: [43.50037, -79.98501], r: 600, d: "black", src: "MTB Project, Agreement Forest (rated Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Xanadu", c: [43.50747, -79.99881], r: 600, d: "black", src: "MTB Project, Agreement Forest (rated Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "I Will Allow It", c: [43.51521, -79.9933], r: 600, d: "black", src: "MTB Project, Agreement Forest (rated Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "IMBA Trail", c: [43.52202, -79.99601], r: 600, d: "black", src: "MTB Project, Agreement Forest (rated Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Stunt Trail", c: [43.50231, -79.99126], r: 600, d: "black", src: "MTB Project, Agreement Forest (rated Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Frank's Trail", c: [43.50513, -79.99974], r: 600, d: "black", src: "MTB Project, Agreement Forest (rated Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Revolver", c: [43.50241, -79.99721], r: 600, d: "black", src: "MTB Project, Agreement Forest (rated Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Island Run", c: [43.50939, -79.98772], r: 600, d: "black", src: "MTB Project, Agreement Forest (rated Difficult)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Robbie's Challenge", c: [43.52571, -79.9924], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "R'n'R", c: [43.51982, -79.99214], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Boundary A Trail", c: [43.51079, -79.99722], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Boundary B Trail", c: [43.51079, -79.99722], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Lost Guy", c: [43.52109, -79.99918], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Chain Reaction", c: [43.5347, -79.98329], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Hidden Gem", c: [43.53004, -79.98456], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Beaver Dam Trail", c: [43.53213, -79.97647], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Turkey Trails", c: [43.50145, -79.97814], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Broken Down Snowmobile (BDS)", c: [43.50291, -79.98035], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "BC Rocks", c: [43.50373, -79.98774], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Christmas Trail", c: [43.50303, -79.99488], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Flow Trail", c: [43.50829, -79.98997], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Fast and Furious", c: [43.51982, -79.99214], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "The Rotweiller Trail", c: [43.50051, -79.97557], r: 600, d: "blue", src: "MTB Project, Agreement Forest (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "The Pines (A)", c: [43.52109, -79.99918], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "The Pines (B)", c: [43.52236, -79.99855], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "The Pines (C)", c: [43.5212, -79.99716], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "The Pines (D)", c: [43.52073, -79.99619], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Rated P.G.", c: [43.50293, -79.98227], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Border Run", c: [43.49957, -79.98575], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Vicki's Trail", c: [43.51046, -80.00289], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Robertson Tract Access Road", c: [43.51841, -80.00054], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Turner Tract Access Road", c: [43.51662, -79.99232], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Britton Tract Access Road", c: [43.53931, -79.9899], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    { name: "Hilton Falls Trail (Yellow)", c: [43.50966, -79.97428], r: 600, d: "green", src: "MTB Project, Agreement Forest (rated Easy)", url: "https://www.mtbproject.com/directory/8011547/agreement-forest" },
    // Quebec: the Sépaq Mont-Sainte-Anne map, XC trails only (green Facile, blue Difficile, black Très difficile, double Extrême), and the
    // Parc Basler map in Morin-Heights (Facile, Intermédiaire): levels OpenStreetMap lacks or gives differently (checked 2026-11-28).
    { name: "11 La Faux Plats", c: [47.1204, -70.8776], r: 1000, d: "blue", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "13 L'Enduro Sud", c: [47.1002, -70.888], r: 2900, d: "blue", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "20 Liberté 55", c: [47.1065, -70.8813], r: 1000, d: "blue", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "29 La Zappa", c: [47.0871, -70.9046], r: 1300, d: "black", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "32+33 Le Ruisseau Rouge", c: [47.1342, -70.8828], r: 1500, d: "blue", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "32 Le Ruisseau Rouge/33La Harvey", c: [47.1342, -70.8828], r: 1500, d: "blue", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "37 La Montée St-Hilaire", c: [47.1257, -70.9078], r: 2600, d: "blue", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "50 La Yable", c: [47.1051, -70.8944], r: 1000, d: "black", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "62 La Keuleuleu", c: [47.1057, -70.89], r: 1000, d: "blue", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "65 Peace and Destroy", c: [47.0971, -70.8941], r: 1000, d: "dbl", src: "Sépaq, Mont-Sainte-Anne mountain bike map (park XC and resort DH trails)", url: "https://www.sepaq.com/resources/docs/ct/msa/msa_carte_velo_montagne.pdf" },
    { name: "Bellevue", c: [45.894, -74.2538], r: 1100, d: "green", src: "Parc Basler and Sommet Morin Heights, bike trail map (Morin-Heights)", url: "https://www.sommets.com/media/5ajd2z2w/sommets-morin-heights-carte-sentier-velo.pdf" },
    { name: "Triangle", c: [45.8941, -74.2536], r: 1900, d: "green", src: "Parc Basler and Sommet Morin Heights, bike trail map (Morin-Heights)", url: "https://www.sommets.com/media/5ajd2z2w/sommets-morin-heights-carte-sentier-velo.pdf" },
    { name: "Allen", c: [45.8941, -74.2586], r: 1200, d: "blue", src: "Parc Basler and Sommet Morin Heights, bike trail map (Morin-Heights)", url: "https://www.sommets.com/media/5ajd2z2w/sommets-morin-heights-carte-sentier-velo.pdf" },
    { name: "Jonction Corridor", c: [45.8994, -74.2519], r: 1000, d: "blue", src: "Parc Basler and Sommet Morin Heights, bike trail map (Morin-Heights)", url: "https://www.sommets.com/media/5ajd2z2w/sommets-morin-heights-carte-sentier-velo.pdf" },
    { name: "Labirynth", c: [45.8981, -74.2496], r: 1000, d: "blue", src: "Parc Basler and Sommet Morin Heights, bike trail map (Morin-Heights)", url: "https://www.sommets.com/media/5ajd2z2w/sommets-morin-heights-carte-sentier-velo.pdf" },
    { name: "Lollipop", c: [45.8887, -74.2552], r: 1100, d: "blue", src: "Parc Basler and Sommet Morin Heights, bike trail map (Morin-Heights)", url: "https://www.sommets.com/media/5ajd2z2w/sommets-morin-heights-carte-sentier-velo.pdf" },
    { name: "Lollypop", c: [45.8887, -74.2552], r: 1100, d: "blue", src: "Parc Basler and Sommet Morin Heights, bike trail map (Morin-Heights)", url: "https://www.sommets.com/media/5ajd2z2w/sommets-morin-heights-carte-sentier-velo.pdf" },
    // Woolastook (near Fredericton, New Brunswick): River Valley Cycling's January 2025 trailhead map grades these differently from OpenStreetMap.
    { name: "Hallway Descent", c: [45.87515, -66.90621], r: 500, d: "blue", src: "River Valley Cycling, Woolastook trailhead map (January 2025)", url: "https://rivervalleycycling.com/2025/01/18/multi-year-woolastook-refresh-in-the-home-stretch/" },
    { name: "The Leg Eater", c: [45.87484, -66.9037], r: 500, d: "black", src: "River Valley Cycling, Woolastook trailhead map (January 2025)", url: "https://rivervalleycycling.com/2025/01/18/multi-year-woolastook-refresh-in-the-home-stretch/" },
    { name: "Split Rail", c: [45.87179, -66.90866], r: 800, d: "green", src: "River Valley Cycling, Woolastook trailhead map (January 2025)", url: "https://rivervalleycycling.com/2025/01/18/multi-year-woolastook-refresh-in-the-home-stretch/" },   // one piece is still blue on OpenStreetMap; the club graded its whole length green in 2024
    // McIntosh Run (Halifax): the McIntosh Run Watershed Association's trail maps page rates it green; one piece has no level on OpenStreetMap.
    { name: "Clark Kent", c: [44.61321, -63.60897], r: 800, d: "green", src: "McIntosh Run Watershed Association, trail maps page (2026)", url: "https://mcintoshrun.ca/trailmaps/" },
    // Cypress Hills Provincial Park (Elkwater, Alberta): Alberta Parks' trail pages call these black; OpenStreetMap has them green and blue.
    { name: "Great White", c: [49.65015, -110.26663], r: 500, d: "black", src: "Alberta Parks, Cypress Hills Provincial Park trails", url: "https://www.albertaparks.ca/parks/south/cypress-hills-pp/information-facilities/trails/cypress-hills/great-white/" },
    { name: "Last Grizzly", c: [49.65561, -110.27753], r: 500, d: "black", src: "Alberta Parks, Cypress Hills Provincial Park trails", url: "https://www.albertaparks.ca/parks/south/cypress-hills-pp/information-facilities/trails/cypress-hills/the-last-grizzly/" },
    // Fredericton area (alex 2026-11-30: mark them closed, hashed): trails River Valley Cycling retired (Woolastook, 2024) or a landowner closed (Penniac, 2020).
    { nh: "sdco8a", c: [45.87326, -66.91056], r: 500, src: "River Valley Cycling, Woolastook trail update (September 2024)", url: "https://rivervalleycycling.com/2024/09/16/new-flow-trail-in-woolastook/", unoff: "River Valley Cycling retired this older trail in 2024 under its Woolastook trail plan; it is not on the club's 2025 trailhead map.", note: "a trail retired by the club in 2024, Woolastook, near Fredericton" },
    { nh: "17erv3e", c: [45.87137, -66.89823], r: 500, src: "River Valley Cycling, Woolastook trail update (September 2024)", url: "https://rivervalleycycling.com/2024/09/16/new-flow-trail-in-woolastook/", unoff: "River Valley Cycling retired this older trail in 2024 under its Woolastook trail plan; it is not on the club's 2025 trailhead map.", note: "a trail retired by the club in 2024, Woolastook, near Fredericton" },
    { nh: "cry9fa", c: [45.87358, -66.90507], r: 500, src: "River Valley Cycling, Woolastook trail update (September 2024)", url: "https://rivervalleycycling.com/2024/09/16/new-flow-trail-in-woolastook/", unoff: "River Valley Cycling retired this older trail in 2024 under its Woolastook trail plan; it is not on the club's 2025 trailhead map.", note: "a trail retired by the club in 2024, Woolastook, near Fredericton" },
    { nh: "bg19de", c: [45.87217, -66.91028], r: 500, src: "River Valley Cycling, Woolastook trail update (September 2024)", url: "https://rivervalleycycling.com/2024/09/16/new-flow-trail-in-woolastook/", unoff: "River Valley Cycling retired this older trail in 2024 under its Woolastook trail plan; it is not on the club's 2025 trailhead map.", note: "a trail retired by the club in 2024, Woolastook, near Fredericton" },
    { nh: "5f22d3", c: [45.86685, -66.89289], r: 500, src: "River Valley Cycling, Woolastook trail update (September 2024)", url: "https://rivervalleycycling.com/2024/09/16/new-flow-trail-in-woolastook/", unoff: "River Valley Cycling retired this older trail in 2024 under its Woolastook trail plan; it is not on the club's 2025 trailhead map.", note: "a trail retired by the club in 2024, Woolastook, near Fredericton" },
    { nh: "lgb4l7", c: [46.03417, -66.52724], r: 500, src: "River Valley Cycling, Hadley (Penniac) trails page", url: "https://rivervalleycycling.com/trails/penniac/", unoff: "River Valley Cycling says a landowner closed access to this trail in July 2020 and asks riders to stay off it.", note: "a trail closed by its landowner in 2020, Penniac, near Fredericton" },
    { nh: "yurw8m", c: [46.04084, -66.52811], r: 500, src: "River Valley Cycling, Hadley (Penniac) trails page", url: "https://rivervalleycycling.com/trails/penniac/", unoff: "River Valley Cycling says a landowner closed access to this trail in July 2020 and asks riders to stay off it.", note: "a trail closed by its landowner in 2020, Penniac, near Fredericton" },
    { name: "Trial and Error", c: [50.162, -122.938], r: 2000, d: "black", who: "alex", note: "an official trail at Emerald, Whistler", off: true },
    { name: "Trial and Error (lower)", c: [50.162, -122.938], r: 2000, d: "black", who: "alex", note: "an official trail at Emerald, Whistler", off: true },
    { nh: "12f5pps", c: [49.641, -123.170], r: 2000, d: "dbl", who: "alex", note: "an unsanctioned trail by the Upper Britannia paragliding launch, Squamish" },
    { nh: "ez9sj3", c: [49.636, -123.177], r: 2000, d: "dbl", who: "alex", note: "an unsanctioned trail near the Upper Britannia paragliding launch, Squamish" },
    { ids: [1055222771, 1065048117, 1283478720, 1285445609, 1285445610, 1285445611, 1285445613], c: [49.6372, -123.1735], r: 1000, who: "alex",
      unoff: "alex, who rides it, says it's an unofficial trail", note: "unnamed trails, Britannia" },
    // Both pieces: the unnamed north one and the one mapped as "Ebb Flow" (informal=yes): alex says it's one official trail.
    { ids: [93562059, 1411708440], c: [50.16, -122.9], r: 1500, named: "Ebb Flow", d: "blue", who: "alex", off: true,
      note: "an official trail by Green Lake, Whistler: its trail post reads Ebb N Flow with a blue square (photo by alex, 2026-11-22)" },
    { name: "Leftovers Skid Road", c: [50.103, -123.016], r: 1500, d: "green", who: "alex",
      note: "an old access skid road on the Rainbow-Sproat flank, Whistler, ridden as an easy MTB climbing trail" },
    // alex's own unofficial trails are listed by nh (nameHash of the lower-case name), not by name, so this public file
    // doesn't hand out a list of locals' hidden trails (go-public item 8, 2026-11-03). Only friends see them (index.html).
    { nh: "py1ud6", c: [50.31, -122.816], r: 1500, who: "alex", unoff: "alex, who rides it, says it's an unofficial trail" },
    { nh: "1gilxce", c: [50.326, -122.843], r: 1500, who: "alex", unoff: "alex, who rides it, says it's an unofficial trail" },
    { ids: [1105675082], c: [50.309, -122.942], r: 2000, who: "alex", named: "Hidden Peak Trail",
      note: "the unnamed AlpX black descent, Pemberton (its old_name is Hidden Peak Trail), which joins the Hidden Peak Trail climb" },
    { nh: "11sddb2", c: [50.322, -122.83], r: 1500, who: "alex", unoff: "alex, who rides it, says it's an unofficial trail" },
    { nh: "1upaj0r", c: [50.176, -122.915], r: 1500, who: "alex", unoff: "alex, who rides it, says it's an unofficial trail" },
    // One OpenStreetMap mapper (tresspasserlover69, 2026-10-07 to 14) maps new unsanctioned lines as bike paths (highway=cycleway,
    // bicycle=designated), which reads as official, and removed informal=yes from older ones. Their edits: "added sick new line",
    // "added death line", "fun freeride line built for trolldom".
    { ids: [1228978479, 1568299895, 1565717920, 1565717921, 1565717922], c: [50.315, -122.815], r: 3000, src: "OpenStreetMap edit history",
      url: "https://www.openstreetmap.org/user/tresspasserlover69/history", unoff: "A mapper drew this new, unsanctioned line as a bike path (bicycle=designated), which made it look official; it isn't.", note: "three new lines, Pemberton" },
    { ids: [1568013247, 1568014331, 1568015037, 1568015906, 1568017673, 1568300627, 1568300903, 1565892823], c: [50.09, -122.95], r: 15000, src: "OpenStreetMap edit history",
      url: "https://www.openstreetmap.org/user/tresspasserlover69/history", unoff: "A mapper drew this new, unsanctioned line as a bike path (bicycle=designated), which made it look official; it isn't.", note: "new lines on Whistler and Fitzsimmons" },
    { ids: [1568302348, 1568302185], c: [49.92, -123.28], r: 5000, src: "OpenStreetMap edit history",
      url: "https://www.openstreetmap.org/user/tresspasserlover69/history", unoff: "A mapper drew this new, unsanctioned line as a bike path (bicycle=designated), which made it look official; it isn't.", note: "new lines in Paradise Valley, Squamish" },
    { name: "Bumble Bee", c: [49.731, -118.94], r: 2000, d: "green", src: "Big White Ski Resort, bike school page", url: "https://www.bigwhite.com/summer/mountain-biking/bike-school" },
    { name: "Pry Bar", c: [49.737, -118.928], r: 2000, d: "green", src: "Big White Ski Resort, bike school page", url: "https://www.bigwhite.com/summer/mountain-biking/bike-school" },
    { name: "Nessy", c: [49.732, -118.924], r: 2000, d: "green", src: "Big White Ski Resort, bike school page", url: "https://www.bigwhite.com/summer/mountain-biking/bike-school" },
    { name: "Bermslang", c: [49.73, -118.925], r: 2000, d: "blue", src: "Big White Ski Resort, bike school page", url: "https://www.bigwhite.com/summer/mountain-biking/bike-school" },
    { name: "Lightning Strike", c: [49.73, -118.932], r: 2000, d: "blue", src: "Big White Ski Resort, bike school page", url: "https://www.bigwhite.com/summer/mountain-biking/bike-school" },
    { name: "Ace of Spades", c: [49.733, -118.922], r: 2000, d: "blue", src: "Big White Ski Resort, bike school page", url: "https://www.bigwhite.com/summer/mountain-biking/bike-school" },
    { name: "Gecko", c: [49.737, -118.928], r: 2000, d: "blue", src: "Big White Ski Resort blog, 2024 trail improvements", url: "https://www.bigwhite.com/summer/explore-big-white/blog/mountain-biking/trail-improvements-24" },
    { name: "Squirts", c: [49.729, -118.919], r: 2000, d: "blue", src: "Big White Ski Resort blog, 2024 trail improvements", url: "https://www.bigwhite.com/summer/explore-big-white/blog/mountain-biking/trail-improvements-24" },
    { name: "Home Run", c: [49.725, -118.925], r: 2000, d: "green", src: "Mountain Biking BC, first visit to Big White bike park", url: "https://www.mountainbikingbc.ca/blog/your-first-visit-to-bcs-newest-lift-accessed-bike-park-in-big-white/" },
    { name: "It's So Easy", c: [49.723, -118.924], r: 2000, d: "green", src: "Mountain Biking BC, first visit to Big White bike park", url: "https://www.mountainbikingbc.ca/blog/your-first-visit-to-bcs-newest-lift-accessed-bike-park-in-big-white/" },
    { name: "Easy Steezy", c: [49.723, -118.926], r: 2000, d: "green", src: "Mountain Biking BC, first visit to Big White bike park", url: "https://www.mountainbikingbc.ca/blog/your-first-visit-to-bcs-newest-lift-accessed-bike-park-in-big-white/" },
    { name: "Dark Roast", c: [49.734, -118.926], r: 2000, d: "black", src: "Mountain Biking BC, Bike Parks BC road trip part 2", url: "https://www.mountainbikingbc.ca/blog/bike-parks-bc-road-trip-part-2-silverstar-and-big-white/" },
    { name: "Rocket Science", c: [49.724, -118.935], r: 2000, d: "dbl", src: "Big White Bike Park trail progression chart", url: "https://www.bigwhite.com/summer/bike-park-trail-map" },
    { name: "Black Mamba", c: [49.725, -118.922], r: 2000, d: "black", src: "Freehub, BC bike parks travel guide", url: "https://freehub.com/features/bc-bike-parks-travel-guide" },
    { name: "Shark Fin Soup", c: [49.725, -118.925], r: 2000, d: "blue", src: "Freehub, BC bike parks travel guide", url: "https://freehub.com/features/bc-bike-parks-travel-guide" },
    { name: "Rock Hammer", c: [49.737, -118.927], r: 2000, d: "black", src: "Big White Bike Park trail progression chart", url: "https://www.bigwhite.com/summer/bike-park-trail-map" },
    { name: "Bronco", c: [49.547, -119.533], r: 2000, d: "black", src: "Swagman ride guide on Visit Penticton, Three Blind Mice", url: "https://visitpenticton.com/swagmans-backyard-ride-guide-three-blind-mice-part-1-flow/" },
    { name: "High Pony", c: [49.553, -119.533], r: 2000, d: "blue", src: "Swagman ride guide on Visit Penticton, Three Blind Mice", url: "https://visitpenticton.com/swagmans-backyard-ride-guide-three-blind-mice-part-1-flow/" },
    { name: "Slabs", c: [49.556, -119.547], r: 2000, d: "black", src: "Swagman ride guide on Visit Penticton, Three Blind Mice", url: "https://visitpenticton.com/swagmans-backyard-ride-guide-three-blind-mice-part-1-flow/" },
    { name: "Fred", c: [49.563, -119.549], r: 2000, d: "blue", src: "Mountain Biking BC, something for everyone in Penticton", url: "https://www.mountainbikingbc.ca/blog/theres-something-for-everyone-in-penticton/" },
    { name: "Flow Coaster", c: [49.546, -119.553], r: 2000, d: "blue", src: "Mountain Biking BC, something for everyone in Penticton", url: "https://www.mountainbikingbc.ca/blog/theres-something-for-everyone-in-penticton/" },
    { name: "Test of Humanity", c: [49.597, -119.699], r: 2000, d: "blue", src: "Summerland tourism, best trails for experienced riders", url: "https://summerland.com/articles/biking-bliss-summerlands-best-mountain-trails-for-experienced-riders/" },
    { name: "Chief William XC", c: [52.14, -122.054], r: 2000, d: "blue", src: "First Journey Trails, Chief William XC", url: "https://firstjourneytrails.com/trail/chief-william-xc/" },
    { name: "Fox Fire", c: [52.14, -122.106], r: 2000, d: "green", src: "Explore Cariboo, mountain biking", url: "https://explorecariboo.com/mountain-biking/" },
    { name: "Shuttle Bunny", c: [52.157, -122.132], r: 2000, d: "green", src: "Explore Cariboo, mountain biking", url: "https://explorecariboo.com/mountain-biking/" },
    { name: "Loose Moose", c: [52.133, -122.081], r: 2000, d: "blue", src: "Williams Lake Tribune, 2022 trail opening", url: "https://wltribune.com/2022/06/17/mountain-bike-trail-grand-opening-event-draws-a-crowd-to-williams-lake/" },
    { name: "Westlake Trail", c: [49.045, -118.245], r: 2000, d: "black", src: "Christina Lake tourism, Westlake Trail", url: "https://christinalake.ca/westlake-trail-tnt/" },
    { name: "Upper Harpold", c: [49.049, -118.416], r: 2000, d: "blue", src: "Discover Grand Forks, mountain biking", url: "https://discovergrandforks.ca/news/why-grand-forks-bc-is-the-best-hidden-gem-for-mountain-biking-adventures/" },
    { name: "Lower Harpold", c: [49.044, -118.43], r: 2000, d: "blue", src: "Discover Grand Forks, mountain biking", url: "https://discovergrandforks.ca/news/why-grand-forks-bc-is-the-best-hidden-gem-for-mountain-biking-adventures/" },
    { name: "Phat Bastard", c: [49.511, -115.086], r: 2000, d: "black", src: "Sacred Rides, Fernie top 10 trails", url: "https://sacredrides.com/fernie-mountain-biking-the-top-10-trails/" },
    { name: "Red Sonja", c: [49.51, -115.084], r: 2000, d: "black", src: "Sacred Rides, Fernie top 10 trails", url: "https://sacredrides.com/fernie-mountain-biking-the-top-10-trails/" },
    { name: "Old Goat", c: [49.481, -115.106], r: 2000, d: "blue", src: "Sacred Rides, Fernie top 10 trails", url: "https://sacredrides.com/fernie-mountain-biking-the-top-10-trails/" },
    { name: "Academy Trail", c: [49.325, -122.852], r: 2000, src: "Singletracks, Eagle Mountain trails", url: "https://www.singletracks.com/bike-trails/lower-eagle-bluff/" },
    { name: "Academy Trail Bike Route", c: [49.334, -122.854], r: 2000, src: "Singletracks, Eagle Mountain trails", url: "https://www.singletracks.com/bike-trails/lower-eagle-bluff/" },
    { name: "Eagle Bluff Trail", c: [49.323, -122.849], r: 2000, src: "Singletracks, Eagle Mountain trails", url: "https://www.singletracks.com/bike-trails/lower-eagle-bluff/" },
    { name: "Eagle Bluff North Trail", c: [49.326, -122.846], r: 2000, src: "Singletracks, Eagle Mountain trails", url: "https://www.singletracks.com/bike-trails/lower-eagle-bluff/" },
    { name: "Eagle Bluff South", c: [49.321, -122.843], r: 2000, src: "Singletracks, Eagle Mountain trails", url: "https://www.singletracks.com/bike-trails/lower-eagle-bluff/" },
    { name: "Riders of Rohan", c: [51.072, -115.395], r: 2000, src: "Alberta Parks trail report, Riders of Rohan", url: "https://www.albertaparks.ca/parks/kananaskis/kananaskis-country/advisories-and-public-safety/trail-reports/canmore-and-area/riders-of-rohan/" },
    { name: "Highline Trail", c: [51.06, -115.362], r: 2000, src: "The Banff Blog, Canmore biking", url: "https://thebanffblog.com/canmore-biking/" },
    { name: "Highline East Connector", c: [51.065, -115.362], r: 2000, src: "The Banff Blog, Canmore biking", url: "https://thebanffblog.com/canmore-biking/" },
    { name: "Highline West Connector", c: [51.071, -115.381], r: 2000, src: "The Banff Blog, Canmore biking", url: "https://thebanffblog.com/canmore-biking/" },
    { name: "Highline West End", c: [51.073, -115.394], r: 2000, src: "The Banff Blog, Canmore biking", url: "https://thebanffblog.com/canmore-biking/" },
    { name: "Reclaimer Trail", c: [51.082, -115.402], r: 2000, d: "black", src: "The Banff Blog, Canmore biking", url: "https://thebanffblog.com/canmore-biking/" },
    { name: "Apex Trail", c: [49.906, -119.489], r: 2000, src: "Tourism Kelowna, the Knox network", url: "https://www.tourismkelowna.com/blog/stories/post/mountain-biking-in-kelowna-a-close-look-at-the-knox-network/" },
    { name: "Kathleen Lake Loop Trail", c: [49.905, -119.471], r: 2000, src: "Tourism Kelowna, the Knox network", url: "https://www.tourismkelowna.com/blog/stories/post/mountain-biking-in-kelowna-a-close-look-at-the-knox-network/" },
    { name: "Gear Jammer Connector", c: [49.276, -122.904], r: 2000, src: "Komoot, Burnaby Mountain Gearjammer", url: "https://www.komoot.com/smarttour/31037183" },
    // Rose Valley, West Kelowna (alex chose 2026-12-12 to mark these unofficial): the Mountain Bikers of the Central Okanagan
    // call the network multi-use and unsanctioned. Listed by way id and nh, never by name; levels from MTB Project trail pages.
    { ids: [449606996], c: [49.8957, -119.5752], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7007227", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "aol17c", c: [49.8957, -119.5752], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7007227", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449612669, 1050620362], c: [49.8827, -119.5788], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7013410", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449587077, 1108829321], c: [49.8886, -119.5685], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7013412", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "eka00i", c: [49.8886, -119.5685], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7013412", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449587079], c: [49.9031, -119.5581], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7013414", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449754651], c: [49.9031, -119.5537], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7016777", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "mveix5", c: [49.9031, -119.5537], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7016777", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449588897], c: [49.8828, -119.5729], r: 1500, d: "black", src: "MTB Project, Rose Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/7050772", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1bzku50", c: [49.8828, -119.5729], r: 1500, d: "black", src: "MTB Project, Rose Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/7050772", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449587084], c: [49.8939, -119.5633], r: 1500, d: "black", src: "MTB Project, Rose Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/7013407", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449588894], c: [49.8999, -119.5705], r: 1500, d: "black", src: "MTB Project, Rose Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/7050770", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "15yy77a", c: [49.8999, -119.5705], r: 1500, d: "black", src: "MTB Project, Rose Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/7050770", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449587080], c: [49.8937, -119.5611], r: 1500, d: "black", src: "MTB Project, Rose Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/7050771", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "b2hmqe", c: [49.8937, -119.5611], r: 1500, d: "black", src: "MTB Project, Rose Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/7050771", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449588898], c: [49.8972, -119.5590], r: 1500, d: "black", src: "MTB Project, Rose Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/7013408", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "ae1ugl", c: [49.8972, -119.5590], r: 1500, d: "black", src: "MTB Project, Rose Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/7013408", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449588895, 449741149, 449754650, 449754652], c: [49.9116, -119.5622], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7013413", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449587081, 449587083, 1013826840], c: [49.8840, -119.5627], r: 1500, d: "blue", src: "MTB Project, Rose Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/7013406", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [213641457, 213641475, 213641478, 364043306, 364043308, 364043309, 449587076, 449588896, 449588899, 449612668, 449741151, 449741168, 449741178, 449754647, 449754648, 449754649, 449754653, 449754656, 449754660, 449754662, 449754663, 449754664, 450491554, 450491555, 450491558, 450491561, 450491565, 450491566, 450493322, 450848406, 650931613, 650931616, 650931618, 650931622, 684962421, 684962422, 684962423, 684962424, 684962426, 961661967, 965653095, 965653097, 965653098, 965653099, 965653100, 965653101, 965653102, 965653103, 965653756, 965653758, 965670795, 965670799, 965670800, 965677809, 965677810, 965677811, 965677812, 965677814, 965677815, 965677818, 965677820, 965677821, 965679210, 965679211, 967109188, 967110496, 967110498, 967110499, 967110500, 967110501, 972681187, 972681188, 972682171, 972682172, 972682174, 973317203, 973317204, 973317205, 975881360, 977982609, 978001905, 978481149, 978481150, 978481152, 978481153, 978481154, 978481155, 978481156, 980650794, 980778845, 980778847, 980978901, 980978902, 980978903, 980978904, 980978908, 980978909, 980978910, 980978911, 981384516, 981384517, 981384518, 981384519, 981384520, 981384521, 981384523, 981384524, 981384525, 981384526, 981390852, 987533772, 987533773, 987533776, 987533778, 987533779, 987533780, 991342376, 991342377, 991342378, 991342379, 991342380, 991342383, 991342387, 991814531, 991814532, 996159254, 996159256, 996159257, 996159258, 996159259, 998010297, 998010298, 998010299, 998010300, 1000646690, 1000646691, 1007922131, 1007922132, 1011830378, 1011831387, 1013826843, 1044595909, 1044595912, 1044595915, 1046916833, 1046916834, 1046916837, 1047219029, 1047219030, 1047219031, 1050620363, 1050620364, 1061542130, 1061542131, 1061542132, 1061542133, 1061543790, 1061543791, 1061543792, 1061543797, 1061544316, 1061544317, 1063001859, 1075902238, 1075902239, 1089324315, 1089324320, 1089324321, 1089324322, 1093010357, 1093010358, 1093010359, 1093010360, 1093937224, 1093937230, 1093987742, 1093987743, 1093987745, 1093987746, 1093987748, 1093987749, 1093987750, 1093987751, 1093987753, 1093987754, 1093987757, 1094570016, 1096436546, 1096834510, 1096834511, 1096834512, 1096834513, 1100957937, 1100957938, 1100957939, 1101549021, 1101549022, 1101583133, 1101583134, 1101583136, 1101583137, 1101583141, 1101809806, 1103084041, 1103669914, 1103676656, 1103676657, 1103676658, 1108829322, 1108829323, 1117974856, 1173712121, 1176432799, 1176625449, 1215467080, 1391260401, 1391260889, 1436826250, 1436826251, 1436826253, 1501219140, 1501219141, 1501219142, 1501219143, 1502123841, 1502133829, 1527655642, 1535279904], c: [49.894, -119.565], r: 4000,
      src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley",
      unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "unsanctioned trails, Rose Valley, West Kelowna" },
    { nh: "12iem2l", c: [49.8818, -119.5738], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "qvc3en", c: [49.9070, -119.5510], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "lv5zvz", c: [49.8956, -119.5621], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "guex85", c: [49.9040, -119.5462], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1ecjcni", c: [49.8958, -119.5678], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "m41sm1", c: [49.9062, -119.5685], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "2vx54c", c: [49.8863, -119.5733], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "14vnvtl", c: [49.9072, -119.5483], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1n8lofj", c: [49.9036, -119.5501], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1vdo3do", c: [49.8887, -119.5771], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "rr0h07", c: [49.9000, -119.5588], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1rcke78", c: [49.8876, -119.5466], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1l60m8p", c: [49.8958, -119.5772], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "q8flt9", c: [49.9101, -119.5479], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "12raonj", c: [49.9016, -119.5454], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1qpxfkl", c: [49.8999, -119.5457], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1ijojli", c: [49.8995, -119.5739], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "9izgrq", c: [49.9156, -119.5557], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "oy21a1", c: [49.9006, -119.5438], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "gpungf", c: [49.8957, -119.5575], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "8dyl6p", c: [49.8825, -119.5718], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "16lfkqi", c: [49.8960, -119.5628], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1w7pdby", c: [49.9134, -119.5635], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "nputhy", c: [49.8980, -119.5431], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1ag5tet", c: [49.8778, -119.5758], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1hlu21w", c: [49.9030, -119.5465], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "4fokqh", c: [49.9137, -119.5600], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "op266o", c: [49.9074, -119.5455], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1qi8a1d", c: [49.9027, -119.5468], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "70vthb", c: [49.8819, -119.5778], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "15zrobe", c: [49.8808, -119.5797], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1tsfot0", c: [49.9113, -119.5480], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1o63tmc", c: [49.9132, -119.5489], r: 1500, src: "Mountain Bikers of the Central Okanagan, Rose Valley (2026)", url: "https://www.mtbco.ca/rosevalley", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { ids: [449741177], c: [49.8874, -119.5791], r: 1500, d: "dbl", src: "Tourism Kelowna, Kelowna's gnarliest trails (Sonya Looney)", url: "https://www.tourismkelowna.com/blog/post/kelownas-gnarliest-mountain-biking-trails/", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    { nh: "1xjhfmd", c: [49.8874, -119.5791], r: 1500, d: "dbl", src: "Tourism Kelowna, Kelowna's gnarliest trails (Sonya Looney)", url: "https://www.tourismkelowna.com/blog/post/kelownas-gnarliest-mountain-biking-trails/", unoff: "The Mountain Bikers of the Central Okanagan (MTBCO) call the Rose Valley trails multi-use and unsanctioned.", note: "an unsanctioned trail, Rose Valley, West Kelowna" },
    // Pemberton, Sunday data check 2026-12-13 (no grade in OpenStreetMap)
    { name: "Cream Puff", c: [50.3178, -122.7391], r: 1500, d: "black", src: "Village of Pemberton, Trail Standard (November 2014)", url: "https://www.pemberton.ca/public/download/files/323526" },
    // Roberts Creek (Sunshine Coast)
    { name: "Mach Chicken", c: [49.4475, -123.603], r: 1500, d: "black", src: "MTB Project, Roberts Creek trails (rated Difficult)", url: "https://www.mtbproject.com/directory/8020882/roberts-creek-gibson" },
    // Sea to Sky check against club and guide maps, 2026-11-04: trails with only a slope estimate
    { name: "Green Lake Loop", c: [50.147, -122.93], r: 2500, d: "blue", src: "MTB Project, Whistler (rated Intermediate)", url: "https://www.mtbproject.com/trail/7014305" },
    { name: "Train Wreck Trail", c: [50.08, -123.057], r: 1500, d: "blue", src: "MTB Project, Whistler (rated Intermediate)", url: "https://www.mtbproject.com/directory/8011397/whistler" },
    // Squamish, Pemberton and Kamloops check, 2026-11-21: trails with only a slope estimate, levels from the club's or
    // the tourism office's own pages
    { name: "Cardrona", c: [49.789, -123.102], r: 1500, d: "blue", src: "SORCA, about our trails (progressive blue, optional black jumps)", url: "https://www.sorca.ca/about-our-trails" },
    { name: "Miki's Extension", c: [49.787, -123.101], r: 1500, d: "blue", src: "SORCA, about our trails (progressive blue, optional black jumps)", url: "https://www.sorca.ca/about-our-trails" },
    // Squamish, Tourism Squamish trail pages, 2026-11-27: trails with only a slope estimate
    { name: "Father Side", c: [49.72, -123.12], r: 1500, d: "blue", src: "Tourism Squamish, Father Side trail page (Intermediate)", url: "https://www.exploresquamish.com/trails/fatherside/" },
    // Kamloops: the City's open trail data (Type III More Difficult, IV Very Difficult, as on its park maps; general park
    // levels, the same ones the Kenna Cartwright entries above use). Only trails OpenStreetMap has no level for.
    { name: "Beetle Bend", c: [50.675, -120.409], r: 1500, d: "blue", src: "City of Kamloops open data, trails (park level Type III, More Difficult)", url: "https://maps.kamloops.ca/arcgis/rest/services/OpenData/OpenDataParks/MapServer/13" },
    { name: "Old Man's Beard", c: [50.669, -120.393], r: 1500, d: "blue", src: "City of Kamloops open data, trails (park level Type III, More Difficult)", url: "https://maps.kamloops.ca/arcgis/rest/services/OpenData/OpenDataParks/MapServer/13" },
    { name: "Lower Doc Findlay Tr", c: [50.66, -120.375], r: 2000, d: "blue", src: "City of Kamloops open data, trails (park level Type III, More Difficult)", url: "https://maps.kamloops.ca/arcgis/rest/services/OpenData/OpenDataParks/MapServer/13" },
    { name: "Coyote Crossing", c: [50.663, -120.258], r: 2000, d: "black", src: "City of Kamloops open data, trails (park level Type IV, Very Difficult)", url: "https://maps.kamloops.ca/arcgis/rest/services/OpenData/OpenDataParks/MapServer/13" },
    { name: "Cucwéll", c: [50.741, -120.17], r: 2500, d: "green", src: "Tourism Kamloops, a guide to Kamloops' mountain bike networks (2024): 'green flow descent'", url: "https://www.tourismkamloops.com/blog/limitless-trails-a-guide-to-kamloops-diverse-mountain-bike-networks/" },
    // weekly audit, 2026-10-24: levels from tourism, club and town pages
    { name: "Rock & Roll", c: [50.088, -120.852], r: 2000, d: "black", src: "Mountain Biking BC, Merritt day trip (2017)", url: "https://www.mountainbikingbc.ca/blog/ultimate-day-trip-to-the-interiors-hidden-gem-in-merritt-british-columbia/" },
    { name: "Godey", c: [50.079, -120.748], r: 2000, d: "black", src: "Mountain Biking BC, Merritt day trip (2017)", url: "https://www.mountainbikingbc.ca/blog/ultimate-day-trip-to-the-interiors-hidden-gem-in-merritt-british-columbia/" },
    { name: "Deer Hunter", c: [50.082, -120.737], r: 2000, d: "blue", src: "Mountain Biking BC, Merritt day trip (2017)", url: "https://www.mountainbikingbc.ca/blog/ultimate-day-trip-to-the-interiors-hidden-gem-in-merritt-british-columbia/" },
    { name: "Ursa Major", c: [50.082, -120.74], r: 2000, d: "blue", src: "Mountain Biking BC, Merritt day trip (2017)", url: "https://www.mountainbikingbc.ca/blog/ultimate-day-trip-to-the-interiors-hidden-gem-in-merritt-british-columbia/" },
    { name: "Simpson Trail", c: [49.909, -119.479], r: 2000, d: "blue", src: "Tourism Kelowna, the Knox network", url: "https://www.tourismkelowna.com/blog/stories/post/mountain-biking-in-kelowna-a-close-look-at-the-knox-network/" },
    { name: "Shale Trail", c: [49.906, -119.485], r: 2000, d: "blue", src: "Tourism Kelowna, why Kelowna (Shale rated blue; black line is Shale Trail Direct)", url: "https://www.tourismkelowna.com/blog/stories/post/why-kelowna-should-be-your-next-mountain-biking-destination/" },
    { name: "Moose Knuckle", c: [49.771, -119.46], r: 2000, d: "blue", src: "Tourism Kelowna, the Gillard network", url: "https://www.tourismkelowna.com/blog/stories/post/mountain-biking-in-kelowna-a-close-look-at-the-gillard-network/" },
    { name: "Kerplop", c: [49.768, -119.465], r: 2000, d: "black", src: "Tourism Kelowna, the Gillard network", url: "https://www.tourismkelowna.com/blog/stories/post/mountain-biking-in-kelowna-a-close-look-at-the-gillard-network/" },
    { name: "Feel the Love", c: [49.865, -119.656], r: 2000, d: "black", src: "Tourism Kelowna, the Smith Creek network; Visit Westside agrees", url: "https://www.tourismkelowna.com/blog/stories/post/mountain-biking-in-kelowna-a-close-look-at-the-smith-creek-network/" },
    { name: "Kid Dyn-O-Myt", c: [49.873, -119.656], r: 2000, d: "blue", src: "Tourism Kelowna, the Smith Creek network (as 'Kid DinoMyt Descent')", url: "https://www.tourismkelowna.com/blog/stories/post/mountain-biking-in-kelowna-a-close-look-at-the-smith-creek-network/" },
    { name: "FOMO", c: [49.859, -119.66], r: 2000, d: "blue", src: "Visit Westside, Smith Creek intermediate rider's guide", url: "https://www.visitwestside.com/west-kelowna-smith-creek-trails-riders-guide/" },
    // fix list item 40 (2026-11-18): Crawford, from Kelowna.com's trail guide (only trails it gives a colour for)
    { name: "Lost Lake Loop", c: [49.806, -119.407], r: 1500, d: "blue", src: "Kelowna.com, Kelowna trails for every rider: '900 meters of blue singletrack'", url: "https://kelowna.com/articles/mountain-biking-adventures-in-kelowna-trails-for-every-rider" },
    { name: "Big Drop", c: [49.803, -119.431], r: 1500, d: "black", src: "Kelowna.com, Kelowna trails for every rider: 'short black diamond'", url: "https://kelowna.com/articles/mountain-biking-adventures-in-kelowna-trails-for-every-rider" },
    { name: "Vapour", c: [49.799, -119.418], r: 2000, d: "black", src: "KelownaNow, Biking the Okanagan guide by MTBCO", url: "https://www.kelownanow.com/watercooler/news/news/Biking_the_Okanagan/Biking_the_Okanagan_Guide_of_Where_to_Ride_1/" },
    // Trail data gaps (2026-12-12): MTB Project levels for trails that showed only the slope estimate (trail page checked:
    // same name, its start within 2.6 km). Combined levels (Easy/Intermediate, Intermediate/Difficult) are left out.
    { name: "Jumpingpound Loop", c: [51.0428, -114.749], r: 3000, d: "blue", src: "MTB Project, Jumpingpound (rated Intermediate)", url: "https://www.mtbproject.com/trail/5255017/jumpingpound-loop" },
    { name: "Old Shell Road", c: [50.952, -114.721], r: 3000, d: "blue", src: "MTB Project, West Bragg Creek (rated Intermediate)", url: "https://www.mtbproject.com/trail/7034693/old-shell-road" },
    { name: "Elbow Trail", c: [50.905, -114.684], r: 3000, d: "green", src: "MTB Project, West Bragg Creek, as 'Elbow' (rated Easy)", url: "https://www.mtbproject.com/trail/5288477/elbow" },
    { name: "Riverview", c: [50.866, -114.73], r: 3000, d: "blue", src: "MTB Project, Elbow Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/5319651/riverview" },
    { name: "Powderface Creek Trail", c: [50.865, -114.8], r: 3000, d: "black", src: "MTB Project, Elbow Valley (rated Difficult)", url: "https://www.mtbproject.com/trail/5303631/powderface-creek-trail" },
    { name: "Prairie Creek Trail", c: [50.868, -114.789], r: 3000, d: "blue", src: "MTB Project, Elbow Valley (rated Intermediate)", url: "https://www.mtbproject.com/trail/5305884/prairie-creek-trail" },
    { name: "Prairie View Trail", c: [51.05, -115.061], r: 3000, d: "black", src: "MTB Project, Barrier Lake (rated Difficult)", url: "https://www.mtbproject.com/trail/5306231/prairie-view-trail" },
    { name: "Benchlands Ridge", c: [51.091, -115.338], r: 3000, d: "green", src: "MTB Project, Canmore (rated Easy)", url: "https://www.mtbproject.com/trail/7064622/benchlands-ridge" },
    // Okanagan local sources (2026-11-27): Greater Vernon trail map levels for trails its shapes didn't match, Visit Penticton's
    // Swagman ride guides and Summerland.com. Ward 1 and Sourkraut: Visit Penticton's Skaha Bluffs guide rides them as bike trails.
    { name: "The Baconator", c: [50.262, -119.099], r: 1500, d: "black", src: "Greater Vernon trail map (Difficult)", url: "https://trails.tourismvernon.com/" },
    { name: "Blister's Sister", c: [50.175, -119.426], r: 1500, d: "blue", src: "Greater Vernon trail map (Blisters Sisters, Moderate)", url: "https://trails.tourismvernon.com/" },
    { name: "Home Run", c: [50.173, -119.431], r: 1500, d: "blue", src: "Greater Vernon trail map (Homerun, Moderate)", url: "https://trails.tourismvernon.com/" },
    { name: "Dagmal", c: [50.359, -119.093], r: 1500, d: "black", src: "Greater Vernon trail map (Dagamal, Difficult)", url: "https://trails.tourismvernon.com/" },
    { name: "Wedding Crashers", c: [49.554, -119.555], r: 1500, d: "black", src: "Swagman ride guide on Visit Penticton, Three Blind Mice part 2 (black diamond)", url: "https://visitpenticton.com/swagmans-backyard-ride-guide-three-blind-mice-part-2-tech/" },
    { name: "Roxy Roller", c: [49.608, -119.708], r: 1500, d: "black", src: "Summerland.com, mountain trails for experienced riders (Black Diamond)", url: "https://summerland.com/articles/biking-bliss-summerlands-best-mountain-trails-for-experienced-riders/" },
    { name: "Ward 1", c: [49.434, -119.554], r: 1500, src: "Swagman ride guide on Visit Penticton, Skaha Bluffs (Gillies Creek bike area)", url: "https://visitpenticton.com/swagmans-backyard-ride-guide-skaha-bluffs/" },
    { name: "Sourkraut", c: [49.437, -119.541], r: 1500, src: "Swagman ride guide on Visit Penticton, Skaha Bluffs (Gillies Creek bike area)", url: "https://visitpenticton.com/swagmans-backyard-ride-guide-skaha-bluffs/" },
    { name: "Silver Shack", c: [50.375, -119.03], r: 2000, d: "blue", src: "SilverStar 2025 Cross Country & Hiking trail map (PDF)", url: "https://cms.skisilverstar.com/sites/default/files/2025-05/2025_CrossCountryTrailMap.pdf" },
    { name: "SW Passage", c: [49.65, -116.008], r: 2000, d: "black", src: "City of Kimberley Adventure Trail Network Map (PDF): 'SW Passage Loop - Advanced'", url: "https://www.kimberley.ca/sites/default/files/Adventure%20Trail%20Network%20Map.pdf" },
    // weekly audit, 2026-10-31: Banff levels from Parks Canada (2024 brochure; Minnewanka and Stoney left out, sources disagree)
    { name: "Coastline", c: [51.197, -115.505], r: 2000, d: "blue", src: "Parks Canada, mountain biking trails in the Banff area (part of Tunnel Bench Loop)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "The Spine", c: [51.196, -115.533], r: 2000, d: "blue", src: "Parks Canada, mountain biking trails in the Banff area (part of Tunnel Bench Loop)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Teddy Bear's Picnic", c: [51.188, -115.509], r: 2000, d: "blue", src: "Parks Canada, mountain biking trails in the Banff area (part of Tunnel Bench Loop)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Don's Bypass", c: [51.189, -115.518], r: 2000, d: "blue", src: "Parks Canada, mountain biking trails in the Banff area (part of Tunnel Bench Loop)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Hoodoos", c: [51.19, -115.532], r: 2000, d: "blue", src: "Parks Canada, mountain biking trails in the Banff area (part of Hoodoos to Surprise Corner)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Tunnel Mountain Hoodoos Trail", c: [51.188, -115.518], r: 2000, d: "blue", src: "Parks Canada, mountain biking trails in the Banff area (part of Hoodoos to Surprise Corner)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Tunnel Mtn Hoodoos Trail", c: [51.169, -115.558], r: 2000, d: "blue", src: "Parks Canada, mountain biking trails in the Banff area (part of Hoodoos to Surprise Corner)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Head-to-Toe", c: [51.183, -115.508], r: 2000, d: "black", src: "Parks Canada, mountain biking trails in the Banff area (part of The Toe)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Wolf Skat Alley", c: [51.185, -115.501], r: 2000, d: "black", src: "Parks Canada, mountain biking trails in the Banff area (part of The Toe)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    { name: "Goat Creek Tr (TCT)", c: [51.154, -115.551], r: 2000, d: "green", src: "Parks Canada, mountain biking trails in the Banff area (part of Spray River and Goat Creek)", url: "https://parks.canada.ca/pn-np/ab/banff/activ/cyclisme-biking/velomontagne-mountainbiking/banff" },
    // Invermere, 2026-12-16: the Columbia Valley Cycling Society sent its trail names and ratings (Schedule A of its Recreation
    // Sites and Trails BC partnership: Swansea Mountain Bike Trails and Lillian Lake Trails). Names are OpenStreetMap's (the
    // club's own names are on the trail in data/trail-info.json). Mt Swansea Uptrack is one way on the map for the club's
    // Hiking/Uptrack, rated in two parts (lower blue, upper black), so it keeps its map level and its card gives both parts.
    // BSP and Upper Dirty Monkey are not mapped yet.
    { name: "Autobahn", c: [50.4975, -115.9516], r: 1500, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Gravy Train", c: [50.4875, -115.9523], r: 1500, d: "black", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Hula Girl", c: [50.4939, -115.9531], r: 1500, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Lower Dirty Monkey", c: [50.4935, -115.9515], r: 1500, d: "black", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Meat Grinder", c: [50.4846, -115.9501], r: 1500, d: "black", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "South Park", c: [50.4977, -115.945], r: 1500, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Steeps", c: [50.4991, -115.952], r: 1500, d: "black", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Booty Call", c: [50.505, -115.9514], r: 1500, d: "black", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Apple Pie", c: [50.5029, -116.0841], r: 800, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Arch Potential", c: [50.4999, -116.0903], r: 800, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Connector", c: [50.5144, -116.0759], r: 600, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Double B", c: [50.5127, -116.0781], r: 800, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Double D", c: [50.5096, -116.077], r: 800, d: "black", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Elevator", c: [50.5116, -116.0769], r: 600, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Filler Up", c: [50.5075, -116.0805], r: 800, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Kloosifier - Johnson Connector", c: [50.5152, -116.0744], r: 800, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Johnson Junior", c: [50.5019, -116.0866], r: 800, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Junior Johnson", c: [50.5019, -116.0866], r: 800, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Let it Flow", c: [50.5045, -116.078], r: 800, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Rock'n The Flume", c: [50.5046, -116.0902], r: 800, d: "black", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Along the Johnson", c: [50.5079, -116.0782], r: 1500, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Kloosifier", c: [50.5051, -116.0512], r: 800, d: "blue", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Twist And Shout", c: [50.5101, -116.0803], r: 800, d: "black", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    { name: "Workshop", c: [50.5042, -116.0889], r: 800, d: "black", src: "Columbia Valley Cycling Society (Recreation Sites and Trails BC rating, 2026)", url: "https://cvcs.ca/" },
    // fix list item 40 (2026-11-02): Princeton, from the China Ridge Trails Society's own trail sheet
    // fix list item 40 (2026-11-18): Smithers, from the Smithers Mountain Bike Association's own Bluff trail descriptions
    { name: "Penetralia", c: [54.768, -127.182], r: 1500, d: "blue", src: "Smithers Mountain Bike Association, Bluff trail descriptions: 'rated as a blue square'", url: "https://smithersmountainbike.ca/trails/the-bluff-recreation-site/" },
    { name: "Fireman Trail", c: [49.477, -120.568], r: 2000, d: "blue", src: "China Ridge Trails Society, Fireman's Trail sheet: 'intermediate'", url: "https://www.chinaridgetrails.com/_files/ugd/388108_3e0d995012a64b639dcafc19a315c19d.pdf" },
    // weekly audit, 2026-11-14: left-out paths that open sources call bike trails
    { name: "Horseshoe Loop", c: [51.0807, -115.3033], r: 2000, d: "blue", src: "The Banff Blog, Canmore biking", url: "https://thebanffblog.com/canmore-biking/" },
    { name: "Horse-shoe loop", c: [51.0807, -115.3033], r: 2000, d: "blue", src: "The Banff Blog, Canmore biking (Horseshoe Loop)", url: "https://thebanffblog.com/canmore-biking/" },
    { name: "Paddy's Flat Trail", c: [50.8717, -114.7183], r: 2000, src: "Alberta Parks, Elbow Valley trail report (open to bikes)", url: "https://albertaparks.ca/parks/kananaskis/kananaskis-country/advisories-public-safety/trail-reports/elbow-valley" },
    { name: "Blind Skier", c: [49.3633, -123.2], r: 2000, src: "NSMB.com forum, Cypress trail conditions", url: "https://nsmb.com/forum/forum/trail-conditions-6/topic/2018-cypress-trail-conditions-thread-130008/" },
    { name: "Richard Juryn Trail", c: [49.3382, -123.0054], r: 2000, d: "blue", src: "Georgia Straight, Juryn bike trail (LSCR)", url: "https://www.straight.com/article-321062/vancouver/juryn-bike-trail-gets-gear" },
    { name: "Decapitator", c: [49.3177, -122.826], r: 2000, src: "stevensong.com, Eagle Mountain trip report", url: "https://stevensong.com/eagle-mountain-buntzen" },
    // Kimberley Nature Park, weekly audit 2026-12-05: the Society's guide marks every trail hike-bike (only Talus says no bikes,
    // and the Eimer's Lake loop is for hikers); the Nordic Club trails are open to riders in summer (City of Kimberley map).
    { name: "Landsem", c: [49.667, -116.008], r: 1500, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Snowbird", c: [49.666, -116.005], r: 1500, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Snowbird By Pass", c: [49.663, -116.004], r: 600, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Musser's", c: [49.662, -116.007], r: 1000, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Mussers Plateua", c: [49.6695, -116.0228], r: 800, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Moose Hill", c: [49.666, -116.009], r: 800, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Trapline", c: [49.668, -116.007], r: 1000, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Spruce", c: [49.676, -116.008], r: 1200, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Richardson's", c: [49.663, -116.001], r: 800, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Richardson's Sidecut", c: [49.662, -116.004], r: 800, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Apache", c: [49.652, -115.993], r: 800, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Edge Trail", c: [49.66, -115.99], r: 800, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Suicide", c: [49.667, -115.99], r: 800, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Ponderosa", c: [49.669, -115.988], r: 800, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    { name: "Ponderosa Trail", c: [49.672, -115.986], r: 800, src: "the Kimberley Nature Park Society's 2023 trail guide", url: "https://www.kimberleynaturepark.ca/_files/ugd/2e36a1_78ef225128c1448fb64ba71ff26ffc3e.pdf" },
    // weekly audit, 2026-10-24: bike trails left out for a hiking grade or a gravel surface
    { name: "Easy Beaver", c: [49.482, -115.059], r: 2000, src: "Tourism Fernie", url: "https://elk.tourismfernie.com/activities/hiking-trails/easybeavertrail" },
    { name: "Marlu", c: [49.487, -115.055], r: 2000, src: "Tourism Fernie", url: "https://tourismfernie.com/activities/mountain-biking/trails" },
    { name: "Thaletel (Bike)", c: [49.162, -121.788], r: 2000, src: "Chilliwack Park Society", url: "https://chilliwackparksociety.ca/parks/lexw-qwo-m-park/" },
    { name: "Goldmine/Cabin Trail", c: [49.24, -122.421], r: 2000, src: "NSMB forum", url: "https://nsmb.com/forum/forum/trail-conditions-6/topic/maple-ridge-2016-conditions-1301/" },
    { name: "Ski Hill Climb", c: [49.684, -116.018], r: 2000, src: "Tourism Kimberley", url: "https://tourismkimberley.com/discover/blog/weve-gone-cross-country-getting-to-know-the-kimberley-nordic-club" },
    { name: "Mystery DH", c: [49.357, -123.181], r: 2000, src: "NSMBA", url: "https://nsmb.com/the-hub/NSMBA/did-you-dig-the-shore-this-spring/" },
    { name: "Sex Girl Connector", c: [49.353, -123.215], r: 2000, src: "Pinkbike", url: "https://www.pinkbike.com/video/308075/" },
    // Kootenays, Shuswap and Quebec (2026-12-23): levels from the park's, club's or region's own map or list, where OpenStreetMap has
    // none or a different one
    { name: "Spooner", c: [49.0653, -118.2477], r: 1000, d: "black", src: "Christina Lake visitor site (ChristinaLake.ca)", url: "https://christinalake.ca/visit_us/hiking/trails/" },
    { name: "Windy Bluff Trail", c: [49.5319, -115.7133], r: 1000, d: "black", src: "Cranbrook Community Forest Society", url: "https://www.cranbrookcommunityforest.com/maps" },
    { name: "Juniper Lane", c: [49.522, -115.7238], r: 1000, d: "green", src: "Cranbrook Community Forest Society", url: "https://www.cranbrookcommunityforest.com/maps" },
    { name: "Merry Creek Trail", c: [49.3065, -117.6848], r: 1000, d: "green", src: "Destination Castlegar", url: "https://www.destinationcastlegar.com/out-about/top-mountain-bike-trails-castlegar/" },
    { name: "Climb Trail", c: [50.6931, -119.2014], r: 1000, d: "blue", src: "Columbia Shuswap Regional District, South Canoe trail map (July 2026)", url: "https://apps.csrd.bc.ca/maps/trails/SalmonArmArea/SouthCanoe.pdf" },
    { name: "Hemlock Glide", c: [50.7486, -119.1598], r: 1000, d: "blue", src: "Columbia Shuswap Regional District, Rubberhead trail map (May 2025)", url: "https://apps.csrd.bc.ca/maps/trails/SalmonArmArea/Rubberhead.pdf" },
    { name: "Balasi", c: [45.382, -71.91], r: 1000, d: "blue", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "Chicane", c: [45.3839, -71.9096], r: 1000, d: "blue", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "La montée magique", c: [45.3839, -71.91], r: 1000, d: "green", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "Léandre", c: [45.3819, -71.9137], r: 1000, d: "black", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "Wistiti", c: [45.3792, -71.9137], r: 1000, d: "blue", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "Vieux Genoux", c: [45.382, -71.9145], r: 1000, d: "blue", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "L'Épingle", c: [45.3841, -71.9137], r: 1000, d: "black", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "Passe-Montagne", c: [45.3803, -71.908], r: 1000, d: "green", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "Pumptrack", c: [45.3826, -71.9102], r: 1000, d: "blue", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "Zigzagzoulou", c: [45.3811, -71.9177], r: 1000, d: "green", src: "Parc du Mont-Bellevue, trail map (February 2025)", url: "https://www.parcmontbellevue.com/wp-content/uploads/2025/11/Carte-MontBellevue_sentier-Printemps-24-02-2025-Generale_HR.pdf" },
    { name: "19 - Troll", c: [45.081, -71.551], r: 1100, d: "green", src: "Circuits Frontières, Forêt Hereford map (August 2025)", url: "https://circuitsfrontieres.com/wp-content/uploads/2025/08/Carte-velo-17x11-2025.pdf" },
    { name: "25 - Maîtrise", c: [45.0829, -71.5952], r: 1000, d: "black", src: "Circuits Frontières, Forêt Hereford map (August 2025)", url: "https://circuitsfrontieres.com/wp-content/uploads/2025/08/Carte-velo-17x11-2025.pdf" },
    { name: "34 - La Relève", c: [45.0789, -71.5059], r: 1000, d: "green", src: "Circuits Frontières, Forêt Hereford map (August 2025)", url: "https://circuitsfrontieres.com/wp-content/uploads/2025/08/Carte-velo-17x11-2025.pdf" },
    { name: "35 - La Grange", c: [45.0615, -71.5056], r: 1100, d: "blue", src: "Circuits Frontières, Forêt Hereford map (August 2025)", url: "https://circuitsfrontieres.com/wp-content/uploads/2025/08/Carte-velo-17x11-2025.pdf" },
    { name: "Pètepisrépète", c: [46.9869, -71.4085], r: 1000, d: "green", src: "Empire 47, summer trail map (2026)", url: "https://www.empire47.com/wp-content/uploads/2026/09/Empire-47-Summer-Map-2026-Mtb_Pedestre-16x20-1.pdf" },
    { name: "Halte-Rivière", c: [46.9935, -71.4116], r: 1000, d: "green", src: "Empire 47, summer trail map (2026)", url: "https://www.empire47.com/wp-content/uploads/2026/09/Empire-47-Summer-Map-2026-Mtb_Pedestre-16x20-1.pdf" },
    { name: "Queue de castor", c: [46.9855, -71.4067], r: 1000, d: "green", src: "Empire 47, summer trail map (2026)", url: "https://www.empire47.com/wp-content/uploads/2026/09/Empire-47-Summer-Map-2026-Mtb_Pedestre-16x20-1.pdf" },
    { name: "Montée de Lait", c: [46.9791, -71.4102], r: 1000, d: "black", src: "Empire 47, summer trail map (2026)", url: "https://www.empire47.com/wp-content/uploads/2026/09/Empire-47-Summer-Map-2026-Mtb_Pedestre-16x20-1.pdf" },
    { name: "Nanaimo", c: [46.9763, -71.3987], r: 1000, d: "black", src: "Empire 47, summer trail map (2026)", url: "https://www.empire47.com/wp-content/uploads/2026/09/Empire-47-Summer-Map-2026-Mtb_Pedestre-16x20-1.pdf" },
    { name: "Wifi", c: [46.9761, -71.4093], r: 1200, d: "black", src: "Empire 47, summer trail map (2026)", url: "https://www.empire47.com/wp-content/uploads/2026/09/Empire-47-Summer-Map-2026-Mtb_Pedestre-16x20-1.pdf" },
    { name: "La Tourilli", c: [46.9094, -71.8085], r: 1000, d: "black", src: "Vallée Bras-du-Nord, Saint-Raymond sector map (2024)", url: "https://valleebrasdunord.com/wp-content/uploads/2025/03/Carte-St-Ray-tempo-2024-MR.pdf" },
    { name: "Gévu Gézu", c: [46.906, -71.8063], r: 1000, d: "dbl", src: "Vallée Bras-du-Nord, Saint-Raymond sector map (2024)", url: "https://valleebrasdunord.com/wp-content/uploads/2025/03/Carte-St-Ray-tempo-2024-MR.pdf" },
    { name: "Traversier", c: [47.2924, -70.6], r: 1000, d: "blue", src: "Le Massif de Charlevoix, trail map (2024)", url: "https://www.lemassif.com/sites/default/files/2024-08/P-7673-Massif-Carte-2024-24x24-RANDO-VELO-WEB-LEGER.pdf" },
    // Quebec (2026-12-25): levels from the park's or town's own map or list, where OpenStreetMap has none or a different one
    { name: "Terminator", c: [47.3443, -70.0211], r: 1000, d: "black", src: "Boisé Beaupré, La Pocatière, trail map (2026)", url: "https://www.bassaintlaurent.ca/app/uploads/2026/03/Carte_BoiseBeaupre_2026.pdf" },
    { name: "Comète", c: [47.3422, -70.0193], r: 1000, d: "green", src: "Boisé Beaupré, La Pocatière, trail map (2026)", url: "https://www.bassaintlaurent.ca/app/uploads/2026/03/Carte_BoiseBeaupre_2026.pdf" },
    { name: "Green Machine", c: [47.3447, -70.0232], r: 1000, d: "green", src: "Boisé Beaupré, La Pocatière, trail map (2026)", url: "https://www.bassaintlaurent.ca/app/uploads/2026/03/Carte_BoiseBeaupre_2026.pdf" },
    { name: "Ancienne", c: [47.3405, -70.0211], r: 1000, d: "blue", src: "Boisé Beaupré, La Pocatière, trail map (2026)", url: "https://www.bassaintlaurent.ca/app/uploads/2026/03/Carte_BoiseBeaupre_2026.pdf" },
    { name: "Joker", c: [47.3383, -70.0192], r: 1100, d: "blue", src: "Boisé Beaupré, La Pocatière, trail map (2026)", url: "https://www.bassaintlaurent.ca/app/uploads/2026/03/Carte_BoiseBeaupre_2026.pdf" },
    { name: "Furtive", c: [47.3401, -70.0192], r: 1000, d: "black", src: "Boisé Beaupré, La Pocatière, trail map (2026)", url: "https://www.bassaintlaurent.ca/app/uploads/2026/03/Carte_BoiseBeaupre_2026.pdf" },
    { name: "Fury", c: [47.3401, -70.0191], r: 1000, d: "black", src: "Boisé Beaupré, La Pocatière, trail map (2026)", url: "https://www.bassaintlaurent.ca/app/uploads/2026/03/Carte_BoiseBeaupre_2026.pdf" },
    { name: "La Croix", c: [46.0375, -71.9018], r: 1000, d: "black", src: "Ville de Victoriaville, Mont Arthabaska mountain bike map (June 2025)", url: "https://d16k40le270owi.cloudfront.net/CRV/Carte-Estivale-V%C3%A9lo-de-montagne-2025-06-13-1.pdf" },
    { name: "La Courailleuse #2", c: [46.8234, -71.4898], r: 1300, d: "blue", src: "Ville de Québec, Mont-Bélair mountain bike map", url: "https://www.ville.quebec.qc.ca/citoyens/loisirs_sports/parcs/base_plein_air_decouverte/docs/sentier_velomontagne_montbelair.pdf" },
    { name: "La Fougueuse #3", c: [46.8218, -71.4892], r: 1100, d: "blue", src: "Ville de Québec, Mont-Bélair mountain bike map", url: "https://www.ville.quebec.qc.ca/citoyens/loisirs_sports/parcs/base_plein_air_decouverte/docs/sentier_velomontagne_montbelair.pdf" },
    { name: "Coupe de Roche", c: [48.1551, -66.1096], r: 2200, d: "black", src: "Parc régional du Mont-Saint-Joseph, trail list", url: "https://montsaintjoseph.com/activites/plein-air/liste-des-sentiers/" },
    { name: "Le Trait carré", c: [48.1547, -66.1005], r: 1500, d: "black", src: "Parc régional du Mont-Saint-Joseph, trail list", url: "https://montsaintjoseph.com/activites/plein-air/liste-des-sentiers/" },
    { name: "Le Valentin", c: [48.148, -66.0981], r: 1500, d: "black", src: "Parc régional du Mont-Saint-Joseph, trail list", url: "https://montsaintjoseph.com/activites/plein-air/liste-des-sentiers/" },
    { name: "Pic Poc", c: [48.1307, -66.1337], r: 1100, d: "blue", src: "Parc régional du Mont-Saint-Joseph, trail list", url: "https://montsaintjoseph.com/activites/plein-air/liste-des-sentiers/" },
    // Kaslo (2026-12-23): 11 trails the area's own 2026 trail map (Visit Kaslo, KORTS) marks "Unsanctioned". Listed by way id and nh, never by
    // name; names that are also common words are by way id only (see Vancouver Island above). The map's other trails keep their status.
    { ids: [649413195, 649413204, 649413236, 649413244, 649413255, 649413259, 702295381, 1210896418, 1267241169, 1267241170, 1267241171, 1273980836, 1276283444, 1276283445, 1391200118, 1395089611], c: [49.913, -116.932], r: 5000, src: "Visit Kaslo and Kaslo Outdoor Recreation and Trails Society, area trail maps (2026)", url: "https://www.korts.ca/VisitKasloMap2026.pdf", unoff: "The Kaslo area trail map (2026) marks this trail as unsanctioned.", note: "unsanctioned trails, Kaslo" },
    { nh: "rtxwpy", c: [49.9266, -116.8988], r: 1500, src: "Visit Kaslo and Kaslo Outdoor Recreation and Trails Society, area trail maps (2026)", url: "https://www.korts.ca/VisitKasloMap2026.pdf", unoff: "The Kaslo area trail map (2026) marks this trail as unsanctioned.", note: "an unsanctioned trail, Kaslo" },
    { nh: "kcmd1q", c: [49.909, -116.9607], r: 1500, src: "Visit Kaslo and Kaslo Outdoor Recreation and Trails Society, area trail maps (2026)", url: "https://www.korts.ca/VisitKasloMap2026.pdf", unoff: "The Kaslo area trail map (2026) marks this trail as unsanctioned.", note: "an unsanctioned trail, Kaslo" },
    { nh: "quz7j2", c: [49.9057, -116.9604], r: 1500, src: "Visit Kaslo and Kaslo Outdoor Recreation and Trails Society, area trail maps (2026)", url: "https://www.korts.ca/VisitKasloMap2026.pdf", unoff: "The Kaslo area trail map (2026) marks this trail as unsanctioned.", note: "an unsanctioned trail, Kaslo" },
    { nh: "gfvzh0", c: [49.9028, -116.9528], r: 1500, src: "Visit Kaslo and Kaslo Outdoor Recreation and Trails Society, area trail maps (2026)", url: "https://www.korts.ca/VisitKasloMap2026.pdf", unoff: "The Kaslo area trail map (2026) marks this trail as unsanctioned.", note: "an unsanctioned trail, Kaslo" },
    { nh: "188r92y", c: [49.885, -116.9331], r: 1500, src: "Visit Kaslo and Kaslo Outdoor Recreation and Trails Society, area trail maps (2026)", url: "https://www.korts.ca/VisitKasloMap2026.pdf", unoff: "The Kaslo area trail map (2026) marks this trail as unsanctioned.", note: "an unsanctioned trail, Kaslo" },
    { nh: "v1wlaj", c: [49.9009, -116.9686], r: 1500, src: "Visit Kaslo and Kaslo Outdoor Recreation and Trails Society, area trail maps (2026)", url: "https://www.korts.ca/VisitKasloMap2026.pdf", unoff: "The Kaslo area trail map (2026) marks this trail as unsanctioned.", note: "an unsanctioned trail, Kaslo" },
  ];
  // HAND by way id and by lower-case name (in list order), so each trail is a lookup, not a walk through the whole list:
  // every loaded trail is checked when the app opens.
  // nameHash: FNV-1a of the lower-case name, base 36 (for the nh entries; scripts/build-mtb.mjs has the same).
  const nameHash = (s) => { let h = 0x811c9dc5; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
  let handById = null, handByName = null;
  function handIndex() {
    handById = new Map(); handByName = new Map();
    HAND.forEach((h) => {
      (h.ids || []).forEach((n) => { if (!handById.has(n)) handById.set(n, h); });
      const k = h.name ? h.name.toLowerCase() : h.nh ? "#" + h.nh : null;
      if (k) { if (!handByName.has(k)) handByName.set(k, []); handByName.get(k).push(h); }
    });
  }
  function handOf(geom, tags, id) {
    if (!handById) handIndex();
    const n = Number(String(id || "").replace(/^\D+/, ""));
    if (n) { const h = handById.get(n); if (h) return h; }
    const name = ((tags && (tags.name || tags["tf:name"])) || "").toLowerCase(), mid = geom && geom[geom.length >> 1];
    if (!name || !mid) return null;
    const h = (handByName.get(name) || handByName.get("#" + nameHash(name)) || []).find((h) =>
      Math.hypot((mid[0] - h.c[0]) * 110540, (mid[1] - h.c[1]) * 111320 * Math.cos((h.c[0] * Math.PI) / 180)) <= h.r);
    return h || null;
  }
  // { mtb, off, unoff, named }: why the trail counts as an MTB trail, as official and as unofficial (null when not), the trail
  // an unnamed piece belongs to (null when none), or null when it isn't listed.
  function hand(geom, tags, id) {
    const h = handOf(geom, tags, id);
    if (!h) return null;
    const unoff = h.unoff || null, named = h.named || null;
    if (!h.who) return { mtb: h.unoff ? "mapped as a mountain bike line" : `${h.src} calls it a mountain bike trail`, off: null, unoff, named };
    return { mtb: `${h.who}, who rides it, says it's a mountain bike trail`, off: h.off ? `${h.who}, who rides it, says it's an official trail` : null, unoff, named };
  }

  // Best rating known now: a rider's own rating, official open data, riders' grades in the app, then the same trail, then an estimate.
  function rate(id, geom, tags) {
    const h = handOf(geom, tags, id);
    const mapped = tags && (tags["mtb:scale:imba"] != null || tags["mtb:scale"] != null) ? " OpenStreetMap rates it differently." : " It has no rating on OpenStreetMap yet.";
    if (h && h.d) return { d: h.d, src: "hand", why: h.who ? `Rated ${LEVEL[h.d]} by ${h.who}, who rides it: ${h.note}.${mapped}`
      : `Rated ${LEVEL[h.d]} by ${h.src}.${mapped}` };
    const o = official(geom, tags && (tags.name || tags["tf:name"]));
    if (o) return o;
    const g = window.tfGrades ? window.tfGrades.rating(id, mapped) : null;   // what riders say in the app (grades.js)
    if (g) return g;
    const w = osm && id && osm[id];
    if (w && w[1] === "same") return { d: w[0], src: "same", why: `From the rated part of ${w[2] ? `“${w[2]}”` : "the same trail"} it joins on OpenStreetMap; this piece has no rating of its own.` };
    if (id && est.has(id)) return est.get(id);
    if (w && w[1] === "est") return { d: w[0], src: "est", why: estWhy(String(w[2]).split(",")[0]) };
    return null;
  }

  window.tfRatings = { rate, hand, estimate, load, ready: osmReady, onChange: (fn) => listeners.push(fn), changed: () => fire(null) };   // changed(): riders' grades arrived (grades.js)
})();
