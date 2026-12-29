// Turns a phone screen recording into pictures a person (or Victor, the screen checker,) can go through closely
// (alex 2026-12-29: "analyze everything you see. Color, if each feature is at the right place, lag, jump, everything").
// Writes to OUT_DIR (made new, never over an older one):
//   sheet-NN.jpg   the whole recording, 4 pictures a second, 10 to a sheet, left to right then down
//   jump-NN.jpg    before | after of the biggest single-picture changes (a card that pops in, a list that jumps, a tap)
//   hold-NN.jpg    before | after of the longest stops in the middle of movement (lag, or a finger at rest)
//   freeze-NN.jpg  the same for longer stops (0.35 to 2 s) between two movements
//   report.txt     when each one is, and how many new pictures a second the screen showed while it moved
// It measures the recording, not the phone: a recording can drop pictures of its own, and touches don't show in it.
//
// Run: node scripts/recording-frames.mjs <recording.mp4> <OUT_DIR>      (needs ffmpeg and ffprobe)

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [file, dir] = process.argv.slice(2);
if (!file || !dir) { console.error("Use: node scripts/recording-frames.mjs <recording> <new folder>"); process.exit(2); }
if (!existsSync(file)) { console.error(`No recording at ${file}`); process.exit(2); }
if (existsSync(dir)) { console.error(`${dir} is there already: name a new folder`); process.exit(2); }
const SRC = resolve(file), OUT = resolve(dir);
const W = 74, H = 160;                       // small grey pictures are enough to measure movement
const STILL = 0.5, MOVING = 1.5;             // average change of a pixel (0-255) from one picture to the next
const SPLIT = 0.35, LONGEST = 2;             // s: a longer stop ends a stretch of movement; past LONGEST it is a pause
const SHEET_FPS = 4, ACROSS = 5, DOWN = 2, MOST = 12;

const run = (cmd, args) => execFileSync(cmd, args, { maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "inherit"] });
const ff = (...args) => run("ffmpeg", ["-v", "error", "-nostdin", ...args]);
const times = run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "frame=best_effort_timestamp_time", "-of", "csv=p=0", SRC])
  .toString().split("\n").map((l) => parseFloat(l)).filter(Number.isFinite);
const raw = ff("-i", SRC, "-map", "0:v:0", "-vf", `scale=${W}:${H}`, "-fps_mode", "passthrough", "-pix_fmt", "gray", "-f", "rawvideo", "-");
const n = Math.min(times.length, Math.floor(raw.length / (W * H)));
if (n < 2) { console.error("Couldn't read pictures from this recording"); process.exit(1); }

// How much each picture differs from the one before it.
const diff = new Float64Array(n);
for (let i = 1; i < n; i++) {
  let s = 0;
  for (let p = 0, a = (i - 1) * W * H, b = i * W * H; p < W * H; p++) s += Math.abs(raw[a + p] - raw[b + p]);
  diff[i] = s / (W * H);
}

const fresh = []; for (let i = 1; i < n; i++) if (diff[i] > STILL) fresh.push(i);   // the pictures that show something new

// A jump: one picture changes a lot while the new ones around it hardly do. Compared with the nearest new pictures, not
// the next ones: in a laggy scroll each picture stays on for a few, and every new one would look like a jump.
const jumps = [];
fresh.forEach((i, k) => {
  const near = (j) => (j !== undefined && Math.abs(times[j] - times[i]) <= SPLIT ? diff[j] : 0);
  if (diff[i] >= 4 && Math.max(near(fresh[k - 1]), near(fresh[k + 1])) < diff[i] * 0.35) jumps.push({ i, size: diff[i] });
});

