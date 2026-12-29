// Reading a club's grooming page laid out by zone (scripts/groom-zones.mjs, Powder Mountain's sledwhistler.com).
// 2026-12-19 (alex sent the club's grooming map): the report in the app listed 2 of the club's 4 zones. A zone with one
// trail says "1 trail · 4.32 km · all open" instead of "1 of 1 open", so Base (4 Corners Main) and Metal Dome (MD1) were
// left out, and each trail's "last groomed" was the club's "Today", wrong by the next morning. Also checks that every
// club trail line in data/ski-hand/ ("groom") names a trail the club's page lists, so its card can show that trail.
// Run: node scripts/groom-zones-check.mjs (phone test).
import { readFileSync, readdirSync } from "node:fs";
import { zonesReport } from "./groom-zones.mjs";

const row = (n, km, st, ago, at) => `<li><span>${n}</span><span>${km}<span>km</span></span><span>${st}</span><span><span>${ago}</span>${at ? `<span>${at}</span>` : ""}</span></li>`;
const zone = (n, count, km, open, rows) => `<div><h3>${n}</h3><p><span>${count}</span><span>${count === 1 ? "trail" : "trails"}</span><span>·</span><span>${km}</span><span>km</span><span>·</span><span>${open}</span></p>
  <div><span>Trail</span><span>Distance</span><span>Status</span><span>Last groomed</span></div><ul>${rows.join("")}</ul></div>`;
const page = `<html><body><p>Today:</p><p>Grooming has started.</p><p>Open trails</p><p>8</p><p>of 13</p><p>Groomed, 24 h</p><p>9.4</p><p>km</p>
<p>Last groomed</p><p>December 18</p><h2>Zone by zone</h2>
${zone("Brandywine Bowl", 7, "10.70", "6 of 7 open", [row("BB1 Main", "6.13", "Open", "Today", "Dec 18, 9:48 p.m."), row("BB2 Big Rock", "0.78", "Open", "Today", "Dec 18, 7:21 p.m."),
  row("BB3 Upper Meadows", "0.61", "Open", "36 weeks ago", "Apr 4, 6:33 p.m."), row("BB4 Skiers Drop Off", "0.62", "Open", "36 weeks ago", "Apr 4, 6:25 p.m."),
  row("BB7 Race Track", "0.82", "Closed", "Not groomed this season"), row("BB8 Lookout", "0.58", "Open", "43 weeks ago", "Feb 19, 9:41 p.m."), row("BB9 Ridge Line", "1.16", "Open", "43 weeks ago", "Feb 19, 9:34 p.m.")])}
${zone("Chocolate Bowl", 4, "8.92", "0 of 4 open", ["CB1 Main", "CB2 Rescue Cache", "CB3 CB Entrance", "CB4 Chocolate Bowl"].map((n) => row(n, "1.00", "Closed", "Not groomed this season")))}
${zone("Base", 1, "4.32", "all open", [row("4 Corners Main", "4.32", "Open", "6 days ago", "Dec 12, 2:04 p.m.")])}
${zone("Metal Dome", 1, "2.50", "all open", [row("MD1 Main", "2.50", "Open", "Today", "Dec 18, 9:13 p.m.")])}
${zone("Test Empty", 1, "1.00", "none open", [row("TE1 Main", "1.00", "Closed", "Not groomed this season")])}
</body></html>`;

const bad = [];
const r = zonesReport(page);
const zs = (r && r.z.zones) || [];
const names = zs.map((z) => z.n).join(", ");
if (zs.length !== 5) bad.push(`expected 5 zones (Brandywine Bowl, Chocolate Bowl, Base, Metal Dome, Test Empty), read ${zs.length}: ${names}`);
const by = Object.fromEntries(zs.map((z) => [z.n, z]));
if (by.Base && (by.Base.open !== 1 || by.Base.total !== 1)) bad.push(`Base: "all open" should be 1 of 1, read ${by.Base.open} of ${by.Base.total}`);
if (by["Test Empty"] && (by["Test Empty"].open !== 0 || by["Test Empty"].total !== 1)) bad.push(`"none open" should be 0 of 1`);
const trails = zs.flatMap((z) => z.trails);
const t = (n) => trails.find((x) => x.n === n) || {};
if (t("BB1 Main").last !== "Dec 18, 9:48 p.m.") bad.push(`BB1 Main's last grooming should be the club's time "Dec 18, 9:48 p.m.", read "${t("BB1 Main").last}"`);
if (t("BB3 Upper Meadows").ago !== "36 weeks ago") bad.push(`BB3 Upper Meadows should keep "36 weeks ago" with its time, read "${t("BB3 Upper Meadows").ago}"`);
if (t("BB7 Race Track").last !== "Not groomed this season") bad.push(`BB7 Race Track should say "Not groomed this season", read "${t("BB7 Race Track").last}"`);
if (t("MD1 Main").st !== "Open" || t("MD1 Main").km !== 2.5) bad.push(`MD1 Main should be Open, 2.5 km`);
if (trails.length !== 14) bad.push(`expected 14 trails, read ${trails.length}`);

// Every "groom" on a hand-kept route names a trail the club lists (same match as winter.js trailLead: whole name or code).
const clubs = JSON.parse(readFileSync(new URL("../data/snowmobile-clubs.json", import.meta.url), "utf8")).clubs.map((c) => c.id);
let n = 0;
for (const f of readdirSync(new URL("../data/ski-hand/", import.meta.url)).filter((x) => x.endsWith(".json"))) {
  const d = JSON.parse(readFileSync(new URL(`../data/ski-hand/${f}`, import.meta.url), "utf8"));
  for (const x of d.routes || []) {
    if (!x.groom) continue;
    n++;
    if (!clubs.includes(x.groom.club)) bad.push(`${f} ${x.id}: groom.club "${x.groom.club}" isn't in data/snowmobile-clubs.json`);
    if (x.groom.club !== "pmsc") continue;
    for (const k of x.groom.trails || []) if (!trails.some((y) => y.n === k || y.n.split(" ")[0] === k)) bad.push(`${f} ${x.id}: "${k}" isn't a trail on the club's page`);
  }
}
if (!n) bad.push("no hand-kept route has a groom field (data/ski-hand/): the club trails' cards would show no trail status");

if (bad.length) { console.error("Club grooming page reading:\n  " + bad.join("\n  ")); process.exit(1); }
console.log(`Club grooming page reading: ${zs.length} zones, ${trails.length} trails, club times kept; ${n} club trail lines name a trail the club lists.`);
