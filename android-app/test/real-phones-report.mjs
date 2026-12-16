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
const mb = (m, g, gl) => (m > 0 ? `${m} MB` + (g > 0 ? ` (pictures ${g} MB${gl > 0 ? `, graphics chip ${gl} MB` : ""})` : "") : "-");
const pc = (x) => (x >= 0 ? Math.round(x * 100) + "%" : "-");   // MTB review 2 P1: the pale ground right after the 3D button
const fr = (f) => (!f ? "-" : !f.frames ? "0" : `${f.frames} (median gap ${f.median} ms, ${f.over50} over 50 ms)`);
const md = ["## Native 3D on real Android phones (Firebase Test Lab)", ""];
if (!phones.length) md.push("No results came back from the phones: see the run's log.");
for (const p of phones) {
  const ph = p.phone;
  md.push(`### ${ph.maker || "?"} ${ph.model || p.folder} · Android ${ph.android || "?"} · ${ph.gpu || "graphics chip not read"}`, "",
    "| Sport | Opened | Black share of the map | Blank pale ground (right after the 3D button / at 20 s) | New pictures while moving | Map moves | Memory | Memory once closed | Isn't responding |", "|---|---|---|---|---|---|---|---|---|");
  for (const s of p.sports) md.push(`| ${NAMES[s.sport] || s.sport}${s.round > 1 ? ` (round ${s.round})` : ""}${s.batterySaver ? " (Battery Saver on)" : ""} | ${cell(s.error ? "✗ " + s.error : s.opened + (s.toast ? ` · note: "${s.toast}"` : "") + (s.popups ? ` · closed first: ${s.popups.join(", ")}` : "") + (s.colours ? ` · trail colours: ${s.colours}` : ""))} | ${s.black >= 0 ? Math.round(s.black * 100) + "%" : "-"} | ${pc(s.paleEarly)} / ${pc(s.pale)}${s.recording != null ? ` · ride recording ${s.recording ? "started" : "didn't start"}` : ""} | ${fr(s.frames)} | ${s.moves ?? "-"} | ${mb(s.memMB, s.gfxMB, s.glMB)} | ${mb(s.memAfterMB, s.gfxAfterMB, s.glAfterMB)} | ${s.notResponding ? "yes" : "no"} |`);
  // Memory over the session, to tell a leak (keeps climbing round after round) from a cache (levels off).
  const seq = p.sports.filter((s) => s.memMB > 0).map((s) => `${NAMES[s.sport] || s.sport}${s.round > 1 ? " " + s.round : ""} ${s.memMB}${s.memAfterMB > 0 ? "/" + s.memAfterMB : ""}`);
  if (seq.length) md.push("", `Memory over the session, MB open/closed (start ${ph.memStartMB > 0 ? ph.memStartMB : "?"}): ${seq.join(", ")}`);
  const lay = p.sports.filter((s) => s.layers || s.style).map((s) => `${NAMES[s.sport] || s.sport}${s.round > 1 ? " " + s.round : ""}: ${[s.style, ...(s.layers || [])].filter(Boolean).join(", ")}`);
  if (lay.length) md.push("", "Style and layers on: " + cell(lay.join("; ")));
  // What stayed behind once each screen closed (weak references, after a clean-up): "n of m" of every sport so far.
  const left = p.sports.filter((s) => s.alive).map((s) => `${NAMES[s.sport] || s.sport}${s.round > 1 ? " " + s.round : ""}: ${Object.entries(s.alive).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  if (left.length) md.push("", "Still in memory after closing: " + cell(left.join("; ")));
  const split = p.sports.filter((s) => s.eglAfterMB != null || s.texAfterMB != null || s.gfxLaterMB != null).map((s) => `${NAMES[s.sport] || s.sport}${s.round > 1 ? " " + s.round : ""} surfaces ${s.eglAfterMB ?? "-"}, textures ${s.texAfterMB ?? "-"}, 15 s later ${s.memLaterMB ?? "-"} (pictures ${s.gfxLaterMB ?? "-"})`);
  if (split.length) md.push("", "Graphics once closed, MB: " + cell(split.join("; ")));
  md.push("", p.done ? (p.done.problems.length ? "Problems: " + cell(p.done.problems.join("; ")) : "No problems.") : "The test didn't finish on this phone.", "");
}
writeFileSync(join(dir, "real-phones.md"), md.join("\n") + "\n");
writeFileSync(join(dir, "real-phones.json"), JSON.stringify(phones, null, 1));
console.log(md.join("\n"));
try { if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, md.join("\n") + "\n", { flag: "a" }); } catch {}
