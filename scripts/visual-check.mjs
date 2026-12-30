// Before-and-after screenshot check (alex 2026-12-10: "Every change would be compared picture by picture against the
// live app in every sport, so nothing changes by accident"). Opens main (BASE) and this change side by side in the
// same browser, at iPhone size (430 x 932) and computer size (1440 x 900), and takes the same screens in every sport:
// the map, Layers, the sport's own page, Saved and More on a phone; the map with its side panel, Layers and ☰ Menu on a
// computer. Each pair is compared pixel by pixel; a screen that changed gets a before | after | difference picture.
//
// Steady pictures: both sides get the same data files (the data jobs' copy fills in what main lacks), the same clock
// (a fixed day and hour, running from there), the same random numbers, no animations, no caret. Nothing outside
// localhost is fetched except the code libraries: no map pictures, no weather, no Supabase, so the map is the same
// plain background on both sides and only the app's own drawing (trails, pins, buttons, cards) is compared. The 3D
// map's WebGL canvas and the pins on it are hidden (they draw with the graphics card and move a few pixels run to run).
//
// A change only to files never shown on these screens (scripts, native apps, docs...) takes no screens (ON_SCREEN).
//
// Run: BASE=<main checkout> node scripts/visual-check.mjs
// Optional: OUT (visual-shots), BROWSER (webkit; chromium works too), SPORTS (all), DEVICES (phone,desk),
// CHANGED (a file listing changed paths, one per line: none on screen = nothing to take), JOBS (4 at once), SAME=1 (compare this
// checkout with itself, twice: shows how steady the pictures are).
// Writes OUT/report.json ({ screens: [{ id, sport, device, screen, changed, pixels, note, pair }] }) and, for each
// changed screen, OUT/<id>.jpg (before | after | difference).

