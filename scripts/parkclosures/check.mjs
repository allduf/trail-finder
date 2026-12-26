// Park closures across Canada (Hiking report N17, 2026-12-25): outside the 31 home zones the hiking trails carried no
// saved parks, so a hike's card there waited on the live map server for its park, and with no answer it listed the
// notices of whatever parks were near (Lake Agnes got Yoho's and none of Banff's), or none at all.
// Called by scripts/hikehunt7/check.mjs with the phone test's helpers: parkClosuresCheck({ phone, step, SITE, wait }).
// A made-up province goes through the real nightly script (scripts/build-canada-hike.mjs), and the page reads what it
// wrote, so the two can't drift apart. The live park lookup is cut off in the phone test, as with no signal.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { advisoriesProblems } from "./advisories.test.mjs";

const SCRIPT = fileURLToPath(new URL("../build-canada-hike.mjs", import.meta.url));
const LAT = 47.5, LON = -84.6;   // Ontario, outside every home zone
const line = (dy, dx) => Array.from({ length: 30 }, (_, i) => [+(LON + dx + i * 0.0004 + (i % 2) * 0.0002).toFixed(5), +(LAT + dy + i * 0.0005).toFixed(5)]);
const box = (dy, dx, h, w) => [[LON + dx, LAT + dy], [LON + dx + w, LAT + dy], [LON + dx + w, LAT + dy + h], [LON + dx, LAT + dy + h], [LON + dx, LAT + dy]];
const way = (id, name, g) => ({ type: "Feature", properties: { "@type": "way", "@id": id, highway: "path", name, sac_scale: "hiking" }, geometry: { type: "LineString", coordinates: g } });
const area = (id, t, polys) => ({ type: "Feature", properties: { "@type": "relation", "@id": id, ...t }, geometry: { type: "MultiPolygon", coordinates: polys } });
const WAYS = [way(9300001, "Closedpine Trail", line(0, 0)), way(9300002, "Birchbark Trail", line(0.05, 0)), way(9300003, "Sentier du Harfang", line(0, 0.1)), way(9300004, "Holelake Trail", line(0.1, 0)),
  way(9300005, "Burntpark Trail", line(0, -0.1))];
const PARKS = [
  // A park in two pieces with a hole (the hole holds the Holelake Trail).
  area(1, { boundary: "protected_area", name: "Test Pines Provincial Park", operator: "Ontario Parks" }, [[box(-0.02, -0.02, 0.2, 0.07), box(0.08, -0.01, 0.05, 0.05)], [box(-0.4, -0.02, 0.05, 0.05)]]),
  area(2, { boundary: "protected_area", name: "Test Pines Reserve Zone" }, [[box(-0.03, -0.03, 0.25, 0.09)]]),   // larger, around it: listed after
  area(3, { boundary: "national_park", name: "Parc national du Harfang", operator: "Sépaq" }, [[box(-0.02, 0.08, 0.06, 0.06)]]),
  area(4, { leisure: "park", name: "Unrun Green" }, [[box(-0.02, -0.02, 0.2, 0.07)]]),   // no operator: not asked for live either
  area(5, { boundary: "protected_area", name: "Test Burnt Park", operator: "BC Parks" }, [[box(-0.02, -0.12, 0.06, 0.06)]]),
];
const day = "2026-12-20T12:00:00Z";
// The parks' own middles are far away (as Algonquin's is from most of its trails): only the park's name can match.
const CLOSURES = { v: 1, builtAt: day, bcAt: day, onAt: day, pcAt: day, ab: [], pc: [],
  on: [{ park: "Test Pines Provincial Park", c: [46, -80], title: "Please be advised that the Closedpine Trail is closed to the public for the season.", closed: true, url: "https://www.ontarioparks.ca/alerts" }],
  bc: [{ id: 1, title: "Park closed due to wildfire", type: "Wildfire", date: "2026-11-02", parks: [{ name: "Test Burnt Park", url: "https://bcparks.ca/", c: [52, -121] }] }] };

