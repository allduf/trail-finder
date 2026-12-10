// Manitoba season dates per GHA (Hunting review upgrade, alex 2026-12-06: "Manitoba seasons with dates").
// Manitoba's open GHA Hunting Season Table (geoportal, read by hunting-canada.mjs) names the licence types and seasons
// per species but gives no big game dates. The dates are only in the Manitoba Hunting Guide PDF, in tables laid out
// across columns, so the big game rows are typed in from this year's guide (as New Brunswick and Nova Scotia are),
// for Manitoba residents. Game birds, wolf and coyote dates come from the GHA table's own text.
// Each hand row: [species, season, detail, dates, GHAs]. Dates in the app's format ("Sept 21 - Oct 18, Nov 9 - Nov 29";
// a range can run over New Year). Check every row against the new guide each spring (licence year starts April 1).
export const MB_GUIDE = { year: "2026-27", src: "Manitoba Hunting Guide 2026", url: "https://www.gov.mb.ca/nrnd/fish-wildlife/pubs/fish_wildlife/huntingguide.pdf" };

const L = (s) => s.split(/,\s*/);
// The last day of February in the licence year this build runs in (April 1 to March 31; the GHA table is read monthly):
// Feb 29 in a leap year, so a "last day of February" season doesn't read as closed on Feb 29, 2028 (Fable Hunting bug
// hunt C2, 2026-12-10).
const NOW = new Date(), END_Y = NOW.getUTCFullYear() + (NOW.getUTCMonth() >= 3 ? 1 : 0);
export const FEB_END = END_Y % 4 === 0 && (END_Y % 100 !== 0 || END_Y % 400 === 0) ? "Feb 29" : "Feb 28";
// White-tailed deer zones (General deer, pages 28-29).
// GHA 21A: Hecla Island is closed to deer and bear hunting (notes, pages 28 and 45).
const WT_A = L("5, 6, 6A, 7, 8, 10, 11, 15, 15A"), WT_A2 = L("17, 17B"), WT_B = L("12, 13, 14, 14A, 17A, 18, 19A, 20, 21, 21A, 25");
const WT_CDE = L("16, 23, 34, 35, 13A, 18A, 18B, 18C, 19, 19B, 23A, 22, 24, 25A, 25B, 27, 28, 29, 29A, 30, 31, 31A, 32, 34C, 35A");
const WT_X = L("26, 36");
// Mule deer (page 27).
const MD_1 = L("5, 6, 6A, 11"), MD_2 = L("12, 13, 18"), MD_3 = L("13A, 18A, 18B, 18C, 22, 23, 23A, 27, 28, 29, 29A, 30, 31, 31A, 32, 35, 35A");
// Black bear hunting zones (map, page 45).
const BEAR_A = L("1, 2, 2A, 3, 3A, 7A, 9, 9A, 17, 17B");
const BEAR_B = L("4, 5, 6, 6A, 7, 8, 10, 11, 12, 13A, 14, 14A, 15, 15A, 16, 17A, 18A, 18B, 18C, 19, 19A, 19B, 20, 21, 21A, 26");
const BEAR_C = L("22, 23, 23A, 24, 25, 25A, 25B, 30, 34, 34C, 35, 35A, 36");
const TURKEY = L("22, 23, 24, 25B, 27, 28, 29, 29A, 30, 31, 31A, 32, 33, 34, 34A, 34B, 34C, 35, 35A, 36");

