// First Nation land, as its own small files for every sport's map (fn-land.js):
//   data/hunting/fn-<pv>.json = { updated, src, areas: [{ k, n, b, g }] }
// taken from Hunting's area files once they are built (build-hunting.mjs calls this last): First Nation reserves and
// Metis settlements (Canada Lands Survey, Alberta's open data), each province on its own, so a sport that only wants
// this layer never reads Hunting's parks, towns and closures with it (areas.json is 3 MB; these are 0.1 to 0.8 MB).
// Outlines stay packed as Hunting packs them (whole numbers, degrees x 10,000, each point as the change from the last).
// alex 2026-12-30: "Can we show the First Nation land too", then "In all the other sports too actually".
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const KINDS = new Set(["reserve", "metis"]);
export const FN_SRC = { ab: "Alberta's open data (reserves and Metis settlements)", bc: "Canada Lands Survey, via DataBC" };

// dir: data/hunting/ (a URL or a path ending in "/"). Returns { pv: count }.
export function fnLand(dir, now = new Date().toISOString(), log = () => {}) {
  const at = (name) => (dir instanceof URL ? new URL(name, dir) : `${dir}${name}`);
  const names = readdirSync(dir).filter((f) => /^areas(-[a-z]{2})?\.json$/.test(f));
  const by = {};
  for (const f of names) {
    let j;
    try { j = JSON.parse(readFileSync(at(f), "utf8")); } catch { continue; }
    const own = (/^areas-([a-z]{2})\.json$/.exec(f) || [])[1];   // areas.json holds BC (no p) and Alberta (p "ab")
    for (const a of j.areas || []) {
      if (!KINDS.has(a.k) || !a.g || !a.b) continue;
      const pv = a.p || own || "bc";
      // The area files give every Canada Lands parcel as "reserve". The Yukon's settlement land and the Northwest
      // Territories' land claim lands are not reserves (hunting.js fixKind, Hunting bug hunt F7): they stay out of this
      // layer, whose Key says "Reserve or Metis settlement".
      if (a.k === "reserve" && ((pv === "yt" && !/\breserve\b/i.test(a.n || "")) || (pv === "nt" && /\blands$/i.test(a.n || "")))) continue;
      (by[pv] = by[pv] || []).push({ k: a.k, n: a.n || "", b: a.b, g: a.g });
    }
  }
  const out = {};
  for (const [pv, areas] of Object.entries(by)) {
    const s = JSON.stringify({ updated: now, src: FN_SRC[pv] || "Canada Lands Survey", areas });
    writeFileSync(at(`fn-${pv}.json`), s);
    out[pv] = areas.length;
    log(`  fn-${pv}.json: ${(s.length / 1024).toFixed(0)} KB, ${areas.length} places`);
  }
  return out;
}

if (process.argv[1] && process.argv[1].endsWith("fn-land.mjs")) console.log(fnLand(process.argv[2] || "data/hunting/", undefined, console.log));
