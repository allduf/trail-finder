// The home regions' winter routes in map squares (data/ski-home/), so Skiing loads only the routes around the map
// instead of all of data/ski.json (0.8 MB compressed, 10,600 routes, 2026-12-07) before drawing anything.
// alex 2026-12-07: "as fast as possible" (2-second rule) and North America groundwork: whole-file lists are cut into
// squares so the app's data can grow to more regions without the phone downloading more on opening.
//
//   data/ski-home/index.json  { builtAt, regions, sources, huts, starts, parking, tile: [1, 1], tiles: { "<lat>_<lon>": { r, kb, box } } }
//   data/ski-home/<lat>_<lon>.json  { routes: [...] }  (the data/ski-canada/ square format, squares of 1° by 1°)
//
// winter.js reads the index first (huts, tour starts and parking for the whole home region: small, and the search box
// and the cabin trip planner use them anywhere), then the squares the map shows, like the rest of Canada (CAN_DIRS).
// data/ski.json is still written whole for the data jobs that read it and for app copies with an older winter.js.
//
// Run by scripts/build-winter.mjs after ski.json, or by hand: node scripts/ski-home.mjs [data/ski.json] [data/ski-home/]
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";

export const TILE = 1;   // degrees, both ways: about 110 km by 75 km here; Whistler's square is ~85 KB compressed
const tileOf = (lat, lon) => `${Math.floor(lat / TILE) * TILE}_${Math.floor(lon / TILE) * TILE}`;

// The same clean-up winter.js tidyAccess does on the phone, done here on the whole region: closed "ski access" rings
// are parking lots, lots within 800 m of a resort run are village parking (left out), private ways and pieces under
// 100 m are dropped. On the phone a square only knows its own runs, so the lots are sorted out here with all of them.
const RESORT_LOT_M = 800;
export function tidyAccess(d) {
  const lots = [...(d.parking || [])];
  d.routes = (d.routes || []).filter((r) => {
    if (r.type !== "access") return true;
    const t = r.tags || {}, p = r.g[0];
    if (/^(private|no)$/.test(t.access || "")) return false;
    const closed = r.g.length === 1 && p.length >= 8 && Math.hypot((p[0] - p.at(-2)) * 110540, (p[1] - p.at(-1)) * 71000) < 15;
    if (closed && !t.highway) {
      let lat = 0, lon = 0;
      for (let i = 0; i < p.length - 2; i += 2) { lat += p[i]; lon += p[i + 1]; }
      const n = (p.length - 2) / 2;
      lots.push({ id: r.id, src: r.src, kind: "parking", name: r.name || t.description || "", lat: +(lat / n).toFixed(5), lon: +(lon / n).toFixed(5), tags: t });
      return false;
    }
    let m = 0;
    for (const g of r.g) for (let i = 2; i < g.length; i += 2) m += Math.hypot((g[i] - g[i - 2]) * 110540, (g[i + 1] - g[i - 1]) * 71000);
    return m >= 100;
  });
  const runs = d.routes.filter((r) => r.type === "resort" || r.type === "offpiste");
  d.parking = lots.filter((h) => {
    const kx = Math.cos((h.lat * Math.PI) / 180) * 111320, lim = RESORT_LOT_M * RESORT_LOT_M;
    for (const r of runs) for (const g of r.g) for (let i = 0; i < g.length; i += 2) {
      const dx = (g[i + 1] - h.lon) * kx, dy = (g[i] - h.lat) * 110540;
      if (dx * dx + dy * dy < lim) return false;
    }
    return true;
  });
  return d;
}

// ski: the object written to data/ski.json; dir: a file URL ending in "/". Returns { squares, kb } for the log.
export function writeHome(ski, dir) {
  const d = tidyAccess({ ...ski, routes: [...(ski.routes || [])], parking: [...(ski.parking || [])] });
  const tiles = new Map();
  for (const r of d.routes) {
    const k = tileOf(r.g[0][0], r.g[0][1]);
    if (!tiles.has(k)) tiles.set(k, []);
    tiles.get(k).push(r);
  }
  // Start clean, so a square that's now empty doesn't stay on the site.
  if (existsSync(dir)) rmSync(dir, { recursive: true });
  mkdirSync(dir, { recursive: true });
  const index = {};
  let bytes = 0;
  for (const [k, routes] of [...tiles].sort()) {
    const body = JSON.stringify({ routes });
    writeFileSync(new URL(k + ".json", dir), body);
    bytes += body.length;
    // The real extent of the square's lines (they can go past its edges), for loading it when the map shows any of it.
    let s = 90, w = 180, n = -90, e = -180;
    for (const r of routes) for (const part of r.g) for (let i = 0; i < part.length; i += 2) {
      s = Math.min(s, part[i]); n = Math.max(n, part[i]); w = Math.min(w, part[i + 1]); e = Math.max(e, part[i + 1]);
    }
    index[k] = { r: routes.length, kb: Math.ceil(body.length / 1024), box: [s, w, n, e].map((v) => +v.toFixed(3)) };
  }
  const head = { builtAt: d.builtAt, regions: d.regions, sources: d.sources, huts: d.huts || [], starts: d.starts || [], parking: d.parking, tile: [TILE, TILE], tiles: index };
  writeFileSync(new URL("index.json", dir), JSON.stringify(head));
  return { squares: tiles.size, routes: d.routes.length, kb: Math.round(bytes / 1024) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = new URL("../", import.meta.url);
  const src = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : new URL("data/ski.json", root);
  const dir = process.argv[3] ? pathToFileURL(resolve(process.argv[3]) + "/") : new URL("data/ski-home/", root);
  const out = writeHome(JSON.parse(readFileSync(src, "utf8")), dir);
  console.log(`${fileURLToPath(dir)}: ${out.routes} routes in ${out.squares} squares, ${out.kb} KB`);
}
