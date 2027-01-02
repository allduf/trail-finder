// The merge line (alex 2026-12-29 "Yes go": the next update starts as soon as the last one is in). Pull requests merge
// one at a time, by themselves. Run by .github/workflows/merge-line.yml.
//
// How a pull request gets in: its thread does the code review, writes "Code review: <result> (at <commit>)" on a line of
// its text, and turns on auto-merge. Auto-merge can be on for many at once: main requires the "merge line" check, and
// this script turns it green for one at a time.
//   1. The first in line gets main merged in if it is behind, and its checks start.
//   2. When its checks are green on top of the newest main, "merge line" goes green and GitHub merges it, in the name of
//      whoever turned auto-merge on (so the website publish and the app builds start as after any merge).
//   3. That merge starts this script again, for the next one.
// A pull request whose checks fail steps aside, the next one goes, and it is back in line once it is green.
// Order: label "urgent" (something broken live) first, then the one whose turn it already is, then first come.
// Never in line: a draft, auto-merge off, the label "hold", a video (videos/) without the label "video-ok" (alex has
// watched it and said yes), no code review line, or new code since the reviewed commit (taking main in is fine).
// It never approves, never touches a test, never fixes a conflict, and never merges by itself.
//
// Off switch: turn auto-merge off on every pull request first (or all of them merge at once), then take "merge line" out
// of main's required checks. The script then only prints what it would do.
// node scripts/ci/merge-line.mjs --test   its own checks, no network
// node scripts/ci/merge-line.mjs --dry    what it would do now (needs gh)
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const CONTEXT = "merge line";
const TURN = "Its turn";
const NATIVE = /^(ios-app\/|android-app\/|native-map\.js$)/;
const NATIVE_CHECKS = ["Low power 3D", "Signal test"];   // not required on main, but needed for the apps (CLAUDE.md)
const APP_CHECKS = [...NATIVE_CHECKS, "Android app", "iPhone app"];   // waited for whenever they run on the commit
const MAC_CHECKS = ["Tough conditions (phone apps)", "Side by side", "Slope card"];   // need a Mac too
const wantsMac = (name) => APP_CHECKS.includes(name) || MAC_CHECKS.includes(name);
const START_MIN = 45;    // on its turn this long and a needed check has not even started: it steps aside
const GREEN_MIN = 30;    // green this long and GitHub still has not merged it: it steps aside
const RETRY_MIN = 60;    // a "By hand" one gets another try after this long
// GitHub gave an iPhone test no Mac: it cancels the job after 15 minutes, before anything ran (often since 2026-12-21,
// PRs 1565 and 1566). "Auto re-run" asks once more, then the line keeps asking, so no thread has to.
const MAC_WAIT = 30;     // minutes between two asks
const MAC_TRIES = 12;    // tries of one run in all, then it is by hand
const SKIP_CI = /\[(skip ci|ci skip|no ci|skip actions|actions skip)\]|^skip-checks: *true/im;
const BAD = ["failure", "timed_out", "startup_failure"];

