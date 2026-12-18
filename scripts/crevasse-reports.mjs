// Crevasse reports (alex 2026-12-15, a spot between Brandywine Mountain and Mount Cayley: "Can we find a way to find
// report and add it to the area described or if there is the gps location show it on the map"; "Are we supposed to
// show reported crevasses?").
// No agency publishes a crevasse rating (glaciers.js), but people who were there write about crevasses, open slots,
// bergschrunds and snow bridges in two public report lists, both with the spot the reporter put on their map:
//  - Avalanche Canada's Mountain Information Network (riders' and guides' trip reports, /min/submissions);
//  - the ACMG's Mountain Conditions Report (mountain guides, its map page).
// This keeps the reports that mention them, from October 1 of last season on (glaciers change slowly: a slot seen last
// season is often still there; alex's spot had one from 2025-10-30), each at the reporter's own spot (never placed by
// a name in the text: the wrong glacier would be worse than none), with the sentence that mentions it in the
// reporter's words, the day, the source and a link to the full report. Never the reporter's name or account.
// Written to data/crevasse-reports.json by build-winter.mjs (ONLY=avy, every 2 hours): the last 31 days are read each
// time and merged into the last file; the whole window is read again once a week (a report taken down drops out).

// Words that name a crevasse or what goes with one (English, and Canadian French for Quebec reporters). A strong word
// counts alone; a weak one ("slots", "bridges", "sags") only with a second one, or with "glacier" or "icefield", in
// the same sentence.
const STRONG = /crevass|crevase|bergschrund|\bschrunds?\b|snow ?bridges?|rimayes?\b|ponts? de neige/i;   // wording-ok: the reporters' words, matched
const WEAK = /\bslots\b|\bbridges\b|\bsags?\b|\bsagging\b/gi;
const ICE = /glacier|icefield|ice field/i;
// Not about a glacier's crevasses: a snow bridge over a creek or a road, a slot canyon, a sagging cornice, cracks "like"
// crevasses, a rescue practice.
const ELSEWHERE = /\b(creeks?|streams?|rivers?|brooks?|roads?|canyons?|cornices?|lakes?|trails?|ruisseaux?|rivi[eè]res?|chemins?)\b/i;
const NOT_ONE = /crevass\w*[- ]like|like a (shallow )?crevasse|resembl|crevasse rescue|rescue (practi|skills|course)/i;
// A sentence that says there were none ("no visible sags", "didn't find any crevasses") is not a report of one: it is
// never shown as one (an all-clear the app must not give). Those words are taken out before the sentence is looked at.
const NONE = /\b(no|minimal|not? (see|note|find|notice|observe)d?( any)?|didn.t (see|find|notice|note|come across)( any)?|did not (see|find|notice|note|come across)( any)?|without( any)?|nor)\b(\s+(visible|obvious|open|hidden|extensive|significant|major|large|real|apparent|any))*\s+(sags?|sagging|crevass\w*|bergschrunds?|schrunds?|slots?|holes?)(\s+(or|and|nor)\s+(visible\s+|obvious\s+|open\s+)?(sags?|crevass\w*|bergschrunds?|schrunds?|slots?|holes?))*/gi;
// A sentence that reassures ("easy to avoid these crevasses", "well bridged", "bomber", "didn't need to take the skis
// off") reads as an all-clear on the map: never quoted (Skiing bug hunt 2026-12-17, N7). A report left with no other
// sentence about a crevasse is not shown (the Glaciers layer already says crevasses are possible on every glacier).
const REASSURE = /\b(easy|easily|simple) to (avoid|see|spot|get around|navigate|manage|stay away)|\bwell[- ](bridged|filled|covered)|\bbomber\b|\bsolid (snow ?)?bridges?|\bgood (snow ?)?bridges?|\bbridges? (everywhere|were good|was good|held|are good|is good)|\b(didn.t|did not|no) need to\b|\bmanageable\b|\beasy travel\b|\bno (problems?|issues?|trouble)\b|\bnot an issue\b|\bnothing (major|serious)\b/i;   // wording-ok: matched to keep them out
// The sentences of a text (a line break ends one too; some older reports have the two characters "\n" for one).
const sentences = (t) => String(t || "").replace(/\\n/g, "\n").replace(/\r/g, "").split(/(?<=[.!?])\s+|\n+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
// Whether a sentence reports a crevasse (or a sag, a slot, a snow bridge on a glacier).
export function mentionsCrevasse(s) {
  let t = String(s || "");
  const none = t.replace(NONE, " ");
  // Once "none" is taken out, "the crevasse band" left over is only a place's name, not a crevasse seen (2026-12-16 hunt
  // H3: "Didn't find any crevasses as we wandered around a bit in the lower crevasse band" was shown as a report).
  // Only when the "none" itself was about crevasses ("No sags yet, but the upper crevasse band is wide open" stays).
  t = (t.match(NONE) || []).some((x) => /crevass/i.test(x)) ? none.replace(/\bcrevass?e bands?\b/gi, " ") : none;
  if (NOT_ONE.test(t) || REASSURE.test(t)) return false;
  const strong = STRONG.test(t), weak = new Set((t.match(WEAK) || []).map((w) => w.toLowerCase().replace(/(s|ging)$/, "")));
  if (!strong && !(weak.size >= 2 || (weak.size && ICE.test(t)))) return false;
  // A snow bridge or a sag by a creek, a road or a cornice is not a glacier's, unless the sentence names one.
  if (ELSEWHERE.test(t) && !/crevass|crevase|bergschrund|\bschrund|glacier|icefield|rimaye/i.test(t)) return false;
  return true;
}
// The sentences of a report that mention a crevasse, in its own words (at most 2, about 280 characters).
export function crevasseQuote(texts) {
  const out = [];
  for (const s of texts.flatMap(sentences)) {
    if (mentionsCrevasse(s) && !out.includes(s)) out.push(s);
    if (out.length >= 2) break;
  }
  if (!out.length) return "";
  const q = out.join(" ");
  return q.length > 280 ? q.slice(0, 277).replace(/\s+\S*$/, "") + "…" : q;
}
// Canada only (Avalanche Canada's network has a few reports from the United States): the box, less the states south
// of 49° east of Vancouver.
const inCanada = (la, lo) => la >= 48.2 && la <= 84 && lo >= -141.1 && lo <= -52 && !(la < 49 && lo > -123.2 && lo < -95);
const day = (d) => d.toISOString().slice(0, 10);
const round = (x) => Math.round(x * 1e5) / 1e5;
// October 1 of last season (in December 2026: 2025-10-01).
export function windowStart(now) {
  const y = now.getUTCFullYear() - (now.getUTCMonth() >= 9 ? 1 : 2);
  return `${y}-10-01`;
}

// h: the helpers build-winter.mjs reads Avalanche Canada's reports with ({ getJson, log, sleep, minLatLon, isTrip,
// minObs, flatText, text, val, apis }); old: the last data/crevasse-reports.json.
export async function buildCrevasses(h, old, now = new Date()) {
  const from = windowStart(now);
  // At most 6 minutes (the job's grooming reports come after it): a read cut short keeps the last file's reports.
  const deadline = Date.now() + (h.maxMs || 6 * 60e3);
  let full = !old || old.from !== from || !old.fullAt || now - Date.parse(old.fullAt) > 7 * 86400e3;
  const start = full ? new Date(`${from}T00:00:00Z`) : new Date(now - 31 * 86400e3);
  const found = new Map(), read = new Set(), seen = new Set();
  let minOk = 0, cut = false;
  // Avalanche Canada: 31 days at most per ask.
  for (let a = start; a < now; a = new Date(+a + 30 * 86400e3)) {
    if (Date.now() > deadline) { cut = true; break; }
    const b = new Date(Math.min(+a + 30 * 86400e3, +now));
    let list = null;
    for (const base of h.apis) {
      try { list = h.findList(await h.getJson(`${base}/min/submissions?fromdate=${day(a)}&todate=${day(b)}`)); if (Array.isArray(list)) break; } catch {}
    }
    if (!Array.isArray(list)) throw new Error(`no answer for ${day(a)} to ${day(b)}`);
    minOk++;
    for (const s of list) {
      const id = String(s.submissionID || s.subid || s.id || s.submissionId || "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      read.add(`min:${id}`);
      const [lat, lon] = h.minLatLon(s);
      if (!isFinite(lat) || !isFinite(lon) || !inCanada(lat, lon)) continue;
      const trip = h.isTrip(s);
      const caps = (Array.isArray(s.images) ? s.images : []).map((i) => i && i.caption).filter(Boolean);
      const texts = [h.text(s.title || ""), ...(trip ? [String(s.comments || "")] : h.flatText(h.minObs(s)).map(h.text)), ...caps.map(String)];
      const quote = crevasseQuote(texts);
      if (!quote) continue;
      const d = trip ? String(h.val(s.date)).slice(0, 10) : String(h.val(s.datetime || s.dateTime || s.date || "")).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < from) continue;
      found.set(`min:${id}`, { id: `min:${id}`, src: "min", lat: round(lat), lon: round(lon), date: d, title: h.text(s.title || "").slice(0, 100), quote,
        url: `https://avalanche.ca/mountain-information-network/submissions/${encodeURIComponent(id)}` });
    }
    await h.sleep(800);
  }
  if (cut) full = false;
  // The ACMG's Mountain Conditions Report: its map page lists the current reports (spot, title, day); each page has the
  // text. A page read in an earlier run isn't read again (at most 25 new ones a run).
  const had = new Set((old && Array.isArray(old.reports) ? old.reports : []).map((r) => r.id).concat(old && Array.isArray(old.mcrRead) ? old.mcrRead : []));
  const mcrRead = [];
  let mcrOk = false;
  try {
    const page = await getText("https://mountainconditions.ca/reports/map");
    let n = 0;
    for (const f of mcrFeatures(page)) {
      if (!inCanada(f.lat, f.lon) || !f.date || f.date < from) continue;
      const id = `mcr:${f.path}`;
      mcrRead.push(id);
      if (had.has(id) || n >= 25 || Date.now() > deadline) continue;
      n++;
      let body = "";
      try { body = mcrBody(await getText(`https://mountainconditions.ca${f.path}`)); } catch (e) { h.log(`    ${f.path}: ${e.message}`); mcrRead.pop(); continue; }
      read.add(id);
      const quote = crevasseQuote([f.title, body]);
      if (quote) found.set(id, { id, src: "mcr", lat: round(f.lat), lon: round(f.lon), date: f.date, title: f.title.slice(0, 100), quote, url: `https://mountainconditions.ca${f.path}` });
      await h.sleep(500);
    }
    mcrOk = true;
  } catch (e) { h.log(`  Mountain Conditions Report: ${e.message}; its reports kept from the last file`); }
  // The last file's reports stay (inside the window), less any read again now (an edited report that no longer
  // mentions a crevasse drops out) and, after a whole read of Avalanche Canada's, its ones not there any more. The
  // ACMG's stay when its map no longer lists them (it shows only recent ones).
  const keep = (old && Array.isArray(old.reports) ? old.reports : []).filter((r) => r && r.date >= from && !read.has(r.id) && !found.has(r.id) && (!full || r.src === "mcr"));
  // Each kept quote cut again to the sentences today's rules keep (a reassuring one drops out, N7 2026-12-17).
  const reports = dedupe([...keep, ...found.values()].map((r) => ({ ...r, quote: crevasseQuote([r.quote]) })).filter((r) => r.quote));
  h.log(`  crevasse reports: ${reports.length} (${found.size} read now, ${minOk} Avalanche Canada reads${full ? ", whole window" : cut ? ", cut short at the time limit" : ""}${mcrOk ? ", ACMG read" : ""})`);
  return { from, fullAt: full ? now.toISOString().slice(0, 19) + "Z" : (old && old.fullAt) || "", mcrRead: mcrOk ? mcrRead : (old && old.mcrRead) || [], reports };
}

// Newest first, each report once: the same words at the same spot sent twice, on two days or under two ids (2026-12-16
// hunt M1: "Powder Snow Skiing over 2500m" on October 12 and 13 made two pins on one spot), keep the newest. The last
// file's reports go through mentionsCrevasse again too (above), so a sentence a newer rule leaves out drops at once.
export function dedupe(list) {
  const out = [], seen = new Set();
  for (const r of [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? -1 : 1))) {
    const twin = `${round(r.lat)}|${round(r.lon)}|${r.quote}`;
    if (seen.has(twin)) continue;
    seen.add(twin);
    out.push(r);
  }
  return out;
}

