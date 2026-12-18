// Test for keep-failed.mjs (pre-launch check, 2026-12-18): the ratings job read its last files from the old address,
// which answers "not found" since 2026-11-08, so Kamloops' 147 rated lines were dropped each time its server failed
// (Dec 1, 15, 17). A failed source must keep its last lines, and the run must stop when they can't be read.
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { keepFailed } from "./keep-failed.mjs";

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

// 3. Nothing can be read (what the old address did): the run stops instead of publishing without the source.
let stopped = false;
try { await keepFailed(empty, "https://example.invalid/", ["kam"], notFound); } catch { stopped = true; }
if (!stopped) problems.push("with the last files answering \"not found\", the run went on and would publish without the failed source");

rmSync(dir, { recursive: true, force: true }); rmSync(empty, { recursive: true, force: true });
if (problems.length) { console.error("✗ A failed source keeps its last lines\n    " + problems.join("\n    ")); process.exit(1); }
console.log("✓ A failed source keeps its last lines (3 cases)");
