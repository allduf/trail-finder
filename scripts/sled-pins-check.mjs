// Snowmobile club pins sit on the trail (alex 2026-12-13, Brohm Ridge: the club pin floated about 600 m off the sled
// trail in the trees, "Make sure the Icons are somewhere on the trails or ideally at the pay location").
// Every staging area in data/snowmobile-clubs.json, and every backcountry webcam a snowmobile club owns in data/webcams.json, must be
// within 150 m of a mapped snowmobile trail or forest road. Where our data has a snowmobile trail within 3 km but the pin
// is further than 150 m from any trail or road, the check fails. Where no trail or road is mapped near a pin (the north,
// parts of the Kootenays), it's listed as not checked: our line data doesn't reach there yet.
// Lines: data/ski.json, data/ski-canada/*.json and data/ski-hand/*.json (type "snowmobile"); roads: data/roads-*.json.
// The first two come from the site-data branch (bash scripts/site-data.sh get).
import fs from "fs";
import path from "path";

const D = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "data");
const ON = 150, NEAR = 3000;
const J = (f) => JSON.parse(fs.readFileSync(path.join(D, f), "utf8"));
const has = (f) => fs.existsSync(path.join(D, f));

// Each staging area's card is about that trailhead only, in plain words (alex 2026-12-14, Pemberton: the Rutherford pin's
// card also listed the Hurley FSR, "It not at the Hurley trail head", and "(pin placed roughly)" and "which other sites
// aren't allowed to read" read like notes for us; "Make sure it the same way at every place"). Fails on:
// - words about our own pins or what we can't read, anywhere in a club's text;
// - a club pass that names one of its staging areas but not another, when that other area has no pass line of its own
//   (a.pass): its pin would show the first area's price.
const textBad = [];
const GENERIC = new Set(["staging", "parking", "trailhead", "upper", "lower", "main", "mountain", "creek", "lake", "road", "trail"]);   // wording-ok
const areaKey = (n) => (String(n).toLowerCase().match(/[a-z]{4,}/g) || []).find((w) => !GENERIC.has(w)) || "";
for (const c of J("snowmobile-clubs.json").clubs || []) {
  const txt = JSON.stringify({ ...c, areas: (c.areas || []).map(({ approx, ...a }) => a) });
  for (const re of [/pin placed/i, /placed roughly/i, /\bpin (?:and trail )?from\b/i, /allowed to read/i]) {
    if (re.test(txt)) textBad.push(`${c.id}: "${(txt.match(re) || [""])[0]}" in the card's text`);
  }
  const areas = c.areas || [];
  if (areas.length > 1 && c.pass) {
    const pass = c.pass.toLowerCase(), keys = areas.map((a) => areaKey(a.name));
    const named = areas.filter((a, i) => keys[i] && pass.includes(keys[i]));
    if (named.length) for (const [i, a] of areas.entries()) if (!named.includes(a) && a.pass == null && keys[i]) textBad.push(`${c.id}: the pass names ${named.map((x) => x.name).join(", ")} but not "${a.name}", which has no pass line of its own`);
  }
}
if (textBad.length) { console.error(`Sled pins: ${textBad.length} staging area card(s) mix areas or use our own notes:\n  ${textBad.join("\n  ")}`); process.exit(1); }

// Club webcams whose spot alex gave us: they stay there. alex 2026-12-14, 3D screenshot at Brandywine: the Brandywine
// Bowl cam sat about 900 m down BB1 Main at the club map's rescue cache; it is at the top of BB1 Main, just below where
// Big Rock (BB2) splits off. alex 2026-12-14: the CB Lookout cam is at his dropped pin.
{
  const m = (a, b) => Math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 111195 * Math.cos((a[0] * Math.PI) / 180));
  const hand = J("ski-hand/bc.json"), bb1 = (Array.isArray(hand) ? hand : hand.routes || []).find((r) => r.id === "hand-pmsc-bb1");
  const g = bb1 && (Array.isArray(bb1.g[0]) ? bb1.g[bb1.g.length - 1] : bb1.g), bb1Top = g ? [g[g.length - 2], g[g.length - 1]] : null;
  const KNOWN = [["pmsc-brandywine-bowl", bb1Top, 150, "the top of BB1 Main, where Big Rock (BB2) splits off"], ["pmsc-cb-lookout", [50.09471, -123.21928], 50, "alex's CB Lookout pin"]];
  const cams = J("webcams.json").cams || [], bad = [];
  for (const [id, at, max, what] of KNOWN) {
    const c = cams.find((x) => x.id === id);
    if (!c || !at) { bad.push(`${id}: ${c ? "BB1 Main line missing" : "cam missing"}`); continue; }
    const d = m([c.lat, c.lon], at);
    if (d > max) bad.push(`${id} is ${Math.round(d)} m from ${what} (${max} m at most)`);
  }
  if (bad.length) { console.error(`Sled pins: club webcams off their known spot:\n  ${bad.join("\n  ")}`); process.exit(1); }
}

