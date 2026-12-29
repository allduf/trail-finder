// Crevasse reports (scripts/crevasse-reports.mjs, alex 2026-12-15): which trip report sentences count as reporting a
// crevasse. Real sentences from Avalanche Canada's riders' reports, 2025-26. A sentence that says there were none
// ("no visible sags") must never become a crevasse pin (that would read as an all-clear), and a snow bridge over a creek,
// a slot canyon or a sagging cornice is not a glacier's crevasse.
// Run: node scripts/crevasse-reports-test.mjs (phone-test.yml).
import { readFileSync } from "node:fs";
import { mentionsCrevasse, crevasseQuote, windowStart, mcrFeatures, dedupe } from "./crevasse-reports.mjs";
const yes = [
  "Slots still open, check your bridges!",   // Calpow(der), 2025-10-30, north of Mount Cayley: the one alex's spot needed
  "Also worth mentioning there were only a couple open crevasses around Rhondda and didn't come across any hidden crevasses.",
  "80cm of snow on the glacier is just enough to totally hide crevasses with week bridges.",
  "Our main concerns were early-season hazards, newly covered glacier crevasses, and steeper, unsupported alpine terrain.",
  // A "none" about something else leaves the crevasse band reported (2026-12-16 hunt review).
  "No sags yet, but the upper crevasse band is wide open and impassable.",
  "Did not see any slots lower down; fell to the waist in the crevasse band at 2600 m.",
];
const no = [
  // Reassurance read as an all-clear on the map (Skiing bug hunt 2026-12-17, N7: live pins quoted these).
  "However, it is generally easy to avoid these crevasses.",
  "Snow bridges everywhere we needed them, didn't need to take the skis off.",
  "Crevasses well bridged and easy to avoid on the way up.",
  "The snow bridge over the schrund is now bomber.",
  "Easy travel and easy to stay away from any sagging snow bridges.",
  "There are good snow bridges, but lots of alders to contend with.",
  "Several sags in the glacier higher up and the bergschrund partially filled but easy to get around.",   // was counted until N7: its reassuring half reads as an all-clear
  "Crevasses well bridged and easy to avoid seracs skiing up to Balfour High Col.",   // was counted until N7: its reassuring half reads as an all-clear
  "Swiss glacier is basically planar with no sags.",
  "Travel on the Swiss glacier was simple with no visible crevasses or bergschrund.",
  "We were probing over 3m in most locations and did not note any extensive sags or open crevasses along the way aside from obvious ones.",
  "Excellent coverage - no sags observed.",
  "Took the upper road out and decent snow bridges over creeks to ski out.",
  "Weak snowbridge on cornice root",
  "Crevasse like splitting on all aspects from an over saturated snowpack.",
  "We pulled out the ropes today and practiced crevasse rescue skills.",
  "Cornices along the ridge by Trorey were very large and sagging.",
  "Exited through the slot canyon couloir feature.",
  "The road past the bridge is passable, though it definitely has the potential to eat your car.",
  "Il y a de petits ponts de neige qui permettent le retour vers le chemin des mines.",
  // 2026-12-16 hunt H3: shown as crevasse reports on the map, though they say there were none.
  "Didn’t find any crevasses as we wandered around a bit in the lower crevasse band.",
  "Hector today, no signs of instability that we noted and good coverage with minimal sags on the glacier.",
];
const bad = [];
// A "none" in one sentence of a kept quote never takes out the crevasse band reported in the other (re-checked by sentence).
if (!"No sags on the lower glacier. Open holes in the upper crevasse band.".split(/(?<=[.!?])\s+/).some(mentionsCrevasse)) bad.push("a quote's second sentence lost its crevasse band");
// 2026-12-16 hunt M1: the same report on October 12 and 13 at one spot made two pins: kept once, the newest.
{
  const r = (id, date, quote) => ({ id, src: "min", lat: 50.6232, lon: -116.07071, date, quote });
  const d = dedupe([r("a", "2026-10-12", "Snow bridges from last season."), r("b", "2026-10-13", "Snow bridges from last season."), r("c", "2026-10-13", "Other words.")]);
  if (d.length !== 2 || d.find((x) => x.quote === "Snow bridges from last season.").id !== "b") bad.push(`twins: ${JSON.stringify(d.map((x) => x.id))}`);
}
for (const s of yes) if (!mentionsCrevasse(s)) bad.push(`not counted: "${s}"`);
for (const s of no) if (mentionsCrevasse(s)) bad.push(`counted but shouldn't be: "${s}"`);
const q = crevasseQuote(["Great day.\\nSlots still open, check your bridges!", "Swiss glacier is basically planar with no sags."]);
if (q !== "Slots still open, check your bridges!") bad.push(`quote: "${q}"`);
// A two-sentence quote with a reassuring half keeps only the crevasse half (N7, 2026-12-17).
const q2 = crevasseQuote(["Several open crevasses on the upper glacier. However, it is generally easy to avoid these crevasses."]);
if (q2 !== "Several open crevasses on the upper glacier.") bad.push(`reassuring half kept: "${q2}"`);
if (windowStart(new Date("2026-12-15T00:00:00Z")) !== "2025-10-01" || windowStart(new Date("2027-03-01T00:00:00Z")) !== "2025-10-01" || windowStart(new Date("2027-10-02T00:00:00Z")) !== "2026-10-01") bad.push("the window doesn't start on October 1 of last season");
const page = `"lat":50.3,"lon":-116.6,"feature_id":"6170","popup":${JSON.stringify('<h2><a href="/reports/test-a">Test A </a></h2><div class="submitted--author">A Guide</div><p class="submitted--date">\n Nov 19, 2026 </p>')}`;
const f = mcrFeatures(page)[0];
if (!f || f.path !== "/reports/test-a" || f.title !== "Test A" || f.date !== "2026-11-19" || JSON.stringify(f).includes("Guide")) bad.push(`ACMG map page read as ${JSON.stringify(f)}`);
// The Powder Mountain Snowmobile Club's routes to the Sea of White are mapped as ungroomed "nordic" pistes with
// snowmobile=designated: they were "Nordic trail", with no glacier line on their cards (2026-12-15). build-winter.mjs
// skiType, read from the script (it runs the whole build when imported).
const src = readFileSync(new URL("./build-winter.mjs", import.meta.url), "utf8");
const fn = /^function skiType\(t\) \{[\s\S]*?^\}$/m.exec(src), ok = /^const SNOWMOBILE_OK = .*$/m.exec(src);
const skiType = fn && ok ? new Function(`${ok[0]}\n${fn[0]}\nreturn skiType;`)() : null;
if (!skiType) bad.push("skiType not found in build-winter.mjs");
else {
  if (skiType({ "piste:type": "nordic", "piste:grooming": "backcountry", snowmobile: "designated" }) !== "snowmobile") bad.push("a backcountry sled route mapped as nordic + snowmobile=designated isn't a snowmobile route");
  if (skiType({ "piste:type": "nordic", "piste:grooming": "classic", snowmobile: "designated" }) !== "nordic") bad.push("a groomed nordic trail became a snowmobile route");
  if (skiType({ "piste:type": "nordic" }) !== "nordic") bad.push("a nordic trail isn't nordic");
}
if (bad.length) { console.error("Crevasse reports:\n  " + bad.join("\n  ")); process.exit(1); }
console.log(`Crevasse reports: ${yes.length + no.length} sentences read as expected, the window, the ACMG map page and sled routes mapped as nordic too.`);
