// Skiing's opening on a slow evening (alex's recording 2026-12-29 21:52, "Really disappointed of the app performance now"):
// the map stayed dark and then had whole squares missing, the avalanche weather said "Loading" the whole time, and Old vs
// new photos said "Finding when each photo was taken…" with empty lists. Each check below is one of those waits, held back
// on purpose for as long as the check runs. Run by phone-test.mjs.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// A small blue picture.
const DOT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGNwSJiAFTEMLQkAnntMAaWP46cAAAAASUVORK5CYII=", "base64");
const COLOUR = `(c) => { const v = new OffscreenCanvas(8, 8), x = v.getContext("2d"); x.fillStyle = c; x.fillRect(0, 0, 8, 8); return createImageBitmap(v); }`;

// sw.js: which squares have Winter photos is answered from the last visit at once, whatever the network does.
export async function listsProblems(root) {
  const src = await readFile(join(root, "sw.js"), "utf8"), bad = [];
  const i = src.indexOf("const LISTS_WEEK"), body = src.slice(i, src.indexOf("async function savedIfNoNet"));
  if (i < 0) return ["sw.js: the lists of Winter photos aren't kept for the next opening"];
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), U = "https://a/trail-finder-wide/wide.json", put = [];
  let rec = { b: 1, at: Date.now() };
  const F = { tileGet: async () => rec, response: async () => new Response("kept"), tilePut: async (k, u) => { put.push(u); } };
  const make = (fetch) => new Function("F", "fetch", body + "; return listKept;")(F, fetch);
  const ask = async (fetch, req = {}) => {
    const e = { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); } }, t0 = Date.now();
    const r = await Promise.race([make(fetch)({ url: U, cache: "default", ...req }, e, async () => fetch()), wait(3000)]).catch((x) => new Response("error " + x));
    return [r ? await r.text() : "nothing in 3 s", Date.now() - t0];
  };
  const NEW = "[[1,2]]", never = () => new Promise(() => {}), fresh = async () => new Response(NEW);
  let [t, ms] = await ask(never);
  if (t !== "kept" || ms > 300) bad.push(`on a network that hangs the list kept from the last visit came as "${t}" after ${ms} ms`);
  [t] = await ask(async () => { throw new Error("no signal"); });
  if (t !== "kept") bad.push(`with no signal the kept list came as "${t}"`);
  await ask(async () => new Response("<html>")); await wait(50);
  if (put.length) bad.push("an answer that isn't a list (a server's own page) was kept for the next opening");
  await ask(fresh); await wait(50);
  if (!put.length) bad.push("the new list isn't kept for the next opening");
  [t] = await ask(fresh, { cache: "no-cache" });
  if (t !== NEW) bad.push("saving an area used the kept list, not today's");
  [t] = await ask(async () => new Response("busy", { status: 503 }), { cache: "no-cache" });
  if (t !== "kept") bad.push(`today's list can't come and the kept one isn't used ("${t}")`);
  if (!/sharp\|wide[^\n]*no-cache/.test(await readFile(join(root, "offline.js"), "utf8"))) bad.push("offline.js: an area is saved with the kept lists of photos, not today's");
  rec = { b: 1, at: Date.now() - 8 * 864e5 };
  [t] = await ask(fresh);
  if (t !== NEW) bad.push("a list over a week old was used though the network answered");
  [t, ms] = await ask(never);
  if (t !== "kept" || ms > 2000) bad.push(`a list over a week old on a network that hangs: "${t}" after ${ms} ms`);
  rec = undefined;
  [t] = await ask(fresh);
  if (t !== NEW) bad.push(`with nothing kept yet the list came as "${t}"`);
  // A file saved with an area, the phone's storage slow: the saved copy still comes before a server's error.
  const j = src.indexOf("async function savedFirst"), sf = src.slice(j, src.indexOf("\n}\n", j) + 2);
  const first = new Function("offMatch", "orOlder", "fetch", sf + "; return savedFirst;");
  const late = (v) => async () => { await wait(400); return v; }, say = async (r) => (await r).text();
  t = await say(first(late(new Response("saved")), (u, p) => p, async () => new Response("busy", { status: 503 }))({ url: U }));
  if (t !== "saved") bad.push(`a saved photo gave way to a server's error ("${t}")`);
  t = await say(first(late(undefined), (u, p) => p, async () => new Response("new"))({ url: U }));
  if (t !== "new") bad.push(`a photo not saved came as "${t}"`);
  return bad;
}

