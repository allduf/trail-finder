// Fishing bug hunt, pass 2 (2026-12-25, thread "Hunt bugs in every Fishing feature"). Called by scripts/phone-test.mjs with
// its own helpers: fishHunt2Check({ phone, step, SITE, wait, SPORTS, wxThreeModels }). No one had seen these yet; each step
// fails before its fix:
//  - Ontario, In short: a fish "closed all year" on a lake read "Open now" (Lake Opeongo's whitefish, Lake Scugog's walleye)
//    while Seasons and limits said "Closed now"; a sanctuary on part of a lake read as the lake closed, twice; a limit with
//    a size rule read "2; not more than 1 greater than 56 centimetres a day"; a zone line whose name was a block of text
//    (Zone 20's bass) became the fold's title; a lake of the same name 300 km away gave its season.
//  - North of 60: Norman Wells, Fort McPherson and Inuvik (Northwest Territories) got Yukon's rules.
//  - Sea fish (mackerel, cod) on the fresh St. Lawrence at Trois-Rivières and Québec, and on Nunavik's Arctic coasts.
//  - Past 57° N, gauges, launches and stocked lakes in reach were left out (a degree of longitude is short there).
//  - Resolute in December: sunrise and sunset read "none–none".
//  - A fishing trip: "sun 7:58 AM" beside "1:06 p.m."; tides in the phone's time zone and day, not the water's; a catch at
//    "14:05"; "come back when it drops.." (two periods).
//  - Lake sturgeon anywhere got the Fraser's bait ("Fraser: eulachon, lamprey or salmon roe").
//  - A river gauge read "Sackville River At Bedford".
//  - Boating: Lake Scugog read "No motors", the rule of Chalk Lake 20 km away, listed as "Chalk Lake, Scugog Twp, ...".
const LONG = "BassLargemouth bassEarly season catch and release: January 1 to May 10 Limits: S-0 and C-0 Regular season: third Saturday in June to December 31";
const ON_ZONE = {
  wide: [["Walleye and sauger combined", "open all year", "S-4 and C-2"], ["Lake trout", "January 1 to September 30", "S-2; not more than 1 greater than 56 centimetres, and C-1"],
    [LONG, "open all year", "S-5 and C-2"], ["Largemouth bass", "", "Early catch and release season: January 1 to May 10, S-0 and C-0. Regular season: third Saturday in June to December 31, S-6 and C-2"],
    ["Brook trout", "fourth Saturday in April to Labour Day", "S-5 and C-2"]],
  spx: [["Rainbow trout", "open all year", "S-5 and C-2", "Opeongo Lake (48°15′35″N, 87°31′04″W)"]],   // a lake of that name 700 km away
  wx: [["Lake Opeongo", "", ["Lake whitefish - closed all year"]],
    // the whole lake's line, with a bay 700 km away named further on: stays (only a place right after the name counts)
    ["Lake Opeongo", "except the bay at (48°15′35″N, 87°31′04″W)", ["Muskellunge - closed all year"]],
    // open on most of the lake, closed all year on part of it: the closed line is the one kept
    ["Lake Opeongo", "", ["Northern pike - open from January 1 to December 31"]], ["Lake Opeongo", "the narrows", ["Northern pike - closed all year"]], ["Opeongo Lake", "the north arm", ["Fish sanctuary - no fishing from January 1 to December 31"]],
    ["Opeongo Lake", "the south arm", ["Fish sanctuary - no fishing from January 1 to December 31"]]],
  sanct: [] };
// The same stand-in rules in every Ontario zone: the check doesn't depend on where the zone lines run.
const ON_RULES = { updated: "2026-12-25", src: "test", zones: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, ON_ZONE])) };

