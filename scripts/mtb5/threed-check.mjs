// MTB bug hunt pass 5 (2026-12-18), Mountain biking on the 3D maps (map3d.js, community.js, rider-trails.js,
// mtb-heat.js): the checks that need the real page. Called by scripts/phone-test.mjs with its own helpers:
// pass5ThreeDCheck({ phone, step, SITE, wait, SPORTS, ... }).
// Nothing here depends on what the data jobs hold today: every built file of the MTB map answers "not there" (BUILT, as
// the card check) and this check gives its own made-up trail, riders' counts, rider-added trail and closures.
// Two pages, and the website's 3D map opened once: this test computer draws 3D in software.
import { BUILT } from "./card-check.mjs";

// A made-up trail north of Whistler, a straight line heading north-east, and what riders' shared rides say about it.
const WAY = 9000201, G = [50.1300, -122.9900, 50.1310, -122.9880, 50.1320, -122.9860, 50.1330, -122.9840];
const TAGS = { highway: "path", name: "Arrow Way Test", "mtb:scale:imba": "2" };
const builtAt = new Date().toISOString();
const MTB_FILE = { v: 1, builtAt, ways: { [WAY]: { g: G, tags: TAGS } }, routes: {} };
const NAMES_FILE = { v: 1, builtAt, items: [{ t: "w", id: WAY, c: [G[2], G[3]], tags: TAGS }] };
const COMMUNITY = { v: 1, builtAt, ways: { [WAY]: [6, 6, 6, 0] }, finds: [] };   // 6 riders, 6 passes the way it is drawn
// A rider-added one-way trail (this device's own copy of the list), a straight line heading south-east.
const RIDER = { id: "rt-test-1", name: "Rider Line Test", level: "blue", direction: "oneway", notes: null, length_m: 420, lat: 50.1235, lon: -122.9785, source: "draw",
  line: [[50.1250, -122.9800], [50.1240, -122.9790], [50.1230, -122.9780], [50.1220, -122.9770]] };
// What the land managers posted: one closed park and one with a warning, both in view at Whistler. Made-up names.
const stamp = new Date(Date.now() - 3 * 3600e3).toISOString();
const CLOSED = { name: "Test Closed Park", c: [50.1380, -122.9760], url: "https://bcparks.ca/" }, WARN = { name: "Test Warning Park", c: [50.1120, -122.9700], url: "https://bcparks.ca/" };
const CLOSURES = { v: 1, builtAt: stamp, abAt: stamp, bcAt: stamp, pcAt: stamp, onAt: stamp, ab: [], pc: [], on: [],
  bc: [{ id: 1, title: "Test park is closed for the season", type: "Park closure", closed: true, date: "2026-12-01", desc: "", parks: [CLOSED] },
    { id: 2, title: "Test bridge is out on the lake loop", type: "Trail conditions", closed: false, date: "2026-12-02", desc: "", parks: [WARN] }] };

// Review of the 3D pins (2026-12-18), all made up:
// a park with 25 closed trails (a long notice), in view at Whistler;
const LONG = { id: 77, name: "Test Long Park", c: [50.1050, -122.9400], url: "https://www.albertaparks.ca/", updated: "2026-12-17", closures: [],
  trails: Array.from({ length: 25 }, (_, i) => ({ n: `Test Trail ${i + 1}`, st: "Closed" })) };
// 250 more parks on a grid round Whistler, one in three closed, none in the first view, round the access test's spot or
// round the riding area tapped below;
const C0 = [50.12, -122.96], AT = [50.165, -123.10], HILLS = { name: "Test Hills", zone: "wh", c: [50.495, -122.72], tier: 1 };
const GRID = [];
for (let r = 0; r < 17 && GRID.length < 250; r++) for (let c = 0; c < 17 && GRID.length < 250; c++) {
  const lat = +(C0[0] + (r - 8) * 0.08).toFixed(4), lon = +(C0[1] + (c - 8) * 0.12).toFixed(4);
  const by = (q, dy, dx) => Math.abs(lat - q[0]) < dy && Math.abs(lon - q[1]) < dx;
  if (by([50.118, -122.956], 0.07, 0.06) || by(AT, 0.12, 0.08) || by(HILLS.c, 0.07, 0.1)) continue;
  GRID.push({ id: 100 + GRID.length, title: (r + c) % 3 ? "Test trail work on the loop" : "Test area is closed", type: (r + c) % 3 ? "Trail conditions" : "Park closure", closed: !((r + c) % 3), date: "2026-12-03", desc: "",
    parks: [{ name: `Test Grid Park ${r}-${c}`, c: [lat, lon], url: "https://bcparks.ca/" }] });
}
CLOSURES.ab = [LONG]; CLOSURES.bc.push(...GRID);
// 40 riding areas' names round Whistler (one of them tapped);
const AREAS = { v: 1, areas: [HILLS] };
for (let r = 0; r < 8; r++) for (let c = 0; c < 5; c++) if (AREAS.areas.length < 40) {
  const at = [+(C0[0] + (r - 3.5) * 0.15).toFixed(4), +(C0[1] + (c - 2) * 0.24).toFixed(4)];
  if (Math.abs(at[0] - HILLS.c[0]) > 0.1 || Math.abs(at[1] - HILLS.c[1]) > 0.15) AREAS.areas.push({ name: `Test Zone ${r}${c}`, zone: "wh", c: at, tier: 1 });
}
// 14 parking lots in a row going north from AT (the far ones past the flat map's box under a tilted 3D map), and three
// locked gates beside it, two of them 2 px apart.
const LOTS = Array.from({ length: 14 }, (_, i) => ({ id: "n91000" + (10 + i), k: "p", lat: +(AT[0] + i * 0.006).toFixed(5), lon: AT[1], t: { amenity: "parking", name: `Test Lot ${i}` } }));
const ACCESS_FILE = { v: 1, builtAt, osmAt: builtAt, recAt: builtAt, osm: LOTS, rec: [] };
const GATES = [[-0.004, 0.004], [-0.004, 0.00403], [-0.007, -0.005]].map(([dy, dx], i) => ({ id: "n920000" + i, lat: +(AT[0] + dy).toFixed(5), lon: +(AT[1] + dx).toFixed(5), tags: { barrier: "gate", locked: "yes" } }));
const ROADS_FILE = { v: 1, builtAt, ftenAt: builtAt, osmAt: builtAt, ften: [], osm: {}, feat: GATES, cut: [], mv: [], mvRef: [] };

