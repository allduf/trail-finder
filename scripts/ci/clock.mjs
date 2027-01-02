// Starts the conditions jobs on time, and warns alex's phone when a conditions file on the website gets too old.
//
// GitHub runs this repository's schedules hours late or not at all: from 26 Dec 2026 to 1 Jan 2027 the 3-hourly wildfires
// ran every 7 hours (10.7 at worst), the 6-hourly closures and loam every 11 (15.9 at worst), the Rogers Pass status every
// 5.6 instead of every 15 minutes in the morning. A run started by another run does start at once, so the crash and error
// alert (.github/workflows/app-alert.yml), which already watches day and night, runs this every 5 minutes too: no extra
// machine, account or secret. Avalanche and snow data has its own such loop (avalanche-data.yml).
//
// The times stay in one place, each workflow's own "cron:" lines (UTC). A job is started when one of its times has passed
// and no run of it began since, so GitHub's own late run counts when it does come, and a job is never started twice for
// one time. A job listed here must work the same from "workflow_dispatch" and start "Publish website" itself.
// What was done is kept in a file while the watcher lives; the next watcher (about every 6 hours) asks GitHub again.
//
//   node scripts/ci/clock.mjs          needs GH_TOKEN (actions: write); the secrets in scripts/admin-push.mjs to warn
//   DRY=1 node scripts/ci/clock.mjs    prints what is due and every file's age, starts and sends nothing
//   node scripts/ci/clock.mjs --test   its own checks, no network
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const JOBS = ["rogers-pass.yml", "wildfires.yml", "closures-data.yml", "road-notes.yml", "loam-now.yml", "all-trails.yml"];
// Nightly tests started on time the same way (alex 2027-01-02). They publish nothing, so they need no "Publish website".
const CHECKS = ["real-questions.yml"];

// hours: a bit over two turns of its job, so one failed read doesn't warn. times: when what people see was read.
const SITE = "https://trailfinderapp.ca/data/";
const DATA = [
  { name: "Avalanche forecasts", url: SITE + "avalanche.json", hours: 5 },
  { name: "Snow stations", url: SITE + "snow-stations.json", hours: 8 },
  { name: "Measured snow", url: SITE + "snow-measured.json", hours: 8, times: (j) => [j.at] },
  { name: "Rogers Pass status", url: SITE + "rogers-status.json", hours: 5, times: (j) => [j.checkedAt] },
  { name: "Wildfires in BC", url: SITE + "fires.json", hours: 8 },
  { name: "Wildfires outside BC", url: SITE + "fires-ca.json", hours: 8 },
  { name: "BC fire closures and evacuations", url: SITE + "fires.json", hours: 26, source: true, times: (j) => Object.values(j.readAt || {}) },
  { name: "A wildfire source outside BC", url: SITE + "fires-ca.json", hours: 26, source: true, times: (j) => Object.values(j.readAt || {}) },
  { name: "Closures", url: SITE + "closures.json", hours: 14 },
  // source: one outside site that stops answering keeps its last list and its own time. A day, since it can be down for a
  // night, and told once a morning, since it can take its owner days.
  { name: "Alberta Parks closures", url: SITE + "closures.json", hours: 26, source: true, times: (j) => [j.abAt] },
  { name: "BC Parks closures", url: SITE + "closures.json", hours: 26, source: true, times: (j) => [j.bcAt] },
  { name: "Parks Canada closures", url: SITE + "closures.json", hours: 26, source: true, times: (j) => [j.pcAt] },
  { name: "Ontario Parks closures", url: SITE + "closures.json", hours: 26, source: true, times: (j) => [j.onAt] },
  { name: "Snowmobile closures", url: SITE + "sled-zones.json", hours: 26, source: true, times: (j) => [j.closedAt, j.mvAt] },
  { name: "Loam readings", url: SITE + "loam-now.json", hours: 14, times: (j) => [j.at] },
  { name: "Road notes", url: "https://fohdmserpbkurcvcrbbb.supabase.co/storage/v1/object/public/live/road-notes.json", hours: 8, times: (j) => [j.built] },
  { name: "Highway closures (511)", url: "https://photos.trailfinderapp.ca/live/road-events.json", hours: 2, times: (j) => [j.built] },
  // "built" moves on even when a province isn't read (its events are then dropped after an hour): each one's own time.
  { name: "Highway closures of a province (511)", url: "https://photos.trailfinderapp.ca/live/road-events.json", hours: 26, source: true, times: (j) => Object.values(j.read) },
];
const AGE_MIN = 30;       // ages are looked at this often, and first this long after a watcher starts (late jobs catch up first)
// 9 to 11 AM in Vancouver: wide enough for a look and another try. When two watchers take turns in it, both may tell.
const morning = (now) => [16, 17].includes(new Date(now).getUTCHours());
const UNREADABLE = 3;     // looks in a row a file can't be read before that counts as a problem

