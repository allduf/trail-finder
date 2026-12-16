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
console.log(bad ? `${bad} failed` : "Weather units: all checks passed");
process.exit(bad ? 1 : 0);
