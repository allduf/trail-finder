// Real questions, the rule checks (alex 2027-01-02): reads the answers run.mjs kept and lists the ones that break a rule
// any local would agree with, with no answer sheet: the place and the day asked were read, closed isn't offered first,
// "no snow" gives no snow, a time asked fits, French stays French, under 2 seconds. A problem counts once it shows on
// two runs in a row (one odd night isn't a bug): give the run before with --prev.
//   node scripts/real-questions/check.mjs <answers.jsonl ...> [--prev findings.json] [--out findings.json]
//   node scripts/real-questions/check.mjs --test
import { readFileSync, writeFileSync } from "node:fs";
const plain = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const hours = (s) => { const m = /(\d+)\s*h(?:\s*(\d{2}))?/.exec(s || ""); return m ? +m[1] + (+m[2] || 0) / 60 : (/(\d+)\s*min/.exec(s || "") || [])[1] / 60 || null; };
const EN_LEFT = /\bnear you\b|Waters to fish|last stocked|Open this spot|under 1 km long|uphill route|Snow likely|Hunting seasons and rules|The avalanche forecast near|\bkm loop\b/;   // wording-ok
const SHUT = /Closed to fishing now|: Closed\b|No hunting here|as closed from|Ferm[ée]e? à la pêche|Chasse interdite ici/;   // wording-ok
// Each rule: [name, (answer) => why it fails, or nothing].
export const RULES = [
  ["no answer", (o) => !String(o.answer || "").trim() && "nothing came back"],
  ["over 2 seconds", (o) => o.ms > 2000 && !Object.keys(o.bad || {}).some((k) => / 429$/.test(k)) && `${(o.ms / 1000).toFixed(1)} s`],
  ["raw value shown", (o) => (/\bundefined\b|\bNaN\b|\[object |\bnull\b/.exec(`${o.answer} ${o.card || ""}`) || [])[0]],
  ["place not read", (o) => plain(o.q).includes(plain(o.place)) && !plain(o.head + o.answer.slice(0, 200)).includes(plain(o.place)) && `asked for ${o.place}, read as “${String(o.head).split("\n").filter(Boolean)[0] || ""}”`],
  ["day not read", (o) => /\btomorrow\b|\bdemain\b/i.test(o.q) && !/tomorrow|demain/i.test(o.head) && "asked for tomorrow, no day shown"],
  ["English on a French screen", (o) => o.lang === "fr" && (EN_LEFT.exec(`${o.head}\n${o.answer}`) || [])[0]],
  ["closed offered first", (o) => o.card && SHUT.test(o.card.slice(0, 700)) && !/closed|ferm|interdit/i.test(o.tapped || "") && `first result “${String(o.tapped).slice(0, 40)}” is closed on its own card`],
  ["snow where none was asked for", (o) => /\bno snow\b|sans neige/i.test(o.q) && (/Snow likely|Neige probable/.exec(o.answer) || /(?:Snow on the ground now|Neige au sol en ce moment)\s*\n\s*(?:[5-9]|\d\d+) cm/.exec(o.answer) || [])[0]],
  ["longer than the time asked", (o) => { const want = Math.max(...[...o.q.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:-|to|à)?\s*(?:h\b|hours?|heures?)/gi)].map((m) => +m[1].replace(",", ".")), 0), back = /(?:About|Environ) ([^\n]*?) (?:there and back|for the loop|aller-retour)/.exec(o.card || ""), got = back && hours(back[1]); return want && got > want * 1.5 && `asked ${want} h, first result is about ${back[1]} there and back`; }],
  ["hard terrain for an easy ask", (o) => o.sport === "ski" && /\bsimple\b|\bbeginners?\b|\beasy\b|facile/i.test(o.q) && /Complex|Complexe|Not recommended|Non recommandé/.test((o.card || "").slice(0, 400)) && "first result's card says Complex or Not recommended"],
];
// Two ways of asking the same thing give the same answer (per place and language).
const SAME = [[/^hike about 2-3 hours in /, /^2 to 3 hour hike near /]];
export function check(rows) {
  const out = [];
  for (const o of rows) { if (o.fail) { out.push({ rule: "page did not open", id: o.id, i: -1, q: "", why: o.fail.slice(0, 120) }); continue; }
    o.answer = o.answer || ""; o.head = o.head || "";
    for (const [rule, f] of RULES) { const why = f(o); if (why) out.push({ rule, id: o.id, i: o.i, q: o.q, why: String(why) }); } }
  for (const [a, b] of SAME) for (const x of rows.filter((o) => a.test(o.q || ""))) { const y = rows.find((o) => o.id === x.id && b.test(o.q || "")); if (y && y.answer !== x.answer) out.push({ rule: "same question, other answer", id: x.id, i: x.i, q: x.q, why: `differs from “${y.q}”` }); }
  return out.map((f) => ({ ...f, key: `${f.rule}|${f.id}|${f.q}` }));
}
if (process.argv.includes("--test")) {
  const base = { id: "x-hike-en", i: 0, place: "Québec", sport: "hike", lang: "en", ms: 400, bad: {}, head: "Hikes near Québec\nQuébec", answer: "HIKES", tapped: "A", card: "" };
  const t = (name, o, rule) => { const got = check([{ ...base, ...o }]).map((f) => f.rule); if (rule ? !got.includes(rule) : got.length) { console.error(`FAIL ${name}: ${got}`); process.exitCode = 1; } };
  t("a good answer passes", { q: "hike near Québec" });
  t("Qu", { q: "hike near Québec", head: "Hikes near Qu\nQu" }, "place not read");
  t("tomorrow", { q: "ride tomorrow", head: "Trails near you" }, "day not read");
  t("French", { q: "où pêcher", lang: "fr", answer: "Truite · last stocked 15 avr." }, "English on a French screen");
  t("closed", { q: "fish", tapped: "Alta Lake", card: "Alta Lake\nClosed to fishing now" }, "closed offered first");
  t("closed and said so", { q: "fish", tapped: "Alta Lake · closed", card: "Alta Lake\nClosed to fishing now" });
  t("snow", { q: "ride with no snow", answer: "Snow on the ground now\n13 cm" }, "snow where none was asked for");
  t("time", { q: "2 to 3 hour hike", card: "About 8 h there and back (23 km)" }, "longer than the time asked");
  t("time fits", { q: "2 to 3 hour hike", card: "About 3 h 30 there and back" });
  t("simple", { q: "simple ski tour", sport: "ski", card: "Yotei\nNot recommended · Complex estimate" }, "hard terrain for an easy ask");
  t("slow", { q: "hike", ms: 9000 }, "over 2 seconds"); t("slow, but the weather service refused the test", { q: "hike", ms: 9000, bad: { "api.open-meteo.com 429": 2 } });
  if (!process.exitCode) console.log("Real questions checks: 12 self-tests pass.");
} else if (process.argv[1] && process.argv[1].endsWith("check.mjs")) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const files = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && !/^--(prev|out)$/.test(all[i - 1] || ""));
  const rows = files.flatMap((f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));
  const found = check(rows); let prev = null; try { prev = new Set(JSON.parse(readFileSync(arg("--prev"), "utf8")).map((f) => f.key)); } catch {}
  const twice = prev ? found.filter((f) => prev.has(f.key)) : found, by = {};
  for (const f of twice) (by[f.rule] = by[f.rule] || []).push(f);
  console.log(`Real questions: ${rows.length} answers, ${found.length} break a rule${prev ? `, ${twice.length} of them two runs in a row` : ""}.`);
  for (const [rule, fs] of Object.entries(by).sort((a, b) => b[1].length - a[1].length)) { console.log(`\n${rule} (${fs.length})`); for (const f of fs.slice(0, 8)) console.log(`  ${f.id}#${f.i} “${f.q}”: ${f.why}`); if (fs.length > 8) console.log(`  and ${fs.length - 8} more`); }
  if (arg("--out")) writeFileSync(arg("--out"), JSON.stringify(found));
}
