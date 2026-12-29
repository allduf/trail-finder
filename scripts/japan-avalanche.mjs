// The Japan Avalanche Network's daily avalanche bulletins (nadare.jp, in English), as data/avalanche.json areas, so
// Skiing in Japan shows the danger, problems and advice like Avalanche Canada's (alex 2026-10-30: three weeks in Hakuba
// and Hokkaido this winter). Used by scripts/build-winter.mjs (avy run); can be run alone to print what it reads:
//   node scripts/japan-avalanche.mjs [html folder]   (a folder of saved pages reads those instead of the website)
// JAN has no feed: the area's bulletin list gives each bulletin's danger by band (img alt "Considerable"...), the
// bulletin page its problems (aspects as info2_<band>_<aspect>_ images, likelihood and size as _on images), travel
// advice and the avalanche/snowpack/weather summaries. robots.txt allows reading it (use=reference, crawl-delay 1).
// JAN publishes no area outlines: the rings below are drawn by hand around the mountains each bulletin names, and the
// elevation bands (ski-terrain.js bandsFor) are estimates. Rated "the current condition, not a forecast".
import { readFileSync, existsSync } from "node:fs";

const BASE = "https://data.nadare.jp";
const UA = "trail-finder winter data (https://github.com/allduf/trail-finder)";
// [JAN area id, name shown, ring as [lat, lon]...] around the ranges each bulletin covers.
export const JAN_AREAS = [
  [2, "Hakuba (Japan)", [[36.92, 137.70], [36.92, 137.93], [36.55, 137.93], [36.55, 137.70]]],
  [3, "Myoko (Japan)", [[37.03, 137.98], [37.03, 138.35], [36.76, 138.35], [36.76, 137.98]]],
  [4, "Kagura Tanigawa Hotaka (Japan)", [[37.00, 138.62], [37.00, 139.20], [36.68, 139.20], [36.68, 138.62]]],
  [1, "Tateyama (Japan)", [[36.68, 137.50], [36.68, 137.70], [36.45, 137.70], [36.45, 137.50]]],
  // Central Hokkaido: JAN's bulletin is "for Mt. Tokachi in the Daisetsuzan Range" (2026-12-15, observed at Tokachidake
  // Onsen). Until 2026-12-16 the ring also took in Asahidake, Kurodake and Furano resort, which got a rating it doesn't give.
  // The name stays JAN's own list text: buildJapanAvalanche keeps a bulletin only when the two match (jan-test checks it).
  [7, "Central Hokkaido (Japan)", [[43.52, 142.55], [43.52, 142.80], [43.30, 142.80], [43.30, 142.55]]],
  // SW Hokkaido: JAN's bulletin names the Niseko, Shiribetsu (Rusutsu) and Yoichi (Kiroro, Mt Yoichi) areas; the ring
  // stopped at 43.00 N until 2026-12-10, leaving Kiroro (43.08 N) without the rating its bulletin gives.
  [6, "SW Hokkaido (Japan)", [[43.15, 140.40], [43.15, 141.04], [42.68, 141.04], [42.68, 140.40]]],
];
const LEVEL = { low: 1, moderate: 2, considerable: 3, high: 4, extreme: 5 };
// A bulletin older than this is last season's: shown as no bulletin. Younger ones are kept, so a card still has the last one
// on days JAN skips (Central Hokkaido came out Tue, Thu and Sat in 2026): past validUntil (24 h after it came out) winter.js
// shows it as expired with its date and doesn't colour the slopes, as for Avalanche Canada.
const KEEP_H = 96;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const ring = (pts) => [...pts, pts[0]].flatMap(([a, b]) => [a, b]);

// One area's list page: the newest bulletin's id, time (Japan time) and danger by band (alpine, treeline, below).
export function parseList(html) {
  const row = /<a[^>]*href="\/avalanche_informations\/(\d+)"[^>]*>\s*([\d/]+ [\d:]+)\s*<\/a>[\s\S]*?<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/.exec(html);
  if (!row) return null;
  const alts = [...row[4].matchAll(/alt="([^"]*)"/g)].map((m) => LEVEL[m[1].toLowerCase()] || 0);
  const [y, mo, d, h, mi] = row[2].split(/[/ :]/).map(Number);
  return { id: row[1], issued: new Date(Date.UTC(y, mo - 1, d, h - 9, mi)).toISOString(), area: clean(row[3]), alp: alts[0] || 0, tln: alts[1] || 0, btl: alts[2] || 0 };
}

