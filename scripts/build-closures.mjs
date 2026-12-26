// Nightly job (see .github/workflows/closures-data.yml): closures and warnings from the land managers, for the
// "🚧 Closures and warnings" layer and the trail details (closures.js). alex, 2026-10-24: "closures and warnings from
// clubs and land managers shown on the map".
//
// Writes data/closures.json from these official sources (each that fails keeps its last good part):
//  - Alberta Parks trail reports (Kananaskis Country, Bragg Creek, Canmore, Glenbow Ranch): each area's report (updated
//    date, conditions, closures) and its table of trails, with each trail's status (Open, Closed, Caution...), warning,
//    length and permitted activities (bikes, e-bikes). albertaparks.ca, scraped from the report pages.
//  - BC Parks advisories (bcparks.ca's public API): trail closures, wildlife, hazards, washouts, bridges, road closures...
//    for every BC park (all of BC since 2026-10-26, alex: "make it available everywhere"), with the park's centre (BC
//    Parks gives no spot for an advisory).
//  - Parks Canada bulletins (the national parks with trails, from Pacific Rim to Gros Morne): area closures, bear warnings
//    and trail restrictions (the lists on parks.canada.ca; camping, fishing and boating ones are left out), with the park's middle.
//  - Ontario Parks alerts (ontarioparks.ca/alerts): trail and bridge closures, washouts and wildlife warnings, placed at
//    the park (its spot looked up once on OpenStreetMap's Nominatim and kept in the file).
//  - Alberta Parks advisories for every park in the province ("aa") and Nova Scotia Parks' ("ns"), 2026-12-26: closed
//    trails and parks, washed-out bridges, wildlife (scripts/park-advisories.mjs; which sources were left out, and why).
//
// Run: node scripts/build-closures.mjs   (Node 18 or newer, no packages needed; ONLY=ab|bc|pc|on|aa|ns runs one part)

import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { albertaAdvisories, novaScotiaAdvisories, LISTS } from "./park-advisories.mjs";

