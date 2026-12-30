// Screens check, after scripts/visual-check.mjs (see .github/workflows/visual-check.yml): puts the before | after |
// difference pictures of the screens that changed on the "visual-diffs" branch (one commit with no history, only open
// pull requests' folders, so the repository doesn't grow), and writes one comment on the pull request with them, kept
// up to date on each push. No comment when nothing changed and none was written before.
// Exit code: 1 when a screen changed, STRICT is "true" and the pull request has no "screens-ok" label; else 0.
// Env: GITHUB_TOKEN, GITHUB_REPOSITORY, PR (number), SHA, OUT (visual-shots), STRICT, LABELS (comma list), RUN_URL.

import { readFile, readdir, mkdir, copyFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

// --test: saves pictures to a local stand-in for the branch, which starts with an empty tree (what the branch holds once
// no open pull request has pictures). 2026-12-10, PR #1237: `git checkout <tip> -- .` failed there with "pathspec '.'
// did not match any file(s)" and the Screens step went red. Run by visual-check.yml before the real step.
const TEST = process.argv.includes("--test");
if (TEST) {
  const { mkdtempSync, writeFileSync, mkdirSync } = await import("node:fs"), { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "vc-test-")), bare = join(dir, "remote.git"), out = join(dir, "out");
  const run = (cwd, a, input) => execFileSync("git", a, { cwd, input, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "inherit"] }).toString().trim();
  run(dir, ["init", "-q", "--bare", bare]);
  // The branch as it is once every pull request's pictures are gone: one commit with an empty tree.
  const empty = run(bare, ["hash-object", "-t", "tree", "-w", "--stdin"], "");
  run(bare, ["update-ref", "refs/heads/visual-diffs", run(bare, ["-c", "user.name=t", "-c", "user.email=t@t", "commit-tree", empty, "-m", "empty"])]);
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "mtb-phone-map.jpg"), "x");
  writeFileSync(join(out, "report.json"), JSON.stringify({ sports: ["mtb"], devices: ["phone"], screens: [{ id: "mtb-phone-map", sport: "Mountain biking", device: "iPhone", screen: "Map", changed: true, pixels: 99, pair: "mtb-phone-map.jpg" }] }));
  Object.assign(process.env, { OUT: out, PR: "7", SHA: "abcdef1234", GITHUB_TOKEN: "", TEST_REMOTE: bare, GITHUB_STEP_SUMMARY: "" });
}
const { GITHUB_TOKEN: TOKEN, GITHUB_REPOSITORY: REPO, PR, SHA = "", OUT = "visual-shots", RUN_URL = "" } = process.env;
const STRICT = process.env.STRICT === "true";
const OK_LABEL = "screens-ok";
let labels = (process.env.LABELS || "").split(",").map((s) => s.trim());
let approved = labels.includes(OK_LABEL);
const BRANCH = "visual-diffs", MARK = "<!-- visual-check -->", SHOW = 12;   // pictures shown open; the rest folded

const api = async (path, opt = {}) => {
  for (let i = 0; ; i++) {
    const r = await fetch(`https://api.github.com/${path}`, { ...opt, headers: { authorization: `Bearer ${TOKEN}`, accept: "application/vnd.github+json", "content-type": "application/json", ...(opt.headers || {}) } });
    if (r.ok) return r.status === 204 ? null : r.json();
    if (i >= 3 || r.status < 500) throw new Error(`${opt.method || "GET"} ${path}: ${r.status} ${(await r.text()).slice(0, 200)}`);
    await new Promise((ok) => setTimeout(ok, 5000 * (i + 1)));
  }
};

const report = JSON.parse(await readFile(join(OUT, "report.json"), "utf8"));
const changed = report.screens.filter((s) => s.changed);
const missed = report.screens.filter((s) => s.missed);   // not taken on either side: nothing compared there
const taken = report.screens.length - missed.length;
const sha7 = SHA.slice(0, 7);

