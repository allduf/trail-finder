// Adventure moto bug hunt, pass 5 (alex's Friday burn, 2026-12-25): the checks that need the real page.
// Called by scripts/phone-test.mjs with its own helpers: adv5Check({ phone, step, SITE, wait, SPORTS }).
// What this hunt found (V ids of the ADV bug hunt report), each step below failing before its fix:
//  - V1 a plan undone while it was looked up left "Finding the roads…" on the card for good.
//  - V2 a closed area first crossed on a highway, then on its dirt road, was passed as clear.
//  - V3 a closure made of several separate parts only counted in its first one.
//  - V4 an out and back passed each gas station once: the way home read as one long gap with no gas.
//  - V5 on the way home of an out and back, the ride bar gave the next gas of the way out.
//  - V6 a route planned for another day (Leaving) read today's dated closures.
//  - V7 the 10-minute check never read the wildfires again.
//  - V8, V9 a plan still on its way could replace the next one, or give it its name.
//  - V10 Day ride's loops stayed on the map in the other sports.
//  - V22 My adventure rides stayed on "Loading…" for every recorded ride.
//  - V12 rain on a ride past midnight UTC (4 or 5 PM in BC) stopped at midnight.
//  - V16 the route card said every province's 511 was read on a route in the Northwest Territories.
//  - V17 Moto recordings dropped points over 120 km/h.
//  - V19, V20 a group ride sent an old position as a new one, and showed as shared after its time ran out.
//  - V23 the plan bar's Done button sat lower than its Undo button.
//  - V21 a rider report too old to post was dropped without a word.
// Places, roads and closures are made up; the route server, the gas list and the closures are stubbed.

// The route server's line format (polyline, 6 decimals).
const encode6 = (pts) => {
  let out = "", la = 0, lo = 0;
  const enc = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [a, b] of pts) { const A = Math.round(a * 1e6), B = Math.round(b * 1e6); out += enc(A - la) + enc(B - lo); la = A; lo = B; }
  return out;
};
const LAT = 51.5, KM = 1 / (111.195 * Math.cos((LAT * Math.PI) / 180));   // 1 km of longitude at LAT
const at = (km) => [LAT, +(-120 + km * KM).toFixed(6)];                    // a point km east of the start
const GAS = { list: [[at(10)[0], at(10)[1], "Test Gas A"], [at(40)[0], at(40)[1], "Test Gas B"]] };