// Why a pull request with auto-merge on is not in line, or null. say: worth one comment, its thread can't see it otherwise.
export function keptOut(p) {
  if (p.labels.includes("hold")) return { why: 'On hold (label "hold")' };
  if (p.files.some((f) => f.startsWith("videos/")) && !p.labels.includes("video-ok"))
    return { why: 'A video waits for alex\'s yes (label "video-ok")', say: true };
  // A squash merge copies every commit message; one "[skip ci]" and the publish and app builds never start (PR 1543, 2026-12-29).
  if (SKIP_CI.test(p.message || "")) return { why: 'A commit says "skip ci", which would stop the publish: turn auto-merge on again with its own commit_message', say: true };
  const m = /^[\s>*_-]*code[ -]review[*_]*:(.*)$/im.exec(p.body || ""), at = m && /\bat `?([0-9a-f]{7,40})\b/i.exec(m[1]);
  if (!at) return { why: 'No code review line in its text yet: "Code review: <result> (at <commit>)"', say: true };
  const i = p.commits.findIndex((c) => c.sha.startsWith(at[1].toLowerCase()));
  if (i < 0) return { why: `The code review line names a commit that is not in this pull request (${at[1].slice(0, 7)})`, say: true };
  if (p.commits.slice(i + 1).some((c) => !c.auto)) return { why: `New code, or main merged in by hand, since the code review (at ${at[1].slice(0, 7)}): review it, then update the line`, say: true };
  return null;
}

// A job cancelled before a machine took it, and GitHub's own note says so. When a run is asked again, GitHub can copy that
// result into the new try without its note (PR 1566's Signal test, 2026-12-30: the whole run then says "cancelled"): the
// copy ended before it started. One cancelled by hand while it waited has neither.
export const gotNoMac = (job, notes) => job.conclusion === "cancelled" && !job.runner_name
  && (Date.parse(job.completed_at) < Date.parse(job.started_at) || notes().some((a) => /not acquired by Runner/i.test(a.message || "")));

// Every job that did not pass got no Mac. GitHub lists the grey "Auto re-run: ..." lines (neutral) among a run's jobs
// (PR 1566's Side by side, 2026-12-31: taken for a real failure, so a Mac was never asked for again).
export const onlyNoMac = (jobs, notesOf) => {
  const bad = jobs.filter((j) => !["success", "skipped", "neutral"].includes(j.conclusion));
  return bad.length > 0 && bad.every((j) => gotNoMac(j, () => notesOf(j)));
};

// A run that still goes can't pass any more once one of its jobs has failed.
export const lost = (jobs) => jobs.some((j) => ["failure", "timed_out"].includes(j.conclusion));

// "pending": held by a concurrency group. A job that only waits for a free machine says "queued".
export const inQueue = (jobs) => jobs.some((j) => j.status === "pending");
// A test job that left the shared queue and then got no machine for over an hour: GitHub lost it. It still holds its name
// in that queue, so the same part of every other waiting change waits behind it (2027-01-02: one job of PR 1611 and one
// of PR 1615 held "conditions" and "website" for over six hours, with half the machines free). Not a Mac job: those
// wait for one of 5 Macs, and the line asks again for them its own way.
// The hour counts from the look that first saw the job waiting for a machine: GitHub's own times for a job don't move
// when it leaves the shared queue, where a long wait is normal. `seen` (job id -> that look's time) is kept between looks.
const NO_MACHINE_MIN = 60;
export function noMachine(jobs, seen, now = Date.now()) {
  let gone = false;
  for (const j of jobs) {
    if (j.status !== "queued" || j.runner_name || (j.labels || []).some((l) => /^(macos|xcode)/.test(l))) continue;
    seen[j.id] ??= now;
    seen.live?.add(String(j.id));
    if (now - seen[j.id] > NO_MACHINE_MIN * 60000) gone = true;
  }
  return gone;
}

// Where a pull request's checks stand on its newest commit. runs: the newest pull_request run of each workflow.
export function checks(p) {
  const by = Object.fromEntries(p.runs.map((r) => [r.name, r]));
  const held = p.runs.find((r) => r.conclusion === "action_required");
  if (held) return held.attempt > 3 || p.turnMin > START_MIN ? { state: "stuck", name: held.name } : { state: "held" };
  const failed = p.runs.filter((r) => r.status === "completed" && BAD.includes(r.conclusion)), bad = failed.find((r) => !r.noMac);
  if (!bad && failed.length) {
    const tries = Math.max(...failed.map((r) => r.attempt)), left = failed.filter((r) => r.attempt < MAC_TRIES);
    return { state: "nomac", name: failed[0].name, tries, over: left.length < failed.length, ask: left.filter((r) => r.doneMin >= MAC_WAIT) };
  }
  // A part of it failed: the next one goes now, not when all its other parts have run too (PR 1567 on 2026-12-31 kept its
  // turn with 10 parts still waiting for a machine).
  const doomed = bad || p.runs.find((r) => r.lost);
  if (doomed) return { state: "failed", name: doomed.name };
  // Asked again and still no Mac: it comes back in line only once it has one, or it would hold the turn for nothing.
  const waits = !p.turn && p.runs.find((r) => r.noMacYet);
  if (waits) return { state: "nomac", name: waits.name, ask: [] };
  const need = ["Phone test", ...(p.screens ? ["Screens"] : []), ...(p.files.some((f) => NATIVE.test(f)) ? NATIVE_CHECKS : [])];
  const watch = new Set([...need, ...APP_CHECKS.filter((n) => by[n])]);
  // cancelled: stopped by a newer push, by hand, or by its time limit. Once more, then it counts as failed
  // (neverRan: parts of it never got a machine, as when this line takes it out of the queue: no failure on any try).
  for (const name of watch) if (by[name]?.conclusion === "cancelled") return { state: (by[name].attempt > 1 && !by[name].neverRan) || p.turnMin > START_MIN ? "failed" : "cancelled", name };
  for (const name of need) if (!by[name]) return { state: p.turnMin > START_MIN ? "stuck" : "missing", name };
  for (const name of watch) if (by[name]?.status !== "completed") return { state: "running", name };
  return { state: "green" };
}

// prs: open pull requests with auto-merge on. Returns { leader, act, states }: act is what the leader needs now
// (update, unhold, rerun, wait, merge), states what "merge line" says on each, asks the runs to ask a Mac for again,
// again: somebody still waits, so look again in a few minutes.
export function decide(prs) {
  const states = new Map(), line = [], asks = [];
  let macs = false;
  for (const p of prs) {
    const out = keptOut(p), c = checks(p);
    if (out) states.set(p.number, { state: "pending", text: out.why, say: out.say });
    else if (p.conflict) states.set(p.number, { state: "pending", text: "Conflict with main: steps aside until it is fixed" });
    else if (p.stuck && (/does not start/.test(p.stuck) ? ["missing", "held", "stuck"].includes(c.state) : p.stuckMin < RETRY_MIN)) states.set(p.number, { state: "pending", text: p.stuck });
    else if (c.state === "green" && p.greenMin > GREEN_MIN) states.set(p.number, { state: "pending", text: "By hand: all green, but GitHub has not merged it. Look at its merge box", say: true });
    else if (c.state === "stuck") states.set(p.number, { state: "pending", text: `By hand: "${c.name}" does not start on this commit, push a new one`, say: true });
    else if (c.state === "nomac") {
      if (c.over) states.set(p.number, { state: "pending", text: `Steps aside: GitHub had no Mac free for "${c.name}" ${c.tries} times. Start it again by hand`, say: true });
      else {
        macs = true;
        asks.push(...c.ask);
        states.set(p.number, { state: "pending", text: `Steps aside: GitHub had no Mac free for "${c.name}", asked again every ${MAC_WAIT} minutes` });
      }
    }
    else if (c.state === "failed") states.set(p.number, { state: "pending", text: `Steps aside until "${c.name}" is green${p.behind ? " (behind main: if main broke it, merge main in)" : ""}` });
    else line.push({ ...p, c });
  }
  const rank = (p) => (p.labels.includes("urgent") ? 0 : p.turn ? 1 : 2);
  line.sort((a, b) => rank(a) - rank(b) || a.since.localeCompare(b.since) || a.number - b.number);
  const [leader, ...rest] = line;
  rest.forEach((p, i) => states.set(p.number, { state: "pending", text: `Waiting in line: ${i + 1} ahead (#${leader.number} is on)` }));
  if (!leader) return { leader: null, act: null, states, asks, again: macs };
  const act = leader.behind ? "update" : { held: "unhold", cancelled: "rerun", running: "wait", missing: "wait", green: "merge" }[leader.c.state];
  states.set(leader.number, act === "merge"
    ? { state: "success", text: `${TURN}: checks green on the newest main` }
    : { state: "pending", text: `${TURN}: ${act === "update" ? "taking in main" : "waiting for its checks"}` });
  return { leader, act, states, asks, again: true };
}

// ---------- self test ----------
function selfTest() {
  let fails = 0;
  const run = (name, conclusion, attempt = 1) => ({ name, status: conclusion ? "completed" : "in_progress", conclusion, attempt });
  const commit = (sha, auto = false) => ({ sha, auto });
  const pr = (number, more = {}) => ({ number, since: `2026-12-29T0${number}:00:00Z`, labels: [], body: "Fix\n- **Code review:** nothing found (at `aaaaaaa1`)",
    commits: [commit("aaaaaaa1")], turnMin: 0, greenMin: 0, files: ["app.js"], runs: [run("Phone test", "success")], behind: 0, conflict: false, turn: false, ...more });
  const ok = (what, prs, leader, act, texts = {}) => {
    const d = decide(prs), wrong = [];
    if ((d.leader?.number ?? null) !== leader || d.act !== act) wrong.push(`got #${d.leader?.number ?? "none"} ${d.act}, want #${leader} ${act}`);
    for (const [n, re] of Object.entries(texts)) if (!re.test(d.states.get(+n)?.text || "")) wrong.push(`#${n}: "${d.states.get(+n)?.text}"`);
    const green = [...d.states].filter(([, s]) => s.state === "success").map(([n]) => n);
    if (green.length > 1 || (green.length && (act !== "merge" || green[0] !== leader))) wrong.push(`green on ${green}`);
    if (d.states.size !== prs.length) wrong.push("one has no line");
    console.log(`${wrong.length ? "✗" : "✓"} ${what}${wrong.length ? ": " + wrong.join("; ") : ""}`);
    if (wrong.length) fails++;
  };
  ok("nobody in line", [], null, null);
  ok("green on the newest main: merges", [pr(1)], 1, "merge");
  ok("only one is green at a time", [pr(2), pr(1), pr(3)], 1, "merge", { 2: /1 ahead/, 3: /2 ahead/ });
  ok("behind main: takes main in, even if green", [pr(1, { behind: 2 })], 1, "update");
  ok("checks going: waits", [pr(1, { runs: [run("Phone test")] })], 1, "wait");
  ok("no run yet: waits", [pr(1, { runs: [] })], 1, "wait");
  ok("GitHub holds the runs: starts them", [pr(1, { runs: [run("Phone test", "action_required")] })], 1, "unhold");
  ok("phone test cancelled: again", [pr(1, { runs: [run("Phone test", "cancelled")] })], 1, "rerun");
  ok("failed: the next one goes", [pr(1, { runs: [run("Phone test", "failure")] }), pr(2)], 2, "merge", { 1: /Phone test/ });
  ok("one part failed, the others still run: the next one goes", [pr(1, { turn: true, runs: [{ ...run("Phone test"), lost: true }] }), pr(2)], 2, "merge", { 1: /Phone test/ });
  ok("another check failed: never merges", [pr(1, { runs: [run("Phone test", "success"), run("Android app", "failure")] })], null, null, { 1: /Android app/ });
  ok("conflict: the next one goes", [pr(1, { conflict: true }), pr(2)], 2, "merge", { 1: /Conflict/ });
  ok("main can't be taken in: the next one goes", [pr(1, { behind: 1, stuck: "By hand: merge main", stuckMin: 5 }), pr(2)], 2, "merge", { 1: /By hand/ });
  ok("and it gets another try later", [pr(1, { behind: 1, stuck: "By hand: merge main", stuckMin: 70 }), pr(2)], 1, "update");
  ok("its check started late after all", [pr(1, { stuck: 'By hand: "Phone test" does not start', stuckMin: 5 })], 1, "merge");
  ok("its check still has not started", [pr(1, { stuck: 'By hand: "Phone test" does not start', stuckMin: 300, runs: [] }), pr(2)], 2, "merge");
  ok("green but GitHub does not merge it: the next one goes", [pr(1, { turn: true, greenMin: 40 }), pr(2)], 2, "merge", { 1: /has not merged/ });
  ok("failed and behind main: says so", [pr(1, { behind: 1, runs: [run("Phone test", "failure")] })], null, null, { 1: /merge main in/ });
  ok("the one on keeps its turn", [pr(1), pr(2, { turn: true, runs: [run("Phone test")] })], 2, "wait");
  ok("urgent goes first", [pr(1, { turn: true }), pr(2, { labels: ["urgent"] })], 2, "merge");
  ok("hold never enters", [pr(1, { labels: ["hold", "urgent"], turn: true })], null, null, { 1: /hold/ });
  ok("skip ci would stop the publish", [pr(1, { message: "Fix\n\n* wip [skip ci]" })], null, null, { 1: /skip ci/ });
  ok("a video waits for alex", [pr(1, { files: ["videos/fishing.mp4", "tutorials.js"] })], null, null, { 1: /alex/ });
  ok("a video alex said yes to", [pr(1, { files: ["videos/fishing.mp4"], labels: ["video-ok"] })], 1, "merge");
  ok("no code review", [pr(1, { body: "Changed a button" })], null, null, { 1: /No code review/ });
  ok("a review not done yet", [pr(1, { body: "Code review: still running" })], null, null, { 1: /No code review/ });
  ok("an unticked box is no review", [pr(1, { body: "* [ ] Code review" })], null, null, { 1: /No code review/ });
  ok("main taken in after the review", [pr(1, { commits: [commit("aaaaaaa1"), commit("b", true)] })], 1, "merge");
  ok("new code after the review", [pr(1, { commits: [commit("aaaaaaa1"), commit("b", true), commit("c")] })], null, null, { 1: /New code/ });
  ok("a review of some other commit", [pr(1, { commits: [commit("ddddddd1")] })], null, null, { 1: /not in this/ });
  ok("cancelled twice: the next one goes", [pr(1, { turn: true, runs: [run("Phone test", "cancelled", 2)] }), pr(2)], 2, "merge", { 1: /Phone test/ });
  ok("stopped with a part that had failed: not asked for again, the next one goes", [pr(1, { turn: true, runs: [{ ...run("Phone test", "cancelled"), lost: true, neverRan: true }] }), pr(2)], 2, "merge", { 1: /Phone test/ });
  ok("cancelled twice, but it never got its machines: again", [pr(1, { turn: true, runs: [{ ...run("Phone test", "cancelled", 2), neverRan: true }] }), pr(2)], 1, "rerun");
  ok("held again and again: the next one goes", [pr(1, { turn: true, runs: [run("Phone test", "action_required", 4)] }), pr(2)], 2, "merge", { 1: /By hand/ });
  ok("held and can't be started: the next one goes", [pr(1, { turn: true, turnMin: 60, runs: [run("Phone test", "action_required")] }), pr(2)], 2, "merge", { 1: /By hand/ });
  ok("never started: the next one goes", [pr(1, { turn: true, turnMin: 60, runs: [] }), pr(2)], 2, "merge", { 1: /By hand/ });
  ok("a long run keeps its turn", [pr(1, { turn: true, turnMin: 90, runs: [run("Phone test")] }), pr(2)], 1, "wait");
  ok("screens required: waits for it", [pr(1, { screens: true, runs: [run("Phone test", "success"), run("Screens")] })], 1, "wait");
  ok("a screen changed without screens-ok: the next one goes", [pr(1, { screens: true, runs: [run("Phone test", "success"), run("Screens", "failure")] }), pr(2)], 2, "merge", { 1: /Screens/ });
  ok("screens required and green", [pr(1, { screens: true, runs: [run("Phone test", "success"), run("Screens", "success")] })], 1, "merge");
  const mac = (attempt, doneMin) => ({ ...run("Low power 3D", "failure", attempt), id: attempt, noMac: true, doneMin });
  const asked = (what, runs, want, again) => {
    const d = decide([pr(1, { runs: [run("Phone test", "success"), ...runs] })]), got = d.asks.map((r) => r.id).join();
    const good = got === want && d.again === again && !d.leader;
    console.log(`${good ? "✓" : "✗"} ${what}${good ? "" : `: asks "${got}", again ${d.again}`}`);
    if (!good) fails++;
  };
  ok("no Mac: the next one goes", [pr(1, { turn: true, runs: [run("Phone test", "success"), mac(2, 5)] }), pr(2)], 2, "merge", { 1: /no Mac/ });
  asked("no Mac half an hour ago: asks again", [mac(2, 31)], "2", true);
  asked("no Mac just now: not yet", [mac(2, 5)], "", true);
  asked("no Mac too many times: stops asking", [mac(12, 31)], "", false);
  asked("asked again, no Mac yet: out of the line, no second ask", [{ ...run("Low power 3D", null, 3), noMacYet: true }], "", true);
  ok("waiting for a Mac on its own turn: keeps it", [pr(1, { turn: true, runs: [run("Phone test", "success"), { ...run("Low power 3D", null, 2), noMacYet: true }] })], 1, "wait");
  asked("no Mac beside a real failure: never", [mac(2, 31), run("Signal test", "failure")], "", false);
  const job = (what, j, note, want) => { const got = gotNoMac({ conclusion: "cancelled", runner_name: null, ...j }, () => (note ? [{ message: note }] : [])); console.log(`${got === want ? "✓" : "✗"} ${what}`); if (got !== want) fails++; };
  const at = { started_at: "2026-12-30T21:05:12Z", completed_at: "2026-12-30T21:35:00Z" }, note = "The job was not acquired by Runner of type hosted even after multiple attempts";
  job("no Mac, with GitHub's note", at, note, true);
  job("no Mac, copied into the next try without the note", { ...at, completed_at: "2026-12-30T20:13:32Z" }, "", true);
  job("cancelled by hand while it waited: not a missing Mac", at, "", false);
  job("cancelled on a machine: not a missing Mac", { ...at, runner_name: "GitHub Actions 1", completed_at: "2026-12-30T20:13:32Z" }, note, false);
  job("failed: not a missing Mac", { ...at, conclusion: "failure" }, note, false);
  const list = (what, got, want) => { console.log(`${got === want ? "✓" : "✗"} ${what}`); if (got !== want) fails++; };
  const none = { ...at, conclusion: "cancelled", runner_name: null }, says = () => [{ message: note }];
  // PR 1566 on 2026-12-31: Side by side got no Mac twice, was taken for a real failure, and nobody asked again.
  for (const n of ["Side by side", "Slope card", "Tough conditions (phone apps)"]) list(`"${n}" is asked a Mac for again`, wantsMac(n), true);
  list("Phone test needs no Mac", wantsMac("Phone test"), false);
  list("no Mac beside a grey line: a missing Mac", onlyNoMac([{ conclusion: "success" }, { conclusion: "neutral" }, none], says), true);
  list("no Mac beside a failed job: not", onlyNoMac([{ conclusion: "failure" }, none], says), false);
  list("only a grey line: nothing to ask for", onlyNoMac([{ conclusion: "neutral" }], says), false);
  list("a failed part in a run that still goes", lost([{ conclusion: null }, { conclusion: "failure" }]), true);
  list("a cancelled or passed part is no failure", lost([{ conclusion: null }, { conclusion: "cancelled" }, { conclusion: "success" }]), false);
  const queue = (what, list, want) => { const good = inQueue(list.map((status) => ({ status }))) === want; console.log(`${good ? "✓" : "✗"} ${what}`); if (!good) fails++; };
  queue("a test held in the shared queue: started again on its turn", ["completed", "in_progress", "pending"], true);
  queue("tests that only wait for a machine: kept", ["completed", "in_progress", "queued"], false);
  const T = Date.parse("2027-01-02T10:30:00Z"), lostJob = { id: 7, status: "queued", runner_name: null, labels: ["ubuntu-24.04"], started_at: "2027-01-02T03:46:18Z" };
  const waits = (what, j, mins, want) => { const seen = {}; let got; for (const m of mins) got = noMachine([{ ...lostJob, ...j }], seen, T + m * 60000); console.log(`${got === want ? "✓" : "✗"} ${what}`); if (got !== want) fails++; };
  waits("no machine an hour after it was first seen waiting for one: its run starts again", {}, [0, 30, 61], true);
  waits("just out of the shared queue after hours in it: kept", {}, [0], false);
  waits("no machine for half an hour: kept", {}, [0, 30], false);
  waits("still in the shared queue: kept", { status: "pending" }, [0, 61], false);
  waits("on a machine: kept", { status: "in_progress", runner_name: "GitHub Actions 1" }, [0, 61], false);
  waits("waiting for a Mac: not this rule", { labels: ["macos-15"] }, [0, 61], false);
  ok("native.js waits for the app checks that run on it", [pr(1, { files: ["native.js"], runs: [run("Phone test", "success"), run("Low power 3D")] })], 1, "wait");
  const app = ["ios-app/App.swift"];
  ok("apps wait for Low power 3D and Signal test", [pr(1, { files: app })], 1, "wait");
  ok("apps wait for their build", [pr(1, { files: app, runs: [run("Phone test", "success"), run("Low power 3D", "success"), run("Signal test", "success"), run("iPhone app")] })], 1, "wait");
  ok("apps with all green", [pr(1, { files: app, runs: [run("Phone test", "success"), run("Low power 3D", "success"), run("Signal test", "success"), run("iPhone app", "success")] })], 1, "merge");
  console.log(fails ? `${fails} check(s) failed` : "all good");
  process.exit(fails ? 1 : 0);
}

// ---------- the workflow's run ----------
async function main(dry) {
  const repo = process.env.GITHUB_REPOSITORY || "allduf/trail-finder";
  const api = (path, method = "GET", body) => {
    const args = ["api", "-X", method, `repos/${repo}${path}`];
    if (body) args.push("--input", "-");
    const out = execFileSync("gh", args, { encoding: "utf8", input: body ? JSON.stringify(body) : "", maxBuffer: 1 << 26, stdio: ["pipe", "pipe", "pipe"] });
    return out.trim() ? JSON.parse(out) : null;
  };
  const why = (e) => String(e.stderr || e.message).trim().split("\n")[0].slice(0, 200);
  const all = (path) => {
    const out = [];
    for (let page = 1; ; page++) { const l = api(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`); out.push(...l); if (l.length < 100) return out; }
  };
  const sleep = (s) => new Promise((done) => setTimeout(done, s * 1000));
  const runsOf = (sha) => {
    const newest = new Map();
    for (const r of api(`/actions/runs?head_sha=${sha}&event=pull_request&per_page=100`).workflow_runs)
      if (r.name !== "Merge line" && (!newest.has(r.name) || newest.get(r.name).created_at < r.created_at)) newest.set(r.name, r);   // its own runs are no check
    return [...newest.values()].map((r) => { const app = wantsMac(r.name), none = app && ["failure", "cancelled"].includes(r.conclusion) && noMac(r.id);
      return { id: r.id, name: r.name, status: r.status, conclusion: none ? "failure" : r.conclusion, attempt: r.run_attempt,
      doneMin: minutes({ created_at: r.updated_at }),
      // Also once it was stopped: a stopped run with a part that ran and failed stays failed, and is not asked for again.
      lost: r.name === "Phone test" && (r.status !== "completed" || r.conclusion === "cancelled") && lost(jobsOf(r.id)),
      noMachine: r.name === "Phone test" && r.status !== "completed" && noMachine(jobsOf(r.id), waiting),
      neverRan: r.name === "Phone test" && r.conclusion === "cancelled" && jobsOf(r.id).some((j) => j.conclusion === "cancelled" && !j.runner_name), ...(app && {
        noMac: none,
        noMacYet: r.status !== "completed" && r.run_attempt > 1 && jobsOf(r.id).some((j) => j.status === "queued" && !j.runner_name && j.labels.some((l) => /^(macos|xcode)/.test(l))) }) }; });
  };
  // Jobs seen waiting for a machine, and when first (noMachine above): kept on the machine between the looks of one watch
  // (up to six hours, one watch at a time: merge-line.yml). A new watch starts the hour again.
  const waitFile = join(process.env.RUNNER_TEMP || tmpdir(), "merge-line-no-machine.json");
  let waiting = {};
  try { waiting = JSON.parse(readFileSync(waitFile, "utf8")); } catch {}
  Object.defineProperty(waiting, "live", { value: new Set(), enumerable: false });
  const seenJobs = new Map();   // one read per run and look
  const jobsOf = (id) => seenJobs.get(id) || seenJobs.set(id, api(`/actions/runs/${id}/jobs?per_page=100`).jobs).get(id);
  const noMac = (id) => onlyNoMac(jobsOf(id), (j) => api(`/check-runs/${j.id}/annotations`));

  // Main taken in by a workflow (this line, "Fix PR conflicts"), so nobody wrote code in it. A merge made by anyone else,
  // on GitHub's page too, may hold a conflict solved by hand: that one gets a look.
  const takenIn = (c) => c.parents.length === 2 && c.author?.login === "github-actions[bot]" && api(`/compare/main...${c.parents[1].sha}`).ahead_by === 0;

  const lineStatus = (sha) => all(`/commits/${sha}/statuses`).find((s) => s.context === CONTEXT);   // newest first
  const head = api("/branches/main"), rules = all("/rules/branches/main");
  const required = [...(head.protection?.required_status_checks?.contexts || []),
    ...rules.flatMap((r) => (r.parameters?.required_status_checks || []).map((c) => c.context))];
  const on = required.includes(CONTEXT);
  if (!on && !dry) {
    console.log(`"${CONTEXT}" is not a required check on main: the line is off, this only prints.`);
    // GitHub's settings only offer a check that has shown up before, so it shows on main's own commit (never on a pull request).
    if (!lineStatus(head.commit.sha)) api(`/statuses/${head.commit.sha}`, "POST", { state: "success", context: CONTEXT, description: "The merge line is off" });
  }
  const act = on && !dry;

  const minutes = (s) => (s ? (Date.now() - Date.parse(s.created_at)) / 60000 : 0);
  const prs = [], left = [];
  for (const l of all("/pulls?state=open&base=main")) {
    if (l.head.repo?.full_name !== repo) continue;
    if (!l.auto_merge || l.draft) { left.push(l); continue; }
    let p = api(`/pulls/${l.number}`);
    for (let i = 0; i < 5 && p.mergeable === null; i++) { await sleep(3); p = api(`/pulls/${l.number}`); }   // GitHub is still working it out
    if (p.state !== "open") continue;
    if (!p.auto_merge || p.draft) { left.push(p); continue; }
    const sha = p.head.sha, status = lineStatus(sha);
    const since = all(`/issues/${p.number}/events`).filter((e) => /^auto_(merge|squash|rebase)_enabled$/.test(e.event)).at(-1)?.created_at || p.created_at;
    const text = status?.description || "", turn = text.startsWith(TURN);
    const commits = all(`/pulls/${p.number}/commits`);
    // what the merge commit will say: auto-merge's own text when it was given one, else every commit's
    const message = [p.auto_merge.commit_title || p.title, p.auto_merge.commit_message ?? commits.map((c) => c.commit.message).join("\n")].join("\n");
    prs.push({ number: p.number, title: p.title, message, screens: required.includes("screens"), sha, since, status, labels: p.labels.map((x) => x.name), body: p.body,
      files: all(`/pulls/${p.number}/files`).map((f) => f.filename), behind: api(`/compare/main...${sha}`).behind_by,
      conflict: p.mergeable === false, runs: runsOf(sha), turn, turnMin: turn ? minutes(status) : 0, greenMin: status?.state === "success" ? minutes(status) : 0, stuckMin: minutes(status),
      commits: commits.map((c) => ({ sha: c.sha, auto: takenIn(c) })), stuck: text.startsWith("By hand:") ? text : null });
  }

  const setStatus = (p, state, text, again) => {
    const description = text.slice(0, 140);
    if (!again && p.status?.state === state && p.status?.description === description) return;
    api(`/statuses/${p.sha}`, "POST", { state, description, context: CONTEXT });
  };
  // One comment per reason, only for what the pull request's thread can't see elsewhere.
  // sha: once per commit. #1574 merged main in, was refused again two hours later, and its thread was not told (2026-12-31).
  const say = (p, text, sha = "") => {
    const mark = `<!-- merge-line:${text}${sha && ` ${sha}`} -->`;
    if (all(`/issues/${p.number}/comments`).some((c) => (c.body || "").includes(mark))) return;
    api(`/issues/${p.number}/comments`, "POST", { body: `${mark}\n**Not in the merge line yet.** ${text}.\n\nHow the line works: \`scripts/ci/merge-line.mjs\`.` });
  };
  const start = (runs, state) => {
    for (const r of runs.filter((x) => x.conclusion === state)) {
      try { api(`/actions/runs/${r.id}/rerun`, "POST"); console.log(`  started "${r.name}" (run ${r.id})`); }
      catch (e) { console.log(`::warning::could not start "${r.name}" (run ${r.id}): ${why(e)}`); }
    }
  };

  const d = decide(prs);
  for (const p of prs) { const s = d.states.get(p.number); console.log(`#${p.number} ${s.state === "success" ? "GO" : "--"} ${s.text} | ${p.title}`); }
  for (const r of d.asks) console.log(`Due to ask for a Mac again: "${r.name}" (run ${r.id}, try ${r.attempt + 1} of ${MAC_TRIES})`);
  console.log(d.leader ? `Next step: ${d.act} #${d.leader.number}` : "Nobody can go now.");
  if (!act) return;
  // Somebody's turn is on, or a Mac is waited for: scripts/ci/merge-line-watch.mjs looks again.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `again=${d.again}\nleader=${d.leader?.number || 0}\n`);

  // Out of the line (auto-merge off, a draft) with a green left over: taken back, or it could merge later out of turn.
  for (const l of left) if (lineStatus(l.head.sha)?.state === "success") setStatus({ sha: l.head.sha }, "pending", "Not in line: auto-merge is off");
  // Everyone else first, so two are never green at once.
  for (const p of prs) if (p.number !== d.leader?.number) { const s = d.states.get(p.number); setStatus(p, s.state, s.text); if (s.say) say(p, s.text); }
  // One ask at a time, and only while fewer than 3 heavy runs go on (scripts/ci/heavy-slot.sh): only the jobs that got no
  // machine start again, so their "slot" job does not wait for that itself.
  const HEAVY = JSON.parse(readFileSync(new URL("./heavy-slot.sh", import.meta.url), "utf8").match(/^HEAVY='(.*)'$/m)[1]);
  // Queued ones count too: a run asked again sits in the queue until a Mac is free. (Not the ones GitHub left there for days.)
  const going = (state) => api(`/actions/runs?status=${state}&per_page=100`).workflow_runs.filter((r) => HEAVY.includes(r.name) && Date.now() - new Date(r.run_started_at) < 864e5).length;
  const heavy = d.asks.length ? going("in_progress") + going("queued") : 0;
  for (const r of heavy < 3 ? d.asks.sort((a, b) => b.doneMin - a.doneMin) : []) {
    // A run GitHub refuses to start again must not hold up the others: on to the next one.
    try { api(`/actions/runs/${r.id}/rerun-failed-jobs`, "POST"); break; }
    catch (e) { console.log(`::warning::could not ask again for "${r.name}" (run ${r.id}): ${why(e)}`); }
  }
  // "force": a plain cancel still waits for a machine for the jobs that run whatever happens ("phone", "computer"), and
  // the next run waits for that (over 15 min on 2026-12-31, with all 20 machines busy).
  const stop = (r) => api(`/actions/runs/${r.id}/force-cancel`, "POST");
  const ended = async (r) => { for (let i = 0; i < 24 && r.status !== "completed"; i++) { await sleep(5); r.status = api(`/actions/runs/${r.id}`).status; } };
  // A test job GitHub never gave a machine (noMachine above), on any change in line: its run stops, and the parts that
  // did not pass start again. One at a look.
  for (const id of Object.keys(waiting)) if (!waiting.live.has(id)) delete waiting[id];   // got a machine, or its run ended
  try { writeFileSync(waitFile, JSON.stringify(waiting)); } catch {}
  const gone = prs.flatMap((x) => x.runs).find((r) => r.noMachine);
  if (gone) try {
    stop(gone);
    await ended(gone);
    // One with a part that ran and failed is only stopped, which frees the queue: the line never runs a failed test again.
    if (!gone.lost) api(`/actions/runs/${gone.id}/rerun-failed-jobs`, "POST");
    console.log(`  "Phone test" (run ${gone.id}) had a job with no machine for over ${NO_MACHINE_MIN} min: ${gone.lost ? "stopped (a part had failed)" : "started again"}`);
  } catch (e) { console.log(`::warning::could not start "Phone test" (run ${gone.id}) again: ${why(e)}`); }
  const p = d.leader;
  if (!p) return;
  if (d.act !== "update") setStatus(p, d.states.get(p.number).state, d.states.get(p.number).text);
  if (d.act === "unhold") start(p.runs, "action_required");
  if (d.act === "rerun") start(p.runs, "cancelled");
  // Its turn came and it already has the newest main, so no new run starts: if its phone test waits in the queue
  // of the changes that don't have their turn (job "room" in phone-test.yml), it starts again with every machine it needs.
  // Runs started on its turn never wait there. Not started again in time: the next look does it ("cancelled").
  const slow = d.act === "wait" && p.runs.find((r) => r.name === "Phone test" && r.status !== "completed" && r.id !== gone?.id);
  if (slow) try {
    if (!inQueue(jobsOf(slow.id))) return;
    stop(slow);
    await ended(slow);
    api(`/actions/runs/${slow.id}/rerun`, "POST");
    console.log(`  "Phone test" (run ${slow.id}) leaves the queue and starts again`);
  } catch (e) { console.log(`::warning::could not take "Phone test" (run ${slow.id}) out of the queue: ${why(e)}`); }
  if (d.act !== "update") return;

  if (p.status?.state === "success") setStatus(p, "pending", d.states.get(p.number).text);   // green, but not on the newest main
  try { api(`/pulls/${p.number}/update-branch`, "PUT", { expected_head_sha: p.sha }); }
  catch (e) {
    console.log(`::warning::#${p.number}: main not taken in: ${why(e)}`);
    // Refused for good when the pull request changes a file of .github/workflows: a workflow's own token may not (#1574, #1575).
    // a new push, a rate limit or a GitHub hiccup: the next run tries again
    if (/expected.head.sha|rate limit/i.test(why(e)) || !/HTTP 4(03|22)/.test(why(e))) return;
    const text = "By hand: merge main into this branch and push, GitHub refused the automatic update";
    setStatus(p, "pending", text, true); say(p, text, p.sha);
    return;
  }
  // GitHub holds the checks of a commit made by a workflow until someone starts them (seen on #710, 2026-11-10).
  let sha = p.sha;
  for (let i = 0; i < 24 && sha === p.sha; i++) { await sleep(5); sha = api(`/pulls/${p.number}`).head.sha; }
  if (sha === p.sha) { console.log("::warning::the new commit has not shown yet: the next run goes on"); return; }
  setStatus({ sha }, "pending", `${TURN}: waiting for its checks`);
  // The test of the commit before is of no use now, and the new one waits until it has ended.
  for (const r of p.runs) if (r.name === "Phone test" && r.status !== "completed")
    try { stop(r); } catch (e) { console.log(`::warning::could not stop the old "Phone test" (run ${r.id}): ${why(e)}`); }
  await sleep(30);
  start(runsOf(sha), "action_required");
}

if (process.argv.includes("--test")) selfTest();
else if (process.argv.includes("--run") || process.argv.includes("--dry")) await main(process.argv.includes("--dry"));
