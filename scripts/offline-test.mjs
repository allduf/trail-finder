// Offline maps test (Friday test 2026-11-27, "save an area, go to airplane mode, check everything"): the website at
// iPhone size with its offline helper (sw.js) on, an area saved in Offline maps, then no signal. Each check failed on
// the code before that day's fixes:
//  - Opened again with no signal: the app opens on the saved map, with the area's green dashed square.
//  - 3D with no signal: the ground draws the saved map (lakes, roads, forest). It was blank: the 3D map asks
//    OpenFreeMap for "planet" while the saved style uses "backup_planet", and only the saved one was found.
//  - An area saved in an earlier week: OpenFreeMap moves its map to a new address every week, and with no signal the
//    saved tiles are found under the address they were saved with (sw.js ofmElsewhere).
//  - Outside every saved area: one line on the map says the spot isn't saved. Back inside, it says "the saved map"
//    (PR 1589, one line whatever the map; this check still wanted no line there, Friday test 2027-01-01).
//  - Signal back: the style that was on comes back (it stayed on the offline style until the app was opened again).
// Every sport (Friday test 2026-12-18, "check every map style and sport"), with no signal and only that MTB area saved:
//  - Each sport's flat map draws (it went blank after leaving Skiing for Hiking, Fishing or Hunting: their Satellite
//    had nothing saved), and so does its 3D map.
//  - Satellite or Winter picked in Layers shows the saved map with a note, never a blank one.
//  - Signal back in Hunting: its Satellite comes back.
//  - The same square saved again in Hunting (on Satellite, with our own summer photos): one name line, not two names
//    written over each other; Satellite then draws from the saved photos; nothing from Esri is ever saved.
//  - Hunting's saved Satellite comes back after a visit to Skiing (Winter not saved there).
//  - A style picked with no signal after one that couldn't show stays when the signal comes back.
//  - The Offline maps square says the recommended size is about 300 MB, full detail.
//
// Run: node scripts/offline-test.mjs   (needs the playwright package; Chromium, as WebKit's test browser can't open a
// page from its offline helper with the network cut). Optional: OUT (offline-shots), BROWSER (chromium),
// DEVICE=android (a Pixel's size and browser name instead of an iPhone's).
// Needs the internet: the map tiles and heights are saved from OpenFreeMap and Mapterhorn as in the app.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const LIVE = "https://trailfinderapp.ca/";
const OUT = process.env.OUT || "offline-shots";
const BROWSER = process.env.BROWSER || "chromium";
const BOX = [50.105, -122.975, 50.12, -122.95];   // Whistler's Alta Lake and Lost Lake: small, quick to save
const OUTSIDE = [49.70, -123.15];                   // Squamish: not saved
const root = fileURLToPath(new URL("../", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
// The site from this checkout; the data files (on the site-data branch) from the live site.
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/+/, "") || "index.html";
  const file = normalize(join(root, path));
  try {
    if (!file.startsWith(root) || /^(\.git|\.github|scripts|supabase|ios-app|android-app)\//.test(path)) throw new Error("not served");
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream", "content-length": body.length }).end(body);
  } catch {
    try {
      const r = await fetch(LIVE + path), b = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, { "content-type": r.headers.get("content-type") || "application/octet-stream", "content-length": b.length }).end(req.method === "HEAD" ? undefined : b);
    } catch { res.writeHead(502).end(); }
  }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const SITE = `http://localhost:${server.address().port}/`;

const pw = await import("playwright");
const browser = await pw[BROWSER].launch();
await mkdir(OUT, { recursive: true });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const results = [];
const ANDROID = process.env.DEVICE === "android";
const ctx = await browser.newContext({ viewport: ANDROID ? { width: 412, height: 915 } : { width: 430, height: 932 }, deviceScaleFactor: 1, hasTouch: true, isMobile: BROWSER === "chromium",
  userAgent: ANDROID ? "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
    : "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  geolocation: { latitude: 50.1163, longitude: -122.9574 }, permissions: ["geolocation"], locale: "en-CA", timezoneId: "America/Vancouver", serviceWorkers: "allow" });
// Signed in on this device (saving needs an account; account.js trusts this flag), and no Today card popping up.
await ctx.addInitScript(() => { try { localStorage.setItem("tf:todayAuto", "false"); localStorage.setItem("trailfinder-signed-in", "1"); } catch {} });
const page = await ctx.newPage();
const errors = [];
const NOISE = /Failed to load resource|ERR_INTERNET_DISCONNECTED|Failed to fetch|NetworkError|AJAXError|^pt$|status of [45]\d\d|no terrain/;
page.on("pageerror", (e) => errors.push(String(e.message).split("\n")[0].slice(0, 200)));
page.on("console", (m) => { if (m.type() === "error" && !NOISE.test(m.text())) errors.push("console: " + m.text().split("\n")[0].slice(0, 200)); });
// Saved map tiles inside the box that couldn't be found with no signal.
let offline = false;
const missing = new Set();
const inBox = (z, x, y) => { const n = 2 ** z, lon = (x + 0.5) / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / n))) * 180 / Math.PI;
  return z >= 12 && lat > BOX[0] && lat < BOX[2] && lon > BOX[1] && lon < BOX[3]; };
