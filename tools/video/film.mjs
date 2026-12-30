// Video maker, step 1: film a shot list on the live site, one still frame at a time (stop-motion, so nothing lags).
//   node tools/video/film.mjs tools/video/videos/<name>.json [out dir]
// Writes <out>/film/f/00000.jpg ... and <out>/film/film.json: the frames, where each line starts and ends, every tap
// (for the finger), every ring (what the voice names), all in CSS pixels of the phone screen.
// Shot list format: tools/video/README.md.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SPEC = JSON.parse(readFileSync(process.argv[2], "utf8"));
const OUT = resolve(process.argv[3] || `out/video/${SPEC.name}`, "film");
const [VW, VH] = SPEC.size || [430, 932];
const DSF = +(process.env.DSF || SPEC.dsf || 3);   // 3 = sharp iPhone Pro Max frames (1290 x 2796)
const SITE = process.env.SITE || SPEC.site || "https://trailfinderapp.ca/";
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT + "/f", { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
const LOG = { size: [VW, VH], dsf: DSF, frames: [], lines: [], taps: [], rings: [], moves: [], problems: [] };   // moves: frames of a smooth camera move, shown evenly with in-betweens
let p, line = null;
const save = () => writeFileSync(OUT + "/film.json", JSON.stringify(LOG, null, 1));
const ev = (f, a) => p.evaluate(f, a).catch((e) => ({ err: e.message }));
const must = (r, what) => { if (r && r.err) problem(`${what} failed: ${r.err.slice(0, 120)}`); return r; };   // a step that failed in the page
const problem = (msg) => { console.log("PROBLEM", msg); LOG.problems.push(`${line ? line.id + ": " : ""}${msg}`); save(); };

// One frame: wait until every map has drawn all its tiles, then take the picture.
async function snap(jpeg) {
  if (jpeg) { const f = `${OUT}/f/${String(LOG.frames.length).padStart(5, "0")}.jpg`; writeFileSync(f, jpeg); LOG.frames.push(f); save(); return; }
  await ev(() => {
    document.querySelectorAll("dialog.wnew[open]").forEach((d) => d.close());
    const ms = [];
    if (window.tfLeaflet) window.tfLeaflet.eachLayer((l) => { if (l.getMaplibreMap) ms.push(l.getMaplibreMap()); });
    return Promise.all(ms.map((m) => new Promise((r) => { const t = setTimeout(r, 5000); m.once("idle", () => { clearTimeout(t); r(); }); m.triggerRepaint(); })));
  });
  await sleep(250);
  const f = `${OUT}/f/${String(LOG.frames.length).padStart(5, "0")}.jpg`;
  await p.screenshot({ path: f, type: "jpeg", quality: 95 });
  LOG.frames.push(f); save();
}

// Find an element by CSS selector and, if given, a pattern its text must match.
const FIND = `(sel,text)=>[...document.querySelectorAll(sel)].find((x)=>x.getClientRects().length&&(!text||new RegExp(text,"i").test(x.innerText.trim())))`;
// Where an element is on screen. If it is off screen (or under the tab bar) it is scrolled into view first and a new
// picture is taken, so the picture always shows the element where the ring or finger is drawn.
const rectOf = async (sel, text) => {
  const get = () => ev(([sel, text, F]) => { const e = eval(F)(sel, text); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }, [sel, text, FIND]);
  let r = await get(); if (!Array.isArray(r)) return null;
  if (r[1] < 0 || r[1] + Math.min(r[3], 120) > VH - 90) {
    // scrolled there smoothly on camera (a jump that the edit then dissolved looked blurry, alex 2026-12-15)
    const d = await scroller(sel, text);
    if (Array.isArray(d)) await smoothScroll(d[0], d[0] + d[1] - d[2] / 2 + Math.min(r[3], 120) / 2);
    else { await ev(([sel, text, F]) => eval(F)(sel, text).scrollIntoView({ block: "center" }), [sel, text, FIND]); await sleep(800); await snap(); }
    r = await get(); if (!Array.isArray(r)) return null;
  }
  return r;
};
const pt = (ll) => ev((ll) => { const m = window.tfLeaflet, q = m.latLngToContainerPoint(ll), r = m.getContainer().getBoundingClientRect(); return [r.left + q.x, r.top + q.y]; }, ll);
function scroller(sel, text) {   // the scrolling box an element sits in, kept as window.__sc
  return ev(([sel, text, F]) => { let e = eval(F)(sel, text); if (!e) return null; let s = e.parentElement; while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement; if (!s) return "fits"; window.__sc = s; return [s.scrollTop, e.getBoundingClientRect().top - s.getBoundingClientRect().top, s.clientHeight]; }, [sel, text, FIND]);
}
// A scroll is filmed in small steps (at most 14 px, one per 1/60 s: about 0.9 screen heights a second) and shown as a real movement,
// each picture sharp, never dissolved into the next (alex 2026-12-15: "the image are flou when you scroll").
async function smoothScroll(from, to, steps = 0) {
  const max = await ev(() => window.__sc.scrollHeight - window.__sc.clientHeight);
  to = Math.max(0, Math.min(typeof max === "number" ? max : to, to));
  steps = Math.max(steps, Math.ceil(Math.abs(to - from) / 14));
  if (!steps) return snap();
  const start = LOG.frames.length;
  for (let i = 1; i <= steps; i++) { await ev((y) => (window.__sc.scrollTop = y), Math.round(from + (to - from) * ease(i / steps))); await sleep(120); await snap(); }
  LOG.moves.push({ from: start, to: LOG.frames.length, each: 1, scroll: true }); save();
}


// Fly-over path: the points given, smoothed (Catmull-Rom) and measured, so the camera moves at an even speed.
function smoothPath(pts) {
  const P = pts.map(([la, lo]) => [la, lo]), out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    for (let k = 0; k < 20; k++) { const t = k / 20, t2 = t * t, t3 = t2 * t; out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3))); }
  }
  out.push(P.at(-1)); let d = 0;
  return out.map((q, i) => { if (i) { const a = out[i - 1]; d += Math.hypot((q[1] - a[1]) * Math.cos((q[0] * Math.PI) / 180) * 111320, (q[0] - a[0]) * 110540); } return [q[0], q[1], d]; });
}
function along(path, d) {
  let i = path.findIndex((q) => q[2] >= d); if (i <= 0) return path[Math.max(0, i)];
  const a = path[i - 1], b = path[i], u = (d - a[2]) / Math.max(1e-9, b[2] - a[2]);
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}
// A video's own steps and set-up (made-up answers that change while filming, like simulated riders moving).
const HOOKS = SPEC.hooks ? await import(resolve(dirname(resolve(process.argv[2])), SPEC.hooks)) : {};
const API = { get page() { return p; }, snap, sleep, ev, pt, problem, log: LOG, spec: SPEC, ring: (a) => ACT.ring(a), ringTrack(id, x, y) { const r = LOG.rings.find((r) => r.id === id); if (r) (r.track = r.track || []).push([LOG.frames.length - 1, x, y]); } };

