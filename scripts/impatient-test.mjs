// Impatient person test (alex 2026-12-28: "how we can make test more accurate?"). The other tests tap once and wait. On
// 2026-12-27 alex tapped Stop twice, 0.3 s apart, and a ski day was dropped; the same day, going to My tours and back
// restarted the map. Here, at iPhone size and in every sport, the way a hurried person with gloves uses the app:
//  - double taps: every button on every tab and in Layers is tapped twice on the same spot, 0.25 s apart;
//  - no waiting: the app is opened and its buttons are tapped right away, before the map is ready;
//  - back and forth: every tab in turn, a tap every 0.08 s, ending on the map, which must be where it was;
//  - while recording: the same double taps with a recording running, then Stop twice and Save ride twice.
// Fails on: a script error, the page loading again or leaving the map page, the same box opened twice, the map in another
// place, sport or mode after going back and forth, a recording that stops, is lost or is saved twice.
//
// Run: node scripts/impatient-test.mjs   (needs the playwright package and its WebKit, or BROWSER=chromium)
// Optional: BROWSER (webkit), SPORTS (all six), PARTS (taps,early,tabs,record), JOBS (2 sports at once), OUT (impatient-shots),
// LIST=1 (names each button),
// ROOT (another checkout to test, such as one from before a fix).
import { createServer } from "node:http";
import { readFile, mkdir, appendFile } from "node:fs/promises";
import { join, extname, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchRetry } from "./ci/fetch-retry.mjs";

const LIVE = "https://trailfinderapp.ca/";
const BROWSER = process.env.BROWSER || "webkit", OUT = process.env.OUT || "impatient-shots", JOBS = Math.max(1, +process.env.JOBS || 2);
const NAMES = { mtb: "Mountain biking", ski: "Skiing", hunt: "Hunting", fish: "Fishing", moto: "Adventure moto", hike: "Hiking" };
const list = (v, d) => (v || d).split(",").map((s) => s.trim()).filter(Boolean);
const SPORTS = list(process.env.SPORTS, Object.keys(NAMES).join(",")), PARTS = list(process.env.PARTS, "taps,early,tabs,record");
const SAY = { map: "Map", new: "the sport's page", ride: "Record", saved: "Saved", more: "You", layers: "Layers" };
const TABS = ["map", "new", "ride", "saved", "more"];
const tabOf = (sport, t) => `#tabbar [data-nav=${t === "new" && sport !== "mtb" ? sport : t}]`;   // each sport has its own second tab
const REC = { mtb: "tours", ski: "tours", hike: "hike-log", moto: "moto-log", hunt: "log-hunts", fish: "tours" };   // its recordings, in Saved (REC_ROW in index.html)
const NETWORK = /Load failed|Failed to fetch|NetworkError|network error|aborted|AbortError|ERR_FAILED|access control checks|Access-Control-Allow-Origin|Status code: \d{3}|Importing a module script failed|Could not connect/i;
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---------- the site, on localhost (as the sport switch test) ----------
const root = process.env.ROOT ? resolve(process.env.ROOT) + "/" : fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".woff2": "font/woff2", ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png",
  ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".pbf": "application/x-protobuf" };
