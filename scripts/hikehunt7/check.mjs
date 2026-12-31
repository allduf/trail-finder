// Hiking bug hunt (alex's Friday burn, Fable pass, 2026-12-25): the checks that need the real page.
// Called by scripts/phone-test.mjs with its own helpers: hikeHunt7Check({ phone, step, SITE, wait, SPORTS }).
// What this hunt found in the running app, each step below failing before its fix:
//  - BC Parks notices: "Rampart Ponds Campground and the trail beyond Zig Zag Creek are closed" showed grey (not as a
//    closure) and Today kept the hike out of "Check first"; whole kinds of notice never reached a hike's card ("Fish
//    Ladder Trail closed" filed under Windstorm damage, Shannon Falls' "Temporary trail closures and repairs" under Park
//    maintenance); and BC Parks' and Ontario Parks' notices had no date.
//  - A hike trip to Garibaldi Lake said "Couldn't check which park the trip is in" and "No closures or wildfires
//    reported" while the lake's own hike card listed Garibaldi Park's notices.
//  - A hike whose website is typed "www.kcts.ca" on the map had a Website button that opened a missing page on our own
//    site; "Ozone Summit · NaN m" under Along the way (its height is typed "2504m").
//  - The avalanche ratings on a hike's card didn't say when the bulletin was issued; a planned hike with snow at its
//    top had no avalanche line at all.
//  - A saved plan opened and cleared before its route came back showed "Tap Plan to start." with a Delete button that
//    removed the saved plan.
//  - In French the hikes' list kept the grade in English ("Hard · 12 km de sentier").
//  - A parking charge typed as hours ("Su-Sa 10:00-19:00 $2/hr") showed as typed.
// The trail, park and places are made up (the Whistler zone's files are stubbed).

const g = []; for (let i = 0; i <= 40; i++) g.push([+(50.094 + i * 0.0006).toFixed(5), +(-123.018 + i * 0.0004).toFixed(5)]);
const ZONE = { v: 1, rules: 8, builtAt: new Date().toISOString(), at: Date.now(), box: [49.96, -123.2, 50.25, -122.85], r: [], pk: [["Test Ridge Provincial Park", "BC Parks"]],
  w: [{ id: 9200001, t: { highway: "path", name: "Test Ridge Trail", sac_scale: "demanding_mountain_hiking", website: "www.example.org" }, g, k: [0] }] };
const PLACES = { v: 1, builtAt: new Date().toISOString(), p: [
  ["n9200002", "peak", g[40][0], g[40][1], "Test Summit", { natural: "peak", ele: "2504m" }],
  ["n9200003", "park", g[0][0], g[0][1], "Test Ridge Lot", { amenity: "parking", charge: "Su-Sa 10:00-19:00 $2/hr", "reservation:website": "javascript:void(0)" }],
] };
const park = (far) => [{ name: "Test Ridge Park", url: "https://bcparks.ca/test-ridge-park/", c: far ? [51.2, -121.0] : [50.1, -123.0] }];
// Dates in a notice's title, around today: a closure that is on now, and one that ended a month ago.
const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const md = (n) => { const d = new Date(Date.now() + n * 864e5); return `${MON[d.getMonth()]} ${d.getDate()}`; };
const CLOSURES = { v: 1, builtAt: "2026-12-25T20:00:00Z", bcAt: "2026-12-25T20:00:00Z", onAt: "2026-12-25T20:00:00Z", ab: [], pc: [],
  bc: [
    { id: 1, title: "Test Ponds Campground and the trail beyond Test Creek are closed", type: "Trail conditions", closed: false, date: "2026-11-05", parks: park(true) },
    { id: 2, title: "Test Ladder Trail closed", type: "Windstorm damage", closed: false, date: "2026-11-06", parks: park(true) },
    { id: 3, title: `Temporary trail closures and repairs, ${md(-3)} to ${md(20)}`, type: "Park maintenance", closed: false, date: "2026-12-10", parks: park(true) },
    { id: 6, title: `Test Lake Trail bridge closure ${md(-60)} to ${md(-40)}`, type: "Bridge outage", closed: false, date: "2026-10-01", parks: park(true) },
    { id: 7, title: "Test Creek Trail closed until May 15", type: "Trail conditions", closed: false, date: "2026-11-20", parks: park(true) },
    { id: 4, title: "Annual mowing of the former fields", type: "Park maintenance", closed: false, date: "2026-06-13", parks: park(true) },
    { id: 5, title: "Possible road closures due to slide potential", type: "Road closure", closed: false, date: "2026-05-14", parks: park(true) },
  ],
  on: [{ park: "Test Ridge Provincial Park", c: [45, -78], kind: "Park Notice", title: "Test bridge notice", closed: false, url: "https://www.ontarioparks.ca/alerts" }] };

