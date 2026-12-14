// Moto loop check (alex 2026-12-01, "how can we make the test better so it reduce the amount of bug"): alex asked
// Adventure moto for a 4 h loop from Whistler and got one of 12 h (fixed 2026-11-30). Moto loops are picked with the
// route server (Valhalla), which the phone test cuts off, so this check asks it for real: a loop of 2 h and of 4 h of
// riding from a few towns, the way Ask and Day ride do (tfMoto.trip.planAsk), and fails when a loop's riding time (the
// router's estimate) is more than LONG times or less than SHORT times the time asked, when no loop comes back, or
// when an ask takes more than ASK_S seconds. The router is a free public server: a check that fails only because it
// didn't answer says so in its result line: run it again (Actions > Loop check > Run workflow).
//
// Run: node scripts/moto-loop-check.mjs   (needs the playwright package and its Chromium, or BROWSER=webkit)
// Optional: PLACES ("Whistler,Kamloops,Kelowna"), HOURS ("2,4"), OUT (moto-loop-check-out), BROWSER (chromium),
// DAY ("Pavilion:3,Pavilion:6,Squamish:3", Day ride with Most dirt; "" for none).
// Day ride (moto-day.js), ADV video filming 2026-12-14: a 3 h Most dirt Day ride from Pavilion came back 3 h 56 min,
// 29% dirt, through Elephant Hills (closed to motor vehicles); from Squamish it gave the paved Sea to Sky Highway. Each
// DAY ride fails when no loop is listed, a loop is longer than the time asked, a loop's card says "Closed on this loop",
// or the first loop has less dirt than another one listed.

import { createServer } from "node:http";
import { readFile, mkdir, appendFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchRetry } from "./ci/fetch-retry.mjs";

const LIVE = "https://trailfinderapp.ca/";   // the points of interest (ca/moto/*.json) are only on the website
const BROWSER = process.env.BROWSER || "chromium", OUT = process.env.OUT || "moto-loop-check-out";
const LONG = 1.4, SHORT = 0.6, ASK_S = 150;
const TOWNS = { Pavilion: [50.8685, -121.8335], Whistler: [50.1163, -122.9574], Kamloops: [50.6745, -120.3273], Kelowna: [49.888, -119.496], Revelstoke: [50.998, -118.196], Squamish: [49.7016, -123.1558] };
const PLACES = (process.env.PLACES || "Whistler,Kamloops,Kelowna").split(",").map((s) => s.trim()).filter((s) => TOWNS[s]);
const HOURS = (process.env.HOURS || "2,4").split(",").map(Number).filter((h) => h > 0);
const DAY = (process.env.DAY == null ? "Pavilion:3,Pavilion:6,Squamish:3" : process.env.DAY).split(",").map((s) => s.trim().split(":")).filter(([t, h]) => TOWNS[t] && +h > 0).map(([t, h]) => [t, +h]);
// Only these hosts outside: code libraries, map pictures, and the route server.
const ALLOWED = new Set(["unpkg.com", "cdn.jsdelivr.net", "tile.openstreetmap.org", "tiles.openfreemap.org", "server.arcgisonline.com", "valhalla1.openstreetmap.de"]);

const root = fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
  const file = normalize(join(root, path));
  try {
    if (!file.startsWith(root) || /^(\.git|\.github|scripts|supabase|ios-app|android-app)\//.test(path)) throw new Error("not served");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    try { const r = await fetchRetry(LIVE + path), body = Buffer.from(await r.arrayBuffer()); res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/octet-stream" }).end(body); }
    catch { if (!res.headersSent) res.writeHead(502); res.end(); }
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const SITE = `http://localhost:${server.address().port}/`;

const pw = await import("playwright");
const browser = await pw[BROWSER].launch();
await mkdir(OUT, { recursive: true });
const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 1, hasTouch: true, locale: "en-CA", timezoneId: "America/Vancouver", serviceWorkers: "block",
  geolocation: { latitude: 50.1163, longitude: -122.9574 }, permissions: ["geolocation"] });