export async function adv5Check(h) {
  const { phone, SITE, wait, SPORTS } = h;
  if (!SPORTS.includes("moto")) return;
  const p = await phone(), { page } = p;
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  const asked = { rain: [], delay: 0 };
  await page.route("**/ca/moto/fuel.json*", (r) => json(r, GAS));
  // A straight line between the points asked for, after asked.delay ms.
  await page.route(/valhalla1\.openstreetmap\.de\/route/, async (r) => {
    const locs = JSON.parse(r.request().postData()).locations.map((x) => [x.lat, x.lon]), ms = asked.delay;
    const km = locs.slice(1).reduce((s, q, i) => s + Math.abs(q[1] - locs[i][1]) / KM, 0);
    if (ms) await wait(ms);
    await json(r, { trip: { summary: { length: km, time: km * 60, has_ferry: false }, legs: [{ shape: encode6(locs), maneuvers: [{ type: 1, instruction: "Go.", length: km, begin_shape_index: 0, end_shape_index: locs.length - 1 }] }] } }).catch(() => {});
  });
  await page.route(/open-meteo\.com/, (r) => {
    const u = new URL(r.request().url()), a = u.searchParams.get("start_date"), z = u.searchParams.get("end_date");
    if (!a || !u.searchParams.get("hourly")) return r.abort();
    asked.rain.push([a, z]);
    const time = []; for (let t = Date.parse(a + "T00:00Z") / 1000; t < Date.parse(z + "T00:00Z") / 1000 + 86400; t += 3600) time.push(t);
    return json(r, { hourly: { time, temperature_2m: time.map(() => 10), precipitation: time.map(() => 1) } });
  });
  let ready = false;
  // A plan brings its card up in the panel. Back to the top with the sheet down, as after a tap on the map: scrolled, the
  // buttons under the sheet's own heading read as covered (nobody sees them there).
  const step = (q, sport, name, fn, settle) => h.step(q, sport, name, async () => {
    try { await fn(); } finally { await q.page.evaluate(() => { const el = document.getElementById("panel"); if (el) el.scrollTop = 0; }).catch(() => {}); }
  }, settle);
  await step(p, "advhunt5", "Adventure moto bug hunt 5: open", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { const el = document.getElementById("sport"); el.value = "moto"; el.dispatchEvent(new Event("change")); });
    await page.waitForFunction(() => window.tfMoto && window.tfMoto.trip && window.tfMoto.trip.closuresOf && window.tfHunt && window.tfHunt.areasIn && window.tfNav && window.tfMotoDay && window.tfLive && window.tfMoto.trip.fuelReady(), null, { timeout: 30_000 });
    // The closures the checks below give: window.__areas (as the hunting outlines come) and window.__fires.
    await page.evaluate(() => {
      window.__areas = []; window.__fires = []; window.__fireAsks = 0;
      window.tfHunt.areasIn = async () => window.__areas;
      window.tfNav.roadsAlong = async () => [];
      window.tfNav.firesNow = async () => { window.__fireAsks++; return window.__fires; };
      window.tfRiskOk = async () => true;
    });
    ready = true;
  }, 300);
  if (!ready) { await p.ctx.close(); return; }

  // A 60 km line east, a point every 500 m: pavement, but dirt from km 30 to 40.
  const LINE = Array.from({ length: 121 }, (_, i) => at(i / 2));
  const EDGES = [[0, 60, false], [60, 80, true], [80, 120, false]].map(([a, b, dirt]) => ({ begin_shape_index: a, end_shape_index: b, length: (b - a) / 2, unpaved: dirt, surface: dirt ? "gravel" : "paved_smooth", use: "road", road_class: "secondary", speed: 60, names: ["Test Road"] }));
  const box = (a, b) => [LAT - 0.02, at(a)[1], LAT + 0.02, at(a)[1], LAT + 0.02, at(b)[1], LAT - 0.02, at(b)[1], LAT - 0.02, at(a)[1]];
  const far = [40, -100, 40.1, -100, 40.1, -99.9, 40, -100];
  // Each check gets its own line (moved a hair): what covers a line's box is kept for the visit.
  let moved = 0;
  const closures = (areas, fires = [], when = null) => page.evaluate(async ([line, edges, areas, fires, when]) => {
    window.__areas = areas; window.__fires = fires;
    const c = await window.tfMoto.trip.closuresOf({ line, edges, km: 60, time: 3600, pts: [line[0], line[line.length - 1]] }, [], ...(when ? [new Date(when)] : []));
    return c.items.map((x) => ({ type: x.type, stop: !!x.stop, label: x.label, a: x.a }));
  }, [LINE.map((q) => [q[0] + ++moved * 1e-7, q[1]]), EDGES, areas, fires, when]);
  const mv = (n, g, d = "Closed Year Round") => ({ k: "mvpr", n, t: "Motor Vehicle Closed Area", d, g });

  await step(p, "advhunt5", "Adventure moto bug hunt 5: a closed area counts on its dirt road after a highway, and in each of its parts", async () => {
    const bad = [];
    const one = await closures([mv("Test Closure", [box(20, 45)])]);
    const hit = one.find((x) => x.type === "area");
    if (!hit || !hit.stop) bad.push("a route that enters a closed area on a highway, then takes a dirt road in it, isn't stopped");
    else if (hit.a < 59 || hit.a > 62) bad.push(`the closure shows at point ${hit.a} of the line, not where the dirt starts (60)`);
    const two = await closures([mv("Test Parts", [far, box(32, 38)])]);
    if (!two.some((x) => x.type === "area" && x.stop)) bad.push("a closure's second part doesn't count");
    const hole = await closures([mv("Test Hole", [box(20, 45), box(25, 42)])]);
    if (hole.some((x) => x.type === "area")) bad.push("dirt in an area's hole reads as closed");
    const paved = await closures([mv("Test Highway", [box(5, 20)])]);
    if (paved.some((x) => x.type === "area")) bad.push("a public highway through the area reads as closed");
    const ll = (g) => { const o = []; for (let i = 0; i < g.length; i += 2) o.push([g[i], g[i + 1]]); return o; };
    const fire = await closures([], [{ what: "perim", label: "Fire perimeter", n: "Test Fire", rings: [ll(far), ll(box(20, 45))] }]);
    const f = fire.find((x) => x.type === "fire");
    if (!f || !f.stop) bad.push("a fire crossed on a highway first, then on dirt, isn't a closure");
    const fp = (await closures([], [{ what: "perim", label: "Fire perimeter", n: "Test Fire", rings: [ll(box(5, 20))] }])).find((x) => x.type === "fire");
    if (!fp || fp.stop || !/highway through it/.test(fp.label)) bad.push("a fire crossed on a highway only lost its warning");
    if (bad.length) throw new Error(bad.join("; "));
  }, 200);

  await step(p, "advhunt5", "Adventure moto bug hunt 5: dated closures are read for the day you leave", async () => {
    const a = [mv("Test Season", [box(20, 45)], "Closed September 1 to September 30")];
    if (!(await closures(a, [], "2026-09-15T12:00:00")).some((x) => x.type === "area")) throw new Error("a closure of September doesn't count on September 15");
    if ((await closures(a, [], "2026-10-15T12:00:00")).some((x) => x.type === "area")) throw new Error("a closure of September counts on October 15");
  }, 200);

  await step(p, "advhunt5", "Adventure moto bug hunt 5: the gas of an out and back, both ways", async () => {
    // Out 60 km, home the same way: gas at km 10 and 40, so also at km 80 and 110. The longest stretch is 40 km.
    const r = await page.evaluate((line) => { const f = window.tfMoto.trip.fuelPlan([...line, ...line.slice(0, -1).reverse()]); return { km: f.stops.map((s) => Math.round(s.km)), longest: Math.round(f.longest), n: (f.stations || []).length }; }, LINE);
    if (r.km.join() !== "10,40,80,110") throw new Error(`gas on the out and back at km ${r.km.join(", ")}, not 10, 40, 80 and 110`);
    if (r.longest !== 40 || r.n !== 2) throw new Error(`longest gap ${r.longest} km, ${r.n} stations (40 km and 2 expected)`);
  }, 200);

  const plan = async (kms) => {
    await page.evaluate((pts) => { const T = window.tfMoto.trip; T.planFrom(null); pts.forEach((q) => T.addPoint(q)); }, kms.map(at));
    await page.waitForFunction((km) => { const r = window.tfMoto.trip.routeNow(); return r && !r.checking && Math.abs(r.km - km) < 1; }, kms.slice(1).reduce((s, k, i) => s + Math.abs(k - kms[i]), 0), { timeout: 15_000 });
  };
  await step(p, "advhunt5", "Adventure moto bug hunt 5: on the way home the ride bar gives the gas ahead", async () => {
    await plan([0, 60, 0]);
    const say = await page.evaluate((pts) => {
      const keep = window.tfRide; window.tfRide = { ...keep, riding: () => true };
      try { return pts.map((q) => window.tfMoto.rideInfo(q, 20, 10).sub.replace(/<[^>]+>/g, "")); } finally { window.tfRide = keep; }
    }, [0, 20, 19.7, 20, 59.9, 60, 59.7, 50, 20].map(at));
    if (!/Test Gas B 20(\.\d)? km on the route/.test(say[1])) throw new Error(`at km 20 on the way out the bar reads "${say[1]}"`);
    if (!/Test Gas B 20(\.\d)? km on the route/.test(say[3])) throw new Error(`back 300 m and on again on the way out, the bar reads "${say[3]}"`);
    if (!/Test Gas B 10(\.\d)? km on the route/.test(say[7])) throw new Error(`10 km before Test Gas B on the way home the bar reads "${say[7]}"`);
    if (!/Test Gas A 10(\.\d)? km on the route/.test(say[8])) throw new Error(`10 km before Test Gas A on the way home the bar reads "${say[8]}"`);
  }, 200);

  await step(p, "advhunt5", "Adventure moto bug hunt 5: a plan undone while it's looked up leaves no \"Finding the roads\"", async () => {
    asked.delay = 1500;
    await page.evaluate((pts) => { const T = window.tfMoto.trip; T.planFrom(null); pts.forEach((q) => T.addPoint(q)); }, [0, 30].map(at));
    await page.waitForFunction(() => /Finding the roads|checking closures/.test(document.getElementById("mtRoute").textContent), null, { timeout: 5000 });
    // The plan bar's Undo and Done on one line (Done sat 7 px low: index.html's ".go" margin).
    const off = await page.evaluate(() => { const m = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return b.top + b.height / 2; }; return Math.abs(m("mtPlanUndo") - m("mtPlanDone")); });
    await page.evaluate(() => document.getElementById("mtPlanUndo").click());
    await wait(2200);
    asked.delay = 0;
    const t = await page.evaluate(() => document.getElementById("mtRoute").textContent.replace(/\s+/g, " "));
    if (/Finding the roads|checking closures/.test(t)) throw new Error("one point left, and the card still says it is finding the roads");
    if (off > 2) throw new Error(`the plan bar's Done button sits ${Math.round(off)} px off its Undo button`);
  }, 200);

  await step(p, "advhunt5", "Adventure moto bug hunt 5: a plan on its way doesn't replace or name the next one", async () => {
    asked.delay = 1500;
    await page.evaluate(([a, b, c]) => {
      const T = window.tfMoto.trip;
      T.planFrom(null); T.addPoint(a); T.addPoint(b);
      setTimeout(() => T.planFrom(c), 600);   // a new start picked while the route is looked up
    }, [0, 30, 50].map(at));
    await wait(2800);
    const r = await page.evaluate(() => { const x = window.tfMoto.trip.routeNow(); return { route: !!x, n: window.tfMoto.trip.planNow().pts.length }; });
    if (r.route || r.n !== 1) throw new Error("the plan before came back over the new start");
    // A trip planned again, then a saved route opened before its line came: the saved one keeps its name.
    const name = await page.evaluate(async ([a, b, shape]) => {
      const T = window.tfMoto.trip;
      T.planLine([a, b], "Test trip");
      await new Promise((ok) => setTimeout(ok, 400));
      T.openRoute({ id: "x", name: "Test saved", pts: [a, b], line: shape, km: 30, time: 1800, style: "mix", parts: [] });
      await new Promise((ok) => setTimeout(ok, 2200));
      return T.routeNow() && T.routeNow().name;
    }, [...[0, 30].map(at), encode6([0, 15, 30].map(at))]);
    asked.delay = 0;
    if (name !== "Test saved") throw new Error(`the saved route is now named "${name}"`);
  }, 200);

  await step(p, "advhunt5", "Adventure moto bug hunt 5: the 10-minute check reads the wildfires again", async () => {
    const src = await page.evaluate(() => fetch("moto.js", { cache: "no-store" }).then((r) => r.text()));
    if (!/liveCache\.clear\(\);\s*await freshFires\(\)/.test(src)) throw new Error("the 10-minute check doesn't ask for the wildfires again");
    const html = await page.evaluate(() => fetch("index.html", { cache: "no-store" }).then((r) => r.text()));
    if (!/firesNow: ?\(again\)/.test(html)) throw new Error("firesNow can't be asked to read its files again");
    await plan([0, 30]);
    const r = await page.evaluate(async () => {
      const T = window.tfMoto.trip, r = T.routeNow(), n = window.__fireAsks;
      await T.closuresOf(r, r.pts); const kept = window.__fireAsks === n;
      window.__fires = [{ what: "perim", label: "Fire perimeter", n: "New fire", rings: [[[51.4, -119.9], [51.6, -119.9], [51.6, -119.7], [51.4, -119.7], [51.4, -119.9]]] }];
      await T.freshFires();
      const c = await T.closuresOf(r, r.pts);
      window.__fires = [];
      return { kept, fire: c.items.some((x) => x.type === "fire") };
    });
    if (!r.kept) throw new Error("the wildfires are downloaded at each check (they should come once, then every 10 minutes)");
    if (!r.fire) throw new Error("a fire started since the route was planned doesn't show after the 10-minute check");
  }, 200);

  await step(p, "advhunt5", "Adventure moto bug hunt 5: a route in the Northwest Territories says its road list isn't read", async () => {
    const t = await page.evaluate(async () => {
      const T = window.tfMoto.trip;
      T.provOf(62.4, -114.4);
      for (let i = 0; i < 40 && T.provOf(62.4, -114.4) !== "nt"; i++) await new Promise((ok) => setTimeout(ok, 100));
      const c = { items: [], failed: [], old511: 0, missed511: [], at: Date.now() }, txt = (line) => { const d = document.createElement("div"); d.innerHTML = window.tfMoto.closuresTest(c, line); return d.textContent; };
      return { nt: txt([[62.4, -114.6], [62.5, -114.4]]), bc: txt([[51.5, -120.3], [51.5, -120]]) };
    });
    if (!/Not read by the 511 list: Drive NWT/.test(t.nt)) throw new Error("the card doesn't say the Northwest Territories' road list isn't read");
    if (/Drive NWT/.test(t.bc)) throw new Error("a BC route's card names the Northwest Territories");
  }, 200);

  await step(p, "advhunt5", "Adventure moto bug hunt 5: My adventure rides lists a recorded ride, with its rain past midnight UTC", async () => {
    // A ride from 22:00 to 03:00 UTC (2 PM to 7 PM in BC), 1 mm an hour.
    const start = Date.parse(new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10) + "T22:00:00Z");
    await page.evaluate(async ([start, line]) => {
      localStorage.setItem("tf:motoRideWx", "{}");
      const db = await new Promise((ok, no) => { const r = indexedDB.open("trail-finder-rides", 1); r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("rides", { keyPath: "id" }); d.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId"); d.createObjectStore("current", { keyPath: "id" }); }; r.onsuccess = () => ok(r.result); r.onerror = no; });
      const n = line.length, points = line.map((q, i) => [q[0], q[1], null, start + (i * 5 * 3600e3) / (n - 1), 5]);
      await new Promise((ok) => { const t = db.transaction("rides", "readwrite"); t.objectStore("rides").put({ id: "v12", sport: "moto", title: "Test evening ride", start, end: start + 5 * 3600e3, points }); t.oncomplete = ok; });
      db.close();
      window.tfMoto.openLog();
    }, [start, LINE]);
    await page.waitForFunction(() => /mm rain/.test((document.getElementById("mtLog") || {}).textContent || ""), null, { timeout: 15_000 }).catch(() => {});
    const t = await page.evaluate(() => document.getElementById("mtLog").textContent.replace(/\s+/g, " "));
    await page.evaluate(() => { const r = indexedDB.open("trail-finder-rides", 1); r.onsuccess = () => { const t = r.result.transaction("rides", "readwrite"); t.objectStore("rides").delete("v12"); t.oncomplete = () => r.result.close(); }; document.querySelector("#mtLog .mt-x").click(); });
    if (!/Test evening ride/.test(t)) throw new Error("My adventure rides doesn't list a recorded ride");
    if (!/, 5 mm rain/.test(t)) throw new Error(`5 hours at 1 mm an hour read "${(t.match(/[\d.]+ mm rain/) || ["no rain"])[0]}"`);
  }, 200);

  await step(p, "advhunt5", "Adventure moto bug hunt 5: recording, spoken turns and old rider reports", async () => {
    const [nav, rep, day] = await page.evaluate(() => Promise.all(["navigate.js", "road-reports.js", "moto-day.js"].map((f) => fetch(f, { cache: "no-store" }).then((r) => r.text()))));
    const bad = [];
    if (!/STATS\.maxMs\(rec\.sport\)/.test(nav) || !(await page.evaluate(() => window.tfRideStats && window.tfRideStats.maxMs && window.tfRideStats.maxMs("moto") > 50 && window.tfRideStats.maxMs("mtb") === 33))) bad.push("a Moto recording drops the points over 120 km/h");
    if (!/preM ?= ?road ?&& ?gap ?> ?800 ?\? ?500/.test(nav)) bad.push("with the phone locked, a moto route's turns are said only 200 m ahead");
    if (!/Math\.min\(k\.days, ?2\) ?\* ?DAY\) ?\{[^}]*lost\+\+/.test(rep)) bad.push("a rider report too old to post is dropped without a word");
    if (!/style: ?loopSt/.test(day)) bad.push("Day ride opens a loop with the roads picked now, not the ones it was found for");
    if (bad.length) throw new Error(bad.join("; "));
  }, 200);

  await step(p, "advhunt5", "Adventure moto bug hunt 5: Day ride's loops leave the map with Moto and come back with it", async () => {
    const r = await page.evaluate(async (line) => {
      const sport = async (v) => { const el = document.getElementById("sport"); el.value = v; el.dispatchEvent(new Event("change")); await new Promise((ok) => setTimeout(ok, 700)); };
      const on = () => { let n = 0; window.tfLeaflet.eachLayer((l) => { if (l.options && l.options.color === "#123456") n++; }); return n; };
      window.tfMotoDay.drawTest([{ r: { line }, stops: [], col: "#123456" }]);
      const a = on(); await sport("hike"); const b = on();
      window.tfMotoDay.drawTest([{ r: { line }, stops: [], col: "#123456" }]);   // a search that ends in the other sport
      const c = on(); await sport("moto"); const d = on();
      window.tfMotoDay.close();
      return { a, b, c, d, e: on() };
    }, LINE);
    if (r.a !== 1 || r.b || r.c || r.d !== 1 || r.e) throw new Error(`loops on the map: Moto ${r.a}, Hiking ${r.b}, drawn while in Hiking ${r.c}, back in Moto ${r.d}, closed ${r.e}`);
  }, 200);
  await p.ctx.close();

  // Group ride: positions sent, with the server and the phone's clock stubbed.
  const q = await phone(), pg = q.page;
  // Like the real server, it leaves out a position within 5 s of the last it kept (supabase/live-share-2.sql). sent: every
  // position the app sent; kept: what friends see; slow: how long the answer takes.
  const sent = []; let kept = null, slow = 0;
  await pg.route(/\/rest\/v1\/rpc\/live_/, (r) => { const f = r.request().url().split("/").pop(); if (f !== "live_put") return json(r, []); const d = JSON.parse(r.request().postData()), ok = !kept || Date.now() - kept.at >= 5000; sent.push(d); if (ok) kept = { at: Date.now(), lat: d.p_lat }; return wait(slow).then(() => json(r, ok)); });
  await pg.addInitScript(() => {
    window.__gps = [];
    // On the prototype: WebKit went back to its own geolocation when only navigator's was replaced (first CI run).
    Object.assign(Geolocation.prototype, { getCurrentPosition(ok) { window.__gps.push(ok); }, watchPosition: () => 1, clearWatch: () => {} });
    window.__skew = 0; const now = Date.now.bind(Date); Date.now = () => now() + window.__skew;
  });
  await step(q, "advhunt5", "Group ride: an old position isn't sent as a new one, and a share ends at its time", async () => {
    await pg.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await pg.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await pg.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await pg.keyboard.press("Escape").catch(() => {});
    await pg.evaluate(() => { const el = document.getElementById("sport"); el.value = "moto"; el.dispatchEvent(new Event("change")); });
    await pg.waitForFunction(() => window.tfLive && window.tfLive.open, null, { timeout: 20_000 });
    await pg.evaluate(() => window.tfLive.open());
    await pg.waitForSelector("#lvName", { timeout: 8000 });
    await pg.fill("#lvName", "Tester");
    await pg.evaluate(() => { ([...document.querySelectorAll('[data-a="start"]')].find((x) => !x.dataset.grp) || document.querySelector('[data-a="start"]')).click(); });
    const fix = (lat) => pg.evaluate((lat) => window.dispatchEvent(new CustomEvent("tf:you", { detail: { lat, lon: -122.9, acc: 5 } })), lat);
    await fix(50.1); await wait(500);
    if (!sent.length) throw new Error("the first position isn't sent");
    const n = sent.length;
    await pg.evaluate(() => { window.__skew += 40 * 60000; window.__gps.length = 0; window.dispatchEvent(new CustomEvent("tf:sport")); });
    await wait(500);
    if (sent.length > n) throw new Error("a position 40 minutes old is sent as the rider's position now");
    if (!(await pg.evaluate(() => window.__gps.length))) throw new Error("with an old position, no new one is asked for");
    await pg.evaluate(() => window.__gps.splice(0).forEach((ok) => ok({ coords: { latitude: 50.2, longitude: -122.9, accuracy: 5, speed: null }, timestamp: Date.now() })));
    for (let i = 0; i < 40 && sent[sent.length - 1].p_lat !== 50.2; i++) await wait(100);
    if (sent[sent.length - 1].p_lat !== 50.2) throw new Error("the new position isn't sent once it comes");
    // On a weak signal (the answer takes 1.5 s), one that comes while the last is still on its way was never sent (PR 1622's
    // phone test on a slow machine, 2027-01-02).
    await wait(Math.max(300, kept.at + 5200 - Date.now()));
    slow = 1500;
    await pg.evaluate(() => { window.dispatchEvent(new CustomEvent("tf:sport")); window.__skew += 40 * 60000; window.dispatchEvent(new CustomEvent("tf:sport")); });
    if (!(await pg.evaluate(() => window.__gps.length))) throw new Error("with an old position on its way, no new one is asked for");
    await pg.evaluate(() => window.__gps.splice(0).forEach((ok) => ok({ coords: { latitude: 50.3, longitude: -122.9, accuracy: 5, speed: null }, timestamp: Date.now() })));
    for (let i = 0; i < 60 && kept.lat !== 50.3; i++) await wait(200);
    if (kept.lat !== 50.3) throw new Error("a new position that comes while the last is being sent never reaches the group");
    slow = 0;
    await pg.evaluate(() => { window.__skew += 25 * 3600000; });   // past the longest share
    await pg.waitForFunction(() => JSON.parse(localStorage.getItem("tf:liveShare") || "null") === null, null, { timeout: 45_000 })
      .catch(() => { throw new Error("a share whose time ran out still shows as sharing"); });
  }, 200);
  await q.ctx.close();
}