async function getText(url) {
  const res = await fetch(url, { headers: { "User-Agent": "trail-finder winter data (https://github.com/allduf/trail-finder)" }, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}
const unHtml = (s) => String(s || "").replace(/<(br|\/p|\/li|\/div)\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#0?39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
  .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
// The map page's reports, from its settings (Drupal.settings: { lat, lon, popup }): the popup holds the report's link,
// its title and its day ("Dec 9, 2026"); the guide's name in it is never kept.
export function mcrFeatures(page) {
  const out = [];
  const re = /"lat":(-?[\d.]+),"lon":(-?[\d.]+),"feature_id":"?\d*"?,"popup":"((?:[^"\\]|\\.)*)"/g;
  for (let m; (m = re.exec(page));) {
    let pop;
    try { pop = JSON.parse(`"${m[3]}"`); } catch { continue; }
    const path = (/href="(\/reports\/[^"#?]+)"/.exec(pop) || [])[1];
    if (!path) continue;
    const title = unHtml((/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(pop) || [])[1] || "");
    const dm = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2}), (\d{4})\b/.exec(unHtml((/class="submitted--date"[^>]*>([\s\S]*?)<\/p>/.exec(pop) || [])[1] || ""));
    const date = dm ? `${dm[3]}-${String(MONTHS[dm[1].toLowerCase()]).padStart(2, "0")}-${dm[2].padStart(2, "0")}` : "";
    out.push({ lat: +m[1], lon: +m[2], path, title, date });
  }
  return out;
}
// A report page's own text (its body field).
export function mcrBody(page) {
  const m = /<div class="field field-name-body[\s\S]*?<div class="field-item[^"]*">([\s\S]*?)<\/div>/.exec(page);
  return m ? unHtml(m[1]) : "";
}
