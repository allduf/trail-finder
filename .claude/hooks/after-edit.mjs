#!/usr/bin/env node
// Runs after Claude edits or writes a file (.claude/settings.json, PostToolUse). Any script of ours (.js or .mjs) gets
// a syntax check (node --check), so broken code shows right after the edit, not minutes later in the phone test. The
// app's own .js and .html files also get the wording check (scripts/wording-check.mjs) and the hand-set version check
// (scripts/stamp.mjs --check).
// On a problem it exits 2, so Claude sees the message and fixes it. Anything else: exit 0, quietly.
import { spawnSync } from "node:child_process";
import { relative, resolve } from "node:path";

let input = "";
for await (const chunk of process.stdin) input += chunk;
let file = "";
try { file = JSON.parse(input).tool_input?.file_path || ""; } catch { process.exit(0); }
const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const rel = relative(root, resolve(root, file));
const checks = [];
// vendor/ holds other people's libraries, data/ and i18n-fr.js are built, and files outside the repository are not ours.
if (/\.m?js$/.test(rel) && rel !== "i18n-fr.js" && !/^(\.\.|vendor|data)[/\\]/.test(rel)) checks.push(["--check", resolve(root, file)]);
// Only top-level app files: the wording and version checks read those.
if (/^[^/\\]+\.(js|html)$/.test(rel) && rel !== "i18n-fr.js") {
  checks.push(["scripts/wording-check.mjs"], ["scripts/stamp.mjs", "--check"]);
}

const problems = [];
for (const args of checks) {
  const r = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", timeout: 30000 });
  if (r.status !== 0) problems.push(`node ${args.join(" ")} failed:\n${(r.stdout || "") + (r.stderr || "")}`.trim());
}
if (problems.length) {
  console.error(`After editing ${rel}:\n\n${problems.join("\n\n")}\n\nFix this before going on (rules in CLAUDE.md).`);
  process.exit(2);
}