// ---------- the pictures, on the visual-diffs branch ----------
const git = (...a) => execFileSync("git", a, { cwd: "vd", stdio: ["ignore", "pipe", "inherit"] }).toString().trim();
async function publish(auth = `https://x-access-token:${TOKEN}@github.com/${REPO}.git`) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await rm("vd", { recursive: true, force: true });
    await mkdir("vd");
    git("init", "-q"); git("config", "user.name", "github-actions[bot]"); git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com");
    // The branch's tip, or "" only when the branch really isn't there yet (a failed fetch must never wipe other pull
    // requests' pictures: it throws and the step tries again).
    const tip = git("ls-remote", auth, `refs/heads/${BRANCH}`).split(/\s/)[0] || "";
    if (tip) { git("fetch", "-q", "--depth", "1", auth, `+refs/heads/${BRANCH}:refs/remotes/o/${BRANCH}`); git("read-tree", tip); git("checkout-index", "-a", "-f"); }   // an empty tree too
    const lease = tip;
    // Only open pull requests' folders stay; this one's is replaced.
    const dirs = existsSync("vd") ? (await readdir("vd")).filter((d) => /^pr-\d+$/.test(d)) : [];
    for (const d of dirs) {
      const n = d.slice(3);
      const open = n === String(PR) ? false : TEST ? true : await api(`repos/${REPO}/pulls/${n}`).then((p) => p.state === "open", () => true);
      if (!open) await rm(join("vd", d), { recursive: true, force: true });
    }
    if (changed.length) {
      await mkdir(join("vd", `pr-${PR}`, sha7), { recursive: true });
      for (const s of changed) if (s.pair) await copyFile(join(OUT, s.pair), join("vd", `pr-${PR}`, sha7, s.pair));
    }
    git("add", "-A");
    const tree = git("write-tree");
    const commit = execFileSync("git", ["commit-tree", tree, "-m", `Screens for open pull requests (last: #${PR} ${sha7})`], { cwd: "vd" }).toString().trim();
    try {
      git("push", "-q", `--force-with-lease=refs/heads/${BRANCH}:${lease}`, auth, `${commit}:refs/heads/${BRANCH}`);
      return;
    } catch (e) { console.log(`push failed or raced (${attempt + 1}), trying again`); await new Promise((ok) => setTimeout(ok, 3000 + Math.random() * 4000)); }
  }
  throw new Error("couldn't save the pictures to the visual-diffs branch");
}

// ---------- the comment ----------
const url = (f) => `https://raw.githubusercontent.com/${REPO}/${BRANCH}/pr-${PR}/${sha7}/${encodeURIComponent(f)}`;
function body() {
  const where = `${report.sports.length === 6 ? "every sport" : report.sports.map((s) => ({ mtb: "Mountain biking", ski: "Skiing", hike: "Hiking", fish: "Fishing", hunt: "Hunting", moto: "Adventure moto" })[s]).join(", ")}, ` +
    `${report.devices.map((d) => (d === "phone" ? "iPhone 430 x 932" : "computer 1440 x 900")).join(" and ")}`;
  const L = [MARK, "### Screens compared with main", ""];
  const miss = missed.length ? [``, `${missed.length} screens couldn't be taken on main or on this change, so they weren't compared: ${missed.map((s) => `${s.sport}, ${s.device}: ${s.screen}`).join("; ")}.`] : [];
  if (!report.sports.length) return [...L, `No screen can change with this commit's files (commit ${sha7}).`].join("\n");
  if (!changed.length) return [...L, `No screen changed (${taken} screens: ${where}; commit ${sha7}).`, ...miss].join("\n");
  L.push(`**${changed.length} of ${taken} screens look different from main** (${where}; commit ${sha7}).`, "");
  L.push(approved ? `Marked as meant to change (label \`${OK_LABEL}\`).`
    : `If every change below is meant to happen, add the label \`${OK_LABEL}\`. Once this merges, main is the new "before". If one isn't meant to happen, fix it and push.`);
  L.push("", "| Sport | Device | Screen | Pixels changed |", "|---|---|---|---|");
  for (const s of changed) L.push(`| ${s.sport} | ${s.device} | ${s.screen} | ${s.note ? s.note.replace(/\|/g, "/") : s.pixels.toLocaleString("en-CA")} |`);
  L.push("");
  changed.filter((s) => s.pair).forEach((s, i) => {
    const img = `<img src="${url(s.pair)}" alt="${s.sport}, ${s.device}: ${s.screen}" width="${s.device === "iPhone" ? 720 : 900}">`;
    if (i < SHOW) L.push(`**${s.sport}, ${s.device}: ${s.screen}**`, "", img, "");
    else L.push(`<details><summary>${s.sport}, ${s.device}: ${s.screen}</summary>`, "", img, "", "</details>", "");
  });
  L.push(...miss, "");
  if (RUN_URL) L.push(`<sub>Made by the Screens check (scripts/visual-check.mjs): fixed data, clock and no map pictures, so only the app's own drawing is compared. [Run](${RUN_URL})</sub>`);
  return L.join("\n");
}