// Stretches of movement: new pictures less than 0.35 s apart. Inside one, the time between two new pictures is
// how long the screen stood still; a smooth phone shows a new one every 0.017 s (0.008 s on a 120 Hz screen).
const runs = []; let cur = [];
for (const i of fresh) { if (cur.length && times[i] - times[cur.at(-1)] > SPLIT) { runs.push(cur); cur = []; } cur.push(i); }
if (cur.length) runs.push(cur);
const moves = runs.filter((r) => times[r.at(-1)] - times[r[0]] >= 0.3 && r.reduce((s, i) => s + diff[i], 0) / r.length >= MOVING);
const holds = [];
for (const r of moves) for (let k = 1; k < r.length; k++) {
  const gap = times[r[k]] - times[r[k - 1]];
  if (gap >= 0.066 && diff[r[k]] >= MOVING && diff[r[k - 1]] >= MOVING) holds.push({ i: r[k], from: r[k - 1], size: gap });
}
// A freeze longer than that, with movement before and after it.
const freezes = [];
for (let k = 1; k < runs.length; k++) {
  const a = runs[k - 1], b = runs[k], gap = times[b[0]] - times[a.at(-1)];
  if (gap <= LONGEST && a.length >= 3 && b.length >= 3) freezes.push({ i: b[0], from: a.at(-1), size: gap });
}

mkdirSync(OUT, { recursive: true });
const t = (i) => times[i].toFixed(2) + " s", two = (k) => String(k).padStart(2, "0");
ff("-i", SRC, "-vf", `fps=${SHEET_FPS}:round=down,scale=390:-2,tile=${ACROSS}x${DOWN}:padding=6:color=white`, "-fps_mode", "vfr", "-q:v", "3", join(OUT, "sheet-%02d.jpg"));
const pair = (a, b, name) => ff("-i", SRC, "-vf", `select='eq(n,${a})+eq(n,${b})',scale=590:-2,tile=2x1:padding=6:color=white`, "-frames:v", "1", "-fps_mode", "vfr", "-q:v", "3", join(OUT, name));
const top = (list, most = MOST) => [...list].sort((a, b) => b.size - a.size).slice(0, most).sort((a, b) => a.i - b.i);
const J = top(jumps), S = top(holds), F = top(freezes, 6);
J.forEach((j, k) => pair(j.i - 1, j.i, `jump-${two(k + 1)}.jpg`));
S.forEach((s, k) => pair(s.from, s.i, `hold-${two(k + 1)}.jpg`));
F.forEach((s, k) => pair(s.from, s.i, `freeze-${two(k + 1)}.jpg`));

const each = ACROSS * DOWN / SHEET_FPS;
const report = [
  `Recording: ${(times[n - 1] - times[0]).toFixed(1)} s, ${n} pictures.`,
  `Sheets: 4 pictures a second, ${each} s a sheet (sheet-01 starts at 0 s, sheet-02 at ${each} s...).`,
  "", `Sudden changes (${J.length} of ${jumps.length} shown; a tap that opens or closes something looks like this too):`,
  ...J.map((j, k) => `  jump-${two(k + 1)}.jpg  at ${t(j.i)}, average change ${j.size.toFixed(1)} of 255`),
  "", `Stops in the middle of movement (${S.length} of ${holds.length} shown; a finger at rest looks like this too):`,
  ...S.map((s, k) => `  hold-${two(k + 1)}.jpg  at ${t(s.from)}, ${Math.round(s.size * 1000)} ms`),
  "", `Longer stops, up to ${LONGEST} s, between two movements (${F.length} of ${freezes.length} shown; often just a pause between two swipes):`,
  ...F.map((s, k) => `  freeze-${two(k + 1)}.jpg  at ${t(s.from)}, ${s.size.toFixed(2)} s`),
  "", "New pictures a second while the screen moved (60 is smooth on a 60-a-second recording):",
  ...moves.map((r) => { const d = times[r.at(-1)] - times[r[0]]; return `  ${t(r[0])} to ${t(r.at(-1))}: ${Math.round((r.length - 1) / d)}`; }),
  "", "This measures the recording, not the phone: recording itself can drop pictures, and touches don't show.",
].join("\n");
writeFileSync(join(OUT, "report.txt"), report + "\n");
console.log(report);
