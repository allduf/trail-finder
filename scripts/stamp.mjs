// Gets the website ready to publish, so pull requests never edit shared numbers or shared lines (alex, 2026-11-19:
// "Most merge clashes today came from version numbers. A small script could set them at merge time").
// Run by pages.yml on the copy it publishes, and by phone-test.yml (--test) on the pull request. Never commit what it
// writes: it changes files in place.
//   1. Version: the site has one number, 10000 + the number of changes merged into main (git rev-list --count
//      --first-parent HEAD), so it goes up by one with every merge, stays the same when only the data jobs publish
//      again (their files aren't in main), and is above the old hand-set numbers (last one ?v=5460 / tf-5260). It
//      becomes sw.js's "tf-__V__" and index.html / ride.html's window.tfAppV ("__APP_V__"), which usage.js, notify.js
//      and feedback.js log. Each "file?v=__V__" of the site's own files gets that file's own tag instead: "h" + the start
//      of the sha256 of its contents (alex 2026-11-30: "only changed files"), so after a publish phones download only
//      the scripts that changed and keep the others (sw.js finds them in the last version's saved copy). A tag pointing
//      to a file that isn't in this copy (data files from the site-data branch) gets the site's number, as before.
//      window.tfVer (index.html, ride.html: "/*__VER_MAP__*/") lists every script's tag for the scripts loaded later
//      (winter.js's sport scripts, moto-roads.js).
//   2. What's new: each data/changelog.d/*.json ({ "date": "YYYY-MM-DD", "text": "..." }, or a list of them) is put
//      into data/changelog.json, newest date first; on the same date the most recently added file goes first.
//   3. French: i18n-fr.js is made from scripts/i18n/ (node scripts/i18n/build.mjs), before step 1. It is no longer kept in git.
// Before any of that it checks that nobody put a number back by hand (?v=5470 in index.html...): that fails.
// Usage: node scripts/stamp.mjs            publish (needs main's history: checkout with fetch-depth 0)
//        node scripts/stamp.mjs --test     pull request test: number 1
//        node scripts/stamp.mjs --check    the checks only, changes nothing
//        node scripts/stamp.mjs --version N
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

const root = new URL("../", import.meta.url).pathname;
const args = process.argv.slice(2);
const TOKEN = "__V__", BASE = 10000, LOG_DIR = "data/changelog.d";
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const read = (f) => readFileSync(join(root, f), "utf8");
const fail = (msg) => { console.error(`::error::${msg}`); process.exit(1); };

// The site's own pages and scripts (top level; vendor/ libraries have their own fixed versions).
const siteFiles = readdirSync(root).filter((f) => /\.(html|js)$/.test(f));

