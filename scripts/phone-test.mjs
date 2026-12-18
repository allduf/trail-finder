// Phone test (see .github/workflows/phone-test.yml): opens the app at iPhone size in a real browser (WebKit, the engine
// Safari and the iPhone app use) and goes through every sport the way a rider would on a phone: pick the sport with the
// map's Sport button, then each tab of the bottom bar, Layers, and the 3D map; then the page as the iPhone and Android
// apps open it ("App builds": no web 3D map on an iPhone build with native 3D only, Skiing on Winter); then ride.html.
// It fails when the page throws a script error, when a tap does nothing because something is broken, or when the page
// is wider than the phone (sideways scrolling). Screenshots of each step go in OUT, the results in the job summary.
//
// The page is served from this checkout on localhost, with the data jobs' files (scripts/site-data.sh get) when they
// are there; files it doesn't have come from the live site. Outside it, only the code libraries, fonts and the map
// pictures and heights (so the 3D map really draws, the heaviest thing on a phone) are fetched. Weather, Supabase,
// resort and club sites, webcams... are all cut off, so the test asks nobody anything and runs the same every time.
// Errors that only come from those cut-off downloads ("Load failed", "Failed to fetch") don't count.
//
// "computer" (PART=computer, alex 2026-11-25: "can we test the same test on the computer test?") goes through the same
// steps on the website at computer size (1440 x 900, mouse, no touch): every sport, the side panel and the ☰ Menu (the
// computer's tabs), Layers, the 3D map, Skiing's 3D ground, the website opening Skiing on Winter, My rides and the sign-in
// check, then turning the 3D map with the mouse. Left to "phone" only, as they test the phone apps and not a page on a
// computer: the iPhone and Android stand-ins ("App builds": native 3D keys, iPhone app, Android app) and the test
// phones' usage check.
//
// Run: node scripts/phone-test.mjs   (needs the playwright package and its WebKit, or BROWSER=chromium)
// Optional: BROWSER (webkit), OUT (phone-test-shots), PART (phone, computer, or both), SPORTS (mtb,ski,hunt,fish,moto,hike),
// CHROMIUM (a Chromium to use).

import { createServer } from "node:http";
import { readFile, readdir, mkdir, appendFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { fetchRetry } from "./ci/fetch-retry.mjs";
import { safeAreaCss, layoutProblems, LAYOUT_ARGS } from "./layout-check.mjs";
import { doubleProblems, DOUBLES_ARGS } from "./doubles-check.mjs";
import { pinOverlapProblems, PIN_OVERLAP_ARGS } from "./pins-overlap-check.mjs";
import { closureCoverProblems } from "./closures-top-check.mjs";
import { pinSpreadProbe, pinSpreadProblems } from "./pin-spread-test.mjs";

const LIVE = "https://trailfinderapp.ca/";   // the live site (the old github.io address no longer serves the data files: ADV fuel and camps answered "not found", review C11)
const BROWSER = process.env.BROWSER || "webkit";
const OUT = process.env.OUT || "phone-test-shots";
// PART: "phone" (every sport at iPhone size, App builds, My rides, sign-in) or "computer" (the website at computer size);
// both when not given. phone-test.yml runs them as two jobs side by side, "phone" and "computer" (alex 2026-11-25).
const PART = process.env.PART || "all";
const PHONE_PART = PART !== "computer", COMPUTER_PART = PART !== "phone";
const SPORTS = (process.env.SPORTS || "mtb,ski,hunt,fish,moto,hike").split(",").map((s) => s.trim()).filter(Boolean);
// The devices this run goes through: "phone" (iPhone size, touch) and "desk" (a computer: 1440 x 900, mouse).
const DEVICES = [PHONE_PART && "phone", COMPUTER_PART && "desk"].filter(Boolean);
const NAMES = { cards: "Card rules", loops: "Loops", mtb: "MTB", ski: "Skiing", hunt: "Hunting", fish: "Fishing", moto: "Adventure moto", hike: "Hiking", app: "App builds", signin: "Sign-in check", fr: "French", desk: "Computer", site: "Website" };
// Code libraries (the 3D map's MapLibre) and the map pictures and heights: everything else outside is cut off.
const ALLOWED = new Set(["unpkg.com", "cdn.jsdelivr.net", "cdnjs.cloudflare.com",
  "tile.openstreetmap.org", "tiles.openfreemap.org", "tiles.mapterhorn.com", "ibasemaps-api.arcgis.com", "server.arcgisonline.com", "allduf.github.io"]);   // the last: Winter 3D photos
// alex's iPhone: 430 x 932 points (iPhone 15/16 Pro Max size).
const PHONE = {
  viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, hasTouch: true, ...(BROWSER === "chromium" ? { isMobile: true } : {}),
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  geolocation: { latitude: 50.1163, longitude: -122.9574 },   // Whistler village
  permissions: ["geolocation"], locale: "en-CA", timezoneId: "America/Vancouver",
  // The app's offline helper (sw.js) would fetch outside on its own, past the cut-off below (in WebKit).
  serviceWorkers: "block",
};
// A computer: the same place, language and blocks, a 1440 x 900 window, a mouse and no touch.
const DESK = (() => { const { hasTouch, isMobile, userAgent, viewport, deviceScaleFactor, ...rest } = PHONE; return { ...rest, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }; })();
// A failed download of something cut off on purpose, not a fault of the app.
const NETWORK = /Load failed|Failed to fetch|NetworkError|network error|aborted|AbortError|ERR_FAILED|access control checks|Access-Control-Allow-Origin|Status code: \d{3}|Importing a module script failed|Could not connect/i;

// ---------- the site, on localhost ----------
const root = fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".woff2": "font/woff2", ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".pbf": "application/x-protobuf" };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
  const file = normalize(join(root, path));
  try {
    if (!file.startsWith(root) || /^(\.git|\.github|scripts|supabase|ios-app)\//.test(path)) throw new Error("not served");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    try {
      // Last winter's photos (Skiing 3D) are their own site, next to this one.
      const r = await fetchRetry(/^trail-finder-winter2?\//.test(path) ? "https://allduf.github.io/" + path : LIVE + path);
      res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/octet-stream" }).end(Buffer.from(await r.arrayBuffer()));
    } catch { res.writeHead(502).end(); }
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const SITE = `http://localhost:${server.address().port}/`;

// ---------- the phone ----------
const pw = await import("playwright");
const browser = await pw[BROWSER].launch(BROWSER === "chromium" && process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
await mkdir(OUT, { recursive: true });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const results = [];   // { sport, step, ok, note, shot }

async function phone(opts = PHONE) {
  const ctx = await browser.newContext(opts);
  const desk = !opts.hasTouch;
  const blocked = new Set();
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    // On a phone, the site's own pages, styles and scripts get the iPhone's safe area (status bar, home bar) filled in,
    // as on alex's iPhone: the layout check below then sees what sits under them (scripts/layout-check.mjs).
    if (!desk && (u.hostname === "127.0.0.1" || u.hostname === "localhost") && /(\.(html|css|js)|\/)$/.test(u.pathname))
      return (async () => {
        // A busy test server can drop one fetch: try twice, so a page never gets its styles without the safe area
        // (2026-12-07: Loops' header showed 10 pt from the top when theme.css came through unchanged)
        for (let i = 0; i < 2; i++) {
          try { const r = await route.fetch({ timeout: 30_000 }); await route.fulfill({ response: r, body: safeAreaCss(await r.text()) }); return; }
          catch (e) { if (!globalThis.__safeAreaMiss) { globalThis.__safeAreaMiss = true; console.log(`    (safe area: ${u.pathname} served unchanged: ${String(e && e.message || e).split("\n")[0].slice(0, 160)})`); } }
        }
        await route.continue().catch(() => {});   // the page or the test closed meanwhile
      })();
    if (u.hostname === "127.0.0.1" || u.hostname === "localhost" || ALLOWED.has(u.hostname) || u.protocol === "data:" || u.protocol === "blob:") return route.continue();
    blocked.add(u.hostname);
    return route.abort();
  });
  // Older builds opened the Today card by itself once a day: kept off here (today.js now never pops up).
  await ctx.addInitScript(() => { try { localStorage.setItem("tf:todayAuto", "false"); } catch {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => { const m = String(e.message || e); if (!NETWORK.test(m)) errors.push(m.split("\n")[0].slice(0, 200) + where(e)); });
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const t = m.text();
    // Uncaught errors also show here in some browsers; downloads that were cut off and the map library's tile errors don't count.
    if (NETWORK.test(t) || /Failed to load resource|AJAXError|tile|status of 4\d\d|status of 5\d\d|WebGL|GL_|Unrecognized feature/i.test(t)) return;
    errors.push("console: " + t.split("\n")[0].slice(0, 200));
  });
  page.on("crash", () => errors.push("the page crashed (out of memory?)"));
  return { ctx, page, errors, blocked, desk };
}
function where(e) {
  const m = String(e.stack || "").match(/([\w.-]+\.(?:js|html))(?:\?[^:]*)?:(\d+)/);
  return m ? ` @${m[1]}:${m[2]}` : "";
}

// One step: run it, wait for the app to settle, screenshot, note the new errors and any sideways scrolling.
async function step(p, sport, name, fn, settle = 1500) {
  // On a run of both parts, the computer's steps say so (their sports are the same as the phone's).
  if (p.desk && PART === "all" && sport !== "desk") name = "Computer: " + name;
  const before = p.errors.length;
  let note = "";
  try { await fn(); } catch (e) { note = String(e.message || e).split("\n")[0].replace(/\s+/g, " ").slice(0, 160); }
  await wait(settle);
  // The layout is read at rest: buttons that are still sliding (the sheet, the 3D buttons and My location each move for
  // .28 s, and My location moves once more after the 3D buttons stop) can cross for a moment on the way. Waits for no
  // moving element twice in a row, at most 2 s (PR 1299: "Go asks where you start" read My location over the Winter
  // switch mid-slide, 2026-12-13).
  if (!p.desk) await p.page.evaluate(async () => {
    const moving = () => document.getAnimations().some((a) => a.playState === "running" && typeof CSSTransition !== "undefined" && a instanceof CSSTransition);
    const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
    for (let i = 0, still = 0; i < 40 && still < 2; i++) { await new Promise((r) => setTimeout(r, 50)); await frame(); still = moving() ? 0 : still + 1; }
  }).catch(() => {});
  const wide = await p.page.evaluate(() => {
    const w = document.documentElement.scrollWidth, v = innerWidth;
    return w > v + 2 ? w - v : 0;
  }).catch(() => 0);
  // On a phone: nothing under the status bar or on the home bar, no button covered by a bar or cut off (alex 2026-12-01).
  const layout = p.desk ? [] : await p.page.evaluate(layoutProblems, LAYOUT_ARGS).catch((e) => /closed|navigat|destroyed/i.test(String(e)) ? [] : [`the check couldn't run: ${String(e.message || e).split("\n")[0].slice(0, 120)}`]);
  // The same information twice on one screen, on the phone and the computer (alex 2026-12-12: "we see avalache twice").
  const doubles = await p.page.evaluate(doubleProblems, DOUBLES_ARGS).catch((e) => /closed|navigat|destroyed/i.test(String(e)) ? [] : [`the check couldn't run: ${String(e.message || e).split("\n")[0].slice(0, 120)}`]);
  // Pins on top of each other or too small to see or tap, on the map (alex 2026-12-13: "hard to see it from far", "put it
  // side by side").
  const pinsOver = await p.page.evaluate(pinOverlapProblems, PIN_OVERLAP_ARGS).catch((e) => /closed|navigat|destroyed/i.test(String(e)) ? [] : [`the check couldn't run: ${String(e.message || e).split("\n")[0].slice(0, 120)}`]);
  // A closure's colour covered by another area's (alex 2026-12-16, 3D at Mount Brew: a watershed's cyan over the closure).
  const covered = await p.page.evaluate(closureCoverProblems).catch((e) => /closed|navigat|destroyed/i.test(String(e)) ? [] : [`the check couldn't run: ${String(e.message || e).split("\n")[0].slice(0, 120)}`]);
  const shot = `${sport}-${String(results.filter((r) => r.sport === sport).length + 1).padStart(2, "0")}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80)}.png`;
  await p.page.screenshot({ path: join(OUT, shot) }).catch(() => {});
  const errs = p.errors.slice(before);
  const problems = [note, ...errs, wide ? `page is ${wide} px wider than the ${p.desk ? "window" : "phone"} (sideways scrolling)` : "", ...layout.map((l) => "layout: " + l), ...doubles.map((d) => "twice on screen: " + d), ...pinsOver.map((d) => "pins: " + d), ...covered.map((d) => "closure covered: " + d)].filter(Boolean);
  results.push({ sport, step: name, ok: !problems.length, note: problems.join(" · "), shot });
  console.log(`${problems.length ? "✗" : "✓"} ${NAMES[sport] || sport}: ${name}${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}

// Wrong photos found by name (alex 2026-12-06): the Gargamel MTB trail's Hiking card in Whistler showed 11 Wikimedia
// Commons photos of the cartoon Gargamel (a Turkish theme park's statues, the cartoonist, a toy store), filed under
// "Category:Gargamel" with no place on them. A fake Commons for the steps below: the cartoon photos (no place, or in
// Ankara) under every name lookup, and one real photo taken on the trail. Only the photo with its own place near the
// trail may show. Run in the page: window.tfPhotos is swapped for the step and put back.
const FAKE_COMMONS = `(() => {
  const ph = (title, at) => ({ src: "Wikimedia Commons", title, about: "", cats: "Gargamel|Smurfs", author: "x", licence: "CC BY-SA 3.0", at,
    thumb: "https://upload.wikimedia.org/" + encodeURIComponent(title) + ".jpg", full: "https://upload.wikimedia.org/" + encodeURIComponent(title) + ".jpg", page: "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(title) });
  const toon = [ph("Harikalar Diyari Smarfs gargamel hut", null), ph("Gargamel Peyo portrait", null), ph("Gargamel statue lookout", [39.97, 32.73])];
  const real = ph("Gargamel trail hut Whistler", [50.1026, -122.9662]);
  const was = window.tfPhotos;
  window.tfPhotos = { open: () => {}, commons: async (q) => q.generator === "categorymembers" ? toon : q.generator === "search" ? [...toon, real]
    : q.titles ? q.titles.split("|").map((t) => ph(t.replace(/^File:/, ""), null)) : [] };
  return () => { window.tfPhotos = was; };
})()`;

// A result without a step of its own (a check read from the page), named like step()'s.
// Cheakamus Lake Trail's heights along its 7.2 km, as the terrain model gave them on 2026-12-01 (the Hiking steps below).
const CHEAKAMUS_HEIGHTS = [878,906,922,922,932,932,931,900,900,910,887,880,884,919,919,905,894,894,887,887,884,884,881,861,881,867,882,894,875,890,888,913,867,867,873,852,867,866,866,877,877,864,874,880,860,868,877,888,867,867,875,872,872,894,894,894,891,898,899,899,903,897,891,898,859,877,869,871,841,869,843,843,863,880,851,885,885,870,870,874,874,882,844,838,838,839,874,853,880,831,870,880,880,882,850,850,831,831,831,831];
const note = (p, sport, name, ok, why) => {
  const step = p.desk && PART === "all" && sport !== "desk" ? "Computer: " + name : name;
  results.push({ sport, step, ok, note: ok ? "" : why, shot: "" });
  if (!ok) console.log(`✗ ${NAMES[sport] || sport}: ${step}\n    ${why}`);
};
const tap = (page, sel) => page.locator(sel).first().click({ timeout: 8000 });
const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false);
// Closes whatever sheet or card a step opened: the app's own Back / close button, else Escape.
async function back(page) {
  for (const sel of ["#tabbar [data-nav=map]"]) if (await visible(page, sel)) { await tap(page, sel).catch(() => {}); return; }
  await page.keyboard.press("Escape").catch(() => {});
}

// Every sport on the phone, then on a computer (the computer has no bottom bar: its side panel and ☰ Menu instead).
async function sportRun(sport, dev) {
  const desk = dev === "desk";
  const p = await phone(desk ? DESK : PHONE);
  const { page } = p;
  // The stand-in ready-made loam file (see "Loam from the ready-made file" below) is served from the start: the page
  // keeps the first file it reads, and once the real data/loam-now.json was fresh (2026-12-05, built every 6 hours) the
  // step read the real one, which has no reading for its Kamloops cell, and failed on every pull request.
  if (sport === "mtb") {
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), cells = {};
    for (let la = 50.6; la <= 50.8; la += 0.02) for (let lo = -120.5; lo <= -120.2; lo += 0.02)
      cells[`${(Math.round(la * 50) / 50).toFixed(2)},${(Math.round(lo * 50) / 50).toFixed(2)}`] = [day(0), `${day(0)}T08:00`, [0.26, 0, 6.5, 2.1], [[day(1), 0.27, 0, 7]]];
    await page.route("**/data/loam-now.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: 1, at: new Date().toISOString(), cells }) }));
  }
  await step(p, sport, "Open the app", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
  }, 4000);
  // Each sport's own scripts load only when it's picked (winter.js): MTB opens without them.
  if (sport === "mtb") {
    const extra = await page.evaluate(() => ["tfHunt", "tfFish", "tfWebcams", "tfMoto"].filter((k) => window[k]));
    note(p, sport, "Opens without the other sports' scripts", !extra.length, `loaded anyway: ${extra.join(", ")}`);
  }
  // The one-time terms sheet (risk.js "Before you head out") is agreed to like a person would.
  // On a brand-new device the welcome opens right after I agree: wait for it so Escape below closes it.
  if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false))
    await page.waitForSelector("dialog.welc[open]", { timeout: 4000 }).catch(() => {});
  // Anything the app shows on a first open (What's new, tips) is closed like a rider would.
  await page.keyboard.press("Escape").catch(() => {});

  await step(p, sport, `Pick ${NAMES[sport]}`, async () => {
    await tap(page, "#sportMapBtn");
    await tap(page, `#sportMenu [data-sport=${sport}]`);
    await page.waitForFunction((s) => (document.getElementById("sport") || {}).value === s, sport, { timeout: 8000 });
  }, sport === "ski" ? 8000 : 4000);   // Skiing opens on the 3D map
  {
    const want = { ski: "tfWebcams", hunt: "tfHunt", fish: "tfFish", moto: "tfMoto", hike: "tfHike" }[sport];
    if (want) { const ok = await page.evaluate((k) => !!window[k], want); note(p, sport, "Its own scripts loaded", ok, `${want} missing after picking it`); }
  }
  // On a computer, Adventure moto showed "My adventure rides" in the header and again in its side panel (2026-12-12;
  // alex kept the panel's button). The header's link stays in every other sport.
  if (desk) {
    const two = await page.evaluate(() => { const l = document.getElementById("myRidesLink"), b = document.getElementById("mtLogBtn"); return !!l && l.offsetParent !== null && !!b && b.offsetParent !== null; });
    note(p, sport, "My rides once: header or side panel, not both", !two, "My adventure rides shows in the header and in the side panel");
  }
  // Layers' "Default layers" (alex 2026-12-08: "in every sport we should have a button in layer 'default' to come back at
  // all the default layer"): its list of each sport's first-open layers (layers-default.js FIRST) matches what a new
  // device opens with, and one tap puts changed switches and the map style back, well under 2 s.
  await step(p, sport, "Default layers matches a new device and puts layers back", async () => {
    await page.waitForFunction(() => window.tfLayersDefault && window.tfLayersDefault.switches().length > 4, null, { timeout: 10000 });
    await page.waitForTimeout(1500);   // the sport's own switches settle
    const fresh = await page.evaluate(() => window.tfLayersDefault.diff());
    if (fresh.length) throw new Error(`a new device differs from layers-default.js FIRST: ${fresh.join(", ")}`);
    const changed = await page.evaluate(() => {
      // Two switches that don't move the map (Elevation lines zooms in) or open a time bar (the weather ones).
      window.__ldView = [window.tfLeaflet.getCenter(), window.tfLeaflet.getZoom()];
      // A shared one and three of the sport's own list, which redraws after each tap: Default layers must still
      // put every one back, code review 2026-12-08), each found again before its tap.
      const D = window.tfLayersDefault, sw = D.switches().filter((x) => !/^(radar|cloud|smoke|shade|contour)Btn$/.test(x.id));
      const own = sw.filter((x) => !x.closest(".lm-list")), picks = own.length >= 3 ? [sw.find((x) => x.closest(".lm-list")), ...own.slice(-3)] : sw.slice(-4);
      picks.filter(Boolean).map(D.keyOf).forEach((k) => { const x = D.switches().find((y) => D.keyOf(y) === k); if (x) x.click(); });
      return D.diff();
    });
    if (changed.length < 2) throw new Error(`tapping four switches changed only: ${changed.join(", ") || "nothing"}`);
    await page.evaluate(() => { const m = document.getElementById("layersMenu"); if (m.hidden) document.getElementById("layersBtn").click(); });
    await page.waitForFunction(() => !document.getElementById("layersDefBtn").disabled, null, { timeout: 3000 }).catch(() => {});
    if (await page.evaluate(() => document.getElementById("layersDefBtn").disabled)) throw new Error("Default layers stayed greyed out after switches changed");
    const ms = await page.evaluate(() => { const t = performance.now(); document.getElementById("layersDefBtn").click(); return performance.now() - t; });
    await page.waitForTimeout(800);
    const left = await page.evaluate(() => window.tfLayersDefault.diff());
    if (left.length) throw new Error(`still not the default after the tap: ${left.join(", ")}`);
    if (ms > 2000) throw new Error(`the tap took ${Math.round(ms)} ms`);
    await page.evaluate(() => { if (!document.getElementById("layersMenu").hidden) document.getElementById("layersBtn").click(); const v = window.__ldView; if (v) window.tfLeaflet.setView(v[0], v[1], { animate: false }); });
    await page.waitForFunction(() => document.getElementById("layersMenu").hidden, null, { timeout: 3000 }).catch(() => {});
    if (!(await page.evaluate(() => document.getElementById("layersMenu").hidden))) await page.keyboard.press("Escape");
    // A layer turned on above pops its Key open (the first time, by design): folded again like a rider would, once it has.
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelectorAll("details.legend[open]").forEach((d) => { d.open = false; }));
  }, 0);
  // Adventure moto's first-open Layers are alex's setup (2026-12-08, his computer's Layers): ADV topo, Rider road reports,
  // Ferries, Forest roads, Closures and warnings on; everything else off. Forest roads and Closures are ADV's own (MTB keeps its).
  if (sport === "moto") {
    await step(p, sport, "First-open Layers are alex's ADV setup", async () => {
      await page.waitForFunction(() => window.tfMoto && document.querySelector("#mtLayerList input[data-layer]"), null, { timeout: 8000 });
      const r = await page.evaluate(() => {
        const on = (id) => { const b = document.getElementById(id); return b ? b.getAttribute("aria-pressed") === "true" : null; };
        return { layers: [...document.querySelectorAll("#mtLayerList input[data-layer]:checked")].map((x) => x.dataset.layer).sort().join(","), base: document.querySelector("#lmTiles [aria-checked=true]")?.dataset.base,
          on: ["roadsBtn", "closeBtn"].filter((id) => !on(id)), off: ["radarBtn", "cloudBtn", "smokeBtn", "shadeBtn", "firesBtn", "accessBtn", "areasBtn", "contourBtn"].filter((id) => on(id)) };
      });
      if (r.layers !== "ferry,reports") throw new Error(`ADV switches on: ${r.layers}`);
      if (r.base !== "advtopo") throw new Error(`map style ${r.base}`);
      if (r.on.length || r.off.length) throw new Error(`should be on: ${r.on.join(", ") || "-"}; should be off: ${r.off.join(", ") || "-"}`);
    }, 0);
  }
  // Layers on a computer closes like a menu should (alex's recording 2026-12-08, Adventure moto: "hard to close layer
  // menu"): the open menu covered its own Layers button and had no close button, so a second click on Layers hit the
  // menu. It opens under the button, has a close button, and closes with Layers again, Escape and a click on the map.
  if (desk) await step(p, sport, "Layers closes with its button, the close button, Escape and a map click", async () => {
    const isOpen = () => page.evaluate(() => !document.getElementById("layersMenu").hidden);
    const open = async () => { if (!(await isOpen())) await page.click("#layersBtn", { timeout: 3000 }); if (!(await isOpen())) throw new Error("Layers didn't open"); };
    await open();
    const r = await page.evaluate(() => { const m = document.getElementById("layersMenu").getBoundingClientRect(), b = document.getElementById("layersBtn").getBoundingClientRect(), x = document.getElementById("lmClose").getBoundingClientRect();
      return { over: m.top < b.bottom && m.left < b.right && m.right > b.left, close: x.width > 0 && x.height > 0 }; });
    if (r.over) throw new Error("the open menu covers the Layers button");
    if (!r.close) throw new Error("no close button on the open menu");
    const tries = [["a second click on Layers", () => page.click("#layersBtn", { timeout: 3000 })], ["its close button", () => page.click("#lmClose", { timeout: 3000 })],
      ["Escape", () => page.keyboard.press("Escape")], ["a click on the map", async () => { const m = await page.locator("#map").boundingBox(); await page.mouse.click(m.x + m.width * 0.3, m.y + m.height * 0.6); }]];
    for (const [how, act] of tries) {
      await open(); await act().catch(() => {}); await wait(300);
      if (await isOpen()) throw new Error(`Layers didn't close with ${how}`);
    }
    await page.keyboard.press("Escape").catch(() => {});   // the spot card the map click may have opened
  }, 300);
  // Forest roads stay on the map when zooming out (alex's recording 2026-12-08, Adventure moto at Pemberton on a
  // computer: "the road desapear too fast and takes too long to appear again when you zoom"). They were taken off below
  // zoom 11 and drawn again from nothing on the way back in. Now loaded zones stay drawn out to zoom 9.
  if (desk && sport === "moto") await step(p, sport, "Forest roads stay drawn zooming out to 9 and back", async () => {
    const roads = () => page.evaluate(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.renderer && l.options.renderer.options.pane === "roads") n++; }); return n; });
    await page.evaluate(() => { window.tfLeaflet.setView([50.33, -122.78], 11, { animate: false }); });
    await page.waitForFunction(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.renderer && l.options.renderer.options.pane === "roads") n++; }); return n > 0; }, null, { timeout: 20_000 })
      .catch(() => { throw new Error("no forest roads drawn at Pemberton, zoom 11"); });
    for (const z of [10, 9]) {
      await page.evaluate((z) => { window.tfLeaflet.setZoom(z, { animate: false }); }, z); await wait(800);
      if (!(await roads())) throw new Error(`the forest roads went away at zoom ${z}`);
    }
    await page.evaluate(() => { window.tfLeaflet.setZoom(12, { animate: false }); }); await wait(300);
    if (!(await roads())) throw new Error("the forest roads weren't back right after zooming in");
  }, 300);
  // Normal caution and Simple terrain were green, Avalanche Canada's colour for Low, and read as an all-clear (Skiing
  // feature review, alex chose grey 2026-12-01): no green for them anywhere the terrain estimate and the light are drawn.
  if (sport === "ski") {
    const greens = await page.evaluate(() => {
      const T = window.tfTerrain; if (!T) return ["tfTerrain missing"];
      const green = (hex) => { const n = parseInt(String(hex).slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === g && mx - mn > 0.25; };
      return [["Normal caution", T.LIGHTS[0].color], ["Simple terrain", T.CLASSES[1].color]].filter(([, c]) => green(c)).map(([k, c]) => `${k} is ${c}`);
    });
    note(p, sport, "Normal caution and Simple terrain aren't green", !greens.length, greens.join(", "));
  }
  // Wildfires stay out of Skiing and Hiking in winter, Nov 15 to Apr 30 (Skiing feature review, alex chose 2026-12-01: "1
  // under control, within 100 km" showed in December; Hiking review upgrade 7, same day), and stay in every other sport.
  {
    // Both seasons, on a pinned day (the runner's clock is UTC, the page's Vancouver: never today's date here).
    for (const [day, want] of [["2026-12-10", sport === "ski" || sport === "hike"], ["2026-07-10", false]]) {
      const hid = await page.evaluate(async (day) => { window.tfSeasonDate = day; window.tfFiresSync && window.tfFiresSync(); await new Promise((ok) => setTimeout(ok, 50));
        const b = document.getElementById("firesBtn"); return b ? b.hidden : null; }, day);
      note(p, sport, want ? `Wildfires hidden in ${sport === "ski" ? "Skiing" : "Hiking"} in winter` : `Wildfires in Layers (${day.slice(5, 7) === "07" ? "summer" : "winter"})`, hid === want, `the Wildfires switch is ${hid ? "hidden" : "shown"} on ${day}`);
    }
    // The spot card's fire part (BC bans and wildfires near the point) follows the same rule (alex 2026-12-01: "Yes").
    if (sport === "ski") for (const [day, want] of [["2026-12-10", true], ["2026-07-10", false]]) {
      const empty = await page.evaluate(async (day) => { window.tfSeasonDate = day; const P = window.tfPointInfo; if (!P) return null;
        const box = document.createElement("div"); document.body.appendChild(box);
        await Promise.race([P.fill(box, 50.12, -122.95, { weather: false }), new Promise((ok) => setTimeout(ok, 8000))]).catch(() => {});
        const t = (box.querySelector("[data-pi-fire]") || {}).textContent || ""; box.remove(); return !t.trim(); }, day);
      note(p, sport, want ? "No fire part on a Skiing spot card in winter" : "Fire part on a Skiing spot card in summer", empty === want, empty === null ? "tfPointInfo missing" : `the fire part is ${empty ? "empty" : "shown"} on ${day}`);
    }
    // Hiking keeps it in winter (only Skiing was asked for).
    if (sport === "hike") {
      const kept = await page.evaluate(() => { window.tfSeasonDate = "2026-12-10"; return !(window.tfFiresHidden && window.tfFiresHidden()); });
      note(p, sport, "Hiking spot cards keep their fire part in winter", kept, "the fire part is left out in Hiking");
    }
    await page.evaluate(() => { delete window.tfSeasonDate; window.tfFiresSync && window.tfFiresSync(); });
  }

  // Heli and cat list: distances to each operation's terrain where its tenure areas are known, else to its base, and
  // said which (Skiing feature review, alex chose 2026-12-01: Powder Mountain read "0 km away" from Whistler, its pin
  // at the village office).
  if (sport === "ski") {
    // A hut's photos found by its name carry their own place near the hut (see FAKE_COMMONS, alex 2026-12-06).
    await step(p, sport, "Hut photos found by name are from the hut", async () => {
      const r = await page.evaluate(async (fake) => {
        if (window.tfLoadSport) await window.tfLoadSport("ski");
        const S = window.tfSki;
        if (!S || !S.hutPhotosOf) return null;
        const undo = eval(fake);
        try { return (await S.hutPhotosOf({ name: "Gargamel Hut", lat: 50.1030, lon: -122.9650, tags: {} })).map((x) => x.title); } finally { undo(); }
      }, FAKE_COMMONS);
      if (!r) throw new Error("tfSki.hutPhotosOf is missing");
      const bad = r.filter((t) => !/Whistler/.test(t));
      if (bad.length) throw new Error(`a photo with no place near the hut shows: ${bad.slice(0, 2).join(" / ")}`);
      if (!r.length) throw new Error("the photo taken at the hut is missing from its card");
    }, 200);
    await step(p, sport, "Heli and cat list: distance to the terrain", async () => {
      await page.evaluate(async () => { if (window.tfLoadSport) await window.tfLoadSport("ski"); return window.tfHeliCat && window.tfHeliCat.list(); });
      await page.waitForFunction(() => /km to its terrain/.test((document.querySelector("dialog[open] .hc-list") || {}).textContent || ""), null, { timeout: 15000 });
      const bad = await page.evaluate(() => [...document.querySelectorAll("dialog[open] .hc-list [data-id] small")].map((x) => x.textContent).filter((t) => / km\b/.test(t) && !/ km to its (terrain|base)$/.test(t)).slice(0, 2));   // (Skiing bug hunt 2026-12-10 (G5): a base under 1 km away shows no distance)
      if (bad.length) throw new Error(`a distance doesn't say what it's to: ${bad.join(" / ")}`);
    }, 500);
    await page.keyboard.press("Escape").catch(() => {});
    await wait(300);
  }

  // One parking switch in Skiing Layers (Skiing feature review, alex chose "Parking switch only" 2026-12-01): Skiing's
  // own "Trailhead parking", not also the shared "Trailheads, parking, water, toilets". MTB keeps the shared one.
  if (sport === "ski" || sport === "mtb") {
    await wait(100);
    const hid = await page.evaluate(() => { const b = document.getElementById("accessBtn"); return b ? b.hidden : null; });
    note(p, sport, sport === "ski" ? "One parking switch in Skiing Layers" : "Trailheads switch in Layers", hid === (sport === "ski"), `the shared Trailheads switch is ${hid ? "hidden" : "shown"}`);
    if (sport === "ski") {
      // With the shared switch left on from another sport, Skiing still draws none of it: no key section.
      const sec = await page.evaluate(() => { const b = document.getElementById("accessBtn"); if (!b) return null; b.click();
        const on = b.getAttribute("aria-pressed") === "true", k = !!document.querySelector('.legend details[data-k^="Trailheads, parking"]'); b.click(); return on ? k : null; });
      note(p, sport, "Skiing draws nothing from the shared Trailheads switch", sec === false, sec === null ? "couldn't turn the shared switch on" : "its key section shows in Skiing");
    }
  }

  // Skiing review, second look (2026-12-01). The weather and place services are stand-ins here (cut off otherwise).
  if (sport === "ski") {
    // 1. The This spot card's 7-day tables showed colour emoji weather pictures: line drawings only.
    const wxFix = () => {
      const d0 = new Date(Date.now() - 7 * 864e5), days = [], hrs = [];
      for (let i = 0; i < 15; i++) days.push(new Date(d0.getTime() + i * 864e5).toISOString().slice(0, 10));
      for (const d of days) for (let h = 0; h < 24; h++) hrs.push(`${d}T${String(h).padStart(2, "0")}:00`);
      const n = (k, v) => Array(k).fill(v);
      return { latitude: 50.06, longitude: -122.86, elevation: 1950, utc_offset_seconds: -28800, timezone: "America/Vancouver",
        current: { time: hrs[24 * 7 + 12], temperature_2m: -3, weather_code: 73 },
        daily: { time: days, weather_code: days.map((_, i) => [0, 2, 3, 71, 73, 75, 61][i % 7]), temperature_2m_max: n(15, -2), temperature_2m_min: n(15, -8), snowfall_sum: n(15, 3),
          precipitation_sum: n(15, 2), wind_speed_10m_max: n(15, 10), wind_gusts_10m_max: n(15, 20), wind_direction_10m_dominant: n(15, 200) },
        hourly: { time: hrs, freezing_level_height: n(hrs.length, 1200), temperature_2m: n(hrs.length, -4), precipitation: n(hrs.length, 0.1), snowfall: n(hrs.length, 0.12),
          wind_speed_10m: n(hrs.length, 8), wind_direction_10m: n(hrs.length, 200) } };
    };
    const WX = /api\.open-meteo\.com\/v1\/forecast/;
    await page.route(WX, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(wxFix()) }));
    // The terrain tiles are cut off too: flat ground at 1,950 m (Terrarium colour 135, 158, 0), made by the page itself.
    const DEMT = /elevation-tiles-prod\/terrarium/;
    const flat = Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.fillStyle = "rgb(135,158,0)"; x.fillRect(0, 0, 1, 1); return c.toDataURL("image/png").split(",")[1]; }), "base64");
    await page.route(DEMT, (r) => r.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: flat }));
    await step(p, sport, "This spot card: weather pictures are line drawings", async () => {
      await page.evaluate(() => window.tfSkiSpot && window.tfSkiSpot(50.06, -122.86));
      await page.waitForFunction(() => document.querySelector("#skSpot .sk-days"), null, { timeout: 20000 });
      await wait(500);
      const emo = await page.evaluate(() => [...new Set(document.getElementById("skSpot").innerText.match(/\p{Extended_Pictographic}/gu) || [])].join(" "));
      if (emo) throw new Error(`colour emoji on the card: ${emo}`);
      // 5. Its weather credit said "Weather model" (one) above "the middle value of 4 weather models".
      const one = await page.evaluate(() => /Weather model from/.test(document.getElementById("skSpot").innerText));
      if (one) throw new Error(`the weather credit still says "Weather model from" (one model) next to the models' list`);
    }, 500);
    await page.unroute(WX); await page.unroute(DEMT);
    await page.evaluate(() => { const x = document.querySelector("#skSpot .sk-x"); if (x) x.click(); });
    // 2. "decker" at Whistler, then Search: flew to Decker, Indiana, with Decker Glacier 8 km away in the app's own
    // lines. The app's own come first: the list stays, nothing flies off.
    const NOM = /nominatim\.openstreetmap\.org\/search/, PHO = /photon\.komoot\.io\/api/;
    await page.route(NOM, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([{ name: "Decker", lat: "38.5181", lon: "-87.5237",
      type: "village", addresstype: "village", category: "place", address: { village: "Decker", state: "Indiana", country_code: "us" }, boundingbox: ["38.50", "38.53", "-87.54", "-87.51"] }]) }));
    await page.route(PHO, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ features: [] }) }));
    await step(p, sport, "Ski search: the app's own lines before a far place", async () => {
      await page.evaluate(() => window.tfSlack && window.tfSlack.load());
      await page.evaluate(() => { const i = document.getElementById("skFind"); i.value = "decker"; i.dispatchEvent(new Event("input", { bubbles: true })); });
      await wait(600);
      await page.evaluate(() => document.getElementById("skFindForm").requestSubmit());
      await page.waitForFunction(() => !/Finding/.test((document.getElementById("skPlaceMsg") || {}).textContent || ""), null, { timeout: 15000 });
      await wait(500);
      const st = await page.evaluate(() => ({ list: (document.getElementById("skPlaces") || {}).innerText || "", input: document.getElementById("skFind").value, lon: window.tfLeaflet ? window.tfLeaflet.getCenter().lng : -122 }));
      if (st.lon > -100) throw new Error(`the map flew to the far place (longitude ${st.lon.toFixed(2)})`);
      if (!/Decker (Glacier|Mountain)/.test(st.list)) throw new Error(`the list lost the app's own Decker lines (input "${st.input}"): ${st.list.slice(0, 120)}`);
    }, 500);
    await page.unroute(NOM); await page.unroute(PHO);
    // 4. List distances are from the middle of the map, not from you: the lists say so.
    await step(p, sport, "Backcountry areas and heli lists say where distances are from", async () => {
      await page.evaluate(() => window.tfLoadSport && window.tfLoadSport("ski"));
      const said = [];
      for (const [api, sel] of [["tfSkiAreas", ".sa-from"], ["tfHeliCat", ".hc-from"]]) {
        const r = await page.evaluate((k) => (window[k] ? window[k].list().then(() => "", (e) => String(e)) : "not loaded"), api);
        const said1 = (q) => page.waitForFunction((q) => /middle of the map/.test((document.querySelector(`dialog[open] ${q}`) || {}).textContent || ""), sel, { timeout: 8000 }).then(() => "middle of the map", () => "");
        let t = await said1(sel);
        if (!t) { await page.evaluate((k) => window[k] && window[k].list(), api); t = await said1(sel); }   // a dialog still closing from the step before
        if (!/middle of the map/.test(t)) said.push(`${api} list doesn't say${r ? ` (${r})` : ""}: ${await page.evaluate(() => [...document.querySelectorAll("dialog[open]")].map((d) => d.className).join(", "))}`);
        await page.keyboard.press("Escape").catch(() => {}); await wait(300);
      }
      if (said.length) throw new Error(said.join(", "));
    }, 300);
    // 6. An estimated terrain class (Complex, Challenging...) said "estimate" only in a tooltip, which phones don't show.
    await step(p, sport, "Slackcountry rows say the terrain class is an estimate", async () => {
      await page.evaluate(() => window.tfSlack && window.tfSlack.load().then(() => window.tfSlack.list("wb")));
      await page.waitForSelector("dialog.sc-dlg[open] [data-line]", { timeout: 10000 });
      const bad = await page.evaluate(() => [...document.querySelectorAll("dialog.sc-dlg[open] [data-line] small")].map((x) => x.textContent).filter((t) => /(Simple|Challenging|Complex)/.test(t) && !/estimate/.test(t)).slice(0, 2));
      await page.keyboard.press("Escape").catch(() => {});
      if (bad.length) throw new Error(`no "estimate" on: ${bad.join(" / ")}`);
      const pills = await page.evaluate(() => [...document.querySelectorAll("#skiPane .sk-ates")].filter((x) => !x.querySelector(".sk-est") && !/Official/.test(x.title)).length);
      if (pills) throw new Error(`${pills} terrain class pill(s) in the Ski panel without "estimate"`);
    }, 300);
    await page.evaluate(() => { const i = document.getElementById("skFind"); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); });
    await wait(300);
  }

  // A line under 1 km gets no terrain class and no trip planner light (Skiing review, alex chose 2026-12-01: "Chamonix
  // Chutes, Expert, under 1 km" read Normal caution on a Considerable day, its class estimated Simple).
  if (sport === "ski") {
    await step(p, sport, "Lines under 1 km: no terrain class, no trip planner light", async () => {
      // The terrain file comes in after the routes: asked again until longer lines have their class (up to 20 s).
      const r = await page.evaluate(async () => { if (!window.tfSki || !window.tfSki.near) return null; let n;
        for (let i = 0; i < 20; i++) { n = await window.tfSki.near([50.11, -122.95], 40, null); if (n.routes.some((x) => x.km >= 1.2 && x.cls >= 1)) break; await new Promise((ok) => setTimeout(ok, 1000)); }
        const short = n.routes.filter((x) => x.km > 0 && x.km < 1), long = n.routes.filter((x) => x.km >= 1.2);
        return { short: short.length, bad: short.filter((x) => !x.hand && (x.cls || /sk-light/.test(x.pill))).slice(0, 3).map((x) => `${x.name} (${x.km.toFixed(2)} km, class ${x.cls})`),
          longRated: long.filter((x) => x.cls >= 1).length };
      });
      if (!r) throw new Error("tfSki.near missing");
      if (!r.short) throw new Error("no line under 1 km near Whistler to check");
      if (r.bad.length) throw new Error(`short lines with a class or light: ${r.bad.join(", ")}`);
      if (!r.longRated) throw new Error("no longer line kept its terrain class");
    }, 300);
    // Skiing bug hunt 2026-12-10 (G3): A8a, six "Home Run" runs up to 464 km apart were one entry, one card and one light;
    // A8b, side-by-side lines with one name were added end to end ("Cougar Creek East" at Rogers Pass read 2.9 km for two
    // lines of 1.4 and 1.5 km). Stand-in lines near Whistler: two far apart, two side by side, two sections of one line.
    await step(p, sport, "Same-name lines: far apart and side by side are not one", async () => {
      const r = await page.evaluate(async () => {
        if (!window.tfSki || !window.tfSki.near || !window.tfSki.routes || !window.L) return null;
        await window.tfSki.near([50.11, -122.95], 1, null);   // routes loaded
        const all = window.tfSki.routes(), mk = (id, name, pts) => { const r = { id, src: "osm", type: "tour", name, diff: "", g: [pts.flat()], lines: [pts] }; r.bounds = window.L.latLngBounds(pts); return r; };
        const line = (lat, lon, dLat) => [0, 1, 2, 3, 4].map((i) => [lat + (dLat * i) / 4, lon]);
        const add = [mk("wG3far1", "Hunt Test Far", line(50.12, -122.96, 0.01)), mk("wG3far2", "Hunt Test Far", line(50.60, -122.96, 0.01)),
          mk("wG3par1", "Hunt Test Side", line(50.13, -122.94, 0.012)), mk("wG3par2", "Hunt Test Side", line(50.1302, -122.9378, 0.012)),
          mk("wG3sec1", "Hunt Test Sections", line(50.14, -122.92, 0.01)), mk("wG3sec2", "Hunt Test Sections", line(50.15, -122.92, 0.01))];
        all.push(...add);
        try {
          const n = (await window.tfSki.near([50.12, -122.95], 80, ["tour"])).routes.filter((x) => /^Hunt Test/.test(x.name));
          const by = (nm) => n.filter((x) => x.name === nm);
          window.tfSki.open(add[2]);
          await new Promise((ok) => setTimeout(ok, 300));
          const card = (document.getElementById("skDetail") || {}).innerText || "";
          window.tfSki.open(add[4]);
          await new Promise((ok) => setTimeout(ok, 300));
          const card2 = (document.getElementById("skDetail") || {}).innerText || "";
          return { far: by("Hunt Test Far").length, side: by("Hunt Test Side").map((x) => [x.lines, +x.km.toFixed(2)]), sec: by("Hunt Test Sections").map((x) => [x.lines, +x.km.toFixed(2)]),
            hint: /One of 2 lines with this name here/.test(card), hint2: /One of \d+ lines/.test(card2), card: card.slice(0, 300) };
        } finally {
          for (const x of add) { const i = all.indexOf(x); if (i >= 0) all.splice(i, 1); }
          const x = document.querySelector("#skDetail .sk-x"); if (x) x.click();
        }
      });
      if (!r) throw new Error("tfSki.near or tfSki.routes missing");
      if (r.far !== 2) throw new Error(`two "Hunt Test Far" lines 53 km apart gave ${r.far} entries (want 2)`);
      if (r.side.length !== 1 || r.side[0][0] !== 2 || r.side[0][1] > 1.5) throw new Error(`side-by-side lines: ${JSON.stringify(r.side)} (want one entry, 2 lines, one line's 1.3 km)`);
      if (r.sec.length !== 1 || r.sec[0][0] !== 1 || r.sec[0][1] < 2) throw new Error(`sections of one line: ${JSON.stringify(r.sec)} (want one line of 2.2 km)`);
      if (!r.hint) throw new Error(`the card of a side-by-side line doesn't say it is one of 2 lines: ${r.card}`);
      if (r.hint2) throw new Error("the card of a line mapped in two sections says it is one of several lines");
    }, 300);
    // Skiing bug hunt 2026-12-10 (G3) B6: resort runs, nordic and snowmobile trails showed a trip planner light, "Watch this
    // tour" and a ski-touring (Munter) time; the Avaluator chart is for backcountry terrain. A tour keeps them. Heights
    // from a flat stand-in terrain tile (the real tiles are cut off here).
    await step(p, sport, "No trip planner light or Watch on runs, nordic and snowmobile trails", async () => {
      const DEMT = /elevation-tiles-prod\/terrarium/;
      const flat = Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.fillStyle = "rgb(135,158,0)"; x.fillRect(0, 0, 1, 1); return c.toDataURL("image/png").split(",")[1]; }), "base64");
      await page.route(DEMT, (r) => r.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: flat }));
      try {
        const r = await page.evaluate(async () => {
          if (!window.tfSki || !window.tfSki.open || !window.tfSki.routes || !window.L) return null;
          const all = window.tfSki.routes(), out = {};
          for (const type of ["resort", "nordic", "snowmobile", "tour"]) {
            const pts = [0, 1, 2, 3, 4].map((i) => [50.16 + i * 0.003, -122.9 + (type.length * 0.01)]), x = { id: "wG3b6" + type, src: "osm", type, name: "Hunt Test B6 " + type, diff: "", g: [pts.flat()], lines: [pts] };
            x.bounds = window.L.latLngBounds(pts);
            all.push(x);
            try {
              window.tfSki.open(x);
              const stats = (document.getElementById("skRcStats") || {}).innerText || "";
              let chk = "";
              for (let i = 0; i < 60 && (!chk || /Working out/.test(chk)); i++) { await new Promise((ok) => setTimeout(ok, 250)); chk = (document.getElementById("skCheck") || {}).innerText || ""; }
              const w = document.getElementById("skWatch");
              out[type] = { rcWatch: !!document.getElementById("skRcWatch"), watch: !!(w && !w.parentElement.hidden), noLight: /No trip planner light/.test(chk), munter: /Est\. time/.test(stats), twice: /estimate\s*estimate/i.test(chk), chk: chk.slice(0, 160) };
            } finally { all.splice(all.indexOf(x), 1); }
          }
          const c = document.querySelector("#skDetail .sk-x"); if (c) c.click();
          return out;
        });
        if (!r) throw new Error("tfSki.open or tfSki.routes missing");
        for (const t of ["resort", "nordic", "snowmobile"]) {
          const x = r[t];
          if (x.rcWatch || x.watch) throw new Error(`a ${t} line's card offers Watch`);
          if (!x.noLight) throw new Error(`a ${t} line's avalanche check doesn't say "No trip planner light": ${x.chk}`);
          if (x.munter) throw new Error(`a ${t} line's card shows a ski-touring time`);
        }
        if (!r.tour.rcWatch || !r.tour.watch || r.tour.noLight || !r.tour.munter) throw new Error(`a ski tour lost its Watch, light or time: ${JSON.stringify(r.tour)}`);
        // C14: the terrain class read "Simple estimate estimate" (the pill's own "estimate", then the note's).
        if (r.tour.twice) throw new Error(`the avalanche check says "estimate" twice: ${r.tour.chk}`);
      } finally { await page.unroute(DEMT); }
    }, 300);
    // Skiing bug hunt 2026-12-10 (G3) B12b: with the terrain tiles failing, only More details said "Couldn't load the
    // heights": the card's stats, Conditions and Avalanche check said "Loading…" for ever. They say it too, with Try again.
    await step(p, sport, "Heights that fail to load say so on the card, with Try again", async () => {
      const DEMT = /elevation-tiles-prod\/terrarium/;
      await page.route(DEMT, (r) => r.abort());
      // Far from every other step (north of Williston Lake): a height tile is also cut from one up to 3 zooms out, so a
      // wide tile kept from the stand-in terrain of the step before would give this line its heights.
      const pts = [0, 1, 2, 3, 4].map((i) => [57.0 + i * 0.003, -124.5]);
      try {
        const r = await page.evaluate(async (pts) => {
          if (!window.tfSki || !window.tfSki.open || !window.tfSki.routes || !window.L) return null;
          const x = { id: "wG3b12", src: "osm", type: "tour", name: "Hunt Test B12", diff: "", g: [pts.flat()], lines: [pts], bounds: window.L.latLngBounds(pts) };
          window.tfSki.routes().push(x);
          window.tfSki.open(x);
          const txt = (id) => (document.getElementById(id) || {}).textContent || "";
          for (let i = 0; i < 80 && !/Couldn't load the heights/.test(txt("skElev")); i++) await new Promise((ok) => setTimeout(ok, 250));
          return { elev: txt("skElev"), stats: txt("skRcStats"), cond: txt("skCond"), check: txt("skCheck"), retry: document.querySelectorAll("#skDetail [data-retry]").length };
        }, pts);
        if (!r) throw new Error("tfSki.open or tfSki.routes missing");
        if (!/Couldn't load the heights/.test(r.elev)) throw new Error(`no failure shown in More details: ${r.elev.slice(0, 120)}`);
        for (const [k, v] of [["stats", r.stats], ["Conditions", r.cond], ["Avalanche check", r.check]]) if (/Loading heights|Working out/.test(v) || !/Couldn't load the heights/.test(v)) throw new Error(`the card's ${k} still says: ${v.slice(0, 120)}`);
        if (!r.retry) throw new Error("no Try again on the card");
      } finally {
        await page.unroute(DEMT);
        await page.evaluate(() => { const a = window.tfSki.routes(), i = a.findIndex((x) => x.id === "wG3b12"); if (i >= 0) a.splice(i, 1); const c = document.querySelector("#skDetail .sk-x"); if (c) c.click(); });
      }
    }, 300);
    // Skiing bug hunt 2026-12-10 (G3) B14: Conditions read "Today" by the phone's date, not the route's zone the weather
    // table uses; and "-2° at the top … Freezing level 1,770 m: above the top, so thaw likely all the way up" (the
    // freezing level is the day's highest from one model, the temperature the models' middle). Stand-in weather in a zone
    // whose date is not the phone's: -2° on that zone's today, 5° on the other days, freezing level 3,000 m over a 1,950 m top.
    await step(p, sport, "Route conditions: the route's own today, no thaw at -2°", async () => {
      const zd = (tz, t = Date.now()) => new Date(t).toLocaleDateString("en-CA", { timeZone: tz });
      const tz = zd("Pacific/Kiritimati") !== zd("America/Vancouver") ? "Pacific/Kiritimati" : "Pacific/Pago_Pago", today = zd(tz);
      const days = [], hrs = [];
      for (let i = -7; i < 8; i++) days.push(new Date(Date.parse(today + "T12:00Z") + i * 864e5).toISOString().slice(0, 10));
      for (const d of days) for (let h = 0; h < 24; h++) hrs.push(`${d}T${String(h).padStart(2, "0")}:00`);
      const n = (k, v) => Array(k).fill(v), tOf = (d) => (d === today ? -2 : 5);
      const fix = { latitude: 50.18, longitude: -122.8, elevation: 1950, utc_offset_seconds: 0, timezone: tz, current: { time: hrs[24 * 7 + 12], temperature_2m: -2, weather_code: 3 },
        daily: { time: days, weather_code: n(15, 3), temperature_2m_max: days.map(tOf), temperature_2m_min: days.map(tOf), snowfall_sum: n(15, 0), precipitation_sum: n(15, 0),
          wind_speed_10m_max: n(15, 5), wind_gusts_10m_max: n(15, 10), wind_direction_10m_dominant: n(15, 200) },
        hourly: { time: hrs, freezing_level_height: n(hrs.length, 3000), temperature_2m: hrs.map((t) => tOf(t.slice(0, 10))), precipitation: n(hrs.length, 0), snowfall: n(hrs.length, 0),
          wind_speed_10m: n(hrs.length, 5), wind_direction_10m: n(hrs.length, 200) } };
      const WX = /api\.open-meteo\.com\/v1\/forecast/, DEMT = /elevation-tiles-prod\/terrarium/;
      const flat = Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.fillStyle = "rgb(135,158,0)"; x.fillRect(0, 0, 1, 1); return c.toDataURL("image/png").split(",")[1]; }), "base64");
      await page.route(WX, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(fix) }));
      await page.route(DEMT, (r) => r.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: flat }));
      try {
        const r = await page.evaluate(async () => {
          if (!window.tfSki || !window.tfSki.open || !window.tfSki.routes || !window.L) return null;
          const pts = [0, 1, 2, 3, 4].map((i) => [50.18 + i * 0.003, -122.8]), x = { id: "wG3b14", src: "osm", type: "tour", name: "Hunt Test B14", diff: "", g: [pts.flat()], lines: [pts], bounds: window.L.latLngBounds(pts) };
          window.tfSki.routes().push(x);
          try {
            window.tfSki.open(x);
            let t = "";
            for (let i = 0; i < 80 && !/Freezing level/.test(t); i++) { await new Promise((ok) => setTimeout(ok, 250)); t = ((document.getElementById("skCond") || {}).innerText || "").replace(/\s+/g, " "); }
            return t + " | " + ((document.getElementById("skRcStats") || {}).innerText || "").replace(/\s+/g, " ");
          } finally { const a = window.tfSki.routes(); a.splice(a.indexOf(x), 1); const c = document.querySelector("#skDetail .sk-x"); if (c) c.click(); }
        });
        if (r == null) throw new Error("tfSki.open or tfSki.routes missing");
        if (!/Freezing level/.test(r)) throw new Error(`no weather in Conditions: ${r.slice(0, 160)}`);
        if (/thaw likely/.test(r)) throw new Error(`"thaw likely" at -2° at the top: ${r.slice(0, 200)}`);
        // C14: Est. time is one way along the line as mapped, said only in a tooltip phones never show.
        if (!/Est\. time: one way/.test(r)) throw new Error(`the card doesn't say Est. time is one way: ${r.slice(-200)}`);
        if (!/-2°/.test(r.split(" | ")[0]) || /\b5°/.test(r.split(" | ")[0])) throw new Error(`Today in Conditions isn't the route's own today (${tz} ${today}, -2° there, 5° on other days): ${r.slice(0, 200)}`);
      } finally { await page.unroute(WX); await page.unroute(DEMT); }
    }, 300);
    // C14: two backcountry areas had the id "tablelands" (Gros Morne), so tapping the second opened the first.
    await step(p, sport, "Backcountry areas: every id once", async () => {
      const ids = JSON.parse(await readFile(join(root, "data/ski-areas.json"), "utf8")).areas.map((a) => a.id), dup = ids.filter((x, i) => ids.indexOf(x) !== i);
      if (dup.length) throw new Error(`ids used twice in data/ski-areas.json: ${[...new Set(dup)].join(", ")}`);
    }, 0);
  }

  // Skiing bug hunt 2026-12-10 (G1, avalanche core): what the review found on the avalanche card, on its own page with a
  // stand-in for data/avalanche.json (Whistler's area rated High / Considerable / Moderate today and lower tomorrow, valid
  // 10 more minutes; an area rated nowhere; a bulletin with no outline) and Avalanche Canada's live service cut off:
  //  - B12a: a forecast that failed to load said "isn't on the site yet" until the app was closed: it says to check the
  //    signal, and is read again when the signal is back;
  //  - B10: in French the card's rating read "Haut" (the river word), where Avalanche Canada says "Élevé";
  //  - C6: a problem on north in the alpine and east at treeline was drawn on east in the alpine too;
  //  - B3: with tomorrow picked, the list's lights and the card's tag named no day;
  //  - C3: a spot outside every area showed the bulletin that has no outline;
  //  - B11: the example forecast gave lights and a Today line with nothing saying "example", and away from Whistler the
  //    card said no forecast covers the spot, with no way to hide the example;
  //  - C1: an expired bulletin was read again only 30 minutes after the last read;
  //  - a hut's height in the list stayed in metres with feet picked (alex's devices).
  if (sport === "ski") {
    await step(p, sport, "Avalanche card: failed load, example, day on lights, expired bulletin", async () => {
      let avy;
      try { avy = JSON.parse(await readFile(join(root, "data/avalanche.json"), "utf8")); } catch { throw new Error("data/avalanche.json missing (bash scripts/site-data.sh get)"); }
      const W = [50.1163, -122.9574];
      const inside = (r, lat, lon) => { let o = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const [ay, ax, by, bx] = [r[i], r[i + 1], r[j], r[j + 1]]; if ((ay > lat) !== (by > lat) && lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax) o = !o; } return o; };
      // The phone's own today and tomorrow, each with its weekday's name (winter.js acDay moves a date to its named day).
      const days = await page.evaluate(() => [0, 1].map((i) => { const d = new Date(); d.setDate(d.getDate() + i); return { date: d.toLocaleDateString("en-CA"), label: d.toLocaleDateString("en-US", { weekday: "long" }), short: d.toLocaleDateString("en-CA", { weekday: "short" }) }; }));
      const fc = (title, d, problems) => ({ id: "t-" + title, title, url: "https://avalanche.ca/map", owner: "Avalanche Canada", issued: new Date(Date.now() - 3600e3).toISOString(), validUntil: new Date(Date.now() + 10 * 60000).toISOString(), highlights: "", summaries: {}, advice: [], days: d, problems, early: false });
      const none = { alp: 0, tln: 0, btl: 0 };
      let home = 0, bare = null;
      for (const a of avy.areas || []) {
        if ((a.rings || []).some((r) => inside(r, W[0], W[1]))) { home++;
          a.forecast = fc(a.name, [{ date: days[0].date, label: days[0].label, alp: 4, tln: 3, btl: 2 }, { date: days[1].date, label: days[1].label, alp: 3, tln: 2, btl: 1 }],
            [{ type: "Wind Slab", aspects: ["n", "e"], elevations: ["alp", "tln"], ae: ["n_alp", "e_tln"], likelihood: "Likely", size: "1-2", comment: "Test." }]);
        // The unrated area is the one round Waterton (B11 goes there), whatever its name: the bulletin of 2026-12-14 gave
        // 15 areas no name, Waterton's among them, and the test stopped finding it.
        } else if (!bare && (a.rings || []).some((r) => inside(r, 49.08, -113.92))) { bare = a; a.forecast = fc("Waterton", [{ date: days[0].date, label: days[0].label, ...none }], []); }
        else a.forecast = null;
      }
      if (!home || !bare) throw new Error(`the stand-in couldn't be made (Whistler's area: ${home}, Waterton: ${bare ? 1 : 0})`);
      avy.areas.push({ id: "t-loose", name: "Loose test bulletin", rings: [], forecast: fc("Loose test bulletin", [{ date: days[0].date, label: days[0].label, alp: 5, tln: 5, btl: 5 }], []) });
      avy.builtAt = new Date().toISOString();
      const layersWas = await page.evaluate(() => localStorage.getItem("tf:skiLayers2"));
      // Its own browser profile, started with this one's storage: the clock put in below is the whole profile's, and in
      // this test's own profile it moved every later step's clock 11 minutes on ("the KML tour took 678000 ms to open"
      // on pull request 1267's computer check, 2026-12-11).
      const kept = await page.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
      const p2 = await phone(p.desk ? DESK : PHONE), pg = p2.page, bad = [];
      await p2.ctx.addInitScript((o) => { try { if (!localStorage.getItem("tf:testSeed")) { for (const k in o) localStorage.setItem(k, o[k]); localStorage.setItem("tf:testSeed", "1"); } } catch {} }, kept);
      let cut = true, live = 0;
      await pg.route(/\/data\/avalanche\.json(\?|$)/, (r) => (cut ? r.abort() : r.fulfill({ contentType: "application/json", body: JSON.stringify(avy) })));
      await pg.route(/^https:\/\/api\.avalanche\.ca\//, (r) => { live++; return r.abort(); });
      await pg.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.setItem("tf:units", JSON.stringify("imperial")); localStorage.setItem("tf-admin", "1"); localStorage.removeItem("tf:skiTab");
        const l = JSON.parse(localStorage.getItem("tf:skiLayers2") || "null"); if (l && !l.includes("hut")) localStorage.setItem("tf:skiLayers2", JSON.stringify([...l, "hut"])); } catch {} });   // huts on, for their list
      const card = () => pg.evaluate(() => (document.getElementById("avCard") || {}).textContent.replace(/\s+/g, " ").trim());
      const until = (fn, arg, ms = 15_000) => pg.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
      const go = (c) => pg.evaluate((c) => window.tfSki.show(null, c), c);
      try {
        await pg.clock.install();
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfSki && window.tfSki.near, null, { timeout: 30_000 });
        // B12a: no signal for the forecast, then the signal back.
        if (!(await until(() => /Couldn't load the forecast\. Check your signal\./.test(document.getElementById("avCard").textContent)))) bad.push(`a forecast that didn't load doesn't say to check the signal: "${(await card()).slice(0, 80)}"`);
        cut = false;
        await pg.evaluate(() => window.dispatchEvent(new Event("online")));
        if (!(await until(() => document.querySelector("#avCard .av-band")))) {
          bad.push("the forecast wasn't read again once the signal was back");
          await pg.reload({ waitUntil: "domcontentloaded" }); await pg.waitForFunction(() => window.tfSki && window.tfSki.near, null, { timeout: 30_000 });
          if (!(await until(() => document.querySelector("#avCard .av-band"), null, 30_000))) throw new Error(bad.concat("the stand-in forecast never showed").join(" · "));
        }
        // B10: the rating's word in French is Avalanche Canada's.
        const fr = await pg.evaluate(async () => { const was = window.tfLang.lang; window.tfLang.lang = "fr"; document.querySelector('#avCard .av-days button[data-d="0"]').click(); await new Promise((ok) => setTimeout(ok, 300));
          const t = document.querySelector("#avCard .av-band b").textContent; window.tfLang.lang = was; document.querySelector('#avCard .av-days button[data-d="0"]').click(); return t; });
        if (fr !== "Élevé") bad.push(`High in French reads "${fr}" on the card, Avalanche Canada says "Élevé"`);
        // C6: the problem's rose: north in the alpine and east at treeline, nothing else.
        const dark = await pg.evaluate(() => document.querySelectorAll('#avCard .av-prob svg path[fill="#2a3b4c"]').length);
        if (dark !== 2) bad.push(`a problem given on 2 aspect and elevation pairs is drawn on ${dark}`);
        // B3: tomorrow picked: the lights name the day. (The terrain file comes in after the routes: asked up to 20 s.)
        const lights = () => pg.evaluate(async (c) => { let n; for (let i = 0; i < 20; i++) { n = await window.tfSki.near(c, 40, null); if (n.routes.some((x) => /sk-light/.test(x.pill))) break; await new Promise((ok) => setTimeout(ok, 1000)); }
          const d = document.createElement("div"); return n.routes.filter((x) => /sk-light/.test(x.pill)).map((x) => { d.innerHTML = x.pill; return { id: x.id, c: x.c, t: d.querySelector(".sk-light").textContent.trim() }; }); }, [50.11, -122.95]);
        const l0 = await lights();
        if (!l0.length) bad.push("no route near Whistler got a light from the stand-in forecast");
        else if (l0.some((x) => /:/.test(x.t))) bad.push(`today's light names a day: "${l0.find((x) => /:/.test(x.t)).t}"`);
        await pg.evaluate(() => document.querySelector('#avCard .av-days button[data-d="1"]').click());
        await pg.waitForTimeout(500);
        const l1 = await lights(), noDay = l1.filter((x) => !x.t.startsWith(days[1].short + ":"));
        if (l0.length && !l1.length) bad.push("no route kept its light after tomorrow was picked on the avalanche card");
        if (l1.length && noDay.length) bad.push(`${noDay.length} of ${l1.length} lights for tomorrow don't name the day: "${noDay[0].t}" (expected "${days[1].short}: …")`);
        if (l1.length) {
          await pg.evaluate((x) => window.tfSki.show(x.id, x.c), l1[0]);
          await until(() => /●/.test((document.getElementById("skRcTag") || {}).textContent || ""), null, 20_000);
          const tag = await pg.evaluate(() => (document.getElementById("skRcTag") || {}).textContent || "");
          if (/●/.test(tag) && !tag.includes(`${days[1].short}:`)) bad.push(`the card's light for tomorrow doesn't name the day: "${tag.slice(0, 60)}"`);
          await pg.evaluate(() => { const x = document.querySelector("#skDetail [data-back-close]"); if (x) x.click(); });
        }
        await pg.evaluate(() => document.querySelector('#avCard .av-days button[data-d="0"]').click());
        // A hut's height in feet with feet picked.
        await go([49.9294, -122.9932]);
        // (The list shows while a name is typed in its search box.)
        await pg.evaluate(() => { const f = document.getElementById("skFind"); f.value = "hut"; f.dispatchEvent(new Event("input", { bubbles: true })); });
        await pg.waitForTimeout(600);
        await pg.evaluate(() => { const t = document.querySelector('#skTabs [data-tab="huts"]'); if (t) t.click(); });
        await pg.waitForTimeout(600);
        const hut = await pg.evaluate(() => { const t = [...document.querySelectorAll("#skList .sub")].map((e) => e.textContent).find((s) => / high/.test(s)) || ""; const r = document.querySelector('#skTabs [data-tab="routes"]'); if (r) r.click(); const f = document.getElementById("skFind"); f.value = ""; f.dispatchEvent(new Event("input", { bubbles: true })); return t; });
        if (!hut) bad.push("no hut with a height in the list near Whistler to check");
        if (/\d m high/.test(hut)) bad.push(`a hut's height stays in metres with feet picked: "${hut.slice(0, 60)}"`);
        // C3: outside every area (Saskatoon): never the bulletin with no outline.
        await go([52.13, -106.67]);
        if (!(await until(() => /No avalanche forecast covers this spot/.test(document.getElementById("avCard").textContent)))) bad.push(`outside every forecast area the card shows: "${(await card()).slice(0, 80)}"`);
        // B11: the example, turned on from an area with no rating (Waterton), away from the example's own ground.
        await go([49.08, -113.92]);
        if (!(await until(() => document.querySelector("#avCard #avEx")))) bad.push(`no Example button on an unrated area's card: "${(await card()).slice(0, 80)}"`);
        else {
          await pg.evaluate(() => document.getElementById("avEx").click());
          if (!(await until(() => /example forecast is on/i.test(document.getElementById("avCard").textContent) && document.querySelector("#avCard #avExOff"), null, 8000))) bad.push(`the example on, away from Whistler: nothing says so or hides it: "${(await card()).slice(0, 80)}"`);
          await go(W);
          await until(() => /EXAMPLE/.test(document.getElementById("avCard").textContent) && document.querySelector("#avCard .av-band"));
          const ex = await pg.evaluate(async (c) => { await new Promise((ok) => setTimeout(ok, 500)); const n = await window.tfSki.near([50.11, -122.95], 40, null);
            return { now: (document.getElementById("skNow") || {}).textContent || "", at: window.tfSki.dangerAt(c[0], c[1], 1500, 2100), lit: n.routes.filter((x) => /sk-light/.test(x.pill)).length }; }, W);
          if (!/Example/.test(ex.now)) bad.push(`the Today line shows the example's ratings unmarked: "${ex.now.trim().slice(0, 60)}"`);
          if (ex.at) bad.push("tfSki.dangerAt gives the example's rating (lights on other pages)");
          if (ex.lit) bad.push(`${ex.lit} routes show a light from the example with nothing saying so`);
          // Review of the 2026-12-17 hunt: the example's card said "Issued <now> by Avalanche Canada" under made-up ratings.
          const exIss = await pg.evaluate(() => (document.querySelector("#avCard .av-issued") || {}).textContent || "");
          if (/Avalanche Canada|Issued/.test(exIss)) bad.push(`the example's card credits Avalanche Canada: "${exIss.trim().slice(0, 80)}"`);
          await pg.evaluate(() => { const x = document.getElementById("avExOff"); if (x) x.click(); });
          await until(() => !/EXAMPLE/.test(document.getElementById("avCard").textContent) && document.querySelector("#avCard .av-band"));
        }
        // C1: 11 minutes on, the bulletin has expired: read again from Avalanche Canada at once (5 minutes after the last
        // read, not 30).
        const before = live;
        await pg.clock.fastForward(11 * 60000);
        await pg.waitForTimeout(1500);
        if (!/expired/i.test(await card())) bad.push(`11 minutes on, the card doesn't say the bulletin expired: "${(await card()).slice(0, 80)}"`);
        if (live === before) bad.push("an expired bulletin on screen wasn't read again from Avalanche Canada");
      } finally { await p2.ctx.close().catch(() => {}); await page.evaluate((l) => { try { localStorage.removeItem("tf:units"); localStorage.removeItem("tf-admin"); localStorage.setItem("tf:sport", JSON.stringify("ski")); if (l) localStorage.setItem("tf:skiLayers2", l); } catch {} }, layersWas); }
      if (bad.length) throw new Error(bad.join(" · "));
    }, 300);
  }

  // Skiing bug hunt 2026-12-10 (G2, painted layers): what the review found on Skiing's painted ground, on its own page
  // with stand-ins for the forecast areas, Open-Meteo and the terrain heights (scripts/fixtures/terrarium):
  //  - B1: zoomed out, far more ground was painted as 25° and steeper than zoomed in (Whistler: 52% at zoom 12, 76% at
  //    zoom 9), in Slope direction, Slope angle and the avalanche shading alike (they share minSlope);
  //  - B2: New snow and Snow forecast used one weather model and were an hour off (the hour 25 hours back counted as
  //    new snow, the hour just past as forecast); the key didn't say "estimate" or its source;
  //  - C5: the key stopped at 50 cm though 80 cm has its own colour; Elevation bands took the neighbour's band heights
  //    up to 16 px beside a forecast area line, and weren't painted again when the areas changed;
  //  - the Slope angle switch said "27° and up" with the colours that start at 25° picked.
  if (sport === "ski") {
    await step(p, sport, "Painted ground: slope share by zoom, snow from three models, elevation bands by area", async () => {
      const pg = await p.ctx.newPage(), bad = [];
      const X = 162, Y = 346, n = 2 ** 10;   // zoom 10, Whistler to Garibaldi (the terrain fixture)
      const lat = (y) => { const k = Math.PI - (2 * Math.PI * y) / n; return (180 / Math.PI) * Math.atan(Math.sinh(k)); }, lon = (x) => (x / n) * 360 - 180;
      const LINE = lon(X + 102 / 256), box = (id, name, w, e) => ({ id, name, forecast: null, rings: [[lat(Y + 2), w, lat(Y + 2), e, lat(Y - 1), e, lat(Y - 1), w, lat(Y + 2), w].map((v) => +v.toFixed(5))] });
      // Two forecast areas whose line runs between pixels 101 and 102 of the tile (inside the 16 px block 96 to 111,
      // west of its middle); later the line moves 42 px east.
      // The western area has a bulletin for today, valid 5 more minutes (for the check that an expired one goes at once).
      // By the page's own clock: an earlier step moved this browser's clock on, and the runner's is UTC.
      const today = await page.evaluate(() => { const d = new Date(); return { now: d.getTime(), date: d.toLocaleDateString("en-CA"), label: d.toLocaleDateString("en-US", { weekday: "long" }) }; });
      const fc = { id: "t-fc", title: "Sea to Sky", url: "https://avalanche.ca/map", owner: "Avalanche Canada", issued: new Date(today.now - 3600e3).toISOString(), validUntil: new Date(today.now + 5 * 60000).toISOString(), highlights: "", summaries: {}, advice: [], days: [{ date: today.date, label: today.label, alp: 3, tln: 2, btl: 1 }], problems: [], early: false };
      const areas = (line) => JSON.stringify({ builtAt: new Date().toISOString(), source: "test", areas: [{ ...box("t-w", "Sea to Sky", lon(X - 1), line), forecast: fc }, box("t-e", "Jasper", line, lon(X + 2))] });
      let line = LINE, cut = false;
      const snowAsked = [];
      const fx = fileURLToPath(new URL("./fixtures/terrarium/", import.meta.url));
      await pg.route("https://s3.amazonaws.com/elevation-tiles-prod/**", async (r) => {
        const m = r.request().url().match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/);
        try { r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: await readFile(join(fx, m[1], m[2], m[3] + ".png")) }); }
        catch { r.fulfill({ status: 404, body: "" }); }
      });
      await pg.route(/\/data\/avalanche\.json(\?|$)/, (r) => (cut ? r.abort() : r.fulfill({ contentType: "application/json", body: areas(line) })));
      await pg.route(/^https:\/\/api\.avalanche\.ca\//, (r) => r.abort());
      // Open-Meteo: every place gets the same hours. Water (mm): hour 0 (25 hours back) 40 in every model; hours 1 to 23:
      // 2, 1 and 0 (middle 1); hour 24 (the hour just past) 2 in every model; nothing after. -10 °C: all of it snow.
      await pg.route(/api\.open-meteo\.com\/v1\/forecast/, (r) => {
        const u = new URL(r.request().url());
        if (!/precipitation,freezing_level_height/.test(u.searchParams.get("hourly") || "")) return r.abort();
        snowAsked.push(u);
        const models = (u.searchParams.get("models") || "").split(",").filter(Boolean), t0 = Math.floor(Date.now() / 3600000) * 3600000 - 24 * 3600000;
        const hourly = { time: Array.from({ length: 96 }, (_, q) => new Date(t0 + q * 3600000).toISOString().slice(0, 16)) };
        const mm = (k) => hourly.time.map((_, q) => (q === 0 ? 40 : q < 24 ? [2, 1, 0][k] : q === 24 ? 2 : 0));
        if (!models.length) { hourly.precipitation = mm(2); hourly.freezing_level_height = hourly.time.map(() => 0); hourly.temperature_2m = hourly.time.map(() => -10); }
        models.forEach((id, k) => { hourly["precipitation_" + id] = mm(k % 3); hourly["freezing_level_height_" + id] = hourly.time.map(() => (k === 2 ? 0 : null)); hourly["temperature_2m_" + id] = hourly.time.map(() => -10); });
        const las = u.searchParams.get("latitude").split(","), los = u.searchParams.get("longitude").split(",");
        const list = las.map((la, i) => ({ latitude: +la, longitude: +los[i], elevation: 1500, hourly }));
        r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(list.length === 1 ? list[0] : list) });
      });
      const was = await page.evaluate(() => ["tf:skiLayers2", "tf:slopePal", "tf:snowGrid3", "tf:snowUse"].map((k) => [k, localStorage.getItem(k)]));
      await pg.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.removeItem("tf:skiTab"); localStorage.removeItem("tf:snowGrid3"); localStorage.removeItem("tf:snowUse");
        localStorage.setItem("tf:slopePal", JSON.stringify("fatmap"));
        const l = JSON.parse(localStorage.getItem("tf:skiLayers2") || "null") || ["tour"]; localStorage.setItem("tf:skiLayers2", JSON.stringify([...new Set([...l, "fresh"])])); } catch {} });
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfSki && window.tfSki.near && window.tfGround && window.tfGround.skiaspect && window.tfGround.skielev && window.tfGround.skifresh, null, { timeout: 30_000 });
        // B1: the share of the same ground painted as 25° and steeper (Slope direction colours exactly that ground),
        // on the sixteen zoom 12 squares, the zoom 10 square over them, and its part of the zoom 9 and zoom 8 squares.
        const share = await pg.evaluate(async ([X, Y]) => {
          const g = window.tfGround.skiaspect;
          const on = (img, x0 = 0, y0 = 0, w = 256) => { let c = 0; for (let y = y0; y < y0 + w; y++) for (let x = x0; x < x0 + w; x++) if (img.data[(y * 256 + x) * 4 + 3]) c++; return (100 * c) / (w * w); };
          let z12 = 0;
          for (let dx = 0; dx < 4; dx++) for (let dy = 0; dy < 4; dy++) z12 += on(await g.paint(12, X * 4 + dx, Y * 4 + dy)) / 16;
          return { z12, z10: on(await g.paint(10, X, Y)), z9: on(await g.paint(9, X >> 1, Y >> 1), (X & 1) * 128, (Y & 1) * 128, 128), z8: on(await g.paint(8, X >> 2, Y >> 2), (X & 3) * 64, (Y & 3) * 64, 64) };
        }, [X, Y]);
        for (const z of ["z10", "z9", "z8"]) if (!(Math.abs(share[z] - share.z12) <= 5)) bad.push(`B1: 25° and steeper covers ${share[z].toFixed(1)}% of the ground at ${z.replace("z", "zoom ")}, ${share.z12.toFixed(1)}% of the same ground at zoom 12`);
        // The avalanche shading asks for less when zoomed out (alex 2026-12-11: "In between, with a zoom-in note"): more of
        // the same ground than zoomed in, so less real steep ground is left unshaded by its wide pixels, and less than
        // the old numbers shaded (they coloured 65, 74 and 82% of this ground at zooms 10, 9 and 8). West of the area
        // line only (pixels 0 to 95 of the zoom 10 square), where the test bulletin rates every band.
        const avy = await pg.evaluate(async ([X, Y]) => {
          const g = window.tfGround.avy;
          const on = (img, x0, y0, w, h) => { let c = 0; for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (img.data[(y * 256 + x) * 4 + 3]) c++; return (100 * c) / (w * h); };
          let z12 = 0;
          for (let dy = 0; dy < 4; dy++) z12 += (on(await g.paint(12, X * 4, Y * 4 + dy), 0, 0, 256, 256) * 2 + on(await g.paint(12, X * 4 + 1, Y * 4 + dy), 0, 0, 128, 256)) / 12;
          return { z12, z10: on(await g.paint(10, X, Y), 0, 0, 96, 256), z9: on(await g.paint(9, X >> 1, Y >> 1), (X & 1) * 128, (Y & 1) * 128, 48, 128), z8: on(await g.paint(8, X >> 2, Y >> 2), (X & 3) * 64, (Y & 3) * 64, 24, 64) };
        }, [X, Y]);
        // Measured here 2026-12-11: 30.1% at zoom 12; 43.6, 54.5 and 63.0% at zooms 10, 9 and 8 (13, 24 and 33 points more).
        // The zoomed-in numbers alone give about 0 to 3 points more, the old ones about 24, 35 and 44.
        for (const [z, lo, hi] of [["z10", 6, 19], ["z9", 12, 30], ["z8", 18, 39]]) { const d = avy[z] - avy.z12; if (!(d > lo && d < hi)) bad.push(`avalanche shading covers ${avy[z].toFixed(1)}% of the ground at ${z.replace("z", "zoom ")}, ${avy.z12.toFixed(1)}% of the same ground at zoom 12 (in between means ${lo} to ${hi} points more)`); }
        // B2: one request for the square's places, naming the three models; the colours are the middle model's, and
        // the hours are the right ones. New snow: hours 1 to 24 = 23 x 1 + 2 = 25 mm = 17.5 cm (between the 10 and 20 cm colours; one
        // model alone gives 1.4 or 33.6 cm; with hour 0 in and hour 24 out, 42.7 cm). Next 24 h: nothing (the palest
        // colour; with hour 24 in, 1.4 cm, the 1 cm colour).
        const far = [8, 75, 70];   // a square of its own, far from the map on screen (zoom 8: its places are asked off the map too)
        const snow = await pg.evaluate(async ([z, x, y]) => {
          const top = (img) => { const c = {}; for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3]) { const k = img.data[i] + "," + img.data[i + 1] + "," + img.data[i + 2]; c[k] = (c[k] || 0) + 1; } return Object.entries(c).sort((a, b) => b[1] - a[1]).map((e) => e[0])[0] || "nothing"; };
          const once = async (id) => { let t = "nothing"; for (let i = 0; i < 20 && t === "nothing"; i++) { t = top(await window.tfGround[id].paint(z, x, y)); if (t === "nothing") await new Promise((ok) => setTimeout(ok, 300)); } return t; };
          return { f: await once("skifresh"), n1: await once("skisnowfc1") };
        }, far);
        const mine = snowAsked.filter((u) => u.searchParams.get("latitude").split(",").some((la) => +la > 55));
        if (mine.length !== 1) bad.push(`B2: ${mine.length} Open-Meteo requests for one square's places (one expected)`);
        if (!mine.length || mine[0].searchParams.get("models") !== "gem_seamless,ecmwf_ifs025,gfs_seamless") bad.push(`B2: the snow layers asked for models "${mine.length ? mine[0].searchParams.get("models") : ""}", not the three every weather card uses`);
        if (snow.f !== "142,124,251") bad.push(`B2: New snow painted ${snow.f}, not 142,124,251 (17.5 cm, three quarters of the way from the 10 cm colour to the 20 cm one: the middle model, hours 1 to 24)`);
        if (snow.n1 !== "222,226,230") bad.push(`B2: Snow forecast, next 24 h painted ${snow.n1}, not the "under 1" colour (the hour just past is not forecast)`);
        // The keys: every colour step, "estimate" and the source.
        const key = await pg.evaluate(() => { const b = [...document.querySelectorAll("#skBars .sk-bar")].find((x) => /New snow, last 24 h/.test(x.textContent)); return b ? { text: b.textContent, cells: b.querySelectorAll(".bc i").length, last: (b.querySelector(".bl span:last-child") || {}).textContent, wide: b.scrollWidth > b.clientWidth + 1 } : null; });
        if (!key) bad.push("the New snow key isn't on the map");
        else {
          if (key.cells !== 7 || key.last !== "80+") bad.push(`C5: the New snow key has ${key.cells} colours ending at "${key.last}" (7 are painted, up to 80+)`);
          if (!/Estimate: middle of 3 models \(Open-Meteo\)/.test(key.text)) bad.push(`B2: the New snow key doesn't say it is an estimate from three models: "${key.text.slice(0, 90)}"`);
          if (key.wide) bad.push("the New snow key's text is cut off at phone size");
        }
        // The Slope angle switch names the angle the picked colours start at (FATMAP's: 25°).
        const tip = await pg.evaluate(() => [...document.querySelectorAll("#layersMenu label[title], .sk-layer[title], .sk-tile[title]")].map((x) => x.title).find((t) => /^Colours the slopes by steepness/.test(t)) || "");
        if (!/25° and up/.test(tip)) bad.push(`with the colours that start at 25° picked, the Slope angle switch says "${tip.slice(0, 60)}"`);
        // C5: left of the area line every pixel has the western area's bands, right up to the line. The picture's own
        // colour for each band is read where the eastern area is far (columns 0 to 79).
        const elev = () => pg.evaluate(async ([X, Y]) => {
          const b = window.tfTerrain.bandsFor("Sea to Sky"), e = window.tfTerrain.bandsFor("Jasper");
          const bmp = await createImageBitmap(await (await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/10/${X}/${Y}.png`)).blob());
          const cv = document.createElement("canvas"); cv.width = cv.height = 256; const cx = cv.getContext("2d"); cx.drawImage(bmp, 0, 0);
          const d = cx.getImageData(0, 0, 256, 256).data, E = (i) => d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
          const img = await window.tfGround.skielev.paint(10, X, Y), rgb = (i) => img.data[i * 4] + "," + img.data[i * 4 + 1] + "," + img.data[i * 4 + 2];
          const band = (i) => (E(i) >= b.hi ? 2 : E(i) >= b.lo ? 1 : 0), count = [{}, {}, {}];
          for (let y = 0; y < 256; y++) for (let x = 0; x < 80; x++) { const i = y * 256 + x, c = count[band(i)]; c[rgb(i)] = (c[rgb(i)] || 0) + 1; }
          const col = count.map((c) => Object.entries(c).sort((p, q) => q[1] - p[1]).map((p) => p[0])[0]);
          let wrong = 0, tested = 0;
          for (let y = 0; y < 256; y++) for (let x = 96; x < 102; x++) { const i = y * 256 + x; if (E(i) < 0) continue; tested++; if (rgb(i) !== col[band(i)] && rgb(i) !== "33,37,41") wrong++; }
          return { wrong, tested, same: b.lo === e.lo && b.hi === e.hi, ver: window.tfGround.skielev.ver() };
        }, [X, Y]);
        const e1 = await elev();
        if (e1.same) bad.push("C5: the two test areas have the same band heights (the check proves nothing)");
        if (e1.wrong) bad.push(`C5: Elevation bands: ${e1.wrong} of ${e1.tested} pixels just west of a forecast area line are painted with the eastern area's band heights`);
        // Back in the app 11 minutes later with no signal (the page's clock moved on by hand, no timer run: the phone
        // was asleep): the bulletin expired meanwhile, and its colours go at once (a new version of the avalanche
        // pictures), not at the next minute's check.
        // (This test runs with no offline copy of the site, so both reads fail; with one, the kept forecast file answers
        // and that answer redraws the map.)
        cut = true;
        const avyVer = await pg.evaluate(() => window.tfGround.avy.ver());
        await pg.evaluate(() => { const D = Date, on = 11 * 60000; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + on); } static now() { return D.now() + on; } };
          document.dispatchEvent(new Event("visibilitychange")); });
        if (!(await pg.waitForFunction((v) => window.tfGround.avy.ver() !== v, avyVer, { timeout: 2000 }).then(() => true, () => false))) bad.push("back in the app with no signal, an expired bulletin's colours stayed on the map (they went only at the next minute's check)");
        // The areas change (the line moves east, read again when back in the app after 10 minutes): a new version.
        cut = false; line = lon(X + 144 / 256);
        // The return above started a read (cut off) that can still be going: a return during a read is left to that
        // read, so this one is sent again until the areas are read ("computer" on GitHub 2026-12-11: sent once while
        // the first read was still on, nothing read the moved line and the step waited 8 s for nothing).
        let moved = false;
        for (let n = 0; n < 30 && !moved; n++) {
          await pg.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
          moved = await pg.waitForFunction((v) => window.tfGround.skielev.ver() !== v, e1.ver, { timeout: 500 }).then(() => true, () => false);
        }
        if (!moved) bad.push("C5: Elevation bands kept their version after the forecast areas changed (the old picture stays on the map and in native 3D)");
      } finally { await pg.close().catch(() => {}); await page.evaluate((was) => { try { for (const [k, v] of was) { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } } catch {} }, was); }
      if (bad.length) throw new Error(bad.join(" · "));
    }, 300);
  }

  // Units (units.js, North America groundwork, alex 2026-12-07): a run's card reads miles and feet when imperial is
  // picked on alex's devices (tf-admin), and stays km and m for everyone else even with imperial stored ("build that on
  // the side and dont share it with the tester for now").
  if (sport === "ski") {
    await step(p, sport, "Units: miles and feet on alex's devices only", async () => {
      const card = async (admin) => {
        const pg = await p.ctx.newPage();
        await pg.addInitScript((a) => { try { localStorage.setItem("tf:units", JSON.stringify("imperial")); if (a) localStorage.setItem("tf-admin", "1"); else localStorage.removeItem("tf-admin"); localStorage.setItem("tf:sport", JSON.stringify("ski")); } catch {} }, admin);
        try {
          await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
          await pg.waitForFunction(() => window.tfSki && window.tfSki.near, null, { timeout: 30_000 });
          await pg.evaluate(async () => { const n = await window.tfSki.near([50.06, -122.94], 6, ["resort"]), r = n.routes.find((x) => x.km >= 0.5 && x.km <= 3); if (!r) throw new Error("no ski run near Whistler to open"); await window.tfSki.show(r.id, [50.06, -122.94]); });
          await pg.waitForFunction(() => /Length[\d.]+ (mi|km)/.test((document.getElementById("skDetail") || {}).textContent || ""), null, { timeout: 30_000 });
          return await pg.evaluate(() => document.getElementById("skDetail").textContent.replace(/\s+/g, " "));
        } finally { await pg.close().catch(() => {}); await page.evaluate(() => { try { localStorage.removeItem("tf:units"); localStorage.removeItem("tf-admin"); localStorage.setItem("tf:sport", JSON.stringify("ski")); } catch {} }); }
      };
      const a = (await card(true)).split("Avalanche check")[0];   // the card's own figures, not riders' report text
      if (!/Length[\d.]+ mi/.test(a)) throw new Error(`imperial on alex's device: no miles on the card: "${a.slice(0, 160)}"`);
      if (/\d km\b/.test(a)) throw new Error(`imperial on alex's device: still a km on the card: "${(a.match(/.{0,40}\d km\b.{0,20}/) || [""])[0]}"`);
      const t = (await card(false)).split("Avalanche check")[0];
      if (!/Length[\d.]+ km/.test(t) || /\d (mi|ft)\b/.test(t)) throw new Error(`a tester with imperial stored doesn't see km and m: "${t.slice(0, 160)}"`);
    }, 300);
  }

  // Go on a run asks where you start (alex 2026-12-04, at home the night before skiing Flute: "I click on go but it just
  // created that route. But how do I say where I start?"). Go shows Where I am, Tap the map and a search box; a lift top
  // picked there goes in Plan a tour with the run after it, and the tour follows the run as drawn, not straight from its
  // top to its bottom (it was straight with Less exposed off).
  // Skiing bug hunt 2026-12-10 (G4): Plan a tour waits on the tour agreement (risk.js tfRiskOk("avy")), as Plan a hike
  // waits on its own. What the hunt saw: on a new device ✎ Plan a tour, a typed plan, Ask's Make this tour, a saved tour
  // and Go's "Where do you start?" all drew a tour in avalanche terrain with nothing agreed (only the Less exposed way
  // asked). Cancel leaves planning shut; I understand and accept opens it and is not asked again. This step is also
  // where the Skiing steps after it get the agreement, the way the Hiking steps do.
  if (sport === "ski") {
    await step(p, sport, "Plan a tour asks the tour agreement first", async () => {
      const planning = () => page.evaluate(() => !!document.querySelector(".leaflet-container.sk-planning"));
      // A route left selected by the steps before would go in the tour (Plan a tour starts from it): its card is closed first.
      await page.evaluate(() => { const x = document.querySelector("#skDetail:not([hidden]) .sk-x"); if (x) x.click(); });
      await wait(200);
      await page.evaluate(() => { try { const k = "tf:riskOk", s = JSON.parse(localStorage.getItem(k) || "{}"); delete s.avy; localStorage.setItem(k, JSON.stringify(s)); } catch {} document.getElementById("skPlanBtn").click(); });
      await page.waitForSelector("#tfRisk [data-rk=no]", { state: "visible", timeout: 5000 }).catch(() => { throw new Error("Plan a tour opened on a new device without the tour agreement"); });
      if (await planning()) throw new Error("planning was already on behind the agreement");
      await page.locator("#tfRisk [data-rk=no]").click();
      await wait(300);
      if (await planning()) throw new Error("Cancel on the agreement still opened Plan a tour");
      // Ask's Make this tour (planSet) and a saved tour reopened ask too, and draw nothing before the answer.
      const was = await page.evaluate(() => { const w = localStorage.getItem("tf:skiPlan"); window.tfSki.trip.planSet([[50.06, -122.95], [50.05, -122.94]]); return w; });
      await page.waitForSelector("#tfRisk [data-rk=no]", { state: "visible", timeout: 5000 }).catch(() => { throw new Error("Make this tour drew a tour without the tour agreement"); });
      if ((await page.evaluate(() => localStorage.getItem("tf:skiPlan"))) !== was) throw new Error("Make this tour changed the tour before the agreement was answered");
      await page.locator("#tfRisk [data-rk=no]").click();
      await page.evaluate(() => document.getElementById("skPlanBtn").click());
      await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 5000 });
      await page.locator(".sk-planbar").first().waitFor({ state: "visible", timeout: 8000 }).catch(() => { throw new Error("Plan a tour didn't open after I understand and accept"); });
      await page.evaluate(() => { const b = document.getElementById("skPlanBtn"); b.click(); b.click(); });   // ✓ Done, then Plan a tour again
      await wait(300);
      if (await page.evaluate(() => !!document.getElementById("tfRisk"))) throw new Error("the agreement was asked a second time on the same device");
      if (!(await planning())) throw new Error("Plan a tour didn't open the second time");
      // Back as before the step: planning shut, no tour on the map, none kept, the sheet up where the next step's card shows
      // (✓ Done with no point lowers it).
      await page.evaluate(() => { document.getElementById("skPlanBtn").click(); window.confirm = () => true; const c = document.getElementById("skPlanClear"); c && c.click(); localStorage.removeItem("tf:skiTours"); localStorage.removeItem("tf:skiPlanTour"); });
      // ✓ Done lowers the sheet a moment later: it is raised again once that has settled, and checked (the next step's card
      // sat under a lowered sheet otherwise).
      for (let i = 0; i < 10; i++) {
        await wait(300);
        await page.evaluate(() => { if (window.tfSnapTo) window.tfSnapTo("half"); });
        await wait(300);
        if (!(await page.evaluate(() => document.getElementById("panel").classList.contains("sheet-peek")))) break;
      }
    }, 500);
  }

  if (sport === "ski") {
    await step(p, sport, "Go asks where you start", async () => {
      const id = await page.evaluate(async () => {
        const n = await window.tfSki.near([50.06, -122.94], 6, ["resort"]), r = n.routes.find((x) => x.km >= 0.5 && x.km <= 3);
        if (r) await window.tfSki.show(r.id, [50.06, -122.94]);
        return r ? r.id : null;
      });
      if (!id) throw new Error("no ski run near Whistler to open");
      await page.waitForSelector("#skFollow", { timeout: 15000 }).catch(async () => { throw new Error(`the run's card showed no Go button: ${await page.evaluate(() => { const s = window.tfSki.trip.selected(), d = document.getElementById("skDetail"); return JSON.stringify({ hid: (() => { const e = document.getElementById("skFollow"), h = []; for (let q = e; q; q = q.parentElement) { const c = getComputedStyle(q); if (c.display === "none" || c.visibility === "hidden") h.push((q.id || q.className || q.tagName) + ":" + c.display + "/" + c.visibility); } return h.join("|") + " body=" + document.body.className + " nav=" + (document.querySelector("#tabbar [aria-current=true]") || {}).dataset?.nav; })(), selected: s && s.id, src: s && s.src, card: d && !d.hidden, sheet: !!document.getElementById("tfRisk"), planning: !!document.querySelector(".leaflet-container.sk-planning"), ride: !!window.tfRide }); })}`); });
      await page.evaluate(() => document.getElementById("skFollow").click());
      await page.waitForSelector("#skFrom:not([hidden]) [data-from=me]", { timeout: 5000 });
      if (!(await page.$("#skFrom [data-from=tap]")) || !(await page.$("#skFrom .ps-in"))) throw new Error("Go shows no Tap the map or search box");
      if (await page.evaluate(() => !!document.getElementById("navRoute") && !document.getElementById("navRoute").hidden)) throw new Error("Go started following before a start was picked");
      await page.evaluate(() => { const i = document.querySelector("#skFrom .ps-in"); i.value = "Peak Express"; i.dispatchEvent(new Event("input", { bubbles: true })); });
      await page.waitForFunction(() => [...document.querySelectorAll("#skFrom .ps-hits button")].some((b) => /Lift top/.test(b.textContent) && /Peak Express/.test(b.textContent)), null, { timeout: 15000 });
      // A tour left on the map by the steps before is replaced: its "isn't saved" question is answered yes.
      const yes = (d) => d.accept().catch(() => {});
      page.on("dialog", yes);
      // The run goes in from its top, read from the terrain tiles (cut off here): flat ground at 1,950 m, as This spot's step.
      const DEMT = /elevation-tiles-prod\/terrarium/;
      const flat = Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.fillStyle = "rgb(135,158,0)"; x.fillRect(0, 0, 1, 1); return c.toDataURL("image/png").split(",")[1]; }), "base64");
      await page.route(DEMT, (r) => r.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: flat }));
      await page.evaluate(() => { const t = window.tfToast; window.__goToasts = []; window.tfToast = (m, ...a) => { window.__goToasts.push(m); return t && t(m, ...a); }; });
      await page.evaluate(() => [...document.querySelectorAll("#skFrom .ps-hits button")].find((b) => /Lift top/.test(b.textContent) && /Peak Express/.test(b.textContent)).click());
      const done = await page.waitForFunction(() => { const s = window.tfSki.trip && window.tfSki.trip.selected(); return s && s.src === "plan"; }, null, { timeout: 30000 }).then(() => true, () => false);
      page.off("dialog", yes); await page.unroute(DEMT);
      if (!done) throw new Error(`no tour after picking the start: ${await page.evaluate(() => `${(JSON.parse(localStorage.getItem("tf:skiPlan") || "[]")).length} point(s), ${(window.__goToasts || []).join(" / ") || "no message"}`)}`);
      const r = await page.evaluate(() => { const pts = JSON.parse(localStorage.getItem("tf:skiPlan") || "[]"), s = window.tfSki.trip.selected(); return { n: pts.length, via: !!(pts[pts.length - 1] && pts[pts.length - 1][2] && pts[pts.length - 1][2].via), line: s.lines[0].length, start: pts[0] }; });
      if (r.n < 2 || !r.via) throw new Error(`the tour has ${r.n} point(s) and ${r.via ? "the run" : "no run"} in it`);
      if (Math.abs(r.start[0] - 50.05924) > 0.0005 || Math.abs(r.start[1] + 122.95745) > 0.0005) throw new Error(`the tour starts at ${r.start.join(", ")}, not at the top of Peak Express`);
      if (r.line <= r.n) throw new Error("the tour goes straight from the run's top to its bottom instead of along it");
    }, 300);
    await page.keyboard.press("Escape").catch(() => {});
  }

  // Every sport page in the same four parts, in the same order (layout plan "Where every feature goes", step 3, alex
  // approved 2026-11-29): Today, Find, Plan and tools, Rules and guides, each with something under it; Old vs new photos in
  // Plan and tools, not in Layers; Hunting's quick sets in Layers, not on the page. Fails without the change (no parts).
  if (!p.desk || sport !== "mtb") {
    await step(p, sport, "Sport page: Today, Find, Plan and tools, Rules and guides", async () => {
      const nav = sport === "mtb" ? "new" : sport;
      if (!p.desk) await page.evaluate((n) => document.querySelector(`#tabbar [data-nav=${n}]`).click(), nav);
      const root = sport === "mtb" ? "#hub" : `#${{ ski: "skiPane", hike: "hikePane", fish: "fishPane", hunt: "huntPane", moto: "motoPane" }[sport]}`;
      await page.waitForFunction((r) => document.querySelectorAll(`${r} .sp-part`).length === 4 && [...document.querySelectorAll(`${r} .sp-part`)].every((e) => e.offsetParent), root, { timeout: 8000 });
      const r = await page.evaluate((root) => {
        const top = (e) => e.getBoundingClientRect().top;
        const parts = [...document.querySelectorAll(`${root} .sp-part`)].sort((a, b) => top(a) - top(b));
        // the long lists of what's in view (Hiking's hikes, Skiing's routes) sit after the four parts: not counted in any
        const kids = [...document.querySelector(root).querySelectorAll(":scope > *, :scope > .sk-listwrap > *")].filter((e) => e.offsetParent && !e.matches(".sp-part, #hkListCard") && !e.closest(".sk-listwrap"));
        // what shows between each heading and the next (the last part: down to the end of its small print)
        const under = parts.map((h, i) => kids.filter((k) => top(k) > top(h) && (i === parts.length - 1 || top(k) < top(parts[i + 1]))).length);
        const photos = document.querySelector(`${root} .sp-photos`), plan = parts[2], rules = parts[3];
        return { names: parts.map((e) => e.dataset.part), under,
          photos: !!photos && !!photos.offsetParent && top(photos) > top(plan) && top(photos) < top(rules),
          inLayers: [...document.querySelectorAll("#layersMenu button")].some((b) => /Old vs new/.test(b.textContent)),
          views: [document.querySelectorAll("#layersMenu .lm-hunt [data-view]").length, document.querySelectorAll("#huntPane [data-view]").length] };
      }, root);
      if (r.names.join() !== "today,find,plan,rules") throw new Error(`the parts read ${r.names.join(", ")}`);
      if (r.under.some((n) => !n)) throw new Error(`a part shows nothing under its heading (${r.names.map((n, i) => `${n}: ${r.under[i]}`).join(", ")})`);
      if (!r.photos) throw new Error("Old vs new photos isn't in Plan and tools");
      if (r.inLayers) throw new Error("Old vs new photos is still in Layers too");
      if (sport === "hunt" && (r.views[0] !== 3 || r.views[1])) throw new Error(`Hunting's quick sets: ${r.views[0]} in Layers, ${r.views[1]} on the page`);
      // The map sheet's Rules quick button still turns Rules on once the quick sets moved to Layers (code review of
      // PR 1359: it pressed '#huntPane [data-view="rules"]', gone from the page, and did nothing).
      if (sport === "hunt" && !p.desk) {
        await page.evaluate(() => document.querySelector("#tabbar [data-nav=map]").click());
        await page.waitForTimeout(300);
        const on = await page.evaluate(async () => {
          const b = [...document.querySelectorAll("#peekQuick button")].find((x) => /Rules/.test(x.textContent));
          if (!b) return "no Rules button on the map sheet";
          b.click(); await new Promise((ok) => setTimeout(ok, 400));
          const v = document.querySelector('.lm-hunt [data-view="rules"]');
          return v && v.classList.contains("on") ? "" : "Rules on the map sheet turned nothing on";
        });
        if (on) throw new Error(on);
      }
    }, 300);
    await page.keyboard.press("Escape").catch(() => {});
  }
  // The MTB Trails page has no "On the map" chips: they repeated Layers (alex picked "Yes, remove them" 2026-12-09, MTB
  // review U1, as for ADV's Roads page on Dec 8). Fails without the change.
  if (sport === "mtb" && !p.desk) {
    await step(p, sport, "Trails page: no On the map chips (Layers has them)", async () => {
      await page.evaluate(() => document.querySelector("#tabbar [data-nav=new]").click());
      await page.waitForFunction(() => [...document.querySelectorAll("#hub .hub-sec, #hub .sp-part")].some((e) => e.offsetParent), null, { timeout: 8000 });
      const r = await page.evaluate(() => ({ secs: [...document.querySelectorAll(".hub-sec, #hub .sp-part")].filter((e) => e.offsetParent).map((e) => e.textContent.trim()), chips: document.querySelectorAll('[data-hub="layer"], [data-hub="layers"]').length }));
      if (r.chips || r.secs.some((t) => /on the map/i.test(t))) throw new Error(`the Trails page still has ${r.chips} layer chip(s) (${r.secs.join(" / ")})`);
    }, 300);
    // Today's loam is the grey line of Where to ride today, not a box above it that pushed the page down (alex picked
    // "Yes, one row" 2026-12-09, MTB review U2). Fails without the change (the #mtbNow box).
    await step(p, sport, "Trails page: one Where to ride today row, no Today box", async () => {
      await page.evaluate(() => document.querySelector("#tabbar [data-nav=new]").click());
      await page.waitForTimeout(300);
      const r = await page.evaluate(() => ({ box: !!document.querySelector("#hub #mtbNow, .hub .hub-now, #mtbNow"), rows: [...document.querySelectorAll('.hub-card[data-hub="today"]')].filter((e) => e.offsetParent).length }));
      if (r.box || r.rows !== 1) throw new Error(`Trails page: ${r.box ? "the Today box is still there" : ""}${r.rows !== 1 ? ` ${r.rows} Where to ride today row(s)` : ""}`);
      // The tile lists new trails only, so it says so (alex picked "Yes, New near me" 2026-12-09, MTB review U9).
      const near = await page.evaluate(() => { const b = document.querySelector('#hub [data-hub="near"] b'); return b ? b.textContent.trim() : ""; });
      if (near !== "New near me") throw new Error(`the near tile says "${near}", not "New near me"`);
    }, 300);
    await page.keyboard.press("Escape").catch(() => {});
    // One place picker on New trails (alex picked "Yes, one picker" 2026-12-09, MTB review U8): before, New trails had its
    // own Area list, a town box and Near me within, besides the Trails page's Looking in. Fails without the change.
    await step(p, sport, "New trails: one place picker (Looking in), distance inside Change", async () => {
      await page.evaluate(() => document.querySelector('#hub [data-hub="search"]').click());
      await page.waitForSelector("#ntWhere", { state: "visible", timeout: 5000 });
      const extra = await page.evaluate(() => ["zone", "placeForm", "nearBtn"].filter((id) => { const e = document.getElementById(id); return e && e.getBoundingClientRect().height > 0; }));
      if (extra.length) throw new Error(`New trails still shows its own ${extra.join(", ")}`);
      await page.evaluate(() => document.getElementById("ntWhere").click());
      await page.waitForSelector("#whereSheet:not([hidden]) .ws-km button", { state: "visible", timeout: 3000 });
      if (!(await page.evaluate(() => { const c = document.querySelector("#whereSheet .ws-chip[data-ws]"); if (c) c.click(); return !!c; })))
        throw new Error("Where to look shows no areas to pick");
      await page.waitForTimeout(600);
      const r = await page.evaluate(() => ({ label: document.getElementById("ntWhereName").textContent, area: document.getElementById("zone").selectedOptions[0].textContent }));
      if (r.label !== r.area) throw new Error(`Looking in says "${r.label}" but New trails searches "${r.area}"`);
      await page.evaluate(() => document.getElementById("navBack").click());
    }, 300);
    await page.keyboard.press("Escape").catch(() => {});
    // Saved: one button style and Trails added by riders last (alex picked "Yes, one style" 2026-12-09, MTB review U10).
    // Before: yellow Add a trail between My trails and Your spots, teal Save a spot, green + New folder.
    await step(p, sport, "Saved page: one button style, Add a trail last", async () => {
      await page.evaluate(() => document.querySelector("#tabbar [data-nav=saved]").click());
      await page.waitForSelector("#hub #spBox .sp-new", { state: "visible", timeout: 8000 });
      await page.waitForSelector("#hub #rtBox .rt-add", { state: "visible", timeout: 8000 });
      const r = await page.evaluate(() => {
        const bg = (sel) => getComputedStyle(document.querySelector(sel)).backgroundColor, top = (sel) => document.querySelector(sel).getBoundingClientRect().top;
        return { bgs: [bg("#newFolderBtn"), bg("#hub #spBox .sp-new"), bg("#hub #rtBox .rt-add")], last: top("#hub #rtBox") > top("#hub #spBox") };
      });
      if (new Set(r.bgs).size !== 1) throw new Error(`the Saved page's buttons have ${new Set(r.bgs).size} looks (${r.bgs.join(", ")})`);
      if (!r.last) throw new Error("Trails added by riders sits above Your spots");
      await page.evaluate(() => document.querySelector("#tabbar [data-nav=new]").click());
    }, 300);
    // Suggested loops on the Ride page (alex picked "Yes, add it" 2026-12-09, MTB review U3): the row opens the loops of
    // the riding area nearest the map's middle. Fails without the change (no row).
    await step(p, sport, "Ride page: Suggested loops opens loops", async () => {
      await page.evaluate(() => document.querySelector("#tabbar [data-nav=ride]").click());
      await page.waitForSelector('.hub-card[data-hub="loops"]', { state: "visible", timeout: 8000 });
      // Planned routes live in Saved only (alex picked "Yes, Saved only" 2026-12-09, MTB review U4).
      if (await page.evaluate(() => [...document.querySelectorAll('.hub-card[data-hub="routes"]')].some((e) => e.offsetParent))) throw new Error("Ride still has Ride a saved route (planned routes are in Saved only)");
      await page.evaluate(() => document.querySelector('.hub-card[data-hub="loops"]').click());
      await page.waitForFunction(() => document.querySelectorAll("dialog.lp-dlg[open] .lp-areas button").length > 0 && (document.querySelectorAll("dialog.lp-dlg[open] .lp-list li").length > 0 || /no pedal loop|No riding areas|Not enough/i.test(document.querySelector("dialog.lp-dlg[open] .lp-box").textContent)), null, { timeout: 20000 });
      await page.evaluate(() => { document.querySelector("dialog.lp-dlg").close(); document.querySelector("#tabbar [data-nav=new]").click(); });   // back on Trails, as the steps after expect
    }, 300);
    // Trail colours in Layers, in step with the Key (alex picked "Yes, add it to Layers" 2026-12-09, MTB review U5).
    // Fails without the change (no #lmColours).
    await step(p, sport, "Layers: Trail colours switches the Key too", async () => {
      const r = await page.evaluate(() => {
        const L = document.querySelector("#lmColours"), b = L && L.querySelector('[data-c="loam"]'), d = L && L.querySelector('[data-c="diff"]');
        if (!b) return "no Trail colours buttons in Layers";
        b.click();
        const keyOn = document.querySelector('.legend .lg-mode [data-c="loam"]').getAttribute("aria-pressed"), on = b.getAttribute("aria-pressed");
        d.click();
        return keyOn === "true" && on === "true" && d.getAttribute("aria-pressed") === "true" ? "" : `Loam in Layers left the Key at ${keyOn}, Layers at ${on}`;
      });
      if (r) throw new Error(r);
    }, 300);
  }

  // Today, in this sport's own words (today.js: a card in the sport's panel; MTB: status.js's Where to ride today).
  // The weather is cut off here, so the card says so; it must open and fill its lists.
  await step(p, sport, "Today card", async () => {
    await page.evaluate(() => window.tfTodayOpen && window.tfTodayOpen());
    // Fishing: one Today card of its own (#fsToday, alex 2026-12-10), no today.js card next to it.
    if (sport === "fish") {
      await page.waitForFunction(() => { const t = document.getElementById("fsToday"); return t && t.offsetParent !== null && /Today/.test(t.textContent); }, null, { timeout: 15000 });
      if (await page.evaluate(() => !!document.querySelector(".tdy[data-sp=fish]"))) throw new Error("a second today card shows next to Fishing's Today card");
      // Rules, Rivers, Lakes and Ocean live in Fishing layers, not in an "On the map" card on the Fish page
      // (alex picked "Yes, into Layers" 2026-12-10).
      const v = await page.evaluate(() => ({ card: !!document.getElementById("fsMap"), n: document.querySelectorAll(".lm-fish .fs-views [data-view]").length }));
      if (v.card || v.n !== 4) throw new Error(`map views: On the map card ${v.card ? "still on the Fish page" : "gone"}, ${v.n} of 4 views in Fishing layers`);
      // Fishing trips open from Ride only, not the Fish page's quick row (alex picked "Yes, Ride only" 2026-12-10).
      if (await page.evaluate(() => [...document.querySelectorAll("#fishPane .fs-actions button")].some((b) => b.offsetParent && /Trips/.test(b.textContent)))) throw new Error("the Fish page's quick row still has a Trips button");
      return;
    }
    await page.waitForSelector(sport === "mtb" ? "dialog.today[open]" : `.tdy.open[data-sp=${sport}]`, { timeout: 15000 });
    if (sport !== "mtb") await page.waitForFunction((s) => { const el = document.querySelector(`.tdy[data-sp=${s}] .tdy-saved`); return el && !/Loading/.test(el.textContent); }, sport, { timeout: 30_000 });
  }, 1500);
  await page.keyboard.press("Escape").catch(() => {});
  await wait(300);

  // Skiing picked and its Today card opened at once (2026-12-14: the conditions test's Skiing Today card was missing on
  // PRs 1313, 1316, 1318 and 1323): the sport switch's own "back to the map" came a moment after the card's page had
  // opened and sent it away, leaving the Map tab under an empty sheet. Fails without index.html's navSeq.
  if (sport === "ski" && !desk) {
    const was3d = await page.evaluate(() => !!document.querySelector("#btn3d.on"));
    await step(p, sport, "Today card opened right after picking Skiing stays on the Ski page", async () => {
      await page.evaluate(() => document.querySelector('#sportMenu [data-sport="hunt"]').click());
      await page.waitForFunction(() => document.body.classList.contains("sport-hunt"), null, { timeout: 30_000 });
      await wait(1500);
      await page.evaluate(() => { document.querySelector('#sportMenu [data-sport="ski"]').click(); window.tfTodayOpen && window.tfTodayOpen(); });
      await wait(2500);
      const r = await page.evaluate(() => {
        const tab = document.querySelector("#tabbar [aria-current=true]"), c = document.querySelector(".tdy.open[data-sp=ski]");
        return { tab: tab ? tab.dataset.nav : "none", card: !!(c && c.getClientRects().length && c.innerText.trim()) };
      });
      if (r.tab !== "ski" || !r.card) throw new Error(`after picking Skiing and opening Today: the ${r.tab} tab shows, the Today card ${r.card ? "shows" : "doesn't show"}`);
    });
    // Skiing settled again before the next steps (Winter map, its layers).
    await page.waitForFunction(() => document.body.classList.contains("sport-ski") && document.getElementById("sport").value === "ski", null, { timeout: 30_000 }).catch(() => {});
    // The 3D map as before the switch (Hunting turned it off): the later 3D steps start from it.
    if (was3d && !(await page.evaluate(() => !!document.querySelector("#btn3d.on")))) {
      await page.evaluate(() => document.getElementById("btn3d").click());
      await page.waitForFunction(() => window.trailMap3d && document.querySelector("#btn3d.on"), null, { timeout: 30_000 }).catch(() => {});
    }
    await wait(1500);
    await page.keyboard.press("Escape").catch(() => {});
    await wait(300);
  }

  // An area all under snow doesn't read "Prime · Loam 56" (Fable MTB review 2026-12-04: the headline said Prime above
  // "126 of 132 trails likely under snow"). The readings are stand-ins: soil 56 (prime) and 60 cm of snow everywhere.
  if (sport === "mtb") {
    await step(p, sport, "Where to ride today: no prime headline under snow", async () => {
      await page.evaluate(() => {
        window.__tfKeep = [window.tfLoamAt, window.tfLoamSoon, window.tfSnowAt, window.tfFrostAt];
        window.tfLoamAt = async (pts) => pts.map(() => 56); window.tfLoamSoon = async (pts) => pts.map(() => null);
        window.tfSnowAt = async (pts) => pts.map(() => 60); window.tfFrostAt = async (pts) => pts.map(() => 0);
        window.tfTodayOpen && window.tfTodayOpen();
      });
      try {
        await page.waitForFunction(() => { const el = document.querySelector("dialog.today[open] .td-area .td-loam"); return el && !/Checking/.test(el.textContent); }, null, { timeout: 20000 });
        const head = await page.$$eval("dialog.today[open] .td-area .td-loam", (els) => els.map((e) => e.textContent));
        const bad = head.filter((t) => /prime|Loam \d/i.test(t));
        if (bad.length) throw new Error(`headline under snow: ${bad[0]}`);
      } finally {
        await page.evaluate(() => { [window.tfLoamAt, window.tfLoamSoon, window.tfSnowAt, window.tfFrostAt] = window.__tfKeep; });
        await page.keyboard.press("Escape").catch(() => {});
        await wait(300);
      }
    });
  }

  // Ready-made loam readings (data/loam-now.json, every 6 hours): with Open-Meteo cut off, as here, Prime loam and Where
  // to ride today still get a Loam index at once (Fable MTB review 2026-12-04: Prime loam "Checking..." after 90 s).
  // A stand-in file: soil moisture at field capacity (about 53) around Kamloops, away from the cells the Today card above
  // already tried live.
  if (sport === "mtb") {
    await step(p, sport, "Loam from the ready-made file in 3 s", async () => {
      try {
        const v = await page.evaluate(() => Promise.race([window.tfLoamAt([[50.68, -120.36]]), new Promise((ok) => setTimeout(() => ok("waited 3 s"), 3000))]));
        if (!Array.isArray(v) || typeof v[0] !== "number") throw new Error(`no Loam index from the file: ${JSON.stringify(v)}`);
      } finally { await page.unroute("**/data/loam-now.json"); }
    }, 0);
  }

  // Rider heatmap (alex 2026-12-10, "Yes, from shared rides"): an MTB-only Layers switch from data/rider-heat.json (spots 3+
  // riders passed). A stand-in file with a short line of busy spots near Squamish: the switch draws it on the flat map, the
  // Key, and native 3D (tfGround.mtbheat) under 2 s a tile; it never shows in the other sports.
  if (sport === "mtb") {
    await step(p, sport, "Rider heatmap: switch, Key and native 3D picture", async () => {
      const c = []; for (let i = 0; i < 60; i++) c.push(1600 + i, 1200 + i, 3 + (i % 30));
      await page.route("**/data/rider-heat.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: 1, builtAt: "2026-12-11T00:00:00Z", cell: [0.0001, 0.00015], min: 3, tiles: { t: { box: [49.6, -123.3, 49.8, -123], c } } }) }));
      try {
        const r = await page.evaluate(async () => {
          const b = document.getElementById("riderHeatBtn");
          if (!b) return "no Rider heatmap switch in Layers";
          if (b.getAttribute("aria-pressed") !== "false") return "Rider heatmap is on on a new device";
          // An earlier step (Default layers) may have turned the switch on and off, loading the live file, which has no
          // spots until 3 riders share (main 2026-12-12: "the switch didn't turn the heatmap on"): read the stand-in.
          if (window.tfRiderHeat && window.tfRiderHeat.reload) await window.tfRiderHeat.reload();
          b.click();
          const t0 = performance.now();
          while (!(window.tfGround.mtbheat && window.tfGround.mtbheat.on()) && performance.now() - t0 < 5000) await new Promise((ok) => setTimeout(ok, 50));
          if (!window.tfGround.mtbheat.on()) return "the switch didn't turn the heatmap on";   // only true once data with spots has loaded
          const t1 = performance.now(), im = window.tfGround.mtbheat.paint(15, 5177, 11146), ms = performance.now() - t1;
          let px = 0; for (let i = 3; i < im.data.length; i += 4) if (im.data[i]) px++;
          const key = !!(window.tfRiderHeat && window.tfRiderHeat.keyItems().includes("3 to 4 riders"));
          b.click();
          if (window.tfGround.mtbheat.on()) return "the switch didn't turn the heatmap off";
          return !px ? "the native 3D picture is empty" : ms > 2000 ? `a native 3D picture took ${Math.round(ms)} ms` : !key ? "the Key has no Rider heatmap lines" : "";
        });
        if (r) throw new Error(r);
      } finally {
        // Off again whatever happened, so later steps and runs start as a new device does.
        await page.evaluate(() => { const b = document.getElementById("riderHeatBtn"); if (b && b.getAttribute("aria-pressed") === "true") b.click(); localStorage.removeItem("tf:riderHeat"); }).catch(() => {});
        await page.unroute("**/data/rider-heat.json*");
      }
    }, 0);
  } else {
    await step(p, sport, "Rider heatmap stays in MTB", async () => {
      const r = await page.evaluate(() => { const b = document.getElementById("riderHeatBtn"); return !!b && getComputedStyle(b).display !== "none"; });
      if (r) throw new Error("the MTB Rider heatmap switch shows in this sport");
    }, 0);
  }

  // Ask reads a riding area typed in lower case as the place (Fable MTB review 2026-12-04: "easy loop under 10 km at
  // lost lake" became "near you", its Easy loop starting at Rainbow).
  if (sport === "mtb") {
    await step(p, sport, "Ask: a riding area's name is the place", async () => {
      await page.waitForFunction(() => window.tfAsk && window.tfAsk.parse && window.tfAsk.parse("loop at lost lake", "mtb").place, null, { timeout: 15000 }).catch(() => {});
      const place = await page.evaluate(() => window.tfAsk.parse("easy loop under 10 km at lost lake", "mtb").place);
      if (place !== "Lost Lake") throw new Error(`read as “${place || "near you"}”`);
    }, 0);
  }

  // Ask finds an ADV route by its own name (alex 2026-12-07: "i want to do the highline route" was read as places to
  // plan between and answered "Couldn't find"; the data also had Mission Mountain Road named "High Line Road").
  if (sport === "moto") {
    await step(p, sport, "Ask: an ADV route by its name", async () => {
      await page.waitForFunction(() => window.tfAsk && window.tfAsk.motoNamed, null, { timeout: 15000 }).catch(() => {});
      const r = await page.evaluate(async () => ({ hl: await window.tfAsk.motoNamed("i want to do the highline route"),
        two: await window.tfAsk.motoNamed("the High Line road"), near: await window.tfAsk.motoNamed("ADV routes near Zeballos") }));
      if (r.hl.join() !== "bc-highline-road" || r.two.join() !== "bc-highline-road") throw new Error(`found ${JSON.stringify(r)}`);
      if (r.near.length) throw new Error(`a place asked about read as a route name: ${r.near.join()}`);
    }, 0);
  }

  // A trail card shows its weather in 2 s even when Environment Canada's snow analysis is slow (Fable MTB review
  // 2026-12-04, live pass: Last Call and Rush Hour stayed on "Loading weather…" over 15 s; the card waited for the
  // analysis, which can take 10 s or more). Here the analysis answers after 8 s; the trail and the weather are faked.
  if (sport === "mtb") {
    await step(p, sport, "Trail card: weather shows before a slow snow analysis", async () => {
      const EC = /geo\.weather\.gc\.ca\/geomet.*CaLDAS/, OM = /api\.open-meteo\.com\/v1\/forecast/, WAY = /api\.openstreetmap\.org\/api\/0\.6\/way\/\d+\/full\.json/;
      const json = (r, body) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
      await page.route(EC, async (r) => { await wait(8000); r.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "" }).catch(() => {}); });
      await page.route(OM, (r) => {
        if (!/latitude=57\./.test(r.request().url())) return r.continue();
        const d0 = Date.now() - 2 * 864e5, days = Array.from({ length: 7 }, (_, i) => new Date(d0 + i * 864e5).toISOString().slice(0, 10)), hrs = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`));
        const n = (k, v) => Array(k).fill(v), H = hrs.length, k = (new URL(r.request().url()).searchParams.get("latitude") || "").split(",").length;
        const one = { latitude: 57.12, longitude: -126.95, elevation: 900, utc_offset_seconds: -28800, timezone: "America/Vancouver",
          current: { time: hrs[24 * 2 + 10], temperature_2m: 1, apparent_temperature: -1, precipitation: 0, weather_code: 3, wind_speed_10m: 5, wind_gusts_10m: 10, is_day: 1 },
          daily: { time: days, weather_code: n(7, 3), temperature_2m_max: n(7, 3), temperature_2m_min: n(7, -2), precipitation_sum: n(7, 1), precipitation_probability_max: n(7, 40) },
          hourly: { time: hrs, precipitation: n(H, 0), soil_moisture_0_to_1cm: n(H, 0.3), soil_moisture_1_to_3cm: n(H, 0.3), soil_moisture_3_to_9cm: n(H, 0.3), soil_moisture_0_to_10cm: n(H, 0.3), snow_depth: n(H, 0), soil_temperature_0cm: n(H, 2), soil_temperature_0_to_10cm: n(H, 2) } };
        json(r, k > 1 ? Array(k).fill(one) : one);
      });
      await page.route(WAY, (r) => json(r, { elements: [{ type: "node", id: 1, lat: 57.12, lon: -126.95 }, { type: "node", id: 2, lat: 57.125, lon: -126.94 },
        { type: "way", id: 990000001, nodes: [1, 2], tags: { highway: "path", name: "Test Climb", mtb: "designated" } }] }));
      try {
        await page.waitForFunction(() => window.tfOpenWay, null, { timeout: 15000 });
        const t0 = Date.now();
        await page.evaluate(() => window.tfOpenWay(990000001, window.L.latLng(57.12, -126.95)));
        await page.waitForFunction(() => { const w = document.getElementById("wx"); return w && !/Loading weather/.test(w.textContent); }, null, { timeout: 15000 });
        const s = (Date.now() - t0) / 1000, err = await page.evaluate(() => /Couldn't load the weather/.test(document.getElementById("wx").textContent));
        if (err) throw new Error("the card says it couldn't load the weather");
        if (s > 5) throw new Error(`the weather showed after ${s.toFixed(1)} s (it waited for the snow analysis)`);
      } finally {
        await page.unroute(EC); await page.unroute(OM); await page.unroute(WAY);
        await page.evaluate(() => { const b = document.getElementById("detailBack"); if (b) b.click(); });
      }
    }, 0);
  }

  // A trail's snow is read at its lowest and highest points too (Fable MTB review 2026-12-04, live pass: Dark Crystal,
  // 743 to 1,281 m, read "78 Slippery" with no snow line while the bike park above it had up to 93 cm). Environment
  // Canada's grid is faked here: no snow below 56.2°N, 40 cm above it (a square in northern BC no earlier step reads).
  if (sport === "mtb") {
    await step(p, sport, "Trail card: snow read at the trail's top and bottom", async () => {
      const EC = /geo\.weather\.gc\.ca\/geomet.*CaLDAS/;
      await page.route(EC, (r) => {
        const u = decodeURIComponent(r.request().url()), la = +/SUBSET=lat\(([-\d.]+)/.exec(u)[1], lo = +/SUBSET=long\(([-\d.]+)/.exec(u)[1], n = 20, c = 0.5 / n;
        const rows = Array.from({ length: n }, (_, k) => Array(n).fill(la + 0.5 - (k + 0.5) * c >= 56.2 ? "0.40" : "0").join(" "));
        r.fulfill({ contentType: "text/plain", headers: { "access-control-allow-origin": "*" }, body: [`ncols ${n}`, `nrows ${n}`, `xllcorner ${lo}`, `yllcorner ${la}`, `cellsize ${c}`, "NODATA_value -9999", ...rows].join("\n") });
      });
      try {
        await page.waitForFunction(() => window.tfLoam && window.tfLoam.snowReady, null, { timeout: 15000 });
        const got = await page.evaluate(async () => {
          await window.tfLoam.snowReady(["56.11,-127.95"]);
          return window.tfLoam.ends ? window.tfLoam.ends([{ lat: 56.11, lon: -127.95, e: 743 }, { lat: 56.15, lon: -127.95, e: 1000 }, { lat: 56.31, lon: -127.95, e: 1281 }]) : "none";
        });
        if (!got || got === "none") throw new Error("the trail's top and bottom snow wasn't read");
        if (got.a !== 0 || got.b !== 40 || got.lo !== 743 || got.hi !== 1281) throw new Error(`read ${JSON.stringify(got)}, not 0 cm at 743 m and 40 cm at 1,281 m`);
      } finally { await page.unroute(EC); }
    }, 0);
  }

  // Plan a route's road fallback asks OpenStreetMap's map call in quarters when it refuses a 0.05° square as too big
  // (Fable MTB review 2026-12-04: HTTP 400 "too many nodes" for the square west of Whistler village, so no roads there).
  // Overpass is held off here; the map call answers 400 for the whole square and one way per quarter (one shared).
  if (sport === "mtb") {
    await step(p, sport, "Plan a route: roads load when OpenStreetMap says the square is too big", async () => {
      await page.route(/overpass/, (r) => r.abort());
      await page.route(/api\.openstreetmap\.org\/api\/0\.6\/map\.json/, (r) => {
        const [w, s, e, n] = new URL(r.request().url()).searchParams.get("bbox").split(",").map(Number);
        if (e - w > 0.03) return r.fulfill({ status: 400, headers: { "access-control-allow-origin": "*" }, body: "You requested too many nodes (limit is 50000)." });
        const id = Math.round(s * 1000) * 100000 + Math.round(-w * 1000), way = (wid, a) => ({ type: "way", id: wid, nodes: [a, a + 1], tags: { highway: "primary" } });
        const node = (nid, la, lo) => ({ type: "node", id: nid, lat: la, lon: lo });
        r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ elements: [
          node(id * 10, s + 0.001, w + 0.001), node(id * 10 + 1, s + 0.002, w + 0.002), node(7, 50.12, -122.97), node(8, 50.13, -122.97), way(id, id * 10), way(99, 7)] }) });
      });
      try {
        await page.waitForFunction(() => window.tfPlan && window.tfPlan.square, null, { timeout: 15000 });
        const got = await page.evaluate(() => window.tfPlan.square("m1002:-2460").then((l) => (l ? l.length : null)));
        if (got !== 5) throw new Error(got == null ? "no roads: the refused square was not asked again in quarters" : `${got} roads, not 5 (4 quarters + 1 shared)`);
      } finally { await page.unroute(/overpass/); await page.unroute(/api\.openstreetmap\.org\/api\/0\.6\/map\.json/); }
    }, 0);
  }

  // Enter asks when the search box offers only Ask (Fable MTB review 2026-12-04, live pass: "is Lord of the Squirrels
  // open" did nothing on Enter, and the Ask button itself did nothing for words without a question word).
  if (sport === "mtb") {
    await step(p, sport, "Search box: Enter asks when only Ask is offered", async () => {
      const q = "is Lord of the Squirrels open";
      await page.evaluate((q) => { const i = document.getElementById("trailQ"); i.closest("[hidden]") && (document.querySelector('#tabbar [data-nav="new"]') || {}).click && document.querySelector('#tabbar [data-nav="new"]').click(); i.focus(); i.value = q; i.dispatchEvent(new Event("input", { bubbles: true })); }, q);
      await page.waitForFunction(() => document.querySelector("#trailHits [data-ask-now]"), null, { timeout: 30000 });
      await page.evaluate(() => document.getElementById("trailQ").focus());
      await page.keyboard.press("Enter");
      await page.waitForFunction((q) => { const d = document.querySelector("dialog.ask-dlg"); const i = d && d.querySelector(".ask-in"); return d && d.open && i && i.value === q; }, q, { timeout: 5000 })
        .catch(() => { throw new Error("Enter didn't open Ask with the words typed"); });
      // Ask may first ask about Google's AI: "No thanks", then close Ask.
      await page.getByRole("button", { name: "No thanks" }).click({ timeout: 3000 }).catch(() => {});
      await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); const i = document.getElementById("trailQ"); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); i.blur(); });
    }, 0);
  }

  // The ADV map keeps its day colours after sunset (alex 2026-11-30: "I don't like the dark map"; 2026-12-01 picked
  // "Day map at all hours"). Asked at 10 PM in Whistler in December: night colours there fail.
  if (sport === "moto") {
    await step(p, sport, "ADV map stays light after sunset", async () => {
      await page.waitForFunction(() => window.tfAdvMap, null, { timeout: 15000 });
      const dark = await page.evaluate(() => window.tfAdvMap.night(50.1163, -122.9574, Date.UTC(2026, 11, 2, 6)) || document.body.classList.contains("base-night"));
      if (dark) throw new Error("the ADV map turns to night colours after sunset");
    });
  }

  // Snow on the route (ADV upgrade 3, alex 2026-12-07): a route's high points read the snow on the ground from
  // Environment Canada's analysis and the new snow and lows from the middle of GEM, ECMWF and GFS. Faked here: the
  // heights (a 1,500 m pass at 56.31°N and a 1,200 m one at 56.11°N, 33 km apart), the analysis (40 cm north of
  // 56.2°N, none south) and the three models (2, 5 and 20 cm of snow a day, spread over the hours: the middle is 5, so 15 cm in the next 72 hours).
  if (sport === "moto") {
    await step(p, sport, "Plan a route: snow at the high points", async () => {
      const VH = /valhalla1\.openstreetmap\.de\/height/, EC = /geo\.weather\.gc\.ca\/geomet.*CaLDAS/, OM = /api\.open-meteo\.com\/v1\/forecast/;
      const json = (r, body) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
      const shape = Array.from({ length: 40 }, (_, i) => ({ lat: 56.31 - i * 0.008, lon: -127.95 })), height = shape.map((_, i) => (i === 5 ? 1500 : i === 30 ? 1200 : 700));
      await page.route(VH, (r) => json(r, { shape, height }));
      await page.route(EC, (r) => {
        const u = decodeURIComponent(r.request().url()), la = +/SUBSET=lat\(([-\d.]+)/.exec(u)[1], lo = +/SUBSET=long\(([-\d.]+)/.exec(u)[1], n = 20, c = 0.5 / n;
        const rows = Array.from({ length: n }, (_, k) => Array(n).fill(la + 0.5 - (k + 0.5) * c >= 56.2 ? "0.40" : "0").join(" "));
        r.fulfill({ contentType: "text/plain", headers: { "access-control-allow-origin": "*" }, body: [`ncols ${n}`, `nrows ${n}`, `xllcorner ${lo}`, `yllcorner ${la}`, `cellsize ${c}`, "NODATA_value -9999", ...rows].join("\n") });
      });
      await page.route(OM, (r) => {
        const k = (new URL(r.request().url()).searchParams.get("latitude") || "").split(",").length;
        const d0 = Date.now() - 864e5, days = [0, 1, 2, 3, 4, 5].map((i) => new Date(d0 + i * 864e5).toISOString().slice(0, 10)), hrs = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`));
        const hourly = { time: hrs };
        [["gem_seamless", 2, -3, 0.1], ["ecmwf_ifs025", 5, -8, 0.3], ["gfs_seamless", 20, -1, 0.9]].forEach(([m, f, l, sd]) => {
          hourly[`snowfall_${m}`] = hrs.map(() => f / 24); hourly[`temperature_2m_${m}`] = hrs.map(() => l); hourly[`snow_depth_${m}`] = hrs.map(() => sd); });
        const one = { latitude: 56.3, longitude: -127.95, elevation: 1500, utc_offset_seconds: 0, timezone: "GMT", hourly };
        json(r, k > 1 ? Array(k).fill(one) : one);
      });
      try {
        await page.waitForFunction(() => window.tfMoto && window.tfMoto.trip && window.tfMoto.trip.snowCheck && window.tfLoam && window.tfLoam.snowLL, null, { timeout: 15000 });
        const got = await page.evaluate(async () => {
          const o = await window.tfMoto.trip.snowCheck([[56.31, -127.95], [56.0, -127.95]], 2000);
          const box = document.createElement("div"); box.innerHTML = window.tfMoto.trip.snowHtml(o);
          return { top: o && o.top.map((t) => ({ m: t.m, ec: t.ec, fall: Math.round(t.fall), low: t.low })), text: box.textContent };
        });
        const want = JSON.stringify([{ m: 1500, ec: 40, fall: 15, low: -3 }, { m: 1200, ec: 0, fall: 15, low: -3 }]);
        if (JSON.stringify(got.top) !== want) throw new Error(`read ${JSON.stringify(got.top)}, not ${want}`);
        for (const t of ["Snow on the route", "Snow on the ground now: 40 cm", "Environment Canada analysis", "New snow, next 3 days: 15 cm", "the models disagree", "Lowest temperature, next 3 days: -3°C"])
          if (!got.text.includes(t)) throw new Error(`the card part doesn't say “${t}”: ${got.text.slice(0, 300)}`);
        if (/undefined|NaN|null/.test(got.text)) throw new Error(`the card part shows a raw value: ${got.text.slice(0, 300)}`);
      } finally { await page.unroute(VH); await page.unroute(EC); await page.unroute(OM); }
    }, 0);
  }

  // Sidecar in the bike setup (alex 2026-12-17, after a sidecar rider's photo): a rig rides grade 3 at most, its card and
  // list say Sidecar, and its routes go around ways mapped as paths or trails (singletrack, likely too narrow).
  if (sport === "moto") {
    await step(p, sport, "Sidecar bike: grade 3 at most, routes go around paths", async () => {
      const before = await page.evaluate(() => [localStorage.getItem("tf:motoBikes"), localStorage.getItem("tf:motoBike")]);
      try {
        await page.evaluate(() => { document.getElementById("mtBike").click(); const e = document.querySelector("#mtBikeDlg [data-edit]"); if (e) e.click(); });
        await page.waitForSelector("#mtBikeDlg #mtSide [data-sc='1']", { timeout: 5000 }).catch(() => { throw new Error("the bike setup has no Sidecar choice"); });
        const sum = await page.evaluate(() => { const d = document.getElementById("mtBikeDlg"); d.querySelector("[data-type=enduro]").click(); d.querySelector("[data-skill=expert]").click(); d.querySelector("[data-tire=knobby]").click(); d.querySelector("#mtSide [data-sc='1']").click(); return d.querySelector("#mtSum").textContent; });
        if (!/up to grade 3\b/.test(sum) || !/Sidecar: grade 3 at most/.test(sum)) throw new Error(`a plated enduro with a sidecar, knobbies and lots of dirt: ${sum}`);
        const got = await page.evaluate(() => { document.querySelector("#mtBikeDlg [data-save]").click(); const T = window.tfMoto.trip, b = T.myBike();
          const r = { line: Array.from({ length: 9 }, (_, i) => [49.7 + i * 0.001, -123]), edges: [{ use: "road", begin_shape_index: 0, end_shape_index: 2 }, { use: "path", names: ["Test path"], begin_shape_index: 2, end_shape_index: 4 },
            { use: "mountain_bike", begin_shape_index: 4, end_shape_index: 6 }, { use: "track", begin_shape_index: 6, end_shape_index: 8 }] };
          const n = T.narrowOf(r);
          return { cap: b && T.capOf(b), sc: !!(b && b.sc), card: document.getElementById("mtBike").textContent, n: n.map((x) => [x.label, x.a, x.b, T.goesAround(x)]) }; });
        if (!got.sc || got.cap !== 3) throw new Error(`saved bike: sidecar ${got.sc}, grade ${got.cap} (want a sidecar, grade 3)`);
        if (!/Sidecar/.test(got.card)) throw new Error(`the bike button doesn't say Sidecar: ${got.card}`);
        if (got.n.length !== 1 || got.n[0][0] !== "Mapped as a path or trail: Test path" || got.n[0][1] !== 2 || got.n[0][2] !== 6 || !got.n[0][3]) throw new Error(`paths along a sidecar's route: ${JSON.stringify(got.n)} (want one run from 2 to 6, gone around)`);
        // Code review 2026-12-17 (after PR 1389): a switch made while a route was planned was lost, one synced from another
        // device re-planned the route mid-ride, an open road card kept the old bike's lines, and a Day ride starting on a
        // path found no loop and said nothing.
        const more = await page.evaluate(() => {
          const A = window.tfMoto.trip.scAction, R = (o) => ({ sc: false, file: false, ...o });
          const D = window.tfMotoDay && window.tfMotoDay.startHits, S = [49.7, -123];
          return { busy: A({ route: R(), busy: true, sc: true, planN: 2, riding: false }), plan: A({ route: R(), busy: false, sc: true, planN: 2, riding: false }),
            ride: A({ route: R(), busy: false, sc: true, planN: 2, riding: true }), file: A({ route: R({ file: true }), busy: false, sc: true, planN: 0, riding: false }),
            same: A({ route: R({ sc: true }), busy: false, sc: true, planN: 2, riding: false }),
            start: D ? D([{ type: "narrow", p: [49.701, -123], n: 1 }, { type: "narrow", p: [49.71, -123], n: 2 }, { type: "narrow", p: [49.71, -123], near: [[49.72, -123], [49.7005, -123]], n: 3 }, { type: "area", p: [49.71, -123], n: 4 }], S).map((i) => i.type + i.n).join(",") : "no Day ride" };
        });
        if (more.busy !== "" || more.plan !== "plan" || more.ride !== "check" || more.file !== "check" || more.same !== "") throw new Error(`sidecar switch on an open route: ${JSON.stringify(more)} (want "" while planning (the end of the planning checks again), plan, check only while riding, check a file, nothing when unchanged)`);
        if (more.start !== "narrow1,narrow3,area4") throw new Error(`Day ride, what stops a loop at its start: ${more.start} (want the path at the start, the long trail passing the start, and the closure 1.1 km off; not the path 1.1 km off)`);
        await page.evaluate(() => window.tfMoto.trip.openSpot(49.76, -123.05));
        await page.waitForFunction(() => { const d = document.getElementById("mtSpot"); return d && !d.hidden && !/Looking up|Checking where/.test(d.textContent); }, null, { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(500);   // the card settled: nothing else draws it again before the switch
        const card = await page.evaluate(() => { const d = document.getElementById("mtSpot"); if (d.firstElementChild) d.firstElementChild.dataset.oldCard = "1"; document.getElementById("mtBike").click(); const e = document.querySelector("#mtBikeDlg [data-edit]"); if (e) e.click();
          document.querySelector("#mtBikeDlg #mtSide [data-sc='0']").click(); document.querySelector("#mtBikeDlg [data-save]").click(); return !d.querySelector("[data-old-card]") || d.hidden; });
        if (!card) throw new Error("the open road card wasn't drawn again after the sidecar was turned off");
      } finally {
        await page.evaluate(([b, id]) => { const d = document.getElementById("mtBikeDlg"); if (d && d.open) d.close();
          for (const [k, v] of [["tf:motoBikes", b], ["tf:motoBike", id]]) { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
          window.dispatchEvent(new CustomEvent("tf:settings-synced", { detail: ["motoBikes", "motoBike"] })); }, before);
      }
    });
  }

  // Rider road reports (road-reports.js, alex 2026-12-07, ADV upgrade 4): a locked gate, a washout, snow or trees down,
  // dated, faded by age and gone after their kind's days, on the map, on a road's card and in Plan a route's closure check.
  // Supabase is cut off here, so this step answers the reports read itself.
  if (sport === "moto") {
    await step(p, sport, "Rider road reports: dated, faded, expired ones gone", async () => {
      const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
      const rows = [{ id: 1, user_id: "a", kind: "gate", lat: 49.76, lon: -123.05, road_name: "Test Rd", note: "Gate locked at 12 km", created_at: ago(2) },
        { id: 2, user_id: "b", kind: "snow", lat: 49.761, lon: -123.051, road_name: null, note: null, created_at: ago(5) },
        { id: 3, user_id: "c", kind: "snow", lat: 49.762, lon: -123.052, road_name: null, note: null, created_at: ago(9) }];   // past snow's 7 days
      await page.route(/\/rest\/v1\/road_reports/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) }));
      // The road report sites' file answers late here (6 s): a Skiing card shows nothing from it, so the notes must not
      // wait for it (2026-12-11: this step took 2062 and 3198 ms on other pull requests' checks, because the list was
      // painted only once that file had answered too).
      await page.route(/\/live\/road-notes\.json/, (r) => { setTimeout(() => r.fulfill({ status: 200, contentType: "application/json", body: '{"roads":[]}' }).catch(() => {}), 6000); });
      try {
        const got = await page.evaluate(async () => {
          const t0 = Date.now();
          while (!window.tfRoadReports && Date.now() - t0 < 8000) await new Promise((ok) => setTimeout(ok, 100));
          const R = window.tfRoadReports;
          if (!R) return null;
          const list = await R.load([49.7, -123.1, 49.8, -123.0], true);
          return { ids: list.map((r) => r.id), fades: list.map((r) => R.fade(r)), label: list[0] && R.label(list.find((r) => r.id === 1)) };
        });
        if (!got) throw new Error("road-reports.js didn't load in Adventure moto");
        if (got.ids.includes(3)) throw new Error("a snow report 9 days old still shows (snow reports show 7 days)");
        if (!got.ids.includes(1) || !got.ids.includes(2)) throw new Error(`reports missing: ${got.ids}`);
        if (!(got.fades[got.ids.indexOf(2)] < got.fades[got.ids.indexOf(1)])) throw new Error("an older report isn't paler");
        if (!/^Rider report: Locked gate, 2 days ago \(.+\), Test Rd\. Reported by riders, may be out of date$/.test(got.label)) throw new Error(`label: ${got.label}`);
        await page.evaluate(() => window.tfMoto.trip.openSpot(49.76, -123.05));
        await page.waitForFunction(() => /Rider road reports/i.test((document.querySelector("#mtSpot [data-rr]") || {}).textContent || "") && /Locked gate/.test(document.querySelector("#mtSpot [data-rr]").textContent), null, { timeout: 8000 });
        const txt = await page.evaluate(() => document.querySelector("#mtSpot [data-rr]").textContent);
        if (!/may be out of date/.test(txt)) throw new Error("the road card's reports don't say they may be out of date");
        const c = await page.evaluate(async () => { const r = { line: [[49.76, -123.07], [49.76, -123.03]], km: 2.9, parts: [], legAt: [[0, 2]], edges: null };
          const out = await window.tfMoto.trip.checkLoop(r, r.line); return out.closures ? out.closures.items.filter((x) => x.type === "rider").map((x) => [x.stop, x.label]) : null; });
        if (!c || !c.length) throw new Error("Plan a route's closure check left out a rider report on the route");
        // "Today's road conditions" on (the default, alex 2026-12-07: "we should add if we want to take the current road
        // condition or not ... the route could be different"): the locked gate from 2 days ago (on the route) is gone
        // around; off, every rider report is a line to check only.
        const stops = c.filter(([stop]) => stop).map(([, l]) => l);
        if (stops.length !== 1 || !/Locked gate/.test(stops[0])) throw new Error(`with Today's road conditions on, rider reports gone around: ${stops.join("; ") || "none"} (want the locked gate)`);
        await page.evaluate(() => window.tfMoto.trip.planFrom([49.76, -123.07]));
        const pill = "#mtRoute [data-r=now]";
        await page.waitForSelector(pill, { timeout: 5000 }).catch(() => { throw new Error("Plan a route has no Today's road conditions button"); });
        if (!(await page.evaluate((q) => document.querySelector(q).classList.contains("on"), pill))) throw new Error("Today's road conditions isn't on by default");
        await page.evaluate((q) => document.querySelector(q).click(), pill);
        const off = await page.evaluate(async () => { const r = { line: [[49.76, -123.07], [49.76, -123.03]], km: 2.9, parts: [], legAt: [[0, 2]], edges: null };
          const out = await window.tfMoto.trip.checkLoop(r, r.line); return { saved: localStorage.getItem("tf:motoNow"), stops: out.closures ? out.closures.items.filter((x) => x.type === "rider" && window.tfMoto.trip.goesAround(x)).length : -1,
            on: document.querySelector("#mtRoute [data-r=now]").classList.contains("on") }; });
        await page.evaluate(() => { document.querySelector("#mtRoute [data-r=now]").click(); document.querySelector("#mtRoute .mt-x").click(); });   // back on, route closed
        if (off.saved !== "false" || off.on) throw new Error("Today's road conditions didn't turn off");
        if (off.stops !== 0) throw new Error("with Today's road conditions off, a rider report still counted as a closure the route goes around");
        await page.evaluate(() => { const m = document.querySelector("#tabbar [data-nav=map]"); if (m && m.offsetParent) m.click(); else if (window.tfSnapTo) window.tfSnapTo("peek"); });   // back to the map, as before the step
      } finally { await page.unroute(/\/rest\/v1\/road_reports/); }
    });
  }

  // Names on a turned map read the right way up (alex 2026-12-03, screenshot near Daisy Lake: road names upside down
  // on a map turned about 135 degrees, printed in the Map style's OpenStreetMap pictures). Map, Topo, Satellite + names
  // and ADV topo are drawn live by MapLibre: with the map turned 150 degrees the canvas must face the screen and MapLibre
  // turn the map itself (its own bearing), so its names stay level. MTB opens on Map, Hiking on Satellite + names.
  if (sport === "moto" || sport === "mtb" || sport === "hike") {
    await step(p, sport, "Map names stay upright on a turned map", async () => {
      await page.waitForFunction(() => { let g = null; window.tfLeaflet.eachLayer((l) => { if (l._glMap && l.options.pane === "tilePane") g = l; }); return g; }, null, { timeout: 20000 });
      await page.waitForFunction(() => { const m = window.tfLeaflet; let z = false; m.eachLayer((l) => { if (l._glMap && l._zooming) z = true; }); return !m._animatingZoom && !z; }, null, { timeout: 10000 }).catch(() => {});
      const r = await page.evaluate(() => new Promise((ok, fail) => {
        const map = window.tfLeaflet;
        map.setBearing(150); map.fire("rotateend");
        setTimeout(() => {
          try {
            let g = null; map.eachLayer((l) => { if (l._glMap && l.options.pane === "tilePane") g = l; });
            if (!g) throw new Error("the drawn map went away while the map turned");
            const m = new DOMMatrix(getComputedStyle(g._container).transform), pane = new DOMMatrix(getComputedStyle(g._container.closest(".leaflet-rotate-pane")).transform);
            const both = pane.multiply(m), turned = Math.round(Math.atan2(both.b, both.a) * 180 / Math.PI);
            ok({ gl: Math.round(g._glMap.getBearing()), turned, base: document.getElementById("basemap").value });
          } catch (e) { fail(e); } finally { map.setBearing(0); map.fire("rotateend"); }
        }, 400);
      }));
      if (r.gl !== -150) throw new Error(`the ${r.base} map's own bearing is ${r.gl} on a map turned 150 degrees (-150 expected): its names turn with the map`);
      if (r.turned) throw new Error(`the ${r.base} map's canvas is turned ${r.turned} degrees on the screen (0 expected): its names turn upside down`);
      // Map, Topo and Satellite + names have no map pictures with printed names left (those turned upside down).
      const printed = await page.evaluate(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l._url && /openstreetmap\.org|opentopomap|World_Boundaries_and_Places/.test(l._url)) n++; }); return n; });
      if (printed) throw new Error("the map still shows map pictures with printed names (they turn upside down with the map)");
      // The relief (alex 2026-12-07, iPhone video near Pemberton, MTB Map: "We don't see the relief"): the live-drawn
      // Map had no hill shading, so the mountains looked flat. Map and Topo shade the hills, on the page's map and in the
      // style handed to the phones' native map (same style() call).
      const shade = await page.evaluate(() => {
        const S = window.tfMapStyle, has = (st) => st.layers.some((l) => l.type === "hillshade" && st.sources[l.source] && st.sources[l.source].type === "raster-dem");
        let g = null; window.tfLeaflet.eachLayer((l) => { if (l._glMap && l.options.pane === "tilePane") g = l._glMap; });
        return { map: !!(S && has(S.style("map"))), topo: !!(S && has(S.style("topo"))), shown: !!(g && g.getStyle().layers.some((l) => l.type === "hillshade")), base: document.getElementById("basemap").value };
      });
      if (!shade.map || !shade.topo) throw new Error(`the ${shade.map ? "Topo" : "Map"} style has no hill shading: the mountains look flat (alex 2026-12-07)`);
      if ((shade.base === "osm" || shade.base === "topo") && !shade.shown) throw new Error(`the ${shade.base} map on screen has no hill shading: the mountains look flat (alex 2026-12-07)`);
    });
  }

  // Hiking's numbers and its planner (feature review 2026-12-01, before alex or a tester met them):
  //  - the climb on a hike card was 2 to 4 times too high (Cheakamus Lake Trail: "up 562 m" and "about 3 h one way" for
  //    a flat 7 km; BC Parks gives 140 m). These are that trail's own 100 heights from the terrain model;
  //  - Plan a hike opened without the route agreement every other sport's planner asks for (risk.js), and its card had
  //    no risk line.
  if (sport === "hike") {
    await step(p, sport, "Hike climb is close to the park's figure", async () => {
      const r = await page.evaluate((el) => {
        const f = window.tfHike && window.tfHike.climbOf;
        if (!f) return null;
        const ramp = Array.from({ length: 100 }, (_, i) => 1000 + i * 4);
        return { lake: f(el, 7.2), ramp: f(ramp, 4), flat: f(el.map(() => 850), 7.2) };
      }, CHEAKAMUS_HEIGHTS);
      if (!r) throw new Error("tfHike.climbOf is missing");
      const worst = Math.max(r.lake.up, r.lake.down);
      if (worst > 220) throw new Error(`Cheakamus Lake Trail's climb comes out at ${Math.round(worst)} m (BC Parks: 140 m)`);
      if (worst < 47) throw new Error(`Cheakamus Lake Trail's climb comes out at ${Math.round(worst)} m, less than its two ends are apart`);
      if (Math.abs(r.ramp.up - 396) > 12 || r.ramp.down > 1) throw new Error(`a steady 396 m climb comes out as up ${Math.round(r.ramp.up)} m, down ${Math.round(r.ramp.down)} m`);
      if (r.flat.up || r.flat.down) throw new Error("a level trail has a climb");
    }, 200);
    // The Gargamel trail (see FAKE_COMMONS): its card and a viewpoint named after it show only photos taken there.
    await step(p, sport, "Trail photos found by name are from the trail", async () => {
      const r = await page.evaluate(async (fake) => {
        const H = window.tfHike;
        if (!H || !H.photosOf || !H.placePhotosOf) return null;
        const undo = eval(fake);
        try {
          const g = [[50.1000, -122.9700], [50.1030, -122.9650], [50.1060, -122.9600]];
          const hike = await H.photosOf({ name: "Gargamel", ways: [{ id: 1, g, t: { name: "Gargamel" } }], c: g[1] });
          const view = await H.placePhotosOf({ k: "view", ll: [50.1030, -122.9650], n: "Gargamel Lookout", x: {} });
          return { hike: hike.map((x) => x.title), view: view.map((x) => x.title) };
        } finally { undo(); }
      }, FAKE_COMMONS);
      if (!r) throw new Error("tfHike.photosOf or placePhotosOf is missing");
      const bad = [...r.hike, ...r.view].filter((t) => !/Whistler/.test(t));
      if (bad.length) throw new Error(`a photo with no place near the trail shows: ${bad.slice(0, 2).join(" / ")}`);
      if (!r.hike.length) throw new Error("the photo taken on the trail is missing from its card");
      // A viewpoint with no photo taken there gets its hand-picked view (alex 2026-12-07, Green Lake Lookout in Whistler
      // showed no photo: "There is a reason why it is mark as a view point"), labelled as maybe not from that spot.
      const g = await page.evaluate(async (fake) => {
        const undo = eval(fake);
        try {
          const l = await window.tfHike.placePhotosOf({ k: "view", ll: [50.14499, -122.93775], n: "Green Lake Lookout", x: {} });
          const box = document.createElement("div");
          box.innerHTML = window.tfHike.photoHtml ? window.tfHike.photoHtml(l, "Viewpoint") : "";
          return { titles: l.map((x) => x.title), note: box.textContent };
        } finally { undo(); }
      }, FAKE_COMMONS);
      if (!g.titles.some((t) => /^Green Lake/.test(t))) throw new Error("Green Lake Lookout has no hand-picked photo of its view");
      if (!/may not be taken from this exact spot/.test(g.note)) throw new Error("the hand-picked view photo doesn't say it may not be from that spot");
    }, 200);
    // Fable bug hunt of Hiking, 2026-12-10. What it found on the cards, each checked here on fixed data:
    // Ha Ling and the Kananaskis hikes said "BC Parks: no pass for most BC parks" and never named the Kananaskis
    // Conservation Pass; Forillon got Sépaq's fee and a park in Washington a Parks Canada pass.
    await step(p, sport, "Hike pass: Kananaskis, Quebec and US parks get their own", async () => {
      const r = await page.evaluate(() => {
        const f = window.tfHike && window.tfHike.passFor;
        if (!f) return null;
        const P = (name, ll, operator) => { const x = f([{ name, operator: operator || "" }], ll); return x ? x.p.name : ""; };
        return { bow: P("Bow Valley Wildland Provincial Park", [51.06, -115.37]), pl: P("Peter Lougheed Provincial Park", [50.68, -115.12]), elk: P("Elk Lakes Provincial Park", [50.5, -115.08]), assin: P("Mount Assiniboine Provincial Park", [50.91, -115.62]),
          gar: P("Garibaldi Provincial Park", [49.93, -123.0]), rob: P("Mount Robson Provincial Park", [53.03, -119.23]), fish: P("Fish Creek Provincial Park", [50.91, -114.02]),
          forillon: P("Parc national Forillon", [48.8, -64.3]), tremblant: P("Parc national du Mont-Tremblant", [46.4, -74.5]), us: P("North Cascades National Park", [48.7, -121.2]), banff: P("Banff National Park", [51.4, -116.2]) };
      });
      if (!r) throw new Error("tfHike.passFor is missing");
      const want = { bow: "Kananaskis Conservation Pass", pl: "Kananaskis Conservation Pass", elk: "BC Parks", assin: "BC Parks", gar: "BC Parks day-use pass", rob: "BC Parks", fish: "Park rules",
        forillon: "Parks Canada pass", tremblant: "Sépaq access fee", us: "Park rules", banff: "Parks Canada pass" };
      const bad = Object.keys(want).filter((k) => r[k] !== want[k]);
      if (bad.length) throw new Error(`wrong pass: ${bad.map((k) => `${k} got "${r[k]}", not "${want[k]}"`).join("; ")}`);
    }, 200);
    // Garibaldi Lake (27 km from the middle of Garibaldi Park) said "No closures reported" under BC Parks' notices, Lake
    // Louise listed Yoho's closures and none of Banff's, a notice naming a campground and a closed trail was dropped,
    // and Cape Breton Highlands showed Parks Canada's 2022 "closed until further notice" as today's.
    await step(p, sport, "Hike closures: matched by the hike's park, old bulletins dated", async () => {
      const r = await page.evaluate(async () => {
        const f = window.tfHike && window.tfHike.warningsNear;
        if (!f) return null;
        const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
        const d = {
          bc: [{ title: "Winter conditions across the park", type: "Winter conditions", parks: [{ name: "Garibaldi Park", c: [49.9634, -122.6704], url: "" }] },
            { title: "Rampart Ponds Campground and the trail beyond Zig Zag Creek are closed", type: "Trail closure", closed: true, parks: [{ name: "Garibaldi Park", c: [49.9634, -122.6704], url: "" }] },
            { title: "Campground closed for the season", type: "Park access", parks: [{ name: "Garibaldi Park", c: [49.9634, -122.6704], url: "" }] },
            { title: "Bridge out on the lake trail", type: "Bridge outage", parks: [{ name: "Alice Lake Park", c: [49.94, -123.07], url: "" }] }],
          pc: [{ park: "Yoho National Park", c: [51.396, -116.49], title: "Area closure: Yoho test", url: "" },
            { park: "Banff National Park", c: [51.178, -115.571], title: "Trail closure: Banff test", url: "", date: day(20) },
            { park: "Banff National Park", c: [51.178, -115.571], title: "Park is closed until further notice", url: "", date: day(800) }],
        };
        const gl = { c: [49.945, -123.05], name: "Garibaldi Lake Trail", ways: [{ t: { name: "Garibaldi Lake Trail" } }] };
        const ll = { c: [51.41, -116.23], name: "Plain of Six Glaciers", ways: [{ t: { name: "Plain of Six Glaciers Trail" } }] };
        const pick = (l) => l.map((w) => ({ t: w.text, bad: !!w.bad, src: w.src }));
        d.pc.push({ park: "La Mauricie National Park", c: [46.73, -72.97], title: "Trail closure: Mauricie test", url: "" });
        const lm = { c: [46.9, -73.2], name: "Sentier test", ways: [{ t: { name: "Sentier test" } }] };
        return { gar: pick(await f(gl, [{ name: "Garibaldi Provincial Park" }], d)), far: pick(await f(gl, null, d)), banff: pick(await f(ll, [{ name: "Banff National Park" }], d)),
          none: pick(await f(ll, [], d)), fr: pick(await f(lm, [{ name: "Parc national de la Mauricie" }], d)) };
      });
      if (!r) throw new Error("tfHike.warningsNear is missing");
      const has = (l, re) => l.find((w) => re.test(w.t));
      if (!has(r.gar, /Winter conditions/)) throw new Error("a hike in Garibaldi Park, far from the park's middle, doesn't list the park's notices");
      if (!has(r.gar, /Rampart Ponds/)) throw new Error("a notice naming a campground and a closed trail is left out");
      if (has(r.gar, /Campground closed for the season/)) throw new Error("a camping-only notice shows on a hike card");
      if (has(r.gar, /Bridge out/)) throw new Error("a hike in Garibaldi Park lists another park's notice (matched by distance)");
      if (!has(r.far, /Bridge out/)) throw new Error("with the hike's parks unknown, notices are no longer matched by distance");
      if (has(r.banff, /Yoho/)) throw new Error("a hike in Banff lists Yoho's closures");
      const now = has(r.banff, /Banff test/), old = has(r.banff, /until further notice/);
      if (!now || !now.bad) throw new Error("a hike in Banff, far from the park's middle, doesn't list Banff's closure");
      if (!old || old.bad) throw new Error("a Parks Canada bulletin over two years old still shows as a closure");
      if (!/posted/.test(old.src) || !/posted/.test(now.src)) throw new Error("a Parks Canada bulletin doesn't say when it was posted");
      if (r.banff.indexOf(old) < r.banff.indexOf(now)) throw new Error("the old bulletin is listed before today's closure");
      if (r.none.length) throw new Error("a hike the lookup found in no park lists a park's notices");
      if (!has(r.fr, /Mauricie test/)) throw new Error("a hike in a park named in French on the map loses Parks Canada's bulletins");
    }, 200);
    // Place cards read the map's values as typed ("NaN m high", "13;10 m drop", "Open closed", "12 beds" on a campground),
    // listed bike trails the hiking map hides, and the trip packing list said a sleeping bag "rated to -10°C or warmer".
    await step(p, sport, "Hike place facts and packing list read right", async () => {
      const r = await page.evaluate(() => {
        const H = window.tfHike, T = H && H.trip, K = window.tfHikeTrip;
        if (!T || !T.placeFacts || !H.hikesNear || !K || !K.packItems) return null;
        const facts = [{ k: "peak", x: { ele: "2504m" } }, { k: "peak", x: { ele: "2,504" } }, { k: "fall", x: { height: "13;10" } }, { k: "fall", x: { height: "2.5" } }, { k: "camp", x: { capacity: "12", opening_hours: "closed", charge: "0" } },
          { k: "water", x: { capacity: "3" } }, { k: "hut", x: { capacity: "38", opening_hours: "24/7" } }].map((p) => T.placeFacts(p).join("|"));
        let bikes = 0;
        for (const p of T.allPlaces()) if (p.k === "th" || p.k === "park") bikes += H.hikesNear(p.ll, 600).filter((h) => h.bike).length;
        const pack = JSON.stringify(K.packItems({ nights: 1, people: 2, camps: {} }, { rows: [{ code: 1, lo: -5, rain: 0, snow: 0 }] }));
        return { facts, bikes, bag: (/Sleeping bag[^"]*/.exec(pack) || [""])[0] };
      });
      if (!r) throw new Error("tfHike.trip.placeFacts, tfHike.hikesNear or tfHikeTrip.packItems is missing");
      const want = ["2,504 m high", "2,504 m high", "13 m drop", "2.5 m drop", "Listed as closed", "", "38 beds|Open at all hours"];
      if (r.facts.join(" / ") !== want.join(" / ")) throw new Error(`place facts read "${r.facts.join(" / ")}"`);
      if (r.bikes) throw new Error(`${r.bikes} bike trails hidden from the hiking map are listed on trailhead and parking cards`);
      if (!/rated to -10°C or colder$/.test(r.bag)) throw new Error(`the packing list reads "${r.bag}"`);
    }, 200);
    // Climbing crags in Hiking (alex 2026-12-01, "start adding it"): an outdoor crag or bouldering area is a crag, a
    // climbing gym or a single route is not, and the card's facts are the mapped ones, in words.
    await step(p, sport, "Hike climbing crags: crags only, facts in words", async () => {
      const r = await page.evaluate(() => {
        const H = window.tfHike;
        if (!H || !H.placeKind || !H.climbFacts) return null;
        return {
          crag: H.placeKind({ sport: "climbing", natural: "cliff", name: "Smoke Bluffs" }), boulder: H.placeKind({ climbing: "boulder" }),
          gym: H.placeKind({ sport: "climbing", leisure: "sports_centre", name: "Gym" }), indoor: H.placeKind({ sport: "climbing", indoor: "yes" }),
          route: H.placeKind({ climbing: "route_bottom", sport: "climbing" }),
          facts: H.climbFacts({ "climbing:sport": "yes", "climbing:trad": "yes", "climbing:routes": "24", "climbing:rock": "granite", "climbing:orientation": "SW" }),
          none: H.climbFacts({ "climbing:routes": "lots", "climbing:orientation": "up" }),
        };
      });
      if (!r) throw new Error("tfHike.placeKind or climbFacts is missing");
      if (r.crag !== "climb" || r.boulder !== "climb") throw new Error(`a crag or boulder isn't a climbing area (${r.crag}, ${r.boulder})`);
      if (r.gym || r.indoor || r.route) throw new Error(`a climbing gym or a single route shows as a crag (${r.gym}, ${r.indoor}, ${r.route})`);
      const want = "Sport climbing|Trad climbing|24 climbing routes|Rock: granite|Wall faces south-west";
      if (r.facts.join("|") !== want) throw new Error(`a crag's facts read "${r.facts.join(" · ")}"`);
      if (r.none.length) throw new Error(`unreadable tags became facts: ${r.none.join(", ")}`);
    }, 200);
    // Places with a fee link to their website (alex 2026-12-07: "All the places that have fees add the link to their
    // website", after Riverside Resort Campground's card in Whistler showed a lower-case "fee charged" and no link).
    // The place's own site as mapped first, then one checked by hand (data/place-sites.json), then the operator's.
    await step(p, sport, "Places with a fee link to their website", async () => {
      const r = await page.evaluate(async () => {
        const S = window.tfPlaceSite, T = window.tfHike && window.tfHike.trip;
        if (!S || !S.find || !T || !T.placeFacts) return null;
        await S.load();
        const u = (f) => (f ? `${f.u}|${S.label(f)}` : "");
        return {
          own: u(S.find("n1", { fee: "yes", website: "www.example.org/camp", operator: "BC Parks" })),
          contact: u(S.find("n1", { "contact:website": "https://example.org/" })),
          hand: u(S.find("w686991195", { fee: "yes" })),
          op: u(S.find("n2", { fee: "yes", operator: "BC Parks" })),
          opPark: u(S.find("w3", { charge: "$5/day", operator: "Resort Municipality of Whistler" }, "park")),
          noFee: u(S.find("n4", { operator: "BC Parks" })), nobody: u(S.find("n5", { fee: "yes" })), notUrl: u(S.find("n6", { fee: "yes", website: "call the office" })),
          facts: T.placeFacts({ k: "camp", x: { fee: "yes", seasonal: "yes", operator: "BC Parks" } }),
        };
      });
      if (!r) throw new Error("tfPlaceSite or tfHike.trip.placeFacts is missing");
      const want = { own: "https://www.example.org/camp|Website", contact: "https://example.org/|Website", hand: "https://parkbridge.com/en/resort/resort-detail/riverside|Website",
        op: "https://bcparks.ca/|Operator's website", opPark: "https://www.whistler.ca/transportation/parking/|Operator's website", noFee: "", nobody: "", notUrl: "" };
      for (const [k, v] of Object.entries(want)) if (r[k] !== v) throw new Error(`${k}: got "${r[k]}", want "${v}"`);
      if (r.facts.join("|") !== "Fee charged|Seasonal|BC Parks") throw new Error(`a fee place's facts read "${r.facts.join(" · ")}"`);
    }, 200);
    // alex's calls of 2026-12-01 (Hiking review): A, the park's or resort's own grade wins over the map's (Garibaldi Lake
    // Trail showed "Easy" while BC Parks calls it strenuous); C, a snowy hike card shows Avalanche Canada's ratings exactly
    // as given (never raised or lowered), and nothing outside their forecast areas.
    await step(p, sport, "Hike grades from the parks, avalanche line as given", async () => {
      const r = await page.evaluate(() => {
        const H = window.tfHike;
        if (!H || !H.levelOf || !H.avyLineOf) return null;
        const lv = ["Strenuous", "Most difficult (black)", "Easy to moderate", "Low difficulty", "More difficult", "Moderate to difficult", "Expert", "Easiest (green)"].map(H.levelOf);
        const bands = [{ b: "alp", name: "Alpine", label: "3 Considerable", color: "#f79218" }, { b: "tln", name: "Treeline", label: "2 Moderate", color: "#fff300" }, { b: "btl", name: "Below treeline", label: "1 Low", color: "#52ba4a" }];
        const html = H.avyLineOf({ area: "Sea To Sky", owner: "Avalanche Canada", url: "https://avalanche.ca/forecasts/x", bands }, { hi: 1537 });
        return { lv, html, out: H.avyLineOf({ none: "area" }, { hi: 1537 }), ex: H.avyLineOf({ none: "example" }, null) };
      });
      if (!r) throw new Error("tfHike.levelOf or avyLineOf is missing");
      const want = [3, 3, 2, 1, 2, 3, 4, 1];
      if (r.lv.join() !== want.join()) throw new Error(`park grade words map to ${r.lv.join(", ")}, want ${want.join(", ")}`);
      for (const w of ["Alpine:</span> <b>3 Considerable", "Treeline:</span> <b>2 Moderate", "Below treeline:</span> <b>1 Low", "https://avalanche.ca/forecasts/x", "an estimate"])
        if (!r.html.includes(w)) throw new Error(`the avalanche line lacks "${w}"`);
      if (r.out || r.ex) throw new Error("an avalanche line shows outside Avalanche Canada's areas or with the example forecast on");
    }, 200);
    // Upgrade 1 of the Hiking review (2026-12-01): a hike with side branches (Garibaldi Lake Trail: 13 pieces, some ending
    // 20 m short of the next) got no climb or time. A 6 km main line in three pieces, one gap of 30 m, and a 0.5 km spur:
    // the main trail runs the whole 6 km, end to end.
    await step(p, sport, "Hike with side branches gets its main trail", async () => {
      const r = await page.evaluate(() => {
        const f = window.tfHike && window.tfHike.mainLine;
        if (!f) return null;
        const pt = (km, side = 0) => [50 + km / 111, -123 + side / 71.6];
        const line = (a, b, s0 = 0, s1 = 0) => Array.from({ length: 11 }, (_, i) => pt(a + ((b - a) * i) / 10, s0 + ((s1 - s0) * i) / 10));
        const ways = [line(0, 2), line(2.03, 4), line(4, 6), line(3, 3, 0, 0.5)].map((g, i) => ({ id: i, g, t: {} }));
        ways[3].g = Array.from({ length: 11 }, (_, i) => pt(3, i * 0.05));   // the spur leaves the middle piece partway along
        ways[1].g.splice(5, 1, pt(3, 0));
        const m = f({ name: "Test", ways, km: 6.5 });
        return m && { km: m.km, a: m.line[0], b: m.line[m.line.length - 1] };
      });
      if (!r) throw new Error("tfHike.mainLine found no main trail");
      if (Math.abs(r.km - 6) > 0.2) throw new Error(`the main trail is ${r.km.toFixed(2)} km, want about 6 km`);
    }, 200);
    // Upgrade 6 of the Hiking review (2026-12-01): Ask in plain words was switched off in Hiking. A hiking question in
    // Hiking's search box goes to Ask, and Hiking answers it from its own list of hikes.
    await step(p, sport, "Ask in plain words works in Hiking", async () => {
      const r = await page.evaluate(() => ({ looks: !!(window.tfAsk && window.tfAsk.looks("Easy hike to a waterfall near Squamish")), name: !!(window.tfAsk && window.tfAsk.looks("Joffre Lakes Trail")),
        near: !!(window.tfHike && window.tfHike.near && Array.isArray(window.tfHike.near([50.1, -122.95], 10))), p: window.tfAsk && window.tfAsk.parse("Easy 2-hour hike to a waterfall near Squamish", "hike") }));
      if (!r.looks) throw new Error("a hiking question in Hiking's search box doesn't go to Ask");
      if (r.name) throw new Error("a hike's name in Hiking's search box goes to Ask instead of the search");
      if (!r.near) throw new Error("tfHike.near is missing");
      if (!r.p || r.p.what !== "hikes" || r.p.hours !== 2 || !r.p.levels.includes("green") || !/squamish/i.test(r.p.place)) throw new Error(`the question reads as ${JSON.stringify(r.p && { what: r.p.what, hours: r.p.hours, levels: r.p.levels, place: r.p.place })}`);
    }, 200);
    // Upgrade 5 of the Hiking review (2026-12-01): "Park and pass" asked OpenStreetMap's map server live for every card
    // (and showed its failed state with no signal). The weekly hiking job now saves the parks with the trails; a card
    // reads them from there, and asks live only where none were saved.
    await step(p, sport, "Park and pass from the saved trails", async () => {
      const r = await page.evaluate(() => {
        const H = window.tfHike;
        if (!H || !H.zoneParks || !H.savedParks || !H.passFor) return null;
        const g = (lat) => [[lat, -123.04], [lat + 0.01, -123.03], [lat + 0.02, -123.02]];
        const j = H.zoneParks({ pk: [["Garibaldi Provincial Park", "BC Parks"]], w: [{ id: 1, g: g(49.95), k: [0] }, { id: 2, g: g(49.8), k: [] }, { id: 3, g: g(49.7) }] });
        const at = (w) => ({ c: w.g[1], ways: [w] }), inP = H.savedParks(at(j.w[0])), out = H.savedParks(at(j.w[1])), live = H.savedParks(at(j.w[2]));
        const pass = inP && H.passFor(inP, j.w[0].g[1]);
        return { pass: pass && { park: pass.park, name: pass.p.name }, out: out && out.length, outPass: out && H.passFor(out, j.w[1].g[1]), live };
      });
      if (!r) throw new Error("tfHike.zoneParks, savedParks or passFor is missing");
      if (!r.pass || r.pass.park !== "Garibaldi Provincial Park" || r.pass.name !== "BC Parks day-use pass") throw new Error(`a trail saved inside Garibaldi reads as ${JSON.stringify(r.pass)}`);
      // A trail saved in no park asks live (the job's first run saved "in no park" all over Banff, 2026-12-02).
      if (r.out !== null) throw new Error("a trail saved in no park reads as outside every park instead of asking live");
      if (r.live !== null) throw new Error("a trail with no saved parks doesn't fall back to asking live");
    }, 200);
    // Call B of the Hiking review (alex 2026-12-01): bike trails stay off the hiking map unless "Mountain bike trails" is
    // on in Layers. alex on the before and after screenshots (Whistler): two trails still shown "are not hiking trail";
    // they were bike trails kept only for the map's hiking grade (sac_scale), which no longer keeps one.
    await step(p, sport, "Bike trails stay off the hiking map", async () => {
      const r = await page.evaluate(() => {
        const H = window.tfHike;
        if (!H || !H.bikeOf) return null;
        const hk = (ways, x = {}) => { const h = { ways: ways.map((t, i) => ({ id: i, g: [[50, -123], [50.01, -123]], ...t })), ...x }; H.bikeOf(h); return h.bike; };
        return {
          marked: hk([{ bk: 1, t: { name: "A" } }]),
          graded: hk([{ t: { name: "B", sac_scale: "demanding_mountain_hiking", "mtb:scale:imba": "4", informal: "yes" } }]),
          route: hk([{ bk: 1, t: { name: "C" } }], { rel: { id: 1 } }),
          park: hk([{ bk: 1, t: { name: "D" } }], { gFrom: { own: true } }),
          foot: hk([{ bk: 1, t: { name: "E", foot: "designated" } }]),
          plain: hk([{ t: { name: "F Trail", sac_scale: "hiking" } }]),
          easyShared: hk([{ t: { name: "G", "mtb:scale": "0" } }]),
          // alex 2026-12-07 (Sproatt, Whistler): bike trails tagged for walkers (On the Rocks, With a Twist: foot=yes) were
          // off the hiking map: "All the mtb trail that are tagged as an hiking trail to should show as an hiking trail in hiking".
          footYes: hk([{ bk: 1, t: { name: "H", foot: "yes", "mtb:scale:imba": "2" } }]),
          hikingYes: hk([{ bk: 1, t: { name: "I", hiking: "yes" } }]),
          lift: hk([{ bk: 2, t: { name: "J", foot: "yes" } }]),
          bikeOnly: hk([{ bk: 1, t: { name: "K", "mtb:scale:imba": "4" } }]),
          oneLink: hk([{ bk: 1, t: { name: "L" } }, { bk: 1, t: { name: "L" } }, { bk: 1, t: { name: "L", foot: "yes" } }]),
          liftFoot: hk([{ bk: 2, t: { name: "M", foot: "designated" } }]),
          // Code review 2026-12-07: a zone file with no rules number kept bk 1, so its bike park trails tagged foot=yes showed.
          noRules: H.oldBikes ? hk(H.oldBikes({ w: [{ bk: 1, t: { name: "N", foot: "yes" } }] }).w) : null,
          newRules: H.oldBikes ? hk(H.oldBikes({ rules: 8, w: [{ bk: 1, t: { name: "O", foot: "yes" } }] }).w) : null,
          sw: (() => { const i = document.querySelector('[data-layer="bikes"]'); return i ? i.checked : null; })(),
        };
      });
      if (!r) throw new Error("tfHike.bikeOf is missing");
      if (!r.marked || !r.graded || !r.lift || !r.bikeOnly || !r.oneLink || !r.noRules) throw new Error(`a bike trail stays on the hiking map (${JSON.stringify(r)})`);
      if (r.route || r.park || r.foot || r.plain || r.easyShared || r.footYes || r.hikingYes || r.liftFoot || r.newRules !== false) throw new Error(`a hiking trail is taken off the hiking map (${JSON.stringify(r)})`);
      if (r.sw !== false) throw new Error(`the Mountain bike trails switch is ${r.sw === null ? "missing from Layers" : "on by default"}`);
    }, 200);
    // Code review 2026-12-01: ticking a Hiking layer left the Layers count as it was (only a property changes).
    await step(p, sport, "Layers count follows Hiking's switches", async () => {
      const r = await page.evaluate(async () => {
        const box = document.querySelector(".lm-hike input[type=checkbox]:not(:checked)"), n = () => document.getElementById("layersN").textContent;
        if (!box) return null;
        const was = n();
        box.checked = true; box.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise((ok) => setTimeout(ok, 400));
        const now = n();
        box.checked = false; box.dispatchEvent(new Event("change", { bubbles: true }));
        return { was, now };
      });
      if (!r) return;   // every Hiking layer on already
      if (+(r.now || 0) !== +(r.was || 0) + 1) throw new Error(`Layers count went from "${r.was}" to "${r.now}" with one more Hiking layer on`);
    }, 400);
    await step(p, sport, "Plan a hike asks the route agreement first", async () => {
      await page.evaluate(() => { try { const k = "tf:riskOk", s = JSON.parse(localStorage.getItem(k) || "{}"); delete s.route; localStorage.setItem(k, JSON.stringify(s)); } catch {} window.tfHike.hub("plan"); });
      await page.waitForSelector("#tfRisk [data-rk=no]", { state: "visible", timeout: 5000 });
      await page.locator("#tfRisk [data-rk=no]").click();
      await page.waitForFunction(() => !document.body.classList.contains("hk-planning") && document.getElementById("hkPlan").hidden, null, { timeout: 3000 })
        .catch(() => { throw new Error("Cancel on the route agreement left Plan a hike open"); });
      await page.evaluate(() => window.tfHike.hub("plan"));
      await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 5000 });
      if (!(await page.evaluate(() => document.body.classList.contains("hk-planning")))) throw new Error("Plan a hike didn't open after I understand and accept");
    }, 600);
    await page.evaluate(() => { const x = document.querySelector("#hkPlan [data-close]"); if (x) x.click(); const d = document.querySelector("#hkPlanBar [data-pb=done]"); if (d) d.click(); });
    await wait(300);
    // Slope angle painted far too much red zoomed out (feature review 2026-12-01: around Whistler 37% of the ground
    // showed "over 45 degrees" at zoom 9, against 5% at zoom 12; Hunting's slope angle shares the numbers). One zoom 10
    // square south of Whistler, the same ground in the zoom 9 square over it, and its sixteen zoom 12 squares.
    await step(p, sport, "Slope angle: the same steep ground zoomed out", async () => {
      // The 18 height tiles are kept in scripts/fixtures/terrarium (copied 2026-12-01), so the check never waits on the
      // outside server and its numbers never move when the tiles change there (code review 2026-12-01).
      const fx = fileURLToPath(new URL("./fixtures/terrarium/", import.meta.url));
      await page.route("https://s3.amazonaws.com/elevation-tiles-prod/**", async (r) => {
        const m = r.request().url().match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/);
        try { r.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: await readFile(join(fx, m[1], m[2], m[3] + ".png")) }); }
        catch { r.fulfill({ status: 404, body: "" }); }
      });
      const r = await page.evaluate(async () => {
        const g = window.tfGround && window.tfGround["hike-slope"];
        if (!g) return null;
        const red = (img, x0 = 0, y0 = 0, n = 256) => { let c = 0; for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) { const i = (y * 256 + x) * 4; if (img.data[i + 3] && img.data[i + 1] < 100) c++; } return (100 * c) / (n * n); };
        const X = 162, Y = 346;   // zoom 10, Whistler to Garibaldi
        let far = 0;
        for (let dx = 0; dx < 4; dx++) for (let dy = 0; dy < 4; dy++) far += red(await g.paint(12, X * 4 + dx, Y * 4 + dy)) / 16;
        return { z12: far, z10: red(await g.paint(10, X, Y)), z9: red(await g.paint(9, X >> 1, Y >> 1), (X & 1) * 128, (Y & 1) * 128, 128) };
      }).finally(() => page.unroute("https://s3.amazonaws.com/elevation-tiles-prod/**").catch(() => {}));
      if (!r) throw new Error("Hiking's slope angle (tfGround) is missing");
      for (const z of ["z10", "z9"]) if (Math.abs(r[z] - r.z12) > Math.max(3, r.z12)) throw new Error(`"over 45°" covers ${r[z].toFixed(1)}% of the ground at ${z.replace("z", "zoom ")}, ${r.z12.toFixed(1)}% at zoom 12`);
    }, 200);
    // alex 2026-12-02 (Moaning Tree Wall): Plan approach stopped on the Sea to Sky Trail and never reached the crag, which
    // sits in the forest with no trail to it. The last stretch, from where the trails end to the point, is now worked out
    // over the ground (fish-route.js) and drawn dashed. The route server is answered here with a line that stops about
    // 200 m short of the last point (Brandywine), so only the off-trail part is under test; the ground comes from OpenFreeMap.
    await step(p, sport, "Plan a hike: off-trail last stretch to a point no trail reaches", async () => {
      const A = [50.04511, -123.11844], E = [50.04405, -123.11905], B = [50.0435, -123.1215];
      const enc = (pts) => { let out = "", la = 0, lo = 0; const one = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
        for (const [a, b] of pts) { const A1 = Math.round(a * 1e6), B1 = Math.round(b * 1e6); one(A1 - la); one(B1 - lo); la = A1; lo = B1; } return out; };
      await page.route("https://valhalla1.openstreetmap.de/**", (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify({ trip: { legs: [{ shape: enc([A, [50.0447, -123.1187], E]), elevation: [500, 498, 497, 495] }], summary: { length: 0.14 } } }) }));
      try {
        await page.evaluate(([a, b]) => { window.tfLeaflet.setView(a, 16); window.tfHike.hub("plan"); }, [A, B]);
        await wait(600);
        await page.evaluate(([a, b]) => { const m = window.tfLeaflet; m.fire("click", { latlng: L.latLng(a) }); m.fire("click", { latlng: L.latLng(b) }); }, [A, B]);
        // Before the off-trail note is agreed to, a button asks for the estimate (no sheet popping up by itself).
        await page.waitForSelector("#hkPlan [data-pl=off]", { state: "attached", timeout: 30_000 }).then(() => page.evaluate(() => document.querySelector("#hkPlan [data-pl=off]").click())).catch(() => {});
        await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 5000 }).catch(() => {});   // the off-trail risk note (risk.js), once
        await page.waitForFunction(() => /off trail|trails on the map end/i.test(document.getElementById("hkPlan").textContent) && !/estimating/i.test(document.getElementById("hkPlan").textContent), null, { timeout: 60_000 })
          .catch(() => { throw new Error("the planned route stopped where the trails end, with nothing to the last point"); });
        const r = await page.evaluate(() => {
          const lines = []; (window.tfToolLayers.hikePlan || []).forEach((g) => g.eachLayer((l) => { if (l.options && l.options.dashArray) lines.push(l.getLatLngs().length); }));
          return { text: document.getElementById("hkPlan").textContent, dashed: lines.length };
        });
        if (/The terrain didn't load/.test(r.text)) throw new Error("network error: OpenFreeMap's ground tiles didn't load");
        if (!/off trail/.test(r.text)) throw new Error(`no off-trail stretch: "${(r.text.match(/The trails on the map end[^.]*\.[^.]*/) || [""])[0]}"`);
        if (!r.dashed) throw new Error("the off-trail stretch isn't drawn dashed (native 3D draws dashes from the same lines)");
        if (!/estimate/.test(r.text) || !/not a known way/.test(r.text)) throw new Error("the off-trail stretch isn't called an estimate");
      } finally {
        await page.unroute("https://valhalla1.openstreetmap.de/**").catch(() => {});
        await page.evaluate(() => { const x = document.querySelector("#hkPlan [data-pl=clear]"); if (x) x.click(); const d = document.querySelector("#hkPlanBar [data-pb=done]"); if (d) d.click(); const c = document.querySelector("#hkPlan [data-close]"); if (c) c.click(); });
        await page.evaluate(() => window.tfSnapTo && window.tfSnapTo("peek"));
      }
    }, 600);
    // alex 2026-12-02 (Old Office Space Approach, near Cal-Cheak): the card said "Start at Lower Chek Parking" while the trail
    // on the map is 165 m in the forest, about 700 m from it, so the hike looked not fully laid out. The card now says how
    // far apart they are and estimates the way between them. Real OpenStreetMap data: skipped (not failed) if the trail
    // or the parking is ever mapped differently.
    await step(p, sport, "Hike card: a trail that starts away from its parking says so", async () => {
      const at = [49.9097, -123.169];
      // In braces: setView returns the map, which WebKit can't send back ("Execution context was destroyed").
      await page.evaluate((a) => { window.tfLeaflet.setView(a, 16); }, at);
      await page.waitForFunction(() => window.tfHike && !window.tfHike.busy(), null, { timeout: 30_000 }).catch(() => {});
      await wait(1500);
      // Opened as the Today card opens a hike (tfHike.open), by its OpenStreetMap way (way 1559191416).
      // Tried again for up to 15 s: on a busy test machine the hikes in view can still be loading after 1.5 s. A skip
      // closes whatever card is open, so the next screens aren't checked under it (CI 2026-12-08: a skip left a card's
      // "← Back Hikes" bar over the Hikes tab's search and failed the layout check).
      const name = await page.waitForFunction(() => { const H = window.tfHike; if (!H || !H.open || (H.busy && H.busy()) || !H.open("w1559191416")) return false; const h = document.querySelector("#hkHike:not([hidden]) h3"); return h ? h.textContent : false; }, null, { timeout: 15_000, polling: 1000 })
        .then((h) => h.jsonValue(), () => "");
      const skip = async (why) => {
        note(p, sport, why, true, "");
        await page.evaluate(() => { const c = document.querySelector("#hkHike:not([hidden]) [data-close]"); if (c) c.click(); const b = document.getElementById("navBack"); if (b && !b.hidden) b.click(); window.tfSnapTo && window.tfSnapTo("peek"); });
      };
      if (name !== "Old Office Space Approach") { await skip("Hike card start gap: Old Office Space Approach not on the map here (skipped)"); return; }
      const t = await page.evaluate(() => document.getElementById("hkHike").textContent);
      if (!/Start at Lower Chek Parking/.test(t)) { await skip("Hike card start gap: its start isn't Lower Chek Parking any more (skipped)"); return; }
      if (!/The trail on the map starts [\d.,]+ k?m from Lower Chek Parking/.test(t)) throw new Error("the card says \"Start at Lower Chek Parking\" with nothing about the trail on the map starting far from it");
      await page.evaluate(() => document.querySelector("#hkHike [data-hk=link]").click());
      await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 5000 }).catch(() => {});
      await page.waitForFunction(() => !/estimating the way/.test(document.getElementById("hkHike").textContent), null, { timeout: 60_000 });
      const r = await page.evaluate(() => { let n = 0; (window.tfToolLayers.hikeLink || []).forEach((g) => g.eachLayer(() => n++)); return { n, text: document.getElementById("hkHike").textContent }; });
      if (/The terrain didn't load/.test(r.text)) throw new Error("network error: OpenFreeMap's ground tiles didn't load");
      if (!/from Lower Chek Parking to the trail/.test(r.text) || !r.n) throw new Error("the way from the parking to the trail isn't shown");
      if (!/estimate/.test(r.text)) throw new Error("the way from the parking isn't called an estimate");
      await page.evaluate(() => { const c = document.querySelector("#hkHike [data-close]"); if (c) c.click(); });
      await page.evaluate(() => window.tfSnapTo && window.tfSnapTo("peek"));
    }, 600);
  }

  // Hunting review 2026-12-06: what the review found, each checked so it can't come back.
  if (sport === "hunt") {
    // Layers said "1" with three Hunting layers on: Hunting's own switches weren't counted.
    await step(p, sport, "Layers count follows Hunting's switches", async () => {
      const r = await page.evaluate(async () => {
        const box = document.querySelector(".lm-hunt input[type=checkbox]:not(:checked)"), n = () => document.getElementById("layersN").textContent;
        if (!box) return null;
        const was = n();
        box.click();
        await new Promise((ok) => setTimeout(ok, 400));
        const now = n();
        box.click();
        return { was, now };
      });
      if (!r) return;   // every Hunting layer on already
      if (+(r.now || 0) !== +(r.was || 0) + 1) throw new Error(`Layers count went from "${r.was}" to "${r.now}" with one more Hunting layer on`);
    }, 400);
    // Alberta's antlerless elk "special licence (draw)" season read as "In season today: Elk".
    await step(p, sport, "A species open only by draw says (draw)", async () => {
      const r = await page.evaluate(() => {
        const H = window.tfHunt && window.tfHunt.trip;
        if (!H || !H.openNames) return null;
        return H.openNames([["Elk", "General, special licence (draw)", "Antlerless", "Nov 1 - Dec 31", 0], ["Elk", "General", "Antlered", "Nov 1 - Nov 30", 0],
          ["Wolf", "", "", "Sept 1 - Mar 31", 0], ["Moose", "Permit by lottery (PHA)", "males, 1", "Aug 1 - Oct 31", 0]], new Date(2026, 11, 6, 12));
      });
      if (!r) throw new Error("tfHunt.trip.openNames is missing");
      if (r.join("|") !== "Elk (draw)|Wolf") throw new Error(`in season on Dec 6 reads as ${JSON.stringify(r)}, not ["Elk (draw)", "Wolf"]`);
    }, 200);
    // 317 of 976 Alberta draws had their other dates (and "2026", read as WMU 202) in the name: they showed in WMU 202.
    await step(p, sport, "Alberta draws: every date in the season, none read as a WMU", async () => {
      const { abDrawSplit } = await import("./hunting-parse.mjs");
      const a = abDrawSplit("WMU 104 Archery Only: Sep 01 2026-Nov 03 2026; Rifle: Nov 04 2026-Nov 07 2026; Nov 11 2026-Nov 14 2026;", "Nov 25 2026-Nov 28 2026");
      const b = abDrawSplit("WMU 104, 106, 112", "Sep 01 2026-Sep 26 2026 (Archery Only)");
      if (a.name !== "WMU 104" || a.season !== "Archery only: Sep 1 - Nov 3; Rifle: Nov 4 - Nov 7, Nov 11 - Nov 14, Nov 25 - Nov 28") throw new Error(`a hunt with three seasons reads as ${JSON.stringify(a)}`);
      // A hunt kept from before the fix (the job keeps the last list when AlbertaRELM can't be reached) is split again.
      const { abDrawRepair } = await import("./hunting-parse.mjs");
      const c = abDrawRepair({ n: "WMU 320 Rifle: Nov 01 2026-Nov 30 2026; Archery Only:", t: "Sep 1 - Oct 31", w: ["320", "202", "202"] });
      if (c.n !== "WMU 320" || c.t !== "Rifle: Nov 1 - Nov 30; Archery only: Sep 1 - Oct 31" || c.w.join() !== "320") throw new Error(`a kept hunt reads as ${JSON.stringify(c)}`);
      if (b.name !== "WMU 104, 106, 112" || b.season !== "Sep 1 - Sep 26 (Archery Only)") throw new Error(`a one-season hunt reads as ${JSON.stringify(b)}`);
    }, 100);
    // Manitoba's seasons were licence words with no dates ("Spring and fall General (rifle) seasons"), so no species ever
    // showed in season there (Hunting review upgrade, alex 2026-12-06). Now each GHA gets dated rows (scripts/hunting-mb.mjs):
    // a species only where Manitoba's GHA table lists it, birds read from the table's lines (residents only), and the card
    // shows them.
    await step(p, sport, "Manitoba seasons have dates", async () => {
      const { mbDated, MB_ROWS } = await import("./hunting-mb.mjs");
      const DATES = /^(?:[A-Z][a-z]{2,4} \d{1,2} - [A-Z][a-z]{2,4} \d{1,2})(?:, [A-Z][a-z]{2,4} \d{1,2} - [A-Z][a-z]{2,4} \d{1,2})*$/;
      const bad = MB_ROWS.filter((r) => !DATES.test(r[3]) || !r[4].length);
      if (bad.length) throw new Error(`hand rows with dates the app can't read: ${bad.map((r) => `${r[0]} "${r[3]}"`).join(", ")}`);
      const t = [["Black bear", "Spring and fall"], ["Elk", "Draw"], ["Gray wolf and coyote", "Fall"],
        ["Migratory game birds", "Portion in Game Bird Hunting Zone 1:\nResident, Canadian Resident, and Non-Canadian Resident:\nWhite Geese (Snow) - Apr. 15 - June 15, Aug. 15 - Oct. 31 - Bag Limit = 50 daily/no possession limit\n\nNon-Canadian Resident:\nDucks - Sep. 8 - Nov. 30 - Bag Limit = 8 daily/24 possession"]];
      const r = mbDated("13", t), line = (sp) => r.filter((x) => x[0] === sp).map((x) => x[3]).join(" / ");
      if (line("Black bear") !== "Apr 27 - June 21, Aug 15 - Sept 20") throw new Error(`GHA 13 black bear reads "${line("Black bear")}", not "Apr 27 - June 21, Aug 15 - Sept 20"`);
      if (line("Moose") || line("White-tailed deer")) throw new Error("a species not in the GHA's table got dates");
      if (line("White Geese (Snow)") !== "Apr 15 - June 15, Aug 15 - Oct 31") throw new Error(`a bird line reads "${line("White Geese (Snow)")}"`);
      if (line("Ducks")) throw new Error("a non-Canadian resident line was read as the residents' season");
      if (!line("Elk") || !line("Gray wolf") || !line("Coyote")) throw new Error("GHA 13 lost its elk, wolf or coyote dates");
      // The trip seasons: GHA 13 (Porcupine Mountain) with a stand-in seasons-mb.json in the new shape, on a page of its
      // own (hunting.js keeps each file it read, so the main page could hold the real one; nothing else sees the stand-in).
      const pg = await p.ctx.newPage();
      await pg.route("**/data/hunting/seasons-mb.json*", (rt) => rt.fulfill({ contentType: "application/json", body: JSON.stringify({ src: "Manitoba GHA Hunting Season Table",
        url: "https://www.gov.mb.ca/", datesSrc: "Manitoba Hunting Guide 2026", gha: { 13: t }, wmu: { 13: [["Gray wolf", "", "one wolf", "Jan 1 - Dec 31", 0], ["Black bear", "Spring and fall", "bear zone B", "Apr 27 - June 21, Aug 15 - Sept 20", 0]] } }) }));
      let z;
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfHunt && window.tfHunt.trip && window.tfHunt.trip.seasonsAt, null, { timeout: 20_000 });
        z = await pg.evaluate(() => window.tfHunt.trip.seasonsAt(52.5719, -101.3629));
      } finally { await pg.close().catch(() => {}); }
      const mb = (z || []).find((u) => u.p === "mb");
      if (!mb) throw new Error("no Manitoba GHA at Porcupine Mountain (zones-mb.json missing?)");
      if (!mb.rows || !mb.rows.some((x) => x[0] === "Gray wolf") || !/Manitoba Hunting Guide/.test(mb.src)) throw new Error(`GHA 13's trip seasons have no dated rows (${JSON.stringify(mb.rows).slice(0, 80)})`);
      // Fable's Hunting bug hunt (2026-12-10): GHA 5's general mule deer and white-tailed deer seasons read "(draw)" all
      // season, because the rows' Sept part needs a draw moose licence. That part is its own row now.
      const g5 = MB_ROWS.filter((x) => x[4].includes("5")).map((x) => x.slice(0, 4));
      const names = (d) => page.evaluate(([rows, d]) => window.tfHunt.trip.openNames(rows, new Date(d)), [g5, d]);
      const nov = await names("2026-11-12T12:00:00"), sep = await names("2026-09-25T12:00:00");
      if (!nov.includes("Mule deer") || !nov.includes("White-tailed deer")) throw new Error(`GHA 5 on Nov 12 reads ${JSON.stringify(nov)}: the general deer seasons should show with no "(draw)"`);
      if (!sep.includes("Mule deer (draw)")) throw new Error(`GHA 5 on Sept 25 reads ${JSON.stringify(sep)}: mule deer then needs a draw moose licence`);
      const { FEB_END } = await import("./hunting-mb.mjs");
      if (!MB_ROWS.some((x) => x[3].endsWith(FEB_END))) throw new Error("no Manitoba season ends on the last day of February");
    }, 100);
    // Fable's Hunting bug hunt (2026-12-10). B1: Ontario's Crown land layer failing read "Not Crown land on Ontario's
    // map" when only the private-parcel layer had answered. B2: BC's reserve or national park lookup failing read
    // "Crown land" (a reserve has no titled parcel either). Both servers stand in here; a lookup that failed says nothing.
    await step(p, sport, "A land lookup that failed never reads as Crown land", async () => {
      const pg = await p.ctx.newPage(), out = {};
      const empty = (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ features: [], type: "FeatureCollection" }) });
      const fail = (r) => r.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "Service Unavailable" });
      await pg.route(/lioservices\.lrc\.gov\.on\.ca/, (r) => (/\/34\/query/.test(r.request().url()) ? fail(r) : empty(r)));
      await pg.route(/openmaps\.gov\.bc\.ca/, (r) => (/CLAB_INDIAN_RESERVES/.test(decodeURIComponent(r.request().url())) ? fail(r) : empty(r)));
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfCrown && window.tfCrown.at, null, { timeout: 20_000 });
        out.on = await pg.evaluate(() => window.tfCrown.at(48.5, -81.3, "on"));
        out.bc = await pg.evaluate(() => window.tfCrown.at(50.68, -121.93, "bc"));
      } finally { await pg.close().catch(() => {}); }
      if (out.on) throw new Error(`Ontario with the Crown land layer down reads "${out.on.t}"`);
      if (out.bc) throw new Error(`BC with the reserve lookup down reads "${out.bc.t}"`);
    }, 100);
    // ---- Fable Hunting bug hunt, pass 2 (2026-12-14) ----
    // The weather stand-in for these steps: the place's own clock (Eastern east of 100° W, else Pacific), a 12 km/h wind.
    const huntWx = (url) => {
      const q = new URL(url).searchParams, lon = +q.get("longitude"), east = lon > -100, off = east ? -18000 : -25200;
      const t0 = new Date(Date.now() + off * 1000).toISOString().slice(0, 13) + ":00", hrs = Array.from({ length: 13 }, (_, i) => new Date(Date.parse(t0 + "Z") + i * 3600000).toISOString().slice(0, 16)), h = (v) => hrs.map(() => v);
      return JSON.stringify({ latitude: +q.get("latitude"), longitude: lon, utc_offset_seconds: off, timezone: east ? "America/Toronto" : "America/Vancouver", timezone_abbreviation: east ? "GMT-5" : "GMT-7",
        current: { time: t0, temperature_2m: 2, apparent_temperature: 0, precipitation: 0, weather_code: 3, wind_speed_10m: 12, wind_direction_10m: 200, wind_gusts_10m: 20, cloud_cover: 80 },
        hourly: { time: hrs, temperature_2m: h(2), precipitation_probability: h(10), wind_speed_10m: h(12), wind_direction_10m: h(200), wind_gusts_10m: h(20), weather_code: h(3) } });
    };
    const JSONH = { contentType: "application/json", headers: { "access-control-allow-origin": "*" } };
    const huntPage = async (wxOn = () => true) => {
      const pg = await p.ctx.newPage();
      await pg.route(/api\.open-meteo\.com/, (r) => (wxOn() ? r.fulfill({ ...JSONH, body: huntWx(r.request().url()) }) : r.abort()));
      return pg;
    };
    const huntOpen = async (pg) => {
      await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await pg.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      if (await pg.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
      await pg.keyboard.press("Escape").catch(() => {});
      await pg.evaluate(() => { const el = document.getElementById("sport"); el.value = "hunt"; el.dispatchEvent(new Event("change")); });
      await pg.waitForFunction(() => window.tfHunt && window.tfHunt.spot && window.tfLeaflet, null, { timeout: 15_000 });
    };
    const huntCard = (pg) => pg.waitForFunction(() => { const el = document.getElementById("hnSpot"); return el && !el.hidden && !/Looking up/.test(el.textContent); }, null, { timeout: 20_000 });
    // H1: under "No hunting here" (Pacific Rim National Park, Oka, ecological reserves) the TODAY line said "In season:
    // Wolf, Cougar…", the fold "8 in season today" in green, the land chip a green "Crown land", and the Hunting today card
    // listed the zone's seasons with no rule. H4: on a phone the tapped spot's card opened under the sheet left down (its
    // top at y=1093 of 932). M15: the lead named its source but not how old the outlines are. M14: Jasper read "Nunavut"
    // and Elk Island "Alberta WMU 0".
    await step(p, sport, "No hunting here: nothing on the card invites, and a map tap shows the card", async () => {
      const pg = await huntPage();
      // BC's land map answers "no titled parcel" (Crown land); the other land servers stay cut off.
      await pg.route(/openmaps\.gov\.bc\.ca/, (r) => r.fulfill({ ...JSONH, body: JSON.stringify({ type: "FeatureCollection", features: [] }) }));
      let r, j, e, t;
      try {
        await huntOpen(pg);
        await pg.evaluate(() => window.tfLeaflet.setView([49.03, -125.7], 12, { animate: false }));
        await wait(1200);
        const box = await pg.evaluate(() => { const b = window.tfLeaflet.getContainer().getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + Math.min(b.height / 2, 330) }; });
        if (p.desk) await pg.mouse.click(box.x, box.y); else await pg.touchscreen.tap(box.x, box.y);
        await huntCard(pg);
        await pg.waitForFunction(() => [...document.querySelectorAll("#hnSpot .hn-chips .hn-chip")].some((c) => /Crown land/.test(c.textContent)), null, { timeout: 15_000 }).catch(() => {});
        await wait(1200);
        r = await pg.evaluate(() => { const sp = document.getElementById("hnSpot"), chip = [...sp.querySelectorAll(".hn-chips .hn-chip")].find((c) => /Crown land/.test(c.textContent));
          return { stop: (sp.querySelector(".hn-stop") || {}).textContent || "", now: document.getElementById("hnNow").textContent, green: sp.querySelectorAll(".hn-open").length,
            fold: ((sp.querySelector(".hn-seasons summary") || {}).textContent || "").trim(), chip: chip ? chip.style.getPropertyValue("--c").trim() : "none", often: /often allowed|usually allowed/.test(sp.textContent),
            top: Math.round(sp.getBoundingClientRect().top), h: innerHeight }; });
        // The Hunting today card, read for the middle of the map (the same place)
        await pg.evaluate(() => window.tfLeaflet.setView([49.03, -125.7], 12, { animate: false }));
        await pg.evaluate(() => { if (window.tfToday) window.tfToday.you = () => null; return window.tfTodaySport && window.tfTodaySport.open("hunt"); });
        await pg.waitForFunction(() => { const n = document.querySelector(".tdy[data-sp=hunt] .tdy-near"); return n && !/Loading/.test(n.textContent); }, null, { timeout: 30_000 }).catch(() => {});
        t = await pg.evaluate(() => { const c = document.querySelector(".tdy[data-sp=hunt]"); return { from: ((c && c.querySelector(".tdy-from")) || {}).textContent || "", near: ((c && c.querySelector(".tdy-near")) || {}).textContent || "" }; });
        await pg.evaluate(() => window.tfHunt.spot(52.9, -118.0)); await wait(300); await huntCard(pg);
        j = await pg.evaluate(() => document.getElementById("hnSpot").textContent.replace(/\s+/g, " "));
        await pg.evaluate(() => window.tfHunt.spot(53.6, -112.86)); await wait(300); await huntCard(pg);
        e = await pg.evaluate(() => document.getElementById("hnSpot").textContent.replace(/\s+/g, " "));
      } finally { await pg.close().catch(() => {}); }
      if (!/No hunting here/.test(r.stop)) throw new Error(`a tap in Pacific Rim National Park doesn't lead with "No hunting here" (${r.stop.slice(0, 60) || "no lead"})`);
      if (!p.desk && !(r.top < r.h - 150)) throw new Error(`the tapped spot's card opened under the sheet: its top is at y=${r.top} on a ${r.h} px screen`);
      if (/In season/.test(r.now) || !/No hunting here/.test(r.now)) throw new Error(`the TODAY line in a national park reads "${r.now.slice(-70)}"`);
      if (r.green) throw new Error(`${r.green} green "in season" marks under "No hunting here"`);
      if (!/^Seasons in the unit around it/.test(r.fold)) throw new Error(`the seasons fold under "No hunting here" reads "${r.fold.slice(0, 70)}"`);
      if (r.chip !== "none" && r.chip !== "#868e96") throw new Error(`the Crown land chip under "No hunting here" is coloured ${r.chip}, not grey`);
      if (r.often) throw new Error('the card says hunting is "often allowed" under "No hunting here"');
      if (!/Outlines: file built \d{4}-\d\d-\d\d/.test(r.stop)) throw new Error("the closed-area lead doesn't say when its outlines file was built");
      if (/Where you are/.test(t.from)) throw new Error("the Hunting today card read where the test phone is, not the middle of the map (the check can't tell)");
      if (/In season today/.test(t.near) || !/No hunting here/.test(t.near)) throw new Error(`the Hunting today card in a national park reads "${t.near.slice(0, 80)}"`);
      if (/Nunavut/.test(j) || !/Alberta: no hunting zone here/.test(j)) throw new Error(`Jasper's card reads "${j.slice(0, 90)}"`);
      if (/WMU 0\b/.test(e)) throw new Error('Elk Island\'s card names "Alberta WMU 0"');
    }, 100);
    // M9 (Fable Hunting bug hunt pass 2; alex 2026-12-15 "Yes, lead with the rule"): in an Alberta provincial park or
    // recreation area the card showed a green "In season today" and "Plan a hunting trip here" above a rule saying
    // hunting isn't allowed in most of them. They lead with "Hunting closed or limited here" and its source.
    // Saskatchewan was the one province whose zones showed with no seasons at all (alex 2026-12-15: "add it"). Its seasons
    // are typed in from the Hunters' Guide (scripts/hunting-sk.mjs), per wildlife management zone, and the card shows them
    // with their source. The page reads a stand-in seasons-sk.json built from the script itself, so the step doesn't wait
    // on the monthly data build.
    await step(p, sport, "Saskatchewan seasons show on the card, with their source", async () => {
      const { SK_ROWS, SK_ZONES, Z, skSeasons } = await import("./hunting-sk.mjs");
      const DATES = /^(?:[A-Z][a-z]{2,4} \d{1,2} - [A-Z][a-z]{2,4} \d{1,2})(?:, [A-Z][a-z]{2,4} \d{1,2} - [A-Z][a-z]{2,4} \d{1,2})*$/;
      const bad = SK_ROWS.filter((r) => !(DATES.test(r[3]) || r[3] === "Closed") || !r[4].length);
      if (bad.length) throw new Error(`hand rows with dates the app can't read: ${bad.map((r) => `${r[0]} "${r[3]}"`).join(", ")}`);
      // The guide's own example: "WMZ 1-10 includes zones 1, 2E, 2W, 3, 4, 5, 6, 7E, 7W, 8, 9 and 10".
      if (Z("1-10").join() !== "1,2E,2W,3,4,5,6,7E,7W,8,9,10") throw new Error(`"WMZs 1-10" reads as ${Z("1-10").join()}`);
      const file = skSeasons(), of = (id) => (file.wmu[id] || []).map((i) => file.rows[i]), has = (id, sp) => of(id).some((r) => r[0] === sp);
      const none = SK_ZONES.filter((id) => !of(id).length);
      if (none.length) throw new Error(`zones with no seasons: ${none.join(", ")}`);
      if (has("3", "Moose") || has("7W", "Moose")) throw new Error("zones 3 and 7W got a moose season (the guide lists none)");
      if (has("14E", "Mule deer") || !has("15", "Mule deer")) throw new Error("mule deer: none in 14E, archery and draw in 15");
      if (of("PWMZ").filter((r) => /grouse|geese|Ducks|Game birds/.test(r[0])).map((r) => r[3]).join() !== "Closed") throw new Error("the Prince Albert zone is closed to game bird hunting");
      if (of("47").filter((r) => r[0] === "Elk" && !/draw/.test(r[1])).some((r) => !/north of Highway 3/.test(r[2]))) throw new Error("zone 47's elk season is only north of Highway 3");
      // The zones the map has are the zones the rows are typed for (a renumbered zone would lose its seasons).
      const map = await fetch(SITE + "data/hunting/zones-sk.json").then((r) => (r.ok ? r.json() : null), () => null);
      if (map && map.zones) { const lost = map.zones.map((z) => z.id).filter((id) => !SK_ZONES.includes(id)); if (lost.length) throw new Error(`zones on the map with no typed seasons: ${lost.join(", ")}`); }
      const pg = await huntPage();
      await pg.route("**/data/hunting/seasons-sk.json*", (rt) => rt.fulfill({ contentType: "application/json", body: JSON.stringify({ updated: "2026-12-15T12:00:00.000Z", ...file }) }));
      await pg.clock.setFixedTime(new Date("2026-11-25T18:00:00Z"));
      let r, t, park;
      try {
        await huntOpen(pg);
        t = await pg.evaluate(async () => (await window.tfHunt.trip.seasonsAt(50.95, -107.15)).concat(await window.tfHunt.trip.seasonsAt(52.13, -106.67)).filter((u) => u.p === "sk"));
        await pg.evaluate(() => window.tfHunt.spot(50.95, -107.15));   // farmland north of Lake Diefenbaker
        await huntCard(pg); await wait(1200);
        r = await pg.evaluate(() => { const sp = document.getElementById("hnSpot"), f = sp.querySelector(".hn-seasons");
          return { fold: f ? f.textContent.replace(/\s+/g, " ") : "", chip: ([...sp.querySelectorAll(".hn-chip")].find((c) => /season/i.test(c.textContent)) || {}).textContent || "" }; });
        // A provincial park: the guide gives seasons only in the parks it lists, so the zone's seasons must not read as the
        // park's (code review of this change: Duck Mountain showed a green "In season today").
        await pg.evaluate(() => window.tfHunt.spot(51.66, -101.68));
        await pg.waitForFunction(() => /Duck Mountain/.test(document.getElementById("hnSpot").textContent), null, { timeout: 20_000 });
        await huntCard(pg); await wait(1200);
        park = await pg.evaluate(() => { const sp = document.getElementById("hnSpot"), st = sp.querySelector(".hn-stop");
          return { stop: st ? st.textContent : "", green: sp.querySelectorAll(".hn-open").length, season: [...sp.querySelectorAll(".hn-chip")].some((c) => /In season/.test(c.textContent)) }; });
      } finally { await pg.close().catch(() => {}); }
      if (!t.length || !t[0].rows || !/Saskatchewan Hunters' Guide/.test(t[0].src)) throw new Error(`the trip planner has no Saskatchewan seasons (${JSON.stringify(t).slice(0, 100)})`);
      if (!t.some((u) => /Saskatoon WMZ/.test(u.label))) throw new Error(`Saskatoon's zone reads "${t.map((u) => u.label).join(" / ")}"`);
      if (!/^Seasons in WMZ \d+[EW]?: \d+ in season today/.test(r.fold)) throw new Error(`the card's seasons read "${r.fold.slice(0, 70)}"`);
      if (!/White-tailed deer.*In season · Rifle: one buck, Nov 20 - Nov 30/.test(r.fold)) throw new Error("on Nov 25 the rifle white-tailed deer season doesn't show as in season");
      if (!/Typed in from the Saskatchewan Hunters' Guide 2026-27, for Saskatchewan residents/.test(r.fold) || !/List: file built/.test(r.fold)) throw new Error("the seasons don't name their source and its date");
      if (!/In season today: .*White-tailed deer/.test(r.chip) || /Moose/.test(r.chip)) throw new Error(`the chip reads "${r.chip}"`);
      if (!/^Hunting closed or limited here/.test(park.stop) || !/Saskatchewan Hunters' Guide/.test(park.stop) || park.green || park.season) throw new Error(`Duck Mountain Provincial Park: the card doesn't lead with the park rule, or still shows "In season" (lead: "${park.stop.slice(0, 60)}")`);
    }, 100);
    await step(p, sport, "Alberta parks and recreation areas lead with the hunting rule", async () => {
      const pg = await huntPage();
      const out = [];
      try {
        await huntOpen(pg);
        for (const [name, lat, lon] of [["Peter Lougheed Provincial Park", 50.68095, -115.16165], ["Lakeland Provincial Recreation Area", 54.72595, -111.39855]]) {
          await pg.evaluate(([a, o]) => window.tfHunt.spot(a, o), [lat, lon]);
          await huntCard(pg); await wait(1200);
          out.push([name, await pg.evaluate(() => { const sp = document.getElementById("hnSpot"), st = sp.querySelector(".hn-stop");
            return { stop: st ? st.textContent : "", first: !!st && !st.previousElementSibling?.matches?.(".hn-chips, .hn-seasons"), green: sp.querySelectorAll(".hn-open").length, season: [...sp.querySelectorAll(".hn-chip")].some((c) => /In season/.test(c.textContent)),
              trip: !!sp.querySelector(".tp-addto"), now: document.getElementById("hnNow").textContent, ok: (sp.textContent.match(/[^.]*(often|usually|generally) allowed[^.]*/) || [""])[0].trim() }; })]);
        }
      } finally { await pg.close().catch(() => {}); }
      for (const [name, r] of out) {
        if (!/^Hunting closed or limited here/.test(r.stop)) throw new Error(`${name}: the card doesn't lead with the rule (lead: "${r.stop.slice(0, 60)}")`);
        if (!/Source: /.test(r.stop)) throw new Error(`${name}: the lead names no source`);
        if (r.season || r.green || /In season/.test(r.now)) throw new Error(`${name}: "In season" still shows with the rule lead`);
        if (r.trip) throw new Error(`${name}: "Plan a hunting trip here" still shows`);
        if (r.ok) throw new Error(`${name}: under the rule lead the card still says "${r.ok.slice(0, 90)}"`);
      }
    }, 100);
    // H2: after Pemberton, an Ontario spot whose weather failed kept Pemberton's wind and clock ("Local time at the spot
    // (GMT-7)", legal light three hours off). M7: with the card closed, looking around the map moved the phone alarms to
    // the place on screen. L4: at 69° N in December the note said the phone "rings these alarms" with none to ring.
    await step(p, sport, "Failed weather isn't the last spot's; alarms stay at the picked spot", async () => {
      let on = true;
      const pg = await huntPage(() => on);
      await pg.clock.setFixedTime(new Date("2026-12-14T20:00:00Z"));
      let a, b, m, n;
      try {
        await huntOpen(pg);
        await pg.evaluate(() => window.tfHunt.spot(50.32, -122.8));
        await pg.waitForFunction(() => /12 km\/h/.test((document.getElementById("hnWindBig") || {}).textContent || ""), null, { timeout: 15_000 }).catch(() => { throw new Error("the stand-in wind didn't show at Pemberton"); });
        a = await pg.evaluate(() => document.getElementById("hnSky").textContent);
        on = false;
        await pg.evaluate(() => window.tfHunt.spot(45.3, -77.5));
        await pg.waitForFunction(() => /Couldn't load the weather/.test(document.getElementById("hnWx").textContent), null, { timeout: 15_000 }).catch(() => {});
        b = await pg.evaluate(() => ({ wx: document.getElementById("hnWx").textContent.replace(/\s+/g, " ").slice(0, 120), sky: document.getElementById("hnSky").textContent }));
        on = true;
        await pg.evaluate(() => window.tfHunt.spot(50.32, -122.8)); await huntCard(pg);
        await pg.evaluate(() => { const c = document.querySelector("#hnAlarms [data-al=legalStart]"); if (!c.checked) c.click(); });
        await wait(300);
        await pg.evaluate(() => document.querySelector("#hnSpot .hn-x").click());
        await pg.evaluate(() => window.tfLeaflet.setView([53.92, -122.75], 11, { animate: false }));
        await wait(1500);
        m = await pg.evaluate(() => ({ at: window.tfHunt.trip.alarmPlace ? window.tfHunt.trip.alarmPlace() : null, spot: window.tfHunt.trip.spot(), note: window.tfHunt.trip.alarmNote ? window.tfHunt.trip.alarmNote() : "" }));
        await pg.evaluate(() => window.tfHunt.spot(69.2, -138.5)); await wait(500);
        n = await pg.evaluate(() => (window.tfHunt.trip.alarmNote ? window.tfHunt.trip.alarmNote() : document.getElementById("hnAlarmNote").textContent));
      } finally {
        // The alarm ticked here goes with this page: left on, the main page's next spot change saved its place and the
        // "Keep your alerts" sign-in card came up over the map buttons two steps later.
        await pg.evaluate(() => { localStorage.removeItem("tf:huntAlarms"); localStorage.removeItem("tf:huntAlarmIds"); }).catch(() => {});
        await pg.close().catch(() => {});
      }
      if (!/GMT-7/.test(a)) throw new Error("Pemberton's light didn't show on the spot's clock (the stand-in weather didn't load)");
      if (!/Couldn't load the weather/.test(b.wx)) throw new Error(`with the weather cut off, a new spot far away still shows "${b.wx}"`);
      if (/GMT-7/.test(b.sky) || !/this device's clock/.test(b.sky)) throw new Error("with its weather cut off, an Ontario spot still shows times on Pemberton's clock (GMT-7)");
      if (!m.spot || m.spot.how !== "centre") throw new Error("the spot didn't go back to the map's middle after the card was closed (the check can't tell)");
      if (!m.at || Math.abs(m.at.lat - 50.32) > 0.01) throw new Error(`looking around the map moved the alarms to ${m.at ? m.at.lat.toFixed(2) + ", " + m.at.lon.toFixed(2) : "nowhere"} (ticked at 50.32, -122.80)`);
      if (!/Next alarm: Legal light starts at .+ · 50\.32/.test(m.note)) throw new Error(`the alarm note doesn't name the next alarm and its place: "${m.note.slice(-80)}"`);
      if (!/no alarm is set/.test(n)) throw new Error(`at 69° N in December the alarm note reads "${n.slice(0, 90)}"`);
    }, 100);
    // C3: Alberta elk rows "(Monday to Saturday only)" read in season on a Sunday, and WMUs 116, 118 and 119 showed WMU 624's
    // own weekday limit. H6: Ontario WMU 15B showed deer only (moose and grouse are filed under "15").
    await step(p, sport, "Season rows: weekday limits, Ontario's plain-number units, no placeholder zones", async () => {
      const r = await page.evaluate(async () => {
        const T = window.tfHunt.trip, f = T.openNow, sun = new Date(2026, 9, 11, 12), mon = new Date(2026, 9, 12, 12);
        const zs = (await (await fetch("data/hunting/zones.json")).json()).zones, c = (id) => (zs.find((u) => u.p === "ab" && String(u.id) === id) || {}).c;
        const rows = async (at, label) => (at ? ((await T.seasonsAt(at[0], at[1])).find((z) => z.label === label) || {}).rows || [] : null);
        const on = await T.seasonsAt(49.4187, -89.7141), ab116 = await rows(c("116"), "WMU 116"), ab624 = await rows(c("624"), "WMU 624"), ab408 = await rows(c("408"), "WMU 408");
        const lab = await T.seasonsAt(53.5, -60.5);
        return { days: [f("Sept 1 - Oct 31 (Monday to Saturday only)", sun), f("Sept 1 - Oct 31 (Monday to Saturday only)", mon), f("Sept 1 - Oct 31", sun), f("Nov 4 - Nov 7 (Wed – Sat only)", new Date(2026, 10, 5, 12))].join(),
          on: on.map((z) => `${z.label}: ${[...new Set((z.rows || []).map((x) => x[0]))].join(", ")}`).join(" / "),
          ab116: ab116 && ab116.some((x) => /WMU 624/.test(x[3])), ab624: ab624 && ab624.filter((x) => /only\)/.test(x[3])).map((x) => x[3]).join(" | "),
          ab408: ab408 && ab408.filter((x) => /Highway/.test(x[3])).map((x) => x[4]).join(), lab: lab.map((z) => z.label).join(" / ") };
      });
      if (r.days !== "false,true,true,true") throw new Error(`weekday-only season rows read ${r.days}, expected false,true,true,true (a Sunday, a Monday, no note, a Thursday)`);
      if (!/15B/.test(r.on) || !/Moose/.test(r.on)) throw new Error(`Ontario WMU 15B's seasons read "${r.on.slice(0, 100)}" (moose is filed under 15)`);
      if (r.ab116) throw new Error("Alberta WMU 116 still shows WMU 624's own weekday limit");
      if (r.ab624 != null && !/\(Monday to Friday only\)/.test(r.ab624)) throw new Error(`Alberta WMU 624's elk row lost its weekday limit: "${r.ab624}"`);
      if (r.ab408 != null && /0/.test(r.ab408)) throw new Error("Alberta WMU 408's \"(west of Highway 40)\" row has no part-only mark");
      if (/7777|9998|\b0\b/.test(r.lab)) throw new Error(`a placeholder zone shows as a hunting zone: "${r.lab}"`);
    }, 100);
    // M3: off the Crown land map read "Private land: ask" with "Ask the owner" (a reserve, a nature reserve and a national
    // wildlife area in Quebec, New Brunswick and Nova Scotia). M4: a lease layer that didn't answer read as plain "Crown
    // land" (BC, Ontario, Saskatchewan), and Saskatchewan's forest layer down read "most land is private".
    await step(p, sport, "Land lookups: off the Crown map isn't private, a failed lease lookup isn't plain Crown", async () => {
      const pg = await p.ctx.newPage(), out = {};
      const none = (r) => r.fulfill({ ...JSONH, body: JSON.stringify({ features: [], type: "FeatureCollection" }) });
      const some = (r) => r.fulfill({ ...JSONH, body: JSON.stringify({ features: [{ attributes: { OBJECTID: 1 }, properties: {} }] }) });
      const fail = (r) => r.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "Service Unavailable" });
      await pg.route(/servicescarto\.mern\.gouv\.qc\.ca|gnb\.ca|novascotia\.ca|geonb|nsgi/i, none);
      await pg.route(/openmaps\.gov\.bc\.ca/, (r) => (/TA_CROWN_TENURES|TANTALIS/i.test(decodeURIComponent(r.request().url())) ? fail(r) : none(r)));
      await pg.route(/lioservices\.lrc\.gov\.on\.ca/, (r) => (/\/34\/query/.test(r.request().url()) ? some(r) : /\/33\/query/.test(r.request().url()) ? fail(r) : none(r)));
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfCrown && window.tfCrown.at, null, { timeout: 20_000 });
        for (const [k, lat, lon] of [["qc", 45.4, -73.68], ["nb", 46.5, -66.5], ["ns", 45.0, -63.5], ["bc", 50.68, -121.93], ["on", 48.5, -81.3]]) out[k] = await pg.evaluate(([a, o, pv]) => window.tfCrown.at(a, o, pv), [lat, lon, k]);
      } finally { await pg.close().catch(() => {}); }
      for (const k of ["qc", "nb", "ns"]) { if (!out[k]) throw new Error(`${k}: the stand-in land server didn't answer (the check can't tell)`); if (out[k].k === "private" || /Ask the owner/.test(out[k].d)) throw new Error(`${k}: off the Crown land map reads as "${out[k].k}" land ("${out[k].t}")`); }
      for (const k of ["bc", "on"]) if (!out[k] || out[k].k === "crown") throw new Error(`${k}: with the lease records down the land reads "${out[k] ? out[k].t : "no answer"}"`);
    }, 100);
    // C6: an Alberta spot's card had no land chip (Crown or private) unless a grazing lease was there, and "no grazing
    // lease here" had a green edge. Alberta's servers stand in: Green Area, no lease.
    await step(p, sport, "Alberta spot card shows its Green or White Area land chip", async () => {
      const pg = await p.ctx.newPage();
      await pg.route(/geospatial\.alberta\.ca/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" },
        body: JSON.stringify(/land_green_white_area/.test(r.request().url()) ? { features: [{ attributes: { GWA_CODE: "GLC_G" } }] } : { features: [], results: [] }) }));
      let chip = "";
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForSelector("#sportMapBtn", { timeout: 30_000 });
        if (await pg.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
        await pg.keyboard.press("Escape").catch(() => {});
        await pg.evaluate(() => { const el = document.getElementById("sport"); el.value = "hunt"; el.dispatchEvent(new Event("change")); });
        await pg.waitForFunction(() => window.tfHunt && window.tfHunt.spot, null, { timeout: 15_000 });
        await pg.evaluate(() => window.tfHunt.spot(53.5, -116.5));   // WMU 344 area, Green Area
        await pg.waitForFunction(() => /Crown land/.test([...document.querySelectorAll(".hn-chips .hn-chip")].map((c) => c.textContent).join(" ")), null, { timeout: 15_000 }).catch(() => {});
        chip = await pg.evaluate(() => [...document.querySelectorAll(".hn-chips .hn-chip")].map((c) => c.textContent).join(" | "));
      } finally { await pg.close().catch(() => {}); }
      if (!/Crown land/.test(chip)) throw new Error(`a Green Area spot in Alberta shows no land chip (${chip || "no chips"})`);
    }, 100);
    // C1: in French, much of the Hunt panel stayed English (TODAY line species, moon, feeding times, thermals, season
    // rows, BC zone line, forest types). Each of these must come back in French.
    await step(p, sport, "Hunting texts read in French", async () => {
      const pg = await p.ctx.newPage();
      await pg.addInitScript(() => localStorage.setItem("tf:lang", "fr"));
      let r = [];
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfLang && window.tfLang.lang === "fr" && window.tfLang.t("Today") !== "Today", null, { timeout: 20_000 });
        r = await pg.evaluate(() => ["Today:", "In season:", "Raccoon, skunk", "Bucks, Sept 10 - Nov 30", "0 h 10 to 2 h 10, 12 h 40 to 14 h 40", "· rises 10 h 01, sets 17 h 15",
          "\u{1F312} Waxing crescent, 40%", "Light and variable", "dark moon: more moving by day", "15 min before", "Moose (tag)", "Wood bison (permit)", "Bows only",
          "Region 2 Lower Mainland, game management zone 2b. Bag limits and closures:", "Region 2 synopsis (PDF)", "Aspen, birch and mixed", "Next season's dates aren't out yet"]
          .map((t) => [t, window.tfLang.t(t)]).filter(([a, b]) => a === b || /\b(to|rises|before|only|Today|season)\b/.test(b)));
      } finally { await pg.close().catch(() => {}); }
      if (r.length) throw new Error(`${r.length} Hunting texts stay English in French, e.g. "${r[0][1]}"`);
    }, 100);
    // B3 (alex chose 2026-12-10 "Yes, add (permit) or (tag)"): a season that needs a permit or a tag read as plain "In
    // season". B4: the thermals line showed under a 32 km/h wind line, with an arrow emoji.
    await step(p, sport, "Permit and tag seasons say so; no thermals line in strong wind", async () => {
      const names = await page.evaluate(() => window.tfHunt.trip.openNames([["Wood bison", "Permit needed", "", "Aug 1 - Mar 31", 0], ["Moose", "Bows only (season when \"bow tags\" are valid)", "", "Sept 1 - Mar 31", 0],
        ["Elk", "Draw", "", "Sept 1 - Mar 31", 0], ["Black bear", "", "", "Sept 1 - Mar 31", 0], ["Mule deer", "Archery", "an elk archery tag is also needed until Sept 20", "Sept 1 - Mar 31", 0]], new Date("2026-12-10T12:00:00")));
      // B5: a file's dated seasons all over (Quebec writes years) means next season's dates aren't out yet.
      const past = await page.evaluate(() => { const f = window.tfHunt.trip.datesPast; return [f("Oct 10, 2026 - Jan 24, 2027", new Date("2027-10-15T12:00")), f("Oct 10, 2026 - Jan 24, 2027", new Date("2026-12-10T12:00")),
        f("Sept 1, 2026 - Dec 1, 2026", new Date("2026-12-20T12:00")), f("Sept 1 - Mar 31", new Date("2027-10-15T12:00"))]; });
      // (a season that just closed for the year is only closed: Dec 20 after a Dec 1 close is not "next season")
      if (past.join() !== "true,false,false,false") throw new Error(`season dates over or not read ${JSON.stringify(past)}, expected [true,false,false,false]`);
      for (const want of ["Wood bison (permit)", "Moose (tag)", "Elk (draw)", "Black bear", "Mule deer"]) if (!names.includes(want)) throw new Error(`season names read ${JSON.stringify(names)}, missing "${want}"`);
      const pg = await p.ctx.newPage();
      const hours = Array.from({ length: 13 }, (_, i) => `2026-12-10T${String(8 + i).padStart(2, "0")}:00`), h = (v) => hours.map(() => v);
      await pg.route(/api\.open-meteo\.com/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({
        latitude: 50.12, longitude: -122.95, timezone: "America/Vancouver", timezone_abbreviation: "PST", utc_offset_seconds: -28800,
        current: { time: hours[0], temperature_2m: 2, apparent_temperature: -3, precipitation: 0, weather_code: 3, wind_speed_10m: 32, wind_direction_10m: 225, wind_gusts_10m: 40, cloud_cover: 80 },
        hourly: { time: hours, temperature_2m: h(2), precipitation_probability: h(10), wind_speed_10m: h(32), wind_direction_10m: h(225), wind_gusts_10m: h(40), weather_code: h(3) } }) }));
      let r;
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForSelector("#sportMapBtn", { timeout: 30_000 });
        if (await pg.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
        await pg.keyboard.press("Escape").catch(() => {});
        await pg.evaluate(() => { const el = document.getElementById("sport"); el.value = "hunt"; el.dispatchEvent(new Event("change")); });
        await pg.waitForFunction(() => window.tfHunt && window.tfHunt.spot, null, { timeout: 15_000 });
        await pg.evaluate(() => window.tfHunt.spot(50.12, -122.95));
        await pg.waitForFunction(() => /32 km\/h/.test((document.getElementById("hnWindBig") || {}).textContent || ""), null, { timeout: 15_000 })
          .catch(() => { throw new Error("the stand-in 32 km/h wind didn't show"); });
        r = await pg.evaluate(() => (document.getElementById("hnTherm") || {}).textContent || "");
      } finally { await pg.close().catch(() => {}); }
      if (r) throw new Error(`with a 32 km/h wind the card still says "${r}"`);
    }, 100);
    // "Light and moon" wrote "5:40 PM" under a Today line saying "5:41 p.m.", and "PM" in French too.
    // Legal light showed three times in the Hunt panel: the TODAY line, the Hunting today card and Light and moon. alex
    // chose (2026-12-07, before/after screenshots) to drop it from the Hunting today card.
    await step(p, sport, "Legal light not repeated in the Hunting today card", async () => {
      await page.waitForFunction(() => [...document.querySelectorAll(".tdy")].some((c) => /Hunting today/.test(c.textContent) && /Wind/.test(c.textContent)), null, { timeout: 15_000 })
        .catch(() => { throw new Error("the Hunting today card didn't show its wind line"); });
      const r = await page.evaluate(() => ({ card: [...document.querySelectorAll(".tdy")].filter((c) => /Hunting today/.test(c.textContent)).map((c) => c.textContent).join(" "),
        sky: ((document.getElementById("hnSky") || {}).textContent || "") }));
      if (/Legal light/.test(r.card)) throw new Error("the Hunting today card still shows legal light (the TODAY line and Light and moon have it)");
      if (!/Legal light/.test(r.sky)) throw new Error("Light and moon lost its legal light row");
    }, 100);
    await step(p, sport, "Hunting times are written the app's one way", async () => {
      await page.waitForFunction(() => /Sunrise/.test((document.getElementById("hnSky") || {}).textContent || ""), null, { timeout: 8000 })
        .catch(() => { throw new Error("Light and moon didn't show"); });
      const r = await page.evaluate(() => { const t = (document.getElementById("huntPane") || {}).textContent || ""; const m = t.match(/\d[\s\u202f](AM|PM)\b/); return m ? t.slice(Math.max(0, m.index - 40), m.index + 10) : ""; });
      if (r) throw new Error(`a time in "AM/PM" (the rest of the app says "a.m./p.m."): …${r}`);
    }, 200);
    // The pin banner said "Tap the map where the [camera emoji] trail camera goes": an emoji in the middle of a line.
    await step(p, sport, "Drop a pin: no emoji in the banner", async () => {
      const r = await page.evaluate(async () => {
        const b = [...document.querySelectorAll("#hnPins button")].find((x) => /Trail cam/.test(x.textContent));
        if (!b) return null;
        b.click();
        await new Promise((ok) => setTimeout(ok, 500));
        const ban = [...document.querySelectorAll(".sp-banner")].find((x) => x.getClientRects().length && /Tap the map/.test(x.textContent)), t = ban ? ban.textContent : "";
        const x = ban && ban.querySelector('[data-a="x"]'); if (x) x.click();
        return t;
      });
      if (r === null) throw new Error("the Trail cam pin button is missing");
      if (!r) throw new Error("Trail cam showed no tap-the-map banner");
      if (/\p{Extended_Pictographic}/u.test(r)) throw new Error(`the pin banner shows an emoji: "${r}"`);
    }, 300);

    // ---- Fable Hunting bug hunt pass 2, 2026-12-14: saved pins, My hunts and the compass (ski-points.js, hunts.js,
    // compass.js). A phone of its own, so its pins and hunts stay out of the other steps. ----
    {
      const q = await phone(p.desk ? DESK : PHONE), pg = q.page;
      const boot = async () => {
        await pg.waitForSelector("#sportMapBtn", { timeout: 30_000 });
        if (await pg.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 4000 }).then(() => true, () => false)) await wait(400);
        await pg.keyboard.press("Escape").catch(() => {});
        await pg.evaluate(() => { const el = document.getElementById("sport"); if (el.value !== "hunt") { el.value = "hunt"; el.dispatchEvent(new Event("change")); } });
        await pg.waitForFunction(() => document.body.classList.contains("sport-hunt") && window.tfPoints && window.tfPoints.openLog && window.tfHunts, null, { timeout: 20_000 });
        await wait(800);
      };
      const cut = (a, b) => a && b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      let up = "";
      try {
        await pg.route(/open-meteo\.com/, (r) => r.abort());   // the hunts' weather lookup fails (M16)
        await pg.addInitScript(() => { try { if (!localStorage.getItem("tf:p2seed")) { localStorage.setItem("tf:p2seed", "1"); localStorage.setItem("tf:welcomed", "true");
          localStorage.setItem("tf:huntCond", JSON.stringify({ w1: { temp: 2, kmh: 12, wind: "SE", trend: "Rising" }, w2: { temp: 2, kmh: 12, wind: "SE", trend: "Rising" }, w3: { temp: 2, kmh: 3, wind: "N", trend: "Steady" } })); } } catch {} });
        await pg.goto(SITE + "index.html#13/50.32/-122.80", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await boot();
        // Four hunting pins (none on top of another), a Fishing one, and two hunts: one 20 minutes old with no distance,
        // one from three days ago.
        await pg.evaluate(async () => {
          const n = Date.now();
          const put = (name, store, rows, up) => new Promise((res, rej) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => up(r.result); r.onerror = () => rej(r.error);
            r.onsuccess = () => { const tx = r.result.transaction(store, "readwrite"); rows.forEach((x) => tx.objectStore(store).put(x)); tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); }; });
          const pin = (id, lat, lon, kind, name, more = {}) => ({ id, created: n - 5e6, lat, lon, sport: "hunt", kind, name, note: "", photo: null, thumb: null, ...more });
          await put("trail-finder-points", "points", [pin("p2cam", 50.322, -122.803, "cam", "Trail camera"), pin("p2buck", 50.335, -122.785, "sighting", "Big buck", { tags: ["sighting", "rub"] }),
            pin("p2truck", 50.305, -122.815, "truck", "Truck"), pin("p2stand", 50.312, -122.775, "stand", "North stand"), { ...pin("p2fish", 50.318, -122.8, "spot", "Tailout"), sport: "fish" }],
            (db) => db.createObjectStore("points", { keyPath: "id" }));
          const walk = [[50.32, -122.8, 300, 0], [50.325, -122.795, 340, 0], [50.33, -122.79, 400, 0]];
          await put("trail-finder-rides", "rides", [{ id: "h2new", sport: "hunt", title: "", start: n - 20 * 6e4, end: n - 16 * 6e4, points: walk, stats: {} },
            { id: "h2old", sport: "hunt", title: "", start: n - 3 * 864e5, end: n - 3 * 864e5 + 72e5, points: walk, stats: { dist: 2700, climb: 120 } }],
            (db) => { db.createObjectStore("rides", { keyPath: "id" }); db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId"); db.createObjectStore("current", { keyPath: "id" }); });
        });
        await pg.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
        await boot();
      } catch (e) { up = String(e.message || e).split("\n")[0].slice(0, 140); }
      const need = () => { if (up) throw new Error(`the test phone didn't open: ${up}`); };

      // M2: on a new phone (the pins switch never used) four saved pins were in the list and none on the map, with no
      // switch on a phone to show them. M12: with the Trail camera filter on, a Sighting saved then left the list and map
      // unchanged, as if the save had failed. L1: the tag hint showed a raw camera emoji. L8: the form's buttons were
      // Skiing's teal in Hunting.
      await step(p, sport, "Saved pins show on a new phone, and a new pin shows under a tag filter", async () => {
        need();
        const r = await pg.evaluate(async () => {
          const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), pins = () => document.querySelectorAll(".leaflet-marker-pane .sp-pin").length;
          const o = { key: localStorage.getItem("tf:skiPoints"), pins: pins() };
          const f = document.querySelector('#spFilt button[data-f="cam"]'); if (!f) return { ...o, noFilter: true };
          f.click(); await nap(300);
          o.filtered = document.querySelectorAll("#spList button").length;
          window.tfPoints.addAt(50.328, -122.812, { kind: "sighting" }); await nap(400);
          document.querySelector('#spfTags [data-k="rub"]').click(); await nap(100);
          o.hint = document.getElementById("spfTagHint").textContent;
          o.go = getComputedStyle(document.getElementById("spfSave")).backgroundColor;
          document.getElementById("spfName").value = "Doe at dusk"; document.getElementById("spfSave").click(); await nap(1200);
          o.list = [...document.querySelectorAll("#spList .nm")].map((x) => x.textContent); o.after = pins();
          return o;
        });
        if (r.key != null) throw new Error(`the test phone is not new: the pins switch says "${r.key}"`);
        if (r.pins < 4) throw new Error(`a new phone with 4 saved hunting pins shows ${r.pins} on the map`);
        if (r.noFilter) throw new Error("no Trail camera filter chip over the pin list");
        if (r.filtered !== 1) throw new Error(`the Trail camera filter lists ${r.filtered} pins, expected 1`);
        if (/\p{Extended_Pictographic}/u.test(r.hint)) throw new Error(`the tag hint shows an emoji: "${r.hint}"`);
        if (!/163, 79, 0/.test(r.go)) throw new Error(`Save point is ${r.go} in Hunting (Hunting's own colour is rgb(163, 79, 0))`);
        if (!r.list.includes("Doe at dusk")) throw new Error(`a Sighting saved with the Trail camera filter on isn't in the list (${r.list.join(", ")})`);
        if (r.after < 5) throw new Error(`a Sighting saved with the Trail camera filter on isn't on the map (${r.after} pins)`);
      }, 100);

      // L2: Guide me here and "Tap the map to place it" sat on top of each other. M1: the compass card covered the Sport,
      // Layers and 3D buttons on an iPhone. M11: the guide's bar and line stayed on in MTB. L8: a pin named like its kind
      // said it twice, and a camera check took a date in 2031.
      await step(p, sport, "Bars over the map don't cover each other or the map buttons; the guide ends with the sport", async () => {
        need();
        const r = await pg.evaluate(async () => {
          const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), box = (el) => { const b = el.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
          const seen = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length);
          const o = {};
          [...document.querySelectorAll("#spList button")].find((b) => /Trail camera/.test(b.textContent)).click(); await nap(900);
          const v = [...document.querySelectorAll("dialog.sp-dlg[open]")].pop();
          o.twice = (v.textContent.match(/Trail camera/g) || []).length;
          v.querySelector('[data-a="check"]').click(); await nap(400);
          document.getElementById("spcDate").value = "2031-01-01"; document.getElementById("spcSave").click(); await nap(600);
          o.future = !document.getElementById("spcDate").closest("dialog").open;
          document.getElementById("spcCancel").click(); await nap(200);
          [...document.querySelectorAll("#spList button")].find((b) => /Truck/.test(b.textContent)).click(); await nap(900);
          [...document.querySelectorAll("dialog.sp-dlg[open]")].pop().querySelector('[data-a="guide"]').click(); await nap(500);
          window.tfPoints.addKind("cam"); await nap(600);
          o.bars = seen(".sp-banner").map(box);
          const x = document.querySelector('.sp-banner:not(.sp-guide) [data-a="x"]'); if (x) x.click();
          const cb = document.getElementById("compassBtn"); if (cb) cb.click(); await nap(1200);
          o.card = seen(".cp-card").map(box)[0] || null; o.guide = seen(".sp-guide").map(box)[0] || null;
          o.btns = seen("#sportMapBtn, #layersBtn, #btn3d").map(box);
          const ex = document.querySelector('.cp-card [data-c="exit"]'); if (ex && o.card) ex.click(); await nap(300);
          const el = document.getElementById("sport"); el.value = "mtb"; el.dispatchEvent(new Event("change")); await nap(1200);
          o.inMtb = document.querySelectorAll(".sp-guide").length;
          el.value = "hunt"; el.dispatchEvent(new Event("change")); await nap(1500);
          return o;
        });
        if (r.twice !== 1) throw new Error(`a pin named "Trail camera" says Trail camera ${r.twice} times on its card`);
        if (r.future) throw new Error("a camera check dated 2031 was saved");
        if (r.bars.length < 2) throw new Error(`expected the guide bar and the tap-the-map bar, saw ${r.bars.length}`);
        if (cut(r.bars[0], r.bars[1])) throw new Error("Guide me here and the tap-the-map bar sit on top of each other");
        if (!r.card) throw new Error("the compass card didn't open");
        if (r.btns.some((b) => cut(r.card, b))) throw new Error(`the compass card (top ${Math.round(r.card.top)}) covers a map button (top ${Math.round(r.btns[0].top)})`);
        if (cut(r.card, r.guide)) throw new Error("the compass card and the guide bar sit on top of each other");
        if (r.inMtb) throw new Error("Guide me here (a Hunting pin) is still on after switching to MTB");
      }, 100);

      // H5: a pin deleted with no signal came back at the next sync (the account's delete failed quietly and the sync
      // downloads every pin the device doesn't have). A stand-in account whose delete fails once.
      await step(p, sport, "A pin deleted with no signal stays deleted", async () => {
        need();
        const TOKEN_KEY = `sb-${new URL(/SUPABASE_URL\s*=\s*"([^"]+)"/.exec(await readFile(join(root, "account.js"), "utf8"))[1]).hostname.split(".")[0]}-auth-token`;
        const r = await pg.evaluate(async (TOKEN) => {
          const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), A = window.tfAccount, P = window.tfPoints;
          if (!A || !P.sync) return { skip: !A ? "no account script" : "" , noSync: !P.sync };
          const rows = new Map(), S = { failDelete: 1, deletes: 0 };
          const ok = (data) => Promise.resolve({ data, error: null });
          const table = () => { const q = { op: "select", f: {} };
            const run = () => { const id = q.f.id;
              if (q.op === "delete") { S.deletes++; if (S.failDelete-- > 0) return Promise.resolve({ data: null, error: new Error("offline") }); rows.delete(id); return ok(null); }
              if (q.op === "upsert") { rows.set(q.row.id, q.row); return ok(null); }
              if (id) return ok(rows.has(id) ? { data: rows.get(id).data } : null);
              return ok([...rows.values()].map((x) => ({ id: x.id, updated_at: x.updated_at }))); };
            const b = { select: () => b, eq: (k, v) => { q.f[k] = v; return b; }, delete: () => { q.op = "delete"; return b; }, upsert: (row) => { q.op = "upsert"; q.row = row; return run(); },
              maybeSingle: run, single: run, then: (a, c) => run().then(a, c) };
            return b; };
          const was = { user: A.user, client: A.client };
          A.user = { id: "p2user" };
          A.client = { from: table, storage: { from: () => ({ upload: () => ok(null), remove: () => ok(null), list: () => ok([]), download: () => ok(new Blob(["x"])) }) } };
          const has = () => [...document.querySelectorAll("#spList .nm")].some((x) => x.textContent === "North stand");
          try {
            await P.sync(); await nap(300);   // the pins go to the account
            const o = { up: rows.has("p2stand") };
            [...document.querySelectorAll("#spList button")].find((b) => /North stand/.test(b.textContent)).click(); await nap(900);
            const del = [...document.querySelectorAll("dialog.sp-dlg[open]")].pop().querySelector('[data-a="del"]');
            del.click(); await nap(100); del.click(); await nap(900);
            o.gone1 = !has(); o.stillThere = rows.has("p2stand");
            await P.sync(); await nap(600);
            o.gone2 = !has(); o.account = rows.has("p2stand"); o.list = localStorage.getItem("tf:pointsGone");
            // Code review of PR 1344: opened with no signal, a saved sign-in can't be refreshed (no user yet): the
            // account's pins must stay on the phone, not be cleared as after a sign-out.
            const n0 = document.querySelectorAll("#spList .nm").length;
            if (!A.savedSession) { localStorage.setItem(TOKEN, "{}"); o.tok = 1; }
            A.user = null; await P.sync(); await nap(500);
            o.n0 = n0; o.n1 = document.querySelectorAll("#spList .nm").length; o.saved = !!A.savedSession;
            if (o.tok) localStorage.removeItem(TOKEN);
            return o;
          } finally { A.user = was.user; A.client = was.client; }
        }, TOKEN_KEY);
        if (r.skip) return;
        if (r.noSync) throw new Error("ski-points.js has no sync to call");
        if (!r.up) throw new Error("the stand-in account didn't get the pins");
        if (!r.gone1) throw new Error("the pin is still listed after Delete");
        if (!r.stillThere) throw new Error("the stand-in account's delete didn't fail (the test needs it to)");
        if (!r.gone2) throw new Error("a pin deleted while the account couldn't be reached came back at the next sync");
        if (r.account) throw new Error("the next sync didn't delete the pin from the account");
        if (r.list) throw new Error(`the deleted pin is still on the to-delete list after the account took it (${r.list})`);
        if (r.saved && r.n0 && r.n1 < r.n0) throw new Error(`opened with no signal (saved sign-in, no user yet), ${r.n0 - r.n1} of ${r.n0} account pins left the phone`);
      }, 100);

      // M16: a hunt whose weather lookup failed said "Weather loading…" for good. L8: "4 min ·" with nothing after the
      // dot on a hunt with no distance, and "Best so far: wind from se".
      await step(p, sport, "My hunts: weather that didn't load says so, and lines read right", async () => {
        need();
        const r = await pg.evaluate(async () => {
          const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
          await window.tfPoints.openLog("hunts"); await nap(2500);
          const d = document.querySelector("dialog.sp-log"), o = { wx: [...d.querySelectorAll(".hh-wx")].map((x) => x.textContent), nums: [...d.querySelectorAll(".hh-nums")].map((x) => x.textContent.trim()) };
          d.close();
          const n = Date.now(), walk = [[50.32, -122.8, 0, 0], [50.33, -122.79, 0, 0]], hs = ["w1", "w2", "w3"].map((id, i) => ({ id, start: n - (i + 2) * 864e5, end: n - (i + 2) * 864e5 + 36e5, points: walk }));
          o.works = window.tfHunts.worksHtml(hs, hs.slice(0, 2).map((h) => ({ created: h.start + 6e5, kind: "sighting" }))).replace(/<[^>]+>/g, " ");
          return o;
        });
        if (r.wx.length !== 2) throw new Error(`expected 2 hunts in My hunts, saw ${r.wx.length}`);
        if (r.wx.some((t) => /loading/i.test(t))) throw new Error(`a hunt still says "${r.wx.find((t) => /loading/i.test(t))}" after its weather lookup failed`);
        if (!r.wx.some((t) => /about an hour after/.test(t))) throw new Error(`a hunt 20 minutes old doesn't say when its weather comes in (${r.wx.join(" | ")})`);
        if (!r.wx.some((t) => /didn't load/.test(t))) throw new Error(`a failed weather lookup isn't said (${r.wx.join(" | ")})`);
        const bad = r.nums.find((t) => /·$/.test(t) || /·\s*·/.test(t));
        if (bad) throw new Error(`a hunt's line ends with a dot and nothing after: "${bad}"`);
        if (!/Best so far: wind from SE/.test(r.works)) throw new Error(`What works writes the wind direction another way: "${(r.works.match(/Best so far[^.]*\./) || [r.works.slice(0, 80)])[0]}"`);
      }, 100);
      await q.ctx.close().catch(() => {});
    }
    // M13: in French, My hunts, What works, the pin lists and cards, camera checks and the compass stayed largely
    // English, and an untitled hunt read "Chasser" (the verb).
    await step(p, sport, "Hunting pins and My hunts read in French", async () => {
      const pg = await p.ctx.newPage();
      await pg.addInitScript(() => localStorage.setItem("tf:lang", "fr"));
      let r = [], hunt = "";
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfLang && window.tfLang.lang === "fr" && window.tfLang.t("Today") !== "Today", null, { timeout: 20_000 });
        r = await pg.evaluate(() => ["Hunts (4)", "Harvests (0)", "Cameras (1)", "2026-27 season", "4 hunts", "6 h 04 out", "animals on 1", "lun. 14 déc., 23 h 49 to 23 h 53", "2 sightings", "tree stand",
          "Wind SE 12 km/h", "pressure rising", "1.2 mm rain", "waxing crescent", "You found animals on 1 of 4 hunts.", "Best so far: wind from SW, rising pressure, night.", "From SE", "Rising pressure", "Night", "Below -10°",
          "A hunt counts when you saved a sighting, tracks, a rub, scrape, bed or harvest point while you were out. Weather is in for 0 of 4. More hunts make the patterns surer.",
          "Weather comes in about an hour after the start", "Weather didn't load. It's tried again next time", "1 check, last 14 déc. 2026", "3 animals seen", "3 seen", "Camera checks", "Add the best photo",
          "Saved 15 déc. 2026", "on this device", "Guide me here", "Sighting", "Rub", "Scrape", "Other", "Pin shows Sighting, with +1.", "true north", "magnetic north", "locked", "straight ahead", "turn 147° left",
          "Pick today or an earlier day."]
          .map((t) => [t, window.tfLang.t(t)]).filter(([a, b]) => a === b || /\b(to|out|on|of|seen|last|hunts?|wind|from|with)\b/.test(b)));
        hunt = await pg.evaluate(() => { const b = document.createElement("div"); b.className = "hh-bar"; b.hidden = true; b.innerHTML = "<b>Hunt</b>"; document.body.append(b);
          return new Promise((ok) => setTimeout(() => { const t = b.textContent; b.remove(); ok(t); }, 300)); });
      } finally { await pg.close().catch(() => {}); }
      if (r.length) throw new Error(`${r.length} Hunting pin and My hunts texts stay English in French, e.g. "${r[0][1]}"`);
      if (hunt !== "Chasse") throw new Error(`an untitled hunt reads "${hunt}" in French (expected "Chasse")`);
    }, 100);
  }

  // Adventure moto's Day ride (moto-day.js): the card opens, and Find loops answers with the route server cut off.
  if (sport === "moto") {
    await step(p, sport, "Day ride", async () => {
      await page.evaluate(() => window.tfMotoDay && window.tfMotoDay.open());
      await page.waitForSelector("#mtDay:not([hidden]) [data-d=find]", { timeout: 8000 });
      await page.locator("#mtDay [data-d=find]").click({ timeout: 8000 });
      await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 4000 }).catch(() => {});   // the route risk note (risk.js), once
      await page.waitForFunction(() => { const o = document.getElementById("mdOut"); return o && o.textContent.trim() && !document.querySelector("#mdOut .md-wait"); }, null, { timeout: 60_000 });
    }, 1000);
    await page.evaluate(() => window.tfMotoDay && window.tfMotoDay.close());
    // ADV video filming 2026-12-14 (live site): a 3 h Most dirt Day ride from Pavilion came back 3 h 56 min, 29% dirt,
    // through Elephant Hills (closed to motor vehicles, its card said so), and from Squamish 3 h Most dirt gave the paved
    // Sea to Sky Highway. With a stand-in route server: four out-and-back ideas from a start, north (2 h 30, 10% dirt),
    // east (2 h 40, 60% dirt), south (crosses a motor vehicle closure, even after going around it) and west (3 h 55):
    // only east and north may be listed, east first, every loop starting and ending at the start, none over 3 h.
    await step(p, sport, "Day ride: no loop through a closure, none over the time asked, Most dirt lists the dirtiest first", async () => {
      const r = await page.evaluate(async () => {
        const t = window.tfMoto.trip, D = window.tfMotoDay;
        const keep = { ptsOf: t.ptsOf, getJ: t.getJ, routeStyled: t.routeStyled, checkLoop: t.checkLoop, heightsOf: t.heightsOf, campsOf: t.campsOf, timesTo: t.timesTo };
        const S = [57.5, -125.5], off = (dn, de) => [S[0] + dn / 111.2, S[1] + de / (111.2 * Math.cos((S[0] * Math.PI) / 180))];
        const W = { N: off(40, 0), E: off(0, 40), Sx: off(-40, 0), Wx: off(0, -40) };
        const name = { N: "Spring one", E: "Spring two", Sx: "Spring three", Wx: "Spring four" };
        const how = { N: { h: 2.5, pct: 10 }, E: { h: 2.67, pct: 60 }, Sx: { h: 2.8, pct: 40, closed: 1 }, Wx: { h: 3.92, pct: 70 } };
        const which = (locs) => Object.keys(W).find((k) => locs.some((p) => Math.abs(p[0] - W[k][0]) < 1e-6 && Math.abs(p[1] - W[k][1]) < 1e-6));
        const asked = [];
        try {
          t.ptsOf = async (k) => (k === "hot" ? Object.keys(W).map((k2, i) => [W[k2][0], W[k2][1], name[k2], "", "t" + i]) : []);
          t.campsOf = async () => [];
          t.timesTo = async (S0, l) => l.map(() => null);   // no answer: the stops stay, sized from their distance
          t.getJ = async (u) => { if (/moto-scenic/.test(u)) return { roads: [] }; if (/sight\.json/.test(u)) return { list: [] }; throw new Error("HTTP 503"); };
          t.routeStyled = async (locs, st, excl) => {
            const k = which(locs); asked.push({ k, st, first: locs[0], last: locs[locs.length - 1], excl: (excl || []).length });
            if (!k) throw new Error("HTTP 400");
            const side = [W[k][0] + (W[k][1] - S[1]) * 0.3, W[k][1] + (S[0] - W[k][0]) * 0.6];   // back another way: a loop, not an out and back
            return { pts: locs, line: [locs[0], W[k], side, locs[locs.length - 1]], parts: [], km: how[k].h * 45, time: how[k].h * 3600, ferry: false, legAt: [[0, 4]], k };
          };
          t.checkLoop = async (rt) => ({ pct: how[rt.k].pct, longest: 0, closures: { items: how[rt.k].closed ? [{ type: "area", stop: true, label: "Motor vehicle closure", p: W[rt.k], atPoint: false }] : [], failed: [] } });
          t.heightsOf = async () => [];
          D.close();
          D.open({ from: { ll: S, name: "Test start" } });
          await new Promise((ok) => setTimeout(ok, 50));
          document.querySelector('#mtDay [data-h="3"]').click();
          document.querySelector('#mtDay [data-st="dirt"]').click();
          document.querySelector("#mtDay [data-d=find]").click();
          const t0 = Date.now();
          for (;;) {
            const rk = document.querySelector("#tfRisk [data-rk=ok]"); if (rk) rk.click();
            const o = document.getElementById("mdOut");
            if (o && o.querySelector(".md-loop") && !document.querySelector("#mtDay [data-d=find][disabled]")) break;
            if (o && !o.querySelector(".md-wait") && /None of|didn't answer|No hot springs/.test(o.textContent)) break;
            if (Date.now() - t0 > 45000) break;
            await new Promise((ok) => setTimeout(ok, 200));
          }
          const cards = [...document.querySelectorAll("#mdOut .md-loop")].map((el) => ({ title: el.querySelector("h4").textContent.trim(), time: el.querySelector(".mt-stats b").textContent.trim(), closed: /Closed on this loop/.test(el.textContent) }));
          return { cards, asked, text: (document.getElementById("mdOut") || {}).textContent || "" };
        } finally { Object.assign(t, keep); D.close(); }
      });
      const titles = r.cards.map((c) => c.title).join(" | ");
      if (!r.cards.length) throw new Error(`Day ride listed no loop: "${r.text.slice(0, 160)}"`);
      if (r.cards.some((c) => /Spring three/.test(c.title) || c.closed)) throw new Error(`Day ride listed a loop through a motor vehicle closure: ${titles}`);
      if (r.cards.some((c) => /Spring four/.test(c.title))) throw new Error(`Day ride listed a 3 h 55 loop for 3 h of riding: ${titles}`);
      if (r.cards.length !== 2 || !/Spring two/.test(r.cards[0].title) || !/Spring one/.test(r.cards[1].title)) throw new Error(`Most dirt should list the 60% dirt loop, then the 10% one: ${titles}`);
      if (!r.asked.some((a) => a.k === "Sx" && a.excl)) throw new Error("Day ride didn't try to go around the closure");
      if (r.asked.some((a) => a.first[0] !== a.last[0] || a.first[1] !== a.last[1])) throw new Error("a Day ride loop doesn't end where it starts");
      if (r.asked.some((a) => a.st !== "dirt")) throw new Error("Day ride asked the router for other roads than Most dirt");
    }, 300);
    // ADV video filming 2026-12-14: every route from Pavilion led with "Closed to motor vehicles: Elephant Hills", even on
    // Highway 99, on December 14. That area is an "ATV and Electric Bicycle Hunting Closed Area", "Closed September 1 to
    // December 10" (BC Motor Vehicle Prohibition Regulation, DataBC). BC closures are read by their type and dates.
    await step(p, sport, "BC motor vehicle closures: by their type and dates (Elephant Hills is not a motorcycle closure on Dec 14)", async () => {
      const r = await page.evaluate(() => {
        const f = window.tfMoto.trip.mvprFor, d = (s) => new Date(s + "T12:00:00");
        const eh = { t: "ATV and Electric Bicycle Hunting Closed Areas", d: "Closed September 1 to December 10" };
        const mv = (dd) => ({ t: "Motor Vehicle Closed Areas", d: dd });
        const out = (x, day) => { const m = f(x, d(day)); return m ? `${m.on ? "on" : "off"}${m.stop ? "+stop" : ""}` : "none"; };
        return {
          ehDec14: out(eh, "2026-12-14"), ehSep15: out(eh, "2026-09-15"),
          year: out(mv("Closed Year Round"), "2026-12-14"), road: out(mv("Road Closure"), "2026-07-01"),
          two: out(mv("Closed April 1 to June 30 and September 1 to February 28 (February 29 in a leap year)"), "2026-12-14"),
          twoOff: out(mv("Closed April 1 to June 30 and September 1 to February 28 (February 29 in a leap year)"), "2026-07-15"),
          seas: out(mv("Seasonal Closure Jan 1 to April 15"), "2027-02-01"), openIn: out(mv("Open December 1 to May 31"), "2027-01-10"),
          openOut: out(mv("Open December 1 to May 31"), "2026-08-10"),
          sled: out({ t: "Snowmobile Closed Areas", d: "Closed Year Round" }, "2026-12-14"),
          huntMv: out({ t: "Motor Vehicle Hunting Closed Areas", d: "Closed September 1 to November 30" }, "2026-10-01"),
          odd: out(mv("Closed when posted"), "2026-12-14"),
        };
      });
      const want = { ehDec14: "off", ehSep15: "on", year: "on+stop", road: "on+stop", two: "on+stop", twoOff: "off", seas: "on+stop", openIn: "off", openOut: "on+stop", sled: "none", huntMv: "on", odd: "on+stop" };
      const bad = Object.keys(want).filter((k) => r[k] !== want[k]);
      if (bad.length) throw new Error(`closures read wrong: ${bad.map((k) => `${k} ${r[k]} (want ${want[k]})`).join(", ")}`);
    }, 300);
  }

  // An old 511 file says so (pre-launch check 2026-12-10: the road events job reads nine provinces' 511 sites for Plan a
  // route; they had turned it down for days, its file was 28 hours old, and the route card still said every province's
  // 511 was checked). A read over an hour old, or one that missed a province, is said where the route leaves BC and Quebec.
  if (sport === "moto") {
    await step(p, sport, "An old 511 file is said, with the provinces it missed", async () => {
      const file = (built, failed) => JSON.stringify({ v: 1, built, ok: {}, failed, ev: [] });
      let body = "", down = false, cf = 0;   // down: the Cloudflare copy can't be reached
      await page.route("**/live/road-events.json", (r) => /photos\.trailfinderapp\.ca/.test(r.request().url()) && ++cf && down ? r.abort() : r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body }));
      const read = (box) => page.evaluate(async (box) => { if (!window.tfMoto.liveTest) return null; const r = await window.tfMoto.liveTest(box); return { old: r.old || 0, failed: r.failed, missed: r.missed || [] }; }, box);
      const REGINA = [[50.4, -104.7], [50.5, -104.5]], WHISTLER = [[50.0, -123.1], [50.2, -122.9]];
      const old = new Date(Date.now() - 28 * 3600e3).toISOString();
      body = file(old, []);
      let r = await read(REGINA);
      if (!r) throw new Error("tfMoto.liveTest missing");
      if (Math.abs(r.old - Date.parse(old)) > 1000) throw new Error(`a 28-hour-old file in Saskatchewan isn't said to be old (old: ${r.old})`);
      r = await read(WHISTLER);
      if (r.old) throw new Error("a BC route is told the other provinces' 511 is old");
      r = await read([[45.4, -73.8], [45.6, -73.5]]);   // Montréal: Québec 511 is read by the page itself
      if (r.old) throw new Error("a Quebec route is told the other provinces' 511 is old");
      body = file(new Date().toISOString(), ["sk"]);
      r = await read(REGINA);
      if (r.old) throw new Error("a file read just now is said to be old");
      if (!r.missed.includes("SK Highway Hotline") || r.failed.length) throw new Error(`a province the job couldn't read isn't listed on its own (missed: ${r.missed.join(", ") || "none"}; failed: ${r.failed.join(", ") || "none"})`);
      r = await read([[56.2, -120.9], [56.3, -120.3]]);   // Fort St. John to near Dawson Creek, BC: not Alberta
      if (r.old || r.missed.length) throw new Error("a BC route by the Alberta line is told about the other provinces' 511");
      // The list moved to Cloudflare on 2026-12-11 (alex: "Move it to Cloudflare"); the old GitHub copy is gone since
      // 2026-12-12, so a list that can't be reached is said as not read, never filled from somewhere else.
      down = true;
      r = await read(REGINA);
      if (!r.failed.length) throw new Error("with the Cloudflare copy down, the route isn't told the other provinces' 511 couldn't be read");
      down = false;
      if (!cf) throw new Error("the page never asked for the Cloudflare copy of the 511 list");
      body = file(new Date().toISOString(), []);
      r = await read(REGINA);
      if (r.old || r.failed.length || r.missed.length) throw new Error(`a fresh, whole file is flagged: old ${r.old}, failed ${r.failed.join(", ")}`);
    }, 0);
    await page.unroute("**/live/road-events.json").catch(() => {});   // also after a failed step
  }

  // Open a GPX file in Adventure moto (ADV research 2026-12-07: riders bring routes from clubs, friends and other apps).
  // A file with two tracks and a point: the pick list, then the file's line kept as it is on Plan a route (no style
  // buttons that would plan it again), with its point listed; a file that isn't GPX says so.
  if (sport === "moto") {
    await step(p, sport, "Open a GPX file", async () => {
      const trk = (name, pts) => `<trk><name>${name}</name><trkseg>${pts.map(([a, b]) => `<trkpt lat="${a}" lon="${b}"/>`).join("")}</trkseg></trk>`;
      const line = (lat, lon, n) => Array.from({ length: n }, (_, i) => [+(lat + i * 0.002).toFixed(5), +(lon + i * 0.001).toFixed(5)]);
      const gpx = `<?xml version="1.0"?><gpx version="1.1" creator="test" xmlns="http://www.topografix.com/GPX/1/1"><wpt lat="49.8" lon="-123.08"><name>Gas on the way</name></wpt>${trk("Day one", line(49.7, -123.15, 40))}${trk("Day two", line(49.78, -123.11, 60))}</gpx>`;
      const openFile = async (name, text) => {
        await page.evaluate(() => document.getElementById("mtRoutesBtn").click());
        await page.locator("#mtRoute .mt-file input").setInputFiles({ name, mimeType: "application/gpx+xml", buffer: Buffer.from(text) });
      };
      await openFile("not-a-route.gpx", "<html><body>hello</body></html>");
      await page.waitForFunction(() => /couldn.t be read as a GPX/.test((document.getElementById("mtHint") || {}).textContent || ""), null, { timeout: 5000 })
        .catch(() => { throw new Error("a file that isn't GPX didn't say so"); });
      await openFile("squamish-days.gpx", gpx);
      await page.waitForFunction(() => document.querySelectorAll("#mtRoute [data-gl]").length === 2, null, { timeout: 5000 })
        .catch(() => { throw new Error("the file's two tracks weren't offered to pick from"); });
      await page.locator('#mtRoute [data-gl="1"]').click();
      await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 3000 }).catch(() => {});
      await page.waitForFunction(() => { const t = (document.getElementById("mtRoute") || {}).textContent || ""; return /From your GPX file/.test(t) && /Day two/.test(t); }, null, { timeout: 8000 })
        .catch(() => { throw new Error("the picked track didn't open on Plan a route"); });
      const got = await page.evaluate(() => ({ styles: document.querySelectorAll("#mtRoute [data-style]").length, pts: /Points in the file \(1\)/.test(document.getElementById("mtRoute").textContent), ride: !!document.querySelector('#mtRoute [data-r="ride"]') }));
      if (got.styles) throw new Error("style buttons show on a file's route (they would plan it again)");
      if (!got.pts) throw new Error("the file's point isn't listed");
      if (!got.ride) throw new Error("no Ride it on the file's route");
      // Save asks for the name in the app's own box, not the browser's (ADV review C7, 2026-12-08: Save a route, remove
      // a point and delete a bike opened plain browser boxes).
      let browserBox = 0; const onBox = (d) => { browserBox++; d.dismiss().catch(() => {}); };
      page.on("dialog", onBox);
      await page.evaluate(() => document.querySelector('#mtRoute [data-r="save"]').click());
      const box = await page.waitForFunction(() => { const d = document.querySelector("dialog.mt-box[open]"), i = d && d.querySelector("input"); return i ? { v: i.value, h: d.querySelector("h2").textContent } : null; }, null, { timeout: 2000 })
        .then((h) => h.jsonValue()).catch(() => null);
      page.off("dialog", onBox);
      if (browserBox) throw new Error("Save opened the browser's own box");
      if (!box || box.h !== "Name this route" || !box.v) throw new Error("Save didn't ask for the route's name in the app's own box: " + JSON.stringify(box));
      await page.evaluate(() => document.querySelector("dialog.mt-box [data-no]").click());
      if (await page.evaluate(() => !!document.querySelector("dialog.mt-box") || JSON.parse(localStorage.getItem("tf:motoRoutes") || "[]").length)) throw new Error("Cancel on the name box left the box open or saved the route");
      // 2-second rule: a long file (30,000 points, about 2.5 MB) opens on Plan a route in under 2 s, timed in the page.
      const big = `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Long file</name><trkseg>${Array.from({ length: 30000 }, (_, i) => `<trkpt lat="${(50.3 + i * 0.00012).toFixed(6)}" lon="${(-122.8 + Math.sin(i / 300) * 0.05).toFixed(6)}"><ele>500</ele><time>2026-06-01T10:00:00Z</time></trkpt>`).join("")}</trkseg></trk></gpx>`;
      await page.evaluate(() => { window.__gpxT0 = 0; window.__gpxT1 = 0; document.addEventListener("change", () => { window.__gpxT0 = performance.now(); }, { capture: true, once: true }); });
      await openFile("long.gpx", big);
      await page.waitForFunction(() => { if (/Long file/.test(document.getElementById("mtRoute").textContent)) { window.__gpxT1 = window.__gpxT1 || performance.now(); return true; } return false; }, null, { timeout: 10000, polling: "raf" })
        .catch(() => { throw new Error("a long GPX file didn't open"); });
      const ms = await page.evaluate(() => Math.round(window.__gpxT1 - window.__gpxT0));
      if (ms > 2000) throw new Error(`a 30,000-point GPX file took ${ms} ms to open (2 s at most)`);
      await page.evaluate(() => { const c = document.querySelector('#mtRoute [data-r="clear"]'); c && c.click(); const x = document.querySelector("#mtRoute .mt-x"); x && x.click(); });
    }, 600);
  }


  // Group ride (live.js, alex 2026-12-07): a group's link opened in Adventure moto shows the riders' bar over the map with
  // each rider, their initials told apart when two would match (alex: "make your friends tag their initials so you can
  // differentiate every friend if you are more than 2") and a rider not heard from for 3 minutes in red, first, with
  // "No contact for ..." (alex: "easy to see if the connection is lost between rider like the tag shows red"). The
  // server is a stand-in here; nothing is shared from this phone.
  if (sport === "moto") {
    const now = Date.now(), iso = (ms) => new Date(ms).toISOString();
    const rows = [
      { id: "riderAAAAAAA", name: "Sam Lee", sport: "moto", lat: 50.13, lon: -122.95, acc: 8, speed: 10, due: null, until: iso(now + 6e6), track: [[50.12, -122.96, 0], [50.13, -122.95, 0]], updated_at: iso(now - 30e3) },
      { id: "riderBBBBBBB", name: "Steve Lavoie", sport: "moto", lat: 50.10, lon: -122.98, acc: 8, speed: 0, due: null, until: iso(now + 6e6), track: [], updated_at: iso(now - 7 * 60e3) },
      { id: "riderCCCCCCC", name: "Émilie", sport: "moto", lat: 50.12, lon: -122.96, acc: 8, speed: 5, due: null, until: iso(now + 6e6), track: [], updated_at: iso(now - 20e3) },
    ];
    await page.route("**/rest/v1/rpc/live_get", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(rows) }));
    await step(p, sport, "Group ride: riders on one map", async () => {
      await page.evaluate(() => { location.hash = "#live=PhoneTestGroup01"; });
      await page.waitForSelector(".lv-bar:not([hidden]) .lv-chip[data-go]", { timeout: 8000 });
      const r = await page.evaluate(() => ({
        chips: [...document.querySelectorAll(".lv-bar .lv-chip[data-go]")].map((c) => ({ pin: c.querySelector(".lv-pin").textContent, lost: c.classList.contains("lost"), text: c.textContent.replace(/\s+/g, " ").trim() })),
        pins: [...document.querySelectorAll(".leaflet-marker-icon .lv-pin")].filter((e) => !e.closest(".lv-bar, dialog")).length,
        redTag: [...new Set([...document.querySelectorAll(".leaflet-tooltip.lv-name.lost")].filter((t) => t.offsetParent).map((t) => t.textContent.trim()))],
      }));
      if (r.chips.length !== 3) throw new Error(`the bar lists ${r.chips.length} riders, not 3`);
      if (r.pins < 3) throw new Error(`${r.pins} rider dots on the map, not 3`);
      const pins = r.chips.map((c) => c.pin);
      if (new Set(pins).size !== 3 || !pins.includes("Sa") || !pins.includes("St") || !pins.includes("É")) throw new Error(`initials not told apart: ${pins.join(", ")}`);
      if (!r.chips[0].lost || !/No contact for 7 min/.test(r.chips[0].text)) throw new Error(`the rider with no contact for 7 min isn't first and red: ${r.chips[0].text}`);
      if (r.chips.slice(1).some((c) => c.lost)) throw new Error("a rider heard from under 3 min ago shows as no contact");
      if (r.redTag.join() !== "Steve Lavoie") throw new Error(`red name tags: ${r.redTag.join(", ") || "none"}`);
    }, 500);
    // With signal and with none at once (alex 2026-12-07: "make sure the share location will work perfectly when you have
    // signal too", and Bluetooth stays on with signal so a no-signal stretch leaves no gap): a rider heard over the
    // internet and over Bluetooth (nearby.js) is one dot at the newest position, a rider heard only over Bluetooth shows
    // too, and the rider whose server position is 7 min old but who was heard nearby a moment ago isn't red.
    await step(p, sport, "Group ride: signal and no signal together", async () => {
      const r = await page.evaluate(async () => {
        const now = Date.now();
        window.tfNearby = { riders: () => [
          { id: "riderBBBBBBB", name: "Steve Lavoie", lat: 50.101, lon: -122.981, at: now - 10e3, via: "phone", grp: "PhoneTestGroup01", track: [[50.1005, -122.9805, now - 40e3], [50.101, -122.981, now - 10e3]] },
          { id: "riderDDDDDDD", name: "Dana Roy", lat: 50.11, lon: -122.97, at: now - 15e3, via: "radio", grp: "PhoneTestGroup01" },
        ] };
        window.dispatchEvent(new Event("tf:nearby"));
        await new Promise((ok) => setTimeout(ok, 100));
        const chips = [...document.querySelectorAll(".lv-bar .lv-chip[data-go]")].map((c) => ({ id: c.dataset.go.split("|")[1], lost: c.classList.contains("lost"), text: c.textContent.replace(/\s+/g, " ").trim() }));
        const dots = [...document.querySelectorAll(".leaflet-marker-icon .lv-pin")].filter((e) => !e.closest(".lv-bar, dialog")).length;
        delete window.tfNearby; window.dispatchEvent(new Event("tf:nearby"));
        return { chips, dots };
      });
      if (r.chips.length !== 4 || r.dots !== 4) throw new Error(`${r.chips.length} riders listed and ${r.dots} dots, not 4 each (one per rider)`);
      const steve = r.chips.find((c) => c.id === "riderBBBBBBB"), dana = r.chips.find((c) => c.id === "riderDDDDDDD");
      if (!steve || steve.lost || !/Via Bluetooth/.test(steve.text)) throw new Error(`the rider heard over Bluetooth a moment ago: ${steve ? steve.text : "missing"}`);
      if (!dana || !/Via radio/.test(dana.text)) throw new Error(`the rider heard only by radio: ${dana ? dana.text : "missing"}`);
    }, 300);
    // Out of Adventure moto the bar goes, and the group is forgotten for the next steps.
    await page.unroute("**/rest/v1/rpc/live_get");
    await page.evaluate(() => { window.tfLive.open(); const f = document.querySelector('dialog.live [data-a="forget"]'); if (f) f.click(); document.querySelector("dialog.live").close(); });
    note(p, sport, "Group ride: bar gone once the group is forgotten", await page.evaluate(() => { const b = document.querySelector(".lv-bar"); return !b || b.hidden; }), "the riders' bar still shows");
  }

  // X on Plan a route closes the route for good (alex's iPhone 2026-12-07: "Everytime I open moto that route shows up
  // even when I click x. When I oppen the app again it shows the route"). The points stayed saved on the device, so
  // each time Moto opened the same route was drawn again.
  if (sport === "moto") {
    await step(p, sport, "Plan a route X clears it", async () => {
      await page.evaluate(() => window.tfMoto.trip.planFrom([50.32, -122.8]));
      await page.waitForFunction(() => !document.getElementById("mtRoute").hidden && JSON.parse(localStorage.getItem("tf:motoPlan") || "[]").length === 1, null, { timeout: 5000 })
        .catch(() => { throw new Error("Plan a route didn't open with its start point"); });
      await page.evaluate(() => document.querySelector("#mtRoute .mt-x").click());
      const shown = () => page.evaluate(() => [...document.querySelectorAll(".mt-wp")].filter((e) => e.offsetParent && !e.closest("#mtRoute")).length);
      const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("tf:motoPlan") || "[]").length);
      if (kept) throw new Error(`after X the route's ${kept} point(s) stayed saved: the route comes back next time Moto opens`);
      if (await shown()) throw new Error("after X the route's points still show on the map");
      await page.evaluate(() => window.dispatchEvent(new Event("tf:sport")));   // Moto shown again
      await page.waitForTimeout(300);
      if (!(await page.evaluate(() => document.getElementById("mtRoute").hidden)) || (await shown())) throw new Error("the closed route came back when Moto showed again");
      await page.evaluate(() => { const m = document.querySelector("#tabbar [data-nav=map]"); if (m && m.offsetParent) m.click(); else if (window.tfSnapTo) window.tfSnapTo("peek"); });   // back to the map, as before the step
    }, 600);
  }

  // Fable ADV review 2026-12-08. (1) Phone: Plan a route tapped in the Roads panel sent the panel down, and the panel's
  // own tap handler raised it straight back to half, over the map it asked to be tapped. (2) An ADV route's card outside
  // its months (the Hurley in December) led with a green "Within your bike's grade" and nothing about the season.
  // (3) The Dirt today card read one weather model and named none: it asks the three-model check (wxcheck.js).
  if (sport === "moto") {
    await step(p, sport, "Plan a route: the panel stays down for the map tap", async () => {
      if (p.desk) return;
      await page.evaluate(() => { const r = document.querySelector("#tabbar [data-nav=moto]"); if (r && r.offsetParent) r.click(); window.tfSnapTo("half"); });
      await page.waitForTimeout(350);
      await page.evaluate(() => document.querySelector('#motoPane [data-act="plan"]').click());
      await page.waitForTimeout(500);
      const low = await page.evaluate(() => document.getElementById("panel").classList.contains("sheet-peek"));
      await page.evaluate(() => { const x = document.querySelector("#mtRoute .mt-x"); if (x && x.offsetParent) x.click(); else document.querySelector('#motoPane [data-act="plan"]').click(); const m = document.querySelector("#tabbar [data-nav=map]"); if (m && m.offsetParent) m.click(); else window.tfSnapTo("peek"); });
      if (!low) throw new Error("after Plan a route the panel went back up over the map (it should stay low while the map is tapped)");
    }, 600);
    // alex 2026-12-08 (Roads and Ride tidy-up, picked from before and after pictures): on a phone the Roads page has
    // Open a GPX file with the planners and no Mud today, On the map box or Saved buttons; Check-in alarm and Send my
    // location are on the Ride page.
    await step(p, sport, "Roads and Ride pages: one home each", async () => {
      if (p.desk) return;
      await page.evaluate(() => document.querySelector("#tabbar [data-nav=moto]").click());
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const vis = (e) => !!(e && e.offsetParent), q = (s) => document.querySelector(s);
        return { acts: [...document.querySelectorAll("#motoPane .mt-actions .mt-act")].map((b) => (b.querySelector("span") || b).textContent.trim()), subs: [...document.querySelectorAll("#motoPane .mt-actions .mt-act small")].filter((e) => e.textContent.trim() && e.offsetParent).length, mud: !!q('#motoPane [data-act="mud"]'), map: !!q("#mtMap"), safe: vis(q("#mtSafeRow")), saved: vis(q("#mtRoutesBtn")) };
      });
      // Layout step 3 (alex approved 2026-11-29): the finding buttons under Find, the planners under Plan and tools.
      if (r.acts.join("|") !== "Day ride|ADV routes|Fuel & camp|Plan a route|Trips|Open a GPX or KML file") throw new Error(`the Roads buttons are ${r.acts.join(", ")}`);
      // alex's pick 2026-12-08 ("Yes, add the words"): each planner button says in a few words what it is for.
      if (r.subs !== 6) throw new Error(`${r.subs} of the 6 Roads buttons have their few words under the name`);
      if (r.mud || r.map || r.safe || r.saved) throw new Error(`still on the Roads page: ${JSON.stringify(r)}`);
      await page.evaluate(() => document.querySelector("#tabbar [data-nav=ride]").click());
      await page.waitForTimeout(500);
      const rows = await page.evaluate(() => [...document.querySelectorAll("#hub .hub-card")].filter((b) => b.offsetParent).map((b) => b.querySelector("b").textContent));
      if (!rows.includes("Check-in alarm") || !rows.includes("Send my location")) throw new Error(`the Ride page has no Check-in alarm or Send my location: ${rows.join(", ")}`);
      await page.evaluate(() => document.querySelector('#hub [data-hub="moto-safe"]').click());
      await page.waitForFunction(() => { const d = document.querySelector("dialog[open]"); return d && /Check-in alarm/.test(d.textContent); }, null, { timeout: 4000 }).catch(() => { throw new Error("Check-in alarm on the Ride page didn't open its box"); });
      await page.evaluate(() => { document.querySelector("dialog[open] [data-x]").click(); const m = document.querySelector("#tabbar [data-nav=map]"); if (m && m.offsetParent) m.click(); });
    }, 400);
    // alex 2026-12-08 ("Confirm + undo"): a rider road report posted on one tap, and a washout, a locked gate or snow
    // sends other riders' routes around the spot for 7 days. A tap now asks first; nothing posts before "Post it".
    // alex 2026-12-08 ("Yes, phone notification"): the check-in alarm only rang with the app on screen. In the apps it
    // is also a notification set on the phone itself, for "last moved + the minutes", taken off when the ride stops.
    await step(p, sport, "Check-in alarm: a notification on the phone itself", async () => {
      const r = await page.evaluate(async () => {
        const calls = [], LN = { checkPermissions: async () => ({ display: "granted" }), requestPermissions: async () => ({ display: "granted" }),
          schedule: async (o) => { calls.push(["set", o.notifications[0], o.notifications.map((n) => new Date(n.schedule.at).getTime())]); }, cancel: async (o) => { calls.push(["off", o.notifications.length]); } };
        const T = window.tfMoto, R = window.tfRide, was = R && R.riding;
        if (!T.safeTest || !R) return { skip: !R };
        try {
          R.riding = () => true;
          const t0 = Date.now();
          await T.safeTest(LN, { on: true, mins: 30 });
          R.riding = () => false;
          await T.safeTest(LN, { on: true, mins: 30 });
          const set = calls.find((c) => c[0] === "set");
          return { n: calls.map((c) => c[0]).join(","), inMin: set ? (new Date(set[1].schedule.at).getTime() - t0) / 60000 : null, times: set ? set[2].map((t) => Math.round((t - set[2][0]) / 1000)) : [], offN: (calls.filter((c) => c[0] === "off").pop() || [])[1], title: set && set[1].title, body: set && set[1].body };
        } finally { R.riding = was; await T.safeTest(null, { on: false }); }
      });
      if (r.skip) return;
      if (!r.n) throw new Error("the check-in alarm set no notification on the phone");
      if (!/^set/.test(r.n) || !(r.inMin > 0 && r.inMin <= 30.5)) throw new Error(`the phone's notification is set wrong: ${JSON.stringify(r)}`);
      if (!/off$/.test(r.n)) throw new Error("the phone's notification stayed set after the ride stopped");
      // alex 2026-12-08, locked-phone test ("like a notification but not like a call"): it comes again for 2 minutes.
      if (r.times.length !== 10 || r.times[1] !== 12 || r.times[9] !== 108) throw new Error(`the phone's notification does not repeat every 12 s for 2 minutes: ${r.times}`);
      if (r.offN !== 10) throw new Error(`stopping the ride took off ${r.offN} of the 10 notifications`);
      if (r.title !== "Are you OK?" || !/haven't moved for 30 minutes/.test(r.body)) throw new Error(`notification words: ${r.title} / ${r.body}`);
    }, 0);
    // alex 2026-12-08, testing the alarm on his iPhone ("i dont think we should send anything if we lose signal"): with
    // no connection when the 2 minutes run out, no text opens by itself; the screen stays with Text now and Call 911.
    await step(p, sport, "Check-in alarm: no text opens by itself with no connection", async () => {
      const r = await page.evaluate(async () => {
        const T = window.tfMoto;
        Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
        try {
          T.ringTest(2);
          await new Promise((ok) => setTimeout(ok, 3300));
          const el = document.querySelector(".mt-alarm");
          const out = { there: !!el, words: el ? el.querySelector("[data-wait]").textContent : "", text: !!(el && el.querySelector("[data-help]")), call: !!(el && el.querySelector('a[href="tel:911"]')), count: !!(el && el.querySelector("#mtAlarmLeft")) };
          if (el) el.querySelector("[data-ok]").click();
          out.closed = !document.querySelector(".mt-alarm");
          return out;
        } finally { delete navigator.onLine; }
      });
      if (!r.there) throw new Error("with no connection the alarm screen went away when the 2 minutes ran out (a text opened by itself)");
      if (!/^No connection: no text was opened/.test(r.words) || r.count) throw new Error(`the alarm screen does not say that no text was opened: ${JSON.stringify(r)}`);
      if (!r.text || !r.call) throw new Error("Text now or Call 911 is missing on the alarm screen with no connection");
      if (!r.closed) throw new Error("I'm OK did not close the alarm screen");
    }, 0);
    // alex 2026-12-08, locked-phone test ("it is an alarm not a notification"): app builds whose ride engine has the
    // alarm (TrailGps checkin) are told the minutes while the ride records, show the screen when the engine rings, set
    // no notifications of their own, and tell the engine when the rider answers.
    await step(p, sport, "Check-in alarm: the app's own alarm engine", async () => {
      const r = await page.evaluate(async () => {
        const T = window.tfMoto, R = window.tfRide, was = R && R.riding;
        if (!R) return { skip: true };
        const asked = [], sets = []; let ringing = false;
        const LN = { checkPermissions: async () => ({ display: "granted" }), requestPermissions: async () => ({ display: "granted" }), schedule: async () => { sets.push(1); }, cancel: async () => {} };
        const NA = async (o) => { asked.push(o); if (o.reset) ringing = false; return { mins: o.mins, ringing: ringing && o.mins > 0, rangAt: 0 }; };
        const out = {};
        try {
          R.riding = () => true;
          await T.naTest(NA);
          await T.safeTest(LN, { on: true, mins: 30 });
          await T.naTest(NA);
          out.mins = asked.length ? asked[asked.length - 1].mins : null;
          out.words = asked.length ? asked[asked.length - 1].title + " / " + asked[asked.length - 1].body : "";
          ringing = true;
          await T.naTest(NA);
          const el = document.querySelector(".mt-alarm");
          out.screen = !!el;
          if (el) el.querySelector("[data-ok]").click();
          await new Promise((ok) => setTimeout(ok, 50));
          out.reset = asked.some((o) => o.reset);
          out.closed = !document.querySelector(".mt-alarm");
          out.sets = sets.length;
          // An engine whose ride never started (location off) keeps answering kept: after 20 s the page takes the alarm
          // and tells the engine to drop it, never no alarm at all (Fable review of the native pass 4 fixes, 2026-12-18).
          const kAsked = [];
          await T.naTest(async (o) => { kAsked.push(o); return { mins: o.mins ? o.mins : 0, kept: o.mins > 0, ringing: false, rangAt: 0 }; });
          await new Promise((ok) => setTimeout(ok, 50));
          out.keptDrop = kAsked.length > 1 && kAsked[kAsked.length - 1].mins === 0;
          R.riding = () => false;
          await T.naTest(NA);
          out.offMins = asked[asked.length - 1].mins;
        } finally { R.riding = was; await T.naTest(null); await T.safeTest(null, { on: false }); }
        return out;
      });
      if (r.skip) return;
      if (r.mins !== 30 || !/^Are you OK\? \/ You haven't moved for 30 minutes/.test(r.words)) throw new Error(`the engine was not told the minutes and words: ${JSON.stringify(r)}`);
      if (!r.screen) throw new Error("the engine rang but the Are you OK? screen did not show");
      if (!r.reset || !r.closed) throw new Error(`I'm OK did not close the screen and tell the engine: ${JSON.stringify(r)}`);
      if (r.sets) throw new Error("notifications were set as well as the engine's alarm");
      if (!r.keptDrop) throw new Error(`an engine still holding the alarm for a ride that never started left the rider with no alarm: ${JSON.stringify(r)}`);
      if (r.offMins !== 0) throw new Error("the engine's alarm stayed set after the ride stopped");
    }, 0);
    // ADV review 2026-12-08 (C5, C6): "asdfgh" in Plan a route answered "A ride from Ardagh" (the place search is loose
    // with letters), and the heading read "ADV routes near ..." for a moment before the ride's own.
    await step(p, sport, "Ask: letters that name no place plan no ride, and the heading doesn't flash", async () => {
      const r = await page.evaluate(async () => {
        const PS = window.tfPlaceSearch, A = window.tfAsk; if (!PS || !A) return { skip: 1 };
        const keep = PS.search, c = { lat: 50.0, lng: -123.1 };
        PS.search = async (q) => (/asdfgh/i.test(q) ? [{ name: "Ardagh", lat: c.lat + 0.3, lon: c.lng, ca: true, kind: "Hamlet" }] : /squamihs/i.test(q) ? [{ name: "Squamish", lat: c.lat - 0.3, lon: c.lng, ca: true, kind: "Town" }] : []);
        const heads = []; let ob = null;
        const C = window.tfAiConsent, ask = C && C.ask; if (C) C.ask = async () => false;   // the words are read on the phone
        try {
          const run = Promise.race([A.open("asdfgh to squamihs", { plan: true }), new Promise((ok) => setTimeout(ok, 15000))]);
          const dlg = [...document.querySelectorAll("dialog[open]")].find((d) => d.querySelector(".ask-head"));
          if (!dlg) return { err: "Ask didn't open" };
          const note = () => { const e = dlg.querySelector(".ask-said"); if (e && heads[heads.length - 1] !== e.textContent) heads.push(e.textContent); };
          ob = new MutationObserver(note); ob.observe(dlg, { childList: true, subtree: true, characterData: true });
          await run;
          note();
          const text = dlg.textContent; dlg.close();
          return { heads, text: text.slice(0, 600) };
        } finally { PS.search = keep; if (C) C.ask = ask; if (ob) ob.disconnect(); }
      });
      if (r.skip) return;
      if (r.err) throw new Error(r.err);
      if (/Ardagh/.test(r.text) || r.heads.some((h) => /Ardagh/.test(h))) throw new Error("letters that name no place were read as a place: " + r.heads.join(" | "));
      if (!/Couldn't find “asdfgh”/.test(r.text)) throw new Error("no line saying the place wasn't found: " + r.text.slice(0, 200));
      if (r.heads.some((h) => /ADV routes near/.test(h))) throw new Error("the heading flashed: " + r.heads.join(" | "));
    }, 0);
    // ADV review 2026-12-08 (C8): the Layers count said 5 on the computer and 4 on the phone for the same layers,
    // because the computer's "Tilt for 3D" setting was counted as a layer.
    await step(p, sport, "Layers count: the tilt setting is not a layer", async () => {
      const r = await page.evaluate(async () => {
        const t = document.getElementById("tilt3dBtn"), box = document.querySelector(".lm-moto input[type=checkbox]"), n = () => document.getElementById("layersN").textContent;
        if (!t || !box) return { skip: 1 };
        const keep = [t.getAttribute("aria-pressed"), t.style.display, t.hidden];
        const flip = async () => { box.click(); box.click(); await new Promise((ok) => setTimeout(ok, 400)); };   // twice: the same layers, counted again (the count waits 150 ms)
        t.setAttribute("aria-pressed", "false"); await flip(); const off = n();
        t.setAttribute("aria-pressed", "true"); t.style.display = "flex"; t.hidden = false; await flip(); const on = n();
        if (keep[0] == null) t.removeAttribute("aria-pressed"); else t.setAttribute("aria-pressed", keep[0]); t.style.display = keep[1]; t.hidden = keep[2]; await flip();
        return { off, on };
      });
      if (!r.skip && r.off !== r.on) throw new Error(`Layers said ${r.off} with Tilt for 3D off and ${r.on} with it on`);
    }, 0);
    // ADV review 2026-12-08 (B8): a typed 4 h loop showed the same "Picking points" line for 12 s, which read as stuck.
    // The search now says what it is on. Here the route server answers nothing, so only the words are checked.
    await step(p, sport, "Typed loop: the search says what it is working on", async () => {
      const VAL = "https://valhalla1.openstreetmap.de/**";
      await page.route(VAL, (r) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "{}" }));
      try {
        const seen = await page.evaluate(async () => {
          const seen = [], box = document.getElementById("mtRoute"), risk = window.tfRiskOk;
          const ob = new MutationObserver(() => { const e = box.querySelector("p.mt-note"), t = e && e.textContent; if (t && seen[seen.length - 1] !== t) seen.push(t); });
          ob.observe(box, { childList: true, subtree: true, characterData: true });
          window.tfRiskOk = async () => true;
          try { await Promise.race([window.tfMoto.trip.planAsk({ pts: [{ ll: [49.76, -123.07], name: "Test start" }], loop: true, h: 4, style: "mix" }), new Promise((ok) => setTimeout(ok, 20000))]); }
          finally { window.tfRiskOk = risk; ob.disconnect(); const c = box.querySelector('[data-r="clear"]'); if (c) c.click(); const x = box.querySelector(".mt-x"); if (x && x.offsetParent) x.click(); }
          return seen;
        });
        if (!seen.some((t) => /^Reading the gas stations and campsites around your start/.test(t))) throw new Error("the loop search never said what it was on: " + seen.join(" | "));
      } finally { await page.unroute(VAL); }
    }, 0);
    // ADV review 2026-12-08 (C18): a route typed as Squamish to Pemberton was named "Elaho/Garibaldi to Pemberton",
    // the map's electoral area at the start, not the place the rider typed.
    await step(p, sport, "Plan a route: named after the places typed, Ride it on top", async () => {
      const VAL = "https://valhalla1.openstreetmap.de/**", NOM = /nominatim\.openstreetmap\.org\/reverse/;
      const S = [49.76, -123.07], E = [49.76, -123.03];
      const enc = (pts) => { let out = "", la = 0, lo = 0; const one = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
        for (const [a, b] of pts) { const A1 = Math.round(a * 1e6), B1 = Math.round(b * 1e6); one(A1 - la); one(B1 - lo); la = A1; lo = B1; } return out; };
      const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
      await page.route(VAL, (r) => (/\/route/.test(r.request().url()) ? json(r, { trip: { legs: [{ shape: enc(Array.from({ length: 11 }, (_, i) => [S[0], S[1] + ((E[1] - S[1]) * i) / 10])), maneuvers: [] }], summary: { length: 4, time: 300 } } }) : json(r, {})));
      await page.route(NOM, (r) => json(r, { address: { city: "Area D (Elaho/Garibaldi)", county: "Squamish-Lillooet Regional District" } }));
      try {
        const { n: name, top } = await page.evaluate(async ([S, E]) => {
          const risk = window.tfRiskOk; window.tfRiskOk = async () => true;
          try {
            await window.tfMoto.trip.planAsk({ style: "mix", pts: [{ ll: S, name: "Test Town" }, { ll: E, name: "Test Village" }] });
            const box = document.getElementById("mtRoute"), t0 = performance.now(); let n = "";
            while (performance.now() - t0 < 8000 && !(n = ((box.querySelector(".mt-stats") || {}).previousElementSibling || {}).textContent || "").includes(" to ")) await new Promise((ok) => setTimeout(ok, 100));
            // alex's pick 2026-12-08 ("Yes, buttons on top"): Ride it and Save sit right under the route's numbers.
            const st = box.querySelector(".mt-stats"), row = st && st.nextElementSibling, top = !!(row && row.querySelector('[data-r="ride"]') && row.querySelector('[data-r="save"]')) && box.querySelectorAll('[data-r="ride"]').length === 1;
            const c = box.querySelector('[data-r="clear"]'); if (c) c.click(); const x = box.querySelector(".mt-x"); if (x && x.offsetParent) x.click();
            return { n, top };
          } finally { window.tfRiskOk = risk; }
        }, [S, E]);
        if (name.trim() !== "Test Town to Test Village") throw new Error(`the route was named "${name.trim()}", not after the places typed`);
        if (!top) throw new Error("Ride it and Save aren't right under the route's numbers");
      } finally { await page.unroute(VAL); await page.unroute(NOM); }
    }, 0);
    // ADV review pass 2 (2026-12-10, French at phone size): the route card's name stayed "Whistler to Pemberton" in French.
    // A name the app made reads in French; a name the rider typed stays as it is ("Back to camp", not "De Back à camp").
    await step(p, sport, "Route name in French, a typed name kept", async () => {
      const r = await page.evaluate(() => {
        const T = window.tfMoto.trip, L = window.tfLang, was = L.lang;
        L.lang = "fr";
        try { return [T.routeTitle({ name: "Whistler to Pemberton", nameOf: { a: "Whistler", b: "Pemberton" } }), T.routeTitle({ name: "Loop from Squamish", nameOf: { a: "Squamish", loop: true } }), T.routeTitle({ name: "Back to camp" })]; }
        finally { L.lang = was; }
      });
      const txt = r.map((h) => h.replace(/<[^>]+>/g, ""));
      if (txt[0] !== "De Whistler à Pemberton" || txt[1] !== "Boucle à partir de Squamish" || txt[2] !== "Back to camp") throw new Error(`names in French: ${JSON.stringify(txt)}`);
      // The Leaving box on the route card always holds a time (it showed "mm/dd/yyyy, --:-- --" when empty).
      const v = await page.evaluate(() => { const i = document.querySelector("#mtRoute [data-leave]"); return i ? i.value : "no box"; });
      if (v !== "no box" && !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v)) throw new Error(`the Leaving box is empty or odd: "${v}"`);
    }, 0);
    // ADV review 2026-12-08 (U2): Fuel & camp replaced the rider's Layers setup (closures and rules went off) with no
    // way back. It now adds its layers, and a second tap takes back only what it added.
    await step(p, sport, "Fuel & camp adds to the rider's layers, and a second tap takes them back", async () => {
      const r = await page.evaluate(async () => {
        const w = (ms) => new Promise((ok) => setTimeout(ok, ms)), btn = document.querySelector('#motoPane [data-act="stops"]');
        const now = () => JSON.parse(localStorage.getItem("tf:motoLayers2") || "[]").sort();
        if (btn.classList.contains("on")) { btn.click(); await w(300); }
        const before = now();
        btn.click(); await w(400);
        const on = now(), card = !document.getElementById("mtNear").hidden, lit = btn.classList.contains("on");
        btn.click(); await w(400);
        return { before, on, after: now(), card, lit, cardAfter: !document.getElementById("mtNear").hidden && document.getElementById("mtNear").dataset.k === "stops" };
      });
      if (!r.card || !r.lit) throw new Error("Fuel & camp didn't open its card");
      const lost = r.before.filter((l) => !r.on.includes(l));
      if (lost.length) throw new Error(`Fuel & camp switched off the rider's layers: ${lost.join(", ")}`);
      if (!["fuel", "camp"].every((l) => r.on.includes(l))) throw new Error("Fuel & camp didn't show gas and camping");
      if (r.after.join() !== r.before.join() || r.cardAfter) throw new Error(`a second tap didn't go back: ${r.before.join()} became ${r.after.join()}`);
    }, 0);
    await step(p, sport, "Rider road report asks before it posts", async () => {
      const r = await page.evaluate(async () => {
        const A = window.tfAccount; if (!A) return { skip: "no account script" };
        const keep = { enabled: A.enabled, signedIn: A.signedIn, user: A.user, load: A.load, client: A.client };
        let posted = 0;
        try {
          Object.assign(A, { enabled: true, signedIn: () => true, user: { id: "test-rider" }, load: async () => {}, client: { from: () => ({ insert: async () => { posted++; return { error: null }; } }), rpc: async () => ({ data: true }) } });
          window.tfMoto.trip.openSpot(49.761, -123.051);
          const t0 = Date.now(); let box;
          while (Date.now() - t0 < 6000) { box = document.querySelector("#mtSpot [data-rr]"); if (box && box.querySelector('.rr-form [data-rr="washout"]')) break; await new Promise((ok) => setTimeout(ok, 100)); }
          const b = box && box.querySelector('.rr-form [data-rr="washout"]');
          if (!b) return { noForm: true };
          b.click();
          await new Promise((ok) => setTimeout(ok, 300));
          const sure = box.querySelector(".rr-sure"), after1 = posted, asks = !!sure && !sure.hidden, words = sure ? sure.textContent : "";
          const no = box.querySelector("[data-rr-no]"); if (no) no.click();
          await new Promise((ok) => setTimeout(ok, 200));
          const afterNo = posted, backUp = !!sure && sure.hidden;
          b.click(); await new Promise((ok) => setTimeout(ok, 100));
          const yes = box.querySelector("[data-rr-yes]"); if (yes) yes.click();
          const t1 = Date.now(); while (!posted && Date.now() - t1 < 3000) await new Promise((ok) => setTimeout(ok, 100));
          return { after1, asks, words, afterNo, backUp, posted };
        } finally { Object.assign(A, keep); }
      });
      if (r.skip) return;
      if (r.noForm) throw new Error("the road card has no report buttons for a signed-in rider");
      if (r.after1) throw new Error("a rider road report posted on the first tap, with no question");
      if (!r.asks || !/Post “Washout” at this spot\?/.test(r.words) || !/7 days/.test(r.words)) throw new Error(`no "Post this report?" step: ${r.words}`);
      if (r.afterNo || !r.backUp) throw new Error("Cancel still posted, or left the question up");
      if (r.posted !== 1) throw new Error(`"Post it" posted ${r.posted} reports, not 1`);
    }, 300);
    // alex's picks 2026-12-08 (ADV review C14, W2): the region folders of ADV routes go nearest first when the rider's
    // place is known (a rider in Quebec scrolled past six BC folders), and the layer once named "Where you can't ride"
    // (which read as "anywhere else is allowed") is "Restricted riding areas".
    await step(p, sport, "ADV routes: folders nearest first, and the restricted areas layer's name", async () => {
      const r = await page.evaluate(async () => {
        const w = (ms) => new Promise((ok) => setTimeout(ok, ms)), M = window.tfMoto, prev = M.trip.you();
        const here = (lat, lon) => window.dispatchEvent(new CustomEvent("tf:you", { detail: { lat, lon } }));
        here(46.81, -71.21);   // Quebec City
        try {
          M.hub("trips");
          const t0 = Date.now(); let regs = [];
          while (Date.now() - t0 < 8000 && !(regs = [...document.querySelectorAll("#mtTrips details[data-reg] summary")].map((e) => e.textContent.trim())).length) await w(100);
          const fit = document.querySelector("#mtTrips [data-fit].on"); if (fit) { fit.click(); await w(200); regs = [...document.querySelectorAll("#mtTrips details[data-reg] summary")].map((e) => e.textContent.trim()); fit && document.querySelector("#mtTrips [data-fit]").click(); }
          const x = document.querySelector("#mtTrips .mt-x"); if (x) x.click();
          return { regs, layer: document.getElementById("mtLayerList").textContent };
        } finally { here(...(prev || [50.1163, -122.9574])); }
      });
      if (!r.regs.length) throw new Error("no region folders in ADV routes");
      if (!/^Quebec/.test(r.regs[0])) throw new Error(`near Quebec City the first folder is "${r.regs[0].slice(0, 40)}"`);
      // Pre-launch check 2026-12-11: with location off, a rider looking at Quebec still saw the BC folders first (west to
      // east). The folders now go nearest the map's centre then.
      const off = await page.evaluate(async () => {
        const w = (ms) => new Promise((ok) => setTimeout(ok, ms)), M = window.tfMoto, L = window.tfLeaflet, c0 = L.getCenter(), z0 = L.getZoom(), prev = M.trip.you();
        M.trip.youOff(true); L.setView([46.81, -71.21], 9, { animate: false });
        try {
          M.hub("trips");
          const t0 = Date.now(); let regs = [];
          while (Date.now() - t0 < 8000 && !(regs = [...document.querySelectorAll("#mtTrips details[data-reg] summary")].map((e) => e.textContent.trim())).length) await w(100);
          const x = document.querySelector("#mtTrips .mt-x"); if (x) x.click();
          return regs;
        } finally { L.setView(c0, z0, { animate: false }); if (prev) window.dispatchEvent(new CustomEvent("tf:you", { detail: { lat: prev[0], lon: prev[1] } })); }
      });
      if (!off.length || !/^Quebec/.test(off[0])) throw new Error(`location off, map on Quebec City: the first folder is "${(off[0] || "none").slice(0, 40)}"`);
      if (/Where you can't ride/.test(r.layer) || !/Restricted riding areas/.test(r.layer)) throw new Error("the layer isn't named Restricted riding areas");
    }, 0);
    await step(p, sport, "ADV route card outside its season", async () => {
      const r = await page.evaluate(() => {
        const T = window.tfMoto.trip, dec = new Date(2026, 11, 8), jul = new Date(2026, 6, 8);
        const t = { id: "x", n: "Test road", km: 60, grade: 2, dirtPct: 80, season: "Jun-Sep" };
        const M = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], k = new Date().getMonth();
        const html = T.cardOf({ ...t, season: `${M[(k + 2) % 12]}-${M[(k + 4) % 12]}` });   // months that leave today out, whenever this runs
        const lead = html.indexOf("data-offseason"), fit = html.indexOf("Within your bike");
        return { dec: T.offSeason(t, dec), jul: T.offSeason(t, jul), wrap: T.offSeason({ season: "Nov-Mar" }, dec), wrapOut: T.offSeason({ season: "Nov-Mar" }, jul), none: T.offSeason({}, dec),
          lead, fit, green: /mt-warn ok/.test(html) };
      });
      if (!r.dec || r.jul || r.wrap || !r.wrapOut || r.none) throw new Error(`the season check is off: ${JSON.stringify(r)}`);
      if (r.lead < 0) throw new Error("a route outside its months has no season line on its card");
      if (r.fit >= 0 && r.fit < r.lead) throw new Error("the grade line comes before the season line");
      if (r.green) throw new Error("a route outside its months still shows a green line");
    }, 0);
    // Fable ADV review 2026-12-08: a route was named "Pemberton to Area A (Upper Bridge River Valley)" (a regional
    // district's electoral area read as a town), and cards said "your Mid ADV" for a bike nobody had set up.
    await step(p, sport, "Route names and the bike's words", async () => {
      const r = await page.evaluate(() => { const T = window.tfMoto.trip; return { a: T.placeWord("Area A (Upper Bridge River Valley)"), b: T.placeWord("Electoral Area C"), c: T.placeWord("Squamish-Lillooet Regional District"), d: T.placeWord("Pemberton"), w: T.whose(), mine: !!T.myBike() }; });
      if (r.a !== "Upper Bridge River Valley" || r.b || r.c || r.d !== "Pemberton") throw new Error(`a district area is read as a town: ${JSON.stringify(r)}`);
      if (!r.mine && /^your /.test(r.w)) throw new Error(`with no bike set up the card says "${r.w}"`);
    }, 0);
    // Same review: a closure line named a road by its bare number ("R06128 402-1: heavily degraded"), and a typed loop
    // asked the risk note only after its 13 s search.
    await step(p, sport, "Closure lines name a numbered forest road", async () => {
      const r = await page.evaluate(() => { const T = window.tfMoto.trip; return [T.roadWord("R06128 402-1"), T.roadWord("hurley river fsr"), T.roadWord(""), T.roadWord("9000 rd")]; });
      if (r[0] !== "Forest road R06128 402-1" || r[1] !== "Hurley River FSR" || r[2] !== "A forest road") throw new Error(`road names read wrong: ${JSON.stringify(r)}`);
    }, 0);
    await step(p, sport, "Dirt today: three weather models, named", async () => {
      const asked = [];
      const on = (q) => { const u = q.url(); if (/api\.open-meteo\.com\/v1\/forecast/.test(u) && /soil_moisture_0_to_1cm/.test(u)) asked.push(u); };
      page.on("request", on);
      const hours = Array.from({ length: 120 }, (_, i) => new Date(Date.now() - 72 * 3600e3 + i * 3600e3).toISOString().slice(0, 13) + ":00");
      const fill = (v) => hours.map(() => v);
      await page.route("**/api.open-meteo.com/v1/forecast?*soil_moisture_0_to_1cm*", (rt) => {
        const three = /models=/.test(rt.request().url()), H = { time: hours };
        for (const k of ["precipitation", "soil_moisture_0_to_1cm", "snow_depth", "temperature_2m"]) {
          const v = k === "temperature_2m" ? 12 : k === "soil_moisture_0_to_1cm" ? 0.2 : 0;
          if (three) for (const m of ["gem_seamless", "ecmwf_ifs025", "gfs_seamless"]) H[`${k}_${m}`] = fill(v); else H[k] = fill(v);
        }
        return rt.fulfill({ json: { latitude: 50.1, longitude: -122.9, elevation: 600, timezone: "GMT", utc_offset_seconds: 0, hourly: H } });
      });
      try {
        await page.evaluate(() => { document.querySelector("#tabbar [data-nav=moto]")?.click(); window.dispatchEvent(new Event("tf:sport")); });   // Moto shown again: the card is read again
        await page.waitForFunction(() => /Dirt today: (No mud|Dusty|Slick|Muddy|Snow)/.test(document.getElementById("mtNow").textContent), null, { timeout: 8000 })
          .catch(() => { throw new Error("the Dirt today card didn't fill"); });
        const txt = await page.evaluate(() => document.getElementById("mtNow").textContent);
        if (!asked.some((u) => /models=/.test(u))) throw new Error("Dirt today asked one weather model, not the three-model check");
        if (!/weather models/.test(txt) || !/GEM/.test(txt)) throw new Error(`Dirt today doesn't name its weather models: ${txt.slice(0, 160)}`);
      } finally {
        page.off("request", on);
        await page.unroute("**/api.open-meteo.com/v1/forecast?*soil_moisture_0_to_1cm*");
        await page.evaluate(() => { const m = document.querySelector("#tabbar [data-nav=map]"); if (m && m.offsetParent) m.click(); else if (window.tfSnapTo) window.tfSnapTo("peek"); });
      }
    }, 600);
  }

  // One answer per plan, and no hooks (alex 2026-12-07, Whistler, Pemberton, Gold Bridge, Lillooet loop on a computer): Mix
  // and Most dirt first drew a 336 km route over a closed road, then swapped it for the 457 to 507 km one around it ("it
  // keep changing"), and his error alert said "Route doubles back (Moto route, back, 976 m)": the exact surface walk can't
  // turn round part way along a road, so the line was matched to the map, which went on to the next corner and back.
  // The route server is answered here: through a locked gate a rider reported 2 days ago, or around it when told to; and
  // out to a point and back, where map matching adds a 900 m hook.
  if (sport === "moto") {
    await step(p, sport, "Plan a route: one answer, no hooks", async () => {
      const S = [49.76, -123.07], E = [49.76, -123.03], V = [49.775, -123.07];
      const enc = (pts) => { let out = "", la = 0, lo = 0; const one = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } out += String.fromCharCode(v + 63); };
        for (const [a, b] of pts) { const A1 = Math.round(a * 1e6), B1 = Math.round(b * 1e6); one(A1 - la); one(B1 - lo); la = A1; lo = B1; } return out; };
      const dec = (str) => { const out = []; let i = 0, la = 0, lo = 0; while (i < str.length) { for (const k of [0, 1]) { let sh = 0, r = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20); const d = r & 1 ? ~(r >> 1) : r >> 1; if (k) lo += d; else la += d; } out.push([la / 1e6, lo / 1e6]); } return out; };
      const line = (a, b, n = 20) => Array.from({ length: n + 1 }, (_, i) => [+(a[0] + ((b[0] - a[0]) * i) / n).toFixed(6), +(a[1] + ((b[1] - a[1]) * i) / n).toFixed(6)]);
      const through = line(S, E), around = [...line(S, [49.785, -123.05]), ...line([49.785, -123.05], E).slice(1)], outBack = [...line(S, V), ...line(V, S).slice(1)];
      const hook = [...line(S, V), ...line(V, [V[0] + 0.008, V[1]], 4).slice(1), ...line([V[0] + 0.008, V[1]], V, 4).slice(1), ...line(V, S).slice(1)];
      const turns = (pts) => pts.some((q, i) => { if (i < 2) return false; const a = [pts[i - 1][0] - pts[i - 2][0], pts[i - 1][1] - pts[i - 2][1]], c = [q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]];
        return a[0] * c[0] + a[1] * c[1] < -0.9 * Math.hypot(...a) * Math.hypot(...c); });   // turns round on itself
      const edges = (n) => [{ length: 1, surface: "paved", unpaved: false, use: "road", road_class: "secondary", names: ["Test Rd"], begin_shape_index: 0, end_shape_index: n - 1, density: 1, speed: 60 }];
      const json = (r, status, body) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
      let asked = 0;
      await page.route("https://valhalla1.openstreetmap.de/**", (r) => {
        const u = r.request().url(), b = JSON.parse(r.request().postData() || "{}");
        if (/\/route/.test(u)) { asked++; const pts = b.locations.length > 2 ? outBack : b.exclude_locations ? around : through; return json(r, 200, { trip: { legs: [{ shape: enc(pts), maneuvers: [] }], summary: { length: 4, time: 300 } } }); }
        if (/trace_attributes/.test(u)) {
          const pts = dec(b.encoded_polyline);
          if (b.shape_match === "edge_walk") return turns(pts) ? json(r, 400, { error: "edge_walk algorithm failed" }) : json(r, 200, { edges: edges(pts.length) });
          const m = turns(pts) ? hook : pts;   // map matching goes on to the next corner and back
          return json(r, 200, { edges: edges(m.length), shape: enc(m) });
        }
        return json(r, 200, {});
      });
      const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
      await page.route(/\/rest\/v1\/road_reports/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: 1, user_id: "a", kind: "gate", lat: 49.76, lon: -123.05, road_name: "Test Rd", note: null, created_at: ago(2) }]) }));
      try {
        const got = await page.evaluate(async ([S, E, V]) => {
          const risk = window.tfRiskOk, drawn = [], back = [];
          window.tfRiskOk = async () => true;
          const onCard = (e) => { if (e.detail && e.detail.kind === "route" && e.detail.item && e.detail.item.line) { const l = e.detail.item.line; if (!drawn.length || drawn[drawn.length - 1] !== l) drawn.push(l); } };
          const onBack = (e) => back.push(e.detail && e.detail.msg);
          addEventListener("tf:moto-card", onCard); addEventListener("tf:route-back", onBack);
          try {
            // Within 2 s of asking, the card says what it's doing (alex's 2-second rule), with no line drawn that could be swapped.
            const pr = window.tfMoto.trip.planAsk({ style: "mix", pts: [{ ll: S }, { ll: E }] }), t0 = performance.now();
            let says = null;
            while (performance.now() - t0 < 2000 && !says) { const t = document.getElementById("mtRoute").textContent; if (/checking closures|checking the new way/i.test(t)) says = Math.round(performance.now() - t0); else await new Promise((ok) => setTimeout(ok, 30)); }
            await pr;
            const first = drawn.map((l) => Math.max(...l.map((q) => q[0])));
            const went = /Went around/.test(document.getElementById("mtRoute").textContent);
            drawn.length = 0;
            await window.tfMoto.trip.planAsk({ style: "mix", pts: [{ ll: S }, { ll: V }, { ll: [S[0], S[1] + 0.0005] }] });
            const x = window.tfMoto.trip.routeItem();
            return { says, first, went, top: x ? Math.max(...x.ls[0].map((q) => q[0])) : null, back };
          } finally { window.tfRiskOk = risk; removeEventListener("tf:moto-card", onCard); removeEventListener("tf:route-back", onBack); document.querySelector("#mtRoute .mt-x") && document.querySelector("#mtRoute .mt-x").click(); }
        }, [S, E, V]);
        if (!asked) throw new Error("Plan a route never asked the route server");
        if (!got.first.length) throw new Error("no route was drawn");
        if (got.says == null) throw new Error("for 2 s the card didn't say it was checking the route (2-second rule)");
        if (got.first.some((t) => t < 49.78)) throw new Error(`a route through the reported locked gate was drawn first, then swapped (${got.first.length} routes drawn): it should show once, already around it`);
        if (!got.went) throw new Error("the card doesn't say the route went around the reported gate");
        if (got.top == null || got.top > V[0] + 0.0005) throw new Error(`the route to a point and back has a hook past the point (reaches ${got.top}, point at ${V[0]})`);
        if (got.back.length) throw new Error(`doubles back: ${got.back.join("; ")}`);
      } finally {
        await page.unroute("https://valhalla1.openstreetmap.de/**").catch(() => {});
        await page.unroute(/\/rest\/v1\/road_reports/).catch(() => {});
        await page.unroute(/\/live\/road-notes\.json/).catch(() => {});
        await page.evaluate(() => { const m = document.querySelector("#tabbar [data-nav=map]"); if (m && m.offsetParent) m.click(); else if (window.tfSnapTo) window.tfSnapTo("peek"); });   // back to the map
      }
    }, 600);
  }

  if (!desk) {
    // The bottom bar's tabs this sport shows (Map, the sport's own Find/Routes/Hunt/Fish/Roads, Ride, Saved, More).
    const tabs = await page.$$eval("#tabbar button[data-nav]", (bs) => bs.filter((b) => b.offsetParent && getComputedStyle(b).display !== "none")
      .map((b) => ({ nav: b.dataset.nav, label: b.textContent.trim() })));
    if (!tabs.length) note(p, sport, "Bottom bar", false, "no tabs showing in the bottom bar");
    for (const t of tabs.filter((t) => t.nav !== "map")) {
      await step(p, sport, `Tab ${t.label}`, () => tap(page, `#tabbar [data-nav=${t.nav}]`));
      await back(page);
      await wait(500);
    }

    // The Map tab is just the map (alex 2026-12-06: search, quick buttons and Today belong on the sport's own tab): the
    // sheet is only its handle, and tapping the handle opens the sport's tab.
    await step(p, sport, "Map tab: just the map", async () => {
      await tap(page, "#tabbar [data-nav=map]");
      await wait(600);
      const h = await page.evaluate(() => { const r = document.getElementById("panel").getBoundingClientRect(), t = document.getElementById("tabbar").getBoundingClientRect(); return Math.round(t.top - r.top); });
      if (h > 44) throw new Error(`the map's sheet shows ${h} px above the tabs, not just its handle`);
      if (await page.locator("#peekSearch").isVisible()) throw new Error("the search box shows on the Map tab");
      // A trail's details lowered to the bottom and closed: back to the bar, not the old search sheet (code review 2026-12-07).
      await page.evaluate(() => { document.getElementById("panel").classList.add("detail-open"); window.tfSnapTo("peek"); });
      await wait(300);
      await page.evaluate(() => document.getElementById("panel").classList.remove("detail-open"));
      await wait(400);
      if (await page.locator("#peekSearch").isVisible()) throw new Error("the search box shows on the Map tab after closing a trail's details");
      await page.evaluate(() => document.getElementById("sheetToggle").click());
      await page.waitForFunction(() => { const c = document.querySelector("#tabbar [aria-current=true]"); return c && !["map", "ride", "saved", "more"].includes(c.dataset.nav); }, null, { timeout: 5000 });
    });
    await back(page);
    await wait(500);

    // Offline maps from the Saved tab, no route needed (alex, 2026-10-31).
    if (tabs.some((t) => t.nav === "saved")) {
      await step(p, sport, "Saved → Offline maps", async () => {
        await tap(page, "#tabbar [data-nav=saved]");
        await tap(page, '#hub [data-hub="offline"]');
        await page.waitForSelector(".offline-card:not([hidden])", { state: "visible", timeout: 5000 });
      });
      await tap(page, ".offline-card [data-x]").catch(() => page.keyboard.press("Escape"));
      await back(page);
      await wait(500);
    }

    // Every sport's Record page laid out like MTB's Ride (alex 2026-12-06): the sport's own Trips row opens its trip card
    // (Bike trips, Cabin trips, Hike trips, Moto trips, Hunting trips, Fishing trips).
    const tripRow = { mtb: ["biketrip", "#bkTrip"], ski: ["trips", "#skTrip"], hike: ["trips", "#hkTrip"], moto: ["trips", "#mtTripCard"], hunt: ["trips", "#hnTrip"], fish: ["trips", "#fsTrip"] }[sport];
    if (tripRow && tabs.some((t) => t.nav === "ride")) {
      await step(p, sport, "Record → Trips", async () => {
        await tap(page, "#tabbar [data-nav=ride]");
        await tap(page, `#hub [data-hub="${tripRow[0]}"]`);
        await page.waitForSelector(`${tripRow[1]}:not([hidden])`, { state: "visible", timeout: 10_000 });
      });
      // MTB review 2026-12-10 (U11, alex picked "Yes, tidy it"): Bike trips showed two titles (page bar + card header with
      // its own ✕) and two ways back, and ← Ride left the card open under the Ride page. Now one title, one way back.
      if (sport === "mtb") await step(p, sport, "Bike trips: one title, one way back", async () => {
        const got = await page.evaluate(() => {
          const c = document.getElementById("bkTrip"), head = c && c.firstElementChild;
          return { head: !!(head && head.offsetParent), title: (document.getElementById("navTitle") || {}).textContent || "" };
        });
        if (got.head) throw new Error("the card's own header (title + ✕) still shows");
        if (!/Bike trips/.test(got.title)) throw new Error(`the page title is "${got.title}"`);
        await tap(page, "#navBack");
        await wait(400);
        if (await page.evaluate(() => { const c = document.getElementById("bkTrip"); return !!(c && !c.hidden && c.offsetParent); })) throw new Error("← Ride left the Bike trips card open");
        await tap(page, "#tabbar [data-nav=ride]");
        await tap(page, `#hub [data-hub="${tripRow[0]}"]`);
        await page.waitForSelector(`${tripRow[1]}:not([hidden])`, { state: "visible", timeout: 10_000 });
      });
      await page.evaluate((k) => { const T = window.tfTrips && window.tfTrips[k]; if (T && T.close) T.close(); }, { mtb: "bike", ski: "ski", hike: "hike", moto: "moto", hunt: "hunt", fish: "fish" }[sport]);
      await back(page);
      await wait(500);
    }

    // More › Tutorials (tutorials.js, alex 2026-11-11): the list of videos opens; no video loads until one is tapped.
    // Each sport lists its own videos (2026-11-21), so it's tried in the sports that have one.
    if (tabs.some((t) => t.nav === "more") && await page.evaluate(() => !!(window.tfTutorials && (window.tfTutorials.hasFor ? window.tfTutorials.hasFor() : window.tfTutorials.list.length)))) {
      await step(p, sport, "More → Tutorials", async () => {
        await tap(page, "#tabbar [data-nav=more]");
        await tap(page, '#hub [data-hub="tutorials"]');
        await page.waitForSelector("dialog.tut[open] .tut-row", { state: "visible", timeout: 5000 });
      });
      await page.keyboard.press("Escape").catch(() => {});
      await back(page);
      await wait(500);
    }
  } else {
    // A computer: the sport's own page is in the side panel (the phone's sport tab), and ☰ Menu holds the phone's Ride,
    // Saved and More tabs in one list.
    await step(p, sport, "Side panel shows the sport's own page", async () => {
      const sel = sport === "mtb" ? "#trailQ" : `#${{ ski: "ski", hunt: "hunt", fish: "fish", moto: "moto", hike: "hike" }[sport]}Pane`;
      await page.waitForSelector(sel, { state: "visible", timeout: 10_000 });
      const w = await page.evaluate(() => { const a = document.querySelector("aside"); return a ? Math.round(a.getBoundingClientRect().width) : 0; });
      if (w < 200) throw new Error(`the side panel is ${w} px wide`);
    });
    // MTB review 2026-12-09 (U7, alex picked "Yes, same as phone"): the computer's panel opened on the New trails form
    // while the phone opens on Trails. Now it is the phone's Trails page; New trails opens the form under ← Trails.
    if (sport === "mtb") await step(p, sport, "Side panel: Trails page as on the phone (New trails, ← Trails)", async () => {
      await page.waitForSelector('#hub [data-hub="search"]', { state: "visible", timeout: 5000 });
      if (await page.evaluate(() => { const f = document.getElementById("findBtn"); return !!(f && f.offsetParent); })) throw new Error("the New trails form shows under the Trails page");
      if (!(await page.$('#hub [data-hub="today"]'))) throw new Error("no Where to ride today row");
      await tap(page, '#hub [data-hub="search"]');
      await page.waitForSelector("#findBtn", { state: "visible", timeout: 5000 });
      await page.waitForSelector("#deskBack", { state: "visible", timeout: 3000 });
      await tap(page, "#deskBack");
      await page.waitForSelector('#hub [data-hub="search"]', { state: "visible", timeout: 3000 });
    });
    await step(p, sport, "☰ Menu (Ride, Saved, More)", async () => {
      await tap(page, "#deskMenuBtn");
      await page.waitForSelector("#deskMenu:not([hidden]) .hub-card", { state: "visible", timeout: 5000 });
      const n = await page.$$eval("#deskMenu .hub-card", (c) => c.length);
      if (n < 4) throw new Error(`the menu shows only ${n} buttons`);
      // The menu stays inside the window (it opens under its button).
      const off = await page.evaluate(() => { const r = document.getElementById("deskMenu").getBoundingClientRect(); return r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || r.left < -1; });
      if (off) throw new Error("the menu goes past the edge of the window");
    });
    await page.keyboard.press("Escape").catch(() => {});
    await wait(300);
    // Offline maps from ☰ Menu, as from the phone's Saved tab (alex, 2026-10-31).
    await step(p, sport, "☰ Menu → Offline maps", async () => {
      await tap(page, "#deskMenuBtn");
      await tap(page, '#deskMenu [data-hub="offline"]');
      await page.waitForSelector(".offline-card:not([hidden])", { state: "visible", timeout: 5000 });
    });
    await tap(page, ".offline-card [data-x]").catch(() => page.keyboard.press("Escape"));
    await wait(500);
    if (await page.evaluate(() => !!(window.tfTutorials && (window.tfTutorials.hasFor ? window.tfTutorials.hasFor() : window.tfTutorials.list.length)))) {
      await step(p, sport, "☰ Menu → Tutorials", async () => {
        await tap(page, "#deskMenuBtn");
        await tap(page, '#deskMenu [data-hub="tutorials"]');
        await page.waitForSelector("dialog.tut[open] .tut-row", { state: "visible", timeout: 5000 });
      });
      await page.keyboard.press("Escape").catch(() => {});
      await wait(500);
    }
    await step(p, sport, "How it works (opens, Got it closes)", async () => {
      await tap(page, "#aboutBtn");
      await page.waitForSelector("#about:not([hidden])", { state: "visible", timeout: 5000 });
      await tap(page, "#aboutClose");
      await page.waitForSelector("#about", { state: "hidden", timeout: 3000 });
    });
    await page.evaluate(() => { const a = document.getElementById("about"); if (a && !a.hidden) a.hidden = true; });   // so a failure above doesn't fail the next steps too
    await wait(300);
  }

  // Adding a point or a catch (ski-points.js): the "Tap the map where..." bar must sit clear of the iPhone's time and
  // battery and of the map buttons (alex found it under both, fixed in #1070; the layout check reads it here). After
  // the tabs: picking lowers the sport's sheet, as it should. Its own bar: Hunting's measure bars and Guide me here
  // use the same look.
  const PICK_BAR = ".sp-banner:not(.hn-meas):not(.sp-guide)";
  if (!desk && await page.evaluate(() => !!(window.tfPoints && window.tfPoints.add))) {
    await step(p, sport, "Add a point: the tap-the-map bar", async () => {
      await page.evaluate(() => window.tfPoints.addCatch && document.body.classList.contains("sport-fish") ? window.tfPoints.addCatch() : window.tfPoints.add());
      await page.locator(PICK_BAR).waitFor({ state: "visible", timeout: 12_000 });
    }, 800);
    // Cancel ends the picking (Escape doesn't): if the bar stays, the next steps would fail for the wrong reason.
    await page.locator(`${PICK_BAR} [data-a=x]`).click({ timeout: 3000, force: true }).catch(() => {});
    if (!(await page.locator(PICK_BAR).waitFor({ state: "detached", timeout: 3000 }).then(() => true, () => false)))
      note(p, sport, "Add a point: Cancel closes the tap-the-map bar", false, "the bar stayed after Cancel");
    await wait(300);
  }

  // Plan a tour's bar (Skiing): its typed-plan box was cut off on a phone ("Or type your plan: start at…, ski…, fi",
  // Skiing feature review 2026-12-01); the layout check reads its hint here.
  if (!desk && sport === "ski") {
    await step(p, sport, "Plan a tour: the plan bar", async () => {
      // Escape first: a route left selected would start a plan from it (no typed-plan box to read).
      await page.keyboard.press("Escape").catch(() => {});
      await page.evaluate(() => document.getElementById("skPlanBtn").click());
      await page.locator(".sk-planbar").first().waitFor({ state: "visible", timeout: 8000 });
    }, 800);
    await page.evaluate(() => { const b = document.getElementById("skPlanBtn"); if (b && b.getAttribute("aria-pressed") === "true") b.click(); }).catch(() => {});
    await wait(500);
  }

  // Open a GPX or KML file as a ski tour (Outmap comparison 2026-12-10: riders bring tours from guides, friends and
  // other apps). A KML out-and-back (up a skin track, down the same way) opens as a kept tour with its whole line,
  // the way down not cut; a GeoJSON file with two lines asks which one; a file that is none of these says so. 2 s at most.
  if (sport === "ski") {
    await step(p, sport, "Open a GPX or KML file as a tour", async () => {
      const up = Array.from({ length: 80 }, (_, i) => [+(50.08 + i * 0.0004).toFixed(6), +(-122.92 + i * 0.0003).toFixed(6)]);
      const both = [...up, ...up.slice(0, -1).reverse()];
      const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><Placemark><name>Test ridge lap</name><LineString><coordinates>${both.map(([a, b]) => `${b},${a},1500`).join(" ")}</coordinates></LineString></Placemark></Document></kml>`;
      const geo = JSON.stringify({ type: "FeatureCollection", features: [["Option A", 0], ["Option B", 0.01]].map(([n, d]) => ({ type: "Feature", properties: { name: n }, geometry: { type: "LineString", coordinates: up.map(([a, b]) => [b + d, a]) } })) });
      const openFile = async (name, text) => {
        await page.evaluate(() => window.tfSki.tours());
        await page.locator("#skTours .sk-file input").setInputFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(text) });
      };
      const toast = () => page.evaluate(() => [...document.querySelectorAll(".toast, #toast, [role=status]")].map((e) => e.textContent).join(" "));
      await openFile("notes.gpx", "<html><body>hello</body></html>");
      await page.waitForFunction(() => /couldn't be read as a GPX/.test(document.body.textContent), null, { timeout: 5000 })
        .catch(async () => { throw new Error(`a file that isn't a tour didn't say so (${await toast()})`); });
      // Timed from the moment the file is picked. When the tours box is drawn again while the file is being handed
      // over, the picker's "change" never reaches the document (the box it was in is gone) though the app reads the
      // file: the clock then starts just before the hand-over, not at the page's start (computer check 2026-12-11:
      // "the KML tour took 90258 ms to open" in a step that lasted 2 s).
      await page.evaluate(() => window.tfSki.tours());
      await page.evaluate(() => { window.__tourT0 = performance.now(); document.addEventListener("change", () => { window.__tourT0 = performance.now(); }, { capture: true, once: true }); });
      await page.locator("#skTours .sk-file input").setInputFiles({ name: "ridge.kml", mimeType: "application/octet-stream", buffer: Buffer.from(kml) });
      await page.waitForFunction(() => (JSON.parse(localStorage.getItem("tf:skiTours") || "[]")[0] || {}).n === "Test ridge lap", null, { timeout: 5000 })
        .catch(() => { throw new Error("the KML file wasn't kept as a tour"); });
      const ms = await page.evaluate(() => Math.round(performance.now() - window.__tourT0));
      if (ms > 2000) throw new Error(`the KML tour took ${ms} ms to open (2 s at most)`);
      const kept = await page.evaluate(() => { const t = JSON.parse(localStorage.getItem("tf:skiTours"))[0], v = t.pts[1][2] && t.pts[1][2].via; return v ? { n: v.length, end: v[v.length - 1] } : null; });
      if (!kept || kept.n < 100) throw new Error(`the tour's line was cut (${kept ? kept.n : 0} points of ${both.length})`);
      if (Math.abs(kept.end[0] - 50.08) > 0.001) throw new Error("the way down the same track was cut off");
      await openFile("options.geojson", geo);
      await page.waitForFunction(() => /Option B/.test((document.querySelector("#skTours .sk-pick") || {}).textContent || ""), null, { timeout: 5000 })
        .catch(() => { throw new Error("a file with two lines didn't ask which one"); });
      await page.evaluate(() => { window.confirm = () => true; document.querySelector('#skTours [data-line="1"]').click(); });
      await page.waitForFunction(() => (JSON.parse(localStorage.getItem("tf:skiTours") || "[]")[0] || {}).n === "Option B", null, { timeout: 5000 })
        .catch(() => { throw new Error("the picked line wasn't opened as a tour"); });
      // Back as before the step: no tour on the map, none kept, the sheet down.
      await page.evaluate(() => { window.confirm = () => true; const c = document.getElementById("skPlanClear"); c && c.click(); localStorage.removeItem("tf:skiTours"); localStorage.removeItem("tf:skiPlanTour");
        const m = document.querySelector("#tabbar [data-nav=map]"); if (m && m.offsetParent) m.click(); else if (window.tfSnapTo) window.tfSnapTo("peek"); });
    }, 600);
  }

  // Skiing bug hunt 2026-12-10 (G4): the Less exposed way and the tour card. Each step is something the hunt saw:
  //  - one failed height tile drew a way straight through it, rated "100% under 30°", on real 35°+ ground (unknown
  //    heights counted as 0 m, so flat); with no terrain at all the card said "Couldn't find a way… cliffs or open
  //    water" and the tour card stayed on "Working out heights and slopes…" for good;
  //  - with tomorrow picked on the map the tour card said "Avalanche danger today:" over tomorrow's ratings, and its
  //    steps' climbs were bare metres on a device set to miles and feet;
  //  - Undo after opening another saved tour saved the old points over the newer tour; "Tour saved" showed when the
  //    device's storage was full; a kept tours list that isn't a list took the tour card down.
  if (sport === "ski") {
    await step(p, sport, "Less exposed way: unknown heights are never flat ground", async () => {
      const r = await page.evaluate(async () => {
        await window.tfSki.trip.loadJs("fish-route"); await window.tfSki.trip.loadJs("ski-route");
        const R = window.tfSkiRoute, FR = window.tfFishRoute;
        if (!R || !R._cost || !FR || !FR._grid) return { err: "the route finder's test hooks are missing" };
        // A 35° slope, 24 x 24 cells of 10 m, with a mapped trail on every cell (as the ski runs the way went along);
        // the heights of columns 10 to 13 didn't load.
        const W = 24, H = 24, N = W * H, cm = 10, k = Math.tan((35 * Math.PI) / 180);
        const g = { W, H, cellM: cm, hasH: true, h: new Float32Array(N), grad: new Float32Array(N), line: new Uint8Array(N).fill(FR._grid.L_PATH), flag: new Uint8Array(N), ground: new Uint8Array(N).fill(2) };
        for (let i = 0; i < N; i++) { const c = i % W; g.h[i] = c >= 10 && c <= 13 ? NaN : 1500 + c * cm * k; }
        await R._prep(g, { r: { alp: 3, tln: 3, btl: 3 }, mask: {}, bands: { lo: 1000, hi: 2000 } });
        const cost = R._cost(FR), at = (c) => 12 * W + c;
        const none = { ...g, hasH: false, h: new Float32Array(N).fill(NaN) };
        await R._prep(none, { r: { alp: 3, tln: 3, btl: 3 }, mask: {}, bands: { lo: 1000, hi: 2000 } });
        return { inGap: cost(g, at(11), at(12), cm), intoGap: cost(g, at(9), at(10), cm), beside: cost(g, at(8), at(9), cm), known: cost(g, at(4), at(5), cm), deg: Math.round(g.sk.deg[at(4)]), noHeights: cost(none, at(4), at(5), cm) };
      });
      if (r.err) throw new Error(r.err);
      if (r.inGap !== Infinity || r.intoGap !== Infinity || r.beside !== Infinity) throw new Error(`ground with no height can be crossed (cost inside ${r.inGap}, into it ${r.intoGap}, beside it ${r.beside}): it must be impassable, never flat`);
      if (r.noHeights !== Infinity) throw new Error(`with no heights at all a step still costs ${r.noHeights}: a way would be drawn as flat ground`);
      if (!(r.known > 0 && r.known < Infinity) || r.deg !== 35) throw new Error(`known ground reads wrong: cost ${r.known}, slope ${r.deg}° (35° made)`);
      // No terrain at all (no connection): the card says so with Try again, for the heights and for the way.
      const noDem = (x) => x.abort();
      await page.route(/elevation-tiles-prod\/terrarium/, noDem);
      try {
        // Ground far from every other step (the north Rockies): a height tile is also cut from one up to 3 zooms out, so
        // a wide tile an earlier step's map view had read near Whistler gave this step its heights on GitHub
        // (2026-12-11: "top 1,950 m" from the stand-in terrain, with the terrain cut off).
        await page.evaluate(() => { window.confirm = () => true; const m = window.tfLeaflet; window.__g4view = [m.getCenter(), m.getZoom()]; window.tfSki.trip.planSet([[54.0512, -120.2488], [54.0431, -120.2402]]); });
        // The Less exposed way can be on already here (kept from a step before, as at computer size on GitHub 2026-12-11):
        // then its own "Couldn't get the terrain" line stands in for the heights line, by design. Off first, so the
        // heights line is the one checked, then on.
        await page.waitForSelector("#skSafeBtn", { timeout: 8000 });
        if (await page.evaluate(() => document.getElementById("skSafeBtn").getAttribute("aria-pressed") === "true")) { await page.evaluate(() => document.getElementById("skSafeBtn").click()); await page.waitForFunction(() => document.getElementById("skSafeBtn") && document.getElementById("skSafeBtn").getAttribute("aria-pressed") === "false", null, { timeout: 8000 }); }
        await page.waitForFunction(() => /Couldn't get the heights here/.test(document.getElementById("skPlan").textContent) && !!document.getElementById("skPlanRetryH"), null, { timeout: 15000 })
          .catch(async () => { throw new Error(`with no terrain the tour card never said so: "${await page.evaluate(() => document.getElementById("skPlan").textContent.replace(/\s+/g, " ").slice(0, 160))}"`); });
        await page.evaluate(() => document.getElementById("skSafeBtn").click());
        await page.waitForFunction(() => { const c = document.getElementById("skPlan"); return !c.querySelector(".sk-safe-wait") && !!c.querySelector(".sk-safe p, .sk-safe .sk-warn"); }, null, { timeout: 30000 });
        const t = await page.evaluate(() => document.getElementById("skPlan").textContent.replace(/\s+/g, " "));
        // (a High or Extreme day draws no way at all: nothing to check then)
        if (!/No route drawn/.test(t) && (!/Couldn't get the terrain for this area/.test(t) || !(await page.evaluate(() => !!document.querySelector("#skPlan .sk-safe #skSafeAgain"))))) throw new Error(`with no terrain the Less exposed way didn't say so with Try again: "${t.slice(0, 200)}"`);
      } finally { await page.unroute(/elevation-tiles-prod\/terrarium/, noDem); }
      // The terrain is back (the stand-in's flat ground at 1,950 m, as the steps above): Try again finds the heights.
      const flatPng = Buffer.from(await page.evaluate(() => { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d"); x.fillStyle = "rgb(135,158,0)"; x.fillRect(0, 0, 1, 1); return c.toDataURL("image/png").split(",")[1]; }), "base64");
      const flatDem = (x) => x.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: flatPng });
      await page.route(/elevation-tiles-prod\/terrarium/, flatDem);
      await page.evaluate(() => { document.getElementById("skSafeBtn").click(); const b = document.getElementById("skPlanRetryH"); if (b) b.click(); });
      await page.waitForFunction(() => /Steepest \d+°/.test(document.getElementById("skPlan").textContent), null, { timeout: 15000 }).catch(() => { throw new Error("Try again didn't bring the tour's heights once the terrain was back"); });
      await page.unroute(/elevation-tiles-prod\/terrarium/, flatDem);
      if (!(await page.evaluate(() => !!document.querySelector("#skPlan .tf-risk-line")))) throw new Error("no risk line (risk.js tfRiskLine) on the tour card");
    }, 400);
    await step(p, sport, "Saved tours: Undo, a full device, a broken list", async () => {
      const ids = await page.evaluate(async () => {
        const S = window.tfSki.trip, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        window.confirm = () => true;
        localStorage.removeItem("tf:skiTours");
        S.planSet([[50.0612, -122.9488], [50.0531, -122.9402]]); await sleep(150);   // tour A, kept
        S.planSet([[50.071, -122.961], [50.076, -122.951]]); await sleep(150);       // tour B, kept and on the map
        const t = JSON.parse(localStorage.getItem("tf:skiTours") || "[]");
        if (t.length !== 2) return { err: `${t.length} tours kept after making two` };
        S.editTour(t[1].id); await sleep(150);                                        // A opened to edit
        document.querySelector(".sk-planbar [data-p=undo]").click(); await sleep(150);   // Undo: B's points are back
        document.querySelector(".sk-planbar [data-p=done]").click(); await sleep(300);
        const u = JSON.parse(localStorage.getItem("tf:skiTours") || "[]"), of = (id) => JSON.stringify((u.find((x) => x.id === id) || {}).pts);
        return { a: of(t[1].id) === JSON.stringify(t[1].pts), b: of(t[0].id) === JSON.stringify(t[0].pts), n: u.length };
      });
      if (ids.err) throw new Error(ids.err);
      if (!ids.a || !ids.b || ids.n !== 2) throw new Error(`Undo after opening a saved tour changed the saved tours (first intact: ${ids.a}, second intact: ${ids.b}, ${ids.n} kept)`);
      const r = await page.evaluate(async () => {
        const S = window.tfSki.trip, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), toasts = [], toast = window.tfToast, set = Storage.prototype.setItem;
        window.tfToast = (t) => { toasts.push(String(t)); };
        localStorage.removeItem("tf:skiTours"); localStorage.removeItem("tf:skiPlanTour");
        Storage.prototype.setItem = function (k) { if (k === "tf:skiTours") throw new DOMException("full", "QuotaExceededError"); return set.apply(this, arguments); };
        let card = "", bad = "";
        try { S.planSet([[50.081, -122.961], [50.086, -122.951]]); await sleep(300); card = document.getElementById("skPlan").textContent; }
        finally { Storage.prototype.setItem = set; window.tfToast = toast; }
        // A kept list that isn't a list (a bad sync): the card and Saved tours still draw.
        localStorage.setItem("tf:skiTours", '{"a":1}');
        try { document.getElementById("skPlanBtn").click(); document.getElementById("skPlanBtn").click(); await sleep(200); } catch (e) { bad = String(e.message || e); }
        localStorage.setItem("tf:skiTours", "[null,{\"id\":\"x\"}]");
        try { document.getElementById("skPlanBtn").click(); document.getElementById("skPlanBtn").click(); await sleep(200); } catch (e) { bad = bad || String(e.message || e); }
        const shown = !document.getElementById("skPlan").hidden && /Your planned tour/.test(document.getElementById("skPlan").textContent);
        localStorage.removeItem("tf:skiTours");
        return { toasts, saved: /Saved as/.test(card), bad, shown };
      });
      if (r.toasts.some((t) => /^Tour saved/.test(t)) || r.saved || !r.toasts.some((t) => /Couldn't save this tour/.test(t))) throw new Error(`a tour that couldn't be kept (storage full) still said saved: ${r.toasts.join(" / ") || "no message"}${r.saved ? " (card: Saved as…)" : ""}`);
      if (r.bad || !r.shown) throw new Error(`a kept tours list that isn't a list broke the tour card: ${r.bad || "the card is gone"}`);
      // Back as before the step: no tour on the map, none kept, the sheet down.
      await page.evaluate(() => { window.confirm = () => true; const c = document.getElementById("skPlanClear"); c && c.click(); localStorage.removeItem("tf:skiTours"); localStorage.removeItem("tf:skiPlanTour");
        const v = window.__g4view; if (v) window.tfLeaflet.setView(v[0], v[1], { animate: false });
        const m = document.querySelector("#tabbar [data-nav=map]"); if (m && m.offsetParent) m.click(); else if (window.tfSnapTo) window.tfSnapTo("peek"); });
    }, 600);
    if (!desk) await step(p, sport, "Tour card: the day its ratings are for, climbs in feet", async () => {
      // A way kept from earlier today whose ratings are for another day (the day picked on the map), on a device set
      // to miles and feet: the card as it opens.
      const pts = [[50.0612, -122.9488], [50.0531, -122.9402]], mid = [50.057, -122.9445];
      const path = { key: JSON.stringify(pts), level: "balanced", line: pts, from: "pts", park: "", at: Date.now(), alts: [], safe: [], straight: { total: 1100, steep: 0 },
        stats: { total: 1100, ok: 900, mid: 0, steep: 200, hit: 200, maxDeg: 33, sec: 1800, steepSec: 300 }, weigh: { s30: 4, s35: 9, side35: 13 },
        legs: [{ m: 1100, up: 120, down: 0, steep: 200, straight: { total: 1100, steep: 0 }, steps: [{ kind: "off", name: "", m: 1100, up: 120, down: 0, worst: "steep", hzM: 200, safeWorst: "ok", maxDeg: 33, at: pts[0], mid }] }],
        runs: [{ cls: "ok", m: 900, at0: 0, at1: 900, pts: [pts[0], mid], mid: pts[0], maxDeg: 12, band: 1, asp: 0, hit: false, src: null }, { cls: "steep", m: 200, at0: 900, at1: 1100, pts: [mid, pts[1]], mid, maxDeg: 33, band: 1, asp: 0, hit: true, src: null }],
        av: { r: { alp: 3, tln: 2, btl: 1 }, mask: {}, bands: { lo: 1500, hi: 1900 }, title: "Test area", day: "Saturday", date: "2099-01-03", example: false, probs: [{ type: "Storm slab", aspects: ["n", "ne"], elevations: ["alp"] }] } };
      const pg = await p.ctx.newPage();
      await pg.addInitScript((o) => { try { localStorage.setItem("tf:units", JSON.stringify("imperial")); localStorage.setItem("tf-admin", "1"); localStorage.setItem("tf:sport", JSON.stringify("ski"));
        localStorage.setItem("tf:skiPlan", JSON.stringify(o.pts)); localStorage.setItem("tf:skiSafe", "true"); localStorage.setItem("tf:skiPlanPath", JSON.stringify(o.path)); } catch {} }, { pts, path });
      let t = "";
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => !!document.querySelector("#skPlan .sk-safe .ss-list"), null, { timeout: 30_000 });
        t = await pg.evaluate(() => document.getElementById("skPlan").textContent.replace(/\s+/g, " "));
      } finally { await pg.close().catch(() => {}); await page.evaluate(() => { try { for (const k of ["tf:units", "tf-admin", "tf:skiPlan", "tf:skiSafe", "tf:skiPlanPath"]) localStorage.removeItem(k); localStorage.setItem("tf:sport", JSON.stringify("ski")); } catch {} }); }
      if (!/Avalanche danger on Saturday:/.test(t)) throw new Error(`ratings for Saturday aren't named for their day: "${(t.match(/Avalanche danger[^:]*:/) || [t.slice(0, 120)])[0]}"`);
      const today = t.match(/.{0,30}(Avalanche danger today|today's problem|in today's avalanche problems|weighs it today).{0,20}/);
      if (today) throw new Error(`"today" said of another day's forecast: "${today[0]}"`);
      if (!/the forecast's problem aspects/.test(t)) throw new Error("the problem aspects line is missing from the card");
      if (!/↑\s?390 ft/.test(t) || /↑120\b/.test(t)) throw new Error(`a step's climb isn't in feet on a miles-and-feet device: "${(t.match(/.{0,30}↑.{0,14}/) || ["no climb on the step"])[0]}"`);
    }, 300);
  }

  // Trailhead notes from skiers on a Skiing parking card (Outmap comparison 2026-12-10, alex chose "Trailhead notes
  // only"): a skier's "Parking lot full" from today shows there, a rider's washout (road reports only) does not, and the
  // card fills in 2 s. Supabase is cut off here, so the step answers the reports read itself.
  if (sport === "ski") {
    await step(p, sport, "Trailhead notes from skiers on a parking card", async () => {
      const lot = await page.evaluate(async () => { const l = window.tfSki && window.tfSki.trip && window.tfSki.trip.parkingNear ? await window.tfSki.trip.parkingNear([49.7, -123.1], 400) : []; return l[0] || null; });
      if (!lot) throw new Error("no Skiing trailhead parking in the Sea to Sky to open");
      const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
      const rows = [{ id: 91, user_id: "a", kind: "lot_full", lat: lot.lat + 0.0005, lon: lot.lon, road_name: null, note: "Full by 8 am", created_at: ago(2) },
        { id: 92, user_id: "b", kind: "washout", lat: lot.lat, lon: lot.lon + 0.0005, road_name: null, note: null, created_at: ago(3) },
        { id: 93, user_id: "c", kind: "lot_full", lat: lot.lat, lon: lot.lon - 0.0005, road_name: null, note: null, created_at: ago(30) }];   // past a full lot's 1 day
      await page.route(/\/rest\/v1\/road_reports/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) }));
      // The road report sites' file answers late here (6 s): a Skiing card shows nothing from it, so the notes must not
      // wait for it (2026-12-11: this step took 2062 and 3198 ms on other pull requests' checks, because the list was
      // painted only once that file had answered too).
      await page.route(/\/live\/road-notes\.json/, (r) => { setTimeout(() => r.fulfill({ status: 200, contentType: "application/json", body: '{"roads":[]}' }).catch(() => {}), 6000); });
      try {
        // First open: the map flies to the lot and loads that area, the notes script arrives and the notes are read. Not
        // held to 2 s (that is the map's move on a busy test machine: 2.3 to 2.5 s at computer size on GitHub,
        // 2026-12-11), but the notes must be there within 5 s, before the late road file answers at 6 s. Then the card
        // is closed and opened again on a map already there, as a skier tapping a pin: that open is timed (2 s at most).
        await page.evaluate(({ lat, lon }) => window.tfSki.showHut(lat, lon), lot);
        await page.waitForFunction(() => /Parking lot full/.test((document.querySelector("#skTrailNotes .rr-list") || {}).textContent || ""), null, { timeout: 5000 })
          .catch(async () => { throw new Error(`the first parking card showed no trailhead notes within 5 s (they must not wait for the road report sites' file): ${await page.evaluate(() => (document.getElementById("skTrailNotes") || { textContent: "(no box)" }).textContent.slice(0, 200))}`); });
        await page.evaluate(() => { const x = document.querySelector("#skiPane .sk-x"); x && x.click(); });
        await page.waitForFunction(() => !document.getElementById("skTrailNotes"), null, { timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(1000);
        const t0 = Date.now();
        await page.evaluate(({ lat, lon }) => window.tfSki.showHut(lat, lon), lot);
        await page.waitForFunction(() => /Trailhead notes from skiers/.test((document.getElementById("skTrailNotes") || {}).textContent || "") && /Parking lot full/.test((document.querySelector("#skTrailNotes .rr-list") || {}).textContent || ""), null, { timeout: 8000 })
          .catch(async () => { throw new Error(`the parking card shows no trailhead notes: ${await page.evaluate(() => (document.getElementById("skTrailNotes") || { textContent: "(no box)" }).textContent.slice(0, 200))}`); });
        const ms = Date.now() - t0;
        const txt = await page.evaluate(() => document.querySelector("#skTrailNotes .rr-list").textContent + " " + document.getElementById("skTrailNotes").textContent.replace(document.querySelector("#skTrailNotes .rr-pick") ? document.querySelector("#skTrailNotes .rr-pick").textContent : "", ""));
        if (/Washout/.test(txt)) throw new Error("a rider's washout report shows on a Skiing parking card");
        if (await page.evaluate(() => document.querySelectorAll("#skTrailNotes .rr-list li").length) !== 1) throw new Error("a full-lot note older than 1 day, or a rider's report, shows");
        if (!/may be out of date/.test(txt)) throw new Error("the trailhead notes don't say they may be out of date");
        if (ms > 2000) throw new Error(`the trailhead notes took ${ms} ms (2 s at most)`);
        // The skiers' own kinds stay in Skiing: Adventure moto's map pins and Plan a route (the "road" set) never get them.
        const road = await page.evaluate(({ lat, lon }) => window.tfRoadReports.inBox([lat - 0.01, lon - 0.01, lat + 0.01, lon + 0.01]).map((r) => r.kind), lot);
        if (road.includes("lot_full")) throw new Error("a skier's parking note is in the riders' road reports");
      } finally {
        await page.unroute(/\/rest\/v1\/road_reports/).catch(() => {});
        await page.unroute(/\/live\/road-notes\.json/).catch(() => {});
        // The made-up reports aren't kept on this phone for a later open (a washout at a real lot).
        await page.evaluate(() => { try { localStorage.removeItem("tf:roadReps"); } catch {} }).catch(() => {});
        await page.evaluate(() => { const x = document.querySelector("#skiPane .sk-x"); x && x.click(); const m = document.querySelector("#tabbar [data-nav=map]"); if (m && m.offsetParent) m.click(); else if (window.tfSnapTo) window.tfSnapTo("peek"); }).catch(() => {});
      }
    });
  }

  // A closed resort's lift card shows the opening day the resort announced (data/ski-opening.json; Skiing feature
  // review, alex chose 2026-12-01): Fernie's card only said "Closed for the season: the resort's last lift report was
  // Apr 12". The resort's lift report and the opening days are stand-ins here: closed 10 days ago, opening in 5 days.
  if (sport === "ski") {
    const day = new Date(Date.now() + 5 * 864e5).toLocaleDateString("sv-SE", { timeZone: "America/Vancouver" });
    await page.route("**/data/ski-opening.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ resorts: { revelstoke: { date: day, src: "https://www.revelstokemountainresort.com/" } } }) }));
    await page.route(/\/functions\/v1\/super-service\?r=/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ resorts: { revelstoke: { t: new Date(Date.now() - 10 * 864e5).toISOString(), lifts: [{ n: "Revelation Gondola", s: "closed" }] } } }) }));
    await step(p, sport, "Lift card: a closed resort's opening day", async () => {
      // The stand-in report, whatever was read for Revelstoke before.
      await page.evaluate(() => window.tfLifts && window.tfLifts.refresh && window.tfLifts.refresh("revelstoke"));
      await page.evaluate(() => window.tfLifts && window.tfLifts.open("Little Bit"));
      await page.waitForFunction(() => /Opening day planned by the resort/.test((document.querySelector("dialog[open]") || {}).textContent || ""), null, { timeout: 15000 });
    }, 500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.unroute("**/data/ski-opening.json"); await page.unroute(/\/functions\/v1\/super-service\?r=/);
    await wait(300);
  }

  // Skiing bug hunt 2026-12-17 (N4, N5): at 10 pm the map was painted with Friday's avalanche ratings and its key named
  // neither Avalanche Canada nor the day; the card's issue date showed only inside its folded part.
  if (sport === "ski") {
    await step(p, sport, "Avalanche key and card name their source, day and issue time", async () => {
      await page.evaluate(() => { const d = document.querySelector("dialog[open]"); if (d) d.close(); window.tfLeaflet.setView([50.06, -122.96], 11, { animate: false }); });
      const ok = await page.waitForFunction(() => document.querySelector("#avCard .av-days, #avCard .av-band") ? true : null, null, { timeout: 15000 }).then(() => true, () => false);
      if (!ok) return;   // no forecast read (Avalanche Canada's file not there): nothing to check here
      const card = await page.evaluate(() => { const e = document.querySelector("#avCard .av-issued"); return e ? { t: e.textContent, folded: !!e.closest("details:not([open])") } : null; });
      if (!card || card.folded || !/Avalanche Canada/.test(card.t)) throw new Error(`the card's issue line is ${card ? (card.folded ? "inside the folded part" : `"${card.t}"`) : "missing"}`);
      const was = await page.evaluate(() => document.getElementById("avShade") && document.getElementById("avShade").getAttribute("aria-pressed") === "true");
      if (!was) await page.evaluate(() => document.getElementById("avShade").click());
      await page.waitForFunction(() => /Avalanche Canada ·/.test((document.querySelector("#skBars [data-avy-src]") || {}).textContent || ""), null, { timeout: 10000 })
        .catch(async () => { throw new Error(`the avalanche key reads "${await page.evaluate(() => ((document.getElementById("skBars") || {}).textContent || "").replace(/\s+/g, " "))}"`); });
      if (!was) await page.evaluate(() => { const b = document.getElementById("avShade"); if (b) b.click(); });
    }, 300);
  }

  // A Whistler Blackcomb lift past its opening time that hasn't started is "scheduled" in Vail's feed, while WB's page
  // says standby: alex saw Harmony red on 2026-12-04 while WB listed it on standby. It must show as standby (orange).
  if (sport === "ski") {
    await page.route(/\/functions\/v1\/super-service\?r=/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ resorts: { wb: { src: "vail", t: new Date().toISOString(), lifts: [{ n: "Harmony 6 Express", s: "scheduled", o: "00:00", c: "23:59" }] } } }) }));
    await step(p, sport, "Lift card: a late Whistler lift shows standby", async () => {
      await page.evaluate(() => window.tfLifts && window.tfLifts.refresh && window.tfLifts.refresh("wb"));
      await page.evaluate(() => window.tfLifts && window.tfLifts.open("Harmony 6 Express Chairlift"));
      await page.waitForFunction(() => /Standby \/ on hold/.test((document.querySelector("dialog[open]") || {}).textContent || ""), null, { timeout: 15000 });
    }, 500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.unroute(/\/functions\/v1\/super-service\?r=/);
    await wait(300);
  }

  // Skiing bug hunt 2026-12-10 (G6): lift reports that aren't today's or weren't read. The reviewer saw the Sea to Sky
  // Gondola's page from Dec 9 as "Open today" and "Skis and boards can go up today" on Dec 10 (A4), a resort's 2-day-old
  // report drawn green as running (B7d), a failed read shown as "hasn't posted its lift status yet" (B7a), Tremblant's
  // "8:30 AM" lifts as "Opens later today" at 9:41 pm (B7b), and a box opened again later not read again (B7c).
  if (sport === "ski") {
    let liftAns = {}, liftReads = 0;
    await page.route(/\/functions\/v1\/super-service\?r=/, (r) => { liftReads++; r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ resorts: liftAns }) }); });
    const liftBox = async (id, v, lift, want, bad) => {
      liftAns = { [id]: v };
      await page.evaluate((i) => window.tfLifts && window.tfLifts.refresh && window.tfLifts.refresh(i), id);
      await page.evaluate((n) => window.tfLifts && window.tfLifts.open(n), lift);
      await page.waitForFunction((w) => new RegExp(w).test((document.querySelector("dialog[open]") || {}).textContent || ""), want, { timeout: 15000 });
      const o = await page.evaluate(() => { const d = document.querySelector("dialog[open]"), s = d && d.querySelector(".lf-state"); return { t: d ? d.textContent : "", c: s ? s.style.getPropertyValue("--c") : "" }; });
      await page.keyboard.press("Escape").catch(() => {}); await wait(200);
      if (bad && new RegExp(bad).test(o.t)) throw new Error(`${lift}: says "${new RegExp(bad).exec(o.t)[0]}"`);
      return o;
    };
    const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
    await step(p, sport, "Lift card: an old report isn't today's status", async () => {
      const o = await liftBox("wb", { src: "vail", t: ago(50), lifts: [{ n: "Harmony 6 Express", s: "open", w: 5, o: "08:30", c: "15:00" }] }, "Harmony 6 Express Chairlift", "The resort last reported:", "min wait|Today at|Hours today");
      if (o.c !== "#868e96") throw new Error(`a 2-day-old report is drawn ${o.c}, not grey`);
    }, 500);
    await step(p, sport, "Lift card: a failed read says so", async () => {
      await liftBox("wb", { src: "vail", lifts: [], err: "the resort's site answered 503", old: { lifts: [{ n: "Harmony 6 Express", s: "open" }] } }, "Harmony 6 Express Chairlift", "Couldn't read the resort's lift report", "hasn't posted|Opening day");
    }, 500);
    await step(p, sport, "Lift card: Tremblant's 12-hour times", async () => {
      await liftBox("tremblant", { src: "mtnpowder", t: ago(0), lifts: [{ n: "Cabriolet", s: "scheduled", o: "12:00 AM", c: "11:59 PM" }] }, "Cabriolet", "Standby / on hold", "Opens later today");
    }, 500);
    await step(p, sport, "Lift card: the gondola's page from yesterday", async () => {
      await liftBox("s2sg", { src: "s2sg", t: ago(30), lifts: [{ n: "Sea to Sky Gondola", s: "open", o: "9am", c: "5pm", ski: "Backcountry skis and snowboards will be allowed to go up gondola today.", skiOk: true }] }, "Sea to Sky Gondola", "The gondola's page said on", "can go up today|From the gondola's own page");
    }, 500);
    // Skiing bug hunt 2026-12-17 (N2, N3): at 9:53 pm Big White's Alpine T-bar showed green "Open" beside its 3:30 pm
    // closing time (only Vail's and MtnPowder's lifts were closed after their hours), and the Sea to Sky Gondola said
    // "Open today" and "Skis and boards can go up today" after its 5 pm closing.
    await step(p, sport, "Lift card: past its closing time at any resort", async () => {
      const o = await liftBox("wb", { src: "other", t: ago(0), lifts: [{ n: "Harmony 6 Express", s: "open", o: "00:00", c: "00:01" }] }, "Harmony 6 Express Chairlift", "Closed for today: past its closing time", "min wait|walk on");
      if (o.c === "#2f9e44" || o.c === "#37b24d") throw new Error(`a lift past its closing time is drawn green (${o.c})`);
    }, 500);
    // Live check 2026-12-18: at 2 am Big White's Alpine T-bar (hours 9:15am-3:30pm) was green "Open" from a report read in
    // the night. Before its opening time a lift isn't running, whatever the report says.
    await step(p, sport, "Lift card: a report read before the opening time", async () => {
      const hr = +new Date().toLocaleTimeString("en-GB", { timeZone: "America/Vancouver", hour: "2-digit", hour12: false }) % 24;
      if (hr > 20) return;   // no opening time left later today to test with
      const o = await liftBox("wb", { src: "other", t: ago(0), lifts: [{ n: "Harmony 6 Express", s: "open", o: `${String(hr + 2).padStart(2, "0")}:00`, c: "23:59" }] }, "Harmony 6 Express Chairlift", "Opens later today", "min wait|walk on");
      if (o.c === "#2f9e44" || o.c === "#37b24d") throw new Error(`a lift read before its opening time is drawn green (${o.c})`);
    }, 500);
    await step(p, sport, "Lift card: the gondola after its closing time", async () => {
      // Hours as the gondola's page gives them, with no minutes ("9am", "5pm"): the review found "5pm" wasn't read, so the
      // card still said "Open today" after closing. Closing is this hour at the gondola (12:00am-12:01am just after midnight).
      const hr = +new Date().toLocaleTimeString("en-GB", { timeZone: "America/Vancouver", hour: "2-digit", hour12: false }) % 24;
      const [go, gc] = hr >= 1 ? ["12am", `${hr % 12 || 12}${hr < 12 ? "am" : "pm"}`] : ["12:00am", "12:01am"];
      await liftBox("s2sg", { src: "s2sg", t: ago(0), lifts: [{ n: "Sea to Sky Gondola", s: "open", o: go, c: gc, ski: "Backcountry skis and snowboards will be allowed to go up gondola today.", skiOk: true }] }, "Sea to Sky Gondola", "Closed for today: past closing time", "Open today|can go up today|Today on the way up");
    }, 500);
    await step(p, sport, "Lift card: read again when opened later", async () => {
      await liftBox("wb", { src: "vail", t: ago(0), lifts: [{ n: "Harmony 6 Express", s: "open" }] }, "Harmony 6 Express Chairlift", "Run|Open");
      const n0 = liftReads;
      await page.evaluate(() => { const d0 = Date.now; window.__tfNow0 = d0; Date.now = () => d0() + 4 * 60e3; });
      await page.evaluate(() => window.tfLifts && window.tfLifts.open("Harmony 6 Express Chairlift"));
      await wait(1500);
      await page.evaluate(() => { if (window.__tfNow0) Date.now = window.__tfNow0; });
      await page.keyboard.press("Escape").catch(() => {});
      if (liftReads <= n0) throw new Error("a lift box opened 4 min after the last read didn't read the status again");
    }, 500);
    // C15: a lift's Vertical and the Skiing Today card's snow and temperatures stayed in m, cm and °C with imperial on (alex's devices).
    await step(p, sport, "Units: lift heights and Today in feet, inches and °F", async () => {
      const pg = await p.ctx.newPage();
      await pg.addInitScript(() => { try { localStorage.setItem("tf:units", JSON.stringify("imperial")); localStorage.setItem("tf-admin", "1"); localStorage.setItem("tf:sport", JSON.stringify("ski")); } catch {} });
      const days = [...Array(15)].map((_, i) => new Date(Date.now() + (i - 7) * 864e5).toISOString().slice(0, 10)), hrs = days.flatMap((d) => [...Array(24)].map((_, h) => `${d}T${String(h).padStart(2, "0")}:00`)), n = (k, v) => Array(k).fill(v);
      const wx = { latitude: 50.06, longitude: -122.86, elevation: 1950, utc_offset_seconds: -28800, timezone: "America/Vancouver", current: { time: hrs[24 * 7 + 12], temperature_2m: -3, weather_code: 73 },
        daily: { time: days, weather_code: n(15, 73), temperature_2m_max: n(15, -2), temperature_2m_min: n(15, -8), snowfall_sum: n(15, 3), precipitation_sum: n(15, 2), wind_speed_10m_max: n(15, 10), wind_gusts_10m_max: n(15, 20), wind_direction_10m_dominant: n(15, 200) },
        hourly: { time: hrs, freezing_level_height: n(hrs.length, 1200), temperature_2m: n(hrs.length, -4), precipitation: n(hrs.length, 0.1), snowfall: n(hrs.length, 0.12), wind_speed_10m: n(hrs.length, 8), wind_direction_10m: n(hrs.length, 200) } };
      await pg.route(/api\.open-meteo\.com\/v1\/forecast/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(wx) }));
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfLifts && window.tfTodayOpen && document.body.classList.contains("sport-ski"), null, { timeout: 30_000 });
        await pg.evaluate(() => window.tfLifts.open("Harmony 6 Express Chairlift"));
        await pg.waitForFunction(() => /Vertical/.test((document.querySelector("dialog[open]") || {}).textContent || ""), null, { timeout: 15_000 });
        const v = await pg.evaluate(() => (document.querySelector("dialog[open]").textContent.match(/Vertical.{0,40}/) || [""])[0]);
        if (!/ft/.test(v) || /\d m\b/.test(v)) throw new Error(`a lift's Vertical with imperial on: "${v}"`);
        await pg.keyboard.press("Escape").catch(() => {});
        await pg.evaluate(() => window.tfTodayOpen());
        await pg.waitForFunction(() => /High and low/.test((document.querySelector(".tdy[data-sp=ski]") || {}).textContent || ""), null, { timeout: 15_000 });
        const t = await pg.evaluate(() => document.querySelector(".tdy[data-sp=ski]").textContent.replace(/\s+/g, " "));
        if (/\d cm\b|°C/.test(t) || !/°F/.test(t)) throw new Error(`the Skiing Today card with imperial on: "${(t.match(/.{0,30}(\d cm\b|°C).{0,10}/) || [t.slice(0, 80)])[0]}"`);
      } finally { await pg.close().catch(() => {}); await page.evaluate(() => { try { localStorage.removeItem("tf:units"); localStorage.removeItem("tf-admin"); localStorage.setItem("tf:sport", JSON.stringify("ski")); } catch {} }); }
    }, 300);
    await page.unroute(/\/functions\/v1\/super-service\?r=/);
    await wait(300);
    // C12: the webcam pins had no line in the map key, and a still picture said nothing about its age.
    const camPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    await page.route(/sunpeaksresort\.com\/.*\.jpg/, (r) => r.fulfill({ contentType: "image/png", body: camPng }));
    await step(p, sport, "Webcams: a key line and the picture's load time", async () => {
      const key = await page.evaluate(() => (window.tfSkiKeyExtra || []).map((f) => { try { return f(); } catch { return ""; } }).join(""));
      if (!/<svg[^>]*tf-line[\s\S]*?Webcam/.test(key)) throw new Error("no webcam line with a line icon in the Skiing key");
      await page.evaluate(() => window.tfWebcams && window.tfWebcams.open("sunpeaks-top-of-the-world"));
      await page.waitForFunction(() => /Picture loaded from sunpeaksresort\.com at .+; the camera doesn't give the picture's own time\./.test((document.querySelector("dialog[open] .wc-at") || {}).textContent || ""), null, { timeout: 10000 });
    }, 500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.unroute(/sunpeaksresort\.com\/.*\.jpg/);
    // alex 2026-12-13: the Brandywine webcams said "hasn't sent a new picture" while the club's site showed one (their
    // camera now names pictures by its own clock, BB1_20261213110544.jpg, so guessing the name found nothing), and
    // "Open their webcam page" showed twice at once (in the black box and as the button under it). The lift-status
    // function now reads the newest name off the club's site.
    await page.route(/pmsccams\.com\/Images\/.*\.jpg/, (r) => r.fulfill({ contentType: "image/png", body: camPng }));
    const pmscAt = new Date(Date.now() - 20 * 60000).toISOString();
    await page.route(/\/functions\/v1\/super-service\?cams=pmsc/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ cams: { pmsc: { BB1: { src: "https://pmsccams.com/Images/BB1/BB1_20261213110544.jpg", at: pmscAt } } } }) }));
    await step(p, sport, "Webcams: the club's newest Brandywine picture, their page linked once", async () => {
      const read = () => page.evaluate(() => { const d = document.querySelector("dialog.wc-dlg[open]"); return d ? { img: (d.querySelector(".wc-feed img") || {}).src || "", at: (d.querySelector(".wc-at") || {}).textContent || "", links: [...d.querySelectorAll("a")].filter((a) => /webcam page/i.test(a.textContent)).length, box: (d.querySelector(".wc-feed") || {}).textContent || "" } : null; });
      await page.evaluate(() => window.tfWebcams && window.tfWebcams.open("pmsc-brandywine-bowl"));
      await page.waitForFunction(() => /BB1_20261213110544\.jpg/.test((document.querySelector("dialog.wc-dlg[open] .wc-feed img") || {}).src || ""), null, { timeout: 10000 }).catch(() => {});
      const a = await read();
      if (!a || !/BB1_20261213110544\.jpg/.test(a.img)) throw new Error("the club's newest picture isn't shown: " + JSON.stringify(a));
      if (!/^Picture from /.test(a.at)) throw new Error("no picture time: " + a.at);
      if (a.links !== 1) throw new Error(`"Open their webcam page" shows ${a.links} times`);
      await page.evaluate(() => window.tfWebcams.open("pmsc-parking-lot"));   // the function has no picture for this one
      await page.waitForFunction(() => /hasn't sent a new picture/.test((document.querySelector("dialog.wc-dlg[open] .wc-feed") || {}).textContent || ""), null, { timeout: 10000 });
      const b = await read();
      if (b.links !== 1) throw new Error(`with no picture, "Open their webcam page" shows ${b.links} times`);
    }, 500);
    await page.keyboard.press("Escape").catch(() => {});
    // 2026-12-15: Nova Scotia Webcams allows a link to the Ski Wentworth cameras, never their pictures ("Please do not
    // embed any images directly"). Its card must hold no picture, frame or video, and link to their page once.
    await step(p, sport, "Webcams: a link-only owner's card shows no picture, only their page", async () => {
      await page.evaluate(() => window.tfWebcams && window.tfWebcams.open("wentworth-cams"));
      await page.waitForFunction(() => document.querySelector("dialog.wc-dlg[open] .wc-feed"), null, { timeout: 10000 });
      await wait(500);
      const w = await page.evaluate(() => { const d = document.querySelector("dialog.wc-dlg[open]"); return { media: d.querySelectorAll("img, iframe, video").length, pages: [...d.querySelectorAll("a")].filter((a) => /novascotiawebcams\.com/.test(a.href)).length, all: d.querySelectorAll("a").length }; });
      if (w.media) throw new Error(`the Ski Wentworth card shows ${w.media} picture(s), frame(s) or video(s)`);
      if (w.pages !== 1 || w.all !== 1) throw new Error(`the Ski Wentworth card links their page ${w.pages} time(s) (${w.all} links in all)`);
    }, 500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.unroute(/pmsccams\.com\/Images\/.*\.jpg/); await page.unroute(/\/functions\/v1\/super-service\?cams=pmsc/);
    // C13: a 3-day-old snow station reading (Crocker Creek) said "now" and "air now" and its pin gave no age, a station
    // with no height said "0 m", and a club page the nightly job can't read any more (pmsc, HTTP 404 since Dec 3) showed
    // its old report as current. On a page of its own (winter.js reads each file once), with stand-in files.
    await step(p, sport, "Snow stations and grooming say how old they are", async () => {
      const layersWas = await page.evaluate(() => localStorage.getItem("tf:skiLayers2"));
      const pg = await p.ctx.newPage(), t0 = Date.now();
      const stations = [{ id: "T1", name: "Old Creek", lat: 50.12, lon: -122.95, ele: 995, at: new Date(t0 - 3 * 864e5).toISOString(), sd: 45, sd24: 6, sd72: 10, days: [30, 35, 40, 45], ta: -3 },
        { id: "T2", name: "No Height Lake", lat: 50.13, lon: -122.9, ele: null, at: new Date(t0 - 36e5).toISOString(), sd: 20, sd24: 0, sd72: 0, days: [20, 20], ta: -2 }];
      await pg.route(/\/data\/snow-stations\.json/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ stations }) }));
      await pg.route(/\/data\/grooming\.json/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ reports: { pmsc: { fetchedAt: new Date(t0 - 8 * 864e5).toISOString(), text: "Grooming has begun.", error: "HTTP 404" } } }) }));
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfSki && window.tfSki.trip && window.tfSki.trip.showStation && document.body.classList.contains("sport-ski"), null, { timeout: 30_000 });
        const o = await pg.evaluate(async () => {
          const W = (ms) => new Promise((r) => setTimeout(r, ms)), x = document.querySelector('#layersMenu input.sk-sw[data-k="club"]');
          if (x && !x.checked) x.click();
          window.tfSki.trip.nearSnow(50.12, -122.95);
          for (let i = 0; i < 40 && !document.querySelector("#skStation h3"); i++) { window.tfSki.trip.showStation("T1"); await W(200); }
          const c1 = document.getElementById("skStation").textContent;
          window.tfSki.trip.showStation("T2"); await W(200);
          return { c1, c2: document.getElementById("skStation").textContent, pins: [...document.querySelectorAll(".sk-snow")].map((e) => e.textContent).join("|"), club: ((document.getElementById("sb-pmsc") || {}).textContent || "") };
        });
        if (/\bnow\b/.test(o.c1) || !/last reading 3 days ago/.test(o.c1)) throw new Error(`a 3-day-old reading: ${o.c1.replace(/\s+/g, " ").slice(0, 160)}`);
        if (!/45 cm · 3 days ago/.test(o.pins)) throw new Error(`the old reading's pin gives no age: ${o.pins.slice(0, 120)}`);
        if (/ 0 m|null|undefined/.test(o.c2)) throw new Error(`a station with no height: ${o.c2.replace(/\s+/g, " ").slice(0, 120)}`);
        if (o.club && !/couldn't be read on the latest try/.test(o.club)) throw new Error("a club page that can't be read shows its old report as current");
      } finally {
        await pg.close().catch(() => {});
        await page.evaluate((l) => { try { if (l == null) localStorage.removeItem("tf:skiLayers2"); else localStorage.setItem("tf:skiLayers2", l); } catch {} }, layersWas);
      }
    }, 500);
  }

  // A club page read by trail (Powder Mountain's new conditions page, 2026-12-13: its old page went 404 on Dec 3 and the
  // card kept last season's report): the club's line for today, its numbers and each zone's trails, with the read time,
  // the pass prices' check date and the club's buy links.
  if (sport === "ski") {
    await step(p, sport, "Snowmobile club: conditions by trail, pass prices and buy links", async () => {
      const pg = await p.ctx.newPage(), t0 = Date.now();
      const z = { today: "Test trailhead line", open: 3, total: 13, groomed24km: 12.5, last: "Dec 12, 6:10 a.m.", zones: [{ n: "Test Bowl", km: 10.7, open: 2, total: 7, trails: [{ n: "TB1 Main", km: 6.13, st: "Open", last: "Dec 12" }] }] };
      await pg.route(/\/data\/grooming\.json/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ reports: { pmsc: { fetchedAt: new Date(t0 - 6e4).toISOString(), changedAt: new Date(t0 - 6e4).toISOString(), text: "Today: Test trailhead line", date: "", z } } }) }));
      // alex 2026-12-13 ("Is that normal?"): a staging pin north of Pemberton sat inside the South Creek no-snowmobile zone.
      // A stand-in Wildlife Act closure (all year) over Brandywine's staging pin: the club's card leads with it, its rule and source.
      const sqz = [[[50.05, -123.13], [50.05, -123.10], [50.07, -123.10], [50.07, -123.13], [50.05, -123.13]]];
      await pg.route(/\/data\/sled-zones\.json(\?|$)/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: 1, builtAt: new Date().toISOString(), closed: [], ws: [], mvr: {},
        mv: [{ id: "mv-t", n: "Test Staging Zone", g: "", sch: "5", eff: "Closed Year Round", w: [[101, 1231]], x: [], r: "", b: [50.05, -123.13, 50.07, -123.10], s: [sqz] }] }) }));
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfSki && document.body.classList.contains("sport-ski"), null, { timeout: 30_000 });
        const t = await pg.evaluate(async () => {
          const W = (ms) => new Promise((r) => setTimeout(r, ms)), x = document.querySelector('#layersMenu input.sk-sw[data-k="club"]');
          if (x && !x.checked) x.click();
          for (let i = 0; i < 40 && !(document.querySelector("#sb-pmsc .sb-z") && document.querySelector("#sb-pmsc .sb-zone")); i++) await W(200);
          const el = document.getElementById("sb-pmsc");
          // 2026-12-13: the clubs' staging areas are the app's sled pin (they were squares with a snowflake emoji).
          let pins = 0;
          window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.pinIcon === "sled") pins++; });
          const old = [...document.querySelectorAll(".sk-pin")].filter((e) => /\u2744/.test(e.textContent)).length;
          // 2026-12-13 (alex): Mount Sproatt's provincial trail fee, with Recreation Sites and Trails BC as its source.
          const sp = ((document.getElementById("sb-sproatt") || {}).textContent || "").replace(/\s+/g, " ");
          // 2026-12-13 (alex "Yes"): outside BC the card leads with that province's trail permit, BC's clubs folded.
          const card = document.getElementById("sbCard");
          // Moncton, Saint John and Seattle: up to 3 s each for the card to draw again under the map. CI runs showed the
          // card still on the last place (Moncton: first block sb-btsc; Saint John ""), so the map is put back on the
          // place if something else moved it, and the place where it ended up is reported.
          const ctr = () => { const c = window.tfLeaflet.getCenter(); return `${c.lat.toFixed(2)},${c.lng.toFixed(2)}`; };
          const permitAt = async (ll, want) => {
            let id = "";
            for (let i = 0; i < 30; i++) {
              const c = window.tfLeaflet.getCenter();
              if (i % 5 === 0 || Math.abs(c.lat - ll[0]) > 0.05 || Math.abs(c.lng - ll[1]) > 0.05) { window.tfLeaflet.setView(ll, 10, { animate: false }); card.open = false; await W(50); card.open = true; }
              await W(100); id = (document.querySelector("#sbBody .sb-permit") || {}).id || "";
              if (id === want && i >= 2) break;
            }
            return id;
          };
          await permitAt([46.09, -64.78], "sb-permit-nb"); const monAt = ctr();
          const nb = ((document.getElementById("sb-permit-nb") || {}).textContent || "").replace(/\s+/g, " "), first = (document.querySelector("#sbBody > *") || {}).id || "";
          // Saint John is New Brunswick (it came out as Nova Scotia), and the US has no Canadian permit (Seattle showed one).
          const sj = await permitAt([45.27, -66.06], "sb-permit-nb"), sjAt = ctr(), sea = await permitAt([47.6, -122.3], "");
          // alex 2026-12-14 (Pemberton): the Rutherford pin's card also listed the Hurley FSR ("It not at the Hurley trail
          // head"), with "(pin placed roughly)" and "which other sites aren't allowed to read". A staging area's pin shows
          // that area only, with its own pass line, in every club.
          window.tfLeaflet.setView([50.4, -122.95], 10, { animate: false }); await W(300);
          const tapArea = async (re) => { let m = null; window.tfLeaflet.eachLayer((l) => { if (!m && l.options && l.options.pinIcon === "sled" && re.test(l.options.title || "")) m = l; });
            if (!m) return "no pin"; m.fire("click", { latlng: m.getLatLng() }); let s = ""; for (let i = 0; i < 20; i++) { await W(100); s = ((document.getElementById("sb-pvsc") || {}).textContent || "").replace(/\s+/g, " "); if (s) break; } return s; };
          const ruth = await tapArea(/^Rutherford/), hur = await tapArea(/^Hurley FSR to/);
          // (moved away from the tapped pin, the club lists all its areas again)
          window.tfLeaflet.setView([49.9, -119.4], 10, { animate: false }); await W(400);
          const away = ((document.getElementById("sb-pvsc") || {}).textContent || "").replace(/\s+/g, " "), back = /Rutherford trail/.test(away) && /Hurley FSR to/.test(away);
          if (el) window.tfLeaflet.setView([46.09, -64.78], 10, { animate: false });
          return el ? { text: el.textContent, buy: el.querySelectorAll(".sb-buy a").length, pins, old, sp, nb, first, sj, sea, ruth, hur, back, monAt, sjAt } : { text: "", buy: 0, pins, old, sp, nb, first, sj, sea, ruth, hur, back, monAt, sjAt };
        });
        if (!/Rutherford/.test(t.ruth) || /Hurley|roughly|allowed to read/.test(t.ruth)) throw new Error(`Rutherford pin's card: ${t.ruth.slice(0, 300)}`);
        if (!/Hurley/.test(t.hur) || /Rutherford|roughly|allowed to read|Buy a/.test(t.hur) || !/no trail fee for the Hurley/.test(t.hur)) throw new Error(`Hurley pin's card: ${t.hur.slice(0, 300)}`);
        if (!t.back) throw new Error("moved away from the Hurley pin, the Pemberton club still shows the Hurley only");
        if (t.first !== "sb-permit-nb" || !/Seasonal \$330/.test(t.nb) || !/\(Snowmobile NB's page, prices checked/.test(t.nb)) throw new Error(`Moncton (map at ${t.monAt}): first block ${t.first}, permit reads: ${t.nb.slice(0, 200)}`);
        if (t.sj !== "sb-permit-nb" || t.sea) throw new Error(`permit under the map: Saint John "${t.sj}" (map at ${t.sjAt}; New Brunswick expected), Seattle "${t.sea}" (none expected)`);
        if (!/\$30 per snowmobile/.test(t.sp) || !/\(Recreation Sites and Trails BC, prices checked/.test(t.sp)) throw new Error(`Mount Sproatt's card reads: ${t.sp.slice(0, 240)}`);
        if (t.pins < 20 || t.old) throw new Error(`club staging pins: ${t.pins} sled pins (20 or more expected), ${t.old} old snowflake squares`);
        const s = t.text.replace(/\s+/g, " ");
        if (!/Staging area inside a no-snowmobile zone: Brandywine[^;]*\(Test Staging Zone\)/.test(s) || !/Motor Vehicle Prohibition Regulation/.test(s)) throw new Error(`a staging area inside a closure doesn't lead with it: ${s.slice(0, 240)}`);
        if (!/Test trailhead line/.test(s) || !/open 3 of 13/.test(s) || !/Test Bowl: 2 of 7 open/.test(s) || !/TB1 Main/.test(s) || !/read today/.test(s) || !/prices checked/.test(s) || t.buy < 1 || /\b(undefined|NaN|null)\b/.test(s))
          throw new Error(`the club's card reads: ${s.slice(0, 240)} (buy links: ${t.buy})`);
      } finally { await pg.close().catch(() => {}); }
    }, 300);
  }

  // alex 2026-12-13: "show all the frs when you select snowmobile. Because sometime we take those to access a spot", then
  // "just show the frs in one color and still show the snowmobile trail over it" (status colours are for cars and trucks).
  // Tapping Skiing's Snowmobile view draws every forest road as the plain line, phones too, with a Key line; a new
  // device's Skiing draws none; Forest roads stays off (no status colours); tapping the view off takes them away.
  if (sport === "ski") {
    await step(p, sport, "Snowmobile view brings the plain forest roads", async () => {
      const pg = await p.ctx.newPage();
      let layers = null;
      const zone = { v: 1, builtAt: new Date().toISOString(), osm: { 1: { tags: { highway: "track", name: "Test FSR" }, g: [50.1, -123.0, 50.11, -122.99] } }, ften: [] };
      await pg.route(/\/data\/roads-[a-z0-9]+\.json/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(zone) }));
      try {
        await pg.addInitScript(() => { localStorage.removeItem("tf:sledRoads"); });
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        layers = await pg.evaluate(() => localStorage.getItem("tf:skiLayers2"));   // the taps below save Skiing's layers
        await pg.waitForFunction(() => window.tfSki && window.tfSki.sledOn && document.body.classList.contains("sport-ski"), null, { timeout: 30_000 });
        const r = await pg.evaluate(async () => {
          const W = (ms) => new Promise((res) => setTimeout(res, ms)), map = window.tfLeaflet;
          map.setView([50.105, -122.995], 12, { animate: false }); await W(300);
          // the road lines: drawn on the "roads" pane's canvas, the plain ones with no status (tfSt)
          const road = (l) => l.options && l.options.renderer && l.options.renderer.options.pane === "roads";
          const plain = () => { let n = 0; map.eachLayer((l) => { if (road(l) && !l.options.tfSt) n++; }); return n; };
          const status = () => { let n = 0; map.eachLayer((l) => { if (road(l) && l.options.tfSt) n++; }); return n; };
          const view = () => document.querySelector('#skViews [data-view="sled"]');
          const tapView = async (v) => { const b = view(); if (b && (b.getAttribute("aria-pressed") === "true") !== v) b.click(); };
          const wait = async (f) => { for (let i = 0; i < 30 && !f(); i++) await W(200); return f(); };
          const phone = matchMedia("(max-width: 760px)").matches, atStart = phone ? plain() : 0;
          await tapView(false); await W(200); await tapView(true);
          const drawn = await wait(() => plain() > 0) ? plain() : 0;
          const key = /Forest and dirt roads/.test((document.getElementById("skKeyList") || {}).textContent || "");
          const colours = status(), roadsBtn = document.getElementById("roadsBtn").getAttribute("aria-pressed") === "true";
          await tapView(false); await W(400);
          const after = phone ? plain() : 0;
          return { view: !!view(), phone, atStart, drawn, key, colours, roadsBtn, after };
        });
        if (!r.view) throw new Error("no Snowmobile view button");
        if (r.atStart || !r.drawn || !r.key || r.colours || r.roadsBtn || r.after)
          throw new Error(`plain forest roads: at first ${r.atStart}, after tapping Snowmobile ${r.drawn} (Key line ${r.key}), status-coloured lines ${r.colours}, Forest roads on ${r.roadsBtn}, after tapping it off ${r.after}`);
      } finally {
        await pg.evaluate((l) => {   // the steps after it start as before
          localStorage.removeItem("tf:sledRoads");
          if (l === null) localStorage.removeItem("tf:skiLayers2"); else localStorage.setItem("tf:skiLayers2", l);
        }, layers).catch(() => {});
        await pg.close().catch(() => {});
      }
    }, 120);
  }

  // Avalanche audit 2026-12-11: in French the card's band chips read "Haut" for High (the general list's river word,
  // not Avalanche Canada's "Élevé"), and problem names and "Early season" weren't Avalanche Canada's own French. A
  // forecast with High, Considerable and an Early season band, read in French: each chip in Avalanche Canada's words.
  if (sport === "ski") {
    await step(p, sport, "Avalanche card in Avalanche Canada's French", async () => {
      const today = new Date().toLocaleDateString("en-CA"), ring = [47, -128, 47, -114, 53, -114, 53, -128, 47, -128];
      const avy = { builtAt: new Date().toISOString(), source: "test", season: "test", areas: [{ id: "t1", name: "Test area", rings: [ring], forecast: {
        id: "t1", title: "Test area", url: "https://avalanche.ca/map", owner: "Avalanche Canada", issued: new Date(Date.now() - 3600e3).toISOString(), validUntil: new Date(Date.now() + 86400e3).toISOString(),
        days: [{ date: today, label: "Today", alp: 4, tln: 3, btl: 0, no: { btl: "early" } }],
        problems: [{ type: "Storm Slab", aspects: ["n", "ne"], elevations: ["alp"], likelihood: "likely", size: "2" }, { type: "Dry Loose", aspects: ["n"], elevations: ["tln"], likelihood: "possible", size: "1" }] } }] };
      const pg = await p.ctx.newPage();
      await pg.addInitScript(() => { localStorage.setItem("tf:lang", "fr"); localStorage.setItem("tf:sport", JSON.stringify("ski")); });
      await pg.route(/\/data\/avalanche\.json/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(avy) }));
      await pg.route(/api\.avalanche\.ca/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "[]" }));
      let r = null;
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfLeaflet && document.querySelectorAll("#avCard .av-band").length === 3, null, { timeout: 30_000 }).catch(() => {});
        await pg.evaluate(() => { if (window.tfLeaflet) window.tfLeaflet.setView([50.1, -122.95], 11); });
        await pg.waitForFunction(() => /Plaque/.test((document.getElementById("avCard") || {}).textContent || ""), null, { timeout: 20_000 }).catch(() => {});
        r = await pg.evaluate(() => ({ bands: [...document.querySelectorAll("#avCard .av-band b")].map((b) => b.textContent.trim()), card: (document.getElementById("avCard") || {}).textContent || "" }));
      } finally {
        // The page shares the test's storage: English again, or the steps after it run in French.
        await pg.evaluate(() => localStorage.removeItem("tf:lang")).catch(() => {});
        await pg.close().catch(() => {});
        await p.page.evaluate(() => localStorage.removeItem("tf:lang")).catch(() => {});
      }
      if (!r || r.bands.join("|") !== "Élevé|Considérable|Conditions de début de saison") throw new Error(`the French chips read ${JSON.stringify(r && r.bands)}, expected Élevé, Considérable, Conditions de début de saison`);
      for (const w of ["Plaque de neige de tempête", "Neige sèche sans cohésion"]) if (!r.card.includes(w)) throw new Error(`the French card lacks Avalanche Canada's "${w}"`);
      if (/\bHaut\b|Storm Slab|Dry Loose/.test(r.card)) throw new Error("the French card has a word that isn't Avalanche Canada's French");
    }, 300);
    // alex 2026-12-12 ("we see avalache twice", computer): a one-line Avalanche box with the ratings stood above the full
    // Avalanche card, which showed them again. He picked the full card at the top: the ratings show once, and the card
    // comes before the tour buttons.
    await step(p, sport, "Avalanche ratings show once, the card at the top", async () => {
      // Its own page with a stand-in forecast over the map, so the card is always there to check.
      const today = new Date().toLocaleDateString("en-CA"), ring = [47, -128, 47, -114, 53, -114, 53, -128, 47, -128];
      const avy = { builtAt: new Date().toISOString(), source: "test", season: "test", areas: [{ id: "t1", name: "Test area", rings: [ring], forecast: {
        id: "t1", title: "Test area", url: "https://avalanche.ca/map", owner: "Avalanche Canada", issued: new Date(Date.now() - 3600e3).toISOString(), validUntil: new Date(Date.now() + 86400e3).toISOString(),
        days: [{ date: today, label: "Today", alp: 3, tln: 2, btl: 1 }], problems: [] } }] };
      const pg = await p.ctx.newPage();
      await pg.addInitScript(() => { localStorage.setItem("tf:sport", JSON.stringify("ski")); });
      await pg.route(/\/data\/avalanche\.json/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(avy) }));
      await pg.route(/api\.avalanche\.ca/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "[]" }));
      let r = "";
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfLeaflet && document.querySelectorAll("#avCard .av-band").length === 3, null, { timeout: 30_000 }).catch(() => {});
        r = await pg.evaluate(() => {
          const card = document.getElementById("avCard"), now = document.getElementById("skNow"), acts = document.querySelector("#skiPane .sk-acts");
          if (!card || card.hidden || !card.getClientRects().length) return "no Avalanche card in Skiing to check";
          if (!acts || !acts.getClientRects().length) return "no tour buttons in Skiing to check";
          const seen = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).display !== "none" && getComputedStyle(el).visibility !== "hidden";
          if (seen(now)) return "the one-line Avalanche box shows above the full Avalanche card";
          if (card.getBoundingClientRect().top > acts.getBoundingClientRect().top) return "the Avalanche card is below the tour buttons";
          return "";
        });
      } finally { await pg.close().catch(() => {}); }
      if (r) throw new Error(r);
    }, 120);
    // 2026-12-14 (the computer check on PR 1316): with a bulletin of two avalanche problems, This spot on gentle ground
    // (under 20°) printed "Gentle ground here, but on the slopes around it" in each problem row: twice on one screen.
    // Stand-in bulletin with two problems on every aspect and band: the gentle-ground line shows once, above the rows;
    // a steep north slope still names "On this slope" in each row; the ratings and problem names stay as given.
    await step(p, sport, "This spot on gentle ground says it once over two problems", async () => {
      const today = new Date().toLocaleDateString("en-CA"), ring = [47, -128, 47, -114, 53, -114, 53, -128, 47, -128];
      const all = ["n", "ne", "e", "se", "s", "sw", "w", "nw"], els = ["alp", "tln", "btl"];
      const avy = { builtAt: new Date().toISOString(), source: "test", season: "test", areas: [{ id: "t1", name: "Test area", rings: [ring], forecast: {
        id: "t1", title: "Test area", url: "https://avalanche.ca/map", owner: "Avalanche Canada", issued: new Date(Date.now() - 3600e3).toISOString(), validUntil: new Date(Date.now() + 86400e3).toISOString(),
        days: [{ date: today, label: "Today", alp: 3, tln: 3, btl: 2 }],
        problems: [{ type: "Wind Slab", aspects: all, elevations: els, likelihood: "likely", size: "2" }, { type: "Persistent Slab", aspects: all, elevations: els, likelihood: "possible", size: "2.5" }] } }] };
      const pg = await p.ctx.newPage();
      await pg.addInitScript(() => { localStorage.setItem("tf:sport", JSON.stringify("ski")); });
      await pg.route(/\/data\/avalanche\.json/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(avy) }));
      await pg.route(/api\.avalanche\.ca/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: "[]" }));
      let r = null;
      try {
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => window.tfSkiAvySpot && document.querySelectorAll("#avCard .av-band").length === 3, null, { timeout: 30_000 }).catch(() => {});
        r = await pg.evaluate(() => {
          if (!window.tfSkiAvySpot) return null;
          const cls = { c: 1, label: "Simple", color: "#3a8f3a", why: [] };
          const card = (slope) => window.tfSkiAvySpot.html(50.1, -122.95, { g: { e: 1500, slope, asp: 0, max: slope }, cls }).avy;
          return { gentle: card(12), steep: card(32) };
        });
      } finally { await pg.close().catch(() => {}); }
      if (!r) throw new Error("no This spot avalanche part to check (window.tfSkiAvySpot)");
      const n = (t, re) => (t.match(re) || []).length;
      if (!/Wind Slab/.test(r.gentle) || !/Persistent Slab/.test(r.gentle)) throw new Error("the gentle spot's card lacks the bulletin's two problems");
      if (n(r.gentle, /Gentle ground here/g) !== 1) throw new Error(`the gentle-ground line shows ${n(r.gentle, /Gentle ground here/g)} times over two problems (expected once)`);
      if (r.gentle.indexOf("Gentle ground here") > r.gentle.indexOf("Wind Slab")) throw new Error("the gentle-ground line is not above the problem rows");
      if (n(r.steep, /Gentle ground here/g)) throw new Error("a 32° slope says gentle ground");
      if (n(r.steep, /On this slope:/g) !== 2) throw new Error(`a 32° north slope names "On this slope" ${n(r.steep, /On this slope:/g)} times over two problems on every aspect (expected 2)`);
    }, 120);
  }

  // Snowmobile closures and watersheds (sled-zones.js, a tester via alex 2026-12-13: "watershed boundaries (Sproatt
  // specifically)"; closed means closed). Stand-in data: one RA1 zone over one community watershed. The box leads with the
  // closure, its dates and the order, then the watershed said to be no closure on its own; a snowmobile trail going into
  // the zone leads its card with the closure; no raw values.
  if (sport === "ski") {
    const sq = (s, w, n, e) => [[[s, w], [s, e], [n, e], [n, w], [s, w]]];
    const sz = { v: 1, builtAt: new Date().toISOString(), closedAt: new Date().toISOString(), wsAt: new Date().toISOString(),
      closed: [{ id: "s2s-1", n: "Test Zone", z: "RA1", cw: ["Test Community Watershed", "Other Test Watershed"], b: [50.10, -123.10, 50.16, -123.00], s: [sq(50.10, -123.10, 50.16, -123.00)] }],
      // alex 2026-12-13 ("double-check everywhere"): BC's Wildlife Act snowmobile closures, one closed all year (a caribou
      // area) and one where snowmobiles may ride only on the regulation's trails ("part"), each quoting the regulation.
      mvAt: new Date().toISOString(), mvr: { "5:test": "The closure is effective year-round in any portions of M.U.s 7-3 shown shaded in red on Map No. 5-1/23.", "1:part": "The closure is effective year-round, except that a person may use or operate a snowmobile on the trail shown highlighted in yellow on that map." },
      mv: [{ id: "mv-1", n: "Test Caribou Area", g: "Test Ranges", sch: "5", eff: "Closed Year Round", w: [[101, 1231]], x: [], r: "5:test", b: [51.0, -119.0, 51.1, -118.9], s: [sq(51.0, -119.0, 51.1, -118.9)] },
        { id: "mv-2", n: "Test Limits Area", g: "", sch: "1", eff: "Closed Year Round", k: "part", w: [[101, 1231]], x: [], r: "1:part", b: [51.2, -119.0, 51.3, -118.9], s: [sq(51.2, -119.0, 51.3, -118.9)] }],
      ws: [{ id: "cw-1", n: "Test Community Watershed", src: "Test Creek", org: "Test Town", d: "1995-06-15", law: "Forest Practices Code", b: [50.12, -123.08, 50.14, -123.04], s: [sq(50.12, -123.08, 50.14, -123.04)] }] };
    await page.route(/\/data\/sled-zones\.json(\?|$)/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(sz) }));
    // alex 2026-12-13 "check with all provincial and federal parks too": a provincial park and a national park.
    const sp = { v: 1, builtAt: new Date().toISOString(), parksAt: new Date().toISOString(), parks: [
      { id: "pk-pp-1", t: "pp", n: "Test Park", b: [52.0, -120.0, 52.1, -119.9], s: [sq(52.0, -120.0, 52.1, -119.9)] },
      { id: "pk-np-2", t: "np", n: "Test National Park", b: [52.2, -120.0, 52.3, -119.9], s: [sq(52.2, -120.0, 52.3, -119.9)] }] };
    await page.route(/\/data\/sled-parks\.json(\?|$)/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(sp) }));
    await step(p, sport, "Snowmobile closures: the box leads with the closure, then the watershed", async () => {
      await page.waitForFunction(() => !!window.tfSledZones, null, { timeout: 15000 });
      await page.evaluate(() => window.tfSledZones.reload());
      await page.evaluate(() => { const d = document.querySelector("dialog[open]"); if (d) d.close(); window.tfSledZones.open(50.13, -123.06); });
      const t = await page.evaluate(() => (document.querySelector("dialog.sz-dlg[open]") || {}).textContent || "");
      const iClosed = t.indexOf("Provincial closure"), iWs = t.indexOf("Community watershed");
      if (iClosed < 0 || iWs < iClosed || !/December 1 to May 31/.test(t) || !/Notice of Rescission/.test(t) || !/not a closure/.test(t) || /\b(undefined|NaN|null)\b/.test(t))
        throw new Error(`the box reads: ${t.replace(/\s+/g, " ").slice(0, 240)}`);
      // The tester (via alex 2026-12-13) "didn't see the Sproatt watershed closure area": the closed zone names the
      // watersheds inside it, but not one the box already shows under "Also here" (no doubles).
      if (!/Community watershed in this zone:\s*Other Test Watershed/.test(t) || /in this zone:[^.]*Test Community Watershed/.test(t)) throw new Error(`the zone's watersheds read: ${t.replace(/\s+/g, " ").slice(0, 400)}`);
      await page.evaluate(() => document.querySelector("dialog.sz-dlg").close());
      // A Wildlife Act closure: its state, dates, regulation's words and source; a limits-only area says so.
      const mvBox = async (la, lo) => page.evaluate(([la, lo]) => { window.tfSledZones.open(la, lo); const d = document.querySelector("dialog.sz-dlg[open]"); const t = d ? d.textContent : ""; if (d) d.close(); return t; }, [la, lo]);
      const tc = await mvBox(51.05, -118.95);
      if (!/Wildlife Act closure/.test(tc) || !/Closed to snowmobiles now/.test(tc) || !/all year/.test(tc) || !/Map No\. 5-1\/23/.test(tc) || !/B\.C\. Reg\. 18\/2024/.test(tc) || !/Test Ranges/.test(tc) || /\b(undefined|NaN|null)\b/.test(tc))
        throw new Error(`a Wildlife Act closure's box reads: ${tc.replace(/\s+/g, " ").slice(0, 300)}`);
      const tp = await mvBox(51.25, -118.95);
      if (!/Snowmobiles only where the regulation allows/.test(tp) || /Closed to snowmobiles now/.test(tp)) throw new Error(`a limits-only area's box reads: ${tp.replace(/\s+/g, " ").slice(0, 300)}`);
      // Parks: BC's rule quoted with its regulation; a national park names Parks Canada's written permission. Neither is
      // called a closure.
      await page.evaluate(() => window.tfSledZones.loadAll && window.tfSledZones.loadAll());
      const tk = await mvBox(52.05, -119.95), tn = await mvBox(52.25, -119.95);
      if (!/Test Park/.test(tk) || !/Snowmobiles only where a sign allows/.test(tk) || !/B\.C\. Reg\. 180\/90/.test(tk) || !/as authorized by a park officer/.test(tk) || /Closed to snowmobiles/.test(tk) || /\b(undefined|NaN|null)\b/.test(tk))
        throw new Error(`a provincial park's box reads: ${tk.replace(/\s+/g, " ").slice(0, 300)}`);
      if (!/Test National Park/.test(tn) || !/superintendent's written permission/.test(tn) || !/National Parks Highway Traffic Regulations/.test(tn) || /Closed to snowmobiles/.test(tn))
        throw new Error(`a national park's box reads: ${tn.replace(/\s+/g, " ").slice(0, 300)}`);
      const pkLead = await page.evaluate(async () => {
        const mine = !document.getElementById("skRcTag"), tag = document.getElementById("skRcTag") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "skRcTag" }));
        window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: { type: "snowmobile", lines: [[[51.95, -119.95], [52.05, -119.95]]] } } }));
        for (let i = 0; i < 50 && !document.getElementById("szLead"); i++) await new Promise((ok) => setTimeout(ok, 50));
        const el = document.getElementById("szLead"), out = el ? el.textContent : "";
        if (mine) tag.remove(); if (el) el.remove();
        return out;
      });
      if (!/Goes into a park\s*Test Park/.test(pkLead) || !/park officer authorizes/.test(pkLead) || !/180\/90/.test(pkLead)) throw new Error(`a trail into a park leads with: ${pkLead.replace(/\s+/g, " ").slice(0, 300)}`);
      await page.evaluate(() => document.querySelector("dialog.sz-dlg").close());
      // A trail's card (stand-in tag line): the closure line comes right under it.
      const lead = await page.evaluate(async () => {
        const mine = !document.getElementById("skRcTag"), tag = document.getElementById("skRcTag") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "skRcTag" }));
        window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: { type: "snowmobile", lines: [[[50.09, -123.2], [50.12, -123.05]]] } } }));
        for (let i = 0; i < 50 && !document.getElementById("szLead"); i++) await new Promise((ok) => setTimeout(ok, 50));
        const el = document.getElementById("szLead"), out = el && tag.nextElementSibling === el ? el.textContent : el ? "(not right under the trail's type line)" : "";
        if (mine) tag.remove(); if (el) el.remove();
        return out;
      });
      if (!/no-snowmobile zone/.test(lead) || !/Test Zone/.test(lead) || !/Notice of Rescission/.test(lead)) throw new Error(`a trail into the zone leads with: "${lead}"`);
    }, 300);
    // Skiing bug hunt 2026-12-17 (N1): with the snowmobile closures on (as for every new phone), a tap anywhere in a park
    // or a no-motor zone opened the snowmobile rule box instead of This spot: a ski tourer in Garibaldi Park got no
    // slope, avalanche rating or weather there. Now This spot opens, led by the park's rule and its source.
    await step(p, sport, "A tap in a park opens This spot, led by the park's rule", async () => {
      if (!(await page.evaluate(() => window.tfSki && window.tfSki.layerOn("sledzone")))) {
        await page.click("#layersBtn", { timeout: 3000 });
        await page.locator('label:has-text("Snowmobile closures and watersheds")').first().click({ timeout: 5000 });
        await page.keyboard.press("Escape").catch(() => {});
      }
      // Close any This spot left open by an earlier step, so the wait below sees only the new one (the tap reaches This
      // spot through the map's own tap, 260 ms later).
      await page.evaluate(() => { const d = document.querySelector("dialog[open]"); if (d) d.close(); const x = document.querySelector("#skSpot:not([hidden]) .sk-x"); if (x) x.click(); const z = document.getElementById("skSpotZone"); if (z) z.textContent = ""; window.tfLeaflet.setView([52.05, -119.95], 11, { animate: false }); });
      await page.waitForFunction(() => { let hit = false; window.tfLeaflet.eachLayer((l) => { if (l.getBounds && l.options && l.options.dashArray === "8 5" && l.getBounds().contains([52.05, -119.95])) hit = true; }); return hit; }, null, { timeout: 15000 });
      await page.evaluate(() => { let pg = null; window.tfLeaflet.eachLayer((l) => { if (!pg && l.getBounds && l.options && l.options.dashArray === "8 5" && l.getBounds().contains([52.05, -119.95])) pg = l; });
        pg.fire("click", { latlng: L.latLng(52.05, -119.95), originalEvent: new MouseEvent("click") }); });
      await page.waitForFunction(() => { const sp = document.getElementById("skSpot"); return (sp && !sp.hidden && /Snowmobiles only where a sign allows/.test((document.getElementById("skSpotZone") || {}).textContent || "")) || !!document.querySelector("dialog.sz-dlg[open]"); }, null, { timeout: 15000 }).catch(() => {});
      await wait(400);
      const o = await page.evaluate(() => ({ box: !!document.querySelector("dialog.sz-dlg[open]"), spot: !document.getElementById("skSpot").hidden, t: document.getElementById("skSpotZone").textContent,
        first: (document.querySelector("#skSpot > div:not(:first-child), #skSpot > p ~ div") || {}).id || "" }));
      if (o.box || !o.spot) throw new Error(`a tap in the park opened ${o.box ? "the rule box" : "nothing"} instead of This spot`);
      if (!/Test Park/.test(o.t) || !/180\/90/.test(o.t) || /\b(undefined|NaN|null)\b/.test(o.t)) throw new Error(`This spot's park line reads: ${o.t.replace(/\s+/g, " ").slice(0, 240)}`);
      if (o.first !== "skSpotZone") throw new Error(`This spot leads with #${o.first}, not the park's rule`);
      await page.click("#skSpotZone .sz-more");
      if (!(await page.evaluate(() => !!document.querySelector("dialog.sz-dlg[open]")))) throw new Error("the park line's button didn't open the rule box");
      await page.evaluate(() => { document.querySelector("dialog.sz-dlg").close(); const x = document.querySelector("#skSpot .sk-x"); if (x) x.click(); });
    }, 300);
    // alex 2026-12-18 (N15): This spot's new snow shows once, in its Snow box: no snow numbers in its Avalanche weather
    // line and no map-colours line (that note is in the Key now).
    await step(p, sport, "This spot shows its new snow once, in the Snow box", async () => {
      await page.evaluate(() => { const x = document.querySelector("#skSpot:not([hidden]) .sk-x"); if (x) x.click(); window.tfSkiSpot(50.06, -122.96); });
      const ok = await page.waitForFunction(() => /Avalanche weather/.test((document.getElementById("skSpotSnow") || {}).textContent || ""), null, { timeout: 20000 }).then(() => true, () => false);
      if (!ok) return;   // no weather answer here: nothing to compare
      const t = await page.evaluate(() => document.getElementById("skSpot").textContent.replace(/\s+/g, " "));
      if (/cm of new snow in the last day|in of new snow in the last day/.test(t)) throw new Error("This spot's Avalanche weather repeats the Snow box's new snow");
      if (/The map's New snow and Snow forecast colours/.test(t)) throw new Error("This spot still has the map-colours snow line");
      await page.evaluate(() => { const x = document.querySelector("#skSpot .sk-x"); if (x) x.click(); });
    }, 300);
    // Snowmobile and glacier bug hunt 2026-12-16 (report: feature-review/ski-new-hunt):
    //  H1: one failed download of the closures hid every closure for the rest of the visit, with nothing saying so;
    //  H2: a trail tapped right after another, before the files were in, got the first trail's closure on its card;
    //  Q1: park outlines were the snowmobile trails' magenta (alex chose their own dark purple).
    await step(p, sport, "Snowmobile closures: a failed download is asked again, and each card gets its own closures", async () => {
      // H1: the closures file fails once (no signal): the Key and a trail's card say the closures couldn't be checked;
      // the next move asks again and they come in.
      let fail = true;
      const failOnce = (r) => (fail ? r.abort() : r.fallback());
      await page.route(/\/data\/sled-zones\.json(\?|$)/, failOnce);
      const h1 = await page.evaluate(async () => {
        await window.tfSledZones.reload();
        const key = (window.tfSkiKeyExtra || []).map((f) => { try { return f(); } catch { return ""; } }).join(" ");
        const tag = document.body.appendChild(Object.assign(document.createElement("div"), { id: "skRcTag" }));
        window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: { type: "snowmobile", lines: [[[50.09, -123.2], [50.12, -123.05]]] } } }));
        for (let i = 0; i < 60 && !document.getElementById("szLead"); i++) await new Promise((ok) => setTimeout(ok, 50));
        const el = document.getElementById("szLead"), lead = el ? el.textContent : "";
        tag.remove(); if (el) el.remove();
        return { key, lead, data: !!window.tfSledZones.data() };
      });
      if (h1.data || !/couldn(?:'|&#39;)t be downloaded/.test(h1.key) || !/Closures not checked/.test(h1.lead)) { await page.unroute(/\/data\/sled-zones\.json(\?|$)/, failOnce); await page.evaluate(() => window.tfSledZones.reload()); throw new Error(`after a failed download: data kept ${h1.data}, Key "${h1.key.replace(/<[^>]+>/g, " ").slice(0, 160)}", card "${h1.lead}"`); }
      fail = false;
      const back = await page.evaluate(async () => {
        await window.tfSledZones.loadAll();   // (the next move or tap asks the same way)
        return !!(window.tfSledZones.data() && (window.tfSledZones.data().closed || []).length);
      });
      if (!back) throw new Error("the closures weren't asked again after the failed download (the next move)");
      await page.unroute(/\/data\/sled-zones\.json(\?|$)/, failOnce);
      // H2: the closures come in slowly; trail A (into the zone) then trail B (far away) are tapped: B's card has no closure.
      const slow = async (r) => { await new Promise((ok) => setTimeout(ok, 700)); return r.fallback(); };
      await page.route(/\/data\/sled-(zones|parks)\.json(\?|$)/, slow);
      const h2 = await page.evaluate(async () => {
        window.tfSledZones.reload();
        const tag = document.body.appendChild(Object.assign(document.createElement("div"), { id: "skRcTag" }));
        const sel = (lines) => window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: { type: "snowmobile", lines } } }));
        sel([[[50.09, -123.2], [50.12, -123.05]]]);
        sel([[[49.0, -121.0], [49.01, -121.0]]]);
        await new Promise((ok) => setTimeout(ok, 2500));
        const el = document.getElementById("szLead"), lead = el ? el.textContent : "";
        tag.remove(); if (el) el.remove();
        return lead;
      });
      await page.unroute(/\/data\/sled-(zones|parks)\.json(\?|$)/, slow);
      if (h2) throw new Error(`a trail far from any closure, tapped right after one inside a zone, leads with: "${h2.replace(/\s+/g, " ").slice(0, 200)}"`);
      // Q1: parks are never the snowmobile trails' magenta, on the map or on a card's line.
      const q1 = await page.evaluate(async () => {
        await window.tfSledZones.loadAll();
        const park = (window.tfSledZones.colors || {}).park;
        const tag = document.body.appendChild(Object.assign(document.createElement("div"), { id: "skRcTag" }));
        window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: { type: "snowmobile", lines: [[[51.95, -119.95], [52.05, -119.95]]] } } }));
        for (let i = 0; i < 60 && !document.getElementById("szLead"); i++) await new Promise((ok) => setTimeout(ok, 50));
        const el = document.getElementById("szLead"), cls = el ? el.className : "";
        tag.remove(); if (el) el.remove();
        return { park, cls };
      });
      if (!q1.park || /^#c2255c$/i.test(q1.park) || !/\bsz-park\b/.test(q1.cls) || /\bclosed\b/.test(q1.cls)) throw new Error(`parks: colour ${q1.park} (the snowmobile trails' is #c2255c), the card's park line "${q1.cls}"`);
      // alex 2026-12-18 (N14): park edges are brown, never a purple like the snowshoe trails' (#8b4fe0) or the old #862e9c.
      if (!/^#9a5a1f$/i.test(q1.park)) throw new Error(`parks are drawn ${q1.park}, not the brown alex picked (#9a5a1f)`);
    }, 300);
  }

  // Glaciers (glaciers.js, alex 2026-12-14: "is there a source that is publishing the latest crevasse hazard? for skiing
  // and snowmobile"). Stand-in data: one glacier in one square. This spot on it says "crevasses possible" with its source
  // and image years; a tour crossing it says so on its card under any closure line; the map draws it with the switch on
  // and the Key names the source; no raw values.
  if (sport === "ski") {
    // A ring as build-glaciers.mjs packs it: the first point in 1/10000 degrees, then steps.
    const pack = (r) => { const o = []; let a = 0, b = 0; for (const [la, lo] of r) { const x = Math.round(la * 1e4), y = Math.round(lo * 1e4); o.push(x - a, y - b); a = x; b = y; } return o; };
    const ring = [[50.20, -122.60], [50.20, -122.50], [50.26, -122.50], [50.26, -122.60], [50.20, -122.60]];
    const gl = { v: 1, g: [{ id: "02.99999", n: "Test Glacier", a: 12.3, z: [1650, 2480], y: "2004-2006", b: [50.20, -122.60, 50.26, -122.50], s: [[pack(ring)]] }] };
    await page.route(/\/data\/glaciers\/index\.json(\?|$)/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: 1, builtAt: new Date().toISOString(), squares: ["50_-123"], count: 1 }) }));
    await page.route(/\/data\/glaciers\/50_-123\.json(\?|$)/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(gl) }));
    await page.route(/\/data\/glaciers\/(?!index|50_-123)[^/]+\.json(\?|$)/, (r) => r.fulfill({ status: 404, body: "" }));
    // Crevasse reports (alex 2026-12-15, by Mount Cayley: "if there is the gps location show it on the map"): one on the
    // glacier, one 11 km off it (a spot off the outlines still names it), none near the "off" spot above.
    const crv = { builtAt: new Date(Date.now() - 2 * 3600e3).toISOString(), from: "2025-10-01", reports: [
      { id: "min:test-1", src: "min", lat: 50.235, lon: -122.545, date: "2025-10-30", title: "Test Icefield Tour", quote: "Slots still open, check your bridges!", url: "https://avalanche.ca/mountain-information-network/submissions/test-1" },
      { id: "mcr:/reports/test-2", src: "mcr", lat: 50.40, lon: -122.55, date: "2026-12-09", title: "Test Col", quote: "Newly covered glacier crevasses on the approach.", url: "https://mountainconditions.ca/reports/test-2" }] };
    await page.route(/\/data\/crevasse-reports\.json(\?|$)/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(crv) }));
    await step(p, sport, "Glaciers: This spot and a tour's card say crevasses possible, with the source", async () => {
      await page.waitForFunction(() => !!window.tfGlaciers, null, { timeout: 15000 });
      const r = await page.evaluate(async () => {
        window.tfGlaciers.reload();
        await window.tfGlaciers.ensure(50.23, -122.55);
        const on = window.tfGlaciers.spotHtml(50.23, -122.55), off = window.tfGlaciers.spotHtml(50.30, -122.55);
        const mine = !document.getElementById("skRcTag"), tag = document.getElementById("skRcTag") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "skRcTag" }));
        window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: { type: "tour", lines: [[[50.18, -122.55], [50.30, -122.55]]] } } }));
        for (let i = 0; i < 50 && !document.getElementById("glLead"); i++) await new Promise((ok) => setTimeout(ok, 50));
        const el = document.getElementById("glLead"), lead = el ? el.textContent : "";
        if (mine) tag.remove(); if (el) el.remove();
        // A resort run on a glacier gets no line (the resort's own terrain).
        window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: { type: "resort", lines: [[[50.18, -122.55], [50.30, -122.55]]] } } }));
        await new Promise((ok) => setTimeout(ok, 300));
        const resort = !!document.getElementById("glLead");
        // The glaciers' canvas lets taps through to the areas under it (Fable review 2026-12-14: Rogers Pass areas).
        window.tfLeaflet.setView([50.23, -122.55], 12, { animate: false });
        for (let i = 0; i < 60 && !window.tfLeaflet.getPane("glaciers").querySelector("canvas"); i++) await new Promise((ok) => setTimeout(ok, 100));
        const cv = window.tfLeaflet.getPane("glaciers").querySelector("canvas"), through = !cv || getComputedStyle(cv).pointerEvents === "none";
        return { on: (new DOMParser().parseFromString(on, "text/html").body.textContent || ""), off, lead, resort, through };
      });
      if (!/On a glacier: crevasses possible/.test(r.on) || !/Test Glacier/.test(r.on) || !/Randolph Glacier Inventory 6\.0/.test(r.on) || !/from images of 2004 to 2006/.test(r.on) || !/1,650 m to 2,480 m/.test(r.on) || /\b(undefined|NaN|null)\b/.test(r.on))
        throw new Error(`This spot on a glacier reads: ${r.on.replace(/\s+/g, " ").slice(0, 300)}`);
      if (r.off) throw new Error("This spot off the glacier still says it is on one");
      if (!/Crosses a glacier: crevasses possible/.test(r.lead) || !/Test Glacier/.test(r.lead) || !/Randolph/.test(r.lead)) throw new Error(`a tour crossing the glacier leads with: "${r.lead}"`);
      if (r.resort) throw new Error("a resort run on a glacier got the glacier line");
      if (!r.through) throw new Error("the glaciers' canvas takes taps (the layers under it can't be tapped)");
      if (/\b(safe|safer|safest)\b/i.test(r.on + r.lead)) throw new Error("the glacier lines use safe/safer/safest");
    }, 300);
    await step(p, sport, "Glaciers: reported crevasses show as pins with their report, and on This spot and a tour's card", async () => {
      const r = await page.evaluate(async () => {
        const G = window.tfGlaciers, S = window.tfSki, txt = (h) => new DOMParser().parseFromString(h, "text/html").body.textContent.replace(/\s+/g, " ");
        G.reload();
        await G.ensure(50.23, -122.55); await G.ensure(50.40, -122.55);
        const on = txt(G.spotHtml(50.23, -122.55)), offOutline = txt(G.spotHtml(50.40, -122.55)), none = G.spotHtml(50.30, -122.55);
        const mine = !document.getElementById("skRcTag"), tag = document.getElementById("skRcTag") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "skRcTag" }));
        window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: { type: "snowmobile", lines: [[[50.18, -122.545], [50.30, -122.545]]] } } }));
        for (let i = 0; i < 50 && !document.getElementById("glLead"); i++) await new Promise((ok) => setTimeout(ok, 50));
        const el = document.getElementById("glLead"), lead = el ? el.textContent.replace(/\s+/g, " ") : "", btn = !!(el && el.querySelector("button.gl-cr"));
        if (mine) tag.remove(); if (el) el.remove();
        // The pins, with the Glaciers switch on.
        const was = S.layerOn; S.layerOn = (k) => k === "glacier" || was(k);
        const map = window.tfLeaflet;
        let pins = 0, box = "", boxOpen = false;
        try {
          map.setView([50.235, -122.545], 12, { animate: false });
          window.dispatchEvent(new Event("tf:ski-layers"));
          for (let i = 0; i < 60 && !pins; i++) { await new Promise((ok) => setTimeout(ok, 100)); pins = 0; map.eachLayer((l) => { if (l.options && l.options.pin3d && l.options.pin3d.i === "crevasse") pins++; }); }
          let pin = null; map.eachLayer((l) => { if (!pin && l.options && l.options.pin3d && l.options.pin3d.i === "crevasse") pin = l; });
          if (pin) pin.fire("click");
          const d = document.querySelector("dialog.gl-dlg");
          boxOpen = !!(d && d.open); box = d ? d.textContent.replace(/\s+/g, " ") : "";
          if (d && d.open) d.close();
        } finally { S.layerOn = was; window.dispatchEvent(new Event("tf:ski-layers")); }
        return { on, offOutline, none, lead, btn, pins, box, boxOpen };
      });
      if (!/Crevasse reports within 2 km: 1\./.test(r.on) || !/Test Icefield Tour/.test(r.on) || !/Oct 30, 2025/.test(r.on)) throw new Error(`This spot on the glacier doesn't name the crevasse report: ${r.on.slice(0, 300)}`);
      if (!/Crevasses reported nearby/.test(r.offOutline) || !/Test Col/.test(r.offOutline)) throw new Error(`This spot off the outlines doesn't name the crevasse report by it: ${r.offOutline.slice(0, 300)}`);
      if (r.none) throw new Error("This spot with no glacier and no report near still shows a glacier line");
      if (!/Goes onto a glacier/.test(r.lead) || !/Crevasse reports within 500 m: 1\./.test(r.lead) || !r.btn) throw new Error(`a snowmobile trail by a crevasse report leads with: "${r.lead}"`);
      if (r.pins !== 1) throw new Error(`${r.pins} crevasse report pins in view (1 expected)`);
      if (!r.boxOpen || !/Slots still open, check your bridges!/.test(r.box) || !/Oct 30, 2025/.test(r.box) || !/Avalanche Canada riders' report/.test(r.box) || !/Report list updated 2 h ago/.test(r.box) || !/Full report/.test(r.box))
        throw new Error(`a tap on the crevasse pin shows: ${r.box.slice(0, 400)}`);
      if (/\b(undefined|NaN|null)\b/.test(r.on + r.offOutline + r.lead + r.box)) throw new Error("a raw value shows on a crevasse report");
      if (/\b(safe|safer|safest)\b/i.test(r.on + r.offOutline + r.lead + r.box)) throw new Error("the crevasse reports use safe/safer/safest");
    }, 300);
    // Crevasses and avalanches skiers and riders saw (alex 2026-12-16: "can we report a crevasse from the app?" yes, "same for
    // avalanches", and "yes add that" to a link to Avalanche Canada's own form). This spot lists the ones within 2 km with
    // their day and distance and offers both kinds; a 10-day-old avalanche (past its 7 days) and a skier's parking note
    // stay out; Avalanche Canada's form is linked once on the card (never twice: the riders' avalanche reports fold above
    // leaves it to the box); the crevasse one is a pin with the glacier layer whose box says nobody checked it; and never
    // an all-clear. Supabase is cut off here, so the step answers the reports read itself.
    await step(p, sport, "Crevasses and avalanches: This spot lists and offers them, with Avalanche Canada's form once", async () => {
      const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
      const rows = [{ id: 81, user_id: "a", kind: "crevasse", lat: 50.236, lon: -122.546, road_name: null, note: "Open slot by the col", created_at: ago(30) },
        { id: 82, user_id: "b", kind: "avalanche", lat: 50.24, lon: -122.55, road_name: null, note: null, created_at: ago(5) },
        { id: 83, user_id: "c", kind: "avalanche", lat: 50.236, lon: -122.546, road_name: null, note: null, created_at: ago(240) },
        { id: 84, user_id: "d", kind: "lot_full", lat: 50.236, lon: -122.546, road_name: null, note: null, created_at: ago(1) }];
      await page.route(/\/rest\/v1\/road_reports/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(rows) }));
      try {
        const r = await page.evaluate(async () => {
          const S = window.tfSki, map = window.tfLeaflet;
          try { localStorage.removeItem("tf:roadReps"); } catch {}
          // Read afresh (an earlier step may have read this area with no reports in the last 5 minutes).
          if (window.tfRoadReports && window.tfRoadReports.load) await window.tfRoadReports.load([49.735, -123.045, 50.735, -122.045], true);
          map.setView([50.235, -122.545], 13, { animate: false });
          window.tfSkiSpot(50.235, -122.545);
          const box = () => document.getElementById("skSpotRep");
          for (let i = 0; i < 100 && !(box() && box().querySelector(".rr-list")); i++) await new Promise((ok) => setTimeout(ok, 100));
          // The riders' avalanche reports fold fills after the terrain is read.
          const minIn = () => { const m = document.getElementById("skSpotMin"); return !!(m && m.querySelector("details") && !/Loading riders/.test(m.textContent)); };
          for (let i = 0; i < 60 && !minIn(); i++) await new Promise((ok) => setTimeout(ok, 100));
          // The terrain is cut off in the phone test, so the fold may never come: then it gets the fold's own link line,
          // to check that only one of the two shows.
          if (!minIn()) { const m = document.getElementById("skSpotMin"); if (m) m.innerHTML = '<details class="sk-fold" open><summary>Avalanches reported by riders nearby</summary><p class="sk-note sk-minform"><a href="https://avalanche.ca/mountain-information-network/submit">Saw an avalanche? Report it to Avalanche Canada</a></p></details>'; }
          const b = box(), txt = b ? b.textContent.replace(/\s+/g, " ") : "(no box)";
          // What the form offers (the test isn't signed in, so read from the kinds' own list).
          const kinds = Object.entries(window.tfRoadReports.KINDS).filter(([, k]) => k.sets.includes("hazard")).map(([c]) => c);
          // The riders' reports fold open, as someone reading it: Avalanche Canada's form is still linked once (shown).
          const fold = document.querySelector("#skSpotMin details"); if (fold) fold.open = true;
          const card = document.getElementById("skSpot") || (b && b.closest("[id]") && b.parentElement);
          const forms = card ? [...card.querySelectorAll('a[href*="mountain-information-network/submit"]')].filter((a) => a.getClientRects().length).length : 0;
          const items = b ? b.querySelectorAll(".rr-list li").length : 0;
          // The pin, with the Glaciers switch on.
          const was = S.layerOn; S.layerOn = (k) => k === "glacier" || was(k);
          let rider = null, dlg = "";
          try {
            window.dispatchEvent(new Event("tf:ski-layers"));
            for (let i = 0; i < 80 && !rider; i++) { await new Promise((ok) => setTimeout(ok, 100)); map.eachLayer((l) => { if (!rider && l.options && l.options.pin3d && l.options.pin3d.i === "crevasse" && /Crevasse seen/.test(l.options.title || "")) rider = l; }); }
            if (rider) { rider.fire("click"); const d = document.querySelector("dialog.gl-dlg"); dlg = d ? d.textContent.replace(/\s+/g, " ") : ""; if (d && d.open) d.close(); }
          } finally { S.layerOn = was; window.dispatchEvent(new Event("tf:ski-layers")); }
          return { txt, kinds, forms, items, pin: !!rider, dlg };
        });
        if (r.items !== 2 || !/Crevasse seen/.test(r.txt) || !/Avalanche seen/.test(r.txt) || !/Open slot by the col/.test(r.txt) || /Parking lot full/.test(r.txt))
          throw new Error(`This spot's crevasse and avalanche reports read (${r.items} listed): ${r.txt.slice(0, 400)}`);
        if (!/away/.test(r.txt) || !/may be out of date/.test(r.txt) || !/Not checked by Trail Finder/.test(r.txt)) throw new Error(`the reports don't say how far, how old or that nobody checked them: ${r.txt.slice(0, 300)}`);
        if (r.forms !== 1) throw new Error(`Avalanche Canada's report form is linked ${r.forms} times on This spot (once expected)`);
        if (r.kinds.join() !== "crevasse,avalanche") throw new Error(`This spot offers: ${r.kinds.join()}`);
        if (!r.pin || !/Rider report/.test(r.dlg) || !/Not checked by Trail Finder/.test(r.dlg) || !/Open slot by the col/.test(r.dlg)) throw new Error(`the rider's crevasse pin (${r.pin}) shows: ${r.dlg.slice(0, 300)}`);
        if (/\b(undefined|NaN|null)\b/.test(r.txt + r.dlg) || /\b(safe|safer|safest|no crevasses|no avalanches)\b/i.test(r.txt + r.dlg)) throw new Error("a raw value or an all-clear on the crevasse and avalanche reports");
      } finally {
        await page.unroute(/\/rest\/v1\/road_reports/).catch(() => {});
        await page.evaluate(() => { try { localStorage.removeItem("tf:roadReps"); } catch {} const x = document.querySelector("#skiPane .sk-x"); x && x.click(); }).catch(() => {});
      }
    }, 300);
    // alex 2026-12-16 ("I feel like the winter map lag more than before", iPhone): glaciers came and went within a fifth
    // of a screen of the view, so almost every pan added or took out some, and each change went to the phone's own map
    // (which rebuilds its shapes): 409 adds and 406 removals over 10 pans at Whistler. A pan that takes a glacier just
    // past the view and back now changes nothing; one far away still takes it out (memory). Fails without the fix
    // (1 removal + 1 add on the short pan).
    await step(p, sport, "Glaciers: a short pan back and forth adds or takes out none (no resend to the phone's map)", async () => {
      const r = await page.evaluate(async () => {
        const G = window.tfGlaciers, S = window.tfSki, map = window.tfLeaflet;
        const gl = (l) => l && l.options && l.options.renderer && l.options.renderer.options && l.options.renderer.options.pane === "glaciers";
        const count = () => { let n = 0; map.eachLayer((l) => { if (gl(l)) n++; }); return n; };
        const settle = () => new Promise((ok) => setTimeout(ok, 400));
        const was = S.layerOn; S.layerOn = (k) => k === "glacier" || was(k);
        let changes = 0, first = 0, far = -1;
        const on = (e) => { if (gl(e.layer)) changes++; };
        try {
          G.reload(); await G.ensure(50.23, -122.55);
          map.setView([50.23, -122.55], 12, { animate: false });
          window.dispatchEvent(new Event("tf:ski-layers"));
          for (let i = 0; i < 40 && !count(); i++) await settle();
          first = count();
          // The view's west edge a quarter of a view past the glacier's east edge (-122.50), then back.
          const b = map.getBounds(), w = b.getEast() - b.getWest(), px = map.getSize().x;
          const dx = Math.round(((-122.50 + 0.25 * w - b.getWest()) / w) * px);
          map.on("layeradd", on); map.on("layerremove", on);
          map.panBy([dx, 0], { animate: false }); await settle();
          map.panBy([-dx, 0], { animate: false }); await settle();
          map.off("layeradd", on); map.off("layerremove", on);
          map.panBy([px * 3, 0], { animate: false }); await settle();
          far = count();
        } finally { S.layerOn = was; window.dispatchEvent(new Event("tf:ski-layers")); }
        return { first, changes, far };
      });
      if (r.first !== 1) throw new Error(`${r.first} glaciers drawn at the stand-in glacier (1 expected)`);
      if (r.changes) throw new Error(`a short pan past the glacier and back added or took out a glacier ${r.changes} time(s): each is sent again to the phone's own map`);
      if (r.far !== 0) throw new Error(`3 screens away the glacier is still kept (${r.far})`);
    }, 300);
  }

  // Uphill routes and closed areas (uphill.js, alex 2026-12-02): read live from Whistler Blackcomb's terrain status map
  // (its public ArcGIS layers); stand-in answers here, one route and one permanently closed area, so the box is checked
  // for its status, the resort's name and no raw values (undefined, NaN, null).
  if (sport === "ski") {
    const fake = (u) => /Permanent_Closures/.test(u)
      ? { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [[[-122.89, 50.10], [-122.88, 50.10], [-122.88, 50.11], [-122.89, 50.10]]] }, properties: { NAME: "Test Closure", MOUNTAIN: "Blackcomb" } }] }
      : /Backcountry_Access/.test(u)
        ? { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "LineString", coordinates: [[-122.95, 50.09], [-122.94, 50.08]] }, properties: { Name: "Test Route", mountain: "Whistler", status: "1", Timestamp: Date.now() - 864e5 } }] }
        : /WB_Zones/.test(u)
          ? { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [[[-122.90, 50.10], [-122.89, 50.10], [-122.89, 50.11], [-122.90, 50.10]]] }, properties: { Name: "Test Zone", mountain: "Blackcomb", status: "3", Timestamp: Date.now() - 864e5 } }] }
          : { type: "FeatureCollection", features: [] };
    await page.route(/services3\.arcgis\.com\/.+\/query\?/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(fake(r.request().url())) }));
    await step(p, sport, "Uphill routes: a route's box and a permanently closed area", async () => {
      await page.waitForFunction(() => !!window.tfUphill, null, { timeout: 15000 });
      await page.evaluate(() => { window.tfLeaflet.setView([50.09, -122.93], 13, { animate: false }); return window.tfUphill.poll(); });
      await page.waitForFunction(() => window.tfUphill.items("wb").length === 3, null, { timeout: 15000 });
      // A closed area's box says it's closed and what the resort gives as reasons (alex 2026-12-03: "when we click on the zone
      // it should tell that that zone it close and why").
      for (const [n, want] of [["Test Route", /Open/], ["Test Closure", /permanently closed[\s\S]*Why it's closed[\s\S]*Mountain safety/], ["Test Zone", /Closed today[\s\S]*Why it's closed[\s\S]*avalanche danger/]]) {
        // Closed in the page, then the next box waited for by its name: Escape's close can land after the next open in
        // WebKit (CI 2026-12-02: the second box read empty).
        await page.evaluate(() => { const d = document.querySelector("dialog.uh-dlg[open]"); if (d) d.close(); });
        await page.evaluate((n) => window.tfUphill.open(n), n);
        await page.waitForFunction((n) => ((document.querySelector("dialog.uh-dlg[open] h2") || {}).textContent || "") === n, n, { timeout: 5000 }).catch(() => {});
        const t = await page.evaluate(() => (document.querySelector("dialog.uh-dlg[open]") || {}).textContent || "");
        if (!want.test(t) || !/Whistler Blackcomb/.test(t) || /\b(undefined|NaN|null)\b/.test(t)) throw new Error(`the box of ${n} reads: ${t.replace(/\s+/g, " ").slice(0, 200)}`);
      }
      await page.evaluate(() => { const d = document.querySelector("dialog.uh-dlg[open]"); if (d) d.close(); });
    }, 500);
    // A lift's or run's details at the resort list its closed areas; a tap opens the area's box (alex 2026-12-02: "when a
    // click on resort in skiing. i want to see the zone close and permenatly close in the resort").
    await step(p, sport, "Uphill routes: closed areas on a lift's details", async () => {
      await page.evaluate(() => { const el = document.createElement("div"); el.id = "uhTestSlot"; el.innerHTML = window.tfUphill.closedSlot(50.09, -122.93); document.body.appendChild(el); });
      await page.waitForFunction(() => document.querySelector("#uhTestSlot .uh-zones button"), null, { timeout: 5000 }).catch(() => {});
      const t = await page.evaluate(() => (document.getElementById("uhTestSlot") || {}).textContent || "");
      if (!/Closed areas at Whistler Blackcomb/.test(t) || !/Test Closure\s*Permanently closed/.test(t) || /Test Route/.test(t) || /\b(undefined|NaN|null)\b/.test(t)) throw new Error(`the list reads: ${t.replace(/\s+/g, " ").slice(0, 200)}`);
      // (the slot is taken out whatever happens: left on the page, it broke every later step's layout check)
      const clean = () => page.evaluate(() => { const d = document.querySelector("dialog.uh-dlg[open]"); if (d) d.close(); const el = document.getElementById("uhTestSlot"); if (el) el.remove(); });
      try {
        await page.evaluate(() => [...document.querySelectorAll("#uhTestSlot .uh-zones button")].find((b) => /Test Closure/.test(b.dataset.uhKey)).click());
        await page.waitForFunction(() => ((document.querySelector("dialog.uh-dlg[open] h2") || {}).textContent || "") === "Test Closure", null, { timeout: 5000 })
          .catch(() => { throw new Error("tapping Test Closure didn't open its box"); });
      } finally { await clean(); }
    }, 500);
    await page.unroute(/services3\.arcgis\.com\/.+\/query\?/);
    // A resort with its uphill status on its own page (Bromont, read by the lift status function's ?up=): a dot with
    // the list of its routes.
    await page.route(/super-service\?up=bromont/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({ up: { bromont: { name: "Bromont", page: "https://www.bromontmontagne.com/conditions-detaillees/", t: new Date().toISOString(),
        routes: [{ n: "Corridor d'ascension Brome", s: "open", g: "Versant du Village" }, { n: "Mielleuse", s: "closed", g: "Versant de la Côte Ouest" }] } } }) }));
    await step(p, sport, "Uphill routes: a resort's list from its own page", async () => {
      await page.evaluate(() => { window.tfLeaflet.setView([45.302, -72.6385], 13, { animate: false }); return window.tfUphill.poll(); });
      await page.waitForFunction(() => window.tfUphill.items("bromont").length === 1, null, { timeout: 15000 });
      await page.evaluate(() => window.tfUphill.open("Bromont"));
      await page.waitForFunction(() => /Bromont/.test((document.querySelector("dialog.uh-dlg[open] h2") || {}).textContent || ""), null, { timeout: 5000 }).catch(() => {});
      const t = await page.evaluate(() => (document.querySelector("dialog.uh-dlg[open]") || {}).textContent || "");
      if (!/1 of 2 open/.test(t) || !/Corridor d'ascension Brome/.test(t) || /\b(undefined|NaN|null)\b/.test(t)) throw new Error(`Bromont's box reads: ${t.replace(/\s+/g, " ").slice(0, 200)}`);
      await page.evaluate(() => { const d = document.querySelector("dialog.uh-dlg[open]"); if (d) d.close(); });
    }, 500);
    await page.unroute(/super-service\?up=bromont/);
    await wait(300);
  }

  // Skiing bug hunt 2026-12-10 (G5): Rogers Pass, uphill, freeride, slackcountry, heli and cat skiing.
  if (sport === "ski") {
    // Rogers Pass (rogers.js): a status file 3 days old with no end time showed its areas "open" as today's (the status
    // was read once per app open, and live() only looked at validUntil); "a.m.." after a time. Stand-in status files
    // shaped like data/rogers-status.json: an old one, then today's after the app comes back to the screen 16 min later.
    await step(p, sport, "Rogers Pass: an old status isn't today's, and it's read again", async () => {
      await page.waitForFunction(() => !!(window.tfRogers && document.getElementById("rogersBtn")), null, { timeout: 15000 });
      const r = await page.evaluate(async () => {
        const pt = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
        const ring = [51.32, -117.55, 51.32, -117.49, 51.28, -117.49, 51.28, -117.55, 51.32, -117.55];
        const mk = (d, o) => ({ source: "Parks Canada", day: pt(d), posted: true, summer: false, validFrom: new Date(d - 3600e3).toISOString(), ...o,
          areas: [{ id: "Area:test", name: "Test Area", block: "Test Area", group: "R", open: true, parent: null, center: [51.30, -117.52], rings: [ring] }], parking: [{ id: "Lot:test", name: "Test Lot", open: true, lat: 51.30, lon: -117.52 }] });
        const end = new Date(); end.setHours(31, 0, 0, 0);   // 7 am tomorrow: reads "a.m."
        const old = mk(Date.now() - 3 * 864e5, { checkedAt: new Date(Date.now() - 3 * 864e5).toISOString() });
        const now = mk(Date.now(), { validUntil: end.toISOString(), checkedAt: new Date(Date.now() - 4 * 3600e3).toISOString() });
        let serve = old; const real = window.fetch, card = () => (document.getElementById("rpCard") || {}).textContent || "", out = {};
        const until = async (f) => { for (let i = 0; i < 150 && !f(); i++) await new Promise((res) => setTimeout(res, 100)); };
        window.fetch = (u, o) => (/data\/rogers-status\.json/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify(serve), { headers: { "content-type": "application/json" } })) : real(u, o));
        const b = document.getElementById("rogersBtn"), was = b.getAttribute("aria-pressed") === "true";
        try {
          window.tfLeaflet.setView([51.30, -117.52], 12, { animate: false });
          if (!was) b.click();
          await until(() => window.tfRogers.areaAt(51.30, -117.52) && /Rogers Pass today\s*\S/.test(card()) && !/Loading/.test(card()));
          out.oldArea = window.tfRogers.areaAt(51.30, -117.52); out.oldCard = card();
          serve = now; const n = Date.now; Date.now = () => n() + 16 * 60e3;
          try { document.dispatchEvent(new Event("visibilitychange")); } finally { Date.now = n; }
          await until(() => /Parks Canada posted it/.test(card()));
          out.newArea = window.tfRogers.areaAt(51.30, -117.52); out.newCard = card();
        } finally { window.fetch = real; if (!was && b.getAttribute("aria-pressed") === "true") b.click(); }
        return out;
      });
      const flat = (t) => (t || "").replace(/\s+/g, " ").slice(0, 220);
      if (!r.oldArea || r.oldArea[0].open || !/hasn't reached the app yet/.test(r.oldCard)) throw new Error(`a 3-day-old status counts as today's: ${JSON.stringify(r.oldArea)} ${flat(r.oldCard)}`);
      if (!r.newArea || !r.newArea[0].open || !/Parks Canada posted it/.test(r.newCard)) throw new Error(`today's status wasn't read again when the app came back: ${flat(r.newCard)}`);
      if (/\.\./.test(r.oldCard + r.newCard) || /\b(undefined|NaN|null)\b/.test(r.oldCard + r.newCard)) throw new Error(`the card reads: ${flat(r.newCard)}`);
    }, 500);
    // Uphill routes (uphill.js): a route set "Open" on 2024-11-24 drew green as today's; "Whister" (the resort's typo)
    // showed as is; a closed-zones layer that didn't answer read "None marked closed"; a failed read said "Read just now"
    // over older items, kept with no age limit. Stand-ins shaped like Whistler Blackcomb's ArcGIS answers (2026-12-10).
    await step(p, sport, "Uphill routes: old statuses and layers that didn't answer", async () => {
      let mode = "good";
      const fc = (features) => ({ type: "FeatureCollection", features });
      const ans = (u) => mode === "down" || (mode === "part" && /WB_Zones|Lakeside|Rockfall|Permanent/.test(u)) ? null
        : /Backcountry_Access/.test(u) ? fc([{ type: "Feature", geometry: { type: "LineString", coordinates: [[-122.95, 50.09], [-122.94, 50.08]] }, properties: { Name: "Old Route", mountain: "Whister", status: 1, Timestamp: Date.parse("2024-11-24T18:00:00Z") } },
          { type: "Feature", geometry: { type: "LineString", coordinates: [[-122.95, 50.09], [-122.93, 50.08]] }, properties: { Name: "New Route", mountain: "Blackcomb", status: 1, Timestamp: Date.now() - 864e5 } }]) : fc([]);
      await page.route(/services3\.arcgis\.com\/.+\/query\?/, (r) => { const b = ans(r.request().url()); return r.fulfill(b ? { contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(b) } : { status: 500, headers: { "access-control-allow-origin": "*" }, body: "" }); });
      const box = (n) => page.evaluate(async (n) => { let d = document.querySelector("dialog.uh-dlg[open]"); if (d) d.close(); window.tfUphill.open(n); await new Promise((res) => setTimeout(res, 300)); d = document.querySelector("dialog.uh-dlg[open]"); const t = d ? d.textContent.replace(/\s+/g, " ") : "", c = d ? getComputedStyle(d.querySelector(".uh-state")).getPropertyValue("--c").trim() : ""; if (d) d.close(); return { t, c }; }, n);
      const slot = () => page.evaluate(async () => { const el = document.createElement("div"); el.innerHTML = window.tfUphill.closedSlot(50.09, -122.93); document.body.appendChild(el); await new Promise((res) => setTimeout(res, 300)); const t = el.textContent; el.remove(); return t; });
      const later = (min) => page.evaluate(async (min) => { const n = Date.now; Date.now = () => n() + min * 60e3; try { await window.tfUphill.poll(); } finally { Date.now = n; } }, min);
      try {
        await page.evaluate(() => { window.tfLeaflet.setView([50.09, -122.93], 13, { animate: false }); return window.tfUphill.poll(); });
        const o = await box("Old Route");
        if (o.c !== "#868e96" || !/Status not updated by the resort since Nov 24, 2024/.test(o.t) || !/Mountain\s*Whistler/.test(o.t) || /Whister/.test(o.t)) throw new Error(`a route set in 2024 reads (${o.c}): ${o.t.slice(0, 220)}`);
        mode = "part"; await page.evaluate(() => window.tfUphill.poll());
        const sl = await slot();
        if (/None marked closed/.test(sl) || !/didn't answer for its closed zones/.test(sl)) throw new Error(`closed zones that didn't answer read: ${sl.slice(0, 200)}`);
        mode = "good"; await page.evaluate(() => window.tfUphill.poll());
        mode = "down"; await later(10);
        const d = await box("New Route");
        if (/Read just now/.test(d.t) || !/didn't answer just now: this is what it showed/.test(d.t)) throw new Error(`a failed read reads: ${d.t.slice(0, 220)}`);
        await later(45);
        const left = await page.evaluate(() => window.tfUphill.items("wb").length);
        if (left) throw new Error(`${left} items kept from a read 45 min old`);
      } finally { await page.unroute(/services3\.arcgis\.com\/.+\/query\?/); }
    }, 500);
    // Freeride (freeride.js): Sky Pilot's NW Face, an OpenStreetMap downhill piste 5 km from any ski lift, read "In the
    // ski area: skied when ski patrol opens it". A stand-in line there, and one by Cypress Mountain's Lions Express.
    await step(p, sport, "Freeride: a line far from any ski lift is a backcountry line", async () => {
      await page.waitForFunction(() => !!(window.tfFreeride && window.tfFreeride.isFree), null, { timeout: 15000 });
      const r = await page.evaluate(async () => {
        const one = async (id, name, a, b) => {
          const item = { id, src: "osm", type: "resort", name, diff: "expert", tags: { "piste:type": "downhill" }, lines: [[a, b]] };
          const box = document.createElement("div"), el = document.createElement("div"); box.append(el); document.body.append(box);
          try {
            window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item, el } }));
            let t = ""; for (let i = 0; i < 80; i++) { t = ((box.querySelector(".fr-sec") || {}).textContent || "").replace(/\s+/g, " "); if (/In the ski area|Backcountry line/.test(t)) break; await new Promise((res) => setTimeout(res, 100)); }
            return t;
          } finally { box.remove(); }
        };
        return { far: await one("test-fr-far", "Test Face", [49.634, -123.088], [49.630, -123.085]), near: await one("test-fr-near", "Test Bowl", [49.405, -123.193], [49.402, -123.19]) };
      });
      if (!/Backcountry line/.test(r.far) || /In the ski area/.test(r.far)) throw new Error(`a line 5 km from any lift reads: ${r.far.slice(0, 160)}`);
      if (!/In the ski area/.test(r.near)) throw new Error(`a line by a resort's lift reads: ${r.near.slice(0, 160)}`);
    }, 500);
    // Heli and cat skiing (helicat.js): the list file failing read "0 operations … No operation matches"; Powder Mountain
    // (no tenure areas mapped, its office in Whistler) read "0 km to its base" from Whistler.
    await step(p, sport, "Heli and cat skiing: a list that didn't load, and no 0 km base", async () => {
      const shut = (pg) => pg.evaluate(() => { const d = document.querySelector("dialog.hc-dlg[open]"); if (d) d.close(); });
      const pg = await p.ctx.newPage();
      let fail = "";
      try {
        await pg.route(/data\/helicat\.json/, (r) => r.abort());
        await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await pg.waitForFunction(() => !!document.querySelector(".hc-open"), null, { timeout: 30_000 });
        await pg.evaluate(() => document.querySelector(".hc-open").click());
        await pg.waitForFunction(() => !!document.querySelector("dialog.hc-dlg[open]"), null, { timeout: 10_000 }).catch(() => {});
        fail = await pg.evaluate(() => ((document.querySelector("dialog.hc-dlg[open]") || {}).textContent || "").replace(/\s+/g, " "));
      } finally { await pg.close().catch(() => {}); }
      if (/\b0 operations\b|No operation matches/.test(fail) || !/Couldn't load the list of operations/.test(fail)) throw new Error(`with its file failing the list reads: ${fail.slice(0, 160)}`);
      await page.evaluate(() => { window.tfLeaflet.setView([50.1163, -122.9574], 12, { animate: false }); });
      const row = await page.evaluate(async () => { document.querySelector(".hc-open").click(); for (let i = 0; i < 50 && !document.querySelector("dialog.hc-dlg[open] [data-id]"); i++) await new Promise((res) => setTimeout(res, 100)); const b = [...document.querySelectorAll("dialog.hc-dlg[open] [data-id]")].find((x) => /Powder Mountain/.test(x.textContent)); return b ? b.textContent.replace(/\s+/g, " ") : "none"; });
      await shut(page);
      if (row === "none" || /\b0 km to its base/.test(row)) throw new Error(`Powder Mountain's row from Whistler reads: ${row}`);
    }, 500);
    // Slackcountry (slackcountry.js): Musical Bumps had a hand class 2 (Challenging) under the calculated 3 with no source,
    // and lost "(estimated)". Only a class with an official source (the Spearhead Traverse: Avalanche Canada) has no "(estimated)".
    await step(p, sport, "Slackcountry: a terrain class is an estimate unless it has an official source", async () => {
      const r = await page.evaluate(async () => {
        await window.tfSlack.load();
        const h = async (id) => { window.tfSlack.open(id); for (let i = 0; i < 50 && !document.querySelector("dialog.sc-dlg[open] h3"); i++) await new Promise((res) => setTimeout(res, 100)); const t = ((document.querySelector("dialog.sc-dlg[open] h3") || {}).textContent || "").replace(/\s+/g, " "); const d = document.querySelector("dialog.sc-dlg[open]"); if (d) d.close(); return t; };
        return { bumps: await h("bumps"), spearhead: await h("spearhead") };
      });
      if (!/Complex \(estimated\)/.test(r.bumps)) throw new Error(`Musical Bumps reads: ${r.bumps}`);
      if (!/Complex/.test(r.spearhead) || /estimated/.test(r.spearhead)) throw new Error(`the Spearhead Traverse reads: ${r.spearhead}`);
    }, 500);
  }

  // Map buttons: Layers, then 3D (on and off).
  if (await visible(page, "#layersBtn")) {
    await step(p, sport, "Layers", () => tap(page, "#layersBtn"));
    // alex 2026-12-08 (Adventure moto, computer): "take the more out. leave it open". Layers has no folded
    // "More layers" part: every layer shows, in every sport.
    await step(p, sport, "Layers: every layer shows, nothing folded away", async () => {
      const f = await page.evaluate(() => [...document.querySelectorAll("#layersMenu details")].filter((d) => d.getClientRects().length && !d.open).map((d) => (d.querySelector("summary") || d).textContent.trim()));
      if (f.length) throw new Error(`Layers folds away: ${f.join(", ")}`);
      // alex 2026-12-08: "put sun and shades here", with Radar, Clouds and Smoke at the top of Layers.
      const near = await page.evaluate(() => { const s = document.getElementById("shadeBtn"), w = document.getElementById("smokeBtn") || document.getElementById("cloudBtn") || document.getElementById("radarBtn"); return !s || !w || s.parentElement === w.parentElement; });
      if (!near) throw new Error("Sun and shade isn't with Radar, Clouds and Smoke");
    });
    await tap(page, "#layersBtn").catch(() => page.keyboard.press("Escape"));
    await wait(500);
    // A style tapped in Layers closes Layers and shows on the map (alex 2026-11-30), in every sport; the picked one keeps the map as it is.
    await step(p, sport, "Layers → a map style closes Layers", async () => {
      await tap(page, "#layersBtn");
      await tap(page, "#lmTiles [aria-checked=true]");
      await page.waitForSelector("#layersMenu", { state: "hidden", timeout: 3000 });
    });
    if (!(await page.locator("#layersMenu").isHidden().catch(() => true))) await tap(page, "#lmClose").catch(() => page.keyboard.press("Escape"));
    await wait(500);
    // Offline maps without a route (alex, 2026-10-31): the first row of Layers opens the Offline maps card. Phones only:
    // a computer's Layers has no such row (Offline maps is in ☰ Menu there, tried above).
    if (!desk) await step(p, sport, "Layers → Save this area offline", async () => {
      await tap(page, "#layersBtn");
      await tap(page, "#lmOffline");
      await page.waitForSelector(".offline-card:not([hidden])", { state: "visible", timeout: 5000 });
    });
    await tap(page, ".offline-card [data-x]").catch(() => page.keyboard.press("Escape"));
    await wait(500);
  }
  if (await visible(page, "#btn3d")) {
    const on = await page.locator("#btn3d").first().getAttribute("aria-pressed") === "true";
    await step(p, sport, on ? "3D map off" : "3D map", () => tap(page, "#btn3d"), on ? 3000 : 8000);
    await step(p, sport, on ? "3D map back on" : "3D map off", () => tap(page, "#btn3d"), on ? 8000 : 3000);
  } else note(p, sport, "3D button", false, "the 3D button isn't showing");
  if (sport === "ski") await groundWhole(p);

  console.log(`    (cut off, as planned: ${[...p.blocked].sort().join(", ") || "nothing"})`);
  await p.ctx.close();
}

// Skiing 3D, Winter, at Kicking Horse's base, where last winter's photos have big cloudy holes (83% of one tile): the
// ground must be whole, never the blue sky showing through (alex's "broken mountains", 2026-10-27). Counts the
// screen pixels of the 3D map's sky colour (#9fb3c8) below the horizon.
async function groundWhole(p) {
  const { page } = p;
  await step(p, "ski", "3D ground has no holes (Kicking Horse)", async () => {
    const ok = await page.evaluate(() => !!(window.trailMap3d && document.querySelector("#btn3d.on")));
    if (!ok) throw new Error("the 3D map isn't on");
    await page.evaluate(() => window.trailMap3d.jumpTo({ center: [-117.06, 51.295], zoom: 13.5, pitch: 60, bearing: 260 }));
    await wait(25_000);
    // Only the band below the horizon (30% to 65% of the height) is photographed and sent back to the page: a whole
    // 1440 x 900 screenshot as text, twice per run, helped the computer test run out of memory (2 GB) on 2026-11-26.
    const vp = page.viewportSize(), cy0 = Math.round(vp.height * 0.3), cy1 = Math.round(vp.height * 0.65);
    const shot = (await page.screenshot({ clip: { x: 0, y: cy0, width: vp.width, height: cy1 - cy0 } })).toString("base64");
    const sky = await page.evaluate(async (b64) => {
      const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
      const cv = new OffscreenCanvas(img.width, img.height), cx = cv.getContext("2d");
      cx.drawImage(img, 0, 0);
      const d = cx.getImageData(0, 0, img.width, img.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 159) < 9 && Math.abs(d[i + 1] - 179) < 9 && Math.abs(d[i + 2] - 200) < 9) n++;
      return n / (d.length / 4);
    }, shot);
    if (sky > 0.015) throw new Error(`${Math.round(sky * 100)}% of the ground shows the sky through holes`);
  }, 0);
}

// ---------- App builds: never the old 3D map, and Skiing on Winter (alex 2026-11-21) ----------
// alex updated the iPhone app, and leaving 3D in Skiing showed summer Satellite, like an old version of the app: "I don't
// want that to happen again", "winter should always be by default in skiing". These checks open the page as the phone
// apps do, with a stand-in for the app (Capacitor and its TrailMap plugin, answering as an app build does), and fail if:
//  - native-map.js's FULL asks for a key the first iPhone builds with native 3D only (FIRST_FULL) don't report, or the
//    next build's NativeLayers.swift drops one of FULL's: those builds would go back to the web 3D map;
//  - on such an iPhone build any way into 3D (the 3D button, a two-finger tilt, another script clicking 3D) builds the
//    web 3D map, also when the native screen can't open, or 3D opens again by itself after Back;
//  - Skiing doesn't open on Winter (the flat map, native 3D, the web 3D photos) though a summer style was picked there
//    before: on the iPhone app, the Android app (alex's native 3D) and the website.
// The keys iPhone build 150 reports (TrailMap.features), the first with native 3D only (#871): never take one out.
const FIRST_FULL = { build: 150, keys: ["avy", "fingers", "fish", "fish-creeks", "fish-depth", "flyover", "ground", "hunt", "moto", "offline", "pins", "radar", "search", "smoke", "tools"] };
const APP_DIRS = { ios: "ios-app/plugins/TrailMap/ios/Sources/TrailMap", android: "android-app/plugins/TrailMap/android/src/main/java/com/allduf/trailmap" };
// The keys the next iPhone build reports: NativeLayers.all, each entry's own key (NativeOverlay(key:)) or its class's.
async function iosKeys() {
  const dir = join(root, APP_DIRS.ios), byClass = new Map();
  let list = "";
  for (const f of (await readdir(dir)).filter((f) => f.endsWith(".swift"))) {
    const t = await readFile(join(dir, f), "utf8");
    // A line taken out with a comment isn't in the build.
    if (f === "NativeLayers.swift") list = ((t.match(/static let all[^=]*=\s*\[([\s\S]*?)\n\s*\]/) || [])[1] || "").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    const cls = [...t.matchAll(/\bclass (\w+)/g)];
    cls.forEach((c, i) => {
      const k = t.slice(c.index, i + 1 < cls.length ? cls[i + 1].index : t.length).match(/\blet key = "([^"]+)"/);
      if (k) byClass.set(c[1], k[1]);
    });
  }
  return new Set([...list.matchAll(/\{\s*(\w+)\((?:key:\s*"([^"]+)")?/g)].map((e) => e[2] || byClass.get(e[1])).filter(Boolean));
}
// The keys the Android build reports (TrailMapScreen.featureKeys): every layer's key() and the overlays'.
async function androidKeys() {
  const dir = join(root, APP_DIRS.android), keys = new Set();
  for (const f of (await readdir(dir)).filter((f) => f.endsWith(".java"))) {
    const t = await readFile(join(dir, f), "utf8");
    for (const m of t.matchAll(/String key\(\)\s*\{\s*return "([^"]+)";/g)) keys.add(m[1]);
    for (const m of t.matchAll(/new NativeOverlay\("([^"]+)"/g)) keys.add(m[1]);
  }
  return [...keys];
}
// Back on screen, the iPhone's map draws again (alex's iPhone 2026-12-01 4:25 PM: after Control Center opened for a
// screen recording, Skiing's map under the page stayed white until another style was picked; only a real phone shows
// it, so this reads the next build's code): an observer of the app becoming active that asks for a frame, loads the
// style again when none comes, and then sends "notDrawn" (the page's own flat map with a note, never a blank map).
async function backOnScreenCheck() {
  const t = await readFile(join(root, APP_DIRS.ios, "TrailMapPlugin.swift"), "utf8"), problems = [];
  if (!/addObserver\(self, selector: #selector\(backOnScreen\), name: UIApplication\.didBecomeActiveNotification/.test(t)) problems.push("the native map doesn't listen for the app coming back on screen");
  const f = (t.match(/@objc private func backOnScreen\(\)[\s\S]*?\n    \}\n/) || [""])[0];
  if (!/framesDrawn/.test(f) || !/showStyle\(\)/.test(f) || !/"notDrawn"/.test(f)) problems.push("backOnScreen() must check for a new frame, load the style again, then send notDrawn");
  results.push({ sport: "app", step: "iPhone map draws again back on screen", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: iPhone map draws again back on screen${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Sharpened Winter photos come from three places (Pages sites around ski spots, the R2 photo site for the mountains
// between them, 2026-12-10): the web map and both apps must read the same lists, check R2 first and use the same SHARP_REV,
// or a phone shows a square's photo from last year or not at all.
// Lifts hanging in the air (alex 2026-12-13: Peak 2 Peak, to try it): the cable is drawn at its own height on the web 3D
// map (lifts.js air3d -> map3d.js) and on both phones' native 3D (native-air-lifts.js -> NativeAirLifts on iPhone and
// Android, together), from data/lift-air.json. Fails when one side loses it or the heights stop making sense.
async function airLiftsCheck() {
  const problems = [];
  const read = (f) => readFile(join(root, f), "utf8").catch(() => "");
  const [lifts, m3, nat, idx, sw, sl, jl, sf, jf] = await Promise.all(["lifts.js", "map3d.js", "native-air-lifts.js", "index.html", "sw.js",
    join(APP_DIRS.ios, "NativeLayers.swift"), join(APP_DIRS.android, "NativeLayers.java"), join(APP_DIRS.ios, "NativeAirLifts.swift"), join(APP_DIRS.android, "NativeAirLifts.java")].map(read));
  if (!/data\/lift-air\.json/.test(lifts) || !/air3d:/.test(lifts)) problems.push("lifts.js no longer reads data/lift-air.json or passes air3d");
  if (!/o\.air3d/.test(m3) || !/z\s*\*\s*airEx/.test(m3)) problems.push("map3d.js no longer draws air3d heights (stretched like the mountains)");
  if (!/addLayer\("airlifts"/.test(nat) || !/native-air-lifts\.js\?v=/.test(idx) || !/native-air-lifts\.js\?v=/.test(sw)) problems.push("native-air-lifts.js missing or not loaded by index.html and sw.js");
  if (!/NativeAirLifts\(\)/.test(sl) || !/NativeAirLifts::new/.test(jl)) problems.push("NativeAirLifts not in both NativeLayers lists (iPhone and Android get it together)");
  if (!/key = "airlifts"/.test(sf) || !/return "airlifts"/.test(jf)) problems.push("NativeAirLifts key isn't \"airlifts\" on both phones");
  try {
    const d = JSON.parse(await read("data/lift-air.json"));
    const p2p = d.lifts && d.lifts["32774598"];
    if (!p2p || !Array.isArray(p2p.p) || p2p.p.length < 50) problems.push("data/lift-air.json has no Peak 2 Peak cable");
    else {
      const top = Math.max(...p2p.p.map((q) => q[3]));
      if (top < 300 || top > 500) problems.push(`Peak 2 Peak's highest point is ${top} m above the ground (published: 436 m)`);
      if (p2p.p.some((q) => q.length !== 4 || q.some((v) => !Number.isFinite(v)) || q[3] < 0)) problems.push("a Peak 2 Peak cable point isn't [lng, lat, height, above ground]");
      if (!Array.isArray(p2p.t) || p2p.t.length !== 4) problems.push("Peak 2 Peak should have its 4 towers");
    }
  } catch (e) { problems.push("data/lift-air.json: " + e.message); }
  results.push({ sport: "app", step: "Lifts in the air on web 3D, iPhone and Android", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: lifts in the air on web 3D, iPhone and Android${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
async function sharpListsCheck() {
  const problems = [];
  const m = await readFile(join(root, "map3d.js"), "utf8");
  const t = await readFile(join(root, APP_DIRS.ios, "WinterTiles.swift"), "utf8");
  const a = await readFile(join(root, APP_DIRS.android, "WinterTiles.java"), "utf8");
  const rev = (s, re) => (s.match(re) || [])[1];
  const hd = await readFile(join(root, "winter-hd.js"), "utf8");
  const revs = [rev(m, /SHARP_REV\s*=\s*"(\?r=\d+)"/), rev(hd, /\.webp(\?r=\d+)`/), rev(t, /sharpRev = "(\?r=\d+)"/), rev(a, /SHARP_REV = "(\?r=\d+)"/)];
  if (!revs[0] || revs.some((r) => r !== revs[0])) problems.push(`SHARP_REV differs: web ${revs[0]}, close-ups (winter-hd.js) ${revs[1]}, iPhone ${revs[2]}, Android ${revs[3]}`);
  for (const [n, s] of [["web", m], ["iPhone", t], ["Android", a]]) {
    if (!/data\/sharp-r2\.json/.test(s)) problems.push(`${n}: doesn't read data/sharp-r2.json`);
    if (!/photos\.trailfinderapp\.ca\/trail-finder-winter2\//.test(s)) problems.push(`${n}: no R2 address for sharpened squares`);
  }
  try {
    const list = JSON.parse(await readFile(join(root, "data/sharp-r2.json"), "utf8"));
    if (!Array.isArray(list) || !list.length || list.some((p) => !Array.isArray(p) || p.length !== 2)) problems.push("data/sharp-r2.json is not a list of [x, y] squares");
  } catch (e) { problems.push("data/sharp-r2.json: " + e.message); }
  results.push({ sport: "app", step: "Sharpened Winter photo lists the same on web, iPhone and Android", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: sharpened Winter photo lists the same on web, iPhone and Android${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Real phones 2026-12-05..15 (pre-launch check B5): the phone's map drew Skiing in 2.4-3.1 s on a cold start and 0.9 s on
// a reopen. Cloudflare Pages tells phones to ask again for every photo ("max-age=0, must-revalidate"), so each start waited
// on the network for photos the phone already had. Both apps keep Trail Finder's own photos (trailfinder-*.pages.dev
// .webp), a "not changed" answer too, and leave lists and the dirt roads alone. MapLibre keeps a photo under the map's
// made-up address with no ?r=, so only last winter's photos (w1, w2, wide) get a week; the sharpened and late-summer ones,
// rebuilt with a new ?r=, get a day so a rebuild shows by the next day. Fails without the fix.
async function photoKeepCheck() {
  const problems = [];
  const sw = await readFile(join(root, APP_DIRS.ios, "PhotoKeep.swift"), "utf8").catch(() => "");
  const ground = await readFile(join(root, APP_DIRS.ios, "NativeGround.swift"), "utf8");
  const tr = await readFile(join(root, APP_DIRS.android, "TileRewriter.java"), "utf8");
  if (!/class PhotoKeepProtocol: URLProtocol/.test(sw)) problems.push("iPhone: no PhotoKeepProtocol (PhotoKeep.swift)");
  if (!/protocolClasses = \[[^\]]*PhotoKeepProtocol\.self/.test(ground)) problems.push("iPhone: MapLibre's URL session doesn't use PhotoKeepProtocol");
  if (!/keep\(r, chain\.proceed\(r\)\)/.test(tr)) problems.push("Android: MapLibre's downloads don't go through TileRewriter.keep");
  for (const [n, src] of [["iPhone", sw], ["Android", tr]]) {
    if (!/max-age=604800/.test(src)) problems.push(`${n}: photos not kept a week`);
    if (!/\.pages\.dev/.test(src) || !/\.webp/.test(src) || !/trailfinder-dirt/.test(src)) problems.push(`${n}: which addresses are kept is not limited to our photo sites' .webp files`);
    if (!/304/.test(src)) problems.push(`${n}: a "not changed" answer must be kept a week too`);
    if (!/max-age=86400/.test(src)) problems.push(`${n}: sharpened and late-summer photos (rebuilt with a new ?r=) must be kept only a day`);
    for (const w of ["trailfinder-w1-", "trailfinder-w2-", "trailfinder-wide-"]) if (!src.includes(`"${w}"`)) problems.push(`${n}: ${w} photos not on the week list`);
    if (/"trailfinder-(sharp|summer)/.test(src)) problems.push(`${n}: sharpened or late-summer photos must not be kept a week`);
  }
  results.push({ sport: "app", step: "Our map photos stay on the phone a week (no re-check on every start)", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: our map photos stay on the phone a week${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Sentry "Slow native: 3.0 s" (TRAIL-FINDER-APP-2, 25 times 2026-12-11..14, a tester's iPhone, Skiing native 3D): on every
// app start the native map waited for Winter's five photo lists from four sites before it asked for one photo (2-3 s;
// a reopen with the lists in memory took 0.7 s). Both apps must show Winter from the lists kept from the last time
// (loadQuick) and fetch fresh ones after, while saving a map for no signal still waits for fresh lists. Fails without
// the fix (no loadQuick, the screen calls load).
async function winterListsQuickCheck() {
  const problems = [];
  const files = [["iPhone", "WinterTiles.swift", "TrailMapPlugin.swift", APP_DIRS.ios], ["Android", "WinterTiles.java", "TrailMapScreen.java", APP_DIRS.android]];
  for (const [n, wf, sf, dir] of files) {
    const w = await readFile(join(root, dir, wf), "utf8"), s = await readFile(join(root, dir, sf), "utf8");
    const quick = (w.match(/(?:func|void) loadQuick\([\s\S]*?\n    \}\n/) || [""])[0];
    if (!quick) { problems.push(`${n}: no loadQuick in ${wf}`); continue; }
    if (!/useKept\(/.test(quick) || quick.indexOf("useKept(") > quick.indexOf("load(")) problems.push(`${n}: loadQuick must use the kept lists before waiting on the network`);
    const keptFn = (w.match(/(?:func|boolean) useKept\([\s\S]*?\n    \}\n/) || [""])[0];
    if (!/kept\(i\)/.test(keptFn)) problems.push(`${n}: useKept doesn't read the kept lists`);
    if (!/waiting\.isEmpty/.test(keptFn)) problems.push(`${n}: useKept must not use half-written lists while a first load runs`);
    if (!/changed/.test(w) || !/(?:WinterTiles\.changed|onChanged)/.test(s)) problems.push(`${n}: fresh lists unlike the kept ones must redraw an open Winter map`);
    if (/WinterTiles\.shared\.load\(/.test(s) || /WinterTiles\.shared\.load \{/.test(s)) problems.push(`${n}: the map screen waits for fresh Winter lists (load) instead of loadQuick`);
    if (!/WinterTiles\.shared\.loadQuick/.test(s)) problems.push(`${n}: the map screen doesn't use loadQuick`);
  }
  // Saving a map for no signal keeps waiting for fresh lists (the kept copy may lack newer squares).
  for (const [n, f, dir] of [["iPhone", "NativeOffline.swift", APP_DIRS.ios], ["Android", "OfflinePacks.java", APP_DIRS.android]]) {
    const o = await readFile(join(root, dir, f), "utf8");
    if (/loadQuick/.test(o) || !/WinterTiles\.shared\.load\b[^\n]*WinterTiles\.shared\.fresh/.test(o)) problems.push(`${n}: saving a map for no signal must wait for fresh Winter lists (load + fresh)`);
  }
  results.push({ sport: "app", step: "Skiing's native map opens from the kept Winter lists (no wait on the network)", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: Skiing's native map opens from the kept Winter lists${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// alex's iPhone on LTE, 2026-12-01 4:24 and 4:36 PM: Skiing opened on a white map (the Winter style's pale background).
// The native map said it had drawn in 1.6 s because MapLibre counts a photo whose download failed as done, so the page
// hid its own flat map over a map with no photo. Both apps must watch the photo downloads, not call the map drawn while
// none came and some failed, and load the style again (twice at most). Fails without the fix (no tile watcher).
async function photoFailCheck() {
  const problems = [];
  const t = await readFile(join(root, APP_DIRS.ios, "TrailMapPlugin.swift"), "utf8");
  if (!/func mapView\(_ mapView: MLNMapView, tileDidTriggerAction operation: MLNTileOperation/.test(t)) problems.push("iPhone: the native map doesn't watch its photo downloads (tileDidTriggerAction)");
  const r = (t.match(/func mapViewDidFinishRenderingMap[\s\S]*?\n    \}\n/) || [""])[0];
  if (!/noPhoto/.test(r) || !/showStyle\(\)/.test(r) || !/photoRetries < 2/.test(r) || r.indexOf("noPhoto") > r.indexOf("ready()")) problems.push("iPhone: fully drawn with no photo must load the style again (twice at most) before saying drawn");
  const a = await readFile(join(root, APP_DIRS.android, "TrailMapScreen.java"), "utf8");
  if (!/addOnTileActionListener/.test(a)) problems.push("Android: the native map doesn't watch its photo downloads (addOnTileActionListener)");
  const ar = (a.match(/addOnDidFinishRenderingMapListener[\s\S]*?\n        \}\);\n/) || [""])[0];
  if (!/noPhoto\(\)/.test(ar) || ar.indexOf("noPhoto()") > ar.indexOf("r.run()") || !/showStyle\(\)/.test(ar) || !/photoRetries < 2/.test(ar)) problems.push("Android: fully drawn with no photo must load the style again (twice at most) before saying drawn");
  // alex's iPhone, 2026-12-01 5:44 PM: the map drew, then went black and stayed black (MapLibre lets go of its pictures on a
  // memory warning and a still map isn't drawn again). Both apps draw again on a memory warning and tell the page.
  const mf = (t.match(/@objc private func memoryLow\(\)[\s\S]*?\n    \}\n/) || [""])[0];
  if (!/selector: #selector\(memoryLow\), name: UIApplication\.didReceiveMemoryWarningNotification/.test(t) || !/backOnScreen\(\)/.test(mf) || !/"memoryLow"/.test(mf)) problems.push("iPhone: a memory warning must draw the map again (backOnScreen) and tell the page");
  const am = (a.match(/private void memoryLow\(\) \{[\s\S]*?\n    \}\n/) || [""])[0], ar2 = (a.match(/void redraw\(\) \{[\s\S]*?\n    \}\n/) || [""])[0];
  if (!/registerComponentCallbacks\(memory\)/.test(a) || !/redraw/.test(am) || !/"memoryLow"/.test(am) || !/unregisterComponentCallbacks\(memory\)/.test(a)) problems.push("Android: a memory warning must tell the page and draw the map again (redraw), and its listener must go in destroy()");
  if (!/triggerRepaint\(\)/.test(ar2) || !/showStyle\(\)/.test(ar2) || !/"notDrawn"/.test(ar2)) problems.push("Android: redraw() must ask for a frame, load the style again, then send notDrawn (as the iPhone's backOnScreen)");
  results.push({ sport: "app", step: "Native map never stays blank (photos failed, memory warning)", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: native map never stays blank (photos failed, memory warning)${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// alex's iPhone, 2026-12-02 11:44 AM (video): Skiing, the app closed and opened again within 2 s. The native map said it
// had drawn in 1 s, the page hid its flat map, and the screen showed plain white (the web view drawn as if not
// see-through) until another sport was picked (which opens the map again and sets the web view see-through again).
// Both apps set the web view see-through again when the page hides its flat map, check it 1 s and 3 s later (and the
// iPhone back on screen), and tell the page when it had to. Fails without the fix (no seeThrough).
async function seeThroughCheck() {
  const problems = [];
  const t = await readFile(join(root, APP_DIRS.ios, "TrailMapPlugin.swift"), "utf8");
  const show = (t.match(/let show = \{ \[weak s\] \(drawn: Bool\?\) in[\s\S]*?\n            \}\n/) || [""])[0];
  const st = (t.match(/func seeThrough\(force: Bool = false\) \{[\s\S]*?\n    \}\n/) || [""])[0];
  if (!/seeThrough\(force: true\)/.test(show) || show.indexOf("seeThrough(force: true)") > show.indexOf("call.resolve(r)")) problems.push("iPhone: the web view must be set see-through again before the page hides its flat map");
  if (!/isOpaque = true/.test(st) || !/isOpaque = false/.test(st) || !/"seeThrough"/.test(st) || !/1\.0, 3\.0/.test(st)) problems.push("iPhone: seeThrough() must turn the web view's see-through off and on, check again 1 s and 3 s later and tell the page");
  const bo = (t.match(/@objc private func backOnScreen\(\)[\s\S]*?\n    \}\n/) || [""])[0];
  if (!/seeThrough\(\)/.test(bo)) problems.push("iPhone: back on screen must check the web view is see-through");
  const a = await readFile(join(root, APP_DIRS.android, "TrailMapPlugin.java"), "utf8");
  const ast = (a.match(/private void seeThrough\(WebView web, TrailMapScreen s, boolean force\) \{[\s\S]*?\n    \}\n/) || [""])[0];
  if (!/passTouches\(web, s\); seeThrough\(web, s, true\);/.test(a) || a.indexOf("seeThrough(web, s, true)") > a.indexOf("call.resolve(r)")) problems.push("Android: the web view must be set see-through again before the page hides its flat map");
  if (!/Color\.TRANSPARENT/.test(ast) || !/"seeThrough"/.test(ast) || !/1000, 3000/.test(ast)) problems.push("Android: seeThrough() must set the web view see-through, check again 1 s and 3 s later and tell the page");
  results.push({ sport: "app", step: "Page stays see-through over the phone's map (quick reopen)", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: page stays see-through over the phone's map (quick reopen)${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// alex's computer, 2026-12-02 5:51 PM (Hiking 3D near Squamish): 7 "promise: HTTP 404 @map3d.js" errors reached his crash
// alerts. photoBytes() started a photo download, then waited for Esri's tile map; a missing photo failed in the meantime
// with nothing handling it yet. The download must be handled before any wait. Fails without the fix.
async function photoWaitCheck() {
  const t = await readFile(join(root, "map3d.js"), "utf8");
  // Spaces optional: the tests run on the trimmed copy (scripts/trim-site.mjs).
  const s0 = t.search(/async function photoBytes\(/), f = s0 < 0 ? "" : t.slice(s0, s0 + 2500);
  const i = f.search(/const\s*own\s*=\s*tileBytes\(/), c = f.indexOf("own.catch(", i), w = f.indexOf("await", i);
  const ok = i >= 0 && c > i && (w < 0 || c < w);
  results.push({ sport: "app", step: "3D photo downloads never left unhandled", ok, note: ok ? "" : "map3d.js photoBytes(): own.catch() must come before the first await after tileBytes()", shot: "" });
  console.log(`${ok ? "✓" : "✗"} 3D photo downloads never left unhandled`);
}
// alex's computer, 2026-12-02 5:46 PM: "Route doubles back (Plan a hike, back, 822 m)" reached his crash alerts. An out and
// back to a point the person put in is their route, but the route server places that point up to 60 m from the tap, out
// of the 50 m the check looked from the tap. hike.js now keeps each leg's end (the server's own place for the point).
// A spur walked out and back to a point tapped 55 m beside its end: flagged from the tap alone, not with the leg ends,
// and a turn in the middle of a leg is still flagged. Fails without the fix (hike.js passes no leg ends).
async function hikeBackCheck() {
  const problems = [];
  const nb = (await import("node:module")).createRequire(import.meta.url)("../noback.js");
  const at = (m, e = 0) => [50 + m / 111195, -123.1 + e / (111195 * Math.cos(50 * Math.PI / 180))];
  const line = [];
  for (let m = 0; m <= 400; m += 20) line.push(at(m));     // along a trail to the spur's end
  for (let m = 380; m >= 0; m -= 20) line.push(at(m, 1)); // and back
  for (let m = 20; m <= 300; m += 20) line.push(at(0, m)); // on along another trail
  const turn = 20, ends = [0, turn, line.length - 1], tap = at(400, 55);
  if (!nb.find(line, { stops: [at(0), tap, line[line.length - 1]] }).length) problems.push("test line not flagged from the taps (test is wrong)");
  if (nb.find(line, { stops: [at(0), tap, line[line.length - 1]], keep: ends }).length) problems.push("an out and back to a leg's end is still flagged with keep");
  if (!nb.find(line, { keep: [0, line.length - 1] }).length) problems.push("a turn in the middle of a leg is no longer flagged");
  const h = await readFile(join(root, "hike.js"), "utf8");
  if (!/tfNoBack\.check\("Plan a hike",\s*plan\.route\.line,\s*\{[^}]*keep:\s*plan\.route\.ends/.test(h) || !/ends\.push\(line\.length\s*-\s*1\)/.test(h)) problems.push("hike.js: Plan a hike must pass each leg's end (keep) to the noback check");
  results.push({ sport: "app", step: "Plan a hike: out and back to a point put in isn't an error", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} Plan a hike: out and back to a point put in isn't an error${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
async function fullKeysCheck() {
  const m = (await readFile(join(root, "native-map.js"), "utf8")).match(/const\s*FULL\s*=\s*(\[[^\]]*\]);/);   // spaces optional: the tests run on the trimmed copy (scripts/trim-site.mjs)
  const full = m ? JSON.parse(m[1]) : null, next = await iosKeys(), problems = [];
  if (!full) problems.push("FULL not found in native-map.js");
  else {
    const more = full.filter((k) => !FIRST_FULL.keys.includes(k));
    if (more.length) problems.push(`FULL asks for ${more.join(", ")}, which iPhone builds ${FIRST_FULL.build} and later don't report: they would go back to the web 3D map`);
    const gone = full.filter((k) => !next.has(k));
    if (gone.length) problems.push(`the next iPhone build (NativeLayers.swift) no longer draws ${gone.join(", ")}: it would open the web 3D map`);
  }
  results.push({ sport: "app", step: `iPhone builds ${FIRST_FULL.build}+ keep native 3D only`, ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: iPhone builds ${FIRST_FULL.build}+ keep native 3D only${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Android testers get native 3D from build ANDROID_FULL on (alex 2026-12-07): on that build (and later), the page counts
// as native 3D only (tfNative.full()); on the build before, the web 3D map stays. ANDROID_FULL must
// never go up (builds already on phones would go back to the web 3D map): it can't pass FIRST_ANDROID_FULL.
const FIRST_ANDROID_FULL = 293;
async function androidFullCheck() {
  const src = await readFile(join(root, "native-map.js"), "utf8"), m = src.match(/const\s*ANDROID_FULL\s*=\s*(\d+)/);
  const problems = [];
  if (!m) problems.push("ANDROID_FULL not found in native-map.js");
  else if (Number(m[1]) > FIRST_ANDROID_FULL) problems.push(`ANDROID_FULL is ${m[1]}: Android builds ${FIRST_ANDROID_FULL} to ${Number(m[1]) - 1} would go back to the web 3D map`);
  const keys = await androidKeys();
  for (const build of [FIRST_ANDROID_FULL, FIRST_ANDROID_FULL - 1]) {
    const p = await phone(), { page } = p;
    try {
      await p.ctx.addInitScript(appStandIn, { platform: "android", keys, admin: false, photos: "sharp", build });
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => !!(window.tfNative && window.tfNative.full), null, { timeout: 30_000 });
      await wait(1500);
      const full = await page.evaluate(() => window.tfNative.full());
      if (build >= FIRST_ANDROID_FULL && !full) problems.push(`Android build ${build} isn't treated as native 3D only (a tester would get the web 3D map)`);
      if (build < FIRST_ANDROID_FULL && full) problems.push(`Android build ${build} is treated as native 3D only, before alex's switch`);
    } catch (e) { problems.push(`build ${build}: ${String(e.message || e).split("\n")[0].slice(0, 160)}`); }
    await p.ctx.close().catch(() => {});
  }
  // A slow answer is not an old build (Signal test, 2026-12-14, "Signal dropping in and out": on a cold start the App
  // plugin answered after 2 s, the page took the build for an old one and opened the web 3D map). With the answer 4 s
  // late, the 3D Skiing opens on at 3 s must wait (claim true), never go to the web 3D map.
  for (const c of [{ slowInfo: 4000, label: "the App plugin answering 4 s late" }]) {
    const p = await phone(), { page } = p;
    try {
      await p.ctx.addInitScript(appStandIn, { platform: "android", keys, admin: false, photos: "sharp", build: FIRST_ANDROID_FULL + 100, slowInfo: c.slowInfo });
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => !!(window.tfNative3d && window.tfNative && window.tfNative.full), null, { timeout: 30_000 });
      await wait(2600);   // past the old 2 s from when native-map.js ran (tfNative3d appears with it)
      const claim = await page.evaluate(() => window.tfNative3d.claim(true, () => {}));
      if (claim === false) problems.push(`with ${c.label}, the page gave the 3D to the web 3D map at 3 s`);
      await wait(2500);
      if (!(await page.evaluate(() => window.tfNative.full()))) problems.push(`with ${c.label}, an Android build ${FIRST_ANDROID_FULL + 100} isn't treated as native 3D only`);
      // Closed and opened again quickly (Signal test, PR 1289, 2026-12-14): the page loads again with the same slow answer.
      await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => !!(window.tfNative3d && window.tfNative && window.tfNative.full), null, { timeout: 30_000 });
      await wait(2600);
      if ((await page.evaluate(() => window.tfNative3d.claim(true, () => {}))) === false) problems.push(`with ${c.label}, opened again quickly, the page gave the 3D to the web 3D map`);
    } catch (e) { problems.push(`${c.label}: ${String(e.message || e).split("\n")[0].slice(0, 160)}`); }
    await p.ctx.close().catch(() => {});
  }
  results.push({ sport: "app", step: `Android builds ${FIRST_ANDROID_FULL}+ get native 3D, older ones the web 3D map`, ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: Android builds ${FIRST_ANDROID_FULL}+ get native 3D, older ones the web 3D map${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Crash and slowness reports (sentry.js, alex 2026-12-10): Sentry may load only on a device that said Share (Law 25,
// private by default), stops at Don't share, and every report is cleaned of map points, emails and the internet address.
// usage.js and sentry.js run with a stand-in page and a stand-in Sentry (nothing is sent anywhere).
async function sentryPrivateCheck() {
  const vm = await import("node:vm");
  const usageSrc = await readFile(join(root, "usage.js"), "utf8"), src = await readFile(join(root, "sentry.js"), "utf8");
  const noop = () => {};
  const page = (store, extra = {}) => {
    const st = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    const added = [];
    const w = { localStorage: st, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
      navigator: { webdriver: false, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", onLine: false, maxTouchPoints: 5 },
      location: { protocol: "https:", hostname: "trailfinderapp.ca", pathname: "/", href: "https://trailfinderapp.ca/", search: "?nowelcome" },
      document: { currentScript: null, visibilityState: "visible", readyState: "complete", addEventListener: noop, getElementById: () => null, querySelector: () => null,
        createElement: () => ({}), head: { append: (el) => added.push(el) }, body: { classList: { contains: (c) => c === "sport-ski" } } },
      addEventListener: noop, setInterval: () => 1, clearInterval: noop, setTimeout: (f) => { f(); return 1; }, clearTimeout: noop, screen: { width: 440, height: 956 },
      requestAnimationFrame: () => 1, cancelAnimationFrame: noop,
      crypto: { randomUUID: () => "00000000-0000-0000-0000-000000000000" }, performance: { now: () => 0, getEntriesByType: () => [] },
      fetch: () => Promise.resolve({ ok: true }), tfAccount: { enabled: true, url: "https://x", key: "k" }, tfAppV: "12345", ...extra };
    w.window = w;
    return { w, added };
  };
  const problems = [];
  // usage.js: loads sentry.js only after Share.
  for (const on of [false, true]) {
    const { w, added } = page(new Map(on ? [["tf:useOn", "1"]] : []));
    vm.runInNewContext(usageSrc, w);
    const asked = added.some((el) => /^sentry\.js/.test(el.src || ""));
    if (on && !asked) problems.push("a device that said Share doesn't load the crash reports");
    if (!on && asked) problems.push("a device that hasn't said Share loads Sentry (it must be off until a yes)");
  }
  // sentry.js: the options it gives Sentry, and a report with a map point, an email and a web address with a place in it.
  let opts = null;
  const Sentry = { init: (o) => { opts = o; }, setTag: noop, addEventProcessor: noop, close: noop, withScope: noop, captureMessage: noop,
    browserTracingIntegration: () => ({ name: "BrowserTracing" }), breadcrumbsIntegration: () => ({ name: "Breadcrumbs" }) };
  // A Don't share tapped while sentry.js was still loading: it must not start.
  vm.runInNewContext(src, page(new Map([["tf:useOff", "1"]]), { Sentry }).w);
  if (opts) problems.push("sentry.js started Sentry on a device that said Don't share");
  // Google Play's review phones (435x725) and an Android emulator: no reports (their errors buried the testers' own, week of
  // 2026-12-07), as the usage page leaves them out.
  for (const [what, extra] of [["Google Play's review phone", { screen: { width: 435, height: 725 } }],
    ["an Android emulator", { navigator: { webdriver: false, userAgent: "Mozilla/5.0 (Linux; Android 14; sdk_gphone64_x86_64 Build/UE1A) Chrome/120 Mobile", onLine: false, maxTouchPoints: 5 } }]]) {
    opts = null;
    vm.runInNewContext(src, page(new Map([["tf:useOn", "1"]]), { Sentry, ...extra }).w);
    if (opts) problems.push(`sentry.js started Sentry on ${what}`);
  }
  opts = null;
  const store = new Map([["tf:useOn", "1"]]);
  const { w } = page(store, { Sentry });
  vm.runInNewContext(src, w);
  if (!opts) problems.push("sentry.js didn't start Sentry");
  else {
    if (opts.sendDefaultPii !== false) problems.push("sendDefaultPii must be false");
    if (!/ingest\.de\.sentry\.io/.test(opts.dsn || "")) problems.push("reports must go to Sentry's EU region (ingest.de.sentry.io)");
    if (!(opts.tracesSampleRate > 0 && opts.tracesSampleRate <= 0.1)) problems.push(`tracesSampleRate ${opts.tracesSampleRate} (keep it 0.1 or less)`);
    const ints = typeof opts.integrations === "function" ? opts.integrations([{ name: "BrowserSession" }, { name: "Breadcrumbs" }, { name: "GlobalHandlers" }]) : opts.integrations || [];
    if (ints.some((i) => /Replay|BrowserSession/.test(i.name))) problems.push("Session Replay and session counts (they keep the internet address) must stay off");
    const ev = { event_id: "a1234567890b", user: { ip_address: "{{auto}}", email: "a@b.com" }, request: { url: "https://trailfinderapp.ca/?q=x#map=13/50.11612/-122.95436", headers: { Cookie: "c", "User-Agent": "UA" } },
      exception: { values: [{ value: "Bad point 50.11612, -122.95436 for someone@example.com" }] }, breadcrumbs: [{ data: { url: "https://api.open-meteo.com/v1/forecast?latitude=50.1161&longitude=-122.9543" } }] };
    const out = JSON.stringify(opts.beforeSend(ev));
    if (/50\.116|122\.954|@example|a@b\.com|ip_address|Cookie|latitude/.test(out)) problems.push(`a report keeps something personal: ${out.slice(0, 200)}`);
    if (!/a1234567890b/.test(out)) problems.push("the report's id was changed by the cleaning");
    // A timed request ("GET https://...?latitude=50.116&...", 3 decimals as hunts.js and clouds.js ask) and the page's own
    // address in a navigation breadcrumb ("/#13/50.12/-122.95") keep no map point either.
    const tr = { spans: [{ description: "GET https://api.open-meteo.com/v1/forecast?latitude=50.116&longitude=-122.954", data: { "http.query": "?latitude=50.116&longitude=-122.954" } }],
      breadcrumbs: [{ category: "navigation", data: { from: "/#13/50.12/-122.95", to: "/" } }] };
    const trOut = JSON.stringify(opts.beforeSendTransaction(tr));
    if (/50\.1|122\.9|latitude/.test(trOut)) problems.push(`a timed request or a page address keeps a map point: ${trOut.slice(0, 200)}`);
    store.delete("tf:useOn");
    if (opts.beforeSend({ message: "x" }) !== null) problems.push("a report is sent after Share was taken back");
    store.set("tf:useOn", "1");
    const crumb = opts.beforeBreadcrumb({ category: "fetch", data: { url: "https://api.open-meteo.com/v1/forecast?latitude=50.1161&longitude=-122.9543" } });
    if (/latitude|50\.116/.test(JSON.stringify(crumb))) problems.push("a breadcrumb keeps a map point");
    w.tfSentry.stop();
    if (opts.beforeSend({ message: "x" }) !== null) problems.push("Don't share doesn't stop reports at once");
  }
  results.push({ sport: "app", step: "Crash reports (Sentry) only after Share, nothing personal", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App: crash reports (Sentry) only after Share, nothing personal${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Turns in French (ADV review C15, 2026-12-10): with the app in French, the turn list, the turn on top of the map and the
// spoken directions stayed English. The route server's English sentences and Ride's own spoken lines now come out in
// Québec French (scripts/i18n/rules.js turnFr); a screen text that only starts like a turn is left to the usual words.
async function frenchTurnsCheck() {
  const vm = await import("node:vm"), { execFileSync } = await import("node:child_process");
  execFileSync(process.execPath, [join(root, "scripts/i18n/build.mjs")], { stdio: "ignore" });
  const src = await readFile(join(root, "i18n-fr.js"), "utf8"), nav = await readFile(join(root, "navigate.js"), "utf8");
  const noop = () => {}, el = () => ({ setAttribute: noop, appendChild: noop, style: {} });
  const w = { tfLang: { lang: "fr", t: (s) => s }, document: { documentElement: {}, readyState: "complete", addEventListener: noop, createElement: el, querySelectorAll: () => [],
    head: { appendChild: noop }, body: null }, MutationObserver: class { observe() {} }, addEventListener: noop, setTimeout: noop, navigator: {} };
  w.window = w;
  try { vm.runInNewContext(src, w); } catch {}   // the page parts need a real page; the words are set up before them
  const T = w.tfLang, problems = [];
  const want = (got, exp, what) => { if (got !== exp) problems.push(`${what}: "${got}" (want "${exp}")`); };
  if (typeof T.say !== "function") problems.push("tfLang.say is missing from the French file");
  else {
    want(T.t("Turn left onto Village Gate Boulevard."), "Tournez à gauche sur Village Gate Boulevard.", "turn list");
    want(T.t("Continue on BC 99 for 12.5 kilometers."), "Continuez sur BC 99 pendant 12,5 kilomètres.", "turn list");
    want(T.t("Enter the roundabout and take the 2nd exit onto Main Street."), "Entrez dans le carrefour giratoire et prenez la 2e sortie sur Main Street.", "roundabout (Québec word)");
    want(T.t("Take the Ferry."), "Prenez le traversier.", "ferry (Québec word)");
    want(T.t("Turn left onto St. Mary Road"), "Tournez à gauche sur St. Mary Road", "turn on top of the map");
    want(T.t("Stop: Pemberton Esso. Then turn right onto BC 99."), "Arrêt : Pemberton Esso. Ensuite, tournez à droite sur BC 99.", "stop on the way");
    want(T.say("In 300 metres, turn left onto Crank It Up, blue."), "Dans 300 mètres, tournez à gauche sur Crank It Up, bleu.", "spoken turn");
    want(T.say("Off route. The route is 300 metres away, to the north. Finding a new route."), "Hors de l'itinéraire. L'itinéraire est à 300 mètres, vers le nord. Recherche d'un nouvel itinéraire.", "spoken off route");
    want(T.say("You have arrived. Nice ride!"), "Vous voici à destination. Belle sortie!", "spoken end");
    // Screen texts that start like a turn keep their usual French (or stay as they are).
    want(T.t("Take It Easy"), "Take It Easy", "a trail name");
    want(T.t("Merge"), "Merge", "a trail named like a turn");
    want(T.say("On the Rocks, blue. 300 metres to the end."), "On the Rocks, bleu. Encore 300 mètres jusqu'au bout.", "a trail named like a Ride line");
    want(T.say("In 900 metres, your destination is on the right."), "Dans 900 mètres, votre destination est à droite.", "spoken turn ahead");
    // ADV review pass 2 (2026-12-10, French at phone size): "Neige au sol en ce moment: 0 cm" (a colon with no space before
    // it), "à 2.7 km de l'arrivée" (an English decimal point), "Impossible de charger : … : réessayez" (two colons).
    want(T.t("Saved routes:"), "Trajets enregistrés\u00a0:", "a word with a colon after it (a space before the colon in French)");
    want(T.t("2.7 km from the end"), "à 2,7 km de l'arrivée", "a decimal comma");
    want(T.t("1.1 km"), "1,1 km", "a decimal comma in a text with no French of its own");
    want(T.t(": try again with signal. Gates and washouts change faster than any map."), ". Réessayez avec du réseau. Les barrières et les affouillements changent plus vite que n'importe quelle carte.", "no second colon after Impossible de charger");
  }
  const moto = await readFile(join(root, "moto.js"), "utf8");
  // An empty "Leaving" box showed "mm/dd/yyyy, --:-- --" on the route card (ADV review pass 2): it always holds a time now.
  if (/const\s+val\s*=\s*planLeave\s*\?/.test(moto)) problems.push("moto.js leaves the Leaving box empty when no time was picked");
  if (!/text\s*=\s*spoken\(text\)/.test(nav) || !/u\.lang\s*=\s*SAY_FR\s*\?\s*"fr-CA"/.test(nav)) problems.push("navigate.js sayNow no longer says the French words with a French voice");
  if (!/NATIVE_LANG\s*=\s*NATIVE_VOICE\s*&&[^\n]*"voice"/.test(nav)) problems.push("navigate.js sends French to app builds without a French voice (TrailGps voice)");
  results.push({ sport: "moto", step: "French: turns, the voice, decimals and colons", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} Moto: turns in French${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Test phones send no usage (alex's Problems list, 2026-11-22): the side-by-side check's iPhone simulator and Android
// emulator open http://localhost:8080 (the Android phone check http://10.0.2.2:8080) and close the app on purpose, so
// usage.js read each restart as a crash: 25 "MTB · flat map" crashes in one day, none a real person's. usage.js runs
// here with a stand-in page, just after a restart: the live site must still report the crash, the test pages nothing.
async function testPhonesCheck() {
  const vm = await import("node:vm");
  const src = await readFile(join(root, "usage.js"), "utf8");
  // on: this device said Share (usage is off until then, alex 2026-11-29: Quebec Law 25, private by default).
  const run = (url, on = true) => {
    const u = new URL(url), store = new Map([["tf:useAlive", String(Date.now() - 2000)], ["tf:useCtx", "mtb · flat map · Map tab"], ...(on ? [["tf:useOn", "1"]] : [])]);
    const st = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    const noop = () => {};
    const w = { localStorage: st, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
      navigator: { webdriver: false, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", onLine: false, maxTouchPoints: 5 },
      location: { protocol: u.protocol, hostname: u.hostname, pathname: u.pathname, href: url, search: "" },
      document: { currentScript: null, visibilityState: "visible", readyState: "loading", addEventListener: noop, getElementById: () => null, querySelector: () => null, body: { classList: { contains: () => false } } },
      addEventListener: noop, setInterval: noop, setTimeout: noop, clearTimeout: noop, screen: { width: 440, height: 956 },
      crypto: { randomUUID: () => "00000000-0000-0000-0000-000000000000" }, performance: { now: () => 0, getEntriesByType: () => [] },
      fetch: () => Promise.resolve({ ok: true }), tfAccount: { enabled: true, url: "https://x", key: "k" },
      Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {} } };
    w.window = w;
    vm.runInNewContext(src, w);
    return String(store.get("tf:useQueue") || "").includes('"k":"crash"');
  };
  const problems = [];
  if (!run("https://trailfinderapp.ca/")) problems.push("the app on trailfinderapp.ca no longer reports a crash restart");
  if (run("https://trailfinderapp.ca/", false)) problems.push("a phone that hasn't said Share sends usage (it must be off until a yes)");
  for (const u of ["http://localhost:8080/", "http://127.0.0.1:8080/", "http://10.0.2.2:8080/"]) if (run(u)) problems.push(`a test phone on ${u} sends usage (its restarts read as crashes)`);
  results.push({ sport: "app", step: "Test phones send no usage", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: test phones send no usage${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Sport switches are timed on real devices (alex 2026-12-15, "Measure it on real phones": the nightly stay-open test's
// computer has no graphics chip and failed about every second night on 3D switches of 10-11.5 s that say little about
// phones). usage.js runs with a stand-in page: a sport picked must send "switch", with the website's 3D map open also
// "switch3d" once that map is still with its heights and photos in, and nothing when no sport was picked (first open).
async function testSwitchTimed() {
  const vm = await import("node:vm");
  const src = await readFile(join(root, "usage.js"), "utf8");
  const run = async ({ pick = true, map3d = false } = {}) => {
    const store = new Map([["tf:useOn", "1"]]);
    const st = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    const noop = () => {};
    let now = 0, moving = true;
    const winOn = {}, sportOn = {}, later = [], every = [];
    const sport = { value: "mtb", addEventListener: (t, f) => { (sportOn[t] = sportOn[t] || []).push(f); } };
    const w = { localStorage: st, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
      navigator: { webdriver: false, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", onLine: false, maxTouchPoints: 5 },
      location: { protocol: "https:", hostname: "trailfinderapp.ca", pathname: "/", href: "https://trailfinderapp.ca/", search: "" },
      document: { currentScript: null, visibilityState: "visible", readyState: "loading", addEventListener: noop, getElementById: (id) => (id === "sport" ? sport : null),
        querySelector: (q) => (map3d && q === "#map.is3d" ? {} : null), body: { classList: { contains: () => false } } },
      addEventListener: (t, f) => { (winOn[t] = winOn[t] || []).push(f); }, setInterval: (f, ms) => (ms === 100 ? every.push(f) : 0), clearInterval: () => { every.length = 0; },
      setTimeout: (f, ms) => { if (!ms) later.push(f); }, clearTimeout: noop, requestAnimationFrame: (f) => later.push(f), screen: { width: 440, height: 956 },
      crypto: { randomUUID: () => "00000000-0000-0000-0000-000000000000" }, performance: { now: () => now, getEntriesByType: () => [] },
      fetch: () => Promise.resolve({ ok: true }), tfAccount: { enabled: true, url: "https://x", key: "k" } };
    // Adventure moto's 3D map: its photos are the "names" source (adv-bg), still loading while the hidden "sat" is not.
    if (map3d) w.trailMap3d = { isMoving: () => false, loaded: () => true, getLayer: (id) => (id === "adv-bg" ? {} : null), getLayoutProperty: () => "visible", getSource: () => ({}), isSourceLoaded: (id) => (id === "names" ? !moving : true) };
    let loaded = null;
    w.tfLoadSport = () => new Promise((r) => { loaded = r; });
    w.window = w;
    vm.runInNewContext(src, w);
    later.length = 0;
    now = 1000;
    if (pick) for (const f of sportOn.change || []) f({});
    for (const f of winOn["tf:sport"] || []) f({ detail: "ski" });
    // The sport's own scripts arrive 300 ms after the pick (its first pick on a device): timed from then, not before.
    const frames = () => { for (let i = 0; i < 6 && later.length; i++) later.shift()(); };
    now = 1200; frames();
    now = 1300; if (loaded) loaded();
    await new Promise((r) => setImmediate(r));
    now = 1400; frames();
    const look = () => { for (const f of [...every]) f(); };
    now = 3000; look();        // the 3D map still moving: nothing yet
    moving = false; now = 4200; look();   // still: timed here, sent once it stayed still for 3 looks
    now = 4300; look(); now = 4400; look();
    const q = String(store.get("tf:useQueue") || "");
    return { sw: (q.match(/"w":"switch","ms":(\d+)/) || [])[1], sw3: (q.match(/"w":"switch3d","ms":(\d+)/) || [])[1] };
  };
  const problems = [];
  const flat = await run(), in3d = await run({ map3d: true }), first = await run({ pick: false, map3d: true });
  if (flat.sw !== "400") problems.push(`a sport picked on the flat map sent ${flat.sw == null ? "no time" : flat.sw + " ms"} (expected 400 ms from the pick)`);
  if (flat.sw3 != null) problems.push("a switch on the flat map sent a 3D time");
  if (in3d.sw3 !== "3200") problems.push(`a sport picked with the website's 3D map open sent ${in3d.sw3 == null ? "no 3D time" : in3d.sw3 + " ms"} (expected 3200 ms, when the map was still with its photos in)`);
  if (first.sw != null || first.sw3 != null) problems.push("the sport set as the page opens (nobody picked one) was timed as a switch");
  results.push({ sport: "app", step: "Sport switches are timed on real devices", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: sport switches are timed on real devices${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// The flat map's shaded relief must stay light to download (pre-launch check B5, 2026-12-17: on alex's own phone the
// map pictures went from 0.5 s to 1-2 s and the phone's map from 1.3 s to 2.8 s after the relief came, because the
// map asked for 6 height pictures of about 150 KB each at opening). The style is built here as the page builds it:
// its height source must ask for pictures one step coarser than they are made, so an opening asks for 2.
async function testReliefLight() {
  const src = await readFile(join(root, "map-style.js"), "utf8");
  // (the test runs on the trimmed copy of the site too: no spaces to rely on)
  const m = src.match(/sources\.dem\s*=\s*\{[^}]*tileSize:\s*(\d+)/);
  const size = m ? +m[1] : 0;
  const problems = [];
  if (!m) problems.push("the flat map's height source was not found in map-style.js (update this check with it)");
  else if (size < 1024) problems.push(`the flat map's relief asks for height pictures at ${size} px: measured on the live site, 6 pictures (0.7 to 1.3 MB) at opening, where 1024 asks for 2`);
  results.push({ sport: "app", step: "The flat map's relief is light to download", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: the flat map's relief is light to download${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// The first visit (alex 2026-12-12, simpler first minutes: "measure how long new users take to get their first
// answer"). The sharing question comes after the first visit, so its steps stay on the phone (tf:useFirst) and nothing
// is sent; Share sends them with the first answer, Don't share deletes them. usage.js runs with a stand-in page.
async function firstVisitCheck() {
  const vm = await import("node:vm");
  const src = await readFile(join(root, "usage.js"), "utf8");
  const run = () => {
    const store = new Map(), sent = [];
    const st = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), get length() { return store.size; }, key: (i) => [...store.keys()][i] };
    const noop = () => {};
    const w = { localStorage: st, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
      navigator: { webdriver: false, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", onLine: false, maxTouchPoints: 5 },
      location: { protocol: "https:", hostname: "trailfinderapp.ca", pathname: "/", href: "https://trailfinderapp.ca/", search: "" },
      document: { currentScript: null, visibilityState: "visible", readyState: "loading", addEventListener: noop, dispatchEvent: noop, getElementById: () => null, querySelector: () => null, body: { classList: { contains: () => false } } },
      addEventListener: noop, setInterval: noop, setTimeout: (f, ms) => { if (ms === 2000) f(); return 0; }, clearTimeout: noop, screen: { width: 430, height: 932 },   // the kept copy (written 2 s later) at once here
      crypto: { randomUUID: () => "00000000-0000-0000-0000-000000000000" }, performance: { now: () => 0, getEntriesByType: () => [] },
      fetch: (...a) => { sent.push(a); return Promise.resolve({ ok: true }); }, tfAccount: { enabled: true, url: "https://x", key: "k" },
      tfWelcome: { pending: true }, CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } } };
    w.window = w;
    vm.runInNewContext(src, w);
    w.tfUse("view", "Trail card");
    return { w, store, sent };
  };
  const problems = [];
  const a = run();
  const kept = JSON.parse(a.store.get("tf:useFirst") || "null");
  if (a.store.get("tf:useQueue") && a.store.get("tf:useQueue") !== "[]") problems.push("a first visit is queued to send before Share");
  if (!kept || !kept.e.some((e) => /^First answer: Trail card/.test(e.w || ""))) problems.push("the first visit's first answer isn't kept on the phone");
  a.w.tfUsage.set(true);
  if (!String(a.store.get("tf:useQueue") || "").includes("First answer: Trail card")) problems.push("Share doesn't send the first visit");
  if (a.store.has("tf:useFirst")) problems.push("Share leaves the first visit's copy on the phone");
  const b = run();
  b.w.tfUsage.set(false);
  if (b.store.has("tf:useFirst") || String(b.store.get("tf:useQueue") || "").includes("First answer")) problems.push("Don't share keeps the first visit");
  if (a.sent.length || b.sent.length) problems.push("something was sent while offline in the test");
  results.push({ sport: "app", step: "First visit kept until Share", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: first visit kept on the phone until Share${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// A crash reopened late (alex 2026-12-03, 3:11 PM: the iPhone app stopped as Skiing's 3D map opened and was reopened
// 2 minutes later; usage.js only counted a reopen within a minute, so no crash was logged and no alert came). With an
// app build whose TrailMap.health() gives lastCrash (AppHealth.swift / .java keep "on screen" on the phone), usage.js
// must report it however late, with the place from before; and nothing when the app ended normally. Both apps must give it.
async function lateCrashCheck() {
  const vm = await import("node:vm");
  const src = await readFile(join(root, "usage.js"), "utf8");
  let asks = [];
  const run = async (aliveAgo, health, raw, sharingOff) => {
    const store = new Map([["tf:useAlive", String(Date.now() - aliveAgo)], ["tf:useCtx", "ski · native 3D · Map tab"], ...(sharingOff ? [] : [["tf:useOn", "1"]])]);
    asks = [];
    // As the apps: the crash records (diags) only when asked for with {diags: true}, then they are gone from the phone.
    const answer = (o) => { asks.push(o); if (o && o.diags) return health; const { diags, ...rest } = health || {}; return rest; };
    const st = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    const noop = () => {};
    const w = { localStorage: st, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
      navigator: { webdriver: false, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", onLine: false, maxTouchPoints: 5 },
      location: { protocol: "https:", hostname: "trailfinderapp.ca", pathname: "/", href: "https://trailfinderapp.ca/", search: "" },
      document: { currentScript: null, visibilityState: "visible", readyState: "loading", addEventListener: noop, getElementById: () => null, querySelector: () => null, body: { classList: { contains: () => false } } },
      addEventListener: noop, setInterval: noop, setTimeout: noop, clearTimeout: noop, screen: { width: 440, height: 956 },
      crypto: { randomUUID: () => "00000000-0000-0000-0000-000000000000" }, performance: { now: () => 0, getEntriesByType: () => [] },
      fetch: () => Promise.resolve({ ok: true }), tfAccount: { enabled: true, url: "https://x", key: "k" },
      // As the apps' own bridge gives it: Capacitor.Plugins only, no registerPlugin (that comes with Capacitor's npm
      // package, which the site doesn't load). A stand-in with registerPlugin hid that health() was never asked
      // (alex's crash alert 2026-12-06, 6:15 PM: the line couldn't say whether the page or the whole app restarted).
      Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: { TrailMap: { health: (o) => Promise.resolve(answer(o)) } } } };
    w.window = w;
    vm.runInNewContext(src, w);
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    const q = String(store.get("tf:useQueue") || "");
    if (raw) return q;
    const m = q.match(/"k":"crash","w":"([^"]*)"/) || q.match(/"crash"[^}]*?"([^"]*(?:app)[^"]*)"/);
    return q.includes('"k":"crash"') ? (m ? m[1] : "crash") : "";
  };
  const now = Date.now(), problems = [];
  const late = await run(120e3, { started: now - 1000, warnings: 0, lastWarning: 0, freeAtWarning: 0, lastCrash: now - 125e3, lastCrashWarning: 0, lastCrashFree: 0 });
  if (!late) problems.push("a crash reopened 2 minutes later isn't reported");
  else if (!/ski/.test(late) || !/min later/.test(late)) problems.push(`the late crash line lacks the place or the time: "${late}"`);
  if (await run(120e3, { started: now - 1000, warnings: 0, lastWarning: 0, freeAtWarning: 0, lastCrash: 0 })) problems.push("an app that ended normally reads as a crash");
  // A swipe-away within a minute (alex 2026-12-07, 2:20 PM in Adventure moto: "whole app" with no crash report on the
  // phone): the app before went to the background first (lastCrash 0), so it is not a crash.
  if (await run(2000, { started: now - 1000, warnings: 0, lastWarning: 0, freeAtWarning: 0, lastCrash: 0 })) problems.push("an app swiped away and opened again within a minute reads as a crash");
  const pageOnly = await run(2000, { started: now - 60e3, warnings: 0, lastWarning: 0, freeAtWarning: 0, lastCrash: 0 });
  if (!/page only/.test(pageOnly)) problems.push(`a page-only restart doesn't say so: "${pageOnly}"`);
  const quick = await run(2000, { started: now - 1000, warnings: 1, lastWarning: now - 4000, freeAtWarning: 90, lastCrash: now - 5000 });
  if (!quick) problems.push("a quick restart is no longer reported");
  else if (!/whole app/.test(quick) || !/low memory/.test(quick)) problems.push(`the quick restart line doesn't say what restarted or the memory warning (the app's health() wasn't asked): "${quick}"`);
  // What crashed (alex 2026-12-13: 3 Skiing 3D crashes and no report from Apple): app builds give the phone's own crash
  // records (AppHealth diags: MetricKit on iPhone, exit reasons on Android); each must reach the usage queue as
  // "Crash details" error lines of at most 120 characters, the long one in parts.
  {
    // Ten frames (alex 2026-12-14 8:31 PM: six MapLibre frames left out who asked MapLibre to draw), so up to 500 characters.
    const long = "EXC_CRASH SIGKILL · <RBSTerminateContext| domain:10 code:0x8BADF00D explanation:scene-update watchdo · " + Array.from({ length: 10 }, (_, i) => `${i < 4 ? "MapLibre" : "FrontBoardServices"}+0x${(0x2a4eb0 + i).toString(16)}`).join(" < ") + " < UIKitCore+0x1a3c30aa4 < App+0x1025983dc < dyld+0x19f8ac524";
    const q = await run(120e3, { started: now - 1000, warnings: 0, lastWarning: 0, freeAtWarning: 0, lastCrash: now - 125e3, diags: [{ at: now - 125e3, text: long }] }, true);
    const lines = [...q.matchAll(/"k":"error","w":"(Crash details[^"]*)"/g)].map((m) => m[1]);
    if (!lines.length) problems.push("the phone's own crash record (health().diags) isn't sent");
    else if (lines.some((l) => l.length > 120)) problems.push("a crash details line is longer than the 120 characters the server keeps");
    else if (lines.map((l) => l.replace(/^Crash details(?: \d+\/\d+)?: /, "")).join("") !== long.slice(0, 500)) problems.push(`the crash details parts don't add up to the record: ${lines.join(" | ")}`);
    // The iPhone's record keeps the frame where each library starts (QuartzCore's frame clock, FrontBoardServices moving
    // the app on or off screen), not only the first frames inside MapLibre, and up to ten of them.
    const ah = (await readFile(join(root, APP_DIRS.ios, "AppHealth.swift"), "utf8").catch(() => "")).replace(/\/\/[^\n]*/g, "");
    const pickBody = (ah.match(/static func pick\([\s\S]*?\n {4}\}/) || [""])[0];
    if (!/topFrames\(c\.callStackTree\.jsonRepresentation\(\),\s*10\)/.test(ah)) problems.push("the iPhone crash record no longer keeps ten frames");
    if (!/let changed = i == 0 \|\| all\[i - 1\]\.0 != f\.0/.test(pickBody) || !/if \(changed && !\(system && keptSystem\)\) \|\|/.test(pickBody)) problems.push("the iPhone crash record no longer keeps the first frame of each library (who started the work)");
    // With sharing off, the records stay on the phone (asked without diags) for when the person taps Share.
    await run(120e3, { started: now - 1000, lastCrash: now - 125e3, diags: [{ at: now - 125e3, text: long }] }, true, true);
    if (asks.some((o) => o && o.diags)) problems.push("the phone's crash records are asked for (and so dropped from the phone) while usage sharing is off");
  }
  // The place is kept as soon as the sport or the tab shows a change, not at the next 5 s (alex 2026-12-06: the crash
  // came 2 s after picking Skiing and its Ski tab, and the alert read "MTB · Trails tab"), and only after the page's own
  // handlers have run (the tab bar moves on its own next turn): timers here wait until flushed.
  {
    const store = new Map([["tf:useOn", "1"]]);
    const st = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
    const noop = () => {}, timers = [], watchers = [];
    const cls = new Set(["sport-mtb"]);
    let tab = "Trails";
    const body = { classList: { contains: (c) => cls.has(c) } }, bar = {};
    class MutationObserver { constructor(f) { this.f = f; } observe(el) { watchers.push([el, this.f]); } disconnect() {} }
    const changed = (el) => watchers.filter(([e]) => e === el).forEach(([, f]) => f([]));
    const w = { localStorage: st, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop }, MutationObserver,
      navigator: { webdriver: false, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", onLine: true, maxTouchPoints: 5 },
      location: { protocol: "https:", hostname: "trailfinderapp.ca", pathname: "/", href: "https://trailfinderapp.ca/", search: "" },
      document: { currentScript: null, visibilityState: "visible", readyState: "loading", addEventListener: noop,
        getElementById: (id) => (id === "tabbar" ? bar : null), querySelector: (q) => (q === "#tabbar [aria-current=true]" ? { textContent: tab } : null), body },
      addEventListener: noop, setInterval: noop, setTimeout: (f) => timers.push(f), clearTimeout: noop, screen: { width: 440, height: 956 },
      crypto: { randomUUID: () => "00000000-0000-0000-0000-000000000000" }, performance: { now: () => 0, getEntriesByType: () => [] },
      fetch: () => Promise.resolve({ ok: true }), tfAccount: { enabled: true, url: "https://x", key: "k" },
      Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {} } };
    w.window = w;
    vm.runInNewContext(src, w);
    const flush = () => { while (timers.length) timers.shift()(); };
    flush();
    // Skiing picked (a pick, a resort from search or a link): the sport class first, the tab bar on the page's next turn.
    cls.clear(); cls.add("sport-ski"); changed(body);
    timers.unshift(() => { tab = "Map"; changed(bar); });
    flush();
    const afterSport = store.get("tf:useCtx") || "";
    tab = "Ski"; changed(bar); flush();
    const afterTab = store.get("tf:useCtx") || "";
    if (!/^ski\b/.test(afterSport) || !/Map tab/.test(afterSport)) problems.push(`a sport switch isn't kept at once for a crash line, after the page's own turn (it reads "${afterSport}")`);
    if (!/Ski tab/.test(afterTab)) problems.push(`a tab change isn't kept at once for a crash line (it reads "${afterTab}")`);
  }

  const ios = await readFile(join(root, "ios-app/plugins/TrailMap/ios/Sources/TrailMap/AppHealth.swift"), "utf8").catch(() => "");
  const and = await readFile(join(root, "android-app/plugins/TrailMap/android/src/main/java/com/allduf/trailmap/AppHealth.java"), "utf8").catch(() => "");
  if (!/"lastCrash"/.test(ios)) problems.push("the iPhone app (AppHealth.swift) no longer gives lastCrash");
  if (!/"lastCrash"/.test(and)) problems.push("the Android app (AppHealth.java) no longer gives lastCrash");
  results.push({ sport: "app", step: "A crash reopened late is still reported", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: a crash reopened late is still reported${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// alex's iPhone, build 332, 2026-12-13 3:57 PM: the app was ended on leaving the screen (the phone's own record, sent by the
// new crash details: 0x8BADF00D scene-update watchdog in -[MLNOfflineStorage pauseFileSource:] <
// Thread<DatabaseFileSourceThread>::pause). MapLibre pauses its map store on the main thread when the app leaves the screen
// and waits for the store's thread, which can be busy for seconds. The store must never be paused that way: the iPhone
// removes MapLibre's background observers before any use of the store (MapMemory.store, the only way to it), and Android
// never pauses (its FileSource starts in use and our code never takes a use away). Fails without the iPhone fix.
async function storeNoPauseCheck() {
  const problems = [], iosDir = join(root, APP_DIRS.ios), andDir = join(root, APP_DIRS.android);
  const mem = (await readFile(join(iosDir, "MapMemory.swift"), "utf8").catch(() => "")).replace(/\/\/.*$/gm, "");
  // The observer removed must be MapLibre's own map store (a let given MLNOfflineStorage.shared), and the store returns it.
  const sv = (mem.match(/let\s+(\w+)\s*=\s*MLNOfflineStorage\.shared\b/) || [])[1] || "\\b(?!)";
  if (!/static\s+var\s+store\s*:\s*MLNOfflineStorage\s*\{\s*unpaused\s*\}/.test(mem) || !new RegExp(`return\\s+${sv}\\s*\\n`).test(mem)) problems.push("MapMemory.store no longer hands out the map store whose pause was turned off (MapMemory.swift)");
  for (const n of ["didEnterBackground", "willEnterForeground"]) if (!new RegExp(`removeObserver\\(\\s*${sv}\\s*,\\s*name:\\s*UIApplication\\.${n}Notification`).test(mem)) problems.push(`the iPhone app no longer removes MapLibre's ${n} observer from its map store (MapMemory.swift)`);
  const plug = (await readFile(join(iosDir, "TrailMapPlugin.swift"), "utf8").catch(() => "")).replace(/\/\/.*$/gm, "");
  const setUpAt = plug.search(/MapMemory\.(setUp\(\)|store)/), mapAt = plug.search(/MLNMapView\(/);
  if (setUpAt < 0 || (mapAt >= 0 && setUpAt > mapAt)) problems.push("the iPhone map is built before MapMemory turns MapLibre's background pause off (TrailMapPlugin.swift)");
  for (const f of (await readdir(iosDir)).filter((f) => f.endsWith(".swift") && f !== "MapMemory.swift")) {
    const t = (await readFile(join(iosDir, f), "utf8")).replace(/\/\/.*$/gm, "");
    if (/MLNOfflineStorage\.shared/.test(t)) problems.push(`${f} uses MLNOfflineStorage.shared directly: use MapMemory.store, so the background pause is off first`);
  }
  // Android: MapLibre's FileSource starts in use (its count is 1) and each MapView adds one while it shows, so the store
  // never pauses there, as long as our own code never takes a use away (FileSource.deactivate).
  for (const f of (await readdir(andDir)).filter((f) => f.endsWith(".java"))) {
    const t = (await readFile(join(andDir, f), "utf8")).replace(/\/\/.*$/gm, "");
    if (/FileSource\.getInstance\([^)]*\)\s*\.deactivate\(|\.deactivate\(\s*\)/.test(t)) problems.push(`${f} takes a use away from MapLibre's map store (FileSource.deactivate): it could pause on the main thread`);
  }
  results.push({ sport: "app", step: "Leaving the app never waits on the map store", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: leaving the app never waits on the map store${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// alex's iPhone, build 348, 2026-12-14 9:31 AM PT (and 12-13 8:31 PM): Skiing native 3D froze and iOS closed the app
// (scene-update watchdog), main thread in MapLibre's TilePyramid::update, in the loop that looks through all of a layer's
// tiles for a stand-in. MapLibre runs it on every frame for each raster tile that isn't drawn, and a tile that came back
// "not found" is never drawn: every empty Winter photo square (and every painted ground tile with nothing on it) cost a
// search on every frame. "No picture here" is now a 1x1 see-through PNG answered on the phone (EmptyTile /
// TileRewriter.EMPTY), on the iPhone and Android. Fails without the fix (none.webp "not found", 404 answers).
// alex's iPhone froze in Skiing native 3D (2026-12-14 x3, 2026-12-16; 0x8BADF00D in MapLibre's TilePyramid::update):
// the fix is inside the engine (engine/maplibre/update-renderables.patch, checked by engine/maplibre/test/run.sh), so
// both apps must keep reading OUR patched builds from the engine-builds branch, never the unpatched community files.
async function enginePinCheck() {
  const problems = [];
  const rd = async (f) => (await readFile(join(root, f), "utf8").catch(() => "")).replace(/(^|[^:])\/\/.*$/gm, "$1");
  const pkg = await rd("ios-app/plugins/TrailMap/Package.swift");
  const repo = await rd("android-app/android/build.gradle"), plug = await rd("android-app/plugins/TrailMap/android/build.gradle");
  const ours = /https:\/\/raw\.githubusercontent\.com\/allduf\/trail-finder\/[0-9a-f]{40}/;
  const iosUrl = (pkg.match(/url:\s*"([^"]+MapLibre[^"]*\.zip)"/) || [])[1] || "";
  if (!ours.test(iosUrl) || !/-tf\d+\//.test(iosUrl)) problems.push(`iPhone MapLibre is not our patched build (Package.swift: ${iosUrl || "no url"})`);
  if (!/checksum:\s*"[0-9a-f]{64}"/.test(pkg)) problems.push("iPhone MapLibre has no sha256 checksum");
  const mvn = (repo.match(/url = "([^"]+)"[^}]*\}\s*\}\s*filter \{ includeModule\("org\.maplibre\.gl", "android-sdk-opengl"\)/) || [])[1] || "";
  if (!ours.test(mvn)) problems.push(`Android MapLibre is not read from our engine-builds commit (android/build.gradle: ${mvn || "not found"})`);
  if (!/def MAPLIBRE = "org\.maplibre\.gl:android-sdk-opengl:[^"]+-tf\d+"/.test(plug)) problems.push("Android MapLibre is not our patched build (no -tfN version in plugins/TrailMap/android/build.gradle)");
  if (!/def MAPLIBRE_SHA256 = "[0-9a-f]{64}"/.test(plug)) problems.push("Android MapLibre has no sha256 check");
  const patch = await rd("engine/maplibre/update-renderables.patch");
  if (!/forEachHeldChild/.test(patch)) problems.push("engine/maplibre/update-renderables.patch lost the fix");
  results.push({ sport: "app", step: "Both apps use our map engine with the Skiing 3D freeze fix", ok: !problems.length, note: problems.join(" · "), shot: "" });
}
async function emptyTileCheck() {
  const problems = [], iosDir = join(root, APP_DIRS.ios), andDir = join(root, APP_DIRS.android);
  const strip = (t) => t.replace(/(^|[^:])\/\/.*$/gm, "$1");   // comments, not the // of an address
  const read = async (d, f) => strip(await readFile(join(d, f), "utf8").catch(() => ""));
  const isEmptyPng = (b64) => {
    const b = Buffer.from(b64 || "", "base64");
    return b.length > 33 && b.subarray(1, 4).toString() === "PNG" && b.readUInt32BE(16) === 1 && b.readUInt32BE(20) === 1 && b[25] === 6;
  };
  for (const [dir, ext, os] of [[iosDir, ".swift", "iPhone"], [andDir, ".java", "Android"]]) {
    for (const f of (await readdir(dir)).filter((f) => f.endsWith(ext))) {
      const t = await read(dir, f);
      if (/none\.webp/.test(t)) problems.push(`${os} ${f}: a missing photo goes to none.webp ("not found"): use the see-through tile`);
      if (/statusCode:\s*[^,]*\b404\b|\.code\(\s*404\s*\)/.test(t)) problems.push(`${os} ${f}: a tile answered "not found" (404): answer the see-through tile, MapLibre searches for a stand-in on every frame otherwise`);
    }
  }
  const ground = await read(iosDir, "NativeGround.swift"), winter = await read(iosDir, "WinterTiles.swift"), rw = await read(iosDir, "TileRewriter.swift");
  if (!isEmptyPng((ground.match(/static let png = Data\(base64Encoded: "([^"]+)"\)/) || [])[1])) problems.push("iPhone EmptyTile.png is not a 1x1 see-through PNG (NativeGround.swift)");
  if (!/h == EmptyTile\.host/.test(ground) || !/host == EmptyTile\.host\s*\{\s*deliver\(NSNull\(\)\)/.test(ground)) problems.push("iPhone GroundTileProtocol no longer answers EmptyTile's address on the phone (NativeGround.swift)");
  if (!/client\?\.urlProtocol\(self, didLoad: data\.map \{ \$0 as Data \} \?\? EmptyTile\.png\)/.test(ground)) problems.push("iPhone ground tiles with nothing on them no longer answer the see-through tile (NativeGround.swift)");
  if (!/static let none = EmptyTile\.url/.test(winter)) problems.push("iPhone Winter photos: a missing square no longer goes to EmptyTile (WinterTiles.swift)");
  if (!/GroundTiles\.shared\.start\(\)/.test(rw)) problems.push("iPhone TileRewriter no longer makes sure the session that answers EmptyTile is in use (TileRewriter.swift)");
  const arw = await read(andDir, "TileRewriter.java"), ag = await read(andDir, "NativeGround.java");
  if (!isEmptyPng((arw.match(/EMPTY = android\.util\.Base64\.decode\(\s*"([^"]+)"/) || [])[1])) problems.push("Android TileRewriter.EMPTY is not a 1x1 see-through PNG");
  // Fable review 2026-12-14: a rewrite to the see-through address then chain.proceed() went out to the network (the
  // interceptor isn't asked again): the Winter host's "no photo" must be answered before chain.proceed.
  const nullAt = arw.search(/if \(u == null && WinterTiles\.HOST\.equals\(r\.url\(\)\.host\(\)\)\) return png\(chain, null, false\);/), proceedAt = arw.indexOf("chain.proceed(");
  if (nullAt < 0 || proceedAt < nullAt) problems.push("Android TileRewriter: a Winter square with no photo is no longer answered on the phone before the request goes out");
  if (/WinterTiles\.NONE/.test(arw)) problems.push("Android TileRewriter sends a missing photo out to the network (WinterTiles.NONE)");
  if (!/return TileRewriter\.png\(chain, png, keep\)/.test(ag)) problems.push("Android ground tiles with nothing on them no longer answer the see-through tile (NativeGround.java)");
  // Zooming in (alex 2026-12-14 11:59 AM PT, build 348, twice): squares still loading take the same search; tilted 3D
  // keeps far squares fewer and coarser on both phones.
  const plug = await read(iosDir, "TrailMapPlugin.swift"), scr = await read(andDir, "TrailMapScreen.java");
  if (!/map\.tileLodPitchThreshold = 20 \* \.pi \/ 180/.test(plug) || !/map\.tileLodMinRadius = 3\b/.test(plug) || !/map\.tileLodScale = 1\.5\b/.test(plug)) problems.push("iPhone 3D no longer keeps far squares fewer when tilted (TrailMapPlugin.swift tileLod*)");
  if (!/setTileLodPitchThreshold\(Math\.toRadians\(20\)\)/.test(scr) || !/setTileLodMinRadius\(3\)/.test(scr) || !/setTileLodScale\(1\.5\)/.test(scr)) problems.push("Android 3D no longer keeps far squares fewer when tilted (TrailMapScreen.java setTileLod*)");
  // alex 2026-12-16 9:25 PM PT, build 369: the same freeze again in Skiing native 3D. A photo site's own "not found" (the
  // far-view photos have no list; a listed square can still miss a closer photo; the sharpened ones on R2) reached
  // MapLibre as a 404. Both apps now answer any 404/410 from our photo hosts with the see-through tile.
  const keep = await read(iosDir, "PhotoKeep.swift");
  if (!/canInit\(with request: URLRequest\) -> Bool \{ photo\(request\.url\) \}/.test(keep) || !/photos\.trailfinderapp\.ca/.test(keep)) problems.push("iPhone PhotoKeep no longer sees every photo of ours (photo(), photos.trailfinderapp.ca)");
  if (!/func missing\(_ c: Int\) -> Bool \{ c == 404 \|\| c == 410 \}/.test(keep) || !/missing\(h\.statusCode\)[\s\S]{0,800}didLoad: EmptyTile\.png/.test(keep)) problems.push("iPhone: a photo site's \"not found\" no longer becomes the see-through tile (PhotoKeep.swift)");
  if (!/photo\(r\.url\(\)\) && \(c == 404 \|\| c == 410\)[\s\S]{0,800}ResponseBody\.create\(EMPTY, PNG\)/.test(arw) || !/photos\.trailfinderapp\.ca/.test(arw)) problems.push("Android: a photo site's \"not found\" no longer becomes the see-through tile (TileRewriter.keep)");
  if (!/map\.prefetchesTiles = false/.test(plug) || !/setPrefetchZoomDelta\(0\)/.test(scr)) problems.push("3D holds MapLibre's prefetched squares again (iPhone prefetchesTiles, Android setPrefetchZoomDelta): the search goes through all of them");
  results.push({ sport: "app", step: "A missing map picture never makes 3D search on every frame", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: a missing map picture is a see-through tile, never "not found"${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// alex's ski day at Whistler, 2026-12-05: the ride lost 101 min. The iPhone app (build 274) stopped in his pocket at about
// 11:25 AM when the phone lost signal: the native map's "no signal" ground gave the hill shading one colour where this
// MapLibre wants a list (NativeOffline.swift), and with the app closed nothing recorded until he opened it at 1:06 PM.
// 1. Shadow and highlight colours of hill shading are lists, on the iPhone and Android.
// 2. A ride carries on when the app is closed mid-ride: the iPhone joins its background location session again at launch
//    (RideRescue.swift, from AppDelegate), Android starts its sticky ride service again; and the page stops that GPS
//    (tfGps.release) once the ride is saved or dropped, but never while it records one.
// Fails without the fix (a single colour, no RideRescue, no sticky service, no release).
async function rideSurvivesCheck() {
  const problems = [];
  const swiftDir = join(root, APP_DIRS.ios), javaDir = join(root, APP_DIRS.android);
  for (const f of (await readdir(swiftDir)).filter((f) => f.endsWith(".swift"))) {
    const t = await readFile(join(swiftDir, f), "utf8");
    for (const m of t.matchAll(/hillshade(Shadow|Highlight)Color\s*=\s*NSExpression\(forConstantValue:\s*(\S)/g))
      if (m[2] !== "[") problems.push(`iPhone ${f}: hillshade ${m[1].toLowerCase()} colour must be a list ([colour]), a single one stops the app`);
  }
  for (const f of (await readdir(javaDir)).filter((f) => f.endsWith(".java"))) {
    const t = await readFile(join(javaDir, f), "utf8");
    for (const m of t.matchAll(/hillshade(Shadow|Highlight)Color\(\s*(new String\[\])?/g))
      if (!m[2]) problems.push(`Android ${f}: hillshade ${m[1].toLowerCase()} colour must be a list (new String[] { ... })`);
  }
  const gpsIos = "ios-app/plugins/TrailGps/ios/Sources/TrailGps";
  const rescue = await readFile(join(root, gpsIos, "RideRescue.swift"), "utf8").catch(() => "");
  const plugin = await readFile(join(root, gpsIos, "TrailGpsPlugin.swift"), "utf8");
  const delegate = await readFile(join(root, "ios-app/ios/App/App/AppDelegate.swift"), "utf8");
  if (!/CLBackgroundActivitySession\(\)/.test(rescue) || !/CLLocationUpdate\.liveUpdates/.test(rescue)) problems.push("iPhone: RideRescue.swift must hold a background activity session and live updates while a ride records");
  if (!/didFinishLaunchingWithOptions[\s\S]*?RideRescue\.appLaunched\(\)[\s\S]*?return true/.test(delegate)) problems.push("iPhone: AppDelegate must call RideRescue.appLaunched() at launch (iOS opens the app again mid-ride)");
  if ((plugin.match(/RideRescue\.shared\.began\(\)/g) || []).length < 2 || !/RideRescue\.shared\.ended\(\)/.test(plugin) || !/RideRescue\.shared\.attach/.test(plugin)) problems.push("iPhone: TrailGps start must call began(), stop ended(), and load attach()");
  const gpsAnd = "android-app/plugins/TrailGps/android/src/main/java/com/allduf/trailgps";
  const svc = await readFile(join(root, gpsAnd, "RideService.java"), "utf8"), eng = await readFile(join(root, gpsAnd, "GpsEngine.java"), "utf8");
  if (!/START_STICKY\b/.test(svc.replace(/START_NOT_STICKY/g, "")) || !/intent == null\) gps\.resumeIfRecording\(\)/.test(svc)) problems.push("Android: RideService must be sticky while a ride records and carry on recording when Android starts it again");
  if (!/void startRecording\(\) \{[\s\S]*?markRecording\(true\)/.test(eng) || !/void stopRecording\(\) \{[\s\S]*?markRecording\(false\)/.test(eng)) problems.push("Android: GpsEngine must remember a ride is recording (markRecording)");
  // Check-in alarm (ADV bug hunt 2026-12-11, R2 + R13): the iPhone tone's audio session must be mixable, since iOS
  // refuses to start a non-mixable one from the background (the alarm rings with the phone locked), and the notification
  // carries a sound; a move counts only past both fixes' accuracy on both phones (GPS drift kept it from ringing).
  {
    const ck = await readFile(join(root, gpsIos, "CheckInAlarm.swift"), "utf8");
    const cat = (ck.match(/setCategory\([^\n]*?options:\s*\[[^\]\n]*\]/) || [])[0] || "";
    if (!/options:\s*\[[^\]]*(duckOthers|mixWithOthers)/.test(cat) || /setCategory\([^\n]*options:\s*\[\s*\]/.test(ck)) problems.push("iPhone: CheckInAlarm's audio session must be mixable (.duckOthers): iOS won't start a non-mixable one with the phone locked");
    if (!/c\.sound\s*=/.test(ck)) problems.push("iPhone: the check-in alarm's notification must carry a sound (backup when the tone can't start)");
    if (!/max\(CheckInAlarm\.moveM,\s*l\.horizontalAccuracy/.test(ck)) problems.push("iPhone: a check-in move must count only past the fixes' accuracy");
    if (!/Math\.max\(CK_MOVE_M,\s*l\.getAccuracy\(\)/.test(eng)) problems.push("Android: a check-in move must count only past the fixes' accuracy");
  }
  // ADV bug hunt 2026-12-11, page side: R1 a re-route keeps the planned points still ahead (middle points are "via",
  // one leg, so legAt never held them); R3 Send my location uses the live position, not the last ride's stop; R5
  // Directions locates again each time (the start stop was made from the last use's spot).
  {
    const mt = (await readFile(join(root, "moto.js"), "utf8")).replace(/\s+/g, " ");
    const gt = (await readFile(join(root, "go-there.js"), "utf8")).replace(/\s+/g, " ");
    const rr = (mt.split("async function rerouteFrom")[1] || "").split(/function box\(/)[0];
    if (!/keepIdx\(r\.line, ?r\.pts\)[^]*?closuresOf\(nr/.test(rr)) problems.push("moto.js: an off-route re-route must keep the points ahead (keepIdx) and check closures");
    // (ADV bug hunt J4, 2026-12-17: the ride's own last good fix, else the map's dot read now, with the fix's own time)
    if (!/const whereText[^]{0,1600}?fromRide ?= ?riding ?&& ?fixP[^]{0,200}?const p ?= ?fromRide ?\? ?fixP ?: ?y ?\?/.test(mt)) problems.push("moto.js: Send my location must use the live position (the ride's own fix while riding, else the map dot)");
    if (!/st\.here ?= ?null;[^]{0,200}st\.stops ?= ?\[\{ ?me: ?true, ?ll: ?null/.test(gt)) problems.push("go-there.js: Directions must clear the old position before making the start stop");
  }
  // ADV review fixes 2026-12-15 (the open items of the ADV bug hunt of 2026-12-11; each failed on main before its fix).
  // Code is compared with every space taken out, so the checks pass on the publish's trimmed copy too.
  {
    const flat = async (f) => (await readFile(join(root, f), "utf8")).replace(/\s+/g, "");
    const need = (src, f, bits, why) => { if (!bits.every((b) => src.includes(b.replace(/\s+/g, "")))) problems.push(`${f}: ${why}`); };
    const mt = await flat("moto.js"), lv = await flat("live.js"), rr = await flat("road-reports.js"), am = await flat("adv-map.js"), tc = await flat("trip-core.js"), mtr = await flat("moto-trip.js");
    // M3: the province's riding rules from real outlines (Jasper read as BC, Gatineau as Ontario, Gaspé as
    // Newfoundland, BC's rules south of the border).
    need(mt, "moto.js", ['getJ("data/provinces.json"', 'hit.k === "us" ? "" : hit.k', 'return best && best !== "us" ? best : ""'], "provOf must read the province outlines (data/provinces.json) and give no province on US ground (M3)");
    {
      const P = JSON.parse(await readFile(join(root, "data/provinces.json"), "utf8")).p;
      const inR = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < ((r[j] - r[i]) * (y - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
      // As moto.js provOf: inside an outline (Canada's first), else the nearest within 0.2°, else none.
      const E = Object.entries(P).sort(([a], [b]) => (a === "us") - (b === "us"));
      const near = (lat, lon) => { const c = Math.cos((lat * Math.PI) / 180); let best = "", bd = 0.04;
        for (const [k, rs] of E) for (const r of rs) for (let i = 0; i < r.length - 2; i += 2) {
          const x1 = (r[i] - lon) * c, y1 = r[i + 1] - lat, dx = (r[i + 2] - r[i]) * c, dy = r[i + 3] - r[i + 1], L = dx * dx + dy * dy;
          const t = L ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / L)) : 0, d = (x1 + t * dx) ** 2 + (y1 + t * dy) ** 2;
          if (d < bd) { bd = d; best = k; } }
        return best; };
      const at = (lat, lon) => (E.find(([, rs]) => rs.some((r) => inR(r, lon, lat))) || [near(lat, lon)])[0] || "none";
      for (const [n, lat, lon, want] of [["Jasper", 52.87, -118.08, "ab"], ["Gatineau", 45.48, -75.7, "qc"], ["Golden", 51.3, -116.97, "bc"], ["Edmundston", 47.37, -68.33, "nb"], ["Bellingham", 48.75, -122.48, "us"], ["Labrador City", 52.94, -66.91, "nl"],
        ["Gaspé", 48.83, -64.48, "qc"], ["Îles de la Madeleine", 47.4, -61.85, "qc"], ["Chicago", 41.88, -87.63, "us"], ["Friday Harbor", 48.53, -123.01, "us"], ["Osoyoos", 49.03, -119.47, "bc"], ["Tofino", 49.15, -125.9, "bc"]])
        if (at(lat, lon) !== want) problems.push(`data/provinces.json: ${n} must be in ${want}, not ${at(lat, lon) || "none"} (M3)`);
    }
    // M11: with no bike set up, no "your estimated" range.
    if (/yourestimated(\$\{|range\.<)/.test(mt)) problems.push("moto.js: a range line says \"your estimated\" with no bike set up: use yourEst() (M11)");
    // M17: the far dirt-road tiles draw from zoom 7, so no "Zoom in to see the dirt roads" over them.
    need(mt, "moto.js", ["min = dirtOk() ? 7"], "the zoom note must know the far dirt roads draw from zoom 7 (M17)");
    // M18: ADV topo names in French: the French name first.
    need(am, "adv-map.js", ['["get", "name:fr"]'], "ADV topo must show the French name first in French (M18)");
    // T15: Day ride's search never switches Plan a route's style while it runs.
    if (/routeStyled:[^}]*planStyle=/.test(mt)) problems.push("moto.js: routeStyled must pass its style, not change planStyle while it runs (T15)");
    need(mt, "moto.js", ["costing(o.style || planStyle)"], "routeOnce must use the asked style (T15)");
    // R14: unlocking the website waits for a new fix before the check-in alarm can ring.
    need(mt, "moto.js", ["!waitingFix() && Date.now() - moveAt"], "the page's check-in alarm must wait for the first fix after the phone is unlocked (R14)");
    // T2, T9, T19: group ride.
    need(lv, "live.js", ["!g.own && g.grp !== lastOwn"], "a friend's group link opened while nobody sends must still offer Join (T2)");
    need(lv, "live.js", ['ls.get("liveStops"', 'addEventListener("online", flushStops)'], "a stop with no signal must be sent once there is signal (T9)");
    need(lv, "live.js", ["meetDirty ? Infinity : myMeetAt || me.meet.at"], "my meeting spot must be compared on the server's clock (T19)");
    // T11: a report kept with no signal posts only under the rider who made it, and is never dropped without a word.
    need(rr, "road-reports.js", ["uid: uidNow()", "if (uid && uid !== me)", "couldn't be posted"], "a kept road report must post only under its own rider and say when it is dropped (T11)");
    // T18: a route past the last day makes the trip longer, never a "Day 4" of a 3-day trip.
    need(tc, "trip-core.js", ["if (K.lineAdded) K.lineAdded(t)"], "addLine must call lineAdded (T18)");
    need(mtr, "moto-trip.js", ["if (n > t.nights && n <= 10) t.nights = n"], "a moto trip must grow by a day when a route is added past its last day (T18)");
    // T18 part 2 (alex 2026-12-15, "yes"): "Start a moto trip with this route" put a whole multi-day route on day 1. It is
    // now cut into one stage a day, each ending at a mapped campsite near the even cut when there is one.
    {
      const src = await readFile(join(root, "moto-trip.js"), "utf8"), a = src.indexOf("function stagesOf(");
      let i = src.indexOf("{", a), depth = 0;
      for (; i < src.length; i++) { if (src[i] === "{") depth++; else if (src[i] === "}" && !--depth) break; }
      const km = (p, q) => { const r = Math.PI / 180, x = Math.sin(((q[0] - p[0]) * r) / 2) ** 2 + Math.cos(p[0] * r) * Math.cos(q[0] * r) * Math.sin(((q[1] - p[1]) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
      let got = null;
      try {
        const stagesOf = new Function("H", src.slice(a, i + 1) + "\nreturn stagesOf;")({ kmBetween: km });
        const line = Array.from({ length: 901 }, (_, j) => [50 + j * 0.01, -122]);
        got = stagesOf(line, 3, [[52.9, -121.99, "Camp A"], [56.1, -122.02, "Camp B"], [54, -121, "Far off the route"]]).map((d) => `${d.pts.length}:${d.camp ? d.camp[2] : "-"}`).join(",");
        // A coarse line (3 points 500 km apart) still gives 3 days, and finds a campsite beside a long straight stretch
        // (code review 2026-12-15: it gave fewer days than nights).
        const coarse = stagesOf([[50, -122], [54.5, -122], [59, -122]], 3, [[53, -122.01, "Camp C"]]).map((d) => d.camp ? d.camp[2] : "-").join(",");
        if (coarse !== "Camp C,-,-") got += ` | coarse line: ${coarse}`;
      } catch (e) { got = String(e); }
      if (got !== "291:Camp A,321:Camp B,291:-") problems.push(`moto-trip.js: a long ADV route must start a trip as one stage a day, ending at the campsites near the cuts (got ${got}) (T18)`);
      need(mtr, "moto-trip.js", ["stagesOf(x.ls[0], t.nights + 1"], "Start a moto trip with this route must cut the route into days (T18)");
      // Code review 2026-12-15: a day stage tapped in the trip opens its ADV route, and the route's card knows its days
      // are in the trip (no second copy of the whole route).
      need(mtr, "moto-trip.js", ['H.openAdv(x.rid.slice(4).replace(/:d\\d+$/, ""))'], "a day stage must open its ADV route (T18)");
      need(tc, "trip-core.js", ["ridBase(a.rid) === ridBase(b.rid)"], "a route and its day stages must count as the same line, two days never (T18)");
      need(tc, "trip-core.js", ["linesOf(t).some((z) => z.rid && z.rid !== ridBase(z.rid) && ridBase(z.rid) === x.rid)) return;"], "adding a whole route whose day stages are in the trip must keep the days (code review 2026-12-15)");
      need(mtr, "moto-trip.js", ["if (days.length - 1 < t.nights)", "} finally { go.disabled = false; }"], "a trip from a route never has more nights than days, and its button comes back (code review 2026-12-15)");
    }
    // R12: a GPX track in pieces (<trkseg>) is never one line with straight jumps across the gaps.
    {
      const vmm = await import("node:vm"), w = {};
      vmm.runInNewContext(await readFile(join(root, "ride-files.js"), "utf8"), Object.assign(w, { window: w, document: {}, Blob, TextDecoder, Uint8Array, Response, DecompressionStream: globalThis.DecompressionStream }));
      const g = `<?xml version="1.0"?><gpx><trk><name>Day</name><trkseg><trkpt lat="50" lon="-122"/><trkpt lat="50.01" lon="-122"/></trkseg><trkseg><trkpt lat="50.0105" lon="-122"/><trkpt lat="50.02" lon="-122"/></trkseg><trkseg><trkpt lat="51" lon="-122"/><trkpt lat="51.01" lon="-122"/></trkseg></trk></gpx>`;
      const got = await w.tfRideFiles.lineFile(new Blob([g]), { pieces: true }).catch((e) => ({ lines: [], e }));
      const names = got.lines.map((l) => `${l.name}${l.part ? "#" + l.part : ""}:${l.pts.length}`).join(",");
      if (names !== "Day#1:4,Day#2:2") problems.push(`ride-files.js: a GPX track's far pieces must be separate lines and close ones joined (got ${names || got.e}) (R12)`);
    }
  }
  // native-gps.js: release() stops the app's GPS only when it still runs and no ride is recording on the page.
  const vm = await import("node:vm");
  const src = await readFile(join(root, "native-gps.js"), "utf8");
  const run = async (watchFirst) => {
    const calls = [];
    const C = { isNativePlatform: () => true, PluginHeaders: [{ name: "TrailGps" }], addListener: () => ({ remove() {} }),
      nativePromise: async (p, m) => { calls.push(m); return m === "fixes" ? { fixes: [], running: true } : { running: true }; } };
    const w = { Capacitor: C, navigator: {} };
    vm.runInNewContext(src, Object.assign(w, { window: w }));
    if (watchFirst) w.tfGps.watch(() => {}, () => {});
    await w.tfGps.release();
    await new Promise((r) => setTimeout(r, 0));
    return calls;
  };
  if (!(await run(false)).includes("stop")) problems.push("native-gps.js: release() must stop the app's GPS left recording after the ride is saved or dropped");
  if ((await run(true)).includes("stop")) problems.push("native-gps.js: release() must never stop the GPS while a ride records");
  // leftover(): the fixes the app kept after the page's last point join the ride (good ones, 5 m steps), so "Save it"
  // in the carry-on box keeps the part recorded while the app was closed.
  {
    const stats = await readFile(join(root, "ride-stats.js"), "utf8");
    const fixes = [{ lat: 49.001, lon: -123, acc: 5, time: 61000 }, { lat: 49.00101, lon: -123, acc: 5, time: 62000 },
      { lat: 49.01, lon: -123, acc: 200, time: 63000 }, { lat: 49.002, lon: -123, acc: 8, time: 90000, alt: 1500 }];
    const C = { isNativePlatform: () => true, PluginHeaders: [{ name: "TrailGps" }], addListener: () => ({ remove() {} }),
      nativePromise: async (p, m, o) => (m === "fixes" ? { fixes: fixes.filter((f) => f.time > o.after), running: true } : {}) };
    const w = { Capacitor: C, navigator: {} };
    vm.runInNewContext(stats + "\n" + src, Object.assign(w, { window: w }));
    const pts = [[49, -123, null, 1000, 5]];
    const n = w.tfGps.leftover ? await w.tfGps.leftover(pts) : 0;
    if (n !== 2 || pts.length !== 3 || pts[2][2] !== 1500) problems.push(`native-gps.js: leftover() must add the app's kept fixes to the ride (added ${n}, expected 2)`);
  }
  // Never lose a recorded ride (ADV moto upgrade, alex 2026-12-07): the app saves its fixes to storage and notes the
  // battery once a minute, says when it is still recording a ride by itself (the page then carries on without asking),
  // and the page turns the battery log into % per hour, charger time left out.
  {
    const stats = await readFile(join(root, "ride-stats.js"), "utf8");
    const log = [];
    for (let m = 0; m <= 60; m++) log.push([m * 60000, 90 - Math.floor(m / 10), 0]);           // 6% in an hour
    for (let m = 61; m <= 90; m++) log.push([m * 60000, 84 + (m - 60), 1]);                    // then 30 min charging
    const run = async (answer) => {
      const C = { isNativePlatform: () => true, PluginHeaders: [{ name: "TrailGps" }], addListener: () => ({ remove() {} }),
        nativePromise: async (p, m) => { if (m === "battery") { if (!answer.battery) throw new Error("not implemented"); return { log: answer.battery }; } return m === "fixes" ? { fixes: [], ...answer.fixes } : {}; } };
      const w = { Capacitor: C, navigator: {} };
      vm.runInNewContext(stats + "\n" + src, Object.assign(w, { window: w }));
      return w;
    };
    const w = await run({ fixes: { running: true, recording: true }, battery: log });
    const b = w.tfRideStats.batteryUse && w.tfGps.battery ? w.tfRideStats.batteryUse(await w.tfGps.battery(), 0, 90 * 60000) : null;
    if (!b || Math.abs(b.ph - 6) > 0.5 || Math.abs(b.h - 1) > 0.05) problems.push(`ride-stats.js: batteryUse must give 6% an hour over 1 h with charger time left out (gave ${JSON.stringify(b)})`);
    if (w.tfRideStats.batteryUse && w.tfRideStats.batteryUse(log.slice(0, 20), 0, 90 * 60000)) problems.push("ride-stats.js: batteryUse must give nothing for under 30 min");
    if (!(w.tfGps.recording && await w.tfGps.recording())) problems.push("native-gps.js: recording() must say when the app's GPS still records a ride by itself");
    const old = await run({ fixes: { running: true } });   // an older app build (live location only says running)
    if (old.tfGps.recording && await old.tfGps.recording()) problems.push("native-gps.js: recording() must be false when the app doesn't say a ride records");
    if (!old.tfGps.battery || (await old.tfGps.battery()).length) problems.push("native-gps.js: battery() must give an empty log on app builds without it");
    const nav = await readFile(join(root, "navigate.js"), "utf8");
    if (!/tfGps\.recording\(\)[\s\S]{0,600}start\(\{\s*carried:\s*true\s*\}\)/.test(nav))   // spaces optional: the tests run on the trimmed copy problems.push("navigate.js: a ride the app still records by itself must carry on without the carry-on box");
    if (!/addBattery\(ride\)/.test(nav)) problems.push("navigate.js: a saved ride must keep its battery use");
    const sw = await readFile(join(root, "ios-app/plugins/TrailGps/ios/Sources/TrailGps/TrailGpsPlugin.swift"), "utf8");
    const rr = await readFile(join(root, "ios-app/plugins/TrailGps/ios/Sources/TrailGps/RideRescue.swift"), "utf8");
    const ja = await readFile(join(root, "android-app/plugins/TrailGps/android/src/main/java/com/allduf/trailgps/TrailGpsPlugin.java"), "utf8");
    const je = await readFile(join(root, "android-app/plugins/TrailGps/android/src/main/java/com/allduf/trailgps/GpsEngine.java"), "utf8");
    if (!/name: "battery"/.test(sw) || !/"recording":/.test(sw) || !/synchronize\(\)/.test(rr) || !/RideRescue\.minute\(file\)/.test(sw))
      problems.push("iPhone TrailGps: battery(), \"recording\" in fixes() and the once-a-minute save (RideRescue.minute) must stay");
    if (!/public void battery\(/.test(ja) || !/"recording"/.test(ja) || !/getFD\(\)\.sync\(\)/.test(je) || !/minute\(\);/.test(je))
      problems.push("Android TrailGps: battery(), \"recording\" in fixes() and the once-a-minute save (GpsEngine.minute) must stay");
    // The page reads the battery log when the ride is saved, which is after Stop: stopping must not delete it (code review 2026-12-07).
    if (/func ended\(\) \{[^}]*batteryURL/.test(rr) || /void stopRecording\(\) \{[^}]*batteryFile\(\)\.delete/.test(je)) problems.push("TrailGps: stopping a ride must keep its battery log for the save that follows");
  }
  for (const [f, re] of [["navigate.js", /navResumeDrop[\s\S]{0,200}freeGps\(\)/], ["ride.html", /freeGps\(\);/]])
    if (!re.test(await readFile(join(root, f), "utf8"))) problems.push(`${f}: a ride saved or dropped from the carry-on box must release the app's GPS`);
  results.push({ sport: "app", step: "A ride keeps recording if the app closes (no-signal map crash)", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: a ride keeps recording if the app closes (no-signal map crash)${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Usage never holds anything personal (2026-11-27: tapping the Account button stored the signed-in person's email,
// its tooltip). usage.js runs with a stand-in page; taps on the Account button, a cabin trip's names, a menu of names
// and a plain button, and an email, phone number and map point passed to tfUse, must reach the queue without them.
async function usagePrivateCheck() {
  const vm = await import("node:vm");
  const src = await readFile(join(root, "usage.js"), "utf8");
  const store = new Map([["tf:useOn", "1"]]), clicks = [], noop = () => {};   // a phone that said Share
  const st = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  // A tiny element: tag, attributes, text, children, parent (enough for closest, dataset, title and the text of a tap).
  const el = (tag, { id = "", cls = "", title = "", aria = "", text = "", kids = [] } = {}) => {
    const e = { tagName: tag.toUpperCase(), nodeType: 1, id, title, dataset: {}, parentElement: null,
      classList: { contains: (c) => cls.split(" ").includes(c) },
      getAttribute: (a) => (a === "aria-label" ? aria || null : null),
      childNodes: [...(text ? [{ nodeType: 3, nodeValue: text }] : []), ...kids] };
    kids.forEach((k) => { k.parentElement = e; });
    const all = (x) => [x, ...x.childNodes.filter((n) => n.nodeType === 1).flatMap(all)];
    e.innerText = e.textContent = all(e).map((x) => x.childNodes.filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join("")).join(" ");
    e.querySelector = (q) => all(e).slice(1).find((x) => q.split(",").some((t) => x.tagName === t.trim().toUpperCase())) || null;
    const match = (x, q) => q.split(",").map((t) => t.trim()).some((t) => (t.startsWith("#") ? x.id === t.slice(1)
      : t.startsWith(".") ? x.classList.contains(t.slice(1)) : t === "[id]" ? !!x.id : /^\[id\^=(\w+)\]$/.test(t) ? x.id.startsWith(t.match(/=(\w+)/)[1])
      : t.startsWith("[") ? false : x.tagName === t.toUpperCase()));
    e.closest = (q) => { for (let x = e; x; x = x.parentElement) if (match(x, q)) return x; return null; };
    return e;
  };
  const EMAIL = "someone.42@example.com";
  const acctBtn = el("button", { cls: "linkish acct-btn", title: EMAIL, text: "Account", kids: [el("span", { text: "S" })] });
  const nameBtn = el("button", { text: "Sam Person" });
  const iam = el("label", { text: "You are", kids: [el("select", { aria: "Who you are in this group", kids: [el("option", { text: "Sam Person" })] })] });
  const plain = el("button", { text: "Close" });
  el("div", { id: "panel", kids: [acctBtn, plain] });
  el("div", { id: "tpGroup", kids: [nameBtn] });
  el("div", { id: "skPlan", kids: [iam] });
  const w = { localStorage: st, sessionStorage: { getItem: () => null, setItem: noop, removeItem: noop },
    navigator: { webdriver: false, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)", onLine: false, maxTouchPoints: 5 },
    location: { protocol: "https:", hostname: "trailfinderapp.ca", pathname: "/", href: "https://trailfinderapp.ca/", search: "" },
    document: { currentScript: null, visibilityState: "visible", readyState: "loading", addEventListener: (t, f) => { if (t === "click") clicks.push(f); },
      getElementById: () => null, querySelector: () => null, body: { classList: { contains: () => false } } },
    addEventListener: noop, setInterval: noop, setTimeout: noop, clearTimeout: noop, screen: { width: 440, height: 956 },
    crypto: { randomUUID: () => "00000000-0000-0000-0000-000000000000" }, performance: { now: () => 0, getEntriesByType: () => [] },
    fetch: () => Promise.resolve({ ok: true }), tfAccount: { enabled: true, url: "https://x", key: "k" },
    Capacitor: { isNativePlatform: () => true, getPlatform: () => "ios", Plugins: {} } };
  w.window = w;
  vm.runInNewContext(src, w);
  for (const b of [acctBtn, nameBtn, iam, plain]) clicks.forEach((f) => f({ target: { closest: (q) => b.closest(q) } }));
  w.tfUse("pick", `Find: ${EMAIL}`);
  w.tfUse("pick", "Find: call 604 555 1234");
  w.tfUse("pick", "Find: 50.11634, -122.95392");
  const q = JSON.parse(store.get("tf:useQueue") || "[]"), sent = q.map((e) => e.w || "").join(" | ");
  const problems = [];
  for (const [what, re] of [["an email", /@example|someone/], ["a person's name", /Sam|Person/], ["a phone number", /604|555|1234/], ["a map point", /50\.11|122\.95/]])
    if (re.test(sent)) problems.push(`usage holds ${what}: ${sent.slice(0, 200)}`);
  for (const want of ["Account (in #panel)", "Close (in #panel)", "item (in #tpGroup)"]) if (!q.some((e) => e.w === want)) problems.push(`tap "${want}" missing: ${sent.slice(0, 200)}`);
  results.push({ sport: "app", step: "Usage holds nothing personal", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: usage holds nothing personal${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// The usage page (alex 2026-12-14, on a computer: "App or website", "Coming back", "Came back later" and "Costs and
// limits" showed only empty boxes, and the counts at the top were gone). A second `pct` declared further down paint()
// threw "Cannot access 'pct' before initialization" before anything was filled. The page opens with a stand-in admin
// account and a week of made-up usage (a ride's battery reading, the row kind that came with that `pct`, included), at
// phone and computer size: no script error, and every Overview section shows its numbers.
async function usagePageCheck() {
  const now = Date.now(), at = (h) => new Date(now - h * 36e5).toISOString(), day = (h) => at(h).slice(0, 10);
  const devs = [["dev-aaaa-1", "Tester one", "iOS 18.5 · iPhone16,2", "430x932"], ["dev-bbbb-2", "", "Android 14 · Pixel 8", "412x915"], ["dev-cccc-3", "", "Web · Chrome on Windows", "1440x900"]];
  const report = [];
  devs.forEach(([device, label, os, screen], i) => {
    for (const h of [150 - i * 10, 30 + i]) {
      const session = `${device}-${h}`, row = (dh, kind, what, ms = 0) => report.push({ device, label, os, screen, session, at: at(h - dh), page: "index", kind, what, ms });
      row(0, "open", "mtb"); row(0.01, "speed", "map", 900); row(0.02, "tap", "#layersBtn"); row(0.03, "search", "Trail name:half nelson", i);
      row(0.04, "pick", "Trail name"); row(0.05, "speed", "ride battery", 85); row(0.06, "error", "Something went wrong"); row(0.1, "end", "", 300e3);
    }
  });
  report.sort((a, b) => (a.at < b.at ? -1 : 1));
  const F = {
    report, roster: [],
    devices: devs.map(([device, label, os, screen], i) => ({ device, label, os, screen, first_seen: at(150 - i * 10), last_seen: at(30) })),
    kinds: [{ device: "dev-aaaa-1", kind: "app", days_used: 2, last_day: day(30) }, { device: "dev-bbbb-2", kind: "phone", days_used: 2, last_day: day(31) }, { device: "dev-cccc-3", kind: "computer", days_used: 2, last_day: day(32) }],
    limits: { db_bytes: 30e6, events: 5000, events_bytes: 2e6, photo: [{ day: day(0), kind: "ask", n: 3 }, { day: day(0), kind: "vision", n: 30 }, { day: day(30), kind: "ai", n: 10 }] },   // Google searches at their limit: a "Needs you" line
  };
  const problems = [];
  for (const opts of [PHONE, DESK]) {
    const p = await phone(opts), { page } = p, size = opts === DESK ? "computer" : "phone";
    try {
      await page.route("**/account.js*", (r) => r.fulfill({ contentType: "text/javascript", body: `window.tfAccount = (() => { const F = ${JSON.stringify(F)};
        const res = (data) => Promise.resolve({ data, error: null });
        const rpc = (name) => {
          if (name === "tf_use_report") { const p = res(F.report); p.range = (a, b) => res(F.report.slice(a, b + 1)); return p; }
          return res({ tf_use_devices_all: F.devices, tf_use_roster_get: F.roster, tf_visits_by_kind: F.kinds, tf_use_limits: F.limits }[name] || []);
        };
        const user = { id: "admin" };
        return { enabled: true, url: "https://x", key: "k", user, load: async () => user, open() {}, client: { rpc, storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "" } }) }) } } };
      })();` }));
      await page.addInitScript(() => { try { localStorage.setItem("tf:usageWho", "all"); localStorage.setItem("tf:usageTab", "overview"); } catch {} });
      await page.goto(SITE + "usage.html#overview", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => !document.getElementById("out").hidden && document.getElementById("stats").children.length, null, { timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(500);
      const got = await page.evaluate(() => Object.fromEntries(["stats", "kinds", "weeks", "returns", "limits", "todo"].map((id) => [id, (document.getElementById(id).innerText || "").replace(/\s+/g, " ").trim()])
        .concat([["overview", document.querySelector('[data-panel="overview"]').innerText]])));
      // What the made-up week must give: 3 phones, each way of opening used by 1 person on 2 days, 3 new in a week, 3 of 300 Asks.
      for (const [id, name, want] of [["stats", "the counts at the top", /\b3 testers\b/i], ["kinds", "App or website", /iPhone app 1 2 .*Website, phone 1 2 .*Website, computer 1 2/],
        ["weeks", "Coming back", /\d+ \d+ \d+/], ["returns", "Came back later", /Week of .+ 3 /], ["limits", "Costs and limits", /3 of 300/]])
        if (!want.test(got[id])) problems.push(`${size}: ${name} doesn't show the week's numbers: ${got[id].slice(0, 120) || "empty"}`);
      if (!/daily limit/.test(got.todo)) problems.push(`${size}: Needs you doesn't show the Google searches at their limit: ${got.todo.slice(0, 120)}`);
      const emo = got.overview.match(/\p{Extended_Pictographic}/gu);
      if (emo) problems.push(`${size}: the Overview shows emoji (${[...new Set(emo)].join(" ")}): use words or line icons`);
      if (p.errors.length) problems.push(`${size}: ${p.errors.slice(0, 2).join(" · ")}`);
    } finally { await p.ctx.close().catch(() => {}); }
  }
  results.push({ sport: "app", step: "Usage page: every Overview section shows its numbers", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: usage page shows every Overview section${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Fixed marks on the usage page's Problems (alex 2026-12-14: "add a mark fixed when the problem got fix ... right
// beside the problem"). data/problem-fixes.json must read (each match a working pattern, a pull request, a time it went
// out or "waiting"), and with a stand-in list each problem gets its mark: fixed before the fix went out, back after it,
// a fix on the way (a crash takes its crash details' mark), a crash details line on an older app build than the fixed
// one, and nothing on a problem with no fix.
async function usageFixesCheck() {
  const problems = [];
  const real = JSON.parse(await readFile(join(root, "data/problem-fixes.json"), "utf8"));
  for (const [i, f] of (real.fixes || []).entries()) {
    const bad = [];
    try { new RegExp(f.match); } catch { bad.push("its match isn't a working pattern"); }
    if (!["crash", "error"].includes(f.kind)) bad.push(`kind "${f.kind}"`);
    if (!Number.isInteger(f.pr)) bad.push("no pull request");
    if (!f.waiting && !(Date.parse(f.live) > 0) && !f.ios && !f.android) bad.push("no time it went out, no build and not waiting");
    if (bad.length) problems.push(`data/problem-fixes.json fix ${i + 1}: ${bad.join(", ")}`);
  }
  if (!(real.fixes || []).length) problems.push("data/problem-fixes.json has no fixes");
  const at = (h) => new Date(Date.now() - h * 36e5).toISOString();
  const row = (h, kind, what, ms = 11000) => ({ device: "dev-aaaa-1", label: "Tester one", os: "iOS 18.5 · iPhone16,2", screen: "430x932", session: `s-${Math.round(h)}`, at: at(h), page: "index", kind, what, ms });
  const report = [row(300, "open", "ski"), row(300, "error", "Old error fixed"), row(300, "error", "Old error back"), row(10, "error", "Old error back"),
    row(300, "error", "Crash details: build 39 · 0x8BADF00D · Lib+0x2"), row(5, "open", "ski"), row(5, "crash", "app · ski · native 3D · Map tab · whole app"),
    row(5, "error", "Crash details: build 40 · 0x8BADF00D · Lib+0x1"), row(4, "error", "Nobody fixed this one")].sort((a, b) => (a.at < b.at ? -1 : 1));
  const FIX = { fixes: [{ kind: "error", match: "Old error fixed", pr: 11, live: at(200) }, { kind: "error", match: "Old error back", pr: 12, live: at(200) },
    { kind: "error", match: "Lib\\+0x1", pr: 13, waiting: true }, { kind: "error", match: "Lib\\+0x2", pr: 14, ios: 40, live: at(1) }] };
  for (const opts of [PHONE, DESK]) {
    const p = await phone(opts), { page } = p, size = opts === DESK ? "computer" : "phone";
    try {
      await page.route("**/data/problem-fixes.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(FIX) }));
      await page.route("**/account.js*", (r) => r.fulfill({ contentType: "text/javascript", body: `window.tfAccount = (() => { const R = ${JSON.stringify(report)};
        const res = (data) => Promise.resolve({ data, error: null });
        const rpc = (name) => { if (name === "tf_use_report") { const p = res(R); p.range = (a, b) => res(R.slice(a, b + 1)); return p; } return res(name === "tf_use_limits" ? null : []); };
        const user = { id: "admin" };
        return { enabled: true, url: "https://x", key: "k", user, load: async () => user, open() {}, client: { rpc, storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "" } }) }) } } };
      })();` }));
      await page.addInitScript(() => { try { localStorage.setItem("tf:usageWho", "all"); localStorage.setItem("tf:usageTab", "problems"); } catch {} });
      await page.goto(SITE + "usage.html#problems", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => document.querySelectorAll("#errors tr").length > 1, null, { timeout: 15_000 }).catch(() => {});
      const got = await page.evaluate(() => [...document.querySelectorAll("#crashes tr, #errors tr")].slice(0).map((tr) => [tr.cells[0].innerText.split("\n")[0], [...tr.querySelectorAll("[data-fix]")].map((t) => t.dataset.fix).join(","), !!tr.querySelector(".fix svg")]));
      const mark = (text) => (got.find(([t]) => t.includes(text)) || [, "(row missing)"])[1];
      for (const [text, want] of [["Old error fixed", "fixed"], ["Old error back", "again"], ["Lib+0x2", "fixed"], ["Lib+0x1", "wait"], ["Skiing · Map tab · whole app", "wait"], ["Nobody fixed this one", ""]])
        if (mark(text) !== want) problems.push(`${size}: "${text}" shows "${mark(text)}", not "${want || "no mark"}"`);
      if (!got.some(([t, m, icon]) => t.includes("Old error fixed") && icon)) problems.push(`${size}: the Fixed mark has no line icon`);
      if (p.errors.length) problems.push(`${size}: ${p.errors.slice(0, 2).join(" · ")}`);
    } finally { await p.ctx.close().catch(() => {}); }
  }
  results.push({ sport: "app", step: "Usage page: fixed problems marked beside each problem", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: usage page marks fixed problems${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// In the page before its own scripts: Satellite picked before (in Skiing, the other sports and the Satellite button's
// "back to"), Summer or Live for Skiing's 3D photos, and (platform) the app's stand-in.
// window.__tm: what the page asked of TrailMap (opens), fail = open() refuses, fire(name, e) = an event from the app.
function appStandIn({ platform, keys, admin, photos, build, slowInfo }) {
  try {
    localStorage.setItem("tf:sport", JSON.stringify("ski"));
    for (const k of ["basemapSki", "basemap4", "basemapPrev"]) localStorage.setItem("tf:" + k, JSON.stringify("sat"));
    localStorage.setItem("tf:3dPhotosBy", JSON.stringify({ ski: photos }));
    localStorage.setItem("tf:appUpdateSeen", "99999:" + Date.now());   // no "new build" card over the map
    if (admin) localStorage.setItem("tf-admin", "1");
  } catch {}
  if (!platform) return;
  // screen: a native map is open (as TrailMapPlugin's own screen, it outlives a page reload: "tmLeft" in sessionStorage
  // has one left open by the page before).
  const tm = (window.__tm = { opens: [], fail: false, on: {}, closes: 0, screen: sessionStorage.getItem("tmLeft") === "1" });
  sessionStorage.removeItem("tmLeft");
  tm.fire = (name, e) => { if (name === "closed") tm.screen = false; (tm.on[name] || []).forEach((fn) => fn(e)); };
  // As the app keeps the trails it's sent (NativeTrailDiff.swift / .java): the whole text, or changes on top of what it has.
  // tm.trails: what it shows now; tm.sent: the trail text it was sent, in all.
  const kept = { lines: new Map(), dots: new Map() };
  const sentSize = (o) => ["lines", "dots", "addLines", "addDots", "gone"].reduce((n, k) => n + String(o[k] || "").length, 0);
  const keep = (o) => {
    if (!o.diff) return { lines: o.lines, dots: o.dots };
    if (o.reset) { kept.lines.clear(); kept.dots.clear(); }
    for (const k of String(o.gone || "").split(",")) if (k) { kept.lines.delete(+k); kept.dots.delete(+k); }
    for (const [m, t] of [[kept.lines, o.addLines], [kept.dots, o.addDots]]) for (const row of String(t || "").split("\n")) { const i = row.indexOf("\t"); if (i > 0) m.set(+row.slice(0, i), row.slice(i + 1)); }
    const fc = (m) => '{"type":"FeatureCollection","features":[' + [...m.keys()].sort((a, b) => a - b).map((k) => m.get(k)).join(",") + "]}";
    return { lines: fc(kept.lines), dots: fc(kept.dots) };
  };
  const ok = (v) => Promise.resolve(v);
  const TrailMap = {
    features: () => ok({ keys }),
    // A build that reports "under" opens under the page when asked (and says so), as TrailMapPlugin does.
    // A screen already open only takes the new data and answers with nothing, as TrailMapPlugin does.
    open: (o) => {
      const t = keep(o);
      tm.opens.push({ ...o, ...t }); tm.trails = t; tm.sent = (tm.sent || 0) + sentSize(o);
      if (tm.fail) return Promise.reject(new Error("No screen to show the map on"));
      if (tm.screen) return ok(undefined);
      tm.screen = true;
      // tm.answer: what the app answers instead (a build from 2026-11-28 whose map hadn't drawn the spot: drawn false).
      if (tm.answer && o.under && keys.includes("under")) return ok(tm.answer);
      return ok(o.under && keys.includes("under") ? { under: true } : undefined);
    },
    update: (o) => { tm.trails = keep(o); tm.sent = (tm.sent || 0) + sentSize(o); tm.updates = (tm.updates || 0) + 1; return ok(); },
    offline: () => ok({ areas: {} }),
    layer: (o) => { (tm.layers = tm.layers || []).push(o); return ok(); },
    // As the app: the screen goes, and says so.
    close: () => { if (!tm.screen) return ok(); tm.closes++; setTimeout(() => { const c = window.tfLeaflet.getCenter(); tm.fire("closed", { lat: c.lat, lon: c.lng, zoom: 12, bearing: 0, details: false, layers: false, open: -1 }); }, 0); return ok(); },
    addListener: (name, fn) => { (tm.on[name] = tm.on[name] || []).push(fn); return ok({ remove() {} }); },
  };
  // The app's other plugins: every call answers with nothing. App keeps the page's Back button listener (Android's
  // Back, native.js): window.__app.back(), and counts the times the page put the app away (minimizeApp).
  const other = () => new Proxy({}, { get: (_, k) => (k === "then" ? undefined : () => ok(k === "addListener" ? { remove() {} } : {})) });
  const app = (window.__app = { fns: [], minimized: 0, back: () => app.fns.forEach((f) => f({ canGoBack: history.length > 1 })) });
  const App = new Proxy({}, { get: (_, k) => (k === "then" ? undefined
    : k === "addListener" ? (name, fn) => { if (name === "backButton" && typeof fn === "function") app.fns.push(fn); return ok({ remove() {} }); }
    : k === "minimizeApp" ? () => { app.minimized++; return ok(); }
    : k === "getInfo" ? () => (slowInfo === Infinity ? new Promise(() => {}) : slowInfo > 0 ? new Promise((r) => setTimeout(() => r(build ? { build: String(build), version: "1.0" } : {}), slowInfo)) : ok(build ? { build: String(build), version: "1.0" } : {})) : () => ok({})) });
  // The launch screen: when the page hid it (window.__splash, ms from the page's start).
  const Splash = { hide: () => { if (window.__splash == null) window.__splash = performance.now(); return ok(); } };
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => platform, isPluginAvailable: (n) => n === "TrailMap",
    registerPlugin: (n) => (n === "TrailMap" ? TrailMap : n === "App" ? App : n === "SplashScreen" ? Splash : other()), Plugins: { TrailMap } };
}
// desk: the website (kind "web") at computer size, in the computer's run.
async function appBuild(kind, desk = false) {
  const label = desk ? "Website on a computer" : { ios: "iPhone app", iosu: "iPhone app, page over native 3D", android: "Android app", web: "Website" }[kind];
  const group = desk ? "site" : "app", line = desk ? "Website" : "App builds";
  const p = await phone(desk ? DESK : PHONE), { page } = p;
  // Anything that breaks outside a check (the page not loading) is one failed line, and the next build still runs.
  try {
    const keys = kind === "ios" ? FIRST_FULL.keys : kind === "iosu" ? [...(await iosKeys())] : kind === "android" ? await androidKeys() : null;
    await p.ctx.addInitScript(appStandIn, { platform: kind === "web" ? null : kind === "iosu" ? "ios" : kind, keys, admin: kind === "android" || kind === "iosu", photos: kind === "web" ? "live" : "sharp" });
    // Adventure moto's stops (the nightly ca/moto/*.json are on the live site only, and OpenStreetMap is cut off here):
    // a few around the Moto check's view, so "Adventure moto's stops ... go to native 3D" really has stops to send.
    if (kind === "iosu") await page.route(/\/ca\/moto\/(\w+)\.json/, (r) => {
      const k = /\/ca\/moto\/(\w+)\.json/.exec(r.request().url())[1];
      const list = { fuel: [[50.02, -123.12, "Test Gas"], [49.95, -123.0, ""]], camp: [[50.06, -123.2, "Test Campsite"], [49.9, -123.25, ""]], hot: [[50.1, -122.98, "Test Hot Spring"]] }[k] || [];
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ list }) });
    });
    let n = 0;
    const check = async (name, fn) => {
      const before = p.errors.length;
      let note = "";
      try { const r = await fn(); if (typeof r === "string") note = r; } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
      note = [note, ...p.errors.slice(before)].filter(Boolean).join(" · ");
      const shot = `${group}-${kind}-${String(++n).padStart(2, "0")}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}.png`;
      await page.screenshot({ path: join(OUT, shot) }).catch(() => {});
      results.push({ sport: group, step: `${label}: ${name}`, ok: !note, note, shot });
      console.log(`${note ? "✗" : "✓"} ${line}: ${label}: ${name}${note ? "\n    " + note : ""}`);
    };
    const ev = (fn, arg) => page.evaluate(fn, arg);
    const until = (fn, arg, ms = 8000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 100 });
    const base = () => ev(() => (document.getElementById("basemap") || {}).value);
    // The web 3D map on screen; on the iPhone, also ever built (Android's testers check builds it first).
    const web3d = () => ev((ever) => !!((ever && window.tf3dGl && window.tf3dGl()) || document.querySelector(".is3d")), kind === "ios");
    const opens = () => ev(() => window.__tm.opens.length);
    const noWeb3d = async (what) => { await wait(2500); if (await web3d()) throw new Error(`${what} built the web 3D map`); };
    const back = () => ev(() => { const c = window.tfLeaflet.getCenter(); window.__tm.fire("closed", { lat: c.lat, lon: c.lng, zoom: 12, bearing: 0, details: false, layers: false, open: -1 }); });
    // act() must open native 3D, in 3D, on Winter, and not the web 3D map; Back after it either way, so one failure
    // doesn't fail the next checks too.
    // tipOk: the one map (native seen from above, alex's devices) may already be open again after the last Back (it comes
    // back on its own a moment later, PR 1325 run 2026-12-14): then the tap tips that open map into 3D (a "tilt" to
    // the screen already open) instead of opening a new one, which is native 3D all the same.
    const nativeOpen = async (what, act, stay = false, tipOk = false) => {
      if (tipOk) await wait(1500);   // let the one map come back first, so both runs check the same thing
      const before = await opens(), was = tipOk && await ev(() => window.__tm.screen), tilts = await ev(() => (window.__tm.layers || []).length);
      try {
        await act();
        if (was) {
          await until((t) => (window.__tm.layers || []).slice(t).some((l) => l.key === "under" && /"tilt":true/.test(l.data || "")), tilts, 5000).catch(() => {});
          if (await opens() === before && await ev((t) => (window.__tm.layers || []).slice(t).some((l) => l.key === "under" && /"tilt":true/.test(l.data || "")), tilts)) {
            if (await base() !== "winter") throw new Error(`${what} tipped native 3D on "${await base()}", not Winter`);
            await noWeb3d(what);
            return;
          }
        }
        await until((c) => window.__tm.opens.length > c, before, 5000).catch(() => {});
        const o = await ev((c) => window.__tm.opens[c] || null, before);
        if (!o) throw new Error(`${what} didn't open native 3D${was ? " (nor tipped the one map open into 3D)" : ""}`);
        if (!o.threeD || o.base !== "winter" || !o.winter) throw new Error(`${what} opened native 3D on "${o.base}"${o.threeD ? "" : " (flat)"}, not Winter`);
        await noWeb3d(what);
      } finally { if (!stay) await back(); }
    };
    const tap3d = () => page.locator("#btn3d").first().click({ timeout: 8000 });
    const sport = (s) => ev((s) => { const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, s);
    const flatWinter = async (when) => {
      await until(() => document.body.classList.contains("sport-ski") && (document.getElementById("basemap") || {}).value === "winter", null, 10_000).catch(() => {});
      const b = await base();
      if (b !== "winter") throw new Error(`the flat map ${when} is "${b}", not Winter`);
    };
    // The web 3D map's photos: the style button that's on.
    const photos3d = async () => {
      await until(() => [...document.querySelectorAll(".maplibregl-ctrl-group button[data-on]")].length > 0, null, 30_000).catch(() => {});
      return ev(() => [...document.querySelectorAll(".maplibregl-ctrl-group button[data-on]")].map((b) => b.textContent).join(", ") || "none");
    };
    // Low Power Mode (alex 2026-11-27, "How can we make sure that things like yesterday never happen again?"): on
    // 2026-11-26 alex's iPhone showed the page's buttons over a black native 3D map in every sport. When the native map
    // has drawn nothing 8 s after opening, the app says "notDrawn" (builds 204 / 141 on) and the page must go back to its
    // own flat map (shown, not hidden under the page), with a note naming Low Power Mode / Battery Saver, never the web
    // 3D map on the iPhone, not open native 3D again by itself, and a tap on 3D must try again. In every sport given.
    // The simulators' own run of this (a real map, power saving on) is .github/workflows/low-power.yml.
    const notDrawn = async (sports, admin = false) => {
      const out = [];
      const NOTE = kind === "android" ? /Battery Saver/ : /Low Power Mode/;
      for (const s of sports) {
        try {
          if (await ev(() => window.__tm.screen)) { await back(); await wait(600); }
          await sport(s);
          await until((s) => document.body.classList.contains("sport-" + s), s, 10_000).catch(() => {});
          await wait(1500);
          if (admin) await ev(() => localStorage.setItem("tf-admin", "1"));
          if (!(await ev(() => window.__tm.screen))) {
            const n0 = await opens();
            await tap3d();
            await until((c) => window.__tm.opens.length > c, n0, 5000).catch(() => {});
          }
          if (!(await ev(() => window.__tm.screen))) { out.push(`${s}: 3D didn't open native 3D`); continue; }
          const c0 = await ev(() => window.__tm.closes);
          await ev(() => { const t = document.getElementById("tfToast"); if (t) t.textContent = ""; window.__tm.fire("notDrawn", { lowPower: true }); });
          await until((c) => window.__tm.closes > c && !window.__tm.screen && !document.documentElement.classList.contains("tf-under"), c0, 5000).catch(() => {});
          const st = await ev(() => {
            const m = document.getElementById("map"), tile = window.tfLeaflet && window.tfLeaflet.getPane("tilePane");
            return { screen: window.__tm.screen, under: document.documentElement.classList.contains("tf-under"),
              mapShown: !!m && m.getClientRects().length > 0 && getComputedStyle(m).visibility !== "hidden" && !!tile && getComputedStyle(tile).visibility !== "hidden",
              note: ((document.getElementById("tfToast") || {}).textContent || "").trim() };
          });
          if (st.screen || st.under) { out.push(`${s}: the native map that drew nothing stayed up`); continue; }
          if (!st.mapShown) out.push(`${s}: the page's own flat map isn't shown`);
          if (!NOTE.test(st.note)) out.push(`${s}: no note naming ${kind === "android" ? "Battery Saver" : "Low Power Mode"} (note: "${st.note || "none"}")`);
          if (await web3d()) out.push(`${s}: the web 3D map opened`);
          const n1 = await opens();
          await wait(2500);
          if (await opens() !== n1) out.push(`${s}: native 3D opened again by itself`);
          await tap3d();
          await until((c) => window.__tm.opens.length > c, n1, 5000).catch(() => {});
          if (await opens() === n1) out.push(`${s}: a tap on 3D didn't try native 3D again`);
          if (await ev(() => window.__tm.screen)) await back();
          await wait(600);
        } catch (e) { out.push(`${s}: ${String(e.message || e).split("\n")[0].slice(0, 160)}`); }
      }
      if (out.length) throw new Error(out.join(" · "));
    };
    const ALL = ["mtb", "ski", "hike", "fish", "hunt", "moto"];

    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await check("Skiing opens on Winter (Satellite picked there before)", () => flatWinter("at start"));
    // The launch screen waited for the page's load, which waits for every map picture: one left hanging kept it up
    // until the app's own 3 s limit (a tester's iPhone 2026-12-04: 15.5 s after a page crash; alex's 4.8 s the same day).
    // Here every picture hangs: the launch screen must still go within 2 s of the page being ready.
    if (kind === "ios") await check("Launch screen goes without waiting for map pictures", async () => {
      // Its own browser profile: this page's sport, style and terms stay as they are.
      const p2 = await phone(PHONE), q = p2.page;
      await p2.ctx.addInitScript(appStandIn, { platform: "ios", keys, admin: false, photos: "sharp" });
      try {
        await q.route((u) => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => (r.request().resourceType() === "image" ? undefined : r.fallback()));
        await q.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await wait(2500);
        const r = await q.evaluate(() => ({ splash: window.__splash, dcl: performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd, loaded: document.readyState === "complete" }));
        if (r.loaded) { console.log("    (every picture answered, nothing hung)"); return; }
        if (r.splash == null) throw new Error("the launch screen is still up 2.5 s after the page was ready (it waits for the map pictures)");
        if (r.splash - r.dcl > 2000) throw new Error(`the launch screen went ${Math.round(r.splash - r.dcl)} ms after the page was ready`);
        if (p2.errors.length) throw new Error(p2.errors.slice(0, 2).join(" · "));
      } finally { await p2.ctx.close().catch(() => {}); }
    });
    if (kind === "ios") {
      await check("native 3D only on this build", async () => {
        await until(() => window.tfNative && window.tfNative.full && window.tfNative.full(), null, 8000).catch(() => {});
        if (!(await ev(() => !!(window.tfNative && window.tfNative.full && window.tfNative.full())))) throw new Error(`the page doesn't treat iPhone build ${FIRST_FULL.build}'s keys as native 3D only`);
        await noWeb3d("Skiing's own 3D at start");
        if (await opens()) throw new Error("native 3D opened by itself at start (Skiing starts on the flat map)");
      });
      // The vector flat map (maplibre-gl-leaflet: ADV topo, Moto's roads, Fishing's depths) rests with the map pictures
      // while native 3D moves (map3d.js tfRestFlat), from its very first layer: each layer follows moves with its own
      // copy, made as it's added (rotate.js), and the first one kept following every move (page test 2026-11-27, Moto
      // behind native 3D: 9 MB per 12 moves). Woken, it is where the flat map is. A real layer, added as the app does.
      await check("the vector flat map rests with the map pictures, from its first layer", async () => {
        const r = await ev(async () => {
          const m = window.tfLeaflet, L = window.L, first = !L.MaplibreGL;
          if (!window.tfLoadVectorLib || !window.tfRestFlat) return "the page has no vector map loader or no rest";
          await window.tfLoadVectorLib();
          const c0 = m.getCenter(), z0 = m.getZoom(), pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
          const l = L.maplibreGL({ style: { version: 8, sources: {}, layers: [] }, interactive: false }).addTo(m);
          const gl = () => { const c = l._glMap.getCenter(); return [c.lat, c.lng, l._glMap.getZoom()]; };
          const flat = () => { const c = m.getCenter(); return [c.lat, c.lng, m.getZoom() - 1]; };
          const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5 && Math.abs(a[2] - b[2]) < 0.01;
          const txt = (a) => `${a[0].toFixed(4)}, ${a[1].toFixed(4)} z${a[2].toFixed(1)}`;
          const which = first ? "the first layer made" : "not the first layer made";
          try {
            await pause(150);
            const before = gl();
            window.tfRestFlat(true, true);
            try {
              m.panBy([120, 0], { animate: false }); m.setZoom(z0 + 1, { animate: false }); m.panBy([0, 80], { animate: false });
              await pause(150);
              if (!same(gl(), before)) return `it followed the flat map while resting, ${which} (${txt(before)} -> ${txt(gl())})`;
            } finally { window.tfRestFlat(false); }
            await pause(150);
            return same(gl(), flat()) ? "" : `woken, it isn't where the flat map is (${txt(gl())}, the flat map ${txt(flat())})`;
          } finally { m.removeLayer(l); m.setView(c0, z0, { animate: false }); }
        });
        if (r) throw new Error(r);
      });
      await check("3D button opens native 3D on Winter", () => nativeOpen("the 3D button", tap3d, true));
      // Over the page too, the flat map's lines rest behind native 3D (native-map.js tfRestFlat), and draw while the page
      // shows: the native screen steps aside for a sheet of the page's (here its Layers), or a tool's bar takes some of the
      // screen (native-tools.js, here Plan a tour).
      await check("the flat map's lines rest behind native 3D, and draw while a page sheet or a tool's bar is over it", async () => {
        const big = () => ev(() => [...window.tfLeaflet.getContainer().querySelectorAll("canvas.leaflet-zoom-animated")].filter((c) => !c.closest(".leaflet-tile-container") && c.width > 1).length);
        if (!(await ev(() => window.__tm.screen))) throw new Error("native 3D isn't open");
        await wait(500);
        if (await big()) throw new Error(`${await big()} of the flat map's line canvases stay full size behind native 3D`);
        const lines = await ev(() => [...window.tfLeaflet.getContainer().querySelectorAll("canvas.leaflet-zoom-animated")].filter((c) => !c.closest(".leaflet-tile-container")).length);
        await ev(() => document.getElementById("layersBtn").click());
        try {
          await wait(1000);
          if (lines && !(await big())) throw new Error("with Layers open over native 3D (the native screen steps aside), the flat map around it isn't drawn");
          // A move of the native map just as it comes back (its screen fades in over the page) doesn't rest the lines
          // before it's back: they'd blink out under it. The move comes right as the page tells it the sheet is gone.
          await ev(() => {
            const N = window.tfNative, a = N.aside;
            window.__fade = null;
            N.aside = function (on) {
              a.apply(this, arguments);
              if (on || window.__fade !== null) return;
              const m = window.tfLeaflet, c = m.getCenter();
              window.__tm.fire("moved", { lat: c.lat, lon: c.lng, zoom: m.getZoom() - 1, bearing: 0, pitch: 60 });
              window.__fade = [...m.getContainer().querySelectorAll("canvas.leaflet-zoom-animated")].filter((x) => !x.closest(".leaflet-tile-container") && x.width > 1).length;
            };
            N.aside.orig = a;
          });
        } finally { await ev(() => { const c = document.getElementById("lmClose"); if (c) c.click(); }); }
        await wait(1000);
        const fade = await ev(() => { const N = window.tfNative; if (N.aside.orig) N.aside = N.aside.orig; return window.__fade; });
        if (lines && fade === 0) throw new Error("a native move as Layers closed rested the flat map's lines before the native screen was back");
        if (await big()) throw new Error("Layers closed: the flat map behind native 3D didn't rest again");
        const planning = () => ev(() => window.tfLeaflet.getContainer().classList.contains("sk-planning"));
        await ev(() => document.getElementById("skPlanBtn").click());
        await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 3000 }).catch(() => {});   // the tour agreement (risk.js), once on this new device (Skiing bug hunt 2026-12-10)
        try {
          if (!(await planning())) throw new Error("Plan a tour didn't start");
          await wait(1000);
          if (lines && !(await big())) throw new Error("planning a tour over native 3D (the page shows around the map), the flat map there isn't drawn");
        } finally { if (await planning()) await ev(() => document.getElementById("skPlanBtn").click()); }
        await wait(1000);
        if (await big()) throw new Error("planning done: the flat map behind native 3D didn't rest again");
      });
      // alex 2026-11-30: "When I click on a map layer I want to close the tab and make the selected layer appears. Now it
      // just appears when you click on the X", "make sure it does the same for every sports". A style tapped in Layers over
      // native 3D closes Layers by itself and goes to the native map (Satellite there shows Satellite), then Winter again.
      await check("a map style tapped in Layers over native 3D closes Layers and shows on the native map", async () => {
        if (!(await ev(() => window.__tm.screen))) throw new Error("native 3D isn't open");
        const pickStyle = async (k) => {
          // As the app: native 3D's own Layers button (native-map.js "layers").
          await ev(() => window.__tm.fire("layers", {}));
          if (!(await until(() => !document.getElementById("layersMenu").hidden, null, 3000).then(() => true, () => false)))
            throw new Error("native 3D's Layers button didn't open Layers");
          await wait(600);
          const n = await ev(() => (window.__tm.layers || []).length);
          await ev((k) => document.querySelector(`#lmTiles [data-base=${k}]`).click(), k);
          if (!(await until(() => document.getElementById("layersMenu").hidden, null, 2000).then(() => true, () => false)))
            throw new Error(`${k} tapped in Layers: Layers stayed open`);
          const want = k === "sat" ? /^sat/ : new RegExp("^" + k + "$");
          if (!(await until((a) => (window.__tm.layers || []).slice(a[0]).some((x) => x.key === "base" && new RegExp(a[1]).test(x.data)), [n, want.source], 2000).then(() => true, () => false)))
            throw new Error(`${k} tapped in Layers: the native map didn't get it`);
        };
        let first = null;
        try { await pickStyle("sat"); } catch (e) { first = e; }
        try { await pickStyle("winter"); } catch (e) { if (!first) first = e; }   // Winter again for the next checks
        if (first) throw first;
        await wait(800);
      });
      await check("Back keeps Winter, nothing reopens by itself", async () => {
        const n0 = await opens();
        await back(); await wait(3000);
        if (await opens() !== n0) throw new Error("3D opened again by itself after Back");
        await flatWinter("after Back"); await noWeb3d("Back");
      });
      await check("two-finger tilt opens native 3D", () => nativeOpen("the tilt", () => ev(() => window.tfTilt3d.go())));
      await check("another script's 3D opens native 3D", () => nativeOpen("a script clicking 3D", () => ev(() => document.getElementById("btn3d").click())));
      await check("native 3D can't open: the flat map stays", async () => {
        const n0 = await opens();
        await ev(() => { window.__tm.fail = true; });
        try {
          await tap3d();
          await until((c) => window.__tm.opens.length > c, n0, 5000).catch(() => {});
          await noWeb3d("a native 3D that couldn't open");
        } finally { await ev(() => { window.__tm.fail = false; }); }
        if (await opens() === n0) throw new Error("the 3D button asked for nothing");
        if (!(await ev(() => /3D didn't open/.test((document.getElementById("tfToast") || {}).textContent || "")))) throw new Error("no note that 3D didn't open");
      });
      await check("Skiing again after another sport: Winter", async () => {
        await ev(() => { const s = document.getElementById("basemap"); s.value = "sat"; s.dispatchEvent(new Event("change")); });
        await sport("mtb"); await wait(2500); await sport("ski");
        await flatWinter("back in Skiing");
        await nativeOpen("the 3D button back in Skiing", tap3d);
      });
      await check("native map draws nothing (Low Power Mode), every sport: flat map back with a note", () => notDrawn(ALL));
      await check("native map draws nothing, power saving off: plain note", async () => {
        if (await ev(() => window.__tm.screen)) await back();
        await sport("mtb"); await wait(1500);
        const n0 = await opens();
        await tap3d();
        await until((c) => window.__tm.opens.length > c, n0, 5000).catch(() => {});
        if (!(await ev(() => window.__tm.screen))) throw new Error("3D didn't open native 3D");
        await ev(() => { const t = document.getElementById("tfToast"); if (t) t.textContent = ""; window.__tm.fire("notDrawn", { lowPower: false }); });
        await until(() => !window.__tm.screen, null, 5000).catch(() => {});
        const note = await ev(() => ((document.getElementById("tfToast") || {}).textContent || "").trim());
        if (!/couldn't draw on this phone/.test(note)) throw new Error(`note: "${note || "none"}"`);
        await sport("ski"); await wait(1500);
      });
    } else if (kind === "iosu") {
      // alex 2026-11-22: "i want to keep the same interface for both i never want the map to switch from web to native
      // map", then one map on Winter ("Can we just do that with the winter map for now?"). On the next iPhone build (it
      // reports "under" and "flat"), Skiing's 2D on Winter is native 3D under the page seen from above: the page's own
      // buttons stay on top, 3D tips it up in place and "2D map" tips it down, a native tap opens the page's card, and
      // another style brings back the page's own flat map (3D there is native 3D under the page, as before).
      const lastTilt = () => ev(() => { const l = (window.__tm.layers || []).filter((x) => x.key === "under" && /"tilt"/.test(x.data)).pop(); return l ? JSON.parse(l.data).tilt : null; });
      const b3Text = () => ev(() => document.getElementById("btn3d").textContent.trim());
      const isUnder = () => ev(() => document.documentElement.classList.contains("tf-under"));
      await check("Winter's 2D is the native map seen from above, under the page's own buttons", async () => {
        await until(() => window.tfNative && window.tfNative.has && window.tfNative.has("flat"), null, 8000).catch(() => {});
        await until(() => window.__tm.opens.length > 0 && document.documentElement.classList.contains("tf-under"), null, 8000).catch(() => {});
        const o = await ev(() => window.__tm.opens[0] || null);
        if (!o) throw new Error("Winter's 2D didn't open the native map");
        if (!o.flat || !o.under || !o.threeD || o.base !== "winter") throw new Error(`the native map opened ${JSON.stringify({ flat: o.flat, under: !!o.under, threeD: o.threeD, base: o.base })}, not flat under the page on Winter`);
        if (!(await isUnder())) throw new Error("the page didn't hide its flat map");
        if (/2D/.test(await b3Text())) throw new Error("the 3D button reads 2D map on the map seen from above");
        const g = JSON.parse(o.under);
        if (!(g.c > 0 && g.r > 0 && g.m.length === g.c * g.r)) throw new Error("the page's grid of its buttons is malformed");
        await noWeb3d("Winter's 2D");
      });
      await check("3D tips the one map up in place, 2D map tips it back down", async () => {
        const n0 = await opens();
        await tap3d(); await wait(400);
        if ((await lastTilt()) !== true) throw new Error("3D didn't tip the native map up");
        if (!/2D/.test(await b3Text())) throw new Error(`the 3D button reads "${await b3Text()}", not 2D map`);
        const r = await ev(() => {
          const out = [], b3 = document.getElementById("btn3d"), lb = document.getElementById("layersBtn");
          for (const el of [b3, lb]) {
            const q = el.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
            if (!el.contains(document.elementFromPoint(x, y))) out.push(`#${el.id} isn't on top`);
          }
          const tile = window.tfLeaflet.getPane("tilePane");
          if (tile && getComputedStyle(tile).visibility !== "hidden") out.push("the flat map's pictures still show over the native map");
          return out.join(" · ");
        });
        if (r) throw new Error(r);
        const g = JSON.parse(await ev(() => { const l = (window.__tm.layers || []).filter((x) => x.key === "under" && /"m"/.test(x.data)).pop(); return l ? l.data : window.__tm.opens[0].under; }));
        const at = await ev(() => { const q = document.getElementById("btn3d").getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; });
        if (g.m[Math.floor(at[1] / g.s) * g.c + Math.floor(at[0] / g.s)] !== "0") throw new Error("the grid gives the 3D button's touches to the native map");
        if (g.m[Math.floor(g.r / 2) * g.c + Math.floor(g.c / 2)] !== "1") throw new Error("the grid keeps the middle of the map from the native map");
        await ev(() => { const c = window.tfLeaflet.getCenter(); window.__tm.fire("tap", { open: -1, tapLat: c.lat, tapLon: c.lng }); });
        await wait(500);
        // alex 2026-12-13 (iPhone, a snowmobile club's card with the sheet pulled up: "It's hard to click on buying a [pass]
        // because it lag and close the tab"): a native tap that reaches the map where the page now shows its sheet (the
        // grid the page sent was out of date) must not count as a tap on the map: the sheet stays up, a fresh grid goes.
        const sheetTap = await ev(async () => {
          const W = (ms) => new Promise((r) => setTimeout(r, ms)), panel = document.getElementById("panel");
          if (!window.tfSnapTo) return "no sheet";
          window.tfSnapTo("full"); await W(700);
          const q = panel.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + Math.min(q.height - 10, 160);
          if (!panel.contains(document.elementFromPoint(x, y)) && !document.querySelector("dialog[open]")) { window.tfSnapTo("peek"); return "the sheet isn't on top where the test taps"; }
          const n0 = (window.__tm.layers || []).filter((l) => l.key === "under" && /"m"/.test(l.data)).length, c = window.tfLeaflet.getCenter();
          let clicks = 0; const one = () => clicks++; window.tfLeaflet.on("click", one);
          window.__tm.fire("tap", { open: -1, tapLat: c.lat, tapLon: c.lng, x, y }); await W(600);
          window.tfLeaflet.off("click", one);
          const n1 = (window.__tm.layers || []).filter((l) => l.key === "under" && /"m"/.test(l.data)).length, top1 = panel.getBoundingClientRect().top;
          const out = clicks || top1 > q.top + 20 ? `a tap on the sheet passed to the map as a map tap (${clicks}) and the sheet went from ${Math.round(q.top)} to ${Math.round(top1)} px` : n1 > n0 ? "" : "no fresh grid went after a tap on the sheet";
          window.tfSnapTo("peek"); await W(500);
          return out;
        });
        if (sheetTap) throw new Error(sheetTap);
        await tap3d(); await wait(400);
        if ((await lastTilt()) !== false) throw new Error("2D map didn't tip the native map back down");
        if (/2D/.test(await b3Text())) throw new Error("the 3D button didn't come back");
        if (await opens() !== n0 || (await ev(() => window.__tm.closes)) > 0) throw new Error("the map was swapped, not tipped");
        if (!(await isUnder())) throw new Error("the page's own flat map came back");
        await noWeb3d("3D on the one map");
      });
      await check("a tilt by fingers on the native map turns the button", async () => {
        const c = await ev(() => { const c = window.tfLeaflet.getCenter(); return { lat: c.lat, lon: c.lng, zoom: window.tfLeaflet.getZoom() - 1, bearing: 0 }; });
        await ev((c) => window.__tm.fire("moved", { ...c, pitch: 45 }), c); await wait(200);
        if (!/2D/.test(await b3Text())) throw new Error("tilted by fingers, the button doesn't read 2D map");
        await ev((c) => window.__tm.fire("moved", { ...c, pitch: 0 }), c); await wait(200);
        if (/2D/.test(await b3Text())) throw new Error("flat again, the button still reads 2D map");
      });
      // alex 2026-12-05 (iPhone, recording a ski tour on the Winter map seen from above: "When I record I still want to be
      // able to look on the map. It keeps bringing me back to my location"): finger moves on the native map under the
      // page never reached Ride mode (navigate.js listened for drags on the flat map only), so every location fix sent the
      // native map back to the rider. A move there by hand (a build that says so, and an older one that doesn't) must stop
      // following: "Follow" shows and the next fix doesn't move the native map. Follow brings it back.
      await check("recording: the map moved by hand under the page stays where it was put, Follow brings it back", async () => {
        if (!(await isUnder())) throw new Error("not on the native map seen from above");
        await until(() => window.tfRide && window.tfRide.start, null, 8000).catch(() => {});
        if (!(await ev(() => !!(window.tfRide && window.tfRide.start)))) throw new Error("Ride mode isn't on the page");
        const cams = () => ev(() => (window.__tm.layers || []).filter((x) => x.key === "under" && /"cam"/.test(x.data)).length);
        const shown = () => ev(() => { const b = document.getElementById("navFollow"); return !!b && !b.hidden; });
        let lat = 50.1163;
        const fix = async () => { lat += 0.002; await p.ctx.setGeolocation({ latitude: lat, longitude: -122.9574, accuracy: 5 }); await wait(1200); };
        const out = [];
        try {
          await ev(() => window.tfRide.start());
          await until(() => document.querySelector(".app.riding"), null, 5000).catch(() => {});
          await fix();
          if (await shown()) out.push("Follow showed before any move");
          const c0 = await cams(); await fix();
          if ((await cams()) === c0) out.push("while following, a new fix didn't move the native map");
          for (const hand of [true, undefined]) {   // a build from 2026-12-05 (hand), an older one (none)
            await ev(() => { if (!document.getElementById("navFollow").hidden) document.getElementById("navFollow").click(); });
            await wait(800);
            await ev((hand) => window.__tm.fire("moved", { lat: 50.2, lon: -122.8, zoom: 12, bearing: 0, pitch: 0, ...(hand === undefined ? {} : { hand }) }), hand);
            await wait(300);
            if (!(await shown())) out.push(`${hand ? "a hand move" : "a move (older build)"}: Follow didn't show`);
            const c1 = await cams(); await fix(); await fix();
            if ((await cams()) !== c1) out.push(`${hand ? "a hand move" : "a move (older build)"}: the next fix sent the native map back to the rider`);
          }
          // A new build tells the page as a finger starts moving the map.
          await ev(() => document.getElementById("navFollow").click()); await wait(800);
          await ev(() => window.__tm.fire("fingers", {})); await wait(200);
          if (!(await shown())) out.push("a finger starting to move the map: Follow didn't show");
          // Follow: back to the rider, and the next fix follows again.
          const c2 = await cams();
          await ev(() => document.getElementById("navFollow").click()); await wait(800);
          if (await shown()) out.push("Follow stayed after tapping it");
          await fix();
          if ((await cams()) === c2) out.push("Follow didn't bring the native map back to the rider");
          // The map's own follow moves (hand false, where the page sent it) don't stop following.
          const c = await ev(() => { const c = window.tfLeaflet.getCenter(); return { lat: c.lat, lon: c.lng, zoom: window.tfLeaflet.getZoom() - 1, bearing: 0, pitch: 0 }; });
          await ev((c) => window.__tm.fire("moved", { ...c, hand: false }), c); await wait(300);
          if (await shown()) out.push("the native map's own move (not by hand) stopped following");
        } finally {
          await ev(() => { window.confirm = () => true; const s = document.getElementById("navStop"); if (s && !document.getElementById("navBtns").hidden) s.click(); const d = document.getElementById("navDrop"); if (d) d.click(); });
          await wait(500);
          await p.ctx.setGeolocation({ latitude: 50.1163, longitude: -122.9574 });
        }
        if (out.length) throw new Error(out.join(" · "));
      });
      // alex 2026-11-29 (iPhone build 244, "the following option is always on"): My location turned on on the page's flat
      // map kept following once the native map opened under the page. Finger moves there never reach the flat map, so each
      // move or location fix threw the native map back to the rider, and the round My location button stayed lit. Under
      // the page, the native map follows the rider itself (its own My location), and the page's following stops.
      await check("My location: the page stops following under the native map, which follows by itself", async () => {
        await ev(() => { const s = document.getElementById("basemap"); s.value = "topo"; s.dispatchEvent(new Event("change")); });
        await until(() => !document.documentElement.classList.contains("tf-under"), null, 5000).catch(() => {});
        if (await isUnder()) throw new Error("Topo picked: the native map seen from above stayed");
        await page.locator("#locate").first().click({ timeout: 8000 });
        await until(() => document.getElementById("locate").getAttribute("aria-pressed") === "true", null, 8000).catch(() => {});
        if ((await ev(() => document.getElementById("locate").getAttribute("aria-pressed"))) !== "true") throw new Error("My location didn't follow on the flat map");
        await ev(() => { const s = document.getElementById("basemap"); s.value = "winter"; s.dispatchEvent(new Event("change")); });
        await until(() => document.documentElement.classList.contains("tf-under") && window.__tm.opens[window.__tm.opens.length - 1].flat, null, 5000).catch(() => {});
        if (!(await isUnder())) throw new Error("Winter again: the one map didn't come back");
        if (await ev(() => document.getElementById("locate").classList.contains("on"))) throw new Error("My location stayed lit over the native map");
        const cams = () => ev(() => (window.__tm.layers || []).filter((x) => x.key === "under" && /"cam"/.test(x.data)).length);
        const c0 = await cams();
        // A finger moving and zooming the native map far from the rider: the page must not send it back.
        await ev(() => window.__tm.fire("moved", { lat: 50.3, lon: -122.6, zoom: 10, bearing: 0, pitch: 0 }));
        await wait(600);
        await ev(() => window.__tm.fire("moved", { lat: 50.31, lon: -122.62, zoom: 11, bearing: 0, pitch: 0 }));
        await wait(1500);
        if ((await cams()) !== c0) throw new Error("the page threw the native map back to the rider after a move there");
        const me0 = await ev(() => (window.__tm.layers || []).filter((x) => x.key === "under" && /"me"/.test(x.data)).length);
        await page.locator("#locate").first().click({ timeout: 8000 });
        await wait(300);
        if ((await ev(() => (window.__tm.layers || []).filter((x) => x.key === "under" && /"me"/.test(x.data)).length)) !== me0 + 1) throw new Error("My location didn't ask the native map to follow");
        if (await ev(() => document.getElementById("locate").classList.contains("on"))) throw new Error("My location lit up again over the native map, where moves don't reach the page");
      });
      await check("another style: the page's own flat map, its 3D native under the page", async () => {
        await ev(() => { const s = document.getElementById("basemap"); s.value = "topo"; s.dispatchEvent(new Event("change")); });
        await until(() => !document.documentElement.classList.contains("tf-under"), null, 5000).catch(() => {});
        if (await isUnder()) throw new Error("Topo picked: the native map seen from above stayed");
        const n0 = await opens();
        await tap3d();
        await until((n) => window.__tm.opens.length > n && document.documentElement.classList.contains("tf-under"), n0, 5000).catch(() => {});
        const o = await ev(() => window.__tm.opens[window.__tm.opens.length - 1]);
        if (await opens() === n0 || o.flat || !o.under) throw new Error("3D on Topo didn't open native 3D under the page");
        const c0 = await ev(() => window.__tm.closes);
        await tap3d();
        await until((c) => window.__tm.closes > c && !document.documentElement.classList.contains("tf-under"), c0, 5000).catch(() => {});
        if (await isUnder()) throw new Error("2D map on Topo didn't go back to the page's flat map");
        await ev(() => { const s = document.getElementById("basemap"); s.value = "winter"; s.dispatchEvent(new Event("change")); });
        await until(() => document.documentElement.classList.contains("tf-under") && window.__tm.opens[window.__tm.opens.length - 1].flat, null, 5000).catch(() => {});
        if (!(await isUnder())) throw new Error("Winter again: the one map didn't come back");
        await noWeb3d("another style");
      });
      // The flat map's lines rest while the native map covers it (native-map.js, map3d.js tfRestFlat): under native 3D it
      // kept redrawing its screen-size line canvases nobody saw (page test 2026-11-27: 4 in Skiing, after every move). Its
      // map pictures wait while the native map moves and load once it's still (alex 2026-11-27: "Load only when 3D is
      // still"), so it's ready when the native map goes; the page's own sheets still reach the touch grid; and lines
      // rested through a zoom come back in place (worked out again before they're drawn).
      await check("the flat map's lines rest under native 3D, its pictures load once 3D is still, and the lines draw again in place after", async () => {
        const gridAt = (sel) => ev((sel) => {
          const l = (window.__tm.layers || []).filter((x) => x.key === "under" && /"m"/.test(x.data)).pop(), el = document.querySelector(sel);
          if (!l || !el) return null;
          const g = JSON.parse(l.data), q = el.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
          return g.m[Math.floor(y / g.s) * g.c + Math.floor(x / g.s)];
        }, sel);
        // Map pictures, and the maps MapLibre draws (Map, Topo: their view following the flat map's) count alike.
        const watchTiles = () => ev(() => {
          const t = (window.__tiles = { n: 0, ls: [], gs: [] }), f = () => t.n++;
          window.tfLeaflet.eachLayer((l) => {
            if (l instanceof L.GridLayer) { l.on("tileloadstart", f); t.ls.push([l, f]); }
            else if (l._glMap) { l._glMap.on("move", f); t.gs.push([l._glMap, f]); }
          });
        });
        const tilesSeen = () => ev(() => { const t = window.__tiles; t.ls.forEach(([l, f]) => l.off("tileloadstart", f)); t.gs.forEach(([g, f]) => g.off("move", f)); return t.n; });
        const tilesSoFar = () => ev(() => window.__tiles.n);
        // (Map and Topo drawn by MapLibre, .leaflet-gl-layer, are the map itself, not line canvases: they rest with the pictures.)
        const bigCanvases = () => ev(() => [...window.tfLeaflet.getContainer().querySelectorAll("canvas.leaflet-zoom-animated")].filter((c) => !c.closest(".leaflet-tile-container, .leaflet-gl-layer") && c.width > 1).length);
        await ev(() => { const s = document.getElementById("basemap"); s.value = "topo"; s.dispatchEvent(new Event("change")); });
        await until(() => !document.documentElement.classList.contains("tf-under"), null, 5000).catch(() => {});
        try {
          const lines = await bigCanvases();
          // Rested through an animated zoom (no view reset: Leaflet's own order isn't there to help), then woken.
          const drift = await ev(async () => {
            const m = window.tfLeaflet, cs = [...m.getContainer().querySelectorAll("canvas.leaflet-zoom-animated")].filter((c) => !c.closest(".leaflet-tile-container, .leaflet-gl-layer"));
            if (!cs.length || !window.tfRestFlat) return 0;
            const z = m.getZoom();
            window.tfRestFlat(true);
            await new Promise((r) => { m.once("zoomend", r); m.setZoom(z + 1, { animate: true }); setTimeout(r, 2000); });
            window.tfRestFlat(false);
            const a = cs.map((c) => c.toDataURL()), rs = [];
            m.eachLayer((l) => { if (l instanceof L.Canvas) rs.push(l); });
            rs.forEach((r) => { r._postponeUpdatePaths = true; r._reset(); });
            const n = cs.filter((c, i) => c.toDataURL() !== a[i]).length;
            m.setZoom(z, { animate: false });
            return n;
          });
          if (drift) throw new Error(`${drift} of the flat map's line canvases came back drawn where the lines were before a zoom`);
          const n0 = await opens();
          await tap3d();
          await until((n) => window.__tm.opens.length > n && document.documentElement.classList.contains("tf-under"), n0, 5000).catch(() => {});
          if (!(await isUnder())) throw new Error("3D on Topo didn't open native 3D under the page");
          try {
            if (await bigCanvases()) throw new Error(`${await bigCanvases()} of the flat map's line canvases stay full size under native 3D`);
            await watchTiles();
            await ev(() => { const m = window.tfLeaflet, c = m.getCenter(); window.__tm.fire("moved", { lat: c.lat + 0.05, lon: c.lng + 0.08, zoom: m.getZoom() - 1, bearing: 0, pitch: 60 }); });
            await wait(900);
            if (await tilesSoFar()) throw new Error("the hidden flat map loaded its pictures while native 3D was moving");
            await wait(2100);
            if (!(await tilesSeen())) throw new Error("native 3D still for 2 s: the hidden flat map's pictures didn't load (they would be missing once it closes)");
            if (await bigCanvases()) throw new Error("native 3D moved: the flat map's line canvases came back full size under it");
            // The page's Layers over native 3D: its spot goes to the page, and back to the map once it closes.
            if ((await gridAt("#layersBtn")) !== "0") throw new Error("the grid gives the Layers button's touches to the native map");
            await ev(() => document.getElementById("layersBtn").click());
            await wait(900);
            if ((await gridAt("#layersMenu")) !== "0") throw new Error("the Layers menu opened over native 3D, but the grid still gives its touches to the native map");
            await ev(() => document.getElementById("lmClose").click());
            await wait(900);
          } finally {
            await tap3d();
            await until(() => !document.documentElement.classList.contains("tf-under"), null, 5000).catch(() => {});
          }
          if (await isUnder()) throw new Error("2D map on Topo didn't go back to the page's flat map");
          await wait(800);
          if (lines && !(await bigCanvases())) throw new Error("back on the flat map, its trail lines aren't drawn again");
        } finally {   // Winter's one map again for the next checks, whatever happened above
          if (await isUnder()) { await tap3d(); await until(() => !document.documentElement.classList.contains("tf-under"), null, 5000).catch(() => {}); }
          await ev(() => { const s = document.getElementById("basemap"); s.value = "winter"; s.dispatchEvent(new Event("change")); });
          await until(() => document.documentElement.classList.contains("tf-under") && window.__tm.opens[window.__tm.opens.length - 1].flat, null, 5000).catch(() => {});
        }
        if (!(await isUnder())) throw new Error("Winter again: the one map didn't come back");
      });
      // Only the trails that changed (alex 2026-12-11, "Speed up trails in native 3D"): a build with trailDiff gets the
      // trails added, changed and taken off, not the whole 0.7-1.5 MB again, and ends up with exactly what the page would
      // have sent whole (same order, same looks, same tap numbers). 300 test trails, then a move with a few new ones, a
      // look changed, one taken off, a dot moved, and a move far away where they all go.
      await check("native 3D gets only the trails that changed, and ends up with the same trails as sent whole", async () => {
        if (!(await ev(() => window.tfNative.has("trailDiff")))) throw new Error("the next iPhone build doesn't report trailDiff");
        const same = async (when) => {
          await wait(1200);
          const r = await ev(() => { const a = window.__tm.trails || {}, b = window.tfNative.trails(); return { lines: a.lines === b.lines, dots: a.dots === b.dots, n: (b.lines.match(/"k":/g) || []).length }; });
          if (!r.lines || !r.dots) throw new Error(`${when}: native 3D's ${r.lines ? "dots" : "trails"} aren't what the page shows (${r.n} trails)`);
          return r.n;
        };
        const sent = () => ev(() => window.__tm.sent || 0);
        try {
          await ev(() => {
            const m = window.tfLeaflet, c = m.getCenter(), t = (window.__tfDiff = []);
            for (let i = 0; i < 300; i++) {
              const a = c.lat + ((i % 20) - 10) * 0.004, b = c.lng + (Math.floor(i / 20) - 7) * 0.006;
              t.push(L.polyline([[a, b], [a + 0.002, b + 0.003], [a + 0.001, b + 0.005]], { color: "#1971c2", weight: 3 }).bindTooltip("Test trail " + i).on("click", () => {}).addTo(m));
            }
            t.push(L.circleMarker([c.lat, c.lng], { radius: 6, color: "#fff", fillColor: "#e03131", fillOpacity: 1 }).addTo(m));
          });
          const n = await same("300 test trails added");
          if (n < 300) throw new Error(`only ${n} trails went to native 3D`);
          const whole = await ev(() => { const s = window.tfNative.trails(); return s.lines.length + s.dots.length; });
          let s0 = await sent();
          await ev(() => { const m = window.tfLeaflet, c = m.getCenter(); for (let i = 0; i < 3; i++) window.__tfDiff.push(L.polyline([[c.lat + i * 0.01, c.lng], [c.lat + i * 0.01 + 0.004, c.lng + 0.004]], { color: "#2f9e44", weight: 4, dashArray: "6 4" }).addTo(m)); });
          await same("3 more trails");
          const small = (await sent()) - s0;
          if (!(small > 0) || small > whole / 20) throw new Error(`3 new trails sent ${small} characters (the whole is ${whole})`);
          s0 = await sent();
          await ev(() => { const t = window.__tfDiff; t[5].setStyle({ color: "#f08c00" }); t[6].remove(); const p = t[300].getLatLng(); t[300].setLatLng([p.lat + 0.003, p.lng]); });
          await same("a look changed, a trail taken off, a dot moved");
          if ((await sent()) - s0 > whole / 20) throw new Error(`one look, one trail off and a dot moved sent ${(await sent()) - s0} characters (the whole is ${whole})`);
          // A tap on a test trail opens that trail (its number is the page's own, whatever came or went since).
          const tapOk = await ev(() => { const f = JSON.parse(window.__tm.trails.lines).features.find((f) => f.properties.n === "Test trail 7"); return !!f && window.tfNative.hit(f.properties.i) === window.__tfDiff[7]; });
          if (!tapOk) throw new Error("a test trail's number on native 3D doesn't open that trail on the page");
          await ev(() => { const m = window.tfLeaflet, c = m.getCenter(); window.__tm.fire("moved", { lat: c.lat + 1.5, lon: c.lng + 2, zoom: m.getZoom() - 1, bearing: 0, pitch: 60 }); });
          await same("moved far away");
          await ev(() => { const m = window.tfLeaflet, c = m.getCenter(); window.__tm.fire("moved", { lat: c.lat - 1.5, lon: c.lng - 2, zoom: m.getZoom() - 1, bearing: 0, pitch: 60 }); });
          await same("moved back");
        } finally {
          await ev(() => { (window.__tfDiff || []).forEach((l) => l.remove()); window.__tfDiff = null; });
        }
        await same("test trails taken off");
      });
      // The touch grid skips changes inside a box of the page's own that can't move its touches (native-map.js idle: the
      // Today button and the avalanche card, redone after each move), but never one reaching out over the map: here a
      // piece added to the 3D button over the middle of the map, taken off, and again.
      await check("the touch grid follows what a button holds out over the map", async () => {
        const mid = () => ev(() => {
          const l = (window.__tm.layers || []).filter((x) => x.key === "under" && /"m"/.test(x.data)).pop();
          if (!l) return null;
          const g = JSON.parse(l.data);
          return g.m[Math.floor(g.r / 2) * g.c + Math.floor(g.c / 2)];
        });
        const add = () => ev(() => {
          const l = (window.__tm.layers || []).filter((x) => x.key === "under" && /"m"/.test(x.data)).pop(), g = JSON.parse(l.data);
          const x = Math.floor(g.c / 2) * g.s, y = Math.floor(g.r / 2) * g.s, s = document.createElement("div");
          // The button may hold it (its blur): the first time it's moved to the spot from where it lands, after that it's
          // added there in one change (the box rule in native-map.js is what decides then).
          const o = window.__gridProbeAt || { x: 0, y: 0 };
          s.id = "tfGridProbe";
          s.style.cssText = `position:fixed;left:${x - 20 - o.x}px;top:${y - 20 - o.y}px;width:${g.s + 40}px;height:${g.s + 40}px;background:#fff;z-index:99999`;
          document.getElementById("btn3d").append(s);
          if (!window.__gridProbeAt) {
            const at = s.getBoundingClientRect();
            window.__gridProbeAt = { x: at.left - (x - 20), y: at.top - (y - 20) };
            s.style.left = `${x - 20 - window.__gridProbeAt.x}px`; s.style.top = `${y - 20 - window.__gridProbeAt.y}px`;
          }
          return document.elementFromPoint(x + g.s / 2, y + g.s / 2) === s;
        });
        const take = () => ev(() => { const s = document.getElementById("tfGridProbe"); if (s) s.remove(); });
        if (!(await isUnder())) throw new Error("the one map isn't under the page");
        if ((await mid()) !== "1") throw new Error("the grid keeps the middle of the map from the native map");
        try {
          for (const round of ["", " again"]) {
            if (!(await add())) throw new Error("the test's piece didn't show over the map");
            await wait(900);
            if ((await mid()) !== "0") throw new Error(`a piece of the 3D button over the map${round}: the grid still gives its touches to the native map`);
            await take();
            await wait(900);
            if ((await mid()) !== "1") throw new Error(`that piece taken off${round}: the grid still keeps its spot from the native map`);
          }
        } finally { await take(); }
      });
      // The app's native map outlives a page reload (the language switch reloads): the new page closes the one left
      // open, then Winter's one map opens under it again (alex 2026-11-22: after switching to French, 3D and the tilt did nothing).
      // alex 2026-11-22: "I switched from skiing to hiking and still see all the skiing layer plus hiking points". Leaving
      // Skiing never leaves its Winter map on the native map: Hiking on its photos is the one map too (alex 2026-11-22,
      // Summer for Hiking, Fishing and Hunting), on Hiking's style; MTB (not one map) gets the page's own flat map; tipped
      // into 3D, native 3D stays (as in every sport) on the new sport's style.
      await check("Skiing to Hiking or MTB: no Winter left on the native map", async () => {
        // The native map's style now: the last base sent after an open, or that open's own.
        const nativeBase = () => ev(() => {
          const t = window.__tm, o = t.opens[t.opens.length - 1];
          const after = (t.layers || []).slice(o && o.__n != null ? o.__n : 0).filter((x) => x.key === "base");
          return after.length ? after[after.length - 1].data : o ? o.base : null;
        });
        await ev(() => { const t = window.__tm, op = t.open0 || (t.open0 = window.Capacitor.Plugins.TrailMap.open); window.Capacitor.Plugins.TrailMap.open = (o) => { o.__n = (t.layers || []).length; return op(o); }; });
        const check1 = async (what, wantUnder) => {
          await wait(2500);
          const u = await isUnder(), b = await nativeBase();
          if (wantUnder === false && u) throw new Error(`${what}: the native map seen from above stayed (on ${b})`);
          if (wantUnder === true && !u) throw new Error(`${what}: the one map didn't open`);
          if (u && b === "winter" && what !== "back in Skiing") throw new Error(`${what}: the native map is still on Skiing's Winter`);
        };
        // alex 2026-11-30 (Hunting's Satellite to Skiing, 3D stayed on Satellite): the app has Skiing's Winter only in a
        // native map opened in Skiing, so a one map opened in another sport opens again, with Winter, seen from above or tipped.
        const lastOpen = () => ev(() => { const o = window.__tm.opens[window.__tm.opens.length - 1]; return o ? { winter: !!o.winter, flat: !!o.flat, base: o.base } : null; });
        // flat: as it was (null: Skiing may tip into 3D by itself). n: the opens before the switch (a native map opened in another sport, then Skiing: a new open with Winter).
        const skiOpen = async (what, flat, n) => {
          await until((n) => { const o = window.__tm.opens[window.__tm.opens.length - 1]; return window.__tm.opens.length > n && o && o.winter; }, n, 6000).catch(() => {});
          const o = (await opens()) > n ? await lastOpen() : null;
          if (!o || !o.winter) throw new Error(`${what}: the native map stayed without Skiing's Winter${o ? ` (on ${o.base})` : ""}`);
          if (flat != null && o.flat !== flat) throw new Error(`${what}: the native map opened ${o.flat ? "seen from above" : "tipped up"}, not as it was`);
        };
        await sport("hike"); await check1("Hiking", true);
        let n0 = await opens(); await sport("ski"); await skiOpen("Hiking's photos to Skiing", null, n0); await check1("back in Skiing", true);
        if (/2D/.test(await b3Text())) { await tap3d(); await wait(400); }   // Skiing's own 3D (map3dBy) tipped it: seen from above again
        await sport("hike"); await check1("Hiking", true);
        await sport("mtb"); await check1("MTB", false);
        await sport("ski"); await check1("back in Skiing", true);
        if ((await nativeBase()) !== "winter") throw new Error(`back in Skiing the native map is on ${await nativeBase()}, not Winter`);
        await tap3d(); await wait(400);
        await sport("hike"); await check1("Hiking from Skiing's 3D", null);
        n0 = await opens(); await sport("ski"); await skiOpen("Hiking's 3D to Skiing", false, n0); await wait(1500);
        if (await isUnder() && /2D/.test(await b3Text())) { await tap3d(); await wait(400); }
      });
      // alex's iPhone on LTE (2026-11-28): the page hid its flat map before the native map had drawn anything, and the map
      // stayed blank white under the buttons. A native map that hasn't drawn the spot (drawn: false) leaves the page's
      // own flat map on screen, tried once more, then the flat map stays; 3D tapped then never leaves a blank map either.
      // Last before the reload below: the one map stays off for the rest of this visit.
      await check("a native map that hasn't drawn yet leaves the page's own flat map, never a blank map", async () => {
        if (!(await isUnder())) throw new Error("the one map wasn't open to start with");
        const n0 = await opens();
        try {
        await ev(() => { window.__tm.answer = { under: true, drawn: false }; window.Capacitor.Plugins.TrailMap.close(); });
        await wait(4000);
        const r = await ev(() => {
          const out = [], tile = window.tfLeaflet.getPane("tilePane");
          if (document.documentElement.classList.contains("tf-under")) out.push("the page hid its flat map");
          if (tile && getComputedStyle(tile).visibility === "hidden") out.push("the flat map's pictures are hidden");
          if (window.__tm.screen) out.push("the native map that drew nothing stayed open");
          if (getComputedStyle(document.getElementById("map")).backgroundColor === "rgba(0, 0, 0, 0)") out.push("the flat map's own ground is see-through");
          return out.join(" · ");
        });
        if (r) throw new Error(r);
        const tries = (await opens()) - n0;
        if (tries < 1 || tries > 2) throw new Error(`the one map was tried ${tries} times (once more at most)`);
        await tap3d(); await wait(1500);
        if (await isUnder()) throw new Error("3D hid the flat map under a native map that drew nothing");
        await noWeb3d("3D with a native map that drew nothing");
        } finally { await ev(() => { window.__tm.answer = null; }); }
      });
      await check("after a reload with the native map left open, it opens under the page again", async () => {
        await ev(() => sessionStorage.setItem("tmLeft", "1"));
        await page.reload();
        await until(() => window.__tm && window.tfLeaflet && document.getElementById("btn3d"), null, 20_000);
        await until(() => window.__tm.closes > 0, null, 5000).catch(() => {});
        if (!(await ev(() => window.__tm.closes > 0))) throw new Error("the new page didn't close the native map left open");
        await until(() => document.documentElement.classList.contains("tf-under"), null, 8000).catch(() => {});
        if (!(await isUnder())) throw new Error("the one map didn't open under the page after the reload");
        await tap3d(); await wait(400);
        if ((await lastTilt()) !== true) throw new Error("3D didn't tip the native map after the reload");
        await tap3d(); await wait(400);   // back to the map seen from above: another sport then brings back the flat map
      });
      // Adventure moto's stops and roads reach native 3D (native-moto.js asks moto.js's tfMoto.native3d). They sat in the
      // wrong object for two days and the native map drew no gas, camps or hot springs (alex 2026-11-22: "Moto mode
      // don't show on map"): the page's pins show, so native 3D must get them too.
      await check("Adventure moto's stops, roads and filled areas go to native 3D", async () => {
        await sport("moto");
        await until(() => window.tfMoto && document.body.classList.contains("sport-moto"), null, 15_000).catch(() => {});
        // Dirt roads, Restricted riding areas and the stops are off at first since alex's ADV setup (2026-12-08): on here.
        await ev(() => ["roads", "rules", "fuel", "camp", "hot"].forEach((k) => { const x = document.querySelector(`#mtLayerList input[data-layer="${k}"]`); if (x && !x.checked) { x.checked = true; x.dispatchEvent(new Event("change", { bubbles: true })); } }));
        await ev(() => { window.tfLeaflet.setView([50.0, -123.1], 10, { animate: false }); });
        await until(() => document.querySelectorAll(".mt-pin").length > 0, null, 30_000).catch(() => {});
        const pins = await ev(() => document.querySelectorAll(".mt-pin").length);
        if (!(await ev(() => !!(window.tfMoto && typeof window.tfMoto.native3d === "function")))) throw new Error("tfMoto.native3d is missing: native 3D gets nothing for Moto");
        // Moto's own roads map (a second graphics context) stayed on the flat map under native 3D and moved with every move
        // there (native 3D lag review, 2026-11-29); it goes while the phone draws the roads, and comes back after.
        const glOn = () => ev(() => !!document.querySelector(".leaflet-motoGL-pane canvas"));
        await until(() => !!document.querySelector(".leaflet-motoGL-pane canvas"), null, 15_000).catch(() => {});
        const glBefore = await glOn();
        if (!glBefore) throw new Error("Moto's dirt roads (turned on above) weren't drawn on the flat map");
        try {
          // Filled areas (Where you can't ride, red at 12 %) go filled too, as on the flat map (builds from 2026-11-22 draw
          // tf-fill): one such area is put on the flat map here, so the check doesn't wait on the parks data.
          await ev(() => { const c = window.tfLeaflet.getCenter(); window.__tfFillTest = L.polygon([[c.lat - 0.05, c.lng - 0.05], [c.lat - 0.05, c.lng + 0.05], [c.lat + 0.05, c.lng]], { color: "#e03131", weight: 2, fillColor: "#e03131", fillOpacity: 0.12, interactive: false }).addTo(window.tfLeaflet); });
          const n0 = await opens(), l0 = await ev(() => (window.__tm.layers || []).length);
          await tap3d();
          await until((c) => window.__tm.opens.length > c, n0, 5000).catch(() => {});
          const o = await ev((c) => { const x = window.__tm.opens[c]; return x ? { moto: (x.layers || {}).moto || null, fills: (JSON.parse(x.lines || "{}").features || []).filter((f) => f.properties.fa === 0.12 && f.properties.fc === "#e03131" && f.geometry.type === "MultiPolygon").length } : null; }, n0);
          if (!o) throw new Error("3D didn't open native 3D in Moto");
          // iPhone builds without "moto-safe" closed on Moto's layer (2026-11-22): they must get none (native-moto.js);
          // the data itself is still checked, as the page would send it to a build that has the fix.
          const safe = await ev(() => window.tfNative.has("moto-safe"));
          if (!safe && o.moto) throw new Error("Moto's layer went to an iPhone build without moto-safe (it closes the app)");
          if (safe && !o.moto) throw new Error("native 3D opened with no Moto layer (no stops, no roads)");
          if (safe && glBefore) {
            await until(() => !document.querySelector(".leaflet-motoGL-pane canvas"), null, 3000).catch(() => {});
            if (await glOn()) throw new Error("Moto's roads stayed drawn on the hidden flat map under native 3D");
          }
          // alex 2026-12-07 (iPhone 303, ADV topo seen from above near Pemberton: "Not supposed to see dot"): NativeMoto drew
          // the stops as plain round dots. They go as the flat map's own pins (native-pins.js, with their pictures, in
          // every build), and Moto's own layer sends none.
          if (safe && JSON.parse(o.moto).pts.length) throw new Error("Moto's stops went to native 3D's Moto layer, which draws them as plain dots, not pins");
          if (pins) {
            // Where each stop is shown (tfPinSpread.spot: a few pixels over when it sits beside another pin, as native 3D
            // gets it; MTB bug hunt M7 put closure pins in the layout too, which moved stops beside them).
            const want = await ev(() => { const out = [], S = window.tfPinSpread; window.tfLeaflet.eachLayer((l) => { if (!l._icon || !l._icon.querySelector(".mt-pin") || (S && S.hidden(l))) return; const p = S ? S.spot(l) : l.getLatLng(); out.push([Math.round(p.lng * 1e5) / 1e5, Math.round(p.lat * 1e5) / 1e5]); }); return out; });
            await wait(1500);   // the pins' pictures are drawn, then the pins sent again
            const got = await ev(([c, a]) => { const t = window.__tm, sent = (t.layers || []).slice(a).filter((x) => x.key === "pins"), last = sent.length ? sent[sent.length - 1].data : ((t.opens[c] || {}).layers || {}).pins; try { return JSON.parse(last || "{}").features || []; } catch { return []; } }, [n0, l0]);
            const near = (a, b) => Math.abs(a[0] - b[0]) < 2e-4 && Math.abs(a[1] - b[1]) < 2e-4;
            const stops = got.filter((f) => want.some((w) => near(w, f.geometry.coordinates)));
            if (!stops.length) throw new Error(`the page shows ${pins} stops, native 3D got none of them as pins`);
            if (!stops.some((f) => f.properties.pk)) throw new Error("Moto's stops went to native 3D without their pin pictures (plain squares)");
            if (stops.some((f) => !f.properties.s)) throw new Error("a Moto stop's card in native 3D doesn't say what it is (gas station, campsite...)");
          }
          if (!o.fills) throw new Error("a filled area on the flat map (as Where you can't ride) went to native 3D as an outline only");
        } finally {
          await ev(() => { if (window.__tfFillTest) window.__tfFillTest.remove(); });
          if (await ev(() => document.documentElement.classList.contains("tf-under"))) { await tap3d(); await until(() => !document.documentElement.classList.contains("tf-under"), null, 4000).catch(() => {}); }
          else await back();
        }
        if (glBefore && !(await until(() => !!document.querySelector(".leaflet-motoGL-pane canvas"), null, 15_000).then(() => true, () => false))) throw new Error("Moto's roads didn't come back on the flat map after native 3D");
      });
      // alex 2026-12-07 (iPhone screen recording, Adventure moto near Quesnel: "Not Staying in the same layer when
      // transferring to 3d"): ADV topo on the flat map, Satellite in native 3D. The phone has no ADV topo of its own, so the
      // page hands it over in Map's place (drawn by the phone, as Map and Topo); Map picked after it goes back to Map.
      await check("Adventure moto's ADV topo stays ADV topo in native 3D", async () => {
        await sport("moto");
        await until(() => document.body.classList.contains("sport-moto"), null, 15_000).catch(() => {});
        await ev(() => window.tfSetBasemap("advtopo"));
        await until(() => !!(window.tfAdvMap && window.tfAdvMap.style), null, 15_000).catch(() => {});
        const drawnIs = (d) => { try { const m = JSON.parse(d).map; return !m ? "none" : m.layers.some((l) => l.id === "building") ? "map" : m.layers.some((l) => l.id === "rock") ? "adv" : "other"; } catch { return "none"; } };
        const n0 = await opens(), l0 = await ev(() => (window.__tm.layers || []).length);
        try {
          await tap3d();
          await until((c) => window.__tm.opens.length > c, n0, 5000).catch(() => {});
          const o = await ev((c) => window.__tm.opens[c] || null, n0);
          if (!o) throw new Error("3D didn't open native 3D in Moto");
          // The open's own style, or the one sent right after it (map-style.js or adv-map.js coming a moment later).
          await wait(1500);
          const sent = await ev((a) => (window.__tm.layers || []).slice(a).filter((x) => x.key === "drawn" || x.key === "base"), l0);
          const lastDrawn = [...sent].reverse().find((x) => x.key === "drawn"), lastBase = [...sent].reverse().find((x) => x.key === "base");
          const b = lastBase ? lastBase.data : o.base, d = drawnIs(lastDrawn ? lastDrawn.data : o.drawn);
          if (b !== "osm" || d !== "adv") throw new Error(`ADV topo on the flat map opened native 3D on "${b}" with ${d === "map" ? "the Map style" : d === "none" ? "no drawn style" : "another style"} in its place, not ADV topo`);
          if (/tfdirt:|"contours"/.test(lastDrawn ? lastDrawn.data : o.drawn)) throw new Error("ADV topo went to the phone with page-only sources (tfdirt:// or the elevation-line worker)");
          // Low power 3D, 2026-12-08: hill shading over native 3D's heights froze the Android app (MTB, Battery Saver on).
          const shaded = await ev((d) => { const j = JSON.parse(d || "{}"); return ["map", "topo"].filter((k) => j[k] && j[k].layers.some((l) => l.type === "hillshade")); }, lastDrawn ? lastDrawn.data : o.drawn);
          if (shaded.length) throw new Error(`hill shading went to the phone's 3D map (${shaded.join(", ")}): it froze the Android app with Battery Saver on`);
          // Map tapped in Layers over native 3D: the phone gets Map back in Map's place.
          if (await ev(() => window.__tm.screen)) {
            const l1 = await ev(() => (window.__tm.layers || []).length);
            await ev(() => window.__tm.fire("layers", {}));
            await until(() => !document.getElementById("layersMenu").hidden, null, 3000).catch(() => {});
            await wait(400);
            await ev(() => document.querySelector("#lmTiles [data-base=osm]").click());
            await until(() => document.getElementById("layersMenu").hidden, null, 2000).catch(() => {});
            await ev(() => window.tfLoadMapStyle && window.tfLoadMapStyle()).catch(() => {});
            await wait(1500);
            const d2 = await ev((a) => { const x = (window.__tm.layers || []).slice(a).filter((y) => y.key === "drawn").pop(); return x ? x.data : null; }, l1);
            if (drawnIs(d2) !== "map") throw new Error("Map picked over native 3D after ADV topo: the phone kept ADV topo in Map's place");
          }
        } finally {
          if (await ev(() => document.documentElement.classList.contains("tf-under"))) { await tap3d(); await until(() => !document.documentElement.classList.contains("tf-under"), null, 4000).catch(() => {}); }
          else await back();
          await ev(() => window.tfSetBasemap("advtopo"));
        }
      });
      // Layers the website's 3D map draws must reach native 3D too (alex 2026-11-22: "we lost a lot of things that work
      // on the web version"): Hiking's slope angle and Skiing's heatmap go as native-ground.js pictures.
      await check("Hiking's slope angle and Skiing's heatmap go to native 3D", async () => {
        if (!(await ev(() => !!(window.tfGround && window.tfGround.skiheat && window.tfGround.skiheat.paint)))) throw new Error("Skiing's heatmap isn't offered to native 3D (tfGround.skiheat)");
        // The heatmap's close-up tiles wait for a square's sharp file (alex 2026-12-10, a sharper heatmap): native 3D gets a
        // picture (or a failure it asks again for) within the 2-second ceiling, never a hang.
        const sharp = await ev(async () => {
          const g = window.tfGround.skiheat, t0 = performance.now();
          const im = await Promise.race([Promise.resolve(g.paint(14, 2635, 5724)).catch(() => "failed"), new Promise((ok) => setTimeout(() => ok("hang"), 4000))]);
          return { ms: Math.round(performance.now() - t0), what: im === null ? "off" : im instanceof ImageData ? "picture" : String(im), ver: String(g.ver()) };
        });
        if (sharp.what === "hang" || sharp.ms > 2000) throw new Error(`Skiing's heatmap close-up tile took ${sharp.ms} ms (${sharp.what})`);
        if (/[^\w.-]/.test(sharp.ver)) throw new Error(`Skiing's heatmap version "${sharp.ver}" isn't address-safe`);
        await sport("hike");
        await until(() => document.body.classList.contains("sport-hike") && window.tfGround && window.tfGround["hike-slope"], null, 15_000).catch(() => {});
        await ev(() => { window.tfLeaflet.setView([50.06, -122.95], 12, { animate: false }); });
        // Counted before the switch goes on: an open of the one map right after it (Hiking's own, a moment after the sport
        // changes) carries the slope angle in its layers, and counts.
        const n0 = await opens(), l0 = await ev(() => (window.__tm.layers || []).length);
        const turned = await ev(() => {
          const i = document.querySelector('#hkLayerList input[data-layer="slope"]');
          if (!i) return false;
          if (!i.checked) { i.checked = true; i.dispatchEvent(new Event("change", { bubbles: true })); }
          return true;
        });
        if (!turned) throw new Error("Hiking's Slope angle switch wasn't found");
        await tap3d();
        await until((c) => window.__tm.opens.length > c, n0, 5000).catch(() => {});
        // Hiking on its photos is the one map (native under the page, seen from above, since #930): 3D tips it up without
        // a new open. The slope angle reaches native 3D either in an open's own layers (read at that open) or in a
        // "ground" change sent to an open map, which can take a few seconds on a busy test machine: every one of those
        // since the switch went on counts, up to 20 s (only the first open's was read before, and a change sent after
        // it was missed: "got: nothing" on two pull requests, 2026-11-26).
        const grounds = ([c, l]) => {
          const t = window.__tm;
          return [...t.opens.slice(c).map((x) => (x.layers || {}).ground || ""), ...(t.layers || []).slice(l).filter((y) => y.key === "ground").map((y) => y.data)];
        };
        const has = (gs) => gs.some((g) => { try { return (JSON.parse(g).layers || []).some((x) => x.id === "hike-slope"); } catch { return false; } });
        await until(new Function("a", `const gs = (${grounds})(a); return (${has})(gs);`), [n0, l0], 20_000).catch(() => {});
        const gs = await ev(grounds, [n0, l0]);
        const under = await ev(() => document.documentElement.classList.contains("tf-under"));
        try {
          if (!gs.length && !under && (await opens()) === n0) throw new Error("3D didn't open native 3D in Hiking");
          const ids = [...new Set(gs.flatMap((g) => { try { return (JSON.parse(g).layers || []).map((x) => x.id); } catch { return []; } }))];
          const seen = `${(await opens()) - n0} open(s), ${gs.length} ground state(s), map ${under ? "under the page" : "not under the page"}`;
          if (!ids.includes("hike-slope")) throw new Error(`native 3D opened without Hiking's slope angle (got: ${ids.join(", ") || "nothing"}; ${seen})`);
        } finally {
          await ev(() => { const i = document.querySelector('#hkLayerList input[data-layer="slope"]'); if (i && i.checked) { i.checked = false; i.dispatchEvent(new Event("change", { bubbles: true })); } });
          if (await ev(() => document.documentElement.classList.contains("tf-under"))) { await tap3d(); await until(() => !document.documentElement.classList.contains("tf-under"), null, 4000).catch(() => {}); }
          else await back();
        }
      });
      // A tester's iPhone 15 Pro restarted the page 3 times in 3 minutes in Skiing at Whistler with native 3D on
      // (2026-12-01, 9:54-9:57 PM Pacific; 3 more the night before). Every ground picture native 3D asked for started
      // painting at once in the page (hundreds for a tilted view, a zoom out and back, or the map asking again after the
      // page reloaded), and the Winter close-ups went back as lossless PNGs, about 195 KB of text each (57 MB for one view).
      // Now at most 4 paint at once (photos 4 more, in their own line), a stopped one is never painted, and a photo with no
      // see-through part goes as JPEG.
      await check("native 3D's ground pictures paint a few at a time, photos as JPEG", async () => {
        await sport("ski");
        await until(() => document.body.classList.contains("sport-ski"), null, 15_000).catch(() => {});
        // Open in Skiing (its last open has Winter), not the check before's Hiking map, still open for a moment until the
        // switch closes it and opens Skiing's own (2026-12-10, PR #1227: "native 3D didn't open in Skiing" once in about
        // 200 runs: the Hiking map read as open, so 3D wasn't tapped, then it closed for Skiing's own a moment later).
        const skiOpen = () => window.tfNative.isOpen() && !!(window.__tm.opens[window.__tm.opens.length - 1] || {}).winter;
        if (await ev(() => window.tfNative.isOpen())) await until(skiOpen, null, 10_000).catch(() => {});
        if (!(await ev(skiOpen))) { await tap3d(); await until(skiOpen, null, 20_000).catch(() => {}); }
        if (!(await ev(skiOpen))) throw new Error("native 3D didn't open in Skiing");
        // Settled first: no new open of the native map for 2 s (an answer sent while it is opening again isn't kept), and
        // still open in Skiing after that.
        for (let k = 0, n = -1; k < 20; k++) { const c = await opens(); if (c === n) break; n = c; await wait(2000); }
        await until(skiOpen, null, 10_000).catch(() => {});
        if (!(await ev(skiOpen))) throw new Error("native 3D closed again in Skiing before the check");
        try {
          const r = await ev(async () => {
            const t = window.__tm, l0 = (t.layers || []).length, o0 = t.opens.length, st = { now: 0, most: 0, painted: new Set() };
            const pic = (photo) => {
              const cv = new OffscreenCanvas(256, 256), cx = cv.getContext("2d");
              for (let i = 0; i < 64; i++) { cx.fillStyle = `hsl(${i * 37},60%,${30 + (i % 5) * 10}%)`; cx.fillRect((i % 8) * 32, (i >> 3) * 32, 32, 32); }
              return photo ? cv.transferToImageBitmap() : cx.getImageData(0, 0, 256, 256);
            };
            const layer = (photo) => ({ on: () => true, photo, min: 0, max: 20, ver: () => "1", paint: async (z, x) => {
              if (!photo) { st.now++; st.most = Math.max(st.most, st.now); st.painted.add(x); }
              await new Promise((ok) => setTimeout(ok, 30));
              if (!photo) st.now--;
              return pic(photo);
            } });
            window.tfGround.tftest = layer(false); window.tfGround.tftestphoto = layer(true);
            const fire = (n, e) => (t.on[n] || []).forEach((f) => f(e));
            // 150 asked at once; the first 50 no longer needed right away (scrolled away).
            for (let i = 1; i <= 150; i++) fire("groundTile", { r: 900000 + i, id: "tftest", z: 14, x: i, y: 1 });
            for (let i = 1; i <= 50; i++) fire("groundStop", { r: 900000 + i });
            fire("groundTile", { r: 999999, id: "tftestphoto", z: 15, x: 9999, y: 1 });
            const answers = () => (t.layers || []).slice(l0).filter((y) => y.key === "ground" && String(y.data).startsWith("T|"));
            let shut = 0;
            for (let k = 0; k < 300 && answers().length < 101; k++) { if (!window.tfNative.isOpen()) shut++; await new Promise((ok) => setTimeout(ok, 100)); }
            const a = answers(), photo = a.find((y) => y.data.startsWith("T|999999|"));
            const got = new Set(a.map((y) => +y.data.split("|")[1])), missing = [];
            for (let i = 51; i <= 150; i++) if (!got.has(900000 + i)) missing.push(i);
            delete window.tfGround.tftest; delete window.tfGround.tftestphoto;
            window.dispatchEvent(new Event("tf:ground"));   // the test layers off native 3D's list again
            return { most: st.most, answered: a.length, shut, opened: t.opens.length - o0, missing: missing.slice(0, 12).join(", "), stray: a.filter((y) => { const r = +y.data.split("|")[1]; return r <= 900050; }).length,
              stoppedPainted: [...st.painted].filter((x) => x <= 50).length, photo: photo ? photo.data.slice(9, 13) : null,
              // Whether this browser can write a JPEG at all (iPhone Safari can; a test browser on Linux may not).
              jpeg: (() => { const c = document.createElement("canvas"); c.width = c.height = 8; c.getContext("2d").fillRect(0, 0, 8, 8); return c.toDataURL("image/jpeg").startsWith("data:image/jpeg"); })() };
          });
          if (r.most > 4) throw new Error(`${r.most} ground pictures painted at the same time (at most 4 expected)`);
          if (r.stoppedPainted > 4) throw new Error(`${r.stoppedPainted} pictures the map no longer needed were painted anyway`);
          if (!r.photo) throw new Error("the photo got no answer");
          if (r.jpeg && r.photo !== "/9j/") throw new Error(`a photo went as ${r.photo === "iVBO" ? "PNG" : r.photo}, not JPEG`);
          if (!r.jpeg) console.log("    (this browser can't write JPEG: the photo went as PNG, as it would there)");
          if (r.missing) throw new Error(`pictures still needed got no answer in 30 s: tiles ${r.missing} (${r.answered} answers, ${r.stray} for stopped ones, map not open at ${r.shut} of the checks, ${r.opened} new opens)`);
        } finally {
          if (await ev(() => document.documentElement.classList.contains("tf-under"))) { await tap3d(); await until(() => !document.documentElement.classList.contains("tf-under"), null, 4000).catch(() => {}); }
          else await back();
        }
      });
      await check("the one map draws nothing (Low Power Mode): flat map back with a note", () => notDrawn(["ski", "hike"]));
    } else if (kind === "android") {
      // Testers on Android builds before 293: the web 3D map (from 293 on, native 3D: androidFullCheck). friends.js keeps "tf-admin" for alex's
      // account only, so it's set again just before alex's tap.
      await check("testers' 3D (web) opens on Winter", async () => {
        await ev(() => localStorage.removeItem("tf-admin"));
        // alex's one map on Winter (this stand-in starts as alex) closes first: a tester never has it.
        if (await ev(() => window.__tm.screen)) { await back(); await wait(1200); }
        const n0 = await opens();
        await until(() => !!document.querySelector(".is3d"), null, 15_000).catch(() => {});   // Skiing opens in 3D here
        if (!(await web3d())) { await tap3d(); await until(() => !!document.querySelector(".is3d"), null, 15_000).catch(() => {}); }
        if (await opens() !== n0) { await back(); throw new Error("a tester's 3D opened native 3D"); }
        if (!(await web3d())) throw new Error("3D didn't open");
        const on = await photos3d();
        if (on !== "Winter") throw new Error(`the web 3D map opened on ${on}, not Winter`);
      });
      if (await web3d()) { await tap3d().catch(() => {}); await until(() => !document.querySelector(".is3d"), null, 8000).catch(() => {}); }
      await check("alex's native 3D opens on Winter", () => nativeOpen("the 3D button", async () => { await ev(() => localStorage.setItem("tf-admin", "1")); await tap3d(); }));
      // A fresh install with avalanche on: the build says it draws ground and avalanche, so native 3D opens, not the
      // web 3D map (side-by-side test 2026-11-22: Skiing on alex's Android opened the web 3D map every time).
      await check("alex's native 3D opens with avalanche on, on a fresh install", () => nativeOpen("the 3D button with avalanche on", async () => {
        await ev(() => { localStorage.setItem("tf-admin", "1"); localStorage.removeItem("tf-native-ground"); localStorage.removeItem("tf-native-avy"); localStorage.setItem("tf:avy", "true"); });
        await tap3d();
      }, false, true).finally(() => ev(() => localStorage.removeItem("tf:avy")).catch(() => {})));
      await check("native map draws nothing (Battery Saver), every sport: flat map back with a note", () => notDrawn(ALL, true));
      // The phone's Back button closes a spot card that shows (Fishing: a tapped spot, a river gauge, a tide station)
      // before it puts the app away (native.js data-back-close; side-by-side test 2026-11-27: Back left the app with
      // Fishing's and Hunting's spot cards open, over the flat map and native 3D).
      await check("Back closes Fishing's spot card first", async () => {
        await ev(() => localStorage.removeItem("tf-admin"));   // a tester: the page's own flat map
        if (await ev(() => window.__tm.screen)) { await back(); await wait(1200); }
        await sport("fish");
        await until(() => document.body.classList.contains("sport-fish") && !!window.tfLeaflet, null, 10_000);
        await wait(1500);
        await ev(() => { const m = window.tfLeaflet, c = m.getCenter(); m.fire("click", { latlng: L.latLng(c.lat + 0.004, c.lng + 0.004), originalEvent: new MouseEvent("click") }); });
        await until(() => { const e = document.getElementById("fsSpot"); return !!e && !e.hidden; }, null, 8000).catch(() => {});
        await wait(800);
        if (!(await ev(() => { const e = document.getElementById("fsSpot"); return !!e && !e.hidden; }))) throw new Error("a tap on the map showed no spot card");
        const m0 = await ev(() => window.__app.minimized);
        await ev(() => window.__app.back());
        await wait(600);
        if (await ev((m) => window.__app.minimized > m, m0)) throw new Error("Back put the app away with the spot card open");
        if (await ev(() => { const e = document.getElementById("fsSpot"); return !!e && !e.hidden; })) throw new Error("Back left the spot card open");
      });
    } else {
      await check("3D photos are Winter (Live picked there before)", async () => {
        await until(() => !!document.querySelector(".is3d"), null, 15_000).catch(() => {});
        if (!(await web3d())) await page.locator("#btn3d").first().click({ timeout: 8000 });
        const on = await photos3d();
        if (on !== "Winter") throw new Error(`the 3D map opened on ${on}, not Winter`);
      });
    }
  } catch (e) {
    const note = String(e.message || e).split("\n")[0].slice(0, 200);
    results.push({ sport: group, step: `${label}: the page`, ok: false, note, shot: "" });
    console.log(`✗ ${line}: ${label}: the page\n    ${note}`);
  } finally { await p.ctx.close().catch(() => {}); }
}
// ---------- A new device opens in the season's sport (alex 2026-11-27) ----------
// Skiing from Nov 15 to Apr 30, MTB the rest of the year, only on a device that never used the app (the welcome shows):
// Skiing on Winter and first in the welcome; a device that used the app keeps its last sport. (The other runs never
// get the season default: phone()'s tf:todayAuto makes them a device that used the app before.)
async function seasonCheck() {
  const cases = [
    ["New phone on Jan 15 opens Skiing on Winter", "2027-01-15", null, "ski"],
    ["New phone on Nov 15 opens Skiing", "2026-11-15", null, "ski"],
    ["New phone on Jul 1 opens MTB", "2026-07-01", null, "mtb"],
    ["New phone on Apr 30 opens Skiing", "2027-04-30", null, "ski"],
    ["New phone on May 1 opens MTB", "2027-05-01", null, "mtb"],
    ["New phone on Nov 14 opens MTB", "2026-11-14", null, "mtb"],
    ["Phone that used MTB stays in MTB on Jan 15", "2027-01-15", "mtb", "mtb"],
  ];
  for (const [name, day, before, want] of cases) {
    const p = await phone(), { page } = p;
    let note = "";
    try {
      await p.ctx.addInitScript(([d, b]) => {
        window.tfSeasonDate = d;
        if (!b && !localStorage.getItem("tf:welcomed")) localStorage.removeItem("tf:todayAuto");   // phone()'s own key would make it a used device
        if (b && !localStorage.getItem("tf:welcomed")) { localStorage.setItem("tf:sport", JSON.stringify(b)); localStorage.setItem("tf:welcomed", "true"); }
      }, [day, before]);
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false) && !before) {
        await page.waitForSelector("dialog.welc[open]", { timeout: 6000 });
        const first = await page.evaluate(() => (document.querySelector("dialog.welc .welc-sports button") || {}).dataset?.sport);
        if (first !== want) throw new Error(`the welcome lists "${first}" first, not "${want}"`);
        await page.locator("dialog.welc [data-skip]").first().click({ timeout: 4000 });
      }
      await wait(1500);
      const got = await page.evaluate(() => ({ sport: (document.getElementById("sport") || {}).value, body: document.body.classList.contains("sport-" + (document.getElementById("sport") || {}).value) }));
      if (got.sport !== want || !got.body) throw new Error(`opened in "${got.sport}", not "${want}"`);
      if (want === "ski") {
        await page.waitForFunction(() => (document.getElementById("basemap") || {}).value === "winter", null, { timeout: 10_000 }).catch(() => {});
        const b = await page.evaluate(() => (document.getElementById("basemap") || {}).value);
        if (b !== "winter") throw new Error(`Skiing opened on "${b}", not Winter`);
      }
    } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
    note = [note, ...p.errors].filter(Boolean).join(" · ");
    const shot = `app-season-${day}-${want}.png`;
    await page.screenshot({ path: join(OUT, shot) }).catch(() => {});
    await p.ctx.close().catch(() => {});
    results.push({ sport: "app", step: `Season: ${name}`, ok: !note, note, shot });
    console.log(`${note ? "✗" : "✓"} App builds: Season: ${name}${note ? "\n    " + note : ""}`);
  }
}
// ---------- A link that opens one sport: trailfinderapp.ca/#sport=moto (alex 2026-12-15) ----------
// A rider from alex's ADV post on Facebook opened the app and saw mountain bike trails, not Adventure moto: there was no
// link that opens a sport. A device that used the app saves the link's sport; a brand-new one gets the welcome with it
// first and open behind; a second link in the open tab switches; an unknown sport changes nothing; the address loses
// #sport= so a reload doesn't force it again; the quick sport row stays away (it asks to switch, like no other link
// does; code review 2026-12-16); the iPhone claims the link (apple-app-site-association).
async function sportLinkCheck() {
  const cases = [
    ["Used phone in MTB opens #sport=adv in Adventure moto, with no sport row", "mtb", "?sportrow#sport=adv", "moto"],
    ["New phone in ski season opens #sport=moto in Adventure moto", null, "#sport=moto", "moto"],
    ["Used phone in Skiing: an unknown #sport= changes nothing", "ski", "#sport=golf", "ski"],
  ];
  for (const [name, before, hash, want] of cases) {
    const p = await phone(), { page } = p;
    let note = "";
    try {
      await p.ctx.addInitScript((b) => {
        window.tfSeasonDate = "2026-12-16";
        if (!b && !localStorage.getItem("tf:welcomed")) localStorage.removeItem("tf:todayAuto");   // phone()'s own key would make it a used device
        if (b && !localStorage.getItem("tf:welcomed")) { localStorage.setItem("tf:sport", JSON.stringify(b)); localStorage.setItem("tf:welcomed", "true"); }
      }, before);
      await page.goto(SITE + "index.html" + hash, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false) && !before) {
        await page.waitForSelector("dialog.welc[open]", { timeout: 6000 });
        const first = await page.evaluate(() => (document.querySelector("dialog.welc .welc-sports button") || {}).dataset?.sport);
        if (first !== want) throw new Error(`the welcome lists "${first}" first, not "${want}"`);
        await page.locator("dialog.welc [data-skip]").first().click({ timeout: 4000 });
      }
      await wait(1500);
      const got = await page.evaluate(() => ({ sport: (document.getElementById("sport") || {}).value, saved: JSON.parse(localStorage.getItem("tf:sport") || "null"), hash: location.hash }));
      if (got.sport !== want || !(await page.evaluate((s) => document.body.classList.contains("sport-" + s), want))) throw new Error(`opened in "${got.sport}", not "${want}"`);
      if (got.saved !== want) throw new Error(`saved "${got.saved}" as the sport, not "${want}"`);
      if (got.hash) throw new Error(`the address still ends in "${got.hash}"`);
      if (before === "mtb") {
        await wait(1500);   // the row shows within 2 s of opening when it shows
        if (await page.locator("#sportRow").count()) throw new Error("the quick sport row showed over the linked sport");
        // A second link tapped while the app is open in this tab: it switches sport without a reload.
        await page.evaluate(() => { location.hash = "#sport=hiking"; });
        await page.waitForFunction(() => document.body.classList.contains("sport-hike"), null, { timeout: 8000 }).catch(() => {});
        const now = await page.evaluate(() => ({ sport: (document.getElementById("sport") || {}).value, saved: JSON.parse(localStorage.getItem("tf:sport") || "null"), hash: location.hash }));
        if (now.sport !== "hike" || now.saved !== "hike" || now.hash) throw new Error(`a second link (#sport=hiking) in the open app gave "${now.sport}", saved "${now.saved}", address "${now.hash}"`);
      }
    } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
    note = [note, ...p.errors].filter(Boolean).join(" · ");
    const shot = `app-sport-link-${(before || "new")}-${want}.png`;
    await page.screenshot({ path: join(OUT, shot) }).catch(() => {});
    await p.ctx.close().catch(() => {});
    results.push({ sport: "app", step: `Sport link: ${name}`, ok: !note, note, shot });
    console.log(`${note ? "✗" : "✓"} App builds: Sport link: ${name}${note ? "\n    " + note : ""}`);
  }
  // The iPhone app opens #sport= links (Android's App Links already take any home page link).
  let aasa = null;
  try { aasa = JSON.parse(await readFile(new URL("../.well-known/apple-app-site-association", import.meta.url), "utf8")); } catch {}
  const comps = (aasa && aasa.applinks && aasa.applinks.details && aasa.applinks.details[0] && aasa.applinks.details[0].components) || [];
  const claimed = ["/", "/index.html"].every((pth) => comps.some((c) => c["/"] === pth && c["#"] === "sport=*"));
  results.push({ sport: "app", step: "Sport link: the iPhone app claims #sport= links", ok: claimed, note: claimed ? "" : "apple-app-site-association has no \"sport=*\" for / and /index.html", shot: "" });
  console.log(`${claimed ? "✓" : "✗"} App builds: Sport link: the iPhone app claims #sport= links`);
}
// ---------- Quick sport row at open (alex 2026-12-09: "for someone like me that could do different activity every day") ----------
// alex picked a small row of recent sports over the map when the app starts, never a window, with "Don't show again"
// and a way back in You > Settings. Checks: the usable map (Sport button) comes first and the row follows within 2 s,
// recent sports first; one tap switches; the Sport menu then lists Recent first; "Don't show again" keeps it away on
// the next start; a brand-new device gets the welcome, not the row. Tests see the row only with ?sportrow.
// ---------- My location never sits on Skiing's 3D Winter switch (Screens check 2026-12-13) ----------
// The round My location button rides above the 3D map's bottom-right buttons (--locate-clear, index.html). On a slow
// phone those buttons came after every measure, so the button sat on the Winter switch while the mountains loaded. Here
// the buttons are taken away, the layout is read with none, and a new copy comes back late: the button must move up.
async function locateClearCheck() {
  // Reduce Motion on (as the Screens check and phones with that setting): no slide ends to measure again on.
  const p = await phone({ ...PHONE, reducedMotion: "reduce" }), { page } = p;
  let note = "";
  try {
    await p.ctx.addInitScript(() => {
      if (localStorage.getItem("tf:welcomed")) return;
      localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:sport", JSON.stringify("ski"));
      localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99 }));
    });
    await page.goto(SITE + "index.html?nowelcome", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 3000 }).catch(() => {});
    await page.waitForSelector(".mapwrap.is3d #map3d .maplibregl-ctrl-bottom-right", { timeout: 30_000 });
    const overlap = () => page.evaluate(() => {
      const l = document.getElementById("locate"), br = document.querySelector(".mapwrap.is3d #map3d .maplibregl-ctrl-bottom-right");
      if (!l || !br || !l.getBoundingClientRect().width) return "no My location or 3D buttons";
      const a = l.getBoundingClientRect();
      for (const el of br.querySelectorAll("*")) { const b = el.getBoundingClientRect(); if (b.width && b.height && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom && b.right > innerWidth - 80) return `My location covers "${(el.textContent || el.className || el.tagName).trim().slice(0, 30)}"`; }
      return "";
    });
    await wait(1500);
    const first = await overlap();
    if (first) throw new Error(`${first} once 3D is up`);
    // Late buttons: none while the layout is read, then a new copy (not the one already watched).
    await page.evaluate(() => { const br = document.querySelector("#map3d .maplibregl-ctrl-bottom-right"); window.__brCopy = br.cloneNode(true); window.__brCopy.style.transition = "none"; window.__brParent = br.parentElement; window.__br = br; br.remove(); dispatchEvent(new Event("resize")); });
    await wait(800);
    await page.evaluate(() => window.__brParent.append(window.__brCopy));
    await wait(2500);
    const late = await overlap();
    await page.evaluate(() => { window.__brCopy.remove(); window.__brParent.append(window.__br); });
    if (late) throw new Error(`${late} when the 3D buttons came late`);
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  await p.ctx.close().catch(() => {});
  results.push({ sport: "ski", step: "My location stays off the 3D Winter switch", ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} Skiing: My location stays off the 3D Winter switch${note ? "\n    " + note : ""}`);
}
async function sportRowCheck() {
  const cases = [
    ["Row shows recent sports and switches in one tap", async (page) => {
      const t0 = Date.now();
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      const tMap = Date.now() - t0;
      await page.waitForSelector("#sportRow:not(.out)", { timeout: 4000 });
      const tRow = Date.now() - t0;
      if (tRow - tMap > 2000) throw new Error(`the row came ${tRow - tMap} ms after the map, over 2 s`);
      const order = await page.evaluate(() => [...document.querySelectorAll("#sportRow [data-sport]")].map((b) => b.dataset.sport + (b.getAttribute("aria-pressed") === "true" ? "*" : "")).join(","));
      if (!order.startsWith("ski*,hike,")) throw new Error(`row lists ${order}, not Skiing (open) then Hiking first`);
      await page.locator("#sportRow [data-sport=mtb]").click({ timeout: 4000 });
      await page.waitForFunction(() => document.body.classList.contains("sport-mtb"), null, { timeout: 5000 });
      await page.waitForFunction(() => !document.getElementById("sportRow"), null, { timeout: 3000 });
      await page.locator("#sportMapBtn").click({ timeout: 4000 });
      const menu = await page.evaluate(() => [...document.querySelectorAll("#sportMenu > *")].filter((n) => !n.hidden).map((n) => n.dataset.sport || n.textContent.trim()).join(","));
      if (!menu.startsWith("Recent,mtb,ski,hike,All sports,")) throw new Error(`Sport menu reads ${menu}`);
      return `map ${tMap} ms, row ${tRow} ms`;
    }],
    ["Don't show again keeps the row away on the next start", async (page) => {
      await page.waitForSelector("#sportRow:not(.out)", { timeout: 30_000 });
      await page.locator("#sportRow [data-off]").click({ timeout: 4000 });
      const off = await page.evaluate(() => localStorage.getItem("tf:sportRow"));
      if (off !== "false") throw new Error(`tf:sportRow is ${off} after Don't show again`);
      // The next start in a second page of the same phone (same storage): a reload here would cut off this page's map
      // pictures mid-download, which WebKit reports as console errors that aren't the app's.
      const next = await page.context().newPage();
      try {
        await next.goto(SITE + "index.html?sportrow", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await next.waitForSelector("#sportMapBtn", { timeout: 30_000 });
        await wait(2000);
        if (await next.locator("#sportRow").count()) throw new Error("the row came back after Don't show again");
      } finally { await next.close().catch(() => {}); }
      return "";
    }],
    // "What do you do?" (alex 2026-12-12, simpler first minutes): several sports, the first picked is the main one,
    // a picked one tapped again becomes the main one; Continue opens the main one within 2 s and lists the picks first.
    ["Welcome: pick several sports, main first", async (page) => {
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.waitForSelector("dialog.welc[open]", { timeout: 6000 });
      // Hiking is never the season's sport, so Continue has to switch to it.
      for (const s of ["ski", "hike", "hike"]) await page.locator(`dialog.welc [data-sport=${s}]`).click({ timeout: 4000 });
      const main = await page.evaluate(() => document.querySelector("dialog.welc .welc-sports .main")?.dataset.sport);
      if (main !== "hike") throw new Error(`Main is "${main}" after tapping Hiking again, not Hiking`);
      const t0 = Date.now();
      await page.locator("dialog.welc [data-cont]").click({ timeout: 4000 });
      await page.waitForFunction(() => document.body.classList.contains("sport-hike"), null, { timeout: 5000 });
      const t = Date.now() - t0;
      if (t > 2000) throw new Error(`Hiking came ${t} ms after Continue, over 2 s`);
      const rec = await page.evaluate(() => localStorage.getItem("tf:sportRecent"));
      if (rec !== JSON.stringify(["hike", "ski"])) throw new Error(`recent sports are ${rec}, not Hiking then Skiing`);
      await page.locator("dialog.welc [data-skip]").first().click({ timeout: 4000 });
      await page.locator("#sportMapBtn").click({ timeout: 4000 });
      const menu = await page.evaluate(() => [...document.querySelectorAll("#sportMenu > *")].filter((n) => !n.hidden).map((n) => n.dataset.sport || n.textContent.trim()).join(","));
      if (!menu.startsWith("Recent,hike,ski,All sports,")) throw new Error(`Sport menu reads ${menu}`);
      return `Hiking ${t} ms after Continue`;
    }, true],
    // The first answer card (alex 2026-12-12, simpler first minutes): a new device's first opens show the sport's main
    // answer over the plain map, with its source; ✕ closes it for good. Skiing: Avalanche Canada's ratings or its own
    // "no rating" line, never anything else. The map comes first: the card never holds it up.
    ["First answer card shows once the map is up, ✕ closes it for good", async (page) => {
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.waitForSelector("dialog.welc[open]", { timeout: 6000 });
      await page.locator("dialog.welc [data-sport=ski]").click({ timeout: 4000 });
      await page.locator("dialog.welc [data-cont]").click({ timeout: 4000 });
      await page.locator("dialog.welc [data-skip]").first().click({ timeout: 4000 });
      const t0 = Date.now();
      await page.waitForSelector("#fwCard:not([hidden])", { timeout: 12_000 });
      const t = Date.now() - t0, text = (await page.locator("#fwCard").innerText()).replace(/\s+/g, " ");
      if (!/Avalanche forecast today/.test(text) || !/Avalanche Canada|Avalanche Québec|Parks Canada|Japan Avalanche Network/.test(text)) throw new Error(`the Skiing card reads "${text.slice(0, 120)}"`);
      if (/undefined|NaN|null|Invalid Date|\[object/.test(text)) throw new Error(`the card shows "${text.match(/undefined|NaN|null|Invalid Date|\[object/)[0]}"`);
      // A bulletin that ran out while the app stayed open (Fable review 2026-12-12): coming back reads the forecast again,
      // never leaving the old ratings up under "today".
      await page.evaluate(() => { const c = document.getElementById("fwCard"); c.tfUntil = 1; document.dispatchEvent(new Event("visibilitychange")); });
      await page.waitForFunction(() => { const c = document.getElementById("fwCard"); return !c || c.tfUntil !== 1; }, null, { timeout: 12_000 })
        .catch(() => { throw new Error("an expired forecast stayed on the card after the app came back"); });
      await page.waitForSelector("#fwCard:not([hidden])", { timeout: 12_000 });
      await page.locator("#fwCard .fw-x").click({ timeout: 4000 });
      if (await page.locator("#fwCard").count()) throw new Error("✕ didn't close the card");
      const next = await page.context().newPage();
      try {
        await next.goto(SITE + "index.html?sportrow", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await next.waitForSelector("#sportMapBtn", { timeout: 30_000 });
        await wait(5000);
        if (await next.locator("#fwCard:not([hidden])").count()) throw new Error("the card came back after ✕");
      } finally { await next.close().catch(() => {}); }
      return `card ${t} ms after the welcome`;
    }, true],
    // Simpler first minutes, part 4 (alex 2026-12-12): the welcome is two screens (sports, location) with no
    // notifications step; after the first answer card, one short tip at a time in place, gone on a tap, never twice;
    // a new device's Layers starts with Weather and Show on the map folded (a group with a switch on stays open).
    ["Welcome is two screens, then one tip per open; Layers starts folded", async (page) => {
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.waitForSelector("dialog.welc[open]", { timeout: 6000 });
      await page.locator("dialog.welc [data-sport=fish]").click({ timeout: 4000 });
      await page.locator("dialog.welc [data-cont]").click({ timeout: 4000 });
      await page.locator("dialog.welc [data-next]").click({ timeout: 4000 });   // location: Not now
      await wait(500);
      if (await page.locator("dialog.welc[open]").count()) throw new Error(`the welcome still shows "${(await page.locator("dialog.welc h2").innerText()).trim()}" after the location screen`);
      if (await page.locator("#fwCard").count() === 0) await page.waitForSelector("#fwCard:not([hidden])", { timeout: 12_000 }).catch(() => {});
      if (await page.locator("#fwCard").count()) await page.locator("#fwCard .fw-x").click({ timeout: 4000 });
      await page.waitForSelector("#tfTip.on", { timeout: 8000 });
      const tip = (await page.locator("#tfTip").innerText()).trim();
      if (!/^Tap a lake or river/.test(tip)) throw new Error(`the first Fishing tip reads "${tip}"`);
      await page.locator("#sportMapBtn").click({ timeout: 4000 });   // any tap closes it (here: the Sport menu, opened and closed)
      await wait(500);
      if (await page.locator("#tfTip").count()) throw new Error("the tip stayed after a tap");
      await page.locator("#sportMapBtn").click({ timeout: 4000 });
      await page.locator("#layersBtn").click({ timeout: 4000 });
      const folds = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("#layersMenu .lm-fold")].map((b) => [b.dataset.fold, b.getAttribute("aria-expanded")])));
      if (folds.weather !== "false" || folds.more !== "false") throw new Error(`Layers folds read ${JSON.stringify(folds)}, not Weather and Show on the map folded`);
      if (await page.locator("#layersMenu .lm-tilt").isVisible()) throw new Error("Radar, Clouds and Smoke show while Weather is folded");
      await page.locator('#layersMenu .lm-fold[data-fold="weather"]').click({ timeout: 4000 });
      if (!(await page.locator("#layersMenu .lm-tilt").isVisible())) throw new Error("tapping Weather didn't open it");
      const kept = await page.evaluate(() => localStorage.getItem("tf:lmFold"));
      if (!/"weather":1/.test(kept)) throw new Error(`Weather opened isn't remembered (tf:lmFold ${kept})`);
      // The next open: the next tip (Key), never the one already shown.
      const next = await page.context().newPage();
      try {
        await next.goto(SITE + "index.html?sportrow", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await next.waitForSelector("#tfTip.on", { timeout: 15_000 });
        const t2 = (await next.locator("#tfTip").innerText()).trim();
        if (!/^Key:/.test(t2)) throw new Error(`the second open's tip reads "${t2}", not Key`);
      } finally { await next.close().catch(() => {}); }
      return "";
    }, true],
    ["A new device gets the welcome, not the row", async (page) => {
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.locator("dialog.welc [data-skip]").first().click({ timeout: 6000 });   // the welcome closed: still no row after it
      await wait(2000);
      if (await page.locator("#sportRow").count()) throw new Error("the row showed on a brand-new device");
      return "";
    }, true],
  ];
  for (const [name, run, fresh] of cases) {
    const p = await phone(), { page } = p;
    let note = "", time = "";
    try {
      await p.ctx.addInitScript((fresh) => {
        if (fresh) { if (!localStorage.getItem("tf:welcomed")) localStorage.removeItem("tf:todayAuto"); return; }
        if (localStorage.getItem("tf:welcomed")) return;
        localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:sport", JSON.stringify("ski"));
        localStorage.setItem("tf:sportRecent", JSON.stringify(["ski", "hike"]));
        localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99 }));
      }, !!fresh);
      await page.goto(SITE + "index.html?sportrow", { waitUntil: "domcontentloaded", timeout: 60_000 });
      if (!fresh) await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 3000 }).catch(() => {});
      time = await run(page);
    } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
    note = [note, ...p.errors].filter(Boolean).join(" · ");
    const shot = `app-sport-row-${cases.findIndex((c) => c[0] === name) + 1}.png`;
    await page.screenshot({ path: join(OUT, shot) }).catch(() => {});
    await p.ctx.close().catch(() => {});
    results.push({ sport: "app", step: `Sport row: ${name}`, ok: !note, note: note || time, shot });
    console.log(`${note ? "✗" : "✓"} App builds: Sport row: ${name}${note ? "\n    " + note : time ? ` (${time})` : ""}`);
  }
}
// Fonts come from the site itself (vendor/fonts-<version>), never from Google Fonts or another font host: opening a page
// must send nothing to Google (security and privacy check 2026-11-27). Reads the pages, scripts and stylesheets at the
// site's root for a font host, and each font stylesheet a page links from vendor/ for its font files.
async function fontsCheck() {
  const problems = [], HOSTS = /fonts\.(googleapis|gstatic)\.com|use\.typekit\.net|fonts\.bunny\.net/i;
  for (const f of (await readdir(root)).filter((n) => /\.(html|js|css)$/.test(n) && n !== "i18n-fr.js")) {
    const text = await readFile(join(root, f), "utf8");
    if (HOSTS.test(text)) problems.push(`${f} loads fonts from another site`);
    for (const m of text.matchAll(/href="\/?(vendor\/fonts[\w.-]*\/[\w.-]+\.css)"/g)) {
      const css = await readFile(join(root, m[1]), "utf8").catch(() => null);
      if (css == null) { problems.push(`${f}: ${m[1]} is missing`); continue; }
      for (const u of css.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/g))
        if (!(await readFile(join(root, m[1], "..", u[1])).catch(() => null))) problems.push(`${m[1]}: ${u[1]} is missing`);
    }
  }
  results.push({ sport: "app", step: "Fonts come from the site", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: fonts come from the site${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}

// Trail and place names show without emoji or grade marks (alex 2026-11-25, no emoji in the app): clean-names.js cleans
// every text the app reads from its data files and from OpenStreetMap ("Pettifogger 🟢" shows as "Pettifogger"), in the
// browser engine the iPhone app uses. A data file is answered here with names as some mappers write them;
// a file without map names (What's new) stays as it is.
async function namesCheck() {
  const p = await phone(), { page } = p;
  let note = "";
  try {
    await page.route("**/data/names-tfcheck.json", (r) => r.fulfill({ contentType: "application/json",
      body: JSON.stringify({ items: [["Octane \u25C6", 42.7, -80.3, "M"], ["Howie Down \u25C6\u25C6", 42.7, -80.3, "M"]], tags: { name: "Pettifogger \u{1F7E2}", ref: "13\u{1F7E2}" }, other: "Johnny \u2764\uFE0F Harlow", note: "More \u2192 Settings" }) }));
    await page.goto(SITE + "ride.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    // What's new keeps its line-drawing marks: only files with map names are cleaned.
    await page.route("**/data/changelog-tfcheck.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ text: "Hold \u2630 and drag" }) }));
    const kept = await page.evaluate(() => fetch("data/changelog-tfcheck.json").then((r) => r.json()));
    if (kept.text !== "Hold \u2630 and drag") throw new Error(`a file without map names was changed: ${kept.text}`);
    const got = await page.evaluate(() => fetch("data/names-tfcheck.json").then((r) => r.json()));
    const want = { items: [["Octane", 42.7, -80.3, "M"], ["Howie Down", 42.7, -80.3, "M"]], tags: { name: "Pettifogger", ref: "13" }, other: "Johnny Harlow", note: "More \u2192 Settings" };
    if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`read as ${JSON.stringify(got).slice(0, 160)}`);
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step: "Names show without emoji", ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} App builds: names show without emoji${note ? "\n    " + note : ""}`);
}

// A ski tour with a stretch of no GPS (alex 2026-12-04, Flute tour on his iPhone: "Why I see a straight line?"). The note
// that explains the straight dashed line sat below the height chart, out of sight, and the MTB-only "possible new trails"
// box showed under the ski tour. Now the note is right under the map and the box is only under bike rides.
async function gpsGapCheck() {
  const p = await phone(), { page } = p;
  let note = "";
  try {
    await page.goto(SITE + "ride.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.evaluate(() => new Promise((ok, no) => {
      localStorage.setItem("tf:sport", JSON.stringify("ski"));
      const t0 = Date.parse("2026-12-04T19:36:00Z"), pts = [];
      for (let i = 0; i < 40; i++) pts.push([50.03 + i * 0.0004, -122.93, 1800 + i * 5, t0 + i * 20000, 5]);   // skinning, a fix every 20 s
      for (let i = 0; i < 40; i++) pts.push([50.05 + i * 0.0004, -122.93, 2000 - i * 5, t0 + 1800000 + i * 20000, 5]);   // 17 min later, 1.5 km on
      const r = indexedDB.open("trail-finder-rides", 1);
      r.onupgradeneeded = () => { const db = r.result; db.createObjectStore("rides", { keyPath: "id" }); db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId"); db.createObjectStore("current", { keyPath: "id" }); };
      r.onsuccess = () => { const tx = r.result.transaction("rides", "readwrite"); tx.objectStore("rides").put({ id: "ride-gaptest", start: t0, end: pts.at(-1)[3], points: pts, sport: "ski", title: "Morning ski tour", saved: Date.now(), stats: window.tfRideStats.statsOf(pts, t0, pts.at(-1)[3]) }); tx.oncomplete = () => { r.result.close(); ok(); }; tx.onerror = () => no(tx.error); };
      r.onerror = () => no(r.error);
    }));
    await page.goto(SITE + "ride.html#ride/ride-gaptest", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => (document.getElementById("rGaps") || {}).textContent, null, { timeout: 15_000 });
    const got = await page.evaluate(() => {
      const g = document.getElementById("rGaps"), map = document.getElementById("rideMap"), f = document.getElementById("rFinds");
      const mr = map.getBoundingClientRect(), gr = g.getBoundingClientRect();
      return { text: g.textContent, next: map.nextElementSibling === g, gap: Math.round(gr.top - mr.bottom), finds: f.textContent.trim() };
    });
    const bad = [];
    // Weak GPS (±30-75 m, as on a phone with no cell signal) still records a point every 20 s instead of nothing.
    const weak = await page.evaluate(() => { const S = window.tfRideStats, last = [50, -122, 2000, 0, 8]; return !!(S.weakOk && S.weakOk(60, 25000, last) && !S.weakOk(60, 5000, last) && !S.weakOk(150, 25000, last)); });
    if (!weak) bad.push("a weak GPS fix (±60 m) after 25 s without one isn't recorded");
    if (!/straight dashed line/.test(got.text)) bad.push(`the note doesn't explain the straight line: "${got.text.slice(0, 120)}"`);
    if (!got.next || got.gap > 40) bad.push("the note isn't right under the map");
    if (got.finds) bad.push(`"${got.finds.slice(0, 60)}" shows under a ski tour`);
    // MTB review 2026-12-09 (C10): Save your ride / Edit showed its title twice on phones (the top bar and a heading).
    await page.click("#editBtn");
    await page.waitForSelector("#viewSave:not([hidden])", { timeout: 5000 });
    const head = await page.evaluate(() => ({ top: document.getElementById("topH1").dataset.title, h2: document.getElementById("saveHead").getBoundingClientRect().height }));
    if (head.top !== "Edit ski tour") bad.push(`the top bar says "${head.top}", not "Edit ski tour"`);
    if (head.h2 > 2) bad.push("the Edit page shows its title twice (top bar and heading)");
    if (await page.inputValue("#fDesc") === "undefined") bad.push('a ride saved with no description shows "undefined"');
    if (bad.length) throw new Error(bad.join("; "));
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step: "A GPS gap on a ski tour is explained under the map", ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} App builds: a GPS gap on a ski tour is explained under the map${note ? "\n    " + note : ""}`);
}

// Hunting alarms ring with the app closed (Hunting review upgrade, alex 2026-12-06: before, the apps rang them only while
// Trail Finder was open, and pointed to "Add to my calendar"). In the iPhone app (stand-in, with the LocalNotifications
// plugin the apps carry since 2026-12-01), ticking an alarm must set the next days' alarms on the phone itself, say so
// under the alarms, and unticking it must take them off again.
async function huntAlarmsCheck(platform) {
  const p = await phone(), { page } = p;
  let note = "";
  try {
    await p.ctx.addInitScript(appStandIn, { platform, keys: platform === "ios" ? FIRST_FULL.keys : await androidKeys(), admin: false, photos: "sharp" });
    await p.ctx.addInitScript(() => {
      const C = window.Capacitor, ln = (window.__ln = { sched: [], cancel: [] }), rp = C.registerPlugin;
      const LN = { checkPermissions: async () => ({ display: "granted" }), requestPermissions: async () => ({ display: "granted" }),
        schedule: async (o) => { ln.sched.push(o.notifications); }, cancel: async (o) => { ln.cancel.push(o.notifications.map((x) => x.id)); } };
      C.PluginHeaders = [...(C.PluginHeaders || []), { name: "LocalNotifications" }];
      C.registerPlugin = (n) => (n === "LocalNotifications" ? LN : rp(n));
      localStorage.removeItem("tf:huntAlarms"); localStorage.removeItem("tf:huntAlarmIds");
    });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { const el = document.getElementById("sport"); el.value = "hunt"; el.dispatchEvent(new Event("change")); });
    await page.waitForFunction(() => document.body.classList.contains("sport-hunt") && window.tfHunt && window.tfHunt.spot, null, { timeout: 15_000 });
    await page.evaluate(() => window.tfHunt.spot(50.12, -122.95));
    await page.waitForSelector("#hnAlarms", { state: "attached", timeout: 15_000 });
    await page.evaluate(() => { const d = document.getElementById("hnAlarms"); d.open = true; const c = d.querySelector("[data-al=legalStart]"); c.checked = true; c.dispatchEvent(new Event("change")); });
    await page.waitForFunction(() => window.__ln.sched.length > 0, null, { timeout: 8000 }).catch(() => {});
    const r = await page.evaluate(() => ({ sched: window.__ln.sched.at(-1) || [], note: (document.getElementById("hnAlarmNote") || {}).textContent || "" }));
    const now = Date.now(), ids = r.sched.map((x) => x.id);
    if (!r.sched.length) throw new Error("ticking Legal light starts set no alarm on the phone (they ring only while the app is open)");
    if (r.sched.length < 5 || r.sched.length > 8) throw new Error(`${r.sched.length} alarms set for one alarm kind, expected one a day for 7 days`);
    if (r.sched.some((x) => !(new Date(x.schedule.at).getTime() > now) || !/^Legal light starts at \d/.test(x.body) || !Number.isInteger(x.id))) throw new Error(`an alarm on the phone is in the past or reads wrong: "${r.sched[0].body}"`);
    if (new Set(ids).size !== ids.length) throw new Error("two phone alarms share one number (one would replace the other)");
    if (!/even with Trail Finder closed/.test(r.note)) throw new Error(`the alarms don't say they ring with the app closed: "${r.note.slice(0, 120)}"`);
    await page.evaluate(() => { const c = document.querySelector("#hnAlarms [data-al=legalStart]"); c.checked = false; c.dispatchEvent(new Event("change")); });
    await page.waitForFunction((n) => window.__ln.cancel.some((c) => c.length === n), ids.length, { timeout: 8000 }).catch(() => {});
    const off = await page.evaluate((ids) => window.__ln.cancel.some((c) => ids.every((i) => c.includes(i))), ids);
    if (!off) throw new Error("unticking the alarm left its alarms set on the phone");
    await page.waitForFunction(() => !/even with Trail Finder closed/.test((document.getElementById("hnAlarmNote") || {}).textContent || ""), null, { timeout: 5000 }).catch(() => {});
    if (/even with Trail Finder closed/.test(await page.evaluate(() => (document.getElementById("hnAlarmNote") || {}).textContent || ""))) throw new Error("with no alarm ticked, the note still says the phone rings them");
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  const shot = `app-hunt-phone-alarms-${platform}.png`, label = platform === "ios" ? "iPhone" : "Android";
  await page.screenshot({ path: join(OUT, shot) }).catch(() => {});
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step: `${label} app: Hunting alarms ring with the app closed`, ok: !note, note, shot });
  console.log(`${note ? "✗" : "✓"} App builds: ${label} app: Hunting alarms ring with the app closed${note ? "\n    " + note : ""}`);
}
// Every point is a pin in Japan, never a plain dot (alex 2026-12-12, Skiing 3D on the computer near Furano: "why in japan
// i still see dot?", "it is not clear what it is"). The camper stops, the snow depth stations and the huts were round
// coloured dots on the flat map, the website's 3D map and native 3D. Here Skiing at Furano at iPhone size, with stand-in
// camper stops (one of each kind) and a JMA station: every tappable round marker on the map must be a pin (line-icons.js
// tfPinDot: its tfPin html goes to native 3D, its pin3d to the website's 3D map), the website's 3D map must draw them in
// its "pindots" layer with their pictures, and none may be left in its plain "dots" layer.
const JP_VIEW = { lat: 43.36, lon: 142.40 };
async function japanPinsCheck() {
  const step = "Skiing in Japan: camper stops, snow stations and huts are pins, never plain dots";
  const p = await phone(PHONE), { page } = p, problems = [];
  try {
    const kinds = ["m", "sa", "rv", "cs", "o", "f", "l", "d", "fe"];
    const points = kinds.map((c, i) => ({ c, n: `Stop ${i + 1}`, lat: JP_VIEW.lat - 0.012 + (i % 3) * 0.012, lon: JP_VIEW.lon - 0.02 + Math.floor(i / 3) * 0.02 }));
    const json = (r, body) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    await p.ctx.route(/\/jp\/c\/index\.json/, (r) => json(r, { tiles: { t1: { box: [42.5, 141.5, 44, 143.5] } } }));
    await p.ctx.route(/\/jp\/c\/t1\.json/, (r) => json(r, { points, closed: [] }));
    await p.ctx.route(/jma\.go\.jp\/bosai\/amedas\/const\/amedastable\.json/, (r) => json(r, { 12345: { lat: [43, 21.6], lon: [142, 25.2], enName: "Test station" } }));
    await p.ctx.route(/jma\.go\.jp\/bosai\/amedas\/data\/latest_time\.txt/, (r) => r.fulfill({ contentType: "text/plain", headers: { "access-control-allow-origin": "*" }, body: "2026-12-12T10:00:00+09:00" }));
    await p.ctx.route(/jma\.go\.jp\/bosai\/amedas\/data\/map\//, (r) => json(r, { 12345: { snow: [120, 0], snow24h: [15, 0] } }));
    await p.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.setItem("tf:skiLayers2", JSON.stringify(["tour", "hut"])); ["skiShort", "skiMineOff", "skiSnowAdded", "skiParkAdded", "skiGuest", "skiCamsOn", "jpSnow", "skiCamper"].forEach((k) => localStorage.setItem("tf:" + k, "true")); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => document.body.classList.contains("sport-ski") && window.tfLeaflet, null, { timeout: 30_000 });
    await page.keyboard.press("Escape").catch(() => {});
    // Skiing opens its 3D map by itself on a first open: once it's in, it would take the flat map back to its own view
    // (Whistler) if moved before (the run in WebKit, 2026-12-12). So 3D first, then the flat map to Furano, the 3D map
    // flying after it, as a search does (the hut pins check does the same).
    // (.is3d: the 3D map is showing. A tap on 3D while it was still opening by itself closed it again: WebKit run.)
    await page.waitForFunction(() => !!document.querySelector(".is3d"), null, { timeout: 15_000 }).catch(() => {});
    if (!(await page.evaluate(() => !!document.querySelector(".is3d")))) {
      await page.locator("#btn3d").first().click({ timeout: 8000 });
      await page.waitForFunction(() => !!document.querySelector(".is3d"), null, { timeout: 15_000 });
    }
    await page.waitForFunction(() => window.tf3dGl && window.tf3dGl() && window.tf3dGl().loaded() && !window.tf3dGl().isMoving(), null, { timeout: 60_000 });
    await wait(1500);
    await page.evaluate((v) => { window.tfLeaflet.setView([v.lat, v.lon], 13, { animate: false }); }, JP_VIEW);
    await page.waitForFunction((v) => { const g = window.tf3dGl(), c = g.getCenter(); return !g.isMoving() && Math.abs(c.lat - v.lat) < 0.02 && Math.abs(c.lng - v.lon) < 0.02; }, JP_VIEW, { timeout: 20_000 })
      .catch(() => problems.push("the 3D map never followed the flat map to Furano"));
    // The round markers on the map that open something when tapped, in panes that show.
    const marks = () => page.evaluate(() => {
      const map = window.tfLeaflet, out = [];
      map.eachLayer((l) => {
        if (!(l instanceof window.L.CircleMarker) || l instanceof window.L.Circle || l.options.interactive === false || !l.listens("click")) return;
        const pane = (l.options.renderer && l.options.renderer.options.pane) || l.options.pane || "overlayPane", el = map.getPane(pane);
        if (!el || getComputedStyle(el).display === "none") return;
        const at = l.getLatLng();
        out.push({ pane, pin: !!(l.options.pin3d && typeof l.options.tfPin === "string" && /tf-pin/.test(l.options.tfPin)), ll: [at.lng, at.lat] });
      });
      return out;
    });
    await page.waitForFunction(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l instanceof window.L.CircleMarker && /camper|jpsnow/.test((l.options.renderer && l.options.renderer.options.pane) || "")) n++; }); return n >= 10; }, null, { timeout: 20_000 })
      .catch(async () => problems.push(`the stand-in camper stops and snow station never showed on the flat map (it is at ${await page.evaluate(() => { const c = window.tfLeaflet.getCenter(); return `${c.lat.toFixed(2)}, ${c.lng.toFixed(2)} zoom ${window.tfLeaflet.getZoom()}`; })})`));
    const flat = await marks(), plain = flat.filter((m) => !m.pin);
    // A pin's corner opens it too (its square, not a dot's circle): the camper stop's box opens from a tap there.
    const tapped = await page.evaluate(() => {
      let hit = null;
      window.tfLeaflet.eachLayer((l) => { if (!hit && l instanceof window.L.CircleMarker && l.options.pin3d && /camper/.test((l.options.renderer && l.options.renderer.options.pane) || "")) hit = l; });
      if (!hit || !hit._point) return "no camper pin";
      const h = hit.options.side / 2 - 1, corner = hit._point.add([h, h]);
      return hit._containsPoint(corner) ? "" : "a tap on the pin's corner misses it";
    });
    if (tapped) problems.push(`flat map: ${tapped}`);
    const camper = flat.filter((m) => m.pane === "camper").length, snow = flat.filter((m) => m.pane === "jpsnow").length;
    if (camper < 9) problems.push(`flat map: ${camper} of 9 camper stops`);
    if (snow < 1) problems.push("flat map: no snow station");
    if (plain.length) problems.push(`flat map: ${plain.length} plain dots (${[...new Set(plain.map((m) => m.pane))].join(", ")})`);
    // The website's 3D map: the same pins in "pindots", with their pictures, and none of them as a plain dot.
    await page.waitForFunction(() => window.tf3dGl().getSource("pindots"), null, { timeout: 20_000 });
    await page.waitForFunction((n) => { const s = window.tf3dGl().getSource("pindots"), d = s && s.serialize && s.serialize().data; return d && d.features && d.features.length >= n; }, camper + snow, { timeout: 20_000 }).catch(() => {});
    // (the lifts' small end dots are not points: only a dot where a tappable point is counts)
    const g = await page.evaluate(([v, pts]) => {
      const gl = window.tf3dGl(), data = (id) => { const s = gl.getSource(id), d = s && s.serialize && s.serialize().data; return (d && d.features) || []; };
      const pins = data("pindots"), near = (f) => Math.abs(f.geometry.coordinates[1] - v.lat) < 0.2 && Math.abs(f.geometry.coordinates[0] - v.lon) < 0.2;
      const onPoint = (f) => pts.some((q) => Math.abs(q[0] - f.geometry.coordinates[0]) < 1e-5 && Math.abs(q[1] - f.geometry.coordinates[1]) < 1e-5);
      // A hut with its big house pin must not show its small pin too (no doubles on screen).
      const big = [];
      window.tfLeaflet.eachLayer((l) => { const h = l instanceof window.L.Marker && l.options.icon && l.options.icon.options.html; if (h && /sk-hutpin/.test(String(h))) { const a = l.getLatLng(); big.push([a.lng, a.lat]); } });
      // (on the flat map, whose small pins go to both 3D maps: the 3D copy holds only those near the view)
      const at = (q, a) => Math.abs(q[0] - a.lng) < 1e-6 && Math.abs(q[1] - a.lat) < 1e-6;
      let twice = 0;
      window.tfLeaflet.eachLayer((l) => { if (l instanceof window.L.CircleMarker && l.options.pin3d && l.options.pin3d.i === "hut" && l.options.fillOpacity > 0 && big.some((q) => at(q, l.getLatLng()))) twice++; });
      return { pins: pins.filter(near).length, noPic: pins.filter((f) => !gl.hasImage(f.properties.im)).length, dots: data("dots").filter(onPoint).length, layer: !!gl.getLayer("pindots"), big: big.length, twice };
    }, [JP_VIEW, flat.map((m) => m.ll)]);
    if (g.twice) problems.push(`${g.twice} of ${g.big} huts show their small pin under their house pin`);
    if (!g.layer) problems.push("website 3D: no pins layer");
    if (g.pins < camper + snow) problems.push(`website 3D: ${g.pins} pins for ${camper + snow} points`);
    if (g.noPic) problems.push(`website 3D: ${g.noPic} pins with no picture`);
    if (g.dots) problems.push(`website 3D: ${g.dots} points still drawn as plain dots`);
  } catch (e) { problems.push(String(e.message || e).split("\n")[0].slice(0, 160)); }
  finally { await page.screenshot({ path: join(OUT, "ski-japan-pins.png") }).catch(() => {}); await p.ctx.close(); }
  results.push({ sport: "ski", step, ok: !problems.length, note: problems.join(" · "), shot: "ski-japan-pins.png" });
  console.log(`${problems.length ? "✗" : "✓"} Skiing: ${step}${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Pins close together and the snowmobile club's pin (alex 2026-12-13, iPhone native 3D at the Brandywine staging area:
// "I can't click on it and hard to see it from far. When only two icons at almost same location put it side by side if
// their is more you can separate them when we zoom closer"): see scripts/pin-spread-test.mjs. Then the real club pin in
// Skiing's Snowmobile view: a tap must bring the sheet up with the club's card in view (it opened under the sheet left
// down, so the tap seemed to do nothing), and the club pin and the parking webcam beside it must not touch at zoom 12.
const SLED_VIEW = { lat: 50.0612, lon: -123.114 };
async function pinSpreadCheck() {
  const step = "Pins close together: side by side, three or more as one pin, a tap splits them; the club's card comes up";
  const p = await phone(PHONE), { page } = p, problems = [];
  try {
    await p.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.setItem("tf:skiLayers2", JSON.stringify(["snowmobile", "club"])); ["skiShort", "skiMineOff", "skiSnowAdded", "skiParkAdded", "skiGuest", "skiCamsOn", "skiSledZone", "skiCams"].forEach((k) => localStorage.setItem("tf:" + k, "true")); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => document.body.classList.contains("sport-ski") && window.tfLeaflet, null, { timeout: 30_000 });
    await page.keyboard.press("Escape").catch(() => {});
    // The flat map (Skiing opens its 3D map by itself on a first open).
    await page.waitForFunction(() => !!document.querySelector(".is3d"), null, { timeout: 15_000 }).catch(() => {});
    if (await page.evaluate(() => !!document.querySelector(".is3d"))) {
      await page.locator("#btn3d").first().click({ timeout: 8000 });
      await page.waitForFunction(() => !document.querySelector(".is3d"), null, { timeout: 15_000 });
    }
    await page.evaluate((v) => { window.tfLeaflet.setView([v.lat, v.lon], 12, { animate: false }); }, SLED_VIEW);
    await wait(1500);
    problems.push(...pinSpreadProblems(await page.evaluate(pinSpreadProbe)));
    await page.evaluate((v) => { window.tfLeaflet.setView([v.lat, v.lon], 12, { animate: false }); }, SLED_VIEW);
    const club = await page.waitForFunction(() => { let x = null; window.tfLeaflet.eachLayer((l) => { if (!x && l.options && l.options.pin3d && /Brandywine snowmobile/i.test(l.options.title || "")) x = l; }); if (!x) return null; const pt = window.tfLeaflet.latLngToContainerPoint(window.tfPinSpread ? window.tfPinSpread.spot(x) : x.getLatLng()); return { x: pt.x, y: pt.y }; }, null, { timeout: 20_000 })
      .then((h) => h.jsonValue()).catch(() => null);
    if (!club) problems.push("the Powder Mountain club's Brandywine pin never showed in the Snowmobile view");
    else {
      await wait(800);
      problems.push(...(await page.evaluate(pinOverlapProblems, PIN_OVERLAP_ARGS)).map((x) => "at Brandywine, zoom 12: " + x));
      await page.touchscreen.tap(club.x, club.y);
      await wait(1200);
      const card = await page.evaluate(() => { const c = document.getElementById("sbCard"), r = c && c.getBoundingClientRect(); return c ? { hidden: c.hidden, top: r.top, vh: innerHeight } : null; });
      if (!card || card.hidden) problems.push("a tap on the club's pin opened no club card");
      else if (card.top > card.vh * 0.75) problems.push(`a tap on the club's pin left its card under the sheet (top at ${Math.round(card.top)} of ${card.vh} px)`);
    }
  } catch (e) { problems.push(String(e.message || e).split("\n")[0].slice(0, 160)); }
  finally { await page.screenshot({ path: join(OUT, "ski-pins-close.png") }).catch(() => {}); await p.ctx.close(); }
  results.push({ sport: "ski", step, ok: !problems.length, note: problems.join(" · "), shot: "ski-pins-close.png" });
  console.log(`${problems.length ? "✗" : "✓"} Skiing: ${step}${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// A closure is never under another area's colour (alex 2026-12-16, iPhone native 3D in Skiing's Snowmobile view at Mount
// Brew: "where is there blue there? it is not a glacier", "and if it right the red lag over it": the Brew community
// watershed, made after the Mount Brew closure, was drawn over it on the 3D maps). The map comes from the west, so the
// closure is drawn first and the watershed comes into view on a move, as it did for alex; then the closure must be drawn
// after the watershed (3D maps: Leaflet's number; flat map: its canvas), and the Snowmobile closures switch must still
// take every closure off (a closure put back over an area stays in its own layer group).
const BREW = { lat: 50.03, lon: -123.18, west: -123.33, east: -123.02 };   // (west: the watershed well out of the padded view, the closure in it)
async function closureTopCheck() {
  const step = "Snowmobile closures: the Mount Brew closure's red is drawn over the Brew watershed, on the flat and 3D maps";
  const p = await phone(PHONE), { page } = p, problems = [];
  try {
    await p.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.setItem("tf:skiLayers2", JSON.stringify(["snowmobile", "sledzone"])); ["skiShort", "skiMineOff", "skiSnowAdded", "skiParkAdded", "skiGuest", "skiSledZone"].forEach((k) => localStorage.setItem("tf:" + k, "true")); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => document.body.classList.contains("sport-ski") && window.tfLeaflet, null, { timeout: 30_000 });
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForFunction(() => !!document.querySelector(".is3d"), null, { timeout: 15_000 }).catch(() => {});
    if (await page.evaluate(() => !!document.querySelector(".is3d"))) {
      await page.locator("#btn3d").first().click({ timeout: 8000 });
      await page.waitForFunction(() => !document.querySelector(".is3d"), null, { timeout: 15_000 });
    }
    if (!(await page.evaluate(() => !!(window.tfSki && window.tfSki.layerOn && window.tfSki.layerOn("sledzone"))))) problems.push("the Snowmobile closures and watersheds switch didn't come on");
    await page.evaluate((v) => { window.tfLeaflet.setView([v.lat, v.west], 12, { animate: false }); }, BREW);
    await page.waitForFunction(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l instanceof L.Polygon && /Mount Brew.*snowmobiles/.test(String(l.getTooltip && l.getTooltip() ? l.getTooltip().getContent() : ""))) n++; }); return n > 0; }, null, { timeout: 20_000 }).catch(() => problems.push("the Mount Brew closure never showed"));
    // The watershed isn't made yet (else this step can't show the order after a move).
    if (await page.evaluate(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l instanceof L.Polygon && /^#0b7285$/i.test(l.options.fillColor || "") && l.getBounds().contains([50.03, -123.16])) n++; }); return n; })) problems.push("the Brew watershed was on the map before the move: this step must start with it out of view");
    await page.evaluate((v) => { window.tfLeaflet.setView([v.lat, v.lon], 12, { animate: false }); }, BREW);
    await wait(600);
    // The watershed's fill: the cyan area with no tooltip of its own (its edge has the tooltip), over the Brew area.
    const order = await page.evaluate(() => {
      const map = window.tfLeaflet, out = { ws: [], brew: null, eachOrder: [] };
      map.eachLayer((l) => {
        if (!(l instanceof L.Polygon) || l.options.fill === false || !(+l.options.fillOpacity > 0)) return;
        const t = String(l.getTooltip && l.getTooltip() ? l.getTooltip().getContent() : "");
        if (/Mount Brew.*snowmobiles/.test(t)) out.brew = L.stamp(l);
        else if (/^#0b7285$/i.test(l.options.fillColor || "") && l.getBounds().contains([50.03, -123.16])) out.ws.push(L.stamp(l));
        out.eachOrder.push(L.stamp(l));
      });
      return out;
    });
    if (!order.brew) problems.push("no Mount Brew closure area on the map");
    else if (!order.ws.length) problems.push("no Brew watershed area on the map");
    else if (order.ws.some((k) => k > order.brew)) problems.push("the Brew watershed's colour is drawn over the Mount Brew closure on the 3D maps (made after it)");
    problems.push(...(await page.evaluate(closureCoverProblems)));
    // From the east the Brew watershed's box is in view and the Mount Brew closure's isn't: the closure must come with it
    // (the snowmobile film 2026-12-16: in a tilted 3D fly-over the watershed showed alone, teal over closed ground).
    await page.evaluate((v) => { window.tfLeaflet.setView([v.lat, v.east], 12, { animate: false }); }, BREW);
    await wait(600);
    const east = await page.evaluate(() => { const o = { ws: 0, brew: 0 }; window.tfLeaflet.eachLayer((l) => { if (!(l instanceof L.Polygon)) return; const t = String(l.getTooltip && l.getTooltip() ? l.getTooltip().getContent() : ""); if (/Mount Brew.*snowmobiles/.test(t)) o.brew++; else if (/^#0b7285$/i.test(l.options.fillColor || "") && l.getBounds().contains([50.03, -123.13])) o.ws++; }); return o; });
    if (!east.ws) problems.push("from the east, the Brew watershed wasn't on the map (this check needs it)");
    else if (!east.brew) problems.push("the Brew watershed was drawn without the Mount Brew closure it overlaps (its colour alone over closed ground)");
    // Stand-ins (reviews 2026-12-16): a small closure inside a big one stays over it when an area comes in over the big
    // one only (Rogers Pass's special closures); a closure group put back on the map goes over areas made meanwhile.
    problems.push(...(await page.evaluate(async () => {
      const map = window.tfLeaflet, c = map.getCenter(), d = 0.01, box = (x0, y0, x1, y1) => [[c.lat + y0 * d, c.lng + x0 * d], [c.lat + y0 * d, c.lng + x1 * d], [c.lat + y1 * d, c.lng + x1 * d], [c.lat + y1 * d, c.lng + x0 * d]];
      const tick = () => new Promise((r) => setTimeout(r, 30)), out = [], g = L.layerGroup().addTo(map), o = L.layerGroup().addTo(map);
      const big = L.polygon(box(-5, -5, 5, 5), { fillOpacity: 0.2, closure: true }), small = L.polygon(box(1, 1, 2, 2), { fillOpacity: 0.2, closure: true });
      g.addLayer(big); g.addLayer(small); await tick();
      o.addLayer(L.polygon(box(-8, -4, -4, -3), { fillOpacity: 0.1 })); await tick();
      if (L.stamp(big) < L.stamp(o.getLayers()[0])) out.push("a closure stayed under an area made after it");
      if (L.stamp(small) < L.stamp(big)) out.push("a small closure inside a big one went under it when the big one was put on top");
      // A closure already over every area is never taken off and put back again as more areas come into view (alex
      // 2026-12-16, build 369: "the winter map lag more than before"; glaciers, parks and watersheds arriving on most pans
      // in Skiing moved every closure they overlapped, 148 moves in 10 pans at Whistler, and each went to native 3D again).
      // One sharing its canvas with a newer area is only brought to the front there (the flat map).
      let readds = 0; const cnt = (e) => { if (e.layer === big) readds++; }; map.on("layeradd", cnt);
      for (let i = 0; i < 5; i++) { o.addLayer(L.polygon(box(-8 + i, -4, -4 + i, -3), { fillOpacity: 0.1 })); await tick(); }
      map.off("layeradd", cnt);
      if (readds) out.push(`a closure already over every area was taken off and put back ${readds}x as areas came into view`);
      const r = L.canvas().addTo(map), shared = L.polygon(box(-4, 2, 4, 4), { renderer: r, fillOpacity: 0.2, closure: true });
      g.addLayer(shared); o.addLayer(L.polygon(box(-8, -8, 8, 8), { fillOpacity: 0.1 })); await tick();
      const k0 = L.stamp(shared); readds = 0;
      const cnt2 = (e) => { if (e.layer === shared) readds++; }; map.on("layeradd", cnt2);
      const area = L.polygon(box(-6, 1, 6, 5), { renderer: r, fillOpacity: 0.1 }); o.addLayer(area); await tick();
      map.off("layeradd", cnt2);
      if (readds) out.push(`a closure sharing its canvas with a new area was taken off and put back (${readds}x) instead of brought to the front`);
      if (L.stamp(shared) !== k0) out.push("a closure already over every area got a new number when an area came into its canvas");
      let first = null; for (let x = r._drawFirst; x; x = x.next) if (x.layer === shared || x.layer === area) { first = x.layer; break; }
      if (first !== area) out.push("an area added to a closure's own canvas is drawn over the closure on the flat map");
      g.removeLayer(shared); o.removeLayer(area); map.removeLayer(r);
      // Closures keep their order among themselves (Fable review 2026-12-16): one that comes after a closure already moved
      // over the areas still draws over it, and a closure moved over a newer area takes the closures over it along.
      const z = L.polygon(box(-2, -2, 0, 0), { fillOpacity: 0.2, closure: true }); g.addLayer(z); await tick();
      if (L.stamp(z) < L.stamp(big)) out.push("a closure that came after one already moved over the areas is drawn under it in 3D");
      const lo = L.polygon(box(10, 10, 14, 14), { fillOpacity: 0.2, closure: true }); g.addLayer(lo); await tick();
      const hi = L.polygon(box(11, 11, 13, 13), { fillOpacity: 0.2, closure: true }); g.addLayer(hi);
      o.addLayer(L.polygon(box(12, 12, 16, 16), { fillOpacity: 0.1 })); await tick();   // over hi only: hi goes over it
      o.addLayer(L.polygon(box(9, 9, 10.5, 10.5), { fillOpacity: 0.1 })); await tick();   // over lo only: lo goes over it, hi with it
      if (!(L.stamp(hi) > L.stamp(lo))) out.push("a closure moved over a new area went over the closure that was drawn over it (their order turned around in 3D)");
      g.removeLayer(z); g.removeLayer(lo); g.removeLayer(hi);
      const late = L.polygon(box(-3, -3, 3, 3), { fillOpacity: 0.1 });
      map.removeLayer(g); o.addLayer(late); await tick(); g.addTo(map); await tick();
      if (L.stamp(big) < L.stamp(late)) out.push("a closure turned back on stayed under an area made while it was off");
      g.removeLayer(big); if (map.hasLayer(big)) out.push("a closure put back on top can't be taken off by its own group");
      map.removeLayer(g); map.removeLayer(o);
      return out;
    })));
    // The switch still takes every closure off, the ones put back over an area included.
    const left = await page.evaluate(async () => {
      const sw = document.querySelector('input.sk-sw[data-k="sledzone"]');
      if (!sw) return -2;
      sw.checked = false; sw.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 400));
      if (window.tfSki && window.tfSki.layerOn && window.tfSki.layerOn("sledzone")) return -1;
      let n = 0; window.tfLeaflet.eachLayer((l) => { if (l instanceof L.Polygon && /closed to snowmobiles|snowmobiles only/i.test(String(l.getTooltip && l.getTooltip() ? l.getTooltip().getContent() : ""))) n++; });
      return n;
    });
    if (left === -2) problems.push("no Snowmobile closures switch in Layers");
    else if (left === -1) problems.push("the Snowmobile closures switch didn't go off");
    else if (left > 0) problems.push(`with the Snowmobile closures switch off, ${left} closure areas stayed on the map`);
  } catch (e) { problems.push(String(e.message || e).split("\n")[0].slice(0, 160)); }
  finally { await page.screenshot({ path: join(OUT, "ski-closure-top.png") }).catch(() => {}); await p.ctx.close(); }
  results.push({ sport: "ski", step, ok: !problems.length, note: problems.join(" · "), shot: "ski-closure-top.png" });
  console.log(`${problems.length ? "✗" : "✓"} Skiing: ${step}${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// Every Layers switch on then off leaves every other switch as it was (alex 2026-12-18, Skiing: "I activated that
// feature and when i turned it of all the close area desapeared", then "check if it does the same with the other feature
// too"): each sport opens on a new device (its first-open set), each switch that is off is tapped on, then off, and the
// sport must still be at its first-open set (closures and every other layer back on). In a page of its own per sport: a
// switch such as My rides also opens a page, which the sport's other steps must not inherit.
async function switchSweepCheck() {
  const step = "Every Layers switch on then off leaves the others as they were";
  for (const sport of ["mtb", "ski", "hike", "fish", "hunt", "moto"].filter((x) => SPORTS.includes(x))) {
    const p = await phone(PHONE), { page } = p, problems = [];
    try {
      await p.ctx.addInitScript((sp) => { try { if (sessionStorage.getItem("sw")) return; sessionStorage.setItem("sw", "1"); localStorage.setItem("tf:sport", JSON.stringify(sp)); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} }, sport);
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction((sp) => document.body.classList.contains("sport-" + sp) && window.tfLayersDefault && window.tfLayersDefault.switches().length > 4, sport, { timeout: 30_000 });
      await page.keyboard.press("Escape").catch(() => {});
      await wait(2500);   // the sport's own switches settle
      problems.push(...(await page.evaluate(async () => {
        const D = window.tfLayersDefault, out = [], pause = (ms) => new Promise((r) => setTimeout(r, ms));
        if (D.diff().length) { D.apply(); await pause(500); }
        if (D.diff().length) return [`not at the first-open set to start with: ${D.diff().join(", ")}`];
        const keys = D.switches().filter((x) => (x.tagName === "INPUT" ? !x.checked : x.getAttribute("aria-pressed") !== "true")).map(D.keyOf);
        if (keys.length < 4) out.push(`only ${keys.length} switches found to try`);
        for (const k of keys) {
          const find = () => D.switches().find((y) => D.keyOf(y) === k);
          const x = find(); if (!x) continue;
          x.click(); await pause(150);
          const y = find(); if (y) y.click();
          await pause(150);
          const left = D.diff();
          if (left.length) { out.push(`${k} on then off changed: ${left.join(", ")}`); D.apply(); await pause(150); }
        }
        return out;
      })));
    } catch (e) { problems.push(String(e.message || e).split("\n")[0].slice(0, 160)); }
    finally { await p.ctx.close(); }
    results.push({ sport, step, ok: !problems.length, note: problems.slice(0, 4).join(" · "), shot: "" });
    console.log(`${problems.length ? "✗" : "✓"} ${NAMES[sport] || sport}: ${step}${problems.length ? "\n    " + problems.slice(0, 4).join("\n    ") : ""}`);
  }
}
// The layers a ground colour turned off come back, even when the colour went off some other way or the page closed in
// between (alex 2026-12-18, computer 3D Skiing: "I activated that feature and when i turned it of all the close area
// desapeared", New snow and rain on then off; the Snowmobile tile stayed off). A list kept with no ground colour on was
// thrown away when the page opened, leaving Snowmobile closures off for good. Here a device opens in that state: the
// closures, Snowmobile trails and Webcams it held must be back on, closures drawn. Then New snow on then off, and
// Avalanche risk on then off, must leave every switch as it was.
async function quietBackCheck() {
  const step = "Snowmobile closures come back after a ground colour goes off, also when the page closed in between";
  const p = await phone(PHONE), { page } = p, problems = [];
  try {
    await p.ctx.addInitScript(() => { try {
      if (sessionStorage.getItem("qb")) return; sessionStorage.setItem("qb", "1");
      localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.setItem("tf:skiLayers2", JSON.stringify(["glacier"])); localStorage.setItem("tf:avy", "false");
      localStorage.setItem("tf:skiCams", "false");
      localStorage.setItem("tf:skiQuietWas", JSON.stringify({ keys: ["snowmobile", "sledzone"], btns: ["camsBtn"] }));
      ["skiShort", "skiMineOff", "skiSnowAdded", "skiParkAdded", "skiGuest", "skiSledZone", "skiGlacier", "skiCamsOn"].forEach((k) => localStorage.setItem("tf:" + k, "true"));
      localStorage.setItem("sb-test-auth-token", "{}"); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() }));
    } catch {} });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => document.body.classList.contains("sport-ski") && window.tfLeaflet && window.tfSki && window.tfSledZones, null, { timeout: 30_000 });
    await page.keyboard.press("Escape").catch(() => {});
    await page.waitForFunction(() => !!document.querySelector(".is3d"), null, { timeout: 15_000 }).catch(() => {});
    if (await page.evaluate(() => !!document.querySelector(".is3d"))) {
      await page.locator("#btn3d").first().click({ timeout: 8000 });
      await page.waitForFunction(() => !document.querySelector(".is3d"), null, { timeout: 15_000 });
    }
    await page.waitForFunction(() => { const b = document.getElementById("camsBtn"); return b && b.getAttribute("aria-pressed") === "true"; }, null, { timeout: 8000 }).catch(() => {});
    const st = () => page.evaluate(() => ({ sz: window.tfSki.layerOn("sledzone"), sled: window.tfSki.layerOn("snowmobile"), cams: (document.getElementById("camsBtn") || {}).getAttribute?.("aria-pressed") === "true", quiet: localStorage.getItem("tf:skiQuietWas") }));
    const a = await st();
    if (!a.sz) problems.push("opening with a kept list and no ground colour on left Snowmobile closures off");
    if (!a.sled) problems.push("opening with a kept list and no ground colour on left Snowmobile trails off");
    if (!a.cams) problems.push("opening with a kept list and no ground colour on left Webcams off");
    if (a.quiet && a.quiet !== "null") problems.push(`the kept list stayed after it was put back: ${a.quiet}`);
    await page.evaluate((v) => { window.tfLeaflet.setView([v.lat, v.lon], 12, { animate: false }); }, BREW);
    await page.evaluate(() => window.tfSledZones.loadAll && window.tfSledZones.loadAll()).catch(() => {});
    const drawn = () => page.evaluate(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l instanceof L.Polygon && /closed to snowmobiles|snowmobiles only/i.test(String(l.getTooltip && l.getTooltip() ? l.getTooltip().getContent() : ""))) n++; }); return n; });
    await page.waitForFunction(() => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l instanceof L.Polygon && /closed to snowmobiles/i.test(String(l.getTooltip && l.getTooltip() ? l.getTooltip().getContent() : ""))) n++; }); return n > 0; }, null, { timeout: 15_000 }).catch(() => {});
    if (!(await drawn())) problems.push("no snowmobile closure drawn at Mount Brew after the list was put back");
    // New snow and rain, then Avalanche risk: on, then off, as a rider taps them.
    for (const [name, on] of [["New snow and rain", () => { const x = document.querySelector('.lm-ski input.sk-sw[data-k="fresh"]'); x.checked = !x.checked; x.dispatchEvent(new Event("change", { bubbles: true })); }],
      ["Avalanche risk", () => document.getElementById("avyBtn").click()]]) {
      await page.evaluate(on); await wait(400);
      const mid = await st();
      if (mid.sz) problems.push(`${name} on left the other layers on (one ground colour shows alone)`);
      await page.evaluate(on); await wait(600);
      const b = await st();
      if (!b.sz || !b.sled || !b.cams) problems.push(`after ${name} on then off: ${[!b.sz && "Snowmobile closures", !b.sled && "Snowmobile trails", !b.cams && "Webcams"].filter(Boolean).join(", ")} stayed off`);
      if (!(await drawn())) problems.push(`after ${name} on then off, no snowmobile closure is drawn`);
    }
  } catch (e) { problems.push(String(e.message || e).split("\n")[0].slice(0, 160)); }
  finally { await page.screenshot({ path: join(OUT, "ski-quiet-back.png") }).catch(() => {}); await p.ctx.close(); }
  results.push({ sport: "ski", step, ok: !problems.length, note: problems.join(" · "), shot: "ski-quiet-back.png" });
  console.log(`${problems.length ? "✗" : "✓"} Skiing: ${step}${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}
// The same huts on the computer and the phones (alex 2026-12-10, Skiing 3D at Rogers Pass: "some cabin dont show on my
// computer but on my phone yes", then "Make sure we see the same info on both all the time"). The house pins were drawn
// for the flat map's box under the 3D map, which follows only the middle of a tilted view: Sorcerer, Sunrise and Vista
// Lodge sat on the ground in view with no pin, on the computer and in native 3D alike. Here one tilted view at Rogers Pass,
// at iPhone size: on the website's 3D map reached as a search reaches it (the flat map moves, the 3D map flies there and
// tilts by itself, no move by hand), then in native 3D (the app's stand-in) told the same camera. Every named hut on the
// ground in view must have its pin on both (index.html tfSeenOf), and both must show the same huts.
const HUT_VIEW = { lat: 51.30, lon: -117.52, pitch: 65, bearing: 0 };
async function hutParityCheck() {
  const step = "Website and iPhone app: the same hut pins on the 3D map, all the way to the far ground";
  // The named huts on the ground a camera shows on a w x h map (unnamed ones carry their kind as their name).
  const huts = (page, cam, size) => page.evaluate(async ([cam, size]) => {
    const all = await window.tfSki.near([cam.lat, cam.lon], 150), seen = window.tfSeenOf(cam, size[0], size[1]);
    return [...new Set(all.huts.filter((h) => h.name && h.name !== "Hut" && seen.contains([h.lat, h.lon])).map((h) => h.name))];
  }, [cam, size]);
  const prep = () => { try { localStorage.setItem("tf:skiLayers2", JSON.stringify(["tour", "hut"])); ["skiShort", "skiMineOff", "skiSnowAdded", "skiParkAdded", "skiGuest", "skiCamsOn"].forEach((k) => localStorage.setItem("tf:" + k, "true")); localStorage.setItem("sb-test-auth-token", "{}"); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} };
  const seen = {}, want = {}, problems = [];
  let cam = null;
  for (const kind of ["web", "iosu"]) {
    const p = await phone(PHONE), { page } = p;
    try {
      await p.ctx.addInitScript(appStandIn, { platform: kind === "web" ? null : "ios", keys: kind === "web" ? null : [...(await iosKeys())], admin: false, photos: "sharp" });
      await p.ctx.addInitScript(prep);
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => document.body.classList.contains("sport-ski") && window.tfSki && window.tfSeenOf, null, { timeout: 30_000 });
      await page.keyboard.press("Escape").catch(() => {});   // anything shown on a first open
      if (kind === "web") {
        if (!(await page.evaluate(() => !!(window.tf3dGl && window.tf3dGl())))) await page.locator("#btn3d").first().click({ timeout: 8000 });
        await page.waitForFunction(() => window.tf3dGl && window.tf3dGl() && window.tf3dGl().loaded() && !window.tf3dGl().isMoving(), null, { timeout: 60_000 });
        await wait(1500);
        // As a search: the flat map goes there, the 3D map flies after it; then it tilts by itself.
        await page.evaluate((v) => { window.tfLeaflet.setView([v.lat, v.lon], 12, { animate: false }); }, HUT_VIEW);
        await page.waitForFunction((v) => { const g = window.tf3dGl(), c = g.getCenter(); return !g.isMoving() && Math.abs(c.lat - v.lat) < 0.01 && Math.abs(c.lng - v.lon) < 0.01; }, HUT_VIEW, { timeout: 20_000 });
        await wait(4000);   // the huts there are in and drawn (flat box) before the tilt
        await page.evaluate((v) => { window.tf3dGl().easeTo({ pitch: v.pitch, bearing: v.bearing, duration: 300 }); }, HUT_VIEW);
        await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 10_000 });
        const r = await page.evaluate(() => { const g = window.tf3dGl(), c = g.getCenter(), cv = g.getCanvas(); return { cam: { lat: c.lat, lon: c.lng, zoom: g.getZoom(), pitch: g.getPitch(), bearing: g.getBearing() }, size: [cv.clientWidth, cv.clientHeight] }; });
        cam = r.cam;
        want.web = await huts(page, cam, r.size);
        await page.waitForFunction((n) => new Set([...document.querySelectorAll(".sk-hutgl")].map((e) => e.title)).size >= n.length && n.every((x) => [...document.querySelectorAll(".sk-hutgl")].some((e) => e.title === x)), want.web, { timeout: 15_000 }).catch(() => {});
        seen.web = await page.evaluate(() => [...document.querySelectorAll(".sk-hutgl")].map((e) => e.title));
      } else {
        if (!cam) throw new Error("no view from the website's run to compare with");
        await page.waitForFunction(() => window.tfNative && window.tfNative.has && window.tfNative.has("flat"), null, { timeout: 15_000 });
        await wait(1500);
        // 3D: native 3D, tipped up in place (or opened)
        await page.locator("#btn3d").first().click({ timeout: 8000 });
        await page.waitForFunction(() => window.__tm.opens.length > 0, null, { timeout: 8000 });
        await wait(500);
        // The native map at the website's view: it says where it is ("moved"), and the page sends its pins.
        const l0 = await page.evaluate(() => (window.__tm.layers || []).length);
        await page.evaluate((v) => window.__tm.fire("moved", { ...v, hand: true }), cam);
        await page.waitForFunction((a) => (window.__tm.layers || []).slice(a).some((x) => x.key === "pins"), l0, { timeout: 15_000 }).catch(() => {});
        await wait(1500);
        want.ios = await huts(page, cam, await page.evaluate(() => [innerWidth, innerHeight]));
        seen.ios = await page.evaluate(() => { const l = (window.__tm.layers || []).filter((x) => x.key === "pins").pop(); try { return JSON.parse(l.data).features.filter((f) => f.properties.k === "hut").map((f) => f.properties.n); } catch { return []; } });
      }
    } catch (e) { problems.push(`${kind === "web" ? "website" : "iPhone app"}: ${String(e.message || e).split("\n")[0].slice(0, 160)}`); }
    finally { await page.screenshot({ path: join(OUT, `app-huts-${kind}.png`) }).catch(() => {}); await p.ctx.close(); }
  }
  for (const [k, label] of [["web", "the website's 3D map"], ["ios", "native 3D"]]) {
    if (!want[k]) continue;
    if (!want[k].length) { problems.push(`no named huts in view at Rogers Pass on ${label} (ski data missing?)`); continue; }
    const miss = want[k].filter((n) => !(seen[k] || []).includes(n));
    if (miss.length) problems.push(`${label} has no pin for ${miss.length} of ${want[k].length} huts in view: ${miss.slice(0, 6).join(", ")}`);
  }
  // The same named huts in view on both (the same view on the same size of screen).
  if (want.web && want.ios) {
    const both = [...new Set([...want.web, ...want.ios])], a = new Set(seen.web || []), b = new Set(seen.ios || []);
    const onlyWeb = both.filter((n) => a.has(n) && !b.has(n)), onlyIos = both.filter((n) => b.has(n) && !a.has(n));
    if (onlyWeb.length || onlyIos.length) problems.push(`different huts: website only ${onlyWeb.slice(0, 4).join(", ") || "none"}; iPhone only ${onlyIos.slice(0, 4).join(", ") || "none"}`);
  }
  results.push({ sport: "app", step, ok: !problems.length, note: problems.join(" · "), shot: "app-huts-web.png" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: ${step}${problems.length ? "\n    " + problems.join("\n    ") : ` (${(want.web || []).length} huts)`}`);
}
// A chip with a line icon and words on native 3D (alex 2026-12-13, iPhone native 3D over Whistler: "Peak to Peak look
// weird"): a resort's slackcountry chip ("⛷ Whistler Blackcomb · 25 lines", its skier emoji drawn as a line icon) went to
// the phone as an empty pink oval as wide as the chip, with only the skier in it (native-pins.js look() kept the icon and
// dropped the words). Its picture must carry its words, in a pill.
async function nativeChipCheck() {
  const step = "iPhone app: a pin chip with words (a resort's slackcountry chip) keeps its words in native 3D";
  const p = await phone(PHONE), { page } = p;
  let note = "";
  try {
    await p.ctx.addInitScript(appStandIn, { platform: "ios", keys: [...(await iosKeys())], admin: false, photos: "sharp" });
    await p.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => window.tfNativePinLook, null, { timeout: 30_000 });
    const r = await page.evaluate(async () => {
      const box = document.createElement("div");
      box.className = "leaflet-marker-icon"; box.style.cssText = "position:absolute;left:10px;top:200px";
      // The chip as the flat map shows it: the skier emoji already drawn as a line icon, and the chip's own look written on it
      // (slackcountry.js adds its style only once Skiing's slackcountry layer loads, which the CI run may not have reached).
      box.innerHTML = '<span class="sc-resort" style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:999px;background:#2f6fb5;color:#fff;border:1.5px solid #fff;font:700 10px/1.2 system-ui,sans-serif;white-space:nowrap">'
        + '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="5" r="2"/><path d="M4 20l16-6M9 9l4 3-2 5"/></svg> Whistler Blackcomb · 25 lines</span>';
      document.body.append(box);
      await new Promise((ok) => setTimeout(ok, 50));
      const o = window.tfNativePinLook(box);
      // Pins with a badge (a webcam count, a tag, a saved point's "+2") stay plain icon pins: their badge is no chip's words
      // (Fable's second look at this fix, 2026-12-13: they were drawn with the badge as words spilling out of the pin).
      const badges = [window.tfPin && window.tfPin("camera", { n: 3 }), window.tfPin && window.tfPin("camera", { tag: "Book" }), '<div class="sp-pin"><span>' + '<svg width="16" height="16" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/></svg>' + "</span><i>+2</i></div>"]
        .filter(Boolean).map((html) => { box.innerHTML = html; const b = window.tfNativePinLook(box); return b && b.label ? `"${b.label}"` : ""; }).filter(Boolean);
      box.remove();
      return o ? { svg: !!o.svg, label: o.label || "", text: o.text || "", round: o.round, w: o.w, h: o.h, badges } : null;
    });
    if (!r) note = "the chip had no picture of its own";
    else if (r.badges.length) note = `a pin's badge was drawn as words in native 3D: ${r.badges.join(", ")}`;
    else if (!/Whistler Blackcomb/.test(r.label || r.text)) note = `the chip's picture dropped its words (icon: ${r.svg}, words: "${r.label || r.text}", ${r.w} x ${r.h} px, ${r.round ? "an oval" : "a box"})`;
    else if (r.round) note = "the chip is drawn as an oval, not a pill";
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 160); }
  finally { await p.ctx.close(); }
  results.push({ sport: "app", step, ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} App builds: ${step}${note ? "\n    " + note : ""}`);
}
// Fable's Hunting bug hunt (2026-12-10). A1: once Find me had saved a place, the phone alarms stayed on it for good: a
// hunter at another spot got that place's light times (Vancouver's at Fort St. John, 28 min early). A2: the alarm text was
// written with today's clock offset, so after the Nov 1 clock change "Legal light ends at 6:33 p.m." meant 5:33. Here a
// phone in Ontario on Oct 30 with Vancouver saved as the alarm place: the alarms must be the Ontario spot's, and every text
// must name the hour the phone's clock shows on that day.
async function huntAlarmClockCheck() {
  // The phone is on Vancouver time and the spot is in Ontario: the texts must follow the spot's own zone (from the
  // weather answer, a stand-in here), clock change included.
  const p = await phone({ ...PHONE, timezoneId: "America/Vancouver" }), { page } = p;
  let note = "";
  try {
    await page.clock.install({ time: new Date("2026-10-30T10:00:00-04:00") });
    await page.clock.resume();
    const hours = Array.from({ length: 13 }, (_, i) => `2026-10-30T${String(10 + i).padStart(2, "0")}:00`), h = (v) => hours.map(() => v);
    await page.route(/api\.open-meteo\.com/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({
      latitude: 44.05, longitude: -79.2, timezone: "America/Toronto", timezone_abbreviation: "EDT", utc_offset_seconds: -14400,
      current: { time: "2026-10-30T10:00", temperature_2m: 6, apparent_temperature: 4, precipitation: 0, weather_code: 1, wind_speed_10m: 6, wind_direction_10m: 200, wind_gusts_10m: 12, cloud_cover: 30 },
      hourly: { time: hours, temperature_2m: h(6), precipitation_probability: h(10), wind_speed_10m: h(6), wind_direction_10m: h(200), wind_gusts_10m: h(12), weather_code: h(1) } }) }));
    await p.ctx.addInitScript(appStandIn, { platform: "ios", keys: FIRST_FULL.keys, admin: false, photos: "sharp" });
    await p.ctx.addInitScript(() => {
      const C = window.Capacitor, ln = (window.__ln = { sched: [] }), rp = C.registerPlugin;
      const LN = { checkPermissions: async () => ({ display: "granted" }), requestPermissions: async () => ({ display: "granted" }),
        schedule: async (o) => { ln.sched.push(o.notifications); }, cancel: async () => {} };
      C.PluginHeaders = [...(C.PluginHeaders || []), { name: "LocalNotifications" }];
      C.registerPlugin = (n) => (n === "LocalNotifications" ? LN : rp(n));
      localStorage.setItem("tf:huntAlarms", JSON.stringify({ on: { legalEnd: true }, before: 15, at: { lat: 49.28, lon: -123.12 } }));
      localStorage.removeItem("tf:huntAlarmIds");
    });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { const el = document.getElementById("sport"); el.value = "hunt"; el.dispatchEvent(new Event("change")); });
    await page.waitForFunction(() => document.body.classList.contains("sport-hunt") && window.tfHunt && window.tfHunt.spot, null, { timeout: 15_000 });
    await page.evaluate(() => window.tfHunt.spot(44.05, -79.2));   // north of Toronto, Ontario
    // The Ontario spot's evening alarm rings about 3 p.m. on the Vancouver clock (Vancouver's own: about 6 p.m.).
    const ont = () => (window.__ln.sched.filter((l) => l.length && Math.abs(new Date(l[0].schedule.at).getHours() - 15) <= 1).at(-1) || [])
      .map((x) => ({ body: x.body, shown: new Date(new Date(x.schedule.at).valueOf() + 15 * 60000).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" }) }));
    await page.waitForFunction((f) => (0, eval)(f)().length > 0, `(${ont})`, { timeout: 12_000 })
      .catch(() => { throw new Error("the phone alarms stayed on the saved place (Vancouver) after the spot moved to Ontario"); });
    // The spot's weather (its time zone) comes in after the first set: the alarms are set again with it.
    await page.waitForFunction((f) => { const l = (0, eval)(f)(); return l.length >= 5 && l.every((x) => x.body.includes(`at ${x.shown}`)); }, `(${ont})`, { timeout: 12_000 }).catch(() => {});
    const list = await page.evaluate((f) => (0, eval)(f)(), `(${ont})`);
    const bad = list.filter((x) => !x.body.includes(`at ${x.shown}`));
    if (bad.length) throw new Error(`${bad.length} of ${list.length} alarm texts name another hour than the spot's clock, e.g. "${bad[0].body}" for ${bad[0].shown}`);
    if (list.length < 5) throw new Error(`only ${list.length} alarms set for 7 days`);
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step: "iPhone app: Hunting alarms follow the spot and the clock change", ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} App builds: iPhone app: Hunting alarms follow the spot and the clock change${note ? "\n    " + note : ""}`);
}
// ---- Fable Hunting bug hunt pass 2 (2026-12-14): trips ----
// H3: a hunting trip's "Each day" legal light was written with one clock offset (today's, from the forecast) for every
// day: an Ontario trip Oct 30 - Nov 3, 2026 planned on Oct 28 read "7:18 a.m." on Nov 1-3 for 6:18 (the clocks go back
// Nov 1). Here that trip on a phone set to Vancouver time, with a stand-in forecast naming the camp's time zone: each
// day's legal light must be the hour a clock at camp shows on that day.
async function huntTripClockCheck() {
  const step = "Hunting trip: each day's legal light follows the clock change";
  const p = await phone({ ...PHONE, timezoneId: "America/Vancouver" }), { page } = p;
  let note = "";
  try {
    await page.clock.install({ time: new Date("2026-10-28T10:00:00-04:00") });
    await page.clock.resume();
    const days = Array.from({ length: 16 }, (_, i) => new Date(Date.UTC(2026, 9, 28 + i)).toISOString().slice(0, 10)), d = (v) => days.map(() => v);
    await page.route(/api\.open-meteo\.com/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({
      latitude: 45.3, longitude: -77.5, timezone: "America/Toronto", timezone_abbreviation: "EDT", utc_offset_seconds: -14400,
      daily: { time: days, weather_code: d(1), temperature_2m_max: d(8), temperature_2m_min: d(1), precipitation_sum: d(0), snowfall_sum: d(0), wind_speed_10m_max: d(12), wind_gusts_10m_max: d(20), wind_direction_10m_dominant: d(270) } }) }));
    await p.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("hunt")); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => document.body.classList.contains("sport-hunt") && window.tfTrips && window.tfTrips.hunt && window.tfHunt && window.tfHunt.trip, null, { timeout: 30_000 });
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { const T = window.tfTrips.hunt, t = T.newTrip(); t.name = "Clock change camp"; t.hut = { lat: 45.3, lon: -77.5, name: "Camp" }; t.date = "2026-10-30"; t.nights = 4; T.start(t); });
    await page.waitForFunction(() => document.querySelectorAll("#hnTrip .ht-days li .ht-light").length === 5 && /Checked/.test(document.querySelector("#hnTrip .ht-days + p").textContent), null, { timeout: 15_000 });
    const got = await page.evaluate(() => {
      const sky = window.tfHunt.trip.skyOn, fmt = (x) => new Date(x).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" });
      return [...document.querySelectorAll("#hnTrip .ht-days li")].map((li, i) => {
        const date = ["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02", "2026-11-03"][i], s = sky(45.3, -77.5, date, -4 * 3600000);
        return { date, text: li.querySelector(".ht-light").textContent, want: `Legal light ${fmt(s.rise - 30 * 60000)} to ${fmt(s.set.valueOf() + 30 * 60000)}` };
      });
    });
    const bad = got.filter((x) => !x.text.startsWith(x.want));
    if (bad.length) throw new Error(`${bad.length} of ${got.length} days show another hour than the camp's clock, e.g. ${bad[0].date}: "${bad[0].text.slice(0, 44)}" for "${bad[0].want}"`);
    if (!/^Legal light 6:\d\d a\.m\. to 5:\d\d p\.m\./.test(got[2].text)) throw new Error(`Nov 1 (after the clocks go back) reads "${got[2].text.slice(0, 44)}", expected about 6:18 a.m. to 5:28 p.m.`);
    const foot = await page.evaluate(() => document.querySelector("#hnTrip .ht-days + p").textContent);
    if (!/Times on the camp's clock\./.test(foot)) throw new Error("the note under the days doesn't say whose clock the times are on");
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 240); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  const shot = "app-hunt-trip-clock-change.png";
  await page.screenshot({ path: join(OUT, shot) }).catch(() => {});
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step, ok: !note, note, shot });
  console.log(`${note ? "✗" : "✓"} App builds: ${step}${note ? "\n    " + note : ""}`);
}
// M6 (trip-core.js, every sport's trips): with "Tell someone your plan" sent for Nov 3, moving the trip to Nov 20 left
// the return time, the "call for help" time and the phone's reminder on the old dates: the red "Back from your trip?"
// bar showed on Nov 4 and nothing was set for the real return. Here, in the iPhone app (stand-in LocalNotifications), a
// hunting trip and a hike with the plan sent are moved 17 days later, then made one night longer: both times must move
// with the trip (same clock times), the phone's reminder must be set again for the new return time (the old one taken
// off), the plan must say to send it again until it is, no "Back from your trip?" bar may show after the old return
// time, and a trip deleted on another device must lose its reminder.
async function tripMovedCheck() {
  const step = "iPhone app: a moved trip moves its return time, reminder and asks to send the plan again";
  const p = await phone(), { page } = p;
  let note = "";
  try {
    await page.clock.install({ time: new Date("2026-10-28T10:00:00") });
    await page.clock.resume();
    await p.ctx.addInitScript(appStandIn, { platform: "ios", keys: FIRST_FULL.keys, admin: false, photos: "sharp" });
    await p.ctx.addInitScript(() => {
      const C = window.Capacitor, ln = (window.__ln = { sched: [], cancel: [] }), rp = C.registerPlugin;
      // Each reminder set on the phone: its number and its time on the phone's own clock.
      const LN = { checkPermissions: async () => ({ display: "granted" }), requestPermissions: async () => ({ display: "granted" }),
        schedule: async (o) => { ln.sched.push(...o.notifications.map((x) => { const d = new Date(x.schedule.at); return { id: x.id, at: `${d.toLocaleDateString("en-CA")}T${d.toTimeString().slice(0, 5)}` }; })); }, cancel: async (o) => { ln.cancel.push(...o.notifications.map((x) => x.id)); } };
      C.PluginHeaders = [...(C.PluginHeaders || []), { name: "LocalNotifications" }];
      C.registerPlugin = (n) => (n === "LocalNotifications" ? LN : rp(n));
      navigator.share = async () => {};   // the share sheet: sent
      // The open trip's card (each sport keeps its own card in the page): the one on screen.
      window.__planEl = () => [...document.querySelectorAll(".tp-plan")].find((el) => el.getClientRects().length) || null;
      if (!sessionStorage.getItem("tf:test-seeded")) { sessionStorage.setItem("tf:test-seeded", "1"); for (const k of ["huntTrips", "hikeTrips", "backSet:hunt", "backSet:hike"]) localStorage.removeItem("tf:" + k); }
      try { localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {}
    });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    for (const [sport, kit, key] of [["hunt", "hunt", "huntTrips"], ["hike", "hike", "hikeTrips"]]) {
      await page.evaluate((s) => { const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, sport);
      await page.waitForFunction(([s, k]) => document.body.classList.contains("sport-" + s) && window.tfTrips && window.tfTrips[k], [sport, kit], { timeout: 20_000 });
      await page.evaluate((k) => { const T = window.tfTrips[k], t = T.newTrip(); t.name = "Moved trip"; t.hut = { lat: 50.32, lon: -122.8, name: "Camp" }; t.date = "2026-11-01"; t.nights = 2; T.start(t); }, kit);
      await page.waitForFunction(() => !!window.__planEl(), null, { timeout: 10_000 });
      const plan = () => page.evaluate((k) => { const t = window.tfTrips[k].cur(), pl = t.plan || {}; return { out: pl.out, help: pl.help, moved: pl.moved || 0, sent: !!pl.sent, text: (window.__planEl() || {}).textContent || "", bar: (document.getElementById("tpBackBar") || {}).hidden === false, id: t.id }; }, kit);
      await page.evaluate(() => { window.__ln.sched.length = 0; window.__ln.cancel.length = 0; const el = window.__planEl(); el.open = true; el.querySelector("[data-tp=plansend]").click(); });
      await page.waitForFunction(() => window.__ln.sched.length > 0, null, { timeout: 8000 }).catch(() => {});
      const a = await plan(), n0 = await page.evaluate(() => window.__ln.sched.length);
      if (!a.sent || a.out !== "2026-11-03T16:00" || a.help !== "2026-11-03T20:00") throw new Error(`${sport}: the plan sent isn't for Nov 3 (${a.out}, ${a.help})`);
      const first = await page.evaluate(() => window.__ln.sched.at(-1));
      if (!first || first.at !== "2026-11-03T16:00") throw new Error(`${sport}: no phone reminder set for the return time when the plan was sent`);
      // The trip moves 17 days later (the date field of the trip card).
      await page.evaluate(() => { const i = window.__planEl().closest(".tp-card").querySelector('input[data-tp="date"]'); i.value = "2026-11-18"; i.dispatchEvent(new Event("change", { bubbles: true })); });
      await page.waitForFunction((n) => window.__ln.sched.length > n, n0, { timeout: 6000 }).catch(() => {});
      const b = await plan(), r = await page.evaluate(() => ({ last: window.__ln.sched.at(-1), cancel: window.__ln.cancel.slice() }));
      if (b.out !== "2026-11-20T16:00" || b.help !== "2026-11-20T20:00") throw new Error(`${sport}: the trip moved to Nov 18-20 but the plan still says return ${b.out}, call for help ${b.help}`);
      if (!r.last || r.last.at !== "2026-11-20T16:00") throw new Error(`${sport}: the phone's reminder wasn't set again for the new return time (last one: ${r.last ? r.last.at : "none"})`);
      if (!r.cancel.includes(first.id) || r.last.id !== first.id) throw new Error(`${sport}: the reminder for the old return time was left set`);
      if (!b.moved || !/Your dates or times changed: send the plan again\./.test(b.text) || !/Send again/.test(b.text)) throw new Error(`${sport}: after the dates moved, the plan doesn't say to send it again`);
      // One night longer: the return day moves one more day, "call for help" never before the return time.
      await page.evaluate(() => window.__planEl().closest(".tp-card").querySelector('button[data-tp="n+"]').click());
      await wait(300);
      const c = await plan();
      if (c.out !== "2026-11-21T16:00" || c.help !== "2026-11-21T20:00") throw new Error(`${sport}: one night more, but the plan says return ${c.out}, call for help ${c.help}`);
      if (!(new Date(c.help) > new Date(c.out))) throw new Error(`${sport}: "call for help" is not after the return time`);
      // Nov 4, after the old return time: no "Back from your trip?" bar for a trip that hasn't started.
      await page.clock.setSystemTime(new Date("2026-11-04T09:00:00"));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await wait(300);
      if ((await plan()).bar) throw new Error(`${sport}: the "Back from your trip?" bar shows the day after the OLD return time`);
      await page.clock.setSystemTime(new Date("2026-10-28T10:05:00"));
      // Sent again: the ask goes away and the reminder stays on the new time.
      await page.evaluate(() => window.__planEl().querySelector("[data-tp=plansend]").click());
      await page.waitForFunction((k) => !(window.tfTrips[k].cur().plan || {}).moved, kit, { timeout: 5000 }).catch(() => {});
      const d = await plan(), last = await page.evaluate(() => window.__ln.sched.at(-1));
      if (d.moved || /send the plan again/.test(d.text)) throw new Error(`${sport}: the plan was sent again but still asks to send it again`);
      if (last.at !== "2026-11-21T16:00") throw new Error(`${sport}: after sending again the reminder is for ${last.at}`);
      // The trip deleted on another device (the account brings the shorter list): its reminder comes off this phone.
      if (sport === "hike") {
        const nc = await page.evaluate(() => window.__ln.cancel.length);
        await page.evaluate((key) => { localStorage.setItem("tf:" + key, "[]"); window.dispatchEvent(new CustomEvent("tf:settings-synced", { detail: [key] })); }, key);
        await page.waitForFunction((n) => window.__ln.cancel.length > n, nc, { timeout: 5000 }).catch(() => {});
        if (!(await page.evaluate(([n, id]) => window.__ln.cancel.slice(n).includes(id), [nc, last.id]))) throw new Error("a trip deleted on another device kept its reminder on this phone");
      } else await page.evaluate((k) => window.tfTrips[k].close(), kit);
    }
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 240); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  const shot = "app-trip-moved-plan.png";
  await page.screenshot({ path: join(OUT, shot) }).catch(() => {});
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step, ok: !note, note, shot });
  console.log(`${note ? "✗" : "✓"} App builds: ${step}${note ? "\n    " + note : ""}`);
}
// M13 and H3, M6 in French: the hunting trip card's own lines stayed in English in French ("Wind mostly from SE 14 km/h:
// your scent drifts NW", "Legal light 7 h 28 to 18 h 21 · moon waning gibbous, 70%", "15 species with a season on your
// dates, as read", "(all your days)", "Tents for 4 or wall tent"). Here the French file itself (as frenchTurnsCheck).
async function huntTripFrenchCheck() {
  const step = "French: the hunting trip card's own lines";
  let note = "";
  try {
    const vm = await import("node:vm"), { execFileSync } = await import("node:child_process");
    execFileSync(process.execPath, [join(root, "scripts/i18n/build.mjs")], { stdio: "ignore" });
    const src = await readFile(join(root, "i18n-fr.js"), "utf8");
    const noop = () => {}, el = () => ({ setAttribute: noop, appendChild: noop, style: {} });
    const w = { tfLang: { lang: "fr", t: (x) => x }, document: { documentElement: {}, readyState: "complete", addEventListener: noop, createElement: el, querySelectorAll: () => [],
      head: { appendChild: noop }, body: null }, MutationObserver: class { observe() {} }, addEventListener: noop, setTimeout: noop, navigator: {} };
    w.window = w;
    try { vm.runInNewContext(src, w); } catch {}   // the page parts need a real page; the words are set up before them
    const T = w.tfLang, bad = [];
    const NOTE = "Wind and weather at camp: a weather model's estimate (Open-Meteo, the middle of three models), up to about two weeks ahead. Wind turns with the hills and the hour. Legal light: the usual hours, 30 min before sunrise to 30 min after sunset; some provinces and hunts differ, the regulations decide. ";
    const NOTE_FR = "Vent et météo au camp : une estimation d'un modèle météo (Open-Meteo, le milieu de trois modèles), jusqu'à environ deux semaines à l'avance. Le vent tourne avec les collines et l'heure. Heures légales de chasse : les heures habituelles, 30 min avant le lever du soleil à 30 min après le coucher; certaines provinces et chasses diffèrent, la réglementation décide. ";
    for (const [en, fr] of [
      ["Wind mostly from ", "Vent surtout du "],
      ["14 km/h, gusts 45: your scent drifts NW", "14 km/h, rafales 45 : votre odeur dérive vers le NO"],
      ["Legal light 7 h 28 to 18 h 21 · moon waning gibbous, 70%", "Heures légales de chasse : de 7 h 28 à 18 h 21 · lune : gibbeuse décroissante, 70 %"],
      [`Checked Wed, Oct 28, 10:00 a.m. ${NOTE}Times on the camp's clock.`, `Vérifié mer. 28 oct., 10 h. ${NOTE_FR}Heures selon l'horloge du camp.`],
      [` (no signal now). ${NOTE}Times on this device's clock.`, ` (pas de signal en ce moment). ${NOTE_FR}Heures selon l'horloge de cet appareil.`],
      ["MU 2-11: 15 species with a season on your dates, as read", "MU 2-11 : 15 espèces avec une saison à vos dates, selon la lecture"],
      ["(all your days)", "(tous vos jours)"],
      ["(Fri, Oct 30, Sat, Oct 31)", "(ven. 30 oct., sam. 31 oct.)"],
      ["The other 16 species in the zone", "Les 16 autres espèces de la zone"],
      [", checked Wed, Oct 28, 6:05 p.m. † part of the zone only or has a footnote. Licences, tags, weapons, bag limits and closures are in the regulations: always check them before you hunt.", ", vérifié mer. 28 oct., 18 h 05. † une partie de la zone seulement ou avec une note. Les permis, étiquettes, armes, limites de prises et fermetures sont dans la réglementation : vérifiez-la toujours avant de chasser."],
      ["Tents for 4 or wall tent", "Tentes pour 4 ou tente de prospecteur"],
      ["Dry socks for 4 days", "Bas secs pour 4 jours"],
      ["Your dates or times changed: send the plan again.", "Vos dates ou vos heures ont changé : envoyez le plan de nouveau."],
      ["Send again", "À renvoyer"],
      ["Tue, Nov 3, 4:00 p.m.", "mar. 3 nov., 16 h"],
      // Every sport's trip dates: a Sunday read "Soleil, 1er nov." and a range kept its second day in English.
      ["Sun, Nov 1 · last day", "dim., 1er nov. · dernier jour"],
      ["Fri, Oct 30 to Mon, Nov 2 ·", "ven., 30 oct. au lun., 2 nov. ·"],
    ]) { const got = T.t(en); if (got !== fr) bad.push(`"${en.slice(0, 50)}" reads "${String(got).slice(0, 80)}"`); }
    if (bad.length) throw new Error(`${bad.length} still not in French: ${bad.slice(0, 3).join("; ")}`);
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 300); }
  results.push({ sport: "fr", step, ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} App builds: ${step}${note ? "\n    " + note : ""}`);
}
// M14: holes in a province's own zone map were shown as zones ("Alberta WMU 0" at Elk Island, "moose area 7777 · Not a
// Labrador Moose Hunting Zone", "moose area 0 · Not Applicable"). The build leaves them out; named parks stay.
async function huntZoneHolesCheck() {
  const step = "Hunting data: holes in a zone map are not written as zones";
  let note = "";
  try {
    const { realZone } = await import("./hunting-parse.mjs");
    const out = [{ p: "ab", id: "0", n: " " }, { p: "nl", id: "7777", n: "Not a Labrador Moose Hunting Zone" }, { p: "nl", id: "9998", n: "Not a Labrador Moose Hunting Zone" }, { p: "nl", id: "0", n: "Not Applicable" }, { p: "nl", id: "NT", n: "Nunavut Territory" }, { p: "nl", id: "", n: "" }];
    const keep = [{ p: "ab", id: "118" }, { p: "bc", id: "2-11" }, { p: "nl", id: "42", n: "Gambo" }, { p: "nl", id: "TNNP", n: "Terra Nova National Park" }, { p: "on", id: "15B" }, { p: "sk", id: "SWMZ", n: "" }, { p: "mb", id: "10" }, { p: "yt", id: "5-50" }];
    const a = out.filter(realZone), b = keep.filter((z) => !realZone(z));
    if (a.length) throw new Error(`kept as a zone: ${a.map((z) => `${z.p} ${z.id} "${z.n}"`).join(", ")}`);
    if (b.length) throw new Error(`a real zone was dropped: ${b.map((z) => `${z.p} ${z.id}`).join(", ")}`);
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 240); }
  results.push({ sport: "app", step, ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} App builds: ${step}${note ? "\n    " + note : ""}`);
}
// Possible new trails on a saved ride (alex 2026-12-06, a Pemberton ride on his iPhone: "Couldn't check this ride for new
// trails (OpenStreetMap was too busy)"). The backup Overpass server answered every query with a database error, and the
// check asked for "every way within 60 m of this 1,500-point line", heavy enough that the main server refused it too.
// Now the ride is asked as small boxes, the backup is a working server and the OpenStreetMap map call races them. Here
// both Overpass servers fail and only the map call answers: the check still finds the stretch off the mapped path.
const DEAD_OVERPASS = /overpass\.private\.coffee|overpass\.kumi\.systems/;
// The bell's box (alex's iPhone, 2026-12-12: "I don't understand the notification"). In Skiing, the You tab showed a red 1
// for a new MTB trail; the box said "Avalanche alerts are off." over a fold "Alerts for other sports" holding a run-on
// "region, region · new since your last visit (Dec 11)" line with no "New trails" heading (it sat inside Prime loam, off)
// and the mapper's user name; tapping the trail closed the box on a blank white sheet (an MTB card the Skiing page hides).
// Now: only the sport's own alerts count, the fold says how many it holds and names the sport, the line is a sentence
// with its source, no user name, and the trail opens in Mountain biking with its card showing.
async function alertsBoxCheck() {
  const p = await phone(), { page } = p, bad = [];
  let note = "";
  try {
    const now = new Date().toISOString();
    await p.ctx.addInitScript(() => {
      if (sessionStorage.getItem("tfAlertSeed")) return;
      sessionStorage.setItem("tfAlertSeed", "1");
      localStorage.setItem("tf:sport", JSON.stringify("ski"));
      localStorage.setItem("tf:welcomed", "true");
      localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99 }));
      localStorage.setItem("tf:notify", JSON.stringify({ zones: ["van", "sqm", "wh", "pem"], since: "2026-11-01T00:00:00Z" }));
      localStorage.setItem("tf:notifyVisit", JSON.stringify({ at: "2026-12-11T18:00:00Z", prev: "2026-12-11T18:00:00Z" }));
      localStorage.setItem("tf:loamArea", "false"); localStorage.setItem("tf:avyAlert", "false");
    });
    const cors = { "access-control-allow-origin": "*" };
    await page.route(/\/ca\/new-trails\.json/, (r) => r.fulfill({ status: 404, body: "" }));
    await page.route(/\/data\/new-trails\.json/, (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: 1, items: [
      { ids: [990001], z: "van", at: now, ft: now, u: "SomeMapper", name: "", tags: { highway: "path", mtb: "yes", "mtb:scale:imba": "1" }, routes: [], c: [49.365, -123.08] }] }) }));
    await page.route(/api\.openstreetmap\.org\/api\/0\.6\/way\/990001\/full\.json/, (r) => r.fulfill({ contentType: "application/json", headers: cors, body: JSON.stringify({ elements: [
      { type: "node", id: 1, lat: 49.364, lon: -123.081 }, { type: "node", id: 2, lat: 49.366, lon: -123.079 },
      { type: "way", id: 990001, nodes: [1, 2], timestamp: now, user: "SomeMapper", tags: { highway: "path", mtb: "yes", "mtb:scale:imba": "1" } }] }) }));
    await page.route(/overpass|open-meteo/, (r) => r.abort());
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 4000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector(".brand .notify-btn") && document.querySelector('[data-nav="more"]'), null, { timeout: 30_000 });
    await wait(2500);   // the feed (data/new-trails.json) comes in after the map
    const closeOthers = () => page.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => { if (!d.classList.contains("notify")) d.close(); }));
    await closeOthers();
    const ski = await page.evaluate(() => ({ count: (document.querySelector(".brand .notify-btn .nt-count") || {}).textContent || "", you: document.getElementById("youN").hidden ? "" : document.getElementById("youN").textContent }));
    if (ski.count || ski.you) bad.push(`Skiing counts an MTB new trail (bell ${ski.count || "-"}, You tab ${ski.you || "-"})`);
    await page.evaluate(() => document.querySelector('#tabbar [data-nav="more"]').click());
    await wait(600);
    await page.evaluate(() => document.querySelector('[data-hub="alerts"]').click());
    await page.waitForSelector("dialog.notify[open] #ntItems button", { timeout: 10_000, state: "attached" });
    const box = await page.evaluate(() => {
      const d = document.querySelector("dialog.notify"), fold = d.querySelector("#ntList > details.nt-other"), it = d.querySelector("#ntItems button");
      const grp = it && it.closest(".nt-grp"), head = d.querySelector("#ntNew > h3");
      return { fold: fold ? fold.querySelector("summary").textContent : "", sport: grp ? (grp.querySelector(".nt-sp") || {}).textContent : "", head: head ? head.textContent : "",
        where: d.querySelector("#ntNewWhere").textContent, item: it ? it.textContent.replace(/\s+/g, " ").trim() : "" };
    });
    if (!/^Alerts for other sports · 1 new$/.test(box.fold)) bad.push(`the fold reads "${box.fold}", not "Alerts for other sports · 1 new"`);
    if (box.sport !== "Mountain biking") bad.push(`the new trail isn't under "Mountain biking" (${box.sport || "no sport name"})`);
    if (box.head !== "New trails") bad.push("the new trail has no New trails heading");
    if (!/^Trails first mapped on OpenStreetMap since your last visit \(.+\), in Vancouver & North Shore, Howe Sound & Squamish, Whistler and Pemberton & Pemberton Meadows\.$/.test(box.where)) bad.push(`the line reads "${box.where.slice(0, 120)}"`);
    if (/SomeMapper/.test(box.item)) bad.push("the trail's line names the mapper");
    await page.screenshot({ path: join(OUT, "app-alerts-box.png") }).catch(() => {});
    await page.evaluate(() => { const d = document.querySelector("dialog.notify details.nt-other"); if (d) d.open = true; document.querySelector("dialog.notify #ntItems button").click(); });
    await page.waitForFunction(() => document.body.classList.contains("sport-mtb") && !document.getElementById("detail").hidden && document.getElementById("detail").getBoundingClientRect().height > 100, null, { timeout: 15_000 })
      .catch(() => bad.push("tapping the new trail from Skiing doesn't open its card in Mountain biking (blank sheet)"));
    await closeOthers();
    await page.screenshot({ path: join(OUT, "app-alerts-trail.png") }).catch(() => {});
    const mtb = await page.evaluate(() => (document.querySelector(".brand .notify-btn .nt-count") || {}).textContent || "");
    if (mtb) bad.push(`after opening it, Mountain biking still counts ${mtb}`);
    if (bad.length) throw new Error(bad.join("; "));
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 300); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step: "Notifications: each sport counts its own, a new trail opens in Mountain biking", ok: !note, note, shot: "app-alerts-box.png" });
  console.log(`${note ? "✗" : "✓"} App builds: notifications: each sport counts its own, a new trail opens in Mountain biking${note ? "\n    " + note : ""}`);
}

async function findsCheck() {
  const p = await phone(), { page } = p;
  let note = "";
  try {
    const bad = [];
    for (const f of (await readdir(root)).filter((f) => /\.(js|html)$/.test(f))) if (DEAD_OVERPASS.test(await readFile(join(root, f), "utf8"))) bad.push(`${f} still asks a broken Overpass server`);
    await page.goto(SITE + "ride.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.route(/overpass/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ elements: [], remark: "runtime error: open64: 2 No such file or directory /osm3s_osm_base Dispatcher_Client::1" }) }));
    // Registered last, so it answers first: the main server times out at the gateway.
    await page.route(/overpass-api\.de/, (r) => r.fulfill({ status: 504, headers: { "access-control-allow-origin": "*" }, body: "Gateway Timeout" }));
    // One mapped path along the ride's first 600 m; the rest of the ride (about 900 m) follows nothing on the map.
    await page.route(/api\.openstreetmap\.org\/api\/0\.6\/map\.json/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ elements: [
      { type: "node", id: 1, lat: 50.3000, lon: -122.8000 }, { type: "node", id: 2, lat: 50.3054, lon: -122.8000 },
      { type: "way", id: 10, nodes: [1, 2], tags: { highway: "path", name: "Test path" } }] }) }));
    await page.waitForFunction(() => window.tfRideFinds && window.tfRideFinds.check, null, { timeout: 15_000 });
    const got = await page.evaluate(async () => {
      const t0 = Date.parse("2026-12-06T22:00:00Z"), pts = [];
      for (let i = 0; i <= 150; i++) pts.push([50.3 + i * 0.0001, -122.8, 300, t0 + i * 3000, 5]);   // north 1.7 km, 4 m/s
      try { const s = await window.tfRideFinds.check({ id: "ride-findstest", title: "Test ride", start: t0, points: pts }, true); return { n: s.length, from: s[0] && s[0].from, m: s[0] && s[0].m }; }
      catch (e) { return { err: e.message }; }
    });
    if (got.err) bad.push(`the check failed: "${got.err}"`);
    else if (got.n !== 1 || got.from !== "Test path" || got.m < 800) bad.push(`found ${JSON.stringify(got)}, not one stretch of about 1 km off Test path`);
    if (bad.length) throw new Error(bad.join("; "));
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step: "Possible new trails check works when Overpass is busy", ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} App builds: possible new trails check works when Overpass is busy${note ? "\n    " + note : ""}`);
}

// A saved ride's map is a still picture that opens the app's map with the ride highlighted (alex 2026-12-07, My rides on
// his iPhone: "Where do I click to see the ride on the map? The map we see now should be only a picture and when you click
// on it it brings you on the map and highlight the trail"). A tap on the ride's map must open index.html with the ride drawn
// and named in the bar there, and the ride's map must not pan.
async function rideMapCheck() {
  const p = await phone(), { page } = p;
  let note = "";
  try {
    await page.goto(SITE + "ride.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.evaluate(() => new Promise((ok, no) => {
      localStorage.setItem("tf:sport", JSON.stringify("mtb"));
      localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() }));   // the terms card would cover Hide ride
      const t0 = Date.parse("2026-12-06T21:00:00Z"), pts = [];
      for (let i = 0; i < 60; i++) pts.push([50.30 + i * 0.0003, -122.80 + i * 0.0002, 300, t0 + i * 8000, 5]);
      const r = indexedDB.open("trail-finder-rides", 1);
      r.onupgradeneeded = () => { const db = r.result; db.createObjectStore("rides", { keyPath: "id" }); db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId"); db.createObjectStore("current", { keyPath: "id" }); };
      r.onsuccess = () => { const tx = r.result.transaction("rides", "readwrite"); tx.objectStore("rides").put({ id: "ride-maptest", start: t0, end: pts.at(-1)[3], points: pts, sport: "mtb", title: "Map test ride", saved: Date.now(), stats: window.tfRideStats.statsOf(pts, t0, pts.at(-1)[3]) }); tx.oncomplete = () => { r.result.close(); ok(); }; tx.onerror = () => no(tx.error); };
      r.onerror = () => no(r.error);
    }));
    await page.route(/overpass|api\.openstreetmap\.org\/api/, (r) => r.abort());
    await page.goto(SITE + "ride.html#ride/ride-maptest", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#rideMap .map-open", { timeout: 15_000 });
    const bad = [];
    if (await page.evaluate(() => !!document.querySelector("#rideMap .leaflet-control-zoom"))) bad.push("the ride's map still has zoom buttons");
    const box = await page.locator("#rideMap").boundingBox(), at = () => page.evaluate(() => { const r = document.querySelector("#rideMap .leaflet-map-pane").style.transform; return r; });
    const was = await at();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 80, box.y + box.height / 2 - 60, { steps: 6 }); await page.mouse.up();
    // The drag ends on the "Open on the map" button, so it may open the map: on a busy runner that took more than the
    // 300 ms waited here, and the click below then waited on a page already leaving (2026-12-14, PR 1329: "page.click:
    // Timeout 30000ms exceeded"). Wait for that move first; the ride's map must still not pan.
    await page.waitForURL(/index\.html/, { timeout: 3000 }).catch(() => {});
    if (!/index\.html/.test(page.url()) && (await at()) !== was) bad.push("the ride's map still pans");
    if (!/index\.html/.test(page.url())) await page.click("#rideMap");
    await page.waitForURL(/index\.html/, { timeout: 15_000 });
    await page.waitForFunction(() => { const b = document.querySelector(".rs-bar"); return b && !b.hidden; }, null, { timeout: 20_000 });
    await page.waitForTimeout(1200);   // framed 350 ms after it's drawn
    const got = await page.evaluate(() => ({ bar: document.querySelector(".rs-bar").textContent, lines: document.querySelectorAll(".leaflet-rideShow-pane path").length, hash: location.hash,
      framed: !!window.tfLeaflet && window.tfLeaflet.getBounds().pad(0.02).contains(L.latLngBounds([[50.30, -122.80], [50.3177, -122.7882]])) }));
    if (!got.framed) bad.push("the app's map isn't framed on the ride");
    // alex 2026-12-07 (computer, 3D): "it is not clear where i went" / "why it high light the trail riden?": My rides' lime
    // glow over every trail he had ridden covered the ride. While a ride shows, My rides' lines are hidden, the ride has
    // arrows for the way it went, and Hide ride (a labelled button) brings My rides back.
    const open = await page.evaluate(() => { const p = window.tfLeaflet.getPane("ridesPane"); return { rides: p ? getComputedStyle(p).display : "none", arrows: document.querySelectorAll(".leaflet-rideShow-pane path").length, hide: (document.querySelector(".rs-bar .rs-hide") || {}).textContent || "" }; });
    if (open.rides !== "none") bad.push("My rides' lines still show over the ride");
    if (open.arrows < 6) bad.push("no arrows along the ride");
    if (!/Hide ride/.test(open.hide)) bad.push("no Hide ride button");
    else {
      await page.click(".rs-bar .rs-hide");
      const after = await page.evaluate(() => { const p = window.tfLeaflet.getPane("ridesPane"); return { rides: p ? getComputedStyle(p).display : "", lines: document.querySelectorAll(".leaflet-rideShow-pane path").length, bar: document.querySelector(".rs-bar").hidden }; });
      if (after.lines || !after.bar) bad.push("Hide ride didn't hide the ride");
      if (after.rides === "none") bad.push("My rides didn't come back after Hide ride");
    }
    if (!/Map test ride/.test(got.bar)) bad.push(`the bar says "${got.bar.slice(0, 60)}"`);
    if (got.lines < 2) bad.push("the ride isn't drawn on the app's map");
    if (got.hash) bad.push(`the address keeps ${got.hash}`);
    if (bad.length) throw new Error(bad.join("; "));
  } catch (e) { note = String(e.message || e).split("\n")[0].slice(0, 200); }
  note = [note, ...p.errors].filter(Boolean).join(" · ");
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step: "A saved ride's map opens the ride on the app's map", ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} App builds: a saved ride's map opens the ride on the app's map${note ? "\n    " + note : ""}`);
}

// "Show them on the map" in My trails is an on/off switch (alex 2026-12-07, screen recording on the computer: "when i click
// for a second time on it i want it to unshow it on the map"). Before, a second tap only framed the trails again. On the
// phone (Saved page) and the computer: the first tap draws the Want to ride trails and the button says "Hide them from
// the map"; the second takes them off the map, turns the map's ★ To ride button off too, and the button says "Show" again.
async function folderMapToggleCheck() {
  const bad = [];
  let errs = [];
  for (const dev of [PHONE, DESK]) {
    const p = await phone(dev), { page } = p, where = dev === DESK ? "computer" : "phone";
    try {
      await page.addInitScript(() => {
        if (sessionStorage.getItem("tfFolderSeed")) return;
        sessionStorage.setItem("tfFolderSeed", "1");
        localStorage.setItem("tf:sport", JSON.stringify("mtb"));
        localStorage.setItem("tf:toride", "false");
        localStorage.setItem("tf:welcomed", "true");
        localStorage.setItem("tf:folders", JSON.stringify([{ id: "want", name: "Want to ride", trails: [{ key: "w:10", type: "w", ids: [10], name: "Toggle test trail", zone: "Whistler", c: [50.1, -122.95], g: [[[50.09, -122.96], [50.11, -122.94]]] }] }]));
      });
      await page.route(/overpass|api\.openstreetmap\.org\/api|open-meteo/, (r) => r.abort());
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => document.getElementById("rideMapBtn"), null, { timeout: 30_000 });
      if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false))
        await page.waitForSelector("dialog.welc[open]", { timeout: 4000 }).catch(() => {});
      await page.keyboard.press("Escape").catch(() => {});
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("tf:open-folders", { detail: {} })));
      const mb = page.locator('.folder[data-id="want"] .wl-map');
      await page.evaluate(() => { const d = document.querySelector('.folder[data-id="want"]'); if (d) d.open = true; });
      await mb.waitFor({ timeout: 10_000 });
      const read = () => page.evaluate(() => { const b = document.querySelector('.folder[data-id="want"] .wl-map');
        return { text: b.textContent, pressed: b.getAttribute("aria-pressed"), mapOn: document.getElementById("rideMapBtn").classList.contains("on") }; });
      const before = await read();
      if (!/Show them on the map/.test(before.text) || before.mapOn) bad.push(`${where}: starts as "${before.text}" with the map button ${before.mapOn ? "on" : "off"}`);
      await mb.click({ timeout: 8000 }).catch(async (e) => { await page.screenshot({ path: `${OUT}/toggle-${where}.png` }); throw e; }); await page.waitForTimeout(400);
      const one = await read();
      if (!one.mapOn || one.pressed !== "true" || !/Hide them from the map/.test(one.text)) bad.push(`${where}: after one tap "${one.text}", map ${one.mapOn ? "on" : "off"}`);
      // The phone lowers the sheet to show the map after the first tap: open Saved again, as a rider would.
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("tf:open-folders", { detail: {} })));
      await page.evaluate(() => { const d = document.querySelector('.folder[data-id="want"]'); if (d) d.open = true; });
      await mb.click(); await page.waitForTimeout(400);
      const two = await read();
      if (two.mapOn || two.pressed !== "false" || !/Show them on the map/.test(two.text)) bad.push(`${where}: after a second tap "${two.text}", map ${two.mapOn ? "still on" : "off"}`);
      if (await page.evaluate(() => localStorage.getItem("tf:toride")) !== "false") bad.push(`${where}: the hidden state isn't kept`);
    } catch (e) { bad.push(`${where}: ${String(e.message || e).split("\n")[0].slice(0, 160)}`); }
    errs = errs.concat(p.errors);
    await p.ctx.close().catch(() => {});
  }
  const note = [...bad, ...errs].join(" · ").slice(0, 400);
  results.push({ sport: "app", step: "A second tap on Show them on the map hides the trails", ok: !note, note, shot: "" });
  console.log(`${note ? "✗" : "✓"} App builds: a second tap on Show them on the map hides the trails${note ? "\n    " + note : ""}`);
}

// ---------- Group with no signal (nearby.js + the TrailMesh plugin, alex 2026-12-07) ----------
// The iPhone and Android plugins answer every call nearby.js makes, both apps have it with Bluetooth allowed in the
// background, both read the same Bluetooth service; a Meshtastic radio's position packet is read right; with 12 riders
// the list stays quick (alex: smooth with 6+ riders, 2 s rule); a rider with no contact for 3 min shows red, with initials.
async function nearbyCheck() {
  const problems = [];
  const js = await readFile(join(root, "nearby.js"), "utf8");
  const used = [...new Set([...js.matchAll(/call\("(\w+)"/g)].map((m) => m[1]))];
  const swift = await readFile(join(root, "ios-app/plugins/TrailMesh/ios/Sources/TrailMesh/TrailMeshPlugin.swift"), "utf8").catch(() => "");
  const java = await readFile(join(root, "android-app/plugins/TrailMesh/android/src/main/java/com/allduf/trailmesh/TrailMeshPlugin.java"), "utf8").catch(() => "");
  const iosM = [...swift.matchAll(/CAPPluginMethod\(name: "(\w+)"/g)].map((m) => m[1]);
  const andM = [...java.matchAll(/@PluginMethod\s+public void (\w+)\(/g)].map((m) => m[1]);
  for (const m of used) {
    if (!iosM.includes(m)) problems.push(`iPhone TrailMesh has no ${m}()`);
    if (!andM.includes(m)) problems.push(`Android TrailMesh has no ${m}()`);
  }
  const mesh = await readFile(join(root, "ios-app/plugins/TrailMesh/ios/Sources/TrailMesh/Mesh.swift"), "utf8").catch(() => "");
  const eng = await readFile(join(root, "android-app/plugins/TrailMesh/android/src/main/java/com/allduf/trailmesh/MeshEngine.java"), "utf8").catch(() => "");
  const ids = (t) => [...t.matchAll(/7f3b000\d-5a1e-4c2b-9e7a-54524c464e44/gi)].map((m) => m[0].toLowerCase()).sort().join();
  if (!ids(mesh) || ids(mesh) !== ids(eng)) problems.push("iPhone and Android must use the same Bluetooth service and parts (7F3B000x)");
  for (const k of ["tf-nearby-key:", "tf-nearby-gid:"]) if (!mesh.includes(k) || !eng.includes(k)) problems.push(`both apps must make the group key the same way (${k})`);
  const plist = await readFile(join(root, "ios-app/ios/App/App/Info.plist"), "utf8");
  if (!/NSBluetoothAlwaysUsageDescription/.test(plist)) problems.push("iPhone: Info.plist needs the Bluetooth question text");
  for (const m of ["bluetooth-central", "bluetooth-peripheral"]) if (!plist.includes(`<string>${m}</string>`)) problems.push(`iPhone: UIBackgroundModes needs ${m} (sharing with the phone locked)`);
  const man = await readFile(join(root, "android-app/plugins/TrailMesh/android/src/main/AndroidManifest.xml"), "utf8").catch(() => "");
  for (const m of ["BLUETOOTH_SCAN", "BLUETOOTH_CONNECT", "BLUETOOTH_ADVERTISE", "FOREGROUND_SERVICE_CONNECTED_DEVICE"]) if (!man.includes(m)) problems.push(`Android: manifest needs ${m}`);
  for (const a of ["ios-app", "android-app"]) {
    const pkg = JSON.parse(await readFile(join(root, a, "package.json"), "utf8"));
    if (pkg.dependencies["trail-mesh"] !== "file:plugins/TrailMesh") problems.push(`${a}: package.json must include trail-mesh`);
  }
  // A FromRadio packet as a radio sends it: a Position (portnum 3) from node 0x1234abcd at 50.1163, -122.9574
  const le = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  const vi = (v) => { const o = []; while (v > 127) { o.push((v & 127) | 128); v = Math.floor(v / 128); } o.push(v); return o; };
  const t = Math.floor(Date.now() / 1000) - 30;
  // precision_bits 13 (field 23): the channel rounds positions to about 2.9 km, which the list must say
  const pos = [0x0d, ...le(501163000), 0x15, ...le(-1229574000 >>> 0), 0x25, ...le(t), 0xb8, 0x01, 13];
  const data = [0x08, 3, 0x12, ...vi(pos.length), ...pos];
  const pkt = [0x0d, ...le(0x1234abcd), 0x15, ...le(0xffffffff), 0x22, ...vi(data.length), ...data];
  const frame = Buffer.from([0x12, ...vi(pkt.length), ...pkt]).toString("base64");
  const user = [0x0a, 3, ...Buffer.from("!ab"), 0x12, 8, ...Buffer.from("Sam Moto"), 0x1a, 2, ...Buffer.from("SM")];
  const node = [0x08, ...vi(0x1234abcd), 0x12, ...vi(user.length), ...user];
  const nodeFrame = Buffer.from([0x22, ...vi(node.length), ...node]).toString("base64");
  const p = await phone(), { page } = p;
  try {
    await p.ctx.addInitScript(({ frames }) => {
      const L = (window.__nb = { on: {}, fire: (e, d) => (L.on[e] || []).forEach((f) => f(d)) });
      localStorage.setItem("tf:nearby", JSON.stringify({ on: true, grp: "ABCDEFGHJKLMNPQR", saver: false, seen: Date.now() - 60000 }));
      localStorage.setItem("tf:liveName", JSON.stringify("Test Rider"));
      localStorage.setItem("tf:nearbyRadios", JSON.stringify([0x1234abcd]));
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios", PluginHeaders: [{ name: "TrailMesh", methods: [] }],
        addListener: (pl, e, f) => { if (pl === "TrailMesh") (L.on[e] = L.on[e] || []).push(f); return { remove() {} }; },
        nativePromise: (pl, m, a) => pl !== "TrailMesh" ? Promise.reject(new Error("no")) : ((L.calls = L.calls || []).push([m, a && a.grp]), Promise.resolve(
          m === "status" ? { bt: L.bt || "on", on: true, phones: 3, radio: "linked", radioId: "R", radioName: "Radio" }
            : m === "frames" ? { list: L.sent ? [] : (L.sent = true, frames), me: 1 } : m === "riders" ? { list: [] } : {})) };
    }, { frames: [nodeFrame, frame] });
    await page.goto(SITE + "index.html", { waitUntil: "load", timeout: 60_000 });
    await page.waitForFunction(() => window.tfNearby, null, { timeout: 15_000 });
    const got = await page.evaluate(async () => {
      const now = Date.now(), list = [];
      for (let i = 0; i < 12; i++) list.push({ id: "p" + i, name: "Rider " + String.fromCharCode(65 + i) + " Test", lat: 50.1 + i * 0.002, lon: -122.95, at: now - (i === 5 ? 7 * 60000 : 20000), hops: i % 2, batt: 40 + i });
      const fired = new Promise((ok) => window.addEventListener("tf:nearby", ok, { once: true }));
      const t0 = performance.now();
      window.__nb.fire("riders", { list });
      await fired;
      const t1 = performance.now();
      window.tfNearby.open();
      const t2 = performance.now();
      await new Promise((r) => setTimeout(r, 1500));
      const rs = window.tfNearby.riders(), radio = rs.find((r) => r.via === "radio");
      const lost = [...document.querySelectorAll("dialog.nb li")].find((li) => /Rider F Test/.test(li.textContent));
      return { n: rs.length, event: t1 - t0, open: t2 - t1, radio: radio && [radio.name, +radio.lat.toFixed(4), +radio.lon.toFixed(4)], approx: radio && radio.approx,
        lostRed: !!(lost && lost.querySelector(".nb-tag.lost") && /No contact for/.test(lost.textContent)), tag: lost ? lost.querySelector(".nb-tag").textContent : "",
        battery: rs.find((r) => r.id === "p3").battery };
    });
    // alex 2026-12-07: Bluetooth must run with live location even with signal, so a no-signal zone leaves no gap.
    // Stop by hand, then start live location: Bluetooth starts by itself with the same group, and stops with it.
    const follow = await page.evaluate(async () => {
      document.querySelector('dialog.nb [data-a="stop"]').click();
      await new Promise((r) => setTimeout(r, 300));
      const grp = "BCDEFGHJKLMNPQRS";
      localStorage.setItem("tf:liveShare", JSON.stringify({ grp, id: "liveid1", name: "Test Rider", until: Date.now() + 3600000 }));
      window.__nb.calls = [];
      await new Promise((r) => setTimeout(r, 3500));
      const started = window.__nb.calls.some((c) => c[0] === "start" && c[1] === grp) && window.tfNearby.on();
      localStorage.removeItem("tf:liveShare");
      await new Promise((r) => setTimeout(r, 3500));
      return { started, stopped: !window.tfNearby.on() && window.__nb.calls.some((c) => c[0] === "stop") };
    });
    if (!follow.started) problems.push("starting live location must turn Bluetooth on with the same group");
    if (!follow.stopped) problems.push("Bluetooth started with live location must stop with it");
    // alex 2026-12-07: the phone's Bluetooth popup can't say why (Android shows only its own words), so a note in the
    // app explains it first, only while the phone hasn't asked yet; Not now asks nothing.
    const ask = await page.evaluate(async () => {
      window.__nb.bt = "ask"; window.__nb.calls = [];
      window.tfNearby.open();
      await new Promise((r) => setTimeout(r, 300));
      const find = document.querySelector('dialog.nb [data-a="look"]');
      if (!find) return { note: false, why: "no Join a group nearby button" };
      find.click();
      await new Promise((r) => setTimeout(r, 500));
      const d = document.querySelector("dialog.nb-ask[open]");
      const out = { note: !!d, why: d ? /no cell signal/.test(d.textContent) && /encrypted/.test(d.textContent) : false };
      if (d) d.querySelector('[data-a="no"]').click();
      await new Promise((r) => setTimeout(r, 300));
      out.asked = window.__nb.calls.some((c) => c[0] === "look");
      window.__nb.bt = "on";
      return out;
    });
    if (!ask.note) problems.push(`before the phone's first Bluetooth question, a note must say why (${ask.why || "no note"})`);
    else if (!ask.why) problems.push("the Bluetooth note must say it's for no cell signal and encrypted");
    if (ask.asked) problems.push("Not now on the Bluetooth note must not ask the phone");
    if (got.n !== 13) problems.push(`expected 12 riders and 1 radio, got ${got.n}`);
    if (!got.radio || got.radio[0] !== "Sam Moto" || got.radio[1] !== 50.1163 || got.radio[2] !== -122.9574) problems.push(`the radio's position wasn't read right (${JSON.stringify(got.radio)})`);
    if (!(got.approx > 2800 && got.approx < 3000)) problems.push(`a radio position rounded by its channel must say so (approx ${got.approx})`);
    if (!got.lostRed) problems.push("a rider with no contact for 7 min must show red with No contact for");
    if (got.tag !== "RT") problems.push(`tags show initials (got "${got.tag}")`);
    if (got.battery !== 43) problems.push("a rider's battery must come through");
    if (got.event > 2000 || got.open > 2000) problems.push(`12 riders took ${Math.round(got.event)} ms to list and ${Math.round(got.open)} ms to open (2 s rule)`);
    console.log(`    Group with no signal: 12 riders listed in ${Math.round(got.event)} ms (event wait included), dialog opened in ${Math.round(got.open)} ms`);
  } catch (e) { problems.push(String(e.message || e).split("\n")[0].slice(0, 200)); }
  problems.push(...p.errors.filter((e) => /nearby/i.test(e)));
  await p.ctx.close().catch(() => {});
  results.push({ sport: "app", step: "Group with no signal: both apps, radio packets, 12 riders, red after 3 min", ok: !problems.length, note: problems.join(" · "), shot: "" });
  console.log(`${problems.length ? "✗" : "✓"} App builds: Group with no signal${problems.length ? "\n    " + problems.join("\n    ") : ""}`);
}

async function appBuilds() {
await nearbyCheck().catch((e) => results.push({ sport: "app", step: "Group with no signal", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await seasonCheck().catch((e) => results.push({ sport: "app", step: "Season sport", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await sportLinkCheck().catch((e) => results.push({ sport: "app", step: "Sport link", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await locateClearCheck().catch((e) => results.push({ sport: "ski", step: "My location stays off the 3D Winter switch", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await sportRowCheck().catch((e) => results.push({ sport: "app", step: "Sport row", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await fontsCheck().catch((e) => results.push({ sport: "app", step: "Fonts come from the site", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await namesCheck().catch((e) => results.push({ sport: "app", step: "Names show without emoji", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await backOnScreenCheck().catch((e) => results.push({ sport: "app", step: "iPhone map draws again back on screen", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await photoFailCheck().catch((e) => results.push({ sport: "app", step: "Native map never stays blank (photos failed, memory warning)", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await airLiftsCheck().catch((e) => results.push({ sport: "app", step: "Lifts in the air on web 3D, iPhone and Android", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await sharpListsCheck().catch((e) => results.push({ sport: "app", step: "Sharpened Winter photo lists the same on web, iPhone and Android", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await winterListsQuickCheck().catch((e) => results.push({ sport: "app", step: "Skiing's native map opens from the kept Winter lists (no wait on the network)", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await photoKeepCheck().catch((e) => results.push({ sport: "app", step: "Our map photos stay on the phone a week (no re-check on every start)", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await photoWaitCheck().catch((e) => results.push({ sport: "app", step: "3D photo downloads never left unhandled", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await hikeBackCheck().catch((e) => results.push({ sport: "app", step: "Plan a hike: out and back to a point put in isn't an error", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await seeThroughCheck().catch((e) => results.push({ sport: "app", step: "Page stays see-through over the phone's map (quick reopen)", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await fullKeysCheck().catch((e) => results.push({ sport: "app", step: `iPhone builds ${FIRST_FULL.build}+ keep native 3D only`, ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await androidFullCheck().catch((e) => results.push({ sport: "app", step: `Android builds ${FIRST_ANDROID_FULL}+ get native 3D, older ones the web 3D map`, ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await firstVisitCheck().catch((e) => results.push({ sport: "app", step: "First visit kept until Share", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await testPhonesCheck().catch((e) => results.push({ sport: "app", step: "Test phones send no usage", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await testSwitchTimed().catch((e) => results.push({ sport: "app", step: "Sport switches are timed on real devices", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await testReliefLight().catch((e) => results.push({ sport: "app", step: "The flat map's relief is light to download", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await lateCrashCheck().catch((e) => results.push({ sport: "app", step: "A crash reopened late is still reported", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await gpsGapCheck().catch((e) => results.push({ sport: "app", step: "A GPS gap on a ski tour is explained under the map", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await folderMapToggleCheck().catch((e) => results.push({ sport: "app", step: "A second tap on Show them on the map hides the trails", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await rideMapCheck().catch((e) => results.push({ sport: "app", step: "A saved ride's map opens the ride on the app's map", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await findsCheck().catch((e) => results.push({ sport: "app", step: "Possible new trails check works when Overpass is busy", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await alertsBoxCheck().catch((e) => results.push({ sport: "app", step: "Notifications: each sport counts its own, a new trail opens in Mountain biking", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await storeNoPauseCheck().catch((e) => results.push({ sport: "app", step: "Leaving the app never waits on the map store", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await enginePinCheck().catch((e) => results.push({ sport: "app", step: "Both apps use our map engine with the Skiing 3D freeze fix", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await emptyTileCheck().catch((e) => results.push({ sport: "app", step: "A missing map picture never makes 3D search on every frame", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await rideSurvivesCheck().catch((e) => results.push({ sport: "app", step: "A ride keeps recording if the app closes (no-signal map crash)", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await usagePrivateCheck().catch((e) => results.push({ sport: "app", step: "Usage holds nothing personal", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await usagePageCheck().catch((e) => results.push({ sport: "app", step: "Usage page: every Overview section shows its numbers", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await usageFixesCheck().catch((e) => results.push({ sport: "app", step: "Usage page: fixed problems marked beside each problem", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await sentryPrivateCheck().catch((e) => results.push({ sport: "app", step: "Crash reports (Sentry) only after Share, nothing personal", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await frenchTurnsCheck().catch((e) => results.push({ sport: "moto", step: "French: turns, the voice, decimals and colons", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await huntAlarmClockCheck().catch((e) => results.push({ sport: "app", step: "iPhone app: Hunting alarms follow the spot and the clock change", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await huntTripClockCheck().catch((e) => results.push({ sport: "app", step: "Hunting trip: each day's legal light follows the clock change", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await tripMovedCheck().catch((e) => results.push({ sport: "app", step: "iPhone app: a moved trip moves its return time, reminder and asks to send the plan again", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await huntTripFrenchCheck().catch((e) => results.push({ sport: "fr", step: "French: the hunting trip card's own lines", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await huntZoneHolesCheck().catch((e) => results.push({ sport: "app", step: "Hunting data: holes in a zone map are not written as zones", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
for (const pf of ["ios", "android"]) await huntAlarmsCheck(pf).catch((e) => results.push({ sport: "app", step: `${pf === "ios" ? "iPhone" : "Android"} app: Hunting alarms ring with the app closed`, ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await japanPinsCheck().catch((e) => results.push({ sport: "ski", step: "Skiing in Japan: camper stops, snow stations and huts are pins, never plain dots", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await switchSweepCheck().catch((e) => results.push({ sport: "app", step: "Every Layers switch on then off leaves the others as they were", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await quietBackCheck().catch((e) => results.push({ sport: "ski", step: "Snowmobile closures come back after a ground colour goes off, also when the page closed in between", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await closureTopCheck().catch((e) => results.push({ sport: "ski", step: "Snowmobile closures: the Mount Brew closure's red is drawn over the Brew watershed, on the flat and 3D maps", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await pinSpreadCheck().catch((e) => results.push({ sport: "ski", step: "Pins close together: side by side, three or more as one pin, a tap splits them; the club's card comes up", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await hutParityCheck().catch((e) => results.push({ sport: "app", step: "Website and iPhone app: the same hut pins on the 3D map, all the way to the far ground", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
await nativeChipCheck().catch((e) => results.push({ sport: "app", step: "iPhone app: a pin chip with words (a resort's slackcountry chip) keeps its words in native 3D", ok: false, note: String(e.message || e).slice(0, 200), shot: "" }));
for (const kind of ["ios", "iosu", "android", "web"]) await appBuild(kind);
}

// ---------- Computer: turning the 3D map (alex's recording 2026-11-24) ----------
// The website on a computer stopped 0.3-0.5 s again and again while the 3D map was turned (Skiing, Whistler): each
// piece of far ground turning into view was painted into a 2048 px buffer, 5 to 10 new pieces in one frame. Now the
// ground is painted at 1024 px while the map is moved by hand and sharp again once it stops (map3d.js deskMoving,
// deskStill, deskSize). This turns the map with the mouse at computer size and fails if a frame of the turn paints more
// ground than DESK_TURN_PIXELS (before the fix: up to 12 pieces at 2048 px, ~50 million pixels in one frame; after: at
// most ~12 million), if the buffers stay bigger than 1024 px while turning, if a turn has to make new buffers (a stop at
// its start), or if the ground isn't sharp (bigger than 1024 px) before and after the turn, once the map is still.
async function deskTurn() {
  const DESK_TURN_PIXELS = 20 * 1024 * 1024;
  // Once still: 3 pieces of ground a frame at 2048 px (~12 million pixels) for each layer stack, with room to spare.
  const deskStillPixels = (stacks) => Math.max(1, stacks) * 16 * 1024 * 1024;
  // Sharp again: the map still, painting at more than 1024 px, and every piece in view painted at that size.
  const sharpDone = () => {
    const g = window.tf3dGl(), pool = g.painter.renderToTexture.pool;
    if (g.isMoving() || pool._tileSize <= 1024) return false;
    return g.terrain.tileManager.getRenderableTiles().every((t) => !t || !t.rtt || t.rtt.every((r) => !r || ((pool._objects[r.id] || {}).fbo || {}).width === pool._tileSize));
  };
  const p = await phone(DESK);
  const { page } = p;
  const openSki3d = async (page) => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await wait(1500); await page.keyboard.press("Escape").catch(() => {});
    await tap(page, "#sportMapBtn"); await tap(page, "#sportMenu [data-sport=ski]");
    await page.waitForFunction(() => (document.getElementById("sport") || {}).value === "ski", null, { timeout: 8000 });
    await wait(6000);
    if (!(await page.evaluate(() => !!(window.tf3dGl && window.tf3dGl())))) { await tap(page, "#btn3d"); await wait(8000); }
    if (!(await page.evaluate(() => !!(window.tf3dGl && window.tf3dGl() && window.tf3dGl().terrain)))) throw new Error("the 3D map didn't open");
    await page.evaluate(() => window.tf3dGl().jumpTo({ center: [-122.93, 50.08], zoom: 12.6, pitch: 62, bearing: 150 }));
    await page.waitForFunction(() => { const g = window.tf3dGl(); return g.loaded() && !g.isMoving() && g.areTilesLoaded(); }, null, { timeout: 60_000 }).catch(() => {});
    await wait(3000);
  };
  await step(p, "desk", "Open Skiing 3D on a computer", async () => {
    await openSki3d(page);
    const still = await page.waitForFunction(sharpDone, null, { timeout: 30_000 })
      .then(() => 0, () => page.evaluate(() => window.tf3dGl().painter.renderToTexture.pool._tileSize));
    if (still) throw new Error(`the still ground is painted at ${still} px (sharper expected)`);
  }, 0);
  // Peak 2 Peak hangs in the air (alex 2026-12-13, lifts.js air3d): a tap on its cable over the valley opens the lift,
  // and a tap on the valley floor right under it doesn't (its tap line used to stay on the ground, where nothing shows).
  await step(p, "desk", "Peak 2 Peak cable in the air takes its taps", async () => {
    await page.evaluate(() => window.tf3dGl().jumpTo({ center: [-122.9235, 50.0815], zoom: 13.5, pitch: 72, bearing: 320 }));
    await page.waitForFunction(() => { const g = window.tf3dGl(); return g.loaded() && !g.isMoving() && g.areTilesLoaded(); }, null, { timeout: 60_000 }).catch(() => {});
    await wait(3000);
    const at = await page.evaluate(async () => {
      if (!window.tf3dAirAt) return { err: "map3d.js has no tf3dAirAt" };
      const d = await (await fetch("data/lift-air.json")).json(), p = d.lifts["32774598"].p, q = p[Math.round(p.length * 0.45)];
      const g = window.tf3dGl(), r = g.getCanvas().getBoundingClientRect(), a = window.tf3dAirAt([q[0], q[1], q[2]]), b = g.project([q[0], q[1]]);
      return { air: [r.left + a.x, r.top + a.y], ground: [r.left + b.x, r.top + b.y] };
    });
    if (at.err) throw new Error(at.err);
    if (Math.abs(at.air[1] - at.ground[1]) < 20) throw new Error("the cable isn't drawn above the valley (same spot as the ground under it)");
    const lift = async ([x, y]) => {
      await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
      await page.mouse.click(x, y); await wait(1200);
      const t = await page.evaluate(() => { const d = document.querySelector("dialog.lf-dlg"); return d && d.open ? d.querySelector("h2").textContent : ""; });
      await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
      return t;
    };
    const onCable = await lift(at.air), under = await lift(at.ground);
    if (!/Peak 2 Peak/.test(onCable)) throw new Error(`a tap on the cable opened ${onCable ? `"${onCable}"` : "nothing"}`);
    if (/Peak 2 Peak/.test(under)) throw new Error("a tap on the valley floor under the cable opened the lift");
  }, 0);
  // The 3D map's photo switch (Summer / Latest / Topo, Winter in Skiing) read as an empty white box above the zoom
  // buttons with the computer in dark mode (alex's screenshot 2026-12-08): its words took the page's white text on
  // MapLibre's white box. Dark mode on: the words must be dark on that box.
  await step(p, "desk", "3D photo switch readable in dark mode", async () => {
    await page.emulateMedia({ colorScheme: "dark" }); await wait(300);
    try {
      const bad = await page.evaluate(() => {
        const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
        const box = document.querySelector("#map3d .maplibregl-ctrl-bottom-right .maplibregl-ctrl-group:not(:has(.maplibregl-ctrl-zoom-in))");
        if (!box) return "no photo switch on the 3D map";
        const bg = lum(getComputedStyle(box).backgroundColor);
        const off = [...box.querySelectorAll("button")].filter((b) => b.offsetWidth && !b.hasAttribute("data-on"));
        const faint = off.filter((b) => Math.abs(lum(getComputedStyle(b).color) - bg) < 0.4).map((b) => b.textContent);
        return faint.length ? `can't be read on its box: ${faint.join(", ")}` : "";
      });
      if (bad) throw new Error(bad);
    } finally { await page.emulateMedia({ colorScheme: "light" }); }
  }, 0);
  // alex's recording 2026-12-09 (computer, Skiing 3D): the map froze ~0.85 s mid-turn. After a move the flat map's
  // slackcountry lines were drawn again, and every line (~2,000, 1.8 MB), the tap lines and dots were sent to the 3D
  // map again, unchanged, and the lines even while hidden (the crisp lines draw them). Only what changed goes now.
  await step(p, "desk", "Lines drawn again unchanged aren't sent to the 3D map again", async () => {
    await wait(1500);   // the steps before (light mode back) settled
    const bad = await page.evaluate(async () => {
      const g = window.tf3dGl(), out = [];
      const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
      for (const id of ["lines", "fills", "dots", "hits"]) {
        const s = g.getSource(id);
        if (!s || s.tfTestHook) continue;
        const set = s.setData;
        s.tfTestHook = true;
        s.setData = function () { out.push(id); return set.apply(this, arguments); };
      }
      // The flat map (not a global): caught as it answers a window resize.
      let fm = null;
      const inv = L.Map.prototype.invalidateSize;
      L.Map.prototype.invalidateSize = function () { if (!fm && this.getPane && this.getPane("slack")) fm = this; return inv.apply(this, arguments); };
      window.dispatchEvent(new Event("resize")); await wait(400);
      L.Map.prototype.invalidateSize = inv;
      if (!fm) return "the flat map wasn't found";
      // The slackcountry lines removed and added back, as after a move (slackcountry.js draw).
      const ls = [];
      fm.eachLayer((l) => { if (l instanceof L.Polyline && l.options.renderer && l.options.renderer.options.pane === "slack") ls.push(l); });
      if (!ls.length) return "no slackcountry lines on the flat map";
      for (const l of ls) fm.removeLayer(l);
      for (const l of ls) fm.addLayer(l);
      await wait(800);
      if (out.length) return `sent again with nothing changed: ${out.join(", ")}`;
      // A new line while the crisp lines draw: held back from the hidden draped copies, sent once those show again.
      const extra = L.polyline([[50.08, -122.93], [50.09, -122.94]], { color: "#123456", interactive: false }).addTo(fm);
      await wait(400);
      const early = out.includes("lines");
      window.tf3dCrisp(false); await wait(300);
      const late = out.includes("lines");
      window.tf3dCrisp(true); fm.removeLayer(extra); await wait(400);
      if (early) return "a new line was sent to the hidden draped copies";
      return late ? "" : "a line held back didn't reach the draped copies when they showed again";
    });
    if (bad) throw new Error(bad);
  }, 0);
  await step(p, "desk", "Turning the 3D map paints little ground per frame", async () => {
    await page.evaluate(() => {
      const g = window.tf3dGl(), pool = g.painter.renderToTexture.pool, stamp = pool.stampObject;
      const s = window.tfTurn = { px: 0, worst: 0, sizes: new Set(), hand: false, made: 0 };
      // Counted at the size of the buffer painted (computers keep buffers of two sizes side by side).
      pool.stampObject = function (o) { const w = (o && o.fbo && o.fbo.width) || pool._tileSize; s.px += w * w; s.w = Math.max(s.w || 0, w); return stamp.apply(this, arguments); };
      const mk = pool._createObject;
      pool._createObject = function () { if (g.isMoving()) s.made++; return mk.apply(this, arguments); };
      g.on("movestart", (e) => { if (e.originalEvent) s.hand = true; });
      // Frames once the map is still count too: the sharp repaint after a pause painted the whole view in one frame
      // (~50 million pixels, alex's recording 2026-11-25), so a turn started right then stopped.
      g.on("render", () => { if (g.isMoving()) { s.worst = Math.max(s.worst, s.px); if (s.w) s.sizes.add(s.w); } else s.still = Math.max(s.still || 0, s.px); s.px = 0; s.w = 0; });
    });
    const r = await page.evaluate(() => { const b = window.tf3dGl().getCanvas().getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await page.mouse.move(r[0], r[1]);
    await page.mouse.down({ button: "right" });
    for (let i = 1; i <= 40; i++) { await page.mouse.move(r[0] + i * 12, r[1] + Math.sin(i / 6) * 20); await wait(40); }
    await page.mouse.up({ button: "right" });
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    await page.waitForFunction(sharpDone, null, { timeout: 30_000 }).catch(() => {});
    await wait(1500);
    const t = await page.evaluate(() => ({ hand: window.tfTurn.hand, worst: window.tfTurn.worst, sizes: [...window.tfTurn.sizes], made: window.tfTurn.made, still: window.tfTurn.still || 0,
      stacks: (window.tf3dGl().painter.renderToTexture._stacks || []).length,
      after: window.tf3dGl().painter.renderToTexture.pool._tileSize }));
    if (!t.hand) throw new Error("the mouse didn't turn the map");
    const mp = (n) => (n / 1048576).toFixed(1) + " million pixels";
    console.log(`    (worst frame of the turn painted ${mp(t.worst)} of ground; buffer sizes while moving: ${t.sizes.join(", ")} px; ` +
      `new buffers while moving: ${t.made}; worst still frame: ${mp(t.still)}; still after: ${t.after} px)`);
    if (t.sizes.some((z) => z > 1024)) throw new Error(`the ground was painted at ${Math.max(...t.sizes)} px while turning (1024 px expected)`);
    if (t.worst > DESK_TURN_PIXELS) throw new Error(`one frame of the turn painted ${mp(t.worst)} of ground (at most ${mp(DESK_TURN_PIXELS)})`);
    if (t.still > deskStillPixels(t.stacks)) throw new Error(`once still, one frame painted ${mp(t.still)} of ground again (at most ${mp(deskStillPixels(t.stacks))}: a few pieces a frame)`);
    if (t.made > 2) throw new Error(`the turn made ${t.made} new paint buffers (they're made ahead while the map is still)`);
    if (t.after <= 1024) throw new Error(`after the turn the still ground stays at ${t.after} px (sharper expected)`);
  }, 0);
  // The mouse on its way to the next drag (alex's recording 2026-11-25: the catches came as a drag began). Each map
  // mouse event read the ground under the mouse back from the graphics card (and waited for it to finish drawing):
  // 25 moves over the still map then a right-drag made ~300 such reads before; a handful now (one when the mouse rests,
  // for the trail-name tip, which still has to come).
  await step(p, "desk", "Moving the mouse to a turn waits little on the graphics card", async () => {
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    await page.evaluate(() => {
      const g = window.tf3dGl(), c = g.painter.context.gl, rp = c.readPixels;
      const s = window.tfReads = { n: 0, ev: 0 };
      c.readPixels = function () { s.n++; return rp.apply(this, arguments); };
      g.on("mousemove", () => s.ev++);
    });
    const r = await page.evaluate(() => { const b = window.tf3dGl().getCanvas().getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    for (let i = 0; i < 25; i++) { await page.mouse.move(r[0] - 200 + i * 8, r[1] + 40 + Math.sin(i / 3) * 20); await wait(16); }
    await page.mouse.move(r[0], r[1]);
    const atDown = await page.evaluate(() => window.tfReads.n);
    await page.mouse.down({ button: "right" });
    for (let i = 1; i <= 8; i++) { await page.mouse.move(r[0] + i * 12, r[1]); await wait(40); }
    await page.mouse.up({ button: "right" });
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    const before = await page.evaluate(() => window.tfReads.n), ev0 = await page.evaluate(() => window.tfReads.ev);
    // The turn itself (alex's MTB recording 2026-12-01: the map jumped as each turn began): the spot to turn around
    // and the camera's height at the end were read back from the graphics card, ~0.1 s of waiting each. Now the
    // ground under a point is worked out on the processor (map3d.js cpuGround): no read at all from button down to stop.
    if (before - atDown > 0) throw new Error(`a turn with the mouse read the ground back from the graphics card ${before - atDown} times (none expected)`);
    // And it finds the same ground as MapLibre's own read (a few metres apart: the two blend heights a little
    // differently), for nearly every point of the lower screen (the rest fall back to MapLibre's own read).
    const off = await page.evaluate(() => {
      const g = window.tf3dGl(), T = g.terrain, W = g.transform.width, H = g.transform.height, d = [];
      if (!T.tfCpuPoint) return null;
      let none = 0, n = 0;
      for (let y = 0.35; y < 0.95; y += 0.15) for (let x = 0.15; x < 0.9; x += 0.15) {
        const p = new maplibregl.Point(x * W, y * H), b = T.tfGpuPoint(p);
        if (!b) continue;
        n++;
        const a = T.tfCpuPoint(p);
        if (!a) { none++; continue; }
        d.push(Math.hypot(a.x - b.x, a.y - b.y) * 40075016 * Math.cos((b.toLngLat().lat * Math.PI) / 180));
      }
      d.sort((u, v) => u - v);
      return { n, none, mid: d.length ? Math.round(d[d.length >> 1]) : 0, p90: d.length ? Math.round(d[Math.floor(d.length * 0.9)]) : 0 };
    });
    if (off == null) throw new Error("the ground under a point is still read back from the graphics card (map3d.js cpuGround didn't start)");
    console.log(`    (ground found on the processor vs MapLibre's own read: ${off.mid} m apart in the middle, ${off.p90} m at 90%, ${off.none} of ${off.n} points left to MapLibre)`);
    if (!off.n) throw new Error("no point of the lower screen had ground under it to compare");
    if (off.none > off.n / 5) throw new Error(`the processor found no ground for ${off.none} of ${off.n} points (MapLibre's own read was used for them)`);
    if (off.mid > 40 || off.p90 > 150) throw new Error(`the ground found on the processor is ${off.mid} m (90%: ${off.p90} m) from MapLibre's own (at most 40 m, 150 m expected)`);
    await page.mouse.move(r[0] - 40, r[1] - 30);
    // (A slow test browser can take a few seconds per frame here: wait for the lookup rather than a fixed time.)
    await page.waitForFunction((n) => window.tfReads.ev > n, ev0, { timeout: 10_000 }).catch(() => {});
    const t = await page.evaluate(() => ({ n: window.tfReads.n, ev: window.tfReads.ev }));
    console.log(`    (ground reads from the graphics card: ${before} for 25 mouse moves and a turn; trail-name lookups once still: ${t.ev - ev0})`);
    if (before > 40) throw new Error(`moving the mouse to a turn read the ground back from the graphics card ${before} times (at most 40)`);
    if (t.ev <= ev0) throw new Error("the mouse resting on the still map made no trail-name lookup (the name tip would never show)");
    // A drag is still no click (the skipped button-press event must still note where the button went down).
    await page.evaluate(() => { window.tfReads.click = 0; window.tf3dGl().on("click", () => window.tfReads.click++); });
    await page.mouse.move(r[0], r[1]); await page.mouse.down();
    for (let i = 1; i <= 8; i++) { await page.mouse.move(r[0] + i * 10, r[1] + i * 4); await wait(40); }
    await page.mouse.up();
    await wait(800);
    const clicks = await page.evaluate(() => window.tfReads.click);
    if (clicks) throw new Error("dragging the map with the mouse counted as a click");
  }, 0);
  // Choosing the map pieces in view (alex's ?lagcheck recording 2026-11-27: 90-250 ms of MapLibre's own frame step on
  // the processor while turning, the graphics card done in 2-17 ms). MapLibre looked up each candidate piece's ground
  // height once per map source while picking them, ~3,000 lookups a frame in this turn; now once per piece (map3d.js
  // quickPieces). Fails above DESK_HEIGHT_LOOKUPS a frame.
  await step(p, "desk", "Turning the 3D map looks up each piece's height once a frame", async () => {
    const DESK_HEIGHT_LOOKUPS = 1800;
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    await page.evaluate(() => {
      // Counted only while MapLibre picks the pieces of each source (style._updateSources).
      const g = window.tf3dGl(), T = g.terrain, st = g.style, s = window.tfLook = { n: 0, frames: 0 }, get = T.getTerrainData, upd = st._updateSources;
      let picking = false;
      T.getTerrainData = function () { if (picking && g.isMoving()) s.n++; return get.apply(this, arguments); };
      st._updateSources = function () { picking = true; try { return upd.apply(this, arguments); } finally { picking = false; } };
      g.on("render", () => { if (g.isMoving()) s.frames++; });
    });
    const r = await page.evaluate(() => { const b = window.tf3dGl().getCanvas().getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await page.mouse.move(r[0], r[1]);
    await page.mouse.down({ button: "right" });
    for (let i = 1; i <= 30; i++) { await page.mouse.move(r[0] - i * 12, r[1] + Math.sin(i / 5) * 15); await wait(40); }
    await page.mouse.up({ button: "right" });
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    const t = await page.evaluate(() => window.tfLook);
    const per = t.frames ? Math.round(t.n / t.frames) : 0;
    console.log(`    (ground height lookups while picking pieces: ${per} a frame over ${t.frames} frames)`);
    if (!t.frames) throw new Error("the mouse didn't turn the map");
    if (per > DESK_HEIGHT_LOOKUPS) throw new Error(`turning looked up ground heights ${per} times a frame (at most ${DESK_HEIGHT_LOOKUPS}: once per map piece)`);
  }, 0);
  // Skiing's Winter map while turning (alex's recording 2026-12-01, 1:22 PM, after #1075 was live: "it still does it":
  // no more stops, but a steady 15 to 22 frames a second in Skiing 3D at Whistler, the mouse ahead of the map). Winter
  // is four stacks of small pictures, ~1,200 in view there, and MapLibre went through all of them several times a
  // frame: ~50 ms of processor work a frame against ~13 ms in MTB. Now (map3d.js quickPieces 3 to 7) a picture's place
  // on the ground is kept until the ground's pieces change, the sums of the detail formula are worked out once per
  // camera position, a source of pictures is never sorted in names order, and (next step) the snowy stand-in photos
  // have no pieces where last winter's photos cover the ground. Each part is checked by count (a test computer's
  // times say little; scripts/speed-check.mjs times the frame step against main): before the fix all of them fail.
  await step(p, "desk", "Turning Skiing's 3D map goes through each picture once", async () => {
    const DESK_POWERS_A_PIECE = 2;
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    await page.evaluate(() => {
      const g = window.tf3dGl(), st = g.style, s = window.tfWork = { frames: 0, pow: 0, calls: 0, pieces: 0, pow0: Math.pow, was: [] };
      let inside = false;
      Math.pow = function () { if (inside) s.pow++; return s.pow0.apply(this, arguments); };
      // The detail formula of every source that has one of its own (the picture sources: set in map3d.js "lod").
      for (const id in st.tileManagers) {
        const src = st.tileManagers[id]._source, f = src && src.calculateTileZoom;
        if (typeof f !== "function") continue;
        s.was.push([src, f]);
        src.calculateTileZoom = function () { if (g.isMoving()) s.calls++; inside = g.isMoving(); try { return f.apply(this, arguments); } finally { inside = false; } };
      }
      g.on("render", () => {
        if (!g.isMoving()) return;
        s.frames++;
        s.pieces = Math.max(s.pieces, st.tileManagers.winter ? Object.keys(st.tileManagers.winter._inViewTiles._tiles).length : 0);
      });
    });
    const r = await page.evaluate(() => { const b = window.tf3dGl().getCanvas().getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await page.mouse.move(r[0], r[1]);
    await page.mouse.down({ button: "right" });
    for (let i = 1; i <= 30; i++) { await page.mouse.move(r[0] + i * 12, r[1] + Math.sin(i / 5) * 15); await wait(40); }
    await page.mouse.up({ button: "right" });
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    const t = await page.evaluate(() => {
      const g = window.tf3dGl(), st = g.style, s = window.tfWork, T = g.terrain;
      Math.pow = s.pow0;
      for (const [src, f] of s.was) src.calculateTileZoom = f;
      const out = { frames: s.frames, calls: s.calls, per: s.calls ? Math.round((s.pow / s.calls) * 10) / 10 : null, pieces: s.pieces };
      // A picture's place on the ground: the same answer object while the ground's pieces stay the same.
      const win = st.tileManagers.winter, ids = win ? win.getVisibleCoordinates() : [];
      out.kept = ids.length ? T.tileManager.getTerrainCoords(ids[0]) === T.tileManager.getTerrainCoords(ids[0]) : null;
      out.names = win ? win.getVisibleCoordinates(true).length : -1;
      // The detail formula against MapLibre's own (a hidden source is given MapLibre's, then ours back), over the
      // distances, heights and angles of a turn: the same number, to the last digit.
      const src = g.getSource("osm"), ours = window.tf3dPieceZoom && window.tf3dPieceZoom(6, 3);
      if (src && ours) {
        g.setSourceTileLodParams(6, 3, "osm");
        const theirs = src.calculateTileZoom;
        src.calculateTileZoom = ours;
        out.math = 0; out.same = theirs !== ours;
        for (let i = 0; i < 4000; i++) {
          const up = 0.00002 + (i % 40) * 0.00001, far = up * (1 + (i % 7)), a = [12 + (i % 9) * 0.37, (i * 0.0000013) % 0.002, up, Math.hypot(up, far), 36.87];
          if (theirs(...a) !== ours(...a)) out.math++;
        }
      }
      return out;
    });
    console.log(`    (while turning: ${t.pieces} Winter pictures in view, the detail formula ${Math.round(t.calls / Math.max(1, t.frames))} times a frame with ${t.per} powers each, over ${t.frames} frames)`);
    if (!t.frames) throw new Error("the mouse didn't turn the map");
    if (!t.pieces || !t.calls) throw new Error("Skiing's 3D map isn't on Winter here (nothing to check)");
    if (t.kept !== true) throw new Error("a picture's place on the ground is worked out again every time (kept until the ground's pieces change expected)");
    if (t.names !== 0) throw new Error(`a source of pictures is sorted in names order (${t.names} pieces; none expected)`);
    if (t.per > DESK_POWERS_A_PIECE) throw new Error(`the detail formula took ${t.per} powers for each piece (at most ${DESK_POWERS_A_PIECE}: its sums once per camera position)`);
    if (t.math == null || !t.same) throw new Error("the detail formula couldn't be compared with MapLibre's own");
    if (t.math) throw new Error(`the detail formula differs from MapLibre's own for ${t.math} of 4000 tries`);
  }, 0);
  // alex 2026-12-01, the website on his computer in 3D: "we dont see my location point on the map" (the phones showed
  // theirs). The 3D map copied only the dot's faint accuracy ring, not the blue dot itself (index.html placeYou3d).
  await step(p, "desk", "Your location dot shows on the 3D map", async () => {
    await page.evaluate(() => window.tf3dGl().jumpTo({ center: [-122.9574, 50.1163], zoom: 13, pitch: 50, bearing: 0 }));
    await wait(1500);
    const seen = await page.evaluate(() => {
      const g = window.tf3dGl(), box = g.getCanvas().getBoundingClientRect();
      return [...g.getContainer().querySelectorAll(".tf-you")].some((el) => {
        const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        return r.width > 10 && !el.classList.contains("tf-off") && getComputedStyle(el).visibility !== "hidden" && x > box.left && x < box.right && y > box.top && y < box.bottom;
      });
    });
    if (!seen) throw new Error("no blue location dot on the 3D map (location is shared in this test)");
  }, 0);
  await p.ctx.close();
  // The stand-in photos under last winter's photos (same recording): where the Winter photos cover the ground, the
  // snowy stand-in under them is an empty picture that is never painted, yet ~470 of them were kept in view at
  // Whistler, the biggest stack MapLibre went through each frame. They have no pieces there now. The list of squares
  // with Winter photos comes from the photo sites, which the test cuts off: here it says "everything around Whistler".
  const q = await phone(DESK);
  await q.page.route("**/blocks.json", (route) => {
    const sq = [], n = 2048, X = (lon) => Math.floor(((lon + 180) / 360) * n), Y = (lat) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
    if (/winter2\//.test(route.request().url())) return route.fulfill({ contentType: "application/json", body: "[]" });
    for (let x = X(-126); x <= X(-120); x++) for (let y = Y(52); y <= Y(48); y++) sq.push([x, y]);
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(sq) });
  });
  await step(q, "desk", "Skiing's 3D map keeps no stand-in photos under the Winter photos", async () => {
    const DESK_FILL_PIECES = 20;
    await openSki3d(q.page);
    const t = await q.page.evaluate(() => {
      const st = window.tf3dGl().style, n = (id) => (st.tileManagers[id] ? Object.keys(st.tileManagers[id]._inViewTiles._tiles).length : -1);
      return { fill: n("fill"), winter: n("winter"), on: window.tf3dGl().getLayoutProperty("fill", "visibility") !== "none" };
    });
    console.log(`    (${t.winter} Winter pictures in view, ${t.fill} stand-in pictures under them)`);
    if (!t.on || t.winter < 1) throw new Error("Skiing's 3D map isn't on Winter here (nothing to check)");
    if (t.fill > DESK_FILL_PIECES) throw new Error(`${t.fill} stand-in pictures are kept under last winter's photos (at most ${DESK_FILL_PIECES}: they are empty there)`);
  }, 0);
  await q.ctx.close();
  // The Map and ADV topo styles while turning (alex's recording 2026-12-07, 9:11 PM, Adventure moto 3D near Pemberton:
  // "really tired about the rotation problem on my computer", "it really need to stop!!!"). Since those styles are drawn
  // live (2026-12-04) their names sat between the layers that lie on the ground, so MapLibre kept two layers of
  // pictures for every piece of ground: more paint buffers than were ready, each layer took the other's, and all the
  // ground in view was painted again on every frame of a turn (10 to 11 pieces a frame; Skiing and Hunting 1 to 2).
  // Now the ground layers stay together (map3d.js oneStack) and a buffer still showing ground in view is never taken
  // while another can be had. Fails on more than one layer of pictures, or more than DESK_MAP_PAINTS pieces painted
  // per frame of the turn. Before the fix: 2 layers and ~10 a frame in both sports.
  const m = await phone(DESK);
  // alex's recordings 2026-12-10 (computer, Intel graphics, lag readout on): "slow rotation in mtb, ski rotate spped is
  // nice but after a while sometime it lag and adv is laging", "i told you multiple time it needs to stop laging". Each
  // buffer MapLibre made mid-turn (one per piece of hill shading coming into view on the Map and ADV topo maps, one per
  // new paint buffer) asked the graphics card whether it was complete, and the page stopped until the card had caught
  // up: 40 to 150 ms each, about ten times a turn in MTB and Adventure moto, 0.6 s in one frame that made four paint
  // buffers. The question is no longer asked (map3d.js noGpuWait). Counted from the page's start: before the fix every
  // paint buffer of the 3D map asked once (20 or more by the end of a turn).
  await m.page.addInitScript(() => {
    const P = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
    if (!P || P.tfCounted) return;
    P.tfCounted = true; window.tfGpuWaits = 0;
    const ask = P.checkFramebufferStatus;
    P.checkFramebufferStatus = function () { window.tfGpuWaits++; return ask.apply(this, arguments); };
  });
  for (const [sport, label] of [["mtb", "MTB's Map"], ["moto", "Adventure moto's ADV topo"]]) {
    await step(m, "desk", `Turning ${label} in 3D paints each piece of ground once`, async () => {
      const DESK_MAP_PAINTS = 4;
      const page = m.page;
      if (!(await page.locator("#sportMapBtn").count().catch(() => 0))) {   // (also when the step before never got the page)
        await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
        await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
        await wait(1500); await page.keyboard.press("Escape").catch(() => {});
      }
      await tap(page, "#sportMapBtn"); await tap(page, `#sportMenu [data-sport=${sport}]`);
      await page.waitForFunction((s) => (document.getElementById("sport") || {}).value === s, sport, { timeout: 8000 });
      await wait(6000); await page.keyboard.press("Escape").catch(() => {});
      const in3d = () => page.evaluate(() => !!(document.querySelector(".is3d") && window.tf3dGl && window.tf3dGl() && window.tf3dGl().terrain));
      if (!(await in3d().catch(() => { throw new Error("the page went away after the sport was picked"); }))) { await tap(page, "#btn3d"); await page.waitForFunction(() => !!document.querySelector(".is3d"), null, { timeout: 15_000 }).catch(() => {}); await wait(6000); }
      if (!(await in3d().catch((e) => { throw new Error(`the page went away while the 3D map opened: ${String(e.message || e).split("\n")[0]}`); }))) throw new Error("the 3D map didn't open");
      // The view the sport opens on, turned with the mouse like Skiing's steps above. Not a jump to another place: in
      // the Safari engine on the test server the page went away at the jump itself, with or without this change
      // (2026-12-08, tried with the ground layers held in place).
      await page.waitForFunction(() => { const g = window.tf3dGl(); return g.loaded() && !g.isMoving() && g.areTilesLoaded(); }, null, { timeout: 45_000 }).catch(() => {});
      await wait(4000);
      const drawn = await page.evaluate(() => window.tf3dGl().getLayersOrder().filter((id) => id.startsWith("adv-")).length);
      if (!drawn) throw new Error("the map style drawn live isn't on the 3D map here (nothing to check)");
      await page.evaluate(() => {
        const g = window.tf3dGl(), pool = g.painter.renderToTexture.pool;
        const s = window.tfMapTurn = { paints: 0, frames: 0, stacks: 0 };
        if (!pool.tfMapTurn) { pool.tfMapTurn = true; const stamp = pool.stampObject; pool.stampObject = function () { if (g.isMoving()) window.tfMapTurn.paints++; return stamp.apply(this, arguments); }; }
        if (!g.tfMapTurn) { g.tfMapTurn = true; g.on("render", () => { const w = window.tfMapTurn; if (g.isMoving()) { w.frames++; w.stacks = Math.max(w.stacks, (g.painter.renderToTexture._stacks || []).length); } }); }
      });
      const r = await page.evaluate(() => { const b = window.tf3dGl().getCanvas().getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
      await page.mouse.move(r[0], r[1]);
      await page.mouse.down({ button: "right" });
      for (let i = 1; i <= 30; i++) { await page.mouse.move(r[0] + i * 12, r[1] + Math.sin(i / 5) * 15); await wait(40); }
      await page.mouse.up({ button: "right" });
      await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
      const t = await page.evaluate(() => window.tfMapTurn);
      const per = t.frames ? Math.round((t.paints / t.frames) * 10) / 10 : 0;
      console.log(`    (${per} pieces of ground painted per frame of the turn over ${t.frames} frames, in ${t.stacks} layer(s) of pictures)`);
      if (!t.frames) throw new Error("the mouse didn't turn the map");
      if (t.stacks !== 1) throw new Error(`the ground is painted in ${t.stacks} layers of pictures (1 expected: a layer over the ground sits between the ground's layers)`);
      if (per > DESK_MAP_PAINTS) throw new Error(`${per} pieces of ground were painted per frame of the turn (at most ${DESK_MAP_PAINTS}: only the ground coming into view)`);
    }, 0);
    await step(m, "desk", `Turning ${label} in 3D never stops to wait for the graphics card`, async () => {
      const t = await m.page.evaluate(() => ({ waits: window.tfGpuWaits, buffers: window.tf3dGl().painter.renderToTexture.pool._objects.length }));
      console.log(`    (${t.waits} waits on the graphics card since the page opened, ${t.buffers} paint buffers made)`);
      if (t.waits == null) throw new Error("the waits weren't counted (nothing to check)");
      if (!t.buffers) throw new Error("the 3D map made no paint buffer (nothing to check)");
      if (t.waits) throw new Error(`the page stopped ${t.waits} times to ask the graphics card whether a new buffer was complete (never expected)`);
    }, 0);
    // alex's next recording that day (2026-12-10, 10:44 AM, on the version without those waits): "adv working better but
    // skiing and mtb still laging", "i dont want any of them lagging". The frames that still ran long (54 to 60 ms) had
    // 4 to 8 pieces of ground painted in them: MapLibre forgets a piece's picture the frame it leaves the view, so
    // turning a little one way and back painted the same ground from nothing again. The picture is now kept while its
    // buffer isn't needed elsewhere and shown again (map3d.js spreadPaints, "gone"). Fails when a turn one way and back
    // in one drag gives no piece of ground its picture back. Before the fix: none (nothing was kept).
    await step(m, "desk", `Turning ${label} in 3D one way and back shows ground with the picture it had`, async () => {
      const page = m.page;
      const r = await page.evaluate(() => { const b = window.tf3dGl().getCanvas().getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
      if (!(await page.evaluate(() => !!(document.querySelector(".is3d") && window.tf3dGl && window.tf3dGl() && window.tf3dGl().terrain)).catch(() => false))) throw new Error("the 3D map isn't open here (nothing to check)");
      const from = await page.evaluate(() => {
        const g = window.tf3dGl(), pool = g.painter.renderToTexture.pool;
        window.tfMapTurn = { paints: 0, frames: 0, stacks: 0 };
        if (!pool.tfMapTurn) { pool.tfMapTurn = true; const stamp = pool.stampObject; pool.stampObject = function () { if (g.isMoving()) window.tfMapTurn.paints++; return stamp.apply(this, arguments); }; }
        if (!g.tfMapTurn) { g.tfMapTurn = true; g.on("render", () => { const w = window.tfMapTurn; if (g.isMoving()) { w.frames++; w.stacks = Math.max(w.stacks, (g.painter.renderToTexture._stacks || []).length); } }); }
        return g.painter.renderToTexture.tfBack || 0;
      });
      await page.mouse.move(r[0], r[1]);
      await page.mouse.down({ button: "right" });
      for (let i = 1; i <= 30; i++) { await page.mouse.move(r[0] + i * 12, r[1]); await wait(40); }
      for (let i = 29; i >= 0; i--) { await page.mouse.move(r[0] + i * 12, r[1]); await wait(40); }
      await page.mouse.up({ button: "right" });
      await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
      const t = await page.evaluate(() => ({ back: window.tf3dGl().painter.renderToTexture.tfBack || 0, turn: window.tfMapTurn }));
      console.log(`    (${t.back - from} pieces of ground got their picture back, ${t.turn.paints} painted over ${t.turn.frames} frames)`);
      if (!t.turn.frames) throw new Error("the mouse didn't turn the map");
      if (t.back - from < 1) throw new Error("no piece of ground coming back into view was shown with the picture it had (each was painted again from nothing)");
    }, 0);
    // The same recordings: after each release the trail lines over the mountains were built again in one go (89 ms on
    // alex's computer), right as the next turn began. Now a few milliseconds at a time between frames (map3d.js
    // crispBuild), stopped by a move. Fails when a build of 30 ms or more ran in one piece, or one slice took most of it.
    await step(m, "desk", `${label}: the 3D trail lines are built again a little at a time`, async () => {
      await m.page.waitForFunction(() => { const f = window.tf3dFar && window.tf3dFar(); return !!(f && f.took.length && !window.tf3dGl().isMoving()); }, null, { timeout: 20_000 }).catch(() => {});
      await wait(1500);
      const k = await m.page.evaluate(() => { const f = window.tf3dFar && window.tf3dFar(); return f && f.took.length ? f.took[f.took.length - 1] : null; });
      if (!k && sport !== "mtb") { console.log("    (no trail lines over the mountains in this view)"); return; }
      if (!k) throw new Error("no 3D trail lines were built here (nothing to check)");
      const work = k[0] + k[1] + k[2];
      console.log(`    (last build: ${work} ms of work for ${k[3]} points, in ${k[5]} slices, the longest ${k[4]} ms)`);
      if (k[5] == null) throw new Error("the build ran in one piece (slices expected)");
      if (work >= 30 && (k[5] < 2 || k[4] > Math.max(20, work * 0.6))) throw new Error(`a ${work} ms build ran in ${k[5]} slice(s), the longest ${k[4]} ms (a few ms at a time expected)`);
    }, 0);
  }
  // The photo maps while turning (alex's second recording that night, 10:22 PM, Fishing in 3D on Satellite at Whistler:
  // "other sport does it too"; 15 to 28 new frames a second with short stops). The photos were ~1,450 small pictures
  // in view on a wide screen and MapLibre went through each of them several times a frame (~21 ms of processor work a
  // frame). On a computer they now come four to a picture, the same pixels (map3d.js "tfquad"): fails when the
  // Satellite photo is back in 128 px pieces, or when a picture on the graphics card is less than 512 px (a 256 px
  // one at this size would be half as sharp). Before the fix: 128 px pieces, every picture 256 px.
  await step(m, "desk", "Turning a photo map in 3D juggles a quarter as many pictures, as sharp as before", async () => {
    const page = m.page;
    if (!(await page.locator("#sportMapBtn").count().catch(() => 0))) {
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await wait(1500); await page.keyboard.press("Escape").catch(() => {});
    }
    await tap(page, "#sportMapBtn"); await tap(page, "#sportMenu [data-sport=fish]");
    await page.waitForFunction(() => (document.getElementById("sport") || {}).value === "fish", null, { timeout: 8000 });
    await wait(6000); await page.keyboard.press("Escape").catch(() => {});
    const in3d = () => page.evaluate(() => !!(document.querySelector(".is3d") && window.tf3dGl && window.tf3dGl() && window.tf3dGl().terrain));
    if (!(await in3d())) { await tap(page, "#btn3d"); await page.waitForFunction(() => !!document.querySelector(".is3d"), null, { timeout: 15_000 }).catch(() => {}); await wait(6000); }
    if (!(await in3d())) throw new Error("the 3D map didn't open");
    await page.waitForFunction(() => { const g = window.tf3dGl(); return g.loaded() && !g.isMoving() && g.areTilesLoaded(); }, null, { timeout: 60_000 }).catch(() => {});
    await wait(4000);
    const sat = () => page.evaluate(() => {
      const tm = window.tf3dGl().style.tileManagers.sat, tiles = tm && tm.used && tm._inViewTiles;
      if (!tiles) return null;
      const ids = tiles.getAllIds(), px = ids.map((k) => { const x = tiles.getTileById(k); return x && x.texture && x.texture.size ? x.texture.size[0] : 0; }).filter((w) => w > 1);
      return { n: ids.length, loaded: px.length, small: px.filter((w) => w < 512).length, size: tm._source.tileSize };
    });
    let most = await sat();
    if (!most) throw new Error("the Satellite photo isn't on the 3D map in Fishing (nothing to check)");
    const r = await page.evaluate(() => { const b = window.tf3dGl().getCanvas().getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
    await page.mouse.move(r[0], r[1]);
    await page.mouse.down({ button: "right" });
    for (let i = 1; i <= 30; i++) { await page.mouse.move(r[0] + i * 12, r[1] + Math.sin(i / 5) * 15); await wait(40); if (i % 5 === 0) { const s = await sat(); if (s && s.n > most.n) most = s; } }
    await page.mouse.up({ button: "right" });
    await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 20_000 }).catch(() => {});
    const end = await sat();
    if (!end) throw new Error("the Satellite photo left the 3D map during the turn");
    console.log(`    (${most.n} Satellite pictures in view at most; ${end.loaded} on the graphics card, ${end.small} of them under 512 px)`);
    if (end.size < 256) throw new Error(`the Satellite photo is in ${end.size} px pieces (256 expected on a computer: four photos to a picture)`);
    if (end.small) throw new Error(`${end.small} of the ${end.loaded} Satellite pictures are under 512 px: less sharp than the four 256 px photos they stand for`);
  }, 0);
  await m.ctx.close();
}

// The ride page (My rides, recording) on its own.
async function ridePage(dev) {
  const p = await phone(dev === "desk" ? DESK : PHONE);
  await step(p, "ride", "Open My rides (ride.html)", () => p.page.goto(SITE + "ride.html#rides", { waitUntil: "domcontentloaded", timeout: 60_000 }), 4000);
  // MTB review 2026-12-10 (U12, alex picked "Yes, My rides only"): ride.html had a Record ride tab, a second recorder
  // next to the map's Ride › Start riding. With no ride running it opens on My rides and shows no tabs.
  await step(p, "ride", "My rides: opens on the list, no Record ride tab", async () => {
    await p.page.goto(SITE + "ride.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await p.page.waitForSelector("#viewRides", { state: "visible", timeout: 10_000 });
    if (await p.page.evaluate(() => { const t = document.getElementById("rideTabs"); return !!(t && t.offsetParent); })) throw new Error("the Record ride / My rides tabs still show");
    if (await p.page.evaluate(() => !!document.getElementById("viewRecord").offsetParent)) throw new Error("the Record ride page shows");
  });
  await p.ctx.close();
}

// Sign-in person check (CAPTCHA on in Supabase since 2026-11-21): on every page with a sign-in box, Sign in, Create an
// account and Email me a code each send Cloudflare's answer, and a refused one shows our own words, never Supabase's.
// Cloudflare's script is a stand-in that answers at once; Supabase's sign-in addresses are answered here, nothing is sent.
async function signIn(dev) {
for (const file of ["index.html", "ride.html", "usage.html"]) {
  const p = await phone(dev === "desk" ? DESK : PHONE), { page } = p;
  const sent = [];
  await page.route("https://challenges.cloudflare.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: `window.turnstile = { n: 0,
    render(el, o) { this.o = o; setTimeout(() => o.callback("stand-in-" + ++this.n), 50); return "w"; },
    reset() { setTimeout(() => this.o.callback("stand-in-" + ++this.n), 50); } };` }));
  await page.route(/supabase\.co\/auth\/v1\/(token|signup|otp)/, (r) => {
    const b = JSON.parse(r.request().postData() || "{}");
    sent.push({ what: new URL(r.request().url()).pathname.split("/").pop(), token: !!(b.gotrue_meta_security && b.gotrue_meta_security.captcha_token) });
    r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code: 400, error_code: "captcha_failed", msg: "captcha protection: request disallowed (stand-in)" }) });
  });
  const flow = (name, act) => step(p, "signin", `${file}: ${name} sends the person check`, async () => {
    const n = sent.length;
    await act();
    for (let i = 0; i < 60 && sent.length === n; i++) await wait(250);
    const s = sent[n];
    if (!s) throw new Error("nothing was sent to Supabase");
    if (!s.token) throw new Error(`${s.what} was sent without Cloudflare's answer`);
    await wait(300);
    const msg = await page.textContent("#acctMsg");
    if (/captcha protection|captcha_token/i.test(msg)) throw new Error(`a refused check shows Supabase's own words: "${msg}"`);
  }, 300);
  await step(p, "signin", `${file}: open the sign-in box`, async () => {
    await page.goto(SITE + file, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForFunction(() => window.tfAccount && window.tfAccount.open, null, { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 3000 }).catch(() => {});
    await page.evaluate(() => window.tfAccount.open());
    await page.waitForSelector("#acctEmail", { state: "visible", timeout: 8000 });
    await page.evaluate(() => { const h = document.getElementById("acctHave"); if (h && !h.hidden) h.click(); });
    await page.fill("#acctEmail", "probe@example.com");
    await page.fill("#acctPass", "probe-password-1");
  });
  await flow("Sign in", () => page.click("#acctSend"));
  await flow("Email me a code", () => page.click("#acctLink"));
  await flow("Create an account", async () => { await page.click("#acctNew"); await page.fill("#acctPass", "probe-password-1"); await page.click("#acctSend"); });
  await p.ctx.close();
}
}

// ---------- Card rules: a closed place never invites the activity (alex 2026-11-30, #1076) ----------
// A Fishing spot inside an ecological reserve showed "Plan a fishing trip here", Fish here and What to use, with nothing
// saying fishing is banned there (alex found it). A spot or place card inside a closure, reserve or no-activity area
// must lead with the rule and its source and show no button that invites the activity. For each sport: a spot inside
// such a place (the card must lead with the rule, without those buttons), and one outside (the same buttons must show
// there, so the check would notice if they were renamed). Places picked for being large and lasting.
const CLOSED = {
  fish: { api: "tfFish", card: "#fsSpot", stop: ".fs-stop", head: "No fishing here", inside: [50.2339, -124.6946, "East Redonda Island Ecological Reserve"],
    outside: [49.9, -123.0, "Garibaldi area"], after: "#fsLand, #fsBait, #fsWater", invite: ".tp-place-go, .tp-addto, .fs-routebtn", empty: ["#fsBait", "#fsWater"] },
  hunt: { api: "tfHunt", card: "#hnSpot", stop: ".hn-stop", head: "No hunting here", inside: [51.40, -116.55, "Yoho National Park"],
    outside: [50.5, -122.5, "Lillooet area"], after: ".hn-zone, .hn-chips", invite: ".tp-place-go, .tp-addto, .hn-chip.hn-season" },
  moto: { api: "tfMoto", card: "#motoPane", stop: ".mt-stop", head: "Riding restricted here", inside: [51.40, -116.55, "Yoho National Park"],
    after: "[data-can], [data-near]" },
};
async function closedCards() {
  for (const sport of Object.keys(CLOSED).filter((s) => SPORTS.includes(s))) {
    const c = CLOSED[sport], p = await phone(), { page } = p;
    let ready = false;
    await step(p, "cards", `${NAMES[sport]}: open`, async () => {
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await wait(500);
      await page.keyboard.press("Escape").catch(() => {});
      await tap(page, "#sportMapBtn");
      await tap(page, `#sportMenu [data-sport=${sport}]`);
      await page.waitForFunction((k) => window[k] && window[k].spot, c.api, { timeout: 15_000 });
      ready = true;
    }, 300);
    if (!ready) { await p.ctx.close(); continue; }
    const read = ([c]) => {
      const card = document.querySelector(c.card), on = (e) => e && e.offsetParent !== null;
      const stop = card && [...card.querySelectorAll(c.stop)].find(on);
      const later = stop ? [...card.querySelectorAll(c.after)].filter((e) => on(e) && e.textContent.trim()) : [];
      return {
        stop: stop ? stop.textContent.replace(/\s+/g, " ").trim() : "",
        leads: !!stop && later.every((e) => stop.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING),
        invites: c.invite && card ? [...card.querySelectorAll(c.invite)].filter(on).map((e) => e.textContent.replace(/\s+/g, " ").trim().slice(0, 40)) : [],
        filled: (c.empty || []).filter((s) => { const e = document.querySelector(s); return on(e) && e.textContent.trim(); }),
      };
    };
    const open = async ([lat, lon]) => {
      await page.evaluate(([k, a, o]) => window[k].spot(a, o), [c.api, lat, lon]);
      await page.waitForFunction(([c]) => { const s = document.querySelector(c.card); return s && s.offsetParent !== null && s.textContent.trim().length > 40; }, [c], { timeout: 15_000 });
      // The land and the rules fill in after the card opens: wait for the rule note or the trip button, then a moment.
      await page.waitForFunction(([c]) => { const s = document.querySelector(c.card); return !!s && !!s.querySelector([c.stop, c.invite].filter(Boolean).join(", ")); }, [c], { timeout: 15_000 }).catch(() => {});
      await wait(2000);
      return page.evaluate(read, [c]);
    };
    await step(p, "cards", `${NAMES[sport]}: a spot in ${c.inside[2]} leads with the rule, nothing invites`, async () => {
      const r = await open(c.inside);
      if (!r.stop.startsWith(c.head)) throw new Error(`the card doesn't say "${c.head}" (${r.stop ? `says "${r.stop.slice(0, 60)}"` : "no rule note"}) (if the app is right, the place's outline may have moved: pick another spot)`);
      if (!r.leads) throw new Error("the rule isn't at the top of the card");
      if (r.invites.length) throw new Error(`shows ${r.invites.map((t) => `"${t}"`).join(", ")} where it is banned`);
      if (r.filled.length) throw new Error(`fills ${r.filled.join(", ")} (what to fish, what to use) where fishing is banned`);
    }, 300);
    if (c.outside && c.invite) await step(p, "cards", `${NAMES[sport]}: a spot outside (${c.outside[2]}) still shows its trip button`, async () => {
      const r = await open(c.outside);
      if (r.stop.startsWith(c.head)) throw new Error(`says "${c.head}" outside the closed place`);
      if (!r.invites.length) throw new Error("no trip button: the check above can't tell if one shows (renamed?)");
    }, 300);
    await p.ctx.close();
  }
  if (SPORTS.includes("fish")) await fishShutCheck();
}
// A lake closed today by its own rule (Fishing review A1 + A2, 2026-12-10): on Dec 10 "Where to fish today" put Alta Lake
// first while BC's synopsis reads "No Fishing Dec 1-Mar 31" for it, and its card invited a fishing trip. The page's clock
// is set to Dec 10 2026 (closed) and then Jul 10 2026 (open): the card must lead with the closure on the first and show its
// trip button on the second, and Where to fish today must leave it out on the first. The synopsis reader itself is checked
// on lines from the synopsis that close all of a water, part of a river, or only some months.
async function fishShutCheck() {
  const p = await phone(), { page } = p;
  const ALTA = [50.1127, -122.9822];
  // Fixed spots file near Whistler: one boat ramp and one paragliding take-off named "... Launch" (review B7, 2026-12-11:
  // the ADV review saw "Rainbow Mountain Paraglide Launch" drawn as a Fishing boat launch).
  await page.route("**/data/fishing/spots.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ spots: [
    [50.1361, -122.9539, 2, "Test Boat Launch", "parking"], [50.145, -122.9845, 2, "Rainbow Mountain Paraglide Launch", ""], [50.1462, -122.986, 2, "Test Hang Gliding Launch", ""]] }) }));
  await step(p, "cards", "Fishing: a lake closed today by its own rule leads with it and leaves Where to fish today", async () => {
    await page.clock.setFixedTime(new Date("2026-12-10T19:00:00Z"));
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await tap(page, "#sportMapBtn");
    await tap(page, "#sportMenu [data-sport=fish]");
    await page.waitForFunction(() => window.tfFish && window.tfFish.trip && window.tfFish.trip.bcShut, null, { timeout: 15_000 });
    const lines = await page.evaluate(() => { const f = window.tfFish.trip.bcShut; return {
      all: f("No Fishing Dec 1-Mar 31"), year: f("No Fishing"), summer: f("No Fishing July 15-Aug 31"), part: f("No Fishing from the falls to the bridge, Dec 1-Mar 31"),
      first: f("No Fishing Dec 1-May 31, No Fishing from Menzies Bay to Morton Lake"), two: f("No Fishing Dec 1-May 31 and July 15-Aug 31") }; });
    const want = { all: true, year: true, summer: false, part: false, first: true, two: true };
    const bad = Object.keys(want).filter((k) => !!lines[k] !== want[k]);
    if (bad.length) throw new Error(`synopsis lines read wrong on Dec 10: ${bad.join(", ")}`);
    await page.evaluate(([a, b]) => { window.tfLeaflet.setView([a, b], 13); window.tfFish.spot(a, b, "Alta Lake"); }, ALTA);
    await page.waitForFunction(() => { const s = document.querySelector("#fsSpot .fs-stop"); return s && /Closed to fishing now/.test(s.textContent); }, null, { timeout: 20_000 })
      .catch(() => { throw new Error("Alta Lake's card on Dec 10 doesn't lead with \"Closed to fishing now\" (its rule: No Fishing Dec 1-Mar 31)"); });
    await wait(1500);
    const r = await page.evaluate(() => ({ trip: [...document.querySelectorAll("#fsSpot .tp-place-go")].filter((e) => e.offsetParent).length,
      bait: (document.getElementById("fsBait") || {}).textContent || "", today: (document.getElementById("fsToday") || {}).textContent || "" }));
    if (r.trip) throw new Error("Alta Lake's card on Dec 10 still shows Plan a fishing trip here");
    if (r.bait.trim()) throw new Error("Alta Lake's card on Dec 10 still shows What to use");
    if (/Alta Lake/.test(r.today)) throw new Error("Where to fish today lists Alta Lake on Dec 10");
  }, 300);
  // Fable bug hunt 2026-12-11 (no one had seen these yet; each failed on main before its fix):
  // A1 a closure over new year ("No Fishing Dec 1-Mar 31") read as over on its last day, Mar 31. B2 "Northern Pikeminnow"
  // got pike picks, "Rainbow Smelt" rainbow trout picks, "Speckled Dace" brook trout picks. B3 a water within 50 to 150 km
  // of a big lake or river got that water's forage note (Rice Lake: Lake Ontario's alewife; a Fraser Valley lake: the
  // Fraser's eulachon). B4 Nova Scotia's cod season, "3rd Sat of June to Labour Day", showed "Open now" from June 15, and
  // Newfoundland's Saturday-to-Monday season on weekdays. C1 the rating's first star turned into a line icon, so 2 of 5
  // read as outline, star, outline. C3 Lillooet, Williams Lake and Prince George got the coast's hatch chart.
  await step(p, "cards", "Fishing: last day of a closure, fish picks, local notes, sea seasons, stars, hatch region", async () => {
    const r = await page.evaluate(async () => {
      const T = window.tfFish.trip, B = window.tfFishBait, day = (d) => new Date(d + "T19:00:00Z");
      const box = document.createElement("div"); document.getElementById("fishPane").appendChild(box);
      box.innerHTML = T.stars ? T.stars(2) : "";
      await new Promise((ok) => setTimeout(ok, 400));
      const out = { hooks: !!(T.seaOpen && T.hatchRegion && T.stars && B && B.local),
        last: !!T.bcShut("No Fishing Dec 1-Mar 31", day("2027-03-31")), after: !!T.bcShut("No Fishing Dec 1-Mar 31", day("2027-04-01")), first: !!T.bcShut("No Fishing Dec 1-Mar 31", day("2026-12-01")),
        junk: B.fishKeys(["Northern Pikeminnow", "Northern Pike Minnow", "Rainbow Smelt", "Speckled Dace", "Quillback Carpsucker", "Atlantic Herring"]).join(), real: B.fishKeys(["Northern Pike", "Rainbow Trout", "Speckled Trout", "Common Carp"]).join(),
        rice: B.local(44.3, -78.3, "Rice Lake", "lake"), ont: B.local(43.7, -77.9, "Lake Ontario", "lake"), valley: B.local(49.22, -122.6, "Whonnock Lake", "lake"), fraser: B.local(49.2, -122.5, "Fraser River", "river"),
        noName: B.local(43.7, -77.9, "", "lake"), kamLake: B.local(50.6, -120.4, "Jacko Lake", "lake"), kamRiver: B.local(50.68, -120.35, "Thompson River", "river"),
        cod: [["2026-06-17", false], ["2026-06-20", true], ["2026-09-07", true], ["2026-09-08", false], ["2027-06-18", false], ["2027-06-19", true]].filter(([d, w]) => T.seaOpen("marW", 1, d + "T16:00:00") !== w).map((x) => x[0]).join(),
        nl: [["2026-07-08", false], ["2026-07-11", true], ["2026-07-13", true], ["2026-09-22", true]].filter(([d, w]) => T.seaOpen("nlSW", 0, d + "T16:00:00") !== w).map((x) => x[0]).join(),
        // Round 2: C7 a gauge's days-old last reading was shown as its flow now; C12 "Sea 8°" at a lake 40 km inland, 271 m up.
        old: T.stale ? [T.stale(new Date(Date.now() - 3 * 86400e3).toISOString()), T.stale(new Date(Date.now() - 3600e3).toISOString())].join() : "missing",
        sea: T.atSea ? [T.atSea({ elevation: 271 }, 50.1145, -122.9795), T.atSea({ elevation: 0 }, 50.1145, -122.9795), T.atSea({}, 50.1145, -122.9795)].join() : "missing",
        // C8: two waters with one name in a region (Deer Lake in units 2-8 and 2-18): the card showed both lakes' rules.
        deer: T.bcMine ? (await T.bcMine([["DEER LAKE", "2-8", ["a"]], ["DEER LAKE", "2-18", ["b"]]], 49.2365, -122.972)).map((x) => x[1]).join() : "missing",
        deerFar: T.bcMine ? (await T.bcMine([["DEER LAKE", "2-8", ["a"]], ["DEER LAKE", "2-18", ["b"]]], 60, -100)).length : "missing",
        stars: [box.querySelectorAll("svg").length, (box.textContent.match(/★/g) || []).length],
        reg: [[53.9, -122.75, "west"], [50.69, -121.94, "west"], [52.13, -122.14, "west"], [50.67, -120.33, "west"], [50.12, -122.95, "coast"], [49.7, -123.15, "coast"], [49.38, -121.44, "coast"], [54.52, -128.6, "coast"], [49.2, -123.1, "coast"]]
          .filter(([a, b, w]) => T.hatchRegion(a, b) !== w).map((x) => `${x[0]},${x[1]}`).join("; ") };
      box.remove();
      return out;
    });
    if (!r.hooks) throw new Error("the test hooks are missing (tfFish.trip.seaOpen, hatchRegion, stars or tfFishBait.local)");
    if (!r.last || r.after || !r.first) throw new Error(`"No Fishing Dec 1-Mar 31": closed on Dec 1 ${r.first}, on Mar 31 ${r.last}, on Apr 1 ${r.after}; wanted true, true, false`);
    if (r.junk !== "smelt") throw new Error(`pikeminnow, smelt, dace, carpsucker and sea herring read as: ${r.junk || "(none)"}; wanted only smelt`);
    if (["brook", "pike", "rainbow", "carp"].some((k) => !r.real.split(",").includes(k))) throw new Error(`pike, rainbow trout, speckled trout and carp read as: ${r.real}`);
    if (r.rice || r.valley || r.noName || r.kamRiver) throw new Error(`a local forage note on the wrong water: Rice Lake "${r.rice}", Whonnock Lake "${r.valley}", no name "${r.noName}", Thompson River "${r.kamRiver}"`);
    if (r.ont !== "Lake Ontario" || r.fraser !== "the lower Fraser" || r.kamLake !== "the Kamloops lakes") throw new Error(`a water lost its own forage note: Lake Ontario "${r.ont}", Fraser River "${r.fraser}", Jacko Lake "${r.kamLake}"`);
    if (r.cod) throw new Error(`Nova Scotia cod (3rd Sat of June to Labour Day) reads wrong on ${r.cod}`);
    if (r.nl) throw new Error(`Newfoundland south and west cod (Sat to Mon) reads wrong on ${r.nl}`);
    if (r.stars[0] || r.stars[1] !== 5) throw new Error(`a 2 of 5 rating draws ${r.stars[0]} line icon(s) and ${r.stars[1]} stars; wanted 0 and 5`);
    if (r.reg) throw new Error(`hatch chart region wrong at ${r.reg}`);
    if (r.deer !== "2-8" || r.deerFar !== 2) throw new Error(`Deer Lake in Burnaby (unit 2-8) got the lines of unit(s) ${r.deer}; a spot with no unit kept ${r.deerFar} of 2 lines`);
    if (r.old !== "true,false") throw new Error(`a 3-day-old and a 1-hour-old gauge reading read as old: ${r.old}; wanted true,false`);
    if (r.sea !== "false,true,true") throw new Error(`sea numbers at 271 m, at 0 m and with no height: ${r.sea}; wanted false,true,true`);
  }, 300);
  // C10: tide times were written in the time zone of the spot's weather, so a Halifax station tapped from Whistler showed
  // Pacific time (4 hours off) until Halifax's weather came, and for good when it didn't. Each place now gets its own clock offset.
  await step(p, "cards", "Fishing: tide times use the station's own time zone", async () => {
    const TZ = /api\.open-meteo\.com\/v1\/forecast\?latitude=44\.6/, DOWN = /api\.open-meteo\.com\/v1\/forecast\?latitude=47\.5/;
    await page.route(TZ, (rt) => rt.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ utc_offset_seconds: -14400, timezone: "America/Halifax", current: { weather_code: 0 } }) }));
    await page.route(DOWN, (rt) => rt.abort());
    let r;
    try {
      r = await page.evaluate(async () => { const T = window.tfFish.trip; if (!T.zoneAt || !T.clockIn) return null;
        const z = await T.zoneAt(44.65, -63.57), t0 = Date.now(), none = await T.zoneAt(47.56, -52.71);
        // 18:00 UTC: 2 PM in Halifax in winter, 3 PM in summer (the day's own clock, also after a clock change)
        return { z, none, wait: Date.now() - t0, winter: T.clockIn(Date.UTC(2026, 11, 10, 18), z), summer: T.clockIn(Date.UTC(2026, 6, 10, 18), z) }; });
    } finally { await page.unroute(TZ); await page.unroute(DOWN); }
    if (!r) throw new Error("the test hooks are missing (tfFish.trip.zoneAt, clockIn)");
    if (r.z !== "America/Halifax") throw new Error(`a Halifax tide station's time zone reads "${r.z}" from Whistler; wanted America/Halifax`);
    if (!/2:00 p\.m\.$/.test(r.winter) || !/3:00 p\.m\.$/.test(r.summer)) throw new Error(`18:00 UTC at Halifax reads "${r.winter}" in December and "${r.summer}" in July; wanted 2:00 p.m. and 3:00 p.m. (the app's one way of writing a time)`);
    if (r.none !== "" || r.wait > 2000) throw new Error(`with the time zone lookup down the answer was "${r.none}" after ${r.wait} ms; wanted "" (the device's zone) within 2 s, never the last spot's`);
  }, 300);
  // B1: far out (zoom 7, where the gauges layer starts) no readings were asked for at all, so every gauge was grey; and a
  // busy view has more readings than one answer holds (10,000), which left some gauges without theirs.
  await step(p, "cards", "Fishing: river gauges get readings far out, page by page", async () => {
    const asked = [];
    await page.route(/api\.weather\.gc\.ca\/collections\/hydrometric-realtime\/items/, (rt) => {
      const u = new URL(rt.request().url()); asked.push(u.search);
      const off = +(u.searchParams.get("offset") || 0);
      rt.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ numberMatched: 10001, numberReturned: 1,
        features: [{ properties: { STATION_NUMBER: off ? "TESTPAGE2" : "TESTPAGE1", DATETIME: "2026-12-10T18:00:00Z", LEVEL: 1, DISCHARGE: 5 } }] }) });
    });
    // A new device has the River flow gauges layer off (2026-12-12): Today and the bite estimate still need the flow near
    // the spot (main's phone check went red when this step met that change: no readings were asked for at all).
    await page.evaluate(() => { const b = document.querySelector('#fsLayerList [data-k="gauges"]'); if (b && b.checked) { b.checked = false; b.dispatchEvent(new Event("change", { bubbles: true })); } window.tfFish.spot(50.1127, -122.9822, "Alta Lake"); });
    let t0 = Date.now();
    while (!asked.length && Date.now() - t0 < 12_000) await wait(250);
    if (!asked.length) throw new Error("with the River flow gauges layer off, no readings were asked for around the spot (Today and the bite estimate have no river flow)");
    const sb = (new URLSearchParams(asked[0]).get("bbox") || "").split(",").map(Number);
    if (!(sb[2] - sb[0] < 3 && sb[3] - sb[1] < 2)) throw new Error(`with the layer off the readings box is ${(sb[2] - sb[0]).toFixed(1)}° by ${(sb[3] - sb[1]).toFixed(1)}°; wanted only the spot's surroundings`);
    await wait(1500);
    asked.length = 0;
    await page.evaluate(() => { const b = document.querySelector('#fsLayerList [data-k="gauges"]'); if (b && !b.checked) { b.checked = true; b.dispatchEvent(new Event("change", { bubbles: true })); } window.tfLeaflet.setView([50.1, -122.9], 7, { animate: false }); });
    t0 = Date.now();
    while (asked.length < 2 && Date.now() - t0 < 12_000) await wait(250);
    await page.unroute(/api\.weather\.gc\.ca\/collections\/hydrometric-realtime\/items/);
    if (!asked.length) throw new Error("at zoom 7 with River flow gauges on, no readings were asked for");
    if (!asked.some((q) => /offset=10000/.test(q))) throw new Error("10,001 readings in view but the second page was never asked for");
    const bb = (new URLSearchParams(asked[0]).get("bbox") || "").split(",").map(Number);
    if (!(bb[2] - bb[0] <= 16.01 && bb[3] - bb[1] <= 11.01)) throw new Error(`the readings box is ${(bb[2] - bb[0]).toFixed(1)}° by ${(bb[3] - bb[1]).toFixed(1)}°; wanted 16 by 11 at most`);
  }, 300);
  await step(p, "cards", "Fishing: the same lake in July shows its trip button", async () => {
    await page.clock.setFixedTime(new Date("2026-07-10T19:00:00Z"));
    await page.evaluate(([a, b]) => window.tfFish.spot(a, b, "Alta Lake"), ALTA);
    await page.waitForFunction(() => document.querySelector("#fsSpot .tp-place-go"), null, { timeout: 15_000 })
      .catch(() => { throw new Error("no trip button on Alta Lake in July (renamed? then the check above can't see it either)"); });
    await wait(2500);
    if (await page.evaluate(() => !!document.querySelector("#fsSpot .fs-stop"))) throw new Error("Alta Lake's card says closed in July");
  }, 300);
  // Paragliding and hang gliding take-offs named "... Launch" aren't boat launches (review B7, 2026-12-11).
  await step(p, "cards", "Fishing: a paragliding launch isn't drawn as a boat launch", async () => {
    await page.evaluate(([a, b]) => window.tfLeaflet.setView([a, b], 13), ALTA);
    const got = await page.waitForFunction(() => { const l = window.tfFish.trip.launchesNear(50.14, -122.97, 10); return l.some((x) => x.name === "Test Boat Launch") && l.map((x) => x.name); }, null, { timeout: 20_000 })
      .then((h) => h.jsonValue()).catch(() => { throw new Error("the test boat launch never loaded near Whistler (Boat launches layer off at zoom 13?)"); });
    const bad = got.filter((n) => /glid/i.test(n));
    if (bad.length) throw new Error(`drawn as boat launches: ${bad.join(", ")}`);
  }, 300);
  // A fishing trip's Rules say a water is closed on its dates (review B6, 2026-12-10: the trips list offered Alta Lake
  // for a December trip with nothing said).
  await step(p, "cards", "Fishing trip: closed on its dates leads the Rules", async () => {
    const r = await page.evaluate(async ([a, b]) => { const f = window.tfFish.trip.shutOn; return f ? [await f(a, b, "Alta Lake", ["2026-07-10", "2026-12-12"]), await f(a, b, "Alta Lake", ["2026-07-10", "2026-07-11"])] : null; }, ALTA);
    if (!r) throw new Error("tfFish.trip.shutOn is missing");
    if (!r[0] || r[0].day !== "2026-12-12") throw new Error(`a July 10 + Dec 12 trip at Alta Lake: ${JSON.stringify(r[0])}, wanted closed on 2026-12-12`);
    if (r[1]) throw new Error("a July trip at Alta Lake reads closed");
  }, 300);
  await p.ctx.close();
}

// ---------- Loops: as long as asked, from a parking lot, no bike park trails (alex 2026-12-01) ----------
// alex asked Adventure moto for a 4 h loop and got 12 h (fixed 2026-11-30), and loops must start and end at a public
// parking lot and never use lift-access trails (alex 2026-10-26). MTB's ready-made loops (loops.js) are built on the
// phone from the map's trails: for 1, 2 and 3 h asked, in riding areas around Whistler, Squamish, Pemberton and Kamloops,
// every loop shown must be the closest to the time asked among that level's loops ("Different loop" goes through the
// others), never more than LOOP_LONG or less than LOOP_SHORT times it (the app's own estimate, counting the ride from
// the parking lot), start at a parking lot, and use no bike park trail; Whistler Bike Park gets no loop. (On main before
// this check, a 1 h Technical loop at Westside was 2.9 h while a 1.1 h one was further down the list.) Loops the app
// labels "longer/shorter than you asked" pass inside those limits: a small area may have nothing closer.
// Adventure moto's loops need the route server, cut off here: see scripts/moto-loop-check.mjs.
const LOOP_AREAS = ["Lost Lake", "Westside", "Alice Lake", "Diamond Head", "Smoke Bluffs & Crumpit Woods", "Mackenzie Basin", "Kenna Cartwright"];
const LOOP_LONG = 2, LOOP_SHORT = 0.5;
async function loopCheck() {
  if (!SPORTS.includes("mtb")) return;
  const p = await phone(), { page } = p;
  let ready = false;
  // A ready-made loam file 13 hours old (GitHub skips many of its 6-hourly runs: on Dec 8 it ran at 02:16 and 18:44 UTC
  // only). MTB review 2026-12-09, A2: the app threw away a file over 7 h old, so Prime loam waited 13 to 33 s for live
  // readings. Now it draws from it at once and reads live right after. Open-Meteo is cut off here, as in the step above.
  {
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), cells = {};
    for (let la = 50.6; la <= 50.8; la += 0.02) for (let lo = -120.5; lo <= -120.2; lo += 0.02)
      cells[`${(Math.round(la * 50) / 50).toFixed(2)},${(Math.round(lo * 50) / 50).toFixed(2)}`] = [day(0), `${day(0)}T08:00`, [0.26, 0, 6.5, 2.1], [[day(1), 0.27, 0, 7]]];
    await page.route("**/data/loam-now.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: 1, at: new Date(Date.now() - 13 * 3600e3).toISOString(), cells }) }));
  }
  await step(p, "loops", "MTB: open", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfLoops && window.tfLoops.build && window.tfZoneTrails, null, { timeout: 20_000 });
    ready = true;
  }, 300);
  if (ready) await step(p, "loops", "MTB: Loam from a ready-made file 13 h old in 3 s", async () => {
    const v = await page.evaluate(() => Promise.race([window.tfLoamAt([[50.68, -120.36]]), new Promise((ok) => setTimeout(() => ok("waited 3 s"), 3000))]));
    if (!Array.isArray(v) || typeof v[0] !== "number") throw new Error(`no Loam index from the file: ${JSON.stringify(v)}`);
  }, 0);
  await page.unroute("**/data/loam-now.json");   // the loop checks below read what they always did
  // The loops shown for h hours asked, each with the times of its level's other choices ("Different loop").
  const build = (name, h) => page.evaluate(async ([name, h]) => {
    const all = await (await fetch("data/riding-areas.json")).json(), a = (all.areas || all).find((x) => x.name === name);
    if (!a) return null;
    window.tfLoops.setWant({ h });
    const out = await window.tfLoops.build(a), loops = [];
    for (const l of out) {
      const others = [];
      for (let i = 1; i < l.alt; i++) { const o = (await window.tfLoops.build(a, { [l.k]: i })).find((x) => x.k === l.k); if (o && o.est && o.est.h != null) others.push(o.est.h); }
      // Read from the trail's own map tags, not from the app's tfLiftOnly, so a gap there shows here (review 2026-12-04).
      const parkTags = (t) => t.lift || !!(t.tags && (t.tags["tf:lift"] || t.tags.bicycle === "customers" || /\bbike park\b/i.test(t.tags.network || "")));
      // A trail nearer another riding area's middle is that area's (Fable MTB review 2026-12-04: Lost Lake's Classic was
      // Rainbow-side trails, Smoke Bluffs' loops Diamond Head's).
      const km = (x, y) => Math.hypot((x[1] - y[1]) * 111.32 * Math.cos(x[0] * Math.PI / 180), (x[0] - y[0]) * 110.57);
      const oth = (all.areas || all).filter((o) => o.name !== a.name && o.zone === a.zone && Array.isArray(o.c));
      const foreign = l.trails.filter((t) => oth.some((o) => km(t.c, o.c) < km(t.c, a.c))).map((t) => t.name);
      loops.push({ name: l.name, h: l.est && l.est.h, others, lot: !!l.lot, park: l.trails.filter(parkTags).map((t) => t.name), foreign });
    }
    return { lift: !!out.lift, loops };
  }, [name, h]);
  if (ready) {
    await step(p, "loops", "MTB: Whistler Bike Park gets no pedal loop", async () => {
      const r = await build("Whistler Bike Park", 2);
      if (!r) throw new Error("Whistler Bike Park isn't in data/riding-areas.json any more");
      if (!r.lift || r.loops.length) throw new Error(`it gets ${r.loops.length} loop(s)`);
    }, 0);
    for (const h of [1, 2, 3]) await step(p, "loops", `MTB: ${h} h loops are the closest to ${h} h, from a parking lot, no bike park trails`, async () => {
      const bad = [];
      for (const name of LOOP_AREAS) {
        const r = await build(name, h);
        if (!r) { bad.push(`${name} isn't in data/riding-areas.json any more`); continue; }
        if (!r.loops.length) bad.push(`${name}: no loop`);
        for (const l of r.loops) {
          if (l.h == null) bad.push(`${name} ${l.name}: no time estimate`);
          else if (l.h > h * LOOP_LONG || l.h < h * LOOP_SHORT) bad.push(`${name} ${l.name}: ${l.h.toFixed(1)} h for ${h} h asked`);
          else {
            const off = (x) => Math.abs(Math.log(x / h)), best = Math.min(off(l.h), ...l.others.map(off));
            if (off(l.h) > best + 0.05) bad.push(`${name} ${l.name}: ${l.h.toFixed(1)} h shown for ${h} h asked, while a ${l.others.find((x) => off(x) === best).toFixed(1)} h one is under Different loop`);
          }
          if (!l.lot) bad.push(`${name} ${l.name}: no parking lot`);
          if (l.park.length) bad.push(`${name} ${l.name}: bike park trail ${l.park.join(", ")}`);
        }
      }
      if (bad.length) throw new Error(bad.slice(0, 6).join("; ") + (bad.length > 6 ? `; and ${bad.length - 6} more` : ""));
    }, 0);
    // Resort areas: no pedal loop uses a lift-served bike park trail. The Fable MTB review (2026-12-04) found Sun Peaks
    // Bike Park trails (network tag only), Silver Star's Rockstar and Fernie's Megasaurus (own MTB tags) in pedal loops.
    await step(p, "loops", "MTB: no bike park trail in loops at resorts", async () => {
      const bad = [];
      for (const name of ["Sun Peaks", "Silver Star", "Big White", "Panorama", "Kicking Horse", "Fernie", "Revelstoke"]) {
        const r = await build(name, 2);
        if (!r) continue;
        for (const l of r.loops) if (l.park.length) bad.push(`${name} ${l.name}: ${l.park.slice(0, 3).join(", ")}`);
      }
      if (bad.length) throw new Error(bad.slice(0, 6).join("; ") + (bad.length > 6 ? `; and ${bad.length - 6} more` : ""));
    }, 0);
    // With no length asked, an area's loops use its own trails (Fable MTB review 2026-12-04: Lost Lake's Classic was
    // Rainbow-side trails, Smoke Bluffs' loops Diamond Head's). A length its own trails can't reach may borrow nearby ones.
    await step(p, "loops", "MTB: loops use the area's own trails", async () => {
      const bad = [];
      for (const name of ["Lost Lake", "Rainbow", "Smoke Bluffs & Crumpit Woods", "Garibaldi Highlands", "Westside", "Alice Lake"]) {
        const r = await build(name, null);
        if (!r) continue;
        for (const l of r.loops) if (l.foreign.length) bad.push(`${name} ${l.name}: ${l.foreign.slice(0, 3).join(", ")}`);
      }
      if (bad.length) throw new Error(bad.slice(0, 6).join("; ") + (bad.length > 6 ? `; and ${bad.length - 6} more` : ""));
    }, 0);
    // No loop uses a trail closed now (MTB review 2026-12-09, A1: in December, Westside's Technical loop and Big day used
    // Lord of the Squirrels, which leads its own card with "Closed for the winter now"). The phone test's date decides
    // what is closed; from November to May this fails without the fix (Whistler's alpine network).
    await step(p, "loops", "MTB: no loop uses a trail closed now", async () => {
      const bad = await page.evaluate(async () => {
        const all = await (await fetch("data/riding-areas.json")).json(), out = [];
        if (!window.tfClosures || !window.tfClosures.closedNow) return ["tfClosures.closedNow is missing"];
        for (const name of ["Westside", "Rainbow", "Lost Lake"]) {
          const a = (all.areas || all).find((x) => x.name === name);
          if (!a) continue;
          for (const l of await window.tfLoops.build(a)) for (const t of l.trails) { const why = await window.tfClosures.closedNow(t); if (why) out.push(`${name} ${l.name}: ${t.name} (${why})`); }
        }
        return out;
      });
      if (bad.length) throw new Error(bad.slice(0, 6).join("; ") + (bad.length > 6 ? `; and ${bad.length - 6} more` : ""));
    }, 0);
    // With no length asked, Classic and Technical loops keep to a usual length (MTB review 2026-12-09, B6: Lost Lake's
    // came out 42-43 km, a 17 km trail in each). Fails without the fix: no trail over 8 km, loop under 32 km.
    await step(p, "loops", "MTB: Classic and Technical loops keep to a usual length", async () => {
      const bad = await page.evaluate(async () => {
        window.tfLoops.setWant({});
        const all = await (await fetch("data/riding-areas.json")).json(), out = [];
        for (const name of ["Lost Lake", "Westside", "Diamond Head"]) {
          const a = (all.areas || all).find((x) => x.name === name);
          if (!a) continue;
          for (const l of await window.tfLoops.build(a)) {
            if (l.k !== "classic" && l.k !== "tech") continue;
            const long = l.trails.filter((t) => t.len > 8000);
            if (long.length || (l.est && l.est.km > 32)) out.push(`${name} ${l.name}: ${l.est ? Math.round(l.est.km) : "?"} km${long.length ? ` with ${long.map((t) => t.name).join(", ")}` : ""}`);
          }
        }
        return out;
      });
      if (bad.length) throw new Error(bad.join("; "));
    }, 0);
    await page.evaluate(() => window.tfLoops.setWant({}));
  }
  await p.ctx.close();
}

// MTB bug hunt (2026-12-15): closed trails offered as "Go ride" and picked in Plan a route, model snow called
// Environment Canada's, a failed file download hiding every parking lot until the app closed, a mapped "no bikes when
// wet" read as a season. Each step fails without its fix.
// MTB bug hunt round 3 (2026-12-15): every condition says its source and age, a trail's weather in 2 s, the loops box
// shows the area last tapped, "yesterday" by calendar day.
// Hunting and Fishing bug hunt (2026-12-17, thread "Hunt bugs in Hunting and Fishing"). The weather here is a stand-in that
// answers like Open-Meteo for three models at once (each value under its model's name), so the cards carry their model
// notes as on a phone: the old stand-ins answered one model's keys, no card showed its notes, and the twice-on-screen check
// never saw that the Hunt page said the weather method twice (T3) and Adventure moto three lines twice.
function wxThreeModels(url) {
  const u = new URL(url), q = (k) => u.searchParams.get(k), off = -7 * 3600;
  const models = q("models") ? q("models").split(",") : [null], fd = +(q("forecast_days") || 7), pd = +(q("past_days") || 0);
  const now = Date.now() + off * 1000, day0 = Math.floor(now / 864e5) * 864e5 - pd * 864e5;
  const iso = (t, h) => new Date(t).toISOString().slice(0, h ? 16 : 10);
  const val = (v, i, m) => /weather_code/.test(v) ? 3 : /temperature|apparent|dew/.test(v) ? +(1 + 3 * Math.sin(i / 4) + m * 0.7).toFixed(1)
    : /direction/.test(v) ? 220 : /gust/.test(v) ? 24 : /wind_speed/.test(v) ? 12 : /pressure/.test(v) ? +(1012 - i * 0.1).toFixed(1)
    : /probability/.test(v) ? 40 : /precipitation|rain|showers|snowfall/.test(v) ? +(0.3 + m * 0.4).toFixed(1) : /snow_depth/.test(v) ? 0.2 : /cloud/.test(v) ? 70
    : /humidity/.test(v) ? 82 : /soil_moisture/.test(v) ? 0.3 : /is_day/.test(v) ? 1 : /visibility/.test(v) ? 20000 : /freezing/.test(v) ? 1400
    : /sunrise/.test(v) ? iso(day0 + i * 864e5) + "T07:58" : /sunset/.test(v) ? iso(day0 + i * 864e5) + "T16:15" : 1;
  const one = (lat, lon) => {
    const o = { latitude: lat, longitude: lon, utc_offset_seconds: off, timezone: "America/Vancouver", timezone_abbreviation: "GMT-7", elevation: 700 };
    const names = (k) => (q(k) || "").split(",").filter(Boolean), keys = (v) => models.map((m, i) => [m ? `${v}_${m}` : v, i]);
    if (q("current")) { o.current = { time: iso(Math.floor(now / 9e5) * 9e5, 1), interval: 900 }; for (const v of names("current")) for (const [k, i] of keys(v)) o.current[k] = val(v, 0, i); }
    for (const [part, n, step] of [["hourly", (fd + pd) * 24, 36e5], ["daily", fd + pd, 864e5]]) if (q(part)) {
      o[part] = { time: Array.from({ length: n }, (_, i) => iso(day0 + i * step, part === "hourly")) };
      for (const v of names(part)) for (const [k, i] of keys(v)) o[part][k] = Array.from({ length: n }, (_, j) => val(v, j, i));
    }
    return o;
  };
  const la = (q("latitude") || "50").split(",").map(Number), lo = (q("longitude") || "-123").split(",").map(Number), all = la.map((a, i) => one(a, lo[i] ?? lo[0]));
  return JSON.stringify(all.length > 1 ? all : all[0]);
}
// MTB bug hunt pass 4 (2026-12-17): rides filed as ski tours through the save form (P1), MTB rides never shared (P2),
// the e-bike line "likely OK" on a closed trail (P3), saved areas without the closures file (P4), pink one-way arrows left
// in other sports (P5), our own GPX type (P6), old ski tours counted on the map (P7), "today" by 24-hour blocks (P9).
async function pass4Check() {
  if (!SPORTS.includes("mtb")) return;
  const at = (y, m, d) => new Date(y, m, d, 10).getTime();
  {
    const p = await phone(), { page } = p;
    await page.route("**/account.js*", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_ACCOUNT }));
    await step(p, "mtbhunt", "Pass 4: our own GPX types and MTB rides read as bike rides, and MTB rides can be shared", async () => {
      await page.goto(SITE + "ride.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => window.tfRideFiles && window.tfShare, null, { timeout: 20_000 });
      const bad = await page.evaluate((may) => {
        const pts = [[51.08, -115.39, 1400, 0], [51.09, -115.39, 1405, 1]], k = window.tfRideFiles.kindOf, out = [];
        if (k({ sport: "mountain_biking", start: may, points: pts }) !== "mtb") out.push("a GPX of type mountain_biking in May at 1,400 m isn't a bike ride (P6)");
        if (k({ sport: "hunting", start: may, points: pts }) !== "hunt") out.push("our own GPX type hunting isn't a hunt (P6)");
        if (k({ sport: "motorcycling", start: may, points: pts }) !== "moto") out.push("our own GPX type motorcycling isn't a moto ride (P6)");
        if (window.tfShare.isBike({ sport: "Run", start: may, points: pts })) out.push("a run from Strava is shareable as a bike ride (P2)");
        if (!window.tfShare.isBike({ sport: "mtb", start: may, points: pts })) out.push("an MTB ride from Ride mode isn't shareable (P2)");
        if (window.tfShare.isBike({ sport: "ski", start: may, points: pts })) out.push("a ski tour is shareable as a bike ride (P2)");
        return out;
      }, at(2026, 4, 20));
      if (bad.length) throw new Error(bad.join("; "));
    }, 0);
    // P1: a Ride-mode MTB ride (sport "mtb") finished in the save form kept no sport, and a May ride at 1,400 m went to ski tours.
    await step(p, "mtbhunt", "Pass 4: a ride saved from the save form stays an MTB ride", async () => {
      const start = at(2026, 4, 20);
      await page.evaluate(async (start) => {
        const db = await new Promise((ok, no) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
        await new Promise((ok) => { const t = db.transaction("current", "readwrite"); t.objectStore("current").put({ id: "current", sport: "mtb", start, end: start + 600000,
          points: [[51.08, -115.39, 1400, start], [51.081, -115.39, 1405, start + 300000], [51.082, -115.39, 1410, start + 600000]] }); t.oncomplete = ok; });
        db.close();
      }, start);
      await page.goto(SITE + "ride.html?n=" + Date.now() + "#save", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.click("#saveBtn", { timeout: 15_000 });
      await page.waitForFunction(() => location.hash.startsWith("#ride/"), null, { timeout: 15_000 });
      const sp = await page.evaluate(async () => {
        const db = await new Promise((ok) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); });
        const all = await new Promise((ok) => { const q = db.transaction("rides").objectStore("rides").getAll(); q.onsuccess = () => ok(q.result); });
        db.close(); return all.map((r) => [r.sport, window.tfRideFiles.kindOf(r)]);
      });
      if (!sp.length || sp.some(([s, k]) => s !== "mtb" || k !== "mtb")) throw new Error("saved as " + JSON.stringify(sp));
    }, 0);
    // P7: an untagged ski tour (December, 1,600 m) counted as a bike ride on the map (the light copy had no heights).
    await step(p, "mtbhunt", "Pass 4: an old untagged ski tour isn't counted as a ride on the map", async () => {
      await page.evaluate(async (start) => {
        const db = await new Promise((ok) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); });
        await new Promise((ok) => { const t = db.transaction("rides", "readwrite"); const os = t.objectStore("rides"); os.clear();
          os.put({ id: "ride-p7", title: "Tour", start, end: start + 600000, points: [[50.1, -122.9, 1600, start], [50.101, -122.9, 1640, start + 300000], [50.102, -122.9, 1680, start + 600000]] }); t.oncomplete = ok; });
        db.close(); localStorage.removeItem("tf:ridesSeen");
      }, at(2026, 11, 10));
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.waitForFunction(() => window.tfRiddenGps && window.tfRideFiles, null, { timeout: 30_000 });
      await wait(2500);
      if (await page.evaluate(() => localStorage.getItem("tf:ridesSeen") === "true")) throw new Error("the ski tour was taken as a bike ride (My rides turned on for it)");
    }, 0);
    await p.ctx.close();
  }
  // P18 (found by the Skiing bug hunt, 2026-12-17): Skiing's Closures and warnings layer showed riders' MTB trail
  // reports ("Closed", "Trees down"), with emoji in their popups.
  {
    const p = await phone(), { page } = p;
    await page.route("**/account.js*", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_ACCOUNT }));
    await page.route("**/data/closures.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ v: 1, ab: [], bc: [], pc: [] }) }));
    await step(p, "mtbhunt", "Pass 4: riders' trail reports show in MTB's closures layer, not in Skiing's", async () => {
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.evaluate(() => {
        localStorage.setItem("tf:sport", JSON.stringify("mtb")); localStorage.setItem("tf:closures", "true");
        localStorage.setItem("zz:trailReports", JSON.stringify([{ id: 9, condition: "trees_down", note: "", created_at: new Date().toISOString(), lat: 50.1, lon: -122.95, trail_name: "Test trail" }]));
      });
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.waitForFunction(() => window.tfLeaflet && window.tfClosures, null, { timeout: 30_000 });
      await page.evaluate(() => { window.tfLeaflet.setView([50.1, -122.95], 12, { animate: false }); });
      const pins = () => page.evaluate(() => document.querySelectorAll(".cl-pin.rider").length);
      // Up to 30 s (was 10) and the card's closing waited for (was a fixed 400 ms): on a busy runner this step failed
      // twice on a text-only pull request, in a different place each time (2026-12-18).
      await page.waitForFunction(() => document.querySelectorAll(".cl-pin.rider").length > 0, null, { timeout: 30_000 }).catch(() => {});
      if (!(await pins())) throw new Error("no rider report pin in MTB's closures layer");
      const pop = await page.evaluate(() => { const m = document.querySelector(".cl-pin.rider"); (m.closest(".leaflet-marker-icon") || m).click(); return (document.querySelector(".cl-pop") || {}).textContent || ""; });
      if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(pop)) throw new Error("emoji in the rider report popup: " + pop.slice(0, 60));
      // Skiing bug hunt N29: the card stayed open, half under the map buttons, once a bottom tab brought the sheet up
      await page.locator('#tabbar [data-nav]:not([data-nav="map"])').first().click({ timeout: 5000 });
      await page.waitForFunction(() => !document.querySelector(".cl-pop"), null, { timeout: 5000 }).catch(() => {});
      if (await page.evaluate(() => !!document.querySelector(".cl-pop"))) throw new Error("the report's card stayed open after a bottom tab was tapped");
      await page.evaluate(() => { localStorage.setItem("tf:sport", JSON.stringify("ski")); window.dispatchEvent(new CustomEvent("tf:sport", { detail: "ski" })); });
      await page.waitForFunction(() => !document.querySelector(".cl-pin.rider"), null, { timeout: 5000 }).catch(() => {});
      if (await pins()) throw new Error("riders' MTB reports still on the map in Skiing");
    }, 0);
    await p.ctx.close();
  }
  const p = await phone(), { page } = p;
  let ready = false;
  await step(p, "mtbhunt", "Pass 4: open", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfEbike && window.tfOffline && window.tfReports && window.tfMtbLayers, null, { timeout: 20_000 });
    ready = true;
  }, 0);
  if (!ready) { await p.ctx.close(); return; }
  await step(p, "mtbhunt", "Pass 4: closed trails, saved areas, arrows and report days", async () => {
    const bad = await page.evaluate(() => {
      const out = [];
      // P3: Alberta Parks lists e-bikes on the trail, but its status is Closed: the line said "Pedal-assist likely OK".
      const r = window.tfEbike.of({ name: "Test trail" }, [51.08, -115.35], "ab", { closed: "closed (Alberta Parks)", ap: { act: ["bike", "ebike"], st: "Closed", area: "Canmore Nordic Centre", url: "https://www.albertaparks.ca/" } });
      if (!r || r.k !== "no" || !/closed/i.test(r.text)) out.push("e-bike line on a closed Alberta Parks trail: " + (r && r.short));
      // P4: a saved area keeps the land managers' closures for no signal.
      if (!window.tfOffline.dataUrls([51.0, -115.5, 51.2, -115.2]).some((u) => /\/data\/closures\.json$/.test(u))) out.push("a saved area has no closures file");
      // P5: the pink one-way arrows are hidden with the MTB layers.
      if (!window.tfMtbLayers.some((l) => l.options && l.options.tfName === "comm-arrows")) out.push("the one-way arrows aren't with the MTB layers");
      // P9: 11 PM yesterday is "yesterday" at 8 AM today, by calendar day.
      const y = new Date(); y.setDate(y.getDate() - 1); y.setHours(23, 0, 0, 0);
      const w = window.tfReports.when(y.toISOString());
      if (Date.now() - y < 86400e3 && !/^yesterday/.test(w)) out.push("a report from 11 PM yesterday reads " + w);
      return out;
    });
    if (bad.length) throw new Error(bad.join("; "));
  }, 0);
  await p.ctx.close();
}

async function huntFishHunt3Check() {
  if (!SPORTS.includes("hunt") && !SPORTS.includes("fish")) return;
  const p = await phone(), { page } = p;
  await page.route(/open-meteo\.com/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: wxThreeModels(r.request().url()) }));
  const pick = async (sp, nav) => {
    await page.evaluate((v) => { const el = document.getElementById("sport"); el.value = v; el.dispatchEvent(new Event("change")); }, sp);
    await page.waitForFunction((v) => document.body.classList.contains(`sport-${v}`), sp, { timeout: 15_000 });
    await page.evaluate((n) => { const t = document.querySelector(`#tabbar [data-nav=${n}]`); if (t) t.click(); }, nav);
  };
  const todayOpen = async (pane) => {
    await page.waitForFunction((s) => [...document.querySelectorAll(`${s} .tdy .tdy-head`)].some((h) => h.offsetParent), pane, { timeout: 15_000 });
    await page.evaluate((s) => { const h = [...document.querySelectorAll(`${s} .tdy .tdy-head`)].find((x) => x.offsetParent); if (h.getAttribute("aria-expanded") !== "true") h.click(); }, pane);
    // The weather's own rows, not its model note: Hunting's note now holds only where the models disagree, often nothing.
    await page.waitForFunction((s) => /High and low/.test((document.querySelector(`${s} .tdy .tdy-here`) || {}).textContent || ""), pane, { timeout: 20_000 })
      .catch(() => { throw new Error("the Today card's weather never came"); });
  };
  await step(p, "huntfish", "Hunting: open with the weather of three models", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await pick("hunt", "hunt");
    await page.waitForFunction(() => window.tfHunt && window.tfHunt.openAt, null, { timeout: 15_000 });
  });
  // T3 + T4: Hunting today open beside Conditions; the step's twice-on-screen check reads the page. The card showed the
  // moon of tonight (62%) over Light and moon's moon of now (58%).
  await step(p, "huntfish", "Hunting: the Today part says the weather models and the moon once", async () => {
    await page.waitForFunction(() => /middle value/.test((document.getElementById("hnWx") || {}).textContent || ""), null, { timeout: 20_000 })
      .catch(() => { throw new Error("Conditions didn't show the stand-in weather with its model note"); });
    await todayOpen("#huntPane");
    const r = await page.evaluate(() => [...document.querySelectorAll("#huntPane .tdy .tdy-kv > span:first-child")].map((e) => e.textContent.trim()));
    if (r.includes("Moon")) throw new Error("Hunting today still shows a Moon row (Light and moon, just below, gives it)");
    // T10 (alex 2026-12-17, "Yes, both"): wind for where you are lives in the Today line and Conditions, not a third time.
    const w = await page.evaluate(() => [...document.querySelectorAll("#huntPane .tdy-here .tdy-kv > span:first-child")].map((e) => e.textContent.trim()));
    if (w.includes("Wind")) throw new Error("Hunting today still shows a Wind row for where you are (the Today line and Conditions give it)");
    // T9: My hunts and the Fishing log are in the top bar on a computer and in Saved on a phone, never in Plan and tools too.
    const log = await page.evaluate(() => document.querySelectorAll('#huntPane [data-act="log"], #fishPane [data-act="log"]').length);
    if (log) throw new Error("Plan and tools still has a My hunts or Fishing log button (the top bar has it)");
  });
  // T1: Prince Albert National Park led with its rule, then said it again in a chip and the open Rules row.
  const NP = "No hunting in national parks";
  await step(p, "huntfish", "Hunting: a closed place's card gives its rule once", async () => {
    await page.evaluate(() => window.tfHunt.openAt(53.6, -106.2));
    await page.waitForFunction(() => !!document.querySelector("#hnSpot .hn-stop"), null, { timeout: 20_000 }).catch(() => { throw new Error("Prince Albert National Park's card has no lead"); });
    const r = await page.evaluate(() => ({ t: document.getElementById("hnSpot").textContent, chips: [...document.querySelectorAll("#hnSpot .hn-chip")].map((c) => c.textContent) }));
    const n = r.t.split(NP).length - 1;
    if (n !== 1) throw new Error(`"${NP}" is on the card ${n} times`);
    if (r.chips.some((c) => /National park/.test(c))) throw new Error(`a chip repeats the lead: ${r.chips.join(", ")}`);
  });
  // T2: a spot near Yellowknife listed Nunavut's rules with the NWT's.
  await step(p, "huntfish", "Hunting: the Northwest Territories and Nunavut each list their own rules", async () => {
    const rules = async (a, b) => { await page.evaluate(([x, y]) => window.tfHunt.openAt(x, y), [a, b]);
      await page.waitForFunction(() => /Rules here/.test((document.getElementById("hnSpot") || {}).textContent || ""), null, { timeout: 20_000 });
      return page.evaluate(() => [...document.querySelectorAll("#hnSpot .hn-list b")].map((e) => e.textContent).join(" | ")); };
    const yk = await rules(62.45, -114.37), cb = await rules(69.12, -105.06);
    if (!/Northwest Territories/.test(yk) || /Nunavut/.test(yk)) throw new Error(`near Yellowknife the rules list: ${yk}`);
    if (!/Nunavut/.test(cb) || /Northwest Territories/.test(cb)) throw new Error(`at Cambridge Bay the rules list: ${cb}`);
  });
  // T5: "Seasons in 41" (Ontario) and "Seasons in 26O" (Quebec): the map's short code.
  await step(p, "huntfish", "Hunting: Ontario and Quebec seasons name their zone", async () => {
    for (const [a, b, want] of [[46.3, -79.2, /^Seasons in WMU \w+:/], [47.2, -73.4, /^Seasons in zone \d+/]]) {
      await page.evaluate(([x, y]) => window.tfHunt.openAt(x, y), [a, b]);
      const s = await page.waitForFunction(() => { const e = document.querySelector("#hnSpot .hn-seasons summary"); return e && e.textContent.trim(); }, null, { timeout: 20_000 })
        .then((h) => h.jsonValue(), () => "");
      if (!s) throw new Error(`no seasons at ${a}, ${b}`);
      if (!want.test(s)) throw new Error(`the seasons fold reads "${s}"`);
    }
  });
  // G1: Banff, Jasper and Waterton are in neither of Alberta's land areas: "nothing there" read as the White Area,
  // "settled farm country", on the Bow River at Banff (Fishing, Hunting and Adventure moto share the lookup).
  await step(p, "huntfish", "Alberta national parks aren't read as the White Area's farm country", async () => {
    let answer = [];
    const GWA = /land_green_white_area_public\/MapServer\/0\/query/;
    await page.route(GWA, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ features: answer }) }));
    try {
      const at = () => page.evaluate(() => window.tfCrown.at(51.17, -115.56, "ab").then((x) => x && x.t));
      const park = await at();
      answer = [{ attributes: { GWA_CODE: "GLC_W", GWA_NAME: "White Area" } }];
      const farm = await page.evaluate(() => window.tfCrown.at(52.3, -114.0, "ab").then((x) => x && x.t));
      if (park !== "Not in Alberta's Green or White Area") throw new Error(`a point in neither area reads "${park}"`);
      if (!/^White Area/.test(farm || "")) throw new Error(`a White Area point reads "${farm}"`);
    } finally { await page.unroute(GWA); }
  });
  // T3 in Adventure moto: its Today card repeated the Dirt today line's model note and "the models disagree" list.
  await step(p, "huntfish", "Adventure moto: the Today part says the weather models once", async () => {
    await pick("moto", "moto");
    await page.waitForFunction(() => /middle value/.test((document.getElementById("mtNow") || {}).textContent || ""), null, { timeout: 25_000 })
      .catch(() => { throw new Error("Dirt today didn't show the stand-in weather with its model note"); });
    await todayOpen("#motoPane").catch(() => {});   // its note can be empty now: the twice-on-screen check is what counts
    await wait(1500);
  });
  // G2: Fishing wrote "9:06 AM", the rest of the app "9:06 a.m.".
  await step(p, "huntfish", "Fishing: times are written the app's one way", async () => {
    await pick("fish", "fish");
    await page.waitForFunction(() => /Sunrise/.test((document.getElementById("fishPane") || {}).textContent || ""), null, { timeout: 25_000 })
      .catch(() => { throw new Error("Sun and moon didn't show"); });
    const r = await page.evaluate(() => { const t = (document.getElementById("fishPane") || {}).textContent || ""; const m = t.match(/\d[\s\u202f](AM|PM)\b/); return m ? t.slice(Math.max(0, m.index - 40), m.index + 10) : ""; });
    if (r) throw new Error(`a time in "AM/PM" (the rest of the app says "a.m./p.m."): …${r}`);
    // G5 (2026-12-17): the folds' one-line summaries were cut at their start ("…04 a.m.–4:09 p.m.", Sun and moon).
    // Measured at the computer side panel's width (about 340 px of text), where it showed.
    const cut = await page.evaluate(() => { const pane = document.getElementById("fishPane"), w = pane.style.width; pane.style.width = "340px";
      const r = [...pane.querySelectorAll("details.fs-sec > summary > span")].filter((e) => { if (!e.getClientRects().length || !e.textContent.trim()) return false; const b = e.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(e); const c = rg.getBoundingClientRect(); return c.left < b.left - 1 || c.right > b.right + 1; }).map((e) => e.textContent.trim().slice(0, 60));
      pane.style.width = w; return r; });
    if (cut.length) throw new Error(`a fold's summary is cut off: ${cut.join(" | ")}`);
    // Fishing video thread (2026-12-17): the Today line's "6 km/h SE" and Conditions' wind box showed together. Too short
    // for the twice-on-screen check (16 letters), so it is checked here: the wind once, in Conditions.
    const winds = await page.evaluate(() => [...document.querySelectorAll("#fishPane #fsNow, #fishPane #fsCond")].filter((e) => !e.hidden && /km\/h/i.test(e.textContent)).map((e) => e.id));
    if (winds.length > 1) throw new Error(`the wind shows twice on the Fish page: ${winds.join(" and ")}`);
    if (await page.evaluate(() => document.querySelectorAll('#fishPane [data-act="log"]').length)) throw new Error("Plan and tools still has a Fishing log button (T9: the top bar and Saved have it)");
  });
  // B3 (fishing video thread, 2026-12-17): a Squamish River tap opened its card, then the card slid up as its parts filled
  // in (the browser's scroll anchoring: 154, then 478 px), so the sheet showed Licence and Boating, not the name and buttons.
  // Parts that fill in, inside the card and above it, must leave the card's top where the tap put it.
  await step(p, "huntfish", "Fishing: a card's top stays in view while its parts fill in", async () => {
    // Room below the card, as a full card has, so the panel can bring its top up.
    await page.evaluate(() => { document.getElementById("fishPane").append(Object.assign(document.createElement("div"), { style: "height:1500px", className: "zz-fill" })); window.tfFish.spot(49.7568, -123.1575, "Squamish River"); });
    await wait(800);
    const top0 = await page.evaluate(() => document.getElementById("fsSpot").getBoundingClientRect().top);
    await page.evaluate(() => {
      const c = document.getElementById("fsSpot"), filler = (h) => Object.assign(document.createElement("div"), { style: `height:${h}px`, className: "zz-fill" });
      // As Safari (no scroll anchoring) lays it out: a part filling in above the card pushed the card down.
      const st = Object.assign(document.createElement("style"), { className: "zz-fill", textContent: "#panel, #panel * { overflow-anchor: none; }" });
      document.head.append(st);
      c.prepend(filler(320));
      const up = filler(180); up.style.order = getComputedStyle(c).order; c.before(up);   // the pane is a flex column ordered by "order"
    });
    await wait(400);
    const top1 = await page.evaluate(() => { const t = document.getElementById("fsSpot").getBoundingClientRect().top; document.querySelectorAll(".zz-fill").forEach((e) => e.remove()); return t; });
    if (Math.abs(top1 - top0) > 2) throw new Error(`the card's top moved ${Math.round(top1 - top0)} px as parts filled in (it should stay where the tap put it)`);
  });
  // Fishing video thread (2026-12-17): at Alice Lake (zoom 15, Satellite) the stocked lake's pin sat half under the
  // access pin beside it: Fishing's canvas pins were left out of pin-spread.js and out of the pins check. The pins check
  // after this step fails on two pins touching or a pin under 28 px.
  await step(p, "huntfish", "Fishing: stocked lake and access pins sit side by side (Alice Lake)", async () => {
    await page.evaluate(() => { const b = document.querySelector("#fsSpot .fs-x"); if (b) b.click(); window.tfLeaflet.setView([49.7787, -123.1214], 15, { animate: false }); });
    await page.waitForFunction(() => { let n = 0; const b = window.tfLeaflet.getBounds(); window.tfLeaflet.eachLayer((l) => { if (l.getRadius && typeof l.options.tfPin === "string" && l.getRadius() >= 10 && b.contains(l.getLatLng())) n++; }); return n >= 2; }, null, { timeout: 20_000 })
      .catch(() => { throw new Error("no Fishing pins at Alice Lake"); });
    await wait(1200);
  });
  // PR 1394's phone check (2026-12-17, Skiing "Go asks where you start" and "Less exposed way"): with the panel scrolled,
  // the sheet's stuck handle read the scroll in its offsetTop, so "half" came out as tall as "full" and Key and My
  // location rode up under the status bar. The layout check after this step fails on that too.
  await step(p, "huntfish", "Phone sheet: a scrolled panel keeps its half height", async () => {
    const r = await page.evaluate(async () => {
      const t = document.querySelector("#tabbar [data-nav=map]"); if (t) t.click();
      await new Promise((ok) => setTimeout(ok, 400));
      const panel = document.getElementById("panel"), fill = Object.assign(document.createElement("div"), { style: "height:3000px", className: "zz-fill" });
      panel.append(fill);
      window.tfSnapTo("full");
      panel.scrollTop = 1500;
      window.tfSnapTo("full");   // the sheet sized again while the panel is scrolled (a page's title, Today filling in)
      const app = document.querySelector(".app"), vis = parseFloat(app.style.getPropertyValue("--sheet-vis")) || 0;
      const nav = document.getElementById("tabbar").offsetHeight, half = Math.round((innerHeight - nav) * 0.5) + nav;
      const out = { vis, half, scrolled: panel.scrollTop };
      fill.remove(); panel.scrollTop = 0; window.tfSnapTo("peek");
      return out;
    });
    if (!(r.scrolled > 0)) throw new Error("the panel couldn't be scrolled for the check");
    if (r.vis > r.half + 140) throw new Error(`with the panel scrolled the map's buttons sat ${Math.round(r.vis)} px up (half is about ${r.half} px): Key and My location went under the status bar`);
    await wait(500);
  });
  await p.ctx.close();
  // The same at Alice Lake on the computer's 3D map (coordinator, 2026-12-17: rule 7, pins never overlap anywhere):
  // Fishing draws its pins in a 3D layer of its own ("fs-pts"), which pin-spread.js never reached. The pins check after
  // this step reads that layer too (tf3dExtPins); the step itself measures it, so it fails without the spreading.
  const dk = await phone(DESK), dp = dk.page;
  await dp.route(/open-meteo\.com/, (r) => r.abort());
  await step(dk, "huntfish", "Fishing 3D map: Alice Lake pins sit side by side", async () => {
    await dp.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("fish")); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: Date.now() })); } catch {} });
    await dp.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await dp.waitForFunction(() => document.body.classList.contains("sport-fish") && window.tfLeaflet && window.tfFish, null, { timeout: 30_000 });
    await dp.keyboard.press("Escape").catch(() => {});
    await dp.evaluate(() => window.tfLeaflet.setView([49.7787, -123.1214], 15, { animate: false }));
    if (!(await dp.evaluate(() => !!document.querySelector(".is3d")))) await dp.locator("#btn3d").first().click({ timeout: 8000 });
    await dp.waitForFunction(() => window.tf3dGl && window.tf3dGl() && window.tf3dGl().loaded() && !window.tf3dGl().isMoving(), null, { timeout: 60_000 });
    const read = () => dp.evaluate(() => {
      const g = window.tf3dGl(), src = g.getSource("fs-pts"), d = src && src.serialize && src.serialize().data, W = g.getContainer().clientWidth, H = g.getContainer().clientHeight;
      if (window.tf3dUnclutter) window.tf3dUnclutter();
      const b = ((d && d.features) || []).map((f) => { const s = +f.properties.s || +f.properties.r * 2 + 4, o = f.properties.o || [0, 0], p = g.project(f.geometry.coordinates); return { s, x: p.x + o[0], y: p.y + o[1], n: f.properties.n }; })
        .filter((q) => q.s >= 20 && q.x > 0 && q.y > 0 && q.x < W && q.y < H);
      const over = [];
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
        const x = Math.min(b[i].x, b[j].x) + (b[i].s + b[j].s) / 2 - Math.max(b[i].x, b[j].x), y = Math.min(b[i].y, b[j].y) + (b[i].s + b[j].s) / 2 - Math.max(b[i].y, b[j].y);
        if (x > 0 && y > 0 && x * y > 0.25 * Math.min(b[i].s, b[j].s) ** 2) over.push(`"${b[i].n}" and "${b[j].n}"`);
      }
      return { n: b.length, groups: document.querySelectorAll(".tf-grp3d").length, over };
    });
    await dp.waitForFunction(() => { const s = window.tf3dGl().getSource("fs-pts"), d = s && s.serialize && s.serialize().data; return d && d.features && d.features.filter((f) => +f.properties.r >= 10).length >= 2; }, null, { timeout: 30_000 })
      .catch(() => { throw new Error("no Fishing pins at Alice Lake on the 3D map"); });
    await wait(1500);
    const r = await read();
    if (!r.n && !r.groups) throw new Error("no Fishing pins in view at Alice Lake on the 3D map");
    if (r.over.length) throw new Error(`on the computer's 3D map ${r.over.slice(0, 2).join(", ")} sit on top of each other`);
    // A pin moved beside another still opens its own card where it is drawn.
    const t = await dp.evaluate(() => {
      const g = window.tf3dGl(), d = g.getSource("fs-pts").serialize().data, cr = g.getContainer().getBoundingClientRect();
      const f = d.features.filter((x) => x.properties.o && (x.properties.o[0] || x.properties.o[1]) && x.properties.n).sort((a, b) => Math.abs(b.properties.o[0]) - Math.abs(a.properties.o[0]))[0];
      if (!f) return null;
      const p = g.project(f.geometry.coordinates);
      return { x: cr.left + p.x + f.properties.o[0], y: cr.top + p.y + f.properties.o[1], n: f.properties.n.split(" · ")[0] };
    });
    if (t) {
      await dp.mouse.click(t.x, t.y);
      await dp.waitForFunction((n) => { const c = document.getElementById("fsSpot"); return c && !c.hidden && c.textContent.includes(n); }, t.n, { timeout: 10_000 })
        .catch(() => { throw new Error(`a tap on the moved pin of "${t.n}" didn't open its card`); });
    }
  });
  await dk.ctx.close();
  // T6: a day with no moonset at Whistler (Jan 13, 2027) read "sets none" ("coucher none" in French).
  const q2 = await phone(), pg = q2.page;
  await pg.route(/open-meteo\.com/, (r) => r.abort());
  await step(q2, "huntfish", "Hunting: a day with no moonset says so in words", async () => {
    // Jan 13 has no moonset at Whistler in Chromium's time zone data (UTC-7 there: BC's permanent daylight time) and
    // Jan 14 has none in WebKit's (UTC-8): one of the two days must say so in words, and neither may say "none".
    let said = "";
    for (const day of ["2027-01-13", "2027-01-14"]) {
      await pg.clock.setFixedTime(new Date(day + "T20:00:00Z"));
      await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await pg.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      if (await pg.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
      await pg.keyboard.press("Escape").catch(() => {});
      await pg.evaluate(() => { const el = document.getElementById("sport"); el.value = "hunt"; el.dispatchEvent(new Event("change")); });
      await pg.waitForFunction(() => window.tfHunt && window.tfHunt.spot, null, { timeout: 15_000 });
      await pg.evaluate(() => window.tfHunt.spot(50.116, -122.957));
      await pg.waitForFunction(() => /Moon/.test((document.getElementById("hnSky") || {}).textContent || ""), null, { timeout: 15_000 });
      const t = await pg.evaluate(() => document.getElementById("hnSky").textContent.replace(/\s+/g, " "));
      if (/\bnone\b/.test(t)) throw new Error(`Light and moon reads "${(/Moon.{0,80}/.exec(t) || [t])[0]}"`);
      if (/no moonset today/.test(t)) { said = day; break; }
    }
    if (!said) throw new Error("Light and moon on Jan 13 and 14, 2027 never says there is no moonset");
  });
  await q2.ctx.close();
}
async function ageHuntCheck() {
  if (!SPORTS.includes("mtb")) return;
  const p = await phone(), { page } = p;
  let ready = false;
  const json = (r, body) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  const fileAt = Date.now() - 3 * 3600e3, built = new Date(Date.now() - 2 * 3600e3).toISOString().slice(0, 19) + "Z";
  // M4: a ready-made loam file 3 hours old, for a square nothing else reads (Open-Meteo is cut off here, so it stays).
  const K = "50.66,-122.42";
  {
    const day = new Date().toISOString().slice(0, 10);
    await page.route("**/data/loam-now.json", (r) => json(r, { v: 1, at: new Date(fileAt).toISOString(), cells: { [K]: [day, `${day}T08:00`, [0.26, 0.0, 2, 1], []] } }));
    // M5: a wildfire at Whistler on BC Wildfire Service's list, read by the nightly build 2 hours ago.
    await page.route("**/data/fires.json", (r) => json(r, { v: 1, builtAt: built, fires: [{ n: "V10000", name: "Test fire", st: "Out of Control", ha: 5, d: "2026-07-01", lat: 50.12, lon: -122.95 }], perims: [], restr: [], evac: [] }));
    await page.route("**/data/fires-ca.json", (r) => r.fulfill({ status: 404, body: "" }));
  }
  await step(p, "mtbhunt", "MTB ages: open", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfLoamAt && window.tfZoneTrails && window.tfClosures && window.tfTodayOpen && window.tfLoops && window.tfOpenWay, null, { timeout: 20_000 });
    ready = true;
  }, 300);
  if (!ready) { await p.ctx.close(); return; }
  // L4: a notice from 11:59 PM yesterday read "today" until midnight came round again.
  await step(p, "mtbhunt", "MTB ages: yesterday late reads yesterday", async () => {
    const r = await page.evaluate(() => {
      const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(23, 59, 0, 0);
      const n = new Date(), ymd = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
      return window.tfClosures.ago ? { late: window.tfClosures.ago(d.toISOString()), bare: window.tfClosures.ago(ymd) } : {};
    });
    if (r.late !== "yesterday") throw new Error(`a notice from 11:59 PM yesterday reads "${r.late}"`);
    // BC Parks and Parks Canada give a bare date: today's is today, not UTC midnight (yesterday evening here).
    if (r.bare !== "today") throw new Error(`a notice dated today reads "${r.bare}"`);
  }, 0);
  // M4: a Loam number from the 3-hour-old file says when it was read.
  await step(p, "mtbhunt", "MTB ages: a loam reading from the ready-made file says its time", async () => {
    const r = await page.evaluate(async ({ K, fileAt }) => {
      const pt = K.split(",").map(Number), v = (await window.tfLoamAt([pt]))[0];
      return { v, asOf: window.tfLoamAsOf ? window.tfLoamAsOf([pt])[0] : undefined, fileAt };
    }, { K, fileAt });
    if (r.v == null) throw new Error("the file's reading wasn't used");
    if (r.asOf !== r.fileAt) throw new Error(`the reading's time is ${r.asOf}, not the file's`);
  }, 0);
  // M4 + M5: Where to ride today says how old a file loam reading is, and who listed a wildfire and when.
  await step(p, "mtbhunt", "MTB ages: Where to ride today names its fire source and loam time", async () => {
    const r = await page.evaluate(async (fileAt) => {
      const W = window, keep = { a: W.tfLoamAt, s: W.tfLoamSoon, n: W.tfSnowAt, f: W.tfFrostAt, o: W.tfLoamAsOf };
      // Readings that differ trail to trail, so two areas never read the same line.
      W.tfLoamAt = async (pts) => pts.map((_, i) => 40 + (i * 7) % 19); W.tfLoamSoon = async (pts) => pts.map(() => null);
      W.tfSnowAt = async (pts) => pts.map(() => 0); W.tfFrostAt = async (pts) => pts.map(() => 0); W.tfLoamAsOf = (pts) => pts.map(() => fileAt);
      try {
        W.tfLeaflet.setView([50.115, -122.96], 13, { animate: false });
        W.tfTodayOpen();
        const go = () => document.getElementById("tdGo"), fire = () => [...document.querySelectorAll("dialog.today .td-fire")].find((x) => !x.hidden);
        for (let i = 0; i < 120 && (!go() || /Checking|Loading|Finding/.test(go().textContent) || !fire()); i++) await new Promise((ok) => setTimeout(ok, 250));
        const loam = [...document.querySelectorAll("dialog.today .td-loam")].find((x) => !x.hidden);
        return { go: go() ? go().textContent : "", fire: fire() ? fire().textContent : "", loam: loam ? loam.textContent : "" };
      } finally {
        Object.assign(W, { tfLoamAt: keep.a, tfLoamSoon: keep.s, tfSnowAt: keep.n, tfFrostAt: keep.f, tfLoamAsOf: keep.o });
        // Closed before the screen checks: with every trail prime, two areas of the same size read the same line.
        const d = document.querySelector("dialog.today"); if (d && d.open) d.close();
      }
    }, fileAt);
    if (!/BC Wildfire Service list, read /.test(r.fire)) throw new Error(`the wildfire line reads "${r.fire.slice(0, 120)}"`);
    if (!/loam as of /.test(r.go)) throw new Error(`Go ride doesn't say how old the loam is: "${r.go.slice(0, 120)}"`);
    if (!/loam as of /.test(r.loam)) throw new Error(`the area's loam line doesn't say how old it is: "${r.loam.slice(0, 120)}"`);
  }, 0);
  await page.keyboard.press("Escape").catch(() => {});
  // M8: tapping a second area while the first is still building showed the first area's loops.
  await step(p, "mtbhunt", "MTB ages: the loops box shows the area tapped last", async () => {
    const r = await page.evaluate(async () => {
      const all = await (await fetch("data/riding-areas.json")).json(), list = all.areas || all;
      const a = list.find((x) => x.name === "Lost Lake"), b = list.find((x) => x.name === "Westside");
      if (!a || !b) return { err: "Lost Lake or Westside isn't in data/riding-areas.json" };
      const W = window, s = W.tfSnowAt, el = document.createElement("div"), ref = document.createElement("div");
      document.body.append(el, ref);
      try {
        await W.tfLoops.show(ref, b);
        for (let i = 0; i < 60 && /Building/.test(ref.textContent); i++) await new Promise((ok) => setTimeout(ok, 250));
        // The first area's snow readings come late (3 s), so its loops are drawn again then: into the box, which now
        // holds the second area.
        let first = true;
        W.tfSnowAt = async (...x) => { if (first) { first = false; await new Promise((ok) => setTimeout(ok, 3000)); } return s(...x); };
        W.tfLoops.show(el, a); await new Promise((ok) => setTimeout(ok, 50)); W.tfLoops.show(el, b);
        await new Promise((ok) => setTimeout(ok, 5000));   // past the first area's late answer
        for (let i = 0; i < 60 && /Building/.test(el.textContent); i++) await new Promise((ok) => setTimeout(ok, 250));
        return { got: el.textContent.trim().slice(0, 200), want: ref.textContent.trim().slice(0, 200) };
      } finally { W.tfSnowAt = s; el.remove(); ref.remove(); }
    });
    if (r.err) throw new Error(r.err);
    if (r.got !== r.want) throw new Error(`after tapping Westside the box shows "${r.got.slice(0, 90)}"`);
  }, 0);
  // M7: closures, bike parks, trailheads, parking and gates had pin boxes of their own (never spread, no dark ring,
  // rider-added trails 22 px) that the pins checks couldn't see. Here they show at Whistler: each must be the app's pin
  // (the step's pins check also fails on a tappable "…-pin" marker that isn't).
  await step(p, "mtbhunt", "MTB ages: closures, bike parks and trailhead pins are the app's pin", async () => {
    const r = await page.evaluate(async () => {
      const W = window, close = document.getElementById("closeBtn");
      if (close && close.getAttribute("aria-pressed") !== "true") close.click();
      W.tfLeaflet.setView([50.1145, -122.9545], 14, { animate: false });
      const icons = () => [...document.querySelectorAll(".leaflet-marker-icon")];
      const own = (sel) => icons().filter((i) => i.matches(sel) || i.querySelector(sel));
      for (let i = 0; i < 40 && !own(".bp-pin").length; i++) await new Promise((ok) => setTimeout(ok, 250));
      await new Promise((ok) => setTimeout(ok, 1500));
      const kinds = [".cl-pin", ".bp-pin", ".rf-pin", ".rt-badge, .rt-pin"];
      return { seen: kinds.map((k) => own(k).length), odd: kinds.flatMap((k) => own(k).filter((i) => !i.querySelector(".tf-pin")).map((i) => (i.className.match(/\b\w+-(pin|badge)\b/) || [k])[0])) };
    });
    if (!r.seen[1]) throw new Error("no bike park pin showed at Whistler");
    if (r.odd.length) throw new Error(`${r.odd.length} pin(s) not drawn as the app's pin: ${[...new Set(r.odd)].join(", ")}`);
  }, 0);
  // M1 + M3: a trail card's weather shows in 2 s while the 3-model check takes 8 s, says it is still checking, and
  // names its source and time.
  await step(p, "mtbhunt", "MTB ages: trail weather shows before a slow 3-model check", async () => {
    const EC = /geo\.weather\.gc\.ca/, OM = /api\.open-meteo\.com\/v1\/forecast/, WAY = /api\.openstreetmap\.org\/api\/0\.6\/way\/\d+\/full\.json/;
    await page.route(EC, (r) => r.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "" }));
    await page.route(OM, async (r) => {
      const u = new URL(r.request().url());
      if (!/^57\./.test(u.searchParams.get("latitude") || "")) return r.continue();
      if ((u.searchParams.get("models") || "").includes(",")) await wait(8000);
      const d0 = Date.now() - 2 * 864e5, days = Array.from({ length: 7 }, (_, i) => new Date(d0 + i * 864e5).toISOString().slice(0, 10)), hrs = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`));
      const n = (k, v) => Array(k).fill(v), H = hrs.length;
      json(r, { latitude: 57.12, longitude: -126.95, elevation: 900, utc_offset_seconds: -28800, timezone: "America/Vancouver",
        current: { time: hrs[24 * 2 + 10], temperature_2m: 1, apparent_temperature: -1, precipitation: 0, weather_code: 3, wind_speed_10m: 5, wind_gusts_10m: 10, is_day: 1 },
        daily: { time: days, weather_code: n(7, 3), temperature_2m_max: n(7, 3), temperature_2m_min: n(7, -2), precipitation_sum: n(7, 1), precipitation_probability_max: n(7, 40) },
        hourly: { time: hrs, precipitation: n(H, 0), soil_moisture_0_to_1cm: n(H, 0.3), soil_moisture_1_to_3cm: n(H, 0.3), soil_moisture_3_to_9cm: n(H, 0.3), soil_moisture_0_to_10cm: n(H, 0.3), snow_depth: n(H, 0), soil_temperature_0cm: n(H, 4) } });
    });
    await page.route(WAY, (r) => json(r, { elements: [{ type: "node", id: 1, lat: 57.12, lon: -126.95 }, { type: "node", id: 2, lat: 57.125, lon: -126.94 },
      { type: "way", id: 990000002, nodes: [1, 2], tags: { highway: "path", name: "Test Climb Two", mtb: "designated" } }] }));
    try {
      const t0 = Date.now();
      await page.evaluate(() => window.tfOpenWay(990000002, window.L.latLng(57.12, -126.95)));
      await page.waitForFunction(() => { const w = document.getElementById("wx"); return w && !/Loading weather/.test(w.textContent); }, null, { timeout: 15000 });
      const s = (Date.now() - t0) / 1000, txt = await page.evaluate(() => document.getElementById("wx").textContent);
      if (/Couldn't load the weather/.test(txt)) throw new Error("the card says it couldn't load the weather");
      if (s > 2.5) throw new Error(`the weather showed after ${s.toFixed(1)} s (it waited for the 3-model check)`);
      if (!/Open-Meteo weather models, read at /.test(txt)) throw new Error("the weather doesn't say where it comes from and when it was read");
      if (!/checking it against other models/.test(txt)) throw new Error("the weather doesn't say the 3-model check is still coming");
    } finally {
      await page.unroute(EC); await page.unroute(OM); await page.unroute(WAY);
      await page.evaluate(() => { const b = document.getElementById("detailBack"); if (b) b.click(); });
    }
  }, 0);
  await p.ctx.close();
}

async function mtbHuntCheck() {
  if (!SPORTS.includes("mtb")) return;
  const p = await phone(), { page } = p;
  let ready = false;
  // A ready-made loam file (2 h old) saying 40 cm of snow at Whistler; Environment Canada's analysis answers 0 cm after
  // 2.5 s, past the file's 1.5 s wait. Open-Meteo is cut off here, so the file's cell stays.
  // A square nothing else on the page reads (Lillooet Lake, away from the map's middle and Where to ride today's first
  // look), so the file's reading is always taken before the analysis answers.
  const K = "50.62,-122.40";
  {
    const day = new Date().toISOString().slice(0, 10);
    await page.route("**/data/loam-now.json", (r) => r.fulfill({ contentType: "application/json",
      body: JSON.stringify({ v: 1, at: new Date(Date.now() - 2 * 3600e3).toISOString(), cells: { [K]: [day, `${day}T08:00`, [0.26, 0.40, 2, 1], []] } }) }));
    const row = Array(23).fill("0").join(" ");
    await page.route("https://geo.weather.gc.ca/**", async (r) => {
      const u = decodeURIComponent(r.request().url()), la = +(/lat\((-?[\d.]+),/.exec(u) || [])[1], lo = +(/long\((-?[\d.]+),/.exec(u) || [])[1];
      await wait(2500);
      await r.fulfill({ contentType: "text/plain", headers: { "access-control-allow-origin": "*" }, body: `ncols 23\nnrows 23\nxllcorner ${lo}\nyllcorner ${la}\ncellsize 0.0225\nNODATA_value -999\n${Array(23).fill(row).join("\n")}\n` }).catch(() => {});
    });
  }
  await step(p, "mtbhunt", "MTB: open", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfSnowAt && window.tfZoneTrails && window.tfClosures && window.tfTodayOpen && window.tfPlan, null, { timeout: 20_000 });
    ready = true;
  }, 300);
  if (!ready) { await p.ctx.close(); return; }
  // H6: Where to ride today, Loops, Ask and the alerts read tfSnowAt, which kept the file's model snow (40 cm) next to an
  // "Environment Canada snow analysis" label once the analysis (0 cm) was in.
  await step(p, "mtbhunt", "MTB: snow numbers are Environment Canada's once its analysis is in", async () => {
    const r = await page.evaluate(async (K) => {
      const pt = K.split(",").map(Number);
      await window.tfSnowAt([pt]);
      for (let i = 0; i < 40 && window.tfSnowSrcAt([pt])[0] !== "ec"; i++) await new Promise((ok) => setTimeout(ok, 250));
      return { src: window.tfSnowSrcAt([pt])[0], snow: (await window.tfSnowAt([pt]))[0], day: (await window.tfLoamDay([pt]))[0].snow };
    }, K);
    if (r.src !== "ec") throw new Error("Environment Canada's analysis never came in");
    if (r.snow !== 0 || r.day !== 0) throw new Error(`snow read ${r.snow} cm (Ask: ${r.day} cm) under the Environment Canada label, which says 0 cm`);
  }, 0);
  await page.unroute("**/data/loam-now.json");
  // L3: "no @ (wet)" is when, not a season.
  await step(p, "mtbhunt", "MTB: a mapped no-bikes-when rule isn't read as a season", async () => {
    const t = await page.evaluate(() => window.tfClosures.mapped({ "bicycle:conditional": "no @ (wet)" })[0].text);
    if (!/^Closed to bikes when: wet/.test(t)) throw new Error(`reads "${t}"`);
  }, 0);
  // H1: every trail around Whistler mapped closed all year, every loam reading prime: Where to ride today must list none
  // of them under Go ride.
  await step(p, "mtbhunt", "MTB: Where to ride today offers no trail closed now", async () => {
    const r = await page.evaluate(async () => {
      const W = window, keep = { z: W.tfZoneTrails, a: W.tfLoamAt, s: W.tfLoamSoon, n: W.tfSnowAt, f: W.tfFrostAt };
      W.tfZoneTrails = async (...a) => (await keep.z(...a)).map((t) => ({ ...t, lift: false, tags: { ...t.tags, "bicycle:conditional": "no @ (Jan-Dec)" } }));
      W.tfLoamAt = async (pts) => pts.map(() => 50); W.tfLoamSoon = async (pts) => pts.map(() => null);
      W.tfSnowAt = async (pts) => pts.map(() => 0); W.tfFrostAt = async (pts) => pts.map(() => 0);
      try {
        W.tfLeaflet.setView([50.115, -122.96], 13, { animate: false });
        W.tfTodayOpen();
        const go = () => document.getElementById("tdGo");
        for (let i = 0; i < 120 && (!go() || /Checking|Loading|Finding/.test(go().textContent)); i++) await new Promise((ok) => setTimeout(ok, 250));
        return { text: go() ? go().textContent.trim().slice(0, 80) : "no list", n: go() ? go().querySelectorAll("button[data-i]").length : -1,
          names: go() ? [...go().querySelectorAll("button[data-i] b")].map((b) => b.textContent).slice(0, 3) : [] };
      } finally { Object.assign(W, { tfZoneTrails: keep.z, tfLoamAt: keep.a, tfLoamSoon: keep.s, tfSnowAt: keep.n, tfFrostAt: keep.f }); }
    });
    if (r.n !== 0) throw new Error(r.n < 0 ? r.text : `Go ride lists ${r.n} closed trail(s): ${r.names.join(", ")}`);
  }, 0);
  await page.keyboard.press("Escape").catch(() => {});
  // H2: Plan a route added a trail closed now (and offered Ride it). Whistler's alpine network is closed from November to
  // May (RMOW); outside those months there is nothing closed to try, so the step only checks the rule is wired.
  await step(p, "mtbhunt", "MTB: Plan a route doesn't add a trail closed now", async () => {
    const r = await page.evaluate(async () => {
      const m = new Date().getMonth();
      if (!(m >= 10 || m <= 4)) return "";
      const zs = await window.tfToday.zonesNear([50.11, -122.99], 5), list = (await Promise.all(zs.map((z) => window.tfZoneTrails(z.id)))).flat();
      const t = list.find((x) => /^Lord of the Squirrels/i.test(x.name));
      if (!t) return "Lord of the Squirrels isn't in the trail lists";
      window.tfPlan.pick(t.ids, t.name);
      await new Promise((ok) => setTimeout(ok, 300));
      const has = window.tfPlan.has(t.ids);
      window.tfPlan.close();
      return has ? "Lord of the Squirrels was added to the ride in winter" : "";
    });
    if (r) throw new Error(r);
  }, 300);
  // M10: one failed download (the parking file's, here a stand-in file) hid every lot until the app was closed: the
  // failure was kept for the whole visit. It is asked again 10 s later; a file that isn't there (404) stays as it is.
  await step(p, "mtbhunt", "MTB: a failed file download is tried again", async () => {
    let n = 0;
    await page.route("**/data/zz-retry-test.json", (r) => (++n === 1 ? r.abort() : r.fulfill({ contentType: "application/json", body: '{"v":1}' })));
    const first = await page.evaluate(() => window.tfToday.nightly("zz-retry-test.json"));
    await wait(11_000);
    const again = await page.evaluate(() => window.tfToday.nightly("zz-retry-test.json"));
    await page.unroute("**/data/zz-retry-test.json");
    if (first) throw new Error("the cut-off download still answered (the test didn't cut it off)");
    if (!again) throw new Error(`still nothing after the file came back (${n} download${n === 1 ? "" : "s"})`);
  }, 0);
  // L11 (MTB bug hunt 2026-12-16): opening a suggested loop wrote over a Pick trails / Tap points plan that wasn't saved,
  // with no word. It is now kept in Saved first; a loop opened and left as it was isn't added when the next one opens.
  await step(p, "mtbhunt", "MTB: a plan not saved yet is kept when a loop opens over it", async () => {
    const r = await page.evaluate(async () => {
      const mine = [[50.1162, -122.9535], [50.1201, -122.9482], [50.1236, -122.9561]];
      // a plan changed by hand on an earlier visit (tf:planEdited), not opened since the app started
      localStorage.setItem("tf:planMode", "tap"); localStorage.setItem("tf:plan", JSON.stringify(mine)); localStorage.setItem("tf:planEdited", "1"); localStorage.setItem("tf:planSaved", "[]");
      const loop = (n) => ({ id: "zz" + n, name: "Test loop " + n, mode: "tap", how: "pedal", stops: [[50.1, -122.95 - n / 100], [50.105, -122.955 - n / 100]] });
      window.tfPlan.openRoute(loop(1));
      const after1 = JSON.parse(localStorage.getItem("tf:planSaved") || "[]");
      await new Promise((ok) => setTimeout(ok, 1500));
      window.tfPlan.openRoute(loop(2));
      const after2 = JSON.parse(localStorage.getItem("tf:planSaved") || "[]");
      window.tfPlan.close && window.tfPlan.close();
      localStorage.setItem("tf:planSaved", "[]");
      const kept = after1.find((e) => e.mode === "tap" && Array.isArray(e.stops) && e.stops.length === 3);
      if (!kept) return "the plan that wasn't saved was written over by the loop, and isn't in Saved";
      if (!Array.isArray(kept.box) || kept.box.some((x) => !Number.isFinite(x))) return "the kept plan has no box to bring the map back to it";
      if (after2.length !== 1) return `opening a second loop added ${after2.length - 1} more to Saved (the first loop wasn't changed)`;
      return "";
    });
    if (r) throw new Error(r);
  }, 300);
  // Q1 (alex 2026-12-16, "Yes, as in the picture"): the trail card showed the loam number in its top row, in a big Loam
  // box and in Today's line, and length, climb and descent in the top row and again in Elevation. The top row keeps them.
  await step(p, "mtbhunt", "MTB: the trail card shows loam, length and climb once", async () => {
    const WAY = /api\.openstreetmap\.org\/api\/0\.6\/way\/\d+\/full\.json/, OM = /api\.open-meteo\.com\/v1\/forecast/, EL = /api\.open-meteo\.com\/v1\/elevation/;
    const json = (r, body) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    await page.route(WAY, (r) => {
      const nodes = Array.from({ length: 20 }, (_, i) => ({ type: "node", id: i + 1, lat: 50.1 + i * 0.0008, lon: -122.95 }));
      return json(r, { elements: [...nodes, { type: "way", id: 990000002, nodes: nodes.map((n) => n.id), tags: { highway: "path", name: "Test Once", mtb: "designated" } }] });
    });
    await page.route(EL, (r) => { const k = (new URL(r.request().url()).searchParams.get("latitude") || "").split(",").length; return json(r, { elevation: Array.from({ length: k }, (_, i) => 1000 - i * 3) }); });
    await page.route(OM, (r) => {
      const d0 = Date.now() - 2 * 864e5, days = Array.from({ length: 7 }, (_, i) => new Date(d0 + i * 864e5).toISOString().slice(0, 10)), hrs = days.flatMap((d) => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, "0")}:00`));
      const n = (k, v) => Array(k).fill(v), H = hrs.length, k = (new URL(r.request().url()).searchParams.get("latitude") || "").split(",").length;
      const one = { latitude: 50.1, longitude: -122.95, elevation: 900, utc_offset_seconds: -28800, timezone: "America/Vancouver",
        current: { time: hrs[58], temperature_2m: 8, apparent_temperature: 7, precipitation: 0, weather_code: 3, wind_speed_10m: 5, wind_gusts_10m: 10, is_day: 1 },
        daily: { time: days, weather_code: n(7, 3), temperature_2m_max: n(7, 10), temperature_2m_min: n(7, 3), precipitation_sum: n(7, 1), precipitation_probability_max: n(7, 40) },
        hourly: { time: hrs, temperature_2m: n(H, 8), precipitation: n(H, 0), soil_moisture_0_to_1cm: n(H, 0.3), soil_moisture_1_to_3cm: n(H, 0.3), soil_moisture_3_to_9cm: n(H, 0.3), soil_moisture_0_to_10cm: n(H, 0.3), soil_temperature_0cm: n(H, 6), soil_temperature_6cm: n(H, 6), snow_depth: n(H, 0), snowfall: n(H, 0) } };
      return json(r, k > 1 ? Array(k).fill(one) : one);
    });
    try {
      await page.evaluate(() => window.tfOpenWay(990000002, window.L.latLng(50.105, -122.95)));
      await page.waitForFunction(() => { const w = document.getElementById("wx"), e = document.getElementById("elev"); return w && w.querySelector(".wx-now") && e && e.querySelector(".estats"); }, null, { timeout: 20000 });
      const r = await page.evaluate(() => ({ box: [...document.querySelectorAll("#wx .wx-now > div")].map((d) => d.textContent), el: document.querySelector("#elev .estats").textContent, top: !!document.getElementById("fLoam") }));
      if (!r.top) throw new Error("the card's top row isn't there");
      if (r.box.some((t) => /Loam moisture index/.test(t))) throw new Error("the Loam box still shows the number the top row has");
      if (/Length|Climb|Descent/.test(r.el)) throw new Error(`Elevation repeats the top row: ${r.el.replace(/\s+/g, " ").trim()}`);
    } finally {
      await page.unroute(WAY); await page.unroute(OM); await page.unroute(EL);
      await page.evaluate(() => { const b = document.getElementById("detailBack"); if (b) b.click(); });
    }
  }, 300);
  // M16 (2026-12-16, found by the CVCS ratings thread): Autobahn on Mount Swansea, Invermere, listed 8 Kootenay
  // National Park closures: the spot is 17 km from the park's middle (within 20 km) but outside the park's outline.
  await step(p, "mtbhunt", "MTB: a trail outside a national park doesn't list the park's closures", async () => {
    const r = await page.evaluate(async () => {
      await window.tfClosures.load().catch(() => {});
      // a spot 500 m outside the outline's south-west edge still counts (the outlines are simplified)
      return { swansea: window.tfClosures.parkAt([50.497, -115.995]), inside: window.tfClosures.parkAt([50.90, -116.05]), edge: window.tfClosures.parkAt([50.6344, -116.064]) };
    });
    if (r.edge !== "Kootenay National Park") throw new Error(`a spot at Kootenay National Park's edge reads ${r.edge || "no park"}`);
    if (r.swansea) throw new Error(`Mount Swansea (Invermere) reads as in ${r.swansea}`);
    if (r.inside !== "Kootenay National Park") throw new Error(`a spot inside Kootenay National Park reads ${r.inside || "no park"}`);
  }, 0);
  // L15: the trail photo's caption was asked in the browser's own pop-up box, not in the app's look.
  await step(p, "mtbhunt", "MTB: a trail photo's caption is asked in the card, not a browser box", async () => {
    const src = await page.evaluate(() => fetch("trail-photos.js").then((r) => r.text()));
    if (/\bprompt\s*\(/.test(src)) throw new Error("trail-photos.js still asks with prompt()");
    if (!/tp-cap/.test(src)) throw new Error("no caption field in the card");
  }, 0);
  await p.ctx.close();
}

// MTB bug hunt (2026-12-15), rides: a deleted ride came back at the next sync (H4), a deleted Strava ride was brought in
// again (H5), past 1,000 rides in the account the rest left the phone (M12), and bike rides were filed as ski tours (H3).
// A stand-in account keeps its rows in localStorage (as the server would) and answers at most 1,000 rows at a time.
const FAKE_ACCOUNT = `window.tfAccount = (() => {
  const user = { id: "u1" }, L = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } }, S = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  function run(t, f) {
    if (t === "trail_reports" && f.op === "select") return Promise.resolve({ data: L("zz:trailReports", []), error: null });   // MTB bug hunt P18
    if (t === "trail_reports" && f.op === "insert") { S("zz:reports", L("zz:reports", []).concat([f.row.note || ""])); return Promise.resolve({ data: null, error: null }); }
    if (t !== "rides") return Promise.resolve({ data: f.op === "select" ? [] : null, error: null });
    let rows = L("zz:rows", []);
    const hit = (r) => !f.eq || !f.eq.id || r.id === f.eq.id;
    if (f.op === "delete") {
      const n = L("zz:failDelete", 0);
      if (n > 0) { S("zz:failDelete", n - 1); return Promise.resolve({ data: null, error: { message: "Failed to fetch" } }); }
      S("zz:rows", rows.filter((r) => !hit(r))); S("zz:deletes", L("zz:deletes", 0) + 1);
      return Promise.resolve({ data: null, error: null });
    }
    if (f.op === "upsert") { rows = rows.filter((r) => r.id !== f.row.id); rows.push({ id: f.row.id, updated_at: f.row.updated_at, data: f.row.data }); S("zz:rows", rows); return Promise.resolve({ data: null, error: null }); }
    let out = rows.filter(hit).sort((a, b) => (a.id < b.id ? -1 : 1));
    out = f.range ? out.slice(f.range[0], f.range[1] + 1) : out.slice(0, 1000);
    out = out.map((r) => (/data/.test(f.cols || "") ? { data: r.data } : { id: r.id, updated_at: r.updated_at }));
    if (f.one) return Promise.resolve(out[0] || f.one === "maybe" ? { data: out[0] || null, error: null } : { data: null, error: { message: "none" } });
    return Promise.resolve({ data: out, error: null });
  }
  const from = (t) => { const f = { op: "select" }, b = {
    select(c) { f.cols = c; return b; }, eq(k, v) { (f.eq = f.eq || {})[k] = v; return b; }, order() { return b; }, range(a, z) { f.range = [a, z]; return b; },
    in() { return b; }, gte() { return b; }, lte() { return b; }, limit() { return b; },
    maybeSingle() { f.one = "maybe"; return b; }, single() { f.one = "single"; return b; }, upsert(row) { f.op = "upsert"; f.row = row; return b; },
    insert(row) { f.op = "insert"; f.row = row; return b; }, delete() { f.op = "delete"; return b; }, then(ok, no) { return run(t, f).then(ok, no); } }; return b; };
  const invoke = (fn, o) => {
    const a = o.body.action;
    if (a === "list") return Promise.resolve({ data: { rides: L("zz:strava", []) }, error: null });
    if (a === "streams") { S("zz:streams", L("zz:streams", 0) + 1); return Promise.resolve({ data: { latlng: [[50.1, -122.9], [50.101, -122.9], [50.102, -122.9]], time: [0, 60, 120], altitude: [700, 705, 710] }, error: null }); }
    return Promise.resolve({ data: {}, error: null });
  };
  const store = { upload: async () => ({ error: null }), remove: async () => ({ error: null }), download: async () => ({ data: new Blob(), error: null }) };
  return { enabled: true, url: "https://x", key: "k", user, ready: Promise.resolve(user), load: () => new Promise((ok) => setTimeout(() => ok(user), +(localStorage.getItem("zz:loadMs") || 0))), open() {}, setSyncNote() {}, personalKeys: () => [],
    client: { from, storage: { from: () => store }, functions: { invoke } } };
})();`;
async function rideHuntCheck() {
  if (!SPORTS.includes("mtb")) return;
  // H3: one rule for My rides and the Skiing map (ride-files.js kindOf). Every bike ride below was filed as a ski tour.
  {
    const p = await phone(), { page } = p;
    await step(p, "mtbhunt", "My rides: bike rides are never filed as ski tours", async () => {
      await page.goto(SITE + "ride.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => window.tfRideFiles, null, { timeout: 20_000 });
      const bad = await page.evaluate(() => {
        const at = (y, m, d) => new Date(y, m, d, 10).getTime(), pts = (h) => [[51.08, -115.39, h, 0], [51.09, -115.39, h + 5, 1]];
        const k = window.tfRideFiles.kindOf || ((r) => "missing kindOf");
        const cases = [
          [{ title: "Morning ride", sport: "mtb", start: at(2026, 4, 20), points: pts(1390) }, "mtb", "a Ride-mode MTB ride in May at 1,390 m"],
          [{ title: "Morning ride", start: at(2026, 11, 20), points: pts(1600) }, "ski", "an older untagged ride in December at 1,600 m (older ski tours stay)"],
          [{ title: "Afternoon ride", sport: "MountainBikeRide", imported: { strava: 1 }, start: at(2026, 10, 2), points: pts(1390) }, "mtb", "Strava MountainBikeRide on Nov 2 at 1,390 m"],
          [{ title: "Backcountry ride, Chilcotins", sport: "Ride", imported: { strava: 2 }, start: at(2026, 7, 10), points: pts(1800) }, "mtb", "\"Backcountry ride\" in August"],
          [{ title: "Skinny bridges", sport: "EBikeRide", imported: { strava: 3 }, start: at(2026, 6, 10), points: pts(600) }, "mtb", "\"Skinny bridges\" e-bike ride"],
          [{ title: "Skin up Rainbow", sport: "BackcountrySki", imported: { strava: 4 }, start: at(2026, 11, 10), points: pts(1500) }, "ski", "a Strava backcountry ski tour"],
          [{ title: "Tour", imported: { file: 1 }, start: at(2026, 11, 10), points: pts(1600) }, "ski", "an imported December track at 1,600 m with no type"],
          [{ title: "Morning ride", sport: "mtb", start: at(2026, 11, 10), points: pts(1500) }, "mtb", "an MTB ride in December at 1,500 m"]];
        return cases.filter(([r, want]) => k(r) !== want).map(([r, want, what]) => `${what}: ${k(r)}`);
      });
      if (bad.length) throw new Error(bad.join("; "));
    }, 0);
    await p.ctx.close();
  }
  const p = await phone(), { page } = p;
  await page.route("**/account.js*", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_ACCOUNT }));
  const idb = (fn, arg) => page.evaluate(async ([src, arg]) => {
    const db = await new Promise((ok, no) => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const run = new Function("db", "arg", `return (${src})(db, arg);`);
    try { return await run(db, arg); } finally { db.close(); }
  }, [fn.toString(), arg]);
  const put = (db, rides) => new Promise((ok) => { const t = db.transaction("rides", "readwrite"); rides.forEach((r) => t.objectStore("rides").put(r)); t.oncomplete = ok; });
  const ids = (db) => new Promise((ok) => { const q = db.transaction("rides").objectStore("rides").getAllKeys(); q.onsuccess = () => ok(q.result); });
  const ride = (id, extra) => ({ id, start: 1765000000000 + id.length, end: 1765000600000, saved: 1765000600000, title: "Afternoon ride", sport: "mtb",
    points: [[50.1, -122.9, 700, 1765000000000], [50.101, -122.9, 705, 1765000300000]], stats: { dist: 120, moving: 300, climb: 5 }, photoCount: 0, ...extra });
  const open = async (hash) => { await page.goto(SITE + "ride.html?n=" + Date.now() + hash, { waitUntil: "domcontentloaded", timeout: 60_000 }); await page.waitForFunction(() => window.tfAccount && window.tfAccount.user, null, { timeout: 20_000 }); await wait(1500); };
  const del = async (id) => {
    await open("#ride/" + encodeURIComponent(id));
    await page.click("#deleteBtn", { timeout: 10_000 });
    await page.click("dialog.sure button[value=yes]", { timeout: 5000 });
    await page.waitForFunction(() => location.hash === "#rides", null, { timeout: 10_000 });
    await wait(800);
  };
  // A ride saved here before signing in goes up to the account at the next visit (the round 2 code review found the
  // upload throwing at its first line in a draft of this fix).
  await step(p, "mtbhunt", "My rides: a ride saved here goes up to the account", async () => {
    await open("#rides");
    const r = ride("ride-up1");
    await page.evaluate(() => localStorage.setItem("zz:rows", "[]"));
    await idb(put, [r]);
    await open("#rides");
    const up = await page.evaluate(() => JSON.parse(localStorage.getItem("zz:rows") || "[]").map((x) => x.id));
    if (!up.includes(r.id)) throw new Error("the ride didn't go up to the account");
  }, 0);
  await step(p, "mtbhunt", "My rides: a ride deleted right after saving doesn't come back", async () => {
    await open("#rides");
    // Saved here and already in the account, but this copy doesn't know it yet (its upload hasn't come back).
    const r = ride("ride-h4a");
    await page.evaluate((r) => localStorage.setItem("zz:rows", JSON.stringify([{ id: r.id, updated_at: new Date(r.saved).toISOString(), data: r }])), r);
    await idb(put, [r]);
    await del(r.id);
    await open("#rides");   // the next visit syncs
    if ((await idb(ids)).includes(r.id)) throw new Error("the deleted ride is back on the phone after the sync");
  }, 0);
  await step(p, "mtbhunt", "My rides: a ride deleted with no signal is deleted from the account later", async () => {
    const r = ride("ride-h4b", { owner: "u1" });
    await page.evaluate((r) => { localStorage.setItem("zz:rows", JSON.stringify([{ id: r.id, updated_at: new Date(r.saved).toISOString(), data: r }])); localStorage.setItem("zz:failDelete", "1"); }, r);
    await idb(put, [r]);
    await del(r.id);
    await open("#rides");
    const left = await page.evaluate(() => JSON.parse(localStorage.getItem("zz:rows") || "[]").length);
    if ((await idb(ids)).includes(r.id)) throw new Error("the ride deleted with no signal came back");
    if (left) throw new Error("the account still has the ride deleted with no signal");
  }, 0);
  await step(p, "mtbhunt", "My rides: a deleted Strava ride isn't brought in again", async () => {
    const start = "2026-12-01T18:00:00Z", r = ride("ride-h5", { owner: "u1", sport: "MountainBikeRide", imported: { strava: 777, at: 1 }, start: Date.parse(start), end: Date.parse(start) + 120000 });
    await page.evaluate(([r, start]) => {
      localStorage.setItem("zz:rows", JSON.stringify([{ id: r.id, updated_at: new Date(r.saved).toISOString(), data: r }]));
      localStorage.setItem("zz:strava", JSON.stringify([{ id: 777, name: "Afternoon ride", start, elapsed: 120, moving: 120, sport: "MountainBikeRide" }]));
      localStorage.setItem("tf:strava", JSON.stringify({ uid: "u1", newest: Date.parse(start) / 1000 }));
      localStorage.setItem("zz:streams", "0");
    }, [r, start]);
    await idb(put, [r]);
    await del(r.id);
    await page.evaluate(() => window.tfStrava.sync());
    const n = await page.evaluate(() => +localStorage.getItem("zz:streams"));
    if (n) throw new Error("the deleted Strava ride was brought in again");
  }, 0);
  await step(p, "mtbhunt", "My rides: over 1,000 rides in the account all stay on the phone", async () => {
    const many = Array.from({ length: 1005 }, (_, i) => ride(`ride-m${String(i).padStart(4, "0")}`, { owner: "u1" }));
    await page.evaluate((rows) => localStorage.setItem("zz:rows", JSON.stringify(rows)), many.map((r) => ({ id: r.id, updated_at: new Date(r.saved).toISOString(), data: {} })));
    await idb(put, many);
    await open("#rides");
    const have = (await idb(ids)).filter((id) => id.startsWith("ride-m")).length;
    await page.goto("about:blank");   // a 1,005-row list isn't a screen to check the layout of
    if (have !== 1005) throw new Error(`${1005 - have} of 1,005 rides left the phone`);
  }, 0);
  // M14 + M15: trail reports made with no signal. One from 3 days ago went up as today's; the sign-in library loading
  // slowly let two flushes in at once, and each report went up twice.
  await step(p, "mtbhunt", "Trail reports made with no signal go up once, and not days later", async () => {
    await page.goto(SITE + "privacy.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    const got = await page.evaluate(async (fake) => {
      localStorage.setItem("zz:loadMs", "600"); localStorage.removeItem("zz:reports");
      const row = (note, ago) => ({ osm_type: "w", osm_id: 1, trail_name: "Test", condition: "closed", note, made: Date.now() - ago });
      localStorage.setItem("tf:repQueue", JSON.stringify([row("now", 60000), row("old", 3 * 864e5)]));
      eval(fake);
      await new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "reports.js?t=" + Date.now(); sc.onload = ok; sc.onerror = no; document.head.appendChild(sc); });
      dispatchEvent(new Event("online")); dispatchEvent(new Event("online"));
      await new Promise((ok) => setTimeout(ok, 4500));
      localStorage.removeItem("zz:loadMs");
      return JSON.parse(localStorage.getItem("zz:reports") || "[]");
    }, FAKE_ACCOUNT);
    await page.goto("about:blank");   // the stand-in page's own layout isn't what is checked here
    const now = got.filter((n) => /now/.test(n)).length, old = got.filter((n) => /old/.test(n)).length;
    if (now !== 1 || old) throw new Error(`the report from a minute ago went up ${now} time(s), the one from 3 days ago ${old} time(s)`);
  }, 0);
  await p.ctx.close();
}

// French (pre-launch check 2026-12-10): with the app in French, the weather's "Clear" read "Effacer" (the button's word),
// Sunday read "Soleil", the ski day table's High / Low read "Haut" / "Faible", and the Layers switches had "Non" / "Oui"
// written over them. One English word can need two French ones: the place it sits in picks (AMB in scripts/i18n/rules.js).
async function french() {
  execFileSync(process.execPath, [join(root, "scripts/i18n/build.mjs")], { stdio: "ignore" });   // i18n-fr.js is built, not kept in git
  const p = await phone({ ...PHONE, locale: "fr-CA" }), { page } = p;
  let ready = false;
  await step(p, "fr", "open in French", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.waitForFunction(() => window.tfLang && window.tfLang.lang === "fr" && window.tfLang.t && window.tfLang.t("Saved") !== "Saved", null, { timeout: 15_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    ready = true;
  }, 500);
  if (ready) await step(p, "fr", "one word, two meanings: the place picks the French", async () => {
    const got = await page.evaluate(async () => {
      const d = document.createElement("div");
      d.id = "frTest"; d.style.cssText = "position:fixed;left:-999px;top:0";
      d.innerHTML = `<p data-k="sky">Clear</p><button type="button" data-k="btn">Clear</button><p data-k="sky2">Clear · feels -3°</p>
        <b data-k="sun">Sun</b><button type="button" data-k="start">Start</button><span data-k="startpt">Start</span>
        <table class="sk-days"><tr><th data-k="hi">High</th></tr><tr><th data-k="lo">Low</th></tr></table><span data-k="avy">Low</span><i data-k="pat">about 7 min</i>`;   // pat: a pattern from rules.d, which must run before the catch-all last rule
      document.body.append(d);
      await new Promise((ok) => setTimeout(ok, 600));
      const o = {};
      d.querySelectorAll("[data-k]").forEach((e) => { o[e.dataset.k] = e.textContent.trim(); });
      d.remove();
      const sw = document.querySelector(".map-tools .layers-menu .lm-overlays button");
      o.switch = sw ? getComputedStyle(sw, "::after").content : "missing";
      return o;
    });
    const want = { sky: "Dégagé", btn: "Effacer", sun: "dim.", start: "Commencer", startpt: "Départ", hi: "Max.", lo: "Min.", avy: "Faible", pat: "environ 7 min" };
    const bad = Object.keys(want).filter((k) => got[k] !== want[k]).map((k) => `${k}: "${got[k]}" (expected "${want[k]}")`);
    if (!/^Dégagé/.test(got.sky2)) bad.push(`weather line: "${got.sky2}"`);
    if (!/^(""|none|normal)$/.test(got.switch)) bad.push(`a Layers switch has the word ${got.switch} written over it`);
    if (bad.length) throw new Error(bad.join("; "));
  }, 300);
  // Pre-launch check 2026-12-11 (B1): on the MTB trail card in French, "Enregistrer" was cut to "Enregis…" (four equal
  // boxes). The four buttons, in every state, must show their whole French word at iPhone size and on a narrower phone.
  if (ready) await step(p, "fr", "trail card: Save, To ride, Ridden and Share show their whole French word", async () => {
    const cut = await page.evaluate(async () => {
      const panel = document.getElementById("panel"), full = Math.min(panel ? panel.clientWidth : innerWidth, innerWidth) - 36, out = [];
      for (const [w, labels] of [[full, ["☆ To ride", "+ Ridden", "📁 Save", "↗ Share"]], [full, ["★ To ride", "✓ Ridden", "📁 Saved", "↗ Share"]], [full - 40, ["☆ To ride", "+ Ridden", "📁 Save", "↗ Share"]], [full - 40, ["★ To ride", "✓ Ridden", "📁 Saved", "↗ Share"]]]) {
        const d = document.createElement("div");
        d.className = "d-saves"; d.style.cssText = `position:fixed;left:0;top:0;width:${w}px;visibility:hidden`;
        d.innerHTML = labels.map((l) => `<button type="button" class="want-btn${/Share/.test(l) ? " share-btn" : ""}" aria-pressed="false">${l}</button>`).join("");
        document.body.append(d);
        await new Promise((ok) => setTimeout(ok, 500));   // the French, and the line icon in place of the folder
        for (const b of d.children) if (b.scrollWidth > b.clientWidth + 1) out.push(`"${b.textContent.trim()}" needs ${b.scrollWidth} px, has ${b.clientWidth} (row ${Math.round(w)} px)`);
        if (!/Enregistr/.test(d.textContent)) out.push(`Save isn't in French: ${d.textContent.trim()}`);
        d.remove();
      }
      return out;
    });
    if (cut.length) throw new Error(cut.join("; "));
  }, 300);
  // Pre-launch check 2026-12-11 (B3): the phone test opened every sport in English only, so a new text with no French
  // line went live unseen (about 1,100 on the live site that day). Each sport is opened in French here, with its own
  // page and Layers, and a sentence the app wrote that is still English fails the step. Names (trails, places, parks,
  // sources) and other people's own words stay as they are: only a text of three words or more made of plain English
  // words, with no French one in it, counts, and only when the app's own pages and scripts hold it word for word (APP_SRC).
  // So a trail called "Top of the World" or a lake's name from the data files can never fail it (code review).
  const APP_SRC = ready ? (await Promise.all((await readdir(root)).filter((f) => /\.(js|html)$/.test(f) && f !== "i18n-fr.js").map((f) => readFile(join(root, f), "utf8")))).join("\n") : "";
  if (ready) for (const sport of SPORTS) {
    await step(p, "fr", `${NAMES[sport]} in French: its page and Layers have no sentence left in English`, async () => {
      await page.keyboard.press("Escape").catch(() => {});
      await tap(page, "#tabbar [data-nav=map]").catch(() => {});
      await tap(page, "#sportMapBtn");
      await tap(page, `#sportMenu [data-sport=${sport}]`);
      await page.waitForFunction((s) => (document.getElementById("sport") || {}).value === s, sport, { timeout: 8000 });
      await page.waitForTimeout(sport === "ski" ? 4000 : 2500);
      const read = (where) => page.evaluate((where) => {
        const EN = /\b(the|and|your|you|with|from|this|that|these|are|is|was|will|can|may|not|for|of|to|on|in|at|by|or|it|its|when|where|what|how|here|there|each|every|more|only|also|before|after|tap|see|show|open|pick|check)\b/gi;
        const FR = /[àâçéèêëîïôûùœ«»]|\b(le|la|les|des|du|une|un|est|vous|pour|dans|avec|sur|et|au|aux|ce|cette|ces|qui|que|pas|par|ou|en|de|se|sa|son|ses|vos|votre|il|elle|ne|plus|sont)\b/i;
        const out = [], tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (tw.nextNode()) {
          const n = tw.currentNode, t = n.nodeValue.replace(/\s+/g, " ").trim(), el = n.parentElement;
          if (t.length < 14 || t.split(" ").length < 3 || FR.test(t)) continue;
          if ((t.match(EN) || []).length < 2) continue;
          if (!el || !el.closest("#panel, #layersMenu, dialog[open]") || !el.checkVisibility || !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
          if (el.closest('[translate="no"], .notranslate, a[href^="http"], blockquote, #frTest')) continue;   // a source's own title or words
          out.push([where, t]);
        }
        return out;
      }, where);
      const left = [];
      await tap(page, `#tabbar [data-nav=${sport === "mtb" ? "new" : sport}]`);
      await page.waitForTimeout(1500);
      left.push(...await read("its page"));
      await tap(page, "#tabbar [data-nav=more]");
      await page.waitForTimeout(800);
      left.push(...await read("More"));
      await tap(page, "#tabbar [data-nav=map]").catch(() => {});
      await tap(page, "#layersBtn");
      await page.waitForSelector("#layersMenu:not([hidden])", { timeout: 5000 });
      await page.waitForTimeout(800);
      left.push(...await read("Layers"));
      await page.locator("#lmClose").click({ timeout: 2000 }).catch(() => page.keyboard.press("Escape"));
      const uniq = [...new Set(left.filter(([, t]) => APP_SRC.includes(t)).map(([w, t]) => `${w}: "${t.slice(0, 90)}"`))];
      if (uniq.length) throw new Error(`${uniq.length} still in English: ${uniq.slice(0, 6).join(" · ")}`);
    }, 300);
  }
  await p.ctx.close();
  // Pre-launch check 2026-12-11 (C5): the My rides page's browser tab said "Record Ride" in both languages.
  const r = await phone({ ...PHONE, locale: "fr-CA" });
  await step(r, "fr", "My rides: the browser tab's title is My rides, in French", async () => {
    await r.page.goto(SITE + "ride.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await r.page.waitForFunction(() => /^Mes sorties · Trail Finder$/.test(document.title), null, { timeout: 10_000 }).catch(() => {});
    const t = await r.page.title();
    if (t !== "Mes sorties · Trail Finder") throw new Error(`the tab's title is "${t}"`);
  }, 300);
  await r.ctx.close();
}

// ---------- Adventure moto bug hunt pass 4 (2026-12-17, before alex recruits ADV riding groups) ----------
// G1: a rider who turned on Group with no signal first showed twice to the group (the no-signal id was read with its JSON
// quotes, so the group ride made a new one), and the internet copy went red with no signal. G3: a group ride started
// while Group with no signal was on made a second group code. J1: the off-route New route was never checked for closures
// ("Checking closures…" for the rest of the ride). J2: with no signal the route check read nothing and said "No closures…
// mapped on this route". J4: Send my location sent an old spot with the time now. K2: a closed place's name and rule
// showed twice on the spot card.
async function advHunt4Check() {
  if (!SPORTS.includes("moto")) return;
  const p = await phone(), { page } = p;
  // no signal for the Canada road index: the route check must say what it couldn't read
  await page.route(/\/ca\/(r\/)?index\.json/, (r) => r.abort());
  await page.route(/open-meteo\.com/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: wxThreeModels(r.request().url()) }));
  let ready = false;
  await step(p, "advhunt", "Adventure moto: open", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await tap(page, "#sportMapBtn");
    await tap(page, "#sportMenu [data-sport=moto]");
    await page.waitForFunction(() => window.tfMoto && window.tfMoto.spot && window.tfMoto.closuresTest, null, { timeout: 15_000 });
    ready = true;
  }, 300);
  if (!ready) { await p.ctx.close(); return; }
  await step(p, "advhunt", "Adventure moto: a route check that couldn't read a part never says \"No closures mapped\"", async () => {
    const r = await page.evaluate(async () => {
      const along = await window.tfNav.roadsAlong([L.latLngBounds([[52.0, -120.4], [52.2, -120.1]])]).catch(() => null);
      const c = { items: [], failed: ["forest roads"], old511: 0, missed511: [], at: Date.now() };
      const h = document.createElement("div"); h.innerHTML = window.tfMoto.closuresTest(c);
      const ok = document.createElement("div"); ok.innerHTML = window.tfMoto.closuresTest({ ...c, failed: [] });
      return { failed: !!(along && along.failed), text: h.textContent, okText: ok.textContent };
    });
    if (!r.failed) throw new Error("the forest roads along a route outside the home areas read as loaded with no Canada index (no signal)");
    if (/No (other )?closures/.test(r.text)) throw new Error("the card says \"No closures… mapped\" though forest roads couldn't be read");
    if (!/Not fully checked/.test(r.text)) throw new Error("the card doesn't say it wasn't fully checked");
    if (!/No closures/.test(r.okText)) throw new Error("a full check no longer says none were mapped (the check above can't tell)");
  }, 300);
  await step(p, "advhunt", "Adventure moto: a New route after leaving the route is checked for closures", async () => {
    const src = await page.evaluate(() => fetch("moto.js", { cache: "no-store" }).then((r) => r.text()));
    // (trimmed or not: the old early return on a new line from the surfaces read)
    if (/route\s*!==\s*nr\s*\|\|\s*ed\.line\s*!==\s*nr\.line\s*\)\s*return/.test(src)) throw new Error("rerouteFrom still stops when the surfaces come back on a new line (edgesOf always makes one): never checked");
  }, 300);
  await step(p, "advhunt", "Adventure moto: Send my location says how old the spot is", async () => {
    const r = await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("tf:you", { detail: { lat: 50.1, lon: -122.9 } }));
      return window.tfMoto.whereTest();
    });
    if (r && !/^My location \(Trail Finder, /.test(r)) throw new Error(`a fresh spot reads "${String(r).slice(0, 60)}"`);
    if (r && /Trail Finder\):/.test(r)) throw new Error("a fresh spot has no time");
  }, 300);
  await step(p, "advhunt", "Group ride: a rider already on Group with no signal keeps one id and one group code", async () => {
    const r = await page.evaluate(async () => {
      localStorage.setItem("tf:nearbyId", JSON.stringify("Abc23456Xyz9"));
      const N = window.tfNearby, keep = N && N.grp;
      if (N) N.grp = () => "TestGroupCode1234";
      window.tfLive.open();
      await new Promise((ok) => setTimeout(ok, 400));
      const d = document.querySelector("#lvName");
      if (!d) return { err: "no group ride dialog" };
      d.value = "Tester";
      const b = [...document.querySelectorAll('[data-a="start"]')].find((x) => !x.dataset.grp) || document.querySelector('[data-a="start"]');
      if (!b) return { err: "no Start button" };
      b.click();
      await new Promise((ok) => setTimeout(ok, 300));
      const s = JSON.parse(localStorage.getItem("tf:liveShare") || "null");
      const stop = document.querySelector('[data-a="stop"]'); if (stop) stop.click();
      if (N) N.grp = keep;
      return { id: s && s.id, grp: s && s.grp };
    });
    if (r.err) throw new Error(r.err);
    if (r.id !== "Abc23456Xyz9") throw new Error(`the group ride took a new id (${r.id}): the rider shows twice to the group`);
    if (r.grp !== "TestGroupCode1234") throw new Error(`the group ride made its own code (${r.grp}): Bluetooth riders and link riders are two groups`);
  }, 300);
  await page.keyboard.press("Escape").catch(() => {});
  await step(p, "advhunt", "Adventure moto: a closed place's rule shows once on the spot card", async () => {
    await page.evaluate(() => window.tfMoto.spot(51.40, -116.55));
    await page.waitForFunction(() => { const s = document.querySelector("#motoPane .mt-stop"); return s && s.offsetParent; }, null, { timeout: 20_000 })
      .catch(() => { throw new Error("Yoho National Park's spot card has no Riding restricted lead"); });
    await page.waitForFunction(() => !/Checking where you can ride/.test((document.querySelector("#motoPane [data-can]") || {}).textContent || ""), null, { timeout: 20_000 }).catch(() => {});
    const r = await page.evaluate(() => {
      const can = document.querySelector("#motoPane [data-can]"), badge = document.querySelector("#mtSpot .mt-badge");
      return { can: can ? can.textContent : "", green: !!can && [...can.querySelectorAll(".mt-warn.ok")].some((e) => /usually permitted/.test(e.textContent)) };
    });
    if (/Yoho National Park/.test(r.can)) throw new Error("Riding access names Yoho National Park again under the lead");
    if (r.green) throw new Error("a green \"riding is usually permitted\" box sits under \"Riding restricted here\"");
  }, 300);
  // ADV bug hunt K5 (2026-12-17): Crown land drew nothing on either 3D map, with no note. Now native 3D gets the same
  // list as Fishing's (NativeFishing draws it in any sport) and the web 3D map gets the pictures under the roads.
  await step(p, "advhunt", "Adventure moto: Crown land shows on the 3D maps", async () => {
    const sw = async (on) => page.evaluate((on) => {
      const i = document.querySelector("#mtLayerList input[data-layer=crown]");
      if (i && i.checked !== on) { i.checked = on; i.dispatchEvent(new Event("change", { bubbles: true })); }
      return !!i;
    }, on);
    if (!(await sw(true))) throw new Error("no Crown land switch in Adventure moto's Layers");
    const n = await page.evaluate(() => { const d = JSON.parse(window.tfMoto.crown3d() || "{}"); return { n: (d.crown || []).length, all: window.tfCrown.SRC.length, qc: (d.crown || []).some((c) => c.id === "qc" && /WMSServer/.test(c.tiles) && /bbox-epsg-3857/i.test(c.tiles)) }; });
    if (!n.n || n.n !== n.all) throw new Error(`native 3D isn't sent Crown land in Adventure moto: ${JSON.stringify(n)}`);
    if (!n.qc) throw new Error("Quebec's Crown land for native 3D isn't asked in our colour through its WMS");
    await page.evaluate(() => document.getElementById("btn3d").click());
    await page.waitForFunction(() => window.tf3dGl && window.tf3dGl() && window.tf3dGl().getLayer("mt-ften"), null, { timeout: 60_000 });
    const vis = () => page.evaluate(() => { const g = window.tf3dGl(), l = g.getLayer("mt-cl-on"); return l ? g.getLayoutProperty("mt-cl-on", "visibility") || "visible" : "none-there"; });
    await page.waitForFunction(() => window.tf3dGl().getLayer("mt-cl-on"), null, { timeout: 20_000 }).catch(() => {});
    const v1 = await vis();
    await sw(false);
    await wait(300);
    const v2 = await vis(), off = await page.evaluate(() => JSON.parse(window.tfMoto.crown3d()).crown.length);
    if (v1 !== "visible") throw new Error(`the web 3D map doesn't draw Crown land (${v1})`);
    if (v2 !== "none") throw new Error("Crown land stays on the web 3D map once switched off");
    if (off) throw new Error("native 3D still gets Crown land once it's switched off");
  }, 300);
  await p.ctx.close();
}

// The run: the phone, then the computer, each in the same order (every sport, the website's own checks, My rides, the
// sign-in check); the phone adds the phone apps' checks, the computer turning the 3D map with the mouse.
for (const dev of DEVICES) {
  for (const sport of SPORTS) await sportRun(sport, dev);
  if (dev === "phone") {
    await appBuilds();
    // A failure outside their steps (the browser closing...) is a result, not the end of the run.
    await closedCards().catch((e) => results.push({ sport: "cards", step: "Card rules", ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
    await loopCheck().catch((e) => results.push({ sport: "loops", step: "Loops", ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
    await rideHuntCheck().catch((e) => results.push({ sport: "mtbhunt", step: "MTB bug hunt: rides", ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
    await mtbHuntCheck().catch((e) => results.push({ sport: "mtbhunt", step: "MTB bug hunt", ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
    await ageHuntCheck().catch((e) => results.push({ sport: "mtbhunt", step: "MTB bug hunt: ages", ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
    await pass4Check().catch((e) => results.push({ sport: "mtbhunt", step: "MTB bug hunt pass 4", ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
    // MTB bug hunt pass 5 (2026-12-18): its steps live in scripts/mtb5/, one file per area.
    for (const [file, fn] of [["closed", "pass5ClosedCheck"], ["card", "pass5CardCheck"], ["rides", "pass5RideCheck"], ["plan", "pass5PlanCheck"], ["threed", "pass5ThreeDCheck"]]) {
      await import(`./mtb5/${file}-check.mjs`).then((m) => m[fn]({ phone, step, SITE, FAKE_ACCOUNT, wait, SPORTS, results }))
        .catch((e) => results.push({ sport: "mtbhunt", step: "MTB bug hunt pass 5: " + file, ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
    }
    await huntFishHunt3Check().catch((e) => results.push({ sport: "huntfish", step: "Hunting and Fishing bug hunt", ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
    await advHunt4Check().catch((e) => results.push({ sport: "advhunt", step: "Adventure moto bug hunt", ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
  }
  else await appBuild("web", true);
  if (dev === "desk") await deskTurn();   // in Skiing, whatever SPORTS has
  await ridePage(dev);
  await signIn(dev);
  if (dev === "phone") await french().catch((e) => results.push({ sport: "fr", step: "French", ok: false, note: String(e.message || e).split("\n")[0].slice(0, 160), shot: "" }));
}
await browser.close();
server.close();

// ---------- report ----------
const bad = results.filter((r) => !r.ok);
const engine = BROWSER === "webkit" ? "Safari engine" : BROWSER;
const passed = PART === "computer" ? `${SPORTS.length} sports, the website opening Skiing on Winter, the 3D turn with the mouse, My rides and the sign-in check`
  : `${SPORTS.length} sports with the screen layout check, App builds, the card rules, MTB loop lengths, ${PART === "all" ? "the same at computer size with a 3D turn, " : ""}My rides and the sign-in check`;
const md = [PART === "computer" ? `## 🖥 Computer test (${engine}, 1440×900)` : `## 📱 Phone test (${engine}, iPhone ${PHONE.viewport.width}×${PHONE.viewport.height}${PART === "all" ? ", then a computer at 1440×900" : ""})`, "",
  bad.length ? `**${bad.length} problem${bad.length > 1 ? "s" : ""}** in ${results.length} steps.` : `**All ${results.length} steps passed**: ${passed}.`, "",
  "| Sport | Step | Result |", "|---|---|---|",
  ...results.map((r) => `| ${NAMES[r.sport] || "My rides"} | ${r.step} | ${r.ok ? "✓" : "✗ " + r.note.replace(/\|/g, "\\|")} |`), "",
  `Screenshots of every step: the **${PART === "computer" ? "computer" : "phone"}-test-screenshots** download at the bottom of this run's page.`].join("\n");
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md + "\n");
console.log(`\n${bad.length ? `${bad.length} problem(s)` : "All passed"} in ${results.length} steps.`);
process.exit(bad.length ? 1 : 0);
