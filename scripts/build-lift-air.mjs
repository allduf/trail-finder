// Whistler Blackcomb's chairs and gondolas hanging in the air on the 3D maps (alex 2026-12-19: "CAN we try only
// Whistler Blackcomb the 3d chair lift like peak to peak", "Can we make it more a realistic line?").
//
// Writes data/lift-air.json (lifts.js, map3d.js, native-air-lifts.js), one entry per lift id of data/ski-lifts.json:
//   p: the cable, [lng, lat, metres above sea, metres above the ground the phones draw] every ~10 m
//   t: towers, [lng, lat, ground m, top m, ground m the phones draw]
//   cabin: metres between the chairs or cabins drawn; kind: "chair" or "cabin"
// Station and tower spots come from OpenStreetMap (each lift's way and its aerialway=pylon nodes), the ground from AWS
// Terrain Tiles (Terrarium) at zoom 14. Tower heights, the cable's height at the stations and its sag are estimates
// (OpenStreetMap gives no heights here): chairs 12 m towers, gondolas 18 m, the cable sagging 2% of each span but never
// closer than 6 m to the ground (a tower is added, as an estimate, where a span would come closer). The spacing of the
// chairs or cabins comes from the lift's seats, its hourly capacity and a usual speed (5 m/s detachable).
// Peak 2 Peak keeps its hand-built entry (fitted to its published 436 m clearance, 2026-12-13).
// data/lift-air-p2p-only.json is the file as it was before (Peak 2 Peak only): copy it over data/lift-air.json to take
// the other lifts off again, or revert the whole pull request for the old look too (alex 2026-12-19: "Keep a copy like
// it is now so if it lag too much we can come back to it").
//
// Run: node scripts/build-lift-air.mjs   (Node 18 or newer, no packages needed; Python 3 with Pillow for the phones' ground)
//      node scripts/build-lift-air.mjs --all   (every other resort, data/lift-air/; OSM_CACHE=<folder> keeps the answers)

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { inflateSync } from "node:zlib";

const root = new URL("../", import.meta.url);
const read = (n) => JSON.parse(readFileSync(new URL("data/" + n, root), "utf8"));
const UA = "trail-finder lift data (https://github.com/allduf/trail-finder)";
const Z = 14, KEEP = new Set(["32774598"]);   // Peak 2 Peak: hand-built
const KINDS = new Set(["chair_lift", "gondola", "mixed_lift", "cable_car"]);
const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ---------- Terrarium tiles (as scripts/build-heights.mjs) ----------
function decodePng(buf) {
  let p = 8, w = 0, h = 0, type = 0;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), kind = buf.toString("ascii", p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (kind === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); type = data[9]; }
    else if (kind === "IDAT") idat.push(data);
    else if (kind === "IEND") break;
    p += 12 + len;
  }
  if (![2, 6].includes(type)) throw new Error("PNG type " + type);
  const bpp = type === 2 ? 3 : 4, stride = w * bpp, raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, up = row - stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? px[row + i - bpp] : 0, b = y ? px[up + i] : 0, c = i >= bpp && y ? px[up + i - bpp] : 0;
      let v = raw[src + i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      px[row + i] = v & 255;
    }
  }
  const e = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) e[i] = px[i * bpp] * 256 + px[i * bpp + 1] + px[i * bpp + 2] / 256 - 32768;
  return e;
}
const tiles = new Map();
async function tile(x, y) {
  const k = x + "/" + y;
  if (!tiles.has(k)) tiles.set(k, (async () => {
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`, { headers: { "User-Agent": UA } });
        if (!r.ok) throw new Error("HTTP " + r.status);
        return decodePng(Buffer.from(await r.arrayBuffer()));
      } catch (e) { if (i === 3) throw e; await sleep(2000 * 2 ** i); }
    }
  })());
  return tiles.get(k);
}
const pix = (lng, lat) => {
  const n = 2 ** Z, s = Math.sin((lat * Math.PI) / 180);
  return [((lng + 180) / 360) * n * 256 - 0.5, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n * 256 - 0.5];
};
async function ground(lng, lat) {
  const [px, py] = pix(lng, lat), x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
  const at = async (x, y) => { const t = await tile(Math.floor(x / 256), Math.floor(y / 256)); return t[(y & 255) * 256 + (x & 255)]; };
  const [a, b, c, d] = await Promise.all([at(x0, y0), at(x0 + 1, y0), at(x0, y0 + 1), at(x0 + 1, y0 + 1)]);
  return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
}

// ---------- OpenStreetMap: the lift's way, its stations and towers ----------
// (OSM_CACHE=<folder>: each way's answer kept there, so a second run asks OpenStreetMap nothing)
const CACHE = process.env.OSM_CACHE || "";
async function osmWay(id) {
  for (let i = 0; i < 4; i++) {
    try {
      const file = CACHE && `${CACHE}/${id}.json`;
      let d = file && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
      if (!d) {
        const r = await fetch(`https://api.openstreetmap.org/api/0.6/way/${id}/full.json`, { headers: { "User-Agent": UA } });
        if (r.status === 404 || r.status === 410) throw Object.assign(new Error("gone from OpenStreetMap"), { gone: true });
        if (!r.ok) throw new Error("HTTP " + r.status);
        d = await r.json();
        if (file) writeFileSync(file, JSON.stringify(d));
        await sleep(400);   // (one at a time, gently)
      }
      const w = d.elements.find((e) => e.type === "way"), nodes = new Map(d.elements.filter((e) => e.type === "node").map((e) => [e.id, e]));
      return { tags: w.tags || {}, nodes: w.nodes.map((n) => nodes.get(n)) };
    } catch (e) { if (i === 3 || e.gone) throw e; await sleep(2000 * 2 ** i); }
  }
}