export const MB_ROWS = [
  ["White-tailed deer", "Archery", "", "Aug 31 - Sept 20, Oct 12 - Nov 8", [...WT_A, ...WT_A2]],
  ["White-tailed deer", "Youth muzzleloader", "Manitoba resident youth", "Oct 12 - Nov 8", [...WT_A, ...WT_A2, ...WT_B, ...WT_CDE]],
  ["White-tailed deer", "Muzzleloader", "", "Oct 19 - Nov 8", [...WT_A, ...WT_A2]],
  // The Sept 21 - Oct 18 part is only for hunters who also hold a draw moose licence for the area: its own row, so the
  // Nov part reads as a general season, not "(draw)" (Fable Hunting bug hunt A3 + C4, 2026-12-10).
  ["White-tailed deer", "General (rifle)", "only with a draw moose licence for the area", "Sept 21 - Oct 18", WT_A],
  ["White-tailed deer", "General (rifle)", "", "Nov 9 - Nov 29", WT_A],
  ["White-tailed deer", "General (rifle)", "", "Sept 21 - Oct 18, Nov 9 - Nov 29", WT_A2],
  ["White-tailed deer", "Archery", "", "Aug 31 - Sept 20, Oct 12 - Nov 8", WT_B],
  ["White-tailed deer", "Muzzleloader", "", "Oct 19 - Nov 8", WT_B],
  ["White-tailed deer", "General (rifle)", "", "Nov 9 - Nov 29", WT_B],
  ["White-tailed deer", "Archery", "", "Aug 31 - Nov 8", WT_CDE],
  ["White-tailed deer", "Muzzleloader", "", "Oct 19 - Nov 8", WT_CDE],
  ["White-tailed deer", "General (rifle)", "", "Nov 9 - Nov 29", WT_CDE],
  ["White-tailed deer", "Archery", "the Whiteshell Game Bird Refuge is closed", "Aug 31 - Nov 8", WT_X],
  ["White-tailed deer", "Youth muzzleloader", "Manitoba resident youth", "Sept 24 - Nov 8", WT_X],
  ["White-tailed deer", "Muzzleloader", "", "Oct 1 - Nov 8", WT_X],
  ["White-tailed deer", "General (rifle)", "", "Nov 9 - Dec 13", WT_X],
  ["White-tailed deer", "Archery", "", "Aug 31 - Dec 20", ["33"]],
  ["White-tailed deer", "Shotgun and muzzleloader", "Manitoba residents, written landowner permission", "Sept 21 - Oct 4, Nov 30 - Dec 20", ["33"]],
  ["White-tailed deer", "Archery", "only the part in the RM of Macdonald, Manitoba residents", "Aug 31 - Dec 20", ["38"]],
  ["White-tailed deer", "Shotgun and muzzleloader", "only the part in the RM of Macdonald, Manitoba residents, written landowner permission", "Sept 21 - Oct 4, Nov 30 - Dec 20", ["38"]],
  ["White-tailed deer", "Archery", "", "Aug 31 - Nov 29", ["34A", "34B"]],
  ["Mule deer", "Archery", "", "Aug 31 - Sept 20, Oct 12 - Nov 8", [...MD_1, ...MD_2]],
  ["Mule deer", "Muzzleloader", "", "Oct 19 - Nov 8", [...MD_1, ...MD_2, ...MD_3]],
  ["Mule deer", "All equipment", "only with a draw moose licence for the area", "Sept 21 - Oct 18", MD_1],
  ["Mule deer", "All equipment", "", "Nov 9 - Jan 31", MD_1],
  ["Mule deer", "All equipment", "", "Nov 9 - Jan 31", [...MD_2, ...MD_3]],
  ["Mule deer", "Archery", "", "Aug 31 - Nov 8", MD_3],
  ["Mule deer", "Archery", "", "Aug 31 - Nov 29", ["33"]],
  ["Mule deer", "Shotgun and muzzleloader", "", "Sept 21 - Oct 4, Nov 30 - Jan 31", ["33"]],
  ["Moose", "General (rifle)", "one bull, Manitoba residents", "Aug 31 - Dec 20", L("1, 2, 3, 3A")],
  ["Moose", "General (rifle)", "one bull, Manitoba residents", "Sept 21 - Oct 18, Nov 30 - Dec 13", L("17, 17B")],
  ["Moose", "General (rifle)", "one bull, Manitoba residents", "Sept 21 - Oct 18, Nov 30 - Dec 20", ["9"]],
  ["Moose", "Archery", "one bull, Manitoba residents", "Aug 31 - Sept 20", L("2A, 4, 6A, 7, 9, 9A, 11")],
  ["Moose", "Licence by draw", "General (rifle), one bull", "Sept 21 - Oct 18, Nov 30 - Dec 13", L("2A, 4, 7, 7A, 9A, 10, 11, 15, 15A, 17A")],
  ["Moose", "Licence by draw", "General (rifle), one bull", "Sept 21 - Oct 18", L("5, 6, 6A, 8, 20")],
  ["Moose", "Licence by draw", "General (rifle), one bull", "Nov 30 - Dec 6", L("27, 28, 31A")],
  ["Moose", "Licence by draw", "Archery, one bull", "Sept 21 - Oct 18", L("27, 28, 31A")],
  ["Elk", "Licence by draw", "General (rifle), one bull in the fall, one elk in December", "Oct 5 - Oct 18, Dec 14 - Dec 20", L("13, 13A, 14, 18, 18A, 18B, 18C")],
  ["Elk", "Licence by draw", "General (rifle), one elk", "Dec 14 - Dec 20", L("19, 19A, 25A")],
  ["Elk", "Licence by draw", "General (rifle), one bull", "Sept 28 - Oct 18", L("20, 22")],
  ["Elk", "Licence by draw", "General (rifle), one bull in the fall, one elk in December", "Sept 28 - Oct 18, Dec 14 - Dec 20", L("21, 25")],
  ["Elk", "Licence by draw", "General (rifle), one elk or one bull moose", "Nov 30 - Dec 20, Dec 28 - Jan 24", L("23, 23A")],
  ["Elk", "Licence by draw", "General (rifle), one elk", "Sept 28 - Oct 18, Dec 14 - Dec 20", L("28, 31A, 29, 29A")],
  ["Elk", "Licence by draw", "General (rifle), one elk; excludes CFB Shilo", "Sept 28 - Oct 18", ["30"]],
  ["Elk", "Licence by draw", "Archery, one elk", "Aug 31 - Sept 20", L("13, 13A, 14, 18, 18A, 18B, 18C, 19, 19A, 20, 21, 28, 31A, 29, 29A")],
  ["Elk", "Licence by draw", "Archery, one elk", "Aug 31 - Sept 27", L("22, 25, 25A")],
  ["Elk", "Licence by draw", "Archery, one elk; excludes CFB Shilo", "Aug 31 - Sept 27", ["30"]],
  ["Elk", "Licence by draw", "Archery, one elk or one bull moose", "Aug 31 - Nov 8", L("23, 23A")],
  ["Elk", "Licence by draw", "Archery, one elk", "Sept 1 - Sept 15", ["35A"]],
  ["Elk", "Landowner draw", "one antlerless elk, on the licence holder's own land", "Sept 28 - Oct 11, Nov 30 - Dec 13", L("13A, 18A")],
  ["Elk", "Landowner draw", "one antlerless elk, on the licence holder's own land", "Sept 28 - Oct 11, Dec 7 - Dec 13", L("18B, 18C, 19, 19A")],
  ["Elk", "Landowner draw", "one antlerless elk, on the licence holder's own land", "Nov 30 - Dec 13", L("21, 25, 25A, 28, 31A, 29, 29A")],
  ["Elk", "Landowner draw", "one antlerless elk, on the licence holder's own land", "Aug 31 - Sept 6, Nov 30 - Dec 13", ["22"]],
  ["Elk", "Landowner draw", "one elk or one bull moose, on the licence holder's own land", "Aug 31 - Nov 8, Dec 14 - Dec 20, Dec 28 - Jan 3", L("23, 23A")],
  ["Elk", "Landowner draw", "one antlerless elk, on the licence holder's own land; excludes CFB Shilo", "Sept 28 - Oct 25", ["30"]],
  ["Black bear", "Spring and fall", "bear zone A", "Apr 27 - June 30, Aug 15 - Nov 1", BEAR_A],
  ["Black bear", "Spring and fall", "bear zone B", "Apr 27 - June 21, Aug 15 - Nov 1", BEAR_B],
  ["Black bear", "Spring and fall", "bear zone B; fall ends Sept 20 here", "Apr 27 - June 21, Aug 15 - Sept 20", L("13, 18")],
  ["Black bear", "Spring and fall", "bear zone C", "Apr 27 - June 14, Aug 15 - Nov 1", BEAR_C],
  ["Black bear", "Archery only", "bear zone C; GHA 34A: Manitoba residents only", "Apr 27 - June 14, Aug 15 - Nov 1", L("34A, 34B")],
  ["Moose", "Licence by draw", "an elk draw licence: one elk or one bull moose, archery Aug 31 - Nov 8", "Aug 31 - Nov 8, Nov 30 - Dec 20, Dec 28 - Jan 24", L("23, 23A")],
  ["Caribou", "Fall", "one male, Manitoba residents; the licence is for the fall or the winter season", "Aug 31 - Oct 31", ["1"]],
  ["Caribou", "Winter", "one male, Manitoba residents; the licence is for the fall or the winter season", `Nov 1 - ${FEB_END}`, ["1"]],
  ["Caribou", "", "one male, Manitoba residents", "Nov 23 - Jan 31", ["2"]],
  ["Caribou", "", "one male, Manitoba residents; Kaskatamagan WMA closed Aug 31 - Sept 30", "Aug 31 - Jan 31", ["3"]],
  ["Wild turkey", "Youth spring", "Manitoba resident youth, one bearded turkey", "Apr 11 - May 17", TURKEY],
  ["Wild turkey", "Spring", "one bearded turkey", "Apr 18 - May 17", TURKEY],
  ["Wild turkey", "Fall", "one turkey", "Sept 15 - Oct 15", TURKEY],
];
// Wolf and coyote (page 50): every GHA with a season table, two wolves in the Duck Mountains and GHA 26; no coyote in 38.
const wolfCoyote = (id) => [
  ["Gray wolf", "", `${["18", "18A", "18B", "18C", "26"].includes(id) ? "two wolves" : "one wolf"}`, "Aug 31 - Mar 31", 0],
  ...(id === "38" ? [] : [["Coyote", "", "one coyote, Manitoba residents", `Aug 31 - ${FEB_END}`, 0]]),
];

