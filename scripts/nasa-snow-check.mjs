// Is NASA's snow map still there? map3d.js draws the snow of Skiing's Winter photos from it (NASA_SNOW), and in late
// November 2026 the layer it read (MODIS Terra) stopped: every address answered 404 and the snow was gone without a word,
// in Canada and Japan (found in the Japan check of 2026-12-31). This asks for the very address the app uses. NASA can miss
// a day, so it's missing only when the app's day and the two before it all have none. The weekly data audit (audit.mjs) asks.
// Run: node scripts/nasa-snow-check.mjs
import { readFileSync } from "node:fs";
export async function nasaSnow(src = readFileSync(new URL("../map3d.js", import.meta.url), "utf8")) {
  const m = /NASA_SNOW = \(z, x, y\) => `([^`]+)`/.exec(src), seen = [];
  if (!m) return { ok: false, seen: ["NASA_SNOW not found in map3d.js"] };
  for (const back of [2, 3, 4]) {
    const day = new Date(Date.now() - back * 864e5).toISOString().slice(0, 10);
    const url = m[1].replace("${LIVE_DAY}", day).replace("${z}", 6).replace("${y}", 21).replace("${x}", 10);   // the B.C. coast
    const r = await fetch(url, { signal: AbortSignal.timeout(20000) }).catch((e) => ({ status: e.message }));
    seen.push(`${day}: ${r.status}`);
    if (r.ok) return { ok: true, seen };
  }
  return { ok: false, seen };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await nasaSnow();
  console.log(`${r.ok ? "NASA's snow map answers" : "FAIL: NASA's snow map has no picture for three days"} (${r.seen.join(", ")})`);
  if (!r.ok) process.exit(1);
}
