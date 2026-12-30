// The code libraries the site serves from vendor/ (vendor/SOURCES.md). GitHub's own alerts can't see these copies, and a
// known security hole in the map library went unnoticed for months (security check for alex, 2026-12-29).
//   node scripts/libraries-check.mjs           (phone test) every file is the one SOURCES.md names, byte for byte, and
//                                              every place that names MapLibre names the version in vendor/.
//   node scripts/libraries-check.mjs --holes   (monthly, needs the internet) also asks osv.dev, the open list of known
//                                              security holes, about each library and the apps' npm packages.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
const root = new URL("../", import.meta.url), read = (f, as) => readFileSync(new URL(f, root), as);
const bad = [], libs = new Map(), listed = new Set();
const add = (id, where) => libs.set(id, libs.has(id) ? libs.get(id) : where);

for (const row of read("vendor/SOURCES.md", "utf8").split("\n")) {
  const m = /^\| ([^ |]+) \| ((?:@[\w.-]+\/)?[\w.-]+@\d[\w.-]*)[^|]*\|.*`([0-9a-f]{64})` \|/.exec(row);
  if (!m) continue;
  listed.add(m[1]);
  add(m[2], "vendor/" + m[1]);
  try { if (createHash("sha256").update(read("vendor/" + m[1])).digest("hex") !== m[3]) bad.push(`vendor/${m[1]} is not the file SOURCES.md names (sha256)`); }
  catch { bad.push(`vendor/${m[1]} is in SOURCES.md but not in vendor/`); }
}
for (const f of readdirSync(new URL("vendor/", root))) if (/\.(m?js|css)$/.test(f) && !listed.has(f)) bad.push(`vendor/${f} is not in vendor/SOURCES.md`);

// map3d.js turns its faster drawing off when the version it was compared with isn't the one loaded: slow, with no error.
const ml = (/^\| maplibre-gl-([\d.]+)\.js /m.exec(read("vendor/SOURCES.md", "utf8")) || [])[1];
for (const f of ["index.html", "map3d.js", "offline.js", "offline-store.js", "credits.html", "sw.js", "scripts/make-fish-tiles.mjs"])
  for (const m of read(f, "utf8").matchAll(/(?:maplibre-gl[-@]|MapLibre GL JS |getVersion\(\) === ")(\d+\.\d+\.\d+)/g))
    if (m[1] !== ml) bad.push(`${f} names MapLibre ${m[1]}, vendor/ has ${ml}`);

if (process.argv.includes("--holes")) {
  for (const m of read("photo-find.js", "utf8").matchAll(/npm\/((?:@[\w.-]+\/)?[\w.-]+@\d[\w.-]*)/g)) add(m[1], "photo-find.js");
  for (const app of ["ios-app", "android-app"])
    for (const [p, v] of Object.entries(JSON.parse(read(app + "/package-lock.json", "utf8")).packages))
      if (p.includes("node_modules/") && v.version && !v.link) add(p.split("node_modules/").pop() + "@" + v.version, app + (v.dev ? " (build only)" : ""));
  const ids = [...libs.keys()], cut = (id) => [id.slice(0, id.lastIndexOf("@")), id.slice(id.lastIndexOf("@") + 1)];
  const r = await fetch("https://api.osv.dev/v1/querybatch", { method: "POST", body: JSON.stringify({ queries: ids.map((id) => ({ version: cut(id)[1], package: { name: cut(id)[0], ecosystem: "npm" } })) }) });
  if (!r.ok) throw new Error(`osv.dev answered ${r.status}: nothing was checked`);
  (await r.json()).results.forEach((x, i) => { if (x.vulns) bad.push(`${ids[i]} (${libs.get(ids[i])}) has known holes: ${x.vulns.map((v) => "https://osv.dev/" + v.id).join(" ")}`); });
  console.log(`Asked osv.dev about ${ids.length} libraries.`);
}
if (bad.length) { console.error(`Libraries: ${bad.length} problem(s):\n  ${bad.join("\n  ")}`); process.exit(1); }
console.log(`Libraries: ${listed.size} files match vendor/SOURCES.md, MapLibre ${ml} everywhere.`);
