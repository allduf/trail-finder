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

const { GITHUB_TOKEN: TOKEN, GITHUB_REPOSITORY: REPO, PR, SHA = "", OUT = "visual-shots", RUN_URL = "" } = process.env;
const STRICT = process.env.STRICT === "true";
const OK_LABEL = "screens-ok";
const labels = (process.env.LABELS || "").split(",").map((s) => s.trim());
const approved = labels.includes(OK_LABEL);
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
const sha7 = SHA.slice(0, 7);

// ---------- the pictures, on the visual-diffs branch ----------
const git = (...a) => execFileSync("git", a, { cwd: "vd", stdio: ["ignore", "pipe", "inherit"] }).toString().trim();
async function publish() {
  const auth = `https://x-access-token:${TOKEN}@github.com/${REPO}.git`;
  for (let attempt = 0; attempt < 4; attempt++) {
    await rm("vd", { recursive: true, force: true });
    await mkdir("vd");
    git("init", "-q"); git("config", "user.name", "github-actions[bot]"); git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com");
    let lease = "";
    try { git("fetch", "-q", "--depth", "1", auth, `+refs/heads/${BRANCH}:refs/remotes/o/${BRANCH}`); lease = git("rev-parse", `refs/remotes/o/${BRANCH}`); git("checkout", "-q", lease, "--", "."); } catch { /* no branch yet */ }
    // Only open pull requests' folders stay; this one's is replaced.
    const dirs = existsSync("vd") ? (await readdir("vd")).filter((d) => /^pr-\d+$/.test(d)) : [];
    for (const d of dirs) {
      const n = d.slice(3);
      const open = n === String(PR) ? false : await api(`repos/${REPO}/pulls/${n}`).then((p) => p.state === "open", () => true);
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
      git("push", "-q", lease ? `--force-with-lease=refs/heads/${BRANCH}:${lease}` : "--force", auth, `${commit}:refs/heads/${BRANCH}`);
      return;
    } catch (e) { console.log(`push raced (${attempt + 1}), trying again`); await new Promise((ok) => setTimeout(ok, 3000 + Math.random() * 4000)); }
  }
  throw new Error("couldn't save the pictures to the visual-diffs branch");
}

// ---------- the comment ----------
const url = (f) => `https://raw.githubusercontent.com/${REPO}/${BRANCH}/pr-${PR}/${sha7}/${encodeURIComponent(f)}`;
function body() {
  const where = `${report.sports.length === 6 ? "every sport" : report.sports.map((s) => ({ mtb: "Mountain biking", ski: "Skiing", hike: "Hiking", fish: "Fishing", hunt: "Hunting", moto: "Adventure moto" })[s]).join(", ")}, ` +
    `${report.devices.map((d) => (d === "phone" ? "iPhone 430 x 932" : "computer 1440 x 900")).join(" and ")}`;
  const L = [MARK, "### Screens compared with main", ""];
  if (!changed.length) {
    L.push(`No screen changed (${report.screens.length} screens: ${where}; commit ${sha7}).`);
    return L.join("\n");
  }
  L.push(`**${changed.length} of ${report.screens.length} screens look different from main** (${where}; commit ${sha7}).`, "");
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
  if (RUN_URL) L.push(`<sub>Made by the Screens check (scripts/visual-check.mjs): fixed data, clock and no map pictures, so only the app's own drawing is compared. [Run](${RUN_URL})</sub>`);
  return L.join("\n");
}

async function comment() {
  let old = null;
  for (let page = 1; page <= 10 && !old; page++) {
    const list = await api(`repos/${REPO}/issues/${PR}/comments?per_page=100&page=${page}`);
    old = list.find((c) => c.user && c.user.type === "Bot" && (c.body || "").startsWith(MARK)) || null;
    if (list.length < 100) break;
  }
  if (!old && !changed.length) return;   // nothing to say
  if (old) await api(`repos/${REPO}/issues/comments/${old.id}`, { method: "PATCH", body: JSON.stringify({ body: body() }) });
  else await api(`repos/${REPO}/issues/${PR}/comments`, { method: "POST", body: JSON.stringify({ body: body() }) });
}

if (PR && TOKEN) {
  await publish();
  await comment();
}
const lines = [`${changed.length} of ${report.screens.length} screens changed`, ...changed.map((s) => `- ${s.sport}, ${s.device}: ${s.screen} (${s.note || s.pixels + " px"})`)];
console.log(lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) await import("node:fs").then((fs) => fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "### Screens compared with main\n\n" + lines.join("\n") + "\n"));
if (changed.length && !approved) {
  console.log(`::warning::${changed.length} screens look different from main: see the pull request comment. Add the label ${OK_LABEL} if they are meant to.`);
  if (STRICT) process.exit(1);
}
