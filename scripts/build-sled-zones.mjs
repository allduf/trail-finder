// Snowmobile closures and community watersheds for Skiing's Snowmobile view (sled-zones.js). A tester asked
// (alex 2026-12-13) for "watershed boundaries (Sproatt specifically)" next to the sled trails, grooming and clubs.
//
// Writes data/sled-zones.json (and data/sled-parks.json, the parks part) from BC's open map data (openmaps.gov.bc.ca, the BC Data Catalogue's public WFS, no key):
//  - closed: the Sea to Sky Land and Resource Management Plan's non-motorized winter zones, RA1 (non-motorized only) and
//    RA1-A (non-motorized, with aircraft drop-off and pick-up), from "Resource Management Plan non-legal planning
//    features" (WHSE_LAND_USE_PLANNING.RMP_PLAN_NON_LEGAL_POLY_SVW). The Ministry of Water, Land and Resource
//    Stewardship's Notice of Rescission of December 19, 2023 (Land Act) closes them to motorized recreation every year
//    from December 1 to May 31 (sled-zones.js holds the order's words and link). Mount Brew's RA1 zone is in the same
//    layer. Whistler's 21 Mile Creek / north side of Sproatt lie in the Callaghan RA1 zone.
//  - ws: every designated community watershed in BC (WHSE_WATER_MANAGEMENT.WLS_COMMUNITY_WS_PUB_SVW): drinking water
//    sources. A designation on its own is not a closure: the app says so and shows a closure only where an order makes one.
//  - mv: BC's legal snowmobile closures, Wildlife Act Motor Vehicle Prohibition Regulation (WHSE_WILDLIFE_MANAGEMENT.WAA_MVPR_AREAS_SP),
//    each checked against the regulation's own text on BC Laws (see below).
//  - parks: BC's provincial parks and recreation areas (WHSE_TANTALIS.TA_PARK_ECORES_PA_SVW), conservancies
//    (WHSE_TANTALIS.TA_CONSERVANCY_AREAS_SVW), where snowmobiles may ride only where a sign allows or a park officer
//    authorizes (Park, Conservancy and Recreation Area Regulation, B.C. Reg. 180/90, s. 24(3)), and the national parks in
//    BC (WHSE_ADMIN_BOUNDARIES.CLAB_NATIONAL_PARKS), where an over-snow vehicle needs the superintendent's written
//    permission (National Parks Highway Traffic Regulations, s. 41(1)). alex 2026-12-13: "check with all provincial and
//    federal parks too". t: "pp" provincial park, "ra" recreation area, "cons" conservancy, "np" national park.
//  - cw on a closed zone: the community watersheds lying mostly inside it.
// Shapes are simplified (zones about 25 m and 5 decimals, watersheds about 70 m and 4 decimals, regulation areas 40 to 150 m by size), in [lat, lon].
//
// Run: node scripts/build-sled-zones.mjs   (Node 18 or newer, no packages). Each part that fails keeps its last good copy.

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const DATA = new URL("../data/", import.meta.url);
const OUT = new URL("sled-zones.json", DATA);
const UA = "Mozilla/5.0 (compatible; trail-finder sled zones data; https://github.com/allduf/trail-finder)";
const WFS = "https://openmaps.gov.bc.ca/geo/pub/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=json&srsName=EPSG:4326";
const log = (...a) => console.log(...a);
if (!existsSync(DATA)) mkdirSync(DATA);
const OUT_PARKS = new URL("sled-parks.json", DATA);   // parks in their own file: the closures draw first, parks follow
const readOld = (u) => { try { return JSON.parse(readFileSync(u, "utf8")); } catch { return {}; } };
const old = { ...readOld(OUT), ...readOld(OUT_PARKS) };

async function wfs(typeName, filter, props, geom) {
  const url = `${WFS}&typeName=${typeName}${filter ? `&CQL_FILTER=${encodeURIComponent(filter)}` : ""}${props ? `&propertyName=${props.join(",")},${geom}` : ""}`;
  let last;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = await r.json();
      if (!Array.isArray(d.features)) throw new Error("no features in the answer");
      return d.features;
    } catch (e) { last = e; if (i < 3) await new Promise((ok) => setTimeout(ok, 5000 * (i + 1))); }
  }
  throw new Error(`${typeName}: ${last.message}`);
}