export function buildChunks(withParks = true) {
  const dir = mkdtempSync(join(tmpdir(), "park-closures-")), put = (n, l) => { const f = join(dir, n); writeFileSync(f, l.map((x) => JSON.stringify(x)).join("\n")); return f; };
  try {
    const run = (...a) => execFileSync(process.execPath, [SCRIPT, ...a], { env: { ...process.env, HIKE_OUT: dir }, encoding: "utf8" });
    run("ingest", "zz", put("w", WAYS), put("r", []), put("p", []));
    run("finish", ...(withParks ? [put("k", PARKS)] : []));
    const read = (f) => JSON.parse(readFileSync(join(dir, "ca/h", f), "utf8")), index = read("index.json");
    return { index, files: Object.fromEntries(index.chunks.map((c) => [c, read(c + ".json")])) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export async function parkClosuresCheck({ phone, step, SITE, wait }) {
  const p = await phone(), { page } = p;
  const json = (r, body) => r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  try {
    let built = null;
    await step(p, "hikehunt7", "Park closures: Alberta Parks' and Nova Scotia Parks' pages are read as they say", async () => {
      const bad = advisoriesProblems();
      if (bad.length) throw new Error(bad.join("; "));
    }, 0);
    await step(p, "hikehunt7", "Park closures: the nightly Canada file says which park each trail is in", async () => {
      built = buildChunks();
      const f = Object.values(built.files)[0], of = (id) => { const w = f.w.find((x) => x.id === id); return w && w.k ? w.k.map((i) => f.pk[i][0]).join(", ") : "(nothing saved)"; };
      const want = { 9300001: "Test Pines Provincial Park, Test Pines Reserve Zone", 9300003: "Parc national du Harfang", 9300004: "Test Pines Reserve Zone", 9300005: "Test Burnt Park" };
      const bad = Object.entries(want).filter(([id, w]) => of(+id) !== w).map(([id, w]) => `trail ${id} is in "${of(+id)}", not "${w}"`);
      const none = Object.values(buildChunks(false).files)[0];
      if (none.w.some((w) => w.k)) bad.push("with no park outlines the trails read as in no park");
      if (bad.length) throw new Error(bad.join("; "));
    }, 100);
    if (!built) return;   // the step above failed: nothing to open the page on
    await page.route("**/ca/h/*.json*", (r) => { const id = decodeURIComponent(new URL(r.request().url()).pathname).split("/").pop().replace(".json", ""); return id === "index" ? json(r, built.index) : built.files[id] ? json(r, built.files[id]) : r.fulfill({ status: 404, body: "" }); });
    await page.route("**/data/closures.json*", (r) => json(r, CLOSURES));
    await page.goto(SITE + "index.html", { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page.waitForSelector("#sportMapBtn", { timeout: 30_000 });
    if (await page.locator("dialog.tf-terms [data-terms=ok]").click({ timeout: 6000 }).then(() => true, () => false)) await wait(500);
    await page.keyboard.press("Escape").catch(() => {});
    await page.evaluate(() => { const el = document.getElementById("sport"); el.value = "hike"; el.dispatchEvent(new Event("change")); });
    await page.waitForFunction(() => document.body.classList.contains("sport-hike") && window.tfHike && window.tfHike.trip, null, { timeout: 20_000 });
    await page.evaluate((c) => { window.tfLeaflet.setView(c, 13); }, [LAT + 0.01, LON]);
    const at = (dy, dx) => [LAT + dy + 0.007, LON + dx + 0.006];
    // Opens the hike nearest a spot and gives its card's text in order, once its notices are in.
    const card = async (ll) => {
      await page.waitForFunction((c) => window.tfHike.hikesNear(c, 400).length > 0, ll, { timeout: 20_000 });
      await page.evaluate((c) => window.tfHike.open(window.tfHike.hikesNear(c, 400)[0].id), ll);
      await page.waitForFunction(() => { const t = (document.getElementById("hkHike") || {}).textContent || ""; return /Closures and warnings/.test(t) && !/Checking closures/.test(t); }, null, { timeout: 15_000 });
      return page.evaluate(() => { const el = document.getElementById("hkHike"), lead = el.querySelector('[role="note"]');
        const h4 = [...el.querySelectorAll("h4")].find((x) => x.textContent.trim() === "Closures and warnings"), list = [];
        for (let n = h4.nextElementSibling; n && !n.classList.contains("hk-row"); n = n.nextElementSibling) list.push(n.textContent);
        return { text: el.textContent.replace(/\s+/g, " "), lead: lead ? lead.textContent.replace(/\s+/g, " ") : "", list: list.join(" ").replace(/\s+/g, " "), start: !!el.querySelector('[data-hk="start"]') }; });
    };
    await step(p, "hikehunt7", "Park closures: a trail its park lists as closed says so first, with the source and date, and has no Start hike", async () => {
      const c = await card(at(0, 0)), bad = [];
      if (!/Closedpine Trail is closed/.test(c.lead)) bad.push(`the card starts with "${c.lead || "no closure"}"`);
      if (!/Ontario Parks/.test(c.lead) || !/list read Dec 20, 2026/.test(c.lead)) bad.push("the closure has no source or date");
      if (c.start) bad.push("the card still has Start hike");
      if (!/Test Pines Provincial Park/.test(c.text) || !/Ontario Parks permit/.test(c.text)) bad.push("the card doesn't name the park and its permit");
      if (/Closedpine Trail is closed/.test(c.list)) bad.push("the closure shows twice");
      if (!/No other closures/.test(c.list)) bad.push(`under Closures and warnings: "${c.list}"`);
      if (bad.length) throw new Error(bad.join("; "));
    }, 800);
    // The code review's cases, most from the live lists of 2026-12-25: who and what a title closes.
    await step(p, "hikehunt7", "Park closures: a closure leads only the hike it closes", async () => {
      const cases = [   // [the hike, the notice's title, the park, leads the card, no Start hike]
        ["West Coast Trail", "West Coast Trail Unit: AREA CLOSED TO DOMESTIC ANIMALS", "pc", false, false], ["Fang Trail", "Fang Trail temporarily closed", "bc", true, true],
        ["Lake Trail", "Area Closure - Moon Lake Trail", "pc", false, false], ["Moon Lake", "Area Closure - Moon Lake Trail", "pc", true, true], ["Valley Trail", "Stein Valley Trail closed", "bc", false, false],
        ["Wallace Brook Trail", "Trail closure: Wallace Brook", "pc", true, true], ["Dog Lake Trail", "Area Closure: Dog Lake Trail and Bridge", "pc", true, true],
        ["Spray River East Trail", "Trail Closure: Spray Quarry Trail and Spray River East Trail", "pc", true, true], ["Juan de Fuca Marine Trail", "Juan de Fuca Marine Trail closed from Bear Beach to Chin Beach", "bc", true, false],
        ["Any Trail", "Access road to the park closed", "bc", false, false], ["Any Trail", "Park closed to vehicles", "bc", false, false], ["Any Trail", "Park partially closed due to wildfire impacts", "bc", false, false],
        ["Any Trail", "Thorson Creek Conservancy is closed to the public until further notice", "bc", true, true], ["Any Trail", "Test National Park is closed until further notice", "pc", true, true],
        // Alberta Parks' and Nova Scotia Parks' advisories, 2026-12-26, as the nightly script writes them
        ["Wagon Test Trail", "Construction Closure – Wagon Test Trail", "aa", true, true, { closed: true, tr: ["Wagon Test Trail"] }], ["Wagon Test Trail", "Construction Closure – River and Wagon Test Trails", "aa", true, false, { closed: true, part: true, tr: ["River Test Trail", "Wagon Test Trail"] }],
        ["Pioneer Path Trail", "Partial Closure – Test Area", "aa", true, true, { closed: false, shut: ["Pioneer Path"] }], ["Any Trail", "Partial Closure – Test Area", "aa", false, false, { closed: false, shut: ["Pioneer Path"] }],
        ["West Test Trail", "Partial Closure – West Test Trail", "aa", true, false, { closed: false, tr: ["West Test Trail"] }],
        ["Any Trail", "Test Provincial Park is closed for the 2026 season.", "aa", true, true, { closed: true, whole: true }], ["Any Trail", "Test Provincial Park closed for the season on September 7th.", "ns", true, true, { closed: true, whole: true }],
        ["Any Trail", "Trail Warning – Test Lake Trails", "aa", false, false, { closed: false }], ["Wagon Test Trail", "Closure – Wagon Test Trail", "aa", false, false, { closed: true, tr: ["Wagon Test Trail"], date: "2099-01-01" }],
        ["Special Test Trail", "Closure – Special Test Trail", "aa", true, true, { closed: true, wide: true, park: "Kananaskis Country", c: [50.9, -114.85], tr: ["Special Test Trail"] }],
        // its code review, 2026-12-26: closed to some only, to one trail of a pair, a Wildland park of the same name
        ["Wagon Test Trail", "Closure – Wagon Test Trail closed to horses", "aa", false, false, { closed: true, tr: ["Wagon Test Trail"] }],
        ["Any Trail", "Test Wildland Provincial Park is closed for the 2026 season.", "aa", false, false, { closed: true, whole: true, park: "Test Wildland Provincial Park" }],
        ["Highland Trail", "Repairs to the Highland Trail boardwalk are complete", "on", false, false], ["Singing Creek", "Singing Creek and Cheakamus campgrounds closed until further notice", "bc", false, false],
      ];
      const bad = await page.evaluate(async ({ cases, date }) => {
        const out = [], AB = [50.4, -114.6];   // the south of Kananaskis Country
        for (const [name, title, src, lead, shut, more] of cases) {
          const park = src === "pc" ? "Test National Park" : "Test Provincial Park", d = { ab: [], bc: [], pc: [], on: [] };
          if (src === "bc") d.bc = [{ title, type: "Trail closure", date, parks: [{ name: park }] }];
          if (src === "pc") d.pc = [{ title, park, date }];
          if (src === "aa" || src === "ns") { d[src] = [{ title, park, date, desc: "", url: "https://example.org/", ...more }]; d[src + "At"] = date; }
          if (src === "on") d.on = [{ title, park, closed: true }];
          const w = await window.tfHike.warningsNear({ c: src === "aa" ? AB : src === "ns" ? [45.97, -61.1] : [47.5, -84.6], name, ways: [{ t: { name } }] }, [{ name: park }], d);
          const l = w.some((x) => x.own && x.bad), s = w.some((x) => x.all);
          if (l !== lead || s !== shut) out.push(`${name} / "${title}": ${l ? "leads" : "doesn't lead"}, ${s ? "no Start hike" : "Start hike"}`);
        }
        // A route with only one of its trails in the closed park keeps Start hike.
        const way = (n) => ({ t: { name: "Long Route" }, pk: [{ name: n }] });
        const r = await window.tfHike.warningsNear({ c: [47.5, -84.6], name: "Long Route", ways: [way("Test Provincial Park"), way("Other Park")] }, [{ name: "Test Provincial Park" }, { name: "Other Park" }],
          { bc: [{ title: "Park closed due to wildfire", type: "Wildfire", date, parks: [{ name: "Test Park" }] }] });
        if (!r[0] || !r[0].own || r[0].all) out.push("a long route partly in a closed park reads as closed end to end");
        // Alberta's list repeats the Kananaskis trail report: the closure shows once. Another park's advisory never shows.
        const ad = { title: "Closure – Wagon Test Trail", park: "Test Provincial Park", closed: true, rep: true, tr: ["Wagon Test Trail"], date, upd: date, url: "" }, one = { c: AB, name: "Wagon Test Trail", ways: [{ t: { name: "Wagon Test Trail" } }] };
        const twice = await window.tfHike.warningsNear(one, [{ name: "Test Provincial Park" }], { aa: [ad], ab: [{ name: "Test Area", c: AB, trails: [{ n: "Wagon Test Trail", st: "Closed" }] }] });
        if (twice.length !== 1) out.push(`a closure in both of Alberta's lists shows ${twice.length} times`);
        const warn = await window.tfHike.warningsNear(one, [{ name: "Test Provincial Park" }], { aa: [ad], ab: [{ name: "Test Area", c: AB, trails: [{ n: "Wagon Test Trail", st: "Warning" }] }] });
        if (!warn[0] || !warn[0].all) out.push("a closure is lost when the trail report only gives a warning");
        const far = await window.tfHike.warningsNear({ ...one, c: [45.97, -61.1] }, [{ name: "Test Provincial Park" }], { aa: [ad] });
        if (far.length) out.push("an Alberta advisory shows in a Nova Scotia park of the same name");
        const shutPark = await window.tfHike.warningsNear(one, [{ name: "Test Provincial Park" }], { aa: [{ title: "Test Provincial Park is closed for the 2026 season.", park: "Test Provincial Park", closed: true, whole: true, rep: true, date }], ab: [{ name: "Test Area", c: AB, trails: [], closures: ["Other Valley: Closed"] }] });
        if (!shutPark[0] || !shutPark[0].all) out.push("a closed park is lost near a trail report");
        const line = await window.tfHike.warningsNear(one, [{ name: "Test Provincial Park" }], { aa: [ad], ab: [{ name: "Test Area", c: AB, trails: [], closures: ["Wagon Test Trail: Trail Damage", "Other Valley: Closed"] }] });
        if (line.length !== 2) out.push(`a closure the trail report's area lines repeat: ${line.map((x) => x.text).join(" / ")}`);
        const other = await window.tfHike.warningsNear(one, [{ name: "Other Provincial Park" }], { aa: [ad] });
        if (other.length) out.push("another park's advisory is listed");
        const src = await window.tfHike.warningsNear(one, [{ name: "Test Provincial Park" }], { aa: [ad] });
        if (!src[0] || !/^Alberta Parks, in effect /.test(src[0].src) || !/^updated /.test(src[0].when)) out.push(`an Alberta advisory has no source or date: ${JSON.stringify(src[0])}`);
        return out;
      }, { cases, date: new Date(Date.now() - 864e5).toISOString().slice(0, 10) });
      if (bad.length) throw new Error(bad.join("; "));
    }, 100);
    await step(p, "hikehunt7", "Park closures: another trail in that park lists the notice and keeps Start hike", async () => {
      const c = await card(at(0.05, 0));
      if (c.lead) throw new Error(`another trail's closure leads the card: "${c.lead}"`);
      if (!/Closedpine Trail is closed/.test(c.list)) throw new Error(`its park's notice isn't listed: "${c.list}"`);
      if (!c.start) throw new Error("Start hike is gone");
    }, 800);
    await step(p, "hikehunt7", "Park closures: a hike in a park that is closed whole says so first and has no Start hike", async () => {
      const c = await card(at(0, -0.1));
      if (!/Park closed due to wildfire/.test(c.lead) || !/BC Parks, posted Nov 2, 2026/.test(c.lead)) throw new Error(`the card starts with "${c.lead || "no closure"}"`);
      if (c.start) throw new Error("the card still has Start hike");
    }, 800);
    await step(p, "hikehunt7", "Park closures: a park whose notices the app doesn't read says so", async () => {
      const c = await card(at(0, 0.1));
      if (!/Sépaq access fee/.test(c.text)) throw new Error("the card doesn't name the park's fee");
      if (!/own notices aren't in the lists the app reads/.test(c.list)) throw new Error(`under Closures and warnings: "${c.list}"`);
    }, 800);
  } finally { await p.ctx.close().catch(() => {}); }
}
