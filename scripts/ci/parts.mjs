// Which part of a long test runs on which machine (alex 2026-12-30: "is there a way to accelerate that process? I feel
// like that's the bottleneck right now"). phone-test.yml runs the long tests in parts side by side, each on its own
// machine, so one pull request's checks take about 12 min instead of an hour (20 before GitHub Pro's 40 machines,
// 2027-01-02). Nothing is left out:
//  - a piece named below runs in that part; every piece that isn't named (a new one too) runs in part 1;
//  - without TEST_PART (a run by hand, the Friday tests) everything runs, one after the other, as before;
//  - `node scripts/ci/parts.mjs` (the "phone" check runs it) fails when phone-test.yml doesn't start every part, or when a
//    name below is no piece of its test.
// Balanced on the times of PR 1607 (seconds in the comments, about 600 at most, the set-up not counted). When one part gets much longer than the others, move a
// piece here; for one more part, add a list here and a number in phone-test.yml's matrix.
//
// TEST_PART: "2/8" = part 2 of 8.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const PARTS = {
  // scripts/phone-test.mjs, PART=phone. Part 1: Skiing (460).
  phone: [
    [],
    ["mtb", "moto", "hike", "card rules and loops"],        // 140 + 170 + 135 + 70
    ["mtb hunts"],                                          // 450
    ["app checks", "other hunts 4"],                        // 385 + 135
    ["app checks 2"],                                       // 370
    ["app builds", "other hunts 2"],                        // 355 + 235
    ["hunt", "fish", "pages and sign-in"],                  // 220 + 100 + 275
    ["other hunts", "other hunts 3"],                       // 370 + 135
  ],
  // The same test at computer size, PART=computer. Part 1: Skiing (505), and the workflow's avalanche card check.
  computer: [
    [],
    ["hunt", "moto", "fish", "hike"],                       // 195 + 155 + 90 + 115
    ["mtb", "app builds", "3D turn", "pages and sign-in"],  // 115 + 5 + 250 + 100
  ],
  // scripts/speed-check.mjs: main and this change stay on the same machine, one after the other. Part 1: opening, French,
  // turning, memory (460).
  speed: [
    [],
    ["laptop moto"],                                        // about 400
    ["laptop ski", "motoVisits"],                           // about 400 + 65
    ["laptop mtb", "switches", "photos", "native"],         // 180 + 120 + 40 + 75
  ],
  // scripts/conditions-test.mjs. Part 1: weak, dead, cut and dropping signal, airplane mode, a new version (535).
  conditions: [
    [],
    ["reopen", "overnight", "location", "background", "memory"],   // 425
    ["dark", "small", "appbuild", "sideways"],                     // 285, and the workflow's offline, shared trip and Ask checks
  ],
};

const [PART, OF] = (process.env.TEST_PART || "").split("/").map(Number);
export const partText = PART ? `, part ${PART} of ${OF}` : "";

// Does this machine run this piece of this test?
export function inPart(test, piece) {
  if (!process.env.TEST_PART) return true;
  const lists = PARTS[test];
  if (OF !== lists.length || !(PART >= 1 && PART <= OF)) throw new Error(`TEST_PART ${process.env.TEST_PART} doesn't fit the ${lists.length} parts of "${test}" in scripts/ci/parts.mjs`);
  const at = lists.findIndex((l) => l.includes(piece));
  return (at < 0 ? 0 : at) === PART - 1;
}

// The check: the workflow starts every part and its gate waits for them; every name above is a piece of its test.
export function partsProblems(yml, scripts) {
  const bad = [];
  const jobs = {};
  for (const m of yml.slice(yml.search(/^jobs:/m)).matchAll(/^  ([\w-]+):\n((?:(?:    .*|\s*)\n)*)/gm)) jobs[m[1]] = m[2];
  for (const [test, job, gate] of [["phone", "phone-part", "phone"], ["computer", "computer-site", "computer"], ["speed", "computer-speed", "computer"], ["conditions", "conditions", null]]) {
    const n = PARTS[test].length, body = jobs[job] || "", want = Array.from({ length: n }, (_, i) => i + 1).join(", ");
    if (!body.includes(`        part: [${want}]\n`)) bad.push(`"${job}" in phone-test.yml doesn't start parts ${want}`);
    if (!body.includes(`TEST_PART: \${{ matrix.part }}/${n}\n`)) bad.push(`"${job}" in phone-test.yml doesn't say TEST_PART \${{ matrix.part }}/${n}`);
    if (gate && !(new RegExp(`needs: \\[[^\\]]*\\b${job}\\b`).test(jobs[gate] || "") && /^    if: always\(\)$/m.test(jobs[gate]) && jobs[gate].includes(`test "\${{ needs.${job}.result }}" = success`)))
      bad.push(`the required check "${gate}" doesn't wait for every part of "${job}"`);
    const named = PARTS[test].flat();
    for (const p of named) {
      if (!scripts[test](p)) bad.push(`"${p}" in the parts of "${test}" is no piece of that test`);
      if (named.indexOf(p) !== named.lastIndexOf(p)) bad.push(`"${p}" is twice in the parts of "${test}"`);
    }
  }
  // "phone" waits for every test and looks at their times, so none can grow long unseen.
  const waits = ((jobs.phone || "").match(/needs: \[([^\]]*)\]/) || [])[1]?.split(", ") || [];
  for (const job of Object.keys(jobs)) if (!["phone", "computer"].includes(job) && !waits.includes(job)) bad.push(`"phone" in phone-test.yml doesn't wait for "${job}"`);
  if (!/run: .*node scripts\/ci\/test-times\.mjs$/m.test(jobs.phone || "")) bad.push('"phone" in phone-test.yml no longer looks at the test times');
  return [...new Set(bad)];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
  const yml = read(".github/workflows/phone-test.yml"), phone = read("scripts/phone-test.mjs"), speed = read("scripts/speed-check.mjs"), cond = read("scripts/conditions-test.mjs");
  const sport = (p) => /^(mtb|ski|hunt|fish|moto|hike)$/.test(p), piece = (p) => sport(p) || phone.includes(`mine("${p}")`);
  const scripts = { phone: piece, computer: piece, conditions: (p) => cond.includes(`\n  async ${p}() {`),
    speed: (p) => (p.startsWith("laptop ") ? speed.includes(`["${p.slice(7)}", "`) : speed.includes(`${p}: () => `)) };
  const bad = partsProblems(yml, scripts);
  // The check itself: a part taken out of the workflow, a gate that forgets a job, and a wrong name are all seen.
  const seen = [yml.replace("part: [1, 2, 3, 4, 5, 6, 7, 8]", "part: [1, 2, 3, 4, 5, 6, 7]"), yml.replace("needs: [room, phone-part, ", "needs: [room, "), yml.replace('test "${{ needs.computer-speed.result }}" = success', "true"), yml.replace("matrix.part }}/8", "matrix.part }}/7"), yml.replace("conditions, impatient]", "conditions]"), yml.replace("&& node scripts/ci/test-times.mjs", "")]
    .every((y) => y !== yml && partsProblems(y, scripts).length) && partsProblems(yml, { ...scripts, phone: () => false }).length;
  if (!seen) bad.push("this check no longer sees a missing part");
  console.log(bad.length ? `✗ Test parts:\n    ${bad.join("\n    ")}` : `✓ Test parts: ${Object.entries(PARTS).map(([k, v]) => `${k} ${v.length}`).join(", ")}; every part starts and every piece runs in one of them.`);
  process.exit(bad.length ? 1 : 0);
}
