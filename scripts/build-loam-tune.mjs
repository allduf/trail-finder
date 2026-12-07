// Loam tuned by rider reports. Run every night by .github/workflows/loam-tune.yml; writes data/loam-tune.json.
// Riders post "Dry", "Tacky, loamy" or "Muddy" on a trail (reports.js, Supabase table trail_reports). For each report
// this reads the Loam index the app would have shown at that spot at that hour (Open-Meteo soil moisture, the same
// 0.02° cell as cellOf() in index.html), then finds, per zone, how far the model's number is off from what riders felt:
//   Dry          should read under 20 (Dry and dusty)
//   Tacky, loamy should read 20 to 59 (Tacky or Damp, prime loam)
//   Muddy        should read 60 or more (Wet and muddy, Saturated)
// The shift is the smallest move (-25 to +25) that puts the most reports in their band. With few reports it leans on
// the region's shift, and the region leans on the whole area's, and that on 0 (no change), so one odd report can't
// swing a zone. index.html adds the zone's shift to every Loam reading there (lmiAt), so the bands stay 40-59 = prime
// everywhere and every list, pin, alert and trail shows the same tuned number. scripts/push-loam.mjs reads it too.
import { readFileSync, writeFileSync } from "node:fs";

const SUPABASE_URL = "https://fohdmserpbkurcvcrbbb.supabase.co";
const root = new URL("../", import.meta.url);
const html = readFileSync(new URL("index.html", root), "utf8");
// Reports are public (anyone can read them), so the site's own public key reads them.
const KEY = process.env.SUPABASE_SECRET_KEY || readFileSync(new URL("account.js", root), "utf8").match(/SUPABASE_ANON_KEY = "([^"]+)"/)[1];

const DAYS = 730;          // reports from the last two years
const LEAN = 8;            // a zone with 8 reports counts half its own fit, half its region's
const MAX = 25;            // never move the number more than this
const BAND = { dry: [0, 19], tacky: [20, 59], muddy: [60, 100] };
// Hand-entered points from riders we know (data/loam-calibration.json) can say more than the three report words.
// They are trusted: after the fit, each zone's shift is kept inside the range that puts its trusted points in their band.
const HAND_BAND = { ...BAND, "prime-dry": [40, 44], prime: [40, 59], "prime-wet": [55, 59] };

const ZONES = [...html.matchAll(/\{ id: "(\w+)", name: "([^"]+)", box: \[([^\]]+)\] \}/g)].map((m) => ({ id: m[1], name: m[2], box: m[3].split(",").map(Number) }));
const alberta = JSON.parse(html.match(/const ALBERTA_ZONES = (\[[^\]]+\])/)[1]);
const REGIONS = [...html.matchAll(/\{ id: "(\w+)", name: "[^"]+", short: "[^"]+", ids: (\[[^\]]+\]|ALBERTA_ZONES) \}/g)]
  .map((m) => ({ id: m[1], ids: m[2] === "ALBERTA_ZONES" ? alberta : JSON.parse(m[2]) }));
if (ZONES.length < 2 || REGIONS.length < 2) throw new Error("Couldn't read the zones and regions from index.html");
const zoneAt = (lat, lon) => ZONES.find((z) => lat >= z.box[0] && lat <= z.box[2] && lon >= z.box[1] && lon <= z.box[3]);
const regionOf = (zone) => REGIONS.find((r) => r.ids.includes(zone));

