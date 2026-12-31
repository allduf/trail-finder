// Snow stations job (run by .github/workflows/avalanche-data.yml with the avalanche forecasts, every 2 hours), for
// "Snow stations" in the site's Skiing mode: what the snow is really doing, measured, not modelled.
//
// Writes data/snow-stations.json: every active BC Automated Snow Weather Station (the BC River Forecast Centre's snow
// pillows, mostly high in the mountains), with its height and the latest hourly readings:
//  - sd: snow depth now (cm), sd24 / sd72: how much it changed in the last 24 / 72 hours (a rise is new snow,
//    a drop is settling or melt), days: the snow depth at the same hour on each of the last 7 days (oldest first)
//  - swe: snow water equivalent (mm), ta: air temperature now (°C), lo24 / hi24: the last 24 hours' low and high
//  - at: when the latest reading was taken
// Sources (Open Government Licence - British Columbia): station list from DataBC
// (WHSE_WATER_MANAGEMENT.SSL_SNOW_ASWS_STNS_SP), hourly readings from env.gov.bc.ca/wsd/data_searches/snow/asws/data/
// (SD snow depth, SW snow water, TA air temperature; each file has the water year so far, one column per station).
// A failed run keeps the last good file.
//
// Also writes data/snow-measured.json, for the snow on trails and roads in every sport (index.html ecSnowLL): the snow
// depth Environment Canada's stations across Canada, BC's valleys included, measured at one hour, bare ground too.
//   { v: 1, at, source, s: [[lat, lon, height m, cm], ...] }
//
// Run: node scripts/build-snow-stations.mjs   (Node 18 or newer, no packages)

import { writeFileSync, mkdirSync, readFileSync } from "node:fs";

const OUT = new URL("../data/snow-stations.json", import.meta.url), MEASURED = new URL("../data/snow-measured.json", import.meta.url);
const UA = "trail-finder snow stations (https://github.com/allduf/trail-finder)";
const WFS = "https://openmaps.gov.bc.ca/geo/pub/wfs?service=WFS&version=2.0.0&request=GetFeature&outputFormat=json&srsName=EPSG:4326"
  + "&typeName=WHSE_WATER_MANAGEMENT.SSL_SNOW_ASWS_STNS_SP";
const CSV = "https://www.env.gov.bc.ca/wsd/data_searches/snow/asws/data/";
const HOUR = 3600e3;

async function get(url, as = "text") {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
      if (r.ok) return as === "json" ? r.json() : r.text();
      console.log(`${url}: HTTP ${r.status}`);
    } catch (e) { console.log(`${url}: ${e.message}`); }
    await new Promise((ok) => setTimeout(ok, 3000 * (i + 1)));
  }
  throw new Error(`Couldn't get ${url}`);
}

const LIMITS = { SD: [-5, 1500], SW: [-5, 5000], TA: [-55, 45] };
// One CSV: { id: [[time ms, value], ...] } with empty cells left out. Column heads are "1C14P Bralorne".
async function series(code) {
  const lines = (await get(CSV + code + ".csv")).trim().split(/\r?\n/);
  const ids = lines[0].split(",").slice(1).map((h) => h.trim().split(" ")[0]);
  const out = Object.fromEntries(ids.map((id) => [id, []]));
  for (const line of lines.slice(1)) {
    const cells = line.split(","), t = Date.parse(cells[0].replace(" ", "T") + ":00Z");
    if (!t) continue;
    // Sensor errors come through as numbers like 99981 or -9999: keep only readings that can be real.
    cells.slice(1).forEach((c, i) => { if (c !== "" && ids[i] && !isNaN(+c) && +c > LIMITS[code][0] && +c < LIMITS[code][1]) out[ids[i]].push([t, +c]); });
  }
  return out;
}
// The reading nearest a time, within 3 hours.
const at = (s, t) => {
  let best = null;
  for (const p of s) if (Math.abs(p[0] - t) <= 3 * HOUR && (!best || Math.abs(p[0] - t) < Math.abs(best[0] - t))) best = p;
  return best ? best[1] : null;
};
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