// Every action a line can do. Each returns nothing; frames are taken inside.
const ACT = {
  async view(a) { const [lat, lon, z] = a.view; must(await ev(([lat, lon, z]) => window.tfLeaflet.setView([lat, lon], z, { animate: false }), [lat, lon, z]), "view"); await sleep(a.settle || 6000); await snap(); },
  async fit(a) { must(await ev((b) => window.tfLeaflet.fitBounds(b, { paddingTopLeft: [30, 230], paddingBottomRight: [30, 170], animate: false }), a.fit), "fit"); await sleep(a.settle || 6000); await snap(); },
  async sheet(a) { must(await ev((w) => { if (!window.tfSnapTo) throw new Error("no tfSnapTo on the page"); window.tfSnapTo(w); }, a.sheet), "sheet"); await sleep(a.settle || 1800); await snap(); },
  async tap(a) {
    const r = await rectOf(a.tap, a.text);
    if (!r) return problem(`nothing to tap: ${a.tap} ${a.text || ""}`);
    await snap(); LOG.taps.push({ f: LOG.frames.length - 1, x: r[0] + r[2] / 2, y: r[1] + r[3] / 2 });
    must(await ev(([sel, text, F]) => eval(F)(sel, text).click(), [a.tap, a.text, FIND]), `tap ${a.tap}`);
    await sleep(a.settle || 2000); await snap();
  },
  async tapMap(a) {
    const q = await pt(a.tapMap); if (!Array.isArray(q)) return problem("map not ready for tapMap");
    await snap(); LOG.taps.push({ f: LOG.frames.length - 1, x: q[0], y: q[1] });
    await p.touchscreen.tap(q[0], q[1]); await sleep(a.settle || 2000); await snap();
  },
  async type(a) {
    const r = await rectOf(a.type); if (!r) return problem(`no box to type in: ${a.type}`);
    await snap(); LOG.taps.push({ f: LOG.frames.length - 1, x: r[0] + r[2] / 2, y: r[1] + r[3] / 2 });
    await p.focus(a.type);
    for (const ch of a.value) { await p.keyboard.type(ch); if (ch !== " ") await snap(); }
    await sleep(500); await snap();
  },
  async scrollTo(a) {   // smooth-scroll the sheet so the element sits near the top (a.off px below it)
    const d = await scroller(a.scrollTo, a.text);
    if (d === "fits") return snap();   // already on screen with nothing to scroll
    if (!Array.isArray(d)) return problem(`nothing to scroll to: ${a.scrollTo} ${a.text || ""}`);
    await smoothScroll(d[0], d[0] + d[1] - (a.off ?? 90), a.steps);
  },
  async scroll(a) {
    const d = await scroller(a.scroll); if (d === "fits") return snap();
    if (!Array.isArray(d)) return problem(`no scrolling box: ${a.scroll}`);
    await smoothScroll(d[0], d[0] + a.by, a.steps);
  },
  async ring(a) {   // point out what the voice names: an element, "you" (the location dot) or a place [lat, lon]
    let rect = null, dot = null;
    if (a.ring === "you") { const q = await pt(SPEC.you); if (Array.isArray(q)) dot = [q[0], q[1], a.r || 18]; }
    else if (Array.isArray(a.ring)) { const q = await pt(a.ring); if (Array.isArray(q)) dot = [q[0], q[1], a.r || 22]; }
    else { await snap(); rect = await rectOf(a.ring, a.text); }   // a fresh picture: a js step may have changed the screen
    if (!rect && !dot) return problem(`nothing to ring: ${JSON.stringify(a.ring)} ${a.text || ""}`);
    if (!LOG.frames.length) await snap();
    LOG.rings.push({ line: line.id, f: LOG.frames.length - 1, rect, dot, until: a.until || null, id: a.id || null, sec: a.sec || null }); save();
  },
  async hold(a) { const n = Math.max(1, Math.round((a.hold || 1) / 0.5)); for (let i = 0; i < n; i++) { await sleep(500); await snap(); } },
  async wait(a) {   // wait (off camera) until an element's text matches, e.g. a route that takes a while
    const t0 = Date.now(), max = (a.max || 120) * 1000;
    while (Date.now() - t0 < max) { const ok = await ev(([sel, text, F]) => !!eval(F)(sel, text), [a.wait, a.text, FIND]); if (ok === true) { await sleep(a.settle || 1500); return; } await sleep(1500); }
    problem(`waited ${a.max || 120} s and never saw ${a.wait} ${a.text || ""}`);
  },
  async js(a) { const r = await ev(a.js); if (r && r.err) problem(`js failed: ${r.err}`); await sleep(a.settle || 800); },
  async close() { must(await ev(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close())), "close"); await sleep(800); await snap(); },
  async glide(a) {   // a smooth camera move on the map to [lat, lon, zoom] over a.sec seconds (30 pictures a second)
    const [lat, lon, z] = a.glide, n = Math.max(2, Math.round((a.sec || 1.5) * 30)), from = LOG.frames.length;
    const c0 = await ev(() => { const m = window.tfLeaflet; m.options.zoomSnap = 0; const c = m.getCenter(); return [c.lat, c.lng, m.getZoom()]; });
    const merc = (la) => Math.log(Math.tan(Math.PI / 4 + (la * Math.PI) / 360));
    const unmerc = (y) => (Math.atan(Math.exp(y)) * 360) / Math.PI - 90;
    for (let i = 1; i <= n; i++) {
      const u = ease(i / n), zz = c0[2] + (z - c0[2]) * u, k = Math.pow(2, c0[2] - zz);
      // move the centre in step with the zoom, so the path looks straight on screen (no swing as it zooms)
      const w = k === 1 || Math.abs(z - c0[2]) < 1e-3 ? u : (1 - Math.pow(2, -(zz - c0[2]))) / (1 - Math.pow(2, -(z - c0[2])));
      const y = merc(c0[0]) + (merc(lat) - merc(c0[0])) * w, x = c0[1] + (lon - c0[1]) * w;
      await ev(([a, b, z]) => window.tfLeaflet.setView([a, b], z, { animate: false }), [unmerc(y), x, zz]); await snap();
    }
    await ev(() => (window.tfLeaflet.options.zoomSnap = 1));
    LOG.moves.push({ from, to: LOG.frames.length, each: 2 }); save();
  },
  async fly(a) {   // a fly-over in the 3D map, camera at one fixed height above sea level (alex 2026-12-15), even speed
    const fps = a.fps || 30, n = Math.round((a.sec || 6) * fps), alt = a.alt || 3000, pitch = a.pitch || 72;
    const path = smoothPath(a.fly), L = path.at(-1)[2], ahead = a.ahead || 1200;
    // Is 3D showing now? (tf3dGl() stays set after 3D closes, so look at the canvas itself.)
    const on = await ev(() => { const g = window.tf3dGl && window.tf3dGl(); return !!(g && g.getCanvas().offsetParent !== null); });
    const opened = on !== true;
    if (opened) await ev(() => document.getElementById("btn3d").click());
    let ok = false;
    for (let i = 0; i < 40 && !ok; i++) { await sleep(1500); ok = (await ev(() => { const g = window.tf3dGl && window.tf3dGl(); return !!(g && g.loaded()); })) === true; }
    if (!ok) return problem("the 3D map didn't open for the fly-over");
    // Filming set-up (put back after): pictures at the phone's full sharpness (DSF 3, not the app's 2), every piece of
    // ground painted at 2048 px (the app paints at 1024 px on phones to save memory, soft under a 72° tilt), labels
    // shown at once instead of fading in, and the app's own buffer resizing paused so every frame is painted the same.
    const keep = await ev((dsf) => {
      const g = window.tf3dGl(), L = g._listeners || {}, k = { pr: g.getPixelRatio(), fade: g._fadeDuration, clamp: g.getCenterClampedToGround(), off: [] };
      for (const [type, names] of [["render", ["phoneBuffers", "deskBuffers"]], ["idle", ["sharpenWhenStill", "deskStill", "warmPaintBuffers", "groundCenter"]], ["moveend", ["deskStill"]], ["movestart", ["deskMoving"]]])
        for (const f of (L[type] || []).slice()) if (names.includes(f.name)) { g.off(type, f); k.off.push([type, f]); }
      window.__flyKeep = k;
      g.setPixelRatio(dsf); g._fadeDuration = 0;
      // The camera stays where it is put: MapLibre otherwise moves the map's centre onto the ground under it as finer
      // heights load, and the app aims at the ground once still (groundCenter): both lift or drop the camera.
      g.setCenterClampedToGround(false);
      const rtt = g.painter.renderToTexture, pool = rtt && rtt.pool;
      if (pool) {
        k.pool = [pool._tileSize, pool._size];
        if (g.terrain) g.terrain.tileManager.freeRtt();
        pool.freeAllObjects(); for (const o of pool._objects) o.fbo.destroy();
        pool._objects = []; pool._recentlyUsed = []; pool._tileSize = 2048; pool._size = 24;
      }
      g.triggerRepaint();
      return { pr: k.pr, pool: k.pool || null, paused: k.off.map((x) => x[1].name) };
    }, DSF);
    if (!keep || keep.err) return problem("fly-over set-up failed: " + JSON.stringify(keep));
    // One picture: move the camera, wait until the map is completely drawn (MapLibre's "idle": every tile in, every
    // piece of ground painted, labels placed), then copy the map's own canvas (no buttons or sheets in it). The copy is
    // turned into a JPEG in the background (toBlob) and fetched while the next frame draws: about a third quicker.
    const shot = (o, max, key) => ev(([lat, lon, alt, bearing, pitch, max, key]) => new Promise((res) => {
      const g = window.tf3dGl(), Q = (window.__flyQ = window.__flyQ || {});
      g.jumpTo(g.calculateCameraOptionsFromCameraLngLatAltRotation([lon, lat], alt, bearing, pitch, 0));
      let draws = 0; const drew = () => draws++;
      const done = (late) => {
        clearTimeout(t); g.off("idle", idle); g.off("render", drew);
        if (key != null) g.getCanvas().toBlob((b) => (Q[key] = b || "failed"), "image/jpeg", 0.95);   // reads the picture now
        res({ late, draws, alt: g.transform.getCameraAltitude(), pitch: g.getPitch(), roll: g.getRoll ? g.getRoll() : 0 });
      };
      const idle = () => done(false);
      const t = setTimeout(() => { g.triggerRepaint(); g.once("render", () => done(true)); }, max);
      g.on("idle", idle); g.on("render", drew); g.triggerRepaint();
    }), [o[0], o[1], alt, o[2], pitch, max, key]);
    const jpeg = (key) => ev((key) => new Promise((res) => {
      const go = () => { const b = window.__flyQ[key]; if (!b) return setTimeout(go, 15); delete window.__flyQ[key]; if (b === "failed") return res(null); const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); };
      go();
    }), key);
    const cam = (i) => {
      const d = (L * i) / Math.max(1, n - 1), q = along(path, d), t = along(path, Math.min(L, d + ahead)), b = along(path, Math.max(0, d - ahead));
      return [q[0], q[1], (Math.atan2((t[1] - b[1]) * Math.cos((q[0] * Math.PI) / 180), t[0] - b[0]) * 180) / Math.PI];
    };
    // Off camera first: the first view of a new place needs every tile from the network, up to a minute on slow links.
    const w = await shot(cam(0), 90000, null);
    if (!w || w.late) problem("fly-over: the first view was still loading after 90 s");
    const from = LOG.frames.length, t0 = Date.now();
    let saving = Promise.resolve(), failed = false;
    for (let i = 0; i < n && !failed; i++) {
      const r = await shot(cam(i), 30000, i);
      if (!r || r.err) { problem("fly-over picture failed: " + JSON.stringify(r)); break; }
      if (r.late) problem(`fly-over frame ${i}: the map was still loading after 30 s (frame may be soft)`);
      if (Math.abs(r.alt - alt) > 2 || Math.abs(r.pitch - pitch) > 0.1 || Math.abs(r.roll) > 0.1) problem(`fly-over frame ${i}: camera at ${Math.round(r.alt)} m, pitch ${r.pitch.toFixed(1)}, roll ${r.roll.toFixed(1)} (wanted ${alt} m, ${pitch}, level)`);
      const got = jpeg(i);   // fetched while the next frame draws, saved in order
      saving = saving.then(() => got).then(async (url) => {
        if (typeof url !== "string") { failed = true; return problem(`fly-over picture ${i} failed: ` + JSON.stringify(url)); }
        await snap(Buffer.from(url.split(",")[1], "base64"));
      });
      if (i % 10 === 0 || process.env.FLYDBG) console.log(`fly ${i}/${n}`, `${((Date.now() - t0) / 1000).toFixed(1)} s`, `${r.draws} draws`, Math.round(r.alt) + " m");
    }
    await saving;
    console.log(`fly-over: ${n} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    await ev(() => {
      const g = window.tf3dGl(), k = window.__flyKeep; if (!k) return;
      g._fadeDuration = k.fade; g.setPixelRatio(k.pr); g.setCenterClampedToGround(k.clamp);
      const pool = g.painter.renderToTexture && g.painter.renderToTexture.pool;
      if (pool && k.pool) { if (g.terrain) g.terrain.tileManager.freeRtt(); pool.freeAllObjects(); for (const o of pool._objects) o.fbo.destroy(); pool._objects = []; pool._recentlyUsed = []; [pool._tileSize, pool._size] = k.pool; }
      for (const [type, f] of k.off) g.on(type, f);
      delete window.__flyKeep; g.triggerRepaint();
    });
    LOG.moves.push({ from, to: LOG.frames.length, each: Math.round(60 / fps), full: true }); save();
    if (opened && a.close !== false) { await ev(() => document.getElementById("btn3d").click()); await sleep(3000); }
  },
  async call(a) {   // a step written for one video (its "hooks" file): a.call is its name
    const f = HOOKS.actions && HOOKS.actions[a.call];
    if (!f) return problem(`no hook called ${a.call}`);
    await f(API, a);
  },
  async mark(a) { line.marks = line.marks || {}; line.marks[a.mark] = LOG.frames.length - 1; save(); },
};

(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--disable-gpu-rasterization", "--num-raster-threads=4"] });
  const you = SPEC.you || [49.7016, -123.1558];
  const ctx = await b.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DSF, isMobile: true, hasTouch: true, timezoneId: SPEC.timezone || "America/Vancouver", serviceWorkers: "block", geolocation: { latitude: you[0], longitude: you[1] }, permissions: ["geolocation"] });
  // A first-time phone with the opening sheets already answered, the sport picked, the map style and any extra saved settings.
  const store = { "tf:welcomed": true, "tf:todayAuto": false, "tf:tipSeen": true, "tf:lang": SPEC.lang || "en", "tf:sport": SPEC.sport, "tf:aiOk": { ok: false, adult: false, at: 0 }, "tf:riskOk": { route: { v: 1 }, avy: 1, offtrail: 1 }, "tf:termsOk": { v: 9, at: 0 } };
  if (SPEC.base) { store["tf:basemap4"] = SPEC.base; store["tf:basemapMoto"] = SPEC.base; }
  Object.assign(store, SPEC.storage || {});
  await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v)); }, store);
  // A fixed clock, so daylight, "today" and opening hours look the same in every take.
  const clock = Date.parse(SPEC.clock || "2026-12-14T12:00:00-08:00");
  await ctx.addInitScript((at) => { const RD = Date, off = at - RD.now(); class FD extends RD { constructor(...a) { if (a.length === 0) super(RD.now() + off); else super(...a); } static now() { return RD.now() + off; } } window.Date = FD; }, clock);
  // Real answers fetched on another machine (WX_DIR, one file per address: sha1 of the URL), for sites that refuse this
  // one (Open-Meteo answers 429 to the cloud container). Addresses with no file are listed in WX_DIR/missing.txt.
  if (process.env.WX_DIR) {
    const { createHash } = await import("node:crypto"), { existsSync, appendFileSync } = await import("node:fs");
    await ctx.route(/open-meteo\.com/, (r) => {
      const u = r.request().url(), f = `${process.env.WX_DIR}/${createHash("sha1").update(u).digest("hex")}.json`;
      if (existsSync(f)) return r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: readFileSync(f, "utf8") });
      appendFileSync(`${process.env.WX_DIR}/missing.txt`, u + "\n"); problem(`no replayed answer for ${u.slice(0, 100)}… (listed in WX_DIR/missing.txt: fetch it and film again)`); return r.continue();
    });
  }
  for (const [pat, body] of Object.entries(SPEC.answers || {})) await ctx.route(pat, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }));   // made-up answers (e.g. simulated riders), always captioned as such
  if (HOOKS.setup) await HOOKS.setup({ ctx, spec: SPEC, api: API });
  p = await ctx.newPage(); p.on("dialog", (d) => d.accept()); p.on("pageerror", (e) => console.log("page error:", e.message.slice(0, 140)));
  await p.goto(SITE, { waitUntil: "load", timeout: 120000 }); await sleep(10000);
  // No animations or see-through blur: each frame shows the finished state, and the editor makes the motion.
  await p.addStyleTag({ content: "*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important;scroll-behavior:auto!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}" });
  await ev(([a, b]) => window.tfLeaflet && window.tfLeaflet.setView([a, b], 12, { animate: false }), you); await sleep(6000);
  for (const ln of SPEC.lines) {
    if (ln.clip || ln.frames) { LOG.lines.push({ id: ln.id, clip: ln.clip, frames: ln.frames }); continue; }   // real footage or fly-over frames: filmed elsewhere
    line = { id: ln.id, start: LOG.frames.length }; LOG.lines.push(line);
    console.log("line", ln.id);
    for (const a of ln.do || []) {
      const ks = Object.keys(ACT).filter((x) => x in a), k = ks.find((x) => x !== "close") || ks[0];   // "close" is also an option of fly
      if (!k) { problem(`unknown action ${JSON.stringify(a)}`); continue; }
      await ACT[k](a);
    }
    if (LOG.frames.length === line.start) await snap();   // a line always has at least one picture
    line.end = LOG.frames.length; save();
  }
  save(); console.log(`filmed ${LOG.frames.length} frames, ${LOG.problems.length} problems`); await b.close();
  if (LOG.problems.length) process.exitCode = 2;
})();
