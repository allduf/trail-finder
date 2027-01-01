// What an offline save keeps, and what it says while it saves (offline test 2026-12-25). The real page at iPhone size with
// stand-ins for every outside server, so it needs no internet and takes under a minute. It failed on the code before for:
//  - Satellite blank inside an area saved on it, Skiing with no lifts, webcam pins or hut facts: those small files were on
//    the phone only until the next app update.
//  - An area saved in Quebec (or anywhere outside the home zones) kept the map and no trails.
//  - A Skiing area finished from another sport, right after the app opened, kept no ski routes.
//  - A trail file the server didn't give, and the area still said "Works with no signal".
//  - Signal lost during a save: the bar climbed to 95% with nothing coming, for minutes.
//  - A saved data file asked for with a newer ?v= wasn't found with no signal (sw.js).
//  - An area saved before a new map library had no map with no signal right after the update (sw.js).
//  - "This map style isn't saved" was cut off at the phone's edge.
// Run: node scripts/offline-files-test.mjs   (needs the playwright package, Chromium)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml" };
const HOME = [50.105, -122.96, 50.115, -122.95], QUEBEC = [47.06, -70.91, 47.07, -70.90];
const box1 = (la, lo) => ({ box: [la, lo, la + 1, lo + 1] });
// The site's lists of squares, small; every other data file is "{}".
const FIX = {
  "data/official/index.json": { v: 2, squares: { "50_-123": 1, "50.5_-123": 1, "47_-71": 1 } }, "data/ratings/index.json": { v: 1, squares: { "50_-123": 1 } },
  "ca/index.json": { v: 1, chunkLat: 1, chunkLon: 1.2, provinces: [{ name: "Quebec", chunks: ["47_-72.0"] }], chunks: { "47_-72.0": { bytes: 9 }, "50_-123.6": { bytes: 9 } } },
  "ca/r/index.json": { chunks: ["47_-72.0"] }, "ca/a/index.json": { chunks: ["47_-72.0"] }, "ca/h/index.json": { chunks: [] },
  "data/ski-home/index.json": { tiles: { "50_-123": box1(50, -123) } }, "data/ski-canada/index.json": { tiles: {} }, "ca/w/index.json": { tiles: {} }, "jp/w/index.json": { tiles: {} },
  "data/ski-japan-hw/index.json": { tiles: {} }, "data/ski-hand/index.json": { tiles: {} },
  "data/photo-backup.json": { tiles: "https://photos.trailfinderapp.ca/trail-finder-summer/{z}/{x}/{y}.webp", shards: 1, minzoom: 11, maxzoom: 15, list: "https://trailfinderapp.ca/data/photo-backup-squares.json" },
  "data/photo-backup-squares.json": [[324, 693], [324, 694]],
};
const broken = new Set();   // files the server fails on (500)
const cut = new Set();      // files whose signal drops halfway
const dead = new Set();     // files with no answer at all, as with no signal (setOffline doesn't reach sw.js on every Playwright version)
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html", file = normalize(join(root, path));
  const json = (o) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(o));
  if (dead.has(path)) return req.socket.destroy();
  if (cut.has(path)) { res.writeHead(200, { "content-type": "text/javascript", "content-length": 9000 }); res.write("/* the first half"); return setTimeout(() => req.socket.destroy(), 200); }
  if (broken.has(path)) return res.writeHead(500).end();
  if (FIX[path]) return json(FIX[path]);
  try {
    if (!file.startsWith(root) || /^(\.git|scripts)\//.test(path)) throw new Error("not served");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "content-length": body.length }).end(body);
  } catch { if (/\.json$/.test(path)) json({}); else res.writeHead(404).end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const SITE = `http://localhost:${server.address().port}/`;

const { chromium } = await import("playwright");
const browser = await chromium.launch();
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
let bad = 0;
const ONLY = process.argv[2] ? new RegExp(process.argv[2], "i") : null;   // node scripts/offline-files-test.mjs quebec: only those
async function check(name, fn) {
  if (ONLY && !ONLY.test(name)) return;
  try { const note = await fn(); console.log(`✓ ${name}${note ? ": " + note : ""}`); }
  catch (e) { bad++; console.log(`✗ ${name}\n    ${String(e.message || e).split("\n")[0].slice(0, 400)}`); }
}
let slow = 0;   // ms each outside file takes
async function open(sport, sw, wifi) {
  const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true, locale: "en-CA", serviceWorkers: sw ? "allow" : "block" });
  await ctx.addInitScript((sport) => { try { for (const [k, v] of [["tf:todayAuto", "false"], ["trailfinder-signed-in", "1"], ["tf-home-off", "1"]]) localStorage.setItem(k, v); if (!localStorage.getItem("tf:sport")) localStorage.setItem("tf:sport", JSON.stringify(sport)); } catch {} }, sport);
  // On Wi-Fi (the app asks once, 3 s after it opens), with room on the phone: the home area saves by itself only with 1 GB
  // free, and the test browser on GitHub gives a private window less than that.
  if (wifi) await ctx.addInitScript(() => { Object.defineProperty(navigator, "connection", { configurable: true, value: { type: "wifi" } }); StorageManager.prototype.estimate = async () => ({ quota: 64e9, usage: 0 }); });
  const outside = async (route) => {
    const u = route.request().url(), h = { "access-control-allow-origin": "*" };
    if (slow || ctx.slow) await wait(slow || ctx.slow);
    const js = (o) => route.fulfill({ status: 200, headers: h, contentType: "application/json", body: JSON.stringify(o) }).catch(() => {});
    if (/openfreemap\.org\/styles\//.test(u)) return js({ version: 8, sources: { o: { type: "vector", url: "https://tiles.openfreemap.org/planet" } }, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", layers: [] });
    if (/openfreemap\.org\/planet$/.test(u)) return js({ tilejson: "3.0.0", tiles: ["https://tiles.openfreemap.org/planet/1/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 14 });
    if (/openfreemap|mapterhorn|elevation-tiles|photos\.trailfinderapp/.test(u)) return route.fulfill({ status: 200, headers: h, contentType: "application/octet-stream", body: "x" }).catch(() => {});
    return route.abort().catch(() => {});
  };
  await ctx.route((u) => u.hostname !== "localhost", outside);
  const page = await ctx.newPage();
  await page.goto(SITE, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.tfOffline && window.tfFiles && window.tfBackup, null, { timeout: 30000 });
  await page.evaluate((s) => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); const e = document.getElementById("sport"); if (e.value !== s) { e.value = s; e.dispatchEvent(new Event("change", { bubbles: true })); } }, sport);
  await page.waitForFunction((s) => s === "mtb" || document.body.classList.contains("sport-" + s), sport, { timeout: 15000 });
  await wait(1500);
  return { ctx, page };
}
const save = (page, box, name) => page.evaluate(([b, n]) => { localStorage.setItem("tf-offline-3d", "0"); window.tfOffline.saveBox(b, n); }, [box, name]);
const status = (page, name) => page.evaluate((n) => window.tfOffline.status(n), name);
async function done(page, name, ms = 40000) { for (const t = Date.now(); Date.now() - t < ms; await wait(250)) { const s = await status(page, name); if (s && s.state !== "saving") return s; } throw new Error(`still saving after ${ms / 1000} s`); }
const lacks = (page, files) => page.evaluate(async (fs) => { const out = []; for (const f of fs) if (!(await window.tfFiles.offline.has(new URL(f, location.href).href))) out.push(f); return out; }, files);
const need = async (page, files) => { const l = await lacks(page, files); if (l.length) throw new Error("not saved: " + l.join(", ")); };
const areas = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("tf-offline-areas") || "[]").map((a) => ({ name: a.name, home: a.home, missing: a.missing })));
async function areasUntil(page, ok, ms, says) { for (const t = Date.now(); !ok(await areas(page)); await wait(200)) if (Date.now() - t > ms) throw new Error(`${says}: ${JSON.stringify(await areas(page))}`); }
// A page on Wi-Fi whose home area (around HOME) is saving by itself, slowly (this page only: ctx.slow).
async function homeSaving() {
  const { ctx, page } = await open("mtb", false, true);
  ctx.slow = 400;
  await page.evaluate((b) => { localStorage.setItem("tf-offline-3d", "0"); localStorage.removeItem("tf-home-off");
    window.tfLeaflet.setView([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], 14, { animate: false }); document.getElementById("offlineBtn").click(); document.querySelector("[data-home-here]").click(); }, HOME);
  await areasUntil(page, (l) => l.some((a) => a.home), 20000, "the home area never started");
  return { ctx, page };
}
const TRAILS = ["data/trail-info.json", "data/road-splits.json", "data/ratings/osm.json", "data/official/index.json"];

