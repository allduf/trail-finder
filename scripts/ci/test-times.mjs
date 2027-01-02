// How long each test of this run took (alex 2026-12-30: "Every new test that we're gonna build in the future will need to
// be optimized in one or split in many machines"). The "phone" check of phone-test.yml runs it once all the tests ended:
//  - over WARN_MIN: a warning, so it gets split or made faster before it holds up the merges;
//  - over MAX_MIN: this check fails. Make the test faster, or split it (scripts/ci/parts.mjs), never drop a check.
// A job's test steps count together, without the set-up (a slow browser download is not the test's fault) and without the
// wait for a free machine. GitHub copies the jobs that passed, with their times, into the next try: after a slow machine,
// run that slow job again, not only this check.
//
// Run: node scripts/ci/test-times.mjs   (needs gh, GH_TOKEN, GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT)
//      node scripts/ci/test-times.mjs --test   (its own check, no network)
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const WARN_MIN = 20, MAX_MIN = 30;
const SETUP = /^(Set up job|Complete job|Post |Run actions\/|Install |Keep |Take the saved |Does this change |Add |Trim |Version number|Get main)/;

export function times(jobs) {
  return jobs.map((j) => {
    const steps = (j.steps || []).filter((s) => !SETUP.test(s.name) && s.started_at && s.completed_at)
      .map((s) => ({ name: s.name, min: (new Date(s.completed_at) - new Date(s.started_at)) / 60000 })).sort((a, b) => b.min - a.min);
    return { job: j.name, step: steps[0]?.name || "", min: steps.reduce((n, s) => n + s.min, 0) };
  }).filter((t) => t.min >= 0.5).sort((a, b) => b.min - a.min);
}
// Did the plan skip the tests? Every job that asked it has skipped steps, and at least one job asked.
export function shortRun(jobs) {
  const asked = jobs.filter((j) => (j.steps || []).some((s) => s.name.startsWith("Does this change reach this test?")));
  return asked.length > 0 && asked.every((j) => j.steps.some((s) => s.conclusion === "skipped"));
}
const level = (t) => (t.min > MAX_MIN ? "error" : t.min > WARN_MIN ? "warning" : "");

if (process.argv.includes("--test")) {
  const at = (m) => new Date(Date.UTC(2026, 0, 1, 0, m)).toISOString(), step = (name, m) => ({ name, started_at: at(0), completed_at: at(m) });
  const got = times([{ name: "quick", steps: [step("Test", 12)] }, { name: "slow", steps: [step("Test", 12), step("Other test", 12)] }, { name: "far too slow", steps: [step("Test", 41)] },
    { name: "slow download", steps: [step("Install the test browser", 40), step("Test", 10)] }, { name: "gate", steps: [step("Every part passed", 0)] }, { name: "skipped", steps: [] }]);
  const text = got.map((t) => `${t.job}:${level(t)}`).join(" "), want = "far too slow:error slow:warning quick: slow download:";
  const ask = { name: "Does this change reach this test? (scripts/ci/test-plan.mjs)", conclusion: "success" }, skipped = { name: "Test", conclusion: "skipped" }, ran = { name: "Test", conclusion: "success" };
  const short = shortRun([{ name: "a", steps: [ask, skipped] }, { name: "gate", steps: [ran] }]) && !shortRun([{ name: "a", steps: [ask, skipped] }, { name: "b", steps: [ask, ran] }]) && !shortRun([{ name: "gate", steps: [skipped] }]);
  if (!short) { console.log("✗ Test times: a run whose tests were all skipped by the plan isn't told from one with no test"); process.exit(1); }
  console.log(text === want ? "✓ Test times: a slow test is seen, a slow download isn't counted" : `✗ Test times: ${text}, expected ${want}`);
  process.exit(text === want ? 0 : 1);
}

const { GITHUB_REPOSITORY, GITHUB_RUN_ID, GITHUB_RUN_ATTEMPT = "1" } = process.env;
const { jobs } = JSON.parse(execFileSync("gh", ["api", `repos/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}/attempts/${GITHUB_RUN_ATTEMPT}/jobs?per_page=100`], { encoding: "utf8", maxBuffer: 1 << 26 }));
const list = times(jobs);
if (!list.length) {
  // A pull request that can't touch the app or the tests (scripts/ci/test-plan.mjs): every job skipped its browser steps.
  if (shortRun(jobs)) { console.log("✓ Shorter test: this change can't reach the app or the long tests, so none of them ran."); process.exit(0); }
  console.log("✗ No test found in this run: its step names changed?"); process.exit(1);
}
for (const t of list) {
  console.log(`${t.min.toFixed(1).padStart(5)} min  ${t.job}: ${t.step}`);
  if (level(t)) console.log(`::${level(t)}::"${t.job}" took ${Math.round(t.min)} min (target: under ${WARN_MIN}, limit ${MAX_MIN}). Make it faster or split it (scripts/ci/parts.mjs). Usually quicker? Then the machine was slow: run that job again.`);
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## How long each test took\n\nTarget: under ${WARN_MIN} min each, limit ${MAX_MIN}. Without the set-up and the wait for a machine.\n\n| Test | Minutes |\n|---|---|\n${list.map((t) => `| ${t.job} | ${t.min.toFixed(1)}${level(t) ? " ⚠" : ""} |`).join("\n")}\n`);
process.exit(list.some((t) => level(t) === "error") ? 1 : 0);
