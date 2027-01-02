// The loam readings ready made (Fable MTB review upgrade, alex 2026-12-04 "upgrade the upgrade idea"): Prime loam, Where to
// ride today and the Loam colours asked Open-Meteo for hundreds of spots on the phone, spread out to stay inside its
// limits, so a big area could wait minutes (review bug 9). Every 6 hours this reads the same Open-Meteo values the app
// reads (soil moisture, snow depth, soil surface temperature) at every home-zone trail's loam cell (0.02°, cellOf in
// index.html) and saves only what the app needs into data/loam-now.json. The app turns them into its Loam index itself
// (its own soil scale, local ground, rider tuning, Environment Canada snow), shows them at once, and reads live values
// again after a few minutes. Run by .github/workflows/loam-now.yml.
//
// data/loam-now.json: { v: 1, at, cells: { "lat,lon": [today, hour, [m, sd, st, stMin], [[day, m, sd, st], ...], el] } }
//   today: the cell's local date; hour: its local hour now ("YYYY-MM-DDTHH:00"); m: soil moisture as the app weighs it
//   (0.5 x 0-1 cm + 0.3 x 1-3 cm + 0.2 x 3-9 cm, m³/m³); sd: snow depth (m); st: soil surface temperature (°C); stMin: the
//   lowest of the 12 hours before; days: each coming day at 1 pm.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const snowSeam = createRequire(import.meta.url)("../snow-seam.js");

const root = new URL("../", import.meta.url), DATA = new URL("data/", root);
const cellOf = (lat, lon) => `${(Math.round(lat * 50) / 50).toFixed(2)},${(Math.round(lon * 50) / 50).toFixed(2)}`;
const cells = new Set();
for (const f of readdirSync(DATA).filter((f) => /^mtb-\w+\.json$/.test(f))) {
  let j = null;
  try { j = JSON.parse(readFileSync(new URL(f, DATA), "utf8")); } catch { continue; }
  for (const w of Object.values((j && j.ways) || {})) {
    const g = w.g;
    if (!g || g.length < 4) continue;
    const m = (g.length / 2) >> 1;
    cells.add(cellOf(g[2 * m], g[2 * m + 1]));
  }
}
const list = [...cells].sort();
console.log(`${list.length} loam cells.`);
if (!list.length) throw new Error("No trail files in data/ (bash scripts/site-data.sh get)");

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function fetchJson(url, waits = [5e3, 20e3, 60e3]) {
  for (let n = 0; ; n++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30e3) });
      if (r.ok) return await r.json();
      const err = new Error("HTTP " + r.status);
      if (r.status !== 429 && r.status < 500) throw Object.assign(err, { final: true });
      throw err;
    } catch (e) {
      if (e.final || n >= waits.length) throw e;
      console.log(`  ${e.message}, trying again in ${waits[n] / 1e3} s`);
      await sleep(waits[n]);
    }
  }
}
const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000), r1 = (x) => (x == null ? null : Math.round(x * 10) / 10), r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const out = {};
let failed = 0;
for (let i = 0; i < list.length; i += 50) {
  const chunk = list.slice(i, i + 50), ll = chunk.map((k) => k.split(","));
  try {
    const json = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${ll.map((x) => x[0]).join(",")}&longitude=${ll.map((x) => x[1]).join(",")}` +
      "&timezone=auto&past_days=1&forecast_days=4&current=temperature_2m&hourly=soil_moisture_0_to_1cm,soil_moisture_1_to_3cm,soil_moisture_3_to_9cm,snow_depth,soil_temperature_0cm");
    (Array.isArray(json) ? json : [json]).forEach((w, k) => {
      const h = w.hourly;
      let j = h.time.findIndex((x) => x > w.current.time) - 1;
      if (j < 0) j = h.time.length - 1;
      const m = (n) => { const a = h.soil_moisture_0_to_1cm[n], b = h.soil_moisture_1_to_3cm[n], c = h.soil_moisture_3_to_9cm[n]; return a == null || b == null || c == null ? null : r3(0.5 * a + 0.3 * b + 0.2 * c); };
      const st = h.soil_temperature_0cm || [], sd = snowSeam(h, j) || [];   // the days ahead without the model change's jump (snow-seam.js)
      const before = st.slice(Math.max(0, j - 12), j).filter((x) => x != null);
      const today = w.current.time.slice(0, 10);
      const days = h.time.map((x, n) => [x, n]).filter(([x]) => x.slice(0, 10) > today && x.endsWith("T13:00")).map(([x, n]) => [x.slice(0, 10), m(n), r2(sd[n]), r1(st[n])]);
      // el: the cell's ground height (m), for the Loam index by height along a trail (index.html loamSplit).
      out[chunk[k]] = [today, h.time[j], [m(j), r2(sd[j]), r1(st[j]), before.length ? r1(Math.min(...before)) : null], days, Number.isFinite(w.elevation) ? Math.round(w.elevation) : null];
    });
  } catch (e) { failed += chunk.length; console.log(`Open-Meteo, cells ${i}-${i + chunk.length}: ${e.message}`); }
  await sleep(1500);
}
const n = Object.keys(out).length;
console.log(`Read ${n} of ${list.length} cells${failed ? ` (${failed} failed)` : ""}.`);
if (n < list.length * 0.5) throw new Error("Fewer than half the cells read: the old file stays.");
writeFileSync(new URL("loam-now.json", DATA), JSON.stringify({ v: 1, at: new Date().toISOString(), src: "Open-Meteo (DWD ICON soil moisture, snow depth, soil temperature)", cells: out }));
