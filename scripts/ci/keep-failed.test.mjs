// Test for keep-failed.mjs (pre-launch check, 2026-12-18): the ratings job read its last files from the old address,
// which answers "not found" since 2026-11-08, so Kamloops' 147 rated lines were dropped each time its server failed
// (Dec 1, 15, 17). A failed source must keep its last lines, and the run must stop when they can't be read.
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keepFailed, sourcesOf } from "./keep-failed.mjs";

const problems = [];
const dir = mkdtempSync(join(tmpdir(), "keep-"));
writeFileSync(join(dir, "index.json"), JSON.stringify({ squares: { "50_-120.5": 3, "49_-123": 1 } }));
writeFileSync(join(dir, "50_-120.5.json"), JSON.stringify({ lines: [[2, "kam", "A", "", []], [3, "kam", "B", "", []], [1, "qc", "C", "", []]] }));
writeFileSync(join(dir, "49_-123.json"), JSON.stringify({ lines: [[1, "qc", "D", "", []]] }));
const notFound = async (url) => { throw new Error(`${url}: HTTP 404`); };

// 1. The last files are here: the failed source's lines come back, nobody else's.
const a = await keepFailed(dir, "https://example.invalid/", ["kam"], notFound);
if (a.n !== 2 || a.squares.size !== 1 || a.squares.get("50_-120.5").some((l) => l[1] !== "kam")) problems.push(`with the last files here, kept ${a.n} lines in ${a.squares.size} squares (expected Kamloops' 2 in 1)`);

// 2. No files here: the live site's are read.
const empty = mkdtempSync(join(tmpdir(), "keep-"));
const site = async (url) => (/index\.json$/.test(url) ? { squares: { "50_-120.5": 3 } } : { lines: [[2, "kam", "A", "", []]] });
const b = await keepFailed(empty, "https://example.invalid/", ["kam"], site);
if (b.n !== 1 || b.from !== "https://example.invalid/") problems.push(`with no files here, kept ${b.n} lines from ${b.from} (expected 1 from the site)`);

// 2b. The files here are already without the source (a run dropped it): its lines come from the live site, the others' from here.
const c = await keepFailed(dir, "https://example.invalid/", ["kam", "ott"], async (url) => (/index\.json$/.test(url) ? { squares: { "45_-76": 1 } } : { lines: [[2, "ott", "E", "", []], [2, "kam", "old copy", "", []]] }));
if (c.n !== 3 || !c.squares.has("45_-76") || c.squares.get("45_-76").length !== 1) problems.push(`with a source missing here, kept ${c.n} lines (expected Kamloops' 2 from here and Ottawa's 1 from the site)`);
let stopped2 = false;
try { await keepFailed(dir, "https://example.invalid/", ["kam", "ott"], notFound); } catch { stopped2 = true; }
if (!stopped2) problems.push("with a source missing here and the site answering \"not found\", the run went on");

// 3. Nothing can be read (what the old address did): the run stops instead of publishing without the source.
let stopped = false;
try { await keepFailed(empty, "https://example.invalid/", ["kam"], notFound); } catch { stopped = true; }
if (!stopped) problems.push("with the last files answering \"not found\", the run went on and would publish without the failed source");

// 4. A job that writes two sources (MTB bug hunt pass 5, 2026-12-18: the Columbia Shuswap job writes csrd and csrd2, and
// only csrd's 325 lines were kept when it failed; csrd2's 1,230 were dropped for the week): both keep their last lines.
writeFileSync(join(dir, "50_-120.5.json"), JSON.stringify({ lines: [[1, "csrd", "A", "", []], [2, "csrd2", "B", "", []], [3, "csrd2", "C", "", []], [1, "qc", "D", "", []]] }));
const both = sourcesOf(["csrd", "kam"], { csrd: ["csrd", "csrd2"] });
if (both.join() !== "csrd,csrd2,kam") problems.push(`the sources of the failed jobs csrd and kam are ${both.join(", ")} (expected csrd, csrd2, kam)`);
const d = await keepFailed(dir, "https://example.invalid/", sourcesOf(["csrd"], { csrd: ["csrd", "csrd2"] }), notFound);
if (d.n !== 3) problems.push(`with the Columbia Shuswap job failed, kept ${d.n} lines (expected csrd's 1 and csrd2's 2)`);

rmSync(dir, { recursive: true, force: true }); rmSync(empty, { recursive: true, force: true });
if (problems.length) { console.error("✗ A failed source keeps its last lines\n    " + problems.join("\n    ")); process.exit(1); }
console.log("✓ A failed source keeps its last lines (7 cases)");