import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { join, extname, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { safeAreaCss } from "./layout-check.mjs";

const HEAD = fileURLToPath(new URL("../", import.meta.url));
const SAME = process.env.SAME === "1";
const BASE = SAME ? HEAD : resolve(process.env.BASE || "") + "/";
if (!SAME && !process.env.BASE && !process.argv.includes("--plan")) { console.error("BASE (a checkout of main) is needed"); process.exit(2); }
const OUT = process.env.OUT || "visual-shots";
const BROWSER = process.env.BROWSER || "webkit";
const JOBS = Math.max(1, +process.env.JOBS || 4);
const ALL = ["mtb", "ski", "hike", "fish", "hunt", "moto"];
const NAMES = { mtb: "Mountain biking", ski: "Skiing", hike: "Hiking", fish: "Fishing", hunt: "Hunting", moto: "Adventure moto" };
// A fixed winter afternoon in Whistler (Pacific): the same day on both sides, every run.
const NOW = Date.parse("2026-12-15T20:00:00Z");
// A pixel counts as changed when a colour moves more than this (0-255); a screen when more than MIN_PIXELS do.
const TOL = 12, MIN_PIXELS = +process.env.MIN_PIXELS || 30;
// Code libraries only (exact versions, the same bytes every time).
const ALLOWED = new Set(["unpkg.com", "cdn.jsdelivr.net", "cdnjs.cloudflare.com"]);

// ---------- which screens a change can reach ----------
// Every sport, whatever the file: sport files reach across (winter.js switches every sport, compass.js, moto.js and
// hike.js hide their buttons in the other sports...), so a one-sport guess would miss exactly what this check is for.
// Only the site's own top-level files, vendor/ and icons/ reach these screens: a change to anything else (scripts, tests,
// native apps, docs, workflows: PR #1233 changed only ios-test/ and was screened, 2026-12-10) takes none.
const ON_SCREEN = (f) => (/^[^/]+\.(html|js|css|webmanifest)$/.test(f) && !/^(ride|usage|join|support|credits|terms|privacy|404)\.html$/.test(f)) || /^(vendor|icons)\//.test(f);
function onlySports() {
  const want = (process.env.SPORTS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (want.length) return want;
  if (!process.env.CHANGED || !existsSync(process.env.CHANGED)) return ALL;
  const files = readFileSync(process.env.CHANGED, "utf8").split("\n").map((s) => s.trim()).filter(Boolean);
  return files.some(ON_SCREEN) ? ALL : [];
}

// ---------- both sides, on localhost ----------
const TYPES = { ".woff2": "font/woff2", ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".pbf": "application/x-protobuf", ".geojson": "application/json" };
function serve(dir, other) {
  const srv = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
    if (/^(\.git|\.github|scripts|supabase|ios-app|android-app)\//.test(path) || path.includes("..")) return res.writeHead(404).end();
    // Its own file first; a data file it doesn't have comes from the other side (the data jobs' copy), so both sides
    // draw the same trails. Nothing comes from the live site: what isn't here isn't drawn, on both sides alike.
    for (const d of path.startsWith("data/") ? [dir, other] : [dir]) {
      const file = normalize(join(d, path));
      if (!file.startsWith(d)) continue;
      try { const body = await readFile(file); return res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(body); } catch {}
    }
    res.writeHead(404).end();
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}/` })));
}

// ---------- the browser ----------
// --plan: only says whether any screen can change (for the workflow to skip the browser install), before loading playwright.
if (process.argv.includes("--plan")) { console.log(onlySports().length ? "screens=yes" : "screens=no"); process.exit(0); }
const pw = await import("playwright");
const browser = await pw[BROWSER].launch(BROWSER === "chromium" && process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const PHONE = {
  viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, hasTouch: true, ...(BROWSER === "chromium" ? { isMobile: true } : {}),
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
};
const DESK = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const COMMON = { geolocation: { latitude: 50.1163, longitude: -122.9574 }, permissions: ["geolocation"], locale: "en-CA", timezoneId: "America/Vancouver",
  serviceWorkers: "block", reducedMotion: "reduce", colorScheme: "light" };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
// No animation, no blinking caret, and the 3D map's WebGL drawing hidden, with the pins placed on it: their place on the
// screen follows the 3D camera and moved a few pixels run to run (Skiing's webcams on a computer, first CI run 2026-12-10).
// Also the 3D map's "Loading the mountains…" note: with no map pictures it never finishes, and it was up on one side and
// gone on the other in about 1 run in 6 (Skiing ☰ Menu on a computer, first week 2026-12-10 to 12-17).
const STEADY_CSS = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}
.maplibregl-canvas,.maplibregl-marker,.maplibregl-popup,.g3-wait{visibility:hidden!important}`;

async function open(site, device) {
  const phone = device === "phone";
  const ctx = await browser.newContext({ ...COMMON, ...(phone ? PHONE : DESK) });
  await ctx.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
    if (local && phone && /(\.(html|css|js)|\/)$/.test(u.pathname)) {
      // alex's iPhone safe area (status bar, home bar), as in the phone test.
      // Never served unchanged: a page without the safe area sits ~30 px higher and every screen of the sport differed
      // (Adventure moto and Fishing on a phone, 2 runs 2026-12-17 to 12-22). Three tries, then the file fails to load.
      for (let i = 0; i < 3; i++) {
        try { const r = await route.fetch({ timeout: 30_000 }); return await route.fulfill({ response: r, body: safeAreaCss(await r.text()) }); } catch {}
      }
      return route.abort().catch(() => {});
    }
    if (local || ALLOWED.has(u.hostname) || u.protocol === "data:" || u.protocol === "blob:") return route.continue();
    return route.abort();
  });
  await ctx.addInitScript(({ css }) => {
    // The same random numbers on both sides.
    let s = 20261210; Math.random = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    try { localStorage.setItem("tf:todayAuto", "false"); } catch {}
    const add = () => { const st = document.createElement("style"); st.textContent = css; (document.head || document.documentElement).appendChild(st); };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", add); else add();
  }, { css: STEADY_CSS });
  const page = await ctx.newPage();
  await page.clock.install({ time: NOW });
  // Requests in flight, to know when the page has settled.
  let busy = 0; const bump = (d) => () => { busy = Math.max(0, busy + d); };
  page.on("request", bump(1)); page.on("requestfinished", bump(-1)); page.on("requestfailed", bump(-1));
  page.settle = async (min = 600, max = 8000) => {
    const t0 = Date.now(); let quiet = 0;
    await wait(min);
    while (Date.now() - t0 < max) { if (busy === 0) { if ((quiet += 100) >= 500) break; } else quiet = 0; await wait(100); }
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))).catch(() => {});
  };
  await page.goto(site + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
  // The one-time terms sheet and the first-open welcome, closed like a rider would. Waited for by what the app itself
  // says is still to come (tfTerms.pending, tfWelcome.pending), not by a fixed time: on a busy test machine the terms
  // sheet or the welcome opened after the old 6 s and 4 s waits, stayed on top, and every tap of that sport then timed
  // out ("doesn't open with this change: locator.click: Timeout", pull requests 1262 and 1292, on changes that could
  // not cause it; pre-launch check C6).
  const t0 = Date.now();
  for (let calm = 0; Date.now() - t0 < 45_000 && calm < 4; ) {
    const st = await page.evaluate(() => ({
      terms: !!document.querySelector("dialog.tf-terms[open]"), welc: !!document.querySelector("dialog.welc[open]"),
      coming: !!((window.tfTerms && window.tfTerms.pending) || (window.tfWelcome && window.tfWelcome.pending)),
    })).catch(() => ({ coming: true }));
    if (st.terms) await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 3000 }).catch(() => {});
    else if (st.welc) await page.keyboard.press("Escape").catch(() => {});
    calm = st.terms || st.welc || st.coming ? 0 : calm + 1;
    await wait(250);
  }
  await page.keyboard.press("Escape").catch(() => {});
  return { ctx, page };
}

