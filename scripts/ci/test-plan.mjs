// Which of the long tests a pull request needs (alex 2027-01-02, "Ok" to a shorter test for updates that don't touch the
// app: 14 of the last 60 only changed tests, workflows or notes and still took 25 machines for a whole turn).
// Every job of phone-test.yml asks here first: `node scripts/ci/test-plan.mjs phone` prints run=yes or run=no, and the
// job's browser steps are skipped on "no". The checks that need no browser (wording, pins, French, parts...) always run.
//
// The rule, in this order. Any doubt about a file means the full test:
//  1. A file that isn't in QUIET below (the app's own pages and scripts, data/, vendor/, the French, the native apps,
//     supabase/, anything new): every test.
//  2. phone-test.yml, this file, and the scripts that build the website people get (pages.yml names them): every test.
//  3. A QUIET file (notes, workflows, test and data-job scripts, ios-test/): only the tests that use it. A test uses a
//     file when its job in phone-test.yml names it, when a script of the test imports it (an import put together while
//     the test runs counts for every file that starts like it), or when one of those scripts
//     names it, or a folder it is in, between quotes in its code (the conditions test reads app-build.yml, for one).
//     Comments don't count.
//  4. The legal and help pages: the phone and computer tests (they read every page), and any test that names the page.
// No list of changed files (a run by hand, main, a checkout that isn't a pull request's): every test.
//
// Run: node scripts/ci/test-plan.mjs <phone|computer|speed|switch|conditions|impatient>
//      node scripts/ci/test-plan.mjs --why [files...]   (what each test would do, for these files or this pull request)
//      node scripts/ci/test-plan.mjs --test             (its own check)
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { posix } from "node:path";

