// Keeps the merge line moving on one machine while somebody has the turn (alex 2026-12-30: "is there a way to accelerate
// that process?"). Before, each look at the line and each timer between two looks waited for a machine of its own: on
// 2026-12-31 PR 1570 had every check green and still waited over 15 min for that. Run by .github/workflows/merge-line.yml.
//
// It runs scripts/ci/merge-line.mjs --run (main's newest copy each time), then asks GitHub every minute, with 3 small
// questions, whether something happened to the one whose turn it is. A full look asks about 95, and GitHub gives this
// repository's workflows about 1,000 an hour, so one is made only when it did, or after LOOK_MIN.
// node scripts/ci/merge-line-watch.mjs --test   its own checks, no network
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LOOK_MIN = 30;     // a full look at least this often while somebody has the turn
const IDLE_MIN = 10;     // and this often when only a Mac is waited for
const HOURS = 5;         // GitHub stops a job after 6: a new one takes over before that
const BAD = ["failure", "timed_out", "startup_failure", "cancelled", "action_required"];

// What there is to see: urgent, the numbers of the pull requests with that label; with a leader, its commit and what
// happened to it ("" while its checks just run); without one, who is in line.
export function sight(leader, prs, runs, jobs) {
  const inLine = prs.filter((p) => p.auto_merge && !p.draft);
  const urgent = inLine.filter((p) => p.labels.some((l) => l.name === "urgent")).map((p) => p.number).join();
  if (!leader) return { sha: "", urgent, what: "", line: inLine.map((p) => p.number).sort().join() };
  const me = inLine.find((p) => p.number === leader);
  if (!me) return { sha: `none of #${leader}`, urgent, what: "out of the line" };   // merged, closed, or auto-merge off
  const mine = runs.filter((r) => r.name !== "Merge line");
  const bad = [...mine.filter((r) => BAD.includes(r.conclusion)).map((r) => `${r.name} ${r.conclusion} ${r.run_attempt}`),
    ...jobs.filter((j) => ["failure", "timed_out"].includes(j.conclusion)).map((j) => j.name)];
  const done = mine.length > 0 && mine.every((r) => r.status === "completed");
  return { sha: me.head.sha, urgent, what: bad.length ? `bad: ${bad.sort().join()}` : done ? "all done" : "" };
}
// now: the newest sight. first: the first one since the last full look. last: the one that made the last full look.
export const news = (now, first, last) => now.sha !== first.sha || now.urgent !== first.urgent || now.line !== first.line
  || (now.what !== "" && (now.what !== last?.what || now.sha !== last?.sha));

function selfTest() {
  let fails = 0;
  const is = (what, got, want) => { console.log(`${got === want ? "✓" : "✗"} ${what}`); if (got !== want) fails++; };
  const pr = (number, more = {}) => ({ number, draft: false, auto_merge: {}, labels: [], head: { sha: "a" }, ...more });
  const run = (name, conclusion) => ({ name, status: conclusion ? "completed" : "in_progress", conclusion, run_attempt: 1 });
  const busy = sight(1, [pr(1), pr(2)], [run("Phone test"), run("Screens", "success")], []);
  const see = (prs, runs, jobs = [], last) => news(sight(1, prs, runs, jobs), busy, last);
  is("its checks still run: no look", see([pr(1), pr(2)], [run("Phone test"), run("Screens", "success")]), false);
  is("all its checks are done: a look", see([pr(1)], [run("Phone test", "success"), run("Screens", "success")]), true);
  is("the line's own run is no check", see([pr(1)], [run("Phone test", "success"), run("Merge line")]), true);
  is("no run yet: no look", see([pr(1)], []), false);
  is("a check failed: a look", see([pr(1)], [run("Phone test"), run("Screens", "failure")]), true);
  is("one part failed: a look", see([pr(1)], [run("Phone test")], [{ name: "phone (4 of 4)", conclusion: "failure" }]), true);
  is("merged: a look", see([pr(2)], []), true);
  is("auto-merge turned off: a look", see([pr(1, { auto_merge: null })], []), true);
  is("new code: a look", see([pr(1, { head: { sha: "b" } })], [run("Phone test")]), true);
  is("another one is urgent: a look", see([pr(1), pr(2, { labels: [{ name: "urgent" }] })], [run("Phone test")]), true);
  is("another one joins the line: it can wait", see([pr(1), pr(2), pr(3)], [run("Phone test")]), false);
  const done = sight(1, [pr(1)], [run("Phone test", "success")], []);
  is("the same news makes one look, not one a minute", news(done, done, done), false);
  is("all done on the next commit: a look", news({ ...done, sha: "b" }, { ...done, sha: "b" }, done), true);
  const gone = (n) => sight(n, [], [], []);
  is("the next one merged within a minute too: a look", news(gone(2), gone(2), gone(1)), true);
  const nobody = sight(0, [pr(1)], [], []);
  is("nobody's turn, somebody joins: a look", news(sight(0, [pr(1), pr(2)], [], []), nobody, null), true);
  is("nobody's turn, nothing new: no look", news(nobody, nobody, null), false);
  console.log(fails ? `${fails} check(s) failed` : "all good");
  process.exit(fails ? 1 : 0);
}

