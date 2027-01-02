// French descriptions (alex 2026-12-15, "Yes, translate them all"): every note the app wrote from a club, park or resort
// source has its French in data/fr/<name>.json, which i18n.js (window.tfFrDesc) swaps in on French screens. Kept out of
// i18n-fr.js so they load only in French and only with the data file that needs them (2-second rule).
//
//   node scripts/fr-desc.mjs              check: fails when a description has no French, or a French one's English is gone
//   node scripts/fr-desc.mjs todo [dir]   writes <dir>/<name>.jsonl (default /tmp/fr-desc): {"h","en"} per missing text
//   node scripts/fr-desc.mjs add <file>…  merges {"h" (or "en"), "fr"} lines (JSONL) into data/fr/, drops stale ones
//
// A data file's French is keyed by fh(English) (FNV-1a, the same code as i18n.js), so a changed English text shows as
// missing until its French is written again. Canadian French only (Québec, OQLF), names kept as they are (CLAUDE.md).
// Riders' reports, park notices, OpenStreetMap mappers' notes and quoted rules are not in SOURCES: they stay as written.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
export const fh = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };
// i18n.js swaps only texts over 11 characters with a space in them: shorter ones are names and codes.
const swappable = (s) => typeof s === "string" && s.length > 11 && s.indexOf(" ") > 0;
const all = (...xs) => xs.flat(Infinity).filter(swappable);
const vals = (o) => Object.values(o || {});

// name (i18n.js FR_DESC) -> its data file and the texts in it that get French
export const SOURCES = {
  "trail-info": { file: "data/trail-info.json", texts: (d) => all(d.trails.map((e) => e.text), vals(d.kinds).map(vals), (d.photos || []).map((p) => p.cap)) },
  "trail-info-hikes": { file: "data/trail-info.json", texts: (d) => all(d.hikes.map((e) => e.text)) },
  "slackcountry": { file: "data/slackcountry.json", texts: (d) => all(d.resorts.map((r) => [r.emergency, r.rules || [], (r.gates || []).map((g) => g.note),
    (r.lines || []).map((l) => [l.about, l.access, l.exit, l.clsWhy, l.side, l.hazards || []])])) },
  "ski-areas": { file: "data/ski-areas.json", texts: (d) => all(d.areas.map((a) => [a.about, a.access, a.rules, a.gate, a.closed && a.closed.t])) },
  "helicat": { file: "data/helicat.json", texts: (d) => all(d.ops.map((o) => [o.about, o.access, o.terrain, o.level, o.group, o.base, o.lodge, o.vert, o.season, o.trips || [], o.price && o.price.t])) },
  "moto-routes": { file: "data/moto-routes.json", texts: (d) => all(d.routes.map((r) => [r.desc, r.notes, r.hard, r.permits, r.water, r.ferries || []])) },
  "huts": { file: "data/huts.json", texts: (d) => all([...d.huts, ...d.operators].map((h) => ["description", "charge", "booking:note", "drinking_water:note", "winter:access", "winter:closure", "hut:shut"].map((k) => h.tags && h.tags[k]))) },
  "webcams": { file: "data/webcams.json", texts: (d) => all(d.cams.map((c) => [c.view, c.where, c.season])) },
  // Rogers Pass's rules and lots, and the hand-kept ski routes (last French check 2026-12-28: both were still English).
  "rogers-pass": { file: "data/rogers-pass.json", texts: (d) => all(d.season, d.rules, d.visit, d.links.map((l) => l.label), vals(d.parking).map((x) => [x.needs, x.overnight]), d.huts.map((h) => [h.access, h.note])) },
  "ski-hand": { file: "data/ski-hand/bc.json", texts: (d) => all([...d.routes.map((r) => r.tags), ...vals(d.patch).map((x) => x.tags || x), ...[...d.huts, ...d.starts, ...d.parking].map((x) => x.tags || x)]
    .map((t) => ["hand:about", "hand:climb", "hand:high", "hand:aspect", "hand:start", "hand:safety", "hand:rules", "hand:line", "hand:groomed", "description"].map((k) => t && t[k]))) },
  "access-lifts": { file: "data/access-lifts.json", texts: (d) => all(vals(d.lifts).map((l) => [(l.tickets || []).map((x) => x), (l.links || []).map((x) => x.t), (l.weather || []).map((x) => x.t), (l.hours || []).map((x) => x.t), l.what, l.ticketNote, l.ski, l.road, l.terrain, l.uphill, l.parking, l.emergency])) },
  "fishing-hidden": { file: "data/fishing-hidden.json", texts: (d) => all(d.spots.map((s) => [s.how, s.tip])) },
};
const frFile = (n) => `data/fr/${n}.json`;
const ABOUT = "French (Canadian, Québec) for the descriptions in %s, keyed by fh(English text) (scripts/fr-desc.mjs). i18n.js swaps them in on French screens.";