const kept = new Map();   // the data jobs' files, from the live site once
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
  const file = normalize(join(root, path));
  try {
    if (!file.startsWith(root) || /^(\.git|\.github|scripts|supabase|ios-app)\//.test(path)) throw new Error("not served");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    if (!kept.has(path)) kept.set(path, fetchRetry(LIVE + path).then(async (r) => ({ status: r.status, type: r.headers.get("content-type"), body: Buffer.from(await r.arrayBuffer()) })).catch(() => ({ status: 502, body: "" })));
    const r = await kept.get(path);
    if (r.status === 502) kept.delete(path);
    res.writeHead(r.status, { "content-type": r.type || "application/octet-stream" }).end(r.body);
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const SITE = `http://localhost:${server.address().port}/`;
const pw = await import("playwright");
const browser = await pw[BROWSER].launch();
await mkdir(OUT, { recursive: true });
const results = [];

async function phone(sport) {
  const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 1, hasTouch: true, ...(BROWSER === "chromium" ? { isMobile: true } : {}),
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    geolocation: { latitude: 50.1163, longitude: -122.9574, accuracy: 5 }, permissions: ["geolocation"], locale: "en-CA", timezoneId: "America/Vancouver", serviceWorkers: "block" });
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    return /^(127\.0\.0\.1|localhost)$/.test(u.hostname) || /^(data|blob):$/.test(u.protocol) ? route.continue() : route.abort();
  });
  await ctx.addInitScript((sport) => {
    if (top !== window) return;
    // Every load of the map page is counted: one more than the test made is a restart.
    if (/^\/(index\.html)?$/.test(location.pathname)) sessionStorage.setItem("loads", String(+(sessionStorage.getItem("loads") || 0) + 1));
    if (sessionStorage.getItem("set")) return;
    sessionStorage.setItem("set", "1");
    for (const [k, v] of Object.entries({ "tf:sport": sport, "tf:sportPicked": true, "tf:termsOk": { v: 99, at: Date.now() }, "tf:welcomed": 1, "tf:shareUse": "no", "tf:todayAuto": false })) localStorage.setItem(k, JSON.stringify(v));
  }, sport);
  const page = await ctx.newPage(), errors = [], p = { ctx, page, errors, yes: false };
  page.on("pageerror", (e) => { const m = String(e.message || e); if (!NETWORK.test(m) && !/createImageBitmap/.test(m)) errors.push(m.split("\n")[0].slice(0, 200) + ((String(e.stack || "").match(/([\w.-]+\.js)(?:\?[^:]*)?:(\d+)/) || []).slice(1).join(":").replace(/^(.+)/, " @$1"))); });
  page.on("crash", () => errors.push("the page crashed"));
  page.on("dialog", (d) => (p.yes ? d.accept() : d.dismiss()).catch(() => {}));
  page.on("popup", (p) => p.close().catch(() => {}));
  return p;
}
const open = async (p) => {
  await p.page.goto(SITE, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await p.page.waitForFunction(() => window.tfLeaflet && window.tfRide && document.querySelector("#tabbar [data-nav=map]"), null, { timeout: 40_000 });
  await wait(3000);
};
// What must hold after any tap. Boxes: the open dialogs, by id or class.
const now = (page) => page.evaluate(() => {
  const m = window.tfLeaflet, c = m && m.getCenter(), n = {};
  for (const d of document.querySelectorAll("dialog[open]")) { const k = d.id || d.className || "box"; n[k] = (n[k] || 0) + 1; }
  return { path: location.pathname, loads: +sessionStorage.getItem("loads"), sport: (document.body.className.match(/sport-(\w+)/) || [])[1], lat: c && c.lat, lng: c && c.lng, zoom: m && m.getZoom(),
    is3d: (document.getElementById("btn3d") || { getAttribute() {} }).getAttribute("aria-pressed"), twice: Object.keys(n).filter((k) => n[k] > 1), riding: !!(window.tfRide && window.tfRide.riding && window.tfRide.riding()) };
});
const tapAt = async (page, x, y, times, gap) => { for (let i = 0; i < times; i++) { if (i) await wait(gap); await page.mouse.click(x, y); } };
const goTab = (page, sport, t) => page.evaluate((sel) => {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  if (window.tfOver && window.tfOver.isOpen()) window.tfOver.leave("");
  // boxes that aren't dialogs (Offline maps): their own ✕
  for (const x of document.querySelectorAll("button")) if (/^(✕|×|Close)$/.test((x.innerText || x.getAttribute("aria-label") || "").trim()) && x.checkVisibility()) x.click();
  const b = document.querySelector(sel); if (b) b.click();
}, tabOf(sport, t));
// The buttons a finger can reach on this screen, each known by its id or words (lists are drawn again, so the elements change).
const FIND = `(where) => {
  const box = where === "layers" ? document.getElementById("layersMenu") : document.body, out = new Map();
  for (const b of box ? box.querySelectorAll("button, [role=button], label") : []) {
    if (b.closest("#tabbar, .leaflet-marker-pane, .maplibregl-marker, dialog:not([open])") || b.disabled || (b.tagName === "LABEL" && !b.querySelector("input[type=checkbox], input[type=radio]"))) continue;
    if (!b.checkVisibility({ checkVisibilityCSS: true, checkOpacity: true })) continue;
    const r = b.getBoundingClientRect(); if (r.width < 8 || r.height < 8) continue;
    const words = (b.innerText || b.getAttribute("aria-label") || b.title || "").trim().replace(/\\s+/g, " ").slice(0, 50), key = b.id || words;
    if (key && !out.has(key)) out.set(key, { b, name: words || b.id });
  }
  return out;
}`;
const buttons = (page, where) => page.evaluate(`[...(${FIND})(${JSON.stringify(where)})].map(([key, x]) => ({ key, name: x.name }))`);
const spot = (page, where, key) => page.evaluate(`(() => {
  const f = (${FIND})(${JSON.stringify(where)}).get(${JSON.stringify(key)}); if (!f) return null;
  f.b.scrollIntoView({ block: "center" });
  const r = f.b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, on = document.elementFromPoint(x, y);
  return on && f.b.contains(on) ? { x, y } : null;   // under something else: a finger can't reach it
})()`);

async function part(sport, name, fn) {
  const p = await phone(sport), bad = [];
  try { await open(p); await fn(p, bad); } catch (e) { bad.push(String(e.message || e).split("\n")[0].slice(0, 200)); }
  bad.push(...p.errors);
  const note = [...new Set(bad)].join(" · ");
  if (note) await p.page.screenshot({ path: join(OUT, `${sport}-${name.replace(/\W+/g, "-")}.png`) }).catch(() => {});
  await p.ctx.close().catch(() => {});
  results.push({ sport, name, ok: !note, note });
  console.log(`${note ? "✗" : "✓"} ${NAMES[sport]}: ${name}${note ? "\n    " + [...new Set(bad)].join("\n    ") : ""}`);
}

// Every button on every tab and in Layers, tapped twice on the same spot.
async function doubleTaps(p, bad, recording, screens = [...TABS, "layers"]) {
  const { page } = p;
  let n = 0, was = await now(page);
  for (const where of screens) {
    // The screen as it was before the last taps: boxes closed, no recording a tap started, the tab or Layers showing.
    const show = async () => {
      if (!recording && (await now(page)).riding) { await page.evaluate(() => { document.getElementById("navStop").click(); }); await wait(2300); p.yes = true; await page.evaluate(() => { document.getElementById("navDrop").click(); }); await wait(900); p.yes = false; }
      await page.keyboard.press("Escape").catch(() => {});
      await goTab(page, p.sport, where === "layers" ? "map" : where);
      if (where === "layers") await page.evaluate(() => { const m = document.getElementById("layersMenu"), b = document.getElementById("layersBtn"); if (b && m && !m.checkVisibility()) b.click(); });
      await wait(350);
    };
    await show();
    for (const b of await buttons(page, where)) {
      if (/^(English|Français)$/.test(b.name)) continue;   // a new language opens the app again, on purpose
      // Pocket lock blacks the screen on purpose until it is held; Stop has its own taps below.
      if (recording && /^(navStop|navPause|navPocket)$/.test(b.key)) continue;
      let at = await spot(page, where, b.key);
      for (let i = 0; !at && i < 3; i++) { if (!i) await show(); else await wait(300); at = await spot(page, where, b.key); }
      if (process.env.LIST && !at) console.log(`      ${where}: (out of reach) ${b.name}, under ${await page.evaluate(`(() => { const f = (${FIND})(${JSON.stringify(where)}).get(${JSON.stringify(b.key)}); if (!f) return "nothing: not on this screen"; const r = f.b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e ? (e.closest("[id]") || e).id + " " + e.className + " at " + Math.round(r.top) : "no element at " + Math.round(r.top); })()`)}`);
      if (!at) continue;
      const errs = p.errors.length;
      await tapAt(page, at.x, at.y, 2, 250); await wait(450); n++;
      if (process.env.LIST) console.log(`      ${where}: ${b.name}`);
      const s = await now(page).catch(() => null), say = (t) => bad.push(`"${b.name}" (${where}) tapped twice: ${t}`);
      if (!s || s.loads !== was.loads || s.path !== was.path) { say(s && s.path !== was.path ? `left the map for ${s.path}` : "the app started again"); await open(p); was = await now(page); if (recording) return n; await show(); continue; }
      if (s.twice.length) say(`the same box opened twice (${s.twice.join(", ")})`);
      if (recording && !s.riding) { say("the recording stopped"); return n; }
      if (p.errors.length > errs) say(p.errors.splice(errs).join(", "));
      if (s.sport !== p.sport && !recording) { await page.evaluate((x) => localStorage.setItem("tf:sport", JSON.stringify(x)), p.sport); await open(p); was = await now(page); await show(); }
    }
  }
  return n;
}

async function run(sport) {
  const own = (fn) => async (p, bad) => { p.sport = sport; await fn(p, bad); };
  let n = 0;
  if (PARTS.includes("taps")) await Promise.all([["map", "ride", "saved"], ["new", "more"], ["layers"]].map((screens) =>
    part(sport, `every button tapped twice (${screens.map((s) => SAY[s]).join(", ")})`, own(async (p, bad) => { const k = await doubleTaps(p, bad, false, screens); n += k; }))));
  if (PARTS.includes("taps")) {
    console.log(`    ${NAMES[sport]}: ${n} buttons`);
    if (n < 50) results.push({ sport, name: "enough buttons to tap", ok: false, note: `only ${n} buttons could be tapped: the test no longer finds them` });
  }
  if (PARTS.includes("tabs")) await part(sport, "back and forth between tabs", own(async ({ page }, bad) => {
    await goTab(page, sport, "map"); await wait(1200);
    const a = await now(page);
    for (let r = 0; r < 4; r++) for (const t of ["new", "ride", "saved", "more", "map"]) {
      const b = await page.locator(tabOf(sport, t)).boundingBox();
      if (!b) { bad.push(`the ${SAY[t]} tab isn't on the screen`); return; }
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      await wait(80);
    }
    await wait(1500);
    const z = await now(page);
    if (z.loads !== a.loads || z.path !== a.path) bad.push("the app started again");
    if (z.sport !== a.sport || z.is3d !== a.is3d) bad.push(`the sport or 3D changed (${a.sport}, 3D ${a.is3d} to ${z.sport}, 3D ${z.is3d})`);
    if (Math.abs(z.lat - a.lat) > 0.003 || Math.abs(z.lng - a.lng) > 0.003 || Math.abs(z.zoom - a.zoom) > 0.1) bad.push(`the map moved (${a.lat.toFixed(4)}, ${a.lng.toFixed(4)}, ${a.zoom} to ${z.lat.toFixed(4)}, ${z.lng.toFixed(4)}, ${z.zoom})`);
    // My recordings and back, twice, as alex did
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => document.querySelector("#tabbar [data-nav=saved]").click()); await wait(300);
      const t = page.locator(`#hub [data-hub="${REC[sport]}"]`).first();
      if (!(await t.isVisible().catch(() => false))) { bad.push("the recordings aren't in Saved"); return; }
      await t.click(); await wait(250);
      // A page goes back; a box (My hunts) closes with its own button.
      const at = () => page.evaluate((rec) => { const row = document.querySelector(`#hub [data-hub="${rec}"]`);
        return !/^\/(index\.html)?$/.test(location.pathname) || (window.tfOver && window.tfOver.isOpen()) ? "page" : document.querySelector("dialog[open]") ? "box" : !row || !row.checkVisibility() ? "page" : ""; }, REC[sport]).catch(() => "page");
      let how = await at();
      for (let w = 0; !how && w < 10; w++) { await wait(200); how = await at(); }
      if (process.env.LIST) console.log(`      recordings open as a ${how}`);
      if (!how) { bad.push("the recordings didn't open"); return; }
      if (how === "box") await page.locator("dialog[open]").last().getByRole("button", { name: "Close" }).last().click({ timeout: 5000 });
      else await page.goBack({ waitUntil: "commit", timeout: 3000 }).catch(() => {});
      await wait(900);
    }
    const y = await now(page);
    if (y.loads !== a.loads || y.path !== a.path) bad.push("going to the recordings and back started the app again");
  }));
  if (PARTS.includes("early")) await part(sport, "tapped before it is ready", own(async (p, bad) => {
    const { page } = p, loads = (await now(page)).loads;
    let hit = 0;
    await page.goto(SITE, { waitUntil: "commit" });
    await page.waitForSelector("#tabbar [data-nav=map]", { timeout: 40_000 });
    for (const sel of ["#btn3d", "#layersBtn", "#tabbar [data-nav=ride]", "#tabbar [data-nav=map]", "#btn3d", tabOf(sport, "new"), "#tabbar [data-nav=map]"]) {
      const b = await page.locator(sel).first().boundingBox({ timeout: 2000 }).catch(() => null);
      if (b) { await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); hit++; }
      await wait(120);
    }
    if (hit < 5) bad.push(`only ${hit} of 7 early taps found their button`);
    await wait(6000);
    const s = await now(page);
    if (s.loads !== loads + 1 || !/^\/(index\.html)?$/.test(s.path)) bad.push("the app started again");
    if (s.sport !== sport) bad.push(`opened in ${s.sport}`);
    // Still answers a tap: the Saved tab opens.
    await page.locator("#tabbar [data-nav=saved]").click({ timeout: 5000 }).catch(() => bad.push("the tabs can't be tapped afterwards"));
    await wait(500);
    if (!(await page.evaluate(() => !!document.querySelector("#tabbar [data-nav=saved][aria-current=true]")))) bad.push("Saved didn't open afterwards");
  }));
  // While it records only the map, its tools, Layers and the recording strip are on the screen (.app.riding in navigate.js).
  if (PARTS.includes("record")) await Promise.all([null, ["map"], ["layers"]].map((screens) =>
    part(sport, screens ? `double taps while recording (${screens.map((s) => SAY[s]).join(", ")})` : "Stop and Save ride tapped twice", own(async (p, bad) => {
      const { page, ctx } = p;
      let lat = 50.1163, walking = true;
      const walk = (async () => { while (walking) { lat += 0.00012; await ctx.setGeolocation({ latitude: lat, longitude: -122.9574, accuracy: 5 }).catch(() => {}); await wait(1000); } })();
      try {
        await page.evaluate(() => { window.tfRide.start(); });
        await page.waitForSelector(".app.riding", { timeout: 30_000 }); await wait(4000);
        if (screens) { const k = await doubleTaps(p, bad, true, screens); console.log(`    ${NAMES[sport]}, recording: ${k} buttons (${screens})`); if (k < 3) bad.push(`only ${k} buttons could be tapped while recording`); return; }
        await page.evaluate(() => { const t = document.getElementById("navTip"); if (t) t.hidden = true; });
        p.yes = true;   // a hurried person says OK to whatever is asked: how the ski day went
        const twice = async (sel) => { const b = await page.locator(sel).boundingBox({ timeout: 5000 }); await tapAt(page, b.x + b.width / 2, b.y + b.height / 2, 2, 250); };
        await twice("#navStop"); await wait(1500);
        if (!(await page.locator("#navSave").isVisible())) { bad.push("Stop tapped twice didn't leave Save ride on the screen"); return; }
        await twice("#navSave"); await wait(3000);
        const saved = await page.evaluate(() => new Promise((ok, no) => {
          const r = indexedDB.open("trail-finder-rides"); r.onerror = () => no(r.error);
          r.onsuccess = () => { const g = r.result.transaction("rides").objectStore("rides").getAll(); g.onsuccess = () => { r.result.close(); ok(g.result.map((x) => x.points.length)); }; };
        }));
        if (saved.length !== 1 || saved[0] < 4) bad.push(`Save ride tapped twice left ${saved.length} recordings${saved.length ? ` (${saved.join(", ")} points)` : ""}, not one`);
      } finally { walking = false; await walk; }
    }))));
}
const queue = [...SPORTS];
await Promise.all(Array.from({ length: Math.min(JOBS, queue.length) }, async () => { while (queue.length) await run(queue.shift()); }));
await browser.close(); server.close();
const failed = results.filter((r) => !r.ok);
const text = `## Impatient person: ${failed.length ? `${failed.length} of ${results.length} failed` : `all ${results.length} passed`}\n\n` + results.map((r) => `- ${r.ok ? "✓" : "✗"} ${NAMES[r.sport]}: ${r.name}${r.note ? `: ${r.note}` : ""}`).join("\n") + "\n";
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, text);
console.log(failed.length ? `\n${failed.length} of ${results.length} failed` : `\nAll ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