const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("index.html", root), "utf8");
const DATA = new URL("data/", root);
const OUT = new URL("closures.json", DATA);
const UA = "Mozilla/5.0 (compatible; trail-finder closures data; https://github.com/allduf/trail-finder)";
const ONLY = process.env.ONLY || "";
const ZONES = [...html.matchAll(/\{ id: "(\w+)", name: "([^"]+)", box: \[([^\]]+)\] \}/g)].map((m) => ({ id: m[1], name: m[2], box: m[3].split(",").map(Number) }));
if (ZONES.length < 2) throw new Error("Couldn't read the zones from index.html");
const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
if (!existsSync(DATA)) mkdirSync(DATA);
const old = (() => { try { return JSON.parse(readFileSync(OUT, "utf8")); } catch { return {}; } })();

async function get(url, type = "text") {
  let last;
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": UA, Accept: type === "json" ? "application/json" : "text/html" }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return type === "json" ? await res.json() : await res.text();
    } catch (e) { last = e; await sleep(5000 * (i + 1)); }
  }
  throw new Error(`${url}: ${last.message}`);
}
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
const text = (h) => decode(String(h || "").replace(/<(br|\/p|\/li|\/div|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/[ \t ]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);

// ---------- Alberta Parks trail reports ----------
const AP = "https://www.albertaparks.ca";
const AP_LIST = "/parks/kananaskis/kananaskis-country/advisories-public-safety/trail-reports/";
// Each report area's rough middle, so the site can pick the right "Loop A" when two areas share a trail name.
const AP_AREAS = {
  "bow-valley": [51.06, -115.1], "brown-lowery": [50.82, -114.53], "canmore-and-area": [51.08, -115.33], "canmore-nordic-centre": [51.09, -115.39],
  "elbow-valley": [50.88, -114.78], "glenbow-ranch": [51.17, -114.42], "kananaskis-valley": [50.93, -115.13], "peter-lougheed": [50.68, -115.17],
  "sandy-mcnabb": [50.63, -114.48], "sheep-and-highwood": [50.62, -114.62], "sibbald-flats": [51.06, -114.87], "spray-valley": [50.88, -115.35],
  "west-bragg-creek": [50.94, -114.6],
};
const ACT = { "Biking/Cycling": "bike", "E-bikes": "ebike", Hiking: "hike", "Horseback Riding": "horse", "Fat Biking": "fatbike", "Cross-country Skiing": "ski", Snowshoeing: "snowshoe", "Off-highway Vehicles": "ohv" };
function apReport(slug, page) {
  const main = page.slice(page.indexOf("Print Report") > 0 ? page.indexOf("Print Report") : 0);
  const updated = (page.match(/Updated:\s*(?:<[^>]+>\s*)*([A-Z][a-z]+ \d{1,2}, \d{4})/) || [])[1] || null;
  const tableAt = main.indexOf('id="exampleTr"');
  const intro = text(tableAt > 0 ? main.slice(0, main.lastIndexOf("<table", tableAt)) : main.slice(0, 20000)).replace(/^Print Report\s*/, "");
  const lines = intro.split("\n").map((l) => l.trim()).filter(Boolean);
  const cut = lines.findIndex((l) => /^(Maps|Trail Name)$/i.test(l));
  const body = (cut > 0 ? lines.slice(0, cut) : lines);
  // "Closures:" is followed by pairs of lines: "<trails>:" then the reason, until "Notes:" or the end.
  const ci = body.findIndex((l) => /^closures:?$/i.test(l)), ni = body.findIndex((l, k) => k > ci && /^(notes|warnings|cautions|advisories):?$/i.test(l));
  const closures = [];
  if (ci >= 0) {
    const part = body.slice(ci + 1, ni > ci ? ni : ci + 12);
    for (let k = 0; k < part.length; k++) {
      if (/:$/.test(part[k]) && part[k + 1] && !/:$/.test(part[k + 1])) { closures.push(clip(`${part[k]} ${part[k + 1]}`, 220)); k++; }
      else if (part[k].length > 3) closures.push(clip(part[k], 220));
    }
  }
  const note = clip(body.slice(0, ci >= 0 ? ci : 3).filter((l) => !/^updated:?$/i.test(l) && !/^[A-Z][a-z]+ \d{1,2}, \d{4}\s*\|?$/.test(l)).join(" "), 600);
  const trails = [];
  const rows = tableAt > 0 ? main.slice(tableAt).split(/<tr[\s>]/).slice(2) : [];
  for (const row of rows) {
    const cells = row.split(/<td/).slice(1);
    if (cells.length < 4) continue;
    const a = cells[0].match(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    const name = text(a ? a[2] : cells[0].replace(/^[^>]*>/, "")).split("\n")[0].trim();
    if (!name) continue;
    const warn = text((cells[0].match(/<div class="fs15">([\s\S]*?)<\/div>/) || [])[1] || "");
    const acts = [...cells[1].matchAll(/alt="([^"]+)"/g)].map((m) => ACT[m[1]] || m[1].toLowerCase());
    const km = parseFloat(text(cells[2].replace(/^[^>]*>/, ""))) || null;
    const st = text(cells[3].replace(/^[^>]*>/, "")).split("\n")[0].trim() || null;
    trails.push({ n: name, st, ...(warn ? { warn: clip(warn, 300) } : {}), act: [...new Set(acts)], ...(km ? { km } : {}), ...(a ? { url: AP + a[1] } : {}) });
  }
  return { id: slug, name: decode((page.match(/<title>\s*([^|<]+?)\s*\|/) || [])[1] || slug), c: AP_AREAS[slug] || null, url: AP + AP_LIST + slug + "/", updated, note, closures, trails };
}
async function albertaParks() {
  const list = await get(AP + AP_LIST);
  const slugs = [...new Set([...list.matchAll(/href="\/parks\/kananaskis\/kananaskis-country\/advisories-public-safety\/trail-reports\/([a-z0-9-]+)\/"/g)].map((m) => m[1]))];
  if (!slugs.length) throw new Error("no report areas found on the list page");
  const out = [];
  for (const slug of slugs) {
    try {
      const r = apReport(slug, await get(AP + AP_LIST + slug + "/"));
      out.push(r);
      log(`  Alberta Parks ${r.name}: updated ${r.updated || "?"}, ${r.trails.length} trails (${r.trails.filter((t) => !/^open$/i.test(t.st || "")).length} not open), ${r.closures.length} closures`);
    } catch (e) { log(`  Alberta Parks ${slug}: ${e.message}`); }
    await sleep(1500);
  }
  if (!out.some((r) => r.trails.length)) throw new Error("no trail tables read");
  return out;
}

// ---------- BC Parks advisories ----------
const BCP = "https://bcparks.api.gov.bc.ca/api";
// Event types that don't matter on a bike (camping, water, parking...).
const BCP_SKIP = /^(boil water advisory|drinking water|parking|reservations|campfires|pets|cultural|volunteer|thieves|noise|hours of operation|campground|camping|facilities unavailable|facility|boundary adjustment|off-road vehicles|water quality|marine|fishing|swimming|beach|boat launch|anchorage|dock|feedback|regulations|park policy|park management|ecosystem restoration|mooring)/i;
async function pages(path) {
  const out = [];
  for (let p = 1; p <= 30; p++) {
    const j = await get(`${BCP}/${path}${path.includes("?") ? "&" : "?"}pagination%5BpageSize%5D=100&pagination%5Bpage%5D=${p}`, "json");
    out.push(...(j.data || []));
    const pg = j.meta && j.meta.pagination;
    if (!pg || p >= pg.pageCount) break;
    await sleep(500);
  }
  return out;
}
async function bcParks() {
  const parks = new Map();
  for (const p of await pages("protected-areas")) if (p.latitude && p.longitude) parks.set(p.orcs, { name: p.protectedAreaName, c: [+p.latitude.toFixed(4), +p.longitude.toFixed(4)], url: p.url });
  log(`  BC Parks: ${parks.size} parks`);
  const out = [];
  for (const a of await pages("public-advisories")) {
    const type = (a.eventType && a.eventType.eventType) || "";
    if (BCP_SKIP.test(type) || (a.advisoryStatus && a.advisoryStatus.code && a.advisoryStatus.code !== "PUB")) continue;
    if (a.endDate && Date.parse(a.endDate) < Date.now()) continue;
    // Ecological reserves need a permit to enter at all: not riding places.
    const ps = (a.protectedAreas || []).filter((p) => !/ecological reserve/i.test(p.type || p.protectedAreaName || "")).map((p) => parks.get(p.orcs)).filter(Boolean);
    if (!ps.length) continue;
    out.push({ id: a.advisoryNumber || a.id, title: clip(text(a.title), 200), type, desc: clip(text(a.description), 360),
      urgency: (a.urgency && a.urgency.urgency) || null, safety: !!a.isSafetyRelated, closed: /closed/i.test((a.accessStatus && a.accessStatus.accessStatus) || ""),
      date: (a.advisoryDate || a.updatedDate || "").slice(0, 10) || null, until: a.endDate ? a.endDate.slice(0, 10) : null,
      ...(a.latitude && a.longitude ? { c: [+(+a.latitude).toFixed(4), +(+a.longitude).toFixed(4)] } : {}),
      parks: ps.map((p) => ({ name: p.name, c: p.c, url: p.url })) });
  }
  log(`  BC Parks: ${out.length} advisories that matter on a bike`);
  return out;
}

// ---------- Parks Canada bulletins ----------
// Each park: its page on parks.canada.ca, where its bulletins list is under it, and its middle (for its pin on the map).
const PC = {
  "Banff National Park": ["ab/banff", "bulletins", 51.178, -115.571], "Yoho National Park": ["bc/yoho", "bulletins", 51.396, -116.49],
  "Kootenay National Park": ["bc/kootenay", "bulletins", 50.65, -116.04], "Mount Revelstoke National Park": ["bc/revelstoke", "bulletins", 51.05, -118.15],
  "Glacier National Park": ["bc/glacier", "bulletins", 51.30, -117.52], "Jasper National Park": ["ab/jasper", "bulletins", 52.873, -118.082],
  "Waterton Lakes National Park": ["ab/waterton", "bulletins", 49.05, -113.91], "Elk Island National Park": ["ab/elkisland", "securite-safety/bulletins", 53.61, -112.86],
  "Pacific Rim National Park Reserve": ["bc/pacificrim", "bulletins", 49.04, -125.70], "Gulf Islands National Park Reserve": ["bc/gulf", "bulletins", 48.77, -123.20],
  "Kluane National Park and Reserve": ["yt/kluane", "securite-safety/bulletins", 60.75, -137.51], "Riding Mountain National Park": ["mb/riding", "securite-safety/bulletins", 50.66, -99.97],
  "Prince Albert National Park": ["sk/princealbert", "securite-safety/bulletins", 53.92, -106.06], "Grasslands National Park": ["sk/grasslands", "securite-safety/bulletins", 49.17, -107.43],
  "Bruce Peninsula National Park": ["on/bruce", "securite-safety/bulletins", 45.23, -81.60], "Pukaskwa National Park": ["on/pukaskwa", "securite-safety/bulletins", 48.59, -86.29],
  "Georgian Bay Islands National Park": ["on/georg", "securite-safety/bulletins", 44.88, -79.87], "Point Pelee National Park": ["on/pelee", "securite-safety/bulletins", 41.96, -82.52],
  "Thousand Islands National Park": ["on/1000", "securite-safety/bulletins", 44.45, -75.86], "Rouge National Urban Park": ["on/rouge", "securite-safety/bulletins", 43.82, -79.17],
  "La Mauricie National Park": ["qc/mauricie", "securite-safety/bulletins", 46.73, -72.97], "Fundy National Park": ["nb/fundy", "securite-safety/bulletins", 45.60, -65.03],
  "Kouchibouguac National Park": ["nb/kouchibouguac", "bulletin", 46.81, -64.97], "Cape Breton Highlands National Park": ["ns/cbreton", "bulletins", 46.73, -60.65],
  "Kejimkujik National Park": ["ns/kejimkujik", "securite-safety/bulletins", 44.38, -65.22], "Gros Morne National Park": ["nl/grosmorne", "bulletins", 49.59, -57.80],
  // 2026-12-25, with the parks saved for every trail in Canada (Hiking report N17).
  "Prince Edward Island National Park": ["pe/pei-ipe", "bulletins", 46.42, -63.08], "Forillon National Park": ["qc/forillon", "securite-safety/bulletins-important", 48.90, -64.35],
  "Mingan Archipelago National Park Reserve": ["qc/mingan", "securite-safety/bulletins", 50.22, -63.60], "Wood Buffalo National Park": ["nt/woodbuffalo", "securite_safety/bulletins", 59.55, -112.25],
  "Nahanni National Park Reserve": ["nt/nahanni", "securite-safety/bulletins", 61.55, -125.60], "Gwaii Haanas National Park Reserve": ["bc/gwaiihaanas", "bulletins", 52.35, -131.45],
};
const PC_KEEP = /closure|closed|warning|bear|wildlife|cougar|wolf|bicycl|bike|cycling|trail|hazard|washout|flood|fire/i;
const PC_SKIP = /campground|camping|paddl|angling|fishing|watercraft|scuba|cannabis|smok|vaping|alcohol|generator|quiet hours|firearm|base jump|paraglid|hang glid|horse|equine|equestrian|e-bikes|electric bicycles|no stopping|drone|swimming|motor vehicles is restricted/i;
async function parksCanada() {
  const out = [];
  // When parks.canada.ca stops answering GitHub's runners every page fails after about a minute of retries, and the
  // ~30 parks ran the job past its 20 minute limit (cancelled twice on 2026-12-20). Three failures in a row = the
  // site is down for us: stop, and keep what was read (or the last good bulletins).
  let missed = 0;
  const read = new Set();
  for (const [park, [path, list, lat, lon]] of Object.entries(PC)) {
    if (missed >= 3) { log(`  Parks Canada: 3 parks in a row failed, skipping the rest this run`); break; }
    try {
      const page = await get(`https://parks.canada.ca/pn-np/${path}/${list}`);
      const seen = new Set(), links = (page.match(/href="[^"]*bulletin[^"]*\/[0-9a-f-]{36}"/gi) || []).length;
      let read1 = 0;
      // Each link is followed by the day the bulletin was posted ("December 07, 2023"). Parks Canada keeps old ones
      // on the list (Cape Breton Highlands still lists 2022's "closed until further notice"), so the day is kept and
      // the app can tell an old bulletin from today's (Fable bug hunt 2026-12-10).
      for (const m of page.matchAll(/<a[^>]+href="([^"]*\/bulletins?(?:-important)?\/[0-9a-f-]{36})"[^>]*>([\s\S]*?)<\/a>(?:\s*<span[^>]*>\s*([A-Z][a-z]+ \d{1,2}, \d{4})\s*<\/span>)?/gi)) {
        const title = text(m[2]).replace(/\s+/g, " "); read1++;
        if (!title || seen.has(title) || !PC_KEEP.test(title) || PC_SKIP.test(title)) continue;
        seen.add(title);
        const day = m[3] ? new Date(`${m[3]} 12:00 UTC`) : null;
        out.push({ park, c: [lat, lon], title: clip(title, 200), url: new URL(m[1], "https://parks.canada.ca").href, ...(day && !isNaN(day) ? { date: day.toISOString().slice(0, 10) } : {}) });
      }
      log(`  Parks Canada ${park}: ${out.filter((b) => b.park === park).length} bulletins kept`);
      if (links && !read1) log(`  ::warning::Parks Canada ${park}: ${links} bulletin links and none read`);
      missed = 0; read.add(park);
    } catch (e) { missed++; log(`  Parks Canada ${park}: ${e.message}`); }
    await sleep(1500);
  }
  if (!out.length) throw new Error("no bulletins read");
  // Parks not read this run keep last run's bulletins, so one bad hour doesn't empty them. Then pcAt (the app's
  // "read" time for undated bulletins) stays at the older read, never claiming a fresh read of old bulletins.
  let carried = false;
  for (const b of old.pc || []) if (PC[b.park] && !read.has(b.park)) { out.push(b); carried = true; }
  if (carried && old.pcAt) out.keepAt = old.pcAt;
  return out;
}

// ---------- Ontario Parks alerts ----------
// One page lists every park's alerts: "<strong>Park name - Kind</strong></p><div ...>text</div>". Kept: the lines about
// trails, bridges, washouts, closures and wildlife; campground, beach, water and fee notices are not.
// A park's spot, looked up once on OpenStreetMap's Nominatim (one request a second); null when it isn't found.
// After two that fail it isn't asked again in this run: those parks wait for the next one (6 h), and the job goes on.
let noPlace = 0;
async function placed(pins, park, province) {
  if (!pins.has(park)) {
    if (noPlace >= 2) return null;
    await sleep(1100);
    try {
      const r = await get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ca&q=${encodeURIComponent(`${park}, ${province}`)}`, "json");
      pins.set(park, r[0] ? [+(+r[0].lat).toFixed(4), +(+r[0].lon).toFixed(4)] : null);
    } catch { noPlace++; pins.set(park, null); }
  }
  return pins.get(park);
}
const ON_KEEP = /trail|bridge|washout|wash-out|boardwalk|portage|bear|wildlife|hazard|flood|storm damage|blowdown/i;
const ON_SKIP = /^(campground|beach|water|fees?|reservation|comfort station|boat launch|sanitation)/i;
async function ontarioParks() {
  const page = await get("https://www.ontarioparks.ca/alerts");
  const pins = new Map(((old.on || []).filter((a) => a.c)).map((a) => [a.park, a.c]));
  const out = [];
  for (const m of page.matchAll(/<strong>([^<]+?)\s+-\s+([^<]+?)<\/strong>\s*<\/p>\s*<div[^>]*>([\s\S]*?)<\/div>/g)) {
    const park = text(m[1]).replace(/\s+/g, " "), kind = text(m[2]).replace(/\s+/g, " "), body = text(m[3]);
    if (!/park/i.test(park) || ON_SKIP.test(kind)) continue;
    // A park notice often lists several things: keep only its lines about trails and the like.
    const lines = body.split("\n").map((l) => l.replace(/^[-•\s]+/, "").trim())
      .filter((l) => l.length > 12 && ON_KEEP.test(l) && !/campsite|campground|trailer|sanitation|comfort station|reservation|beach|office|pool|cabin|yurt|store|visitor cent/i.test(l));
    if (!lines.length) continue;
    if (!await placed(pins, park, "Ontario")) continue;
    out.push({ park, c: pins.get(park), kind, title: clip(lines[0], 200), desc: clip(lines.slice(1).join(" "), 360),
      closed: lines.some((l) => /closed|closure/i.test(l)), url: "https://www.ontarioparks.ca/alerts" });
  }
  log(`  Ontario Parks: ${out.length} alerts that matter on a trail, in ${new Set(out.map((a) => a.park)).size} parks`);
  if (!out.length) throw new Error("no alerts read");
  return out;
}

// ---------- Alberta Parks (every park) and Nova Scotia Parks advisories: scripts/park-advisories.mjs ----------
// A park with no spot found is kept: a hike is matched to it by the park's name. Only the map's pin and the mountain
// bike cards, which go by distance, need the spot. "Kananaskis Country" is no one park: "wide", matched by a trail's name.
const oldPins = (list) => new Map((list || []).filter((a) => a.c).map((a) => [a.park, a.c]));
const nothing = (name, seen) => { if (!seen) throw new Error(`no ${name} advisories read: has the page changed?`); };
async function albertaAll() {
  const { seen, list } = albertaAdvisories(await get(LISTS.aa)), pins = oldPins(old.aa), out = [];
  nothing("Alberta Parks", seen);
  for (const a of list) {
    if (a.park === "Kananaskis Country") { out.push({ ...a, c: [50.9, -114.85], wide: true }); continue; }
    const c = await placed(pins, a.park, "Alberta");
    out.push(c ? { ...a, c } : a);
  }
  log(`  Alberta Parks: ${out.length} of ${seen} advisories matter on a trail, in ${new Set(out.map((a) => a.park)).size} parks (${out.filter((a) => !a.c).length} with no spot found)`);
  return out;
}
async function novaScotia() {
  const { seen, empty, list } = novaScotiaAdvisories(await get(LISTS.ns)), pins = oldPins(old.ns), out = [], known = new Map((old.ns || []).map((a) => [a.park, true]));
  nothing("Nova Scotia Parks", seen || empty);
  for (const { slug, ...a } of list) {
    // The page names the park in its words only: left out when there is no such park page (404). Any other answer (a
    // server that is down) keeps the notice.
    if (!known.has(a.park)) known.set(a.park, await fetch(LISTS.nsPark(slug), { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(30000) }).then((r) => r.status !== 404, () => true));
    if (!known.get(a.park)) { log(`  Nova Scotia Parks: no park page for "${a.park}", left out: ${a.title}`); continue; }
    const c = await placed(pins, a.park, "Nova Scotia");
    out.push(c ? { ...a, c } : a);
  }
  log(`  Nova Scotia Parks: ${out.length} of ${seen} advisories matter on a trail`);
  return out;
}

const builtAt = new Date().toISOString().slice(0, 19) + "Z";
const file = { v: 1, builtAt, ab: old.ab || [], abAt: old.abAt || null, bc: old.bc || [], bcAt: old.bcAt || null, pc: old.pc || [], pcAt: old.pcAt || null, on: old.on || [], onAt: old.onAt || null,
  aa: old.aa || [], aaAt: old.aaAt || null, ns: old.ns || [], nsAt: old.nsAt || null,
  pcParks: Object.keys(PC) };   // the parks whose bulletins are read: hike.js says so for a national park that isn't one
let failed = 0;
for (const [key, fn] of [["ab", albertaParks], ["bc", bcParks], ["pc", parksCanada], ["on", ontarioParks], ["aa", albertaAll], ["ns", novaScotia]]) {
  if (ONLY && ONLY !== key) continue;
  log(`${key}:`);
  try { file[key] = await fn(); file[key + "At"] = file[key].keepAt || builtAt; }
  catch (e) { failed++; log(`  failed (${e.message}), keeping the last good data`); }
  writeFileSync(OUT, JSON.stringify(file));   // after each source: a job stopped later keeps what was read
}
log(`Wrote data/closures.json: ${file.ab.length} Alberta Parks areas, ${file.bc.length} BC Parks advisories, ${file.pc.length} Parks Canada bulletins, ${file.on.length} Ontario Parks alerts, ${file.aa.length} Alberta and ${file.ns.length} Nova Scotia park advisories${failed ? `; ${failed} source(s) failed` : ""}.`);
if (failed === 6) process.exit(1);