// ---------- the reports ----------
const headers = { apikey: KEY, ...(KEY.startsWith("sb_") ? {} : { Authorization: `Bearer ${KEY}` }) };
const since = new Date(Date.now() - DAYS * 864e5).toISOString();
const res = await fetch(`${SUPABASE_URL}/rest/v1/trail_reports?select=user_id,lat,lon,condition,note,created_at&condition=in.(dry,tacky,muddy)&created_at=gte.${since}&order=created_at`, { headers });
if (!res.ok) throw new Error(`Supabase trail_reports: HTTP ${res.status} ${await res.text()}`);
const cellOf = (lat, lon) => `${(Math.round(lat * 50) / 50).toFixed(2)},${(Math.round(lon * 50) / 50).toFixed(2)}`;
const seen = new Set(), reports = [];
for (const r of await res.json()) {
  // Posted later from a phone with no signal ("(from Oct 3, 4:10 pm) ..."): the hour it was ridden isn't known for sure.
  if (r.note && r.note.startsWith("(from ")) continue;
  const cell = cellOf(r.lat, r.lon), hour = r.created_at.slice(0, 13) + ":00";
  // One report per rider, spot and day, so posting on five trails of one ride counts once.
  const once = `${r.user_id} ${cell} ${hour.slice(0, 10)}`;
  if (seen.has(once)) continue;
  seen.add(once);
  const z = zoneAt(r.lat, r.lon);
  reports.push({ cell, hour, c: r.condition, lat: r.lat, lon: r.lon, zone: z && z.id, region: z && regionOf(z.id) && regionOf(z.id).id });
}
console.log(`${reports.length} dry, tacky or muddy report(s) to compare.`);
// The reading the app showed is in the point, so no forecast archive is needed for it.
const hand = (() => { try { return JSON.parse(readFileSync(new URL("data/loam-calibration.json", root), "utf8")); } catch { return null; } })();
const trusted = [];
for (const p of (hand && hand.v === 1 && hand.points) || []) {
  if (!HAND_BAND[p.felt] || !Number.isFinite(p.reading) || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) { console.log(`Skipped a hand point: ${JSON.stringify(p)}`); continue; }
  const z = zoneAt(p.lat, p.lon);
  trusted.push({ cell: cellOf(p.lat, p.lon), hour: p.date, c: p.felt, v: p.reading, trusted: true, zone: z && z.id, region: z && regionOf(z.id) && regionOf(z.id).id });
}
console.log(`${trusted.length} hand-entered point(s).`);

// ---------- the Loam index at each report's spot and hour (lmiAt in index.html, before tuning) ----------
// Each soil's own scale (soilScale and soilAt in index.html; data/loam-soil.json from scripts/build-loam-soil.py).
const SOILS = { 3: [0.042, 0.196, 0.364], 4: [0.1, 0.26, 0.445], 5: [0.11, 0.34, 0.455], 6: [0.185, 0.37, 0.475], 7: [0.257, 0.463, 0.507], 8: [0.265, 0.763, 0.863] };
function soilScale(v, soil) {
  const [pwp, fc, full] = SOILS[soil] || SOILS[4], dry = pwp - 0.125 * (fc - pwp), wet = fc + 0.865 * (full - fc);
  return v < fc ? (v - dry) / (fc - dry) * 53 : 53 + (v - fc) / (wet - fc) * 47;
}
const loamSoil = (() => { try { return JSON.parse(readFileSync(new URL("data/loam-soil.json", root), "utf8")); } catch { return null; } })();
const soilAt = (key) => {
  if (!loamSoil || loamSoil.v !== 1 || !key) return 4;
  const [lat, lon] = key.split(",").map(Number), row = loamSoil.rows[Math.round((lat - loamSoil.lat0) / loamSoil.step)];
  return (row && +row[Math.round((lon - loamSoil.lon0) / loamSoil.step)]) || 4;
};
// The local ground (data/loam-ground.json from scripts/build-loam-soilgrids.py), as groundAt in index.html.
const loamGround = (() => { try { const j = JSON.parse(readFileSync(new URL("data/loam-ground.json", root), "utf8")); return j.v === 1 ? j : null; } catch { return null; } })();
const groundAt = (key) => {
  if (!loamGround || !key) return 0;
  const [lat, lon] = key.split(",").map(Number), row = loamGround.rows[Math.round((lat - loamGround.lat0) / loamGround.step)];
  const c = row && row[Math.round((lon - loamGround.lon0) / loamGround.step)];
  return c && c !== "." ? c.charCodeAt(0) - 75 : 0;
};
function lmiAt(h, i, key) {
  const a = h.soil_moisture_0_to_1cm[i], b = h.soil_moisture_1_to_3cm[i], c = h.soil_moisture_3_to_9cm[i];
  if (a == null || b == null || c == null) return null;
  const v = 0.5 * a + 0.3 * b + 0.2 * c;
  return Math.round(Math.max(0, Math.min(100, soilScale(v, soilAt(key)) + groundAt(key))));
}
const SOIL = "&hourly=soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm&timezone=GMT";
const byCell = new Map();
reports.forEach((r) => { if (!byCell.has(r.cell)) byCell.set(r.cell, []); byCell.get(r.cell).push(r); });
const day = (d) => d.toISOString().slice(0, 10);
for (const [cell, list] of byCell) {
  const [lat, lon] = cell.split(","), first = list[0].hour.slice(0, 10), last = list[list.length - 1].hour.slice(0, 10);
  // The model's archive of past forecasts (the same model the app reads), then the last 3 months of the live
  // forecast for the newest hours the archive doesn't have yet.
  const urls = [`https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&start_date=${first}&end_date=${last > day(new Date()) ? day(new Date()) : last}${SOIL}`];
  if (Date.now() - Date.parse(last) < 90 * 864e5) urls.push(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&past_days=92&forecast_days=1${SOIL}`);
  for (const url of urls) {
    if (list.every((r) => r.v != null)) break;
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 120)}`);
      const j = await r.json(), h = j.hourly, at = new Map(h.time.map((t, i) => [t, i]));
      list.forEach((x) => { if (x.v == null && at.has(x.hour)) { x.v = lmiAt(h, at.get(x.hour), cell); x.el = j.elevation; } });
    } catch (e) { console.log(`Open-Meteo at ${cell}: ${e.message}`); }
    await new Promise((ok) => setTimeout(ok, 400));
  }
}
const read = reports.filter((r) => r.v != null).concat(trusted);
read.forEach((r) => console.log(`  ${r.hour} ${r.cell} ${r.zone || "-"}: rider said ${r.c}, Loam index ${r.v}`));
console.log(`Loam index read for ${read.length - trusted.length} of ${reports.length}, plus ${trusted.length} hand-entered.`);

