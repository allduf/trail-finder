// MTB bug hunt pass 5, 2026-12-18: closures and conditions (closures.js, status.js, notify.js, bike-trip.js, clouds.js,
// radar.js). Run by the phone test with its helpers: h.phone, h.step, h.SITE, h.FAKE_ACCOUNT, h.wait, h.SPORTS.
// The pure-logic half (phone loam alerts, the new-trails feed) is scripts/mtb5/closed.test.mjs.
export async function pass5ClosedCheck(h) {
  const { phone, step, SITE, FAKE_ACCOUNT, wait, SPORTS } = h;
  if (!SPORTS.includes("mtb")) return;
  const json = (r, o) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(o) });
  const day = (n) => { const d = new Date(Date.now() - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const stamp = new Date(Date.now() - 3 * 3600e3).toISOString();
  // What the land managers posted, for every step here. The names are made up; the shapes are the real file's.
  const far = { name: "Test Mountains Park", c: [51.03, -123.05], url: "https://bcparks.ca/" }, lake = { name: "Test Lake Park", c: [50.13, -122.93], url: "https://bcparks.ca/" };
  const long = { name: "Test Long Valley Park", c: [50.2573, -122.0033], url: "https://bcparks.ca/" };
  const CLOSURES = { v: 1, builtAt: stamp, abAt: stamp, bcAt: stamp, pcAt: stamp, onAt: stamp,
    ab: [{ id: "canmore", name: "Canmore and Area", c: [51.06, -115.35], url: "https://www.albertaparks.ca/", updated: "December 16, 2026", note: "", closures: [],
      trails: [{ n: "Highline", st: "Partially Closed", warn: "Closure (Partial): Fireguard", act: ["bike", "ebike"], url: "https://www.albertaparks.ca/" },
        { n: "Warned Rut", st: "Warning", warn: "", act: ["bike"], url: "https://www.albertaparks.ca/" }] }],
    bc: [
      // the trail's name comes after the first 220 characters of the text, in a list of closed trails
      { id: 1, title: "Park is partially closed, trail access impacted", type: "Trail closure", urgency: "Medium", closed: false, date: "2026-09-02", parks: [far],
        desc: `Portions of the park are partially closed for public health and safety. ${"The fire boundary has moved and crews are working in the area. ".repeat(4)}The trails below are closed due to proximity to the fire boundary and access:\nNorth Fork Creek Trail\nLittle South Fork Creek Trail` },
      { id: 2, title: "Bridge out on Mill Creek Trail; Old Mill Trail remains open", type: "Bridge outage", closed: false, date: "2026-10-01", desc: "", parks: [far] },
      { id: 3, title: "Temporary trail closures and repairs", type: "Park maintenance", closed: false, date: day(8), desc: "Some trails are closed for repairs.", parks: [lake] },
      { id: 4, title: "Park-use permit required for commercial activity", type: "Park access", closed: false, date: "2024-03-01", desc: "", parks: [lake] },
      { id: 5, title: "Trail washout near the lake", type: "Trail conditions", closed: false, date: day(30), desc: "", parks: [lake] },
      { id: 6, title: "Park re-opened but hazards still exist", type: "Park re-opening", closed: false, date: day(40), desc: "The park is open. Trails impacted by wildfire remain closed and are signed.", parks: [lake] },
      { id: 7, title: "Drinking water unavailable", type: "Public safety", closed: false, date: day(2), desc: "Showers are closed for the winter season.", parks: [lake] },
      // code review, 2026-12-18: closed with a date to reopen; two trails closed in one sentence; a trail named by a
      // notice of a long park, 43 km from the park's middle point; a closure that isn't about trails
      { id: 8, title: "The Marmot Creek Trail is closed until further notice and will reopen in spring.", type: "Trail closure", closed: false, date: day(12), desc: "", parks: [far] },
      { id: 9, title: "Osprey Viewpoint and Upper Tarn trails are closed due to wildfire damage", type: "Wildfire damage", closed: false, date: day(15), desc: "", parks: [far] },
      { id: 10, title: "Large sections of the Long Valley Test trail remain impassable and closed", type: "Trail conditions", closed: false, date: day(60), desc: "", parks: [long] },
      { id: 11, title: "Test Cove is closed to sewage discharge by Federal Regulation", type: "Ecosystem protection", closed: false, date: day(1), desc: "", parks: [lake] }],
    pc: [{ park: "Banff National Park", c: [51.178, -115.571], title: "Area Closure: Rundle Rock", url: "https://parks.canada.ca/", date: "2017-07-07" },
      { park: "Banff National Park", c: [51.178, -115.571], title: "Trail Closure: Spray Quarry Trail and Spray River East Trail", url: "https://parks.canada.ca/", date: day(20) }],
    on: [{ park: "Test Provincial Park", c: [45.39, -79.2], kind: "Park Notice", title: "Hemlock Bluff Trail is closed due to flooding.", desc: "", closed: true, url: "https://www.ontarioparks.ca/alerts" },
      { park: "Test Provincial Park", c: [45.39, -79.2], kind: "Park Notice", title: "The bridge on the Beaver Meadow Trail is CLOSED. A re-route is posted.", desc: "", closed: true, url: "https://www.ontarioparks.ca/alerts" }],
    // Alberta Parks' and Nova Scotia Parks' advisories (2026-12-26), as scripts/park-advisories.mjs writes them
    aaAt: stamp, nsAt: stamp,
    aa: [{ park: "Test Hills Provincial Park", c: [53.5, -112], kind: "Construction Closure", title: "Construction Closure – Wagon Rut Trail", desc: "Bank work.", closed: true, tr: ["Wagon Rut Trail"], date: day(9), url: "https://www.albertaparks.ca/" },
      { park: "Test Hills Provincial Park", c: [53.5, -112], kind: "Partial Closure", title: "Partial Closure – North Loop Area", desc: "Bank work.", closed: false, shut: ["Pioneer Rut"], date: day(9), url: "https://www.albertaparks.ca/" },
      // the code review of 2026-12-26: a closed stretch, a closed park, a trail the Kananaskis report only warns about
      { park: "Test Hills Provincial Park", c: [53.5, -112], kind: "Construction Closure", title: "Construction Closure – Stretch Rut Trail", desc: "Sections of the trail are closed.", closed: true, part: true, tr: ["Stretch Rut Trail"], date: day(9), url: "https://www.albertaparks.ca/" },
      { park: "Test Dale Provincial Park", c: [55, -115], kind: "Notice", title: "Test Dale Provincial Park is closed for the season.", desc: "", closed: true, whole: true, date: day(9), url: "https://www.albertaparks.ca/" },
      { park: "Kananaskis Country", c: [50.9, -114.85], wide: true, rep: true, kind: "Closure", title: "Closure – Warned Rut Trail", desc: "", closed: true, tr: ["Warned Rut Trail"], date: day(9), url: "https://www.albertaparks.ca/" }],
    ns: [{ park: "Test Shore Provincial Park", c: [45, -63], kind: "Advisory", title: "Gull Point Trail closed", desc: "", closed: true, url: "https://parks.novascotia.ca/advisories" }] };

  // ---------- C2: no signal for the closures file on a bike trip ----------
  // "Closures and warnings" said "Nothing posted near the trip…" with a fresh "checked" time, and the list saved with
  // the trip was replaced by an empty one.
  {
    const p = await phone(), { page } = p;
    const camp = { id: "n1", name: "Test Camp", kind: "camp", lat: 51.16, lon: -115.56, tags: {} };
    const trip = (id, snap) => ({ id, sport: "bike", hut: camp, name: "Banff " + id, date: day(-1), nights: 2, people: 2, at: Date.now(), lines: [], camps: { 0: camp }, own: [], hide: [], ...(snap ? { warnSnap: snap } : {}) });
    const old = Date.now() - 2 * 864e5;
    await page.addInitScript((trips) => { try { if (!localStorage.getItem("tf:bikeTrips")) localStorage.setItem("tf:bikeTrips", JSON.stringify(trips)); localStorage.setItem("tf:sport", JSON.stringify("mtb")); } catch {} },
      [trip("bt1", { at: old, warn: [{ bad: true, text: "Trail Closure: Spray Quarry Trail and Spray River East Trail", src: "Parks Canada", url: "https://parks.canada.ca/" }] }), trip("bt2")]);
    await page.route("**/data/closures.json*", (r) => r.abort());
    await step(p, "mtbhunt", "Pass 5: a bike trip with no signal keeps its saved closures and never says nothing is posted", async () => {
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.waitForFunction(() => window.tfTrips && window.tfTrips.bike && window.tfClosures, null, { timeout: 30_000 });
      const near = await page.evaluate(async () => { const l = await window.tfClosures.near([51.16, -115.56], 25); return { n: l.length, failed: !!l.failed }; });
      if (near.n || !near.failed) throw new Error(`near() with no closures file answers ${JSON.stringify(near)}, not an empty list marked failed`);
      const run = (i) => page.evaluate(async (i) => {
        const t = JSON.parse(localStorage.getItem("tf:bikeTrips"))[i];
        window.tfTrips.bike.start(t);
        const el = () => document.getElementById("tpPark");
        for (let k = 0; k < 40 && !(el() && /Couldn't check|Nothing posted/.test(el().innerText)); k++) await new Promise((ok) => setTimeout(ok, 250));
        return { park: el() ? el().innerText : "", snap: JSON.parse(localStorage.getItem("tf:bikeTrips")).find((x) => x.id === t.id).warnSnap || null };
      }, i);
      const a = await run(0);
      if (/Nothing posted/.test(a.park)) throw new Error("with no signal the trip says nothing is posted near it");
      if (!/Spray Quarry/.test(a.park) || !/Couldn't check right now/.test(a.park)) throw new Error(`the saved closure or the "couldn't check" line is missing: "${a.park.replace(/\s+/g, " ").slice(0, 140)}"`);
      if (!a.snap || (a.snap.warn || []).length !== 1 || a.snap.at !== old) throw new Error(`the saved list was changed: ${JSON.stringify(a.snap).slice(0, 120)}`);
      // the day as the phone's own clock has it, not this script's (the check runs on UTC; from 4 PM Pacific the two
      // days differ, and this step failed on main every evening: 2026-12-18)
      const oldDay = await page.evaluate((o) => new Date(o).getDate(), old);
      if (!new RegExp(`checked [^.]*\\b${oldDay}\\b`).test(a.park)) throw new Error(`the saved list doesn't keep its own time: "${a.park.replace(/\s+/g, " ").slice(-160)}"`);
      // a trip that never got a read: no list, no "nothing posted", no time
      await page.evaluate(() => { const T = window.tfTrips.bike; if (T.close) T.close(); });
      const b = await run(1);
      if (/Nothing posted|checked/i.test(b.park) || !/Couldn't check right now/.test(b.park)) throw new Error(`a trip never checked reads "${b.park.replace(/\s+/g, " ").slice(0, 160)}"`);
      await page.evaluate(() => { const T = window.tfTrips.bike; if (T.close) T.close(); });
    }, 0);
    await p.ctx.close();
  }

  // ---------- the bell: lift trails, "likely", calendar days ----------
  {
    const p = await phone(), { page } = p;
    // 11:59 PM yesterday by the phone's own clock (this script's clock is UTC: after 4 PM Pacific its "yesterday
    // evening" was the phone's today, and the step failed on main: 2026-12-18)
    const y = new Date(await page.evaluate(() => { const y = new Date(); y.setDate(y.getDate() - 1); y.setHours(23, 59, 0, 0); return y.getTime(); }));
    await page.addInitScript(() => { try {
      localStorage.setItem("tf:sport", JSON.stringify("mtb"));
      localStorage.setItem("tf:notify", JSON.stringify({ zones: ["wh"], since: "2026-11-01T00:00:00Z" }));
      localStorage.setItem("tf:loamArea", "true");
    } catch {} });
    await page.route("**/account.js*", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_ACCOUNT }));
    await page.route(/\/ca\/new-trails\.json/, (r) => r.fulfill({ status: 404, body: "" }));
    await page.route(/\/data\/new-trails\.json/, (r) => json(r, { v: 1, items: [
      { ids: [990077], z: "wh", at: new Date().toISOString(), ft: y.toISOString(), u: "SomeMapper", name: "Pass Five Test Trail", tags: { highway: "path", mtb: "yes", "mtb:scale:imba": "1" }, routes: [], c: [50.131, -122.932] }] }));
    await page.route(/open-meteo/, (r) => r.abort());
    // the bell asks which trails are closed now: from the notices above, never today's data/closures.json (a job
    // rebuilds it every few hours)
    await page.route("**/data/closures.json*", (r) => json(r, CLOSURES));
    await step(p, "mtbhunt", "Pass 5: the bell leaves lift trails out of region loam, says likely, and counts days by the calendar", async () => {
      await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
      await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
      await page.waitForFunction(() => window.tfZoneTrails && window.tfLoamAt && document.querySelector(".brand .notify-btn"), null, { timeout: 30_000 });
      const r = await page.evaluate(async () => {
        const W = window, mk = (name, c, lift) => ({ name, id: 1, ids: [1], kind: "MTB", c, tags: {}, geom: [c, c], m: 900, lvl: null, off: true, cat: "mtb", lift });
        // B3: a trail only the lifts reach (Whistler Bike Park) and a pedal trail (Lost Lake), both turning prime tomorrow.
        W.tfZoneTrails = async (id) => (id === "wh" ? [mk("Lift Test Line", [50.0942, -122.9624], true), mk("Pedal Test Trail", [50.1309, -122.9316], false)] : []);
        W.tfLoamAt = async (pts) => pts.map(() => 70); W.tfSnowAt = async (pts) => pts.map(() => 0); W.tfFrozenAt = async (pts) => pts.map(() => false);
        W.tfLoamSoon = async (pts) => pts.map(() => ({ d: "2099-01-01", day: "tomorrow", v: 50 })); W.tfLoamAsOf = (pts) => pts.map(() => null);
        localStorage.setItem("tf:notify", JSON.stringify({ zones: ["wh"], since: "2026-11-02T00:00:00Z" }));
        W.dispatchEvent(new Event("tf:setting"));
        const loam = () => document.getElementById("ntLoamItems"), items = () => document.getElementById("ntItems");
        for (let i = 0; i < 60 && !/Lost Lake|Whistler Bike Park/.test(loam() ? loam().textContent : ""); i++) await new Promise((ok) => setTimeout(ok, 250));
        document.querySelector(".brand .notify-btn").click();
        for (let i = 0; i < 40 && !/Pass Five Test Trail/.test(items() ? items().textContent : ""); i++) await new Promise((ok) => setTimeout(ok, 250));
        const out = { loam: loam() ? loam().textContent.replace(/\s+/g, " ") : "", items: items() ? items().textContent.replace(/\s+/g, " ") : "" };
        const d = document.querySelector("dialog.notify"); if (d && d.open) d.close();
        return out;
      });
      if (!/Lost Lake/.test(r.loam)) throw new Error(`the bell's loam list has no Lost Lake line: "${r.loam.slice(0, 140)}"`);
      // B3: region alerts counted lift-only bike park trails.
      if (/Whistler Bike Park/.test(r.loam)) throw new Error("the bell's region loam counts a lift-only bike park trail");
      // B11: "Prime loam tomorrow" promised it; the title for now already said "Likely".
      if (!/Likely prime loam tomorrow/.test(r.loam)) throw new Error(`the bell's line for a coming day doesn't say likely: "${r.loam.slice(0, 140)}"`);
      // B10: a trail first mapped at 11:59 PM yesterday read "today" for the next 24 hours.
      if (!/mapped yesterday/.test(r.items)) throw new Error(`a trail mapped at 11:59 PM yesterday reads "${r.items.slice(0, 140)}"`);
    }, 0);
    await p.ctx.close();
  }

  // ---------- the rest, with the land managers' notices above ----------
  const p = await phone(), { page } = p;
  await page.addInitScript(() => { try { localStorage.setItem("tf:sport", JSON.stringify("mtb")); } catch {} });
  await page.route("**/account.js*", (r) => r.fulfill({ contentType: "text/javascript", body: FAKE_ACCOUNT }));
  await page.route("**/data/closures.json*", (r) => json(r, CLOSURES));
  // Clouds: one model's numbers for every spot asked for (80% cloud, 0.5 mm/h of rain).
  await page.route(/api\.open-meteo\.com\/v1\/forecast\?.*models=gem_seamless/, (r) => {
    const u = new URL(r.request().url()), n = u.searchParams.get("latitude").split(",").length, vars = u.searchParams.get("hourly").split(","), t0 = Math.floor(Date.now() / 3600e3) * 3600;
    const one = () => ({ elevation: 700, hourly: { time: Array.from({ length: 73 }, (_, i) => t0 + i * 3600), ...Object.fromEntries(vars.map((v) => [v, Array(73).fill(v === "cloud_cover" || v === "cloud_cover_low" ? 80 : v === "precipitation" ? 0.5 : 0)])) } });
    return json(r, n === 1 ? one() : Array.from({ length: n }, one));
  });
  // Radar and its forecast: the times each layer has, and 1.2 at the map centre; no pictures.
  await page.route(/geo\.weather\.gc\.ca\/geomet/, (r) => {
    const u = new URL(r.request().url()), q = (k) => u.searchParams.get(k) || "", now = Math.floor(Date.now() / 1000), z = (t) => new Date(t * 1000).toISOString().replace(/\.\d+Z$/, "Z");
    if (/GetCapabilities/i.test(q("request"))) {
      const radar = /^RADAR/.test(q("layer")), t3 = Math.ceil(now / 10800) * 10800, r6 = Math.floor(now / 360) * 360;
      return r.fulfill({ contentType: "text/xml", headers: { "access-control-allow-origin": "*" }, body: `<Layer><Dimension name="time" units="ISO8601">${radar ? `${z(r6 - 10800)}/${z(r6)}/PT6M` : `${z(t3)}/${z(t3 + 72 * 3600)}/PT3H`}</Dimension></Layer>` });
    }
    if (/GetFeatureInfo/i.test(q("request"))) return json(r, { features: [{ properties: { value: 1.2 } }] });
    if (/GetCoverage/i.test(q("request"))) {   // the forecast's numbers for the view: nothing falling
      const sub = Object.fromEntries(u.searchParams.getAll("subset").map((x) => { const m = x.match(/^(\w+)\(([-\d.]+),([-\d.]+)\)$/); return [m[1], [+m[2], +m[3]]]; }));
      const cell = +(u.searchParams.getAll("resolution")[0].match(/\(([\d.]+)\)/) || [0, 0.1])[1], nc = Math.max(1, Math.round((sub.lon[1] - sub.lon[0]) / cell)), nr = Math.max(1, Math.round((sub.lat[1] - sub.lat[0]) / cell));
      return r.fulfill({ contentType: "text/plain", headers: { "access-control-allow-origin": "*" }, body: `ncols ${nc}\nnrows ${nr}\nxllcorner ${sub.lon[0]}\nyllcorner ${sub.lat[0]}\ncellsize ${cell}\nNODATA_value -9999\n${Array.from({ length: nr }, () => Array(nc).fill(0).join(" ")).join("\n")}\n` });
    }
    return r.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "" });
  });
  let ready = false;
  await step(p, "mtbhunt", "Pass 5: closures and conditions: open", async () => {
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.waitForFunction(() => window.tfLoamAt && window.tfZoneTrails && window.tfClosures && window.tfTodayOpen && window.tfAsOf, null, { timeout: 30_000 });
    await page.evaluate(() => window.tfClosures.load());
    ready = true;
  }, 300);
  if (!ready) { await p.ctx.close(); return; }

  // B1 (rule 13): Relay Creek Trail, South Chilcotin, was in a BC Parks "Trail closure" list (advisory 3533) and still
  // opened as a normal trail with Ride it and Go to trail; closedSync answered nothing, so Go ride, Prime loam and loam
  // alerts could suggest it. C5: "Highline" in Invermere (BC) read "closed (Alberta Parks)" from Canmore's row, itself
  // only "Partially Closed"; "Rundle" read "closed (Parks Canada)" from "Area Closure: Rundle Rock".
  await step(p, "mtbhunt", "Pass 5: a park notice closes the trail it names, and only that one", async () => {
    const bad = await page.evaluate(async () => {
      const C = window.tfClosures, out = [], is = (name, c, want, why) => { const got = C.closedSync({ name, center: c }); if (got !== want) out.push(`${why}: "${name}" reads ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
      const at = [51.1, -123.1];
      is("North Fork Creek Trail", at, "closed (BC Parks)", "a trail in a BC Parks list of closed trails (B1)");
      is("Little South Fork Creek Trail", at, "closed (BC Parks)", "the longer name in the same list (B1)");
      is("South Fork Creek Trail", at, null, "a short name inside a longer one in the same park (B1)");
      is("North Fork Creek Trail", [49.3, -123.1], null, "a same-named trail 200 km from the park (B1)");
      is("Mill Creek Trail", at, null, "a trail a notice only names (bridge out) (B1)");
      is("Old Mill Trail", at, null, "a trail the notice says remains open (B1)");
      is("Hemlock Bluff Trail", [45.4, -79.21], "closed (Ontario Parks)", "an Ontario Parks closed alert naming the trail (B1)");
      is("Wagon Rut Trail", [53.51, -112.01], "closed (Alberta Parks)", "an Alberta Parks advisory closing the trail");
      is("Pioneer Rut Trail", [53.51, -112.01], "closed (Alberta Parks)", "a trail an Alberta advisory's text says is closed");
      is("Ridge Rut Trail", [53.51, -112.01], null, "another trail in that park");
      is("Stretch Rut Trail", [53.51, -112.01], null, "a trail closed on a stretch only");
      is("Warned Rut Trail", [51.06, -115.35], "closed (Alberta Parks)", "an advisory closing a trail the Kananaskis report only warns about");
      if (!(await C.near([51.06, -115.35], 10)).some((x) => x.bad && /Warned Rut/.test(x.text))) out.push("Where to ride today lacks a Kananaskis Country closure");
      is("Gull Point Trail", [45.01, -63.01], "closed (Nova Scotia Parks)", "a Nova Scotia Parks advisory closing the trail");
      is("Beaver Meadow Trail", [45.4, -79.21], null, "a trail whose bridge is closed, with a re-route (B1)");
      is("Highline", [50.55, -115.991], null, "Highline in Invermere, 75 km from Canmore's report (C5)");
      is("Highline", [51.07, -115.36], "partly closed (Alberta Parks)", "Canmore's Highline, Partially Closed (C5)");
      is("Rundle", [51.178, -115.571], null, "Rundle, from Area Closure: Rundle Rock (C5)");
      is("Spray Quarry", [51.178, -115.571], "closed (Parks Canada)", "a trail a Parks Canada closure names");
      is("Spray River", [51.178, -115.571], null, "a short name inside Spray River East Trail (C5)");
      // Code review, 2026-12-18: "is closed until further notice and will reopen in spring" read as reopened; of two
      // trails before "are closed" only the last was closed.
      is("Marmot Creek Trail", at, "closed (BC Parks)", "a closed trail with a date to reopen (review)");
      is("Osprey Viewpoint Trail", at, "closed (BC Parks)", "the first of two trails that are closed (review)");
      is("Upper Tarn", at, "closed (BC Parks)", "the last of two trails that are closed (review)");
      // The card: the rule, its source and date lead it, the whole text is read, and it offers no Ride it.
      const card = async (name, c) => {
        const el = document.createElement("div");
        el.innerHTML = `<div class="d-head">${name}</div><div id="closures"></div>`;
        document.body.append(el);
        await C.show({ name, center: c, tags: { name } });
        const lead = el.querySelector(".cl-lead"), r = { closed: el.classList.contains("cl-closed"), lead: lead ? lead.innerText.replace(/\s+/g, " ") : "", bad: !!(lead && lead.querySelector(".cl-box.bad")), all: el.innerText.replace(/\s+/g, " ") };
        el.remove(); C.forget();
        return r;
      };
      let k = await card("North Fork Creek Trail", at);
      if (!k.closed || !k.bad) out.push("the card of a trail BC Parks lists as closed doesn't lead with it or still offers Ride it (B1)");
      if (!/BC Parks lists this trail as closed/.test(k.lead) || !/Sep\.? 2/.test(k.lead) || !/Test Mountains Park/.test(k.lead) || !/North Fork Creek Trail/.test(k.lead)) out.push(`the lead lacks the rule, its source, date or the full text: "${k.lead.slice(0, 160)}" (B1)`);
      k = await card("Mill Creek Trail", at);
      if (k.closed || !/BC Parks notice naming this trail/.test(k.lead)) out.push(`a notice that only names the trail should sit high on its card without closing it: closed ${k.closed}, "${k.lead.slice(0, 100)}" (B1)`);
      k = await card("Marmot Creek Trail", at);
      if (!k.closed || !/BC Parks lists this trail as closed/.test(k.lead)) out.push("a trail closed with a date to reopen doesn't lead its card with the closure, or still offers Ride it (review)");
      // A notice naming the whole trail was dropped past 35 km from the park's middle point (a long park's far end).
      k = await card("Long Valley Test Trail", [50.2573, -122.605]);
      if (k.closed || !/BC Parks notice naming this trail/.test(k.lead) || !/Test Long Valley Park/.test(k.lead)) out.push(`a notice naming a trail 43 km from its park's middle point isn't on its card: "${k.lead.slice(0, 100)}" (review)`);
      k = await card("South Fork Creek Trail", at);
      if (k.closed || k.lead) out.push("a short name inside a longer one leads its card with the other trail's closure (B1)");
      k = await card("Hemlock Bluff Trail", [45.4, -79.21]);
      if (!k.closed || !/Ontario Parks lists this trail as closed/.test(k.lead)) out.push("an Ontario Parks closed alert naming the trail doesn't lead its card (B1)");
      k = await card("Wagon Rut Trail", [53.51, -112.01]);
      if (!k.closed || !/Alberta Parks lists this trail as closed/.test(k.lead) || !/checked /.test(k.lead)) out.push(`an Alberta Parks advisory doesn't lead its trail's card with its source and age: "${k.lead}"`);
      k = await card("Valley Rut Trail", [55.01, -115.01]);
      if (!/Test Dale Provincial Park is closed for the season/.test(k.lead)) out.push(`a park closed whole doesn't lead the card of a trail at its middle: "${k.lead}"`);
      k = await card("Gull Point Trail", [45.01, -63.01]);
      if (!k.closed || !/Nova Scotia Parks lists this trail as closed/.test(k.lead)) out.push(`a Nova Scotia Parks advisory doesn't lead its trail's card: "${k.lead}"`);
      k = await card("Hemlock Bluff Trail", [45.4, -79.21]);
      // B6 (rule 9): Parks Canada bulletins printed no date (a 2017 one read like last week's); Ontario gives none.
      if (!/checked /.test(k.lead)) out.push(`the Ontario Parks alert doesn't say when it was checked: "${k.lead.slice(-120)}" (B6)`);
      k = await card("Rundle", [51.178, -115.571]);
      if (k.closed) out.push("Rundle's card reads closed from Area Closure: Rundle Rock (C5)");
      if (!/Rundle Rock\s*Jul\.? 7, 2017/.test(k.all)) out.push(`a Parks Canada bulletin shows no date: "${k.all.slice(0, 200)}" (B6)`);
      k = await card("Highline", [51.07, -115.36]);
      if (!/Partially Closed/.test(k.lead)) out.push("Canmore's Highline doesn't lead with Alberta Parks' own status (C5)");
      return out;
    });
    if (bad.length) throw new Error(bad.join("; "));
  }, 0);

  // B2 (rules 13, 9): Where to ride today dropped real trail closures by their type (Shannon Falls' "Temporary trail
  // closures and repairs" is "Park maintenance"), kept 2024 "Park-use permit required…" notices, and showed each with no
  // agency, no date, in no order. B8 (rule 5): it showed only "Finding where you are…" for up to 8 s. B4 (rule 9):
  // "Ground likely frozen now" came from a ready-made file hours old with no time, and the live value never landed.
  // B14: "All trail likely under snow" for an area of one trail.
  await step(p, "mtbhunt", "Pass 5: Where to ride today opens at once, dates its closures, and says how old file readings are", async () => {
    const r = await page.evaluate(async () => {
      const W = window, out = { bad: [] }, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const near = await W.tfClosures.near([50.1309, -122.9316], 5);
      out.near = near.map((x) => `${x.bad ? "!" : ""}${x.text} [${x.src}, ${x.date}]`);
      const c = [50.131, -122.932];
      W.tfZoneTrails = async (id) => (id === "wh" ? [{ name: "Solo Test Trail", id: 11, ids: [11], kind: "MTB", c, tags: {}, geom: [c, [50.132, -122.933]], m: 900, lvl: null, off: true, cat: "mtb", lift: false }] : []);
      let n = 0, open; const gate = new Promise((ok) => { open = ok; }), fileAt = Date.now() - 5 * 3600e3;
      // The first read is the ready-made file's (frozen, 5 hours old); the second is live (thawed), and waits for the gate.
      W.tfLoamAt = async (pts) => { n++; if (n > 1) await gate; return pts.map(() => 50); };
      W.tfLoamSoon = async (pts) => pts.map(() => null); W.tfSnowAt = async (pts) => pts.map(() => 0); W.tfSnowSrcAt = (pts) => pts.map(() => "om");
      W.tfFrostAt = async (pts) => pts.map(() => (n > 1 ? 0 : 2)); W.tfLoamAsOf = (pts) => pts.map(() => (n > 1 ? null : fileAt));
      // A phone that takes its time to say where it is, with no dot on the map yet.
      W.tfToday.you = () => null;
      navigator.geolocation.getCurrentPosition = (ok) => { W.__fix = ok; };
      W.tfLeaflet.setView([50.115, -122.96], 13, { animate: false });
      const t0 = Date.now();
      W.tfTodayOpen();
      const $ = (s) => document.querySelector("dialog.today " + s), txt = (s) => ($(s) && !$(s).hidden ? $(s).textContent.replace(/\s+/g, " ") : "");
      for (let i = 0; i < 80 && !/frozen/.test(txt(".td-frozen")); i++) await sleep(100);
      out.ms = Date.now() - t0;
      out.from1 = txt("#tdFrom"); out.frozen1 = txt(".td-frozen");
      const area = $(".td-area");
      for (let i = 0; i < 40 && !/closure/.test(txt(".td-close")); i++) await sleep(100);
      out.close = txt(".td-close");
      // the phone's fix arrives, 60 m from the middle of the map: the line changes, nothing is drawn again
      if (W.__fix) W.__fix({ coords: { latitude: 50.1155, longitude: -122.9602 } });
      await sleep(300);
      out.from2 = txt("#tdFrom"); out.same = area === $(".td-area");
      open();
      for (let i = 0; i < 60 && !/prime/.test(txt(".td-loam")); i++) await sleep(100);
      out.loam2 = txt(".td-loam"); out.frozen2 = txt(".td-frozen"); out.reads = n;
      // B14 and B4, snow: one trail under 12 cm, from the file both times.
      n = 0; W.tfLoamAt = async (pts) => { n++; return pts.map(() => 50); }; W.tfSnowAt = async (pts) => pts.map(() => 12); W.tfFrostAt = async (pts) => pts.map(() => 0); W.tfLoamAsOf = W.tfSnowAsOf = (pts) => pts.map(() => fileAt);
      W.tfTodayOpen();
      for (let i = 0; i < 80 && !/snow/.test(txt(".td-snow")); i++) await sleep(100);
      await sleep(300);
      out.snow = txt(".td-snow"); out.reads2 = n;
      const d = document.querySelector("dialog.today"); if (d && d.open) d.close();
      return out;
    });
    const bad = [];
    // B2
    if (!/^!Temporary trail closures and repairs \(Test Lake Park\) \[BC Parks, /.test(r.near[0] || "")) bad.push(`a closure filed as "Park maintenance" isn't first in the area's notices: ${JSON.stringify(r.near).slice(0, 200)} (B2)`);
    if (r.near.some((x) => /permit/i.test(x))) bad.push("a 2024 park-use permit notice is listed with the closures (B2)");
    if (!r.near.some((x) => /Trail washout/.test(x))) bad.push("a warning about a trail was dropped (B2)");
    if (!r.near.some((x) => /Park re-opened/.test(x))) bad.push("a notice whose text says trails remain closed was dropped for its type (B2)");
    if (r.near.some((x) => /Drinking water/.test(x))) bad.push("a notice about closed showers is listed with the trail closures (B2)");
    // Code review, 2026-12-18: "… is closed to sewage discharge" (Ecosystem protection) was listed as a red closure.
    if (r.near.some((x) => /sewage/.test(x)) || /sewage/.test(r.close)) bad.push("a closure that isn't about trails, roads, access or the park is listed with the trail closures (review)");
    if (!/Temporary trail closures and repairs \(Test Lake Park\)\s*\(BC Parks, [A-Z][a-z]{2}\.? \d+\).*Trail washout near the lake/.test(r.close)) bad.push(`the area's closures line lacks the agency and date, or isn't newest first: "${r.close.slice(0, 200)}" (B2)`);
    // B8
    if (/Finding where you are/.test(r.from1) || !/middle of the map/.test(r.from1)) bad.push(`with a slow location the card starts with "${r.from1.slice(0, 60)}" (B8)`);
    if (r.ms > 2000) bad.push(`the first area took ${r.ms} ms to show (B8)`);
    if (!/^From where you are/.test(r.from2) || !r.same) bad.push(`a fix 60 m away: the line reads "${r.from2.slice(0, 40)}", the areas were ${r.same ? "kept" : "drawn again"} (B8)`);
    // B4 and B14
    if (!/^The trail: ground likely frozen as of /.test(r.frozen1) || /now/.test(r.frozen1)) bad.push(`frozen ground from a 5-hour-old file reads "${r.frozen1}" (B4, B14)`);
    if (r.reads !== 2 || !/prime/.test(r.loam2) || r.frozen2) bad.push(`the live reading never replaced the file's: ${r.reads} read(s), "${r.loam2}", "${r.frozen2}" (B4)`);
    if (!/^\s*The trail: likely under snow \(up to about 12 cm, Open-Meteo snow depth, an estimate, as of /.test(r.snow)) bad.push(`snow on an area of one trail, from the file, reads "${r.snow}" (B14, B4)`);
    if (r.reads2 > 2) bad.push(`the card read the loam ${r.reads2} times (B4)`);
    if (bad.length) throw new Error(bad.join("; "));
  }, 0);

  // B13 (rule 9): the forecast line at the map centre gave one model's numbers with no "estimate", source or time.
  await step(p, "mtbhunt", "Pass 5: the Clouds and Radar forecast lines say whose estimate they are and when it was read", async () => {
    const r = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), W = window, out = {};
      W.tfLeaflet.setView([50.115, -122.96], 11, { animate: false });
      const line = (id) => { const el = document.getElementById(id), s = el && el.querySelector(".cl-src"); return { text: el ? el.textContent : "", src: s ? s.textContent : "", h: el ? el.getBoundingClientRect().height : 0, w: el ? el.scrollWidth - el.clientWidth : 0, block: s ? getComputedStyle(s).display : "" }; };
      document.getElementById("cloudBtn").click();
      for (let i = 0; i < 80 && !/% cloud/.test(line("clHere").text); i++) await sleep(150);
      out.cl = line("clHere");
      document.getElementById("cloudBtn").click();
      document.getElementById("radarBtn").click();
      for (let i = 0; i < 60 && !/Map centre/.test(line("rdHere").text); i++) await sleep(150);
      const fc = document.querySelector('#rdBar [data-j="fc"]');
      if (fc) fc.click();
      for (let i = 0; i < 80 && !/^Forecast, /.test(line("rdHere").text); i++) { if (i % 10 === 9) W.tfLeaflet.panBy([2, 0], { animate: false }); await sleep(150); }
      out.rd = line("rdHere");
      document.getElementById("radarBtn").click();
      return out;
    });
    const bad = [];
    if (!/% cloud/.test(r.cl.text)) bad.push(`no Clouds forecast line: "${r.cl.text.slice(0, 80)}"`);
    else if (!/^Estimate: Environment Canada model \(Open-Meteo\), read \S/.test(r.cl.src)) bad.push(`the Clouds line doesn't say whose estimate it is and when it was read: "${r.cl.text.slice(0, 120)}"`);
    if (!/^Forecast, /.test(r.rd.text)) bad.push(`no Radar forecast line: "${r.rd.text.slice(0, 80)}"`);
    else if (!/^Estimate: Environment Canada RDPS model, read \S/.test(r.rd.src)) bad.push(`the Radar forecast line doesn't say whose estimate it is and when it was read: "${r.rd.text.slice(0, 140)}"`);
    // at 430 px: the source on a line of its own, nothing wider than the bar, three short lines at most
    for (const [k, x] of [["Clouds", r.cl], ["Radar", r.rd]]) if (x.src && (x.block !== "block" || x.w > 1 || x.h > 60)) bad.push(`the ${k} line wraps badly: ${Math.round(x.h)} px high, ${x.w} px too wide`);
    if (bad.length) throw new Error(bad.join("; "));
  }, 0);
  await p.ctx.close();
}
