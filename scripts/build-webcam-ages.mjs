// Webcam pictures that have stopped changing (alex's Brandywine recording 2026-12-30 led to a sweep: five Sun Peaks
// cameras had shown the same picture for a week, with nothing on the card saying so). A browser can't read when another
// site's picture was made, so this job asks each owner's server (headers only, never the picture) and writes the ones
// unchanged for over 36 hours to data/webcam-ages.json: { t: when checked, old: { "<cam id>": "<last changed>" } }.
// webcams.js then says so under the picture. Runs in closures-data.yml, every 6 hours.
import { readFileSync, writeFileSync } from "node:fs";

const { cams } = JSON.parse(readFileSync(new URL("../data/webcams.json", import.meta.url), "utf8"));
const OUT = new URL("../data/webcam-ages.json", import.meta.url), now = Date.now(), old = {};
const todo = cams.filter((c) => c.img && !c.feed);
let asked = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let c; (c = todo.shift());) {
    try {
      const r = await fetch(c.img, { method: "HEAD", signal: AbortSignal.timeout(10000) });
      const at = Date.parse(r.headers.get("last-modified") || "");
      if (r.ok && at) { asked++; if (now - at > 36 * 3600000) old[c.id] = new Date(at).toISOString(); }
    } catch { /* no answer: nothing is said about this one */ }
  }
}));
writeFileSync(OUT, JSON.stringify({ t: new Date(now).toISOString(), old }) + "\n");
console.log(`Webcam ages: ${asked} pictures give their time, ${Object.keys(old).length} unchanged for over 36 hours: ${Object.keys(old).join(", ") || "none"}`);
