// Speed and memory check (alex 2026-12-01: "how can we make the test better so it reduce the amount of bug"): turning
// the 3D map on a computer stopped again and again for weeks before alex noticed (fixed in #1075), and the iPhone app
// closed in Skiing 3D for memory (2026-11-30). The phone test can't see either: it only fails on errors. This opens the
// same steps in main (BASE) and in this change (HEAD), one after the other, ROUNDS times, and fails when this change is
// clearly slower or heavier than main:
//  - Opening: from the address to the map's Sport button ready, at iPhone size. Fails when the middle of the opens is
//    more than OPEN_PCT % and OPEN_MS slower than main's, or over the 2-second rule (alex 2026-11-30) while slower
//    than main too (so a slow test computer alone doesn't fail it).
//  - Turning and moving Skiing's 3D map at Whistler (the heaviest map): with the mouse at computer size (a turn, then a
//    drag), every frame timed. Fails when the worst frame or the 95th-percentile frame is more than FRAME_PCT % and
//    FRAME_MS slower than main's, or when the page waits on the graphics card (readPixels) during a move and main
//    doesn't. MapLibre's own frame step on the processor is timed too (the middle of the moving frames): fails when it
//    is more than WORK_PCT % and WORK_MS slower than main's.
//  - Memory in Skiing 3D at iPhone size after the turn: the page's JS heap after a clean-up, the 3D map's pictures held
//    on the graphics card (textures, counted as the page makes and frees them) and the map's layers. Fails when one is
//    more than MEM_PCT % and MEM_MB higher than main's.
//  - Memory each visit to Adventure moto keeps, switching to and from Mountain biking (long-use test 2027-01-01: each one
//    kept its road zones for good). Fails over MOTO_KEEPS MB a visit (scripts/long-use-test.mjs).
//  - Switches at iPhone size, the processor slowed 4x: MTB's first trails after opening in Hunting, and the slowest
//    MTB Layers switch; Old vs new photos with the photo archive played by the test. Fails like opening (alex
//    2026-12-07: "The 2sec roule apply for everything").
// Times come from a test computer drawing 3D in software: much slower than a phone, so only main against this change
// counts, never a number on its own. Both run in the same browser, one after the other, so they see the same computer.
//
// Run: BASE=../main-copy node scripts/speed-check.mjs   (needs playwright and its Chromium: Chromium is the browser that
// lets a test read memory and time the page's work). Without BASE it measures this folder only and fails nothing.
// Optional: ONLY (some steps: opening,french,turning,memory,motoVisits,switches,photos,laptop,native), ROUNDS (3; the computer check runs 1), OUT (speed-check-out), DATA (folder for data/ files a copy doesn't have;
// default this folder), CHROMIUM (a Chromium to use).

import { createServer } from "node:http";
import { readFile, readdir, mkdir, appendFile } from "node:fs/promises";
import { join, extname, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchRetry } from "./ci/fetch-retry.mjs";
import { inPart, partText } from "./ci/parts.mjs";
import { motoKeeps, MOTO_KEEPS } from "./long-use-test.mjs";

const LIVE = "https://trailfinderapp.ca/";   // the old address answers "not found" for data since 2026-11-08
const HERE = fileURLToPath(new URL("../", import.meta.url));
const BASE = process.env.BASE ? resolve(process.env.BASE) + "/" : null;
const DATA = resolve(process.env.DATA || HERE) + "/";
const ROUNDS = +(process.env.ROUNDS || 3), OUT = process.env.OUT || "speed-check-out";
// With fewer than 3 rounds (the computer check runs 1, to stay quick) times are noisier: only a clearly bigger slow-down
// fails. The counts (waits on the graphics card, memory, layers) are steady from one round.
const LOOSE = ROUNDS < 3 ? 2 : 1;
const OPEN_PCT = 25 * LOOSE, OPEN_MS = 300 * LOOSE, FRAME_PCT = 50 * LOOSE, FRAME_MS = 60 * LOOSE, WORK_PCT = 25 * LOOSE, WORK_MS = 3 * LOOSE, MEM_PCT = 15, MEM_MB = 20;
const ALLOWED = new Set(["unpkg.com", "cdn.jsdelivr.net", "tile.openstreetmap.org", "tiles.openfreemap.org", "tiles.mapterhorn.com",
  "ibasemaps-api.arcgis.com", "server.arcgisonline.com", "allduf.github.io"]);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".pbf": "application/x-protobuf", ".webmanifest": "application/manifest+json" };