// A bulletin page: problems, advice, summaries and the forecaster's confidence per band. JAN redesigned the site in late
// 2026 (Tailwind cards: text in <div class="...whitespace-pre-line">, no <p>); before, the advice picked up the page's
// Japanese donation notice (found 2026-12-10). Text is taken only from inside its own section, before the next heading,
// and anything that isn't the bulletin's English (mostly Japanese letters) is dropped: better no text than the wrong text.
const JA = /[\u3040-\u30ff\u4e00-\u9faf]/g;
const english = (t) => (t && (t.match(JA) || []).length < t.length * 0.1 ? t : "");
// The text of a section: from its heading to the next <h2>, the first whitespace-pre-line block (or <p>, the old layout).
const textIn = (chunk) => {
  const m = /<div[^>]*whitespace-pre-line[^>]*>([\s\S]*?)<\/div>/.exec(chunk) || /<p[^>]*>([\s\S]*?)<\/p>/.exec(chunk);
  return english(clean(m && m[1]));
};
const upToNextH2 = (html, from) => { const j = html.slice(from + 4).search(/<h2[\s>]/); return j < 0 ? html.slice(from) : html.slice(from, from + 4 + j); };
export function parseBulletin(html) {
  const sectionAt = (re) => { const i = html.search(re); return i < 0 ? "" : upToNextH2(html, i); };
  // The heading opens the section; its text follows in the next card, so look from the heading to the next heading.
  const advice = textIn(sectionAt(/<h2[^>]*>\s*Travel and Terrain Advice/));
  const probStart = html.search(/<h2[^>]*>\s*Avalanche Problem/), overStart = html.search(/<h2[^>]*>\s*概要/);
  const probPart = probStart < 0 ? "" : html.slice(probStart, overStart > probStart ? overStart : probStart + 60000);
  const probs = probPart.split("<!--留意する雪崩ブロック-->").slice(1).filter((b) => /<h3/.test(b));
  const problems = probs.map((b) => {
    const type = english(clean((/<h3[^>]*>([\s\S]*?)<\/h3>/.exec(b) || [])[1]));
    const hits = [...b.matchAll(/info2_(alp|tl|btl)_(n|ne|e|se|s|sw|w|nw)_/g)];
    // As Avalanche Canada's codes ("possible_likely"), which winter.js turns into words.
    // From the "on" picture's own file name (info3_graph_very_likely_on-...), whatever order its attributes are in.
    const likely = [...b.matchAll(/info3_graph_([a-z_]+?)_on\b/g)].map((m) => (m[1] === "very_likely" ? "veryLikely" : m[1]));
    const sizes = [...b.matchAll(/info4_size_(\d+)_on/g)].map((m) => +m[1] / 10).sort((a, c) => a - c);
    return {
      type, aspects: [...new Set(hits.map((m) => m[2]))], elevations: [...new Set(hits.map((m) => (m[1] === "tl" ? "tln" : m[1])))],
      likelihood: likely.join("_"), size: sizes.length ? (sizes[0] === sizes.at(-1) ? `${sizes[0]}` : `${sizes[0]}-${sizes.at(-1)}`) : "",
      comment: textIn(b.slice(Math.max(0, b.lastIndexOf("info4_size")))).slice(0, 1200),
    };
  }).filter((p) => p.type);
  // The summaries (Avalanche, Snowpack, Weather) under the overview ("概要"): each card's heading and text.
  const summaries = {};
  if (overStart >= 0) {
    const over = html.slice(overStart, (html.indexOf("data-print", overStart) + 1 || html.length + 1) - 1);
    for (const m of over.matchAll(/<h2[^>]*>\s*(Avalanche|Snowpack|Weather)\s*<\/h2>([\s\S]*?)(?=<h2|$)/g)) {
      const t = textIn(m[2]);
      if (t) summaries[`${m[1].toLowerCase()}-summary`] = t.slice(0, 1500);
    }
  }
  // Confidence per band (Good / Fair / Low) with the forecaster's note, as written: "Alpine: Low. No recent observations."
  const confidence = [];
  for (const [band, label] of [["Alpine", "Alpine"], ["Treeline", "Treeline"], ["Below Treeline", "Below treeline"]]) {
    // Only inside this band's own row (to the next divider), so a band without a badge never takes the next one's.
    const at = html.search(new RegExp(`daisy-badge[^"]*font-semibold[^"]*">\\s*${band}\\s*</span>`));
    const row = at < 0 ? "" : ((r) => r.slice(0, (r.indexOf("daisy-divider") + 1 || r.length + 1) - 1))(html.slice(at, at + 4000));
    const m = new RegExp(`daisy-badge[^"]*font-semibold[^"]*">\\s*${band}\\s*</span>[\\s\\S]*?daisy-badge-soft">\\s*(Good|Fair|Low)\\s*</span>\\s*(?:<div[^>]*whitespace-pre-line[^>]*>([\\s\\S]*?)</div>)?`).exec(row);
    const note = english(clean(m && m[2])).replace(/([^.!?])$/, "$1.");
    if (m) confidence.push(`${label}: ${m[1]}.${note ? ` ${note}` : ""}`);
  }
  return { advice, problems, summaries, confidence: confidence.join(" ") };
}