// Test -> its job in phone-test.yml.
export const JOBS = { phone: "phone-part", computer: "computer-site", speed: "computer-speed", switch: "switch", conditions: "conditions", impatient: "impatient" };
const YML = ".github/workflows/phone-test.yml";
const ME = "scripts/ci/test-plan.mjs";
const ALWAYS = [YML, ME];
// Files that can't change what people see in the app. Code only under scripts/: its word lists, fixtures and the French
// (scripts/i18n/) are read by folder, so nothing names them, and they get every test.
const QUIET = [/^\.claude\//, /^\.github\//, /^ios-test\//, /^[^/]+\.md$/, /^LICENSE$/, /^\.gitignore$/, /^scripts\/(?!i18n\/|fixtures\/).+\.(mjs|sh|py)$/];
const PAGES = /^(terms|privacy|protection|credits|support|join|404)\.html$/;
const PAGE_TESTS = ["phone", "computer"];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const noComments = (s) => s.replace(/(^|\s)\/\/.*$/gm, "$1");

// The scripts a piece of a workflow runs: the ones it names, and everything they import.
function scriptsIn(body, read) {
  const todo = [...new Set(body.replace(/#.*$/gm, "").match(/scripts\/[\w./-]+\.(?:mjs|sh|py)/g) || [])], seen = Object.assign(new Map(), { built: [] });
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    const text = read(f);
    seen.set(f, text == null || f === ME ? "" : noComments(text));   // this file names files in its own check only
    if (text == null || !f.endsWith(".mjs") || f === ME) continue;
    for (const m of text.matchAll(/(?:from\s*|import\s*\(\s*|import\s+)["'](\.\.?\/[^"']+)["']/g)) todo.push(posix.normalize(posix.join(posix.dirname(f), m[1])));
    // An import put together while the test runs (the phone test's `./mtb5/${file}-check.mjs`): every file that starts
    // like it. One with no fixed start at all: every script.
    for (const m of noComments(text).matchAll(/import\s*\(\s*(?:`(\.\.?\/[^`$]*)\$\{|(?!["'`)]))/g)) seen.built.push(m[1] ? posix.normalize(posix.join(posix.dirname(f), m[1])) : "scripts/");
  }
  return seen;
}
const jobBody = (yml, job) => (yml.slice(yml.search(/^jobs:/m)).match(new RegExp(`^  ${job}:\\n((?:(?:    .*|\\s*)\\n)*)`, "m")) || [])[1];
export function scriptsOf(test, read) {
  const body = jobBody(read(YML) || "", JOBS[test]);
  if (!body) throw new Error(`no job "${JOBS[test]}" in phone-test.yml`);
  return scriptsIn(body, read);
}

// Does one of the test's scripts name this file in its code? As code reads a file: its path, or its name (for a script,
// its path under scripts/), or a folder it is in, between quotes or at the end of a longer quoted path.
function uses(scripts, f, inJobs) {
  if (scripts.has(f) || scripts.built.some((start) => f.startsWith(start))) return true;
  if (inJobs) return false;   // a test's own script: the jobs that run it, not the ones that only name it
  const keys = [f];
  if (f.startsWith("scripts/")) keys.push(f.slice(8));
  else for (let d = f; d.includes("/"); ) { keys.push(posix.basename(d)); d = posix.dirname(d); keys.push(d); }
  const named = new RegExp(`["'\`/}](?:${[...new Set(keys)].map(esc).join("|")})/?["'\`?#]`);
  for (const text of scripts.values()) if (named.test(text)) return true;
  return false;
}

// { run, why } for one test and the files a pull request changes (null: not known).
export function plan(test, changed, read) {
  if (!JOBS[test]) throw new Error(`no test "${test}"`);
  if (!changed || !changed.length) return { run: true, why: "no list of changed files" };
  // The scripts that build the website people get (version tags, French, trimming, the data files) reach the app too.
  const publish = scriptsIn(read(".github/workflows/pages.yml") || "", read);
  const loud = changed.find((f) => ALWAYS.includes(f) || publish.has(f) || !(QUIET.some((q) => q.test(f)) || PAGES.test(f)));
  if (loud) return { run: true, why: `${loud} can reach the app or every test` };
  const scripts = scriptsOf(test, read), jobs = (read(YML) || "").replace(/#.*$/gm, "");
  const used = changed.find((f) => (PAGES.test(f) && PAGE_TESTS.includes(test)) || uses(scripts, f, jobs.includes(f)));
  return used ? { run: true, why: `this test uses ${used}` } : { run: false, why: `none of the ${changed.length} changed files reaches the app or this test` };
}

// What this pull request changes: GitHub checks out its merge with main, so the first parent is main.
function changedHere() {
  // A run by hand can try the plan on a list of files ("changed" in phone-test.yml); such a run never counts for a merge.
  if (process.env.GITHUB_EVENT_NAME === "workflow_dispatch" && (process.env.PLAN_FILES || "").trim()) return process.env.PLAN_FILES.trim().split(/\s+/);
  if (process.env.GITHUB_EVENT_NAME && process.env.GITHUB_EVENT_NAME !== "pull_request") return null;
  const git = (...a) => execFileSync("git", a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  if (git("rev-list", "--parents", "-n", "1", "HEAD").split(" ").length !== 3) return null;   // not a merge of two
  return git("diff", "--name-only", "--no-renames", "HEAD^1", "HEAD").split("\n").filter(Boolean);
}

// phone-test.yml: every job asks for its own plan, its browser steps follow it, and in the phone job the checks that
// need no browser never do (they are the short test).
const SKIP = "if: steps.plan.outputs.run != 'no'";
export function workflowProblems(yml) {
  const bad = [];
  for (const [test, job] of Object.entries(JOBS)) {
    const body = jobBody(yml, job) || "";
    if (!body.includes(`        run: node scripts/ci/test-plan.mjs ${test} >> "$GITHUB_OUTPUT"\n`) || !body.includes("        id: plan\n")) bad.push(`"${job}" in phone-test.yml doesn't ask scripts/ci/test-plan.mjs for "${test}"`);
    if (!/uses: actions\/checkout@v\d+\n        with:\n          fetch-depth: 2 /.test(body)) bad.push(`"${job}" in phone-test.yml doesn't get main with the pull request (fetch-depth: 2): the plan can't see what changed`);
    const steps = body.split(/^      - /m).slice(1), at = steps.findIndex((s) => s.includes("id: plan\n"));
    const quiet = test === "phone" ? steps.findIndex((s) => s.startsWith("name: Take the saved test browser")) : at + 1;
    if (at < 0 || quiet <= at) { bad.push(`"${job}": no plan step, or no "Take the saved test browser" step after it`); continue; }
    steps.forEach((s, i) => {
      const follows = s.includes("steps.plan.outputs.run != 'no'");
      if (i > at && i < quiet && follows) bad.push(`"${job}": "${s.split("\n")[0]}" needs no browser and must always run`);
      if (i >= quiet && !follows) bad.push(`"${job}": "${s.split("\n")[0]}" doesn't follow the plan`);
    });
  }
  return bad;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL("../../", import.meta.url);
  const read = (f) => { try { return readFileSync(new URL(f, root), "utf8"); } catch { return null; } };
  const arg = process.argv[2];
  if (arg === "--test") {
    const yml = read(YML);
    const fake = { [YML]: yml, ".github/workflows/pages.yml": "run: node scripts/stamp.mjs\n", "scripts/stamp.mjs": 'import "./i18n/build.mjs";', "scripts/phone-test.mjs": 'import { a } from "./hunt9/check.mjs";\nawait import(`./mtb9/${file}-check.mjs`);\n// see CLAUDE.md and other.yml\nconst y = read(".github/workflows/low-power.yml");',
      "scripts/hunt9/check.mjs": 'import "../ci/helper.mjs";', "scripts/ci/helper.mjs": "", "scripts/conditions-test.mjs": 'goto("terms.html")' };
    const rd = (f) => (f in fake ? fake[f] : f.startsWith("scripts/") ? "" : null);
    const all = (files) => Object.keys(JOBS).filter((t) => plan(t, files, rd).run).join(",") || "none";
    const every = Object.keys(JOBS).join(",");
    const cases = [
      [["winter.js"], every], [["CLAUDE.md", "data/trail-info.json"], every], [["scripts/i18n/fr-new.txt"], every], [["scripts/map-ratings.json"], every],
      [["ios-app/ios/App/App/AppDelegate.swift"], every], [["supabase/functions/x/index.ts"], every], [["a-new-file"], every], [null, every], [[], every],
      [[".github/workflows/phone-test.yml"], every], [["scripts/ci/test-plan.mjs"], every], [["scripts/site-data.sh"], every], [["scripts/trim-site.mjs"], every], [["scripts/stamp.mjs", "README.md"], every],
      [["CLAUDE.md", ".claude/skills/ship/SKILL.md", ".github/workflows/merge-line.yml", "scripts/ci/merge-line.mjs"], "none"], [["ios-test/HardSkiDay.swift", ".github/workflows/other.yml"], "none"],
      [["scripts/build-data.mjs"], "none"], [["scripts/phone-test.mjs"], "phone,computer"], [["scripts/hunt9/check.mjs"], "phone,computer"], [["scripts/mtb9/card-check.mjs"], "phone,computer"], [["scripts/ci/helper.mjs"], "phone,computer"],
      [[".github/workflows/low-power.yml"], "phone,computer"], [["scripts/impatient-test.mjs", "README.md"], "impatient"], [["scripts/speed-check.mjs"], "speed"],
      [["privacy.html"], "phone,computer"], [["terms.html"], "phone,computer,conditions"], [["terms.html", "pages.css"], every],
    ];
    const bad = cases.filter(([files, want]) => all(files) !== want).map(([files, want]) => `${JSON.stringify(files)}: ${all(files)}, expected ${want}`);
    bad.push(...workflowProblems(yml));
    const seen = [yml.replace("test-plan.mjs switch >>", "test-plan.mjs phone >>"), yml.replace(/(      - name: Wording check[^\n]*\n)/, `$1        ${SKIP}\n`), yml.replace(`        ${SKIP}\n        run: node scripts/impatient-test.mjs`, "        run: node scripts/impatient-test.mjs")];
    if (!seen.every((y) => y !== yml && workflowProblems(y).length)) bad.push("this check no longer sees a job that asks for the wrong plan, a skipped wording check or a test left out of the plan");
    console.log(bad.length ? `✗ Test plan:\n    ${bad.join("\n    ")}` : `✓ Test plan: ${cases.length} cases; the app, data, French and anything unknown get every test, notes and line scripts none, a test's own files that test.`);
    process.exit(bad.length ? 1 : 0);
  }
  if (arg === "--why") {
    const files = process.argv.length > 3 ? process.argv.slice(3) : changedHere();
    for (const t of Object.keys(JOBS)) { const p = plan(t, files, read); console.log(`${t.padEnd(10)} ${p.run ? "runs " : "short"}  ${p.why}`); }
    process.exit(0);
  }
  // For a job: anything that goes wrong here means the full test.
  let p;
  try { p = plan(arg, changedHere(), read); } catch (e) { p = { run: true, why: `the plan failed (${String(e.message || e).split("\n")[0]})` }; }
  console.error(`${p.run ? "This test runs" : "Shorter test: the browser steps are skipped"}: ${p.why}.`);
  console.log(`run=${p.run ? "yes" : "no"}`);
}