let routerDown = 0;
await ctx.route("**/*", (route) => {
  const u = new URL(route.request().url());
  if (u.hostname === "localhost" || u.hostname === "127.0.0.1" || ALLOWED.has(u.hostname) || !/^https?:$/.test(u.protocol)) return route.continue();
  return route.abort();
});
await ctx.addInitScript(() => { try { localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("motoStyle", JSON.stringify("mix")); } catch {} });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const results = [];
// Each ask on a fresh page, as a rider opening the app: nothing left from the ask before (a late answer, a route).
async function fresh() {
  const page = await ctx.newPage();
  page.on("response", (r) => { if (/valhalla/.test(r.url()) && r.status() >= 500) routerDown++; });
  page.on("requestfailed", (r) => { if (/valhalla/.test(r.url())) routerDown++; });
  await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
  await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
  await wait(500);
  await page.keyboard.press("Escape").catch(() => {});
  await page.click("#sportMapBtn");
  await page.click("#sportMenu [data-sport=moto]");
  await page.waitForFunction(() => window.tfMoto && window.tfMoto.trip && window.tfMoto.trip.planAsk, null, { timeout: 30_000 });
  // The gas stations and campsites a loop goes through, loaded before asking (as the map does once it shows them).
  const have = await page.evaluate(async () => { const t = window.tfMoto.trip; return { gas: (await t.ptsOf("fuel")).length, camp: (await t.ptsOf("camp")).length }; });
  return { page, have };
}

for (const town of PLACES) for (const h of HOURS) {
  const what = `${h} h loop from ${town}`, [lat, lon] = TOWNS[town];
  let page, have;
  try { ({ page, have } = await fresh()); } catch (e) { results.push({ what, ok: false, note: `the app didn't open: ${String(e.message || e).split("\n")[0].slice(0, 120)}` }); continue; }
  if (!have.gas) { results.push({ what, ok: false, note: "no gas stations loaded (ca/moto/fuel.json)" }); await page.close(); continue; }
  const down0 = routerDown, t0 = Date.now();
  const ask = page.evaluate(([n, a, o, h]) => window.tfMoto.trip.planAsk({ pts: [{ ll: [a, o], name: n }], loop: true, h, style: "mix" }).then(() => true), [town, lat, lon, h]);
  // The route note (risk.js) asks once before the first route, after the loop's points are picked: agreed to like a
  // rider would, whenever it shows while the ask runs.
  let asking = true;
  (async () => { while (asking) { await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 1000 }).catch(() => {}); await wait(500); } })();
  const done = await Promise.race([ask.catch((e) => String(e.message || e).slice(0, 120)), wait(ASK_S * 1000).then(() => "timeout")]);
  asking = false;
  const s = Math.round((Date.now() - t0) / 1000);
  const r = await page.evaluate(() => window.tfMoto.trip.routeItem()).catch(() => null);
  const said = await page.evaluate(() => ((document.querySelector("#mtRoute .mt-asked") || document.querySelector("#mtRoute .mt-warn") || {}).textContent || "").replace(/\s+/g, " ").trim().slice(0, 160)).catch(() => "");
  await page.screenshot({ path: join(OUT, `${town.toLowerCase()}-${h}h.png`) }).catch(() => {});
  const down = routerDown > down0 ? " (the route server didn't answer: a hiccup, not the app)" : "";
  let ok = true, note = "";
  if (done === "timeout") { ok = false; note = `no answer after ${ASK_S} s${down}`; }
  else if (done !== true) { ok = false; note = `the ask failed: ${done}${down}`; }
  else if (!r || !r.time) { ok = false; note = `no loop came back${said ? `: "${said}"` : ""}${down}`; }
  else {
    const got = r.time / 3600;
    note = `${got.toFixed(1)} h, ${Math.round(r.km)} km, in ${s} s`;
    if (got > h * LONG || got < h * SHORT) { ok = false; note = `${got.toFixed(1)} h of riding for ${h} h asked (${Math.round(r.km)} km)`; }
  }
  results.push({ what, ok, note });
  console.log(`${ok ? "✓" : "✗"} ${what}: ${note}`);
  await page.close();
}