export async function fishHunt2Check({ phone, step, SITE, wait, SPORTS, wxThreeModels }) {
  if (!SPORTS.includes("fish")) return;
  const p = await phone(), { page } = p;
  await page.route(/open-meteo\.com/, (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: wxThreeModels(r.request().url()) }));
  let ready = false;
  await page.route("**/data/fishing/onrules.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(ON_RULES) }));
  await page.route("**/data/fishing/boating.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ updated: "2026-12-25", src: "https://laws-lois.justice.gc.ca/eng/regulations/SOR-2008-120/", rules: [
    [44.0231, -79.0453, 2, "on", "Chalk Lake, Scugog Twp, Regional Municipality of Durham", "", ""], [44.15, -78.85, 5, "on", "Lake Scugog, Scugog Twp", "", "10"],
    // a lake named before its township with no comma, listed 10 km from the spot: still the lake's own rule
    [44.26, -78.83, 6, "on", "Lake Scugog in Scugog Township", "", ""]] }) }));
  await step(p, "fish", "Bug hunt 2: Fishing opens", async () => {
    await page.clock.setFixedTime(new Date("2026-12-25T20:00:00Z"));
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).catch(() => {});
    await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.locator("#sportMapBtn").first().click({ timeout: 8000 });
    await page.locator("#sportMenu [data-sport=fish]").first().click({ timeout: 8000 });
    await page.waitForFunction(() => window.tfFish && window.tfFish.trip && window.tfFishBait && window.tfFishTrip, null, { timeout: 20_000 });
    ready = true;
  }, 300);
  if (!ready) { await p.ctx.close(); return; }
  await step(p, "fish", "Bug hunt 2: an Ontario lake's fish closed all year reads Closed now; a sanctuary on part of it once; short limits; no block of text", async () => {
    await page.evaluate(() => { window.tfLeaflet.setView([45.7, -78.37], 12, { animate: false }); window.tfFish.spot(45.7, -78.37, "Lake Opeongo"); });
    await page.waitForFunction(() => document.querySelector("#fsRules .fs-short") && /whitefish/i.test(document.querySelector("#fsRules .fs-short").textContent), null, { timeout: 25_000 })
      .catch(async () => { throw new Error(`Lake Opeongo's In short never listed its own whitefish line: "${await page.evaluate(() => (document.getElementById("fsRules") || {}).textContent || "(no Rules)").then((t) => t.replace(/\s+/g, " ").slice(0, 110)).catch(() => "")}"`); });
    await wait(1200);
    const r = await page.evaluate(() => ({ lines: [...document.querySelectorAll("#fsRules .fs-short li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()),
      all: document.getElementById("fsSpot").textContent, heads: [...document.querySelectorAll("#fsSpot details > summary")].map((x) => x.textContent.replace(/\s+/g, " ").trim()) }));
    const white = r.lines.find((l) => /whitefish/i.test(l)) || "";
    if (!/Closed now/.test(white) || /Open now/.test(white)) throw new Error(`whitefish, closed all year on this lake, reads "${white}" in In short`);
    if (r.lines.some((l) => /Fish sanctuary (Closed|Open) now/.test(l))) throw new Error(`a sanctuary on part of the lake reads as the lake's own line: ${r.lines.filter((l) => /sanctuary/i.test(l)).join(" | ")}`);
    if (r.lines.filter((l) => /sanctuary on part of this water/i.test(l)).length !== 1) throw new Error(`"A fish sanctuary on part of this water" shows ${r.lines.filter((l) => /sanctuary on part/i.test(l)).length} times; wanted once`);
    if (r.lines.some((l) => /Rainbow trout/.test(l) && /Opeongo/.test(l))) throw new Error("a lake of the same name 700 km away gave its rainbow trout season");
    if (!r.lines.some((l) => /Muskellunge/.test(l) && /Closed now/.test(l))) throw new Error("the lake's own line was dropped for a bay's place named further on in it");
    const pike = r.lines.filter((l) => /Opeongo: Northern pike/.test(l));
    if (pike.length !== 1 || !/Closed now/.test(pike[0])) throw new Error(`a fish open on most of the lake and closed all year on part of it reads: ${pike.join(" | ") || "(no line)"}`);
    const laker = r.lines.find((l) => /^Lake trout/.test(l)) || "";
    if (laker && !/^Lake trout: 2 a day, with conditions/.test(laker)) throw new Error(`the lake trout limit reads "${laker}"; wanted "2 a day, with conditions"`);
    if (r.all.includes("BassLargemouth")) throw new Error("a zone line whose name is a block of text shows on the card");
    const long = r.heads.find((h) => h.length > 110);
    if (long) throw new Error(`a fold's title is ${long.length} letters long: "${long.slice(0, 60)}…"`);
    if (r.lines.some((l) => /^Largemouth bass/.test(l))) throw new Error("a fish with two seasons (early catch and release, regular) got one line in In short");
    if (!/Brook trout\s*Closed now/.test(r.all)) throw new Error("a season ending on Labour Day has no Open now / Closed now (Dec 25: closed)");
  }, 300);
  await step(p, "fish", "Bug hunt 2: Boating doesn't take a lake's rule from a township of the same name", async () => {
    await page.evaluate(() => { window.tfLeaflet.setView([44.17, -78.83], 12, { animate: false }); window.tfFish.spot(44.17, -78.83, "Lake Scugog"); });
    await page.waitForFunction(() => /10 km\/h/.test((document.getElementById("fsBoat") || {}).textContent || ""), null, { timeout: 25_000 })
      .catch(async () => { throw new Error(`Lake Scugog's Boating never showed its own 10 km/h rule: "${await page.evaluate(() => (document.getElementById("fsBoat") || {}).textContent || "(no Boating)").then((t) => t.replace(/\s+/g, " ").slice(0, 100)).catch(() => "")}"`); });
    const t = await page.evaluate(() => document.getElementById("fsBoat").textContent.replace(/\s+/g, " "));
    if (/No motors|Chalk Lake/.test(t)) throw new Error(`Lake Scugog's Boating shows Chalk Lake's rule: "${t.slice(0, 120)}"`);
    if (!/No waterskiing or towing/.test(t)) throw new Error("a rule listed as \"Lake Scugog in Scugog Township\" was left out of Lake Scugog's Boating");
  }, 300);
  // Phone test round 6 (2026-12-25, live site at Whistler): with "Flies to try" unfolded, each hatch's name showed twice, as
  // a chip and as the fly's heading ("Salmon eggs and flesh").
  await step(p, "fish", "Bug hunt 2: the hatch chart names each hatch once when Flies to try is open", async () => {
    await page.evaluate(() => { window.tfLeaflet.setView([50.1127, -122.9822], 12, { animate: false }); window.tfFish.spot(50.1127, -122.9822, "Alta Lake"); });
    await page.waitForFunction(() => document.querySelector("#fsHatch .fs-chips + details"), null, { timeout: 20_000 }).catch(() => { throw new Error("no hatch chips with a Flies to try fold at Whistler in December (the chart changed? then this check sees nothing)"); });
    const r = await page.evaluate(async () => { const c = document.querySelector("#fsHatch .fs-chips"), d = c.nextElementSibling; const shut = !!c.offsetParent; d.open = true; await new Promise((ok) => setTimeout(ok, 200)); return { shut, open: !!c.offsetParent, heads: d.querySelectorAll("li b").length }; });
    if (!r.shut) throw new Error("the hatch chips don't show with Flies to try folded");
    if (r.open || !r.heads) throw new Error(`with Flies to try open, the chips ${r.open ? "still show above" : "are hidden but"} ${r.heads} headings with the same names`);
  }, 300);
  await step(p, "fish", "Bug hunt 2: Yukon's rules stop at Yukon's border, sea fish only in salt water, the far north", async () => {
    const r = await page.evaluate(() => {
      const T = window.tfFish.trip;
      if (!T.provAt || !T.seaRegion || !T.nearCount || !T.sun || !T.gaugeNames) return null;
      const prov = [[68.36, -133.72, "nt", "Inuvik"], [65.28, -126.83, "nt", "Norman Wells"], [67.44, -134.88, "nt", "Fort McPherson"], [61.95, -128.25, "nt", "Tungsten"], [60.24, -123.47, "nt", "Fort Liard"], [62.45, -114.37, "nt", "Yellowknife"],
        [70.74, -117.77, "nt", "Ulukhaktok"], [60.72, -135.05, "yt", "Whitehorse"], [60.06, -128.7, "yt", "Watson Lake"], [64.06, -139.43, "yt", "Dawson"], [67.57, -139.83, "yt", "Old Crow"], [64.3, -96, "nu", "Baker Lake"],
        [69.1, -105.05, "nu", "Cambridge Bay"], [67.83, -115.1, "nu", "Kugluktuk"], [74.7, -94.83, "nu", "Resolute"]].filter(([a, b, w]) => T.provAt(a, b) !== w).map((x) => `${x[3]} reads ${T.provAt(x[0], x[1])}`);
      const sea = [[46.35, -72.5, "", "Trois-Rivières"], [46.81, -71.2, "", "Québec"], [48.45, -68.52, "qc", "Rimouski"], [51.42, -57.1, "qc", "Blanc-Sablon"], [47.38, -61.87, "qc", "the Magdalen Islands"],
        [58.1, -68.4, "arctic", "Kuujjuaq"], [55.28, -77.75, "arctic", "Kuujjuarapik"]].filter(([a, b, w]) => T.seaRegion(a, b, "qc") !== w).map((x) => `${x[3]} reads "${T.seaRegion(x[0], x[1], "qc")}"`);
      return { prov, sea, north: T.nearCount([[68, -134]], 68, -133, 50), south: T.nearCount([[49, -123.9]], 49, -123, 50), sun: T.sun(74.7, -94.83), sunHere: T.sun(50.1, -122.95),
        names: T.gaugeNames().filter((n) => / (At|Near|Above|Below) /.test(n)).slice(0, 3), gauges: T.gaugeNames().length };
    });
    if (!r) throw new Error("the test hooks are missing (tfFish.trip.provAt, seaRegion, nearCount, sun, gaugeNames)");
    if (r.prov.length) throw new Error(`north of 60, the wrong territory's rules: ${r.prov.join("; ")}`);
    if (r.sea.length) throw new Error(`Quebec's sea fish in the wrong water: ${r.sea.join("; ")}`);
    if (r.north !== 1) throw new Error("a point 42 km east at 68° N isn't within 50 km");
    if (r.south !== 0) throw new Error("a point 66 km east at 49° N is within 50 km");
    if (/none/i.test(r.sun) || !/No sunrise today/.test(r.sun)) throw new Error(`Resolute's sun on Dec 25 reads "${r.sun}"; wanted "No sunrise today"`);
    if (!/^\d{1,2}:\d{2} a\.m\.–\d{1,2}:\d{2} p\.m\.$/.test(r.sunHere)) throw new Error(`Whistler's sun on Dec 25 reads "${r.sunHere}"; wanted its sunrise and sunset`);
    if (r.names.length) throw new Error(`river gauges read ${r.names.join(", ")}; wanted "at", "near", "above", "below" in small letters`);
    if (!r.gauges) throw new Error("no river gauges loaded: the names can't be checked");
  }, 300);
  await step(p, "fish", "Bug hunt 2: a fishing trip's times are the water's own, written the app's way; sturgeon bait isn't the Fraser's everywhere", async () => {
    const r = await page.evaluate(() => {
      const c = window.tfFishTrip.clock, B = window.tfFishBait;
      if (!c || !B.lines) return null;
      return { sun: c.iso("2026-12-26T07:58"), noon: c.iso("2026-12-26T12:05"), tide: c.at(Date.UTC(2026, 11, 26, 18), "America/Halifax"), tideJuly: c.at(Date.UTC(2026, 6, 10, 18), "America/Halifax"),
        day: c.day(Date.UTC(2026, 11, 26, 2), "America/Halifax"), dayHere: c.day(Date.UTC(2026, 11, 26, 2), "America/Vancouver"), caught: c.catchTime("14:05"), early: c.catchTime("9:05"), none: c.catchTime(""),
        sturgeon: B.lines("sturgeon").filter((t) => /fraser|eulachon/i.test(t)), has: B.lines("sturgeon").length, local: B.local(49.2, -122.5, "Fraser River", "river") };
    });
    if (!r) throw new Error("the test hooks are missing (tfFishTrip.clock, tfFishBait.lines)");
    if (r.sun !== "7:58 a.m." || r.noon !== "12:05 p.m.") throw new Error(`a trip's sunrise reads "${r.sun}" and 12:05 reads "${r.noon}"; wanted 7:58 a.m. and 12:05 p.m.`);
    if (r.tide !== "2:00 p.m." || r.tideJuly !== "3:00 p.m.") throw new Error(`18:00 UTC at Halifax reads "${r.tide}" in December and "${r.tideJuly}" in July, on a phone in Whistler; wanted 2:00 p.m. and 3:00 p.m.`);
    if (r.day !== "2026-12-25" || r.dayHere !== "2026-12-25") throw new Error(`02:00 UTC on Dec 26 is ${r.day} at Halifax and ${r.dayHere} at Vancouver; wanted 2026-12-25 for both`);
    const late = await page.evaluate(() => window.tfFishTrip.clock.day(Date.UTC(2026, 11, 26, 5), "America/Halifax") + " " + window.tfFishTrip.clock.day(Date.UTC(2026, 11, 26, 5), "America/Vancouver"));
    if (late !== "2026-12-26 2026-12-25") throw new Error(`05:00 UTC on Dec 26 (1 a.m. at Halifax, 10 p.m. the day before in Whistler) falls on ${late}; wanted 2026-12-26 at Halifax`);
    if (r.caught !== "2:05 p.m." || r.early !== "9:05 a.m." || r.none !== "") throw new Error(`a catch at 14:05 reads "${r.caught}", at 9:05 "${r.early}", with no time "${r.none}"`);
    if (!r.has || r.sturgeon.length) throw new Error(`every sturgeon gets the Fraser's own food: ${r.sturgeon.join(" | ") || "(no sturgeon lines at all)"}`);
    if (r.local !== "the lower Fraser") throw new Error(`the Fraser lost its own forage note: "${r.local}"`);
  }, 300);
  await p.ctx.close();
}
