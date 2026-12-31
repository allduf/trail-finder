// The Japan Avalanche Network's daily avalanche danger ratings (nadare.jp, in English), as data/avalanche.json areas, so
// Skiing in Japan shows the danger by band, as Avalanche Canada's (alex 2026-10-30: three weeks in Hakuba and Hokkaido this
// winter). Used by scripts/build-winter.mjs (avy run); can be run alone to print what it reads:
//   node scripts/japan-avalanche.mjs [html folder]   (a folder of saved pages reads those instead of the website)
// JAN's own rules for apps (https://nadare.jp/snow/avalanche_information.html, read 2026-12-31): only the danger ratings
// may be shown (none of the bulletin's text or problems), by band, with when it came out and a link to the bulletin beside
// them, until 10 p.m. in Japan the day it came out; after that not shown and not stored. alex 2026-12-31: "Ratings and link
// only". So the bulletin's own page is not read here at all: the list gives each bulletin's rating by band (img alt
// "Considerable"...). robots.txt allows reading it (use=reference, crawl-delay 1).
import { readFileSync, existsSync } from "node:fs";

const BASE = "https://data.nadare.jp";
const UA = "trail-finder winter data (https://github.com/allduf/trail-finder)";
// [JAN area id, name shown, outline as [lat, lon]...]. The outlines follow the area maps JAN publishes on that page (put on
// the map from their peaks and roads, within about 0.5 km), and the treeline heights in ski-terrain.js are the page's own.
// Until 2026-12-31 they were hand-drawn boxes: Furano and Asahidake read "no bulletin" though both are in Central Hokkaido,
// and Hakuba's valley floor had a rating JAN doesn't give it.
// JAN's own maps share a little ground (Hakuba with Myoko about 7 km², with Tateyama about 1 km²): the first in this list is used.
// The name is JAN's own list text: buildJapanAvalanche keeps a bulletin only when the two match (jan-test checks it).
export const JAN_AREAS = [
  [2, "Hakuba (Japan)", [[36.8995, 137.7924], [36.868, 137.9851], [36.8335, 137.9851], [36.7587, 137.8486], [36.5027, 137.7909], [36.5039, 137.6369], [36.651, 137.6902], [36.8511, 137.6909]]],
  [3, "Myoko (Japan)", [[37.0435, 138.0008], [37.0446, 138.1916], [36.9668, 138.1573], [36.8476, 138.1654], [36.8449, 138.0237], [36.8717, 137.9162], [36.977, 137.9081], [36.9781, 137.9773]]],
  [4, "Kagura Tanigawa Hotaka (Japan)", [[36.9767, 138.7818], [36.9773, 138.899], [36.8577, 139.0081], [36.8615, 139.2014], [36.7493, 139.2028], [36.7245, 139.1071], [36.7282, 138.6228], [36.8873, 138.6201]]],
  [1, "Tateyama (Japan)", [[36.6639, 137.6114], [36.6475, 137.6902], [36.5027, 137.6369], [36.5033, 137.5362], [36.6135, 137.5384]]],
  [7, "Central Hokkaido (Japan)", [[43.7043, 142.7901], [43.7285, 142.8293], [43.7334, 142.8684], [43.7205, 142.9187], [43.6922, 142.969], [43.6518, 143.0081], [43.6113, 143.0417], [43.5643, 143.0808],
    [43.5384, 143.0305], [43.506, 142.969], [43.4573, 142.9019], [43.4208, 142.846], [43.3842, 142.779], [43.3599, 142.7342], [43.3355, 142.6672], [43.3192, 142.6001], [43.2948, 142.533], [43.2688, 142.466],
    [43.2338, 142.3989], [43.2093, 142.343], [43.2036, 142.2927], [43.2052, 142.2446], [43.246, 142.2312], [43.2785, 142.2144], [43.3273, 142.2178], [43.3558, 142.2368], [43.3883, 142.2871], [43.407, 142.343],
    [43.4208, 142.4101], [43.4354, 142.4883], [43.4468, 142.5666], [43.4638, 142.6336], [43.4881, 142.6895], [43.5222, 142.7342], [43.5627, 142.7566], [43.6113, 142.779], [43.6598, 142.7823]]],
  [6, "SW Hokkaido (Japan)", [[42.9675, 140.6042], [42.9514, 140.7682], [43.0869, 140.9638], [43.088, 141.0832], [42.9144, 141.0862], [42.6892, 140.9887], [42.6892, 140.8862], [42.8575, 140.5119]]],
];
const LEVEL = { low: 1, moderate: 2, considerable: 3, high: 4, extreme: 5 };
// When a bulletin's ratings end: 10 p.m. in Japan the day it came out (JAN's rule, above).
export const janEnds = (issued) => new Date(Date.parse(new Date(Date.parse(issued) + 9 * 36e5).toISOString().slice(0, 10) + "T22:00:00+09:00")).toISOString();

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

async function get(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

// Every JAN area as an avalanche.json area: { id, name, rings, forecast } (forecast null when there's no rating now).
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
      // Past its end: no rating. When it ended stays, so an alert's last level waits for the morning's (notify.js).
      const until = janEnds(top.issued);
      if (now >= Date.parse(until)) { area.ended = until; log(`  JAN ${name}: last bulletin ${top.issued}, ended ${until}`); continue; }
      const date = new Date(Date.parse(top.issued) + 9 * 36e5).toISOString().slice(0, 10);
      // The day it was written, not "Today": the file may be read later.
      const dayName = new Date(date + "T12:00Z").toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
      area.forecast = {
        id: `jan-${top.id}`, title: name.replace(/ \(Japan\)$/, ""), url: `${BASE}/avalanche_informations/${top.id}?locale=en`,
        owner: "Japan Avalanche Network", issued: top.issued, validUntil: until, forecaster: "",
        highlights: "", confidence: "", summaries: {}, advice: [], current: true,
        days: [{ date, label: dayName, alp: top.alp, tln: top.tln, btl: top.btl }], problems: [],
      };
      log(`  JAN ${name}: ${top.issued} alp ${top.alp} tl ${top.tln} btl ${top.btl}`);
    } catch (e) { area.failed = true; log(`  JAN ${name}: failed (${e.message})`); }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2] || "";
  const areas = await buildJapanAvalanche({ dir, now: process.env.NOW ? Date.parse(process.env.NOW) : Date.now() });
  console.log(JSON.stringify(areas.map((a) => ({ name: a.name, forecast: a.forecast })), null, 1).slice(0, 6000));
}