function serve(root) {
  const server = createServer(async (req, res) => {
    let path;
    try { path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html"; } catch { res.writeHead(400).end(); return; }
    if (/^(\.git|\.github|scripts|supabase|ios-app|android-app)\//.test(path)) { res.writeHead(404).end(); return; }
    // The data jobs' files (scripts/site-data.sh get) are the same for both copies: DATA's when a copy lacks one.
    for (const base of [root, path.startsWith("data/") || path.startsWith("trail-finder-winter") ? DATA : null]) {
      if (!base) continue;
      const file = normalize(join(base, path));
      if (!file.startsWith(base)) continue;
      try { const body = await readFile(file); res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(body); return; } catch {}
    }
    try {
      const r = await fetchRetry(/^trail-finder-winter2?\//.test(path) ? "https://allduf.github.io/" + path : LIVE + path), body = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/octet-stream" }).end(body);
    } catch { if (!res.headersSent) res.writeHead(502); res.end(); }
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

const pw = await import("playwright");
const browser = await pw.chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
await mkdir(OUT, { recursive: true });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const mid = (a) => { const s = a.filter((x) => x != null && x >= 0).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const PHONE = { viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: "en-CA", timezoneId: "America/Vancouver", serviceWorkers: "block",
  geolocation: { latitude: 50.1163, longitude: -122.9574 }, permissions: ["geolocation"],
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" };
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: "en-CA", timezoneId: "America/Vancouver", serviceWorkers: "block",
  geolocation: { latitude: 50.1163, longitude: -122.9574 }, permissions: ["geolocation"] };

// In the page before its own scripts: the graphics card's pictures (made, freed, their size) and readPixels counted.
function gpuCount() {
  const s = (window.__gpu = { tex: new Map(), reads: 0, moving: false, movingReads: 0 });
  const size = (gl, a) => {
    // texImage2D(target, level, internalformat, width, height, ...) or (target, level, internalformat, format, type, source)
    const w = typeof a[3] === "number" && a.length >= 8 ? a[3] : a[5] && (a[5].width || a[5].videoWidth) || 0;
    const h = typeof a[4] === "number" && a.length >= 8 ? a[4] : a[5] && (a[5].height || a[5].videoHeight) || 0;
    return w * h * 4;
  };
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext].filter(Boolean)) {
    const P = C.prototype, bound = new WeakMap();
    const mk = P.createTexture, del = P.deleteTexture, bind = P.bindTexture, img = P.texImage2D, rp = P.readPixels;
    P.createTexture = function () { const t = mk.apply(this, arguments); if (t) s.tex.set(t, 0); return t; };
    P.deleteTexture = function (t) { s.tex.delete(t); return del.apply(this, arguments); };
    P.bindTexture = function (target, t) { bound.set(this, t); return bind.apply(this, arguments); };
    // The size the picture has now (its full-size level), not every upload added up.
    P.texImage2D = function () { const t = bound.get(this); if (t && s.tex.has(t) && !arguments[1]) s.tex.set(t, size(this, arguments)); return img.apply(this, arguments); };
    P.readPixels = function () { s.reads++; if (s.moving) s.movingReads++; return rp.apply(this, arguments); };
  }
}

async function context(opts) {
  const ctx = await browser.newContext(opts);
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === "127.0.0.1" || u.hostname === "localhost" || ALLOWED.has(u.hostname) || !/^https?:$/.test(u.protocol)) return route.continue();
    return route.abort();
  });
  await ctx.addInitScript(() => { try { localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("tf:welcomed", "1"); } catch {} });
  await ctx.addInitScript(gpuCount);
  return ctx;
}
async function firstOpen(page, site, ms = 30_000) {
  await page.goto(site + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForSelector("#sportMapBtn", { state: "visible", timeout: ms });
  await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
  await wait(500);
  await page.keyboard.press("Escape").catch(() => {});
}
async function skiing3d(page) {
  await page.click("#sportMapBtn");
  await page.click("#sportMenu [data-sport=ski]");
  await page.waitForFunction(() => (document.getElementById("sport") || {}).value === "ski", null, { timeout: 10_000 });
  await wait(5000);
  if (!(await page.evaluate(() => !!(window.tf3dGl && window.tf3dGl())))) { await page.locator("#btn3d").first().click({ timeout: 8000 }); await wait(6000); }
  await page.waitForFunction(() => window.tf3dGl && window.tf3dGl() && window.tf3dGl().loaded(), null, { timeout: 60_000 });
  await page.evaluate(() => { window.tf3dGl().jumpTo({ center: [-122.93, 50.08], zoom: 12.6, pitch: 62, bearing: 150 }); });
  await page.waitForFunction(() => { const g = window.tf3dGl(); return g.loaded() && !g.isMoving() && g.areTilesLoaded(); }, null, { timeout: 90_000 }).catch(() => {});
  await wait(3000);
}

// 1. Opening, at iPhone size: a new browser profile each time (the app's first open of the day).
async function opening(site) {
  const ctx = await context(PHONE), page = await ctx.newPage();
  try {
    await page.goto(site + "index.html", { waitUntil: "commit", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { state: "visible", timeout: 30_000 });
    return Math.round(await page.evaluate(() => performance.now()));
  } finally { await ctx.close(); }
}
// 1b. French against English (round 5 B1, 2026-12-18): French opened 0.8-1.6 s slower than English (3.5-3.6 s on LTE, over
// the 2-second rule) because the French translator looked its own French up again after each change it made, every time
// through all ~1,500 of its rules. At iPhone size with the processor 4x slower, English and French take turns 3 times;
// the browser's script time (steady on one computer, unlike the clock) is compared. French's extra work fails over
// FR_EXTRA of English's own script work plus FR_EXTRA_MS, so a slower test computer moves both alike (before the fix:
// 1,826 ms extra on 563 ms here, 3,782 on 1,072 ms in the computer check; after: 294 on 563, 485 on 1,075).
const FR_EXTRA = 0.9, FR_EXTRA_MS = 200;
async function frenchOpen(site) {
  const one = async (lang) => {
    const ctx = await context(PHONE), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
    try {
      await ctx.addInitScript((l) => { try { localStorage.setItem("tf:lang", l); } catch {} }, lang);
      await cdp.send("Performance.enable");
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await page.goto(site + "index.html", { waitUntil: "commit", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { state: "visible", timeout: 60_000 });
      const open = Math.round(await page.evaluate(() => performance.now()));
      const m = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value]));
      if (lang === "fr" && !(await page.evaluate(() => document.documentElement.lang === "fr-CA"))) throw new Error("the page didn't open in French");
      return { open, script: Math.round(m.ScriptDuration * 1000) };
    } finally { await ctx.close(); }
  };
  const en = [], fr = [];
  for (let i = 0; i < 3; i++) { en.push(await one("en")); fr.push(await one("fr")); }
  const m = (a, k) => mid(a.map((x) => x[k]));
  return { en: m(en, "open"), fr: m(fr, "open"), enScript: m(en, "script"), frScript: m(fr, "script"), extra: Math.max(0, m(fr, "script") - m(en, "script")),
    limit: Math.round(m(en, "script") * FR_EXTRA + FR_EXTRA_MS) };
}
// 2. Turning and moving Skiing's 3D map with the mouse, at computer size: every frame's time while it moves.
async function turning(site, label, round) {
  const ctx = await context(DESK), page = await ctx.newPage();
  try {
    await firstOpen(page, site);
    await skiing3d(page);
    await page.evaluate(() => {
      const g = window.tf3dGl(), f = (window.__frames = []);
      let last = 0;
      g.on("movestart", () => { window.__gpu.moving = true; });
      g.on("moveend", () => { window.__gpu.moving = false; });
      const tick = (t) => { if (window.__gpu.moving && last) f.push(t - last); last = t; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      // MapLibre's own frame step on the processor, each moving frame (alex 2026-12-01: 15 to 22 frames a second while
      // turning Skiing 3D, all of it processor work that the frame times of a test computer hide behind its slow drawing).
      const w = (window.__work = []), render = g._render;
      g._render = function () { const t0 = performance.now(); try { return render.apply(this, arguments); } finally { if (window.__gpu.moving) w.push(performance.now() - t0); } };
    });
    const c = await page.evaluate(() => { const b = window.tf3dGl().getCanvas().getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await page.mouse.move(c[0], c[1]);
    await page.mouse.down({ button: "right" });   // turn
    for (let i = 1; i <= 40; i++) { await page.mouse.move(c[0] + i * 12, c[1] + Math.sin(i / 6) * 20); await wait(40); }
    await page.mouse.up({ button: "right" });
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    await wait(800);
    await page.mouse.move(c[0], c[1]);
    await page.mouse.down();   // move the map
    for (let i = 1; i <= 30; i++) { await page.mouse.move(c[0] - i * 10, c[1] - i * 4); await wait(40); }
    await page.mouse.up();
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    await wait(800);
    if (round === 0) await page.screenshot({ path: join(OUT, `turn-${label}.png`) }).catch(() => {});
    const r = await page.evaluate(() => {
      const f = window.__frames.slice().sort((a, b) => a - b);
      const w = window.__work.slice().sort((a, b) => a - b);
      return { n: f.length, worst: Math.round(f[f.length - 1] || 0), p95: Math.round(f[Math.floor(f.length * 0.95)] || 0), reads: window.__gpu.movingReads,
        work: w.length ? Math.round(w[w.length >> 1] * 10) / 10 : null };
    });
    return r;
  } finally { await ctx.close(); }
}
// 3. Memory in Skiing 3D at iPhone size, after a turn: JS heap (after a clean-up), pictures on the graphics card, layers.
async function memory(site) {
  const ctx = await context(PHONE), page = await ctx.newPage();
  try {
    await firstOpen(page, site);
    await skiing3d(page);
    await page.evaluate(() => new Promise((ok) => { const g = window.tf3dGl(); g.easeTo({ bearing: g.getBearing() + 120, duration: 2500 }); g.once("moveend", ok); setTimeout(ok, 8000); }));
    await page.waitForFunction(() => { const g = window.tf3dGl(); return !g.isMoving() && g.areTilesLoaded(); }, null, { timeout: 60_000 }).catch(() => {});
    await wait(3000);
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("HeapProfiler.collectGarbage");
    await cdp.send("Performance.enable");
    const m = await cdp.send("Performance.getMetrics");
    const heap = Math.round(((m.metrics.find((x) => x.name === "JSHeapUsedSize") || {}).value || 0) / 1048576);
    const r = await page.evaluate(() => {
      let bytes = 0; for (const b of window.__gpu.tex.values()) bytes += b;
      const lf = window.tfLeaflet, g = window.tf3dGl && window.tf3dGl();
      return { gpu: Math.round(bytes / 1048576), textures: window.__gpu.tex.size, layers: (lf ? Object.keys(lf._layers || {}).length : 0) + (g ? g.getStyle().layers.length : 0) };
    });
    return { heap, ...r };
  } finally { await ctx.close(); }
}

// 3b. What each visit to Adventure moto keeps in memory (long-use test 2027-01-01).
async function motoVisits(site) {
  const ctx = await context(PHONE), page = await ctx.newPage();
  try { return await motoKeeps({ page, ctx }, site); } finally { await ctx.close(); }
}

// 6. Turning the 3D map like on alex's laptop (alex 2026-12-10: Windows, Intel graphics built into the processor,
// 1732 x 1069: "slow rotation in mtb, ski ... after a while sometime it lag and adv is laging"). This test computer draws
// 3D in software, where a question to the "graphics card" answers at once; on a laptop's built-in graphics each one
// stops the page until the card has caught up (40 to 150 ms each, 2026-12-10, #1228). So the test counts them instead of
// timing them: every call that makes the page wait on the graphics card while the map turns, in MTB (Map), Adventure moto
// (ADV topo) and Skiing (Winter), at alex's window size, the processor slowed 2x like a laptop's. Fails when a sport
// waits (twice or more) while main doesn't, or clearly more than main, and when its frames are clearly slower than main's.
// Shader set-up (the card compiles a program the first time a kind of layer is drawn) is a wait too, counted on its own:
// it may only grow with main's. A stop: a frame over 100 ms and over 2.5 times the middle frame (this computer's software
// drawing makes every frame slow at this size; a stop stands out from the others).
const LAPTOP = { viewport: { width: 1732, height: 1069 }, deviceScaleFactor: 1, locale: "en-CA", timezoneId: "America/Vancouver", serviceWorkers: "block",
  geolocation: { latitude: 50.1163, longitude: -122.9574 }, permissions: ["geolocation"] };
const LAPTOP_SPORTS = [["mtb", "MTB"], ["moto", "Adventure moto"], ["ski", "Skiing"]].filter(([sp]) => inPart("speed", "laptop " + sp));
function gpuWaits() {
  const s = (window.__waits = { moving: false, stalls: 0, compiles: 0, kinds: {} });
  // Calls that return an answer from the graphics card, so the page stops until the card has done everything before.
  const STALL = ["readPixels", "checkFramebufferStatus", "getError", "finish", "getBufferSubData", "clientWaitSync", "getSyncParameter", "getQueryParameter"];   // wording-ok
  const COMPILE = ["getShaderParameter", "getProgramParameter"];   // wording-ok
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext].filter(Boolean)) {
    const P = C.prototype;
    for (const name of STALL.concat(COMPILE)) {
      const f = P[name];
      if (typeof f !== "function") continue;
      const kind = COMPILE.includes(name) ? "compiles" : "stalls";
      // Only the 3D map's own drawing, while it moves (not the flat map or a page's own canvas).
      P[name] = function () {
        if (s.moving) { const g = window.tf3dGl && window.tf3dGl(); if (g && g.painter && g.painter.context && g.painter.context.gl === this) { s[kind]++; s.kinds[name] = (s.kinds[name] || 0) + 1; } }
        return f.apply(this, arguments);
      };
    }
  }
}
async function laptop(site, sport, label, round) {
  const ctx = await context(LAPTOP);
  await ctx.addInitScript(gpuWaits);
  await ctx.addInitScript((s) => { try { localStorage.setItem("tf:sport", JSON.stringify(s)); } catch {} }, sport);
  const page = await ctx.newPage();
  try {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
    // Skiing opens straight into its 3D map here, so its first frames (0.3-0.9 s each in software, back to back) can hold
    // the Sport button back too: PR 1444 (a Hunting-only change) hit "laptop Skiing: page.waitForSelector: Timeout
    // 30000ms" on both of its runs (2026-12-21) while main passed and the same copy passed on another computer. The
    // same 60 s as the waits below. This wait is before anything is timed, so no measured number changes.
    await firstOpen(page, site, 60_000);
    // The app sets the sport before the page has finished loading, but Skiing opens its 3D map at once, and on this test
    // computer (3D drawn in software, processor slowed 2x) its frames take 0.3-0.9 s back to back while the ground comes
    // in: the test's own look at the Sport menu waited behind them over 15 s on slower runners (PRs 1350, 1351,
    // 2026-12-15, "laptop Skiing: Timeout 15000ms" on one side only). The same 60 s as the 3D waits below.
    await page.waitForFunction((s) => (document.getElementById("sport") || {}).value === s, sport, { timeout: 60_000 });
    await wait(5000);
    await page.keyboard.press("Escape").catch(() => {});
    const in3d = () => page.evaluate(() => !!(window.tf3dGl && window.tf3dGl() && window.tf3dGl().terrain));
    if (!(await in3d())) { await page.locator("#btn3d").first().click({ timeout: 8000 }); await wait(6000); }
    await page.waitForFunction(() => window.tf3dGl && window.tf3dGl() && window.tf3dGl().terrain && window.tf3dGl().loaded(), null, { timeout: 60_000 });
    // The view the sport opens on, once its ground is in (what a person sees before turning).
    await page.waitForFunction(() => { const g = window.tf3dGl(); return g.loaded() && !g.isMoving() && g.areTilesLoaded(); }, null, { timeout: 60_000 }).catch(() => {});
    await wait(3000);
    // The one-time terms can come up late with the processor slowed (Skiing's 3D map opening): under it the turn moves
    // nothing, and main's Skiing turn measured 0 frames on every run until 2026-12-12.
    const terms = page.locator("dialog.tf-terms[open] [data-terms=ok]");
    if (await terms.isVisible().catch(() => false)) { await terms.click({ timeout: 5000 }).catch(() => {}); await wait(800); }
    await page.evaluate(() => {
      const g = window.tf3dGl(), f = (window.__lapFrames = []), s = window.__waits;
      let last = 0;
      g.on("movestart", () => { s.moving = true; });
      g.on("moveend", () => { s.moving = false; });
      const tick = (t) => { if (s.moving && last) f.push(t - last); last = t; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    const c = await page.evaluate(() => { const b = window.tf3dGl().getCanvas().getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    // Two turns with a pause between them, as in alex's recordings: new ground comes into view each time.
    for (const dir of [1, -1]) {
      await page.mouse.move(c[0], c[1]);
      await page.mouse.down({ button: "right" });
      for (let i = 1; i <= 35; i++) { await page.mouse.move(c[0] + dir * i * 14, c[1] + Math.sin(i / 6) * 20); await wait(40); }
      await page.mouse.up({ button: "right" });
      await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
      await wait(1200);
    }
    if (round === 0) await page.screenshot({ path: join(OUT, `laptop-${sport}-${label}.png`) }).catch(() => {});
    return await page.evaluate(() => {
      const f = window.__lapFrames.slice().sort((a, b) => a - b), s = window.__waits;
      return { n: f.length, p95: Math.round(f[Math.floor(f.length * 0.95)] || 0), worst: Math.round(f[f.length - 1] || 0), stops: f.filter((x) => x > Math.max(100, 2.5 * (f[f.length >> 1] || 0))).length,
        stalls: s.stalls, compiles: s.compiles, kinds: s.kinds };
    });
  } catch (e) {
    // What the page showed when a sport couldn't be measured, so the next one isn't a guess.
    await page.screenshot({ path: join(OUT, `laptop-${sport}-${label}-failed.png`) }).catch(() => {});
    throw e;
  } finally { await ctx.close(); }
}

// Each sport on its own: one that can't be measured is listed and the others still run.
async function laptopAll(site, label, round, sports = LAPTOP_SPORTS) {
  const out = {};
  for (const [sport, name] of sports) {
    try { out[sport] = await laptop(site, sport, label, round); }
    catch (e) { errors.push(`${label.replace(/-/g, " ")}, laptop ${name}: ${String(e.message || e).split("\n")[0].slice(0, 160)}`); }
  }
  return out;
}
// 4. Switches at iPhone size with the processor slowed 4x, as a mid-range phone (alex 2026-12-07: "When I changed from
// hunting to mtb it took to long for the trails to appear. The 2sec roule apply for everything", "Test when you change
// the keys too"). Opened in Hunting, then MTB picked from the Sport menu: the time to its first trail line on the map.
// Then every Layers switch in MTB, on and off: the time until the map has its layers and the page answers taps again
// (the slowest one counts). Before the fix of 2026-12-07 MTB's first trails took about 2.6 s here.
async function switches(site) {
  const ctx = await context(PHONE), page = await ctx.newPage();
  // Where the page went and at which step, said with a failure: "Execution context was destroyed" alone (2026-12-28,
  // pull request 1539) didn't tell a reload of the app from a step back out of it.
  let at = "opening Hunting";
  const went = [], t0 = Date.now();
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) went.push(`${f.url().replace(site, "/")} at ${Math.round((Date.now() - t0) / 1000)} s (${at})`); });
  try {
    await ctx.addInitScript(() => { try { if (!sessionStorage.tfSpeedSport) { sessionStorage.tfSpeedSport = 1; localStorage.setItem("tf:sport", JSON.stringify("hunt")); } } catch {} });
    const cdp = await ctx.newCDPSession(page);
    // The app's own history steps with who asked for them, said as they happen: a page that left takes its own list along
    // (2026-12-30, pull request 1562: the page left between MTB and Skiing, and nothing said why).
    const steps = [];
    page.on("console", (m) => { if (m.text().startsWith("tfnav ")) { steps.push(`${m.text().slice(6)} at ${((Date.now() - t0) / 1000).toFixed(1)} s`); if (steps.length > 12) steps.shift(); } });
    went.steps = steps;
    await ctx.addInitScript(() => {
      const from = () => new Error().stack.split("\n").slice(3, 6).map((s) => s.trim().replace(/^at /, "").replace(/https?:\/\/[^/]+\//, "").replace(/\?[^:]*/, "")).join(" < ");
      for (const k of ["pushState", "back", "go", "forward"]) { const f = history[k]; history[k] = function (...a) { console.debug(`tfnav ${k}${k === "pushState" ? " " + JSON.stringify(a[0]) : ""} from ${from()}`); return f.apply(this, a); }; }
      addEventListener("popstate", (e) => console.debug(`tfnav popstate ${JSON.stringify(e.state)}`), true);
    });
    // Who asked for a page load (a script, a reload, a link), so the next failure names it.
    await cdp.send("Page.enable");
    cdp.on("Page.frameRequestedNavigation", (e) => went.push(`asked for ${String(e.url).replace(site, "/")} by ${e.reason} at ${Math.round((Date.now() - t0) / 1000)} s (${at})`));
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await firstOpen(page, site);
    await page.waitForFunction(() => document.body.classList.contains("sport-hunt"), null, { timeout: 20_000 });
    await wait(9000);   // the person looks at the Hunting map a moment first
    await page.evaluate(() => {
      const s = (window.__sw = { t0: 0, first: 0, ski0: 0, ski: 0, ev: [], busy: [] });
      window.tfLeaflet.on("layeradd", (e) => {
        const o = e.layer.options || {}, pane = (o.renderer && o.renderer.options && o.renderer.options.pane) || o.pane;
        if (s.t0 && !s.first && pane === "allTrails") s.first = performance.now() - s.t0;
        // Skiing's first route line on the map (not a hut dot: those come with the index, before any route)
        if (s.ski0 && !s.ski && pane === "ski" && e.layer instanceof L.Polyline && window.tfSki && window.tfSki.routes && window.tfSki.routes().length) s.ski = performance.now() - s.ski0;
      });
      window.tfLeaflet.on("layeradd layerremove", () => s.ev.push(performance.now()));
      new PerformanceObserver((l) => l.getEntries().forEach((e) => s.busy.push(e.startTime + e.duration))).observe({ type: "longtask" });
    });
    at = "Hunting to MTB";
    await page.click("#sportMapBtn");
    await page.evaluate(() => { window.__sw.t0 = performance.now(); });
    await page.click("#sportMenu [data-sport=mtb]");
    await page.waitForFunction(() => window.__sw.first > 0, null, { timeout: 20_000, polling: 100 }).catch(() => {});
    const mtb = Math.round(await page.evaluate(() => window.__sw.first)) || null;
    await wait(6000);
    // Every Layers switch in MTB, on and off (styles and Tilt for 3D left out; Old vs new photos has its own step, 5).
    let worst = 0, worstName = "", roads = null, areas = null;
    at = "Layers switches";
    await page.click("#layersBtn").catch(() => {});
    await wait(600);
    const n = await page.evaluate(() => document.querySelectorAll("#layersMenu .lm-list button[aria-pressed]:not(#tilt3dBtn):not(#photoBtn)").length);
    for (let i = 0; i < n; i++) {
      for (let pass = 0; pass < 2; pass++) {
        const r = await page.evaluate(async (i) => {
          const el = document.querySelectorAll("#layersMenu .lm-list button[aria-pressed]:not(#tilt3dBtn):not(#photoBtn)")[i];
          if (!el || !(el.offsetWidth || el.offsetHeight)) return null;
          const s = window.__sw;
          // Only once the map is quiet (nothing changed and the page free for 800 ms, up to 6 s): what is still loading
          // isn't counted to the switch.
          for (let k = 0; k < 60 && performance.now() - Math.max(0, ...s.ev, ...s.busy) < 800; k++) await new Promise((ok) => setTimeout(ok, 100));
          s.ev = []; s.busy = [];
          const t0 = performance.now(); el.click();
          // Done once nothing changed on the map and the page was free for 600 ms (up to 5 s).
          for (let k = 0; k < 50; k++) {
            await new Promise((ok) => setTimeout(ok, 100));
            const last = Math.max(t0, ...s.ev, ...s.busy);
            if (performance.now() - last > 600) break;
          }
          return { ms: Math.max(0, ...s.ev, ...s.busy) - t0 > 0 ? Math.round(Math.max(0, ...s.ev, ...s.busy) - t0) : 0, name: (el.querySelector(".lm-nm") || el).textContent.trim().slice(0, 40), open: !document.getElementById("layersMenu").hidden };
        }, i);
        if (!r) break;
        at = `after Layers: ${r.name} ${pass ? "off" : "on"}`;
        if (process.env.SW_DEBUG) console.log(`    ${site} ${r.name} ${pass ? "off" : "on"} ${r.ms}`);
        if (r.ms > worst) { worst = r.ms; worstName = `${r.name} ${pass ? "off" : "on"}`; }
        // Forest roads and Logging areas on, each on its own (their roads file read and drawn; ~1.2-1.4 s before
        // 2026-12-07 with one map line per road and the big closures file waited for first).
        if (!pass && /Forest roads/.test(r.name)) roads = r.ms;
        if (!pass && /Logging areas/.test(r.name)) areas = r.ms;
        if (!r.open) { await page.click("#layersBtn").catch(() => {}); await wait(400); }
      }
    }
    // Then Skiing from the Sport menu: the time to its first ski routes (2026-12-07: the home regions' routes were one
    // 4 MB file, data/ski.json, read whole before any route showed; now data/ski-home/ squares around the map).
    at = "MTB to Skiing";
    await page.keyboard.press("Escape").catch(() => {});
    await wait(600);
    // The same taps as a person, made in the page: the Layers sheet left open by the loop above can cover the button.
    // The time is taken by the page when the first route line is added to the map (asking from the test after a wait
    // counted the time the busy page took to answer too).
    await page.evaluate(async () => {
      document.getElementById("sportMapBtn").click();
      await new Promise((ok) => setTimeout(ok, 300));
      window.__sw.ski0 = performance.now();
      document.querySelector("#sportMenu [data-sport=ski]").click();
    });
    await page.waitForFunction(() => window.__sw.ski > 0, null, { timeout: 20_000, polling: 100 }).catch(() => {});
    const ski = Math.round(await page.evaluate(() => window.__sw.ski)) || null;
    return { mtb, layers: worst, layer: worstName, ski, roads, areas };
  } catch (e) {
    throw new Error(`${String(e.message || e).split("\n")[0]} Step: ${at}. Pages: ${went.join(", ") || "none"}. History: ${(went.steps || []).join("; ") || "none"}`);
  } finally { await ctx.close(); }
}

// 5. Old vs new photos in MTB at iPhone size, processor 4x slower, with Esri's photo archive played by the test (each
// tile map answer after 150 ms, as on a phone's signal; each photo's date after 2 s, as Esri's photo metadata took
// 0.7 to 3.5 s on 2026-12-07; 16 photos here): the time from the switch to the photos on the map. It waited for every
// photo and every date first (about 7 to 19 s with the real archive; alex 2026-12-07: "The 2sec roule apply for everything").
async function photos(site) {
  const ctx = await context(PHONE), page = await ctx.newPage();
  try {
    await ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); } catch {} });
    const N = 16, later = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    await page.route("https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/**", (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify(Object.fromEntries(Array.from({ length: N }, (_, i) => [String(100 + i), { itemTitle: `World Imagery (Wayback ${2025 - i}-06-01)`,
        itemURL: `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${100 + i}/{level}/{row}/{col}`,
        metadataLayerUrl: `https://metadata.maptiles.arcgis.com/arcgis/rest/services/World_Imagery_Metadata_${100 + i}/MapServer` }]))) }));
    await page.route("https://wayback.maptiles.arcgis.com/**", async (r) => {
      const u = r.request().url(), m = u.match(/tilemap\/(\d+)\//);
      if (!m) return r.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: PNG });
      await later(150);
      return r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ data: [1], select: [+m[1]] }) });
    });
    await page.route("https://metadata.maptiles.arcgis.com/**", async (r) => {
      const y = 2025 - (+(r.request().url().match(/Metadata_(\d+)/) || [0, 100])[1] - 100);
      await later(2000);
      return r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ features: [{ attributes: { SRC_DATE2: Date.UTC(y, 5, 1), SRC_RES: 0.5 } }] }) });
    });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await firstOpen(page, site);
    await wait(8000);
    await page.click("#layersBtn");
    await wait(800);
    return Math.round(await page.evaluate(() => new Promise((ok) => {
      const m = window.tfLeaflet, t0 = performance.now();
      const done = (e) => { if ((e.layer.options || {}).pane === "psNew") { m.off("layeradd", done); ok(performance.now() - t0); } };
      m.on("layeradd", done);
      setTimeout(() => ok(30000), 30000);
      // In each sport page's Plan and tools since layout step 3 (tfPhotoSlider.open); in Layers on main before it.
      if (window.tfPhotoSlider && window.tfPhotoSlider.open) window.tfPhotoSlider.open();
      else [...document.querySelectorAll("#layersMenu button")].find((b) => /Old vs new/.test(b.textContent)).click();
    })));
  } finally { await ctx.close(); }
}

