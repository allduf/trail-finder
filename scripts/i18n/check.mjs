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
// Phone alerts (scripts/push-loam.mjs, French check 2026-12-28): every alert came in English on a phone with the app in
// French, avalanche danger included. Each kind reads in French, its avalanche words Avalanche Canada's own, and English
// stays as it was.
{
  let P = null; try { P = await import("../push-words.mjs"); } catch {}
  n++; if (!P) bad.push("scripts/push-words.mjs: the phone alerts have no French"); else {
    const F = P.pushWords("fr", window.tfLang.t), E = P.pushWords(undefined, null), own = { band: "alp", r: 3 }, top = { band: "tln", r: 4 };
    const want = [
      ["avyTitle", ["Sea to Sky"], "⚠ Avalanche danger up: Sea to Sky", "⚠ Danger d'avalanche en hausse : Sea to Sky"],
      ["body", ["a", "b", "c", "d", "e", "f"], "a\nb\nc\nd\ne\nand 1 more", "a\nb\nc\nd\ne\net 1 autre"],
      ["list", ["a", "b", "c", "d"], "a, b and 2 more", "a, b et 2 autres", 2],
    ].map(([k, a, en, fr, x]) => [k, x ? [a, x] : [a], en, fr]).concat([
      ["avyArea", ["Sea to Sky", 3, ["alp", "tln"], 0], "Sea to Sky: Considerable in the alpine and treeline today", "Sea to Sky : Considérable en alpin et à la limite forestière aujourd'hui"],
      ["avyArea", ["Sea to Sky", 4, ["alp", "tln", "btl"], 1], "Sea to Sky: High in all bands tomorrow", "Sea to Sky : Élevé dans toutes les bandes d'altitude demain"],
      ["avyArea", ["Sea to Sky", 2, ["btl"], 0], "Sea to Sky: Moderate below treeline today", "Sea to Sky : Modéré sous la limite forestière aujourd'hui"],
      ["avyArea", ["Sea to Sky", 1, ["alp"], 0], "Sea to Sky: Low in the alpine today", "Sea to Sky : Faible en alpin aujourd'hui"],
      ["avyArea", ["Sea to Sky", 5, [], 0], "Sea to Sky: Extreme today", "Sea to Sky : Extrême aujourd'hui"],
      ["tourLight", ["Alpha", "Extra caution", 0, own, null], "Alpha: Extra caution today (Considerable in the alpine)", "Alpha : Prudence accrue aujourd'hui (Considérable en alpin)"],
      ["tourLight", ["Alpha", "Not recommended", 1, own, top], "Alpha: Not recommended tomorrow (day's highest: High in the treeline; this tour: Considerable in the alpine)", "Alpha : Non recommandé demain (indice le plus élevé du jour : Élevé à la limite forestière; cette sortie : Considérable en alpin)"],
      ["tourLight", ["Alpha", "Normal caution", 0, own, null], "Alpha: Normal caution today (Considerable in the alpine)", "Alpha : Prudence aujourd'hui (Considérable en alpin)"],
      ["tourGaps", ["Alpha", own, 0, [["btl", "No rating"], ["tln", "Early season"]], top], "Alpha: Considerable in the alpine today (below treeline: No rating, treeline: Early season; light from the day's highest: High in the treeline)", "Alpha : Considérable en alpin aujourd'hui (sous la limite forestière : Aucun indice, limite forestière : Conditions de début de saison; feu selon l'indice le plus élevé du jour : Élevé à la limite forestière)"],
      ["loamTitle", [["Alpha"]], "Likely prime loam: Alpha", "Loam probablement parfait : Alpha"],
      ["loamRide", ["Alpha", 60], "Alpha (To ride, Loam 60)", "Alpha (À rouler, Loam 60)"],
      ["loamArea", ["Alpha", [55, 60]], "Alpha: 2 trails, Loam 55 to 60", "Alpha : 2 sentiers, Loam 55 à 60"],
      ["soonTitle", ["Friday", ["Alpha"]], "Likely prime loam Friday: Alpha", "Loam probablement parfait vendredi : Alpha"],
      ["soonRide", ["Alpha", "Friday", 60], "Alpha (To ride): Friday, Loam 60", "Alpha (À rouler) : vendredi, Loam 60"],
      ["soonArea", ["Alpha", "Friday", [60]], "Alpha: Friday, 1 trail, Loam 60", "Alpha : vendredi, 1 sentier, Loam 60"],
      ["newOne", [""], "New trail: Unnamed trail", "Nouveau sentier : Sentier sans nom"],
      ["newMany", [3], "3 new trails", "3 nouveaux sentiers"],
      ["newWhere", ["Whistler"], "Just mapped on OpenStreetMap in Whistler.", "Tout juste ajouté sur OpenStreetMap (Whistler)."],
      ["newUnnamed", [2, "Whistler"], "2 unnamed in Whistler", "2 sans nom (Whistler)"],
      ["fishTitle", [["Alta Lake"]], "🎣 Just stocked: Alta Lake", "🎣 Tout juste ensemencé : Alta Lake"],
      ["fishLine", ["Alta Lake", [[1500, "Rainbow trout"]], "12-07"], "Alta Lake: 1,500 rainbow trout (12-07)", "Alta Lake : truite arc-en-ciel (1 500), 7 déc."],
      ["day", ["Tue, Dec 29"], "Tue, Dec 29", "mar. 29 déc."],
      ["name", ["your area"], "your area", "votre secteur"],
      ["name", ["Around Bromont"], "Around Bromont", "Autour de Bromont"],
    ]);
    const DAY = { avyArea: 3, tourLight: 2, tourGaps: 2, soonTitle: 0, soonRide: 1, soonArea: 1 };
    const sp = (s) => String(s).replace(/\u00a0/g, " ");
    for (const [k, args, en, fr] of want) for (const [W, w, l] of [[E, en, "English"], [F, fr, "French"]]) {
      n++; const a = args.map((x, i) => (DAY[k] === i ? W.day(x === 0 ? "today" : x === 1 ? "tomorrow" : x) : x)), got = sp(W[k](...a));
      if (got !== w) bad.push(`push-words.mjs ${k} (${l}):\n    gives "${got}"\n    wanted "${w}"`);
    }
    for (const k of Object.keys(E)) { n++; if (k !== "inZone" && typeof F[k] !== typeof E[k]) bad.push(`push-words.mjs: "${k}" has no French`); }
    n++; if (F.avyEnd === E.avyEnd) bad.push("push-words.mjs: avyEnd has no French");
  }
  // The job writes no words of its own, and the phone says its language.
  const job = readFileSync(new URL("scripts/push-loam.mjs", root), "utf8");
  n++; if (/(title|body): [`"]/.test(job) || !/pushWords\(w\.l, fr\)/.test(job)) bad.push("push-loam.mjs: an alert's text is written there in English (it goes in push-words.mjs)");
  n++; if (!/tfLang\.lang === "fr" \? \{ l: "fr" \}/.test(readFileSync(new URL("notify.js", root), "utf8"))) bad.push("notify.js: a phone in French doesn't say so when its alerts are saved");
}
// What leaves the app (trip plans, calendar events, messages to a friend, spreadsheets) isn't on the page, so nothing
// translates it unless its script asks (French check 2026-12-28: all of these went out in English).
for (const [f, res] of Object.entries({
  "trip-core.js": [/head = inLang\(head\); text = inLang\(text\)/, /if \(text\) text = inLang\(text\)/, /, say = inLang\(text\)/],
  "hunting.js": [/`SUMMARY:\$\{tr\(n\)\}`/], "live.js": [/title: inLang\("Group ride"\), text: inLang\(/, /title: inLang\("My live location"\), text: inLang\(/],
  "ski-points.js": [/inLang\("A spot on Trail Finder"\)/, /inLang\(o\.about\)/, /\.map\(colWord\)/, /new Blob\(\["\\ufeff" \+ lines/], "notify.js": [/showNotification\(inLang\(/], "index.html": [/inLang\(lvl\.label\)/], "planner.js": [/inLang\(`\$\{e\.km\} km`\)/] })) {
  const src = readFileSync(new URL(f, root), "utf8");
  for (const re of res) { n++; if (!re.test(src)) bad.push(`${f}: a text sent out of the app is not passed through the translator (${re.source})`); }
  // Every calendar line a person reads.
  for (const m of src.matchAll(/`(?:SUMMARY|DESCRIPTION):\$\{(?!icsEsc\(inLang\(|tr\()[^`]*`/g)) { n++; bad.push(`${f}: calendar text in English: ${m[0].slice(0, 80)}`); }
}
// Each data file with French descriptions (i18n.js FR_DESC) is read through tfFrDesc by some script, or its French never
// shows (French check 2026-12-28: Rogers Pass's rules and the hand-kept ski routes were in English).
{
  const names = [...(/FR_DESC\s*=\s*\{([\s\S]*?)\}/.exec(readFileSync(new URL("i18n.js", root), "utf8")) || ["", ""])[1].matchAll(/"([\w-]+)":\s*"data\/fr\//g)].map((m) => m[1]);
  const js = [...readdirSync(root).filter((f) => /\.js$/.test(f) && !/^i18n/.test(f)), "index.html"].map((f) => readFileSync(new URL(f, root), "utf8")).join("\n");
  n++; for (const must of ["rogers-pass", "ski-hand", "access-lifts"]) if (!names.includes(must)) bad.push(`i18n.js: data/fr/${must}.json is not loaded`);
  for (const k of names) { n++; if (!new RegExp(`tfFrDesc[^\\n]{0,40}\\("${k}"`).test(js)) bad.push(`data/fr/${k}.json: no script reads its data file through tfFrDesc`); }
}
if (bad.length) { console.error(`French samples: ${bad.length} of ${n} read differently:\n  ${bad.join("\n  ")}`); process.exit(1); }
console.log(`French samples: all ${n} read as expected.`);
