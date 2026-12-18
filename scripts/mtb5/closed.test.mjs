// MTB bug hunt pass 5, 2026-12-18: closures and conditions, the parts with no screen (the browser half is
// scripts/mtb5/closed-check.mjs). Run: node scripts/mtb5/closed.test.mjs (exits 1 on a failure).
//  B3  the phone's loam alerts (scripts/push-loam.mjs trailsOf) counted lift-only, no-access and closed-season trails.
//  B9  the home new-trails feed (scripts/build-new-trails.mjs) took its 500 newest before the bell's own filter.
//  B11 the phone's "soon" title promised "Prime loam <day>"; the bell said checks ran at "about 7 am, 10 am…".
//  B14 the bell's phone line showed "p.m.." and the server's raw error.
//  R1-R6 the code review of the closures change (2026-12-18): how closures.js reads a land manager's notice. closures.js
//        runs here with a made-up closures file (never data/closures.json, which a job rebuilds every few hours).
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url)), bad = [];
const read = (f) => readFileSync(join(root, f), "utf8");

// ---------- B3: trailsOf ----------
{
  const src = read("scripts/push-loam.mjs");
  const a = src.indexOf("// ---------- trails a loam alert never counts ----------"), from = a >= 0 ? a : src.indexOf("const zoneTrails = new Map();"), to = src.indexOf("// ---------- the Loam index");
  if (from < 0 || to < from) bad.push("B3: couldn't find trailsOf in scripts/push-loam.mjs");
  else {
    const g = [50.13, -122.93, 50.131, -122.931, 50.132, -122.932];
    const way = (name, tags = {}, geom = g) => ({ tags: { name, ...tags }, g: geom });
    const file = { ways: {
      1: way("Pedal Test Trail"),
      2: way("Lift Test Line", { "tf:lift": "1" }),
      3: way("Customers Test Line", { bicycle: "customers" }),
      4: way("No Access Test Trail", { access: "no" }),
      5: way("Closed Season Test Trail", { "bicycle:conditional": "no @ (Jan 1-Dec 31)" }),
      6: way("Other Season Test Trail", { "bicycle:conditional": `no @ (${["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"][new Date().getMonth()]} 1-${["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"][new Date().getMonth()]} 28)` }),
      7: way("Bikes Yes Test Trail", { access: "no", bicycle: "yes" }),
      // one piece of a trail inside the bike park: the whole trail is a lift trail, as on the site
      8: way("Half Lift Test Trail"), 9: way("Half Lift Test Trail", { "tf:lift": "1" }, [50.13, -122.93, 50.14, -122.94]),
    } };
    const trailsOf = new Function("readJson", "isCa", "areaOf", src.slice(from, to) + "\nreturn trailsOf;")(() => file, () => false, () => "Test area");
    const names = trailsOf("wh").map((t) => t.name).sort();
    const want = ["Bikes Yes Test Trail", "Other Season Test Trail", "Pedal Test Trail"];
    if (JSON.stringify(names) !== JSON.stringify(want)) bad.push(`B3: a phone's loam alert counts ${JSON.stringify(names)}, not only ${JSON.stringify(want)}`);
  }
  // B11: both titles say "Likely".
  if (/title: `Prime loam /.test(src)) bad.push('B11: the phone\'s title for a coming day says "Prime loam <day>" without "Likely"');
}

// ---------- B11, B14: the bell's phone line ----------
{
  const src = read("notify.js"), times = (src.match(/const PUSH_TIMES = "([^"]+)"/) || [])[1] || "";
  if (/\b\d+ ?[ap]m\b/i.test(times) || !/Pacific/.test(times)) bad.push(`B11: the bell says checks run "${times}": clock times true only in summer, or no time zone`);
  if (/\(\$\{pushErr\}\)/.test(src)) bad.push("B14: the bell's phone line prints the server's own error text");
  if (/Last sent to Trail Finder \$\{new Date\(at\)\.toLocaleString\([^)]*\)\}\./.test(src)) bad.push('B14: "Last sent … p.m.." (the time\'s own period, then the sentence\'s)');
}

// ---------- B9: the home feed keeps what the bell lists, before its 500 cap ----------
{
  const dir = mkdtempSync(join(tmpdir(), "tf-feed-"));
  try {
    mkdirSync(join(dir, "scripts")); mkdirSync(join(dir, "data"));
    copyFileSync(join(root, "scripts/build-new-trails.mjs"), join(dir, "scripts/build-new-trails.mjs"));
    copyFileSync(join(root, "index.html"), join(dir, "index.html"));
    const at = (days) => new Date(Date.now() - days * 864e5).toISOString().slice(0, 19) + "Z";
    const item = (i, days, tags) => ({ ids: [i], z: "wh", at: at(days), ft: at(days), u: "x", name: "", tags, routes: [], c: [50.1, -122.9] });
    // 600 hiking paths from the last 5 weeks, and 40 MTB trails from 6 to 12 weeks ago
    const items = [...Array.from({ length: 600 }, (_, i) => item(1000 + i, 1 + (i % 35), { highway: "path", foot: "designated", bicycle: "no", sac_scale: "hiking" })),
      ...Array.from({ length: 40 }, (_, i) => item(5000 + i, 42 + i, { highway: "path", mtb: "yes", "mtb:scale:imba": "2" }))];
    writeFileSync(join(dir, "data/new-trails.json"), JSON.stringify({ v: 1, items }));
    execFileSync(process.execPath, [join(dir, "scripts/build-new-trails.mjs")], { cwd: dir, stdio: "pipe" });
    const out = JSON.parse(readFileSync(join(dir, "data/new-trails.json"), "utf8")).items, mtb = out.filter((i) => i.tags.mtb === "yes").length;
    if (mtb !== 40) bad.push(`B9: the feed keeps ${mtb} of 40 MTB trails from the last 12 weeks (${out.length} items, ${out.length - mtb} of them paths the bell throws away)`);
  } catch (e) { bad.push("B9: the feed build didn't run: " + String(e.message || e).split("\n")[0]); }
  finally { rmSync(dir, { recursive: true, force: true }); }
}

// ---------- R1 to R6: closures.js on a made-up closures file (code review, 2026-12-18) ----------
// Every name here is made up. The shapes are the real file's.
{
  const stamp = new Date(Date.now() - 3 * 3600e3).toISOString();
  const park = (name, c) => ({ name, c, url: "https://bcparks.ca/" }), mid = park("Test Mountains Park", [51.03, -123.05]), lake = park("Test Lake Park", [50.13, -122.93]);
  const bc = (id, title, type, desc = "", parks = [mid], closed = false) => ({ id, title, type, desc, closed, date: "2026-12-10", parks });
  const row = (n, st) => ({ n, st, warn: "", act: ["bike"], url: "https://www.albertaparks.ca/" });
  const FILE = { v: 1, builtAt: stamp, abAt: stamp, bcAt: stamp, pcAt: stamp, onAt: stamp, pc: [], on: [],
    ab: [{ id: "canmore", name: "Canmore and Area", c: [51.08, -115.33], url: "https://www.albertaparks.ca/", updated: "December 16, 2026", note: "", closures: [], trails: [row("Highline", "Closed"), row("Shared Name Test", "Open")] },
      // an area Alberta Parks' report gives no place for (4 of 15 on 2026-12-18)
      { id: "shark", name: "Test Area With No Place", c: null, url: "https://www.albertaparks.ca/", updated: "December 16, 2026", note: "", closures: [], trails: [row("Watridge Test Loop", "Closed"), row("Shared Name Test", "Closed")] }],
    bc: [
      bc(1, "The Marmot Creek Trail is closed until further notice and will reopen in spring.", "Trail closure"),
      bc(2, "Pika Ridge Trail closed, expected to reopen in May", "Trail closure"),
      bc(3, "Heron Bluff Trail has reopened", "Trail closure"),
      bc(4, "Bridge out on Mill Creek Trail; Old Mill Trail remains open", "Bridge outage"),
      bc(5, "Park re-opened but hazards still exist", "Park re-opening", "The park is open. Otter Bench Trail remains closed and is signed."),
      bc(6, "Trails reopened", "Trail closure", "These trails have reopened:\nLynx Hollow Trail\nVole Meadow Trail"),
      bc(7, "Osprey Viewpoint and Upper Tarn trails are closed due to wildfire damage", "Wildfire damage"),
      bc(8, "Elk Flats Trail, Loon Lake Trail and Dipper Ridge Trail are closed.", "Trail closure"),
      bc(9, "Wren Lake Trail, Closed until further notice", "Trail closure"),
      bc(10, "Trail work", "Trail maintenance", "Grouse Bench Trail\nBridge work is under way.\nGrouse Bench Trail is closed."),
      // 43 km from its park's middle point: a long park's far end
      bc(11, "Far End Ridge Trail is closed", "Trail closure", "", [park("Test Long Valley Park", [50.2573, -122.0033])]),
      bc(12, "Faraway Ridge Trail is closed", "Trail closure", "", [park("Test Distant Park", [50.2573, -121.0])]),
      // Where to ride today, around Test Lake Park
      bc(20, "Test Cove is closed to sewage discharge by Federal Regulation", "Ecosystem protection", "Boats may not discharge sewage.", [lake]),
      bc(21, "Amphitheatre closure", "Ecosystem protection", "", [lake]),
      bc(22, "Campground closed for public safety during the rainy season", "Freshet", "", [lake]),
      bc(23, "Temporary trail closures and repairs", "Park maintenance", "Some trails are closed for repairs.", [lake]),
      bc(24, "Fish Ladder Test Trail closed", "Windstorm damage", "", [lake]),
      bc(25, "Park closed until further notice", "Weather", "", [lake]),
      bc(26, "Road closures in effect on approach to the park", "Construction", "", [lake]),
      bc(27, "Picnic shelter closed", "Hazard facility", "The shelter roof is damaged. The lakeside trail past it is closed too.", [lake]),
      bc(28, "Boat launch closed", "Wildlife", "", [lake])] };
  const win = { tfToday: { nightly: async () => FILE, center: () => ({ lat: 0, lng: 0 }) }, tfLeaflet: {}, L: {}, dispatchEvent() {}, addEventListener() {} };
  let C = null;
  try {
    new Function("window", "document", "setTimeout", read("closures.js"))(win, { getElementById: () => null, createElement: () => ({}), head: { append() {} } }, () => 0);
    C = win.tfClosures;
    await C.load();
  } catch (e) { bad.push("R: closures.js didn't run here: " + String(e.message || e).split("\n")[0]); }
  if (C) {
    const at = [51.1, -123.1];
    const is = (id, name, want, why, c = at) => { const got = C.closedSync({ name, center: c }); if (got !== want) bad.push(`${id}: ${why}: "${name}" reads ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
    const nm = (id, name, text, want, why) => { const r = C.named(name, text) || {}; for (const k in want) if (!!r[k] !== want[k]) bad.push(`${id}: ${why}: named("${name}") gives ${k} ${!!r[k]}, not ${want[k]}`); };
    const BCP = "closed (BC Parks)", ABP = "closed (Alberta Parks)";
    // R1: "open" was looked for in the whole sentence, so a closed trail with a date to reopen read as not closed, and a
    // title with "reopen" in it could never close a trail.
    is("R1", "Marmot Creek Trail", BCP, "closed until further notice, will reopen in spring");
    is("R1", "Pika Ridge Trail", BCP, "closed, expected to reopen in May");
    is("R1", "Otter Bench Trail", BCP, "remains closed, under a title that says the park re-opened");
    is("R1", "Heron Bluff Trail", null, "a trail that has reopened");
    is("R1", "Old Mill Trail", null, "a trail the notice says remains open");
    is("R1", "Mill Creek Trail", null, "a trail whose bridge is out");
    is("R1", "Lynx Hollow Trail", null, "a trail in a list of reopened trails");
    nm("R1", "Marmot Creek Trail", "The closure of the Marmot Creek Trail has been lifted.", { whole: true, open: true, shut: false }, "a closure that was lifted");
    nm("R1", "Marmot Creek Trail", "Pika Ridge Trail is closed and Marmot Creek Trail has reopened.", { open: true, shut: false }, "the reopened trail of two");
    nm("R1", "Pika Ridge Trail", "Pika Ridge Trail is closed and Marmot Creek Trail has reopened.", { open: false, shut: true }, "the closed trail of two");
    nm("R1", "Marmot Creek Trail", "Marmot Creek Trail will reopen in spring.", { whole: true, open: false, shut: false }, "a date to reopen with no closed wording");
    // R2: in a list before "are closed" only the last trail was marked (BC Parks: "… Viewpoint and Upper … trails are
    // closed due to wildfire damage").
    is("R2", "Osprey Viewpoint Trail", BCP, "the first of two trails that are closed");
    is("R2", "Osprey Viewpoint", BCP, "the same trail, mapped without the word Trail");
    is("R2", "Upper Tarn Trail", BCP, "the last of two trails that are closed");
    is("R2", "Elk Flats Trail", BCP, "the first of three trails that are closed");
    is("R2", "Loon Lake Trail", BCP, "the second of three trails that are closed");
    is("R2", "Dipper Ridge Trail", BCP, "the last of three trails that are closed");
    is("R2", "Wren Lake Trail", BCP, "a name, a comma, then Closed");
    nm("R2", "Osprey Trail", "Osprey and Upper Tarn trails are closed.", { whole: true, shut: true }, "a one-word name that shares the word trails");
    nm("R2", "Osprey Trail", "Osprey and eagle nests are closed to visitors.", { whole: false, shut: false }, "a one-word name with no trail wording");
    nm("R2", "Osprey Viewpoint Trail", "The bridge on the Osprey Viewpoint and Upper Tarn trails is closed.", { shut: false }, "a bridge on two trails");
    nm("R2", "Elk Flats Trail", "Elk Flats Trail, Loon Lake Trail and Dipper Ridge Trail have reopened.", { open: true, shut: false }, "a list of reopened trails");
    // R3: 4 of Alberta Parks' 15 report areas have no place in our file, and their trails lost their row.
    is("R3", "Watridge Test Loop", ABP, "a trail of a report area with no place", [50.84, -115.42]);
    is("R3", "Shared Name Test", null, "a name in two areas: the one with a place, 4 km away, answers first", [51.07, -115.36]);
    is("R3", "Highline", null, "a same-named trail 75 km from its report area", [50.55, -115.991]);
    is("R3", "Highline", ABP, "the report area's own trail", [51.07, -115.36]);
    // R4: a notice naming the trail was dropped when the trail was over 35 km from the park's middle point (a long
    // park's far end is 43 km from it).
    is("R4", "Far End Ridge Trail", BCP, "a trail 43 km from its park's middle point", [50.2573, -122.605]);
    is("R4", "Faraway Ridge Trail", null, "a same-named trail 115 km from the park", [50.2573, -122.605]);
    // R5: the name on a line of its own came first and a later "… is closed" never replaced it.
    nm("R5", "Grouse Bench Trail", "Grouse Bench Trail\nBridge work is under way.\nGrouse Bench Trail is closed.", { shut: true }, "a later sentence says it is closed");
    is("R5", "Grouse Bench Trail", BCP, "its own line first, then a sentence that says it is closed");
    // R6: Where to ride today and the bike trip card listed any notice whose title says closed, in red.
    const near = (await C.near([50.1309, -122.9316], 5)).map((x) => `${x.bad ? "!" : ""}${x.text.replace(" (Test Lake Park)", "")}`).sort();
    const want = ["!Fish Ladder Test Trail closed", "!Park closed until further notice", "!Road closures in effect on approach to the park", "!Temporary trail closures and repairs", "!Boat launch closed", "!Picnic shelter closed"].sort();
    if (JSON.stringify(near) !== JSON.stringify(want)) bad.push(`R6: the notices near a spot are ${JSON.stringify(near)}, not ${JSON.stringify(want)}`);
  }
}

if (bad.length) { console.error(`Pass 5, closures and conditions: ${bad.length} problem(s):\n  ${bad.join("\n  ")}`); process.exit(1); }
console.log("Pass 5, closures and conditions: phone loam alerts, the new-trails feed, the bell's phone line and the reading of park notices are as expected.");