// 7. Native 3D's trails (alex 2026-12-11, "Speed up trails in native 3D"): MTB at iPhone size, the processor 4x slower,
// an iPhone app played by the test with the copy's own native 3D keys (ios-app NativeLayers.swift). Native 3D moved 8
// times, a fifth of the trail box each way round a square, trails coming and going each time: the trail text the page sends to the phone's map per
// move (the whole 0.7-1.5 MB before trailDiff), and the page's own script time per move.
async function iosKeysOf(dir) {
  const d = join(dir, "ios-app/plugins/TrailMap/ios/Sources/TrailMap"), keys = new Set();
  for (const f of (await readdir(d).catch(() => [])).filter((f) => f.endsWith(".swift"))) {
    const t = await readFile(join(d, f), "utf8");
    for (const m of t.matchAll(/\b(?:let key = |NativeOverlay\(key:\s*)"([^"]+)"/g)) keys.add(m[1]);
  }
  return [...keys];
}
function iosApp({ keys }) {
  const tm = (window.__tm = { on: {}, sent: 0, updates: 0 });
  const ok = (v) => Promise.resolve(v);
  const size = (o) => ["lines", "dots", "addLines", "addDots", "gone"].reduce((n, k) => n + String(o[k] || "").length, 0);
  const TrailMap = {
    features: () => ok({ keys }),
    open: (o) => { tm.opened = true; tm.sent += size(o); return ok(undefined); },
    update: (o) => { tm.sent += size(o); tm.updates++; return ok(); },
    layer: () => ok(), offline: () => ok({ areas: {} }), close: () => ok(),
    addListener: (name, fn) => { (tm.on[name] = tm.on[name] || []).push(fn); return ok({ remove() {} }); },
  };
  const other = () => new Proxy({}, { get: (_, k) => (k === "then" ? undefined : () => ok(k === "addListener" ? { remove() {} } : {})) });
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", isPluginAvailable: (n) => n === "TrailMap",
    registerPlugin: (n) => (n === "TrailMap" ? TrailMap : other()), Plugins: { TrailMap } };
  try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); localStorage.setItem("tf:terms", JSON.stringify({ v: 99, t: Date.now() })); localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now()); } catch {}
}
async function native(site, dir) {
  const ctx = await context(PHONE), page = await ctx.newPage();
  try {
    await ctx.addInitScript(iosApp, { keys: await iosKeysOf(dir) });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Performance.enable");
    await firstOpen(page, site);
    await wait(8000);
    await page.evaluate(() => document.getElementById("btn3d").click());
    await page.waitForFunction(() => window.__tm.opened && window.tfNative && window.tfNative.isOpen(), null, { timeout: 15_000 });
    await wait(3000);
    const script = async () => (await cdp.send("Performance.getMetrics")).metrics.find((m) => m.name === "ScriptDuration").value * 1000;
    const s0 = await page.evaluate(() => window.__tm.sent), t0 = await script(), MOVES = 8;
    for (let i = 0; i < MOVES; i++) {
      // a fifth of the trail box each time (2 screens around the view), round a square: trails come and go
      await page.evaluate((i) => { const m = window.tfLeaflet, c = m.getCenter(), d = [[1, 0], [0, 1], [-1, 0], [0, -1]][i % 4]; window.__tm.on.moved.forEach((f) => f({ lat: c.lat + d[0] * 0.13, lon: c.lng + d[1] * 0.15, zoom: m.getZoom() - 1, bearing: 0, pitch: 60, hand: true })); }, i);
      await wait(2000);
    }
    const t1 = await script(), r = await page.evaluate(() => ({ sent: window.__tm.sent, updates: window.__tm.updates }));
    return { kb: Math.round((r.sent - s0) / MOVES / 1024), script: Math.round((t1 - t0) / MOVES), updates: r.updates };
  } finally { await ctx.close(); }
}

