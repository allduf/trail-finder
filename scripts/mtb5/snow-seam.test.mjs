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
// An hourly series from 24 hours back to 72 hours ahead: "now" is index NOW. at(lead) is the index `lead` hours ahead.
const NOW = 24, N = 97, at = (lead) => NOW + lead;
const TIME = Array.from({ length: N }, (_, i) => new Date(Date.UTC(2027, 0, 1, 4) + i * 3600e3).toISOString().slice(0, 16));
// depth(i) and soil(i) give each hour's snow depth (m) and soil surface temperature (°C).
const series = (depth, soil) => ({ time: TIME, snow_depth: TIME.map((_, i) => +depth(i).toFixed(3)), soil_temperature_0cm: TIME.map((_, i) => (typeof soil === "function" ? soil(i) : soil)) });
// A slide from `a` to `b` over the four hours 43 to 46 ahead, as Open-Meteo's was that evening.
const slide = (a, b) => (i) => (i < at(43) ? a : i >= at(46) ? b : a + ((b - a) * (i - at(43) + 1)) / 4);

// Sproatt, 1,420 m, -4°C: 176 cm to 23 cm in four hours, then 5 cm of new snow.
{
  const h = series((i) => slide(1.76, 0.23)(i) + (i >= at(60) ? 0.05 : 0), -4), out = seam(h, NOW);
  ok("Sproatt: the snow after the model change stays at 176 cm", out[at(50)] === 1.76, out[at(50)]);
  ok("Sproatt: new snow after the change still adds", out.at(-1) === 1.81, out.at(-1));
  ok("Sproatt: the hours up to now are as given", out.slice(0, NOW + 1).every((v, i) => v === h.snow_depth[i]));
  ok("Sproatt: the series given is left as it was", h.snow_depth[at(50)] === 0.23);
}
// Squamish, 190 m, soil at +4.7°C before and after: 0 to 19 cm in four hours.
{
  const out = seam(series(slide(0, 0.19), 4.7), NOW);
  ok("Squamish: no snow piles up on ground that stays warm", out.every((v) => v === 0), out.at(-1));
}
// Real weather stays (the same array back), in the hours of the model change too (code review 2027-01-01).
{
  const same = (what, h) => ok(what, seam(h, NOW) === h.snow_depth);
  same("snowfall on cold ground is kept", series((i) => (i < at(40) ? 0.2 : Math.min(0.5, 0.2 + 0.04 * (i - at(40) + 1))), -1));
  same("a slow melt is kept", series((i) => Math.max(0, 0.4 - 0.01 * Math.max(0, i - at(30))), 3));
  same("a thin cover washed off in two hours is kept as a melt", series((i) => (i < at(44) ? 0.06 : i === at(44) ? 0.03 : 0), 6));
  same("a first snowfall on warm ground that then cools is kept", series((i) => (i < at(44) ? 0 : i === at(44) ? 0.03 : i === at(45) ? 0.07 : 0.1), (i) => (i < at(46) ? 3 : 0.5)));
  same("a fast change before the model's is the weather's", series((i) => (i < at(10) ? 0.5 : i >= at(13) ? 0.1 : 0.5 - 0.1 * (i - at(10) + 1)), -2));
  ok("a melt to nothing reads 0, never less", seam(series((i) => slide(0.3, 0)(i), 3), NOW).every((v) => v >= 0));
}
// A reading a day apart (the ready-made loam file's rows) is not an hourly series: left alone. No reading: left alone.
{
  const days = { time: ["2027-01-01T13:00", "2027-01-02T13:00", "2027-01-03T13:00"], snow_depth: [0.6, 0.3, 0.05], soil_temperature_0cm: [1, 1, 1] };
  ok("rows a day apart are left alone", seam(days, 0) === days.snow_depth);
  ok("no snow depth: nothing to do", seam({ time: [] }, 0) === undefined);
  const gap = series(slide(0.5, 0.1), -2); gap.snow_depth[at(10)] = null; gap.snow_depth[at(11)] = null;
  const out = seam(gap, NOW);
  ok("a missing hour stays missing, and the slide after it is still taken out", out[at(10)] === null && out[at(11)] === null && out.at(-1) === 0.5, [out[at(10)], out.at(-1)]);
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