// ---- checks ----
const problems = [];
for (const f of siteFiles) {
  const s = read(f);
  for (const m of s.matchAll(/["'(]([\w./-]+\.(?:js|css|json))\?v=(\d+|h[0-9a-f]{9})\b/g)) {
    if (f === "map3d.js" && /^winter-hd\.js$/.test(m[1])) continue;   // the Winter photos' own tag, not the site's
    if (["index.html", "ride.html", "usage.html", "sw.js"].includes(f)) problems.push(`${f}: ${m[1]}?v=${m[2]} (write ?v=${TOKEN})`);
  }
}
if (!/const VERSION = "tf-__V__"/.test(read("sw.js"))) problems.push(`sw.js: VERSION must be "tf-${TOKEN}"`);
const logFiles = existsSync(join(root, LOG_DIR)) ? readdirSync(join(root, LOG_DIR)).filter((f) => f.endsWith(".json")).sort() : [];
const logItems = new Map();
for (const f of logFiles) {
  let j;
  try { j = JSON.parse(read(`${LOG_DIR}/${f}`)); } catch (e) { problems.push(`${LOG_DIR}/${f}: not valid JSON (${e.message})`); continue; }
  const list = Array.isArray(j) ? j : [j];
  for (const it of list) {
    if (!it || !/^\d{4}-\d{2}-\d{2}$/.test(it.date || "") || typeof it.text !== "string" || !it.text.trim())
      problems.push(`${LOG_DIR}/${f}: each line needs { "date": "YYYY-MM-DD", "text": "..." }`);
  }
  logItems.set(f, list.map((it) => ({ date: it.date, text: it.text })));
}
if (problems.length) fail(`Version numbers and What's new are set when the site is published (scripts/stamp.mjs):\n  ` +
  problems.slice(0, 12).join("\n  ") + (problems.length > 12 ? `\n  ... and ${problems.length - 12} more` : ""));
if (args.includes("--check")) { console.log(`stamp check ok (${logFiles.length} What's new file(s))`); process.exit(0); }

// ---- 1. version ----
let version;
const vi = args.indexOf("--version");
if (vi >= 0) version = parseInt(args[vi + 1], 10);
else if (args.includes("--test")) version = 1;
else {
  if (git("rev-parse", "--is-shallow-repository") === "true") fail("stamp.mjs needs main's history (actions/checkout with fetch-depth: 0).");
  version = BASE + parseInt(git("rev-list", "--count", "--first-parent", "HEAD"), 10);
}
if (!Number.isInteger(version) || version < 1) fail(`bad version: ${version}`);
// French first: i18n-fr.js is one of the site's files and gets its own tag from its contents.
execFileSync("node", ["scripts/i18n/build.mjs"], { cwd: root, stdio: "inherit" });
execFileSync("node", ["--check", "i18n-fr.js"], { cwd: root });
const REF = /([\w./-]+?)\?v=__V__/g;
const tagged = new Map();   // file -> its own tag
const has = (f) => existsSync(join(root, f)) && !f.split("/").includes("..");
// The publish trims the scripts after this (scripts/trim-site.mjs): its own text goes into every tag, so a change to the
// trimming (new bytes on the same contents) still gives every file a new tag.
const TRIM = existsSync(join(root, "scripts/trim-site.mjs")) ? readFileSync(join(root, "scripts/trim-site.mjs")) : "";
const tagOf = (f) => {
  if (!tagged.has(f)) tagged.set(f, "h" + createHash("sha256").update(TRIM).update(readFileSync(join(root, f))).digest("hex").slice(0, 9));
  return tagged.get(f);
};
// A file's tag is taken once its own tags are written (hike.js names data files), so files are done in that order.
const holds = (f) => has(f) && read(f).includes(`?v=${TOKEN}`);
let pending = siteFiles.filter(holds), stamped = 0;
for (let round = 0; pending.length && round < 10; round++) {
  const ready = pending.filter((f) => [...read(f).matchAll(REF)].every(([, t]) => t === f || !siteFiles.includes(t) || !holds(t)));
  for (const f of ready) {
    writeFileSync(join(root, f), read(f).replace(REF, (_, t) => `${t}?v=${t !== f && has(t) ? tagOf(t) : version}`));
    stamped++;
  }
  pending = pending.filter((f) => !ready.includes(f));
}
if (pending.length) fail(`these files name each other's ?v= tags, so none can be done first: ${pending.join(", ")}`);
// Any other ?v=__V__ (not right after a file name, e.g. built in a script) gets the site's number, as before.
for (const f of siteFiles) { const s = read(f); if (s.includes(`?v=${TOKEN}`)) writeFileSync(join(root, f), s.replaceAll(`?v=${TOKEN}`, `?v=${version}`)); }
const verMap = JSON.stringify(Object.fromEntries(readdirSync(root).filter((f) => /\.js$/.test(f)).filter((f) => f.endsWith(".js") && f !== "sw.js").sort().map((f) => [f, tagOf(f)])));
for (const f of siteFiles) {
  const s = read(f), t = s.replaceAll(`"tf-${TOKEN}"`, `"tf-${version}"`).replaceAll(`"__APP_V__"`, `"${version}"`).replaceAll("{/*__VER_MAP__*/}", verMap);
  if (t !== s) writeFileSync(join(root, f), t);
}
if (!/\?v=h[0-9a-f]{9}/.test(read("index.html")) || !read("sw.js").includes(`"tf-${version}"`) || !read("index.html").includes(`window.tfAppV = "${version}"`)) fail("index.html / sw.js weren't stamped");

// ---- 2. What's new ----
let added = 0;
if (logFiles.length) {
  // when each file came into main (newest first); a copy without history keeps them by name
  const when = new Map();
  try {
    let t = 0;
    for (const line of git("log", "--diff-filter=A", "--format=@%ct", "--name-only", "--", LOG_DIR).split("\n")) {
      if (line.startsWith("@")) t = +line.slice(1);
      else if (line.trim()) { const f = line.trim().slice(LOG_DIR.length + 1); if (!when.has(f)) when.set(f, t); }
    }
  } catch { /* no history */ }
  const order = [...logFiles].sort((a, b) => (when.get(b) || 0) - (when.get(a) || 0) || b.localeCompare(a));
  const fresh = order.flatMap((f) => logItems.get(f));
  const log = JSON.parse(read("data/changelog.json"));
  const all = [...fresh, ...log.items].map((it, i) => ({ it, i }));
  all.sort((a, b) => b.it.date.localeCompare(a.it.date) || a.i - b.i);   // newest date first, otherwise as above
  log.items = all.map((x) => x.it);
  added = fresh.length;
  const items = log.items.map((it) => `    {"date": ${JSON.stringify(it.date)}, "text": ${JSON.stringify(it.text)}}`).join(",\n");
  const { items: _, ...head } = log;
  const top = JSON.stringify(head, null, 2).replace(/\n}$/, "");
  writeFileSync(join(root, "data/changelog.json"), `${top},\n  "items": [\n${items}\n  ]\n}\n`);
  JSON.parse(read("data/changelog.json"));
}

console.log(`stamped tf-${version}, each file's own ?v= tag in ${stamped} files; What's new: ${added} line(s) from ${LOG_DIR}/`);