const copies = [["main", BASE], ["this change", HERE]].filter(([, d]) => d);
const servers = await Promise.all(copies.map(([, d]) => serve(d)));
const sites = servers.map((s) => `http://127.0.0.1:${s.address().port}/`);
const got = copies.map(() => ({ open: [], frOpen: [], enOpen: [], frExtra: [], frLimit: [], worst: [], p95: [], reads: [], work: [], heap: [], gpu: [], textures: [], layers: [], keeps: [], mtb: [], toggle: [], photos: [], ski: [], roads: [], areas: [], nkb: [], nscript: [] }));
const errors = [], slowest = [];
// The steps this run does: ONLY's, or this machine's part of them (scripts/ci/parts.mjs), or all.
const runs = (what) => (!process.env.ONLY || process.env.ONLY.split(",").includes(what)) && (what === "laptop" ? LAPTOP_SPORTS.length > 0 : inPart("speed", what));
const STEPS = ["opening", "french", "turning", "memory", "motoVisits", "switches", "photos", "laptop", "native"].filter(runs);
if (partText) console.log(`Speed check${partText}: ${STEPS.map((w) => (w === "laptop" ? `laptop (${LAPTOP_SPORTS.map(([, n]) => n).join(", ")})` : w)).join(", ")}`);
// One step in one copy (0 is main when there is a BASE), its numbers kept in got.
async function measure(i, what, round, sports) {
  const [label, dir] = copies[i], site = sites[i], g = got[i], name = label.replace(/\s+/g, "-");
  try {
    const r = await { opening: () => opening(site), french: () => frenchOpen(site), turning: () => turning(site, name, round), memory: () => memory(site), motoVisits: () => motoVisits(site),
      switches: () => switches(site), photos: () => photos(site), laptop: () => laptopAll(site, name, round, sports), native: () => native(site, dir) }[what]();
    if (what === "opening") g.open.push(r);
    else if (what === "french") { g.enOpen.push(r.en); g.frOpen.push(r.fr); g.frExtra.push(r.extra); g.frLimit.push(r.limit); }
    else if (what === "turning") { g.worst.push(r.worst); g.p95.push(r.p95); g.reads.push(r.reads); g.work.push(r.work); }
    else if (what === "memory") { g.heap.push(r.heap); g.gpu.push(r.gpu); g.textures.push(r.textures); g.layers.push(r.layers); }
    else if (what === "motoVisits") g.keeps.push(r.keeps);
    else if (what === "photos") g.photos.push(r);
    else if (what === "native") { g.nkb.push(r.kb); g.nscript.push(r.script); }
    else if (what === "laptop") { for (const [sp, x] of Object.entries(r)) for (const k of ["p95", "worst", "stops", "stalls", "compiles"]) (g[`${sp}:${k}`] = g[`${sp}:${k}`] || []).push(x[k]); }
    else { g.mtb.push(r.mtb); g.toggle.push(r.layers); g.ski.push(r.ski); if (r.layer) slowest[i] = r.layer; if (r.roads != null) g.roads.push(r.roads); if (r.areas != null) g.areas.push(r.areas); }
    console.log(`  round ${round + 1}, ${label}, ${what}: ${JSON.stringify(r)}`);
  } catch (e) { errors.push(`${label}, ${what}: ${String(e.message || e).split("\n")[0].slice(0, 160)}`); console.log(`  round ${round + 1}, ${label}, ${what}: failed: ${e.message}`); }
}
for (let round = 0; round < ROUNDS; round++) {
  // main and this change take turns, starting with the other one each round, so a slower moment hits both alike.
  const order = copies.map((_, i) => i);
  if (round % 2) order.reverse();
  for (const i of order) for (const what of STEPS) await measure(i, what, round);
}
// A step either copy couldn't do is done once more by both, one right after the other, and those numbers count: a slow test
// computer runs out of its 60 s in either (PR 1565, 2026-12-30: turning, in both; PR 1566 the same day: a page that didn't
// open in this change only). One this change really can't do runs out again, and fails below.
const KEYS = { opening: ["open"], french: ["frExtra", "frLimit", "enOpen", "frOpen"], turning: ["worst", "p95", "reads", "work"], memory: ["heap", "gpu", "textures", "layers"], motoVisits: ["keeps"],
  switches: ["mtb", "toggle", "ski", "roads", "areas"], photos: ["photos"], native: ["nkb", "nscript"] };
