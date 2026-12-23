// The ski resorts of Japan, by name, for Skiing's search box: data/jp-resorts.json (alex 2026-12-22, recording from
// Squamish: "Niseko" searched for 3 s on the network and the resort never showed in the list). The map's own resort names
// (jp-resorts.js) come from the Japan squares, loaded only once the map is there, so a search from Canada had none.
// The same names as on the map: jp-resorts.js's own corrections (FIX, SPLIT) are read from it.
//   mkdir -p /tmp/jpw && git archive origin/japan-data jp/w | tar x -C /tmp/jpw && node scripts/jp-resort-list.mjs /tmp/jpw/jp/w
// Run again when the resorts change (new names in jp-resorts.js, a new resort in OpenStreetMap).
// Each: [name, Japanese name, lat, lon, [south, north, west, east], lifts, whole resort's name]. Places: a name people
// type for several resorts together ("Niseko", "Hakuba"), over the resorts listed.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url), dir = process.argv[2];
if (!dir) { console.error("Give the folder of the Japan ski squares (see the top of this file)."); process.exit(1); }
const src = readFileSync(new URL("jp-resorts.js", root), "utf8"), a = src.indexOf("  const FIX = {"), b = src.indexOf("  const latin =");
const { FIX, SPLIT } = new Function(src.slice(a, b) + "; return { FIX, SPLIT };")();

const byR = {}, resorts = {};
for (const f of readdirSync(dir).filter((x) => /^\d+_\d+\.json$/.test(x))) {
  const d = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  Object.assign(resorts, d.resorts || {});
  for (const l of d.lifts || []) if (String(l.r).startsWith("jp:") && l.g && l.g.length && l.k !== "zip_line") (byR[l.r] ||= []).push(l);
}
const r4 = (n) => +n.toFixed(4);
const boxOf = (ls) => { const x = [90, -90, 180, -180]; for (const l of ls) for (const [la, lo] of l.g) { x[0] = Math.min(x[0], la); x[1] = Math.max(x[1], la); x[2] = Math.min(x[2], lo); x[3] = Math.max(x[3], lo); } return x; };
const join = (x, y) => [Math.min(x[0], y[0]), Math.max(x[1], y[1]), Math.min(x[2], y[2]), Math.max(x[3], y[3])];
const mid = (x) => [(x[0] + x[1]) / 2, (x[2] + x[3]) / 2];
const km = (x, y) => Math.hypot((x[0] - y[0]) * 111.2, (x[1] - y[1]) * 111.2 * Math.cos((x[0] * Math.PI) / 180));
const all = [];
for (const [id, ls] of Object.entries(byR)) {
  const r = resorts[id];
  if (!r) continue;
  const fix = FIX[r.ja] || FIX[r.name] || {}, name = fix.name || r.name;
  const one = (name, ja, part, ls) => { const same = all.find((x) => x.name === name && km(mid(x.box), mid(boxOf(ls))) < 4); if (same) { same.n += ls.length; same.box = join(same.box, boxOf(ls)); } else all.push({ name, ja, part, n: ls.length, box: boxOf(ls) }); };
  if (SPLIT[name]) { for (const s of SPLIT[name]) { const mine = ls.filter((l) => s.re.test(l.n || "")); if (mine.length) one(s.name, s.ja, name, mine); } continue; }
  if (name) one(name, fix.ja || r.ja || "", fix.part || "", ls);
}
all.sort((x, y) => y.n - x.n || x.name.localeCompare(y.name));
const PLACES = [["Niseko", "ニセコ", (r) => r.part === "Niseko United" || /^Niseko Moiwa/.test(r.name)], ["Hakuba", "白馬", (r) => /^Hakuba|Tsugaike/i.test(r.name) || /白馬|栂池/.test(r.ja)]];
const places = PLACES.map(([name, ja, of]) => { const rs = all.filter(of); return [name, ja, rs.map((r) => r.box).reduce(join).map(r4), rs.length, rs.map((r) => r.name)]; });
for (const p of places) console.log(p[0], p[4].join(", "));
const out = { source: "OpenStreetMap contributors (ODbL)", places: places.map((p) => p.slice(0, 4)), resorts: all.map((r) => [r.name, r.ja, ...mid(r.box).map(r4), r.box.map(r4), r.n, r.part]) };
writeFileSync(new URL("data/jp-resorts.json", root), JSON.stringify(out).replace(/\],\[(?=")/g, "],\n["));
console.log(`${all.length} resorts`);