// ---------- the shift per zone ----------
// How far each report is from its band after a shift; the best shift has the least in total, the smallest move on a tie.
const miss = (list, s) => list.reduce((a, r) => { const v = Math.max(0, Math.min(100, r.v + s)), [lo, hi] = HAND_BAND[r.c]; return a + Math.max(0, lo - v, v - hi); }, 0);
function fit(list, lean) {
  const n = list.length;
  if (!n) return { shift: lean, n: 0 };
  let best = 0, bestMiss = Infinity;
  for (let s = 0; s <= MAX; s++) for (const t of s ? [s, -s] : [0]) { const m = miss(list, t); if (m < bestMiss) { bestMiss = m; best = t; } }
  const inBand = (s) => list.filter((r) => miss([r], s) === 0).length;
  const shift = Math.round((n * best + LEAN * lean) / (n + LEAN));
  const count = (c) => list.filter((r) => r.c === c).length;
  const prime = list.filter((r) => r.c.startsWith("prime")).length;
  return { shift, n, ...(prime ? { prime } : {}), own: best, inBandBefore: inBand(0), inBandAfter: inBand(shift), dry: count("dry"), tacky: count("tacky"), muddy: count("muddy") };
}
// Hand-entered points count only in their own zone, so one point can't move the whole region or country.
const crowd = read.filter((r) => !r.trusted);
const all = fit(crowd, 0), regions = {}, zones = {};
REGIONS.forEach((g) => { regions[g.id] = fit(crowd.filter((r) => r.region === g.id), all.shift); });
ZONES.forEach((z) => {
  const g = regionOf(z.id);
  zones[z.id] = fit(read.filter((r) => r.zone === z.id), g ? regions[g.id].shift : all.shift);
  // Trusted points: the shifts that put every one of them in its band (lo..hi). If they agree, keep the shift in there.
  const tr = read.filter((r) => r.trusted && r.zone === z.id);
  if (!tr.length) return;
  const lo = Math.max(...tr.map((r) => HAND_BAND[r.c][0] - r.v)), hi = Math.min(...tr.map((r) => HAND_BAND[r.c][1] - r.v));
  if (lo > hi) { console.log(`  ${z.id}: hand-entered points disagree, not forced`); return; }
  const s = Math.max(-MAX, Math.min(MAX, Math.max(lo, Math.min(hi, zones[z.id].shift))));
  if (s !== zones[z.id].shift) zones[z.id] = { ...zones[z.id], shift: s, inBandAfter: zones[z.id].n - read.filter((r) => r.zone === z.id && miss([r], s) > 0).length };
  zones[z.id].hand = tr.length;
});
Object.entries(zones).filter(([, z]) => z.n || z.shift).forEach(([id, z]) => console.log(`  ${id}: shift ${z.shift > 0 ? "+" : ""}${z.shift} from ${z.n} report(s)` +
  (z.n ? ` (own fit ${z.own}, in band ${z.inBandBefore} before, ${z.inBandAfter} after)` : " (from its region)")));