export async function pass5ThreeDCheck(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  if (!SPORTS.includes("mtb")) return;
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  async function open(seed) {
    const p = await phone(), { page } = p;
    await page.route((u) => /localhost|127\.0\.0\.1/.test(u.hostname) && BUILT.test(u.pathname), (r) => json(r, {}, 404));
    await page.route("**/data/mtb-wh.json*", (r) => json(r, MTB_FILE));
    await page.route("**/data/names-wh.json*", (r) => json(r, NAMES_FILE));
    await page.route("**/data/community.json*", (r) => json(r, COMMUNITY));
    await page.route("**/data/closures.json*", (r) => json(r, CLOSURES));
    await page.route("**/data/riding-areas.json*", (r) => json(r, AREAS));
    await page.route("**/data/access-wh.json*", (r) => json(r, ACCESS_FILE));
    await page.route("**/data/roads-wh.json*", (r) => json(r, ROADS_FILE));
    await page.route(/api\.openstreetmap\.org\/api\/0\.6\//, (r) => {
      const u = new URL(r.request().url());
      if (!u.pathname.endsWith(`/way/${WAY}/full.json`)) return r.abort();
      const els = [], nodes = [];
      for (let i = 0; i < G.length; i += 2) { nodes.push(WAY * 100 + i); els.push({ type: "node", id: WAY * 100 + i, lat: G[i], lon: G[i + 1] }); }
      els.push({ type: "way", id: WAY, nodes, tags: TAGS, version: 3, timestamp: "2024-05-01T00:00:00Z", user: "mapper", changeset: 1 });
      return json(r, { elements: els });
    });
    await page.addInitScript((seed) => { try {
      if (localStorage.getItem("tf:t5seed")) return;
      localStorage.setItem("tf:t5seed", "1"); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:sport", JSON.stringify("mtb")); localStorage.setItem("tf:pocketTip", "1");
      for (const [k, v] of Object.entries(seed || {})) localStorage.setItem(k, JSON.stringify(v));
    } catch {} }, seed);
    return p;
  }
  const load = async (page) => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfLeaflet && window.tfShowFound, null, { timeout: 30_000 });
  };

  // ---------- E1: arrows on a turned map; E7: the Rider heatmap's words for the phones' own map ----------
  {
    const p = await open({ "tf:riderTrails": [RIDER], "tf:riderTrailsOn": true }), { page } = p;
    // How far off each arrow points, in degrees, from its line as the screen shows it now (the arrow "➤" points right
    // before any turn: its angle is every turn of itself and of the boxes it sits in, added up).
    const off = (sel, line) => page.evaluate(([sel, line]) => {
      const map = window.tfLeaflet;
      const rotOf = (el) => { let a = 0; for (let e = el; e && e !== document.body; e = e.parentElement) { const t = getComputedStyle(e).transform; if (t && t !== "none") { const m = new DOMMatrix(t); a += Math.atan2(m.b, m.a) * 180 / Math.PI; } } return a; };
      const a = map.latLngToContainerPoint(line[0]), b = map.latLngToContainerPoint(line[line.length - 1]), want = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
      return [...document.querySelectorAll(sel)].map((el) => Math.round(Math.abs(((rotOf(el) - want) % 360 + 540) % 360 - 180)));
    }, [sel, line]);
    const turn = (deg) => page.evaluate(async (deg) => { const map = window.tfLeaflet; map.setBearing(deg); map.fire("rotateend"); await new Promise((ok) => setTimeout(ok, 700)); }, deg);
    const arrows = async (what, sel, line) => {
      for (const deg of [0, 90, 180]) {
        await turn(deg);
        const d = await off(sel, line);
        if (!d.length) throw new Error(`no ${what} on the map`);
        if (d.some((x) => x > 15)) throw new Error(`with the map turned ${deg}°, ${what} point ${Math.max(...d)}° off their trail`);
      }
      await turn(0);
    };
    // E1: the pink "riders usually go this way" arrows and a rider-added trail's arrows kept their compass angle on
    // the screen when the map was turned: half-way round they pointed backwards (the trails' own one-way arrows turn).
    await step(p, "mtbhunt", "Pass 5: the riders' usual way arrows follow their trail on a turned map", async () => {
      await load(page);
      await page.evaluate(() => { window.tfLeaflet.setView([50.1315, -122.987], 15, { animate: false }); });
      if (!(await page.evaluate(() => typeof window.tfLeaflet.setBearing === "function"))) throw new Error("the map can't be turned here");
      await page.evaluate(([id, name]) => window.tfShowFound({ type: "w", items: [{ id }], name }), [WAY, TAGS.name]);
      await page.waitForSelector(".leaflet-marker-icon .comm-arrow", { state: "attached", timeout: 25_000 }).catch(() => { throw new Error("the trail's card drew no pink arrows"); });
      // (the card is closed whatever happens: the next steps and the screen checks read the map)
      try { await arrows("the pink arrows", ".leaflet-marker-icon .comm-arrow", [[G[0], G[1]], [G[6], G[7]]]); }
      finally { await page.evaluate(() => { const b = document.getElementById("detailBack"); if (b && !document.getElementById("detail").hidden) b.click(); window.tfLeaflet.setBearing(0); window.tfLeaflet.fire("rotateend"); }).catch(() => {}); }
    }, 0);
    await step(p, "mtbhunt", "Pass 5: a rider-added trail's arrows follow it on a turned map", async () => {
      await page.evaluate(() => { window.tfLeaflet.setView([50.1235, -122.9785], 15, { animate: false }); });
      await page.waitForFunction(() => window.tfRiderTrails && window.tfRiderTrails.all().length > 0, null, { timeout: 15_000 }).catch(() => { throw new Error("the rider-added trail isn't on the map"); });
      await page.evaluate((id) => window.tfRiderTrails.open(id), RIDER.id);
      await page.waitForSelector(".leaflet-marker-icon .rt-arrow", { state: "attached", timeout: 15_000 }).catch(() => { throw new Error("the rider-added trail drew no arrows"); });
      try { await arrows("a rider-added trail's arrows", ".leaflet-marker-icon .rt-arrow", [RIDER.line[0], RIDER.line[RIDER.line.length - 1]]); }
      finally { await page.evaluate(() => { window.tfLeaflet.closePopup(); window.tfLeaflet.setBearing(0); window.tfLeaflet.fire("rotateend"); }).catch(() => {}); }
    }, 0);
    // E7: the Rider heatmap's key title and credit went to the phones' own 3D map in English with the app in French.
    await step(p, "mtbhunt", "Pass 5: the Rider heatmap's key and credit go to native 3D in the app's language", async () => {
      const r = await page.evaluate(() => {
        const g = window.tfGround && window.tfGround.mtbheat, was = window.tfLang;
        if (!g) return null;
        window.tfLang = { ...(was || {}), lang: "fr", t: (s) => "FR:" + s };
        try { return { key: g.key().t, credit: String(g.credit) }; } finally { window.tfLang = was; }
      });
      if (!r) throw new Error("the Rider heatmap isn't set up for the phones' own map");
      if (r.key !== "FR:Rider heatmap") throw new Error(`the key's title goes untranslated: “${r.key}”`);
      if (!/^FR:Rider heatmap: /.test(r.credit)) throw new Error(`the credit goes untranslated: “${r.credit}”`);
    }, 0);
    await p.ctx.close();
  }

  // ---------- E2 and E4: the website's 3D map ----------
  {
    const p = await open({ "tf:closures": true, "tf:roads": true, "tf:access": true }), { page } = p;
    const START = [G[0], G[1]];   // the rider starts at the made-up trail's first point
    await p.ctx.setGeolocation({ latitude: START[0], longitude: START[1], accuracy: 5 });
    // The flat map's closure pins and their 3D copies, as the screen has them.
    const pins = () => page.evaluate(() => {
      const map = window.tfLeaflet, L = window.L, flat = [];
      // (the closure pins in the flat map's own view: the file's other 250 are far off, for the zoomed-out step)
      const here = map.getBounds(), far = [];
      map.eachLayer((l) => { if (l instanceof L.Marker && l._icon && l._icon.querySelector(".cl-pin")) (here.contains(l.getLatLng()) ? flat : far).push(l.options.title || ""); });
      const box = document.getElementById("map3d"), cr = box ? box.getBoundingClientRect() : null;
      const gl = box ? [...box.querySelectorAll(".maplibregl-marker .cl-pin")].map((el) => {
        const r = el.getBoundingClientRect(), mk = el.closest(".maplibregl-marker");
        return { title: mk.title, bad: el.classList.contains("bad"), w: Math.round(r.width), h: Math.round(r.height), x: r.left + r.width / 2, y: r.top + r.height / 2,
          seen: getComputedStyle(mk).visibility !== "hidden" && getComputedStyle(mk).display !== "none" && r.left >= cr.left && r.right <= cr.right && r.top >= cr.top && r.bottom <= cr.bottom };
      }).filter((x) => !far.includes(x.title)) : [];
      return { flat, gl, flatSeen: flat.length && [...document.querySelectorAll(".leaflet-marker-icon .cl-pin")].some((el) => getComputedStyle(el).visibility !== "hidden") };
    });
    const in3d = () => page.waitForFunction(() => window.trailMap3d && document.querySelector(".is3d"), null, { timeout: 60_000 });
    // E2 (rules 4 and 13): with Closures and warnings on, the 3D button hid every closure pin (279 of them on the day,
    // 74 red "closed") and drew none on the 3D map, while Layers still showed the switch on.
    await step(p, "mtbhunt", "Pass 5: closure pins stay on the website's 3D map and open their notice", async () => {
      await load(page);
      await page.evaluate(() => { window.tfLeaflet.setView([50.1180, -122.9560], 13, { animate: false }); });
      await page.waitForFunction(() => document.querySelectorAll(".leaflet-marker-icon .cl-pin").length >= 2, null, { timeout: 20_000 }).catch(() => { throw new Error("the flat map drew no closure pins"); });
      if (!(await page.evaluate(() => !!document.querySelector(".is3d")))) await page.locator("#btn3d").first().click({ timeout: 20_000 });
      await in3d();
      await page.waitForFunction(() => document.querySelectorAll("#map3d .maplibregl-marker .cl-pin").length >= 2, null, { timeout: 30_000 })
        .catch(() => { throw new Error("the 3D map shows no closure pin while Closures and warnings is on"); });
      await page.waitForFunction(() => { const g = window.tf3dGl && window.tf3dGl(); return g && !g.isMoving(); }, null, { timeout: 30_000 }).catch(() => {});
      await wait(1200);
      await page.evaluate(() => window.tf3dUnclutter && window.tf3dUnclutter());   // (laid out once more, so the pin tapped is where it was read)
      // The pins at rest: the same pins at the same spots on two looks 500 ms apart (up to 20 s).
      const atRest = async () => {
        let s = await pins();
        for (let i = 0, was = ""; i < 40; i++) {
          const now = JSON.stringify(s.gl.map((x) => [x.title, Math.round(x.x), Math.round(x.y), x.seen]));
          if (now === was && s.gl.length === s.flat.length) break;
          was = now; await wait(500); s = await pins();
        }
        return s;
      };
      const s = await atRest();
      if (s.gl.length !== s.flat.length) throw new Error(`${s.flat.length} closure pins on the flat map, ${s.gl.length} on the 3D map`);
      if (new Set(s.gl.map((x) => x.title)).size !== s.gl.length) throw new Error("a closure pin is on the 3D map twice");
      const red = s.gl.find((x) => x.bad && /Test Closed Park/.test(x.title));
      if (!red) throw new Error("the closed park's red pin isn't on the 3D map");
      // The phone check failed here now and then ("a tap on a closure pin on the 3D map opens nothing", 2026-12-22 and
      // 2026-12-26, on pull requests that touch none of this). Cause: the closed park sat by Lost Lake, with a dozen
      // parking, toilet and gate pins round it at this zoom. When their file came in before the tap, the pins were laid
      // out again and the red pin went into their count pin (pin-spread.js: three or more show as one), so the tap landed
      // on the count pin, which zooms in, as it should. The park is now 1 km clear of every such pin (CLOSED, above), the
      // step waits for the pins to rest, and a pin that still ends up in a count pin says so, with its neighbours.
      const small = s.gl.find((x) => Math.min(x.w, x.h) < 28);
      if (small) throw new Error(`a closure pin is ${Math.min(small.w, small.h)} px on the 3D map, under 28 px`);
      if (!red.seen) {
        const why = await page.evaluate(() => { const mk = [...document.querySelectorAll("#map3d .maplibregl-marker")].find((m) => /Test Closed Park/.test(m.title)), c = getComputedStyle(mk), r = mk.getBoundingClientRect(), g = window.tf3dGl(), m = g.getCenter();
          const near = [...document.querySelectorAll("#map3d .maplibregl-marker")].filter((o) => { const q = o.getBoundingClientRect(); return o !== mk && Math.hypot(q.left - r.left, q.top - r.top) < 60; }).map((o) => (o.title || o.textContent || "").trim().slice(0, 24) + "/" + o.className.replace(/maplibregl-\S+/g, "").trim() + "/" + getComputedStyle(o).visibility);
          return `near it: ${near.join(" · ")}; ${c.visibility}, ${c.display}, at ${Math.round(r.left)},${Math.round(r.top)}, class ${mk.className.replace(/maplibregl-\S+/g, "").trim()}; camera ${m.lat.toFixed(4)},${m.lng.toFixed(4)} z${g.getZoom().toFixed(1)} tilt ${Math.round(g.getPitch())}; flat ${window.tfLeaflet.getCenter().lat.toFixed(4)},${window.tfLeaflet.getCenter().lng.toFixed(4)} z${window.tfLeaflet.getZoom()}`; }).catch(() => "");
        throw new Error(`the closed park's pin is off the screen or hidden on the 3D map (${why})`);
      }
      // A tap on it: the land manager's notice, on the 3D map (the flat map's own popup opens out of sight).
      // (ground heights that come late move the whole 3D map: 56 px between the look and the tap, 2027-01-02. When the pin
      // isn't where it was tapped any more, it is tapped again where it is now, twice at most; a pin that stayed put isn't.)
      await page.touchscreen.tap(red.x, red.y);
      const popped = (ms) => page.waitForSelector("#map3d .tf-pop3d", { timeout: ms }).then(() => true, () => false);
      for (let i = 0, at = red; i < 2 && !(await popped(3000)); i++) {
        const now = (await atRest()).gl.find((x) => x.bad && /Test Closed Park/.test(x.title));
        if (!now || !now.seen || Math.hypot(now.x - at.x, now.y - at.y) < 14) break;
        await page.touchscreen.tap(now.x, now.y); at = now;
      }
      await page.waitForSelector("#map3d .tf-pop3d", { timeout: 8000 }).catch(async () => {
        // What the tap met (so a miss says why): the thing at that point now, and where the pin is now.
        const at = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y), mk = [...document.querySelectorAll("#map3d .maplibregl-marker")].find((m) => /Test Closed Park/.test(m.title)), r = mk && mk.getBoundingClientRect();
          return `at the tap: ${e ? e.tagName.toLowerCase() + "." + String(e.className && e.className.baseVal != null ? e.className.baseVal : e.className).replace(/\s+/g, ".").slice(0, 60) : "nothing"}; the pin is now ${r ? Math.round(r.left + r.width / 2 - x) + " px across and " + Math.round(r.top + r.height / 2 - y) + " px down from it" : "gone"}`; }, [red.x, red.y]).catch(() => "");
        throw new Error(`a tap on a closure pin on the 3D map opens nothing (${at})`);
      });
      const pop = await page.evaluate(() => { const e = document.querySelector("#map3d .tf-pop3d"), r = e.getBoundingClientRect(); return { text: e.innerText, left: r.left, right: r.right, link: !!e.querySelector('a[href^="https://bcparks.ca"]') }; });
      if (!/Test Closed Park/.test(pop.text) || !/closed for the season/.test(pop.text) || !pop.link) throw new Error(`the closure's notice on the 3D map reads “${pop.text.replace(/\s+/g, " ").slice(0, 80)}”`);
      if (pop.left < 0 || pop.right > 430.5) throw new Error("the closure's notice runs off the screen on the 3D map");
      await page.locator("#map3d .tf-pop3d .maplibregl-popup-close-button").click({ timeout: 5000 });
      // (the flat map's own popup fades out for a moment before it goes)
      await page.waitForFunction(() => !document.querySelector("#map3d .tf-pop3d, .leaflet-popup"), null, { timeout: 4000 }).catch(() => { throw new Error("the closure's notice stays after its X"); });
    }, 0);
    // Kept in step with Layers: off takes them off the 3D map, on brings them back.
    await step(p, "mtbhunt", "Pass 5: the Closures switch takes its pins off the 3D map and brings them back", async () => {
      const n = () => page.evaluate(() => document.querySelectorAll("#map3d .maplibregl-marker .cl-pin").length);
      await page.evaluate(() => document.getElementById("closeBtn").click());
      await page.waitForFunction(() => !document.querySelector("#map3d .maplibregl-marker .cl-pin"), null, { timeout: 8000 }).catch(() => {});
      if (await n()) throw new Error(`${await n()} closure pins stay on the 3D map with Closures and warnings off`);
      await page.evaluate(() => document.getElementById("closeBtn").click());
      await page.waitForFunction(() => document.querySelectorAll("#map3d .maplibregl-marker .cl-pin").length >= 2, null, { timeout: 15_000 }).catch(() => { throw new Error("the closure pins don't come back on the 3D map"); });
    }, 0);
    // E4: recording on the 3D map showed no position (the rider's arrow is a flat map marker) and the pink recorded
    // line fell behind (26 points on the flat map, 19 on the 3D map).
    await step(p, "mtbhunt", "Pass 5: recording on the 3D map shows the rider and the whole recorded line", async () => {
      await page.waitForFunction(() => window.tfRide && window.tfRide.start, null, { timeout: 8000 }).catch(() => { throw new Error("Ride mode isn't on the page"); });
      await page.evaluate(() => window.tfRide.start());
      await wait(2000);
      // Along the made-up trail, 12 m a step, one a second (on one trail nothing else copies the lines: off every trail
      // Ride mode clears its "on this trail" line at each fix, which copied them by chance). Then, fix by fix: half a second after the flat map's line grew, the 3D
      // map's copy has the same points (read off its draped copy of the lines, which is handed the latest copy made as
      // it is shown: tf3dCrisp).
      let at = 0;
      const fix = async () => { at++; await p.ctx.setGeolocation({ latitude: START[0] + at * 0.000066, longitude: START[1] + at * 0.000133, accuracy: 5 }); };
      for (let i = 0; i < 5; i++) { await fix(); await wait(1200); }
      const count = (gl3) => page.evaluate(async (gl3) => {
        const map = window.tfLeaflet, L = window.L, gl = window.trailMap3d;
        if (gl3 && window.tf3dCrisp) { window.tf3dCrisp(false); await new Promise((ok) => setTimeout(ok, 400)); }
        let track = null;
        map.eachLayer((l) => { if (l instanceof L.Polyline && l.options.color === "#d1245f" && l.options.opacity > 0.5) track = track && track.getLatLngs().length >= l.getLatLngs().length ? track : l; });
        // The flat line's points the 3D map has: in its copy of every line ("lines") or in the small line of the points
        // added since that copy ("grow": a new point is never a new copy of every line, see the next step).
        const have = new Set(), key = (lat, lng) => lat.toFixed(6) + "," + lng.toFixed(6);
        for (const id of ["lines", "grow"]) {
          const src = gl && gl.getSource(id), d = src && src.serialize && src.serialize().data;
          for (const x of (d && d.features) || []) if (x.properties.c === "#d1245f") for (const part of x.geometry.type === "LineString" ? [x.geometry.coordinates] : x.geometry.coordinates) for (const c of part) have.add(key(c[1], c[0]));
        }
        const pts = track ? track.getLatLngs().flat(2) : [];
        return { flat: pts.length || -1, gl: pts.filter((a) => have.has(key(a.lat, a.lng))).length };
      }, gl3);
      if (!/Arrow Way Test/.test(await page.evaluate(() => (document.getElementById("navName") || {}).textContent || ""))) throw new Error("Ride mode didn't pick the test's trail under the rider");
      const behind = [];
      for (let i = 0; i < 4; i++) {
        const n0 = (await count()).flat;
        await fix();
        for (let k = 0; k < 20 && (await count()).flat === n0; k++) await wait(150);
        await wait(500);
        const c = await count(true);
        if (c.gl !== c.flat) behind.push(`${c.gl} of ${c.flat}`);
      }
      const r = await page.evaluate(() => {
        const map = window.tfLeaflet, L = window.L, out = { riding: !!document.querySelector(".app.riding"), you: false };
        let you = null;
        map.eachLayer((l) => { if (l instanceof L.Marker && l._icon && l._icon.classList.contains("nav-you")) you = l; });
        const el = document.querySelector("#map3d .maplibregl-marker .nav-you"), mk = el && el.closest(".maplibregl-marker");
        if (el && you && mk.tfMk) {
          const a = you.getLatLng(), b = mk.tfMk.getLngLat(), cs = getComputedStyle(mk);
          out.you = true; out.far = Math.round(map.distance(a, [b.lat, b.lng])); out.seen = cs.visibility !== "hidden" && cs.display !== "none" && el.getBoundingClientRect().width > 20;
        }
        if (window.tf3dCrisp) window.tf3dCrisp(true);
        return out;
      });
      r.flat = (await count()).flat;
      // The ride ends here and isn't kept: the next step and the screen checks read the map, not Ride mode's strip.
      await page.evaluate(() => { window.confirm = () => true; const s = document.getElementById("navStop"); if (s && !document.getElementById("navBtns").hidden) s.click(); return new Promise((ok) => setTimeout(() => { const d = document.getElementById("navDrop"); if (d) d.click(); ok(); }, 2300)); });
      await wait(500);
      if (!r.riding || r.flat < 5) throw new Error(`the ride didn't record (${r.flat} points)`);
      if (!r.you) throw new Error("the rider's arrow isn't on the 3D map while recording");
      if (!r.seen || r.far > 3) throw new Error(`the rider's arrow on the 3D map is ${r.seen ? `${r.far} m from the rider` : "hidden"}`);
      if (behind.length) throw new Error(`half a second after a new point, the recorded line on the 3D map is behind the flat map's (${behind.join(", ")} points)`);
    }, 0);
    // ---------- the review of the copied pins (2026-12-18) ----------
    // The 3D map moved as a finger moves it (the flat map follows, its layers draw again), then left to settle.
    // zoom: MapLibre's (the flat map's less one).
    const view = async (lat, lng, zoom, pitch = 0) => {
      await page.evaluate(([lat, lng, zoom, pitch]) => { const g = window.tf3dGl(); g.stop(); g.jumpTo({ center: [lng, lat], zoom, pitch, bearing: 0 }, { originalEvent: { type: "touchend" } }); }, [lat, lng, zoom, pitch]);
      await wait(1600);
      await page.waitForFunction(() => !window.tf3dGl().isMoving(), null, { timeout: 15_000 }).catch(() => {});
      await page.evaluate(() => window.tf3dUnclutter && window.tf3dUnclutter());
    };
    // 1. Each new point of the recorded line copied every line of the map to the 3D map again (about once a second for
    // the whole ride: ~70 ms of work each at Whistler, and every line built and painted again).
    await step(p, "mtbhunt", "Pass 5: a new point on the recorded line doesn't copy every line to the 3D map again", async () => {
      const r = await page.evaluate(async () => {
        const map = window.tfLeaflet, L = window.L, gl = window.tf3dGl(), c = map.getCenter(), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
        const line = L.polyline([[c.lat, c.lng], [c.lat + 0.0001, c.lng + 0.0001]], { color: "#d1245f", weight: 5, opacity: 0.9, interactive: false }).addTo(map);
        await sleep(900);   // (a new line is a change of the lines: copied once, as it should)
        // A copy of every line asks the 3D map for each of its sources in turn; "fills" is asked by nothing else.
        let full = 0, last = null;
        const get = gl.getSource;
        gl.getSource = function (id) { if (id === "fills") full++; return get.apply(this, arguments); };
        try {
          for (let i = 2; i < 8; i++) { last = [c.lat + i * 0.0001, c.lng + i * 0.0001]; line.addLatLng(last); await sleep(300); }
        } finally { gl.getSource = get; }
        const src = gl.getSource("grow"), d = src && src.serialize && src.serialize().data;
        const tail = ((d && d.features) || []).some((f) => f.geometry.coordinates.some((q) => Math.abs(q[1] - last[0]) < 1e-7 && Math.abs(q[0] - last[1]) < 1e-7));
        map.removeLayer(line);
        return { full, tail };
      });
      if (r.full > 1) throw new Error(`6 new points on a line copied every line to the 3D map ${r.full} times`);
      if (!r.tail) throw new Error("the line's newest point isn't on the 3D map");
    }, 0);
    // 5. A long notice (a park with 25 closed trails) ran off the top of the map, or under the phone's sheet, with its
    // close button: it now fits between the buttons at the top and the sheet, and scrolls inside.
    await step(p, "mtbhunt", "Pass 5: a long closure notice on the 3D map stays on the screen with its close button", async () => {
      for (const frac of [0.5, 0.2]) {
        await page.evaluate(([lat, lng, frac]) => {
          const g = window.tf3dGl(), H = g.getCanvas().clientHeight;
          g.stop(); g.jumpTo({ center: [lng, lat], zoom: 12, pitch: 0, bearing: 0 });
          g.panBy([0, (0.5 - frac) * H], { duration: 0 }, { originalEvent: { type: "touchend" } });
        }, [LONG.c[0], LONG.c[1], frac]);
        await wait(1600);
        await page.evaluate(() => window.tf3dUnclutter && window.tf3dUnclutter());
        const r = await page.evaluate(async () => {
          const box = document.getElementById("map3d"), el = [...box.querySelectorAll(".maplibregl-marker.tf-gen3d")].find((e) => /Test Long Park/.test(e.title));
          if (!el) return null;
          const at = el.getBoundingClientRect(), b = box.getBoundingClientRect(), pad = window.tfMapPad ? window.tfMapPad() : { tl: [0, 0], br: [0, 0] };
          el.click();
          await new Promise((ok) => setTimeout(ok, 500));
          const pop = box.querySelector(".tf-pop3d .maplibregl-popup-content"), x = box.querySelector(".tf-pop3d .maplibregl-popup-close-button"), words = box.querySelector(".tf-pop3d .leaflet-popup-content");
          if (!pop || !x || !words) return { pin: (at.top + at.height / 2 - b.top) / b.height };
          const q = pop.getBoundingClientRect(), k = x.getBoundingClientRect();
          const out = { pin: (at.top + at.height / 2 - b.top) / b.height, top: Math.max(b.top, pad.tl[1]), bottom: Math.min(b.bottom, innerHeight - pad.br[1]), popTop: q.top, popBottom: q.bottom, xTop: k.top, xBottom: k.bottom,
            all: /Test Trail 25\b/.test(words.textContent), scrolls: words.scrollHeight > words.clientHeight + 4, hit: document.elementFromPoint(k.left + k.width / 2, k.top + k.height / 2) === x };
          x.click();
          await new Promise((ok) => setTimeout(ok, 400));
          return out;
        });
        const where = `with its pin ${Math.round(frac * 100)}% down the map`;
        if (!r) throw new Error("the long park's pin isn't on the 3D map");
        if (Math.abs(r.pin - frac) > 0.06) throw new Error(`the test put the pin ${Math.round(r.pin * 100)}% down the map, not ${Math.round(frac * 100)}%`);
        if (r.popTop == null) throw new Error(`the long notice didn't open ${where}`);
        if (!r.all) throw new Error("the long notice lost some of its 25 trails");
        if (r.popTop < r.top - 1) throw new Error(`${where}, the notice runs ${Math.round(r.top - r.popTop)} px above the map's free part`);
        if (r.popBottom > r.bottom + 1) throw new Error(`${where}, the notice runs ${Math.round(r.popBottom - r.bottom)} px under the sheet`);
        if (r.xTop < r.top - 1 || r.xBottom > r.bottom + 1 || !r.hit) throw new Error(`${where}, the notice's close button is off the screen or covered`);
        if (!r.scrolls) throw new Error(`${where}, the notice's 25 trails don't scroll inside it`);
      }
    }, 0);
    // 3 and 7. Trailheads and parking: once each on the 3D map (the pin, with no round dot under it), and on all the
    // ground a tilted 3D map shows (they stopped part-way up the screen: drawn for the flat map's box only).
    const lots = () => page.evaluate((LOTS) => {
      const map = window.tfLeaflet, gl = window.tf3dGl(), box = document.getElementById("map3d"), seen = window.tf3dSeen && window.tf3dSeen(), flat = map.getBounds().pad(0.2);
      const src = gl.getSource("dots"), d = src && src.serialize && src.serialize().data, dots = (d && d.features) || [];
      const copies = [...box.querySelectorAll(".maplibregl-marker.tf-gen3d")].filter((e) => /Test Lot \d+$/.test(e.title));
      const counts = [...box.querySelectorAll(".maplibregl-marker.tf-grp3d")].filter((e) => getComputedStyle(e).visibility !== "hidden").length;   // (count pins showing)
      return LOTS.map((x) => {
        const mine = copies.filter((e) => e.title.endsWith(x.t.name)), cs = mine[0] && getComputedStyle(mine[0]);
        return { name: x.t.name, seen: !!seen && seen.contains([x.lat, x.lon]), flat: flat.contains([x.lat, x.lon]), copies: mine.length, pin: !!(mine[0] && mine[0].querySelector(".tf-pin")),
          shows: !!cs && cs.visibility !== "hidden" && cs.display !== "none", counted: !!mine[0] && mine[0].classList.contains("tf-crowd") && counts > 0, why: mine[0] ? mine[0].className + " " + mine[0].style.visibility : "",
          dots: dots.filter((f) => Math.abs(f.geometry.coordinates[1] - x.lat) < 1e-5 && Math.abs(f.geometry.coordinates[0] - x.lon) < 1e-5).length };
      });
    }, LOTS);
    await step(p, "mtbhunt", "Pass 5: a parking pin is on the 3D map once, as the app's pin", async () => {
      await view(AT[0], AT[1], 13, 0);
      await page.waitForFunction(() => [...document.querySelectorAll("#map3d .maplibregl-marker.tf-gen3d")].some((e) => /Test Lot 0$/.test(e.title)), null, { timeout: 20_000 }).catch(() => { throw new Error("the parking pins aren't on the 3D map"); });
      await wait(600);
      const near = (await lots()).filter((x) => x.flat);
      if (near.length < 3) throw new Error("the test's view holds too few of its parking lots");
      const twice = near.find((x) => x.copies !== 1 || !x.pin), dot = near.find((x) => x.dots);
      if (twice) throw new Error(`${twice.name} is on the 3D map ${twice.copies} times${twice.pin ? "" : ", not as the app's pin"}`);
      if (dot) throw new Error(`${dot.name} has a round dot under its pin on the 3D map (two points on one spot)`);
    }, 0);
    await step(p, "mtbhunt", "Pass 5: parking pins reach the far ground of a tilted 3D map", async () => {
      await view(AT[0], AT[1], 13, 60);
      await wait(1200);
      const all = await lots(), far = all.filter((x) => x.seen && !x.flat);
      if (far.length < 3) throw new Error(`the test's tilted view shows only ${far.length} lots past the flat map's box`);
      const gone = all.filter((x) => x.seen && x.copies !== 1);
      if (gone.length) throw new Error(`${gone.length} of ${all.filter((x) => x.seen).length} parking lots on the ground the tilted 3D map shows have no pin (${gone.map((x) => x.name).slice(0, 4).join(", ")})`);
      // (far up the screen the lots come together: there they show as one pin with their count)
      if (!far.some((x) => x.shows || x.counted)) throw new Error(`no parking pin shows past the flat map's box on the tilted 3D map (${far.map((x) => x.why).slice(0, 3).join("; ")})`);
    }, 0);
    // 4. With Roads on, every gate's pin on the 3D map was made again after each move (the flat map draws them again),
    // losing its place beside its neighbour for a moment, a tap just then did nothing, and an open notice closed.
    await step(p, "mtbhunt", "Pass 5: gate pins and an open notice stay through a move of the 3D map", async () => {
      await view(AT[0] - 0.005, AT[1], 13, 0);
      await page.waitForFunction(() => [...document.querySelectorAll("#map3d .maplibregl-marker.tf-gen3d")].filter((e) => e.title === "Locked gate").length >= 3, null, { timeout: 20_000 }).catch(() => { throw new Error("the gates' pins aren't on the 3D map with Roads on"); });
      await wait(700);
      await page.evaluate(() => window.tf3dUnclutter && window.tf3dUnclutter());
      const r = await page.evaluate(async () => {
        const map = window.tfLeaflet, L = window.L, g = window.tf3dGl(), box = document.getElementById("map3d"), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
        const gates = () => [...box.querySelectorAll(".maplibregl-marker.tf-gen3d")].filter((e) => e.title === "Locked gate");
        const flat = () => { const out = []; map.eachLayer((l) => { if (l instanceof L.Marker && l.options.title === "Locked gate") out.push(l); }); return out; };
        const hand = (dx) => g.panBy([dx, 0], { duration: 0 }, { originalEvent: { type: "touchend" } });
        // (the flat map has drawn its gates again: new markers)
        const redrawn = async (old) => { for (let i = 0; i < 40 && old.some((l) => map.hasLayer(l)); i++) await sleep(20); return !old.some((l) => map.hasLayer(l)); };
        const a = gates(), out = { n: a.length, beside: a.filter((e) => e.style.translate).length };
        a.forEach((e) => { e.tfTest4 = true; });
        // The gate on its own: its notice.
        const alone = a.find((e) => !e.style.translate) || a[0];
        alone.click();
        await sleep(400);
        out.pop0 = !!box.querySelector(".tf-pop3d");
        let old = flat();
        hand(30);
        out.redrawn = await redrawn(old);
        out.besideNow = gates().filter((e) => e.tfTest4 && e.style.translate).length;
        await sleep(900);
        const b = gates();
        out.same = b.filter((e) => e.tfTest4).length; out.after = b.length; out.besideAfter = b.filter((e) => e.style.translate).length;
        out.pop1 = !!box.querySelector(".tf-pop3d") && /Locked gate/.test(box.querySelector(".tf-pop3d").textContent);
        // A tap on a gate the moment the flat map has drawn them again.
        const x = box.querySelector(".tf-pop3d .maplibregl-popup-close-button");
        if (x) x.click();
        await sleep(400);
        old = flat();
        hand(-30);
        out.redrawn2 = await redrawn(old);
        (gates().find((e) => !e.style.translate) || gates()[0]).click();
        await sleep(400);
        out.pop2 = !!box.querySelector(".tf-pop3d");
        const x2 = box.querySelector(".tf-pop3d .maplibregl-popup-close-button");
        if (x2) x2.click();
        return out;
      });
      if (r.n !== 3 || r.beside !== 2) throw new Error(`the test's gates aren't laid out on the 3D map: ${r.n} pins, ${r.beside} side by side`);
      if (!r.pop0) throw new Error("a gate's notice doesn't open on the 3D map");
      if (!r.redrawn || !r.redrawn2) throw new Error("the flat map didn't draw its gates again after the move (the test's own move)");
      if (r.same !== 3 || r.after !== 3) throw new Error(`after a move of the 3D map, ${3 - r.same} of 3 gate pins were made again`);
      if (r.besideNow !== 2 || r.besideAfter !== 2) throw new Error("the two gates side by side lost their places after a move of the 3D map");
      if (!r.pop1) throw new Error("a gate's open notice closed when the 3D map was moved");
      if (!r.pop2) throw new Error("a tap on a gate right after a move of the 3D map opens nothing");
    }, 0);
    // 2 (rule 13). Zoomed out with Closures on, only the 60 pins nearest the middle were copied, riding-area names and
    // all: red "closed" pins were missing while Layers showed the switch on.
    await step(p, "mtbhunt", "Pass 5: every closed pin is on the zoomed-out 3D map, by itself or in a count pin", async () => {
      await view(C0[0], C0[1], 8, 0);
      await wait(1500);
      await page.evaluate(() => window.tf3dUnclutter && window.tf3dUnclutter());
      const r = await page.evaluate(() => {
        const map = window.tfLeaflet, L = window.L, gl = window.tf3dGl(), box = document.getElementById("map3d"), W = box.clientWidth, H = box.clientHeight, cr = box.getBoundingClientRect();
        const shows = (e) => { const cs = getComputedStyle(e); return cs.visibility !== "hidden" && cs.display !== "none"; };
        const copies = new Map([...box.querySelectorAll(".maplibregl-marker.tf-gen3d")].map((e) => [e.title, e]));
        const counts = [...box.querySelectorAll(".maplibregl-marker.tf-grp3d")].filter(shows).map((e) => { const q = e.getBoundingClientRect(); return [q.left + q.width / 2 - cr.left, q.top + q.height / 2 - cr.top]; });
        const out = { cl: 0, names: 0, red: 0, missing: [], placed: 0 };
        map.eachLayer((l) => {
          if (!(l instanceof L.Marker) || !l._icon) return;
          if (l._icon.classList.contains("ride-area")) { out.names++; return; }
          const pin = l._icon.querySelector(".cl-pin");
          if (!pin) return;
          out.cl++;
          const a = l.getLatLng(), q = gl.project([a.lng, a.lat]);
          if (!pin.classList.contains("bad") || q.x < 20 || q.y < 20 || q.x > W - 20 || q.y > H - 20) return;
          out.red++;
          const e = copies.get(l.options.title);
          if (!e || !(shows(e) || counts.some((c) => Math.hypot(c[0] - q.x, c[1] - q.y) < 70))) out.missing.push(l.options.title);
        });
        // (the pins MapLibre places on every frame of a turn: not the ones inside a count pin)
        out.placed = [...copies.values()].filter((e) => !e.tfLazy && !e.classList.contains("tf-off") && e.querySelector(".tf-pin")).length;
        return out;
      });
      // (the flat map leaves out a name that would sit on another: fewer than the 40 made up)
      if (r.cl < 250 || r.names < 15) throw new Error(`the test's map holds ${r.cl} closure pins and ${r.names} riding-area names (250 and 40 made up)`);
      if (r.red < 20) throw new Error(`the test's view holds only ${r.red} closed pins`);
      if (r.missing.length) throw new Error(`${r.missing.length} of ${r.red} closed pins in view aren't on the 3D map (${r.missing.slice(0, 3).join(", ")})`);
    }, 0);
    // 6. A tap on a riding area's name did nothing for 1 to 2 s, then flew (about 3 s in all): the hidden flat map flew
    // first and the 3D map only followed once it had stopped.
    await step(p, "mtbhunt", "Pass 5: a tap on a riding area's name flies the 3D map there at once", async () => {
      await view(HILLS.c[0] - 0.04, HILLS.c[1] - 0.03, 10, 0);
      await wait(600);
      const at = await page.evaluate((name) => {
        const el = [...document.querySelectorAll("#map3d .maplibregl-marker.tf-gen3d .ride-area span")].find((e) => e.textContent === name), mk = el && el.closest(".maplibregl-marker");
        if (!el || getComputedStyle(mk).visibility === "hidden") return null;
        const r = el.getBoundingClientRect(), g = window.tf3dGl(), t = (window.tfTest6 = { tap: 0, start: 0, end: 0 });
        document.addEventListener("click", () => { t.tap = performance.now(); }, { capture: true, once: true });
        g.once("movestart", () => { t.start = performance.now(); });
        g.on("moveend", () => { if (t.start && !t.end && !g.isMoving()) t.end = performance.now(); });
        return [r.left + r.width / 2, r.top + r.height / 2];
      }, HILLS.name);
      if (!at) throw new Error("the riding area's name isn't on the 3D map");
      await page.touchscreen.tap(at[0], at[1]);
      await page.waitForFunction(() => window.tfTest6.end, null, { timeout: 12_000 }).catch(() => {});
      const r = await page.evaluate((c) => { const t = window.tfTest6, g = window.tf3dGl(), m = g.getCenter(); return { ...t, far: Math.round(window.tfLeaflet.distance([m.lat, m.lng], c)), zoom: g.getZoom() }; }, HILLS.c);
      if (!r.tap) throw new Error("the tap didn't reach the riding area's name on the 3D map");
      if (!r.start) throw new Error("a tap on a riding area's name didn't move the 3D map");
      if (r.start - r.tap > 300) throw new Error(`the 3D map started moving ${((r.start - r.tap) / 1000).toFixed(1)} s after the tap on a riding area's name`);
      if (!r.end || r.end - r.tap > 2000) throw new Error(`the flight to a riding area took ${r.end ? ((r.end - r.tap) / 1000).toFixed(1) + " s" : "over 12 s"} (2 s at most)`);
      if (r.far > 1500 || r.zoom < 11.5) throw new Error(`the flight ended ${r.far} m from the riding area, at zoom ${r.zoom.toFixed(1)}`);
    }, 0);
    // Back on the flat map: its own pins show again, and no copy stays behind.
    // Found 2026-12-26 while fixing the closure pin step: the step below failed now and then here, with the flat map
    // still at the riding area a step before had flown to. A move of the 3D map by hand that ended within 1.3 s of a
    // flight (the guard after the flat map moved) never reached the flat map: its pins stayed drawn for the old place,
    // and the 2D button opened the flat map there.
    await step(p, "mtbhunt", "Pass 5: a drag of the 3D map let go just after a flight still moves the flat map", async () => {
      await view(50.1180, -122.9560, 12, 0);
      const far = await page.evaluate(async () => {
        const map = window.tfLeaflet, g = window.tf3dGl();
        map.setView([50.20, -122.90], 13, { animate: false });   // (the flat map moved: the 3D map flies there, 1.2 s)
        await new Promise((ok) => setTimeout(ok, 300));
        g.stop(); g.jumpTo({ center: [-122.9560, 50.1180], zoom: 12, pitch: 0, bearing: 0 }, { originalEvent: { type: "touchend" } });   // (a drag, let go)
        await new Promise((ok) => setTimeout(ok, 2600));
        return Math.round(map.distance(map.getCenter(), [50.1180, -122.9560]));
      });
      if (far > 500) throw new Error(`the flat map is ${(far / 1000).toFixed(1)} km from where the 3D map was dragged to`);
    }, 0);
    await step(p, "mtbhunt", "Pass 5: leaving the 3D map takes the copied pins with it", async () => {
      await view(50.1180, -122.9560, 12, 0);   // (back where the first closure pins are)
      await page.locator("#btn3d").first().click({ timeout: 8000 });
      await page.waitForFunction(() => !document.querySelector(".is3d"), null, { timeout: 15_000 });
      await wait(600);
      const left = await page.evaluate(() => document.querySelectorAll(".maplibregl-marker.tf-gen3d").length);
      if (left) throw new Error(`${left} copied pins stay after leaving the 3D map`);
      const s = await pins();
      if (!s.flatSeen) throw new Error("the flat map's closure pins don't show again after the 3D map");
    }, 0);
    await p.ctx.close();
  }

  // ---------- E10: a picked trail shows above its card, on the flat map and on the phones' own 3D map ----------
  // alex 2026-12-21 (iPhone, native 3D in MTB north of Whistler, screen recording with "I'm not seeing the arrow"):
  // tapped a trail low on the map, its card came up over it and the strip of map left above the card showed other
  // ground. The page counted a trail under the card as in view, and on a turned, tilted phone map the flat map's own
  // middle isn't where the trail ends up.
  {
    const MID = [(G[0] + G[6]) / 2, (G[1] + G[7]) / 2], LINE = [[G[0], G[1]], [G[2], G[3]], [G[4], G[5]], [G[6], G[7]]];
    // The trail's box on the screen and the card's top edge. cam: on a map looking from that spot, turned and tilted
    // (flat ground, MapLibre's field of view), instead of the flat map as it is.
    const where = (page, cam) => page.evaluate(([LINE, cam]) => {
      const m = window.tfLeaflet, R = Math.PI / 180, far = 1.5 * innerHeight;
      let top = 1e9, bottom = -1e9, left = 1e9, right = -1e9;
      for (const q of LINE) {
        let x, y;
        if (cam) {
          const z = cam.zoom + 1, c = m.project([cam.lat, cam.lon], z), at = m.project(q, z), vx = at.x - c.x, vy = at.y - c.y;
          const along = vx * Math.sin(cam.turn * R) - vy * Math.cos(cam.turn * R), side = vx * Math.cos(cam.turn * R) + vy * Math.sin(cam.turn * R);
          const k = far / (far + along * Math.sin(cam.tilt * R));
          x = innerWidth / 2 + side * k; y = innerHeight / 2 - along * Math.cos(cam.tilt * R) * k;
        } else { const at = m.latLngToContainerPoint(q); x = at.x; y = at.y; }
        top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
      }
      const d = document.getElementById("detail"), panel = document.getElementById("panel");
      return { top: Math.round(top), bottom: Math.round(bottom), left: Math.round(left), right: Math.round(right), w: innerWidth,
        card: d && !d.hidden ? d.innerText.slice(0, 40) : "", sheet: Math.round(panel.getBoundingClientRect().top) };
    }, [LINE, cam || null]);
    const inView = (s, on) => {
      if (!s.card.includes(TAGS.name)) throw new Error(`a tap on the trail opened no card for it${on}`);
      if (s.bottom > s.sheet - 10) throw new Error(`the picked trail is behind its card${on}: it reaches ${s.bottom} px down and the card starts at ${s.sheet} px`);
      if (s.top < 40 || s.left < 0 || s.right > s.w) throw new Error(`the picked trail is off the screen${on} (${s.left} to ${s.right} px across, from ${s.top} px down)`);
    };
    // What OpenStreetMap answers for the tapped spot: the made-up trail (this page's other requests stay as open() set them).
    const spot = (page) => page.route(/api\.openstreetmap\.org\/api\/0\.6\/map\.json/, (r) => {
      const els = [], nodes = [];
      for (let i = 0; i < G.length; i += 2) { nodes.push(WAY * 100 + i); els.push({ type: "node", id: WAY * 100 + i, lat: G[i], lon: G[i + 1] }); }
      els.push({ type: "way", id: WAY, nodes, tags: TAGS, version: 3, timestamp: "2024-05-01T00:00:00Z", user: "mapper", changeset: 1 });
      return json(r, { elements: els });
    });
    {
      const p = await open(), { page } = p;
      await spot(page);
      await step(p, "mtbhunt", "Pass 5: a trail tapped low on the map shows above its card", async () => {
        await load(page);
        await page.evaluate((MID) => { const m = window.tfLeaflet; m.setView(MID, 15, { animate: false }); m.panBy([0, -(600 - innerHeight / 2)], { animate: false }); }, MID);
        await page.waitForFunction(() => window.tfNav && window.tfNav.ways().length > 0, null, { timeout: 25_000 }).catch(() => { throw new Error("the made-up trail isn't on the map"); });
        await wait(1500);
        const at = await page.evaluate((MID) => { const q = window.tfLeaflet.latLngToContainerPoint(MID); return [q.x, q.y]; }, MID);
        await page.touchscreen.tap(at[0], at[1]);
        await page.waitForFunction(() => !document.getElementById("detail").hidden, null, { timeout: 15_000 }).catch(() => { throw new Error("a tap on the trail opened no card"); });
        await wait(1500);
        inView(await where(page), "");
        const z = await page.evaluate(() => window.tfLeaflet.getZoom());
        if (z < 15) throw new Error(`the tap zoomed the map out (15 to ${z}): the trail fits above its card as it was`);
      }, 0);
      // The coordinator saw it in alex's screenshot of 2026-12-22 (iPhone, flat map turned): the compass button's
      // needle sat squeezed against the top of its button, not in its middle.
      await step(p, "mtbhunt", "Pass 5: the compass needle sits in the middle of its button on a turned map", async () => {
        await page.evaluate(() => { const m = window.tfLeaflet; m.setBearing(-62); m.fire("rotateend"); });
        await wait(700);
        const r = await page.evaluate(() => {
          const a = document.querySelector(".rotate-ctl a"), s = a && a.querySelector("svg");
          if (!s || !a.getBoundingClientRect().width) return null;
          const A = a.getBoundingClientRect(), S = s.getBoundingClientRect();
          return { dx: Math.round(Math.abs(S.x + S.width / 2 - (A.x + A.width / 2))), dy: Math.round(Math.abs(S.y + S.height / 2 - (A.y + A.height / 2))) };
        });
        await page.evaluate(() => { const m = window.tfLeaflet; m.setBearing(0); m.fire("rotateend"); });
        if (!r) throw new Error("no compass button on a turned map");
        if (r.dx > 2 || r.dy > 2) throw new Error(`the compass needle is ${r.dx} px across and ${r.dy} px down from the middle of its button`);
      }, 0);
      await p.ctx.close();
    }
    // alex 2026-12-22 (iPhone, Blackcomb Bench Climb's card, "This is an uphill trail", then "double check all the
    // uphill trail"): a climbing trail drawn top to bottom on the map said 249 m down and 3 m up, and Go to trail led to
    // its top. The made-up trail as a climb, 300 m lower at its last point than at its first.
    {
      const p = await open(), { page } = p;
      await page.route("**/data/directions.json*", (r) => json(r, { v: 1, builtAt, ways: { [WAY]: ["climb", -1, "name", ""] } }));
      await page.route(/api\.open-meteo\.com\/v1\/elevation/, (r) => {
        const lats = (new URL(r.request().url()).searchParams.get("latitude") || "").split(",").map(Number);
        return json(r, { elevation: lats.map((lat) => Math.round(1000 - (lat - G[0]) / (G[6] - G[0]) * 300)) });
      });
      await step(p, "mtbhunt", "Pass 5: a climbing trail drawn top to bottom reads as a climb, and Go to trail leads to its bottom", async () => {
        await load(page);
        await page.evaluate(() => { window.tfLeaflet.setView([50.1315, -122.987], 15, { animate: false }); });
        await page.evaluate(([id, name]) => window.tfShowFound({ type: "w", items: [{ id }], name }), [WAY, TAGS.name]);
        await page.waitForFunction(() => /\d/.test((document.getElementById("fUp") || {}).textContent || "") && /Route from/.test((document.getElementById("goNote") || {}).textContent || ""), null, { timeout: 25_000 })
          .catch(() => { throw new Error("the card's up and down numbers didn't come"); });
        const r = await page.evaluate(() => ({ chip: (document.getElementById("dirChip") || {}).textContent || "", up: parseInt(document.getElementById("fUp").textContent.replace(/\D/g, ""), 10), down: parseInt(document.getElementById("fDown").textContent.replace(/\D/g, ""), 10),
          note: document.getElementById("goNote").textContent, href: document.getElementById("goBtn").href }));
        if (!/Climb/.test(r.chip)) throw new Error(`the made-up trail isn't a climb on its card ("${r.chip}")`);
        if (!(r.up > 250 && r.down < 30)) throw new Error(`a climbing trail's card says ${r.down} m down and ${r.up} m up`);
        if (!/bottom of the trail \(700 m\)/.test(r.note)) throw new Error(`Go to trail on a climbing trail says "${r.note}"`);
        if (!r.href.includes(`destination=${G[6].toFixed(5)},${G[7].toFixed(5)}`)) throw new Error(`Go to trail on a climbing trail doesn't lead to its low end (${r.href.split("destination=")[1]})`);
      }, 0);
      // alex 2026-12-22 ("I'm not seeing the arrow" on a climb the day before, then "add it to the arrow", and "Search and
      // add arrows" on the card): a climbing trail with no one-way tag had no arrow on the map. It gets open arrows
      // (white inside, the trail's colour round them) pointing up it: here from its last point to its first.
      await step(p, "mtbhunt", "Pass 5: a climbing trail with no one-way tag has open arrows pointing up it", async () => {
        await page.waitForFunction(() => document.querySelector(".oneway-arrow svg path[data-climb]"), null, { timeout: 15_000 }).catch(() => { throw new Error("no arrow on a climbing trail that has no one-way tag"); });
        const r = await page.evaluate((G) => {
          const m = window.tfLeaflet, a = m.latLngToContainerPoint([G[0], G[1]]), b = m.latLngToContainerPoint([G[6], G[7]]), up = [a.x - b.x, a.y - b.y];
          const arrows = [...document.querySelectorAll(".oneway-arrow svg")].filter((s) => s.querySelector("path[data-climb]"));
          const dots = arrows.map((s) => { const d = +(/rotate\((-?\d+)deg\)/.exec(s.getAttribute("style")) || [0, 0])[1] * Math.PI / 180; return Math.cos(d) * up[0] + Math.sin(d) * up[1]; });
          const path = arrows[0].querySelector("path");
          return { n: arrows.length, down: dots.filter((d) => d <= 0).length, fill: path.getAttribute("fill"), edge: path.getAttribute("stroke") };
        }, G);
        if (r.down) throw new Error(`${r.down} of ${r.n} arrows on a climbing trail point down it`);
        if (r.fill !== "#ffffff" || !/^#[0-9a-f]{6}$/i.test(r.edge) || /^#f{6}$/i.test(r.edge)) throw new Error(`a climbing trail's arrow isn't open, white inside and the trail's colour round it (${r.fill}, ${r.edge})`);
      }, 0);
      await p.ctx.close();
    }
    if (h.appStandIn && h.iosKeys) {
      const p = await open(), { page } = p;
      await spot(page);
      // (the stand-in for the app picks Skiing: Mountain biking again, in the same script so the order is sure)
      await p.ctx.addInitScript(`(${h.appStandIn})(${JSON.stringify({ platform: "ios", keys: [...(await h.iosKeys())], admin: true, photos: "sharp" })}); try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); } catch {}`);
      await step(p, "mtbhunt", "Pass 5: on a turned, tilted phone map a tapped trail shows above its card", async () => {
        await load(page);
        await page.evaluate((MID) => { window.tfLeaflet.setView(MID, 15, { animate: false }); }, MID);
        await page.waitForFunction(() => window.tfNav && window.tfNav.ways().length > 0 && window.tfNative, null, { timeout: 25_000 }).catch(() => { throw new Error("the made-up trail isn't on the map"); });
        await page.locator("#btn3d").first().click({ timeout: 8000 });
        await page.waitForFunction(() => window.__tm && window.__tm.opens.some((o) => o.under), null, { timeout: 15_000 }).catch(() => { throw new Error("the phone's own map didn't open under the page"); });
        // (half-way round: the flat map under it, north up, has the trail in its own middle already)
        for (const [turn, tilt] of [[150, 60], [-70, 65], [180, 0], [0, 0]]) {
          // The phone's map as a person left it (turned, tilted), then their tap on the trail, low on the screen.
          await page.evaluate(([MID, turn, tilt]) => window.__tm.fire("moved", { lat: MID[0], lon: MID[1], zoom: 14, bearing: turn, pitch: tilt }), [MID, turn, tilt]);
          await wait(1200);
          await page.evaluate((MID) => { window.__tm.layers.length = 0; window.__tm.fire("tap", { tapLat: MID[0], tapLon: MID[1], x: innerWidth / 2, y: 600, open: -1 }); }, MID);
          await page.waitForFunction(() => !document.getElementById("detail").hidden, null, { timeout: 15_000 }).catch(() => { throw new Error("a tap on the trail on the phone's map opened no card"); });
          await wait(1500);
          const cam = await page.evaluate(() => { const c = window.__tm.layers.filter((l) => l.key === "under").map((l) => { try { return JSON.parse(l.data).cam; } catch { return null; } }).filter(Boolean); return c[c.length - 1] || null; });
          const on = ` on the phone's map turned ${turn}° and tilted ${tilt}°`;
          if (!cam) throw new Error(`the phone's map wasn't moved to the picked trail${on}`);
          inView(await where(page, { ...cam, turn, tilt }), on);
          if (cam.zoom !== 14) throw new Error(`the tap changed the zoom${on} (14 to ${cam.zoom}): the trail fits above its card as it was`);
          // (the card closed and the sheet back down, so the next tap low on the screen is on the map again)
          await page.evaluate(() => { const b = document.getElementById("detailBack"); if (b && !document.getElementById("detail").hidden) b.click(); if (window.tfSnapTo) window.tfSnapTo("peek"); });
          await wait(600);
        }
      }, 0);
      // alex's recording 2026-12-29 (iPhone, MTB 3D): two compasses, the phone's own map's at the top right and the page's
      // under the Sport button, which turned only the flat map hidden there. The page's shows on its own flat map only.
      await step(p, "mtbhunt", "One compass over the phone's own 3D map, in every sport", async () => {
        const shown = () => { const c = document.querySelector(".rotate-ctl"); return !!c && c.getBoundingClientRect().width > 0; };
        await load(page);
        await page.waitForFunction(() => window.tfNative && window.tfLeaflet.compass, null, { timeout: 25_000 });
        await page.locator("#btn3d").first().click({ timeout: 8000 });
        const bad = [];
        for (const s of ["mtb", "ski", "hunt", "fish", "moto", "hike"]) {
          await page.evaluate((s) => { const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, s);
          // Some switches close the phone's map and open it again: the flat map between the two shows its own compass, rightly.
          // So the phone's map must be there in the same look as the compass, 1 s after the switch began (2026-12-30: "hike").
          await wait(1000);
          const got = await page.waitForFunction(() => {
            if (!document.documentElement.classList.contains("tf-under")) return null;
            const m = window.tfLeaflet; m.setBearing(-62); m.fire("rotateend");
            const c = document.querySelector(".rotate-ctl"); return c && c.getBoundingClientRect().width > 0 ? "two" : "one";
          }, null, { timeout: 15_000 }).then((h) => h.jsonValue(), () => { throw new Error(`the phone's own map isn't under the page in ${s}`); });
          if (got === "two") bad.push(s);
        }
        if (bad.length) throw new Error(`the page's compass shows over the phone's own map, which has its own (${bad.join(", ")})`);
        await page.evaluate(() => window.__tm.fire("closed", { lat: 50.1, lon: -122.9, zoom: 13, bearing: 62 }));
        await page.waitForFunction(() => !document.documentElement.classList.contains("tf-under"), null, { timeout: 5000 });
        if (!(await page.evaluate(shown))) throw new Error("no compass on the turned flat map once the phone's own map is closed");
      }, 0);
      await p.ctx.close();
    }
    // The website's 3D map at computer size showed two the same way: MapLibre's in its zoom box and the page's.
    {
      const p = await phone({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block", locale: "en-CA" }), { page } = p;
      await page.addInitScript(() => { try { localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:sport", JSON.stringify("mtb")); } catch {} });
      // A park the resort's own list places (data/lift-parks.json), as the nightly file had it: the middle of the resort.
      await page.route("**/ca/bike-parks.json", (r) => json(r, { v: 1, builtAt, places: [
        { id: "w1", k: "park", p: "bc", c: [50.44153, -116.21298], b: [50.42608, -116.24775, 50.45697, -116.17822], t: { name: "Panorama Mountain Resort" }, lift: "yes" },
        // (its point over 3 km from the list's: still the same resort, not a second pin)
        { id: "w2", k: "park", p: "bc", c: [50.95, -118.11], b: [50.94816, -118.16595, 50.98949, -118.0891], t: { name: "Revelstoke Mountain Resort" }, lift: "yes" }] }));
      await step(p, "mtbhunt", "One compass on the website's 3D map, and a bike park's pin at its trails", async () => {
        await load(page);
        const at = await page.evaluate(() => window.tfBikeParks.list().then((l) => l.find((x) => x.t.name === "Panorama Mountain Resort").c));
        if (Math.abs(at[0] - 50.4585) > 0.002 || Math.abs(at[1] + 116.2387) > 0.002) throw new Error(`Panorama's bike park pin is at ${at.join(", ")}, not at its bike trails`);
        const rev = await page.evaluate(() => window.tfBikeParks.list().then((l) => l.filter((x) => /Revelstoke/.test(x.t.name)).length));
        if (rev !== 1) throw new Error(`Revelstoke has ${rev} bike park pins`);
        await page.locator("#btn3d").first().click({ timeout: 8000 });
        await page.waitForSelector("#map.is3d .maplibregl-ctrl-zoom-in", { timeout: 30_000 });
        const one = async (when, want) => {
          const n = await page.evaluate(() => [...document.querySelectorAll(".rotate-ctl, .maplibregl-ctrl-compass")].filter((e) => e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== "hidden").map((e) => (e.matches(".rotate-ctl") ? "the page's" : "the 3D map's")));
          if (n.join() !== want) throw new Error(`compasses on the website's 3D map${when}: ${n.join(" and ") || "none"} (expected ${want})`);
        };
        await one("", "the 3D map's");
        await page.setViewportSize({ width: 700, height: 900 });
        await one(" in a narrow window", "the 3D map's");
        await page.evaluate(() => document.querySelector(".app").classList.add("riding"));
        await one(" while recording", "the page's");
      }, 0);
      await p.ctx.close();
    }
  }
}
