#!/usr/bin/env node
// Runs after Claude edits or writes a file (.claude/settings.json, PostToolUse). Any script of ours (.js or .mjs) gets
// a syntax check, so broken code shows right after the edit, not minutes later in the phone test. The
// app's own .js and .html files also get the wording check (scripts/wording-check.mjs) and the hand-set version check
// (scripts/stamp.mjs --check).
// On a problem it exits 2, so Claude sees the message and fixes it. Anything else: exit 0, quietly.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { Script } from "node:vm";

let input = "";
for await (const chunk of process.stdin) input += chunk;
let file = "";
try { file = JSON.parse(input).tool_input?.file_path || ""; } catch { process.exit(0); }
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const rel = relative(root, resolve(root, file));
const problems = [];
const run = (args, opts = {}) => {
  const r = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", timeout: 30000, ...opts });
  if (r.status !== 0) problems.push(`node ${args.join(" ")} failed:\n${(r.stdout || "") + (r.stderr || "")}`.trim());
};
const topLevel = /^[^/\\]+\.(js|html)$/.test(rel) && rel !== "i18n-fr.js";

// Syntax. vendor/ holds other people's libraries, data/ and i18n-fr.js are built, files outside the repository are not ours.
if (/\.m?js$/.test(rel) && rel !== "i18n-fr.js" && !/^(\.\.|vendor|data)[/\\]/.test(rel)) {
  let source = null;
  try { source = readFileSync(resolve(root, file), "utf8"); } catch { /* gone again: nothing to check */ }
  if (source !== null && topLevel) {
    // The page loads the app's own scripts as plain scripts: a stray top-level return, await or import breaks them there,
    // but "node --check" lets it through.
    try { new Script(source, { filename: rel }); } catch (e) { problems.push(`Broken code:\n${e.stack}`); }
  } else if (source !== null && (rel.endsWith(".mjs") || /^\s*(import|export)\b/m.test(source))) {
    // Read as a module from stdin: "node --check file.js" stops at the first import and misses errors after it.
    run(["--input-type=module", "--check", "-"], { input: source });
  } else if (source !== null) run(["--check", resolve(root, file)]);
}
// The wording and version checks read only the top-level app files.
if (topLevel) {
  run(["scripts/wording-check.mjs"]);
  run(["scripts/stamp.mjs", "--check"]);
}

if (problems.length) {
  console.error(`After editing ${rel}:\n\n${problems.join("\n\n")}\n\nFix this before going on (rules in CLAUDE.md).`);
  process.exit(2);
}
