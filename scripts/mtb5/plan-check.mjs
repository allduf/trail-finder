// MTB bug hunt pass 5 (2026-12-18), Plan a route, Loops, Ask and the e-bike line: the checks that need the real
// page (planner.js, loops.js, ask.js, ebike.js). Called by scripts/phone-test.mjs with its own
// helpers: pass5PlanCheck({ phone, step, SITE, wait, SPORTS, ... }).
// Everything here is made up and carried by this file: four trails and two forest roads in the Whistler zone's files
// (ids 9000101 and up), one parking lot and one BC Parks notice. Every file the data jobs build answers "not there"
// unless a line below gives this check's own copy (BUILT, as scripts/mtb5/card-check.mjs), so what the jobs hold today
// can never change a result.
import { BUILT } from "./card-check.mjs";

const builtAt = new Date().toISOString();
// A line from a to b through n points in between, as the files keep it: [lat, lon, lat, lon...].
const seg = (a, b, n = 5) => Array.from({ length: n + 2 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / (n + 1), a[1] + ((b[1] - a[1]) * i) / (n + 1)]).flat().map((x) => +x.toFixed(6));
const A = [50.13, -122.99], B = [50.134, -122.984], C = [50.138, -122.978], D = [50.142, -122.972], E = [50.1345, -122.976];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
// Open Flow (A to B), then two ways from B to C: Shut Creek Trail (the one the park notice closes) and Around Test
// (through E), then Far Flow (C to D).
const WAYS = {
  9000101: { g: seg(A, B), tags: { highway: "path", name: "Open Flow Test", "mtb:scale:imba": "2", bicycle: "yes" } },
  9000102: { g: seg(B, C), tags: { highway: "path", name: "Shut Creek Trail", "mtb:scale:imba": "2", bicycle: "yes" } },
  9000103: { g: [...seg(B, E), ...seg(E, C).slice(2)], tags: { highway: "path", name: "Around Test", "mtb:scale:imba": "2", bicycle: "yes" } },
  9000104: { g: seg(C, D), tags: { highway: "path", name: "Far Flow Test", "mtb:scale:imba": "2", bicycle: "yes" } },
};
const MTB_FILE = { v: 1, builtAt, ways: WAYS, routes: {} };
// Two forest tenure roads, far from each other and from the trails (the roads file's own shape; no id of their own).
const RA = [50.12, -123.004], RA2 = [50.123, -122.998], RB = [50.155, -122.95], RB2 = [50.158, -122.944];
const ften = (n, a, b) => ({ n, t: "Forest Service Road", s: "ACTIVE", p: "TEST DISTRICT", f: n, d: "2001-01-01", g: seg(a, b) });
const ROAD_A = ften("R90001 TEST", RA, RA2), ROAD_B = ften("R90002 TEST", RB, RB2);
const roadsFile = (list) => ({ v: 1, builtAt, ftenAt: builtAt, osmAt: builtAt, ften: list, osm: {}, feat: [], cut: [] });
// One unnamed public parking lot, 4.5 km south of the trails (found only by the loops' wider, 8 km search).
const ACCESS_FILE = { v: 1, builtAt, osmAt: builtAt, recAt: builtAt, osm: [{ id: "n9000201", k: "p", lat: A[0] - 0.0405, lon: A[1], t: { amenity: "parking" } }], rec: [] };
// What the land managers posted: one BC Parks notice that names Shut Creek Trail as closed.
const park = { name: "Test Lake Park", c: [50.136, -122.981], url: "https://bcparks.ca/" };
const CLOSURES = { v: 1, builtAt, abAt: builtAt, bcAt: builtAt, pcAt: builtAt, onAt: builtAt, ab: [], pc: [], on: [],
  bc: [{ id: 1, title: "The Shut Creek Trail is closed until further notice.", type: "Trail closure", urgency: "Medium", closed: false, date: builtAt.slice(0, 10), desc: "", parks: [park] }] };