export async function hikeHunt7Check(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  if (!SPORTS.includes("hike")) return;
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  async function open(setup) {
    const p = await phone(), { page } = p;
    await page.route("**/data/hike-wh.json*", (r) => json(r, ZONE));
    await page.route("**/data/hike-places-wh.json*", (r) => json(r, PLACES));
    await page.route("**/data/closures.json*", (r) => json(r, CLOSURES));
    if (setup) await setup(page);
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { const el = document.getElementById("sport"); el.value = "hike"; el.dispatchEvent(new Event("change")); });
    await page.waitForFunction(() => document.body.classList.contains("sport-hike") && window.tfHike && window.tfHike.trip, null, { timeout: 20_000 });
    await page.evaluate((c) => { window.tfLeaflet.setView(c, 14); }, g[20]);
    await page.waitForFunction(() => window.tfHike.hikesNear([50.106, -123.01], 400).length > 0 && !!window.tfHike.trip.place("n9200002"), null, { timeout: 20_000 });
    return p;
  }

  const p = await open();
  const { page } = p;
  try {
    await step(p, "hikehunt7", "Hiking bug hunt: BC Parks notices that say a trail is closed are closures, each with its date", async () => {
      const w = await page.evaluate((use) => window.tfHike.warningsNear({ c: [50.106, -123.01], name: "Test Ridge Trail", ways: [] }, [{ name: "Test Ridge Provincial Park" }], use)
        .then((l) => l.map((x) => ({ text: x.text, bad: !!x.bad, src: x.src, when: x.when || "" }))), CLOSURES);
      const by = (re) => w.find((x) => re.test(x.text));
      const bad = [];
      for (const [re, what] of [[/Test Ponds Campground/, "a trail closed in a notice filed under Trail conditions"], [/Test Ladder Trail closed/, "a trail closed in a notice filed under Windstorm damage"], [/Temporary trail closures/, "trail closures filed under Park maintenance"], [/closed until May 15/, "a trail closed until a day in May"]]) {
        const x = by(re);
        if (!x) bad.push(`${what} isn't listed`); else if (!x.bad) bad.push(`${what} isn't shown as a closure`);
      }
      if (by(/Annual mowing/)) bad.push("a mowing notice is listed");
      const over = by(/bridge closure/);
      if (!over) bad.push("a closure whose dates are over isn't listed"); else if (over.bad) bad.push("a closure whose dates ended a month ago shows as a closure");
      const maybe = by(/Possible road closures/);
      if (!maybe) bad.push("a road notice isn't listed"); else if (maybe.bad) bad.push("a closure that is only possible shows as a closure");
      const d = by(/Test Ladder/);
      if (d && d.src !== "BC Parks, posted Nov 6, 2026") bad.push(`a BC Parks notice's source reads "${d.src}"`);
      const on = by(/Test bridge notice/);
      if (!on || on.when !== "list read Dec 25, 2026") bad.push(`an Ontario Parks notice says "${on ? on.when : "(not listed)"}" for its age`);
      if (bad.length) throw new Error(bad.join("; "));
    }, 300);

    // The park's own middle is 150 km away, so only the parks saved with the trail can match its notices; the live park
    // lookup is cut off in the phone test, as with no signal.
    await step(p, "hikehunt7", "Hiking bug hunt: a hike trip gets its park and the park's notices from the saved trails", async () => {
      const r = await page.evaluate(async () => {
        const T = window.tfHike.trip, c = [50.1062, -123.0098];
        const pk = await T.parks(c).catch((e) => "error: " + e.message), w = await T.warnings(c, []);
        return { park: pk && pk.park ? pk.park : String(pk), n: w.filter((x) => /Test Ridge Park/.test(x.sub || "")).length };
      });
      if (r.park !== "Test Ridge Provincial Park") throw new Error(`the trip's park reads "${r.park}"`);
      if (r.n < 3) throw new Error(`the trip lists ${r.n} of its park's notices`);
    }, 300);

    await step(p, "hikehunt7", "Hiking bug hunt: a hike's Website opens a web address, and a typed height reads as a number", async () => {
      const id = await page.evaluate(() => window.tfHike.hikesNear([50.106, -123.01], 400)[0].id);
      await page.evaluate((i) => window.tfHike.open(i), id);
      await page.waitForFunction(() => /Along the way/.test((document.getElementById("hkHike") || {}).textContent || ""), null, { timeout: 10_000 });
      const r = await page.evaluate(() => { const el = document.getElementById("hkHike"), a = [...el.querySelectorAll("a.hk-pill")].find((x) => x.textContent.trim() === "Website");
        return { href: a ? a.getAttribute("href") : "", along: (el.querySelector(".hk-along") || {}).textContent || "" }; });
      if (r.href !== "https://www.example.org") throw new Error(`the Website button opens "${r.href}"`);
      if (/NaN/.test(r.along) || !/Test Summit[\s\S]*2,504 m/.test(r.along)) throw new Error(`Along the way reads "${r.along.replace(/\s+/g, " ")}"`);
    }, 800);

    // alex 2026-12-12: never the same information twice on one screen. The card had the climb in its facts row ("up
    // 900 m") and again in the heights line ("From 500 m to 1,400 m · up 900 m from the low end").
    await step(p, "hikehunt7", "Hiking bug hunt: a hike's card shows its climb once", async () => {
      await page.waitForFunction(() => { const h = window.tfHike.trip.hike(window.tfHike.hikesNear([50.106, -123.01], 400)[0].id); return h.info && h.info.ht !== "loading" && h.info.top !== "loading"; }, null, { timeout: 30_000 });
      await page.evaluate(() => { const h = window.tfHike.trip.hike(window.tfHike.hikesNear([50.106, -123.01], 400)[0].id);
        h.info.ht = { lo: 500, hi: 1400, up: 900, down: 60, kind: "line", hiAt: h.ways[0].g[40], loAt: h.ways[0].g[0] }; h.info.top = null;
        window.tfHike.open(h.id); });   // opening it again draws the card with these heights
      await page.waitForFunction(() => /1,400 m/.test(document.getElementById("hkHike").textContent), null, { timeout: 8000 });
      const t = await page.evaluate(() => document.getElementById("hkHike").textContent.replace(/\s+/g, " "));
      const n = (t.match(/up 900 m/g) || []).length;
      if (n !== 1) throw new Error(`"up 900 m" shows ${n} times on the hike's card`);
      if (!/From 500 m to 1,400 m \(climb counted from the low end\)/.test(t)) throw new Error("the heights line doesn't say where the climb is counted from");
      if (!/up 960 m in all/.test(t)) throw new Error("there and back doesn't give its own climb when the way back climbs too");
      // With no way down, there and back climbs the same 900 m: said once, in the facts row (seen live on Garibaldi Lake).
      await page.evaluate(() => { const h = window.tfHike.trip.hike(window.tfHike.hikesNear([50.106, -123.01], 400)[0].id); h.info.ht = { ...h.info.ht, down: 0 }; window.tfHike.open(h.id); });
      await page.waitForFunction(() => !/in all/.test(document.getElementById("hkHike").textContent), null, { timeout: 8000 }).catch(() => {});
      const t0 = await page.evaluate(() => document.getElementById("hkHike").textContent.replace(/\s+/g, " "));
      const n0 = (t0.match(/up 900 m/g) || []).length;
      if (n0 !== 1 || !/there and back/.test(t0)) throw new Error(`with no way down, "up 900 m" shows ${n0} times on the hike's card`);
    }, 800);

    await step(p, "hikehunt7", "Hiking bug hunt: a charge typed as hours isn't shown as typed, and a booking link must be a web address", async () => {
      const f = await page.evaluate(() => window.tfHike.trip.placeFacts(window.tfHike.trip.place("n9200003")).join(" · "));
      if (f !== "Fee charged") throw new Error(`the lot's facts read "${f}"`);
      const free = await page.evaluate(() => window.tfHike.trip.placeFacts({ k: "camp", x: { charge: "free" } }).join(" · "));
      if (free !== "Free") throw new Error(`a campsite with "free" typed as its charge reads "${free}"`);
      await page.evaluate(() => window.tfHike.trip.openPlace("n9200003"));
      await page.waitForSelector("#hkPlace [data-acts]", { timeout: 8000 });
      const hrefs = await page.evaluate(() => [...document.querySelectorAll("#hkPlace a")].map((a) => a.getAttribute("href")));
      const off = hrefs.filter((u) => !/^https:\/\//.test(u));
      if (off.length) throw new Error(`the place card links to ${off.join(", ")}`);
    }, 800);

    await step(p, "hikehunt7", "Hiking bug hunt: the avalanche line says when the bulletin was issued, and shows nothing in Japan", async () => {
      const r = await page.evaluate(() => {
        const a = { bands: [{ name: "Alpine", label: "3 - Considerable", color: "#f79218" }], owner: "Avalanche Canada", area: "Sea to Sky", url: "https://avalanche.ca/map", issued: "2026-12-25T00:00:00Z" };
        const d = document.createElement("div"); d.innerHTML = window.tfHike.avyLineOf(a, { hi: 2100 });
        return { text: d.innerText || d.textContent, jp: window.tfHike.avyLineOf({ ...a, jp: true }, { hi: 2100 }), none: window.tfHike.avyLineOf({ ...a, issued: null }, { hi: 2100 }) };
      });
      if (!/issued\s+Dec\.? 2[45]\b/.test(r.text.replace(/\u202f|\u00a0/g, " "))) throw new Error(`the avalanche line reads "${r.text.replace(/\s+/g, " ")}"`);
      if (!/3 - Considerable/.test(r.text)) throw new Error("the rating isn't shown as given");
      // The forecaster is named once, under the ratings, as the bulletin gives it (it can be Avalanche Québec's).
      const q = await page.evaluate(() => { const d = document.createElement("div"); d.innerHTML = window.tfHike.avyLineOf({ bands: [{ name: "Alpine", label: "2 - Moderate", color: "#fff300" }], owner: "Avalanche Québec", area: "Chic-Chocs", url: "https://avalanchequebec.ca/", issued: "2026-12-25T00:00:00Z" }, { hi: 1100 }); return d.textContent; });
      if (/Avalanche Canada/.test(q) || !/Avalanche Québec/.test(q)) throw new Error(`Avalanche Québec's bulletin reads "${q.replace(/\s+/g, " ").slice(0, 160)}"`);
      if (r.jp !== "") throw new Error("a Japanese forecast shows under Avalanche Canada's name");
      if (/issued/.test(r.none)) throw new Error("a bulletin with no issue time says \"issued\"");
    }, 300);

    // The route server answers after 2 s here: Clear is tapped while the saved plan's route is still on its way.
    await step(p, "hikehunt7", "Hiking bug hunt: a saved plan cleared while it loads leaves no Delete button", async () => {
      await page.route(/valhalla/, async (r) => { await wait(2000); await r.abort().catch(() => {}); });
      const line = g.slice(0, 20);
      await page.evaluate((line) => {
        localStorage.setItem("tf:hikePlans", JSON.stringify([{ id: "ptest7", n: "Test plan", pts: [line[0], line[line.length - 1]], line, km: 1.6, up: 100, at: Date.now() }]));
        window.tfHike.trip.openPlan("ptest7");
      }, line);
      await page.waitForSelector("#hkPlan [data-pl=clear]", { timeout: 8000 });
      await page.evaluate(() => document.querySelector("#hkPlan [data-pl=clear]").click());
      await wait(4500);
      const r = await page.evaluate(() => ({ del: !!document.querySelector("#hkPlan [data-pl=del]"), text: document.getElementById("hkPlan").innerText, left: JSON.parse(localStorage.getItem("tf:hikePlans") || "[]").length }));
      if (r.del) throw new Error("the cleared card has a Delete button for the saved plan");
      if (r.left !== 1) throw new Error("the saved plan is gone");
    }, 300);
  } finally { await p.ctx.close().catch(() => {}); }

  // In French (the site's own French build is loaded by the page).
  const f = await open((page) => page.addInitScript(() => localStorage.setItem("tf:lang", "fr")));
  try {
    await step(f, "hikehunt7", "Hiking bug hunt: in French the hikes' list gives the grade in French", async () => {
      await f.page.waitForFunction(() => /sentier/.test((document.getElementById("hkList") || {}).textContent || ""), null, { timeout: 15_000 });
      const t = await f.page.evaluate(() => (document.querySelector("#hkList small") || {}).textContent || "");
      if (/\b(Easy|Moderate|Hard|Expert|Not graded)\b/.test(t) || !/Difficile/.test(t)) throw new Error(`a hike's line in the list reads "${t}"`);
    }, 800);
  } finally { await f.ctx.close().catch(() => {}); }

  // alex's iPhone recording, 2026-12-30 11:04 PM (Wedgemount Lake Trail): the card said the grade and its source twice
  // ("Grade from the trail's manager: Difficult" with BC Parks' link, then a box headed "Difficult · 6 km" with the same
  // link), and gave three lengths (5.6 km at the top, BC Parks' 6 km in the box's heading and again in its text, and
  // "5.5 km" along the main trail). Rule 3: never the same information twice on one screen.
  const INFO = { about: "", src: { "t-ridge": { name: "Test Ridge Park Office", url: "https://example.org/test-ridge", c: g[20], r: 30000 } }, trails: [], hikePhotos: [], photos: [], kinds: {}, placePhotos: [],
    hikes: [{ s: "t-ridge", n: ["Test Ridge Trail"], level: "Difficult", km: "6", text: "The office's estimates: 6 km and 1,200 m of climbing from the lot to the ridge. The road to the lot isn't plowed in winter." }] };
  const o = await open((page) => page.route("**/data/trail-info.json*", (r) => json(r, INFO)));
  try {
    await step(o, "hikehunt7", "Hiking: a hike's card says the manager's grade, its source and its length once", async () => {
      const { page } = o, card = () => page.evaluate(() => document.getElementById("hkHike").textContent.replace(/\s+/g, " "));
      const id = await page.evaluate(() => window.tfHike.hikesNear([50.106, -123.01], 400)[0].id);
      await page.evaluate((i) => window.tfHike.open(i), id);
      await page.waitForFunction(() => /isn't plowed in winter/.test((document.getElementById("hkHike") || {}).textContent || ""), null, { timeout: 15_000 });
      await page.waitForFunction((i) => { const h = window.tfHike.trip.hike(i); return h.info && h.info.ht !== "loading" && h.info.top !== "loading" && h.gFrom && h.gFrom.own; }, id, { timeout: 30_000 });   // graded by the manager's entry
      // A main trail almost as long as the whole hike: its length isn't a second length on the card.
      const km = await page.evaluate((i) => { const h = window.tfHike.trip.hike(i);
        h.info.ht = { lo: 500, hi: 1400, up: 900, down: 0, kind: "network", main: h.km - 0.1, start: h.ways[0].g[0], hiAt: h.ways[0].g[40], loAt: h.ways[0].g[0] }; h.info.top = null;
        window.tfHike.open(h.id); return h.km; }, id);
      await page.waitForFunction(() => /1,400 m/.test(document.getElementById("hkHike").textContent), null, { timeout: 8000 });
      const t = await card(), count = (re) => (t.match(re) || []).length;
      if (count(/Difficult/g) !== 1) throw new Error(`the manager's grade "Difficult" shows ${count(/Difficult/g)} times on the hike's card`);
      if (count(/Test Ridge Park Office/g) !== 1) throw new Error(`the grade's source shows ${count(/Test Ridge Park Office/g)} times on the hike's card`);
      if (!/Grade from the trail's manager: Difficult/.test(t)) throw new Error("the manager's box doesn't say whose grade it is");
      if (count(/(^|[^\d.,])6 km/g) !== 1) throw new Error(`the manager's "6 km" shows ${count(/(^|[^\d.,])6 km/g)} times on the hike's card`);
      if (!/isn't plowed in winter/.test(t)) throw new Error("the manager's own facts are gone from the card");
      if (/main trail/.test(t)) throw new Error("a main trail as long as the hike is given as a second length");
      // A main trail much shorter than the whole hike: said as a part of the length at the top.
      await page.evaluate((i) => { const h = window.tfHike.trip.hike(i); h.info.ht = { ...h.info.ht, main: h.km / 2 }; window.tfHike.open(h.id); }, id);
      await page.waitForFunction(() => /main trail/.test(document.getElementById("hkHike").textContent), null, { timeout: 8000 }).catch(() => {});
      const t2 = await card();
      if (!/of it is the main trail, from the start to the far end; the rest is side branches\./.test(t2)) throw new Error(`a hike with long side branches doesn't say what its two lengths are (whole hike ${km.toFixed(1)} km)`);
      // From 10 km up lengths read in whole kilometres: a main trail that reads the same as the whole hike isn't said.
      await page.evaluate((i) => { const h = window.tfHike.trip.hike(i); h.km = 12.4; h.info.ht = { ...h.info.ht, main: 11.6 }; window.tfHike.open(h.id); }, id);
      await page.waitForFunction(() => !/main trail/.test(document.getElementById("hkHike").textContent), null, { timeout: 8000 }).catch(() => {});
      const t3 = await card();
      if ((t3.match(/(^|[^\d.,])12 km/g) || []).length !== 1) throw new Error(`a 12.4 km hike with an 11.6 km main trail gives "12 km" ${(t3.match(/(^|[^\d.,])12 km/g) || []).length} times`);
    }, 800);
  } finally { await o.ctx.close().catch(() => {}); }

  // Park closures across Canada (2026-12-25): outside the home zones, from the nightly Canada files.
  await (await import("../parkclosures/check.mjs")).parkClosuresCheck({ phone, step, SITE, wait });
}