function state() {
  return Object.entries(SOURCES).map(([name, s]) => {
    const en = [...new Set(s.texts(read(s.file)))];
    const fr = existsSync(new URL(frFile(name), root)) ? read(frFile(name)).t || {} : {};
    const byH = new Map();
    for (const e of en) { const h = fh(e); if (byH.has(h) && byH.get(h) !== e) throw new Error(`${name}: two texts give the code ${h}; reword one slightly`); byH.set(h, e); }
    return { name, s, en, fr, byH };
  });
}
function save(name, file, byH, fr) {
  // In the data file's own order, one per line, so a pull request shows each change on its own line.
  const keys = [...byH.keys()].filter((h) => fr[h]);
  const body = keys.map((h) => `    ${JSON.stringify(h)}: ${JSON.stringify(fr[h])}`).join(",\n");
  mkdirSync(new URL("data/fr/", root), { recursive: true });
  writeFileSync(new URL(frFile(name), root), `{\n  "about": ${JSON.stringify(ABOUT.replace("%s", file))},\n  "t": {\n${body}\n  }\n}\n`);
}

const [cmd = "check", ...args] = process.argv.slice(2);
if (cmd === "todo") {
  const dir = args[0] || "/tmp/fr-desc";
  mkdirSync(dir, { recursive: true });
  for (const { name, en, fr } of state()) {
    const miss = en.filter((e) => !fr[fh(e)]);
    if (miss.length) writeFileSync(`${dir}/${name}.jsonl`, miss.map((e) => JSON.stringify({ h: fh(e), en: e })).join("\n") + "\n");
    console.log(`${name}: ${miss.length} without French`);
  }
} else if (cmd === "add") {
  const lines = args.flatMap((f) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l)));
  for (const { name, s, fr, byH } of state()) {
    let n = 0;
    for (const x of lines) { const h = x.h || fh(x.en); if (byH.has(h) && x.fr && x.fr.trim()) { fr[h] = x.fr.trim(); n++; } }
    save(name, s.file, byH, fr);
    if (n) console.log(`${name}: ${n} added`);
  }
} else {
  const bad = [];
  let n = 0;
  for (const { name, s, en, fr, byH } of state()) {
    const miss = en.filter((e) => !fr[fh(e)]), stale = Object.keys(fr).filter((h) => !byH.has(h));
    n += en.length;
    if (miss.length) bad.push(`${s.file}: ${miss.length} description(s) with no French in ${frFile(name)}, first: "${miss[0].slice(0, 90)}…"`);
    if (stale.length) bad.push(`${frFile(name)}: ${stale.length} French text(s) whose English is gone (${stale.slice(0, 5).join(", ")})`);
    for (const [h, f] of Object.entries(fr)) {
      const e = byH.get(h);
      if (!e) continue;
      // The same as the English is allowed: a webcam spot that is only a name ("Roundhouse Lodge") stays as it is.
      // Every number in the English is in the French (1.5 -> 1,5; 1,200 -> 1 200), so no fact is lost in translation
      // (times of day are left out: "4:30 pm" is « 16 h 30 »).
      const nums = (x) => (x.match(/\d+(?:[.,   ]\d{3}(?!\d))*(?:[.,]\d+)?/g) || []).map((m) => m.replace(/\D/g, "").replace(/^0+(?=\d)/, ""))
        .filter((m) => m !== "0").sort().join(" ");
      if (nums(e) !== nums(f) && !/\d\s?[ap]\.?m\b/i.test(e)) bad.push(`${frFile(name)} ${h}: numbers differ\n    EN ${e}\n    FR ${f}`);
    }
  }
  if (bad.length) {
    console.error(`French descriptions: ${bad.length} problem(s):\n  ${bad.slice(0, 40).join("\n  ")}\n` +
      `Write the French (Canadian French, names kept as they are): node scripts/fr-desc.mjs todo, translate each line, then node scripts/fr-desc.mjs add <file> (add also drops French whose English is gone).`);
    process.exit(1);
  }
  console.log(`French descriptions: all ${n} have French.`);
}