const tap = (page, sel) => page.locator(sel).first().click({ timeout: 8000 });
async function closeAll(page) {
  await page.keyboard.press("Escape").catch(() => {});
  if (await page.locator("#tabbar [data-nav=map]").first().isVisible().catch(() => false)) await tap(page, "#tabbar [data-nav=map]").catch(() => {});
  if (!(await page.locator("#layersMenu").isHidden().catch(() => true))) await page.locator("#lmClose").click({ timeout: 2000 }).catch(() => page.keyboard.press("Escape"));
  if (!(await page.locator("#deskMenu").isHidden().catch(() => true))) await page.keyboard.press("Escape").catch(() => {});
  await page.settle(300, 3000);
}

// The screens of one sport on one device, in order. Each opens from the map and goes back to it.
function screens(sport, device) {
  const pick = async (page) => {
    await tap(page, "#sportMapBtn");
    await tap(page, `#sportMenu [data-sport=${sport}]`);
    await page.waitForFunction((s) => (document.getElementById("sport") || {}).value === s, sport, { timeout: 8000 });
    // Skiing opens on the 3D map: its buttons and cards are compared, its WebGL drawing is masked (see STEADY_CSS).
    await page.settle(1500, 10_000);
    await page.evaluate(() => document.querySelectorAll("details.legend[open]").forEach((d) => { d.open = false; }));
  };
  const layers = async (page) => { await tap(page, "#layersBtn"); await page.waitForSelector("#layersMenu:not([hidden])", { timeout: 5000 }); };
  if (device === "phone") return [
    ["map", "Map", pick],
    ["layers", "Layers", layers],
    ["page", "Sport page", (page) => tap(page, `#tabbar [data-nav=${sport === "mtb" ? "new" : sport}]`)],
    ["saved", "Saved", (page) => tap(page, "#tabbar [data-nav=saved]")],
    ["more", "More", (page) => tap(page, "#tabbar [data-nav=more]")],
  ];
  return [
    ["map", "Map and side panel", pick],
    ["layers", "Layers", layers],
    ["menu", "☰ Menu", async (page) => { await tap(page, "#deskMenuBtn"); await page.waitForSelector("#deskMenu:not([hidden])", { timeout: 5000 }); }],
  ];
}

// One side, one sport, one device: every screen's picture (or why it couldn't be taken).
async function takeAll(site, sport, device) {
  const shots = {};
  let p;
  try { p = await open(site, device); } catch (e) { for (const [k] of screens(sport, device)) shots[k] = { err: "the app didn't open: " + msg(e) }; return shots; }
  for (const [k, , act] of screens(sport, device)) {
    try {
      if (k !== "map") await closeAll(p.page);
      await act(p.page);
      await p.page.settle(k === "map" ? 1000 : 500, 8000);
      shots[k] = await steadyShot(p.page);
      if (process.env.KEEP) await writeFile(join(OUT, `raw-${site === HEAD_URL ? "after" : "before"}-${sport}-${device}-${k}.png`), shots[k].png);
    } catch (e) {
      // What sat on top when a tap timed out, so a report says why (a sheet left open, not "Timeout" alone).
      const top = await p.page.evaluate(() => { const d = document.querySelector("dialog[open]"); return d ? (d.className || d.id || "a sheet").split(" ")[0] : ""; }).catch(() => "");
      shots[k] = { err: msg(e) + (top ? ` (still open on top: ${top})` : "") };
    }
  }
  await p.ctx.close().catch(() => {});
  return shots;
}
// A picture taken twice in a row, 0.8 s apart, and the same both times: a card still loading, or a "Loading..." line that
// turns into "Couldn't reach..." a moment later, is waited out (PR #1233, 2026-12-10: Skiing's "Skiing today" card and ADV's
// "Loading gas, camping..." line showed on one side and not the other). Up to about 8 s; a screen that never settles says so.
async function steadyShot(page) {
  const take = () => page.screenshot({ animations: "disabled", caret: "hide", timeout: 20_000 });
  let a = await take();
  for (let i = 0; i < 10; i++) {
    await wait(800);
    const b = await take();
    if (a.equals(b)) return { png: b };
    a = b;
  }
  return { png: a, unsteady: true };
}
const msg = (e) => String((e && e.message) || e).split("\n")[0].replace(/\s+/g, " ").slice(0, 160);

