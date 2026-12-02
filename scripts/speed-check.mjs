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
// Times come from a test computer drawing 3D in software: much slower than a phone, so only main against this change
// counts, never a number on its own. Both run in the same browser, one after the other, so they see the same computer.
//
// Run: BASE=../main-copy node scripts/speed-check.mjs   (needs playwright and its Chromium: Chromium is the browser that
// lets a test read memory and time the page's work). Without BASE it measures this folder only and fails nothing.
// Optional: ROUNDS (3; the computer check runs 1), OUT (speed-check-out), DATA (folder for data/ files a copy doesn't have;
// default this folder), CHROMIUM (a Chromium to use).

import { createServer } from "node:http";
import { readFile, mkdir, appendFile } from "node:fs/promises";
import { join, extname, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchRetry } from "./ci/fetch-retry.mjs";

const LIVE = "https://allduf.github.io/trail-finder/";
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
      const r = await fetchRetry(/^trail-finder-winter2?\//.test(path) ? new URL("../" + path, LIVE) : LIVE + path), body = Buffer.from(await r.arrayBuffer());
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
async function firstOpen(page, site) {
  await page.goto(site + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForSelector("#sportMapBtn", { state: "visible", timeout: 30_000 });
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
  await page.evaluate(() => window.tf3dGl().jumpTo({ center: [-122.93, 50.08], zoom: 12.6, pitch: 62, bearing: 150 }));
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

const copies = [["main", BASE], ["this change", HERE]].filter(([, d]) => d);
const servers = await Promise.all(copies.map(([, d]) => serve(d)));
const sites = servers.map((s) => `http://127.0.0.1:${s.address().port}/`);
const got = copies.map(() => ({ open: [], worst: [], p95: [], reads: [], work: [], heap: [], gpu: [], textures: [], layers: [] }));
const errors = [];
for (let round = 0; round < ROUNDS; round++) {
  // main and this change take turns, starting with the other one each round, so a slower moment hits both alike.
  const order = copies.map((_, i) => i);
  if (round % 2) order.reverse();
  for (const i of order) {
    const [label] = copies[i], site = sites[i], g = got[i];
    for (const [what, fn] of [["opening", () => opening(site)], ["turning", () => turning(site, label.replace(/\s+/g, "-"), round)], ["memory", () => memory(site)]]) {
      try {
        const r = await fn();
        if (what === "opening") g.open.push(r);
        else if (what === "turning") { g.worst.push(r.worst); g.p95.push(r.p95); g.reads.push(r.reads); g.work.push(r.work); }
        else { g.heap.push(r.heap); g.gpu.push(r.gpu); g.textures.push(r.textures); g.layers.push(r.layers); }
        console.log(`  round ${round + 1}, ${label}, ${what}: ${JSON.stringify(r)}`);
      } catch (e) { errors.push(`${label}, ${what}: ${String(e.message || e).split("\n")[0].slice(0, 160)}`); console.log(`  round ${round + 1}, ${label}, ${what}: failed: ${e.message}`); }
    }
  }
}
await browser.close();
servers.forEach((s) => s.close());

// The middle of the rounds, then this change against main.
const M = got.map((g) => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, mid(v)])));
const head = M[M.length - 1], base = BASE ? M[0] : null;
const problems = [];
const worse = (k, pct, abs) => base && head[k] != null && base[k] != null && head[k] > base[k] * (1 + pct / 100) + abs;
if (worse("open", OPEN_PCT, OPEN_MS)) problems.push(`opening takes ${head.open} ms, main ${base.open} ms`);
if (base && head.open != null && base.open != null && head.open > 2000 && head.open > base.open + 100 * LOOSE) problems.push(`opening takes ${head.open} ms, over the 2-second rule and slower than main (${base.open} ms)`);
if (worse("worst", FRAME_PCT, FRAME_MS)) problems.push(`the worst frame while turning and moving the 3D map is ${head.worst} ms, main ${base.worst} ms`);
if (worse("p95", FRAME_PCT, FRAME_MS / 3)) problems.push(`most frames while turning and moving the 3D map take up to ${head.p95} ms, main ${base.p95} ms`);
if (worse("work", WORK_PCT, WORK_MS)) problems.push(`the map's own processor work for a frame of the turn is ${head.work} ms, main ${base.work} ms`);
if (base && head.reads > 0 && base.reads === 0) problems.push(`the page waits on the graphics card ${head.reads} time(s) while the 3D map moves (main: never)`);
if (worse("heap", MEM_PCT, MEM_MB)) problems.push(`Skiing 3D holds ${head.heap} MB of JS heap, main ${base.heap} MB`);
if (worse("gpu", MEM_PCT, MEM_MB)) problems.push(`Skiing 3D holds ${head.gpu} MB of pictures on the graphics card, main ${base.gpu} MB`);
if (worse("layers", MEM_PCT, 20)) problems.push(`Skiing 3D has ${head.layers} map layers, main ${base.layers}`);
const missing = ["open", "worst", "heap"].filter((k) => head[k] == null);
if (missing.length) problems.push(`this change couldn't be measured (${missing.join(", ")}): ${errors.filter((e) => e.startsWith("this change")).slice(0, 2).join("; ")}`);

const row = (name, k, unit) => `| ${name} | ${M.map((m) => (m[k] == null ? "?" : `${m[k]}${unit}`)).join(" | ")} |`;
const md = ["## Speed and memory (Chromium, main against this change)", "",
  problems.length ? `**${problems.length} problem${problems.length > 1 ? "s" : ""}:** ${problems.join("; ")}.` : BASE ? "**Not slower or heavier than main.**" : "Measured this copy only (no BASE).", "",
  `| Middle of ${ROUNDS} rounds | ${copies.map(([l]) => l).join(" | ")} |`, `|---|${copies.map(() => "---").join("|")}|`,
  row("Opening to the Sport button (iPhone size)", "open", " ms"), row("Worst frame turning and moving Skiing 3D (computer)", "worst", " ms"),
  row("95% of frames under (computer)", "p95", " ms"), row("Processor work for a turning frame, middle (computer)", "work", " ms"), row("Waits on the graphics card while moving", "reads", ""),
  row("JS heap in Skiing 3D (iPhone size)", "heap", " MB"), row("Pictures on the graphics card", "gpu", " MB"), row("Map layers", "layers", ""), "",
  "Times are from a test computer drawing 3D in software (much slower than a phone): only main against this change counts.",
  errors.length ? `\nSteps that failed: ${errors.slice(0, 6).join("; ")}` : ""].join("\n");
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md + "\n");
console.log("\n" + md);
process.exit(problems.length ? 1 : 0);