// Environment Canada's automatic stations first, so a BC service that is down doesn't hold back the measured snow.
const SWOB = "https://api.weather.gc.ca/collections/swob-realtime/items?f=json&limit=10000&properties=stn_nam-value,snw_dpth,snw_dpth-qa,avg_snw_dpth_pst5mts,avg_snw_dpth_pst5mts-qa,air_temp,clim_id-value,msc_id-value&datetime=";
async function swobAt(t) {
  const d = await get(SWOB + new Date(t).toISOString().slice(0, 19) + "Z", "json"), out = new Map();
  for (const f of d.features || []) {
    const p = f.properties || {}, clim = String(p["clim_id-value"] || ""), id = p["msc_id-value"] || clim;
    if (!id) continue;
    const sd = p.snw_dpth, ta = p.air_temp;
    const row = out.get(id) || { id, name: p["stn_nam-value"], lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], ele: f.geometry.coordinates[2], bc: clim[0] === "1" || /-bc-/.test(f.id || "") };
    // What the station measured (snow-measured.json): the 5-minute average where it sends one (Pemberton sends only
    // that), else the reading itself; one Environment Canada marks as doubtful (qa under 100) is left out.
    const okQa = (k) => p[k] != null && !(p[k + "-qa"] < 100), md = okQa("avg_snw_dpth_pst5mts") ? p.avg_snw_dpth_pst5mts : okQa("snw_dpth") ? p.snw_dpth : null;
    if (md != null && md > LIMITS.SD[0] && md < LIMITS.SD[1]) row.md = Math.max(0, md);
    if (sd != null && sd > LIMITS.SD[0] && sd < LIMITS.SD[1]) row.sd = sd;
    if (ta != null && ta > LIMITS.TA[0] && ta < LIMITS.TA[1]) row.ta = ta;
    out.set(id, row);
  }
  return out;
}
let swob = null, swobErr = "not read";
try {
  const top = Math.floor(Date.now() / HOUR) * HOUR;
  let now = null, t = top;
  for (const back of [1, 2, 3]) { t = top - back * HOUR; now = await swobAt(t); if ([...now.values()].filter((x) => x.sd != null).length > 50) break; }
  const ago = {};
  for (const h of [6, 12, 18, 24, 48, 72, 96, 120, 144]) { try { ago[h] = await swobAt(t - h * HOUR); } catch { ago[h] = new Map(); } }
  // Measured snow depths, for the snow on trails (alex 2026-12-30: 18 cm measured in Pemberton while the app's estimate
  // had next to none). The same depth to the cm all week is a stuck sensor: left out.
  // So is snow where the last 24 hours never went under 5°C (summer grass under the sensor), or 40 cm more than 6 hours ago.
  const doubt = (x) => { const was = (h) => ago[h].get(x.id) || {}, ta = [x.ta, ...[6, 12, 18, 24].map((h) => was(h).ta)].filter((v) => v != null);
    return x.md > 0 && ([24, 48, 72, 96, 120, 144].every((h) => was(h).md === x.md) || (ta.length && Math.min(...ta) > 5) || x.md - (was(6).md ?? x.md) > 40); };
  const measured = [...now.values()].filter((x) => x.md != null && Number.isFinite(x.ele) && !doubt(x))
    .map((x) => [+x.lat.toFixed(4), +x.lon.toFixed(4), Math.round(x.ele), Math.round(x.md)]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (measured.length >= 100) {
    mkdirSync(new URL("../data/", import.meta.url), { recursive: true });
    writeFileSync(MEASURED, JSON.stringify({ v: 1, at: new Date(t).toISOString(), source: "Environment and Climate Change Canada, automatic weather stations (MSC SWOB)", s: measured }));
    console.log(`${measured.length} measured snow depths, ${measured.filter((x) => x[3] >= 5).length} of 5 cm or more`);
  } else console.log(`::warning::Only ${measured.length} measured snow depths: keeping the last file`);
  swob = { now, ago, t };
} catch (e) { swobErr = e.message; }

const fc = await get(WFS, "json");
const [SD, SW, TA] = await Promise.all(["SD", "SW", "TA"].map(series));
const stations = [];
for (const f of fc.features || []) {
  const p = f.properties || {}, id = p.LOCATION_ID;
  if (!id || (p.STATUS && !/active/i.test(p.STATUS))) continue;
  const [lon, lat] = f.geometry.coordinates;
  const sd = SD[id] || [], sw = SW[id] || [], ta = TA[id] || [];
  const last = [sd.at(-1), sw.at(-1), ta.at(-1)].filter(Boolean).reduce((a, b) => (b[0] > a[0] ? b : a), [0]);
  if (!last[0] || Date.now() - last[0] > 14 * 24 * HOUR) continue;   // no readings in the last 2 weeks: out of service
  const now = sd.at(-1), t = now ? now[0] : last[0];
  const day = ta.filter((x) => x[0] > ta.at(-1)?.[0] - 24 * HOUR).map((x) => x[1]);
  stations.push({
    id, name: p.LOCATION_NAME, lat: +lat.toFixed(5), lon: +lon.toFixed(5), ele: p.ELEVATION,
    at: new Date(last[0]).toISOString(),
    sd: now ? r1(now[1]) : null,
    sd24: now && at(sd, t - 24 * HOUR) != null ? r1(now[1] - at(sd, t - 24 * HOUR)) : null,
    sd72: now && at(sd, t - 72 * HOUR) != null ? r1(now[1] - at(sd, t - 72 * HOUR)) : null,
    days: now ? [6, 5, 4, 3, 2, 1, 0].map((d) => r1(at(sd, t - d * 24 * HOUR))) : [],
    swe: sw.length ? r1(sw.at(-1)[1]) : null,
    ta: ta.length ? r1(ta.at(-1)[1]) : null,
    lo24: day.length ? r1(Math.min(...day)) : null,
    hi24: day.length ? r1(Math.max(...day)) : null,
  });
}
if (stations.length < 20) throw new Error(`Only ${stations.length} stations: keeping the last file`);

// Ski hills (data/ski-lifts.json) and backcountry areas (data/ski-areas.json): stations near them are kept in every season.
const readData = (f) => { try { return JSON.parse(readFileSync(new URL("../data/" + f, import.meta.url), "utf8")); } catch { return null; } };
const HILLS = [...Object.values(readData("ski-lifts.json")?.resorts || {}), ...(readData("ski-areas.json")?.areas || [])]
  .filter((h) => Number.isFinite(h.lat) && Number.isFinite(h.lon)).map((h) => [h.lat, h.lon]);
const kmBetween = (a, b, c, d) => Math.hypot(a - c, (b - d) * Math.cos((a * Math.PI) / 180)) * 111.2;
const nearHill = (lat, lon, km = 60) => HILLS.some(([a, b]) => kmBetween(lat, lon, a, b) <= km);

// Quebec (fix list item 43, 2026-11-02: no station near Mont-Tremblant or the Chic-Chocs): the Réseau de surveillance
// du climat du Québec measures snow on the ground at ~40 stations, among them Gîte du Mont-Albert in the Chic-Chocs,
// Sutton next to Bromont and Saint-Hippolyte in the Laurentides. Données Québec, CC BY 4.0, Ministère de l'Environnement,
// de la Lutte contre les changements climatiques, de la Faune et des Parcs. One file with every hour of the last 30
// days (~34 MB); times are Quebec standard time (UTC-5). All of them are kept, with or without snow (there are few).
const RSCQ = "https://stqc380donopppdtce01.blob.core.windows.net/donnees-ouvertes/Climat/Observations/Recentes/Horaire/CSV/Horaire_GROUPER_30j.csv";
const rscq = [];
try {
  const lines = (await get(RSCQ)).replace(/^\uFEFF/, "").split(/\r?\n/);
  const head = lines[0].split(",").map((h) => h.replace(/"/g, ""));
  const col = (n) => head.indexOf(n), C = { id: col("NO_STATION"), name: col("NOM_STATION"), t: col("DATE_RECUEILLIE"), ta: col("TINS"), sd: col("NESOL"),
    swe: col("NESOL_EQUIVALENT"), lon: col("LONGITUDE"), lat: col("LATITUDE"), ele: col("ALTITUDE") };
  if (Object.values(C).some((i) => i < 0)) throw new Error("the columns changed: " + head.join(","));
  const by = new Map();
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split(",");   // no commas inside the quoted names (checked 2026-11-03)
    if (c.length < head.length) continue;
    const id = c[C.id].replace(/"/g, ""), t = Date.parse(c[C.t] + "-05:00");
    if (!id || !t) continue;
    let st = by.get(id);
    if (!st) by.set(id, (st = { id, name: c[C.name].replace(/"/g, ""), lat: +c[C.lat], lon: +c[C.lon], ele: +c[C.ele], SD: [], SW: [], TA: [] }));
    const num = (k, lim) => { const v = c[k] === "" ? NaN : +c[k]; return Number.isFinite(v) && v > lim[0] && v < lim[1] ? v : null; };
    const sd = num(C.sd, LIMITS.SD), sw = num(C.swe, LIMITS.SW), ta = num(C.ta, LIMITS.TA);
    if (sd != null) st.SD.push([t, sd]);
    if (sw != null) st.SW.push([t, sw]);
    if (ta != null) st.TA.push([t, ta]);
  }
  for (const st of by.values()) {
    if (!st.SD.length || Date.now() - st.SD.at(-1)[0] > 3 * 24 * HOUR) continue;   // no snow sensor, or out of service
    for (const k of ["SD", "SW", "TA"]) st[k].sort((a, b) => a[0] - b[0]);
    const now = st.SD.at(-1), t = now[0], sdAt = (h) => at(st.SD, t - h * HOUR);
    const day = st.TA.filter((x) => x[0] > t - 24 * HOUR).map((x) => x[1]);
    const week = [6, 5, 4, 3, 2, 1, 0].map((d) => r1(sdAt(d * 24)));
    if (now[1] > 0 && week.every((v) => v === r1(now[1]))) continue;   // stuck sensor
    const fix = (v) => (v != null && v < 0 ? 0 : v);   // a few cm below zero is bare ground
    rscq.push({
      id: "qc:" + st.id, name: st.name, lat: +st.lat.toFixed(5), lon: +st.lon.toFixed(5), ele: Number.isFinite(st.ele) ? Math.round(st.ele) : null,
      at: new Date(t).toISOString(), sd: fix(r1(now[1])),
      sd24: sdAt(24) != null ? r1(now[1] - sdAt(24)) : null, sd72: sdAt(72) != null ? r1(now[1] - sdAt(72)) : null,
      days: week.map(fix), swe: st.SW.length ? r1(st.SW.at(-1)[1]) : null, ta: st.TA.length ? r1(st.TA.at(-1)[1]) : null,
      lo24: day.length ? r1(Math.min(...day)) : null, hi24: day.length ? r1(Math.max(...day)) : null, src: "qc",
    });
  }
  stations.push(...rscq);
  console.log(`${rscq.length} Quebec (RSCQ) snow stations`);
} catch (e) { console.log(`::warning::Quebec stations failed (${e.message}); skipped this time`); }
const rscqNear = (lat, lon) => rscq.some((q) => kmBetween(lat, lon, q.lat, q.lon) < 2);

// The rest of Canada (alex 2026-10-26: "if their is other things only available in a region make it available
// everywhere"): Environment Canada's automatic weather stations that measure snow depth (MSC SWOB real-time
// observations, api.weather.gc.ca, Environment and Climate Change Canada Data Servers End-use Licence), outside BC
// (BC has the snow pillows above). One snapshot per time asked for (the top of the hour), so a few small queries
// give now, 24 and 72 hours ago, the last 7 days and the day's low and high. No swe (they don't weigh the snow).
try {
  if (!swob) throw new Error(swobErr);
  const { now, ago, t } = swob;
  let n = 0;
  for (const x of now.values()) {
    if (x.sd == null || x.bc) continue;   // no snow depth sensor, or BC (its snow pillows are above)
    const sdAt = (h) => (h ? ago[h].get(x.id)?.sd : x.sd) ?? null, temps = [x.ta, ...[6, 12, 18, 24].map((h) => ago[h].get(x.id)?.ta)].filter((v) => v != null);
    const week = [144, 120, 96, 72, 48, 24, 0].map(sdAt);
    if (x.sd > 0 && week.every((v) => v === x.sd)) continue;   // the same depth to the cm all week: a stuck sensor
    // Hundreds of valley and airport stations: only the ones with snow this week, so a snow-free autumn map isn't
    // covered in "0 cm" pins. A few cm below zero is the sensor reading bare ground: 0.
    // Near a ski hill or backcountry area (within 60 km) a station stays even with no snow yet: the eastern hills
    // had none in November otherwise (fix list item 43, 2026-11-02: Blue Mountain, Sugarloaf, Marble Mountain).
    if (!week.some((v) => v > 0) && !nearHill(x.lat, x.lon)) continue;
    if (rscqNear(x.lat, x.lon)) continue;   // Quebec's own station on the same spot (below) has more
    for (let i = 0; i < week.length; i++) if (week[i] != null && week[i] < 0) week[i] = 0;
    if (x.sd < 0) x.sd = 0;
    stations.push({
      id: "msc:" + x.id, name: x.name.replace(/\b([A-Z])([A-Z']+)/g, (_, a, b) => a + b.toLowerCase()), lat: +x.lat.toFixed(5), lon: +x.lon.toFixed(5),
      ele: x.ele != null ? Math.round(x.ele) : null, at: new Date(t).toISOString(),
      sd: r1(x.sd), sd24: sdAt(24) != null ? r1(x.sd - sdAt(24)) : null, sd72: sdAt(72) != null ? r1(x.sd - sdAt(72)) : null,
      days: week.map(r1), swe: null, ta: r1(x.ta ?? null),
      lo24: temps.length ? r1(Math.min(...temps)) : null, hi24: temps.length ? r1(Math.max(...temps)) : null, src: "msc",
    });
    n++;
  }
  console.log(`${n} Environment Canada snow depth stations outside BC`);
} catch (e) { console.log(`::warning::Environment Canada stations failed (${e.message}); BC only this time`); }
mkdirSync(new URL("../data/", import.meta.url), { recursive: true });
writeFileSync(OUT, JSON.stringify({ builtAt: new Date().toISOString(), source: "BC River Forecast Centre, Automated Snow Weather Stations; Ministère de l'Environnement du Québec (RSCQ, CC BY 4.0); Environment and Climate Change Canada (elsewhere)", stations }));
console.log(`${stations.length} snow stations, ${stations.filter((s) => s.sd > 0).length} with snow`);