// ---------- compare two pictures (in the browser: no image library to install) ----------
let cmpPage, HEAD_URL;
async function compare(a, b) {
  if (!cmpPage) { cmpPage = await (await browser.newContext({ deviceScaleFactor: 1 })).newPage(); await cmpPage.setContent("<canvas></canvas>"); }
  return cmpPage.evaluate(async ({ a, b, tol }) => {
    const img = async (b64) => { const i = new Image(); i.src = "data:image/png;base64," + b64; await i.decode(); return i; };
    const [A, B] = [await img(a), await img(b)];
    const w = Math.max(A.width, B.width), h = Math.max(A.height, B.height);
    const canvas = (cw, ch) => { const c = document.createElement("canvas"); c.width = cw; c.height = ch; return c; };
    const read = (i) => { const x = canvas(w, h).getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(i, 0, 0); return x.getImageData(0, 0, w, h).data; };
    const da = read(A), db = read(B);
    const dc = canvas(w, h), dx = dc.getContext("2d"), diff = dx.createImageData(w, h); let n = 0;
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      const g = (db[i] * 0.3 + db[i + 1] * 0.59 + db[i + 2] * 0.11) * 0.35 + 166;   // the "after" picture, faded
      if (d > tol) { n++; diff.data[i] = 230; diff.data[i + 1] = 30; diff.data[i + 2] = 60; } else diff.data[i] = diff.data[i + 1] = diff.data[i + 2] = g;
      diff.data[i + 3] = 255;
    }
    if (!n) return { n };
    dx.putImageData(diff, 0, 0);
    // before | after | difference, side by side, each with a small title. JPEG: a tenth of a PNG's size for the PR.
    const head = Math.round(Math.min(w, 900) / 14), gap = Math.round(Math.min(w, 900) / 30), c = canvas(w * 3 + gap * 2, h + head), x = c.getContext("2d");
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(A, 0, head); x.drawImage(B, w + gap, head); x.drawImage(dc, (w + gap) * 2, head);
    x.fillStyle = "#222"; x.font = `600 ${Math.round(head * 0.5)}px sans-serif`;
    ["Before (main)", "After (this change)", "Difference (red)"].forEach((t, k) => x.fillText(t, (w + gap) * k + 6, head * 0.7));
    return { n, pair: c.toDataURL("image/jpeg", 0.82).split(",")[1] };
  }, { a: a.toString("base64"), b: b.toString("base64"), tol: TOL });
}

