// French samples check (MTB review 2 F1, 2026-12-10): texts the app builds from numbers and names ("Riding areas nearest
// you, within 40 km.") must come out in French. Each scripts/i18n/samples-*.txt line is "English ||| the French expected";
// this loads the built i18n-fr.js (node scripts/i18n/build.mjs first) and fails when a sample reads differently.
// Run: node scripts/i18n/check.mjs (phone-test.yml runs it after the stamp step).
import { readFileSync, readdirSync } from "node:fs";
const here = new URL("./", import.meta.url), root = new URL("../../", import.meta.url);
const window = { tfLang: {} }, noop = () => {};
const document = { documentElement: {}, head: { appendChild: noop }, createElement: () => ({}), addEventListener: noop, createTreeWalker: () => ({ nextNode: () => null }) };
globalThis.MutationObserver = class { observe() {} };
new Function("window", "document", readFileSync(new URL("i18n-fr.js", root), "utf8"))(window, document);
const bad = [];
let n = 0;
for (const f of readdirSync(here).filter((f) => /^samples-.*\.txt$/.test(f)).sort())
  for (const line of readFileSync(new URL(f, here), "utf8").split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [en, want] = line.split(" ||| ").map((x) => x.trim());
    if (want === undefined) throw new Error(`${f}: no " ||| " in: ${line}`);
    const got = window.tfLang.t(en); n++;
    if (got !== want) bad.push(`${f}: "${en}"\n    gives "${got}"\n    wanted "${want}"`);
  }
// Whole scripts every text of which must read in French (phone test round 4, 2026-12-11: the first welcome's second
// screen, "See what's around you" and each sport's lines, showed in English to French phones). Each quoted sentence or
// text between tags that starts with a capital is looked up; comments are left out.
const WHOLE = ["welcome.js"], SAME = new Set(["Trail Finder", "Normal", "Strava", "OK", "use strict", "Loam", "Danger", "Zones", "DOMContentLoaded",
  // joined with the line after it at run time (the joined text has its French)
  "Checked a few times a day. Notifications can be late or missed, so check the source before you go."]);
for (const f of WHOLE) {
  const src = readFileSync(new URL(f, root), "utf8").replace(/^\s*\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const texts = new Set();
  // Every "..." or `...` string (a page's text pieces sit between its tags and ${...} parts), split the way the page is.
  for (const m of src.matchAll(/"((?:[^"\\\n]|\\.)*)"|`([^`]*)`/g))
    for (const piece of (m[1] ?? m[2]).split(/<[^>]*>|\$\{[^}]*\}/))
      for (const t of [piece.replace(/\s+/g, " ").trim()])
        if ((/^[A-Z(]/.test(t) || /^[a-z]+ [a-z ,.]+$/.test(t) && / /.test(t)) && /[a-z]{2}/.test(t) && !/[{};=]|^[A-Z]\w*\(|\.(js|css|json)\b/.test(t) && !SAME.has(t)) texts.add(t);
  for (const en of texts) { n++; if (window.tfLang.t(en) === en) bad.push(`${f}: "${en}" has no French`); }
}
// Adventure moto's "Send my location" (pre-launch check 2026-12-23: with the app in French the message a contact got,
// and the note shown when it can only be copied, were in English): the message is passed through the translator before
// it is sent, and both forms read in French.
{
  const src = readFileSync(new URL("moto.js", root), "utf8");
  n++;
  if (!/const\s+body\s*=\s*inLang\(/.test(src) || !/inLang\s*=\s*\(x\)\s*=>\s*\(?\s*window\.tfLang\s*&&\s*window\.tfLang\.t/.test(src)) bad.push("moto.js: the location message is not passed through the translator before it is sent");
}
// Which way a trail is ridden, from a local source (directions.js HAND): every note reads in French (MTB bug hunt A4,
// 2026-12-18: the trail card's direction reasons stayed English). A new note needs its line in rules.d/mtb-fr-handoff.js.
{
  const src = readFileSync(new URL("directions.js", root), "utf8");
  for (const [l] of src.matchAll(/\{[^{}]*\bnote: "[^"]+"[^{}]*\}/g)) {   // an entry may span lines
    const note = (/note: "([^"]+)"/.exec(l) || [])[1], who = (/who: "([^"]+)"/.exec(l) || [])[1], where = (/where: "([^"]+)"/.exec(l) || [])[1];
    if (!note || !who) continue;
    const en = `${note[0].toUpperCase()}${note.slice(1)}, says ${who}${where ? ` (${where})` : ""}.`;
    const fr = window.tfLang.t(en);
    n++; if (fr === en || !fr || fr.includes(note.slice(1))) bad.push(`directions.js: "${en}" has no French`);
  }
}
// The data credits page (full French check before launch, 2026-12-18): its source names stayed English in French
// ("Government of Canada", "Parks Canada", the provinces). A name made of English words gets its French beside it
// (<span data-l="fr">); a product's or group's own name (MapLibre, Open-Meteo) has no English word in it.
{
  const html = readFileSync(new URL("credits.html", root), "utf8"), EN = /\b(of|and|the|for|contributors|Government|Parks|Columbia|Environment|Climate|Change|Towns|resorts|Riders|Fonts|Meteorological|University|Information|Authority|New|Nova|Newfoundland|Prince|Edward|Island|Northwest|Territories)\b/;
  // Wording a source asks for as is (Esri's attribution) and a group's own English name.
  const AS_IS = /^(Powered by Esri: .+|GBIF\.org \(Global Biodiversity Information Facility\))$/;
  for (const m of html.matchAll(/<dt>([\s\S]*?)<\/dt>/g)) { n++; if (!/data-l="fr"/.test(m[1]) && EN.test(m[1]) && !AS_IS.test(m[1].trim())) bad.push(`credits.html: "${m[1].trim()}" has no French`); }
}
// The iPhone's own permission prompts (Info.plist) read in French on a French phone (French check 2026-12-18):
// every *UsageDescription key needs its line in fr.lproj/InfoPlist.strings.
{
  const plist = readFileSync(new URL("ios-app/ios/App/App/Info.plist", root), "utf8");
  const fr = readFileSync(new URL("ios-app/ios/App/App/fr.lproj/InfoPlist.strings", root), "utf8");
  for (const [, k] of plist.matchAll(/<key>(\w+UsageDescription)<\/key>/g)) { n++; if (!new RegExp(`^\\s*"?${k}"?\\s*=\\s*"[^"]+"`, "m").test(fr)) bad.push(`InfoPlist.strings: ${k} has no French`); }
}
if (bad.length) { console.error(`French samples: ${bad.length} of ${n} read differently:\n  ${bad.join("\n  ")}`); process.exit(1); }
console.log(`French samples: all ${n} read as expected.`);