export async function skiOpenCheck({ phone, step, SITE, wait, SPORTS, root, appStandIn, iosKeys, wxThreeModels }) {
  if (!SPORTS.includes("ski")) return;
  const terms = () => { try { localStorage.setItem("tf:sport", JSON.stringify("ski")); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: 1 })); } catch {} };
  const json = (r, body) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body }).catch(() => {});

  // 1. The avalanche weather and the photo compare, on the website's page.
  const p = await phone(), { page } = p;
  try {
    await p.ctx.addInitScript(terms);
    await page.route(/api\.open-meteo\.com\/v1\/forecast/, (r) => json(r, wxThreeModels(r.request().url())));
    const snow = [];   // Environment Canada's snow level: asked, never answered while the check runs
    await page.route(/geo\.weather\.gc\.ca/, (r) => { snow.push(r); });
    await step(p, "ski", "Opening: the Winter photo lists come from the last visit", async () => {
      const bad = await listsProblems(root);
      if (bad.length) throw new Error(bad.join(" · "));
    }, 0);
    // The order, not the time (PR 1562, 2026-12-30: a slow test computer showed it after 3.7 s and failed a 3.5 s limit): the
    // snow level is never answered and winter.js's own "enough waiting" for it is held too, so weather that waits for the
    // snow level never shows here, however fast or slow the computer is.
    await p.ctx.addInitScript(() => {
      const real = window.setTimeout; window.tfHeldWaits = 0;
      window.setTimeout = function (fn, ms, ...a) {
        if (ms >= 1000 && typeof fn === "function" && /^\(\)\s*=>\s*ok\(null\)$/.test(String(fn)) && /winter\.js/.test(new Error().stack)) { window.tfHeldWaits++; return 0; }
        return real.call(window, fn, ms, ...a);
      };
    });
    await step(p, "ski", "Opening: avalanche weather shows before Environment Canada's snow level", async () => {
      await page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "domcontentloaded", timeout: 60_000 });
      const shown = await page.waitForFunction(() => /Avalanche weather at/.test((document.getElementById("avWx") || {}).textContent || ""), null, { timeout: 45_000, polling: 50 }).then(() => true, () => false);
      const held = await page.evaluate(() => window.tfHeldWaits);
      if (!snow.length || !held) throw new Error(`nothing was held back in this check (snow level asked ${snow.length} times, waits for it ${held}): match it to winter.js again`);
      if (!shown) throw new Error("the avalanche weather never showed while Environment Canada's snow level was held back: it waits for it");
    }, 0);
  } finally { await p.ctx.close(); }

  // The second opening, the photo lists hanging: the far-view photos under the last map are asked for before the page's own
  // scripts, so the map is whole without the lists (about 1.5 s sooner on a slow phone).
  const l = await phone();
  try {
    const { page } = l, asked = [];
    let hang = false;
    await l.ctx.addInitScript(terms);
    await page.route(/trail-finder-(winter2?|wide)\/|\/data\/sharp-(r2|canada)\.json/, (r) => {
      const u = r.request().url();
      if (/\.json/.test(u)) return hang ? undefined : json(r, /wide\.json/.test(u) ? "[[20,43]]" : "[]");
      if (!/trail-finder-wide\/10\//.test(u)) return r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "" });
      asked.push([hang, u]);
      return r.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: DOT });
    });
    await step(l, "ski", "Opening: the photos of the last map come before the lists", async () => {
      const go = () => page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "domcontentloaded", timeout: 60_000 });
      const soon = (ms) => page.evaluate((ms) => Promise.race([new Promise((ok) => { const t = setInterval(() => { if (!window.tfWinterSoon) return; clearInterval(t); ok(window.tfWinterSoon(12, 649, 1385)); }, 50); }), new Promise((ok) => setTimeout(ok, ms))]).then((b) => !!b), ms);
      await go();
      if (!(await soon(10000))) throw new Error("no far-view photo at the first opening: nothing to remember");
      // Another place, then back to one already in: the last one used is the one to remember.
      await page.evaluate(async () => { await window.tfWinterSoon(12, 657, 1385); await window.tfWinterSoon(12, 649, 1385); });
      await wait(900);
      const first = await page.evaluate(() => (JSON.parse(localStorage.getItem("tf:wideLast") || "[]")[0] || [])[0]);
      if (first !== "10/162/346") throw new Error(`the next opening would start with ${first}, not the last photo used (10/162/346)`);
      hang = true;
      await go();
      if (!(await soon(6000))) throw new Error("at the second opening the photo under the map waited for the lists");
      if (!asked.some(([h]) => h)) throw new Error("the second opening asked for no far-view photo");
      if (!(await page.evaluate(() => { const own = performance.getEntriesByType("resource"), w = own.find((e) => /trail-finder-wide\/10\//.test(e.name)), m = own.find((e) => /map3d\.js/.test(e.name)); return w && m && w.startTime <= m.responseEnd; }))) throw new Error("the photo under the map was asked for only once the 3D map's script was in");
    }, 0);
  } finally { await l.ctx.close(); }

  // 2. Old vs new photos (MTB's page: the website opens Skiing in 3D, which this has no place in).
  const o = await phone();
  try {
    const { page } = o, metas = [];
    await o.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: 1 })); } catch {} });
    await step(o, "ski", "Old vs new photos: says so once the photos are found", async () => {
      await page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForFunction(() => window.tfPhotoSlider, null, { timeout: 30_000 });
      await page.route(/waybackconfig\.json/, (r) => json(r, JSON.stringify(Object.fromEntries([[1, "2020-01-08"], [2, "2023-02-08"], [3, "2026-03-08"]].map(([k, d]) => [k, { itemTitle: `World Imagery (Wayback ${d})`, itemURL: `https://wayback.maptiles.arcgis.com/t/${k}/{level}/{row}/{col}`, metadataLayerUrl: `https://metadata.maptiles.arcgis.com/m${k}` }])))));
      let slow = true;
      await page.route(/wayback\.maptiles\.arcgis\.com\/arcgis\/rest\/services\/World_Imagery\/MapServer\/tilemap/, async (r) => { if (slow) { slow = false; await wait(1500); } await json(r, JSON.stringify({ data: [1] })); });
      await page.route(/metadata\.maptiles\.arcgis\.com/, (r) => { metas.push(r); });   // each photo's own date: never comes
      await page.evaluate(() => window.tfPhotoSlider.setOn(true));
      await wait(500);
      const early = await page.evaluate(() => { const s = document.getElementById("psOld"); return { n: s.options.length, off: s.disabled }; });
      if (!early.n || !early.off) throw new Error(`before any photo is found, the list opens ${early.n ? "with nothing real in it" : "empty"}`);
      await page.waitForFunction(() => document.getElementById("psOld").options.length === 3, null, { timeout: 8000 }).catch(async () => { throw new Error(`the 3 photos never got in the lists: ${await page.evaluate(() => document.getElementById("psOld").innerHTML + " " + document.getElementById("psNote").textContent)}`); });
      await wait(200);
      const now = await page.evaluate(() => ({ note: document.getElementById("psNote").textContent, off: document.getElementById("psOld").disabled }));
      if (/Finding/.test(now.note) || now.off) throw new Error(`with all 3 photos found it still says "${now.note}"${now.off ? ", and the lists can't be opened" : ""}`);
      if (!metas.length) throw new Error("no photo's own date was asked for: nothing was held back in this check");
      await page.evaluate(() => window.tfPhotoSlider.setOn(false));
    }, 0);
  } finally { await o.ctx.close(); }

  // 3. The iPhone app, its own map late: the page's map is whole meanwhile, and "full map" is timed on what people see.
  const a = await phone();
  try {
    await a.ctx.addInitScript(appStandIn, { platform: "ios", keys: [...(await iosKeys())], admin: true, photos: "sharp" });
    await a.ctx.addInitScript(terms);
    await a.ctx.addInitScript(`(() => {
      const col = ${COLOUR}, w = (window.__w = { own: 0, ownAt: 0, rows: [] });
      // The app says what it can draw a moment after the page starts, as on a phone.
      const P = window.Capacitor.Plugins.TrailMap, F = P.features; P.features = () => new Promise((ok) => setTimeout(() => ok(F()), 700));
      window.__tm.answer = new Promise((r) => { window.__tm.release = () => r({ under: true, drawn: true }); });
      const fix = (k, f) => Object.defineProperty(window, k, { configurable: true, get: () => f, set() {} });
      fix("tfWinterSoon", () => col("#0000ff"));
      fix("tfWinterTile", () => { w.own++; if (!w.ownAt) w.ownAt = performance.now(); return new Promise((ok) => { const t = setInterval(() => { if (w.go) { clearInterval(t); ok(col("#00ff00")); } }, 50); }); });
      let use; Object.defineProperty(window, "tfUse", { configurable: true, get: () => use && ((k, n, v) => { if (/^(full map|Full map|Page loaded)/.test(n)) w.rows.push([k, n, v]); return use(k, n, v); }), set(f) { use = f; } });
    })()`);
    // The summer photo under Winter comes at once: it must not make the map read as full while the winter one is blurry.
    await a.page.route(/arcgisonline\.com.*\/tile\//, (r) => r.fulfill({ contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: DOT }));
    await step(a, "ski", "iPhone app: no missing squares while the phone's map opens", async () => {
      await a.page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "domcontentloaded", timeout: 60_000 });
      const s = await a.page.evaluate(() => new Promise((ok) => {
        const end = Date.now() + 20000;
        const look = () => {
          const cv = [...document.querySelectorAll(".leaflet-tile-pane canvas.leaflet-tile")].filter((c) => { const r = c.getBoundingClientRect(); return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight; });
          const on = cv.filter((c) => c.classList.contains("leaflet-tile-loaded") && [...c.getContext("2d").getImageData(128, 128, 1, 1).data].join() === "0,0,255,255").length;
          if (cv.length && on === cv.length) ok({ n: cv.length, on, own: window.__w.own, asked: window.__tm.opens.length, at: Math.round(performance.now()) }); else if (Date.now() > end) ok({ n: cv.length, on, own: window.__w.own }); else setTimeout(look, 50);
        };
        look();
      }));
      if (!s.n || s.on < s.n) throw new Error(`${s.n - s.on} of ${s.n} squares had no photo while the phone's map was opening`);
      if (s.own) throw new Error(`the page fetched ${s.own} close photos while the phone's own map was fetching the same ones`);
      // (it goes two frames after the squares are drawn: given 2 s to go, then judged by when it went, not by this look)
      await a.page.waitForFunction(() => window.__splash != null, null, { timeout: 2000, polling: 50 }).catch(() => {});
      const lid = await a.page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; return { gone: window.__splash == null ? null : Math.round(window.__splash), ready: Math.round(n.domContentLoadedEventEnd) }; });
      if (lid.gone == null || (lid.ready && lid.gone > Math.max(lid.ready, s.at) + 600)) throw new Error(`the launch screen stayed over a map that was drawn (page ready at ${lid.ready} ms, map drawn at ${s.at} ms, launch screen gone at ${lid.gone} ms)`);
      await wait(6000);
      if (!(await a.page.evaluate(() => window.__w.own))) throw new Error("the phone's map didn't come, and the page never fetched its own close photos");
    }, 0);
    await step(a, "ski", "iPhone app: the time to a full map is sent, on the map people see", async () => {
      // alex's recording 2026-12-30, 4:59 PM: "full map" was sent at 0.9 s, with only the blurry pictures on the map.
      const blurry = await a.page.evaluate(() => { const n = window.__w.rows.length; window.__w.go = 1; return n; });
      if (blurry) throw new Error("a map with only its blurry winter pictures, over whole summer ones, was timed as full");
      await a.page.waitForFunction(() => window.__w.rows.length > 1, null, { timeout: 5000 }).catch(() => {});
      const r = await a.page.evaluate(() => window.__w.rows), full = r.filter((x) => x[1] === "full map");
      if (full.length !== 1 || !(full[0][2] > 0)) throw new Error(`"full map" was sent ${full.length} times (${JSON.stringify(r)})`);
      if (!r.some((x) => /^Full map: the page's map · ski$/.test(x[1]))) throw new Error(`it doesn't say which map it was: ${JSON.stringify(r)}`);
      // The page loads again by itself: said, with how long after. The phone's map answers at once this time.
      await a.ctx.addInitScript(() => { window.__tm.answer = null; });
      await a.page.reload({ waitUntil: "domcontentloaded" });
      await a.page.waitForFunction(() => window.__w.rows.some((x) => /^Full map/.test(x[1])) && window.__w.rows.some((x) => x[1] === "Page loaded again"), null, { timeout: 20_000 }).catch(() => {});
      const again = await a.page.evaluate(() => window.__w.rows);
      if (!again.some((x) => x[1] === "Page loaded again" && x[2] > 0)) throw new Error(`a page that loaded again by itself isn't in the log: ${JSON.stringify(again)}`);
      if (!again.some((x) => /^Full map: /.test(x[1]))) throw new Error(`no full map time after loading again: ${JSON.stringify(again)}`);
    }, 0);
    // Another sport picked by hand just after opening isn't an opening.
    await step(a, "ski", "iPhone app: a sport picked by hand isn't timed as an opening", async () => {
      await a.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); } catch {} });
      await a.page.reload({ waitUntil: "domcontentloaded" });
      await a.page.waitForFunction(() => window.tfLeaflet && window.tfUse, null, { timeout: 30_000 });
      await wait(1500);
      await a.page.evaluate(() => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true })); document.getElementById("sportMapBtn").click(); document.querySelector("#sportMenu [data-sport=ski]").click(); });
      await wait(4000);
      const r = await a.page.evaluate(() => ({ ski: document.body.classList.contains("sport-ski"), rows: window.__w.rows.filter((x) => /full map/i.test(x[1])) }));
      if (!r.ski) throw new Error("Skiing didn't open");
      if (r.rows.length) throw new Error(`timed as an opening: ${JSON.stringify(r.rows)}`);
    }, 0);
    // Squares with no picture don't count as a full map: that day the first photo came long before the last hole was gone.
    const h = await phone();
    try {
      await h.ctx.addInitScript(appStandIn, { platform: "ios", keys: [...(await iosKeys())], admin: true, photos: "sharp" });
      await h.ctx.addInitScript(terms);
      await h.ctx.addInitScript(`(() => {
        const col = ${COLOUR}, w = (window.__w = { rows: [], fill: 0 });
        window.__tm.answer = new Promise(() => {});
        const fix = (k, f) => Object.defineProperty(window, k, { configurable: true, get: () => f, set() {} });
        const holes = (z, x, y) => (w.fill || (x + y) % 2 ? col("#0000ff") : new Promise((ok) => { const t = setInterval(() => { if (w.fill) { clearInterval(t); ok(col("#0000ff")); } }, 50); }));
        fix("tfWinterSoon", holes); fix("tfWinterTile", holes);
        let use; Object.defineProperty(window, "tfUse", { configurable: true, get: () => use && ((k, n, v) => { if (n === "full map") w.rows.push(v); return use(k, n, v); }), set(f) { use = f; } });
      })()`);
      await h.page.route(/arcgis(online)?\.com/, (r) => r.abort());   // no summer photo under the holes either
      await step(h, "ski", "iPhone app: a map with holes isn't timed as full", async () => {
        await h.page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await h.page.waitForFunction(() => window.tfLeaflet && window.tfUse, null, { timeout: 30_000 });
        await wait(5000);
        const early = await h.page.evaluate(() => { const n = window.__w.rows.length; window.__w.fill = 1; return n; });
        if (early) throw new Error("a map with every second square missing was timed as full");
        await h.page.waitForFunction(() => window.__w.rows.length, null, { timeout: 8000 }).catch(() => { throw new Error("no full map time once the last square came"); });
      }, 0);
    } finally { await h.ctx.close(); }
  } finally { await a.ctx.close(); }

  // 4. alex's recording 2026-12-30, 12:06 PM: opening Skiing showed a blurry photo for about half a second before the sharp
  // map, and opening MTB showed its trails on white for a second. Both by the order of events, not by the clock.
  // Skiing: the app began on MTB's map (its 1 MB drawing library loaded for nothing) and the phone's sharp map was asked for
  // only once winter.js had changed that to Winter.
  const s = await phone();
  try {
    const drawing = [];
    s.page.on("request", (r) => { if (/vendor\/maplibre-gl-[\d.]+\.js/.test(r.url())) drawing.push(r.url()); });
    await s.ctx.addInitScript(appStandIn, { platform: "ios", keys: [...(await iosKeys())], admin: true, photos: "sharp" });
    await s.ctx.addInitScript(terms);
    await s.ctx.addInitScript(() => { const T = window.Capacitor.Plugins.TrailMap, open = T.open; T.open = (o) => { window.__at = window.__at || { base: o.base, winter: !!o.winter, late: !!window.tfSki }; return open(o); }; });
    // A busy phone: a timer waits behind every page script still to run (this step failed one run in GitHub's check 2026-12-31,
    // on a slow machine: the map waited in one). Here "right after" is always that late, so it fails every time instead.
    await s.ctx.addInitScript(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, !window.__at && !(ms > 0) ? 3000 : ms, ...a); });
    await step(s, "ski", "iPhone app: the phone's Winter map is asked for at once, with nothing of MTB's map loaded", async () => {
      await s.page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "domcontentloaded", timeout: 60_000 });
      const at = await s.page.waitForFunction(() => window.__at, null, { timeout: 20_000 }).then((h) => h.jsonValue(), () => null);
      if (!at) throw new Error("the phone's map was never asked for");
      if (at.base !== "winter" || !at.winter) throw new Error(`it opened on ${at.base}, not Winter`);
      if (at.late) throw new Error("it was asked for only after winter.js had run");
      await wait(1000);
      if (drawing.length) throw new Error("MTB's map drawing library was loaded for an opening in Skiing");
      // Asked for that early, it goes before the page's later files are here: what they send comes after it, none left out
      // ("tfTest" stands for such a file).
      const got = await s.page.evaluate(() => new Promise((ok) => {
        const T = window.Capacitor.Plugins.TrailMap, layer = T.layer; let got = null;
        T.layer = (o) => { if (o.key === "tfTest") got = o.data; return layer(o); };
        window.tfNative.addLayer("tfTest", () => "words");
        setTimeout(() => ok({ got, open: window.tfNative.isOpen() }), 300);
      }));
      if (got.open && got.got !== "words") throw new Error("a file that came after the phone's map was asked for never got its layer to it");
      if (!got.open) throw new Error("the phone's map wasn't open: a later file's layer wasn't checked");
    }, 0);
  } finally { await s.ctx.close(); }
  // MTB: the four files that draw its map came one after the other, each waiting for the page's other work.
  const m = await phone();
  try {
    await m.ctx.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:termsOk", JSON.stringify({ v: 99, at: 1 })); } catch {} });
    const seen = new Set(); let free, held = 0;
    const hold = new Promise((ok) => { free = ok; });
    m.page.on("request", (r) => { const f = (r.url().match(/(maplibre-gl-leaflet|maplibre-contour|map-style)[\w.-]*\.js/) || [])[1]; if (f) seen.add(f); });
    await m.page.route(/vendor\/maplibre-gl-[\d.]+\.js/, async (r) => { held++; await hold; await r.continue().catch(() => {}); });
    await step(m, "mtb", "Opening: the files that draw MTB's map load together", async () => {
      await m.page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "commit", timeout: 60_000 });
      for (let i = 0; i < 150 && !(held && seen.size === 3); i++) await wait(100);
      const n = seen.size; free();
      if (!held) throw new Error("the drawing library wasn't asked for: nothing was held back in this check");
      if (n < 3) throw new Error(`while the drawing library was coming, only ${n} of the 3 other files were asked for (${[...seen].join(", ")})`);
      await m.page.waitForFunction(() => document.querySelector(".leaflet-gl-layer canvas, .maplibregl-canvas"), null, { timeout: 20_000 }).catch(() => { throw new Error("the map was never drawn"); });
    }, 0);
    // The library not coming the first time (a weak signal): the next try draws the map all the same.
    await step(m, "mtb", "Opening: the map comes on the next try when its drawing library didn't load", async () => {
      let fail = true;
      await m.page.route(/vendor\/maplibre-gl-[\d.]+\.js/, (r) => (fail ? r.abort() : r.fallback()));
      await m.page.goto(SITE + "index.html?nowelcome=1", { waitUntil: "domcontentloaded", timeout: 60_000 });
      const first = await m.page.evaluate(() => window.tfLoadVectorLib().then(() => true, () => false));
      if (first) throw new Error("the library loaded: nothing was tried again in this check");
      await wait(500);
      // (Adventure moto's roads look only at this: a bridge left without its library threw there)
      if (await m.page.evaluate(() => !!window.L.maplibreGL && !window.maplibregl)) throw new Error("the drawing library didn't come, but the page still says it can draw with it");
      fail = false;
      const why = await m.page.evaluate(() => window.tfLoadVectorLib().then(() => { window.L.maplibreGL({ style: { version: 8, sources: {}, layers: [] } }).addTo(window.tfLeaflet); return ""; }).catch((e) => String(e && e.message || e)));
      if (why) throw new Error(`the map can't be drawn on the second try: ${why}`);
    }, 0);
  } finally { await m.ctx.close(); }
}