// Douglas-Peucker on a ring in local metres; keeps at least 4 points so a small area stays an area.
function simplify(ring, tol) {
  if (ring.length < 6) return ring;
  const lat0 = ring[0][1], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
  const P = ring.map(([lo, la]) => [lo * kx, la * ky]);
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
  const stack = [[0, P.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1, bi = -1;
    const [ax, ay] = P[a], [bx, by] = P[b], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = P[i];
      let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (d > best) { best = d; bi = i; }
    }
    if (best > tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 4 ? out : ring;
}
const r5 = (x) => Math.round(x * 1e5) / 1e5, r4 = (x) => Math.round(x * 1e4) / 1e4;
// GeoJSON Polygon / MultiPolygon -> [[ring, hole...], ...] with rings as [[lat, lon], ...]
function shapeOf(g, tol, rd = r5) {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  return polys.map((rs) => rs.map((r) => simplify(r, tol).map(([lo, la]) => [rd(la), rd(lo)])).filter((r) => r.length >= 4)).filter((p) => p.length);
}
const boxOf = (shape) => {
  let s = 90, w = 180, n = -90, e = -180;
  for (const p of shape) for (const [la, lo] of p[0]) { s = Math.min(s, la); n = Math.max(n, la); w = Math.min(w, lo); e = Math.max(e, lo); }
  return [r5(s), r5(w), r5(n), r5(e)];
};
const tidy = (s) => String(s || "").replace(/\brecraetion\b/i, "recreation").replace(/\s+/g, " ").trim();

const out = { v: 1, builtAt: new Date().toISOString().replace(/\.\d+Z$/, "Z") };
let failed = 0;

try {
  const fs = await wfs("WHSE_LAND_USE_PLANNING.RMP_PLAN_NON_LEGAL_POLY_SVW",
    "STRGC_LAND_RSRCE_PLAN_NAME LIKE 'Sea to Sky%' AND NON_LEGAL_FEAT_ATRB_1_VALUE IN ('RA1','RA1-A')",
    ["NON_LEGAL_FEAT_ID", "NON_LEGAL_FEAT_ATRB_1_VALUE", "NON_LEGAL_FEAT_ATRB_3_VALUE", "GIS_CHANGE_DATE"], "GEOMETRY");
  out.closed = fs.filter((f) => f.geometry).map((f) => {
    const p = f.properties, shape = shapeOf(f.geometry, 25);
    return { id: "s2s-" + p.NON_LEGAL_FEAT_ID, n: tidy(p.NON_LEGAL_FEAT_ATRB_3_VALUE) || "Non-motorized zone", z: p.NON_LEGAL_FEAT_ATRB_1_VALUE, ch: String(p.GIS_CHANGE_DATE || "").slice(0, 10), b: boxOf(shape), s: shape };
  }).filter((x) => x.s.length).sort((a, b) => a.n.localeCompare(b.n));
  if (out.closed.length < 20) throw new Error(`only ${out.closed.length} zones (29 expected)`);
  out.closedAt = out.builtAt;
  log(`Sea to Sky non-motorized winter zones: ${out.closed.length} (${out.closed.filter((x) => x.z === "RA1").length} RA1)`);
} catch (e) {
  failed++; log(`Sea to Sky zones failed (${e.message}), keeping last good data`);
  out.closed = old.closed || []; out.closedAt = old.closedAt || "";
}

// BC's legal snowmobile closures under the Wildlife Act's Motor Vehicle Prohibition Regulation (B.C. Reg. 18/2024, which
// replaced B.C. Reg. 196/99 on March 1, 2024): Schedule 5 snowmobile closed areas (mostly mountain caribou), Schedule 3
// ATV, e-bike and snowmobile closed areas, and Schedule 1 motor vehicle closed areas (a snowmobile is a motor vehicle in
// the regulation). Hunting-only closures are left out. alex 2026-12-13: "double-check everywhere to make sure it doesn't
// happen somewhere else" (after Sproatt).
// The map layer's EXEMPTION column misses many of the regulation's snowmobile exceptions (Peace Alpine: snowmobiles may
// ride November 1 to April 30, the column is empty), so each area is matched to its section of the regulation itself
// (BC Laws, read at build time) and:
//  - Schedule 1 and 3 sections that let snowmobiles in everywhere, all year (or for any purpose but hunting) are left out;
//  - a section that lets them in everywhere during set dates gets those dates as x (not closed to them then);
//  - a section that lets them in only on some trails, corridors or parts gets k "part": drawn as limits, not a closure;
//  - everything else is closed to snowmobiles during the section's dates (w);
//  - an area whose name isn't in today's regulation (repealed, the map layer not caught up yet) is left out.
// r names the section's own words in mvr (land descriptions shortened), shown in the box. No regulation text = no Schedule 1 or 3
// areas (better nothing than a wrong closure), and the part keeps its last good copy.
const MON = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
const md = (m, d) => MON[m.toLowerCase()] * 100 + +d;
const SPAN = /(?:period(?:s)?(?: of)? )?(\w+) (\d{1,2}) to (\w+) (\d{1,2})/;
// The calendar day after / before an MMDD (Feb 28 days; Dec 31 and Jan 1 wrap).
const DAYS = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const nextDay = (t) => { const m = Math.floor(t / 100), d = t % 100; return d < DAYS[m] ? t + 1 : m === 12 ? 101 : (m + 1) * 100 + 1; };
const prevDay = (t) => { const m = Math.floor(t / 100), d = t % 100; return d > 1 ? t - 1 : m === 1 ? 1231 : (m - 1) * 100 + DAYS[m - 1]; };
const span = (t) => { const m = SPAN.exec(t || ""); return m && MON[m[1].toLowerCase()] && MON[m[3].toLowerCase()] ? [md(m[1], m[2]), md(m[3], m[4])] : null; };
const REG = "https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/18_2024";
const plain = (h) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#8217;|&rsquo;/g, "'").replace(/&#8220;|&#8221;|&ldquo;|&rdquo;|&quot;/g, '"').replace(/&#\d+;/g, " ").replace(/\s+/g, " ");
// Names compared without case, punctuation or a word's last s (the map layer has "Sportsmans", the regulation "Sportsman").
const key = (n) => String(n).toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/s\b/g, "").replace(/\s+/g, " ").trim();
// Schedule k's sections by name, from BC Laws' page: each section is a <div class="section"> with its name in <h4>.
function sections(html, k) {
  const a = html.indexOf(`<a name="Schedule${k}"></a>`);
  if (a < 0) return null;
  const end = html.indexOf(`<a name="Schedule${k + 1}"></a>`, a), body = html.slice(a, end > 0 ? end : undefined);
  const out = new Map();
  for (const d of body.split('<div class="section">').slice(1)) {
    const h = /<h4>(.*?)<\/h4>/.exec(d);
    if (!h) continue;
    const txt = plain(d.slice(h.index + h[0].length)).replace(/^\s*\d{1,3}\s*/, "").trim();
    if (/^Repealed/.test(txt)) continue;
    out.set(key(plain(h[1])), txt);
  }
  return out;
}
const short = (t) => t.replace(/Commencing[^]*?(?=(?:, and \(|; |\. |, except|\(b\)|$))/g, "on land the regulation describes ").replace(/\s+/g, " ").trim().slice(0, 900);
// What a Schedule 1 or 3 section lets snowmobiles do: "all" (left out), [from, to] dates, "part", or "" (closed).
function sledRule(t) {
  const lc = t.toLowerCase();
  if (!lc.includes("snowmobile")) return "";
  const clauses = lc.split(/(?:,? and )?\([a-h]\) |, except that,? /).filter((c) => c.includes("snowmobile"));
  // Closed unless a clause grants snowmobiles something. A grant for one purpose only (trapping, a permit holder,
  // commercial use) is no grant to riders: the area stays closed. "For a purpose other than hunting" is a rider's grant.
  let res = "";
  for (const c of clauses) {
    const grant = /(?:may )?use or operate (an atv, electric bicycle or )?(a )?snowmobile|^a snowmobile\b/.test(c);
    if (!grant) continue;
    if (/purpose|trapping|holder|permit|commercial|research/.test(c.replace(/for a purpose other than hunting( or a related transportation activity)?/g, ""))) continue;
    const where = /\b(on (a|the|any) (trail|road)|in (a|the|any) (area|20 m|portion|corridor)|in any area other|within \d|weighing|hatched|highlighted)/.test(c);
    if (where) return "part";
    const sp = span(c);
    res = sp ? sp : "all";
  }
  return res;
}
let mvReg = null;
try {
  const r = await fetch(REG, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const t = await r.text();
  mvReg = { 1: sections(t, 1), 3: sections(t, 3), 5: sections(t, 5) };
  if (!mvReg[1] || mvReg[1].size < 80 || !mvReg[5] || mvReg[5].size < 5) throw new Error(`sections not found (${mvReg[1] && mvReg[1].size}, ${mvReg[5] && mvReg[5].size})`);
  log(`Regulation text: Schedule 1 ${mvReg[1].size} sections, Schedule 3 ${mvReg[3] ? mvReg[3].size : 0}, Schedule 5 ${mvReg[5].size}`);
} catch (e) { log(`Regulation text not read (${e.message})`); mvReg = null; }
try {
  if (!mvReg) throw new Error("no regulation text");
  const fs = await wfs("WHSE_WILDLIFE_MANAGEMENT.WAA_MVPR_AREAS_SP",
    "PROHIBITION_TYPE IN ('Snowmobile Closed Areas','ATV, Electric Bicycle and Snowmobile Closed Areas','Motor Vehicle Closed Areas')",
    ["MPRA_SYSID", "PROHIBITION_TYPE", "SCHEDULE", "REGULATION_GEOGRAPHIC_NAME", "EFFECTIVE_DESCRIPTION", "EXEMPTION", "PDF_NAME"], "SHAPE");
  const skipped = [], unmatched = [], unread = [], rt = {};   // rt: each section's words once, by schedule and name (r on an area)
  out.mv = fs.filter((f) => f.geometry).map((f) => {
    const p = f.properties, sch = String(p.SCHEDULE || "").trim(), full = tidy(p.REGULATION_GEOGRAPHIC_NAME);
    const g = sch === "5" && full.includes(" - ") ? full.split(" - ")[0] : "", n0 = (sch === "5" ? full.replace(/^.+? - /, "") : full) || "Closed area", n = /^\d+$/.test(n0) ? `Closed area ${n0}` : n0;   // "42" alone (N25)
    const eff = tidy(p.EFFECTIVE_DESCRIPTION);
    if (!eff || /road closure/i.test(eff)) return null;   // a road's closure, not an area's
    const sec = mvReg[sch] && mvReg[sch].get(key(g || n0));
    if (!sec) { unmatched.push(`${sch}: ${full}`); return null; }   // not in today's regulation (repealed): left out
    // Closed dates from the layer (the regulation's own words are in r).
    let w;
    if (/year round/i.test(eff)) w = [[101, 1231]];
    else if (/^open/i.test(eff)) { const o = span(eff); if (!o) { unread.push(`${full}: ${eff}`); return null; } w = [[nextDay(o[1]), prevDay(o[0])]]; }   // closed outside the open dates
    else { const c = span(eff); if (!c) { unread.push(`${full}: ${eff}`); return null; } w = [c]; }
    let k = "", x = [];
    if (sch !== "5") {
      const rule = sledRule(sec);
      if (rule === "all") { skipped.push(full); return null; }
      if (Array.isArray(rule)) x = [rule]; else k = rule;
    }
    const big = (() => { const g0 = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates; let s = 90, w0 = 180, nn = -90, e = -180; for (const pl of g0) for (const [lo, la] of pl[0]) { s = Math.min(s, la); nn = Math.max(nn, la); w0 = Math.min(w0, lo); e = Math.max(e, lo); } return Math.hypot((nn - s) * 111, (e - w0) * 70); })();
    const shape = shapeOf(f.geometry, big < 30 ? 40 : big < 150 ? 80 : 150, r4);   // big areas: coarser outline keeps the file small
    return { id: "mv-" + p.MPRA_SYSID, n, g, sch, eff, ...(k ? { k } : {}), w, x, r: (rt[`${sch}:${key(g || n0)}`] = short(sec), `${sch}:${key(g || n0)}`), b: boxOf(shape), s: shape };
  }).filter((x) => x && x.s.length).sort((a, b) => a.n.localeCompare(b.n));
  if (out.mv.length < 150) throw new Error(`only ${out.mv.length} areas (about 230 expected)`);
  out.mvr = rt; out.mvAt = out.builtAt;
  log(`Motor Vehicle Prohibition Regulation areas for snowmobiles: ${out.mv.length} (${out.mv.filter((x) => x.k === "part").length} with limits only, ${out.mv.filter((x) => x.x.length).length} with snowmobile dates); open to snowmobiles, left out: ${skipped.length} (${[...new Set(skipped)].join(", ")})`);
  if (unread.length) console.log(`::warning::Regulation areas left out, dates not read: ${unread.join("; ")}`);
  if (unmatched.length) log(`Not in today's regulation text, left out: ${[...new Set(unmatched)].join("; ")}`);
} catch (e) {
  failed++; log(`Motor Vehicle Prohibition Regulation closures failed (${e.message}), keeping last good data`);
  out.mv = old.mv || []; out.mvr = old.mvr || {}; out.mvAt = old.mvAt || "";
}

try {
  const fs = await wfs("WHSE_WATER_MANAGEMENT.WLS_COMMUNITY_WS_PUB_SVW", "CW_STATUS = 'DESIGNATED'",
    ["WLS_CW_SYSID", "CW_NAME", "CW_SOURCE_NAME", "ORGANIZATION", "CW_DATE_CREATED", "CW_LEGISLATION"], "SHAPE");
  out.ws = fs.filter((f) => f.geometry).map((f) => {
    const p = f.properties, shape = shapeOf(f.geometry, 70, r4);   // big, plain outlines: about 70 m and 4 decimals keep the file small
    return { id: "cw-" + p.WLS_CW_SYSID, n: tidy(p.CW_NAME), src: tidy(p.CW_SOURCE_NAME), org: tidy(p.ORGANIZATION), d: String(p.CW_DATE_CREATED || "").slice(0, 10), law: tidy(p.CW_LEGISLATION), b: boxOf(shape), s: shape };
  }).filter((x) => x.s.length).sort((a, b) => a.n.localeCompare(b.n));
  if (out.ws.length < 300) throw new Error(`only ${out.ws.length} watersheds (about 466 expected)`);
  out.wsAt = out.builtAt;
  log(`Community watersheds: ${out.ws.length}`);
} catch (e) {
  failed++; log(`Community watersheds failed (${e.message}), keeping last good data`);
  out.ws = old.ws || []; out.wsAt = old.wsAt || "";
}

// Parks (see the top). One entry per park, its pieces together; outlines 35 to 200 m by size, 4 decimals.
try {
  const tolOf = (m2) => (m2 > 1e9 ? 200 : m2 > 1e8 ? 120 : m2 > 1e7 ? 70 : 35);
  const title = (n) => tidy(n).toLowerCase().replace(/(^|[\s\-(./])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => "Mc" + c.toUpperCase()).replace(/\b(And|Of|The|At)\b/g, (w) => w.toLowerCase()).replace(/^./, (c) => c.toUpperCase());
  // Each layer on its own: one that fails keeps its parks from the last good run.
  const prev = (t) => (old.parks || []).filter((x) => (t === "pp" ? x.t === "pp" || x.t === "ra" : x.t === t));
  const kept = [];
  const one = (name, filter, t) => wfs(name, filter, null).catch((e) => { log(`${name} failed (${e.message}), keeping its last good parks`); kept.push(...prev(t)); return []; });
  const pp = await one("WHSE_TANTALIS.TA_PARK_ECORES_PA_SVW", "PROTECTED_LANDS_DESIGNATION IN ('PROVINCIAL PARK','RECREATION AREA')", "pp");
  const cons = await one("WHSE_TANTALIS.TA_CONSERVANCY_AREAS_SVW", "", "cons");
  const np = await one("WHSE_ADMIN_BOUNDARIES.CLAB_NATIONAL_PARKS", "", "np");
  const byName = new Map();
  // Islets and holes under a quarter of a square kilometre are left out of a park with bigger pieces (Gwaii Haanas alone
  // has about 1,900 islands): no snowmobile goes there, and they would make the file several times bigger.
  const km2 = (r) => { const k = 111.32 * Math.cos(r[0][0] * Math.PI / 180); let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][1] * k + r[i][1] * k) * (r[j][0] - r[i][0]) * 110.54; return Math.abs(a / 2); };
  const add = (t, n, f, m2) => {
    if (!f.geometry || !n) return;
    let shape = shapeOf(f.geometry, tolOf(m2 || 0), r4).map((p) => [p[0], ...p.slice(1).filter((h) => km2(h) >= 0.25)]);
    if (shape.some((p) => km2(p[0]) >= 0.25)) shape = shape.filter((p) => km2(p[0]) >= 0.25);
    const k = t + "|" + n;
    if (!shape.length) return;
    if (!byName.has(k)) byName.set(k, { t, n, s: [] });
    byName.get(k).s.push(...shape);
  };
  for (const f of pp) { const p = f.properties; add(p.PROTECTED_LANDS_DESIGNATION === "RECREATION AREA" ? "ra" : "pp", title(p.PROTECTED_LANDS_NAME), f, p.FEATURE_AREA_SQM); }
  for (const f of cons) { const p = f.properties; add("cons", title(p.CONSERVANCY_AREA_NAME), f, p.FEATURE_AREA_SQM); }
  for (const f of np) { const p = f.properties; add("np", tidy(p.ENGLISH_NAME).replace(/ of Canada$/, ""), f, p.FEATURE_AREA_SQM); }
  out.parks = [...[...byName.values()].map((x) => ({ id: `pk-${x.t}-${x.n.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`, t: x.t, n: x.n, b: boxOf(x.s), s: x.s })), ...kept].sort((a, b) => a.n.localeCompare(b.n));
  if (out.parks.filter((x) => x.t === "pp").length < 500 || !out.parks.some((x) => x.t === "np")) throw new Error(`only ${out.parks.length} parks`);
  out.parksAt = out.builtAt;
  log(`Parks: ${out.parks.length} (${["pp", "ra", "cons", "np"].map((t) => `${out.parks.filter((x) => x.t === t).length} ${t}`).join(", ")}), ${(JSON.stringify(out.parks).length / 1024).toFixed(0)} KB`);
} catch (e) {
  failed++; log(`Parks failed (${e.message}), keeping last good data`);
  out.parks = old.parks || []; out.parksAt = old.parksAt || "";
}

// Each closure names the community watersheds that lie mostly inside it (half or more of a grid of points over the
// watershed), so the box can say "Includes Twentyone Mile Community Watershed": the tester didn't see Sproatt's watershed
// closure because the Callaghan zone that holds it carries only its plan name.
{
  const inRing = (la, lo, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [ya, xa] = r[i], [yb, xb] = r[j]; if ((ya > la) !== (yb > la) && lo < ((xb - xa) * (la - ya)) / (yb - ya) + xa) c = !c; } return c; };
  const inShape = (la, lo, x) => la >= x.b[0] && la <= x.b[2] && lo >= x.b[1] && lo <= x.b[3] && x.s.some((p) => inRing(la, lo, p[0]) && !p.slice(1).some((h) => inRing(la, lo, h)));
  const pts = new Map();
  for (const w of out.ws || []) {
    const ps = [];
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { const la = w.b[0] + (w.b[2] - w.b[0]) * (i + 0.5) / 16, lo = w.b[1] + (w.b[3] - w.b[1]) * (j + 0.5) / 16; if (inShape(la, lo, w)) ps.push([la, lo]); }
    pts.set(w.id, ps);
  }
  for (const z of [...(out.closed || []), ...(out.mv || [])]) {
    const cw = [];
    for (const w of out.ws || []) {
      if (w.b[0] > z.b[2] || w.b[2] < z.b[0] || w.b[1] > z.b[3] || w.b[3] < z.b[1]) continue;
      const ps = pts.get(w.id); if (!ps.length) continue;
      if (ps.filter(([la, lo]) => inShape(la, lo, z)).length >= ps.length / 2) cw.push(w.n);
    }
    if (cw.length) z.cw = [...new Set(cw)]; else delete z.cw;
  }
  const s2 = (out.closed || []).filter((z) => z.cw).map((z) => `${z.n}: ${z.cw.join(", ")}`);
  log(`Watersheds inside Sea to Sky closed zones: ${s2.join("; ") || "none"}`);
}

// Known closures that must never go missing (alex 2026-12-13, after the tester missed Sproatt's watershed closure:
// "double-check everywhere to make sure it doesn't happen somewhere else"). A miss fails the job, so the site keeps its
// last good copy and the red run shows it.
const KNOWN = [
  ["the Callaghan zone, holding Twentyone Mile Community Watershed (Sproatt)", () => (out.closed || []).some((z) => z.n === "Callaghan" && (z.cw || []).some((w) => /Twentyone Mile/.test(w)))],
  ["the Cloudburst zone", () => (out.closed || []).some((z) => z.n === "Cloudburst")],
  ["Mount Brew's zone", () => (out.closed || []).some((z) => /Brew/.test(z.n))],
  ["Hart Ranges caribou closures (Schedule 5)", () => (out.mv || []).filter((x) => x.g === "Hart Ranges").length >= 10],
  ["Wells Gray/Thompson/Revelstoke/Shuswap caribou closures (Schedule 5)", () => (out.mv || []).filter((x) => /^Wells Gray/.test(x.g)).length >= 10],
  ["Upper Fraser/Quesnel Highland caribou closures (Schedule 5)", () => (out.mv || []).filter((x) => /^Upper Fraser/.test(x.g)).length >= 10],
  ["Central Kootenay closures (Schedule 5)", () => (out.mv || []).some((x) => x.g === "Central Kootenay")],
  ["Peace Alpine, with its November 1 to April 30 snowmobile exception", () => (out.mv || []).some((x) => x.n === "Peace Alpine" && x.x.some((w) => w[0] === 1101 && w[1] === 430))],
  ["the Twentyone Mile Community Watershed", () => (out.ws || []).some((w) => /Twentyone Mile/.test(w.n))],
  ["Garibaldi Park", () => (out.parks || []).some((x) => x.t === "pp" && /^Garibaldi Park$/.test(x.n))],
  ["Mount Revelstoke National Park", () => (out.parks || []).some((x) => x.t === "np" && /Mount Revelstoke/.test(x.n))],
];
// Each check belongs to a part; a part kept from before (its source didn't answer) isn't checked again, so the parts
// that did build are still saved.
const fresh = { closed: !!out.closedAt && out.closedAt === out.builtAt, mv: !!out.mvAt && out.mvAt === out.builtAt, ws: !!out.wsAt && out.wsAt === out.builtAt, parks: !!out.parksAt && out.parksAt === out.builtAt };
const part = (n) => (/Callaghan/.test(n) ? out.closed && fresh.closed && fresh.ws : /Park$/.test(n) ? fresh.parks : /zone/.test(n) ? fresh.closed : /watershed$/i.test(n) ? fresh.ws : fresh.mv);
const missing = KNOWN.filter(([n, ok]) => part(n) && !ok()).map(([n]) => n);
if (missing.length) { console.error(`Known closures missing: ${missing.join("; ")}. Not saved.`); process.exit(1); }
if (failed === 4 && !old.closed) process.exit(1);
log(`Known closures all present (${KNOWN.length} checks)`);

const { parks, parksAt, ...zones } = out;
writeFileSync(OUT, JSON.stringify(zones));
writeFileSync(OUT_PARKS, JSON.stringify({ v: 1, builtAt: out.builtAt, parksAt, parks }));
log(`Wrote data/sled-parks.json (${(JSON.stringify(parks).length / 1024).toFixed(0)} KB)`);
log(`Wrote data/sled-zones.json (${(JSON.stringify(zones).length / 1024).toFixed(0)} KB)${failed ? `, ${failed} part(s) kept from before` : ""}`);
