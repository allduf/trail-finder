// Road notes job (run by .github/workflows/road-notes.yml every 2 hours), for Adventure moto.
//
// Some back roads have a local site that posts how the road is going, more often than any official source. alex
// (2026-12-08): "keep looking at that website to update the hurley fsr in pemberton". This reads each site's RSS feed
// and keeps its newest posts: title, date, link and a short quote (the post's first lines, without thank-you lines,
// "click here" lines, paragraphs that are only a link, or the site's standard winter-driving paragraph; a post with
// nothing left keeps its title). The app shows the newest one with the site's name and date, "may be out of date", on the road's card, the ADV route's card and Plan a route's closure check (road-reports.js).
// It never changes the route by itself.
//
// Writes road-notes.json to the Supabase Storage bucket "live" (public), so the app reads a new post within minutes of
// the run, with no website publish; also to data/road-notes.json for testing.
//   { v, built, roads: [{ id, name, re, routes, box, src, url, read, posts: [{ t, d, u, x }] }] }
// re: matched (case-insensitive) against the road names of a route or a tapped road. routes: ADV route ids (moto-routes.json)
// whose card shows it. box: [s, w, n, e] the road lies in. read: when the feed was last read fine.
//
// Run: node scripts/build-road-notes.mjs   (Node 18 or newer, no packages)
//   SUPABASE_SECRET_KEY=...   upload (without it the file is only written locally)   UPLOAD_AS=name.json   test name

import { writeFileSync, mkdirSync } from "node:fs";

const SUPABASE_URL = "https://fohdmserpbkurcvcrbbb.supabase.co";
const LIVE = `${SUPABASE_URL}/storage/v1/object/public/live/road-notes.json`;
const KEY = process.env.SUPABASE_SECRET_KEY;
const UA = "trail-finder road notes (https://github.com/allduf/trail-finder)";
const ROADS = [
  { id: "hurley", name: "Hurley River FSR (Pemberton to Gold Bridge)", re: "hurley", routes: ["bc-hurley"], box: [50.3, -123.0, 50.9, -122.7],
    src: "ISurvivedTheHurley.com", url: "https://isurvivedthehurley.com/?cat=3", feed: "https://isurvivedthehurley.com/?cat=3&feed=rss2",
    // The paragraph the site adds to its winter posts (what to carry, how to drive) and its shop line: not a report of the road.
    skip: /^if you choose to drive|be prepared to experience|survival\/safety kit|^support this website/i },
];
const KEEP = 3, QUOTE = 300;

async function get(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(30000) });
      if (r.ok) return r.text();
      console.log(`${url}: HTTP ${r.status}`);
    } catch (e) { console.log(`${url}: ${e.message}`); }
    if (i < 2) await new Promise((ok) => setTimeout(ok, 3000 * (i + 1)));
  }
  return null;
}

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—" };
const decode = (s) => String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m);
const cdata = (s) => String(s || "").replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1");
const tag = (xml, t) => { const m = xml.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? cdata(m[1]) : ""; };
const text = (html) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

// The post's own report: its paragraphs, without the ones that only thank someone, link elsewhere or are the site's
// standard advice, and without thank-you sentences (they name the people who sent it in).
function quoteOf(html, skip) {
  const paras = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => m[1]);
  if (!paras.length) paras.push(html);
  const keep = [];
  for (const p of paras) {
    // A paragraph that's only a link (a photo, "see Facebook") is skipped; a report that links somewhere (a closure post
    // pointing to DriveBC) keeps its words, or the newest post would be dropped and an older one shown as the latest.
    if (/<a\s/i.test(p) && !text(p.replace(/<a\s[\s\S]*?<\/a>/gi, ""))) continue;
    let t = text(p);
    if (!t || skip.test(t)) continue;
    t = t.split(/(?<=[.!?])\s+/).filter((s) => !/^(thanks|thank you|big thanks|many thanks|click here|read more)\b/i.test(s)).join(" ").trim();
    if (t) keep.push(t);
  }
  let q = keep.join(" ");
  if (q.length > QUOTE) {
    const cut = q.slice(0, QUOTE), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    q = end > 80 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, "") + "…";
  }
  return q;
}

function postsOf(xml, skip) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const it = m[1], d = Date.parse(tag(it, "pubDate"));
    return { t: text(tag(it, "title")).slice(0, 120), d: isFinite(d) ? new Date(d).toISOString() : null, u: text(tag(it, "link")), x: quoteOf(tag(it, "content:encoded") || tag(it, "description"), skip) };
  }).filter((p) => p.d && /^https:\/\//.test(p.u) && (p.x || p.t)).sort((a, b) => Date.parse(b.d) - Date.parse(a.d)).slice(0, KEEP);
}

// The last good file: a road whose feed can't be read this time keeps its last posts.
const last = await fetch(LIVE, { signal: AbortSignal.timeout(15000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const roads = [], failed = [];
for (const r of ROADS) {
  const xml = await get(r.feed), posts = xml ? postsOf(xml, r.skip) : [];
  const { feed, skip, ...out } = r;
  if (posts.length) { roads.push({ ...out, read: new Date().toISOString(), posts }); console.log(`${r.id}: ${posts.length} posts, newest ${posts[0].d.slice(0, 10)} "${posts[0].t}": ${posts[0].x}`); continue; }
  failed.push(r.id);
  const old = last && (last.roads || []).find((x) => x.id === r.id);
  if (old) roads.push({ ...out, read: old.read, posts: old.posts });
  console.log(`${r.id}: couldn't read the feed${old ? " (the last posts stay)" : ""}`);
}
const body = JSON.stringify({ v: 1, built: new Date().toISOString(), roads });
mkdirSync(new URL("../data/", import.meta.url), { recursive: true });
writeFileSync(new URL("../data/road-notes.json", import.meta.url), body);
if (failed.length === ROADS.length) { console.log("No feed read: not uploading (the last good file stays)."); process.exit(1); }

if (!KEY) { console.log("No SUPABASE_SECRET_KEY: not uploaded."); process.exit(0); }
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const name = process.env.UPLOAD_AS || "road-notes.json";
const up = await fetch(`${SUPABASE_URL}/storage/v1/object/live/${name}`, { method: "POST",
  headers: { ...headers, "Content-Type": "application/json", "x-upsert": "true", "cache-control": "max-age=300" }, body });
if (!up.ok) throw new Error(`Upload: HTTP ${up.status} ${await up.text()}`);
console.log(`Uploaded: ${SUPABASE_URL}/storage/v1/object/public/live/${name}`);