const round = (v, k) => Math.round(v * k) / k;
// strict (every resort but Whistler Blackcomb, alex 2026-12-24 "Do all", with no guessed towers): only the towers mapped
// in OpenStreetMap. A lift whose mapped towers are too far apart to be all of them, or whose cable would come closer
// than CLEAR to the ground even with less sag, is left out (null): it keeps its flat line.
async function build(lift, strict = false) {
  const { tags, nodes } = await osmWay(lift.id);
  if (!nodes.length || nodes.some((n) => !n)) throw new Error("incomplete way");
  const chair = lift.k === "chair_lift";
  const TOWER = chair ? 12 : 18, STATION = chair ? 5 : 7, CLEAR = 6;
  // Supports in order: the two stations (the way's ends) and every mapped tower between them.
  const sup = nodes.filter((n, i) => i === 0 || i === nodes.length - 1 || (n.tags && n.tags.aerialway === "pylon"))
    .map((n, i, all) => ({ lng: n.lon, lat: n.lat, end: i === 0 || i === all.length - 1, h: +(n.tags && n.tags.height) || 0, added: false }));
  const kx = Math.cos((sup[0].lat * Math.PI) / 180) * 111320, ky = 110540;
  const dist = (a, b) => Math.hypot((b.lng - a.lng) * kx, (b.lat - a.lat) * ky);
  for (const s of sup) { s.g = await ground(s.lng, s.lat); s.top = s.g + (s.end ? STATION : s.h || TOWER); }
  let SAG = 0.02;
  if (strict) {
    // a usual span: chairs up to 350 m between towers, gondolas and trams 900 m (longer: towers missing from the map)
    // (and a lift over 400 m with no tower mapped at all, or one under 50 m: a way drawn as a loop, not a cable)
    const most = chair ? 350 : 900;
    let len = 0;
    for (let i = 1; i < sup.length; i++) { const d = dist(sup[i - 1], sup[i]); if (d > most) return null; len += d; }
    if (len < 50 || (sup.length === 2 && len > 400)) return null;
  }
  // The cable over one span: a straight line between the two tops, sagging 2% of the span in the middle.
  const spanPts = async (a, b) => {
    const len = dist(a, b), n = Math.max(1, Math.round(len / 10)), out = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, lng = a.lng + (b.lng - a.lng) * t, lat = a.lat + (b.lat - a.lat) * t;
      const z = a.top + (b.top - a.top) * t - 4 * SAG * len * t * (1 - t), g = await ground(lng, lat);
      out.push({ lng, lat, z, g, t });
    }
    return out;
  };
  // Where a span comes closer than CLEAR to the ground, a tower (an estimate) goes at its lowest point.
  for (let guard = 0; guard < 40; guard++) {
    let worst = null;
    for (let i = 1; i < sup.length; i++) {
      const pts = await spanPts(sup[i - 1], sup[i]);
      for (const q of pts.slice(1, -1)) if (q.z - q.g < CLEAR && (!worst || q.z - q.g < worst.c)) worst = { i, q, c: q.z - q.g };
    }
    if (!worst) break;
    if (strict) { if (SAG > 0.005) { SAG /= 2; continue; } return null; }   // no tower is ever added
    const s = { lng: worst.q.lng, lat: worst.q.lat, g: worst.q.g, end: false, added: true };
    s.top = s.g + TOWER;
    sup.splice(worst.i, 0, s);
  }
  const p = [];
  for (let i = 1; i < sup.length; i++) {
    const pts = await spanPts(sup[i - 1], sup[i]);
    for (const q of i === 1 ? pts : pts.slice(1)) p.push([round(q.lng, 1e6), round(q.lat, 1e6), Math.round(q.z), Math.max(1, Math.round(q.z - q.g))]);
  }
  const t = sup.filter((s) => !s.end).map((s) => [round(s.lng, 1e6), round(s.lat, 1e6), Math.round(s.g), Math.round(s.top)]);
  const seats = +tags["aerialway:occupancy"] || lift.seats || (chair ? 4 : 8), cap = +tags["aerialway:capacity"] || lift.cap || 0;
  const speed = chair && !/express|6|quad/i.test(lift.n) ? 2.3 : 5;
  const cabin = cap > 0 ? Math.round(Math.min(150, Math.max(12, (speed * 3600 * seats) / cap))) : chair ? 30 : 60;
  log(`  ${lift.n}: ${sup.filter((s) => !s.end && !s.added).length} towers mapped, ${sup.filter((s) => s.added).length} added, ${p.length} cable points, ${cabin} m apart`);
  return { p, t, cabin, kind: chair ? "chair" : "cabin" };
}