await Promise.all([
  check("Hunting on Satellite: the list of our photos, trail facts", async () => {
    const { ctx, page } = await open("hunt");
    await page.evaluate(() => window.tfSetBasemap("sathybrid", false)); await wait(800);
    await save(page, HOME, "T"); await done(page, "T");
    if (!(await page.evaluate(() => JSON.parse(localStorage.getItem("tf-offline-areas"))[0].back))) throw new Error("no summer photos saved (the test's own stand-in?)");
    await need(page, ["data/photo-backup.json", "data/photo-backup-squares.json", ...TRAILS, "data/official/50_-123.json", "data/ratings/50_-123.json"]);
    await ctx.close();
  }),
  check("Skiing: lifts, webcams, huts, ski routes", async () => {
    const { ctx, page } = await open("ski");
    await save(page, HOME, "T"); await done(page, "T");
    await need(page, ["data/ski-lifts.json", "data/webcams.json", "data/huts.json", "data/ski-areas.json", "data/ski-home/50_-123.json", ...TRAILS]);
    await ctx.close();
  }),
  check("Mountain biking in Quebec: its trails, roads and trailheads", async () => {
    const { ctx, page } = await open("mtb");
    await save(page, QUEBEC, "T"); await done(page, "T");
    await need(page, ["ca/index.json", "ca/c/47_-72.0.json", "ca/r/47_-72.0.json", "ca/a/47_-72.0.json", "data/official/47_-71.json"]);
    // Deleted with no signal: its trails go too, and nothing waits on the network.
    await save(page, HOME, "Keep"); await done(page, "Keep");
    page.on("dialog", (d) => d.accept());
    await ctx.setOffline(true); await wait(500);
    await page.evaluate(() => { const li = [...document.querySelectorAll(".offline-card [data-list] li")].find((l) => l.querySelector("b").textContent.trim() === "T"); li.querySelector("[data-del]").click(); });
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("tf-offline-areas")).length === 1, null, { timeout: 5000 });
    // The area leaves the list first and its files go after: on a busy test machine that took over the half second once
    // waited here (2026-12-28), so look until they're gone, 5 s at most.
    const gone = async () => (await lacks(page, ["ca/c/47_-72.0.json", "ca/a/47_-72.0.json"])).length === 2;
    for (const t = Date.now(); !(await gone()) && Date.now() - t < 5000;) await wait(100);
    if (!(await gone())) throw new Error("its trails stayed on the phone after Delete");
    await need(page, ["data/trail-info.json", "data/official/50_-123.json"]);
    await ctx.close();
  }),
  check("A saved route keeps the trail squares it crosses, not every one around it", async () => {
    const { ctx, page } = await open("moto");
    await page.evaluate(() => { localStorage.setItem("tf-offline-3d", "0"); window.tfOffline.saveCorridor([[50.2, -122.98], [50.2, -122.8]], "R"); });
    await page.waitForFunction(() => window.tfOffline.status("R")); await done(page, "R");
    const got = await page.evaluate(() => JSON.parse(localStorage.getItem("tf-offline-areas"))[0].place);
    if (!got.includes("data/official/50_-123.json") || got.includes("data/official/50.5_-123.json")) throw new Error("kept " + got.join(", "));
    await need(page, ["data/hunting/fn-bc.json"]);   // First Nation land's outlines (code review of PR 1592: a saved ride showed no reserves with no signal)
    await ctx.close();
  }),
]);
await Promise.all([
  check("A Skiing area finished from Mountain biking keeps its routes", async () => {
    const { ctx, page } = await open("mtb");
    await page.evaluate((b) => localStorage.setItem("tf-offline-areas", JSON.stringify([{ id: "t1", name: "Cut", box: b, sources: [], bytes: 1, at: Date.now(), sport: "ski", ski: true, d3: false, missing: 5, ring: 1, base: "winter" }])), HOME);
    await page.evaluate(() => { document.getElementById("offlineBtn").click(); document.querySelector("[data-finish]").click(); });
    await wait(500); await done(page, "Cut");
    await need(page, ["data/ski-home/50_-123.json", "data/ski-lifts.json"]);
    await ctx.close();
  }),
  check("Signal lost during a save: it says so within 20 s, and the bar never counts files that didn't come", async () => {
    slow = 400;
    const { ctx, page } = await open("mtb");
    await save(page, [50.06, -123.02, 50.14, -122.90], "Drop");
    await page.waitForFunction(() => { const s = window.tfOffline.status("Drop"); return s && s.pct >= 5; }, null, { timeout: 30000 });
    await ctx.setOffline(true); await wait(800);
    const p0 = (await status(page, "Drop")).pct, t0 = Date.now();
    const s = await done(page, "Drop", 20000), secs = Math.round((Date.now() - t0) / 1000);
    if (s.state !== "missing") throw new Error(`with no signal it ended as ${s.state}`);
    slow = 0;
    await ctx.close();
    return `at ${p0}%, said so after ${secs} s`;
  }),
  // 2026-12-31, Tough conditions: Niseko asked for while the home area was saving by itself on Wi-Fi was dropped with no word.
  check("A save asked for while the home area saves by itself: it goes first, the home area is finished after", async () => {
    const { ctx, page } = await homeSaving();
    const off = await page.evaluate(async () => { window.tfLeaflet.panBy([5, 0], { animate: false }); await new Promise((ok) => setTimeout(ok, 1500)); return document.querySelector(".offline-card [data-save]").disabled; });
    if (off) throw new Error("the Save button is off while the home area saves by itself");
    ctx.slow = 60000; await wait(1200);   // stalled Wi-Fi: the home area's files on the way would take a minute
    ctx.slow = 0;
    await save(page, [47.02, -71.02, 47.04, -70.98], "Asked");
    const s0 = await status(page, "Asked");
    if (!s0 || s0.state !== "saving") throw new Error(`the save asked for was dropped: ${JSON.stringify(s0)}`);
    const s = await done(page, "Asked", 25000);
    if (s.state !== "saved") throw new Error("the save asked for ended as " + s.state);
    if (!(await areas(page)).some((a) => a.home && a.missing)) throw new Error("the home area didn't give way: " + JSON.stringify(await areas(page)));
    await areasUntil(page, (l) => l.some((a) => a.home && !a.missing), 40000, "the home area was never finished");
    await ctx.close();
  }),
  check("The place around home saved by hand while the home area saves: no half home area stays in the list", async () => {
    const { ctx, page } = await homeSaving();
    ctx.slow = 0;
    await save(page, [50.02, -123.06, 50.18, -122.86], "Mine");
    if ((await done(page, "Mine")).state !== "saved") throw new Error("the area asked for isn't saved");
    await areasUntil(page, (l) => l.length === 1 && l[0].name === "Mine", 40000, "the half home area stayed");
    await ctx.close();
  }),
  check("Hiking: a map style that isn't saved says so, whole on the screen", async () => {
    const { ctx, page } = await open("hike");
    await page.evaluate((b) => { localStorage.setItem("tf-offline-areas", JSON.stringify([{ id: "t1", name: "T", box: b, sources: [], bytes: 1, at: Date.now(), sport: "hike", d3: false, ring: 1, more: 1, base: "osm" }]));
      window.tfLeaflet.setView([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], 14, { animate: false }); }, HOME);
    await ctx.setOffline(true); await wait(1500);
    await page.evaluate(() => { window.tfSetBasemap("sathybrid", true); }); await wait(1500);
    const r = await page.evaluate(() => { const b = document.querySelector(".off-here-note").getBoundingClientRect(); return { l: b.left, r: b.right, w: innerWidth, h: b.height,
      says: [...document.querySelectorAll(".mapwrap *")].filter((e) => !e.children.length && /^No signal/.test(e.textContent) && e.getClientRects().length).map((e) => e.textContent) }; });
    if (!r.h || r.l < 0 || r.r > r.w) throw new Error(`the note runs from ${Math.round(r.l)} to ${Math.round(r.r)} px on a ${r.w} px screen`);
    // alex 2026-12-30, airplane mode at Whistler: two "No signal" lines at once in 3D, for 20 s.
    if (r.says.length !== 1) throw new Error(`"No signal" on the map ${r.says.length} times: ${r.says.join(" | ")}`);
    // Over the phone's own map, which prints the words itself: the page's line is off, and the words are handed over.
    // A tour or hike being planned has its own bar there: the line gives way (2026-12-31 review).
    const plan = await page.evaluate(() => { document.body.classList.add("hk-planning"); const d = getComputedStyle(document.querySelector(".off-here-note")).display; document.body.classList.remove("hk-planning"); return d; });
    if (plan !== "none") throw new Error("the no-signal line stays over the hike plan's bar");
    const words = await page.evaluate(() => window.tfOfflineSay(true));
    if (words.length > 40) throw new Error(`the phone's own one-line label gets "${words}"`);
    const under = await page.evaluate(async () => { document.documentElement.classList.add("tf-under"); await new Promise((ok) => setTimeout(ok, 200)); return [document.querySelector(".off-here-note").hidden, window.tfOfflineSay()]; });
    if (!under[0] || under[1] !== "No signal: the saved map") throw new Error(`over the phone's own map: ${JSON.stringify(under)}`);
    await ctx.close();
  }),
  check("Skiing over an area saved in another sport says its winter photos aren't saved", async () => {
    const { ctx, page } = await open("ski");
    await page.evaluate((b) => { localStorage.setItem("tf-offline-areas", JSON.stringify([{ id: "t1", name: "T", box: b, sources: [], bytes: 1, at: Date.now(), sport: "hunt", d3: false, ring: 1, more: 1, base: "sat" }]));
      window.tfLeaflet.setView([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], 14, { animate: false }); }, HOME);
    await ctx.setOffline(true); await wait(1500);
    const t = await page.evaluate(() => { const n = document.querySelector(".off-here-note"); return n.hidden ? "" : n.textContent; });
    if (t !== "No signal: no winter photos saved here") throw new Error(`the map says "${t}"`);
    await ctx.close();
  }),
  check("Pick a square: nothing over its bar, and one size from the square to the card (alex 2026-12-30)", async () => {
    const { ctx, page } = await open("hunt");
    await page.evaluate((b) => { window.tfLeaflet.setView([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], 12, { animate: false }); document.getElementById("offlineBtn").click(); }, HOME);
    await wait(500);
    await page.evaluate(() => document.querySelector(".offline-card [data-draw]").click());
    const tip = () => page.evaluate(() => document.querySelector("[data-sq-tip]").textContent);
    await page.waitForFunction(() => /\d+ MB/.test(document.querySelector("[data-sq-tip]").textContent), null, { timeout: 15000 });
    const over = await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); const go = document.querySelector("[data-sq-go]").getBoundingClientRect(), t = document.querySelector("[data-sq-tip]").getBoundingClientRect();
      return [[go.right - 4, go.top + go.height / 2], [go.right - 4, go.top + 4], [t.right - 4, t.top + t.height / 2]].map(([x, y]) => { const e = document.elementFromPoint(x, y); return e && e.closest(".box-bar") ? "" : (e && (e.id || e.className)) || "?"; }).filter(Boolean); });
    if (over.length) throw new Error(`covered by ${over.join(", ")}`);
    // The card's own number for the same square (Save would start saving it). A slow machine shows the rough size after 2 s
    // (heights and photos alone), then the whole one: the square must settle on the card's number.
    const b = await page.evaluate(async () => Math.round((await window.tfOffline.sizeUp(window.tfOffline.sqBox(), "hunt", true, document.getElementById("basemap").value)).bytes / 1e6));
    const mb = async () => +((await tip()).match(/(\d+) MB/) || [])[1];
    for (const t = Date.now(); (await mb()) !== b && Date.now() - t < 10000;) await wait(100);
    const a = await mb();
    if (a !== b) throw new Error(`${a} MB while picking, ${b} MB on the card`);
    await ctx.close();
    return `${a} MB on both`;
  }),
  check("Show closes the card and puts the sheet down (alex 2026-12-30, Niseko)", async () => {
    const { ctx, page } = await open("mtb");
    await page.evaluate((b) => { localStorage.setItem("tf-offline-areas", JSON.stringify([{ id: "t1", name: "T", box: b, sources: [], bytes: 1, at: Date.now(), sport: "mtb", d3: false, ring: 1, more: 1, base: "osm" }]));
      document.getElementById("offlineBtn").click(); }, HOME);
    await page.waitForSelector("[data-show=t1]", { state: "attached" });
    await page.evaluate(() => document.querySelector("[data-show=t1]").click()); await wait(800);
    const r = await page.evaluate(() => [document.querySelector(".offline-card").hidden, document.querySelector(".panel").classList.contains("sheet-peek")]);
    if (!r[0] || !r[1]) throw new Error(`card closed ${r[0]}, sheet down ${r[1]}`);
    await ctx.close();
  }),
  check("Japan, no signal: the town warnings on a stop's card are one line (alex 2026-12-30, Niseko)", async () => {
    const { ctx, page } = await open("ski");
    await page.waitForFunction(() => window.tfJpAlerts && window.tfJpAlerts.town, null, { timeout: 20000 });
    await page.route(/jma\.go\.jp/, (r) => r.abort());
    const t = await page.evaluate(async () => { const el = document.createElement("div"); document.body.append(el); window.tfJpAlerts.town(42.87, 140.67, el); for (let i = 0; i < 60 && (!el.textContent || /loading/.test(el.textContent)); i++) await new Promise((ok) => setTimeout(ok, 100)); return el.textContent; });
    if ((t.match(/read/g) || []).length !== 1 || /Which town/.test(t)) throw new Error(`the card says "${t}"`);
    await ctx.close();
  }),
  check("A saved data file answers with no signal, whatever its ?v= (sw.js)", async () => {
    const { ctx, page } = await open("mtb", true);
    await page.evaluate(() => navigator.serviceWorker.ready); await wait(500);
    await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForFunction(() => navigator.serviceWorker.controller && window.tfFiles, null, { timeout: 20000 });
    await page.evaluate(() => window.tfFiles.offline.put(new URL("data/test-only.json", location.href).href, new Response('{"t":1}', { headers: { "content-type": "application/json" } })));
    dead.add("data/test-only.json"); await ctx.setOffline(true);
    const got = await page.evaluate(() => Promise.all(["", "?v=h123456789"].map((v) => fetch("data/test-only.json" + v).then((r) => r.text(), () => "nothing"))));
    if (got.join() !== '{"t":1},{"t":1}') throw new Error(`plain: ${got[0]}, with ?v=: ${got[1]}`);
    // Asking whether a file is saved reads none of it: a big save looked through again went through the phone's memory
    // (offline.js sizeOfRes). An answer to the browser (full) is read, for Safari's engine (offline-store.js response).
    const reads = await page.evaluate(async () => {
      const F = window.tfFiles.offline, u = new URL("data/test-only.json", location.href).href, real = Blob.prototype.arrayBuffer; let n = 0;
      Blob.prototype.arrayBuffer = function () { n++; return real.call(this); };
      const size = (await F.match(u)).headers.get("content-length"), asked = n;
      const text = await (await F.match(u, true)).text();
      Blob.prototype.arrayBuffer = real;
      return [size, asked, n, text].join();
    });
    if (reads !== '7,0,1,{"t":1}') throw new Error("size, reads when asked, reads when answered, text: " + reads);
    await ctx.close();
  }),
  // Code review 2026-12-30: a new map library has a new address, and an area saved before it had no map with no signal
  // until 25 s of the new version had run with signal.
  check("An area saved with the map library before this one still has its map with no signal (sw.js)", async () => {
    const { ctx, page } = await open("mtb", true);
    await page.evaluate(() => navigator.serviceWorker.ready); await wait(500);
    await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForFunction(() => navigator.serviceWorker.controller && window.tfFiles, null, { timeout: 20000 });
    const now = (await readFile(join(root, "offline.js"), "utf8")).match(/vendor\/maplibre-gl-[\d.]+\.js/)[0], before = (await readFile(join(root, "sw.js"), "utf8")).match(/LIB_BEFORE = .*"([\d.]+)"\)/)?.[1];
    const ask = () => page.evaluate((u) => new Promise((ok) => { delete window.maplibregl; window.oldLib = 0; const s = document.createElement("script"); s.src = u; s.onerror = () => ok("nothing"); s.onload = () => ok(window.oldLib ? "the saved one" : window.maplibregl ? window.maplibregl.getVersion() : "?"); document.head.append(s); }), now);
    await page.evaluate(async ([u, old]) => {
      for (const k of await caches.keys()) await (await caches.open(k)).delete(u);
      await window.tfFiles.offline.put(new URL(old, location.href).href, new Response("window.oldLib = 1;", { headers: { "content-type": "text/javascript" } }));
    }, [now, now.replace(/[\d.]+(?=\.js)/, before || "5.24.0")]);
    dead.add(now);
    const off = await ask(), kept = await page.evaluate((u) => fetch(u).then((r) => r.text(), () => "nothing"), now);
    dead.delete(now); cut.add(now); const half = await ask(); cut.delete(now); const on = await ask();
    if (half !== "the saved one") throw new Error("with the signal dropping halfway it got: " + half);
    if (kept !== "nothing") throw new Error("Offline maps would save the old library under the new name");
    if (off !== "the saved one") throw new Error("with no signal it got: " + off);
    if (!now.includes(on)) throw new Error("with signal it got: " + on);
    await ctx.close();
  }),
]);
await check("A trail file the server doesn't give: the area says it isn't finished", async () => {
  broken.add("data/trails-wh.json");
  const { ctx, page } = await open("mtb");
  await save(page, HOME, "T");
  // The save tries again 3, 10 and 30 s later: only that it hasn't called itself saved.
  for (let i = 0; i < 60 && !/to go|Not saved/.test(await page.evaluate(() => document.querySelector("[data-state]").innerText)); i++) {
    if ((await status(page, "T") || {}).state === "saved") throw new Error("it says Works with no signal without its trails");
    await wait(300);
  }
  await ctx.close();
});
await check("A list of trail squares that didn't come: the area says it isn't finished", async () => {
  broken.clear(); broken.add("ca/r/index.json");
  const { ctx, page } = await open("mtb");
  await save(page, QUEBEC, "T"); const s = await done(page, "T");
  if (s.state !== "missing") throw new Error("saved as finished without its roads");
  broken.clear();
  await page.evaluate(() => document.querySelector("[data-finish]").click()); await wait(500);
  if ((await done(page, "T")).state !== "saved") throw new Error("Try again didn't finish it");
  await need(page, ["ca/r/47_-72.0.json"]);
  await ctx.close();
});
await browser.close(); server.close();
console.log(bad ? `\n${bad} offline file checks failed` : "\nAll offline file checks passed");
process.exit(bad ? 1 : 0);