const b64 = (o) => Buffer.from(JSON.stringify(o), "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const boxOf = (...pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];

export async function pass5PlanCheck(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  if (!SPORTS.includes("mtb")) return;
  const json = (r, body, status = 200) => r.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  // opts.ls: what the device already keeps; opts.closures: false (no park reports: no signal), or ms they take to arrive
  // (or a promise they wait for); opts.pem: what answers for the next zone's forest roads file (Pemberton);
  // opts.zone: false when the zone's trail file does not download; opts.ways: the zone's trails (else the four above);
  // opts.roads: () => the forest roads, read at each download.
  async function open(opts = {}) {
    const p = await phone(), { page } = p;
    await page.route((u) => /localhost|127\.0\.0\.1/.test(u.hostname) && BUILT.test(u.pathname), (r) => json(r, {}, 404));
    if (opts.zone !== false) await page.route("**/data/mtb-wh.json*", (r) => json(r, opts.ways ? { ...MTB_FILE, ways: opts.ways } : MTB_FILE));
    await page.route("**/data/roads-wh.json*", (r) => json(r, roadsFile(opts.roads ? opts.roads() : [ROAD_A, ROAD_B])));
    await page.route("**/data/access-wh.json*", (r) => json(r, ACCESS_FILE));
    if (opts.closures !== false) await page.route("**/data/closures.json*", async (r) => { if (opts.closures) await (typeof opts.closures === "number" ? wait(opts.closures) : opts.closures); await json(r, CLOSURES).catch(() => {}); });
    if (opts.pem) await page.route("**/data/roads-pem.json*", opts.pem);
    // opts.ca: the list of the rest of Canada's files downloads (an empty one). Without it the app cannot tell that every
    // road file over a ride has been read, and keeps a forest road it does not find as "not loaded yet".
    if (opts.ca) await page.route("**/ca/index.json*", (r) => json(r, { v: 1, builtAt, chunkLat: 1, chunkLon: 1, provinces: [], chunks: {} }));
    await page.addInitScript((ls) => { try {
      if (localStorage.getItem("tf:p5seed")) return;
      localStorage.setItem("tf:p5seed", "1"); localStorage.setItem("tf:welcomed", "true"); localStorage.setItem("tf:sport", JSON.stringify("mtb"));
      localStorage.setItem("tf:riskOk", JSON.stringify({ route: { v: 9, at: new Date().toISOString() } }));   // the route agreement, accepted before
      localStorage.setItem("tf:aiOk", JSON.stringify({ ok: false, at: Date.now() }));                          // Ask reads the words on the phone
      localStorage.setItem("tf:signNudge", JSON.stringify({ quiet: Date.now() + 864e5 }));                    // no "sign in" card over the map after a save
      for (const k in ls) localStorage.setItem(k, ls[k]);
    } catch {} }, opts.ls || {});
    return p;
  }
  // The page is opened again only once its downloads are over: a map picture cut off mid-download by the new page is
  // written to the console by the map library (WebKit prints it as "pt" or as a createImageBitmap error), and the step
  // then failed on it though the planner was right (phone check of PR 1420, 2026-12-18).
  const busy = new WeakMap();
  const quiet = async (page) => {
    if (!busy.has(page)) {
      const open = new Set(); busy.set(page, open);
      page.on("request", (r) => open.add(r)); page.on("requestfinished", (r) => open.delete(r)); page.on("requestfailed", (r) => open.delete(r));
      return;   // first opening: nothing to wait for
    }
    const open = busy.get(page);
    for (let i = 0, still = 0; i < 40 && still < 3; i++) { await wait(200); still = open.size ? 0 : still + 1; }
    open.clear();
  };
  const load = async (page, hash = "") => {
    await quiet(page);
    await page.goto(SITE + "index.html" + hash, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfLeaflet && window.tfPlan && window.tfNav, null, { timeout: 30_000 });
  };
  const at = (page, ll = mid(B, C), z = 14) => page.evaluate(([ll, z]) => { window.tfLeaflet.setView(ll, z, { animate: false }); }, [ll, z]);
  // The planner's bar, as a rider reads it.
  const bar = (page) => page.evaluate(() => {
    const t = (id) => (document.getElementById(id) || { innerText: "" }).innerText.replace(/\s+/g, " ").trim(), b = document.getElementById("planRide");
    return { stats: t("planStats"), trails: t("planTrails"), steps: t("planSteps"), ride: !!b && !b.hidden && !b.disabled && b.getBoundingClientRect().height > 0,
      picks: (() => { try { return (JSON.parse(localStorage.getItem("tf:planPicks") || "{}").picks || []).map((x) => x.name); } catch { return []; } })(),
      stops: (() => { try { return JSON.parse(localStorage.getItem("tf:plan") || "[]").length; } catch { return 0; } })() };
  });
  const trailsIn = (page, n = 4) => page.waitForFunction((n) => window.tfNav.ways().filter((w) => w.id >= 9000101 && w.id <= 9000104).length >= n, n, { timeout: 30_000 }).catch(() => { throw new Error("the zone's trails did not load"); });
  const tap = (page, ll) => page.evaluate((ll) => { window.tfLeaflet.fire("click", { latlng: window.L.latLng(ll[0], ll[1]) }); }, ll);
  // The planner closed again, so the step's screen check reads the map and not the bar over it.
  const shut = (page) => page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); window.tfPlan.close(); });
  const built = (page, ms = 30_000) => page.waitForFunction(() => { const b = document.getElementById("planRide"); return b && !b.hidden && !b.disabled; }, null, { timeout: ms });

  // ---------- C1: a ride opened before the park reports are in ----------
  {
    // A shared link with two trails, one of them closed by the park's notice; the park reports arrive after the ride is first built.
    const entry = { name: "Shared test ride", mode: "pick", how: "pedal", box: boxOf(A, C), km: 1.2, up: null, drive: 0,
      pick: { picks: [{ name: "Open Flow Test", ids: [9000101], pedal: false }, { name: "Shut Creek Trail", ids: [9000102], pedal: false }], start: null, startName: null, back: false, order: "tap", homePedal: false } };
    // The park reports arrive only once the step has read the ride as first built (they came after a fixed 7 s, and on
    // a slow run of the phone check the ride was read before it was drawn: PR 1420, 2026-12-18).
    let reports; const held = new Promise((ok) => { reports = ok; });
    const p = await open({ closures: held }), { page } = p;
    // C1: "#route=" with "Old Shell Road" (Alberta Parks: Closed) on a fresh app showed "Ride Old Shell Road 1.0 km" with
    // Ride it at 8 s and at 28 s, while the park reports already said closed: nothing checked the plan again (rule 13).
    await step(p, "mtbhunt", "Pass 5: a shared ride opened before the park reports arrive drops its closed trail when they do", async () => {
      await load(page, "#route=" + b64(entry));
      await built(page).catch(() => { throw new Error("the shared ride was not built"); });
      await page.waitForFunction(() => /Shut Creek Trail/.test(document.getElementById("planSteps").innerText), null, { timeout: 20_000 }).catch(() => {});
      const early = await bar(page), had = await page.evaluate(() => !!window.tfClosures.closedSync({ tags: {}, geom: [[50.136, -122.981]], name: "Shut Creek Trail" }));
      if (had) throw new Error("the park reports were in before the ride was built: this check needs them late");
      if (!/Shut Creek Trail/.test(early.steps)) throw new Error(`the ride as first built does not show its second trail: “${early.steps.slice(0, 120)}”`);
      reports();
      await page.waitForFunction(() => !!window.tfClosures.closedSync({ tags: {}, geom: [[50.136, -122.981]], name: "Shut Creek Trail" }), null, { timeout: 30_000 }).catch(() => { throw new Error("the park reports never said the trail is closed"); });
      await page.waitForFunction(() => /Left out/.test(document.getElementById("planStats").innerText), null, { timeout: 5000 }).catch(() => {});
      const said = (await bar(page)).stats;
      if (!/Left out, closed \(BC Parks\): Shut Creek Trail\./.test(said)) throw new Error(`no “Left out, closed (BC Parks): Shut Creek Trail.” once the park reports are in: “${said.slice(0, 120)}”`);
      await wait(1200);
      await built(page).catch(() => { throw new Error("the ride was not built again without the closed trail"); });
      const late = await bar(page);
      if (/Shut Creek Trail/.test(late.steps) || late.picks.includes("Shut Creek Trail")) throw new Error(`the closed trail is still in the ride: “${late.steps.slice(0, 140)}”`);
      if (!/Open Flow Test/.test(late.steps) || !late.ride) throw new Error(`the trail that is not closed left the ride too: “${late.steps.slice(0, 140)}”`);
      // The page resized while the planner is up (the keyboard, a turned phone): Key and My location were left under the
      // tabs once it closed. It showed by chance when the fonts came late (phone check of PR 1566, 2026-12-31).
      await page.evaluate(() => window.dispatchEvent(new Event("resize")));
      await shut(page);
      await wait(700);   // the buttons beside the bar have moved back before the layout is read (PR 1527, 2026-12-28)
    }, 0);
    await p.ctx.close();
  }

  // ---------- C7: Tap points on a trail closed now ----------
  {
    // A route kept on the device with a stop on the closed trail (tapped before the park's notice), then two more taps.
    const p = await open({ ls: { "tf:planMode": "tap", "tf:plan": JSON.stringify([A, mid(B, C), D]) } }), { page } = p;
    // C7: a tap on a closed trail in Tap points routed along it with no word and offered Ride it (rule 13).
    await step(p, "mtbhunt", "Pass 5: Tap points refuses a tap on a closed trail and never routes over one", async () => {
      await load(page); await at(page); await trailsIn(page);
      await page.waitForFunction(() => !!window.tfClosures.closedSync({ tags: {}, geom: [[50.136, -122.981]], name: "Shut Creek Trail" }), null, { timeout: 30_000 }).catch(() => { throw new Error("the park reports never said the trail is closed"); });
      await page.evaluate(() => window.tfPlan.open());
      await page.waitForFunction(() => /Left out/.test(document.getElementById("planStats").innerText), null, { timeout: 15_000 }).catch(() => {});
      const kept = await bar(page);
      if (!/Left out, closed \(BC Parks\): Shut Creek Trail\./.test(kept.stats)) throw new Error(`a kept route with a stop on a closed trail says “${kept.stats.slice(0, 120)}”, not that the stop is left out`);
      await wait(6200);   // the "Left out" line leaves the bar
      await built(page).catch(() => { throw new Error("the route between the two stops left was not built"); });
      const route = await bar(page);
      if (route.stops !== 2) throw new Error(`${route.stops} stops are kept, not the 2 that are not on the closed trail`);
      if (/Shut Creek Trail/.test(route.trails) || !/Around Test/.test(route.trails)) throw new Error(`the route runs “${route.trails.slice(0, 140)}”, not round the closed trail`);
      await tap(page, mid(B, C));
      await wait(500);
      const no = await bar(page);
      if (!/Shut Creek Trail: closed \(BC Parks\)\. Not added\./.test(no.stats) || no.stops !== 2) throw new Error(`a tap on the closed trail: “${no.stats.slice(0, 120)}” with ${no.stops} stops, not refused`);
      await shut(page);
    }, 0);
    await p.ctx.close();
  }

  // ---------- C7, after the review of pass 5: stops and picks made before the park reports arrive ----------
  {
    const closedIn = (page) => page.waitForFunction(() => !!window.tfClosures.closedSync({ tags: {}, geom: [[50.136, -122.981]], name: "Shut Creek Trail" }), null, { timeout: 30_000 }).catch(() => { throw new Error("the park reports never said the trail is closed"); });
    const leftOut = async (page, what) => {
      await page.waitForFunction(() => /Left out/.test(document.getElementById("planStats").innerText), null, { timeout: 8000 }).catch(() => {});
      const said = (await bar(page)).stats;
      if (!/Left out, closed \(BC Parks\): Shut Creek Trail\./.test(said)) throw new Error(`${what}: “${said.slice(0, 100)}”, not “Left out, closed (BC Parks): Shut Creek Trail.”`);
    };
    const stopsAre = (page, n) => page.waitForFunction((n) => { try { return JSON.parse(localStorage.getItem("tf:plan") || "[]").length === n; } catch { return false; } }, n, { timeout: 15_000 });
    {
      let go; const gate = new Promise((ok) => { go = ok; });
      const p = await open({ closures: gate, ls: { "tf:planMode": "tap" } }), { page } = p;
      // Review of pass 5 (2026-12-18): one stop tapped on a trail before the park reports arrived stayed in the plan when
      // they listed the trail as closed (the check stopped at "fewer than two stops"), and the next tap started the route
      // on the closed trail (rule 13).
      await step(p, "mtbhunt", "Pass 5: a first stop on a trail the park reports then close leaves the plan", async () => {
        await load(page); await at(page); await trailsIn(page);
        await page.evaluate(() => window.tfPlan.open());
        await tap(page, mid(B, C));
        await stopsAre(page, 1).catch(() => { throw new Error("the tap on the trail placed no stop"); });
        go();
        await closedIn(page);
        await leftOut(page, "one stop on a trail the park reports then close");
        if ((await bar(page)).stops !== 0) throw new Error("the stop on the closed trail is still kept on the device");
        await tap(page, A); await wait(600); await tap(page, D);
        await built(page).catch(() => { throw new Error("the route between the two taps after it was not built"); });
        const route = await bar(page);
        if (route.stops !== 2) throw new Error(`${route.stops} stops are kept, not the 2 tapped after the trail closed`);
        if (/Shut Creek Trail/.test(route.trails) || !/Around Test/.test(route.trails)) throw new Error(`the route runs “${route.trails.slice(0, 140)}”, not round the closed trail`);
        await shut(page);
      }, 0);
      await p.ctx.close();
    }
    {
      let go; const gate = new Promise((ok) => { go = ok; });
      const p = await open({ closures: gate }), { page } = p;
      // The same thought on the other paths: the park reports arrive while the planner is closed on a Tap points route,
      // and while Tap points is up over trails picked earlier in Pick trails. Neither was checked again.
      await step(p, "mtbhunt", "Pass 5: a route kept in hand drops a trail closed while the planner was shut, in both ways of planning", async () => {
        await load(page); await at(page); await trailsIn(page);
        await page.evaluate(() => window.tfPlan.open());
        await tap(page, mid(B, C)); await wait(400); await tap(page, mid(A, B));
        await page.waitForFunction(() => { try { return (JSON.parse(localStorage.getItem("tf:planPicks") || "{}").picks || []).length === 2; } catch { return false; } }, null, { timeout: 15_000 }).catch(() => { throw new Error("the two trails were not picked"); });
        const mode = (m) => page.evaluate((m) => document.querySelector(`.plan-modes button[data-mode="${m}"]`).click(), m);
        await mode("tap");
        await tap(page, mid(B, C)); await wait(600); await tap(page, D);
        await stopsAre(page, 2).catch(() => { throw new Error("the two taps placed no two stops"); });
        await shut(page);
        go();
        await closedIn(page);
        await wait(500);
        await page.evaluate(() => window.tfPlan.open());
        await leftOut(page, "a Tap points route opened again after the park reports came in");
        await stopsAre(page, 1).catch(() => { throw new Error("the stop on the closed trail is still kept on the device"); });
        await mode("pick");
        await leftOut(page, "back in Pick trails after the park reports came in");
        const picks = (await bar(page)).picks;
        if (picks.join() !== "Open Flow Test") throw new Error(`Pick trails keeps ${picks.join(", ") || "nothing"}, not Open Flow Test alone`);
        await shut(page);
      }, 0);
      await p.ctx.close();
    }
  }

  // ---------- C3, after the review of pass 5: a forest road whose file is late or does not download ----------
  {
    // A ride across two zones: a trail in Whistler's, a forest road in Pemberton's (its roads file is another download).
    const RP = [50.262, -122.99], RP2 = [50.265, -122.984], PEM = roadsFile([ften("R90003 TEST", RP, RP2)]);
    let pem = "now", plan = null;   // how Pemberton's roads file answers: now, late (8 s), never, fail (503)
    const p = await open({ ca: true, pem: async (r) => {
      const how = pem;
      if (how === "never") return;   // left hanging: no signal
      if (how === "late") await wait(8000);
      await (how === "fail" ? json(r, {}, 503) : json(r, PEM)).catch(() => {});
    } }), { page } = p;
    const kept = () => page.evaluate(() => { try { const s = JSON.parse(localStorage.getItem("tf:planPicks") || "{}"); return { names: (s.picks || []).map((x) => x.name), box: s.box || null }; } catch { return { names: [] }; } });
    // The app opens again on the plan kept by the first step; what the bar says until `ms` are over or `until` is true.
    const again = async (how, ms) => {
      pem = how;
      await page.evaluate((plan) => { localStorage.setItem("tf:planMode", "pick"); localStorage.setItem("tf:planPicks", plan); }, plan);
      await load(page); await at(page, mid(A, B), 15);
      await page.evaluate(() => window.tfPlan.open());
      await page.waitForFunction(() => /R90003 TEST/.test(document.getElementById("planSteps").innerText + document.getElementById("planStats").innerText), null, { timeout: ms }).catch(() => {});
      await wait(700);   // the plan is kept again a moment after the ride is put together
      const b = await bar(page), k = await kept();
      return { ...b, kept: k.names, box: k.box };
    };
    const whole = (r) => r.kept.join() === "R90003 TEST,Open Flow Test" && !!r.box && r.box[2] > 50.26 && r.box[0] < 50.14;
    // Review of pass 5 (2026-12-18): a kept ride lost its forest road pick ("Left out, forest road not found again") when
    // that road's file was only late: any forest road near the ride counted as "the roads are in", but they load one zone
    // at a time, and the plan was then kept without the pick.
    await step(p, "mtbhunt", "Pass 5: a kept ride waits for the forest roads of every zone it crosses", async () => {
      await load(page); await at(page, mid(RP, RP2), 15);
      await page.evaluate(() => window.tfPlan.open());
      await page.waitForFunction(() => window.tfNav.roads().some((r) => r.name === "R90003 TEST"), null, { timeout: 40_000 }).catch(() => { throw new Error("the next zone's forest roads did not load"); });
      await tap(page, mid(RP, RP2));
      await page.waitForFunction(() => { try { return (JSON.parse(localStorage.getItem("tf:planPicks") || "{}").picks || []).length === 1; } catch { return false; } }, null, { timeout: 15_000 }).catch(() => { throw new Error("the tap on the forest road picked nothing"); });
      await at(page, mid(A, B), 15); await trailsIn(page);
      await tap(page, mid(A, B));
      await page.waitForFunction(() => { try { return (JSON.parse(localStorage.getItem("tf:planPicks") || "{}").picks || []).length === 2; } catch { return false; } }, null, { timeout: 15_000 }).catch(() => { throw new Error("the tap on the trail picked nothing"); });
      const first = await kept();
      if (!whole({ kept: first.names, box: first.box })) throw new Error(`the ride was kept as ${JSON.stringify(first).slice(0, 160)}`);
      plan = await page.evaluate(() => localStorage.getItem("tf:planPicks"));
      await shut(page);
      const late = await again("late", 30_000);
      if (/Left out/.test(late.stats)) throw new Error(`with the road's file 8 s late the bar says “${late.stats.slice(0, 110)}”`);
      if (!/R90003 TEST/.test(late.steps) || !/Open Flow Test/.test(late.steps)) throw new Error(`with the road's file 8 s late the ride is “${late.steps.slice(0, 140)}”, without its forest road`);
      if (!whole(late)) throw new Error(`with the road's file 8 s late the plan is kept as ${late.kept.join(", ") || "nothing"}`);
      await shut(page);
    }, 0);
    await step(p, "mtbhunt", "Pass 5: a forest road whose file does not load stays in the kept plan", async () => {
      if (!plan) throw new Error("no plan from the step before");
      for (const how of ["never", "fail"]) {
        const what = how === "never" ? "with the road's file never arriving" : "with the road's file failing to download";
        const r = await again(how, how === "never" ? 45_000 : 20_000);
        if (!/Left out, forest roads not loaded yet: R90003 TEST\./.test(r.stats)) throw new Error(`${what} the bar says “${r.stats.slice(0, 110)}”, not that the road is left out for now`);
        if (/R90003 TEST/.test(r.steps) || !/Open Flow Test/.test(r.steps)) throw new Error(`${what} the ride is “${r.steps.slice(0, 140)}”`);
        if (!whole(r)) throw new Error(`${what} the plan is kept as ${r.kept.join(", ") || "nothing"}: the forest road pick is lost`);
        await shut(page);
      }
      // With signal again, the same kept plan (as the device has it now) finds the road.
      plan = await page.evaluate(() => localStorage.getItem("tf:planPicks"));
      const back = await again("now", 30_000);
      if (/Left out/.test(back.stats) || !/R90003 TEST/.test(back.steps) || !whole(back)) throw new Error(`with signal again the ride is “${back.steps.slice(0, 120)}” (${back.stats.slice(0, 80)})`);
      await shut(page);
    }, 0);
    await p.ctx.close();
  }

  // ---------- C3: a forest road in a saved ride is the same road the next time ----------
  {
    let flip = false;
    const p = await open({ ca: true, roads: () => (flip ? [ROAD_B, ROAD_A] : [ROAD_A, ROAD_B]) }), { page } = p;
    const roadsIn = () => page.waitForFunction(() => window.tfNav.roads().filter((r) => r.src === "ften" && /^R9000\d TEST$/.test(r.name)).length >= 2, null, { timeout: 40_000 }).catch(() => { throw new Error("the zone's forest roads did not load"); });
    const stored = () => page.evaluate(() => { try { const s = JSON.parse(localStorage.getItem("tf:planPicks") || "{}"); return { picks: s.picks || [], box: s.box || null }; } catch { return { picks: [] }; } });
    const onA = (box) => !!box && Math.abs((box[0] + box[2]) / 2 - mid(RA, RA2)[0]) < 0.004 && Math.abs((box[1] + box[3]) / 2 - mid(RA, RA2)[1]) < 0.006;
    // C3: forest roads got a counter id ("f90") new in every session, so a saved, shared or kept ride with one reopened
    // on another road: one saved near Squamish came back on a road at Pemberton, 100 km away.
    await step(p, "mtbhunt", "Pass 5: a forest road picked for a ride is the same road after the app reopens", async () => {
      await load(page); await at(page, mid(RA, RA2), 15);
      await page.evaluate(() => window.tfPlan.open());
      await roadsIn();
      await tap(page, mid(RA, RA2));
      await page.waitForFunction(() => { try { return (JSON.parse(localStorage.getItem("tf:planPicks") || "{}").picks || []).length === 1; } catch { return false; } }, null, { timeout: 15_000 }).catch(() => { throw new Error("the tap on the forest road picked nothing"); });
      const one = await stored(), id = one.picks[0].ids[0];
      if (one.picks[0].name !== "R90001 TEST" || !onA(one.box)) throw new Error(`the tap picked ${JSON.stringify(one).slice(0, 140)}`);
      if (!/^f\.[0-9a-z]+$/.test(String(id))) throw new Error(`the forest road's id is “${id}”: a counter, not one made from the road itself`);
      // The app opens again, and this time the roads file lists the other road first.
      flip = true;
      await load(page); await at(page, mid(RB, RB2), 15);
      await page.evaluate(() => window.tfPlan.open());
      await roadsIn();
      await built(page).catch(() => { throw new Error("the kept ride was not built again"); });
      const two = await stored();
      if (two.picks.length !== 1 || two.picks[0].ids[0] !== id || !onA(two.box)) throw new Error(`the kept ride came back as ${JSON.stringify(two).slice(0, 160)}, not on the road picked`);
      await shut(page);
      // A ride kept by an older version: "f1" was the first road of that session. It is found again by its name inside
      // the ride's box; one that is not there any more is left out by name, never swapped for another road.
      await page.evaluate((box) => localStorage.setItem("tf:planPicks", JSON.stringify({ box, picks: [{ name: "R90001 TEST", ids: ["f1"] }, { name: "R90009 GONE", ids: ["f2"] }], back: false, order: "tap" })), boxOf(RA, RA2));
      await load(page); await at(page, mid(RB, RB2), 15);
      await page.evaluate(() => window.tfPlan.open());
      await roadsIn();
      await page.waitForFunction(() => /Left out/.test(document.getElementById("planStats").innerText), null, { timeout: 30_000 }).catch(() => {});
      const said = (await bar(page)).stats, old = await stored();
      if (!/Left out, forest road not found again: R90009 GONE\./.test(said)) throw new Error(`an older ride's forest road that is gone: “${said.slice(0, 120)}”, not left out by name`);
      if (old.picks.length !== 1 || old.picks[0].ids[0] !== id || !onA(old.box)) throw new Error(`an older ride's forest road came back as ${JSON.stringify(old).slice(0, 160)}`);
      await shut(page);
    }, 0);
    await p.ctx.close();
  }

  // ---------- C8: the app's own boxes and dates; the line icons; E1: the arrows on a turned map ----------
  {
    const savedAt = "2026-08-05T19:00:00.000Z";
    const SAVED = [{ id: "p5a", name: "Shuttle test ride", at: savedAt, mode: "pick", how: "shuttle", box: boxOf(A, C), km: 3.2, up: 120, drive: 2.5, pick: { picks: [{ name: "Open Flow Test", ids: [9000101] }], back: false, order: "tap" } }];
    const savedLine = (page) => page.evaluate(() => { window.tfPlan.saved(); return (document.querySelector("#planSaved .sv-body small") || { textContent: "" }).textContent; });
    const p = await open({ ls: { "tf:planSaved": JSON.stringify(SAVED) } }), { page } = p;
    let native = 0;
    page.on("dialog", (d) => { native++; d.dismiss().catch(() => {}); });
    const box = () => page.evaluate(() => { const d = document.querySelector("dialog.plan-ask[open]"); return d ? { title: d.querySelector("h2").textContent, value: (d.querySelector("input") || {}).value, ok: d.querySelector("[type=submit]").textContent } : null; });
    const answer = (yes, text) => page.evaluate(([yes, text]) => { const d = document.querySelector("dialog.plan-ask[open]"); if (text != null) d.querySelector("input").value = text; d.querySelector(yes ? "[type=submit]" : "[data-pa=no]").click(); }, [yes, text]);
    const names = () => page.evaluate(() => JSON.parse(localStorage.getItem("tf:planSaved") || "[]").map((e) => e.name));
    // C8: Save, Rename, Delete and Clear used the browser's prompt() and confirm() (the website's address in the title,
    // buttons in the phone's language), and the Saved list's dates were in the phone's language (rules 7 and 10).
    await step(p, "mtbhunt", "Pass 5: Plan a route asks for a name, a delete and a clear in the app's own box", async () => {
      await load(page); await at(page); await trailsIn(page);
      await page.evaluate(() => window.tfPlan.open());
      for (const ll of [mid(A, B), mid(B, E), mid(C, D)]) { await tap(page, ll); await wait(400); }
      await built(page).catch(() => { throw new Error("the ride of three trails was not built"); });
      await page.evaluate(() => document.getElementById("planClear").click());
      await wait(300);
      const c = await box();
      if (native || !c || c.title !== "Clear this plan?" || c.ok !== "Clear") throw new Error(native ? "Clear asks in the browser's own box" : `Clear asks ${JSON.stringify(c)}`);
      await answer(false);
      if ((await bar(page)).picks.length !== 3) throw new Error("Cancel in the Clear box cleared the plan");
      await page.evaluate(() => document.getElementById("planSave").click());
      await wait(300);
      const s = await box();
      if (native || !s || s.title !== "Name this ride" || !/Open Flow Test/.test(s.value || "")) throw new Error(native ? "Save asks for the name in the browser's own box" : `Save asks ${JSON.stringify(s)}`);
      await answer(true, "My test ride");
      await wait(300);
      if (!(await names()).includes("My test ride")) throw new Error("the ride named in the box was not saved");
      await page.evaluate(() => { window.tfPlan.saved(); document.querySelector('#planSaved [data-sv="rename"]').click(); });
      await wait(300);
      const r = await box();
      if (native || !r || r.title !== "Rename this ride" || r.value !== "My test ride") throw new Error(native ? "Rename asks in the browser's own box" : `Rename asks ${JSON.stringify(r)}`);
      await answer(true, "Renamed test ride");
      await wait(300);
      if ((await names())[0] !== "Renamed test ride") throw new Error("the new name typed in the box was not kept");
      const del = () => page.evaluate(() => document.querySelector('#planSaved [data-sv="del"]').click());
      await del(); await wait(300);
      const d = await box();
      if (native || !d || d.title !== 'Delete "Renamed test ride"?' || d.ok !== "Delete") throw new Error(native ? "Delete asks in the browser's own box" : `Delete asks ${JSON.stringify(d)}`);
      await answer(false); await wait(200);
      if (!(await names()).includes("Renamed test ride")) throw new Error("Cancel in the Delete box deleted the ride");
      await del(); await wait(300); await answer(true); await wait(300);
      if ((await names()).includes("Renamed test ride")) throw new Error("Delete in the box did not delete the ride");
      // The date of a saved route, in English here.
      const line = await savedLine(page);
      if (!/Aug\.? 5, 2026/.test(line)) throw new Error(`a saved route's date reads “${line}” in English, not “Aug 5, 2026”`);
      // No colour emoji in the bar: the truck and the timer in the middle of the Saved line stayed emoji.
      await wait(400);
      const emoji = await page.evaluate(() => {
        const out = [], w = document.createTreeWalker(document.querySelector(".plan-bar"), NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.parentElement.getClientRects().length) continue; const m = n.data.match(/\p{Emoji_Presentation}|\u23f1/gu); if (m) out.push(`${m.join("")} in “${n.data.trim().slice(0, 40)}”`); }
        return out;
      });
      if (emoji.length) throw new Error(`emoji in the planner's bar: ${emoji.join("; ")}`);
      await shut(page);
    }, 0);
    // E1: the route's arrows were turned by their compass bearing only, so on a turned map they pointed the wrong way.
    await step(p, "mtbhunt", "Pass 5: a planned route's arrows point along the route on a turned map", async () => {
      await page.evaluate(() => { localStorage.setItem("tf:planMode", "tap"); localStorage.setItem("tf:plan", "[]"); });
      await load(page); await at(page, mid(A, D), 15); await trailsIn(page);
      await page.evaluate(() => window.tfPlan.open());
      await tap(page, A); await wait(600); await tap(page, D);
      await built(page).catch(() => { throw new Error("the route was not built"); });
      const read = (deg) => page.evaluate(async (deg) => {
        const map = window.tfLeaflet;
        if (!map.setBearing) return { none: true };
        map.setBearing(deg); map.fire("rotateend");
        await new Promise((ok) => setTimeout(ok, 1200));
        const turnOf = (el) => { let a = 0; for (let e = el; e && e !== document.body; e = e.parentElement) { const t = getComputedStyle(e).transform; if (t && t !== "none") { const m = new DOMMatrix(t); a += (Math.atan2(m.b, m.a) * 180) / Math.PI; } } return ((a % 360) + 360) % 360; };
        const c = map.getCenter(), p0 = map.latLngToContainerPoint(c), p1 = map.latLngToContainerPoint([c.lat + 0.001, c.lng]);
        const north = ((Math.atan2(p1.x - p0.x, -(p1.y - p0.y)) * 180) / Math.PI + 360) % 360;   // where north points on the screen (0: up)
        const off = [...document.querySelectorAll(".plan-arrow span")].filter((s) => s.getClientRects().length).map((s) => {
          const own = +((s.getAttribute("style") || "").match(/rotate\((-?\d+)deg\)/) || [0, 0])[1], d = (((turnOf(s) - own - north) % 360) + 540) % 360 - 180;
          return Math.round(Math.abs(d));
        });
        return { off, north: Math.round(north) };
      }, deg);
      const flat = await read(0), turned = await read(180);
      if (turned.none) throw new Error("the flat map cannot be turned here");
      if (!flat.off.length || !turned.off.length) throw new Error("the route shows no arrows");
      if (Math.abs(turned.north - 180) > 5) throw new Error(`the map did not turn (north points at ${turned.north}°)`);
      if (Math.max(...flat.off) > 10) throw new Error(`with north up, an arrow is ${Math.max(...flat.off)}° off its stretch of the route`);
      if (Math.max(...turned.off) > 10) throw new Error(`with the map turned half round, the route's arrows are ${Math.max(...turned.off)}° off the route`);
      await page.evaluate(() => { window.tfLeaflet.setBearing(0); window.tfLeaflet.fire("rotateend"); });
      await shut(page);
    }, 0);
    // C8: the Saved list's dates were in the phone's language, not the app's (rule 10).
    await step(p, "mtbhunt", "Pass 5: a saved route's date is in the app's language", async () => {
      await page.evaluate((saved) => { localStorage.setItem("tf:lang", "fr"); localStorage.setItem("tf:planSaved", JSON.stringify(saved)); }, SAVED);
      await load(page); await at(page);
      await page.waitForFunction(() => window.tfLang && window.tfLang.lang === "fr", null, { timeout: 20_000 }).catch(() => { throw new Error("the app did not open in French"); });
      await page.evaluate(() => window.tfPlan.open());
      const line = await savedLine(page);
      if (!/5 ao[uû]t 2026/.test(line)) throw new Error(`in French a saved route's date reads “${line}”, not “5 août 2026”`);
      await shut(page);
    }, 0);
    await p.ctx.close();
  }

  // ---------- C4, C6: Loops ----------
  {
    const AREA = { name: "Test Area", zone: "wh", c: mid(B, C), r: 3000 };
    const loops = async (page) => {
      await page.evaluate((area) => {
        let el = document.getElementById("p5Loops");
        if (!el) { el = document.createElement("dialog"); el.id = "p5Loops"; el.className = "lp-dlg"; document.body.append(el); el.showModal(); }
        window.tfLoops.show(el, area);
      }, AREA);
      await page.waitForFunction(() => { const e = document.querySelector("#p5Loops .lp-loops"); return e && !/Building loops/.test(e.textContent) && e.textContent.trim(); }, null, { timeout: 40_000 }).catch(() => { throw new Error("the loops list never came"); });
      await wait(300);
      return page.evaluate(() => ({ text: document.querySelector("#p5Loops .lp-loops").innerText.replace(/\s+/g, " "), lots: [...document.querySelectorAll("#p5Loops .lp-lot")].map((x) => x.innerText.replace(/\s+/g, " ").trim()) }));
    };
    const done = (page) => page.evaluate(() => { const d = document.getElementById("p5Loops"); if (d) { d.close(); d.remove(); } });
    // C4: with the area's trail file not downloaded, or no rated trail in the area (Britannia Beach), Loops said "Most rated
    // trails around X are closed or likely under snow now (estimate)": 0 of 0 counted as most.
    {
      const p = await open({ zone: false }), { page } = p;
      await step(p, "mtbhunt", "Pass 5: Loops says the trails could not load, not that most are closed or under snow", async () => {
        await load(page); await at(page);
        const l = await loops(page);
        if (/closed or likely (under snow|have too much snow)/.test(l.text)) throw new Error("with the trail file not downloaded, Loops says most trails are closed or likely under snow");
        if (!/Couldn't load the trails\. Try again with signal\./.test(l.text)) throw new Error(`with the trail file not downloaded, Loops says “${l.text.slice(0, 120)}”`);
        await done(page);
      }, 0);
      await p.ctx.close();
    }
    {
      // An area whose only trails are too short for a loop (under 300 m): none can be suggested, and none is left out today.
      const short = Object.fromEntries(Object.entries(WAYS).map(([id, w]) => [id, { ...w, g: w.g.slice(0, 4) }]));
      const p = await open({ ways: short }), { page } = p;
      await step(p, "mtbhunt", "Pass 5: Loops in an area with no trail for a loop says so plainly", async () => {
        await load(page); await at(page);
        const l = await loops(page);
        if (/closed or likely (under snow|have too much snow)/.test(l.text)) throw new Error("with no trail to build a loop from, Loops says most trails are closed or likely under snow");
        if (!/Not enough rated trails mapped around Test Area/.test(l.text)) throw new Error(`with no trail to build a loop from, Loops says “${l.text.slice(0, 120)}”`);
        await done(page);
      }, 0);
      await p.ctx.close();
    }
    {
      const p = await open(), { page } = p;
      // C6: a loop's start was named "Parking lot by <trail>" for a lot 3 to 5 km from that trail (Mount Elphinstone: 4,460 m).
      await step(p, "mtbhunt", "Pass 5: a loop's far parking lot says how far it is, not “by” the trail", async () => {
        await load(page); await at(page);
        const l = await loops(page);
        if (!l.lots.length) throw new Error(`no loop was suggested: “${l.text.slice(0, 120)}”`);
        const bad = l.lots.find((x) => /Parking lot by /.test(x));
        if (bad) throw new Error(`a parking lot 4.5 km from the trails reads “${bad}”`);
        const miss = l.lots.find((x) => !/Start and finish: Parking lot about 4\.5 km from (Open Flow Test|Around Test|Far Flow Test)$/.test(x));
        if (miss) throw new Error(`the loop's start reads “${miss}”, not “Parking lot about 4.5 km from <trail>” once`);
        if (!/Left out, closed \(BC Parks\): Shut Creek Trail\./.test(l.text) || /Shut Creek Trail ✕/.test(l.text)) throw new Error("the closed trail is not left out of the loops with its reason");
        await done(page);
      }, 0);

      // ---------- C10, C9: Ask ----------
      // C10: "this weekend" asked on a Sunday meant the next Saturday; "trails within 10 km" became a loop; "up to 20 km"
      // was read as how far away; "1h30" was not read as a time.
      await step(p, "mtbhunt", "Pass 5: Ask reads “this weekend” on a Sunday, “within 10 km”, “up to 20 km” and “1h30”", async () => {
        const r = await page.evaluate(() => {
          const Real = Date, on = (y, m, d, fn) => {
            const fixed = new Real(y, m, d, 12).getTime();
            window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
            try { return fn(); } finally { window.Date = Real; }
          };
          const P = (q) => window.tfAsk.parse(q, "mtb"), pick = (x) => ({ what: x.what, km: x.km, away: x.km_away, hours: x.hours, date: x.date });
          return { sun: on(2026, 11, 20, () => P("blue trails this weekend").date), sunNext: on(2026, 11, 20, () => P("blue trails next weekend").date), sat: on(2026, 11, 19, () => P("a loop this weekend").date),
            wed: on(2026, 11, 16, () => P("a loop this weekend").date), within: pick(P("blue trails within 10 km")), upTo: pick(P("a blue loop up to 20 km")), h30: pick(P("1h30 loop near me")), h15: pick(P("ride of 2 h 15")),
            both: pick(P("2 h 20 km loop")), min: pick(P("45 min loop")), hour: pick(P("2 hour loop")), km: pick(P("15 km loop")) };
        });
        const bad = [];
        if (r.sun !== "2026-12-20") bad.push(`“this weekend” asked on Sunday 2026-12-20 is ${r.sun}`);
        if (r.sunNext !== "2026-12-26") bad.push(`“next weekend” asked on Sunday 2026-12-20 is ${r.sunNext}`);
        if (r.sat !== "2026-12-19") bad.push(`“this weekend” asked on Saturday 2026-12-19 is ${r.sat}`);
        if (r.wed !== "2026-12-19") bad.push(`“this weekend” asked on Wednesday 2026-12-16 is ${r.wed}`);
        if (r.within.what !== "trails" || r.within.away !== 10 || r.within.km) bad.push(`“trails within 10 km” is read as ${JSON.stringify(r.within)}`);
        if (r.upTo.what !== "loop" || r.upTo.km !== 20 || r.upTo.away) bad.push(`“a loop up to 20 km” is read as ${JSON.stringify(r.upTo)}`);
        if (r.h30.what !== "loop" || r.h30.hours !== 1.5) bad.push(`“1h30 loop” is read as ${JSON.stringify(r.h30)}`);
        if (r.h15.hours !== 2.25) bad.push(`“2 h 15” is read as ${r.h15.hours} h`);
        if (r.both.hours !== 2 || r.both.km !== 20) bad.push(`“2 h 20 km loop” is read as ${JSON.stringify(r.both)}`);
        if (r.min.hours !== 0.75 || r.hour.hours !== 2 || r.km.km !== 15 || r.km.what !== "loop") bad.push(`a plain length changed: ${JSON.stringify([r.min, r.hour, r.km])}`);
        if (bad.length) throw new Error(bad.join("; "));
      }, 0);
      // C9: Ask's loam answers named their source with no time of the reading (rule 9).
      await step(p, "mtbhunt", "Pass 5: Ask's loam line says when the loam was read", async () => {
        const ask = (fileAt) => page.evaluate(async (fileAt) => {
          window.tfLoamDay = async (pts) => pts.map(() => ({ v: 55, snow: 0, frozen: false, days: 3 }));
          window.tfLoamAsOf = (pts) => pts.map(() => fileAt);
          window.tfAsk.open("blue trails near me");
          const note = () => [...document.querySelectorAll("dialog[open] .ask-out .ask-note")].map((x) => x.textContent).find((t) => /Loam is an estimate/.test(t)) || "";
          for (let k = 0; k < 120 && !note(); k++) await new Promise((ok) => setTimeout(ok, 250));
          const out = { note: note(), want: fileAt ? window.tfAsOf(fileAt) : "", all: (document.querySelector("dialog[open] .ask-out") || { innerText: "" }).innerText.slice(0, 160) };
          document.querySelectorAll("dialog[open]").forEach((d) => d.close());
          return out;
        }, fileAt);
        const file = await ask(Date.now() - 5 * 3600e3);
        if (!file.note) throw new Error(`Ask gave no loam line: “${file.all.replace(/\s+/g, " ")}”`);
        if (!file.note.includes(`Open-Meteo soil moisture, as of ${file.want}:`)) throw new Error(`a loam reading from the ready-made file reads “${file.note}”, with no time`);
        const live = await ask(null);
        if (!live.note.includes("Open-Meteo soil moisture, read in the last hour:")) throw new Error(`a loam reading just taken reads “${live.note}”, with no time`);
      }, 0);
      // The e-bike line under a card that leads with one of the three closed reasons added in pass 5 said only "Closed now,
      // so to e-bikes too.", and "Closed now" for a trail Alberta Parks lists as partly closed.
      await step(p, "mtbhunt", "Pass 5: the e-bike line names the park notice that closes the trail", async () => {
        const r = await page.evaluate(() => ["closed (BC Parks)", "closed (Ontario Parks)", "partly closed (Alberta Parks)", "closed (Alberta Parks)"].map((why) => {
          const x = window.tfEbike.of({ highway: "path", name: "Test" }, [50.13, -122.99], "bc", { closed: why }); return { why, k: x.k, short: x.short, text: x.text }; }));
        const bad = r.filter((x) => x.k !== "no" || /likely OK/i.test(x.short + x.text) || x.text === "Closed now, so to e-bikes too."
          || !x.text.includes(x.why.match(/\((.+)\)/)[1]) || (/^partly/.test(x.why) ? x.short !== "Partly closed" || !/does not say which part/.test(x.text) || /as closed now/.test(x.text) : x.short !== "Closed now"));
        if (bad.length) throw new Error(`the e-bike line for “${bad[0].why}” reads “${bad[0].short}: ${bad[0].text}”`);
      }, 0);
      await p.ctx.close();
    }
  }
}
