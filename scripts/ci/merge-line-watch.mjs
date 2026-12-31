// Keeps the merge line moving on one machine while somebody has the turn (alex 2026-12-30: "is there a way to accelerate
// that process?"). Before, each look at the line and each timer between two looks waited for a machine of its own: on
// 2026-12-31 PR 1570 had every check green and still waited over 15 min for that. Run by .github/workflows/merge-line.yml.
//
// It runs scripts/ci/merge-line.mjs --run (main's newest copy each time), then asks GitHub every PEEK_MIN, with 3 small
// questions, whether anything changed. A full look asks about 95, and GitHub gives this repository's workflows about
// 1,000 an hour, so one is made only when something did, or after LOOK_MIN: a Mac asked for again, a hiccup tried again.
// node scripts/ci/merge-line-watch.mjs --test   its own checks, no network
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PEEK_MIN = 1.5, LOOK_MIN = 12;
const HOURS = 5;         // GitHub stops a job after 6: a new one takes over before that
const BAD = ["failure", "timed_out", "startup_failure", "cancelled", "action_required"];

// Who is in line, and what a thread or alex can change on them (labels, the "Code review" line in the text). Not their
// commits: the line itself takes main in.
export const lineOf = (prs) => JSON.stringify(prs.filter((p) => p.auto_merge && !p.draft)
  .map((p) => [p.number, p.labels.map((l) => l.name).sort(), p.body]).sort((a, b) => a[0] - b[0]));

// What happened to the one whose turn it is; "" while its checks just run.
export function leaderOf(number, prs, runs, jobs) {
  const me = prs.find((p) => p.number === number);
  if (!number || !me) return "";                    // merged or closed: lineOf says so
  const newest = {};                                // a run that was replaced (a label, a new try) doesn't count
  for (const r of runs) if (r.name !== "Merge line" && !(newest[r.name]?.created_at > r.created_at)) newest[r.name] = r;
  const mine = Object.values(newest);
  const said = [...mine.filter((r) => BAD.includes(r.conclusion)).map((r) => `${r.name} ${r.conclusion} (try ${r.run_attempt})`),
    ...jobs.filter((j) => ["failure", "timed_out"].includes(j.conclusion)).map((j) => `${j.name} failed`),
    ...(jobs.some((j) => j.status === "pending") ? ["waits in the shared queue"] : []),
    ...(mine.length && mine.every((r) => r.status === "completed") ? ["all done"] : [])];
  return said.length ? `${me.head.sha.slice(0, 7)}: ${said.sort().join(", ")}` : "";
}

function selfTest() {
  let fails = 0;
  const is = (what, got, want) => { console.log(`${got === want ? "✓" : "✗"} ${what}`); if (got !== want) fails++; };
  const pr = (number, more = {}) => ({ number, draft: false, auto_merge: {}, labels: [], body: "", head: { sha: "aaaaaaaa" }, ...more });
  const run = (name, conclusion, created_at = "1") => ({ name, status: conclusion ? "completed" : "in_progress", conclusion, run_attempt: 1, created_at });
  const see = (runs, jobs = [], prs = [pr(1)]) => leaderOf(1, prs, runs, jobs);
  is("its checks still run: nothing", see([run("Phone test"), run("Screens", "success")]), "");
  is("no run yet: nothing", see([]), "");
  is("all its checks are done", see([run("Phone test", "success"), run("Screens", "success")]), "aaaaaaa: all done");
  is("the line's own run is no check", see([run("Phone test", "success"), run("Merge line")]), "aaaaaaa: all done");
  is("a check failed", see([run("Phone test"), run("Screens", "failure")]), "aaaaaaa: Screens failure (try 1)");
  is("one part failed", see([run("Phone test")], [{ name: "phone (4 of 4)", conclusion: "failure" }]), "aaaaaaa: phone (4 of 4) failed");
  is("its test waits in the shared queue", see([run("Phone test")], [{ status: "pending" }]), "aaaaaaa: waits in the shared queue");
  is("a check that isn't needed failed, then the rest is done: said again", see([run("Soak test", "failure"), run("Phone test", "success")]), "aaaaaaa: Soak test failure (try 1), all done");
  is("an older run that failed is replaced", see([run("Screens", "success", "2"), run("Screens", "failure", "1")]), "aaaaaaa: all done");
  is("nobody's turn", leaderOf(0, [pr(1)], [], []), "");
  const same = (what, a, b, want) => is(what, lineOf(a) === lineOf(b), want);
  same("main taken in, or another order: the same line", [pr(1), pr(2)], [pr(2), pr(1, { head: { sha: "b" } })], true);
  same("one that isn't in line: the same line", [pr(1)], [pr(1), pr(2, { auto_merge: null }), pr(3, { draft: true })], true);
  same("one merged", [pr(1), pr(2)], [pr(2)], false);
  same("auto-merge turned off", [pr(1)], [pr(1, { auto_merge: null })], false);
  same("one is urgent now", [pr(1), pr(2)], [pr(1), pr(2, { labels: [{ name: "urgent" }] })], false);
  same("its code review line was added", [pr(1)], [pr(1, { body: "Code review: nothing found (at `aaaaaaa1`)" })], false);
  console.log(fails ? `${fails} check(s) failed` : "all good");
  process.exit(fails ? 1 : 0);
}