const noMain = [];   // still not measured on main: nothing to compare with, and the summary says so
if (BASE) for (const what of STEPS) {
  const lost = (g, k) => mid(g[k] || []) == null, any = (k) => got.some((g) => lost(g, k));
  const sports = what === "laptop" ? LAPTOP_SPORTS.filter(([sp]) => any(`${sp}:stalls`)) : null;
  if (sports ? !sports.length : !any(KEYS[what][0])) continue;
  const name = what + (sports ? ` (${sports.map(([, n]) => n).join(", ")})` : "");
  console.log(`  ${name} couldn't be measured: both once more`);
  for (let k = errors.length - 1; k >= 0; k--) if (sports ? sports.some(([, n]) => errors[k].includes(`, laptop ${n}:`)) : errors[k].includes(`, ${what}: `)) errors.splice(k, 1);
  const sets = sports ? sports.map(([sp]) => ["stalls", "p95", "worst", "stops", "compiles"].map((x) => `${sp}:${x}`)) : [KEYS[what]];
  const first = got.map((g) => Object.fromEntries(sets.flat().map((k) => [k, g[k] || []])));
  for (const g of got) for (const k of sets.flat()) g[k] = [];
  for (const i of copies.keys()) await measure(i, what, ROUNDS, sports || undefined);
  // Done the first time and out of time now: it was measured, so its first numbers count.
  got.forEach((g, i) => { for (const set of sets) if (lost(g, set[0])) for (const k of set) g[k] = first[i][k]; });
  if (sets.some((set) => lost(got[0], set[0]))) noMain.push(name);
}
await browser.close();
servers.forEach((s) => s.close());

