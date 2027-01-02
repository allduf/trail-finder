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
  // Walleye as Zone 5 gives it (one limit for Ontario and Canadian residents, another for others), and muskellunge as the
  // data read it before the reader took both lists: the group's name alone, no number.
  wide: [["Walleye and sauger combined", "open all year", "Ontario and Canadian residents: S-4 and C-2; not more than 1 greater than 46 centimetres. Non-Canadian residents: Daily catch and retain limit: S-2 and C-2"],
    ["Muskellunge", "third Saturday in June to December 15", "Ontario and Canadian residents"], ["Lake trout", "January 1 to September 30", "S-2; not more than 1 greater than 56 centimetres, and C-1"],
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
// G12: Lake Helen's own rules are listed under Zone 6 with its place; the zone map puts the lake in Zone 7.
const ON_RULES = { updated: "2026-12-25", src: "test", zones: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, i + 1 === 6
  ? { ...ON_ZONE, wx: [...ON_ZONE.wx, ["Lake Helen", "(49°04′20″N, 88°16′17″W)", ["Northern pike - closed all year", "Walleye and sauger - closed all year"]], ["Helen River", "(49°04′20″N, 88°16′17″W)", ["Brook trout - closed all year"]], ["Lake Helen", "(45°04′20″N, 79°16′17″W)", ["Muskellunge - closed all year"]]] } : ON_ZONE])) };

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
  // The depth index and one square of depth lines, stood in for (the depth step below): two Quebec lakes 5 km apart in
  // the same square, each with a PDF map; only the first has lines.
  const enc = (pts) => { let out = "", px = 0, py = 0; const num = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let o = ""; while (v >= 32) { o += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return o + String.fromCharCode(v + 63); };
    for (const [x, y] of pts) { const X = Math.round(x * 1e5), Y = Math.round(y * 1e5); out += num(X - px) + num(Y - py); px = X; py = Y; } return out; };
  await page.route("**/data/fishing/depth/i.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ t: ["188_-288"], pre: {},
    lakes: [[47.0, -72.0, 0.5, "Lac aux Lignes", 12, ["https://example.org/a.pdf"], "qc"], [47.045, -72.0, 0.5, "Lac sans Lignes", 9, ["https://example.org/b.pdf"], "qc"]] }) }));
  await page.route("**/data/fishing/depth/188_-288.json*", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ l: [[5, enc([[-72.002, 47.001], [-72.0, 47.002], [-71.998, 47.001]])]] }) }));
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
  await step(p, "fish", "Bug hunt 2: Boating doesn't take a lake's rule from a township of the same name; a limit that differs by residency keeps its number", async () => {
    await page.evaluate(() => { window.tfLeaflet.setView([44.17, -78.83], 12, { animate: false }); window.tfFish.spot(44.17, -78.83, "Lake Scugog"); });
    await page.waitForFunction(() => /10 km\/h/.test((document.getElementById("fsBoat") || {}).textContent || ""), null, { timeout: 25_000 })
      .catch(async () => { throw new Error(`Lake Scugog's Boating never showed its own 10 km/h rule: "${await page.evaluate(() => (document.getElementById("fsBoat") || {}).textContent || "(no Boating)").then((t) => t.replace(/\s+/g, " ").slice(0, 100)).catch(() => "")}"`); });
    const t = await page.evaluate(() => document.getElementById("fsBoat").textContent.replace(/\s+/g, " "));
    if (/No motors|Chalk Lake/.test(t)) throw new Error(`Lake Scugog's Boating shows Chalk Lake's rule: "${t.slice(0, 120)}"`);
    if (!/No waterskiing or towing/.test(t)) throw new Error("a rule listed as \"Lake Scugog in Scugog Township\" was left out of Lake Scugog's Boating");
    // Seen on the live site 2026-12-25 (Lake of the Woods, Zone 5): "Walleye and sauger combined: Ontario and Canadian
    // residents a day", a limit with no number, where the limit differs by who is fishing.
    const lines = await page.evaluate(() => [...document.querySelectorAll("#fsRules .fs-short li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()));
    const bad = lines.find((l) => /residents a day/i.test(l));
    if (bad) throw new Error(`a limit with no number shows in In short: "${bad}"`);
    const wall = lines.find((l) => /^Walleye/.test(l)) || "", musk = lines.find((l) => /^Muskellunge/.test(l)) || "";
    if (!/^Walleye and sauger combined: 4 a day, with conditions/.test(wall)) throw new Error(`a limit that differs for residents and others reads "${wall || lines.join(" | ")}"; wanted "4 a day, with conditions"`);
    if (!musk || /a day/.test(musk)) throw new Error(`a limit line with no number reads "${musk || "(no muskellunge line)"}"; wanted the fish and its season only`);
  }, 300);
  await step(p, "fish", "Bug hunt 2: a lake on the line between two Ontario zones shows its own rules", async () => {
    await page.evaluate(() => { window.tfLeaflet.setView([49.07, -88.27], 12, { animate: false }); window.tfFish.spot(49.07, -88.27, "Lake Helen"); });
    await page.waitForFunction(() => /Lake Helen: Northern pike/.test((document.querySelector("#fsRules .fs-short") || {}).textContent || ""), null, { timeout: 25_000 })
      .catch(async () => { throw new Error(`Lake Helen's own pike line (listed under the zone next door, with the lake's place) never showed: "${await page.evaluate(() => (document.getElementById("fsRules") || {}).textContent || "(no Rules)").then((t) => t.replace(/\s+/g, " ").slice(0, 140)).catch(() => "")}"`); });
    const t = await page.evaluate(() => document.getElementById("fsSpot").textContent.replace(/\s+/g, " "));
    if (/Lake Helen: Muskellunge/.test(t)) throw new Error("a lake of the same name 450 km away, in another zone, gave its rule");
    // code review 2026-12-26: the zone's "Walleye and sauger combined ... Open now" stood under the lake's own "Walleye and
    // sauger Closed now"; the other fish kept the map's zone; "Helen River" counted as Lake Helen.
    const sh = await page.evaluate(() => [...document.querySelectorAll("#fsRules .fs-short li")].map((li) => li.textContent.replace(/\s+/g, " ").trim()));
    if (sh.some((l) => /^Walleye and sauger combined/.test(l))) throw new Error(`the lake's own walleye line and the zone's both show: ${sh.filter((l) => /walleye/i.test(l)).join(" | ")}`);
    if (/Lake Helen: Brook trout/.test(t)) throw new Error("a river of the same name next door gave the lake its rule");
    const zone = (t.match(/RulesZone (\d+)/) || [])[1];
    if (zone !== "6" && !/Zone 6 seasons and limits/.test(t)) throw new Error(`the lake's rules come from Zone 6 but the other fish are listed under "${(t.match(/Zone \d+ seasons and limits/) || ["(no zone list)"])[0]}"`);
    if (zone !== "6" && !/Ontario lists this water.s rules under Zone 6/.test(t)) throw new Error(`the card (Zone ${zone}) doesn't say Ontario lists the lake's rules under Zone 6`);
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
    // G11: the Fishing log's own card and table (ski-points.js) still showed the form's raw "14:05".
    const log = await page.evaluate(() => (window.tfPoints && window.tfPoints.catchTime ? [window.tfPoints.catchTime("14:05"), window.tfPoints.catchTime("00:07"), window.tfPoints.catchTime("")].join("|") : null));
    if (log !== "2:05 p.m.|12:07 a.m.|") throw new Error(`the Fishing log writes a catch at 14:05, 00:07 and with no time as "${log}"; wanted "2:05 p.m.|12:07 a.m.|"`);
    if (!r.has || r.sturgeon.length) throw new Error(`every sturgeon gets the Fraser's own food: ${r.sturgeon.join(" | ") || "(no sturgeon lines at all)"}`);
    if (r.local !== "the lower Fraser") throw new Error(`the Fraser lost its own forage note: "${r.local}"`);
  }, 300);
  // Phone test round 6 (2026-12-25, G14): in the Key, "Wildlife reserve or Quebec park: access fee" wrapped with "fee"
  // under its dot, and parks and reserves (tinted areas on the map) had round dots.
  // alex 2026-12-30 (iPhone recording, Fishing 3D, Wedgemount Lake): the card's Depth row said "Depth lines", its button
  // "Show depth lines on the map" turned the layer on (Layers 7 to 8) and nothing showed on the lake: BC has no survey of
  // it. When the card opened again the Depth row was gone, and "Fish here" had no value beside it. BC's map server is
  // stood in for: one lake with nothing listed, one the province has drawn.
  await step(p, "fish", "Bug hunt 2: depth lines are offered only where a lake has some; the Depth row stays; Fish here says None on record", async () => {
    let drawn = false, down = false;
    const BC = /openmaps\.gov\.bc\.ca\/geo\/pub\/wfs/;
    const stand = (r) => {
      if (down && /FWA_LAKES_POLY/.test(r.request().url()) === false) return r.abort();
      const u = decodeURIComponent(r.request().url()), fc = (props) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ type: "FeatureCollection", features: props.map((x) => ({ type: "Feature", properties: x })) }) });
      if (/FWA_LAKES_POLY/.test(u)) return fc([{ GNIS_NAME_1: drawn ? "Drawn Lake" : "Wedgemount Lake", AREA_HA: 39.57, WATERBODY_KEY_GROUP_CODE_50K: "T1" }]);
      if (/BATH_LAKE_BATHYMETRIC_SP/.test(u)) return fc(drawn ? [{ LAKE_BATHYMETRIC_ID: 1, LAKE_MAX_DEPTH_M: 20, LAKE_MEAN_DEPTH_M: 8 }] : []);
      if (/FISS_FISH_OBSRVTN|BATH_SURVEY_MAP_SHEETS|FISS_LAKE_SURVEYS/.test(u)) return fc([]);
      return r.fallback();
    };
    await page.route(BC, stand);
    try {
      const open = async (lat, lon, name) => {
        await page.evaluate(([a, b, n]) => { window.tfLeaflet.setView([a, b], 13, { animate: false }); window.tfFish.spot(a, b, n); }, [lat, lon, name]);
        await page.waitForFunction(() => document.querySelector("#fsSpot [data-sec=depth]") && document.querySelector("#fsSpot [data-sec=fish]"), null, { timeout: 25_000 })
          .catch(async () => { throw new Error(`${name}: the card has no Depth row or no Fish here row: "${await page.evaluate(() => [...document.querySelectorAll("#fsSpot summary")].map((x) => x.textContent.trim()).join(" | ").slice(0, 200))}"`); });
        return page.evaluate(() => { const d = document.querySelector("#fsSpot [data-sec=depth]"), f = document.querySelector("#fsSpot [data-sec=fish]"); return { sum: d.querySelector("summary span").textContent.trim(), btn: !!d.querySelector(".fs-depthon"), body: d.querySelector(".fs-secb").textContent.replace(/\s+/g, " ").trim(), fish: f.querySelector("summary span").textContent.trim() }; });
      };
      const a = await open(50.1599, -122.8151, "Wedgemount Lake");
      if (a.btn || /depth lines$/i.test(a.sum)) throw new Error(`a lake with no survey still offers depth lines: "${a.sum}"${a.btn ? ", with the button" : ""}`);
      if (!/No survey listed/.test(a.sum) || !/No depth survey is listed for this lake/.test(a.body)) throw new Error(`the Depth row doesn't say that no survey is listed: "${a.sum}" / "${a.body.slice(0, 120)}"`);
      if (a.fish !== "None on record") throw new Error(`"Fish here" has "${a.fish || "(nothing)"}" beside it for a lake with no fish listed`);
      drawn = true;
      const b = await open(52.1, -121.9, "Drawn Lake");
      if (!b.btn) throw new Error(`a lake BC has drawn doesn't offer its depth lines: "${b.sum}" / "${b.body.slice(0, 120)}"`);
      await page.evaluate(() => { const d = document.querySelector("#fsSpot [data-sec=depth]"); d.open = true; d.querySelector(".fs-depthon").click(); });
      await wait(400);
      const on = await page.evaluate(() => ({ btn: !!document.querySelector("#fsSpot .fs-depthon"), note: (document.querySelector("#fsSpot .fs-depthis") || {}).textContent || "", sw: (document.querySelector('.fs-sw[data-k="depth"]') || {}).checked }));
      if (on.btn || !/Depth lines are on the map/.test(on.note)) throw new Error(`after the tap the card doesn't say the lines are on: button ${on.btn}, "${on.note}"`);
      if (on.sw === false) throw new Error("the tap didn't turn the Lake depth lines layer on");
      const c = await open(52.1, -121.9, "Drawn Lake");
      if (c.btn || !/Depth lines are on the map/.test(c.body)) throw new Error(`with the layer on, the Depth row is gone or offers the layer again: "${c.sum}" / "${c.body.slice(0, 120)}"`);
      await page.evaluate(() => { const sw = document.querySelector('.fs-sw[data-k="depth"]'); if (sw && sw.checked) sw.click(); else if (window.tfFish && window.tfFish.layer) window.tfFish.layer("depth", false); });
      // code review 2026-12-30: BC's map server not answering is not "no survey" and not "no fish on record"
      drawn = false; down = true;
      const d = await page.evaluate(async ([a, b]) => { window.tfFish.spot(a, b, "Wedgemount Lake"); await new Promise((ok) => setTimeout(ok, 4000)); const g = (k) => { const e = document.querySelector(`#fsSpot [data-sec=${k}]`); return e ? e.textContent.replace(/\s+/g, " ") : ""; }; return { depth: g("depth"), fish: g("fish") }; }, [50.1601, -122.8153]);
      if (/No survey listed|isn't one of them/.test(d.depth)) throw new Error(`BC's surveys didn't answer and the card says none is listed: "${d.depth.slice(0, 120)}"`);
      if (/None on record/.test(d.fish)) throw new Error("BC's fish inventory didn't answer and the card says None on record");
      down = false;
      // outside BC, from the depth squares: lines inside the lake's own circle, not a neighbour's 5 km away
      const q = async (lat, name) => { await page.evaluate(([a, n]) => { window.tfLeaflet.setView([a, -72.0], 13, { animate: false }); window.tfFish.spot(a, -72.0, n); }, [lat, name]);
        await page.waitForFunction((n) => (document.querySelector("#fsSpot [data-sec=depth]") || { textContent: "" }).textContent.includes(n), name, { timeout: 25_000 }).catch(() => { throw new Error(`${name}: no Depth row with the lake's name`); });
        return page.evaluate(() => !!document.querySelector("#fsSpot [data-sec=depth] .fs-depthon, #fsSpot [data-sec=depth] .fs-depthis")); };
      if (!(await q(47.0, "Lac aux Lignes"))) throw new Error("a Quebec lake with depth lines in the app's data doesn't offer them");
      if (await q(47.045, "Lac sans Lignes")) throw new Error("a lake with a PDF map only offers depth lines (its neighbour's, 5 km away)");
    } finally {
      await page.unroute(BC, stand);
    }
  }, 300);
  // alex 2026-12-30 (same recording, Wedgemount Lake at -6 C): "Bite estimate 4/5" and "River normal" stood over a card
  // that said lakes there are likely frozen. A lake the app estimates as frozen says so in place of the stars and the
  // river's flow; a river in the same cold keeps its bite estimate. BC's map server and the weather are stood in for.
  await step(p, "fish", "Bug hunt 2: a lake estimated as frozen says so in place of bite stars and river flow; a river keeps them", async () => {
    let lake = true, ha = 39.57;
    const BC = /openmaps\.gov\.bc\.ca\/geo\/pub\/wfs/, WX = /open-meteo\.com/;
    const stand = (r) => {
      const u = decodeURIComponent(r.request().url()), fc = (props) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ type: "FeatureCollection", features: props.map((x) => ({ type: "Feature", properties: x })) }) });
      if (/FWA_LAKES_POLY/.test(u)) return fc(lake ? [{ GNIS_NAME_1: ha > 5000 ? "Okanagan Lake" : "Wedgemount Lake", AREA_HA: ha, WATERBODY_KEY_GROUP_CODE_50K: "T1" }] : []);
      if (/FWA_STREAM_NETWORKS/.test(u)) return fc(lake ? [] : [{ GNIS_NAME: "Wedge Creek", STREAM_ORDER: 3 }]);
      if (/FISS_FISH_OBSRVTN|BATH_/.test(u) || /FISS_LAKE_SURVEYS/.test(u)) return fc([]);
      return r.fallback();
    };
    const cold = (o) => { if (Array.isArray(o)) { o.forEach(cold); return o; } if (o && typeof o === "object") for (const k of Object.keys(o)) { if (/^temperature_2m/.test(k)) o[k] = Array.isArray(o[k]) ? o[k].map(() => -25) : -25; else cold(o[k]); } return o; };   // deep cold: the app's three-model check keeps part of the hours from its own fill
    const wxCold = (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(cold(JSON.parse(wxThreeModels(r.request().url())))) });
    // The site's own blend of models (data/wx/blend, real numbers for the day) would take the stand-in's cold away:
    // none here, and a square of it no earlier step has loaded.
    const BLEND = /\/data\/wx\/blend\//, noBlend = (r) => r.fulfill({ status: 404, body: "" });
    await page.route(BC, stand); await page.route(WX, wxCold); await page.route(BLEND, noBlend);
    try {
      const at = async (lat, lon, name, want) => {
        await page.evaluate(([a, b, n]) => { window.tfLeaflet.setView([a, b], 13, { animate: false }); window.tfFish.spot(a, b, n); }, [lat, lon, name]);
        await page.waitForFunction((w) => new RegExp(w).test((document.getElementById("fsNow") || { textContent: "" }).textContent), want, { timeout: 25_000 })
          .catch(async () => { throw new Error(`${name}: the Today line never said "${want}": "${await page.evaluate(() => (document.getElementById("fsNow") || { textContent: "" }).textContent.replace(/\s+/g, " ").slice(0, 140))}"`); });
        return page.evaluate(() => ({ now: document.getElementById("fsNow").textContent.replace(/\s+/g, " "), days: ((document.querySelector('[data-sec="days"]') || {}).textContent || "").replace(/\s+/g, " ") }));
      };
      const a = await at(54.3040, -125.3049, "Wedgemount Lake", "Lake likely frozen");
      if (/Bite estimate|River (normal|low|high)/i.test(a.now)) throw new Error(`a lake estimated as frozen still shows bite stars or a river's flow: "${a.now.slice(0, 140)}"`);
      if (!/an estimate/.test(a.now)) throw new Error(`"Lake likely frozen" isn't marked as an estimate: "${a.now.slice(0, 100)}"`);
      if (/★|\d\/5/.test(a.days) || !/Lake likely frozen/.test(a.days)) throw new Error(`Next 3 days still gives stars for a lake estimated as frozen: "${a.days.slice(0, 120)}"`);
      lake = false;
      // code review 2027-01-02: an open fold loses its short answer, but not where the details don't say it
      const kept = await page.evaluate(() => { const d = [...document.querySelectorAll('#fishPane details[data-sec="days"]')].pop(), was = d.open; d.open = true; const v = getComputedStyle(d.querySelector("summary > span")).visibility; d.open = was; return v; });
      if (kept !== "visible") throw new Error('Next 3 days, opened, no longer says "Lake likely frozen"');
      // code review 2026-12-30: the lake's outlet creek 300 m away (same weather square) kept "Lake likely frozen";
      // a big lake that rarely freezes over lost its bite estimate
      const b = await at(54.3015, -125.3049, "Wedge Creek", "Bite estimate");
      if (/likely frozen/i.test(b.now + b.days)) throw new Error(`a creek is called a frozen lake: "${b.now.slice(0, 120)}"`);
      lake = true; ha = 35000;
      const c = await at(49.9, -119.5, "Okanagan Lake", "Bite estimate");
      if (/likely frozen/i.test(c.now + c.days)) throw new Error(`a 35,000 ha lake is called frozen: "${c.now.slice(0, 120)}"`);
    } finally { await page.unroute(BC, stand); await page.unroute(WX, wxCold); await page.unroute(BLEND, noBlend); }
  }, 300);
  // alex's recording 2026-12-30 11:04 PM: "Looking up this spot…" stayed over 1.4 s, BC's map server asked for the lake, the
  // stream, the fish and the depth one after the other. Here the lake's answer is held: the others are asked meanwhile.
  await step(p, "fish", "Bug hunt 2: a BC spot's lookup asks its questions together", async () => {
    const BC = /openmaps\.gov\.bc\.ca\/geo\/pub\/wfs/, asked = new Set();
    let answer; const held = new Promise((ok) => { answer = ok; });
    const stand = async (r) => {
      const u = decodeURIComponent(r.request().url()), k = (u.match(/FWA_LAKES_POLY|FWA_STREAM_NETWORKS_SP|FISS_FISH_OBSRVTN_PNT_SP|BATH_LAKE_BATHYMETRIC_SP/) || [])[0];
      if (k) asked.add(k);
      if (k === "FWA_LAKES_POLY") await held;
      const props = k === "FWA_STREAM_NETWORKS_SP" ? [{ GNIS_NAME: "Together Creek", STREAM_ORDER: 4 }] : k === "FISS_FISH_OBSRVTN_PNT_SP" ? [{ SPECIES_NAME: "Bull Trout", GAZETTED_NAME: "TOGETHER CREEK" }] : [];
      return r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ type: "FeatureCollection", features: props.map((x) => ({ type: "Feature", properties: x, geometry: null })) }) }).catch(() => {});
    };
    await page.route(BC, stand);
    try {
      await page.evaluate(() => { window.tfLeaflet.setView([51.3, -121.2], 13, { animate: false }); window.tfFish.spot(51.3, -121.2); });
      for (let i = 0; i < 40 && asked.size < 4; i++) await wait(100);
      const early = [...asked];
      answer();
      if (early.length < 4) throw new Error(`while the lake's answer is on its way only ${early.length} of 4 questions were asked: ${early.join(", ")}`);
      await page.waitForFunction(() => /Bull Trout/.test((document.querySelector("#fsSpot [data-sec=fish]") || { textContent: "" }).textContent), null, { timeout: 15_000 }).catch(() => { throw new Error("the creek's fish are not on the card"); });
    } finally { answer(); await page.unroute(BC, stand); }
  }, 300);
  // Phone test on the live site, 2027-01-01: "Nearest river" listed two rivers, each under the same two notes ("The last
  // 7 days; dashed: the usual for the month." and "Close to the usual flow..."); with Rules opened "BC Region 2: Lower
  // Mainland" stood in the fold's line and again right under it; and on titled land the Land line asked "before you
  // hunt, camp or ride off the road", Hunting's and Adventure moto's words.
  await step(p, "fish", "Bug hunt 2: two rivers share their notes once; an open Rules fold names the region once; the Land line is Fishing's own", async () => {
    const BC = /openmaps\.gov\.bc\.ca\/geo\/pub/, HY = /api\.weather\.gc\.ca\/collections\/hydrometric-realtime\/items/;
    const pair = await page.evaluate(async () => {
      const j = await fetch("data/fishing/gauges.json").then((r) => r.json()).catch(() => null), m = new Date().getMonth();
      if (!j) return null;
      const ok = (g) => g[5] && g[5][m] > 0, d = (a, b) => Math.hypot((a[2] - b[2]) * 111, (a[3] - b[3]) * 111 * Math.cos(a[2] * Math.PI / 180));
      const bc = j.gauges.filter((g) => g[2] > 49.1 && g[2] < 52 && g[3] > -123 && g[3] < -119.5);
      for (const a of bc) {
        if (!ok(a)) continue;
        const b = j.gauges.filter((g) => g !== a).sort((x, y) => d(a, x) - d(a, y))[0];
        if (b && ok(b) && d(a, b) < 15 && d(a, b) > 0.5) return [a, b].map((g) => ({ id: g[0], lat: g[2], lon: g[3], q: g[5][m] }));
      }
      return null;
    });
    if (!pair) throw new Error("no two BC gauges within 15 km with a usual flow for the month in the gauges data");
    const fc = (r, props) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ type: "FeatureCollection", features: props.map((x) => ({ type: "Feature", properties: x, geometry: null })) }) });
    const flow = (r) => {
      const id = new URL(r.request().url()).searchParams.get("STATION_NUMBER"), g = pair.find((x) => x.id === id);
      return fc(r, g ? Array.from({ length: 12 }, (_, i) => ({ STATION_NUMBER: id, DATETIME: new Date(Date.now() - (11 - i) * 6 * 3600e3).toISOString(), DISCHARGE: g.q, LEVEL: 1 })) : []);
    };
    // a titled parcel whose owner type the land map doesn't class, in Region 2; no lake, stream or fish record
    const land = (r) => fc(r, /PMBC_PARCEL/.test(decodeURIComponent(r.request().url())) ? [{ OWNER_TYPE: "Unclassified", PID_FORMATTED: "000-000-000" }] : []);
    await page.route(HY, flow); await page.route(BC, land);
    try {
      await page.evaluate(([a, b]) => { window.tfLeaflet.setView([a, b], 13, { animate: false }); window.tfFish.spot(a, b, "Test Bend"); }, [pair[0].lat, pair[0].lon]);
      const seen = (sel, re) => page.evaluate(([s, r]) => { const el = document.querySelector(s); if (!el) return -1;
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = 0;
        for (let t; (t = w.nextNode());) { const e = t.parentElement; if (e.getClientRects().length && getComputedStyle(e).visibility !== "hidden") n += (t.textContent.match(new RegExp(r, "g")) || []).length; }
        return n; }, [sel, re]);
      const open = (k) => page.evaluate((key) => { const d = document.querySelector(`#fsSpot [data-sec="${key}"]`); if (d) d.open = true; return !!d; }, k);
      await page.waitForFunction(() => document.querySelectorAll('#fsSpot [data-sec="flow"] h4').length === 2 && document.querySelectorAll('#fsSpot [data-sec="flow"] .fs-spark').length === 2, null, { timeout: 25_000 })
        .catch(() => { throw new Error("the card never listed two rivers with their 7 days under Nearest river"); });
      await open("flow");
      const days = await seen('#fsSpot [data-sec="flow"]', "The last 7 days"), usual = await seen('#fsSpot [data-sec="flow"]', "Close to the usual flow");
      if (days !== 1 || usual !== 1) throw new Error(`two rivers under Nearest river print "The last 7 days..." ${days} times and "Close to the usual flow..." ${usual} times; wanted each once`);
      await page.waitForFunction(() => /Region \d/.test((document.querySelector('#fsSpot [data-sec="rules"]') || { textContent: "" }).textContent), null, { timeout: 15_000 }).catch(async () => { throw new Error(`the card has no BC region under Rules: "${await page.evaluate(() => (document.querySelector('#fsSpot [data-sec="rules"]') || { textContent: "none" }).textContent.replace(/\s+/g, " ").slice(0, 90))}"`); });
      const shut = await seen('#fsSpot [data-sec="rules"] summary', "BC Region \\d");
      if (shut !== 1) throw new Error(`the folded Rules line names the region ${shut} times; wanted once`);
      await open("rules");
      // 2027-01-01: every open fold still had its short answer over its own details ("Normal" twice under Nearest river).
      if (await seen('#fsSpot [data-sec="flow"] summary span', "\\S")) throw new Error("Nearest river, opened, keeps its short answer on its line: it stands first in the details too");
      const twice = await seen('#fsSpot [data-sec="rules"]', "BC Region \\d+: ");
      if (twice !== 1) throw new Error(`with Rules opened the region's name shows ${twice} times; wanted once`);
      await page.waitForFunction(() => !!document.querySelector("#fsSpot .fs-land"), null, { timeout: 15_000 }).catch(() => { throw new Error("the card has no Land line on a titled parcel"); });
      const say = await page.evaluate(() => document.querySelector("#fsSpot .fs-land").textContent.replace(/\s+/g, " "));
      if (/\b(hunt|camp|ride)\b/i.test(say)) throw new Error(`Fishing's Land line speaks of hunting or riding: "${say.slice(0, 140)}"`);
      // code review 2027-01-01: the map's own fact (ParcelMap BC, the owner type it lists) stays beside Fishing's ask
      if (!/Titled land/.test(say) || !/ParcelMap BC lists this titled parcel's owner as unclassified\./.test(say) || !/Ask the owner before you cross it to the water/.test(say)) throw new Error(`Fishing's Land line on a titled parcel reads "${say.slice(0, 160)}"; wanted the land's kind, what ParcelMap BC lists and Fishing's own ask`);
      // and the open Rules fold keeps its arrow in line with the other folds'
      const arrow = await page.evaluate(() => ["rules", "flow"].map((k) => { const s = document.querySelector(`#fsSpot [data-sec="${k}"] > summary`);
        return getComputedStyle(s).gridTemplateColumns.split(" ").length + ":" + [...s.children].filter((e) => getComputedStyle(e).display !== "none").length; }));
      if (arrow[0] !== arrow[1]) throw new Error(`the open Rules fold lays its line out as ${arrow[0]} (columns:items), the other folds as ${arrow[1]}: its arrow is out of line`);
    } finally { await page.unroute(HY, flow); await page.unroute(BC, land); }
  }, 300);
  // alex's recording 2027-01-01 10:11 PM: a tap on Green River, north of Green Lake, led with "Closed to fishing now.
  // Green Lake: No Fishing Dec 1-Mar 31" and called the lake's rules its own (the app matched the two by name).
  await step(p, "fish", "Bug hunt 2: a lake's closure is not the river's of the same name", async () => {
    const BC = /openmaps\.gov\.bc\.ca\/geo\/pub/;
    let lake = false, fail = false;
    const stand = (r) => {
      const u = decodeURIComponent(r.request().url()).replace(/\+/g, " "), fc = (props) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ type: "FeatureCollection", features: props.map((x) => ({ type: "Feature", properties: x, geometry: null })) }) });
      if (/FWA_LAKES_POLY/.test(u)) return fail ? r.abort() : fc(lake ? [{ GNIS_NAME_1: "Green Lake", AREA_HA: 205, WATERBODY_KEY_GROUP_CODE_50K: "T9" }] : []);
      if (/FWA_STREAM_NETWORKS/.test(u)) return fc(lake ? [] : [{ GNIS_NAME: "Green River", STREAM_ORDER: 5 }]);
      return fc([]);
    };
    await page.route(BC, stand);
    try {
      // shut: the closure must lead the card; else the Seasons fold (filled after the synopsis and the units have loaded,
      // as the closure is) must be there before the card is read: waits for the thing itself, no fixed time
      const card = async (lat, lon, title, name, shut) => {
        await page.evaluate(([a, b, t]) => { window.tfLeaflet.setView([a, b], 13, { animate: false }); window.tfFish.spot(a, b, t || undefined); }, [lat, lon, title]);
        await page.waitForFunction(([n, sh]) => (document.getElementById("fsSpotName") || {}).textContent === n && !!document.querySelector(sh ? "#fsSpot .fs-stop" : '#fsSpot [data-sec="season"]'), [name, shut], { timeout: 25_000 })
          .catch(() => { throw new Error(shut ? `${title ? "a card named " : ""}${name} never led with its own winter closure` : `the card never showed ${name} with its Seasons and limits`); });
        return page.evaluate(() => { const t = (s) => ((document.querySelector(s) || {}).textContent || "").replace(/\s+/g, " "); return { stop: t("#fsSpot .fs-stop"), season: t('#fsSpot [data-sec="season"]') }; });
      };
      // Region 2's synopsis has "GREEN LAKE ... No Fishing Dec 1-Mar 31" and no line for Green River (this check's clock is December 25)
      lake = true;
      const l = await card(50.1440, -122.9490, "", "Green Lake", true);
      if (!/Closed to fishing now/.test(l.stop) || !/Green Lake/i.test(l.stop)) throw new Error(`Green Lake's card leads with "${l.stop.slice(0, 120)}"`);
      // the lake's card opened by its name where the lookup answers the river (its outlet): still the lake's closure
      lake = false;
      const o = await card(50.1452, -122.9478, "Green Lake", "Green Lake", true);
      if (!/Green Lake/i.test(o.stop)) throw new Error(`a card named Green Lake at the lake's outlet leads with "${o.stop.slice(0, 120)}"`);
      // the river, after the lake: the synopsis and the units are loaded by now, so a closure wrongly found is there with the Seasons fold
      const r = await card(50.2005, -122.8795, "", "Green River", false);
      if (/Green Lake/i.test(r.stop + r.season)) throw new Error(`a tap on Green River shows Green Lake's rules: "${(r.stop || r.season).slice(0, 140)}"`);
      if (/Own rules/.test(r.season)) throw new Error(`Green River, with no line of its own in the synopsis, reads "${r.season.slice(0, 80)}"`);
      // asked straight, so nothing hangs on when the card was read: the river has no closing line, the lake has
      const on = await page.evaluate(async () => { const T = window.tfFish.trip; return [await T.shutOn(50.2005, -122.8795, "Green River", ["2026-12-25"]), await T.shutOn(50.1440, -122.9490, "Green Lake", ["2026-12-25"])].map((x) => (x ? x.rule : "none")); });
      if (on[0] !== "none" || !/No Fishing Dec 1-Mar 31/.test(on[1])) throw new Error(`closed on December 25: Green River "${on[0]}", Green Lake "${on[1]}"; wanted none, and the lake's Dec 1-Mar 31`);
      // Ontario names a lake and its river in one line
      const both = await page.evaluate(() => window.tfFish.trip && window.tfFish.trip.sameWater && [window.tfFish.trip.sameWater("Kwinkwaga Lake and River", "Kwinkwaga River"), window.tfFish.trip.sameWater("Kwinkwaga Lake and River", "Kwinkwaga Lake"), window.tfFish.trip.sameWater("GREEN LAKE", "Green River")]);
      if (!both || both.join() !== "true,true,false") throw new Error(`"Kwinkwaga Lake and River" for its river, its lake, and Green Lake for Green River: ${both}; wanted true, true, false`);
      // the lake lookup failed: the river's name there may be the lake's shore, so the lake's closure still leads
      fail = true;
      const u = await card(50.1460, -122.9470, "", "Green River", true);
      if (!/Green Lake/i.test(u.stop)) throw new Error(`with the lake lookup down, a spot the river's name was found for leads with "${u.stop.slice(0, 120)}"`);
    } finally { await page.unroute(BC, stand); }
  }, 120);
  await step(p, "fish", "Bug hunt 2: the Key's long rows wrap beside their swatch; areas are squares", async () => {
    const btn = page.locator(".fs-keybtn").first();
    if (await page.evaluate(() => { const b = document.querySelector(".fs-keybox"); return !b || b.hidden; })) await btn.click();
    await page.waitForFunction(() => document.querySelectorAll(".fs-keybox > div").length > 3, null, { timeout: 10_000 }).catch(() => { throw new Error("Fishing's Key never listed its rows"); });
    const r = await page.evaluate(() => [...document.querySelectorAll(".fs-keybox > div")].map((d) => {
      const i = d.querySelector("i"), ib = i.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(d.lastChild);
      const rs = [...rg.getClientRects()];
      return { t: d.textContent.trim(), under: rs.some((x) => x.left < ib.right), round: parseFloat(getComputedStyle(i).borderRadius) >= 6 && !/%/.test(getComputedStyle(i).borderRadius) ? true : /50%/.test(getComputedStyle(i).borderRadius) };
    }));
    const under = r.find((x) => x.under);
    if (under) throw new Error(`"${under.t}" wraps under its swatch in the Key`);
    const area = r.filter((x) => /reserve|park|zec|zone$/i.test(x.t)), round = area.find((x) => x.round);
    if (!area.length) throw new Error("the Key lists no parks or reserves row (Parks, zecs and reserves is on by default)");
    if (round) throw new Error(`"${round.t}", an area on the map, has a round dot in the Key`);
    await btn.click().catch(() => {});
  }, 300);
  // G13 (2026-12-25): Ontario's seasons and limits read half French, "1er janvier au 31 mars and second Saturday in May
  // au 31 décembre · 6 with a sport licence and 2 with a conservation licence"; a water's own free-text rule stays whole.
  await step(p, "fish", "Bug hunt 2: Ontario's seasons, Quebec's limits and BC's sea lines are whole in French", async () => {
    const vm = await import("node:vm"), { execFileSync } = await import("node:child_process"), { readFile } = await import("node:fs/promises"), { fileURLToPath } = await import("node:url");
    const root = fileURLToPath(new URL("../../", import.meta.url));
    execFileSync(process.execPath, [root + "scripts/i18n/build.mjs"], { stdio: "ignore" });
    const noop = () => {}, el = () => ({ setAttribute: noop, appendChild: noop, style: {} });
    const w = { tfLang: { lang: "fr", t: (x) => x }, document: { documentElement: {}, readyState: "complete", addEventListener: noop, createElement: el, querySelectorAll: () => [], head: { appendChild: noop }, body: null },
      MutationObserver: class { observe() {} }, addEventListener: noop, setTimeout: noop, navigator: {} };
    w.window = w;
    try { vm.runInNewContext(await readFile(root + "i18n-fr.js", "utf8"), w); } catch {}   // the page parts need a real page; the words are set up before them
    const want = [
      ["January 1 to March 31 and second Saturday in May to December 31 · 6 with a sport licence and 2 with a conservation licence", "1er janvier au 31 mars et deuxième samedi de mai au 31 décembre · 6 avec un permis de pêche sportive et 2 avec un permis de pêche écologique"],
      ["fourth Saturday in April to Labour Day", "quatrième samedi d'avril à la fête du Travail"],
      ["Lake trout: open from January 1 to March 15 and second Saturday in May to September 30", "Touladi : ouvert du 1er janvier au 15 mars et du deuxième samedi de mai au 30 septembre"],
      ["1 with a sport licence; must be greater than 91 centimetres, and 0 with a conservation licence", "1 avec un permis de pêche sportive ; doit mesurer plus de 91 cm, et 0 avec un permis de pêche écologique"],
      ["Walleye and sauger combined", "Doré jaune et doré noir combinés"],
      // code review 2026-12-26: these came out half and half ("No fishing - 1er mars to Thursday before troisième samedi de mai")
      ["No fishing - March 1 to Thursday before third Saturday in May", "Pêche interdite du 1er mars au jeudi précédant le troisième samedi de mai"],
      ["open from January 1 to last day in February and May 15 to December 31", "ouvert du 1er janvier au dernier jour de février et du 15 mai au 31 décembre"],
      ["Open all year · 3 with a sport licence and 1 with a conservation licence", "Ouvert toute l'année · 3 avec un permis de pêche sportive et 1 avec un permis de pêche écologique"],
      ["1 with a sport licence and 0 with a conservation licence; must be less than 51 centimetres and possessing a fin clip with a healed scar", "1 with a sport licence and 0 with a conservation licence; must be less than 51 centimetres and possessing a fin clip with a healed scar"],
      // phone check 2026-12-26: these never ended ("Maximum call stack size exceeded") and broke French in MTB's Saved list
      ["Closed Year Round", "Closed Year Round"], ["Open Database License (ODbL).", "Open Database License (ODbL)."],
      // G17 and the rest of G13 (2026-12-28): a lake's own fish in In short, the text after a fish's name in bold, BC sea
      // gear and restriction lines, Quebec's limits and sizes. "trap" alone keeps Hunting's meaning.
      ["Lake Simcoe: Lake trout", "Lake Simcoe : Touladi"], ["Lake Helen: Walleye and sauger", "Lake Helen : Doré jaune et doré noir"],
      [": open from January 1 to March 15 and second Saturday in May to September 30", ": ouvert du 1er janvier au 15 mars et du deuxième samedi de mai au 30 septembre"],
      ["angling, spear fishing while diving", "pêche à la ligne, pêche au harpon en plongée"], ["trap", "trap"], ["Dungeness crab", "Crabe dormeur"],
      ["closed: dip net (year round), trap (Aug 16 to Mar 31)", "fermé : épuisette (toute l'année), casier (16 août au 31 mars)"],
      ["gear restriction: Not allowed: barbed hook (year round)", "restriction d'engin : Interdit : hameçon à ardillon (toute l'année)"],
      ["reminder: Moon snails may be subject to PSP, check for closures.", "rappel : Moon snails may be subject to PSP, check for closures."],
      ["Brook trout: 15 or 8 kg + 1 brook trout, whichever is reached first", "Omble de fontaine : 15 ou 8 kg + 1 omble de fontaine, selon la première limite atteinte"],
      ["Lake trout and splake trout: 3 in all, less than 60 cm with at most 1 measuring 60 cm or more", "Touladi et truite moulac : 3 en tout, moins de 60 cm, dont au plus 1 de 60 cm ou plus"],
      ["Walleye: 37 cm to 53 cm inclusively Sauger: no length limit", "Doré jaune : 37 cm à 53 cm inclusivement · Doré noir : aucune limite de longueur"],
      ["Pike: 10 in all", "Brochet : 10 en tout"], ["Zone 23 north", "Zone 23 nord"],
      // code review 2026-12-28: half and half ("0 retained et at most 2 caught et released"), a label left in English, and
      // a town's or a trail's name read as a sea animal's outside Fishing
      ["Atlantic salmon: 0 retained and at most 2 caught and released", "Saumon atlantique : aucun gardé et au plus 2 pris et remis à l'eau"],
      ["Atlantic salmon: 1 small fish caught and retained", "Saumon atlantique : 1 petit poisson pris et gardé"],
      ["closed:", "fermé :"], ["Sturgeon", "Sturgeon"], ["Octopus", "Octopus"],
      ["Walleye and sauger: 8 in all, 37 cm to 53 cm with at most 1 measuring 53 cm or more", "Doré jaune et doré noir : 8 en tout, 37 cm à 53 cm, dont au plus 1 de 53 cm ou plus"],
      ["This water follows the rules of Zone 28.", "Ce plan d'eau suit les règles de la zone 28."],
      // Ontario's own sentence: left whole, not half and half
      ["Only barbless hooks may be used from January 1 to Friday before the third Saturday in May", "Only barbless hooks may be used from January 1 to Friday before the third Saturday in May"]];
    const say = (en) => { try { return String(w.tfLang.t(en)).replace(/\u00a0/g, " "); } catch (e) { return `(error: ${String(e.message).slice(0, 60)})`; } };
    const bad = want.map(([en, fr]) => [en, fr, say(en)]).filter((x) => x[1] !== x[2]);
    if (bad.length) throw new Error(`${bad.length} of ${want.length} Ontario lines not as wanted in French, e.g. "${bad[0][0].slice(0, 60)}" reads "${bad[0][2].slice(0, 110)}"`);
  }, 300);
  await p.ctx.close();
}
