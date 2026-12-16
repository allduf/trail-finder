// Saskatchewan season dates per wildlife management zone (alex 2026-12-15: "add it", the one province Hunting had no
// seasons for). Saskatchewan publishes its seasons only in the Hunters' Guide PDF, in tables laid out across columns,
// so the rows are typed in from this year's guide (as Manitoba, New Brunswick and Nova Scotia are): the Saskatchewan
// residents' regular seasons (pages 18-20), their draw seasons (pages 14-16), black bear and wolf, and game birds
// (pages 21-23). Not listed: the seasons for Canadian residents and non-residents, the guided (outfitter) seasons, and
// the draws for one park or one wildlife management unit inside a zone (Greenwater Lake, Fort à la Corne), and which
// zones are drawn together (the zone lists are each zone's own).
// Each hand row: [species, season, detail, dates, zones]. Dates in the app's format ("Oct 1 - Oct 14, Nov 1 - Nov 14";
// a range can run over New Year). Check every row against the new guide each spring (licence year starts April 1).
export const SK_GUIDE = { year: "2026-27", src: "Saskatchewan Hunters' Guide 2026-27", url: "https://publications.saskatchewan.ca/api/v1/products/121483/formats/140653/download" };

// Every zone on Saskatchewan's zone map (ZONE_NUM, hunting-canada.mjs): no 20 or 51; SWMZ, RWMZ and PWMZ are the
// Saskatoon, Regina/Moose Jaw and Prince Albert zones.
export const SK_ZONES = ("1, 2E, 2W, 3, 4, 5, 6, 7E, 7W, 8, 9, 10, 11, 12, 13, 14E, 14W, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, " +
  "36, 37, 38, 39, 40, 41, 42E, 42W, 43, 44, 45E, 45W, 46, 47, 48, 49, 50, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68N, 68S, 69, 70, 71, 72, 73, 74, 75, " +
  "76, SWMZ, RWMZ, PWMZ").split(", ");
const num = (id) => parseInt(id, 10);
// "1-16, 18-29, 42E, SWMZ": the guide's own way of listing zones. "When a series of WMZs is listed, it includes all zones
// within the series (e.g. WMZ 1-10 includes zones 1, 2E, 2W, 3, 4, 5, 6, 7E, 7W, 8, 9 and 10)". A plain number names
// every zone with that number (14 = 14E and 14W); a zone that isn't on the map is a typing mistake and stops the build.
export function Z(list) {
  const out = [];
  for (const t of list.split(/,\s*/)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(t);
    const hit = m ? SK_ZONES.filter((id) => num(id) >= +m[1] && num(id) <= +(m[2] || m[1])) : SK_ZONES.filter((id) => id === t);
    if (!hit.length) throw new Error(`Saskatchewan seasons: no zone "${t}"`);
    for (const id of hit) if (!out.includes(id)) out.push(id);
  }
  return out;
}
const CITY = ["SWMZ", "RWMZ"], PA = ["PWMZ"];
const ALL_W = "archery, muzzleloader, crossbow, shotgun and rifle";

// White-tailed deer (page 18).
const WT_SOUTH = Z("1-16, 18-29"), WT_PARK = Z("17, 30-47, 52, 54"), WT_FRINGE = Z("48-50, 53, 55"), WT_FOREST = Z("56-69"), WT_NORTH = Z("70-73");
// Draw moose (page 14): either-sex in the south (not zones 3 and 7W), bull only in the forest.
const MOOSE_ES = Z("1, 2E, 2W, 4, 5, 6, 7E, 8-19, 21-50, 52-54"), MOOSE_BULL = Z("55-69");
// Draw elk (page 15).
const ELK_ES = Z("1, 2E, 2W, 6, 7E, 8-11, 13, 14E, 19, 21, 22, 24, 28-30, 34, 35, 37, 39-44, 45E, 45W, 46, 47, 52, 54");
const ELK_AL = Z("1, 2E, 2W, 9, 10, 13, 14E, 19, 21, 22, 24, 28-30, 34, 35, 38, 40, 44, 45E, 45W, 52");
const ELK_AL_FOREST = Z("47-50, 53, 55-59, 67, 68N, 68S");
// Mule deer (pages 16 and 19): no mule deer seasons in zones 8-13, 14E and 14W.
const MD_BOW = Z("1-7, 15-19, 21-50, 52-55"), MD_DRAW = Z("1-7, 15-19, 21-50, 52-55");
// Black bear (page 19) and game bird management units (page 21). The Prince Albert zone has no game bird seasons.
const BEAR = Z("17, 30, 32-50, 52-76");
const BIRD_SOUTH = Z("1-19, 21-42, 44, 45E, 45W, 46, SWMZ, RWMZ"), BIRD_NORTH = Z("43, 47-50, 52-76"), BIRD_ALL = [...BIRD_SOUTH, ...BIRD_NORTH];
const PRONGHORN = Z("1-13, 14W, 15, 18, 19, 23, 25-27");
const DRAW = "Licence by draw", PERMIT = "a federal Migratory Game Bird Permit is also needed";

