// The lines of sources that failed in this run, from the last files built (build-official.mjs, build-ratings.mjs).
// Reads the folder the workflow fetched (site-data branch) first, then the live site for a source that folder doesn't
// hold. Throws when a source is in neither and the site could not be read: the run then fails and publishes nothing,
// where it used to publish the files without that source (the old address answered "not found", 2026-11-08 to 12-18).
import { readFileSync, existsSync } from "node:fs";

// The sources of the jobs that failed: a job writes the source of its own name unless `jobSources` lists others (the
// Columbia Shuswap job writes csrd and csrd2; only csrd's lines were kept when it failed, 2026-12-18).
export const sourcesOf = (jobs, jobSources = {}) => [...new Set(jobs.flatMap((id) => jobSources[id] || [id]))];

export async function keepFailed(dir, site, failed, get) {
  const local = async (f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  // The lines of the sources in `want`, read with `read`: Map square -> lines.
  const from = async (read, want) => {
    const index = await read("index.json"), squares = new Map();
    for (const k of Object.keys(index.squares || {})) {
      const keep = ((await read(`${k}.json`)).lines || []).filter((l) => want.includes(l[1]));
      if (keep.length) squares.set(k, keep);
    }
    return squares;
  };
  const found = (sq) => new Set([...sq.values()].flat().map((l) => l[1]));
  const count = (sq) => [...sq.values()].reduce((n, l) => n + l.length, 0);
  const errors = [];
  let squares = new Map(), where = [];
  if (existsSync(`${dir}/index.json`)) {
    try { squares = await from(local, failed); if (squares.size) where.push("the last files here"); } catch (e) { errors.push(`${dir}: ${String(e.message || e).slice(0, 160)}`); }
  } else errors.push(`${dir}/index.json: not here`);
  // A source the files here don't hold (they can already be without it, as after a run that dropped it): the live site's.
  const missing = failed.filter((id) => !found(squares).has(id));
  if (missing.length) {
    try {
      const more = await from((f) => get(site + f), missing);
      for (const [k, lines] of more) squares.set(k, [...(squares.get(k) || []), ...lines]);
      if (more.size) where.push(site);
      // Read fine and still nothing: a source with no lines yet (new this run) has nothing to keep.
      const none = missing.filter((id) => !found(more).has(id));
      if (none.length) console.log(`No earlier lines for ${none.join(", ")} here or on ${site}.`);
    } catch (e) {
      errors.push(`${site}: ${String(e.message || e).slice(0, 160)}`);
      throw new Error(`Sources failed (${missing.join(", ")}) and their last lines could not be read: ${errors.join(" · ")}`);
    }
  }
  return { squares, n: count(squares), from: where.join(" and ") || "nowhere" };
}
