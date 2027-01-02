// Closed means closed, and every condition says where it comes from and how old it is (rules 9 and 13 check in every
// sport, Friday tests, 2027-01-01). Called by scripts/phone-test.mjs: closedAgeCheck({ phone, step, SITE, wait, SPORTS }).
// What the check found on the live site, each step below failing before its fix:
//  - Fishing: only BC lakes with a line of their own led with "Closed to fishing now". Alberta's Flat Creek (open April 1
//    to October 31), New Brunswick's closed rivers, an Ontario lake that is a fish sanctuary, waters under a Quebec zone
//    with every season over, BC streams under a region's "No fishing in streams" and a Yukon river in its closed dates all
//    showed "Plan a fishing trip here" on January 1, and the streams led Where to fish today.
//  - Alberta's rules table marked every season "open today", whatever the date.
//  - Fishing and Hunting at Sooke Lake and the upper Capilano, drinking water areas closed to the public: a trip button.
//  - Hunting in an Ontario, Nova Scotia, New Brunswick or Newfoundland provincial park: a trip button, no rule.
//  - Where to fish today gave no source or age for its river levels.
//  - A BC recreation site's closure sat far down its card, with no date, and Adventure moto offered closed sites to sleep.
//  - Hunting in downtown Halifax and Old Quebec: "In season today: Snowshoe hare" with a trip button and no word on shooting in
//    town (only BC and Alberta had town outlines); "can I hunt in Banff" got "No hunting zone found here" and "See the
//    seasons here" from Ask (339 real questions, 2027-01-01).
//  - Adventure moto said "No park, reserve or closure mapped here." at Sooke Lake, with no source or date anywhere.
const JAN = "2027-01-02T19:00:00Z";
const AB = { at: [50.93, -115.13], body: [{ waterBodyOfficialName: "FLAT CREEK", regulations: [
  { species: "CUTTHROAT TROUT", season: "OPEN APR. 1 - JUN. 15", seasonStatus: "OPEN", bagLimit: 0 }, { species: "MOUNTAIN WHITEFISH", season: "OPEN JUN. 16 - OCT. 31", seasonStatus: "OPEN", bagLimit: 5 }] }] };
const QC = { updated: "2026-12-28", zones: { 9: [["From April 24th, 2026 to September 12th, 2026", "Brook trout", "10 in all"], ["From May 15th, 2026 to November 30th, 2026", "Walleye", "6 in all"]] }, waters: {} };
const NB = { results: [{ layerName: "Water Closed to Angling", attributes: { WATER_NAME: "Cains River", CLOSE_START_DATE: "1/1/2000 12:00:00 AM", CLOSE_END_DATE: "4/14/2000 12:00:00 AM", CLOSE_START_DATE2: "10/16/2000 12:00:00 AM", CLOSE_END_DATE2: "12/31/2000 12:00:00 AM" } }] };
// A square of 0.06 degrees round a place, as the data files write an outline (first point, then steps, in 1/10,000).
const square = ([la, lo]) => ({ b: [la - 0.03, lo - 0.03, la + 0.03, lo + 0.03], g: [[Math.round((la - 0.03) * 1e4), Math.round((lo - 0.03) * 1e4), 600, 0, 0, 600, -600, 0]] });
const TOWNS = { ns: [44.6486, -63.586, "Halifax"], qc: [46.813, -71.208, "Québec"] }, BANFF = [51.1751, -115.5721, "Banff"], FOREST = [44.95, -62.5, "Forest"], JAW = [44.95, -62.5, "Moose Jaw"];   // the last: the name only, in Nova Scotia's woods
const SOOKE = [48.56, -123.69], CAP = [49.505, -123.1];