if (!has("ski.json")) {
  if (process.env.CI) { console.error("Sled pins: data/ski.json is missing (bash scripts/site-data.sh get)"); process.exit(1); }
  console.log("Sled pins: data/ski.json not here (bash scripts/site-data.sh get), not checked");
  process.exit(0);
}

const sled = [], roads = [];
// A line's g is a list of flat [lat, lon, lat, lon, ...] arrays.
const add = (into, g) => { for (const a of g || []) if (Array.isArray(a) && a.length >= 4) into.push(a); };
const routes = [...(J("ski.json").routes || [])];
for (const dir of ["ski-canada", "ski-hand"]) {
  if (!has(dir)) continue;
  for (const f of fs.readdirSync(path.join(D, dir))) {
    if (!f.endsWith(".json") || f === "index.json") continue;
    const h = J(`${dir}/${f}`);
    routes.push(...(Array.isArray(h) ? h : h.routes || []));
  }
}
for (const r of routes) if (r && r.type === "snowmobile") add(sled, r.g);
for (const f of fs.readdirSync(D)) {
  if (!/^roads-[a-z]+\.json$/.test(f)) continue;
  const r = J(f);
  for (const k of ["ften", "osm", "feat"]) for (const x of Array.isArray(r[k]) ? r[k] : []) if (x && x.g) roads.push(x.g);
}

const RAD = Math.PI / 180, R = 6371000;
function dist(lat, lon, lines) {
  let best = Infinity;
  const k = Math.cos(lat * RAD);
  for (const a of lines) {
    if (a.lo === undefined) { a.lo = Infinity; a.hi = -Infinity; for (let i = 0; i < a.length; i += 2) { if (a[i] < a.lo) a.lo = a[i]; if (a[i] > a.hi) a.hi = a[i]; } }
    if (lat < a.lo - 0.05 || lat > a.hi + 0.05) continue;
    for (let i = 0; i + 3 < a.length; i += 2) {
      const ax = (a[i + 1] - lon) * k, ay = a[i] - lat, bx = (a[i + 3] - lon) * k, by = a[i + 2] - lat;
      const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy) * RAD * R;
      if (d < best) best = d;
    }
  }
  return best;
}

const clubs = J("snowmobile-clubs.json").clubs || [];
const ids = new Set(clubs.map((c) => c.id));
const pins = [];
for (const c of clubs) for (const a of c.areas || []) pins.push({ what: `${c.id}: ${a.name}`, lat: a.lat, lon: a.lon });
for (const w of J("webcams.json").cams || []) if (ids.has(w.owner) && w.kind === "backcountry") pins.push({ what: `webcam ${w.id}`, lat: w.lat, lon: w.lon });

const bad = [], skipped = [];
let ok = 0;
for (const p of pins) {
  const s = dist(p.lat, p.lon, sled);
  const d = Math.min(s, dist(p.lat, p.lon, roads));
  if (d <= ON) ok++;
  else if (s <= NEAR) bad.push(`${p.what} is ${Math.round(d)} m from the nearest snowmobile trail or forest road (${p.lat}, ${p.lon})`);
  else skipped.push(p.what);
}
console.log(`Sled pins: ${ok} of ${pins.length} within ${ON} m of a snowmobile trail or forest road; ${skipped.length} with no mapped line near (not checked): ${skipped.join("; ")}`);
if (bad.length) {
  console.error(`Sled pins off the trail (move each to the trailhead or pay spot on the trail):\n  ${bad.join("\n  ")}`);
  process.exit(1);
}