// ---------- cron lines ----------
// Minute and hour: *, a, a-b, a/n, lists. The other three must be * (every day).
function field(s, max) {
  const out = new Set();
  for (const part of s.split(",")) {
    const m = /^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part);
    const from = m && m[1] ? +m[1] : 0, to = m && m[1] ? (m[2] ? +m[2] : m[3] ? max : from) : max, step = m && m[3] ? +m[3] : 1;
    if (!m || to > max || from > to || !step) throw new Error(`can't read "${s}" in a cron line`);
    for (let i = from; i <= to; i += step) out.add(i);
  }
  return out;
}
export function parse(cron) {
  const f = cron.trim().split(/\s+/);
  if (f.length !== 5 || f.slice(2).some((x) => x !== "*")) throw new Error(`only every-day cron lines are read here, not "${cron}"`);
  return { min: field(f[0], 59), hour: field(f[1], 23) };
}
export const cronsOf = (yml) => [...yml.matchAll(/^\s*- cron:\s*"([^"]+)"/gm)].map((m) => m[1]);
// The newest of these times that has come by now (ms), within the last day.
export function lastDue(crons, now) {
  const all = crons.map(parse);
  for (let t = Math.floor(now / 6e4) * 6e4, i = 0; i <= 1440; i++, t -= 6e4) {
    const d = new Date(t);
    if (all.some((c) => c.min.has(d.getUTCMinutes()) && c.hour.has(d.getUTCHours()))) return t;
  }
  return null;
}

// ---------- ages ----------
// Hours since the oldest of the times; Infinity when one is missing or can't be read.
export const ageOf = (d, j, now) => Math.max(0, ...(d.times ? d.times(j) : [j.builtAt]).map((t) => (isNaN(Date.parse(t)) ? Infinity : (now - Date.parse(t)) / 36e5)));
export const toTell = (bad, told, now) => bad.filter((b) => !told.includes(b.name) && (!b.source || morning(now)));
export function message(bad) {
  const say = (b) => (b.age === Infinity ? `${b.name}: can't be read` : `${b.name}: ${Math.round(b.age)} hours old`);
  return { title: "Trail Finder: data not updating", body: bad.map(say).join(". ") + ". Ask Claude to look at the data jobs." };
}

function selfTest() {
  let fails = 0;
  const is = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); console.log(`${ok ? "✓" : "✗"} ${what}${ok ? "" : `: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`}`); if (!ok) fails++; };
  const at = (s) => Date.parse(`2027-01-02T${s}:00Z`), due = (crons, s) => { const t = lastDue(crons, at(s)); return t && new Date(t).toISOString().slice(8, 16); };
  is("every 3 hours", due(["37 */3 * * *"], "05:50"), "02T03:37");
  is("on the minute itself", due(["37 */3 * * *"], "06:37"), "02T06:37");
  is("yesterday's last time", due(["17 1,7,13,19 * * *"], "00:30"), "01T19:17");
  const rogers = ["*/15 13-17 * * *", "9 0-12/2,18-23/2 * * *"];
  is("Rogers Pass in the morning", due(rogers, "15:44"), "02T15:30");
  is("Rogers Pass after the morning", due(rogers, "18:08"), "02T17:45");
  is("Rogers Pass in the evening", due(rogers, "21:00"), "02T20:09");
  let threw = false; try { parse("17 9 * * 1,4"); } catch { threw = true; }
  is("a weekly line is refused, not read wrong", threw, true);
  for (const wf of JOBS) {
    const yml = readFileSync(new URL(`../../.github/workflows/${wf}`, import.meta.url), "utf8");
    is(`${wf}: has times, can be started, publishes by itself`, [lastDue(cronsOf(yml), Date.now()) != null, /^ {2}workflow_dispatch:/m.test(yml), wf === "road-notes.yml" || /gh workflow run pages\.yml/.test(yml) && /^ {2}actions: write/m.test(yml)], [true, true, true]);
  }
  for (const wf of CHECKS) {
    const yml = readFileSync(new URL(`../../.github/workflows/${wf}`, import.meta.url), "utf8");
    is(`${wf}: has times and can be started`, [lastDue(cronsOf(yml), Date.now()) != null, /^ {2}workflow_dispatch:/m.test(yml)], [true, true]);
  }
  const d = { times: (j) => [j.a, j.b] };
  is("the oldest time counts", ageOf(d, { a: "2027-01-02T04:00:00Z", b: "2027-01-02T01:00:00Z" }, at("05:00")), 4);
  is("a missing time is a problem", ageOf(d, { a: "2027-01-02T04:00:00Z" }, at("05:00")) === Infinity, true);
  const down = [{ name: "A" }, { name: "B", source: true }], tell = (told, s) => toTell(down, told, at(s)).map((b) => b.name).join();
  is("a job's file is told at any hour, an outside source in the morning, each once", [tell([], "03:00"), tell(["A"], "16:30"), tell(["A", "B"], "16:40"), tell(["A"], "18:00")], ["A", "B", "", ""]);
  is("what the phone says", message([{ name: "Closures", age: 15.2 }, { name: "Road notes", age: Infinity }]).body, "Closures: 15 hours old. Road notes: can't be read. Ask Claude to look at the data jobs.");
  console.log(fails ? `${fails} check(s) failed` : "all good");
  process.exit(fails ? 1 : 0);
}