// ---------- run ----------
const sports = onlySports();
const devices = (process.env.DEVICES || "phone,desk").split(",").map((s) => s.trim()).filter(Boolean);
await mkdir(OUT, { recursive: true });
const report = { sports, devices, screens: [], ms: 0 };
if (!sports.length) {
  console.log("No screen can change with these files: nothing to compare.");
  await writeFile(join(OUT, "report.json"), JSON.stringify(report, null, 1));
  await browser.close(); process.exit(0);
}
const t0 = Date.now();
const [b, h] = await Promise.all([serve(BASE, HEAD), serve(HEAD, BASE)]);
HEAD_URL = h.url;
const jobs = [];
for (const device of devices) for (const sport of sports) for (const side of ["base", "head"]) jobs.push({ sport, device, side });
const got = {};
let next = 0;
await Promise.all(Array.from({ length: Math.min(JOBS, jobs.length) }, async () => {
  while (next < jobs.length) {
    const j = jobs[next++];
    const site = j.side === "base" ? b.url : h.url, errs = (r) => Object.values(r).filter((x) => x.err).length;
    let r = await takeAll(site, j.sport, j.device);
    // A sport that didn't open on one side (a tap that timed out on a busy runner: 3 runs in the first week, never on
    // both sides) gets one more try; the try with fewer screens missing is kept, so a real break still shows.
    if (errs(r)) { const again = await takeAll(site, j.sport, j.device); if (errs(again) < errs(r)) r = again; }
    got[`${j.side}:${j.sport}:${j.device}`] = r;
    console.log(`  took ${j.side === "base" ? "main" : "change"}: ${NAMES[j.sport]}, ${j.device}`);
  }
}));
// A sport and device with a screen that looks different is taken again on both sides, and only a screen that differs
// both times counts (2026-12-17 to 12-22: Skiing's computer side panel had its "Skiing today" card on one side only in
// about 1 run in 20, a card that comes in late; a real change shows again every time). At most 4 retakes per run.
const firstDiff = {};
for (const device of devices) for (const sport of sports) {
  for (const [k] of screens(sport, device)) {
    const A = got[`base:${sport}:${device}`][k], B = got[`head:${sport}:${device}`][k];
    if (A.err || B.err) firstDiff[`${sport}:${device}:${k}`] = !!A.err !== !!B.err;
    else firstDiff[`${sport}:${device}:${k}`] = (await compare(A.png, B.png)).n > MIN_PIXELS;
  }
}
const again = [];
for (const device of devices) for (const sport of sports) if (screens(sport, device).some(([k]) => firstDiff[`${sport}:${device}:${k}`])) again.push([sport, device]);
const retaken = new Set();
for (const [sport, device] of again.slice(0, 4)) {
  const [A2, B2] = await Promise.all([takeAll(b.url, sport, device), takeAll(h.url, sport, device)]);
  // Keep the second pair for the screens that changed the first time; the others keep their first pair.
  for (const [k] of screens(sport, device)) if (firstDiff[`${sport}:${device}:${k}`]) {
    got[`base:${sport}:${device}`][k] = A2[k]; got[`head:${sport}:${device}`][k] = B2[k]; retaken.add(`${sport}:${device}:${k}`);
  }
  console.log(`  took again: ${NAMES[sport]}, ${device} (a screen looked different)`);
}
for (const device of devices) for (const sport of sports) for (const [k, label] of screens(sport, device)) {
  const A = got[`base:${sport}:${device}`][k], B = got[`head:${sport}:${device}`][k];
  const id = `${sport}-${device}-${k}`;
  const row = { id, sport: NAMES[sport], device: device === "phone" ? "iPhone" : "Computer", screen: label, changed: false, pixels: 0 };
  if (A.err || B.err) {
    // A screen that opened on main but not with this change is a change too; one that fails on both is left out.
    row.note = A.err && B.err ? `not taken on either side (${B.err})` : B.err ? `doesn't open with this change: ${B.err}` : `newly opens with this change (main: ${A.err})`;
    row.changed = !!B.err !== !!A.err;
    row.missed = !!(A.err && B.err);
    if (!A.err) await writeFile(join(OUT, id + ".png"), A.png); else if (!B.err) await writeFile(join(OUT, id + ".png"), B.png);
    if (row.changed) row.pair = id + ".png";
  } else {
    if (A.unsteady || B.unsteady) row.note = `kept moving on ${A.unsteady && B.unsteady ? "both sides" : A.unsteady ? "main" : "this change"}: may be timing, not this change`;
    const r = await compare(A.png, B.png);
    row.pixels = r.n;
    if (r.n > MIN_PIXELS) { row.changed = true; row.pair = id + ".jpg"; await writeFile(join(OUT, row.pair), Buffer.from(r.pair, "base64")); }
  }
  if (retaken.has(`${sport}:${device}:${k}`) && !row.changed) row.note = "looked different once, the same when taken again";
  report.screens.push(row);
  console.log(`${row.changed ? "✗ changed" : "✓ same   "} ${row.sport}, ${row.device}: ${label}${row.pixels ? ` (${row.pixels} px)` : ""}${row.note ? ` (${row.note})` : ""}`);
}
report.ms = Date.now() - t0;
await writeFile(join(OUT, "report.json"), JSON.stringify(report, null, 1));
const n = report.screens.filter((s) => s.changed).length, missed = report.screens.filter((s) => s.missed).length;
console.log(`\n${n} of ${report.screens.length - missed} screens changed${missed ? `, ${missed} couldn't be taken on either side` : ""} (${Math.round(report.ms / 1000)} s).`);
await browser.close(); b.srv.close(); h.srv.close();
process.exit(0);   // the workflow decides what a change means (scripts/visual-check.mjs only reports)
