// One look for every point people tap on the map (alex 2026-12-12: "make sur when we change things like that that it
// change it everywhere", after Japan's Skiing 3D still showed plain coloured dots when every other point had become the
// app's pin). Every round marker (L.circleMarker) in the site's own scripts that can be tapped or hovered must be the
// app's pin (line-icons.js window.tfPinDot), in every sport and every region (Canada, Japan and any later one), on the
// flat map, the web 3D map and native 3D (tfPinDot carries its pin to both). A plain dot is allowed only:
//  - when it can't be tapped (interactive: false: a route's ends, a measuring point, the location dot), or
//  - as the stand-in after `window.tfPinDot ? ... :` (an old cached line-icons.js), or
//  - on a line marked `// pins-ok` with the reason (a real exception: none today).
// The runtime side is the phone test's japanPinsCheck (Japan's camper stops, snow stations and huts are pins).
// Run: node scripts/pins-check.mjs (the phone and computer checks run it after the wording check).
import { readFile, readdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = (await readdir(root)).filter((f) => /\.(js|html)$/.test(f) && !/^i18n-fr\.js$/.test(f)).sort();
const CALL = /\bL\.circleMarker\(|\bnew L\.CircleMarker\(/g;
// The end of the text before a dot (before) is "window.tfPinDot ? window.tfPinDot(...) :", the pin's brackets closing
// right before the colon.
const close = (t, i) => {   // where the bracket opened at t[i - 1] closes, or -1
  for (let depth = 1; i < t.length;) {
    const ch = t[i++];
    if (ch === '"' || ch === "'" || ch === "`") { while (i < t.length && t[i] !== ch) i += t[i] === "\\" ? 2 : 1; i++; }
    else if (ch === "(" || ch === "{" || ch === "[") depth++;
    else if ((ch === ")" || ch === "}" || ch === "]") && !--depth) return i;
  }
  return -1;
};
const pinFirst = (before) => {
  const all = [...before.matchAll(/window\.tfPinDot\s*\?/g)], at = all.length ? all[all.length - 1].index : -1;
  if (at < 0) return false;
  const m = /^window\.tfPinDot\s*\?\s*window\.tfPinDot\(/.exec(before.slice(at));
  if (!m) return false;
  const end = close(before, at + m[0].length);
  return end > 0 && /^\s*:\s*$/.test(before.slice(end));
};
let bad = 0, seen = 0;
for (const f of files) {
  const t = await readFile(join(root, f), "utf8");
  for (const m of t.matchAll(CALL)) {
    seen++;
    // The call itself, to its closing bracket.
    const i = close(t, m.index + m[0].length);
    const call = t.slice(m.index, i < 0 ? t.length : i), lineStart = t.lastIndexOf("\n", m.index) + 1, lineEnd = t.indexOf("\n", m.index);
    const line = t.slice(lineStart, lineEnd < 0 ? t.length : lineEnd), before = t.slice(Math.max(0, m.index - 400), m.index);
    if (/interactive:\s*false/.test(call)) continue;
    if (/pins-ok/.test(line)) continue;
    // The stand-in right after the pin: window.tfPinDot ? window.tfPinDot(...) : L.circleMarker(...)
    if (pinFirst(before)) continue;
    bad++;
    console.log(`${f}:${t.slice(0, m.index).split("\n").length}: a plain round dot people can tap: use window.tfPinDot (the app's pin, line-icons.js), or interactive: false if it isn't meant to be tapped`);
  }
}
if (bad) { console.log(`\n${bad} tappable point(s) still look like plain dots. Every point people tap is the app's pin, in every sport and region (alex 2026-12-12).`); process.exit(1); }
// Red text that reads on the dark look too (alex 2026-12-29, the sign-in box: "dark red on dark green and hard to read"):
// it takes var(--err), which has a light and a dark value, never a fixed dark red. On a background of its own
// (background in the same rule) a fixed red is fine; a real exception says why with `// red-ok`.
let red = 0;
for (const f of [...files, ...(await readdir(root)).filter((n) => n.endsWith(".css"))]) {
  (await readFile(join(root, f), "utf8")).split("\n").forEach((line, i) => {
    if (/red-ok/.test(line)) return;
    for (const m of line.matchAll(/(?<![-\w])color: ?#(c0392b|b3261e|b42318|c62828|b71c1c|d32f2f|b00020|c92a2a|e03131|c22|dc2626|b91c1c)\b/gi)) {
      const rule = line.slice(Math.max(line.lastIndexOf("{", m.index), line.lastIndexOf('style="', m.index), 0), m.index) + line.slice(m.index).split(/[}"]/)[0];
      if (/background/.test(rule)) continue;
      red++;
      console.log(`${f}:${i + 1}: a fixed dark red text, hard to read on the dark look: use var(--err, #c0392b)`);
    }
  });
}
if (red) process.exit(1);
console.log(`Pins check: ${seen} round markers in ${files.length} site files, every one people can tap is the app's pin.`);