async function comment(old) {
  if (old) await api(`repos/${REPO}/issues/comments/${old.id}`, { method: "PATCH", body: JSON.stringify({ body: body() }) });
  else await api(`repos/${REPO}/issues/${PR}/comments`, { method: "POST", body: JSON.stringify({ body: body() }) });
}

async function oldComment() {
  for (let page = 1; page <= 10; page++) {
    const list = await api(`repos/${REPO}/issues/${PR}/comments?per_page=100&page=${page}`);
    const c = list.find((c) => c.user && c.user.type === "Bot" && (c.body || "").startsWith(MARK));
    if (c) return c;
    if (list.length < 100) return null;
  }
  return null;
}
if (TEST) {
  const bare = process.env.TEST_REMOTE;
  await publish(bare);
  const files = execFileSync("git", ["ls-tree", "-r", "--name-only", BRANCH], { cwd: bare }).toString().trim();
  if (files !== "pr-7/abcdef1/mtb-phone-map.jpg") { console.error(`✗ pictures on an empty branch: got "${files}"`); process.exit(1); }
  console.log("✓ pictures saved on a branch with an empty tree");
  process.exit(0);
}
// The pull request's labels now, not the ones in this run's event: a re-run of an older run (auto re-run after a hiccup)
// must see a screens-ok added since (code review 2026-12-30).
if (PR && TOKEN && !TEST) {
  try { labels = (await api(`repos/${REPO}/issues/${PR}/labels?per_page=100`)).map((l) => l.name); approved = labels.includes(OK_LABEL); }
  catch (e) { console.log(`labels from the event (the API said: ${String(e.message).slice(0, 120)})`); }
}
if (PR && TOKEN) {
  const old = await oldComment();
  // Nothing changed and nothing said before: no push, no comment.
  if (changed.length || old) { await publish(); await comment(old); }
}
const lines = [`${changed.length} of ${taken} screens changed`, ...changed.map((s) => `- ${s.sport}, ${s.device}: ${s.screen} (${s.note || s.pixels + " px"})`),
  ...missed.map((s) => `- not taken on either side: ${s.sport}, ${s.device}: ${s.screen} (${s.note})`)];
if (missed.length) console.log(`::warning::${missed.length} screens couldn't be taken on either side (see the summary): the check's steps may need updating.`);
console.log(lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) await import("node:fs").then((fs) => fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "### Screens compared with main\n\n" + lines.join("\n") + "\n"));
if (changed.length && !approved) {
  console.log(`::warning::${changed.length} screens look different from main: see the pull request comment. Add the label ${OK_LABEL} if they are meant to.`);
  if (STRICT) process.exit(1);
}

