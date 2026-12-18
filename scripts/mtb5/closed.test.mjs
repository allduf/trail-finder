// MTB bug hunt pass 5, 2026-12-18: closures and conditions, the parts with no screen (the browser half is
// scripts/mtb5/closed-check.mjs). Run: node scripts/mtb5/closed.test.mjs (exits 1 on a failure).
//  B3  the phone's loam alerts (scripts/push-loam.mjs trailsOf) counted lift-only, no-access and closed-season trails.
//  B9  the home new-trails feed (scripts/build-new-trails.mjs) took its 500 newest before the bell's own filter.
//  B11 the phone's "soon" title promised "Prime loam <day>"; the bell said checks ran at "about 7 am, 10 am…".
//  B14 the bell's phone line showed "p.m.." and the server's raw error.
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

if (bad.length) { console.error(`Pass 5, closures and conditions: ${bad.length} problem(s):\n  ${bad.join("\n  ")}`); process.exit(1); }
console.log("Pass 5, closures and conditions: phone loam alerts, the new-trails feed and the bell's phone line read as expected.");
