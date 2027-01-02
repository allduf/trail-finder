// Snow depth for the days ahead, without the weather service's model change (MTB bug hunt 6, 2027-01-01). Run: node scripts/mtb5/snow-seam.test.mjs
// What alex's testers would have read on 2027-01-01: Lord of the Squirrels (27 to 210 cm of snow, -4°C, snowing) said
// "Likely snow-free from about Monday", its Monday cell showed a Loam number, and Where to ride today said "likely prime
// Monday", because Open-Meteo's snow depth slid from one model's value to another's two days ahead. The numbers below
// are the ones it gave that evening. Nothing is fetched. (In this folder so the phone check's step runs it.)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const seam = createRequire(import.meta.url)("../../snow-seam.js");
const root = new URL("../../", import.meta.url), bad = [];
const ok = (what, pass, got) => { if (!pass) bad.push(`${what}${got === undefined ? "" : `: got ${JSON.stringify(got)}`}`); };
const hours = (n, day = 3) => Array.from({ length: n }, (_, i) => `2027-01-${String(day + Math.floor(i / 24)).padStart(2, "0")}T${String(i % 24).padStart(2, "0")}:00`);
const series = (sd, st) => ({ time: hours(sd.length), snow_depth: sd, soil_temperature_0cm: sd.map(() => st) });

// Sproatt, 1,420 m, -4°C: 176 cm to 23 cm in four hours.
{
  const h = series([1.7, 1.7, 1.71, 1.72, 1.74, 1.76, 1.37, 0.99, 0.61, 0.23, 0.24, 0.26, 0.28], -4), out = seam(h, 1);
  ok("Sproatt: the snow after the model change stays near 176 cm", Math.abs(out.at(-1) - 1.81) < 0.011, out);
  ok("Sproatt: new snow after the change still adds", out.at(-1) > out[9], out);
  ok("Sproatt: the hours up to now are as given", out[0] === 1.7 && out[1] === 1.7, out);
  ok("Sproatt: the series given is left as it was", h.snow_depth[9] === 0.23);
}
// Squamish, 190 m, soil at +4.7°C: 0 to 19 cm in four hours.
{
  const out = seam(series([0, 0, 0, 0.04, 0.09, 0.14, 0.19, 0.2, 0.3], 4.7), 0);
  ok("Squamish: no snow piles up on warm ground", out.every((v) => v === 0), out);
}
// Real weather stays: snow falling on cold ground, a slow melt, a series with no jump (the same array back).
{
  const fall = series([0.2, 0.22, 0.25, 0.29, 0.33, 0.36], -1), melt = series([0.3, 0.29, 0.27, 0.25, 0.24, 0.22], 3);
  ok("snowfall on cold ground is kept", seam(fall, 0) === fall.snow_depth);
  ok("a slow melt is kept", seam(melt, 0) === melt.snow_depth);
  ok("a melt to nothing reads 0, never less", seam(series([0.04, 0.02, 0, 0, 0.0, 0], 3), 0).every((v) => v >= 0));
}
// A reading a day apart (the ready-made loam file's rows) is not an hourly series: left alone. No reading: left alone.
{
  const days = { time: ["2027-01-01T13:00", "2027-01-02T13:00", "2027-01-03T13:00"], snow_depth: [0.6, 0.3, 0.05], soil_temperature_0cm: [1, 1, 1] };
  ok("rows a day apart are left alone", seam(days, 0) === days.snow_depth);
  ok("no snow depth: nothing to do", seam({ time: [] }, 0) === undefined);
  const gap = series([0.5, null, null, 0.5, 0.1, 0.1], -2), out = seam(gap, 0);
  ok("a missing hour stays missing", out[1] === null && out[2] === null, out);
}
// The page and the two data jobs use it, and the page loads it before it is needed and keeps it for no signal.
{
  const page = readFileSync(new URL("index.html", root), "utf8"), sw = readFileSync(new URL("sw.js", root), "utf8");
  ok("index.html loads snow-seam.js", /<script src="snow-seam\.js\?v=__V__"><\/script>/.test(page));
  ok("index.html's snowAt reads the series through it", /function snowAt\(h, i, key, now, el\) \{\s*const sd = snowSeries\(h, now\)/.test(page));
  ok("the card never says snow-free from a day with no snow reading", /aheadDays\.find\(\(x\) => x\.s != null && !isSnowy\(x\.s\)\)/.test(page));
  ok("sw.js keeps snow-seam.js for no signal", sw.includes('"snow-seam.js?v=__V__"'));
  for (const f of ["scripts/build-loam-now.mjs", "scripts/push-loam.mjs"]) ok(`${f} uses it`, /snowSeam\((h|w\.hourly), j\)/.test(readFileSync(new URL(f, root), "utf8")));
}
if (bad.length) { console.error(`Snow seam: ${bad.length} failed\n  ` + bad.join("\n  ")); process.exit(1); }
console.log("Snow seam: all checks passed.");