const MON = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?\\s*\\d{1,2}|Last day (?:in|of) February";
const DAY = (t) => String(t).replace(/Last day (?:in|of) February/i, FEB_END).replace(/\b(Jan|Feb|Mar|Apr|Aug|Oct|Nov|Dec)\.?\s*(\d)/g, "$1 $2")
  .replace(/\bSep(?:t)?\.?\s*(\d)/g, "Sept $1").replace(/\bJun(?:e)?\.?\s*(\d)/g, "June $1").replace(/\bJul(?:y)?\.?\s*(\d)/g, "July $1");
// "Ducks - Sep. 1 - Nov. 30 - Bag Limit = 8 daily/24 possession", "White Geese (...) - Mar. 15 - May 31, Sep. 1 - Nov. 30 - ...",
// "Grouse and Gray (Hungarian) Partridge - Sep. 8 - Jan. 1" (residents' lines only: Non-Canadian Resident lines are skipped).
const BIRD = new RegExp(`^(.+?) - ((?:${MON}) - (?:${MON})(?:, (?:${MON}) - (?:${MON}))*)\\**(?: - Bag Limit(?: =)? ?(.*))?$`);
export function mbBirdRows(text) {
  const out = [];
  let skip = false, part = "";
  for (const raw of String(text).split("\n")) {
    const line = raw.trim();
    const z = line.match(/^Portion in Game Bird Hunting Zone (\d+)\s*:?$/i);
    if (z) { part = `In game bird zone ${z[1]}`; skip = false; continue; }
    if (/^Non-Canadian Resident\s*:?$/i.test(line)) { skip = true; continue; }
    if (/^Resident/i.test(line)) skip = false;
    const m = !skip && line.match(BIRD);
    if (m) out.push([m[1].replace(/\s+/g, " "), part, m[3] ? m[3].replace(/\//g, ", ").trim() : "", DAY(m[2]).replace(/\s*-\s*/g, " - "), 0]);
  }
  return out;
}
// One GHA's dated rows. table: the GHA Hunting Season Table's rows for it ([species, text]); a hand row shows only
// where the table names that species, so a species Manitoba closed in a GHA never gets dates there.
export function mbDated(id, table) {
  const has = new Set((table || []).map((r) => r[0]));
  const sp = (s) => (s === "Gray wolf" || s === "Coyote" ? "Gray wolf and coyote" : s);
  // Notes for one GHA: Hecla Island (21A) closed to deer and bear; in 13 and 18 deer bowhunters also need an elk archery
  // tag until Sept 20 (notes, pages 27, 28 and 45).
  // GHA 14's elk exclude the Swan-Pelican Provincial Forest (archery: only west of it and south of Dawson Bay); moose
  // hunting is closed in parts of GHA 9A and 10 (pages 36, 41 and 43).
  const note = (r) => [r[2], id === "21A" && /deer|bear/i.test(r[0]) ? "Hecla Island closed" : "",
    (id === "13" || id === "18") && /deer/i.test(r[0]) && r[1] === "Archery" ? "an elk archery tag is also needed until Sept 20" : "",
    id === "14" && r[0] === "Elk" ? (/Archery/.test(r[2]) ? "only west of the Swan-Pelican Provincial Forest and south of Dawson Bay" : "not in the Swan-Pelican Provincial Forest") : "",
    (id === "9A" || id === "10") && r[0] === "Moose" ? "closed in parts of this GHA" : ""].filter(Boolean).join("; ");
  const rows = MB_ROWS.filter((r) => r[4].includes(id) && has.has(sp(r[0]))).map((r) => [r[0], r[1], note(r), r[3], 0]);
  if (has.has("Gray wolf and coyote")) rows.push(...wolfCoyote(id));
  for (const [s, t] of table || []) if (/game bird/i.test(s)) rows.push(...mbBirdRows(t));
  return rows;
}
