// Skyline match for photo find (photo-find.js): where a picture with mountains against the sky could have been taken.
// read(canvas): the line where the sky meets the mountains, column by column (null when the picture has no clear sky
// over mountains). place(sky, points): for each trail point, the skyline the terrain would show from there (elevation
// tiles, the same ones photo-find.js uses), and how well the picture's skyline fits it at the best heading and lens
// width. The best fits are where the picture may have been taken: an estimate from terrain heights (about 100 m a
// pixel), never proof. 2026-11-19: a Cream Puff (Pemberton) picture the AI placed 3 km off fit best right on its ridge.
// 2026-12-17, measured on 196 geotagged mountain photos from Sea to Sky and the Rockies: the old reader stopped at the
// first cloud (40 of 76 skylines read were clouds), and the old score favoured rugged spots over the real one. Now the
// skyline is the best path from left to right between sky above and land below (clouds count as sky, a hazy blue far
// ridge doesn't), the camera is taken as roughly level, and spots are compared by the misfit alone. Even so, the best
// fit was within 1 km of where the photo was taken for only about 1 in 20: 100 m terrain heights can't tell most
// spots apart, so photo-find.js uses it as a small hint, never to place a picture.
(function () {
  "use strict";
  const DEM = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  const Z = 10;               // about 100 m a pixel: enough for ridges a few km away and more
  const VIEW = 35000;         // how far the skyline is looked for (m)
  const NEAR = 200;           // the nearest ground counted (m): the rider's own rock and trees are not the skyline
  const DS = (() => { const n = 64, out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = NEAR * (VIEW / NEAR) ** (i / (n - 1)); return out; })();
  const DS_FINE = (() => { const n = 160, out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = NEAR * (VIEW / NEAR) ** (i / (n - 1)); return out; })();
  const EARTH = 6371000, REFRACT = 0.87;
  const FOVS = [45, 55, 65, 75, 85, 95];   // lens widths tried (degrees across the picture): phones to action cameras
  const deg = 180 / Math.PI;
  const PITCH = 12;             // a camera held up or down more than this (degrees) is less likely
  const DARK = 0.9;             // blue this much darker than the sky above it in the column: a far ridge in the haze

  // ---------- the picture's skyline ----------
  // Blue sky only (an overcast sky and snow look alike). Small things in the sky (an app's buttons on a screenshot, a
  // bird, a thin branch) are stepped over; a column with no sky at its top (a tree, a person) is left out.
  function read(canvas) {
    if (!canvas || !canvas.width || !canvas.height) return null;
    const W = 256, H = Math.round(W * canvas.height / canvas.width);
    if (H < 64) return null;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const x2 = c.getContext("2d", { willReadFrequently: true });
    x2.drawImage(canvas, 0, 0, W, H);
    const d = x2.getImageData(0, 0, W, H).data;
    c.width = c.height = 0;
    return readPixels(d, W, H);
  }
  function readPixels(d, W, H) {
    // Each pixel: how much it looks like sky. Blue sky is sky; white and light grey are clouds when the sky is overcast,
    // and count less under a blue sky (where they can be snow on the peaks).
    const N = W * H, sk = new Float32Array(N), lum = new Float32Array(N);
    const blueOf = (r, g, b) => b > 110 && b - r > 22 && b >= g - 18;
    const whiteOf = (r, g, b, l, s) => l > 165 && s < 0.2;
    const rowBlue = new Float32Array(H), rowWhite = new Float32Array(H);
    for (let i = 0; i < N; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], y = (i / W) | 0;
      lum[i] = 0.3 * r + 0.59 * g + 0.11 * b;
      const mx = Math.max(r, g, b), s = mx ? (mx - Math.min(r, g, b)) / mx : 0;
      if (blueOf(r, g, b)) rowBlue[y]++; else if (whiteOf(r, g, b, lum[i], s)) rowWhite[y]++;
    }
    // The sky starts at the first row that is mostly sky: a screenshot's dark status bar and app header are above it.
    let top = 0;
    while (top < H * 0.3 && rowBlue[top] + rowWhite[top] < W * 0.5) top++;
    if (top >= H * 0.3) return null;      // no sky along the top of the picture
    let topBlue = 0, topWhite = 0;
    for (let y = top; y < top + Math.round(H * 0.08) && y < H; y++) { topBlue += rowBlue[y]; topWhite += rowWhite[y]; }
    const over = topWhite > topBlue * 1.5, cloudW = over ? 0.9 : 0.35;
    // Down each column, the sky's own brightness so far: a far blue ridge in the haze is blue too, but darker than the
    // sky just above it.
    for (let x = 0; x < W; x++) {
      let ref = -1;
      for (let y = 0; y < H; y++) {
        const i = y * W + x, r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], mx = Math.max(r, g, b), s = mx ? (mx - Math.min(r, g, b)) / mx : 0;
        let v = blueOf(r, g, b) ? 1 : whiteOf(r, g, b, lum[i], s) ? cloudW : lum[i] > 140 && s < 0.3 && b >= r ? 0.25 : 0;
        if (y < top) v = 0;
        else if (v === 1) {
          // Compared with blue sky only: blue below a bright cloud is still sky.
          if (ref > 0 && lum[i] < ref * DARK) v = 0.1;
          else ref = ref < 0 ? lum[i] : ref * 0.8 + lum[i] * 0.2;
        }
        sk[i] = v;
      }
    }
    // Column sums, for the share of sky above a row and in the band just below it.
    const cs = new Float32Array((H + 1) * W);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) cs[(y + 1) * W + x] = cs[y * W + x] + sk[y * W + x];
    const D = Math.max(4, Math.round(H * 0.12)), LOW = Math.round(H * 0.85), Y0 = top + 2;
    if (LOW - Y0 < 8) return null;
    const V = new Float32Array(W * H);
    for (let x = 0; x < W; x++) {
      for (let y = Y0; y < LOW; y++) {
        const above = (cs[y * W + x] - cs[top * W + x]) / (y - top), y2 = Math.min(H, y + D), below = (cs[y2 * W + x] - cs[y * W + x]) / (y2 - y);
        let e = 0;
        for (let k = 1; k <= 2; k++) { const u = (y - k) * W + x, v = (y + k - 1) * W + x; e += Math.abs(lum[u] - lum[v]) + Math.abs(d[u * 4 + 2] - d[v * 4 + 2]); }
        e = Math.min(1, e / 160);
        V[y * W + x] = above * above * (1 - below) * (0.35 + 0.65 * e);
      }
    }
    // The skyline: the path from left to right with the most of that, a few pixels up or down from column to column.
    const J = 6, PEN = 0.015, acc = new Float32Array(W * H), from = new Int16Array(W * H);
    for (let y = 0; y < H; y++) acc[y * W] = V[y * W];
    for (let x = 1; x < W; x++) for (let y = Y0; y < LOW; y++) {
      let bv = -1, by = y;
      for (let dy = -J; dy <= J; dy++) { const yy = y + dy; if (yy < Y0 || yy >= LOW) continue; const v = acc[yy * W + x - 1] - PEN * Math.abs(dy); if (v > bv) { bv = v; by = yy; } }
      acc[y * W + x] = bv + V[y * W + x]; from[y * W + x] = by;
    }
    let y = Y0, bv = -1;
    for (let yy = Y0; yy < LOW; yy++) if (acc[yy * W + W - 1] > bv) { bv = acc[yy * W + W - 1]; y = yy; }
    const ys = new Float32Array(W);
    for (let x = W - 1; x >= 0; x--) { ys[x] = y; if (x) y = from[y * W + x]; }
    // Columns where the edge is weak, or with little sky above it (a tree or a person in front), are left out.
    let out = [];
    for (let x = 0; x < W; x++) { const yy = ys[x], above = (cs[yy * W + x] - cs[top * W + x]) / Math.max(1, yy - top); if (V[yy * W + x] > 0.2 && above > 0.6) out.push([x, yy]); }
    // Trees and poles stick up from the skyline in narrow spikes: a column far from its neighbours' middle value goes.
    for (const [half, tol] of [[4, 0.015], [12, 0.03]]) {
      out = out.filter(([x, y]) => {
        const nb = out.filter((q) => Math.abs(q[0] - x) <= half).map((q) => q[1]).sort((a, b) => a - b);
        return nb.length >= Math.min(5, half) && Math.abs(y - nb[nb.length >> 1]) <= H * tol;
      });
    }
    if (out.length < W * 0.4 || out[out.length - 1][0] - out[0][0] < W * 0.5) return null;
    const yv = out.map((p) => p[1]), relief = Math.max(...yv) - Math.min(...yv);
    if (relief < W * 0.03) return null;      // a flat line: water, a far plain or a straight crop, not mountains
    const step = Math.max(1, Math.floor(out.length / 64)), pts = out.filter((_, i) => i % step === 0);
    return { xs: Float32Array.from(pts, (p) => p[0] / W - 0.5), ys: Float32Array.from(pts, (p) => p[1] / W), mid: H / 2 / W, cols: out.length, relief: relief / W };
  }

  // ---------- elevation tiles ----------
  const tiles = new Map(), grid = new Map();   // grid: the loaded ones by number, for elev()
  const n2 = 2 ** Z;
  const tx = (lon) => (lon + 180) / 360 * n2;
  const ty = (lat) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n2; };
  function tile(x, y) {
    const k = x + "/" + y;
    if (!tiles.has(k)) tiles.set(k, new Promise((res) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const c = document.createElement("canvas"); c.width = c.height = 256;
        const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(256 * 256);
        for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
        c.width = c.height = 0;
        tiles.set(k, h); grid.set(x * 4096 + y, h); res(h);
      };
      img.onerror = () => { tiles.set(k, null); res(null); };
      img.src = DEM(Z, x, y);
    }));
    return tiles.get(k);
  }
  async function load(s, w, n, e) {
    const jobs = [];
    for (let x = Math.floor(tx(w)); x <= Math.floor(tx(e)); x++) for (let y = Math.floor(ty(n)); y <= Math.floor(ty(s)); y++) jobs.push(tile(x, y));
    const got = await Promise.all(jobs);
    return got.filter(Boolean).length / Math.max(1, got.length);
  }
  // Height at a spot, between the 4 nearest pixels (null outside the tiles loaded), by world pixel (zoom Z, 256 a tile).
  // The last tile used is kept at hand: a skyline asks for thousands of heights in a row, mostly from the same few tiles.
  let lastK = -1, lastH = null;
  function atPx(gx, gy) {
    const x = Math.floor(gx / 256), y = Math.floor(gy / 256), k = x * 4096 + y;
    let h;
    if (k === lastK) h = lastH;
    else { h = grid.get(k); if (!h) return null; lastK = k; lastH = h; }
    const px = gx - x * 256 - 0.5, py = gy - y * 256 - 0.5;
    const i = px < 0 ? 0 : px > 254 ? 254 : Math.floor(px), j = py < 0 ? 0 : py > 254 ? 254 : Math.floor(py);
    const u = Math.max(0, Math.min(1, px - i)), v = Math.max(0, Math.min(1, py - j)), o = j * 256 + i;
    return h[o] * (1 - u) * (1 - v) + h[o + 1] * u * (1 - v) + h[o + 256] * (1 - u) * v + h[o + 257] * u * v;
  }
  const elev = (lat, lon) => atPx(tx(lon) * 256, ty(lat) * 256);

  // ---------- the terrain's skyline from a spot ----------
  // The highest angle (degrees above level) of the ground in each direction (step degrees), for an eye 2 m up. Within
  // 35 km the map's pixels are as good as square and even: metres to pixels is one number around the spot.
  const trig = new Map();
  function horizon(lat, lon, step, ds) {
    const gx = tx(lon) * 256, gy = ty(lat) * 256, h0 = atPx(gx, gy);
    if (h0 == null) return null;
    const n = Math.round(360 / step), out = new Float32Array(n), k = 256 * n2 / (2 * Math.PI * EARTH * Math.cos(lat * Math.PI / 180));
    if (!trig.has(step)) trig.set(step, Array.from({ length: n }, (_, a) => [Math.sin(a * step / deg), Math.cos(a * step / deg)]));
    const sc = trig.get(step), eye = h0 + 2, m = ds.length, drop = new Float32Array(m), pd = new Float32Array(m);
    for (let i = 0; i < m; i++) { drop[i] = ds[i] * ds[i] / (2 * EARTH) * REFRACT + eye; pd[i] = ds[i] * k; }
    for (let a = 0; a < n; a++) {
      const [sx, cy] = sc[a];
      let best = -1e9;
      for (let i = 0; i < m; i++) {
        const h = atPx(gx + pd[i] * sx, gy - pd[i] * cy);
        if (h == null) continue;
        const t = (h - drop[i]) / ds[i];
        if (t > best) best = t;
      }
      out[a] = Math.atan(best) * deg;
    }
    return { hz: out, step, h0 };
  }
  // How well the picture's skyline fits a terrain skyline: the best heading and lens width. score = the misfit (degrees,
  // after the camera's tilt is taken out) over how much the picture's own skyline goes up and down at that lens width
  // (the same for every spot, so no spot is favoured for its own rugged horizon), plus a cost for a camera tilted up or
  // down more than PITCH (the middle row of the picture is where the camera pointed).
  function fit(sky, H, fovs, heads, trim = false) {
    const n = sky.xs.length, hz = H.hz, step = H.step, N = hz.length;
    let best = null;
    const rel = new Float32Array(n), el = new Float32Array(n), hv = new Float32Array(n), d = new Float32Array(n);
    const y0 = sky.mid != null ? sky.mid : sky.ys.reduce((a, b) => a + b, 0) / n;
    for (const fov of fovs) {
      const f = 0.5 / Math.tan(fov / 2 / deg);
      let em = 0;
      for (let i = 0; i < n; i++) { rel[i] = Math.atan(sky.xs[i] / f) * deg; el[i] = Math.atan((y0 - sky.ys[i]) / Math.hypot(f, sky.xs[i])) * deg; em += el[i]; }
      em /= n;
      let ps = 0; for (let i = 0; i < n; i++) ps += (el[i] - em) ** 2;
      const psd = Math.max(0.3, Math.sqrt(ps / n));
      for (const head of heads) {
        let m = 0;
        for (let i = 0; i < n; i++) {
          let a = (head + rel[i]) / step; a = ((a % N) + N) % N;
          const i0 = Math.floor(a), fr = a - i0, v = hz[i0] * (1 - fr) + hz[(i0 + 1) % N] * fr;
          hv[i] = v; d[i] = v - el[i]; m += d[i];
        }
        m /= n;
        let rms;
        if (trim) {
          const ds = Array.from(d).sort((a, b) => a - b), mid = ds[n >> 1];
          const r = ds.map((v) => (v - mid) ** 2).sort((a, b) => a - b), k = Math.max(3, Math.floor(n * 0.85));
          rms = Math.sqrt(r.slice(0, k).reduce((a, b) => a + b, 0) / k); m = mid;
        } else { let e2 = 0; for (let i = 0; i < n; i++) e2 += (d[i] - m) ** 2; rms = Math.sqrt(e2 / n); }
        const pitch = Math.max(0, Math.abs(m) - PITCH) / 10;
        const score = rms / psd + pitch;
        if (!best || score < best.score) best = { score, rms, sd: psd, fov, head, tilt: m };
      }
    }
    return best;
  }
  const range = (a, b, s) => { const out = []; for (let v = a; v <= b + 1e-9; v += s) out.push(v); return out; };

  // points: [{ lat, lon, k }] (k: whatever the caller keys them by). Returns the points sorted best first, each with
  // { score, rms, fov, head }, or null when the tiles can't be had. Yields to the page every few dozen points.
  async function place(sky, points, onStep) {
    if (!sky || !points.length) return null;
    let s = 90, w = 180, n = -90, e = -180;
    for (const p of points) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); }
    const pad = VIEW / 111320, padX = pad / Math.cos(((s + n) / 2) * Math.PI / 180);
    const got = await load(s - pad, w - padX, n + pad, e + padX);
    if (got < 0.8) return null;
    // First every 2nd column, every 2 degrees; then the best 120 spots finer.
    const half = { xs: sky.xs.filter((_, i) => i % 2 === 0), ys: sky.ys.filter((_, i) => i % 2 === 0), mid: sky.mid };
    const out = [], coarseHeads = range(0, 358, 2);
    for (let i = 0; i < points.length; i++) {
      const p = points[i], H = horizon(p.lat, p.lon, 1, DS);
      if (H) { const b = fit(half, H, FOVS, coarseHeads); if (b) out.push({ ...p, ...b, h: H.h0 }); }
      if (i % 40 === 39) { if (onStep) onStep(i / points.length); await new Promise((r) => setTimeout(r, 0)); }
    }
    out.sort((a, b) => a.score - b.score);
    // The best few looked at again, finer.
    for (const p of out.slice(0, 120)) {
      const H = horizon(p.lat, p.lon, 0.25, DS_FINE);
      if (!H) continue;
      const b = fit(sky, H, range(Math.max(40, p.fov - 9), Math.min(100, p.fov + 9), 3), range(p.head - 4, p.head + 4, 0.5), true);
      if (b) Object.assign(p, b, { fine: true });
    }
    out.sort((a, b) => (b.fine ? 1 : 0) - (a.fine ? 1 : 0) || a.score - b.score);
    return out;
  }

  window.tfSkyline = { read, readPixels, place, elev, horizon, fit, load };
})();
