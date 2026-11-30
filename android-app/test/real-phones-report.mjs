// Reads Test Lab's results for .github/workflows/real-phones.yml (one folder per phone, as gsutil copied them into
// <dir>) and writes <dir>/real-phones.md + .json and the run's summary. The test (RealPhoneTest.java) writes one
// "TFREAL {json}" log line per sport, plus the phone and the end.
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] || "shots";
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
if (existsSync(dir)) walk(dir);
const NAMES = { mtb: "MTB", ski: "Skiing", hunt: "Hunting", fish: "Fishing", moto: "Adventure moto", hike: "Hiking" };
const phones = [];
for (const f of files.filter((p) => /(^|\/)logcat$/.test(p))) {
  const lines = readFileSync(f, "utf8").split("\n").filter((l) => l.includes("TFREAL"));
  const rows = [];
  for (const l of lines) { const i = l.indexOf("{"); if (i < 0) continue; try { rows.push(JSON.parse(l.slice(i))); } catch {} }
  if (!rows.length) continue;
  phones.push({ folder: f.slice(dir.length + 1).split("/").slice(0, -1).join("/"), phone: rows.find((r) => r.kind === "phone") || {}, sports: rows.filter((r) => r.kind === "sport"), done: rows.find((r) => r.kind === "done") });
}
const cell = (t) => String(t).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
const fr = (f) => (!f ? "-" : !f.frames ? "0" : `${f.frames} (median gap ${f.median} ms, ${f.over50} over 50 ms)`);
const md = ["## Native 3D on real Android phones (Firebase Test Lab)", ""];
if (!phones.length) md.push("No results came back from the phones: see the run's log.");
for (const p of phones) {
  const ph = p.phone;
  md.push(`### ${ph.maker || "?"} ${ph.model || p.folder} · Android ${ph.android || "?"} · ${ph.gpu || "graphics chip not read"}`, "",
    "| Sport | Opened | Black share of the map | New pictures while moving | Map moves | Memory | Isn't responding |", "|---|---|---|---|---|---|---|");
  for (const s of p.sports) md.push(`| ${NAMES[s.sport] || s.sport}${s.batterySaver ? " (Battery Saver on)" : ""} | ${cell(s.error ? "✗ " + s.error : s.opened + (s.toast ? ` · note: "${s.toast}"` : "") + (s.popups ? ` · closed first: ${s.popups.join(", ")}` : ""))} | ${s.black >= 0 ? Math.round(s.black * 100) + "%" : "-"} | ${fr(s.frames)} | ${s.moves ?? "-"} | ${s.memMB > 0 ? s.memMB + " MB" + (s.gfxMB > 0 ? ` (pictures ${s.gfxMB} MB)` : "") : "-"} | ${s.notResponding ? "yes" : "no"} |`);
  md.push("", p.done ? (p.done.problems.length ? "Problems: " + cell(p.done.problems.join("; ")) : "No problems.") : "The test didn't finish on this phone.", "");
}
writeFileSync(join(dir, "real-phones.md"), md.join("\n") + "\n");
writeFileSync(join(dir, "real-phones.json"), JSON.stringify(phones, null, 1));
console.log(md.join("\n"));
try { if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, md.join("\n") + "\n", { flag: "a" }); } catch {}