page.on("requestfailed", (r) => {
  const m = offline && r.url().match(/tiles\.openfreemap\.org\/.*\/(\d+)\/(\d+)\/(\d+)\.pbf$/);
  if (m && inBox(+m[1], +m[2], +m[3])) missing.add(r.url());
});
let n = 0;
async function check(name, fn, settle = 1000) {
  const e0 = errors.length;
  let note = "";
  try { note = (await fn()) || ""; } catch (e) { note = "✗ " + String(e.message || e).split("\n")[0].slice(0, 200); }
  await wait(settle);
  await page.screenshot({ path: join(OUT, `${String(++n).padStart(2, "0")}-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60)}.png`) }).catch(() => {});
  const problems = [/^✗/.test(note) ? note.slice(2) : "", ...errors.slice(e0)].filter(Boolean);
  results.push({ name, ok: !problems.length });
  console.log(`${problems.length ? "✗" : "✓"} ${name}${problems.length ? "\n    " + problems.join("\n    ") : note ? ": " + note : ""}`);
}
const ev = (fn, arg) => page.evaluate(fn, arg);
const base = () => ev(() => document.getElementById("basemap").value);
const noteText = () => ev(() => { const el = document.querySelector(".off-here-note"); return el && !el.hidden ? el.textContent : ""; });
async function open() {
  await page.waitForSelector("#sportMapBtn", { timeout: 60_000 });
  if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await page.waitForSelector("dialog.welc[open]", { timeout: 4000 }).catch(() => {});
  await page.keyboard.press("Escape").catch(() => {});
}
const fit = () => ev((b) => { window.tfLeaflet.fitBounds([[b[0], b[1]], [b[2], b[3]]], { animate: false }); }, BOX);
// Tiles the 3D map's own OpenFreeMap source (its ground with no signal) has drawn.
const ground3d = () => ev(() => {
  const g = window.trailMap3d, m = g && g.style && (g.style.tileManagers || g.style.sourceCaches || {}).names, t = m && m._inViewTiles;
  return t ? t.getAllIds().filter((id) => t.getTileById(id).state === "loaded").length : -1;
});
// The browser's own download cache can answer map tiles with no signal for a while; a phone's may already have let
// them go, so only what Offline maps saved counts here.
const dropHttpCache = async () => { if (BROWSER !== "chromium") return; const cdp = await ctx.newCDPSession(page); await cdp.send("Network.clearBrowserCache"); await cdp.detach(); };
async function in3d(on) {
  const is = await ev(() => !!document.querySelector(".is3d"));
  if (is !== on) { await page.locator("#btn3d").first().click(); await wait(on ? 10_000 : 3000); }
}

await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded" });
await open();
await fit(); await wait(3000);
await check("Save the area (3D map too)", async () => {
  await ev((b) => { localStorage.setItem("tf-offline-3d", "1"); window.tfOffline.saveBox(b, "Offline test"); }, BOX);
  for (const t0 = Date.now(); Date.now() - t0 < 600_000; await wait(2000)) {
    const st = await ev(() => window.tfOffline.status("Offline test"));
    if (st && st.state === "saved") return "saved";
    if (st && st.state === "missing") throw new Error(`${st.missing} files missing`);
  }
  throw new Error("still saving after 10 min");
});
await page.locator(".offline-card [data-x]").click().catch(() => {});
await page.reload({ waitUntil: "domcontentloaded" }); await open(); await wait(5000);   // the offline helper now runs the page

