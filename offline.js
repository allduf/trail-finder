// Offline maps: save an area's map, trails and forest roads on this device before riding out of signal.
// The map is the "Sharp outdoor (vector)" style from OpenFreeMap, which allows downloading areas (no key, no
// limits). The other styles (OpenStreetMap's own tiles above all) forbid bulk downloads, so they're never saved.
// Everything goes in the "tf-offline-1" cache that sw.js reads from when there's no connection. Trail and road
// data are the nightly data/*-<zone>.json files of every zone the area touches.
(() => {
  "use strict";
  const map = window.tfLeaflet, btn = document.getElementById("offlineBtn");
  if (!map || !btn || !window.L || !("caches" in window)) { if (btn) btn.hidden = true; return; }
  const CACHE = "tf-offline-1", KEY = "tf-offline-areas";
  // Where the saved files go: IndexedDB (offline-store.js, faster app start), or the old cache on a page whose copy of
  // that file is missing (an older saved copy).
  const store = () => (window.tfFiles ? Promise.resolve(window.tfFiles.offline) : caches.open(CACHE));
  const storeClear = () => (window.tfFiles ? window.tfFiles.offline.clear() : caches.delete(CACHE));
  // Saves made before 2026-11-21 move to IndexedDB once the app has settled (offline-store.js).
  setTimeout(() => { if (window.tfFiles) window.tfFiles.migrate(); }, 15000);
  const STYLE = "https://tiles.openfreemap.org/styles/liberty";
  const MAX_Z = 14;            // OpenFreeMap's deepest tiles; closer zooms are drawn from them
  const MAX_TILES = 6000;      // about 150 MB: a big valley, not the whole Sea to Sky
  const TILE_KB = 15;          // average map tile, for the estimate (Whistler 13, 2026-12-31; it was set at 25)
  const DATA = ["trails", "names", "mtb", "heights", "roads", "unmapped"];
  const LIBS = [
    "vendor/maplibre-gl-5.24.1.js",
    "vendor/maplibre-gl-5.24.1.css",
    "vendor/maplibre-gl-leaflet-0.1.3.js",
  ];
  const GLYPH_RANGES = ["0-255", "256-511", "512-767", "768-1023", "8192-8447"]; // Latin, accents, punctuation
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const save = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch {} };
  const mb = (b) => (b < 1e6 ? "under 1 MB" : b < 1e9 ? Math.round(b / 1e6) + " MB" : (b / 1e9).toFixed(1) + " GB");

  // ---------- tile maths ----------
  const tx = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
  const ty = (lat, z) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
  const clampN = (v, z) => Math.max(0, Math.min(2 ** z - 1, v));
  function tileRanges(box, minz, maxz) { // box = [south, west, north, east]
    const out = [];
    for (let z = minz; z <= maxz; z++)
      out.push({ z, x0: clampN(tx(box[1], z), z), x1: clampN(tx(box[3], z), z), y0: clampN(ty(box[2], z), z), y1: clampN(ty(box[0], z), z) });
    return out;
  }
  const countTiles = (rs) => rs.reduce((n, r) => n + (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1), 0);
  function* tileUrls(src, box, boxes) {
    if (boxes) { const seen = new Set(); for (const b of boxes) for (const u of tileUrls(src, b)) if (!seen.has(u)) { seen.add(u); yield u; } return; }
    for (const r of tileRanges(box, src.minz, src.maxz))
      for (let x = r.x0; x <= r.x1; x++) for (let y = r.y0; y <= r.y1; y++) yield src.tmpl.replace("{z}", r.z).replace("{x}", x).replace("{y}", y);
  }
  // A route's corridor (moto.js): small boxes along the line, the tiles they share counted once.
  const corridorCount = (boxes) => { const seen = new Set(); for (const b of boxes) for (const r of tileRanges(b, 0, MAX_Z)) for (let x = r.x0; x <= r.x1; x++) for (let y = r.y0; y <= r.y1; y++) seen.add(r.z + "/" + x + "/" + y); return seen.size; };
  // How much one save may hold (alex 2026-11-21: "same quality off line", then "can we base a max size?"): the
  // recommended square is the biggest one that fits BUDGET at full detail (heights to zoom 15, 1.5 m a pixel, and in
  // Skiing the sharpened Winter photos). "Bigger" lets the square grow up to MAX_TILES, one big valley, and the detail
  // up close drops a step each time the full-detail size passes BUDGET again (heights 3 m, 6 m, then 12 m as before).
  // Sizes are estimates from tiles measured near Whistler (Mapterhorn ~100 KB, ~80 KB at zoom 15). alex 2026-11-21:
  // "i think user will mostly save on wifi": 300 MB recommended (about a 35 km square at full detail), and Bigger up
  // to twice that (BIG_MAX).
  const BUDGET = 300e6, BIG_MAX = 2 * BUDGET;
  // In Japan a height tile is about 125 KB at every zoom (finer height data) and a map tile 20 (Niseko, 2026-12-31).
  const inJp = (b) => b[0] > 24 && b[2] < 46.5 && b[1] > 122 && b[3] < 146.5;
  const DEM_KB = (z, jp) => (jp ? 125 : z >= 15 ? 80 : 100), MAP_KB = (jp) => (jp ? 20 : TILE_KB);
  function sizeAt(box, dz, sport, d3) {
    const jp = inJp(box);
    let kb = countTiles(tileRanges(box, 0, MAX_Z)) * MAP_KB(jp);
    if (d3) {
      for (const r of tileRanges(box, 6, dz)) kb += countTiles([r]) * DEM_KB(r.z, jp);
      if (sport === "ski") kb += countTiles(tileRanges(box, 11, 14)) * 7 + (dz >= 15 ? countTiles(tileRanges(box, 15, 15)) * 5 : 0);
    }
    return kb * 1e3;
  }
  const detailFor = (box, sport, d3) => { if (!d3) return 12; for (const z of [15, 14, 13]) if (sizeAt(box, z, sport, d3) <= BUDGET) return z; return 12; };
  const METRES = { 15: "1.5", 14: "3", 13: "6", 12: "12" };
  const lessDetail = (dz, sport) => `heights every ${METRES[dz]} m up close instead of 1.5 m${sport === "ski" ? ", Winter photos less sharp" : ""}`;
  const zonesIn = (box) => (window.tfZones || []).filter((z) => z.box[0] < box[2] && z.box[2] > box[0] && z.box[1] < box[3] && z.box[3] > box[1]);
  // closures.json: the land managers' closures (closures.js), so a closed trail keeps its closed lead with no signal
  // (MTB bug hunt P4, 2026-12-17; rule 13)
  const dataUrls = (box) => [...zonesIn(box).flatMap((z) => DATA.map((d) => `data/${d}-${z.id}.json`)), "data/fires.json", "data/motor-closures.json", "data/closures.json", ...(window.tfMotoOffline ? window.tfMotoOffline() : [])]
    .map((u) => new URL(u, location.href).href);
  // The small files a saved area's map and cards also read, with their size in KB (offline test 2026-12-25). Before, they
  // were only on the phone while the app itself still had them from an earlier visit, and an app update lets those go: then,
  // with no signal, Satellite was blank inside an area saved on it, and Skiing had no lifts, no webcam pins and no hut facts.
  // Saved under their plain address: sw.js finds them whatever ?v= a script asks with.
  const MORE = {
    all: { "data/riding-areas": 24, "data/road-splits": 51, "data/trail-info": 882, "data/directions": 95, "data/ratings/osm": 271, "data/lift-parks": 2,
      "data/place-sites": 2, "data/places": 1080, "ca/bike-parks": 81, "ca/index": 40 },
    mtb: { "data/loam-tune": 2, "data/loam-soil": 256, "data/loam-ground": 166 },
    ski: { "data/ski-lifts": 327, "data/access-lifts": 5, "data/lift-notes": 1, "data/ski-opening": 1, "data/lift-air": 168, "data/webcams": 104, "data/huts": 65, "data/ski-areas": 104,
      "data/helicat": 52, "data/helicat-areas": 256, "data/crevasse-reports": 9 },
    hike: { "data/huts": 65, "data/hike-grades": 10 },
    moto: { "ca/moto/fuel": 638, "ca/moto/camp": 797, "ca/moto/hot": 2, "ca/moto/ferry": 30, "ca/moto/shop": 17, "ca/moto/sight": 236, "data/moto-scenic": 11, "data/moto-cell": 422, "data/moto-routes": 358, "data/moto-models": 41 },
    fr: { "data/fr/trail-info": 301 }, "fr-ski": { "data/fr/huts": 26, "data/fr/webcams": 20, "data/fr/ski-areas": 46, "data/fr/helicat": 23, "data/fr/slackcountry": 43,
      "data/fr/ski-hand": 42, "data/fr/access-lifts": 4, "data/fr/rogers-pass": 6 },
    "fr-hike": { "data/fr/huts": 26, "data/fr/trail-info-hikes": 215 }, "fr-fish": { "data/fr/fishing-hidden": 8 }, "fr-moto": { "data/fr/moto-routes": 30 },
    jp: { "data/jp-resorts": 58, "data/jma-towns": 127 },   // Skiing in Japan
    photos: { "data/photo-backup": 1, "data/photo-backup-squares": 33 },
  };
  const siteUrl = (f) => new URL(f, location.href).href;
  // A list of squares, asked for once a visit; one that didn't come (null) is asked for again, one the site doesn't have is {}.
  const lists = {};
  const siteList = (f) => lists[f] || (lists[f] = Promise.race([fetch(f).then((r) => (r.ok ? r.json() : r.status === 404 ? {} : null)).catch(() => null), wait(8000)])
    .then((j) => { if (!j) { delete lists[f]; return null; } return j; }));
  function moreUrls(box, sport, photos) {
    const fr = !!(window.tfLang && window.tfLang.lang === "fr"), out = [];
    for (const k of ["all", sport, ...(photos ? ["photos"] : []), ...(sport === "ski" && inJp(box) ? ["jp"] : []), ...(fr ? ["fr", "fr-" + sport] : [])])
      for (const [f, kb] of Object.entries(MORE[k] || {})) { const u = siteUrl(f + ".json"); if (!sizeOf.has(u)) sizeOf.set(u, kb * 1e3); out.push(u); }
    return out;
  }
  // The trail files by place: official trails and town ratings (half-degree squares) and, outside the home zones, the
  // Canada-wide trails, roads and trailheads (ca/, 1 by 1.2 degree squares: index.html caIndex). Before 2026-12-25 an area
  // saved in Quebec, Ontario or anywhere else outside the home zones kept only the map, no trails at all.
  // boxes: the small boxes along a saved route, so a long ride keeps the squares it crosses, not everything around it.
  // names: the provinces those Canada-wide squares are in. short: the lists that didn't come, so their squares are missing.
  const PLACE_LISTS = ["data/official/index.json", "data/ratings/index.json", "ca/index.json", "ca/r/index.json", "ca/a/index.json"];
  async function placeFiles(box, boxes) {
    const got = await Promise.all(PLACE_LISTS.map(siteList)), per = (boxes || [box]).map((b) => placeIn(b, got));
    return { urls: [...new Set(per.flatMap((p) => p.urls))], names: [...new Set(per.flatMap((p) => p.names))], short: PLACE_LISTS.filter((f, i) => !got[i]) };
  }
  function placeIn(box, [off, rat, ca, caR, caA]) {
    const urls = [], names = new Set(), grid = (a, b, st) => { const out = []; for (let i = Math.floor(a / st + 1e-9); i * st < b; i++) out.push(i); return out; };
    for (const [d, ix] of [["official", off], ["ratings", rat]]) {
      if (!ix || !ix.squares) continue;
      urls.push(`data/${d}/index.json`);
      for (const i of grid(box[0], box[2], 0.5)) for (const j of grid(box[1], box[3], 0.5)) { const k = `${i * 0.5}_${j * 0.5}`; if (ix.squares[k]) urls.push(`data/${d}/${k}.json`); }
    }
    const zones = zonesIn(box), covered = (lat, lon) => zones.some((z) => lat >= z.box[0] && lat <= z.box[2] && lon >= z.box[1] && lon <= z.box[3]);
    if (ca && ca.chunks) {
      const dLa = ca.chunkLat || 1, dLo = ca.chunkLon || 1.2;
      for (const i of grid(box[0], box[2], dLa)) for (const j of grid(box[1], box[3], dLo)) {
        const s = Math.max(box[0], i * dLa), n = Math.min(box[2], (i + 1) * dLa), w = Math.max(box[1], j * dLo), e = Math.min(box[3], (j + 1) * dLo);
        let out = false;
        for (let a = 0; a <= 8 && !out; a++) for (let b = 0; b <= 8 && !out; b++) out = !covered(s + ((n - s) * a) / 8, w + ((e - w) * b) / 8);
        const id = `${i * dLa}_${(j * dLo).toFixed(1)}`;
        if (!out || !ca.chunks[id]) continue;
        const pv = (ca.provinces || []).find((p) => (p.chunks || []).includes(id));
        if (pv) names.add(pv.name);
        urls.push(`ca/c/${id}.json`);
        if (caR && (caR.chunks || []).includes(id)) urls.push("ca/r/index.json", `ca/r/${id}.json`);
        if (caA && (caA.chunks || []).includes(id)) urls.push("ca/a/index.json", `ca/a/${id}.json`);
      }
    }
    return { urls, names: [...names] };
  }
  // What each sport adds to a saved area (alex 2026-10-27: offline maps for every sport, 3D too): Skiing's routes,
  // forecast and slope terrain (winter.js), Hunting's zones, seasons and the picture layers that are on (hunting.js),
  // Fishing's waters, rules and stocking (fishing.js), Moto's gas and camping lists (dataUrls above), and with "3D map"
  // ticked the 3D map's heights, plus last winter's photos in Skiing (map3d.js). An area remembers its sport, 3D and
  // hunting layers, so Finish and Delete work on the same files whatever sport is on later.
  const SPORTS = ["ski", "hunt", "fish", "moto", "hike"];
  const sportNow = () => SPORTS.find((s) => document.body.classList.contains("sport-" + s)) || "mtb";
  const sportOf = (a) => a.sport || (a.ski ? "ski" : "mtb");   // areas saved before 2026-10-27 only had "ski"
  const ICON = { mtb: "🚵", ski: "⛷", hunt: "🦌", fish: "🎣", moto: "🏍", hike: "🥾" };
  // The sport's line drawing (line-icons.js), not the colour emoji: no emoji in the app (alex 2026-11-25).
  const sportIcon = (sp) => { const svg = window.tfLine ? window.tfLine(ICON[sp] || ICON.mtb, 16) : ""; return /^<svg/.test(svg) ? svg + " " : ""; };
  const WHAT = {
    mtb: "the map, trails and forest roads",
    ski: "the map, ski routes, huts, the avalanche forecast, snow stations and slope angles",
    hunt: "the map, hunting zones, seasons, draws and the hunting layers you have on",
    fish: "the map, the lakes and rivers with their fish, rules, stocking, boat launches and hidden spots",
    moto: "the map, roads and tracks (to plan and re-route a ride with no signal), gas, camping and hot springs",
    hike: "the map, hiking trails and their heights (to plan a hike with no signal), trailheads and huts",
  };
  // base: the map style the area is saved on. On Satellite (not Skiing, whose photos are Winter's), our own summer
  // satellite photos too (index.html tfBackup; Esri's can't be kept), so Satellite still shows with no signal.
  const PHOTO_MAX = 12000;   // ~100 MB at most: past that, the photos stop a zoom earlier
  // back: the deepest photo zoom an area saved (its entry's "back"), so its files are known again without asking the
  // network (Delete with no signal); none given for a new save, which works it out (tfBackup.plan).
  // boxes: a saved route's own (placeFiles). list: only naming a saved area's files (Delete), so nothing is loaded for it.
  // Skiing's far-view winter photos (map3d.js tfHasWide, Canada and Japan) for the ground far off in 3D: zooms 3 to 10 of the
  // area and 0.5 degrees north and south, 0.7 east and west of it, as the apps keep (NativeOffline). Without them the land
  // past the saved square was plain grey with no signal (alex 2026-12-28, Niseko). About 70 to 100 photos, 7 KB each, and
  // the list of squares that have one. Empty with an older map3d.js, or when the list didn't come.
  async function farPhotos(b) {
    if (!window.tfHasWide) return { data: [], tiles: [] };
    const X = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z), Y = (lat, z) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z), at = [];
    for (let z = 3; z <= 10; z++) for (let x = X(b[1] - 0.7, z); x <= X(b[3] + 0.7, z); x++) for (let y = Y(b[2] + 0.5, z); y <= Y(b[0] - 0.5, z); y++) at.push(window.tfHasWide(z, x, y));
    const tiles = (await Promise.all(at).catch(() => [])).filter(Boolean);
    return { data: tiles.length ? [FAR_LIST] : [], tiles };
  }
  const FAR_LIST = "https://trailfinder-wide-0.pages.dev/trail-finder-wide/wide.json";
  async function extras(box, sport, d3, huntLayers, dz, base, back, boxes, list) {
    const parts = [];
    const B = window.tfBackup;
    if (back && B && B.urls) {
      const tiles = await B.urls(box, back).catch(() => []);
      if (tiles.length) parts.push({ data: [], tiles, back: tiles.length, hi: back });
    } else if (back === undefined && /^sat/.test(base || "") && sport !== "ski" && B && B.plan) {
      const p = await B.plan(box, PHOTO_MAX).catch(() => ({ hi: 0, urls: [] }));
      if (p.urls.length) parts.push({ data: [], tiles: p.urls, back: p.urls.length, hi: p.hi });
    }
    // Hunting's and Fishing's files load with their sport (winter.js): an area saved there, deleted from MTB, needs them.
    if ((sport === "hunt" || sport === "fish" || sport === "hike") && window.tfLoadSport) await window.tfLoadSport(sport).catch(() => {});
    if (sport === "hike" && window.tfHikeOffline) parts.push(await window.tfHikeOffline(box).catch(() => ({ data: [], tiles: [] })));
    // (its list of squares first: an area finished from another sport, or right after the app opens, went without its routes)
    const short = [];   // lists that didn't come: the area isn't finished without what they name
    if (sport === "ski" && !list && window.tfSkiOfflineReady && !(await window.tfSkiOfflineReady().catch(() => false))) short.push("data/ski-canada/index.json");
    if (sport === "ski" && window.tfSkiOffline) parts.push(window.tfSkiOffline(box));
    if (sport === "ski" && window.tfCamperOffline) parts.push(await window.tfCamperOffline(box).catch(() => ({ data: [], tiles: [] })));
    if (sport === "hunt" && window.tfHuntOffline) parts.push(window.tfHuntOffline(box, huntLayers));
    if (sport === "fish" && window.tfFishOffline) parts.push(window.tfFishOffline(box));
    // First Nation land (index.html, fn-land.js): the outline files of the provinces the area touches, in every sport
    // that shows the row (Hunting saves its own outlines). None outside Canada.
    if (sport !== "hunt" && window.tfFnOffline) parts.push(window.tfFnOffline(box));
    // A ride's parks, reserves and closures (its Riding access card, so a closed place still leads with it): Hunting's outlines.
    if (sport === "moto" && !list && window.tfLoadSport) {
      await window.tfLoadSport("hunt").catch(() => {});
      if (window.tfHuntOffline) parts.push({ data: window.tfHuntOffline(box, []).data.filter((u) => /\/areas(-\w+)?\.json$/.test(u)), tiles: [] });
    }
    const place = list ? { urls: [], names: [], short: [] } : await placeFiles(box, boxes);
    short.push(...place.short);
    parts.push({ data: [...moreUrls(box, sport, !!back || parts.some((p) => p.back)), ...place.urls.map(siteUrl)], tiles: [] });
    const d = d3 && window.tf3dOffline ? await window.tf3dOffline(box, sport, dz).catch(() => null) : null;
    if (d && sport === "ski") {
      const f = await farPhotos(box);
      d.tiles.push(...f.tiles); d.data.push(...f.data); d.photos += f.tiles.length; d.far = f.tiles.length;
    }
    if (d) parts.push(d);
    return { data: [...new Set(parts.flatMap((p) => p.data))], tiles: [...new Set(parts.flatMap((p) => p.tiles))], place, short: short.map(siteUrl),
      hunt: parts.find((p) => p.layers) || null, d3: d, back: (parts.find((p) => p.back) || {}).back || 0, backHi: (parts.find((p) => p.back) || {}).hi || 0 };
  }
  // Rough sizes for the estimate: one tile of each kind.
  const tileKB = (u, jp) => (/mapterhorn/.test(u) ? DEM_KB(/mapterhorn\.com\/15\//.test(u) ? 15 : 14, jp) : /trailfinder-sharp/.test(u) ? 5 : /elevation-tiles/.test(u) ? 60 : /trail-finder-wi(nter|de)/.test(u) ? 7 : /photos\.trailfinderapp\.ca/.test(u) ? PHOTO_KB : 30);
  const PHOTO_KB = 5, STYLE_B = 4.5e6;   // our own photos; the map style with its fonts, saved with every area
  const baseNow = () => (document.getElementById("basemap") || {}).value || "";
  const D3_KEY = "tf-offline-3d";
  const want3d = () => { try { return localStorage.getItem(D3_KEY) !== "0"; } catch { return true; } };
  const viewBox = () => { const b = map.getBounds().pad(0.1);   // a margin, as the vector map draws a little past the screen
    return [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()].map((v) => +v.toFixed(5)); };
  let drawn = null;   // [south, west, north, east] of a square drawn on the map, saved instead of the screen
  const areaBox = () => drawn || viewBox();

  // ---------- panel ----------
  const css = document.createElement("style");
  css.textContent = `
.offline-card { position: absolute; z-index: 1001; left: 56px; top: 12px; width: min(340px, calc(100% - 68px)); max-height: calc(100% - 40px); overflow-y: auto; box-sizing: border-box;
  background: var(--panel); color: var(--fg); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,.22); padding: 12px 14px; font-size: .88rem; }
.offline-card h2 { margin: 0 0 4px; font-size: 1rem; display: flex; justify-content: space-between; align-items: center; }
.offline-card h2 button { font: inherit; border: 0; background: none; color: var(--muted); cursor: pointer; font-size: 1.1rem; padding: 0 4px; }
.offline-card p { margin: 6px 0; }
.offline-card .muted { color: var(--muted); font-size: .8rem; }
.offline-card input { width: 100%; box-sizing: border-box; font: inherit; padding: 7px 9px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--fg); margin: 4px 0 8px; }
.offline-card .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.offline-card .bar { height: 12px; border-radius: 6px; background: var(--line); overflow: hidden; margin: 8px 0 4px; }
.offline-card .bar i { display: block; height: 100%; width: 0; background: var(--accent); transition: width .2s; }
.offline-card .off-state { margin: 10px 0 4px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--chip); }
.offline-card .off-state > b { display: block; font-size: 1.05rem; }
.offline-card .off-state p { margin: 4px 0 0; }
.offline-card .off-state .row { margin-top: 8px; }
.offline-card .off-state.ok { background: #e3f4ea; border-color: #1f8a4c; color: #0f4d2a; }
.offline-card .off-state.bad { background: #fdf0dc; border-color: #c27309; color: #6b3d00; }
.offline-card .off-state.ok .bar, .offline-card .off-state.bad .bar { display: none; }
.offline-card li .ok { display: block; color: var(--ink-ok, #1f8a4c); font-size: .8rem; font-weight: 600; }
.off-frame .box-bar .btn.primary { flex: 1.8; }
.off-frame .box-bar [data-sq-big] { padding-left: 6px; padding-right: 6px; }
.off-frame .box-tip.too-big { color: var(--err, #c0392b); font-weight: 600; }
.off-frame .box-tip.less { color: var(--ink-warn, #b54708); font-weight: 600; }
.offline-card ul { list-style: none; margin: 8px 0 0; padding: 0; border-top: 1px solid var(--line); }
.offline-card li { display: flex; gap: 8px; align-items: center; padding: 7px 0; border-bottom: 1px solid var(--line); }
.offline-card li div { flex: 1; min-width: 0; }
/* three buttons go under the name: beside it, a phone showed "W…" for Whistler in French */
.offline-card li.many { flex-wrap: wrap; }
.offline-card li.many div { flex-basis: 100%; }
.offline-card li b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.offline-card h3 { margin: 12px 0 0; font-size: .9rem; }
.offline-card li .warn { display: block; color: var(--ink-warn, #b45309); font-size: .8rem; font-weight: 600; }
.offline-card li button.del { color: var(--err, #c0392b); }
.offline-card li button { font: inherit; font-size: .8rem; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
.offline-card label.d3 { display: flex; gap: 8px; align-items: center; margin: 0 0 4px; cursor: pointer; }
.offline-card label.d3 input { width: auto; margin: 0; accent-color: var(--accent); }
.offline-card label.d3.home { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--line); }
.offline-card .linkish { font: inherit; border: 0; background: none; padding: 0; color: var(--accent); text-decoration: underline; cursor: pointer; }
.off-area-name span { position: absolute; left: 0; bottom: 4px; transform: translateX(-50%); white-space: nowrap; font: 700 13px var(--font-body, system-ui); color: #14804a;
  text-shadow: 0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff, 0 0 4px #fff; pointer-events: none; }
.map-tools #offlineBtn.on { background: var(--accent); border-color: var(--accent); color: var(--accent-fg, #fff); }`;
  document.head.append(css);
  const card = document.createElement("div");
  card.className = "offline-card";
  card.hidden = true;
  card.innerHTML = `<h2>Offline maps <button type="button" data-x aria-label="Close">✕</button></h2>
<p class="muted"><span data-what></span> <span data-skinote>Winter photos and ski routes come with an area saved in Skiing.</span></p>
<div data-new><input data-name maxlength="60" aria-label="Name for this area">
<label class="d3"><input type="checkbox" data-3d> <span data-3d-label>3D map too</span></label><p data-est></p>
<div class="row"><button class="btn primary" type="button" data-save>Save this area</button><button class="btn" type="button" data-draw>▭ Pick a square</button></div>
<p class="muted" data-needacct hidden>Saving needs a free account: you'll be asked to sign in first.</p>
<p class="muted" data-drawn hidden>Saving the square you picked. <button type="button" class="linkish" data-undraw>Use the screen instead</button></p>
<div class="off-state" data-state hidden><b data-st-head></b><div class="bar"><i></i></div><p data-prog></p><div class="row" data-st-acts></div></div></div>
<label class="d3 home"><input type="checkbox" data-home> <span>Keep my home area saved on Wi-Fi</span></label><p class="muted" data-home-text></p>
<div data-tut-slot></div><h3 data-saved-h hidden>Saved areas</h3><ul data-list></ul><p class="muted" data-use></p>`;
  document.querySelector(".mapwrap").append(card);
  L.DomEvent.disableClickPropagation(card);
  L.DomEvent.disableScrollPropagation(card);
  const $ = (s) => card.querySelector(s);
  const outlines = L.layerGroup();
  const drawnLayer = L.layerGroup();
  // Where the saved areas are (alex 2026-10-31, offline in airplane mode: "what regions did it save?"): each one's
  // edge as a green dashed line with its name, on the flat map and the 3D map, whenever there's no signal or
  // Offline maps is open. Outside the line, nothing was saved: the map there is only what the phone still had.
  const OUT_SRC = "tf-offline-areas", OUT_COLOR = "#14804a";
  const outlinesOn = () => !card.hidden || !navigator.onLine;
  function areaRing(a) {
    const [s, w, n, e] = a.box;
    return [[w, s], [e, s], [e, n], [w, n], [w, s]];
  }
  // One name line per spot (offline test 2026-12-18: the same square saved in two sports wrote both names on top of
  // each other): areas whose name would sit at the same place share one line, "✓ Saved: Home, Whistler".
  function labels(areas) {
    const at = new Map();
    for (const a of areas) {
      const lat = a.box[2], lon = (a.box[1] + a.box[3]) / 2, k = `${lat.toFixed(3)},${lon.toFixed(3)}`, l = at.get(k);
      if (l) { if (!l.names.includes(a.name)) l.names.push(a.name); l.missing = l.missing || !!a.missing; }
      else at.set(k, { lat, lon, names: [a.name], missing: !!a.missing });
    }
    return [...at.values()].map((l) => ({ ...l, text: `${l.missing ? "⚠" : "✓"} Saved: ${l.names.join(", ")}` }));
  }
  function outlineGeo() {
    const areas = outlinesOn() ? load() : [];
    return { type: "FeatureCollection", features: [
      ...areas.map((a) => ({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: areaRing(a) } })),
      ...labels(areas).map((l) => ({ type: "Feature", properties: { n: l.text }, geometry: { type: "Point", coordinates: [l.lon, l.lat] } })),
    ] };
  }
  function drawOutlines3d() {
    const gl = window.trailMap3d;
    if (!gl || !gl.style || !gl.style._loaded) return;
    try {
      const data = outlineGeo(), src = gl.getSource(OUT_SRC);
      if (src) { src.setData(data); return; }
      if (!data.features.length) return;   // nothing to show: the 3D map gets no extra layers at all
      gl.addSource(OUT_SRC, { type: "geojson", data });
      gl.addLayer({ id: "off-area-case", type: "line", source: OUT_SRC, filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": "#fff", "line-width": 6, "line-opacity": 0.85 } });
      gl.addLayer({ id: "off-area", type: "line", source: OUT_SRC, filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": OUT_COLOR, "line-width": 3, "line-dasharray": [2, 1.5] } });
      gl.addLayer({ id: "off-area-name", type: "symbol", source: OUT_SRC, filter: ["==", ["geometry-type"], "Point"],
        layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-anchor": "bottom", "text-offset": [0, -0.3], "text-allow-overlap": true },
        paint: { "text-color": OUT_COLOR, "text-halo-color": "#fff", "text-halo-width": 2 } });
    } catch {}
  }
  function drawOutlines() {
    outlines.clearLayers();
    if (outlinesOn()) {
      outlines.addTo(map);
      const areas = load();
      for (const a of areas) {
        const r = L.rectangle([[a.box[0], a.box[1]], [a.box[2], a.box[3]]], { color: "#fff", weight: 6, opacity: 0.85, fill: false, interactive: false }).addTo(outlines);
        L.rectangle(r.getBounds(), { color: OUT_COLOR, weight: 3, dashArray: "8 6", fill: false, interactive: false }).addTo(outlines);
      }
      for (const l of labels(areas)) L.marker([l.lat, l.lon], { interactive: false, keyboard: false,
        icon: L.divIcon({ className: "off-area-name", html: `<span>${esc(l.text)}</span>`, iconSize: [0, 0] }) }).addTo(outlines);
    } else outlines.remove();
    drawOutlines3d();
  }
  window.addEventListener("tf:map3d", (e) => {
    const gl = e.detail || window.trailMap3d;
    setTimeout(drawOutlines3d, 0);
    if (gl && !gl.tfOffOutlines) { gl.tfOffOutlines = true; gl.on("styledata", () => { if (gl === window.trailMap3d && !gl.getSource(OUT_SRC)) drawOutlines3d(); }); }
  });
  window.addEventListener("offline", drawOutlines);
  window.addEventListener("online", drawOutlines);
  setTimeout(drawOutlines, 0);

  let busy = null; // { stop: bool } while saving
  let homeNext = false;   // the next saveArea is the home area (homeCheck)
  let nextUp = null, gaveWay = false;   // nextUp: the save someone asked for, { name, box }, while the home area's own save stops for it
  const taken = () => nextUp || (busy && !busy.self);   // a save someone asked for is on: the home area's own never counts
  function open(on) {
    card.hidden = !on;
    btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on);
    if (on) {
      const A = window.tfAccount; $("[data-needacct]").hidden = !A || !A.require || !!(A.signedIn ? A.signedIn() : A.user || A.savedSession);
      $("[data-tut-slot]").innerHTML = window.tfTutorials && window.tfTutorials.button ? window.tfTutorials.button(["offline-maps", "offline-use"]) : "";
      drawnLayer.addTo(map); $("[data-name]").value = suggestName(); sportText(); renderList(); estimate(); homeText();
      if (!busy) $("[data-state]").hidden = true;
      setTimeout(autoFinish, 1500);
    } else { drawnLayer.remove(); setDrawn(null); sqMode(false); }
    drawOutlines();
  }
  btn.addEventListener("click", () => open(card.hidden));
  window.addEventListener("tf:account", (e) => { if (e.detail) $("[data-needacct]").hidden = true; });
  // The card's words follow the sport, so no bike words in Skiing, Hunting or Fishing.
  function sportText() {
    const s = sportNow();
    $("[data-what]").textContent = `Save the area on screen, or pick a square on the map, to use ${WHAT[s]} with no signal. With no signal, each saved area shows as a green dashed square on the map.` +
      (s === "ski" ? " Inside it the 3D map keeps last winter's photos, like online; the flat map uses the Sharp outdoor style." : " The map uses the Sharp outdoor style there. Saved on Satellite, it also keeps our own summer satellite photos (Esri's photos can't be saved).");
    $("[data-skinote]").hidden = s === "ski";
    $("[data-3d-label]").textContent = s === "ski" ? "3D map too (the mountains' shape and last winter's photos)" : "3D map too (the mountains' shape, with the saved map on them)";
    $("[data-3d]").checked = want3d();
  }
  $("[data-3d]").addEventListener("change", (e) => { try { localStorage.setItem(D3_KEY, e.target.checked ? "1" : "0"); } catch {} estimate(); });
  new MutationObserver(() => { if (!card.hidden) { sportText(); estimate(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  $("[data-x]").addEventListener("click", () => open(false));

  function suggestName() {
    const box = areaBox(), c = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
    const z = (window.tfZones || []).find((z) => c[0] >= z.box[0] && c[0] <= z.box[2] && c[1] >= z.box[1] && c[1] <= z.box[3]);
    if (z) return z.name;
    // In Japan (no trail zones there): the closest ski resort within 10 km, not only numbers (rehearsal 2026-12-23).
    const km = (r) => 111.2 * Math.hypot(r[2] - c[0], (r[3] - c[1]) * Math.cos(c[0] * Math.PI / 180));
    const near = inJp(box) && jpNames ? jpNames.map((r) => [r[0], km(r)]).sort((a, b) => a[1] - b[1])[0] : null;
    return near && near[1] <= 10 ? tr(`Area near ${near[0]}`) : tr(`Area near ${c[0].toFixed(3)}, ${c[1].toFixed(3)}`);
  }
  let jpNames = null, jpNamesP = null;
  function loadJpNames() {
    if (jpNamesP || !inJp(areaBox())) return;
    jpNamesP = fetch("data/jp-resorts.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((d) => {
      jpNames = d.resorts || [];
      const nm = $("[data-name]");
      if (!nm.dataset.typed && !taken()) nm.value = suggestName();
    }).catch(() => { jpNamesP = null; });
  }

  // data file URL -> bytes, from a HEAD request. The live site sends them compressed, with no size: those counted as 0, so
  // a Niseko area said about 26 MB and saved 50 (Japan trip rehearsal 2026-12-23). Such a file counts as the average one
  // (Whistler 44 files, 15.2 MB; Niseko 34, 11.8; Tremblant 31, 13.8).
  const DATA_B = 250e3, sizeOf = new Map();
  // The big files' own sizes in KB (2026-12-31): counted as an average one, a Hunting square at Whistler said 71 MB while
  // picking it, 137 on the next screen and 103 once saved (alex's test 2026-12-30). A rough size here only moves the "About".
  const BIG_KB = { "motor-closures": 4023, "hunting/areas": 2955, "hunting/leh": 1221, "hunting/zones": 821, "hunting/seasons-bc": 316, "hunting/draws": 263, "ski-heat": 1896, "sled-zones": 1673, "sled-parks": 1151,
    "ski-terrain": 687, "ski-japan-hw/hw": 410, closures: 301, avalanche: 208 };
  const headSize = (u) => {
    const big = BIG_KB[(/\/data\/(.+)\.json$/.exec(u) || [])[1]] || (/\/ca\/c\//.test(u) ? 1700 : 0);
    if (big) return big * 1e3;
    if (!sizeOf.has(u)) sizeOf.set(u, fetch(u, { method: "HEAD" }).then((r) => (r.ok ? +r.headers.get("content-length") || DATA_B : 0)).catch(() => 0));
    return sizeOf.get(u);
  };
  // What a save of this box comes to: the same number while picking the square and on the card after (alex 2026-12-30).
  async function sizeUp(box, sport, d3, base) {
    const dz = detailFor(box, sport, d3), x = await extras(box, sport, d3, undefined, dz, base), jp = inJp(box);
    const data = (await Promise.all([...new Set([...dataUrls(box), ...x.data])].map(headSize))).reduce((a, b) => a + b, 0);
    return { dz, x, bytes: countTiles(tileRanges(box, 0, MAX_Z)) * MAP_KB(jp) * 1e3 + data + STYLE_B + x.tiles.reduce((n, u) => n + tileKB(u, jp), 0) * 1e3 };
  }
  let estToken = 0;
  async function estimate() {
    if (card.hidden || taken()) return;
    loadJpNames();
    const box = areaBox(), tiles = countTiles(tileRanges(box, 0, MAX_Z)), my = ++estToken;
    const save = $("[data-save]"), est = $("[data-est]");
    if (tiles > MAX_TILES) {
      save.disabled = true;
      est.textContent = drawn ? `That square is too big: it needs ${tiles.toLocaleString()} map tiles, and the limit is ${MAX_TILES.toLocaleString()} (about one big valley). Draw a smaller one.` : `This view is too big for one save (${tiles.toLocaleString()} map tiles, the limit is ${MAX_TILES.toLocaleString()}, about one big valley). Tap ▭ Pick a square: it starts at the biggest size allowed.`;
      return;
    }
    save.disabled = !navigator.onLine;
    const zones = zonesIn(box);
    est.textContent = `${tiles.toLocaleString()} map tiles${zones.length ? " plus trails and roads for " + zones.map((z) => z.name).join(", ") : ""}…`;
    const sport = sportNow(), d3on = $("[data-3d]").checked, { dz, x, bytes } = await sizeUp(box, sport, d3on, baseNow());
    if (my !== estToken) return;
    const areas = zones.map((z) => z.name).concat(x.place.names);
    const jp = inJp(box), d = x.d3;
    const kind = { ski: " Skiing: ski routes, the avalanche forecast, snow stations and the terrain for slope angles.",
      hunt: ` Hunting: zones, seasons and draws${x.hunt && x.hunt.label.length ? ` and ${x.hunt.label.join(", ")}` : " (turn on a hunting layer to save it too)"}.`,
      fish: " Fishing: the waters, fish, rules, stocking, launches and hidden spots, and the terrain for Route to a spot.",
      moto: " Moto: gas, camping, hot springs and ferries." }[sport] || "";
    est.textContent = `About ${mb(bytes)}: ${tiles.toLocaleString()} map tiles` +
      (areas.length ? ` plus ${sport === "mtb" ? "trails and forest roads" : "trails, roads and tracks"} for ${areas.join(", ")}.` : sport === "ski" ? "." : kind ? ". This area is outside the trail data region, so trails and roads aren't saved." : ". This area is outside the trail data region, so only the map is saved.") + kind +
      (d ? ` 3D: ${d.heights.toLocaleString()} terrain tiles${d.photos ? ` and ${d.photos.toLocaleString()} winter photos` : ""} (about ${mb(d.tiles.reduce((n, u) => n + tileKB(u, jp), 0) * 1e3)}), ${dz >= 15 ? "full detail" : `bigger than recommended, so less detail: ${lessDetail(dz, sport)}`}.` : "") +
      (x.back ? ` Satellite: ${x.back.toLocaleString()} of our own summer photos for no signal (${x.back * PHOTO_KB * 1e3 < 1e6 ? "under 1 MB" : "about " + mb(x.back * PHOTO_KB * 1e3)}).` : "") +
      (navigator.onLine ? "" : " You're offline: connect to save it.");
  }
  map.on("moveend", () => { if (!card.hidden && !taken()) { estimate(); if (!$("[data-name]").dataset.typed) $("[data-name]").value = suggestName(); } });
  $("[data-name]").addEventListener("input", (e) => { e.target.dataset.typed = "1"; });

  // Areas saved in 3D with less detail than now fits them (before 2026-11-21 every save stopped at 12 m heights and
  // the plain Winter photos; alex's airplane-mode video 2026-11-21: blurry snow up close): the detail they can get, or 0.
  // Full detail fetches only the closer files: the saved ones are skipped.
  // Not for a route's corridor (boxes): sized by its whole rectangle, it would fetch far more than the corridor.
  const upTo = (a) => { if (!a.d3 || a.missing || a.boxes || !navigator.onLine) return 0; const z = detailFor(a.box, sportOf(a), true); return z > (+a.dz || 12) ? z : 0; };
  async function renderList() {
    const areas = load();
    drawOutlines();
    $("[data-saved-h]").hidden = !areas.length;
    $("[data-list]").innerHTML = areas.map((a) => { const up = upTo(a); return `<li><div><b>${sportIcon(sportOf(a))}${esc(a.name)}</b><span class="muted">${a.d3 ? "3D · " : ""}${mb(a.bytes)} · ${new Date(a.at).toLocaleDateString()}</span>${busy && a.name === savingName ? `<span class="muted">Saving now…</span>` : a.missing ? `<span class="warn">⚠ Not finished: ${files(a.missing)} missing${a.missingUrls ? ` (${whatsMissing(a.missingUrls)})` : ""}</span>` : `<span class="ok">✓ Works with no signal</span>`}${a.d3 && (+a.dz || 12) < 15 && !(busy && a.name === savingName) ? `<span class="muted" style="display:block">${esc(lessDetail(+a.dz || 12, sportOf(a)).replace(/^h/, "H"))}</span>` : ""}</div>
${a.missing && !(busy && a.name === savingName) ? `<button type="button" data-finish="${a.id}">Try again</button>` : up && !taken() ? `<button type="button" data-up="${a.id}">${up >= 15 ? "Full detail" : "More detail"}</button>` : ""}<button type="button" data-show="${a.id}">Show</button><button type="button" class="del" data-del="${a.id}">Delete</button></li>`; }).join("");
    $("[data-list]").querySelectorAll("li").forEach((li) => li.classList.toggle("many", li.querySelectorAll(":scope > button").length > 2));
    const use = $("[data-use]");
    use.textContent = "";
    if (navigator.storage && navigator.storage.estimate) {
      const s = await navigator.storage.estimate().catch(() => null);
      if (s && s.quota) use.textContent = window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? `The app is using ${mb(s.usage)} of about ${mb(s.quota)} the phone lets it use (the phone's estimate).` : `This site is using ${mb(s.usage)} of the ${mb(s.quota)} your browser allows it.`;
    }
  }
  // Under the area's own lines: why Delete waits (a save is using the same saved files).
  function delNote(b) {
    const col = b.closest("li") && b.closest("li").firstElementChild;
    for (const o of $("[data-list]").querySelectorAll(".off-delnote")) if (!col || !col.contains(o)) o.remove();   // one note, never on two rows
    let note = col && col.querySelector(".off-delnote");
    if (col && !note) { note = document.createElement("span"); note.className = "warn off-delnote"; note.setAttribute("role", "status"); note.style.display = "block"; col.append(note); }
    if (note) note.textContent = tr("Stop the save above first (or wait until it says Saved), then delete this one.");
  }
  $("[data-list]").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const areas = load(), a = areas.find((x) => x.id === (b.dataset.show || b.dataset.del || b.dataset.finish || b.dataset.up));
    if (!a) return;
    // Show means the map: the card goes, and on a phone the sheet goes down (alex 2026-12-30, Niseko in airplane mode: the
    // card stayed over the area just shown). Not while a save runs: its progress is on the card.
    if (b.dataset.show) { if (!busy) open(false); if (window.tfSnapTo) window.tfSnapTo("peek"); map.fitBounds([[a.box[0], a.box[1]], [a.box[2], a.box[3]]]); }
    else if (b.dataset.up) { if (taken() || !upTo(a)) return; map.fitBounds([[a.box[0], a.box[1]], [a.box[2], a.box[3]]]); saveArea(a.box, a.name, a.id, a.boxes, false, upTo(a)); }
    else if (b.dataset.finish) { map.fitBounds([[a.box[0], a.box[1]], [a.box[2], a.box[3]]]); saveArea(a.box, a.name, a.id, a.boxes); }
    // While a save runs, Delete waited silently (alex 2026-12-18, Japan test: "I try to click delete on the one already
    // downloaded and it does nothing"): the cache is shared with the save in progress (the home area's Wi-Fi save too,
    // which shows above with its own Stop), so it says why instead.
    else if (busy) delNote(b);
    else if (confirm(a.home ? `Delete the saved map of ${a.name}? Keep my home area saved on Wi-Fi turns off.` : `Delete the saved map of ${a.name}?`)) { if (a.home) homeSet(false); b.disabled = true; await remove(a, areas); renderList(); estimate(); tell(a.name); }   // tell: native-offline.js drops its copy too
  });

  // ---------- saving ----------
  // The style's own URLs: its tile sources (via their TileJSON), sprites and the fonts for labels.
  async function styleParts(cache) {
    const style = await getJson(cache, STYLE);
    const sources = [], extra = [], tjUrls = [];
    for (const s of Object.values(style.sources || {})) {
      if (s.type !== "vector" && s.type !== "raster") continue;
      let tj = s;
      if (s.url) tj = await getJson(cache, s.url);
      const tmpl = tj.tiles && tj.tiles[0];
      if (tmpl) sources.push({ tmpl, minz: tj.minzoom || 0, maxz: Math.min(tj.maxzoom == null ? MAX_Z : tj.maxzoom, MAX_Z) });
    }
    tjUrls.push(...Object.values(style.sources || {}).map((s) => s.url).filter(Boolean));
    const sprites = typeof style.sprite === "string" ? [style.sprite] : (style.sprite || []).map((s) => s.url);
    sprites.forEach((s) => ["", "@2x"].forEach((r) => extra.push(`${s}${r}.json`, `${s}${r}.png`)));
    const stacks = new Set();
    (style.layers || []).forEach((l) => { const f = l.layout && l.layout["text-font"]; if (Array.isArray(f) && f.every((x) => typeof x === "string")) stacks.add(f.join(",")); });
    if (style.glyphs) stacks.forEach((f) => GLYPH_RANGES.forEach((r) => extra.push(new URL(style.glyphs.replace("{fontstack}", f).replace("{range}", r)).href)));
    return { sources, extra, tj: tjUrls };
  }
  // The OpenFreeMap addresses the saved areas use, for sw.js with no signal (ofmElsewhere there): each week's map has its
  // own address, and the 3D map asks for another copy than the style's. tj: the TileJSON addresses saved.
  const OFM_SAVED = "https://tiles.openfreemap.org/tf-saved";
  let ofmChain = Promise.resolve();   // one at a time: two at once could each write over the other's addresses
  const ofmSaved = (tjNow) => (ofmChain = ofmChain.then(() => ofmSave(tjNow)));
  async function ofmSave(tjNow) {
    try {
      const cache = await store();
      const old = (await cache.match(OFM_SAVED).then((r) => (r ? r.json() : null)).catch(() => null)) || {};
      const next = { tiles: [...new Set(load().flatMap((a) => (a.sources || []).map((x) => x.tmpl)).filter((t) => /\.pbf$/.test(t)))],
        tj: [...new Set([...(old.tj || []), ...(tjNow || [])])] };
      if (!next.tiles.length || JSON.stringify(old) === JSON.stringify(next)) return;
      await cache.put(OFM_SAVED, new Response(JSON.stringify(next), { headers: { "content-type": "application/json" } }));
    } catch {}
  }
  // Areas saved before 2026-11-27 get the list once the app has settled.
  setTimeout(() => { if (load().length) ofmSaved(); }, 16000);
  async function getJson(cache, url) {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    await cache.put(url, res.clone());
    return res.json();
  }
  // Fetch and keep a list of URLs, a few at a time, skipping ones already saved. Returns the bytes saved and the
  // URLs that still failed after 3 quick tries.
  // A file's size from its header, without reading it: reading every file back (and keeping a second copy of each
  // download for that) put thousands of map tiles through the phone's memory during a save (2026-11-09, the usage
  // page's crashes on Hunting's Saved tab, where Offline maps is). Only a file without the header is read back.
  const sizeOfRes = (r) => +r.headers.get("content-length") || 0;
  // A file no server has (404) is never missing: a zone may not have every kind of file.
  // Signal lost during a save: up to 10 s for it to come back, then the rest counts as missing at once (the save picks up
  // where it left off with signal: autoFinish). Before 2026-12-25 every file left was asked for three times all the same,
  // and the bar climbed to 95% with nothing coming, for minutes.
  async function noSignal() { for (let i = 0; i < 20 && !navigator.onLine && !busy.stop && !busy.cut; i++) await wait(500); if (!navigator.onLine) busy.cut = true; return !navigator.onLine; }
  async function fetchAll(cache, urls, onDone) {
    let i = 0, bytes = 0;
    const failed = [];
    async function worker() {
      while (i < urls.length && !busy.stop) {
        const u = urls[i++];
        let res = await cache.match(u), gone = false, size = res ? sizeOfRes(res) : 0;
        if (!res) {
          for (let tries = 0; tries < 3 && !res && !busy.stop; tries++) {
            if (!navigator.onLine && await noSignal()) break;
            try {
              const cut = busy.ac ? { signal: busy.ac.signal } : {};   // the home area's own save: its files on the way stop when it gives way
              const r = await (/\.webp\?r=\d+$|\/(blocks|sharp|wide|sharp-r2|sharp-canada)\.json$/.test(u) ? fetch(u, { ...cut, cache: "no-cache" }) : fetch(u, cut));   // (a rebuilt photo itself, never sw.js's earlier one: orOlder; the lists of photos: today's)
              if (r.ok) { size = sizeOfRes(r); await cache.put(u, r); res = r; continue; }
              if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) { gone = true; break; }   // not there: asking again won't help
            }
            catch {}
            if (!busy.stop) await wait(800 * (tries + 1));   // dropped connection or a busy server (429, 5xx): give it a moment
          }
        }
        // A file that doesn't exist (404: no winter photo, no fine heights or no map tile there) has nothing to save, so
        // it never counts as missing; before 2026-10-30 only the 3D ones were let off, and an area could stay
        // "Not finished" for good over a file no server has.
        let got = 0;
        if (res) { got = size || await cache.match(u).then((m) => (m ? m.blob() : null)).then((b) => (b ? b.size : 0), () => 0); bytes += got; }
        else if (!gone) failed.push(u);
        if (onDone) onDone(got, !res && !gone);
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker));
    return { bytes, failed };
  }
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // Files that failed get a few more rounds, slower each time, before the save gives up on them.
  const RETRY_WAIT = [3000, 10000, 30000];
  async function retryFailed(cache, failed, onWait) {
    let bytes = 0;
    for (let r = 0; r < RETRY_WAIT.length && failed.length && !busy.stop && navigator.onLine; r++) {
      onWait(failed.length, RETRY_WAIT[r], r);
      for (let ms = 0; ms < RETRY_WAIT[r] && !busy.stop; ms += 250) await wait(250);   // Stop, or a save someone asked for, isn't kept waiting
      if (busy.stop) break;
      const got = await fetchAll(cache, failed);
      bytes += got.bytes; failed = got.failed;
    }
    return { bytes, failed };
  }

  $("[data-save]").addEventListener("click", () => saveArea(areaBox(), $("[data-name]").value.trim() || suggestName()));

  // ---------- the square to save ----------
  // alex 2026-10-30: "hard to draw a square". No more dragging one out with the map frozen (which didn't work at all
  // on the 3D map): the same square as Find's (index.html's .box-frame) shows up at once in the middle of the map, with
  // big round corners to drag. One finger anywhere else still moves and zooms the map under it, 2D or 3D, the bar
  // says how big the square is as it changes, and ✓ Save this square starts saving it.
  const frame = document.createElement("div");
  frame.className = "box-frame off-frame"; frame.hidden = true;
  frame.innerHTML = `<div class="box-sq">${["nw", "ne", "sw", "se"].map((c) => `<button type="button" class="box-h" data-c="${c}" aria-label="Drag this corner to change the square"><i></i></button>`).join("")}</div>
    <div class="box-bar" role="group" aria-label="Square to save"><span class="box-tip" data-sq-tip>Move the map, or drag a corner</span><button type="button" class="btn" data-sq-big aria-pressed="false">Bigger</button><button type="button" class="btn" data-sq-x>Cancel</button><button type="button" class="btn primary" data-sq-go>✓ Save this square</button></div>`;
  document.querySelector(".mapwrap").append(frame);
  L.DomEvent.disableClickPropagation(frame.querySelector(".box-bar"));
  const sq = frame.querySelector(".box-sq"), sqPos = { l: 0, t: 0, r: 0, b: 0 }, sqTip = frame.querySelector("[data-sq-tip]"), sqGo = frame.querySelector("[data-sq-go]");
  const sqBig = frame.querySelector("[data-sq-big]");
  const styleSq = () => Object.assign(sq.style, { left: sqPos.l + "px", top: sqPos.t + "px", width: sqPos.r - sqPos.l + "px", height: sqPos.b - sqPos.t + "px" });
  // The square never gets bigger than one save can hold (alex 2026-10-31: "make so the square can't be bigger"):
  // dragging a corner out stops at the limit, and zooming the map out shrinks the square on screen so it keeps
  // covering no more ground than allowed. anchor: the point that stays put ([x, y] on screen).
  // Since 2026-11-21 the limit is the recommended size (BUDGET at full detail, with "3D map too" ticked), or with
  // Bigger on, MAX_TILES as before.
  const SQ_MIN = 70;
  let atMax = false, bigger = false;
  const sqOver = () => {   // how far over the limit the square is (1 = right at it)
    const box = sqBox(), n = countTiles(tileRanges(box, 0, MAX_Z)) / MAX_TILES, d3 = $("[data-3d]").checked;
    if (!d3) return n;
    return bigger ? Math.max(n, sizeAt(box, 12, sportNow(), true) / BIG_MAX) : Math.max(n, sizeAt(box, 15, sportNow(), true) / BUDGET);
  };
  function fitSq(anchor) {
    atMax = false;
    for (let i = 0; i < 8; i++) {
      const n = sqOver();
      if (n <= 1) break;
      atMax = true;
      const w = sqPos.r - sqPos.l, h = sqPos.b - sqPos.t;
      if (w <= SQ_MIN + 1 && h <= SQ_MIN + 1) break;   // as small as it goes: zoom in to save
      const f = Math.max(Math.sqrt(1 / n) * 0.985, SQ_MIN / Math.max(w, h)), [ax, ay] = anchor;
      sqPos.l = ax - (ax - sqPos.l) * f; sqPos.r = ax + (sqPos.r - ax) * f;
      sqPos.t = ay - (ay - sqPos.t) * f; sqPos.b = ay + (sqPos.b - ay) * f;
    }
    styleSq();
  }
  const sqMid = () => [(sqPos.l + sqPos.r) / 2, (sqPos.t + sqPos.b) / 2];
  const phone = () => matchMedia("(max-width: 760px)").matches;
  // The free part of the map: below the buttons at the top, above the bar (and on phones, the sheet).
  function freeArea() {
    const wrap = frame.getBoundingClientRect();
    const tools = Math.max(0, ...[".map-tools", ".leaflet-top.leaflet-left", ".leaflet-top.leaflet-right"].map((q) => document.querySelector(q)).filter((el) => el && el.offsetHeight).map((el) => el.getBoundingClientRect().bottom));
    const bar = frame.querySelector(".box-bar").getBoundingClientRect();
    const top = phone() ? Math.max(24, tools - wrap.top + 12) : 24;
    const bottom = (bar.height ? bar.top : wrap.bottom - 90) - wrap.top - 16;
    return { w: wrap.width, top, bottom: Math.max(top + 120, bottom) };
  }
  let sqShrunk = false;   // made smaller by zooming out: it grows back (to its first size at most) when zooming in
  const sqSide = () => { const a = freeArea(); return Math.min(a.w - 64, a.bottom - a.top - 24, 460); };
  // A square to start from (tfOffline.pickBox): the map is fitted to it and the square drawn on it.
  let pendingBox = null, replaceNext = null;
  function startSq() {
    if (pendingBox) {
      const b = pendingBox, a = freeArea(), wrap = frame.getBoundingClientRect(), gl = gl3d();
      pendingBox = null;
      const pad = { top: a.top + 16, bottom: Math.max(16, wrap.height - a.bottom + 16), left: 36, right: 36 };
      let pts;
      if (gl) {
        gl.fitBounds([[b[1], b[0]], [b[3], b[2]]], { padding: pad, animate: false, pitch: gl.getPitch() });
        const m = gl.getContainer().getBoundingClientRect();
        pts = [[b[1], b[2]], [b[3], b[2]], [b[1], b[0]], [b[3], b[0]]].map((ll) => gl.project(ll)).map((p) => [p.x + m.left - wrap.left, p.y + m.top - wrap.top]);
      } else {
        map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { paddingTopLeft: [pad.left, pad.top], paddingBottomRight: [pad.right, pad.bottom], animate: false });
        const m = map.getContainer().getBoundingClientRect();
        pts = [[b[2], b[1]], [b[2], b[3]], [b[0], b[1]], [b[0], b[3]]].map((ll) => map.latLngToContainerPoint(ll)).map((p) => [p.x + m.left - wrap.left, p.y + m.top - wrap.top]);
      }
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      Object.assign(sqPos, { l: Math.max(4, Math.min(...xs)), r: Math.min(a.w - 4, Math.max(...xs)), t: Math.max(a.top, Math.min(...ys)), b: Math.min(a.bottom, Math.max(...ys)) });
      fitSq(sqMid());
      sqShrunk = false;
      sqSize();
      return;
    }
    const a = freeArea(), side = sqSide();
    const cx = a.w / 2, cy = (a.top + a.bottom) / 2;
    Object.assign(sqPos, { l: cx - side / 2, r: cx + side / 2, t: cy - side / 2, b: cy + side / 2 });
    fitSq([cx, cy]);
    sqShrunk = atMax;
    sqSize();
  }
  const gl3d = () => (map.getContainer().classList.contains("is3d") && window.trailMap3d) || null;
  // The square on the ground: its corners and the middle of each side, from the 3D map when it's on (a tilted view
  // makes the square a wider box on the ground), else the flat map.
  function sqBox() {
    const wrap = frame.getBoundingClientRect(), { l, t, r, b } = sqPos, mx = (l + r) / 2, my = (t + b) / 2;
    const pts = [[l, t], [r, t], [l, b], [r, b], [mx, t], [mx, b], [l, my], [r, my]], gl = gl3d();
    const el = gl ? gl.getContainer() : map.getContainer(), m = el.getBoundingClientRect(), ox = wrap.left - m.left, oy = wrap.top - m.top;
    const lls = pts.map(([x, y]) => (gl ? gl.unproject([x + ox, y + oy]) : map.containerPointToLatLng([x + ox, y + oy])));
    const lat = lls.map((p) => p.lat), lon = lls.map((p) => p.lng);
    return [Math.min(...lat), Math.min(...lon), Math.max(...lat), Math.max(...lon)].map((v) => +v.toFixed(5));
  }
  let sizeQueued = false;
  // The size of the whole save (sizeUp) takes a moment (its lists): worked out once the square has been still for a third
  // of a second. While it moves, the heights and photos of the square now plus what the last whole one had besides.
  // No size within 2 s (weak signal, or none): the square's own heights and photos alone, never a wait without end.
  let sqLate = false, sqLateT = 0;
  let sqRest = null, sqT = 0;   // sqRest: { k: what it was worked out for, more: bytes besides sizeAt }
  function sqWhole(box, sport, d3, dz) {
    const base = baseNow(), k = [box, sport, d3, base].join();
    if (sqRest && sqRest.k === k) return;
    clearTimeout(sqT);
    sqT = setTimeout(async () => {
      const w = await sizeUp(box, sport, d3, base).catch(() => null);
      if (!w || frame.hidden || [sqBox(), sportNow(), $("[data-3d]").checked, baseNow()].join() !== k) return;
      sqRest = { k, more: w.bytes - sizeAt(box, dz, sport, d3) };
      sqSize();
    }, 350);
  }
  function sqSize() {
    if (sizeQueued || frame.hidden) return;
    sizeQueued = true;
    requestAnimationFrame(() => {
      sizeQueued = false;
      if (!cornerDrag) {   // zoomed out: the square shrinks to stay within the limit; zoomed back in, it grows again
        const [cx, cy] = sqMid(), w0 = sqPos.r - sqPos.l, h0 = sqPos.b - sqPos.t;
        if (sqShrunk) { const side = sqSide(), f = Math.max(1, side / Math.max(w0, h0)); Object.assign(sqPos, { l: cx - (w0 * f) / 2, r: cx + (w0 * f) / 2, t: cy - (h0 * f) / 2, b: cy + (h0 * f) / 2 }); }
        fitSq([cx, cy]);
        sqShrunk = atMax || (sqShrunk && Math.max(sqPos.r - sqPos.l, sqPos.b - sqPos.t) < sqSide() - 1);
      }
      const box = sqBox(), tiles = countTiles(tileRanges(box, 0, MAX_Z)), big = tiles > MAX_TILES;
      const sport = sportNow(), d3 = $("[data-3d]").checked, dz = detailFor(box, sport, d3), size = sqRest || sqLate || !navigator.onLine ? mb(sizeAt(box, dz, sport, d3) + (sqRest ? sqRest.more : 0)) : "";
      if (!size && !big && !sqLateT) sqLateT = setTimeout(() => { sqLate = true; sqSize(); }, 2000);
      if (!big && navigator.onLine) sqWhole(box, sport, d3, dz);
      const about = size.replace(/^u/, "U").replace(/^(\d)/, "About $1");
      sqTip.classList.toggle("too-big", big);
      sqBig.hidden = !d3;
      sqTip.textContent = !size && !big ? "Working out the size…" : big ? "Zoom in to save: from this far out, even the smallest square is too much"
        : !d3 ? (atMax ? `Biggest square allowed (${size.replace(/^(\d)/, "about $1")})` : `${about}. Move the map, or drag a corner`)
        : dz < 15 ? `${about}. Bigger than recommended, so less detail: ${lessDetail(dz, sport)}`
        : atMax && !bigger ? `Recommended size, full detail (${size.replace(/^(\d)/, "about $1")}). Bigger saves more ground with less detail`
        : atMax ? `Biggest square allowed (${size.replace(/^(\d)/, "about $1")})`
        : `${about}, full detail. Move the map, or drag a corner`;
      if (size && bigger && !big && !atMax && dz >= 15) sqTip.textContent = `${about}, full detail. Zoom out or drag a corner for more ground`;
      sqTip.classList.toggle("less", !big && d3 && dz < 15);
      sqGo.disabled = big || !navigator.onLine;
    });
  }
  let sqHid = false;   // the card went away for the square
  function sqMode(on) {
    if (frame.hidden === !on) return;
    frame.hidden = !on;
    document.body.classList.toggle("box-on", on);
    if (on ? !taken() : sqHid) card.hidden = sqHid = on;   // out of the way while picking, back when done
    const gl = window.trailMap3d;
    if (on) { bigger = false; sqBig.setAttribute("aria-pressed", "false"); sqBig.textContent = "Bigger"; }
    if (on) { map.on("move", sqSize); if (gl) gl.on("move", sqSize); requestAnimationFrame(() => requestAnimationFrame(startSq)); }
    else { map.off("move", sqSize); if (gl) gl.off("move", sqSize); }
  }
  // Corners: one finger drags the corner; the map doesn't move meanwhile.
  let cornerDrag = null;
  frame.querySelectorAll(".box-h").forEach((h) => {
    h.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      h.setPointerCapture(e.pointerId);
      cornerDrag = { c: h.dataset.c, x0: e.clientX, y0: e.clientY, p0: { ...sqPos } };
      sq.classList.add("moving");
    });
    h.addEventListener("pointermove", (e) => {
      if (!cornerDrag) return;
      const a = freeArea(), dx = e.clientX - cornerDrag.x0, dy = e.clientY - cornerDrag.y0, p = cornerDrag.p0, MIN = 70;
      const minTop = Math.min(a.top, p.t) - 40;
      if (cornerDrag.c[1] === "w") sqPos.l = Math.max(4, Math.min(p.r - MIN, p.l + dx)); else sqPos.r = Math.min(a.w - 4, Math.max(p.l + MIN, p.r + dx));
      if (cornerDrag.c[0] === "n") sqPos.t = Math.max(minTop, Math.min(p.b - MIN, p.t + dy)); else sqPos.b = Math.min(Math.max(a.bottom - 4, p.b), Math.max(p.t + MIN, p.b + dy));
      // the opposite corner stays put while the dragged one stops at the limit
      fitSq([cornerDrag.c[1] === "w" ? sqPos.r : sqPos.l, cornerDrag.c[0] === "n" ? sqPos.b : sqPos.t]);
      sqShrunk = false;
      sqSize();
    });
    const end = () => { cornerDrag = null; sq.classList.remove("moving"); };
    h.addEventListener("pointerup", end); h.addEventListener("pointercancel", end);
    h.addEventListener("click", (e) => e.stopPropagation());
  });
  frame.querySelector("[data-sq-x]").addEventListener("click", () => sqMode(false));
  // Bigger: the square may pass the recommended size (it grows to fill the screen, up to one big valley), with less
  // detail up close; tapped again, back to the recommended size.
  sqBig.addEventListener("click", () => {
    bigger = !bigger;
    sqBig.setAttribute("aria-pressed", String(bigger));
    sqBig.classList.toggle("primary", false);
    sqBig.textContent = bigger ? "Smaller" : "Bigger";
    sqShrunk = true;   // sqSize grows it back toward the full screen square, then fits it to the new limit
    sqSize();
  });
  sqGo.addEventListener("click", () => {
    const b = sqBox();
    sqMode(false);
    setDrawn(b);
    saveArea(b, $("[data-name]").value.trim() || suggestName());
  });
  // Escape (and Android's Back, native.js) closes the square to pick, then the card itself: Back on the card put the
  // Android app away (side-by-side test 2026-11-22).
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!frame.hidden) { sqMode(false); return; }
    if (card.hidden || e.defaultPrevented || (e.target.closest && e.target.closest("input, select, textarea"))) return;
    // Only when it's the top thing open: one Escape (one Back) closes one thing.
    const lm = document.getElementById("layersMenu"), about = document.getElementById("about");
    if (document.querySelector("dialog[open]") || (lm && !lm.hidden) || (about && !about.hidden) || document.querySelector(".detail-open")) return;
    open(false);
    e.preventDefault();
  });
  window.addEventListener("resize", () => { if (!frame.hidden) startSq(); });
  function setDrawn(b) {
    drawn = b;
    drawnLayer.clearLayers();
    if (b) L.rectangle([[b[0], b[1]], [b[2], b[3]]], { color: "#1f6f4a", weight: 2, fillOpacity: 0.08, interactive: false }).addTo(drawnLayer);
    $("[data-drawn]").hidden = !b;
    $("[data-save]").textContent = b ? "Save this square" : "Save this area";
    const nm = $("[data-name]");
    if (!nm.dataset.typed) nm.value = suggestName();
    estimate();
  }
  $("[data-draw]").addEventListener("click", () => sqMode(true));
  $("[data-undraw]").addEventListener("click", () => setDrawn(null));

  // ---------- how the save is going ----------
  // alex 2026-10-30: "hard to tell when it saved or not". One box under the buttons says it in big words: Saving
  // with a progress bar, then a green "Saved: works with no signal" or an orange "Not saved yet" with Try again.
  // Files that still don't come are tried again on their own: when the signal comes back, each time Offline maps
  // opens, and once more a couple of minutes after a save that missed some.
  const files = (n) => `${n.toLocaleString()} file${n === 1 ? "" : "s"}`;
  const KINDS = [[/mapterhorn|elevation-tiles/, "3D heights"], [/trail-finder-wi(nter|de)/, "winter photos"], [/trail-finder-summer/, "satellite photos"], [/openfreemap\.org\/(?!styles|fonts|sprites)/, "map tiles"],
    [/\/(data|ca)\/.*\.json/, "trail data"], [/unpkg\.com|openfreemap|\/vendor\//, "map style"]];
  const whatsMissing = (urls) => [...new Set(urls.map((u) => (KINDS.find(([re]) => re.test(u)) || [0, "other files"])[1]))].join(", ");
  function showState(kind, head, text, pct, acts) {
    const st = $("[data-state]");
    st.hidden = false;
    st.className = "off-state" + (kind ? " " + kind : "");
    $("[data-st-head]").textContent = head;
    $("[data-prog]").textContent = text;
    if (pct != null) st.querySelector(".bar i").style.width = pct + "%";
    $("[data-st-acts]").innerHTML = acts || "";
  }
  $("[data-st-acts]").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.stop != null) { if (nextUp) nextUp.stop = true; else if (busy) busy.stop = true; b.disabled = true; b.textContent = "Stopping…"; }
    else if (b.dataset.retry) { const a = load().find((x) => x.id === b.dataset.retry); if (a) saveArea(a.box, a.name, a.id, a.boxes); }
  });
  // Where each save stands, for other scripts (cabin-trip.js: "Save the trip offline"): "saving", "saved" or "missing".
  let savingName = null;
  const statusOf = (name) => {
    if (nextUp && nextUp.name === name) return { state: "saving", pct: 0, box: nextUp.box };
    if (busy && savingName === name) return { state: "saving", pct: busy.pct || 0, box: busy.box };
    const a = load().find((x) => x.name === name);
    return a ? { state: a.missing ? "missing" : "saved", missing: a.missing || 0, at: a.at, box: a.box } : null;
  };
  const tell = (name) => window.dispatchEvent(new CustomEvent("tf:offline", { detail: { name, ...statusOf(name) } }));
  // Finish areas that are missing files, one at a time, with no tap. Each area gets a few of these per visit, so a
  // file no server will ever send doesn't make the app ask for it all day.
  const autoTries = new Map();
  async function autoFinish() {
    if (busy && busy.home) { autoLater(60000); return; }   // after the home area's own save
    if (busy || nextUp || !navigator.onLine) return;
    const a = load().find((x) => (x.missing || needsRing(x)) && !x.home && (autoTries.get(x.id) || 0) < 3);   // the home area: on Wi-Fi only (homeCheck)
    if (!a) return;
    autoTries.set(a.id, (autoTries.get(a.id) || 0) + 1);
    await saveArea(a.box, a.name, a.id, a.boxes, true);
  }
  // Skiing 3D areas saved before 2026-10-31 lack the blurry winter photos around them (map3d.js tf3dOffline): fetched
  // once quietly with signal, like a missing file (only what isn't saved yet is downloaded).
  const needsRing = (x) => x.d3 && sportOf(x) === "ski" && !x.ring;
  let autoTimer = 0;
  const autoLater = (ms) => { clearTimeout(autoTimer); autoTimer = setTimeout(autoFinish, ms); };
  window.addEventListener("online", () => autoLater(3000));
  if (load().some((a) => a.missing || needsRing(a))) autoLater(20000);   // left unfinished last time: try again once the page has settled
  // Map library files moved from unpkg.com to the site's own vendor/ folder (2026-11-11, security check: no code from
  // outside servers). Areas saved before keep only the old copies, so the new ones are added once, quietly, with signal.
  const libsTopUp = async () => {
    if (!load().length || !navigator.onLine || !window.caches) return;
    try { const cache = await store(); for (const u of LIBS) if (!(await cache.match(u))) { const r = await fetch(u); if (r.ok) await cache.put(u, r); } } catch {}
  };
  // Areas saved before 2026-12-25 lack the small files above (MORE, placeFiles) and could keep a lost data file unnoticed:
  // added once, quietly, with signal (the home area on Wi-Fi, as its own save).
  async function moreTopUp() {
    for (const a of load().filter((x) => !x.more && !x.missing)) {
      if (busy || !navigator.onLine) return;
      if (a.home && !(await onWifi())) continue;
      const x = await extras(a.box, sportOf(a), false, a.huntLayers, 12, a.base, +a.back || 0, a.boxes).catch(() => null);
      if (!x || x.short.length || busy) return;
      const cache = await store().catch(() => null);
      if (!cache) return;
      let ok = true;
      for (const u of new Set([...dataUrls(a.box), ...x.data])) {
        if (busy) return;
        if (await cache.match(u)) continue;
        try { const r = await fetch(u); if (r.ok) await cache.put(u, r); else if (r.status !== 404) ok = false; } catch { ok = false; }
      }
      const areas = load(), now = areas.find((y) => y.id === a.id);
      if (ok && now) { now.more = 1; now.place = x.place.urls; save(areas); }
    }
  }
  // Skiing 3D areas saved before 2026-12-29 lack the far-view winter photos (farPhotos): added once, quietly, with signal
  // (under 1 MB; the home area on Wi-Fi), so a Japan area saved for a trip has them without being saved again.
  let farRun = null;   // one at a time: the signal back while the first still runs would fetch them all twice
  const farTopUp = () => farRun || (farRun = farAdd().finally(() => { farRun = null; }));
  async function farAdd() {
    for (const a of load().filter((x) => x.d3 && sportOf(x) === "ski" && !x.far && !x.missing)) {
      if (busy || !navigator.onLine) return;
      if (a.home && !(await onWifi())) continue;
      const f = await farPhotos(a.box), cache = f.tiles.length ? await store().catch(() => null) : null;
      if (!cache) continue;
      let ok = true, bytes = 0, i = 0;
      const put = [], urls = [...f.data, ...f.tiles];
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (ok && i < urls.length) {
          const u = urls[i++];
          if (busy || !navigator.onLine || !load().some((y) => y.id === a.id)) { ok = false; return; }
          if (await cache.match(u)) continue;
          try { const r = await fetch(u); if (r.ok) { bytes += sizeOfRes(r); put.push(u); await cache.put(u, r); } else if (r.status !== 404) ok = false; } catch { ok = false; }
        }
      }));
      const areas = load(), now = areas.find((y) => y.id === a.id);
      // Deleted meanwhile: what this put there goes too, but for what another area keeps.
      if (!now && put.length) { const keep = new Set(await window.tfOfflineUrls().catch(() => put)); for (const u of put) if (!keep.has(u)) await cache.delete(u); continue; }
      if (ok && now) { now.far = 1; now.bytes = (+now.bytes || 0) + bytes; save(areas); }
    }
  }
  const topUp = () => libsTopUp().then(moreTopUp).then(farTopUp).catch(() => {});
  setTimeout(topUp, 25000);
  window.addEventListener("online", () => setTimeout(topUp, 5000));

  // Leaving the app while a save runs (alex 2026-11-21): the phone may pause it, and closing the app stops it. A
  // notification on the phone itself (no server) says so a few seconds after the app goes to the background, and is
  // taken back if the app comes back first. Only when notifications are already allowed: it never asks for them.
  const CAP = window.Capacitor;
  const LN = CAP && CAP.isNativePlatform && CAP.isNativePlatform() && (!CAP.isPluginAvailable || CAP.isPluginAvailable("LocalNotifications"))
    ? (CAP.registerPlugin ? CAP.registerPlugin("LocalNotifications") : (CAP.Plugins || {}).LocalNotifications) : null;
  const LEFT_ID = 734115;
  // Keeps the save going while you switch to another app: Android shows a "Saving offline map" notification meanwhile,
  // iPhone gives the extra time it allows a finishing task (TrailGps.keepGoing, app builds from 2026-11-21; older ones
  // say no and nothing changes).
  const GPS = CAP && CAP.isNativePlatform && CAP.isNativePlatform() && (!CAP.isPluginAvailable || CAP.isPluginAvailable("TrailGps"))
    ? (CAP.registerPlugin ? CAP.registerPlugin("TrailGps") : (CAP.Plugins || {}).TrailGps) : null;
  let keptPct = -1, keptOk = false;   // keptOk: this app build has keepGoing (Android then shows its own notification)
  function keepGoing(on, name, pct) {
    if (!GPS || !GPS.keepGoing || (on && busy && busy.home)) return;
    if (on && keptPct >= 0 && pct - keptPct < 5 && pct < 100) return;   // the notification moves in 5% steps
    keptPct = on ? pct : -1;
    try { GPS.keepGoing(on ? { on, title: tr("Saving offline map"), text: `${name}: ${pct}%` } : { on }).then((r) => { if (on) keptOk = !!(r && r.running); }, () => {}); } catch {}
  }
  // A page reloaded mid-save (an update, a crash) has no save running: nothing kept going for it.
  if (GPS && GPS.keepGoing) try { GPS.keepGoing({ on: false }).catch(() => {}); } catch {}
  const tr = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);
  function leftNotice(on) {
    if (!LN) return;
    try {
      if (!on) { LN.cancel({ notifications: [{ id: LEFT_ID }] }).catch(() => {}); return; }
      if (keptOk && CAP.getPlatform && CAP.getPlatform() === "android") return;   // it keeps going there, with its own notification
      LN.checkPermissions().then((p) => {
        if (!p || p.display !== "granted" || !busy) return;
        return LN.schedule({ notifications: [{ id: LEFT_ID, title: tr("Offline map not finished"),
          body: `${nextUp ? nextUp.name : savingName || ""}: ${tr("the save may pause while Trail Finder isn't open. Open the app to finish it.")}`,
          schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }] });
      }).catch(() => {});
    } catch {}
  }
  document.addEventListener("visibilitychange", () => {
    if (!taken()) return;
    leftNotice(document.hidden);
    if (!document.hidden && busy && busy.wake) busy.wake();   // the phone drops the screen lock when the app is left
  });

  const needAccount = () => (window.tfAccount && window.tfAccount.require ? window.tfAccount.require("Saving maps for no signal needs a free account. Sign in or create one, and the save starts right after.") : Promise.resolve(true));
  // Save (or finish saving) an area. Anything downloaded goes in the list, even when the save is stopped or some
  // files never come, so it can always be finished or deleted from there. auto: a try no one tapped (autoFinish).
  async function saveArea(box, name, id, boxes, auto, wantDz) {
    const self = homeNext; homeNext = false;   // self: started by homeCheck, not by a tap (Full detail on the home area's own row is one)
    if (nextUp || (busy && (!busy.self || auto))) return;
    // A new save needs an account (alex 2026-11-04). Finishing an area already saved never asks, and saved areas
    // always work with no signal, signed in or not.
    if (!auto && !id && !(await needAccount())) return;
    // A home area saving by itself (homeCheck) gives way to any other save: it stops (it's finished later, on Wi-Fi).
    // Until 2026-12-31 the first line turned the new save away first, with no word: Niseko, tapped while the home area
    // was saving, was never saved.
    // What was asked for, as it stood at the tap: the sport or the map can change while the home area stops.
    const asked = { sport: sportNow(), base: baseNow(), d3: $("[data-3d]").checked, replace: replaceNext === name };
    if (!self && (!auto || asked.replace)) replaceNext = null;
    for (;;) {
      if (nextUp || (busy && (!busy.self || auto))) return;
      if (busy) {
        const up = nextUp = { name, box, stop: false };
        gaveWay = busy.gave = busy.stop = true;
        if (busy.ac) busy.ac.abort();
        $("[data-save]").disabled = true;
        showState("", `Saving ${name}…`, "Getting the map style…", 0, `<button class="btn" type="button" data-stop>Stop</button>`);
        tell(name);
        while (busy && !up.stop) await wait(50);   // under a second: its files on the way are cut short
        nextUp = null;
        if (up.stop) { $("[data-state]").hidden = true; gaveWay = false; homeTried = 0; homeLater(60000); tell(name); renderList(); estimate(); return; }
      }
      if (!removing) break;
      await removing;   // files an area being deleted shares with this one; then look again
    }
    // home: the home area, saved by itself on Wi-Fi (homeCheck below): no screen kept on, no notification, no toast.
    const home = self || !!(id && (load().find((x) => x.id === id) || {}).home);
    busy = { stop: false, pct: 0, box, replace: !home && asked.replace, home, self, ac: self && window.AbortController ? new AbortController() : null };
    savingName = name;
    if (!self) $("[data-save]").disabled = true;
    const stop = `<button class="btn" type="button" data-stop>Stop</button>`;
    showState("", `Saving ${name}…`, "Getting the map style…", 0, stop);
    tell(name);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    // The screen stays on while saving: a phone that locks itself pauses the save.
    let lock = null;
    const wake = async () => { try { if (navigator.wakeLock && (!lock || lock.released)) lock = await navigator.wakeLock.request("screen"); } catch {} };
    if (!home) { await wake(); if (busy) busy.wake = wake; }
    let sources = null, bytes = 0, failed = [];
    const old0 = id && load().find((x) => x.id === id), sport = old0 ? sportOf(old0) : asked.sport, d3 = old0 ? !!old0.d3 : home ? want3d() : asked.d3;
    const dz = wantDz || (old0 ? +old0.dz || 12 : detailFor(box, sport, d3));
    const ext = await extras(box, sport, d3, old0 ? old0.huntLayers : undefined, dz, old0 && old0.base ? old0.base : asked.base, old0 && old0.back ? old0.back : undefined, boxes), huntLayers = ext.hunt ? ext.hunt.layers : undefined;
    // partial: while the save runs (alex 2026-11-21, "can the app continue to download an offline map if you quit the
    // app?"): the area is in the list from the start as not finished, so a save cut short by leaving or closing the
    // app is picked up by itself the next time it opens (autoFinish), instead of vanishing from the list.
    const isNew = !id;
    let runBytes = 0;   // bytes saved so far, file by file (for the list while it saves)
    const record = (partial) => {
      if (!sources) return;
      if (partial && busy.replace) return;   // a cabin trip's new square: the old save stays listed until this one is in
      // An upgrade to more detail (wantDz): the saved map already works offline, so it stays as it was until the closer
      // files are all in; one cut short is just tapped again.
      if (wantDz && (partial || failed.length || busy.stop)) return;
      const areas = load(), old = areas.find((x) => x.id === id);
      const entry = { id: id || Date.now().toString(36), name, box, sources, bytes: partial ? Math.max(bytes, runBytes) : bytes, at: wantDz && old && old.at ? old.at : Date.now(), sport, ski: sport === "ski", d3, ...(d3 ? { dz, dz0: old ? +old.dz0 || +old.dz || 12 : dz } : {}), ring: 1, ...(ext.d3 && ext.d3.far ? { far: 1 } : {}), more: 1, place: [...new Set([...((old && old.place) || []), ...ext.place.urls])], base: old && old.base ? old.base : asked.base, ...(huntLayers ? { huntLayers } : {}), ...(boxes ? { boxes } : {}), ...(home ? { home: 1 } : {}), ...(ext.backHi ? { back: ext.backHi } : {}) };
      if (old) { delete old.missing; delete old.missingUrls; }
      if (failed.length || busy.stop || partial) { entry.missing = Math.max(1, failed.length + busy.left); if (failed.length) entry.missingUrls = failed.slice(0, 20); }
      if (old) Object.assign(old, entry); else areas.push(entry);
      id = entry.id;
      save(areas);
    };
    let ok = false;
    try {
      const cache = await store();
      const parts = await styleParts(cache);
      sources = parts.sources;
      const tiles = sources.flatMap((s) => [...tileUrls(s, box, boxes)]);
      const data = [...new Set([...dataUrls(box), ...ext.data])];
      const total = tiles.length + data.length + parts.extra.length + LIBS.length + ext.tiles.length;
      let done = 0, lost = 0, shown = 0;   // lost: files that didn't come (they never count as saved in the bar)
      busy.left = total;
      record(true);
      await ofmSaved(parts.tj);
      keepGoing(true, name, 0);
      const tick = (size, miss) => {
        runBytes += size || 0;
        done++; if (miss) lost++;
        busy.left = total - done; busy.pct = Math.floor((100 * (done - lost)) / total);
        if (done % 250 === 0) record(true);
        if (busy.pct === shown && done < total) return;
        shown = busy.pct;
        if (busy.gave) return;   // the card already shows the save it stopped for
        keepGoing(true, name, busy.pct);
        showState("", `Saving ${name}… ${busy.pct}%`, `${(done - lost).toLocaleString()} of ${total.toLocaleString()} files. Keep the app open until it says Saved.`, busy.pct, stop);
      };
      for (const [urls] of [[[...LIBS, ...parts.extra]], [data], [tiles], [ext.tiles]]) {
        const got = await fetchAll(cache, urls, tick);
        bytes += got.bytes; failed.push(...got.failed);
      }
      if (failed.length && !busy.stop) {
        const got = await retryFailed(cache, failed, (n, ms, r) => showState("", `Almost there: ${files(n)} to go`,
          `${n === 1 ? "It hasn't" : "They haven't"} come yet. Trying again in ${ms / 1000} s (${r + 1} of ${RETRY_WAIT.length})…`, 99, stop));
        bytes += got.bytes; failed = got.failed;
      }
      failed.push(...ext.short);
      if (busy.stop) { record(); throw new Error("Stopped"); }
      busy.left = 0;
      record();
      if (failed.length) throw new Error("missing");
      ok = true;
      if (!auto && window.tfHappy) window.tfHappy("offline area");   // a save they started, not a retry on its own
      showState("ok", "✓ Saved: works with no signal", `${name} (${mb(bytes)}) is on this ${phone() ? "phone" : "device"}. Tap Show below to see it on the map.`, 100);
      if (auto && !home && card.hidden && window.tfToast) window.tfToast(`✓ ${name} finished saving: it works with no signal now.`);
    } catch (e) {
      const retry = sources && id ? `<button class="btn primary" type="button" data-retry="${esc(id)}">Try again now</button>` : "";
      if (busy.gave) { /* the save it stopped for has the card */ }
      else if (e.message === "Stopped") showState("bad", "Not saved yet: stopped", `Tap Try again to pick up where it left off, or Delete ${name} below.`, null, retry);
      else if (failed.length) showState("bad", `⚠ Not saved yet: ${files(failed.length)} missing`, `Missing: ${whatsMissing(failed)}. The rest is saved. It tries again by itself when you have signal.`, null, retry);
      else {
        const full = e && (e.name === "QuotaExceededError" || /quota|storage|space/i.test(e.message || ""));
        showState("bad", "⚠ Not saved", full ? "The phone's storage is full. Free some space or pick a smaller area, then try again." : `${sources ? "The save stopped" : "Couldn't reach the map"}. Try again with signal.`, null, retry);
        // A new area that failed outright (storage full, say) leaves no half entry to be retried on its own.
        if (isNew && id) { save(load().filter((x) => x.id !== id)); id = undefined; }
      }
    }
    // A cabin trip saved again with a new square: the old save under its name goes once the new one is in the list,
    // finished or not (its tiles the new one shares stay).
    if (busy.replace && id) for (;;) { const areas = load(), o = areas.find((x) => x.name === name && x.id !== id); if (!o) break; await remove(o, areas).catch(() => {}); if (load().includes(o) || load().some((x) => x.id === o.id)) break; }
    if (sources) await ofmSaved();
    if (lock) lock.release().catch(() => {});
    leftNotice(false);
    keepGoing(false);
    busy = null; savingName = null;
    if (drawn && !home) setDrawn(null);   // the square is in the list now (Try again uses its own box)
    tell(name);
    renderList(); estimate();
    const again = !ok && id && (!navigator.onLine || (autoTries.get(id) || 0) < 3);
    if (again && navigator.onLine) autoLater(120000);
    if (!home && gaveWay && !again) { gaveWay = false; homeTried = 0; homeLater(10000); }   // the home area it stopped is finished now, after this one's own tries
    return ok;
  }

  // Save a given box straight away (alex, from Outmap: "save offline" on a saved route or a riding area, no square to
  // draw). The box gets a margin; too big for one save, the card opens on it and says so.
  window.tfOffline = {
    dataUrls,   // for the phone test (MTB bug hunt P4)
    farTopUp, urlsOf,   // for the phone test (offlineFarCheck)
    sqBox, sizeUp,   // for offline-files-test.mjs
    // { state: "saving" | "saved" | "missing", pct, missing, at } for the area saved under this name, or null.
    // A "tf:offline" event on window ({ detail: { name, state, ... } }) says each time it changes.
    status: statusOf,
    saveBox(box, name) {
      const latM = (box[2] - box[0]) * 0.15 + 0.004, lonM = (box[3] - box[1]) * 0.15 + 0.006;
      const b = [box[0] - latM, box[1] - lonM, box[2] + latM, box[3] + lonM].map((v) => +v.toFixed(5));
      if (card.hidden) open(true);
      map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { animate: false });
      setDrawn(b);
      const nm = $("[data-name]");
      nm.value = name; nm.dataset.typed = "1";
      if (countTiles(tileRanges(b, 0, MAX_Z)) <= MAX_TILES && navigator.onLine) saveArea(b, name);
    },
    // The square to save, ready to change before saving (alex 2026-11-11, cabin trips: "make the user chose the area he
    // wants to save"): starts on box with a margin, the corners drag, the bar says the size, ✓ Save this square saves
    // it under name. replace: a save already under that name is swapped for the new one once it's done.
    pickBox(box, name, opts) {
      const ex = opts && opts.exact, latM = ex ? 0 : (box[2] - box[0]) * 0.15 + 0.004, lonM = ex ? 0 : (box[3] - box[1]) * 0.15 + 0.006;
      pendingBox = [box[0] - latM, box[1] - lonM, box[2] + latM, box[3] + lonM].map((v) => +v.toFixed(5));
      replaceNext = opts && opts.replace ? name : null;
      if (card.hidden) open(true);
      const nm = $("[data-name]");
      nm.value = name; nm.dataset.typed = "1";
      if (!frame.hidden) startSq(); else sqMode(true);
    },
    // A route and the land either side of it (moto.js: a long ride, where a box around it would be far too big).
    // line: [[lat, lon], ...]. Narrower when the corridor would pass the tile limit. Returns false when it's still too big.
    saveCorridor(line, name) {
      if (!line || line.length < 2) return false;
      let boxes = null;
      for (const km of [5, 3, 1.5]) {
        boxes = [];
        const dy = km / 111, step = km * 0.8;
        let run = Infinity, prev = null;
        for (const p of line) {
          if (prev) run += map.distance(prev, p) / 1000;
          prev = p;
          if (run < step) continue;
          run = 0;
          const dx = km / (111 * Math.cos((p[0] * Math.PI) / 180));
          boxes.push([p[0] - dy, p[1] - dx, p[0] + dy, p[1] + dx].map((v) => +v.toFixed(5)));
        }
        const e = line[line.length - 1], dx = km / (111 * Math.cos((e[0] * Math.PI) / 180));
        boxes.push([e[0] - dy, e[1] - dx, e[0] + dy, e[1] + dx].map((v) => +v.toFixed(5)));
        if (corridorCount(boxes) <= MAX_TILES) break;
        boxes = null;
      }
      if (!boxes) return false;
      const box = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
      if (card.hidden) open(true);
      map.fitBounds([[box[0], box[1]], [box[2], box[3]]], { animate: false });
      const nm = $("[data-name]");
      nm.value = name; nm.dataset.typed = "1";
      if (navigator.onLine) saveArea(box, name, undefined, boxes);
      return true;
    },
  };

  // Delete an area's tiles, except ones another saved area also covers. With no areas left, empty the cache.
  let removing = null;   // a delete under way: a save waits for it
  const remove = (a, areas) => { const p = removeNow(a, areas), q = p.catch(() => {}).then(() => { if (removing === q) removing = null; }); removing = q; return p; };
  async function removeNow(a, areas) {
    const rest = areas.filter((x) => x !== a);
    save(rest);
    if (window.tfLoadSport) await window.tfLoadSport("hunt").catch(() => {});
    const hunts = window.tfHuntOfflineUrls ? window.tfHuntOfflineUrls() : [];   // Hunting's own saved layers share the cache
    if (!rest.length && !hunts.length) { await storeClear(); return; }
    const keep = new Set([...(await Promise.all(rest.map(urlsOf))).flat(), ...hunts]);
    const cache = await store();
    const drop = (await urlsOf(a)).filter((u) => !keep.has(u));
    // Sharpened photos saved before a rebuild sit under an earlier ?r= (SHARP_REV in map3d.js).
    for (const u of drop.slice()) { const m = /^(.+\.webp\?r=)(\d+)$/.exec(u); for (let r = m ? +m[2] - 1 : 0; r > 0; r--) drop.push(m[1] + r); }
    await ofmSaved();
    for (let i = 0; i < drop.length; i += 50) await Promise.all(drop.slice(i, i + 50).map((u) => cache.delete(u)));
  }

  // Every file an area saved, except the sports' data files (small and shared by every area). Its trail squares are the
  // ones on its own entry (place): nothing to ask the network for, so Delete doesn't wait on a weak signal.
  async function urlsOf(x) {
    const k = await extras(x.box, sportOf(x), x.d3, x.huntLayers, +x.dz || 12, x.base, +x.back || 0, x.boxes, true);
    return [...x.sources.flatMap((s) => [...tileUrls(s, x.box, x.boxes)]), ...dataUrls(x.box), ...(x.place || []).map(siteUrl), ...k.tiles];
  }
  // hunting.js keeps these when it deletes one of its own saves.
  window.tfOfflineUrls = async () => (await Promise.all(load().map(urlsOf))).flat();


  // ---------- the home area, saved by itself on Wi-Fi (alex 2026-11-29, weak signal plan step 2) ----------
  // The square around the place the map is opened most (where the map is looking a little after the app opens, not the
  // phone's location: no permission), saved with the same rules as a save by hand (the sport and 3D choice of the
  // moment, the Sharp outdoor map, never Esri's photos), only on Wi-Fi or a wired connection, and kept fresh every two
  // weeks. Native 3D gets its copy as for any area (native-offline.js). On by default; the switch in Offline maps turns
  // it off, and so does deleting the home area. "Use this view" there picks it by hand instead.
  const OPENS = "tf-home-opens", HOME_OFF = "tf-home-off", HOME_PIN = "tf-home-pin", HOME_SEEN = "tf-home-told";
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} };
  const homeOn = () => lsGet(HOME_OFF) !== "1";
  function homeSet(on) { lsSet(HOME_OFF, on ? null : "1"); if (!on && busy && busy.home) busy.stop = true; homeText(); if (on) homeLater(5000); }
  const CELL_LAT = 0.1, CELL_LON = 0.15, DAY = 864e5;
  const cellOf = (lat, lon) => Math.floor(lat / CELL_LAT) + "," + Math.floor(lon / CELL_LON);
  const opens = () => { try { return JSON.parse(lsGet(OPENS)) || {}; } catch { return {}; } };
  function noteOpen() {
    const gl = gl3d(), z = gl ? gl.getZoom() + 1 : map.getZoom();   // the 3D map counts zooms one lower
    if (z < 9) return;   // a whole-province view: not a place
    const c = gl ? gl.getCenter() : map.getCenter(), k = cellOf(c.lat, c.lng), o = opens(), now = Date.now();
    for (const [key, v] of Object.entries(o)) if (now - v[1] > 60 * DAY) delete o[key];   // the last two months
    o[k] = [(o[k] ? o[k][0] : 0) + 1, now];
    const keep = Object.entries(o).sort((a, b) => b[1][0] - a[1][0]).slice(0, 30);
    lsSet(OPENS, JSON.stringify(Object.fromEntries(keep)));
  }
  // Where home is: picked by hand, or the place opened most (3 times at least), as [lat, lon]. n: its opens (pin: Infinity).
  const pinned = () => { try { const p = JSON.parse(lsGet(HOME_PIN)); return Array.isArray(p) && p.length === 2 ? p : null; } catch { return null; } };
  const mid = (k) => { const [i, j] = k.split(",").map(Number); return [(i + 0.5) * CELL_LAT, (j + 0.5) * CELL_LON]; };
  function homeAt() {
    const p = pinned();
    if (p) return Object.assign(p, { n: Infinity });
    const best = Object.entries(opens()).sort((a, b) => b[1][0] - a[1][0] || b[1][1] - a[1][1])[0];
    if (!best || best[1][0] < 3) return null;
    return Object.assign(mid(best[0]), { n: best[1][0] });
  }
  // Opens inside a box (the home area saved now): home moves only when the new place leads it clearly, so two places
  // opened about as often don't swap the saved square back and forth.
  const opensIn = (box) => Object.entries(opens()).reduce((n, [k, v]) => n + (inBox(mid(k), box) ? v[0] : 0), 0);
  // About an 18 km square, smaller where it would pass half the recommended size of a save (150 MB) at full detail.
  function homeBox(at, sport, d3) {
    let h = 0.08;
    for (let i = 0; i < 10; i++) {
      const w = h / Math.cos((at[0] * Math.PI) / 180), b = [at[0] - h, at[1] - w, at[0] + h, at[1] + w].map((v) => +v.toFixed(5));
      if (countTiles(tileRanges(b, 0, MAX_Z)) <= MAX_TILES && sizeAt(b, d3 ? 15 : 12, sport, d3) <= BUDGET / 2) return b;
      h *= 0.85;
    }
    return null;
  }
  const inBox = (p, b) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
  // Wi-Fi or wired, and not Low Data Mode or Data Saver: the app's own answer (TrailMap.network, app builds from
  // 2026-11-29), else the browser's (Android). Not known (iPhone browser, older iPhone builds): no.
  const TM = CAP && CAP.isNativePlatform && CAP.isNativePlatform() && (!CAP.isPluginAvailable || CAP.isPluginAvailable("TrailMap"))
    ? (CAP.registerPlugin ? CAP.registerPlugin("TrailMap") : (CAP.Plugins || {}).TrailMap) : null;
  let canTell = null;   // whether this device can tell Wi-Fi at all (null: not asked yet); no: the switch isn't shown
  async function onWifi() {
    if (TM && TM.network) { try { const r = await TM.network(); if (r && typeof r.wifi === "boolean") { canTell = true; return navigator.onLine && r.wifi; } } catch {} }
    const c = navigator.connection;
    canTell = !!(c && typeof c.type === "string");
    return !!(navigator.onLine && c && !c.saveData && (c.type === "wifi" || c.type === "ethernet"));
  }
  setTimeout(() => onWifi().then(() => { if (!card.hidden) homeText(); }), 3000);
  const signedIn = () => { const A = window.tfAccount; return !A || !A.require || !!(A.signedIn ? A.signedIn() : A.user || A.savedSession); };
  let homeTimer = 0, homeTried = 0;
  const homeLater = (ms) => { clearTimeout(homeTimer); homeTimer = setTimeout(homeCheck, ms); };
  async function dropHome(id) {
    const now = load(), o = now.find((a) => a.id === id);
    if (!o || busy || nextUp) return;
    await remove(o, now).catch(() => {});
    tell(o.name); if (!card.hidden) renderList();
  }
  async function homeCheck() {
    if (busy || nextUp || !homeOn() || document.hidden || !navigator.onLine || !signedIn() || canTell === false) return;
    if (Date.now() - homeTried < 30 * 60e3) return;   // at most one try every half hour
    const at = homeAt();
    if (!at) return;
    // Home moved and its new save gave way: two home areas, so the one around home now is finished, never a third started.
    const areas = load(), homes = areas.filter((a) => a.home), old = homes.find((a) => inBox(at, a.box)) || homes[0];
    // Already saved by hand around it: nothing more to save.
    if (areas.some((a) => !a.home && !a.missing && !a.boxes && inBox([at[0] - 0.05, at[1] - 0.07], a.box) && inBox([at[0] + 0.05, at[1] + 0.07], a.box))) {
      for (const o of homes.filter((a) => a.missing)) await dropHome(o.id);   // one it cut short is not needed any more
      return;
    }
    const moved = old && !inBox(at, old.box) && at.n >= opensIn(old.box) * 1.5 + 2, stale = old && Date.now() - old.at > 14 * DAY;
    if (old && !moved && !stale && !old.missing) { if (inBox(at, old.box)) for (const o of homes) if (o !== old) await dropHome(o.id); return; }
    if (!(await onWifi())) return;
    if (navigator.storage && navigator.storage.estimate) {
      const s = await navigator.storage.estimate().catch(() => null);
      if (s && s.quota && s.quota - s.usage < 1e9) return;   // under 1 GB free for the app: not by itself
    }
    if (busy || nextUp) return;
    homeTried = Date.now();
    // Every two weeks: the trail, road and closure files again (a save skips files it already has; the map tiles are
    // kept, as for any saved area).
    if (stale && !moved) {
      const cache = await store().catch(() => null);
      const x = await extras(old.box, sportOf(old), false, old.huntLayers, 12, old.base, +old.back || 0).catch(() => null);
      if (cache) for (const u of new Set([...dataUrls(old.box), ...(x ? x.data : [])])) { if (busy) return; try { const r = await fetch(u, { cache: "no-store" }); if (r.ok) await cache.put(u, r); } catch {} }
      if (busy) return;
    }
    const sport = old && !moved ? sportOf(old) : sportNow(), d3 = old && !moved ? !!old.d3 : want3d();
    const box = old && !moved ? old.box : homeBox(at, sport, d3);
    if (!box) return;
    const z = (window.tfZones || []).find((z) => inBox(at, z.box));
    const name = old && !moved ? old.name : z ? `${tr("Home area")}: ${z.name}` : tr("Home area");
    homeNext = true;
    const ok = await saveArea(box, name, old && !moved ? old.id : undefined, undefined, true);
    homeNext = false;
    // Moved: the old home area goes once the new one is in (the list read again: it may have changed meanwhile).
    if (ok && load().some((a) => a.home && !a.missing && inBox(at, a.box))) for (const o of load().filter((a) => a.home && !inBox(at, a.box))) if (moved || homes.length > 1) await dropHome(o.id);
    if (ok && !lsGet(HOME_SEEN) && window.tfToast) { lsSet(HOME_SEEN, "1"); window.tfToast(tr("Your home area is saved for weak or no signal (Offline maps).")); }
  }
  function homeText() {
    const box = $("[data-home]"), p = $("[data-home-text]"), on = homeOn(), old = load().find((a) => a.home), at = homeAt();
    box.closest("label").hidden = p.hidden = canTell === false && !old;   // can't tell Wi-Fi here (iPhone browser, older iPhone builds)
    box.checked = on;
    p.innerHTML = !on ? esc(tr("Off. When on, the app saves the area where you open the map most, by itself on Wi-Fi, so it can open with weak or no signal."))
      : `${esc(old && !old.missing ? tr("On: your home area is saved, and kept up to date on Wi-Fi.") : at ? tr("On: your home area saves by itself next time you're on Wi-Fi.") : tr("On: the area where you open the map most saves by itself on Wi-Fi. It isn't known yet."))} <button type="button" class="linkish" data-home-here>${esc(tr("Use this view instead"))}</button>`;
  }
  $("[data-home]").addEventListener("change", (e) => homeSet(e.target.checked));
  $("[data-home-text]").addEventListener("click", (e) => {
    if (!e.target.closest("[data-home-here]")) return;
    const gl = gl3d(), c = gl ? gl.getCenter() : map.getCenter();
    lsSet(HOME_PIN, JSON.stringify([+c.lat.toFixed(4), +c.lng.toFixed(4)]));
    homeTried = 0; homeText(); homeLater(2000);
    if (window.tfToast) window.tfToast(tr("Home area set to this view. It saves by itself on Wi-Fi."));
  });
  setTimeout(() => { if (!document.hidden) noteOpen(); }, 20000);
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 30 * 60e3) setTimeout(() => { if (!document.hidden) noteOpen(); }, 20000);   // opened again later
    homeLater(90000);
  });
  window.addEventListener("online", () => homeLater(90000));
  homeLater(90000);   // once the app has settled, so opening it stays as quick as before

  // ---------- with no connection ----------
  // Open on the saved map style when there's no signal and an area is saved.
  // Topo with no signal: the saved map with elevation lines from the saved heights (contours.js), as close to Topo as
  // can be saved (OpenTopoMap's own pictures can't be bulk-downloaded).
  const contourForce = (on) => { if (window.tfContourForce) window.tfContourForce("offline-flat", on); };
  let wasBase = null, wasSport = null;   // the style on before the saved map took over, in that sport (back with the signal)
  // atStart: opened with no signal, when the sport's style may still be loading (the select can show an earlier one):
  // the sport's own style comes back then, not what the select said.
  const hasPhotos = () => load().some((a) => a.back && sportOf(a) !== "ski");
  window.tfOfflinePhotos = hasPhotos;   // map3d.js: Summer 3D keeps them with no signal
  // Whether a map style can draw here with no signal (offline test 2026-12-18: with only an MTB area saved, leaving
  // Skiing for Hiking, Fishing or Hunting with no signal opened their Satellite, and the map went blank). Map, Topo, ADV
  // topo and the Sharp outdoor map are drawn from the saved map; Satellite needs an area here saved with our summer
  // photos, and Winter an area here saved in Skiing (Skiing's 3D shows Winter for Satellite too, so it needs both).
  // index.html setBasemap shows the saved map instead of a style that can't, and that style comes back with the signal.
  const covers = (a) => { const gl = gl3d(), c = gl ? gl.getCenter() : map.getCenter(), has = (b) => c.lat >= b[0] && c.lat <= b[2] && c.lng >= b[1] && c.lng <= b[3]; return a.boxes ? a.boxes.some(has) : has(a.box); };
  // How much of the screen these areas fill together, 0 to 1 (a 16 x 16 grid of it: ground saved twice counts once). The
  // centre alone isn't enough (alex 2026-12-28, Niseko in airplane mode, "really slow"): moved just past the edge of the
  // saved square, with most of it still on screen, the map swapped to the saved Map and back at each crossing, black, then
  // empty, then half drawn for 12 s.
  function onScreen(areas) {
    const boxes = areas.flatMap((a) => a.boxes || [a.box]);
    if (!boxes.length) return 0;
    const b = (gl3d() || map).getBounds(), s = b.getSouth(), h = b.getNorth() - s, w = b.getWest(), wide = b.getEast() - w, N = 16;
    let n = 0;
    for (let i = 0; i < N; i++) for (let k = 0; k < N; k++) {
      const lat = s + h * (i + 0.5) / N, lng = w + wide * (k + 0.5) / N;
      if (boxes.some((x) => lat >= x[0] && lat <= x[2] && lng >= x[1] && lng <= x[3])) n++;
    }
    return n / (N * N);
  }
  // The phone's own map shows (native-map.js; not while it's still opening), with its own copy of an area to draw ("3D map
  // too", once native-offline.js hasn't said it's still missing): with no signal it keeps drawing what the phone has, the
  // saved photos and the saved ground around them, wherever it's moved. Leaving its style closes it for the page's flat
  // map. Not over an area it has no copy of.
  const copied = (a) => a.d3 && !(window.tfOfflinePhoneHas && window.tfOfflinePhoneHas(a.id) === false);
  const phoneMap = () => {
    if (!document.documentElement.classList.contains("tf-under")) return false;
    return load().some(copied) && !load().some((a) => !copied(a) && covers(a));
  };
  // Skiing always opens on Winter, also over an area saved in another sport (alex 2026-12-30, airplane mode at Whistler,
  // saved in Hunting: opened again, Skiing showed the green street map, and 3D the summer photos). On an app that draws its
  // own map, with its own copy here: Winter's colours with the saved roads, water and heights, and the winter photos the
  // phone still has. Given 8 s to open after a start or a change of sport; the page's flat map alone has nothing for it.
  let phoneBy = Date.now() + 8000, phoneT = setTimeout(() => styleBack(), 8200);
  window.addEventListener("tf:sport", () => { phoneBy = Date.now() + 8000; clearTimeout(phoneT); phoneT = setTimeout(() => styleBack(), 8200); setTimeout(() => styleBack(), 0); });   // (at once too: index.html asked before this)
  const phoneWinter = () => sportNow() === "ski" && !!(window.tfNative && window.tfNative.full && window.tfNative.full()) && load().some((a) => copied(a) && covers(a))
    && (Date.now() < phoneBy || document.documentElement.classList.contains("tf-under"));
  // saved: only what's saved counts (noteHere).
  function styleOk(key, saved) {
    if (navigator.onLine || !load().length) return true;
    if (key === "winter" && saved !== true && phoneWinter()) return true;
    const here = load().filter(covers), sat = /^sat/.test(key);
    // The centre is in none saved for this style (in no area, or only in another sport's): those that still fill a good
    // part of the screen. The style already on stays until less is left, so it doesn't change back and forth at one limit.
    const those = load().filter((a) => sportOf(a) === "ski" || (sat && a.back));
    if (!here.some((a) => those.includes(a)) && onScreen(those) >= ((document.getElementById("basemap") || {}).value === key ? 0.1 : 0.25)) here.push(...those.filter((a) => onScreen([a]) > 0));
    const photos = here.some((a) => a.back && sportOf(a) !== "ski"), ski = here.some((a) => sportOf(a) === "ski");
    return /^sat/.test(key) ? photos && (sportNow() !== "ski" || ski) : key === "winter" ? ski : true;
  }
  window.tfOfflineStyleOk = styleOk;
  // setBasemap, once its pick applies: the style asked for (shown as the saved map for now) comes back with the signal;
  // null: a style picked with no signal that draws stays then.
  let handPick = false;   // a style picked by hand with no signal: no move brings another back (until a sport change)
  window.tfOfflineWant = (key) => { if (navigator.onLine) return; if (key) { wasBase = key; wasSport = sportNow(); handPick = false; } else { wasBase = null; handPick = true; } };
  function goOffline(atStart) {
    if (!load().length || !window.tfSetBasemap) return;
    const sel = document.getElementById("basemap");
    if (sel && sel.value === "topo") contourForce(true);
    // On Satellite with an area saved on it: Satellite stays, drawn from the saved summer photos (tfBackup).
    // (anywhere: the area's photos show once the map is moved there, and nothing checks again on a move)
    // On Winter with a Skiing area saved here: Winter stays, drawn from its saved photos (alex 2026-12-18, airplane mode
    // at Niseko: "It did not open in winter mode", while tapping Winter in Layers then worked).
    if (sel && sel.value === "winter" && styleOk("winter")) return;
    // (Satellite in Hiking, Fishing and Hunting the same)
    if (sel && !atStart && phoneMap() && /^(sat|winter$)/.test(sel.value)) return;
    if (sel && /^sat/.test(sel.value) && hasPhotos() && (sportNow() !== "ski" || load().some((a) => sportOf(a) === "ski"))) return;
    if (sel && sel.value !== "vector") { wasBase = sel.value; wasSport = atStart ? null : sportNow(); window.tfSetBasemap("vector", false); }
  }
  // Signal back (test 2026-11-27): the style that was on again, or after a change of sport that sport's own (Winter in
  // Skiing), not the saved map until the app is opened again. A style picked meanwhile stays.
  function goOnline() {
    contourForce(false);
    handPick = false;
    const sel = document.getElementById("basemap");
    if (wasBase && sel && sel.value === "vector" && window.tfSetBasemap) window.tfSetBasemap(wasSport !== sportNow() && window.tfSavedBase ? window.tfSavedBase() : wasBase, false);
    wasBase = null;
  }
  // A style that couldn't draw where the map first was (setBasemap at a cold start with no signal, before the view
  // reached the saved area) comes back once the map is over an area saved for it, such as Winter over a saved Skiing area.
  // Without a style kept from before, the sport's own (Winter in Skiing). Only the styles that need an area saved for
  // them (Winter, Satellite); Map and Topo draw from the saved map anyway. And Winter goes back to the saved map when the
  // map leaves every area saved in Skiing (its photos aren't kept there). A style picked by hand stays.
  function styleBack() {
    const sel = document.getElementById("basemap");
    if (navigator.onLine || !sel || !window.tfSetBasemap) return;
    if (sel.value === "winter" && !styleOk("winter")) {
      if (phoneMap()) return;
      wasBase = "winter"; wasSport = sportNow(); handPick = false; window.tfSetBasemap("vector", false); return;
    }
    // Satellite kept for the phone's own map (goOffline), which closed since: the page's flat map has no saved photos.
    if (/^sat/.test(sel.value) && !handPick && !phoneMap() && !hasPhotos() && load().length) { wasBase = sel.value; wasSport = sportNow(); window.tfSetBasemap("vector", false); return; }
    if (handPick || sel.value !== "vector") return;
    const k = wasBase && wasSport === sportNow() ? wasBase : window.tfSavedBase ? window.tfSavedBase() : null;
    if (!k || !/^(sat|winter$)/.test(k) || !styleOk(k)) return;
    wasBase = null; window.tfSetBasemap(k, false);
  }
  // The 3D map's own moves too: it catches up with a move of the flat one later (cold start at Niseko, 2026-12-19 review).
  const styleWatch3d = () => { const gl = window.trailMap3d; if (gl && gl.on && !gl._tfOffStyle) { gl._tfOffStyle = true; gl.on("moveend", styleBack); } };
  map.on("moveend", () => { styleWatch3d(); styleBack(); });
  window.addEventListener("tf:sport", () => { handPick = false; });   // a pick lasts until another sport is picked
  window.addEventListener("tf:map3d", () => { styleWatch3d(); setTimeout(styleBack, 0); });   // a 3D map made (or made again) while there's no signal
  if (!navigator.onLine) { goOffline(true); setTimeout(() => { styleWatch3d(); styleBack(); }, 1500); }
  window.addEventListener("offline", () => { goOffline(); styleWatch3d(); estimate(); noteHere(); });
  window.addEventListener("online", () => { goOnline(); estimate(); noteHere(); });

  // Outside every saved area with no signal (test 2026-11-27: a blank map in Squamish with nothing saying why): one line
  // on the map says so, flat or 3D.
  const note = document.createElement("div");
  note.className = "off-here-note";
  note.setAttribute("role", "status");
  note.hidden = true;
  document.querySelector(".mapwrap").append(note);
  const css2 = document.createElement("style");
  css2.textContent = `.off-here-note { position: absolute; z-index: 1000; left: 50%; top: calc(env(safe-area-inset-top, 0px) + 66px); transform: translateX(-50%); width: max-content; max-width: calc(100% - 32px);
  padding: 5px 10px; border-radius: 8px; background: rgba(20,30,25,.85); color: #fff; font: 600 12px/1.3 var(--font-body, system-ui); text-align: center; pointer-events: none; }
body.box-on .off-here-note, html.on-sunbar body .off-here-note, body.hk-planning .off-here-note, html.on-planbar body .off-here-note { display: none; }
@media (max-width: 760px) { html.on-lvbar body .off-here-note { top: calc(env(safe-area-inset-top, 0px) + 132px); } }`;
  document.head.append(css2);
  // One line says it, whatever the map (alex 2026-12-30, airplane mode: "No signal" twice at once in 3D, the longer one for
  // 20 s, and nothing on the flat map after opening the app again). The phone's own map prints these words itself
  // (native-offline.js): this one stays off over it.
  let said = "";
  // The phone's own label is one line with no limit to its width: shorter words there (French at 390 px).
  const SHORT = { "No signal: this spot isn't in your saved offline maps.": "No signal: this spot isn't saved", "No signal: no areas saved in Offline maps yet.": "No signal: nothing saved yet" };
  window.tfOfflineSay = (short) => (short && SHORT[said]) || said || "No signal: the saved map";
  function noteHere() {
    if (navigator.onLine) { note.hidden = true; return; }
    const sk = sportNow() === "ski";
    const gl = gl3d(), c = gl ? gl.getCenter() : map.getCenter(), lat = c.lat, lon = c.lng;
    const has = (b) => lat >= b[0] && lat <= b[2] && lon >= b[1] && lon <= b[3];
    const inside = load().some((a) => (a.boxes ? a.boxes.some(has) : has(a.box)));   // a route's corridor: its strips, not its whole rectangle
    // (the centre just past the edge, with saved ground still on a good part of the screen: as inside)
    const here = inside || onScreen(load()) >= 0.25;
    const say = !load().length ? "No signal: no areas saved in Offline maps yet." : !here ? "No signal: this spot isn't in your saved offline maps."
      : sk && !styleOk("winter", true) ? "No signal: no winter photos saved here" : "No signal: the saved map";
    if (note.textContent !== say) note.textContent = say;
    note.hidden = document.documentElement.classList.contains("tf-under");
    if (say !== said) { said = say; window.dispatchEvent(new Event("tf:offsay")); }
  }
  // The phone's own map came or went; another sport or style.
  new MutationObserver(noteHere).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  for (const e of ["tf:sport", "tf:basemap", "tf:offline"]) window.addEventListener(e, () => setTimeout(noteHere, 0));
  map.on("moveend", noteHere);
  window.addEventListener("tf:map3d", (e) => { const gl = e.detail || window.trailMap3d; if (gl && !gl.tfOffNote) { gl.tfOffNote = true; gl.on("moveend", noteHere); } setTimeout(noteHere, 0); });
  setTimeout(noteHere, 0);
})();
