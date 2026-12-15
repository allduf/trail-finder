// Crevasse reports (scripts/crevasse-reports.mjs, alex 2026-12-15): which trip report sentences count as reporting a
// crevasse. Real sentences from Avalanche Canada's riders' reports, 2025-26. A sentence that says there were none
// ("no visible sags") must never become a crevasse pin (that would read as an all-clear), and a snow bridge over a creek,
// a slot canyon or a sagging cornice is not a glacier's crevasse.
// Run: node scripts/crevasse-reports-test.mjs (phone-test.yml).
import { mentionsCrevasse, crevasseQuote, windowStart, mcrFeatures } from "./crevasse-reports.mjs";
const yes = [
  "Slots still open, check your bridges!",   // Calpow(der), 2025-10-30, north of Mount Cayley: the one alex's spot needed
  "Crevasses well bridged and easy to avoid seracs skiing up to Balfour High Col.",
  "Several sags in the glacier higher up and the bergschrund partially filled but easy to get around.",
  "Also worth mentioning there were only a couple open crevasses around Rhondda and didn't come across any hidden crevasses.",
  "80cm of snow on the glacier is just enough to totally hide crevasses with week bridges.",
  "Our main concerns were early-season hazards, newly covered glacier crevasses, and steeper, unsupported alpine terrain.",
];
const no = [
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
];
const bad = [];
for (const s of yes) if (!mentionsCrevasse(s)) bad.push(`not counted: "${s}"`);
for (const s of no) if (mentionsCrevasse(s)) bad.push(`counted but shouldn't be: "${s}"`);
const q = crevasseQuote(["Great day.\\nSlots still open, check your bridges!", "Swiss glacier is basically planar with no sags."]);
if (q !== "Slots still open, check your bridges!") bad.push(`quote: "${q}"`);
if (windowStart(new Date("2026-12-15T00:00:00Z")) !== "2025-10-01" || windowStart(new Date("2027-03-01T00:00:00Z")) !== "2025-10-01" || windowStart(new Date("2027-10-02T00:00:00Z")) !== "2026-10-01") bad.push("the window doesn't start on October 1 of last season");
const page = `"lat":50.3,"lon":-116.6,"feature_id":"6170","popup":${JSON.stringify('<h2><a href="/reports/test-a">Test A </a></h2><div class="submitted--author">A Guide</div><p class="submitted--date">\n Nov 19, 2026 </p>')}`;
const f = mcrFeatures(page)[0];
if (!f || f.path !== "/reports/test-a" || f.title !== "Test A" || f.date !== "2026-11-19" || JSON.stringify(f).includes("Guide")) bad.push(`ACMG map page read as ${JSON.stringify(f)}`);
if (bad.length) { console.error("Crevasse reports:\n  " + bad.join("\n  ")); process.exit(1); }
console.log(`Crevasse reports: ${yes.length + no.length} sentences read as expected, the window and the ACMG map page too.`);