// The middle of the rounds, then this change against main.
const M = got.map((g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, mid(v)])));
const head = M[M.length - 1], base = BASE ? M[0] : null;
const problems = [];
const worse = (k, pct, abs) => base && head[k] != null && base[k] != null && head[k] > base[k] * (1 + pct / 100) + abs;
// "Slower than main" past the test computer's noise: one round of a step can vary 6-10% between two runs of the same
// code (Skiing's first routes, 2026-12-08: main 3944 ms against 4354 ms, main 6943 ms against 7360 ms, on changes that
// didn't touch Skiing), so over 2 s fails only when more than 12% plus 150 ms slower (doubled with one round).
const overTwo = (k) => base && head[k] != null && base[k] != null && head[k] > 2000 && head[k] > base[k] * (1 + 0.12 * LOOSE) + 150 * LOOSE;
if (worse("open", OPEN_PCT, OPEN_MS)) problems.push(`opening takes ${head.open} ms, main ${base.open} ms`);
if (overTwo("open")) problems.push(`opening takes ${head.open} ms, over the 2-second rule and slower than main (${base.open} ms)`);
if (base && head.frExtra != null && head.frLimit != null && head.frExtra > head.frLimit) problems.push(`French opening does ${head.frExtra} ms more script work than English (processor 4x slower; over ${head.frLimit} ms: the French words slow the start)`);
if (worse("frExtra", 50, 150 * LOOSE)) problems.push(`French opening does ${head.frExtra} ms more script work than English, main ${base.frExtra} ms`);
if (worse("worst", FRAME_PCT, FRAME_MS)) problems.push(`the worst frame while turning and moving the 3D map is ${head.worst} ms, main ${base.worst} ms`);
if (worse("p95", FRAME_PCT, FRAME_MS / 3)) problems.push(`most frames while turning and moving the 3D map take up to ${head.p95} ms, main ${base.p95} ms`);
if (worse("work", WORK_PCT, WORK_MS)) problems.push(`the map's own processor work for a frame of the turn is ${head.work} ms, main ${base.work} ms`);
if (base && head.reads > 0 && base.reads === 0) problems.push(`the page waits on the graphics card ${head.reads} time(s) while the 3D map moves (main: never)`);
if (worse("heap", MEM_PCT, MEM_MB)) problems.push(`Skiing 3D holds ${head.heap} MB of JS heap, main ${base.heap} MB`);
if (worse("gpu", MEM_PCT, MEM_MB)) problems.push(`Skiing 3D holds ${head.gpu} MB of pictures on the graphics card, main ${base.gpu} MB`);
if (worse("layers", MEM_PCT, 20)) problems.push(`Skiing 3D has ${head.layers} map layers, main ${base.layers}`);
if (head.keeps > MOTO_KEEPS) problems.push(`each visit to Adventure moto keeps ${head.keeps} MB in memory (limit ${MOTO_KEEPS} MB)`);
// The 2-second rule (alex 2026-12-07): over 2 s and slower than main fails; so does clearly slower than main.
if (worse("mtb", OPEN_PCT, OPEN_MS)) problems.push(`MTB's first trails after Hunting take ${head.mtb} ms, main ${base.mtb} ms`);
if (overTwo("mtb")) problems.push(`MTB's first trails after Hunting take ${head.mtb} ms, over the 2-second rule and slower than main (${base.mtb} ms)`);
if (worse("ski", OPEN_PCT, OPEN_MS)) problems.push(`Skiing's first routes after MTB take ${head.ski} ms, main ${base.ski} ms`);
// Held to 2 s since its files are read ahead in the other sports (winter.js warmSki; 3.7-4 s on main before, 2026-12-07).
if (overTwo("ski")) problems.push(`Skiing's first routes after MTB take ${head.ski} ms, over the 2-second rule and slower than main (${base.ski} ms)`);
if (worse("toggle", OPEN_PCT, OPEN_MS)) problems.push(`the slowest MTB Layers switch (${slowest[slowest.length - 1] || "?"}) takes ${head.toggle} ms, main ${base.toggle} ms`);
if (overTwo("toggle")) problems.push(`the slowest MTB Layers switch (${slowest[slowest.length - 1] || "?"}) takes ${head.toggle} ms, over the 2-second rule and slower than main (${base.toggle} ms)`);
for (const [k, what] of [["roads", "Forest roads"], ["areas", "Logging areas"]]) {
  if (worse(k, OPEN_PCT, OPEN_MS)) problems.push(`${what} on in MTB takes ${head[k]} ms, main ${base[k]} ms`);
  if (overTwo(k)) problems.push(`${what} on in MTB takes ${head[k]} ms, over the 2-second rule and slower than main (${base[k]} ms)`);
}
if (worse("photos", OPEN_PCT, OPEN_MS)) problems.push(`Old vs new photos take ${head.photos} ms to show, main ${base.photos} ms`);
if (overTwo("photos")) problems.push(`Old vs new photos take ${head.photos} ms to show, over the 2-second rule and slower than main (${base.photos} ms)`);
// Native 3D's trails (7): never more sent per move than main, and the page's work for a move not clearly slower.
if (base && head.nkb != null && base.nkb != null && head.nkb > base.nkb * 1.1 + 2) problems.push(`native 3D is sent ${head.nkb} KB of trails per move, main ${base.nkb} KB`);
if (worse("nscript", WORK_PCT * 2, 40 * LOOSE)) problems.push(`the page's own work for a native 3D move is ${head.nscript} ms, main ${base.nscript} ms`);
// The laptop turns (6): waits on the graphics card are counted, not timed, so they hold on this test computer too.
for (const [sp, name] of LAPTOP_SPORTS) {
  const k = (x) => `${sp}:${x}`;
  if (base && head[k("stalls")] > 1 && base[k("stalls")] === 0) problems.push(`turning ${name}'s 3D map, the page waits on the graphics card ${head[k("stalls")]} time(s) (main: never; each wait is a stop on a laptop's built-in graphics)`);
  else if (worse(k("stalls"), 25, 3)) problems.push(`turning ${name}'s 3D map, the page waits on the graphics card ${head[k("stalls")]} times, main ${base[k("stalls")]}`);
  if (worse(k("compiles"), 25, 3)) problems.push(`turning ${name}'s 3D map sets up ${head[k("compiles")]} graphics programs mid-turn, main ${base[k("compiles")]}`);
  if (worse(k("p95"), FRAME_PCT, FRAME_MS / 3)) problems.push(`turning ${name}'s 3D map at laptop size, most frames take up to ${head[k("p95")]} ms, main ${base[k("p95")]} ms`);
  if (worse(k("worst"), FRAME_PCT, FRAME_MS)) problems.push(`turning ${name}'s 3D map at laptop size, the worst frame is ${head[k("worst")]} ms, main ${base[k("worst")]} ms`);
  if (worse(k("stops"), 50, 2)) problems.push(`turning ${name}'s 3D map at laptop size stops ${head[k("stops")]} times (frames far slower than the others), main ${base[k("stops")]}`);
}
if (base && runs("laptop") && LAPTOP_SPORTS.some(([sp]) => head[`${sp}:stalls`] == null))
  problems.push(`the laptop turn couldn't be measured in ${LAPTOP_SPORTS.filter(([sp]) => head[`${sp}:stalls`] == null).map(([, n]) => n).join(", ")}`);