offline = true;
await dropHttpCache();
await ctx.setOffline(true);
await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
await check("Opened again with no signal: the saved map and its square", async () => {
  await open(); await wait(6000); await fit(); await wait(3000);
  const b = await base(), sq = await ev(() => document.querySelectorAll(".off-area-name").length);
  if (b !== "vector") throw new Error(`the map style is ${b}, not the saved map`);
  if (!sq) throw new Error("no saved-area square");
  if (missing.size) throw new Error(`${missing.size} saved map tiles not found, e.g. ${[...missing][0]}`);
});
await check("3D with no signal: the saved map on the ground", async () => {
  await in3d(true);
  await ev((b) => { window.trailMap3d.jumpTo({ center: [(b[1] + b[3]) / 2, (b[0] + b[2]) / 2], zoom: 13.5, pitch: 50 }); }, BOX); await wait(6000);
  const k = await ground3d();
  const tj = await ev(() => fetch("https://tiles.openfreemap.org/planet", { cache: "no-store" }).then((r) => r.ok, () => false));
  if (!tj) throw new Error("the 3D map's list of map addresses (planet) isn't found with no signal");
  if (k <= 0) throw new Error("the 3D ground has no saved map tiles (blank ground)");
  return `${k} map tiles on the ground`;
});
await in3d(false);
await check("Outside every saved area: the map says so", async () => {
  await ev((c) => { window.tfLeaflet.setView(c, 13, { animate: false }); }, OUTSIDE); await wait(1500);
  if (!/isn't in your saved/.test(await noteText())) throw new Error(`the line says "${await noteText()}"`);
  await fit(); await wait(1500);
  if (await noteText() !== "No signal: the saved map") throw new Error(`back inside the saved area the line says "${await noteText()}"`);
});

// An area saved in an earlier week: its tiles moved under another week's address, as if saved then.
offline = false;
await ctx.setOffline(false);
await check("Area saved an earlier week (simulated)", () => ev(async () => {
  const areas = JSON.parse(localStorage.getItem("tf-offline-areas")), src = areas[0].sources.find((s) => /\.pbf$/.test(s.tmpl));
  const pre = src.tmpl.split("{z}")[0], old = pre.replace(/[^/]+\/$/, "20200101_000000_pt/");
  const db = await new Promise((ok, no) => { const r = indexedDB.open("tf-files"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let moved = 0;
  await new Promise((ok) => { const t = db.transaction("offline", "readwrite"), s = t.objectStore("offline"), c = s.openCursor(IDBKeyRange.bound(pre, pre + "￿"));
    c.onsuccess = () => { const cur = c.result; if (!cur) return; s.put(cur.value, old + cur.key.slice(pre.length)); s.delete(cur.key); moved++; cur.continue(); }; t.oncomplete = ok; });
  src.tmpl = old + "{z}/{x}/{y}.pbf";
  localStorage.setItem("tf-offline-areas", JSON.stringify(areas));
  db.close();
  if (!moved) throw new Error("no saved tiles found to move");
  return `${moved} tiles moved`;
}));
await page.reload({ waitUntil: "domcontentloaded" }); await open(); await wait(20_000);   // offline.js writes its list of addresses after 16 s
offline = true; missing.clear();
await dropHttpCache();
await ctx.setOffline(true);
await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
await check("Earlier week's area with no signal: its map shows", async () => {
  await open(); await wait(6000); await fit(); await wait(4000);
  if (missing.size) throw new Error(`${missing.size} saved map tiles not found, e.g. ${[...missing][0]}`);
  // Asked for under this week's address, as the saved style says, past the browser's own cache (no-store).
  const got = await ev(async (b) => {
    const tj = await (await fetch("https://tiles.openfreemap.org/backup_planet", { cache: "no-store" })).json(), t = tj.tiles[0], z = 14, n = 2 ** z;
    const x = Math.floor(((b[1] + b[3]) / 2 + 180) / 360 * n), r = ((b[0] + b[2]) / 2) * Math.PI / 180, y = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
    const res = await fetch(t.replace("{z}", z).replace("{x}", x).replace("{y}", y), { cache: "no-store" }).catch(() => null);
    return res && res.ok ? (await res.arrayBuffer()).byteLength : 0;
  }, BOX);
  if (!got) throw new Error("a saved tile asked for under this week's address isn't found");
});

await check("Signal back: the style that was on comes back", async () => {
  offline = false;
  await ctx.setOffline(false); await wait(1000);
  await ev(() => window.tfSetBasemap("topo", false)); await wait(1500);
  await ctx.setOffline(true); await wait(2500);
  if (await base() !== "vector") throw new Error("no signal didn't open the saved map");
  await ctx.setOffline(false); await wait(2500);
  const b = await base();
  if (b !== "topo") throw new Error(`back online the style is ${b}, not Topo`);
});

// ---------- every sport, with only the MTB area saved ----------
// How much of the map's middle is one flat colour: about 0.9 for a blank map, under 0.5 for a drawn one.
async function flat() {
  const png = (await page.screenshot({ clip: { x: 40, y: 220, width: 350, height: 420 } })).toString("base64");
  return ev(async (b64) => {
    const im = new Image(); im.src = "data:image/png;base64," + b64; await im.decode();
    const c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const g = c.getContext("2d"); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data, h = new Map();
    for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4); h.set(k, (h.get(k) || 0) + 1); }
    return Math.max(...h.values()) / (d.length / 4);
  }, png);
}
const BLANK = 0.6;
const sportTo = (s) => ev((s) => { const sel = document.getElementById("sport"); if (sel.value !== s) { sel.value = s; sel.dispatchEvent(new Event("change", { bubbles: true })); } }, s);
const mapNote = noteText;
const rawText = () => ev(() => (document.body.innerText.match(/.{0,30}\b(undefined|NaN|null)\b.{0,20}/g) || []).join(" | "));
async function drawn(what) {
  const f = await flat();
  if (f > BLANK) throw new Error(`${what}: the map is blank (${Math.round(f * 100)}% one colour)`);
  return f;
}
offline = true;
await dropHttpCache();
await ctx.setOffline(true);
await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
await open(); await wait(6000);
for (const s of ["mtb", "ski", "hike", "fish", "hunt", "moto"]) {
  await check(`${s}, no signal: the map draws`, async () => {
    await sportTo(s); await wait(5000); await in3d(false); await fit(); await wait(4000);
    await drawn(`${s} flat map (${await base()})`);
    const raw = await rawText();
    if (raw) throw new Error(`raw text on screen: ${raw}`);
    return `style ${await base()}`;
  });
  await check(`${s}, no signal: Satellite and Winter show the saved map`, async () => {
    for (const k of s === "ski" ? ["sathybrid", "winter"] : ["sathybrid"]) {
      await ev((k) => window.tfSetBasemap(k, false), k); await wait(4000);
      await drawn(`${s} ${k}`);
      if (!(await mapNote())) throw new Error(`${s} ${k}: no note says why the saved map shows`);
    }
  });
  await check(`${s}, no signal: 3D draws`, async () => {
    await in3d(true);
    await ev((b) => { window.trailMap3d.jumpTo({ center: [(b[1] + b[3]) / 2, (b[0] + b[2]) / 2], zoom: 13.5, pitch: 50 }); }, BOX); await wait(6000);
    const k = await ground3d();
    if (k <= 0) throw new Error("the 3D ground has no saved map tiles");
    await drawn(`${s} 3D`);
    await in3d(false);
    return `${k} map tiles on the ground`;
  });
}
await sportTo("hunt"); await wait(4000); await fit(); await wait(2000);
await check("Signal back in Hunting: its Satellite comes back", async () => {
  offline = false;
  await ctx.setOffline(false); await wait(4000);
  const b = await base();
  if (!/^sat/.test(b)) throw new Error(`back online Hunting shows ${b}, not Satellite`);
  if (await mapNote()) throw new Error("the no-signal note stays with the signal back");
});

// The same square saved in Hunting, on Satellite (our own summer photos are saved with it).
await fit(); await wait(2000);
await check("Hunting: the same square saved on Satellite", async () => {
  await ev((b) => window.tfOffline.saveBox(b, "Hunting test"), BOX);
  for (const t0 = Date.now(); Date.now() - t0 < 600_000; await wait(2000)) {
    const st = await ev(() => window.tfOffline.status("Hunting test"));
    if (st && st.state === "saved") break;
    if (st && st.state === "missing") throw new Error(`${st.missing} files missing`);
  }
  const a = await ev(() => JSON.parse(localStorage.getItem("tf-offline-areas")).find((x) => x.name === "Hunting test"));
  if (!a || a.sport !== "hunt") throw new Error(`saved in ${a ? a.sport : "no sport"}, not Hunting`);
  if (!a.back) throw new Error("no summer photos saved with it");
  return `${Math.round(a.bytes / 1e6)} MB, photos to zoom ${a.back}`;
}, 0);
await page.locator(".offline-card [data-x]").click().catch(() => {});
await check("Nothing from Esri is saved", () => ev(async () => {
  const db = await new Promise((ok, no) => { const r = indexedDB.open("tf-files"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  let all = await new Promise((ok) => { const r = db.transaction("offline").objectStore("offline").getAllKeys(); r.onsuccess = () => ok(r.result.map(String)); });
  db.close();
  for (const n of await caches.keys()) all = all.concat((await (await caches.open(n)).keys()).map((r) => r.url));
  const esri = all.filter((u) => /arcgis|esri/i.test(u));
  if (esri.length) throw new Error(`${esri.length} Esri files saved, e.g. ${esri[0].replace(/token=[^&]+/, "token=…")}`);
  return `${all.length} saved files, none from Esri`;
}));
offline = true;
await dropHttpCache();
await ctx.setOffline(true);
await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
await check("Hunting, no signal: one name line and Satellite from the saved photos", async () => {
  await open(); await wait(6000); await sportTo("hunt"); await wait(4000); await in3d(false); await fit(); await wait(4000);
  const names = await ev(() => [...document.querySelectorAll(".off-area-name")].map((e) => e.textContent));
  if (names.length !== 1 || !/Offline test/.test(names[0]) || !/Hunting test/.test(names[0])) throw new Error(`name lines: ${JSON.stringify(names)}`);
  const b = await base();
  if (!/^sat/.test(b)) throw new Error(`Hunting shows ${b}, not its saved Satellite`);
  await drawn("Hunting Satellite");
  return names[0];
});
await check("No signal: Hunting's saved Satellite comes back after Skiing", async () => {
  await sportTo("ski"); await wait(5000); await in3d(false); await fit(); await wait(3000);
  if (await base() !== "vector") throw new Error(`Skiing with nothing saved in Skiing shows ${await base()}`);
  await sportTo("hunt"); await wait(5000); await in3d(false); await fit(); await wait(3000);
  if (!/^sat/.test(await base())) throw new Error(`back in Hunting the style is ${await base()}, not its saved Satellite`);
  await drawn("Hunting Satellite after Skiing");
});
await check("No signal: a style picked after one that can't show stays with the signal back", async () => {
  await sportTo("mtb"); await wait(4000);
  await ev(() => window.tfSetBasemap("winter", true)); await wait(3000);   // nothing saved in Skiing: the saved map shows
  if (await base() !== "vector") throw new Error(`Winter with nothing saved for it shows ${await base()}`);
  await ev(() => window.tfSetBasemap("topo", true)); await wait(3000);
  offline = false;
  await ctx.setOffline(false); await wait(3000);
  if (await base() !== "topo") throw new Error(`back online the style is ${await base()}, not the Topo picked last`);
});
offline = false;
await ctx.setOffline(false); await wait(2000);

// The square to save, zoomed out: the recommended size (300 MB of map, heights and photos, alex 2026-11-21) at full
// detail. Its number also counts the trail files and the map style (up to about 40 MB).
await check("Offline maps: about 300 MB recommended, full detail", async () => {
  await sportTo("mtb"); await wait(3000); await in3d(false);
  await ev(() => { localStorage.setItem("tf-offline-3d", "1"); window.tfLeaflet.setView([50.1163, -122.9574], 9, { animate: false }); }); await wait(1500);
  if (await ev(() => document.querySelector(".offline-card").hidden)) await ev(() => document.getElementById("offlineBtn").click());
  await ev(() => document.querySelector(".offline-card [data-draw]").click()); await wait(2500);
  const tip = await ev(() => document.querySelector("[data-sq-tip]").textContent);
  const m = tip.match(/Recommended size, full detail \(about (\d+) MB\)/);
  if (!m || +m[1] < 250 || +m[1] > 345) throw new Error(`the square says "${tip}"`);
  await ev(() => document.querySelector("[data-sq-x]").click());
  return tip;
});

await browser.close(); server.close();
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length} of ${results.length} offline checks passed. Screenshots in ${OUT}/`);
process.exit(bad.length ? 1 : 0);