export const SK_ROWS = [
  ["White-tailed deer", "Archery", "one buck", "Sept 15 - Oct 14", WT_SOUTH],
  ["White-tailed deer", "Muzzleloader and crossbow", "one buck", "Oct 1 - Oct 14", WT_SOUTH],
  ["White-tailed deer", "Rifle", "one buck", "Nov 20 - Nov 30", WT_SOUTH],
  ["White-tailed deer", "Archery", "either-sex", "Sept 1 - Oct 31", WT_PARK],
  ["White-tailed deer", "Muzzleloader and crossbow", "either-sex", "Oct 1 - Oct 31", WT_PARK],
  ["White-tailed deer", "Rifle", "either-sex", "Nov 15 - Dec 2", WT_PARK],
  ["White-tailed deer", "Archery and crossbow", "either-sex; an antlerless licence has the same dates; no rifles in this zone", "Sept 1 - Dec 2", CITY],
  ["White-tailed deer", "Muzzleloader", "either-sex; an antlerless licence has the same dates", "Oct 1 - Dec 2", CITY],
  ["White-tailed deer", "Shotgun", "either-sex; an antlerless licence has the same dates", "Nov 1 - Dec 2", CITY],
  ["White-tailed deer", "Archery and crossbow", "either-sex; an antlerless licence has the same dates; archery and crossbow only in this zone", "Sept 1 - Dec 2", PA],
  ["White-tailed deer", "Archery", "either-sex", "Sept 1 - Oct 31", WT_FRINGE],
  ["White-tailed deer", "Muzzleloader and crossbow", "either-sex", "Oct 1 - Oct 31", WT_FRINGE],
  ["White-tailed deer", "Rifle", "either-sex", "Nov 1 - Dec 7", WT_FRINGE],
  ["White-tailed deer", "Archery, muzzleloader and crossbow", "either-sex", "Sept 1 - Oct 31", WT_FOREST],
  ["White-tailed deer", "Rifle", "either-sex", "Oct 1 - Dec 7", WT_FOREST],
  ["White-tailed deer", "Archery, muzzleloader, crossbow and rifle", "either-sex", "Sept 1 - Dec 7", WT_NORTH],
  ["Mule deer", "Archery", "one buck", "Sept 1 - Oct 31", MD_BOW],
  ["Mule deer", "Archery and crossbow", "either-sex", "Sept 1 - Dec 2", CITY],
  ["Mule deer", DRAW, "one buck; archery", "Sept 1 - Oct 31", MD_DRAW],
  ["Mule deer", DRAW, "one buck; muzzleloader and crossbow", "Oct 1 - Oct 31", MD_DRAW],
  ["Mule deer", DRAW, "one buck; rifle", "Nov 1 - Nov 14", MD_DRAW],
  ["Mule deer", DRAW, "either-sex; archery and crossbow", "Sept 1 - Dec 7", CITY],
  ["Mule deer", DRAW, "either-sex; muzzleloader", "Oct 1 - Dec 7", CITY],
  ["Mule deer", DRAW, "either-sex; shotgun; no rifles in this zone", "Nov 1 - Dec 7", CITY],
  ["Mule deer", DRAW, "either-sex; archery and crossbow only in this zone", "Sept 1 - Dec 7", PA],
  ["Moose", "All weapons", "one bull", "Sept 1 - Nov 30", Z("70-76")],
  ["Moose", DRAW, `one moose, either-sex; ${ALL_W}`, "Oct 1 - Oct 14, Nov 1 - Nov 14", MOOSE_ES],
  ["Moose", DRAW, "one moose, either-sex; archery, muzzleloader, crossbow and shotgun (no rifles in this zone)", "Oct 1 - Oct 14, Nov 1 - Nov 14", CITY],
  ["Moose", DRAW, "one antlerless moose; archery, muzzleloader, crossbow and shotgun (no rifles in this zone)", "Oct 15 - Nov 14", CITY],
  ["Moose", DRAW, "one moose, either-sex; archery and crossbow only in this zone", "Oct 1 - Oct 14, Nov 1 - Nov 14", PA],
  ["Moose", DRAW, "one antlerless moose; archery and crossbow only in this zone", "Oct 15 - Nov 14", PA],
  ["Moose", DRAW, `one bull; ${ALL_W}`, "Oct 1 - Oct 14, Nov 1 - Nov 14", MOOSE_BULL],
  ["Elk", "Archery", "one elk, either-sex", "Aug 25 - Sept 14", Z("48, 56, 57")],
  ["Elk", "All weapons", "one elk, either-sex", "Sept 15 - Sept 30", Z("48, 56, 57")],
  ["Elk", "Archery", "one bull", "Aug 25 - Sept 14", Z("47, 49, 50, 53, 55, 58-69")],
  ["Elk", "All weapons", "one bull", "Sept 15 - Sept 30", Z("47, 49, 50, 53, 55, 58-69")],
  ["Elk", DRAW, `one elk, either-sex; ${ALL_W}`, "Sept 15 - Sept 30, Dec 10 - Dec 19", ELK_ES],
  ["Elk", DRAW, "one elk, either-sex; archery, muzzleloader, crossbow and shotgun (no rifles in this zone)", "Sept 15 - Sept 30, Dec 10 - Dec 19", ["RWMZ"]],
  ["Elk", DRAW, `one elk, either-sex; ${ALL_W}`, "Sept 10 - Sept 30, Dec 10 - Dec 19", ["33"]],
  ["Elk", DRAW, `one elk, either-sex; ${ALL_W}`, "Oct 20 - Oct 31, Dec 10 - Dec 19", ["7W"]],
  ["Elk", DRAW, `one antlerless elk; ${ALL_W}`, "Oct 15 - Nov 19", ELK_AL],
  ["Elk", DRAW, "one antlerless elk; archery, muzzleloader, crossbow and shotgun (no rifles in this zone)", "Oct 15 - Nov 19", ["RWMZ"]],
  ["Elk", DRAW, `one antlerless elk; ${ALL_W}`, "Oct 15 - Oct 31, Nov 10 - Nov 19, Dec 30 - Jan 14", Z("6, 7E")],
  ["Elk", DRAW, `one antlerless elk; ${ALL_W}`, "Nov 10 - Nov 19, Dec 10 - Dec 19, Dec 30 - Jan 14", ["7W"]],
  ["Elk", DRAW, `one antlerless elk; ${ALL_W}`, "Oct 1 - Nov 30, Dec 30 - Jan 14", Z("37, 39")],
  ["Elk", DRAW, `one antlerless elk; ${ALL_W}`, "Oct 15 - Nov 19, Dec 30 - Jan 14", Z("41, 42E, 42W, 43, 46, 54")],
  ["Elk", DRAW, "one antlerless elk; archery", "Aug 25 - Sept 9", ELK_AL_FOREST],
  ["Elk", DRAW, `one antlerless elk; ${ALL_W}`, "Oct 10 - Oct 31, Dec 10 - Dec 19", ELK_AL_FOREST],
  ["Elk", DRAW, `two antlerless elk; ${ALL_W}`, "Oct 10 - Oct 31, Nov 10 - Nov 19, Dec 30 - Jan 14", ["33"]],
  ["Pronghorn", DRAW, "one pronghorn, either-sex; archery", "Sept 1 - Sept 19", PRONGHORN],
  ["Pronghorn", DRAW, "one pronghorn, either-sex; archery, muzzleloader and crossbow", "Oct 1 - Oct 19", PRONGHORN],
  ["Pronghorn", DRAW, `one pronghorn, either-sex; ${ALL_W}`, "Oct 20 - Nov 9", PRONGHORN],
  ["Black bear", "Spring and fall", "one bear, either-sex", "Apr 15 - June 30, Aug 25 - Oct 31", BEAR],
  ["Black bear", "Spring and fall", "one bear, either-sex; archery and crossbow only in this zone", "Apr 15 - May 31, Sept 10 - Oct 31", PA],
  ["Gray wolf", "", "one wolf", "Oct 15 - Mar 15", Z("1-76")],
  ["Ring-necked pheasant", "", "daily limit 3, cocks only", "Oct 1 - Dec 31", BIRD_SOUTH],
  ["Sharp-tailed grouse", "", "daily limit 3", "Sept 15 - Nov 14", BIRD_SOUTH],
  ["Sharp-tailed grouse", "", "daily limit 3", "Sept 15 - Dec 7", BIRD_NORTH],
  ["Gray (Hungarian) partridge", "", "daily limit 8", "Sept 15 - Dec 31", BIRD_ALL],
  ["Ruffed grouse", "", "daily limit 10", "Sept 15 - Dec 31", BIRD_ALL],
  ["Spruce grouse", "", "daily limit 10", "Sept 15 - Dec 31", BIRD_NORTH],
  ["Ptarmigan", "", "daily limit 10", "Nov 1 - Mar 31", BIRD_NORTH],
  ["Ducks", "", `daily limit 8; ${PERMIT}`, "Sept 1 - Dec 16", BIRD_ALL],
  ["Dark geese (Canada, cackling and white-fronted)", "", `daily limit 8; ${PERMIT}`, "Sept 1 - Dec 16", BIRD_ALL],
  ["White geese (snow and Ross's)", "Fall", `daily limit 20; ${PERMIT}`, "Sept 1 - Dec 16", BIRD_ALL],
  ["White geese (snow and Ross's)", "Spring", `daily limit 20; ${PERMIT}`, "Mar 15 - June 15", BIRD_ALL],   // page 23: spring 2027
  ["Sandhill crane", "", `daily limit 5; ${PERMIT}`, "Sept 1 - Dec 16", BIRD_ALL],
  ["Coots and snipes", "", `daily limit 10 of each; ${PERMIT}`, "Sept 1 - Dec 16", BIRD_ALL],
  ["Game birds", "", "no game bird seasons in the Prince Albert zone", "Closed", PA],
];