const missing = ["open", "frExtra", "worst", "heap", "keeps", "mtb", "nkb"].filter((k) => head[k] == null && runs({ open: "opening", frExtra: "french", worst: "turning", heap: "memory", keeps: "motoVisits", mtb: "switches", nkb: "native" }[k]));
if (missing.length) problems.push(`this change couldn't be measured (${missing.join(", ")}): ${errors.filter((e) => e.startsWith("this change")).slice(0, 2).join("; ")}`);

const row = (name, k, unit) => partText && M.every((m) => m[k] == null) ? null : `| ${name} | ${M.map((m) => (m[k] == null ? "?" : `${m[k]}${unit}`)).join(" | ")} |`;
const md = [`## Speed and memory (Chromium, main against this change${partText})`, "",
  problems.length ? `**${problems.length} problem${problems.length > 1 ? "s" : ""}:** ${problems.join("; ")}.` : noMain.length ? `**Not compared, main couldn't be measured twice: ${noMain.join("; ")}.** The rest is not slower or heavier than main.` : BASE ? "**Not slower or heavier than main.**" : "Measured this copy only (no BASE).", "",
  `| Middle of ${ROUNDS} rounds | ${copies.map(([l]) => l).join(" | ")} |`, `|---|${copies.map(() => "---").join("|")}|`,
  row("Opening to the Sport button (iPhone size)", "open", " ms"), row("Opening in English, processor 4x slower", "enOpen", " ms"), row("Opening in French, processor 4x slower", "frOpen", " ms"),
  row("French opening's extra script work over English (processor 4x slower)", "frExtra", " ms"), row("Worst frame turning and moving Skiing 3D (computer)", "worst", " ms"),
  row("95% of frames under (computer)", "p95", " ms"), row("Processor work for a turning frame, middle (computer)", "work", " ms"), row("Waits on the graphics card while moving", "reads", ""),
  row("MTB's first trails after Hunting (iPhone size, processor 4x slower)", "mtb", " ms"), row("Skiing's first routes after MTB (iPhone size, processor 4x slower)", "ski", " ms"), row(`Slowest MTB Layers switch (${slowest[slowest.length - 1] || "?"})`, "toggle", " ms"),
  row("Forest roads on in MTB", "roads", " ms"), row("Logging areas on in MTB", "areas", " ms"),
  row("Old vs new photos on the map (archive played by the test)", "photos", " ms"),
  row("Native 3D in MTB: trail text sent per move (iPhone app played by the test)", "nkb", " KB"), row("Native 3D in MTB: page's script time per move (processor 4x slower)", "nscript", " ms"),
  ...LAPTOP_SPORTS.flatMap(([sp, n]) => [row(`${n} 3D turned at laptop size: 95% of frames under`, `${sp}:p95`, " ms"), row(`${n}: worst frame`, `${sp}:worst`, " ms"), row(`${n}: stops (frames far slower than the others)`, `${sp}:stops`, ""),
    row(`${n}: waits on the graphics card while turning`, `${sp}:stalls`, ""), row(`${n}: graphics programs set up while turning`, `${sp}:compiles`, "")]),
  row("JS heap in Skiing 3D (iPhone size)", "heap", " MB"), row("Pictures on the graphics card", "gpu", " MB"), row("Map layers", "layers", ""), row("Kept in memory by each visit to Adventure moto (iPhone size)", "keeps", " MB"), "",
  partText ? "The other rows are in the other parts." : "",
  "Times are from a test computer drawing 3D in software (much slower than a phone): only main against this change counts.",
  errors.length ? `\nSteps that failed: ${errors.slice(0, 6).join("; ")}` : ""].filter((l) => l != null).join("\n");
if (noMain.length) console.log(`::warning::Speed check: main couldn't be measured twice (${noMain.join("; ")}), so that was not compared.`);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md + "\n");
console.log("\n" + md);
process.exit(problems.length ? 1 : 0);
