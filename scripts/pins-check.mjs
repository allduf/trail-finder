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
let bad = 0, seen = 0;
for (const f of files) {
  const t = await readFile(join(root, f), "utf8");
  for (const m of t.matchAll(/\bL\.circleMarker\(/g)) {
    seen++;
    // The call itself, to its closing bracket.
    let i = m.index + m[0].length, depth = 1;
    while (i < t.length && depth) { const ch = t[i++]; if (ch === "(" || ch === "{" || ch === "[") depth++; else if (ch === ")" || ch === "}" || ch === "]") depth--; }
    const call = t.slice(m.index, i), lineStart = t.lastIndexOf("\n", m.index) + 1, lineEnd = t.indexOf("\n", m.index);
    const line = t.slice(lineStart, lineEnd < 0 ? t.length : lineEnd), before = t.slice(Math.max(0, m.index - 400), m.index);
    if (/interactive:\s*false/.test(call)) continue;
    if (/pins-ok/.test(line)) continue;
    if (/window\.tfPinDot\s*\?[\s\S]*:\s*$/.test(before) && /tfPinDot/.test(before.slice(before.lastIndexOf("window.tfPinDot")))) continue;
    bad++;
    console.log(`${f}:${t.slice(0, m.index).split("\n").length}: a plain round dot people can tap: use window.tfPinDot (the app's pin, line-icons.js), or interactive: false if it isn't meant to be tapped`);
  }
}
if (bad) { console.log(`\n${bad} tappable point(s) still look like plain dots. Every point people tap is the app's pin, in every sport and region (alex 2026-12-12).`); process.exit(1); }
console.log(`Pins check: ${seen} round markers in ${files.length} site files, every one people can tap is the app's pin.`);
