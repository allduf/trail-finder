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
if (bad.length) { console.error(`French samples: ${bad.length} of ${n} read differently:\n  ${bad.join("\n  ")}`); process.exit(1); }
console.log(`French samples: all ${n} read as expected.`);
