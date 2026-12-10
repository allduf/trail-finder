// Niseko Avalanche Info (niseko.nadare.info, Niseko Avalanche Institute): the daily report the Niseko Rules name as Niseko's
// official avalanche information, in Japanese and English, from about mid-December to the end of March. It gives no danger
// rating, only text (weather at the resorts' stations, what the slopes are doing, whether the summit gates may open), so the
// app shows its English paragraphs as written, with the report's number, date and a link (alex 2026-12-10: "the best and
// safest data possible" for a trip to Japan). Read through the site's WordPress API (robots.txt allows it). Used by
// scripts/build-winter.mjs (avy run): the newest report goes on the SW Hokkaido area as "local". Run alone to print it:
//   node scripts/niseko-avalanche.mjs [saved posts.json]
import { readFileSync } from "node:fs";

const API = "https://niseko.nadare.info/wp-json/wp/v2/posts?per_page=3&_fields=id,date_gmt,title,link,content";
const UA = "trail-finder winter data (https://github.com/allduf/trail-finder)";
// A report older than this is last season's or the season hasn't started: none.
const KEEP_H = 96;
// The Niseko Annupuri range the reports are about (Moiwa, Annupuri, Niseko Village, Grand Hirafu, Hanazono).
export const NISEKO_RING = [[42.94, 140.52], [42.94, 140.80], [42.78, 140.80], [42.78, 140.52]];
const JA = /[぀-ヿ一-龯]/g;
const clean = (s) => String(s || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#8217;|&rsquo;|&#39;/g, "'")
  .replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&#8211;|&#8212;/g, "-").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&#\d+;/g, " ").replace(/\s+/g, " ").trim();

// Long reports end at the last sentence that fits, with "…" so it shows it was cut (the link has the rest).
const cut = (t, n) => (t.length <= n ? t : t.slice(0, Math.max(t.lastIndexOf(". ", n), t.lastIndexOf("\n\n", n), n / 2) + 1).trim() + " …");

export function parsePost(p, now = Date.now()) {
  if (!p || !p.content) return null;
  const issued = new Date(String(p.date_gmt || "") + "Z");
  if (!(issued > 0) || (now - issued) / 36e5 > KEEP_H) return null;
  // English paragraphs only (the Japanese ones are the same report in Japanese).
  const en = [...String(p.content.rendered || "").matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => clean(m[1]))
    .filter((t) => t.length > 3 && (t.match(JA) || []).length < t.length * 0.1);
  if (!en.length) return null;
  // Only a numbered report ("Niseko Avalanche Info No.115"), never another post (a notice, the season's start).
  const no = (/Avalanche Info No\.\s*(\d+)/i.exec(clean(p.title && p.title.rendered)) || [])[1];
  if (!no) return null;
  return { owner: "Niseko Avalanche Institute", title: "Niseko Avalanche Info", no, issued: issued.toISOString(),
    url: /^https:\/\/niseko\.nadare\.info\//.test(p.link || "") ? p.link : "https://niseko.nadare.info/", text: cut(en.join("\n\n"), 3000) };
}

export async function buildNisekoAvalanche({ log = console.log, file = "", now = Date.now() } = {}) {
  try {
    const posts = file ? JSON.parse(readFileSync(file, "utf8")) : await (await fetch(API, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) })).json();
    const r = (Array.isArray(posts) ? posts : []).map((p) => parsePost(p, now)).find(Boolean) || null;
    log(r ? `  Niseko Avalanche Info No. ${r.no}: ${r.issued}` : "  Niseko Avalanche Info: no report in the last 4 days");
    return r && { ...r, ring: [...NISEKO_RING, NISEKO_RING[0]].flatMap(([a, b]) => [a, b]) };
  } catch (e) { log(`  Niseko Avalanche Info failed (${e.message})`); return null; }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify(await buildNisekoAvalanche({ file: process.argv[2] || "", now: process.env.NOW ? Date.parse(process.env.NOW) : Date.now() }), null, 1));
}
