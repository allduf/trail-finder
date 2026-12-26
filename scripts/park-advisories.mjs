// Provincial park advisories for data/closures.json (scripts/build-closures.mjs), 2026-12-26: Alberta Parks' own list for
// every park in the province ("aa"; the Kananaskis trail reports are "ab"), and Nova Scotia Parks' ("ns").
// Only the reading of the pages is here, no network, so scripts/parkclosures/advisories.test.mjs can run it.
//
// Both governments' terms (checked 2026-12-26) allow copying for non-commercial use with the source named and the words
// not changed: titles and sentences are kept as written, each links to its page. A paid plan in the app needs their
// written OK first (alberta.ca/disclaimer, novascotia.ca/copyright). Sources left out because their terms, robots.txt or
// site refuse automated reading: Sépaq, Manitoba, New Brunswick, Yukon, PEI, Northwest Territories and the NCC (Gatineau Park).
//
// Each entry: { park, kind, title, desc, closed (the trail or park it names is closed), part (only a stretch of it),
// whole (the park itself is closed), shut (trails its text says are closed), tr (trails it names in its title, by their full name), rep (Kananaskis' trail
// report gives these trails' status too), date, upd, url }.

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m));
const text = (h) => decode(String(h || "").replace(/<(br|\/p|\/li|\/div|\/h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/[^\S\n]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);
const isoDay = (s) => { const t = Date.parse(`${s} 12:00 UTC`); return isNaN(t) ? null : new Date(t).toISOString().slice(0, 10); };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// About a trail, the way in, an animal or the whole park; not a campground's taps, washrooms or firewood.
const KEEP = /\btrails?\b|pathway|\bpaths?\b|bridge|boardwalk|switchbacks|island access|foot traffic|access road|\b(bear|cougar|wolf|coyote|elk|wildlife|flood\w*|erosion|hazards?)\b/i;
const SKIP = /washroom|shower|visitor cent|boat launch|\bcomfort|firewood|\bwater (services|shut|not|at)|\bstairs\b|storm pond|bridge material|winter operations|vegetation|algae|\bcabins?\b/i;
const CAMP = /camp(ground|ing|site)|group use/i, TRAIL = /\btrails?\b/i;
// Our cards state facts: a source's advice on how to travel is left out (project rule 2).
const ADVICE = /\bplease\b|use caution|with caution|be (aware|prepared|careful)|\bavoid\b|follow (the|all|any)|recommend|encouraged|consider|stay (on|out)|alternat|\bsafe(ty|ly)?\b|unsafe|for more information|\bdetour|\bmake (plenty|noise)|\bcarry\b|^keep\b|look and listen|keep your|caution is advised|travel in groups|apologi|need to know|see map|\b(is|are|remains?) open\b|\baccessible\b|not affected/i;
const says = (d) => d.split(/\n|(?<=[.!?])\s+(?=[A-Z0-9])/).map((s) => s.trim().replace(/^please be (advised|aware),? (that )?([a-z])/i, (m, a, b, c) => c.toUpperCase()).replace(/\s+([.,])/g, "$1"));
const facts = (d, n = 200) => { let out = ""; for (const x of says(d)) { if (x.length < 12 || ADVICE.test(x)) continue; if (out && out.length + x.length > n) break; out += (out ? " " : "") + x; } return clip(out, n); };
const PART = /\b(sections?|portions?|stretch|parts?) of\b|\bsome (walking )?trails\b|\btrails? (from|between)\b|remains? (open|accessible)|(is|are|still) (still )?(open|accessible)\b/i;
const base = (park) => park.replace(/\s+(Wildland )?(Provincial (Park|Recreation Area)|Natural Area|Ecological Reserve)$/i, "").trim();
// "Sheep Creek Provincial Recreation Area is closed for the 2026 season." The sentence that says the park itself is
// closed, or null. Not "Mitchell Lake Campground is closed".
function parkShut(park, d) {
  const re = new RegExp(`^${esc(base(park))}(\\s+(Wildland\\s+)?(Provincial (Park|Recreation Area)|PRA|PP))?\\s+(has transitioned to [\\w ]+ and )?(is |remains |will be )?(now |currently |temporarily |officially )*closed\\b(?! (to|for) (regular )?(camp|vehic|boat|swim))`, "i");
  return says(d).find((s) => re.test(s)) || null;
}
// The trails its text says are closed, one by one ("Pioneer Path trail is closed." in a partial closure's list), without
// the word trail; a stretch of one ("the trail between … is closed") isn't.
const shutTrails = (d) => says(d).map((s) => (s.match(/^(?:The )?((?:[A-Z][\w'’.]*|of|the|and)(?: (?:[A-Z][\w'’.]*|of|the))*) [Tt]rail (?:is|remains) (?:now |currently |temporarily )*closed\b(?! (?:from|between|at|near|beyond|past)\b)/) || [])[1]).filter(Boolean);

const AB = "https://www.albertaparks.ca", AB_LIST = AB + "/albertaparks-ca/plan-your-visit/know-before-you-go/advisories/";
export function albertaAdvisories(page, today = new Date().toISOString().slice(0, 10)) {
  const urls = new Map([...page.matchAll(/\{ id: (\d+), label: "[^"]*\| Advisory ?",[^}]*?url: "([^"]+)" \}/g)].map((m) => [m[1], AB + m[2]]));
  const out = []; let seen = 0;
  for (const group of page.split(/<span class="park-name[^>]*>/).slice(1)) {
    const park = text(group.slice(0, group.indexOf("</span>"))).replace(/\s*\(\d+\)$/, "");
    for (const x of group.split(/<div class="accordion-item pLocation">/).slice(1)) {
      seen++;
      const id = (x.match(/id="heading-\d+-(\d+)"/) || [])[1];
      const head = text((x.match(/<span class="flex-grow-1[^>]*>([\s\S]*?)<\/span>/) || [])[1]).replace(/\s+/g, " ");
      const kind = text((x.match(/<strong>([\s\S]*?)<\/strong>/) || [])[1]), name = head.slice(kind.length).replace(/^\s*[–-]\s*/, "").replace(/\s*[–-]\s*(proceed with|use) caution$/i, "").trim();
      if (!park || !kind || !name) continue;
      const field = (k) => (x.match(new RegExp(`<b>\\s*${k}:?\\s*</b>([\\s\\S]*?)</p>`)) || [])[1] || "";
      const eff = text(field("Effective Date")).replace(/\s+/g, " "), days = [...eff.matchAll(/[A-Z][a-z]+ \d{1,2}, \d{4}/g)].map((m) => isoDay(m[0]));
      if (days[1] && days[1] < today) continue;   // its own end date is past
      const upd = isoDay((text((x.match(/<b>\s*Updated:?\s*<\/b>([^<]*)/) || [])[1]).match(/[A-Z][a-z]+ \d{1,2}, \d{4}/) || [])[0]);
      const where = field("Where"), body = text((x.match(/<b>\s*Details:?\s*<\/b>([\s\S]*?)(?=<i class="fa fa-map"|<b>\s*Updated|$)/) || [])[1]);
      const whole = parkShut(park, body), full = `${kind} ${name}`;
      if (!whole && (SKIP.test(full) || !KEEP.test(full) || (CAMP.test(name) && !TRAIL.test(name)))) continue;
      // The trails its "Where" line names in full ("River Valley Trail, Wagon Trail"), when its title is about them.
      const tr = [...new Set(text(where).split(/\n|,/).map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => / (Trail|Loop|Pathway)$/.test(s) && new RegExp(`\\b${esc(s.replace(/ (Trail|Loop|Pathway)$/, ""))}\\b`, "i").test(name)))];
      const shut = shutTrails(body), closed = !!whole || (/closure/i.test(kind) && !/partial/i.test(kind));
      out.push({ park, kind, title: whole ? clip(whole, 200) : clip(`${kind} – ${name}`, 200), desc: whole ? "" : facts(body), closed, ...(whole ? { whole: true } : {}), ...(closed && !whole && PART.test(body) ? { part: true } : {}), ...(tr.length ? { tr } : {}), ...(shut.length ? { shut } : {}),
        ...(/\/trail-reports\/[a-z-]+\/[a-z]/.test(where) ? { rep: true } : {}), date: days[0] || null, ...(upd ? { upd } : {}), url: urls.get(id) || AB_LIST });
    }
  }
  return { seen, list: out };
}

const NS = "https://parks.novascotia.ca";
// Nova Scotia Parks dates nothing and names the park only in its words: park is a guess ("at Whycocomagh"), kept only
// when the park has a page of its own (slug), which build-closures.mjs asks for.
export const nsSlug = (park) => park.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export function novaScotiaAdvisories(page) {
  const out = []; let seen = 0;
  for (const m of page.matchAll(/<a href="(\/[a-z0-9-]+)">\s*<div class="advisory-teaser-wrapper[\s\S]*?field--name-title[^>]*>([\s\S]*?)<\/span>([\s\S]*?)<\/a>/g)) {
    seen++;
    const title = text(m[2]).replace(/\s+/g, " "), body = text((m[3].match(/field--name-body[^>]*>([\s\S]*)/) || [])[1]);
    const CAP = "([A-Z][\\w'’]+(?: (?:(?:and|of) )?[A-Z][\\w'’]+)*)", both = title + "\n" + body;
    const park = ((both.match(new RegExp(`${CAP} Provincial Park\\b(?!s)`)) || both.match(new RegExp(`\\bat ${CAP}(?= (?:is|are)\\b|\\n|\\.|$)`)) || [])[1] || "").replace(/^The /, "");
    if (!park) continue;
    const name = `${park} Provincial Park`, whole = parkShut(name, body);
    if (!whole && (SKIP.test(title) || !(TRAIL.test(title) || /bridge|boardwalk|flood|washout/i.test(title)))) continue;
    // "The unpaved trails … are closed" names no trail: listed, and never said of one trail.
    const shut = shutTrails(body), closed = !!whole || /\bclosed\b|closure/i.test(title);
    out.push({ park: name, slug: nsSlug(park), kind: "Advisory", title: clip(whole || title, 200), desc: whole ? "" : facts(body), closed, ...(whole ? { whole: true } : {}), ...(closed && !whole && PART.test(body) ? { part: true } : {}), ...(shut.length ? { shut } : {}), url: NS + m[1] });
  }
  return { seen, list: out };
}
export const LISTS = { aa: AB_LIST, ns: NS + "/advisories", nsPark: (slug) => `${NS}/park/${slug}` };
