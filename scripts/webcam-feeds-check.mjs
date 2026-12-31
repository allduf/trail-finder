// A webcam club's working camera is never missing from the app, and no card promises pictures it can't show.
// alex's recording 2026-12-30 (iPhone, Skiing 3D): Brandywine Bowl's card said "New pictures in daylight" over an empty
// black box, while the club's Metal Dome camera, which the lift-status function had read for two weeks, was sending
// pictures and wasn't in data/webcams.json. Fails when:
// - a camera the function reads (PMSC in supabase/functions/lift-status/index.ts) is neither in data/webcams.json nor in
//   NOT_SHOWN below with its reason, or the list names one the function doesn't read (its card could never fill);
// - a player has no quick picture to show while it starts (alex 2026-12-30 "all the camera ar really slow": players took
//   1 to 15 s on LTE), unless NO_STILL below says why;
// - a cam whose picture is looked up when it opens ("feed") promises new pictures in its description.
//
//   node scripts/webcam-feeds-check.mjs          the check above, no network (phone test)
//   node scripts/webcam-feeds-check.mjs --live   also asks the function and YouTube: cameras sending pictures that the
//                                                app doesn't list, and live videos whose address has ended (by hand)
import { readFileSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const cams = JSON.parse(read("data/webcams.json")).cams, bad = [];
// Chocolate Bowl rescue cache: sending nothing in December 2026 and its exact spot isn't published. Add it once it sends.
const NOT_SHOWN = { pmsc: ["CB1"], bigwhite: [] };
// Players with no picture to show first, each with its reason.
const NO_STILL = [
  [/camstreamer\.com/, "Cypress: YouTube's picture of it was from hours before (a day picture at night, 2026-12-30)"],
  [/matzerpiez\.com/, "Spearhead Huts said yes to links to their cameras; only their own player shows until they say more"],
  [/ridgetec\.com/, "Exit Gully: its picture's address changes each time; its page shows it in about a second"],
];
const quick = (c) => c.still || c.img || /brownrice|ipcamlive|ozolio/.test(c.embed);
const listed = (kind) => cams.filter((c) => (c.feed || "").startsWith(kind + ":")).map((c) => c.feed.split(":")[1]);

const map = (read("supabase/functions/lift-status/index.ts").match(/const PMSC: Record<string, number> = \{([^}]*)\}/) || [])[1] || "";
const known = [...map.matchAll(/"?(\w+)"?:\s*\d+/g)].map((m) => m[1]);
if (!known.length) bad.push("no PMSC camera list found in the lift-status function");
for (const id of known) if (!listed("pmsc").includes(id) && !NOT_SHOWN.pmsc.includes(id)) bad.push(`the club's camera ${id} is read by the lift-status function but isn't in data/webcams.json`);
for (const id of listed("pmsc")) if (!known.includes(id)) bad.push(`pmsc:${id} is in data/webcams.json but the lift-status function doesn't read it`);
for (const c of cams) if (c.feed && /new pictures?\b/i.test(c.view || "")) bad.push(`${c.id}: "${c.view}" promises new pictures; the card gives the picture's own time instead`);

for (const c of cams) if (c.embed && !quick(c) && !NO_STILL.some(([re]) => re.test(c.embed))) bad.push(`${c.id}: its player has no picture to show while it starts: give it a "still" in data/webcams.json (see its note)`);

if (process.argv.includes("--live")) {
  for (const c of cams) {
    const p = ((c.still || "").match(/^skaping:([^:]+)/) || [])[1];
    if (p && !(await fetch(c.embed).then((r) => r.text())).includes(`ovh.net/${p}/`)) bad.push(`${c.id}: Skaping keeps its pictures in another folder now than ${p}`);
  }
  const url = (read("account.js").match(/https:\/\/\w+\.supabase\.co/) || [])[0];
  const got = (await fetch(`${url}/functions/v1/super-service?cams=pmsc,bigwhite`).then((r) => r.json())).cams;
  for (const [kind, all] of Object.entries(got)) for (const id of Object.keys(all)) if (!listed(kind).includes(id)) bad.push(`${kind}:${id} sends pictures now and isn't in data/webcams.json`);
  for (const c of cams) {
    const id = ((c.embed || "").match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]+)/) || [])[1];
    if (id && (await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`)).status === 404) bad.push(`${c.id}: its YouTube live video (${id}) has ended; read the new one off the resort's page`);
  }
}
if (bad.length) { console.error(`Webcam feeds: ${bad.length} problem(s):\n  ${bad.join("\n  ")}`); process.exit(1); }
console.log(`Webcam feeds: ${cams.filter((c) => c.feed).length} looked-up cameras, none missing.`);