// ---------- one look ----------
const DRY = !!process.env.DRY, warn = (m) => console.log(`::warning::${m}`);
const REPO = process.env.GITHUB_REPOSITORY || "allduf/trail-finder";
async function api(path, body) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${path}`, {
    method: body ? "POST" : "GET", body: body && JSON.stringify(body), signal: AbortSignal.timeout(20000),
    headers: { Accept: "application/vnd.github+json", ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) } });
  if (!r.ok) throw new Error(`GitHub answered ${r.status} for ${path.split("?")[0]}`);
  return body ? null : r.json();
}

async function startDue(state, now) {
  for (const wf of [...JOBS, ...CHECKS]) {
    try {
      const due = lastDue(cronsOf(readFileSync(new URL(`../../.github/workflows/${wf}`, import.meta.url), "utf8")), now);
      if (!due || state.done[wf] >= due) continue;
      const since = new Date(due).toISOString().slice(0, 19) + "Z";
      const { workflow_runs: runs } = await api(`${wf}/runs?branch=main&per_page=20&created=${encodeURIComponent(">=" + since)}`);
      if (runs.some((r) => r.event !== "pull_request")) console.log(`${wf}: a run began since ${since}`);
      else if (DRY) console.log(`${wf}: due since ${since}, would start`);
      else { await api(`${wf}/dispatches`, { ref: "main" }); console.log(`${wf}: due since ${since}, started`); }
      state.done[wf] = due;
    } catch (e) { warn(`${wf} not started (${e.message}); the next look tries again.`); }
  }
}

async function checkAges(state, now) {
  const got = new Map(), bad = [];
  const read = (url) => got.get(url) || got.set(url, fetch(url, { cache: "no-store", signal: AbortSignal.timeout(20000) })
    .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })).get(url);
  await Promise.allSettled(DATA.map((d) => read(d.url)));   // side by side: a dead network may not use up this look's time
  for (const d of DATA) {
    let age;
    try { age = ageOf(d, await read(d.url), now); state.unread[d.name] = 0; }
    catch (e) {
      const n = state.unread[d.name] = (state.unread[d.name] || 0) + 1;
      warn(`${d.name}: not read (${e.message})`);
      if (n < UNREADABLE) continue;
      age = Infinity;
    }
    if (DRY) console.log(`${d.name}: ${age.toFixed(1)} h old, warns over ${d.hours} h`);
    if (age > d.hours) bad.push({ name: d.name, age, source: d.source });
  }
  // Told once per watcher (so again about every 6 hours while it lasts), and at once when another one joins.
  const fresh = toTell(bad, state.told, now), told = bad.filter((b) => fresh.includes(b) || state.told.includes(b.name));
  if (fresh.length) {
    const m = message(told);   // the older ones too: a new notification replaces the last one on the phone
    warn(m.body);
    if (!DRY) {
      const { adminPush } = await import("../admin-push.mjs");
      const r = await adminPush({ ...m, tag: "tf-data-age" });
      if (!r.sent && r.retry) return;   // no phone reached, a passing problem: the next look tells it
    }
  }
  state.told = told.map((b) => b.name);
}

if (process.argv.includes("--test")) selfTest();
else {
  const FILE = join(process.env.RUNNER_TEMP || tmpdir(), "clock.json"), now = Date.now();
  let state = null;
  if (!DRY) try { state = JSON.parse(readFileSync(FILE, "utf8")); } catch { /* a new watcher */ }
  state = state || { done: {}, unread: {}, told: [], nextAge: DRY ? 0 : now + AGE_MIN * 6e4 };
  const save = () => { if (!DRY) writeFileSync(FILE, JSON.stringify(state)); };
  await startDue(state, now);
  save();
  if (now >= state.nextAge) {
    state.nextAge = now + AGE_MIN * 6e4;
    save();   // before the send: a look stopped halfway doesn't send again 5 minutes later
    try { await checkAges(state, now); } catch (e) { warn(`The data ages weren't checked (${e.message}).`); }
  }
  save();
}