// Notes for one zone, from the tables' own lines: where a zone's season leaves out, or is only for, a part of it.
const NOTES = [
  [["37"], "Moose", DRAW, "not in Duck Mountain Provincial Park"],
  [["43"], "Moose", DRAW, "not in the Fort à la Corne wildlife management unit, which has its own draw"],
  [["43"], "Elk", DRAW, "not in the Fort à la Corne wildlife management unit"],
  [["50"], "Elk", "", "not in the Fort à la Corne wildlife management unit"],
  [["47"], "Elk", "Archery", "only north of Highway 3"],
  [["47"], "Elk", "All weapons", "only north of Highway 3"],
];
const note = (id, r) => [r[2], ...NOTES.filter(([ids, sp, lic]) => ids.includes(id) && (!sp || sp === r[0]) && (!lic || lic === r[1])).map((n) => n[3])].filter(Boolean).join("; ");

// seasons-sk.json, in the shape of Yukon's file: each row once ([species, season, detail, dates]) and, per zone, the
// numbers of its rows (hunting.js ytRows reads it), so 83 zones sharing the same rows stay a small file.
export function skSeasons(ids = SK_ZONES) {
  const rows = [], at = new Map(), wmu = {};
  for (const id of ids) {
    for (const r of SK_ROWS) {
      if (!r[4].includes(id)) continue;
      const row = [r[0], r[1], note(id, r), r[3]], key = JSON.stringify(row);
      if (!at.has(key)) at.set(key, rows.push(row) - 1);
      (wmu[id] = wmu[id] || []).push(at.get(key));
    }
  }
  return { src: SK_GUIDE.src, url: SK_GUIDE.url, year: SK_GUIDE.year, rows, wmu };
}