export async function closedAgeCheck(h) {
  const { phone, step, SITE, wait, SPORTS } = h;
  const json = (body) => ({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  const open = async (sport, api) => {
    const p = await phone(), { page } = p;
    await page.clock.setFixedTime(new Date(JAN));
    if (sport === "moto") await page.addInitScript(() => { try { localStorage.setItem("tf:motoLayers2", JSON.stringify(["camp"])); } catch {} });
    await page.route(/fisheries_regulations\/MapServer\/\d\/query/, (r) => r.fulfill(json({ features: [{ attributes: { WB_ID: 1, Common_Name: "FLAT CREEK", FMZ: "ES1" } }] })));
    await page.route(/Fisheries\/Regulation\?/, (r) => r.fulfill(json(AB.body)));
    await page.route(/Fishing_Regs_Site\/Closed_Rivers_Lakes\//, (r) => r.fulfill(json(NB)));
    await page.route(/Fishing_Regs_Site\/Rivers_Lakes\//, (r) => r.fulfill(json({ results: [] })));
    await page.route(/PlansEauExceptions\/MapServer/, (r) => r.fulfill(json({ features: [] })));
    await page.route("**/data/fishing/qcrules.json*", (r) => r.fulfill(json(QC)));
    // Adventure moto: the closed recreation site of its step is a campsite on OpenStreetMap too, 100 m away.
    await page.route("**/ca/moto/camp.json*", (r) => r.fulfill(json({ list: [[48.601, -123.9, "Test Twin Camp", "camp"], [48.7, -123.8, "Test Free Camp", "camp free"]] })));
    // The water areas as the data jobs write them: a run before them has none yet.
    const add = (glob, key, mk) => page.route(glob, async (r) => { const x = await r.fetch(), j = await x.json(); j[key] = j[key].filter((z) => z.t !== "water" && z.k !== "water").concat(mk); await r.fulfill(json(j)); });
    await add("**/data/fishing/zones.json*", "zones", [[SOOKE, "crd", "Test Sooke water supply area"], [CAP, "mv", "Test Capilano water supply area"]].map(([at, o, n], i) => ({ k: "noer", id: `ws${i}`, n, p: "bc", t: "water", o, ...square(at) })));
    await add("**/data/hunting/areas.json*", "areas", [[SOOKE, "crd", "Test Sooke water supply area"], [CAP, "mv", "Test Capilano water supply area"]].map(([at, o, n]) => ({ k: "water", n, o, ...square(at) })));
    // The towns as the data job writes them (a run before them has none), and the place search's answer for each name.
    for (const [pv, [la, lo, n]] of Object.entries(TOWNS)) await page.route(`**/data/hunting/areas-${pv}.json*`, async (r) => { const j = await (await r.fetch()).json(); j.areas = j.areas.filter((z) => z.k !== "town").concat({ k: "town", n, p: pv, ...square([la, lo]) }); await r.fulfill(json(j)); });
    await page.route(/nominatim\.openstreetmap\.org\/search/, (r) => { const q = (new URL(r.request().url()).searchParams.get("q") || "").toLowerCase(), t = [...Object.values(TOWNS), BANFF, FOREST, JAW].find(([, , n]) => q.startsWith(n.toLowerCase()));
      return r.fulfill(json(t ? [{ lat: String(t[0]), lon: String(t[1]), name: t[2], display_name: `${t[2]}, Canada`, category: "place", type: "city", addresstype: "city", importance: 0.8, address: { country_code: "ca" } }] : [])); });
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate((s) => { const el = document.getElementById("sport"); el.value = s; el.dispatchEvent(new Event("change")); }, sport);
    await page.waitForFunction((k) => window[k] && window[k].spot, api, { timeout: 15_000 });
    return p;
  };
  // Opens a spot and reads its card: the note it leads with (waits up to ms for one), and what invites the activity.
  const spot = async (page, c, at, ms, title) => {
    await page.evaluate(([c, a, b, t]) => { window.tfLeaflet.setView([a, b], 12, { animate: false }); window[c.api].spot(a, b, t); }, [c, ...at, title]);
    await page.waitForFunction((c) => { const s = document.querySelector(c.card); return s && s.offsetParent !== null && s.querySelector(`${c.stop}, .tp-place-go`); }, c, { timeout: 15_000 }).catch(() => {});
    await page.waitForFunction((c) => !!document.querySelector(`${c.card} ${c.stop}`), c, { timeout: ms }).catch(() => {});
    await wait(400);
    return page.evaluate((c) => { const s = document.querySelector(c.card), on = (e) => e.offsetParent !== null, n = s.querySelector(c.stop);
      return { stop: n ? n.textContent.replace(/\s+/g, " ").trim() : "", link: !!(n && n.querySelector("a[href^=http]")), invites: [...s.querySelectorAll(".tp-place-go, .tp-addto, .fs-routebtn, .hn-season")].filter(on).length, bait: ((s.querySelector("#fsBait") || {}).textContent || "").trim().length }; }, c);
  };
  const judge = (bad, name, r, head, has) => {
    if (!r.stop.startsWith(head)) return bad.push(`${name}: leads with "${r.stop.slice(0, 50) || "nothing"}"`);
    for (const x of has) if (!r.stop.includes(x)) bad.push(`${name}: no "${x}"`);
    if (!r.link) bad.push(`${name}: no link to its source`);
    if (r.invites || r.bait) bad.push(`${name}: still invites`);
  };
  const FISH = { api: "tfFish", card: "#fsSpot", stop: ".fs-stop" }, HUNT = { api: "tfHunt", card: "#hnSpot", stop: ".hn-stop" };

  if (SPORTS.includes("fish")) {
    const p = await open("fish", "tfFish"), { page } = p;
    try {
      await step(p, "fish", "A water its province closes today leads with the closure (Alberta, New Brunswick, Ontario, Quebec)", async () => {
        const bad = [];
        judge(bad, "Flat Creek AB", await spot(page, FISH, AB.at, 8000), "Closed to fishing now", ["Alberta's sportfishing regulations map, read "]);
        const rows = await page.evaluate(() => [...document.querySelectorAll("#fsSpot .fs-tbl tbody tr")].map((r) => r.className));
        if (!rows.length || rows.some((c) => c !== "closed")) bad.push(`Alberta's table on January 2 marks its April to October seasons "${rows.join(", ")}"`);
        judge(bad, "Cains River NB", await spot(page, FISH, [46.36439, -66.19004], 8000), "Closed to fishing now", ["Cains River", "Jan 1 to Apr 14 and Oct 16 to Dec 31", "GeoNB"]);
        judge(bad, "McConnell Lake ON", await spot(page, FISH, [46.7398, -79.3397], 8000, "McConnell Lake"), "Closed to fishing now", ["Fish sanctuary", "Ontario Fishing Regulations Summary"]);
        judge(bad, "Quebec Zone 9", await spot(page, FISH, [46.13, -74.6], 8000), "Closed to fishing now", ["Outside every season in the zone's rules", "2026-12-28"]);
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);
      await step(p, "fish", "Closed dates by province: closed in them, not outside them", async () => {
        const bad = await page.evaluate(async () => {
          const on = async (n, la, lo, d) => { const x = await window.tfFish.trip.shutOn(la, lo, n, [d]); return !!x; }, out = [];
          for (const [n, la, lo, d, want] of [["Test Creek", 50.63, -119.98, "2027-01-02", true], ["Test Creek", 50.63, -119.98, "2027-07-15", false], ["Test Lake", 50.63, -119.98, "2027-01-02", false],
            ["Flat Creek", 50.93, -115.13, "2027-02-02", true], ["Flat Creek", 50.93, -115.13, "2027-06-20", false], ["Test Pond", 50.93, -115.13, "2027-02-02", false], ["Klukshu River", 60.29, -137, "2027-07-02", true], ["Klukshu River", 60.29, -137, "2027-02-02", false],
            ["Cains River", 46.36439, -66.19004, "2027-02-02", true], ["Cains River", 46.36439, -66.19004, "2027-06-02", false], ["McConnell Lake", 46.7398, -79.3397, "2027-02-02", true], ["McConnell Lake", 46.7398, -79.3397, "2027-07-02", false],
            // Quebec's list is this season's: it says nothing about the next one. A national park has its own seasons.
            ["", 46.13, -74.6, "2027-05-20", false], ["Bow River", 51.17, -115.57, "2027-01-02", false]])
            if (await on(n || "Lac Test", la, lo, d) !== want) out.push(`${n || "Quebec Zone 9"} on ${d} reads ${want ? "open" : "closed"}`);
          return out;
        });
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);
      await step(p, "fish", "Where to fish today leaves closed rivers out and says where its river levels come from, and when", async () => {
        await page.evaluate(() => { window.tfLeaflet.setView([49.75, -123.13], 10, { animate: false }); window.tfFish.spot(49.75, -123.13); });
        const shut = await page.evaluate(() => window.tfFish.closedNow && window.tfFish.closedNow("Test Creek", [50.63, -119.98]));
        if (shut !== true) throw new Error("a stream under its region's closure isn't known as closed today");
        await page.waitForFunction(() => /Where to fish today/.test((document.getElementById("fsToday") || {}).textContent || ""), null, { timeout: 15_000 });
        const t = await page.waitForFunction(() => { const e = document.querySelector("#fsToday .fs-from"); return e && e.textContent; }, null, { timeout: 8000 }).then((h) => h.jsonValue()).catch(() => "");
        if (!/Environment Canada gauges, read |Stocking: the provinces' reports/.test(t)) throw new Error(`under the list: "${t || "no source"}"`);
      }, 300);
      await step(p, "fish", "A drinking water area closed to the public leads with that, no trip", async () => {
        const bad = [];
        judge(bad, "Sooke Lake", await spot(page, FISH, SOOKE, 8000), "No fishing here", ["drinking water supply area", "Capital Regional District"]);
        judge(bad, "Capilano", await spot(page, FISH, CAP, 8000), "No fishing here", ["drinking water supply area", "Metro Vancouver"]);
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);
    } finally { await p.ctx.close(); }
  }

  if (SPORTS.includes("hunt")) {
    const p = await open("hunt", "tfHunt"), { page } = p;
    try {
      await step(p, "hunt", "Drinking water areas and the provincial parks a province closes to hunting lead with the rule", async () => {
        const bad = [];
        judge(bad, "Sooke Lake", await spot(page, HUNT, SOOKE, 8000), "No hunting here", ["water supply area", "Capital Regional District"]);
        for (const [n, at, has] of [["Algonquin ON", [45.58, -78.5], "Ontario's law"], ["Dollar Lake NS", [44.9455, -63.3167], "Minister's written permission"], ["Mount Carleton NB", [47.39, -66.87], "New Brunswick doesn't allow"], ["Butter Pot NL", [47.39, -53.05], "except waterway parks"]])
          judge(bad, n, await spot(page, HUNT, at, 8000), "Hunting closed or limited here", [has]);
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);
      await step(p, "hunt", "A town outside BC and Alberta leads with its province's rule on shooting, no seasons or trip", async () => {
        const bad = [];
        judge(bad, "Halifax", await spot(page, HUNT, TOWNS.ns.slice(0, 2), 8000), "Shooting is often banned here", ["Halifax", "within town limits", "402 m (rifle) of a home", "Nova Scotia Hunting and Furharvesting Summary"]);
        judge(bad, "Québec", await spot(page, HUNT, TOWNS.qc.slice(0, 2), 8000), "Shooting is often banned here", ["Québec", "restrict or fully ban", "Statistics Canada"]);
        // The seasons fold stays, plain: no green "in season today" under the lead.
        const t = await page.evaluate(() => document.querySelector("#hnSpot").textContent);
        if (/in season today/.test(t)) bad.push('Québec: still says "in season today"');
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);
      await step(p, "hunt", "Ask leads with the rule where hunting is closed or shooting is often banned", async () => {
        const bad = [];
        await page.evaluate(() => { if (window.tfAiConsent) window.tfAiConsent.ask = async () => false; });   // the words are read on the phone
        for (const [q, has, no] of [["can I hunt in Banff", ["No hunting here", "National park", "No hunting in national parks.", "Source:", "See the rules here"], ["No hunting zone", "seasons"]],
          ["what can I hunt near Halifax", ["Shooting is often banned here", "Halifax", "within town limits", "Deer zone 103", "See the rules here"], ["seasons open today", "In season"]],
          ["hare near Halifax", ["Shooting is often banned here", "Seasons in the zone around the town", "Snowshoe hare"], ["In season today"]],
          ["what can I hunt near Moose Jaw", ["Seasons in the zone", "In season today: Snowshoe hare"], ["No general season read"]],
          // The animal and the day asked: every hunting question got the same two lines (339 real questions, 2027-01-01, item 16).
          ["deer season near Forest tomorrow", ["Seasons in the zone", "White-tailed deer", "Not in season tomorrow", "Nova Scotia Hunting and Furharvesting Summary", "Seasons: file built"], ["Shooting is often banned", "Snowshoe hare"]],
          ["hare near Forest", ["Snowshoe hare", "In season today"], ["White-tailed deer"]]]) {
          await page.evaluate((q) => { window.tfAsk.open(q); }, q);
          const t = await page.waitForFunction(() => { const o = document.querySelector("dialog.ask-dlg .ask-out"); return o && o.querySelector("[data-go]") && o.textContent.replace(/\s+/g, " ").trim(); }, null, { timeout: 15_000 }).then((h) => h.jsonValue()).catch(() => "");
          for (const x of has) if (!t.includes(x)) bad.push(`"${q}": no "${x}" in "${t.slice(0, 120)}"`);
          for (const x of no) if (t.includes(x)) bad.push(`"${q}": still says "${x}"`);
          await page.evaluate(() => { const d = document.querySelector("dialog.ask-dlg"); d.querySelector(".ask-out").innerHTML = ""; d.close(); });
        }
        // Outlines that take their time: the answer shows within 2 seconds with a note, never "no zone, see the seasons".
        const slow = await page.evaluate(async () => { const H = window.tfHunt, keep = H.leadAt; let go; H.leadAt = () => new Promise((r) => { go = r; });
          const t0 = Date.now(), txt = () => document.querySelector("dialog.ask-dlg .ask-out").textContent; window.tfAsk.open("can I hunt in Banff");
          while (Date.now() - t0 < 8000 && !document.querySelector("dialog.ask-dlg .ask-out [data-go]")) await new Promise((r) => setTimeout(r, 30));
          const first = txt(); go({ rank: 6, head: "No hunting here", kind: "National park", name: "Banff", rule: "x", src: "y", upd: "" }); await new Promise((r) => setTimeout(r, 50));
          const then = txt(); H.leadAt = keep; document.querySelector("dialog.ask-dlg").close(); return { first, then }; });
        if (!/Checking the outlines/.test(slow.first) || /See the seasons here/.test(slow.first)) bad.push(`slow outlines: "${slow.first.slice(0, 120)}"`);
        if (!/No hunting here/.test(slow.then)) bad.push("the rule didn't go in when the outlines arrived");
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);
      // The card of a place linked to a BC recreation site (Hiking's places, Adventure moto's campsites) is built the same
      // way: a header, the facts, then point-info.js's part. The record is the test's own.
      await step(p, "cards", "A BC recreation site's closure leads its card, once, with its source and when it was read", async () => {
        const REC = { REC9001: "Site closed until further notice due to a washed-out bridge.", REC9002: "The site is open but a warning is in place for algae in the lake.", REC9003: ".", REC9004: "Site is closed until further notice due to flooding. The road is open to through traffic." };
        await page.route(/FTEN_REC_SITE_POINTS_SVW/, (r) => { const id = (decodeURIComponent(r.request().url()).match(/REC\d+/) || [""])[0]; return r.fulfill(json({ features: [{ properties: { PROJECT_NAME: "TEST SITE", NUM_CAMP_SITES: 4, CLOSURE_DESCRIPTION: REC[id] } }] })); });
        const got = await page.evaluate(async () => {
          const out = {};
          for (const id of ["REC9001", "REC9002", "REC9003", "REC9004"]) {
            const c = document.createElement("section"); c.innerHTML = `<header><h3>Test site</h3></header><p class="facts">4 campsites</p><div data-here></div>`; document.body.append(c);
            await window.tfPointInfo.fill(c.querySelector("[data-here]"), 50.1, -122.9, { rec: id, weather: false, fire: false });
            out[id] = { first: c.children[1].textContent.replace(/\s+/g, " ").trim(), all: c.textContent.replace(/\s+/g, " ") }; c.remove();
          }
          return out;
        });
        const a = got.REC9001, bad = [];
        if (!/^Closure on the province's record ?Site closed until further notice.*Source: Recreation Sites and Trails BC \(DataBC\), read \S/.test(a.first)) bad.push(`the card starts with "${a.first.slice(0, 80)}"`);
        if (a.all.split("washed-out bridge").length !== 2) bad.push("the closure shows twice or not at all");
        if (!/^Notice on the province's record/.test(got.REC9002.first)) bad.push(`an open site's notice reads "${got.REC9002.first.slice(0, 60)}"`);
        if (!/^Closure on/.test(got.REC9004.first)) bad.push(`a closed site with its road open reads "${got.REC9004.first.slice(0, 60)}"`);
        if (got.REC9003.first !== "4 campsites") bad.push("a record with only a full stop shows as a closure");
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);
    } finally { await p.ctx.close(); }
  }

  if (SPORTS.includes("moto")) {
    const p = await open("moto", "tfMoto"), { page } = p;
    try {
      await step(p, "moto", "A closed water area leads the card, a clear spot says what was read and when, a closed rec site isn't offered to sleep", async () => {
        const site = (id, name, la, lo, shut) => ({ geometry: { coordinates: [lo, la] }, properties: { PROJECT_NAME: name, NUM_CAMP_SITES: 5, FOREST_FILE_ID: id, CLOSURE_DESCRIPTION: shut } });
        await page.route(/FTEN_REC_SITE_POINTS_SVW/, (r) => r.fulfill(json({ features: /BBOX/.test(decodeURIComponent(r.request().url())) ? [site("REC9001", "TEST CLOSED SITE", 48.6, -123.9, "Site closed until further notice."), site("REC9002", "TEST OPEN SITE", 48.62, -123.92, null)] : [] })));
        const MOTO = { api: "tfMoto", card: "#mtSpot", stop: ".mt-stop" }, bad = [], r = await spot(page, MOTO, SOOKE, 8000);
        if (!r.stop.startsWith("Riding restricted here") || !/Drinking water supply area/.test(r.stop) || !/Capital Regional District/.test(r.stop)) bad.push(`Sooke Lake leads with "${r.stop.slice(0, 60) || "nothing"}"`);
        await page.evaluate(() => { window.tfLeaflet.setView([48.6, -124.3], 11, { animate: false }); window.tfMoto.spot(48.6, -124.3); });
        const clear = await page.waitForFunction(() => { const e = [...document.querySelectorAll("#mtSpot [data-can] .mt-warn")].find((x) => /mapped here/.test(x.textContent)); return e && e.textContent; }, null, { timeout: 8000 }).then((h) => h.jsonValue()).catch(() => "");
        if (!/open data, file built \d{4}-\d\d-\d\d/.test(clear)) bad.push(`a spot with nothing mapped says "${clear || "nothing"}"`);
        const camps = await page.evaluate(async () => {
          for (let i = 0; i < 30; i++) { const l = (await window.tfMoto.trip.campsOf()).map((c) => c[2]); if (l.includes("Test Open Site")) return l.filter((n) => /^Test/.test(n)); await new Promise((ok) => setTimeout(ok, 200)); }
          return [];
        });
        if (camps.sort().join() !== "Test Free Camp,Test Open Site") bad.push(`places to sleep: ${camps.join(", ") || "the test's sites never came"}`);
        if (bad.length) throw new Error(bad.join("; "));
      }, 300);
    } finally { await p.ctx.close(); }
  }
}