// The phones' native 3D map stands each block on its own ground (Mapterhorn, zoom 12: coarser than the tiles above), so
// "up" (the cable's height above the ground) and the towers' fifth number are measured from that ground, or the cable
// would be drawn in steps where the two grounds differ (alex's iPhone, 2026-12-19). z (metres above sea) stays as built.
function phoneGround(out) {
  const pts = [];
  for (const a of Object.values(out)) { for (const q of a.p) pts.push([q[0], q[1]]); for (const t of a.t || []) pts.push([t[0], t[1]]); }
  if (!pts.length) return;
  const gN = JSON.parse(execFileSync("python3", [new URL("scripts/lift-air-ground.py", root).pathname], { input: JSON.stringify(pts), maxBuffer: 256 << 20 }).toString());
  let gi = 0;
  for (const a of Object.values(out)) {
    // (never closer to the phones' ground than the clearance built over the finer ground, so chairs don't hang into it)
    // (and that ground itself fifth: the phones' real 3D cable stands that clearance over it, NativeAirCable)
    a.p = a.p.map((q) => { const g = gN[gi++]; return [q[0], q[1], q[2], Math.max(q[3], Math.round(q[2] - g)), Math.round(g)]; });
    // (a tower's foot on the phones never higher than on the finer ground, so it still reaches the cable kept above)
    a.t = (a.t || []).map((t) => [t[0], t[1], t[2], t[3], Math.min(t[2], Math.round(gN[gi++]))]);
  }
}
const FORMAT = "p: [lng, lat, cable height m above sea, m above the ground the phones draw (Mapterhorn z12), that ground m] every ~10 m; t: towers [lng, lat, ground m, top m, ground m the phones draw]; cabin: metres between the chairs or cabins drawn; kind: chair or cabin. Station and tower spots from OpenStreetMap; ground from AWS Terrain Tiles z14; tower heights, the cable's sag and the spacing of the chairs are estimates.";

// Lifts by square degree of their first point ("<lat>_<lng>"), and the box [south, west, north, east] around some lifts.
function splitBySquare(out) {
  const by = {};
  for (const [id, a] of Object.entries(out)) { const k = `${Math.floor(a.p[0][1])}_${Math.floor(a.p[0][0])}`; (by[k] = by[k] || {})[id] = a; }
  return by;
}
function boxOf(lifts) {
  let s = 90, w = 180, n = -90, e = -180;
  for (const a of Object.values(lifts)) for (const q of a.p) { s = Math.min(s, q[1]); n = Math.max(n, q[1]); w = Math.min(w, q[0]); e = Math.max(e, q[0]); }
  return [s, w, n, e].map((v) => Math.round(v * 1e4) / 1e4);
}