async function watch() {
  const repo = process.env.GITHUB_REPOSITORY, api = (path) => JSON.parse(execFileSync("gh", ["api", `repos/${repo}${path}`], { encoding: "utf8", maxBuffer: 1 << 26 }));
  const wait = (min) => new Promise((ok) => setTimeout(ok, min * 60000));
  const out = join(mkdtempSync(join(tmpdir(), "line-")), "out"), end = Date.now() + HOURS * 36e5;
  const look = () => {
    // The rules may have changed with the last merge. Not reachable: the copy that is here.
    try { execFileSync("git", ["fetch", "-q", "--depth=1", "origin", "main"]); execFileSync("git", ["checkout", "-q", "FETCH_HEAD"]); }
    catch (e) { console.log("::warning::main's newest copy not taken: " + String(e.message).split("\n")[0]); }
    writeFileSync(out, "");
    const r = spawnSync(process.execPath, ["scripts/ci/merge-line.mjs", "--run"], { stdio: "inherit", env: { ...process.env, GITHUB_OUTPUT: out }, timeout: 10 * 60000 });
    const said = readFileSync(out, "utf8");
    return { failed: r.status !== 0, again: /^again=true$/m.test(said), leader: +(/^leader=(\d+)$/m.exec(said)?.[1] || 0) };
  };
  let last = null, failed = 0;
  while (Date.now() < end) {
    console.log(`\n${new Date().toISOString().slice(11, 16)} UTC: a look at the line`);
    const l = look();
    if (l.failed) {   // a GitHub hiccup: again in a few minutes, but not for hours
      if (++failed > 5) throw new Error("the line could not be moved 6 times in a row");
      await wait(3); continue;
    }
    failed = 0;
    if (!l.again) { console.log("Nobody waits: the next event starts this again."); return; }
    const until = Date.now() + (l.leader ? LOOK_MIN : IDLE_MIN) * 60000;
    let first = null;
    while (Date.now() < Math.min(until, end)) {
      await wait(1);
      try {
        const prs = api("/pulls?state=open&base=main&per_page=100"), me = prs.find((p) => p.number === l.leader);
        const runs = me ? api(`/actions/runs?head_sha=${me.head.sha}&event=pull_request&per_page=100`).workflow_runs : [];
        const phone = runs.find((r) => r.name === "Phone test" && r.status !== "completed");
        const now = sight(l.leader, prs, runs, phone ? api(`/actions/runs/${phone.id}/jobs?per_page=100`).jobs : []);
        first ||= now;
        if (news(now, first, last)) { last = now; console.log(`News: ${now.what || "the line changed"}`); break; }
      } catch (e) { console.log("::warning::" + String(e.stderr || e.message).split("\n")[0]); }
    }
  }
  console.log("Nearly 6 hours, GitHub's limit for one job: a new one takes over.");
  execFileSync("gh", ["api", "-X", "POST", `repos/${repo}/actions/workflows/merge-line.yml/dispatches`, "-f", "ref=main"]);
}

if (process.argv.includes("--test")) selfTest();
else if (process.argv.includes("--watch")) await watch();