async function watch() {
  // A question that hangs may not hold the line: each has its time.
  const sh = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 26, timeout: 60000 });
  const repo = process.env.GITHUB_REPOSITORY, api = (path) => JSON.parse(sh("gh", ["api", `repos/${repo}${path}`]));
  const wait = (min) => new Promise((ok) => setTimeout(ok, min * 60000));
  const oops = (what, e) => console.log(`::warning::${what}: ${String(e.stderr || e.message).trim().split("\n")[0]}`);
  const out = join(mkdtempSync(join(tmpdir(), "line-")), "out"), end = Date.now() + HOURS * 36e5;
  const inLine = () => api("/pulls?state=open&base=main&per_page=100");
  const rules = (...args) => spawnSync(process.execPath, ["scripts/ci/merge-line.mjs", ...args],
    { stdio: args[0] === "--test" ? "ignore" : "inherit", env: { ...process.env, GITHUB_OUTPUT: out }, timeout: 10 * 60000 }).status === 0;
  const look = () => {
    // The rules may have changed with the last merge: main's newest copy, once it passed its own checks.
    try {
      const had = sh("git", ["rev-parse", "HEAD"]).trim();
      sh("git", ["fetch", "-q", "--depth=1", "origin", "main"]);
      sh("git", ["checkout", "-q", "FETCH_HEAD"]);
      if (!rules("--test")) { sh("git", ["checkout", "-q", had]); console.log("::error::main's newest merge-line.mjs fails its own checks: the copy before it is used"); }
    } catch (e) { oops("main's newest copy not taken", e); }
    writeFileSync(out, "");
    const ok = rules("--run"), said = readFileSync(out, "utf8");
    return { ok, again: /^again=true$/m.test(said), leader: +(/^leader=(\d+)$/m.exec(said)?.[1] || 0) };
  };
  let line = null, lead = "", failed = 0;
  while (Date.now() < end) {
    console.log(`\n${new Date().toISOString().slice(11, 16)} UTC: a look at the line`);
    try { line = lineOf(inLine()); } catch (e) { line = null; oops("the line not read", e); }   // before the look: what changes during it is news
    const l = look();
    if (!l.ok) { await wait(Math.min(3 * ++failed, 15)); continue; }   // GitHub is down or its hourly limit is used up
    failed = 0;
    if (!l.again) { console.log("Nobody waits: the next event starts this again."); return; }
    const until = Math.min(Date.now() + LOOK_MIN * 60000, end);
    while (Date.now() < until) {
      await wait(PEEK_MIN);
      try {
        const prs = inLine(), me = prs.find((p) => p.number === l.leader), now = lineOf(prs);
        const runs = me ? api(`/actions/runs?head_sha=${me.head.sha}&event=pull_request&per_page=100`).workflow_runs : [];
        const phone = runs.find((r) => r.name === "Phone test" && r.status !== "completed");
        const news = leaderOf(l.leader, prs, runs, phone ? api(`/actions/runs/${phone.id}/jobs?per_page=100`).jobs : []);
        const moved = line !== null && now !== line, more = news !== "" && news !== lead;
        line = now;
        lead = news || lead;
        if (moved || more) { console.log(`News: ${more ? `#${l.leader} ${news}` : "the line changed"}`); break; }
      } catch (e) { oops("not seen this time", e); }
    }
  }
  console.log("5 hours: a new job takes over.");
  process.exitCode = 1;            // until GitHub took the request
  for (let i = 0; i < 10 && process.exitCode; i++) {
    try { sh("gh", ["api", "-X", "POST", `repos/${repo}/actions/workflows/merge-line.yml/dispatches`, "-f", "ref=main"]); process.exitCode = 0; }
    catch (e) { oops("not started yet", e); await wait(1); }
  }
}

if (process.argv.includes("--test")) selfTest();
else if (process.argv.includes("--watch")) await watch();