if (process.argv.includes("--all")) {
  // Every other resort in the app, Canada (data/ski-lifts.json) and Japan (the jp/w/ squares of the live site,
  // scripts/build-japan.mjs), alex 2026-12-24: "Should we do it every Where?", "Do all", "Make sure it doesnt lag".
  // One file per resort, data/lift-air/<resort>.json, loaded by lifts.js only when that resort's lifts are drawn close up;
  // data/lift-air/index.json lists them. Only lifts whose towers are all mapped (build strict); the rest keep their
  // flat line. Whistler Blackcomb stays in data/lift-air.json (above, without --all).
  const SITE = process.env.SITE || "https://trailfinderapp.ca/";
  const get = async (u) => { const r = await fetch(SITE + u, { headers: { "User-Agent": UA } }); if (!r.ok) throw new Error(u + ": HTTP " + r.status); return r.json(); };
  const all = read("ski-lifts.json").lifts.filter((l) => l.r !== "wb");
  const jIdx = await get("jp/w/index.json");
  for (const [k, v] of Object.entries(jIdx.tiles || {})) if (v.l > 0) all.push(...((await get(`jp/w/${k}.json`)).lifts || []));
  const only = process.env.ONLY ? new RegExp(process.env.ONLY) : null;   // (ONLY=<resort id pattern>: a few resorts, for a try)
  const todo = all.filter((l) => KINDS.has(l.k) && l.g && l.g.length > 1 && !KEEP.has(String(l.id)) && (!only || only.test(l.r)));
  const seen = new Set(), byR = {};
  let made = 0, flat = 0, gone = 0;
  for (const l of todo) {
    if (seen.has(l.id)) continue;
    seen.add(l.id);
    let a = null;
    try { a = await build(l, true); } catch (e) { gone++; log(`  ${l.r} ${l.n || l.id}: left out (${e.message})`); continue; }
    if (!a) { flat++; continue; }
    (byR[l.r] = byR[l.r] || {})[l.id] = a;
    made++;
  }
  const dir = new URL("data/lift-air/", root);
  mkdirSync(dir, { recursive: true });
  const index = {};
  for (const [r, out] of Object.entries(byR)) {
    phoneGround(out);
    const f = r.replace(/[^a-z0-9-]+/gi, "_");
    if (r !== "jp") { index[r] = f; writeFileSync(new URL(f + ".json", dir), JSON.stringify({ lifts: out }) + "\n"); continue; }
    // Japan's lifts of no resort (ropeways all over the country): one file per square degree, with its box, so a phone
    // fetches only the one in view (lifts.js airResorts)
    index[r] = Object.entries(splitBySquare(out)).map(([k, part]) => { writeFileSync(new URL(`${f}_${k}.json`, dir), JSON.stringify({ lifts: part }) + "\n"); return [`${f}_${k}`, ...boxOf(part)]; });
  }
  const note = "Lifts drawn hanging in the air on the 3D maps at every resort but Whistler Blackcomb (data/lift-air.json), alex 2026-12-24, built by scripts/build-lift-air.mjs --all: only lifts whose towers are all mapped in OpenStreetMap, the rest keep their flat line. resorts: resort id -> its file here (for Japan's lifts of no resort, \"jp\": [file, south, west, north, east] per square degree). Each file: { lifts: { <lift id>: { p, t, cabin, kind } } }, " + FORMAT;
  writeFileSync(new URL("index.json", dir), JSON.stringify({ note, resorts: index }) + "\n");
  log(`${made} lifts in the air at ${Object.keys(byR).length} resorts; ${flat} kept flat (towers not all mapped, or too close to the ground); ${gone} left out`);
} else {
  const lifts = read("ski-lifts.json").lifts.filter((l) => l.r === "wb" && KINDS.has(l.k) && l.g && l.g.length > 1);
  const before = read("lift-air-p2p-only.json");   // Peak 2 Peak as built by hand, its "up" over the finer ground
  const out = {};
  for (const id of KEEP) if (before.lifts[id]) out[id] = { ...before.lifts[id], kind: "cabin" };
  for (const l of lifts) {
    if (KEEP.has(String(l.id))) continue;
    try { out[l.id] = await build(l); } catch (e) { log(`  ${l.n}: left out (${e.message})`); }
    await sleep(300);
  }
  phoneGround(out);
  const note = "Lifts drawn hanging in the air on the 3D maps (lifts.js, map3d.js, native-air-lifts.js): Whistler Blackcomb's chairs and gondolas (alex 2026-12-19), built by scripts/build-lift-air.mjs. " + FORMAT + " Peak 2 Peak (32774598) is hand-built, its sag set so the highest point above the ground is 436 m, the gondola's published clearance over Fitzsimmons Creek. data/lift-air-p2p-only.json is the Peak 2 Peak-only file from before. Other resorts: data/lift-air/ (--all).";
  writeFileSync(new URL("data/lift-air.json", root), JSON.stringify({ note, lifts: out }) + "\n");
  log(`${Object.keys(out).length} lifts written`);
}
