// Builds i18n-fr.js (the app's French) from the word lists here: node scripts/i18n/build.mjs
// i18n-fr.js isn't kept in git (2026-11-19): the website publish and the phone test make it (scripts/stamp.mjs). Run
// this to see French locally. A new change adds its own file named after it (fr-photo-find-first-look.txt, not the next
// number), so two pull requests never write the same file.
// fr-*.txt: one "English ||| French" per line, the English exactly as the app shows it (icons in front and a : after
// are left out: the translator handles those). rules.js and rules.d/*.js: texts with numbers or names in them. engine.js: the translator.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
const here = new URL("./", import.meta.url), root = new URL("../../", import.meta.url);
const D = {}, twice = [];   // English with two different French: the first file's (by name) is kept
for (const f of readdirSync(here).filter((f) => /^fr-.*\.txt$/.test(f)).sort())
  for (const line of readFileSync(new URL(f, here), "utf8").split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [en, fr] = line.split(" ||| ");
    if (fr === undefined) throw new Error(`${f}: no " ||| " in: ${line}`);
    if (!(en.trim() in D)) D[en.trim()] = fr.trim();
    else if (D[en.trim()] !== fr.trim()) twice.push(`${f}: ${en.trim()}`);
  }
// rules.d/<short-name>.js: more texts with numbers or names, one file per change like the word lists (each line is
// R.push([pattern, French]);), so two pull requests never edit the same lines of rules.js.
const moreDir = new URL("rules.d/", here);
const more = (existsSync(moreDir) ? readdirSync(moreDir).filter((f) => f.endsWith(".js")).sort() : [])
  .map((f) => `  // ---- from scripts/i18n/rules.d/${f} ----\n${readFileSync(new URL(f, moreDir), "utf8")}\n`).join("");
// rules.js ends with a rule that takes every text (turn by turn directions) and the translator knows it as the last
// one: these go in before it, and it stays last.
const moreIn = more ? `  var LAST_RULE = R.pop();\n${more}  R.push(LAST_RULE);\n` : "";
const out = `// French for the app (alex, 2026-10-30). Made by scripts/i18n/build.mjs from scripts/i18n/: edit the word lists there,
// not this file. Loaded by i18n.js only when the app is in French.
(function () {
  "use strict";
  if (!window.tfLang) return;
  var D = ${JSON.stringify(D, null, 0).replace(/","/g, '",\n    "')};
${readFileSync(new URL("rules.js", here), "utf8")}
${moreIn}${readFileSync(new URL("engine.js", here), "utf8")}})();
`;
writeFileSync(new URL("i18n-fr.js", root), out);
console.log(`i18n-fr.js: ${Object.keys(D).length} phrases, ${Math.round(out.length / 1024)} KB` +
  (twice.length ? `; ${twice.length} with other French in a later file (kept the first), e.g. ${twice.at(-1)}` : ""));