// ---------- by height ----------
// alex 2026-12-07: "sometimes the top of a trail is wet and the second part is prime". The soil model gives one reading
// per square and doesn't change it with height, so a height effect can only come from riders: each report's height
// (Open-Meteo's elevation at the report spot) against its cell's model height (el). per100m: how many Loam index points
// to add for each 100 m above the cell's height (index.html loamSplit colours a trail along its length with it). It
// stays 0 until there are HT_MIN reports spread over HT_SPREAD m of height, and leans on 0 like the zone shifts.
const HT_MIN = 20, HT_SPREAD = 300, HT_MAX = 8, HT_LEAN = 20;
const needH = crowd.filter((r) => Number.isFinite(r.el));
for (let i = 0; i < needH.length; i += 100) {
  const chunk = needH.slice(i, i + 100);
  for (let tries = 0; tries < 2; tries++) {   // once more after a pause (a 429 after the forecast calls above)
    await new Promise((ok) => setTimeout(ok, tries ? 5000 : 400));
    try {
      const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${chunk.map((x) => x.lat.toFixed(5)).join(",")}&longitude=${chunk.map((x) => x.lon.toFixed(5)).join(",")}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const e = (await r.json()).elevation || [];
      chunk.forEach((x, k) => { if (Number.isFinite(e[k])) x.h = e[k]; });
      break;
    } catch (e) { console.log(`Open-Meteo elevation: ${e.message}`); }
  }
}
const withH = needH.filter((r) => Number.isFinite(r.h));
let height = { per100m: 0, n: withH.length };
if (withH.length >= HT_MIN) {
  const dh = withH.map((r) => r.h - r.el), spread = Math.max(...dh) - Math.min(...dh);
  height.spread = Math.round(spread);
  if (spread >= HT_SPREAD) {
    const shiftOf = (r) => (r.zone && zones[r.zone] ? zones[r.zone].shift : all.shift);
    const missK = (k) => withH.reduce((a, r) => { const v = Math.max(0, Math.min(100, r.v + shiftOf(r) + k * (r.h - r.el) / 100)), [lo, hi] = HAND_BAND[r.c]; return a + Math.max(0, lo - v, v - hi); }, 0);
    let best = 0, bestMiss = missK(0);
    for (let s = 0.5; s <= HT_MAX; s += 0.5) for (const k of [s, -s]) { const m = missK(k); if (m < bestMiss) { bestMiss = m; best = k; } }
    height = { ...height, own: best, per100m: Math.round(withH.length * best / (withH.length + HT_LEAN) * 2) / 2 };
  }
}
console.log(`By height: ${height.per100m} per 100 m from ${withH.length} report(s) with a height${height.spread != null ? `, spread ${height.spread} m` : ""}.`);

const out = { v: 1, builtAt: new Date().toISOString(), reports: read.length, bands: BAND, all, regions, zones, height };
writeFileSync(new URL("data/loam-tune.json", root), JSON.stringify(out, null, 1) + "\n");
console.log(`Whole area: shift ${all.shift} from ${all.n} report(s). Wrote data/loam-tune.json.`);
