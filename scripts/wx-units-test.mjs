// The weather cross-check's "models disagree" line in the units picked (wxcheck.js range). 2026-12-16: with imperial on,
// the Skiing Today card read "Low: Fri (-14 to -9 °C)" once the live models disagreed on a low, and the phone check's
// imperial step failed on every pull request. Run: node scripts/wx-units-test.mjs (in the phone check's quick steps).
import { readFileSync } from "node:fs";
let bad = 0;
const ok = (c, msg) => { if (!c) { bad++; console.log("FAIL: " + msg); } };
const load = (imp) => {
  const w = { tfUnits: { tempUnit: () => (imp ? "°F" : "°C"), temp: (c) => (imp ? (c * 9) / 5 + 32 : c), speed: (k) => (imp ? `${Math.round(k / 1.609344)} mph` : `${Math.round(k)} km/h`), snow: (cm) => (imp ? `${(cm / 2.54).toFixed(1)} in` : `${cm} cm`), rain: (mm) => (imp ? `${(mm / 25.4).toFixed(2)} in` : `${mm} mm`) } };
  new Function("window", "document", "fetch", "localStorage", readFileSync(new URL("../wxcheck.js", import.meta.url), "utf8"))(w, { createElement: () => ({}), head: { append: () => {}, appendChild: () => {} } }, () => Promise.reject(new Error("no")), { getItem: () => null, setItem: () => {} });
  return w.tfWx;
};
const check = { today: "2026-12-16", splits: [{ date: "2026-12-18", key: "lo", what: "low", lo: -14, hi: -9, unit: "°C" }, { date: "2026-12-18", key: "wind", what: "wind", lo: 30, hi: 60, unit: "km/h" }], blend: ["gem", "ecmwf", "gfs"] };
const imp = load(true), met = load(false);
const ti = imp && imp.noteHtml ? imp.noteHtml({ check }) : "", tm = met && met.noteHtml ? met.noteHtml({ check }) : "";
ok(/Low: Fri \(7 to 16 °F\)/.test(ti) && !/°C/.test(ti), `imperial: ${(ti.match(/Low[^<]*/) || [ti.slice(0, 120)])[0]}`);
ok(/Wind: Fri \(19 to 37 mph\)/.test(ti), `imperial wind: ${(ti.match(/Wind[^<]*/) || [""])[0]}`);
ok(/Low: Fri \(-14 to -9 °C\)/.test(tm), `metric unchanged: ${(tm.match(/Low[^<]*/) || [tm.slice(0, 120)])[0]}`);
// Places in and out of Japan in one call (Skiing list V14, 2027-01-01): a call names its models once for all its places, so
// one place outside took Japan's own model away from the others. Asked as two, answers back in the order of the call.
{
  const asked = [], lats = [43.1, 50.1, 42.8, 36.7], lons = [141.3, -122.9, 140.7, 137.8], eles = [10, 20, 30, 40];
  const fetch = (u) => {
    const q = new URL(u).searchParams, la = q.get("latitude").split(",").map(Number), m = q.get("models").split(",");
    asked.push({ la, lo: q.get("longitude"), el: q.get("elevation"), m });
    const one = (lat) => ({ latitude: lat, longitude: 0, utc_offset_seconds: 0, timezone: "GMT", hourly: { time: ["2027-01-01T00:00"], ...Object.fromEntries(m.map((id) => ["temperature_2m_" + id, [id === "jma_seamless" ? lat : lat + 1]])) } });
    return Promise.resolve({ ok: true, json: () => Promise.resolve(la.length > 1 ? la.map(one) : one(la[0])) });
  };
  const w = {};
  new Function("window", "document", "fetch", readFileSync(new URL("../wxcheck.js", import.meta.url), "utf8"))(w, { createElement: () => ({}), head: { appendChild: () => {} } }, fetch);
  const url = (n, tz = "auto") => `https://api.open-meteo.com/v1/forecast?latitude=${lats.slice(0, n)}&longitude=${lons.slice(0, n)}&elevation=${eles.slice(0, n)}&hourly=temperature_2m&timezone=${tz}`;
  const r = await w.tfWx.getChecked(url(4));
  ok(asked.length === 2, `mixed places: ${asked.length} calls, not 2`);
  for (const a of asked) ok(a.la.every((x) => (x !== 50.1) === a.m.includes("jma_seamless")) && a.m.length === 3, `places ${a.la} asked ${a.m}`);
  ok(asked.some((a) => a.la.join() === "43.1,42.8,36.7" && a.lo === "141.3,140.7,137.8" && a.el === "10,30,40"), `a place lost its longitude or height: ${JSON.stringify(asked)}`);
  ok(Array.isArray(r) && r.map((x) => x.latitude).join() === lats.join(), `mixed places came back in another order: ${[].concat(r).map((x) => x.latitude)}`);
  ok(r[0].check.models[0].startsWith("Japan") && r[1].check.models[0].startsWith("Environment Canada"), "a place names the other country's model");
  asked.length = 0;
  ok(!Array.isArray(await w.tfWx.getChecked(url(1))) && asked.length === 1, "one place: one call, one answer");
  // One country's checked call fails: its places get the plain forecast, the other country's stay checked.
  asked.length = 0;
  const w2 = {}, half = (u) => (new URL(u).searchParams.get("models") || "").includes("jma_seamless") ? fetch(u) : new URL(u).searchParams.get("models") ? Promise.resolve({ ok: false, status: 503 })
    : Promise.resolve({ ok: true, json: () => Promise.resolve({ latitude: 50.1, longitude: 0, utc_offset_seconds: 0, timezone: "GMT", hourly: { time: ["2027-01-01T00:00"], temperature_2m: [1] } }) });
  new Function("window", "document", "fetch", readFileSync(new URL("../wxcheck.js", import.meta.url), "utf8"))(w2, { createElement: () => ({}), head: { appendChild: () => {} } }, half);
  const h = await w2.tfWx.getChecked(url(4));
  ok(h.map((x) => x.latitude).join() === lats.join() && h[0].check.models.length === 3 && h[1].check.models.length === 0, `one country failed: ${h.map((x) => x.check.models.length)} models`);
  // One country refused for now: the Today card (part) keeps the other's, and it is never the first place that is empty.
  const w3 = {}, busy = (u) => (Number(new URL(u).searchParams.get("latitude").split(",")[0]) === 50.1 ? Promise.resolve({ ok: false, status: 429 }) : fetch(u));
  new Function("window", "document", "fetch", readFileSync(new URL("../wxcheck.js", import.meta.url), "utf8"))(w3, { createElement: () => ({}), head: { appendChild: () => {} } }, busy);
  const b = await w3.tfWx.getChecked(url(4), 15000, { part: true }).catch(() => null);
  ok(b && b[1] === null && [0, 2, 3].every((i) => b[i].check.models.length === 3), "one country refused: the other's forecast is lost");
  ok(await w3.tfWx.getChecked(url(4)).then(() => false, () => true), "one country refused: a caller that didn't ask for a part got one");
  ok(await w3.tfWx.getChecked(url(4).replace("43.1,50.1", "50.1,43.1").replace("141.3,-122.9", "-122.9,141.3"), 15000, { part: true }).then(() => false, () => true), "the first place came back empty");
  // One model answered: never "Middle value of 1 weather models checked against each other" (V15).
  const one = w.tfWx.noteHtml({ check: { models: ["NOAA (GFS)"], splits: [], today: "2027-01-01" } });
  ok(/One weather model only/.test(one) && !/Middle value/.test(one), `one model: ${one}`);
}
console.log(bad ? `${bad} failed` : "Weather units: all checks passed");
process.exit(bad ? 1 : 0);
