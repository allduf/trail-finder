// Guards the fishing closure "clean()" text trim against a slow (catastrophic-backtracking) regex.
// The trailing-trim regex in fishing.js uses a nested quantifier; on a very long line it could backtrack
// for a long time. clean() now caps the text length first (slice(0, 300)), which bounds the work.
// This check pulls the real clean() line out of fishing.js and runs it on a pathological input in a
// child process with a hard timeout: without the length cap it times out (fails); with it, it's instant.
// Found in the security audit of 2026-12-31 (alex: "bound the heavy text match").
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

export function fishingRedosProblems() {
  const problems = [];
  let src;
  try {
    src = readFileSync(new URL("../fishing.js", import.meta.url), "utf8");
  } catch (e) {
    return ["fishing-redos-check: can't read fishing.js: " + e.message];
  }
  // Spaces optional: the tests run on the trimmed copy (scripts/trim-site.mjs strips spaces between tokens).
  const line = src.split("\n").find((l) => /const clean\s*=\s*\(t\)\s*=>/.test(l));
  if (!line) return ["fishing-redos-check: couldn't find clean() in fishing.js"];
  if (!/String\(t\s*\|\|\s*""\)\.slice\(0,\s*\d+\)/.test(line)) {   // the input cap specifically, not the result's t.slice(0, 137); spaces optional (trimmed copy)
    problems.push("fishing-redos-check: clean() no longer caps the text length before its trim regex (ReDoS guard missing)");
  }
  // Rebuild clean() on its own and hit it with a pathological line in a child, with a 1.5 s ceiling.
  const body = line.trim().replace(/;?\s*$/, "");
  const runner =
    body + ";\n" +
    "const bad = ' '.repeat(60000) + 'x';\n" +
    "const t0 = Date.now(); const r = clean(bad);\n" +
    "if (Date.now() - t0 > 800) { console.error('slow'); process.exit(3); }\n" +
    // normal text still trims cleanly
    "const n = clean('Alpha Lake, that part adjacent to Centennial Beach at coordinates');\n" +
    "if (!n || n.length > 140) { console.error('bad-normal'); process.exit(4); }\n" +
    "process.exit(0);\n";
  try {
    execFileSync(process.execPath, ["-e", runner], { timeout: 1500, stdio: "pipe" });
  } catch (e) {
    if (e.killed || e.signal === "SIGTERM" || e.code === "ETIMEDOUT")
      problems.push("fishing-redos-check: clean() did not finish in 1.5 s on a long line (regex not bounded)");
    else if (e.status === 3) problems.push("fishing-redos-check: clean() was slow (>800 ms) on a long line");
    else if (e.status === 4) problems.push("fishing-redos-check: clean() broke a normal closure line");
    else problems.push("fishing-redos-check: " + (e.message || e));
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const p = fishingRedosProblems();
  if (p.length) { console.error(p.join("\n")); process.exit(1); }
  console.log("fishing-redos-check: clean() is bounded and still trims normal lines.");
}
