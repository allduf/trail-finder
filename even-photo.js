// The satellite photos' colours evened out, in every sport (alex 2026-12-22, Fishing 3D at Squamish: "a patchwork of
// different greens"; alex picked "Yes, build it").
// Up close (zoom 12 and more) Esri's photo is a patchwork: a town's own air photo beside satellite photos of other years,
// with hard edges and other colours. Zoomed out (zoom 11) it's one even photo of the whole country. So the broad colours
// come from the zoomed-out photo, lifted as the maps show it (tfFarPixels in index.html), and every detail stays the
// sharp photo's own. Most of the big, regional difference between the two is left in, so forests and lakes keep the sharp
// photo's brightness; snow is left as it is.
// How: for each zoom-12 square, how far its broad colours are from the zoomed-out photo's, on a grid of 64 x 64 (about
// 100 m a cell), worked out off the page's main thread from that square, its 8 neighbours and the zoom-11 squares under
// them. The squares' edges meet because each looks past its own edge. Every closer photo in it uses the same grid.
// Nothing is saved or sent. A photo already on screen is never held back: see index.html (EsriDeep) and map3d.js (evened).
// window.tfEven = { grid(z, x, y, photos) and later(...) -> Promise of a grid or null, draw(picture, grid, z, x, y) -> canvas or null }
(() => {
  // Runs in the worker. Also read by scripts/photo-far/check.mjs. The iPhone and Android do the same sums (EsriEven).
  const engine = () => {
    const C = 64, N = 3 * C, NEAR = 1.25, BIG = 4, BROAD = 6.25, REACH = 14, KEEP = 0.75;   // NEAR in cells of 4 zoom-12 pixels, BROAD and REACH in bigger ones, BIG x BIG cells
    const kernel = (sd, r) => { const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sd * sd))), s = k.reduce((a, b) => a + b); return Float32Array.from(k, (v) => v / s); };
    const K1 = kernel(NEAR, 3), K2 = kernel(BROAD, REACH);
    // Blurs a grid of n x n with ch numbers a cell, for the cells from..to only (both ways), edges repeated.
    const blur = (a, n, ch, k, from, to) => {
      const r = (k.length - 1) / 2, w = to - from, t = new Float32Array(n * w * ch), o = new Float32Array(n * n * ch), at = (i) => (i < 0 ? 0 : i >= n ? n - 1 : i);
      for (let y = 0; y < n; y++) for (let x = from; x < to; x++) for (let c = 0; c < ch; c++) {
        let s = 0; for (let i = -r; i <= r; i++) s += k[i + r] * a[(y * n + at(x + i)) * ch + c];
        t[(y * w + x - from) * ch + c] = s;
      }
      for (let y = from; y < to; y++) for (let x = from; x < to; x++) for (let c = 0; c < ch; c++) {
        let s = 0; for (let i = -r; i <= r; i++) s += k[i + r] * t[(at(y + i) * w + x - from) * ch + c];
        o[(y * n + x) * ch + c] = s;
      }
      return o;
    };
    // near: the 3 x 3 squares' average colours, far: the zoomed-out photo's there (both N x N x 3). Returns the middle
    // square's difference with one cell more all round: (C + 2)^2 x 3.
    const work = (near, far) => {
      const A = blur(near, N, 3, K1, 0, N), B = blur(far, N, 3, K1, 0, N), d = new Float32Array(N * N * 4), M = C + 2, out = new Float32Array(M * M * 3);
      const lum = (a, i) => 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2];
      for (let i = 0, p = 0, q = 0; i < N * N; i++, p += 3, q += 4) {
        const land = 1 - Math.min(1, Math.max(0, (Math.max(lum(A, p), lum(B, p)) - 125) / 40));   // 0 on snow
        for (let c = 0; c < 3; c++) d[q + c] = (B[p + c] - A[p + c]) * land;
        d[q + 3] = land;
      }
      // The broad difference, on the bigger cells (16 times fewer), read back in between them.
      const S = N / BIG, e = new Float32Array(S * S * 4);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let c = 0, q = (y * N + x) * 4, j = (((y / BIG) | 0) * S + ((x / BIG) | 0)) * 4; c < 4; c++) e[j + c] += d[q + c] / (BIG * BIG);
      const L = blur(e, S, 4, K2, C / BIG - 1, (2 * C) / BIG + 1);
      const broad = (x, y, c) => {
        const u = (x + 0.5) / BIG - 0.5, v = (y + 0.5) / BIG - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = (j * S + i) * 4 + c;
        return (L[p] * (1 - a) + L[p + 4] * a) * (1 - b) + (L[p + S * 4] * (1 - a) + L[p + S * 4 + 4] * a) * b;
      };
      for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) {
        const q = ((y + C - 1) * N + x + C - 1) * 4, o = (y * M + x) * 3;
        const k = (KEEP * d[q + 3]) / (broad(x + C - 1, y + C - 1, 3) + 1e-3);
        for (let c = 0; c < 3; c++) out[o + c] = d[q + c] - k * broad(x + C - 1, y + C - 1, c);
      }
      return out;
    };
    // A picture's average colours in cells of n x n pixels.
    const cells = (px, w, n) => {
      const m = w / n, o = new Float32Array(m * m * 3);
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, j = (((y / n) | 0) * m + ((x / n) | 0)) * 3; o[j] += px[i]; o[j + 1] += px[i + 1]; o[j + 2] += px[i + 2]; }
      for (let i = 0; i < o.length; i++) o[i] /= n * n;
      return o;
    };
    return { C, N, work, cells };
  };
  const workerCode = (lift) => `const E = (${engine.toString()})(), lift = ${lift.toString()}, seen = new Map();
const { C, N } = E, cv = new OffscreenCanvas(256, 256), cx = cv.getContext("2d", { willReadFrequently: true });
const read = (url, far) => {
  if (!seen.has(url)) {
    if (seen.size > 300) seen.delete(seen.keys().next().value);
    seen.set(url, (async () => {
      const r = await fetch(url, { signal: AbortSignal.timeout(10000) });   // (one that hangs is asked again later)
      if (!r.ok) throw new Error("HTTP " + r.status);
      const pic = await createImageBitmap(await r.blob());
      cx.drawImage(pic, 0, 0, 256, 256);
      pic.close();
      const px = cx.getImageData(0, 0, 256, 256).data;
      if (far) lift(px);
      return E.cells(px, 256, far ? 2 : 4);
    })());
    seen.get(url).catch(() => seen.delete(url));
  }
  return seen.get(url);
};
const put = (to, tx, ty, from, m, fx, fy) => { for (let y = 0; y < C; y++) to.set(from.subarray(((y + fy) * m + fx) * 3, ((y + fy) * m + fx + C) * 3), ((ty * C + y) * N + tx * C) * 3); };
onmessage = async (e) => {
  const { id, x, y, near, far } = e.data, n = 4096, at = (t, z, a, b) => t.replace("{z}", z).replace("{x}", a).replace("{y}", b);
  try {
    const A = new Float32Array(N * N * 3), B = new Float32Array(N * N * 3), all = [];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const X = (x + i - 1 + n) % n, Y = Math.min(n - 1, Math.max(0, y + j - 1));
      all.push(read(at(near, 12, X, Y)).then((c) => put(A, i, j, c, C, 0, 0)));
      all.push(read(at(far, 11, X >> 1, Y >> 1), true).then((c) => put(B, i, j, c, 2 * C, (X & 1) * C, (Y & 1) * C)));
    }
    await Promise.all(all);
    const d = E.work(A, B), M = C + 2, up = new ImageData(M, M), down = new ImageData(M, M);
    for (let i = 0, p = 0, q = 0; i < M * M; i++, p += 3, q += 4) {
      for (let c = 0; c < 3; c++) { const v = Math.round(d[p + c]); up.data[q + c] = v; down.data[q + c] = -v; }
      up.data[q + 3] = down.data[q + 3] = 255;
    }
    const pics = await Promise.all([createImageBitmap(up), createImageBitmap(down)]);
    postMessage({ id, up: pics[0], down: pics[1] }, pics);
  } catch { postMessage({ id }); }
};`;

  let worker = null, dead = false, nextId = 0, stuck = 0;
  const waiting = new Map(), grids = new Map();
  const start = () => {
    if (worker || dead) return worker;
    try {
      if (!window.Worker || !window.OffscreenCanvas || !window.tfFarPixels) throw 0;
      worker = new Worker(URL.createObjectURL(new Blob([workerCode(window.tfFarPixels)], { type: "text/javascript" })));
      worker.onmessage = (e) => { const go = waiting.get(e.data.id); waiting.delete(e.data.id); if (go) go(e.data.up ? e.data : null); };
      worker.onerror = () => { dead = true; giveUp(); };
    } catch { dead = true; worker = null; }
    return worker;
  };
  const giveUp = () => { const all = [...waiting.values(), ...line.splice(0).map((s) => s.go)]; waiting.clear(); for (const go of all) go(null); };
  // Six squares at a time, the latest asked first: after a quick move, the ones on screen don't wait for those left behind.
  const line = [];
  let on = 0, soon = 0;
  const next = () => {
    while (on < 6 && line.length) {
      const s = line.pop();
      if (s.signals && s.signals.every((g) => g.aborted)) { if (grids.get(s.key) === s.p) grids.delete(s.key); s.go(null); continue; }   // (nobody needs it any more)
      on++;
      const id = nextId++;
      // (an iPhone short of memory can stop the worker without a word: after 25 s without an answer a new one is started)
      const watch = setTimeout(() => { if (!waiting.has(id)) return; if (worker) worker.terminate(); worker = null; if (++stuck > 2) dead = true; giveUp(); }, 25000);
      waiting.set(id, (r) => { clearTimeout(watch); if (r) stuck = 0; on--; s.go(r); if (start()) next(); });
      start().postMessage({ id, x: s.x, y: s.y, near: s.near, far: s.far });
    }
  };
  // photos: the address of Esri's photos shown there ({z}, {x}, {y}); far: of today's, for the zoomed-out one; signal:
  // aborted once the photo it's for has left the map.
  function grid(z, x, y, photos, far = photos, signal = null) {
    if (z < 12 || !start() || dead) return Promise.resolve(null);
    const X = x >> (z - 12), Y = y >> (z - 12), key = `${X}/${Y}/${photos}`;
    let p = grids.get(key);
    if (!p) {
      const s = { key, x: X, y: Y, near: photos, far, signals: signal ? [signal] : null };
      p = s.p = new Promise((ok) => { s.go = ok; });
      p.s = s;
      p.then((r) => { p.s = null; if (!r && grids.get(key) === p) grids.delete(key); });   // (no signal: asked again next time)
      line.push(s);
    } else {
      grids.delete(key);
      if (p.s) {   // still in line: asked for by one more, and first again
        if (!signal) p.s.signals = null; else if (p.s.signals) p.s.signals.push(signal);
        const i = line.indexOf(p.s);
        if (i >= 0) line.push(line.splice(i, 1)[0]);
      }
    }
    grids.set(key, p);   // the latest used last
    if (grids.size > 300) for (const [k, q] of grids) if (!q.s) { grids.delete(k); break; }   // (never one still being worked out)
    // The photos themselves download first: a new square is worked out a moment later.
    if (line.length && !soon) soon = setTimeout(() => { soon = 0; next(); }, 200);
    return p;
  }
  // The same for a photo already on screen: asked again a few times where it couldn't be worked out (a weak signal).
  async function later(z, x, y, photos, far, signal) {
    for (const s of [0, 5, 15, 40]) {
      if (s) await new Promise((ok) => setTimeout(ok, s * 1000));
      if (dead || (signal && signal.aborted)) return null;
      const g = await grid(z, x, y, photos, far, signal);
      if (g) return g;
    }
    return null;
  }
  // The photo of z/x/y with its colours evened out. Drawn by the graphics card: the page never reads the pixels.
  function draw(pic, g, z, x, y, off = false) {
    try {
      const w = pic.naturalWidth || pic.width, h = pic.naturalHeight || pic.height, cv = off ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
      const cx = cv.getContext("2d", { alpha: false }), n = 2 ** (z - 12), cell = (w * n) / 64, dx = -(x % n) * w - cell, dy = -(y % n) * h - cell, s = 66 * cell;
      cx.imageSmoothingEnabled = true;
      cx.drawImage(pic, 0, 0);
      const flip = () => { cx.globalCompositeOperation = "difference"; cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h); };
      const add = (p) => { cx.globalCompositeOperation = "lighter"; cx.drawImage(p, dx, dy, s, s); };
      add(g.up);
      flip(); add(g.down); flip();   // less = turned inside out, more, turned back
      return cv;
    } catch { return null; }
  }
  window.tfEven = { grid, later, draw, engine };
})();