async function get(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

// Every JAN area as an avalanche.json area: { id, name, rings, forecast } (forecast null when there's no bulletin today).
export async function buildJapanAvalanche({ log = console.log, dir = "", now = Date.now() } = {}) {
  const read = async (name, url) => {
    if (dir) { const f = `${dir}/${name}.html`; return existsSync(f) ? readFileSync(f, "utf8") : ""; }
    await sleep(1100);   // robots.txt crawl-delay
    return get(url);
  };
  const out = [];
  for (const [aid, name, pts] of JAN_AREAS) {
    const area = { id: `jan-${aid}`, name, rings: [ring(pts)], forecast: null };
    out.push(area);
    try {
      const top = parseList(await read(`list-${aid}`, `${BASE}/avalanche_informations?locale=en&area_id=${aid}`));
      if (!top) { log(`  JAN ${name}: no bulletins listed`); continue; }
      // The row must be this area's own: a list that ignored area_id would give every area another one's rating.
      const norm = (x) => String(x || "").toLowerCase().replace(/\(japan\)|[^a-z]/g, "");
      if (norm(top.area) !== norm(name)) { log(`  JAN ${name}: newest row is for "${top.area}", not this area: no rating`); continue; }
      const age = (now - Date.parse(top.issued)) / 36e5;
      if (age > KEEP_H) { log(`  JAN ${name}: last bulletin ${top.issued} (${Math.round(age / 24)} days ago), none today`); continue; }
      const url = `${BASE}/avalanche_informations/${top.id}?locale=en`;
      const b = parseBulletin(await read(`b-${top.id}`, url));
      const date = new Date(Date.parse(top.issued) + 9 * 36e5).toISOString().slice(0, 10);
      // The day it was written, not "Today": the file may be read a day or more later.
      const dayName = new Date(date + "T12:00Z").toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
      area.forecast = {
        id: `jan-${top.id}`, title: name.replace(/ \(Japan\)$/, ""), url: `${BASE}/avalanche_informations/${top.id}?locale=en`,
        owner: "Japan Avalanche Network", issued: top.issued, validUntil: new Date(Date.parse(top.issued) + 24 * 36e5).toISOString(), forecaster: "",
        highlights: "", confidence: b.confidence || "", summaries: b.summaries, advice: b.advice ? [b.advice] : [], current: true,
        days: [{ date, label: dayName, alp: top.alp, tln: top.tln, btl: top.btl }], problems: b.problems,
      };
      log(`  JAN ${name}: ${top.issued} alp ${top.alp} tl ${top.tln} btl ${top.btl}; ${b.problems.map((p) => `${p.type} ${p.elevations.join("")}/${p.aspects.join("")} ${p.likelihood} ${p.size}`).join("; ") || "no problems"}`);
    } catch (e) { area.failed = true; log(`  JAN ${name}: failed (${e.message})`); }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] || "";
  const areas = await buildJapanAvalanche({ dir, now: process.env.NOW ? Date.parse(process.env.NOW) : Date.now() });
  console.log(JSON.stringify(areas.map((a) => ({ name: a.name, forecast: a.forecast })), null, 1).slice(0, 6000));
}
