// The lines of sources that failed in this run, from the last files built (build-official.mjs, build-ratings.mjs).
// Reads the folder the workflow fetched (site-data branch) first, then the live site. Throws when neither can be
// read, or when a failed source that the last index lists has no line left: the run then fails and publishes nothing,
// where it used to publish the files without that source (the old address answered "not found", 2026-11-08 to 12-18).
import { readFileSync, existsSync } from "node:fs";

export async function keepFailed(dir, site, failed, get) {
  const local = (f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const tries = [["the last files here", async (f) => local(f)], [site, (f) => get(site + f)]];
  const errors = [];
  for (const [from, read] of tries) {
    if (from !== site && !existsSync(`${dir}/index.json`)) { errors.push(`${dir}/index.json: not here`); continue; }
    try {
      const index = await read("index.json"), squares = new Map();
      let n = 0;
      for (const k of Object.keys(index.squares || {})) {
        const f = await read(`${k}.json`);
        const keep = (f.lines || []).filter((l) => failed.includes(l[1]));
        if (keep.length) { squares.set(k, keep); n += keep.length; }
      }
      // A source that never had lines (new this run) has nothing to keep; one the last files held must still be there.
      const had = new Set([...squares.values()].flat().map((l) => l[1]));
      const gone = failed.filter((id) => !had.has(id));
      if (gone.length) console.log(`No earlier lines found for ${gone.join(", ")} in ${from}.`);
      return { squares, n, from };
    } catch (e) { errors.push(`${from}: ${String(e.message || e).slice(0, 160)}`); }
  }
  throw new Error(`Sources failed (${failed.join(", ")}) and their last lines could not be read: ${errors.join(" · ")}`);
}
