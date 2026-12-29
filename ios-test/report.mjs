// Reads Test Lab's results for .github/workflows/real-iphone.yml (as gsutil copied them into <dir>) and writes
// <dir>/real-iphone.md + .json and the run's summary. The test (ios-test/RealIPhoneTests.swift) writes one
// "TFIPHONE {json}" line per sport, plus the phone and the end, to its log and to Documents/tf/results.jsonl.
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] || "shots";
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
if (existsSync(dir)) walk(dir);
const NAMES = { mtb: "MTB", ski: "Skiing", hunt: "Hunting", fish: "Fishing", moto: "Adventure moto", hike: "Hiking" };
// The results file when it was pulled, else the log lines (the same text).
let rows = [];
for (const f of [...files.filter((p) => /results\.jsonl$/.test(p)), ...files.filter((p) => /\.(log|txt)$/.test(p))]) {
  for (const l of readFileSync(f, "utf8").split("\n")) {
    const i = l.indexOf("TFIPHONE {"), j = i >= 0 ? i + 9 : l.startsWith("{") ? 0 : -1;
    if (j < 0) continue;
    try { rows.push(JSON.parse(l.slice(j).trim())); } catch {}
  }
  if (rows.some((r) => r.kind === "done")) break;
  if (/results\.jsonl$/.test(f) && rows.length) break;
}
// The same line can be in the log twice (print and NSLog): keep the first of each.
const seen = new Set();
rows = rows.filter((r) => { const k = JSON.stringify(r); if (seen.has(k)) return false; seen.add(k); return true; });
const phone = rows.find((r) => r.kind === "phone") || {}, sports = rows.filter((r) => r.kind === "sport"), done = rows.find((r) => r.kind === "done");
const cell = (t) => String(t).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
const t = (x) => (!x || typeof x !== "object" ? (x ? cell(x) : "-") : !x.frames ? "no frames" : `${x.fps} fps, 95% under ${x.p95Ms} ms, worst ${x.worstMs} ms, late ${x.hitchMsPerS} ms/s, ${x.over50Ms} over 50 ms`);
const md = [`## Native 3D on a real iPhone (Firebase Test Lab)${process.env.DEVICE_NAME ? ": " + process.env.DEVICE_NAME : ""}`, ""];
if (!rows.length) md.push("No results came back from the iPhone: see the run's log.");
else {
  md.push(`${phone.model || "?"} · iOS ${phone.ios || "?"} · screen up to ${phone.screenHz || "?"} frames a second · Low Power Mode ${phone.lowPower ? "on" : "off"} · memory at start ${phone.memStartMB ?? "?"} MB${phone.error ? " · " + cell(phone.error) : ""}`, "",
    "| Sport | Page ready | Map shown | Opened | Black share | Turning native 3D | Memory open | Closed / 10 s later |", "|---|---|---|---|---|---|---|---|");
  for (const s of sports) md.push(`| ${NAMES[s.sport] || s.sport}${s.round > 1 ? ` (round ${s.round})` : ""} | ${s.openMs != null ? s.openMs + " ms" : "-"} | ${s.mapMs != null ? s.mapMs + " ms" : "-"} | ${cell(s.error ? "✗ " + s.error : (s.opened || "-") + (s.toast ? ` · note: "${s.toast}"` : "") + (s.popups && s.popups.length ? ` · closed first: ${s.popups.join(", ")}` : ""))} | ${s.black >= 0 ? Math.round(s.black * 100) + "%" : "-"} | ${t(s.turning)} | ${s.memMB > 0 ? s.memMB + " MB" : "-"} | ${s.memAfterMB > 0 ? `${s.memAfterMB} / ${s.memLaterMB ?? "-"} MB${s.held ? " (the closed map is still held)" : ""}` : "-"} |`);
  // Where the time went, for a map that took more than 2 s to show (native-map.js, tfNativeOpens).
  for (const s of sports) if (s.opens && (s.mapMs == null || s.mapMs > 2000)) md.push("", `${NAMES[s.sport] || s.sport}${s.round > 1 ? ` (round ${s.round})` : ""}, each try at opening the map: ${cell(JSON.stringify(s.opens))}`);
  const up = sports.filter((s) => s.open3dMs != null);
  if (up.length) md.push("", `From the tap on 3D to the map tipped up: ${up.map((s) => `${NAMES[s.sport] || s.sport}${s.round > 1 ? ` (round ${s.round})` : ""} ${s.open3dMs} ms`).join(", ")}`);
  md.push("", "Late ms/s: how many milliseconds frames came late per second of turning (Apple's hitch measure; under 5 feels smooth, over 10 is noticeable).");
  for (const z of rows.filter((r) => r.kind === "drawn")) md.push("", `3D, ${z.step}: the map drew ${z.drawnPerS} pictures a second`);
  for (const z of rows.filter((r) => r.kind === "roads")) md.push("", `3D, ${z.at}: zoom ${z.zoom}, ${z.roads} roads, ${z.paths} paths`);
  for (const z of rows.filter((r) => r.kind === "layers")) md.push("", `${z.sport}, layers from the ground up: ${z.layers.join(" · ")}`);
  for (const z of rows.filter((r) => r.kind === "zoom")) md.push("", `3D, ${z.step}: ${t(z.frames)}, most ${z.memTopMB} MB, least left ${z.freeLeastMB} MB, ${z.warnings} low memory warnings${z.thermal ? `, phone hot (${z.thermal} of 3)` : ""} · app ${z.memMB} MB · map pictures ${z.stats?.texMB} MB · all graphics ${z.stats?.metalMB} MB · iOS counts ${JSON.stringify(z.parts || {})} · counted ${cell(JSON.stringify(z.stats?.gpu || {}))}`);
  md.push("", done ? (done.problems.length ? "Problems: " + cell(done.problems.join("; ")) : "No problems.") : "The test didn't finish on the iPhone.");
}
writeFileSync(join(dir, "real-iphone.md"), md.join("\n") + "\n");
writeFileSync(join(dir, "real-iphone.json"), JSON.stringify({ phone, sports, done }, null, 1));
console.log(md.join("\n"));
try { if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, md.join("\n") + "\n", { flag: "a" }); } catch {}