for (const [town, h] of DAY) {
  const what = `${h} h Most dirt Day ride from ${town}`, [lat, lon] = TOWNS[town];
  let page;
  try { ({ page } = await fresh()); } catch (e) { results.push({ what, ok: false, note: `the app didn't open: ${String(e.message || e).split("\n")[0].slice(0, 120)}` }); continue; }
  const down0 = routerDown, t0 = Date.now();
  try {
    await page.waitForFunction(() => window.tfMotoDay, null, { timeout: 30_000 });
    await page.evaluate(([n, a, o]) => window.tfMotoDay.open({ from: { ll: [a, o], name: n } }), [town, lat, lon]);
    await page.locator(`#mtDay [data-h="${h}"]`).click({ timeout: 8000 });
    await page.locator('#mtDay [data-st="dirt"]').click({ timeout: 8000 });
    await page.locator("#mtDay [data-d=find]").click({ timeout: 8000 });
  } catch (e) { results.push({ what, ok: false, note: `Day ride didn't open: ${String(e.message || e).split("\n")[0].slice(0, 120)}` }); await page.close(); continue; }
  let asking = true;
  (async () => { while (asking) { await page.locator("#tfRisk [data-rk=ok]").click({ timeout: 1000 }).catch(() => {}); await wait(500); } })();
  const done = await page.waitForFunction(() => !document.querySelector("#mtDay [data-d=find][disabled]") && document.getElementById("mdOut") && document.getElementById("mdOut").textContent.trim() && !document.querySelector("#mdOut .md-wait"), null, { timeout: ASK_S * 1000 }).then(() => true, () => false);
  asking = false;
  const s = Math.round((Date.now() - t0) / 1000);
  const got = await page.evaluate(() => ({ text: (document.getElementById("mdOut") || {}).textContent || "", loops: [...document.querySelectorAll("#mdOut .md-loop")].map((el) => {
    const b = el.querySelector(".mt-stats b"), t = b ? b.textContent : "", m = t.match(/^(\d+) h (\d+)/) || [0, 0, (t.match(/(\d+) min/) || [0, 0])[1]], dirt = [...el.querySelectorAll(".md-kv")].find((k) => /^Dirt/.test(k.textContent));
    return { title: el.querySelector("h4").textContent.trim(), h: (+(m && m[1]) || 0) + (+(m && m[2]) || 0) / 60, dirt: dirt ? parseInt(dirt.querySelector("b").textContent, 10) : null, closed: /Closed on this loop/.test(el.textContent), same: +((el.textContent.match(/both ways for about\s*(\d+)%/) || [0, 0])[1]) };
  }) })).catch(() => ({ text: "", loops: [] }));
  await page.screenshot({ path: join(OUT, `day-${town.toLowerCase()}-${h}h.png`) }).catch(() => {});
  const down = routerDown > down0 ? " (the route server didn't answer: a hiccup, not the app)" : "";
  const L = got.loops, list = L.map((x) => `${x.title.replace(/\s+/g, " ")} ${x.h.toFixed(1)} h ${x.dirt == null ? "?" : x.dirt}%`).join("; ");
  let ok = true, note = `${list} (${s} s)`;
  if (!done) { ok = false; note = `no answer after ${ASK_S} s${down}`; }
  else if (!L.length) { ok = false; note = `no loop listed: "${got.text.replace(/\s+/g, " ").trim().slice(0, 140)}"${down}`; }
  else if (L.some((x) => x.same >= 50)) { ok = false; note = `a loop half or more on the same road both ways: ${list}`; }
  else if (L.some((x) => x.closed)) { ok = false; note = `a loop through a closure: ${list}`; }
  else if (L.some((x) => x.h > h + 0.02)) { ok = false; note = `a loop over ${h} h: ${list}`; }
  else if (L[0].dirt != null && L.some((x) => x.dirt != null && x.dirt > L[0].dirt)) { ok = false; note = `the dirtiest loop isn't first: ${list}`; }
  results.push({ what, ok, note });
  console.log(`${ok ? "✓" : "✗"} ${what}: ${note}`);
  await page.close();
}
await browser.close();
server.close();

const bad = results.filter((r) => !r.ok);
const md = ["## Moto loop check (route server: valhalla1.openstreetmap.de)", "",
  bad.length ? `**${bad.length} problem${bad.length > 1 ? "s" : ""}** in ${results.length} loops.` : `**All ${results.length} loops** within ${SHORT}x to ${LONG}x of the riding time asked (Day ride: within it, no closure, the dirtiest first).`, "",
  "| Loop | Result |", "|---|---|", ...results.map((r) => `| ${r.what} | ${r.ok ? "✓ " : "✗ "}${r.note.replace(/\|/g, "\\|")} |`), "",
  `Screenshots: the **moto-loop-check** download.`].join("\n");
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md + "\n");
console.log(`\n${bad.length ? `${bad.length} problem(s)` : "All passed"} in ${results.length} loops.`);
process.exit(bad.length ? 1 : 0);
