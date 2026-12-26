// Closures and warnings (alex, 2026-10-24: "closures and warnings from clubs and land managers shown on the map").
// What the land managers say, from the nightly data/closures.json (scripts/build-closures.mjs):
//  - Alberta Parks trail reports (Kananaskis, Bragg Creek, Canmore): each trail's status (Open, Closed, Partially closed,
//    Warning), its warning, and whether e-bikes are allowed on it, plus each area's conditions and closures.
//  - Alberta Parks' advisories for every park, Ontario Parks' alerts and Nova Scotia Parks' advisories (PROV below).
//  - BC Parks advisories (trail closures, wildlife, washouts, bridges, hazards) for the park, at the park's middle.
//  - Parks Canada bulletins (area closures, bear warnings, cycling restrictions) for Banff, Yoho, Kootenay, Mount Revelstoke
//    and Glacier.
// And what the map and riders say: closures mapped on the trail (access or bicycle conditional rules, seasonal, disused),
// Whistler's alpine network closing for the winter, and rider reports of a closed trail or trees down (reports.js).
// Shown in the trail details (index.html calls tfClosures.show(trail) into #closures), on the map with the
// "🚧 Closures and warnings" layer, and in Where to ride today (status.js calls tfClosures.near).
(() => {
  "use strict";
  const T = window.tfToday, map = window.tfLeaflet, btn = document.getElementById("closeBtn");
  if (!T || !map || !window.L) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const kmTo = (a, b) => Math.hypot((a[1] - b[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180), (a[0] - b[0]) * 110.57);
  // Trail names compared as sets of words: "Crystal Line - West" is "West Crystal Line Trail".
  const words = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/['’`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !/^(trail|trails|the|singletrack)$/.test(w));
  const nameKey = (s) => words(s).sort().join(" ");
  const ALBERTA = (ll) => ll[0] > 50.3 && ll[0] < 51.5 && ll[1] > -116.2 && ll[1] < -113.8;
  // Each national park's middle (for its pin on the map).
  const PC_PIN = { "Banff National Park": [51.178, -115.571], "Yoho National Park": [51.396, -116.49], "Kootenay National Park": [50.65, -116.04],
    "Mount Revelstoke National Park": [51.05, -118.15], "Glacier National Park": [51.30, -117.52] };
  // Every national park with bulletins: the pins above, or the park's middle saved with its bulletins (the parks from
  // Pacific Rim to Gros Morne, scripts/build-closures.mjs).
  const pcPins = () => { const m = new Map(Object.entries(PC_PIN)); ((data && data.pc) || []).forEach((b) => { if (!m.has(b.park) && b.c) m.set(b.park, b.c); }); return [...m]; };
  // The national park a spot is in: from the park outlines (ebike.js), else the nearest park middle within 20 km, but
  // never a park that has an outline (its middle's own outline answers): Mount Swansea, Invermere, is 17 km from
  // Kootenay's middle and outside the park, and its trail cards listed the park's closures (MTB bug hunt M16, 2026-12-16).
  const pcParkAt = (ll) => {
    const at = window.tfEbike && window.tfEbike.areaAt, p = at && at(ll[0], ll[1]);
    if (p && /National/.test(p)) return p;
    let best = null, d = 20;
    // within about 1.5 km of an outlined park's edge (the outlines are simplified) still counts as the park
    const edge = (park) => [0, 45, 90, 135, 180, 225, 270, 315].some((a) => { const r = a * Math.PI / 180;
      return at(ll[0] + 1.5 * Math.cos(r) / 110.57, ll[1] + 1.5 * Math.sin(r) / (111.32 * Math.cos(ll[0] * Math.PI / 180))) === park; });
    pcPins().forEach(([park, c]) => { const k = kmTo(c, ll); if (k < d && (!(at && at(c[0], c[1]) === park) || edge(park))) { d = k; best = park; } });
    return best || p;
  };
  // The provinces' own park notices: Ontario Parks alerts, Alberta Parks advisories for every park (the Kananaskis trail
  // reports are data.ab) and Nova Scotia Parks advisories (2026-12-26). k: the list in the file, at: when it was read.
  const PROV = [
    { k: "on", at: "onAt", src: "Ontario Parks", list: "Ontario Parks alerts", url: "https://www.ontarioparks.ca/alerts" },
    { k: "aa", at: "aaAt", src: "Alberta Parks", list: "Alberta Parks advisories", url: "https://www.albertaparks.ca/albertaparks-ca/plan-your-visit/know-before-you-go/advisories/" },
    { k: "ns", at: "nsAt", src: "Nova Scotia Parks", list: "Nova Scotia Parks advisories", url: "https://parks.novascotia.ca/advisories" }];
  // Grouped by park; one with no spot on the map, or no one park ("wide": Kananaskis Country), has no pin.
  const provParks = () => PROV.flatMap((P) => { const m = new Map(); ((data && data[P.k]) || []).forEach((a) => { if (!a.c || a.wide) return; if (!m.has(a.park)) m.set(a.park, { P, park: a.park, c: a.c, list: [] }); m.get(a.park).list.push(a); }); return [...m.values()]; });
  const inKananaskis = (ll) => ll[0] > 50.05 && ll[0] < 51.4 && ll[1] > -115.8 && ll[1] < -114.2;
  const provShut = (a) => (!!a.closed || !!(a.shut && a.shut.length)) && !(a.date && Date.parse(a.date + "T00:00:00") > Date.now());   // one that starts later isn't closed yet
  // By calendar day (MTB bug hunt L4): a notice from 11 PM yesterday reads "yesterday" the next morning. A bare date
  // (BC Parks, Parks Canada) is that local day, not UTC midnight (yesterday evening in Canada).
  const ago = (d) => { if (!d) return ""; const a = new Date(/^\d{4}-\d\d-\d\d$/.test(d) ? d + "T00:00" : d), b = new Date(); if (isNaN(a)) return ""; a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); const n = Math.max(0, Math.round((b - a) / 864e5)); return n < 1 ? "today" : n === 1 ? "yesterday" : n < 60 ? `${n} days ago` : new Date(d).toLocaleDateString(undefined, { month: "short", year: "numeric" }); };

  // A notice's own date in the page's language ("Dec 10", "Sep 2, 2025"), and when our list last read an agency's page
  // (the file's abAt / bcAt / pcAt / onAt stamps) for an agency that dates nothing (MTB bug hunt pass 5, 2026-12-18, B6:
  // a 2017 Parks Canada bulletin read like last week's).
  const day = (d) => { if (!d) return ""; const a = new Date(/^\d{4}-\d\d-\d\d$/.test(d) ? d + "T00:00" : d); if (isNaN(a)) return "";
    return a.toLocaleDateString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", a.getFullYear() === new Date().getFullYear() ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" }); };
  const readAt = (k) => { const t = data && Date.parse(data[k] || data.builtAt); return t && window.tfAsOf ? window.tfAsOf(t) : ""; };

  const css = document.createElement("style");
  css.textContent = `
.cl-closed .go, .cl-closed #rideBtn, .cl-closed #addRideBtn { display: none !important; }
.cl-box { margin: 10px 0 0; padding: 9px 11px; border-radius: 10px; border: 1px solid var(--line); font-size: .9rem; }
.cl-box.bad { border-color: #e5484d; background: color-mix(in srgb, #e5484d 9%, transparent); }
.cl-box.warn { border-color: #f5a524; background: color-mix(in srgb, #f5a524 10%, transparent); }
.cl-box h4 { margin: 0 0 4px; font-size: .92rem; }
.cl-box ul { margin: 4px 0 0; padding-left: 18px; } .cl-box li { margin: 2px 0; }
.cl-box details { margin-top: 4px; } .cl-box summary { cursor: pointer; color: var(--muted); font-size: .85rem; }
.cl-st { font-weight: 700; } .cl-st.bad { color: #c22; } .cl-st.warn { color: #b26a00; } .cl-st.ok { color: #2f7d32; }
.cl-pin-old { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; border: 2px solid #fff; box-sizing: border-box; font-size: 14px;
  box-shadow: 0 1px 4px #0008; cursor: pointer; background: #f5a524; color: #1d2420; }
.map-tools #closeBtn.on { background: #e5484d; border-color: #e5484d; color: #fff; }
.cl-pop ul { margin: 4px 0; padding-left: 16px; } .cl-pop li { margin: 2px 0; }`;
  document.head.append(css);

  // ---------- data ----------
  let dataP = null, data = null;
  function load() {
    if (!dataP) dataP = T.nightly("closures.json").then((f) => {
      if (!f || f.v !== 1) return null;
      const ap = new Map();   // name key -> [{ area, row }]
      (f.ab || []).forEach((area) => (area.trails || []).forEach((row) => {
        const k = nameKey(row.n);
        if (k) (ap.get(k) || ap.set(k, []).get(k)).push({ area, row });
      }));
      data = { ...f, apIndex: ap };
      noticeMemo.clear();
      window.dispatchEvent(new Event("tf:closures"));
      return data;
    }).catch(() => null).then((d) => { if (!d) dataP = null; return d; });   // a failed read is tried again next time
    return dataP;
  }
  // Alberta: start loading soon after opening if the map is there, so the e-bike chip can use the trail table.
  setTimeout(() => { const c = T.center(); if (ALBERTA([c.lat, c.lng])) load(); }, 4000);

  const llOf = (t) => { const m = t.center || t.c || (t.geom && t.geom[Math.floor(t.geom.length / 2)]); return !m ? null : Array.isArray(m) ? m : [m.lat, m.lng]; };
  const nameOf = (t) => (t.tags && (t.tags.name || t.tags["mtb:name"])) || t.name || "";
  // The Alberta Parks trail table row for a trail (nearest report area when two share the name), or null.
  function apRow(name, ll) {
    if (!data || !ll || !ALBERTA(ll)) return null;
    // Only a report area the trail is in or near: "Highline" in Invermere (BC, 75 km away) took Canmore's row and read
    // "closed (Alberta Parks)" (MTB bug hunt pass 5, 2026-12-18, C5). The areas' own trails sit within about 16 km.
    // An area our file has no place for (4 of 15 on 2026-12-18: Mount Shark and three snowmobile areas) still answers,
    // after the areas with one: the trail is inside Alberta's box already (code review, 2026-12-18).
    const km = (h) => (h.area.c ? kmTo(h.area.c, ll) : AP_KM), hits = (data.apIndex.get(nameKey(name)) || []).filter((h) => km(h) <= AP_KM);
    if (!hits.length) return null;
    return hits.sort((a, b) => km(a) - km(b))[0];
  }
  // A report area's reach; how far from a park's middle point a notice can name a trail; and how far when it gives the
  // trail's whole name of two words or more: BC's long parks reach far from their middle (Stein Valley's west end is
  // 43 km from it, Wells Gray's and Strathcona's ends 55 to 70 km), so 80 km (code review, 2026-12-18).
  const AP_KM = 25, NAMED_KM = 35, WHOLE_KM = 80;
  const stClass = (st) => (/closed/i.test(st || "") ? "bad" : /warn|caution|wet/i.test(st || "") ? "warn" : "ok");

  // Closures mapped on the trail itself (OpenStreetMap tags).
  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  // "no @ (Nov 15-Jun 30)", "no @ (Dec-Apr)": is today inside the months? null when it can't be read.
  function inMonths(cond) {
    const m = String(cond).match(/\(?\s*([A-Za-z]{3})[a-z]*\s*(\d{1,2})?\s*-\s*([A-Za-z]{3})[a-z]*\s*(\d{1,2})?\s*\)?/);
    if (!m || MON[m[1].toLowerCase()] == null || MON[m[3].toLowerCase()] == null) return null;
    const now = new Date(), v = (mo, d) => mo * 32 + d, t = v(now.getMonth(), now.getDate());
    const a = v(MON[m[1].toLowerCase()], +(m[2] || 1)), b = v(MON[m[3].toLowerCase()], +(m[4] || 31));
    return a <= b ? t >= a && t <= b : t >= a || t <= b;
  }
  function mapped(tags) {
    const out = [];
    for (const k of ["access:conditional", "bicycle:conditional", "foot:conditional", "mtb:conditional"]) {
      const v = tags[k];
      if (!v || !/^\s*no\b/.test(v)) continue;
      const now = inMonths(v);
      // A condition that isn't months ("no @ (wet)") is when, not a season (MTB bug hunt 2026-12-15, L3).
      const bikes = k.startsWith("bicycle") || k.startsWith("mtb") ? " to bikes" : "";
      out.push({ bad: now === true, text: `${now ? "Closed now" : now === false ? "Closed part of the year" : "Closed"}${bikes}${now == null ? " when" : ""}: ${v.replace(/^\s*no\s*@\s*/, "").replace(/[()]/g, "")} (mapped as ${k}=${v})` });
    }
    if (tags.seasonal && tags.seasonal !== "no") out.push({ text: `Seasonal trail${tags.seasonal === "yes" ? "" : `: ${tags.seasonal}`} (map tag)` });
    if (tags.access === "no" && !/^(yes|designated|permissive)$/.test(tags.bicycle || "")) out.push({ bad: true, text: "Mapped as closed to everyone (access=no)." });
    if (/^(yes|construction)$/.test(tags.construction || "") || tags.highway === "construction") out.push({ bad: true, text: "Mapped as under construction." });
    if (tags["disused:highway"] || tags["abandoned:highway"]) out.push({ warn: true, text: "Mapped as disused or abandoned." });
    if (/\bclosed?\b/i.test(tags.note || "") || /\bclosed?\b/i.test(tags.description || "")) out.push({ warn: true, text: `Map note: “${String(tags.note || tags.description).slice(0, 200)}”` });
    return out;
  }
  // Whistler's alpine network (above the Flank Trail): closed for the winter, November to May (RMOW).
  const WH_ALPINE = /^(lord of the squirrels|happy hour|into the mystic|with a twist|on the rocks|pot of gold|less|don'?t look back|rush hour|last call)\b/i;   // Rush Hour, Last Call: RMOW's Sproatt alpine page (Fable MTB review 2026-12-04)
  const whAlpine = (name, ll) => ll && ll[0] > 49.96 && ll[0] < 50.25 && ll[1] > -123.25 && ll[1] < -122.8 && WH_ALPINE.test(name);
  const nameIn = (name, s) => { const n = words(name).join(" "); return n.length >= 6 && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(words(s).join(" ")); };

  // ---------- a land manager's notice naming a trail (MTB bug hunt pass 5, 2026-12-18: B1, C5) ----------
  // Relay Creek Trail (South Chilcotin) was in a BC Parks "Trail closure" list and still opened with Ride it; "Rundle"
  // was closed by "Area Closure: Rundle Rock". The trail's WHOLE name must be there, written as a name (capital first):
  // "Paradise Creek" is not "Little Paradise Creek Trail", "Garbage" is not "food and garbage". Answers null (not
  // named), or { whole, open (its sentence says it reopened or stays open), shut (its sentence says this trail is
  // closed), own (it is a line of its own, as in a list of closed trails) }.
  const LEAD_W = /^(the|a|an|on|at|in|of|for|to|from|near|along|and|or|closures?|closed|trails?|warning|advisory|notice|update|area|partial|is|are)$/i;
  const TAIL_W = /^(trails?|closed|closures?|is|are|was|were|remains?|has|have|will|due|and|or|in|on|at|for|until|between|from|to|the|a)$/i;
  // The other names of a list, after the trail's own: ", Loon Lake Trail and Dipper Ridge Trail", " and Upper Tarn trails".
  const LIST = /^(?:\s*[Tt]rails?\b)?(?:(?:\s*,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+|\s*&\s*)(?:the\s+)?(?!(?:Clos|Is\b|Are\b|Remain|Has\b|Have\b|Will\b|Temporarily\b|Currently\b|Now\b|Fully\b|Still\b))[A-Z0-9][A-Za-z0-9]*(?:[ -][A-Z0-9][A-Za-z0-9]*)*(?:\s+trails?\b)?)*/;
  const SHUT_W = /^\s*,?\s*((is|are|remains?|has been|have been|will be|will remain)\s+)?((temporarily|currently|now|fully|still)\s+)?clos(ed|ure)\b/i;
  const OPEN_AT = /^\s*(trails?)?\s*,?\s*((has|have)\s+(now\s+)?(been\s+)?re-?opened|re-?opened|(is|are|remains?|stays?|will remain)\s+((now|still|again|currently)\s+)?open\b|(is|are)\s+no longer closed|(has|have) been (lifted|rescinded))/i;
  const OPEN_NOW = /\b(re-?opened|remains? open|(is|are|now|still) open|open(ed)? again|lifted|rescinded|no longer closed)\b/i;
  const flat = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’`]/g, "");
  function named(name, text) {
    const w = words(name);
    if (w.join(" ").length < 6) return null;
    const T = flat(text);
    const re = new RegExp(`(^|[^A-Za-z0-9])(${w.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[^A-Za-z0-9\\n]+")})(?![A-Za-z0-9])`, "gi");
    let m, best = null;
    while ((m = re.exec(T))) {
      const at = m.index + m[1].length, end = at + m[2].length;
      re.lastIndex = end;
      if (!/^[A-Z0-9]/.test(m[2])) continue;
      const last = (x) => { const i = T.lastIndexOf(x, at - 1); return i < 0 ? 0 : i + x.length; }, s0 = Math.max(last("\n"), last(". "), last(";"));
      const ends = ["\n", ". ", ";"].map((x) => T.indexOf(x, end)).filter((i) => i >= 0), s1 = ends.length ? Math.min(...ends) : T.length;
      const before = T.slice(s0, at), after = T.slice(end, s1), pw = /([A-Za-z0-9]+)[ \t-]*$/.exec(before), nw = /^[ \t-]*([A-Za-z0-9]+)/.exec(after);
      const own = !/[A-Za-z0-9]/.test(before + after.replace(/^\s*trails?\b/i, ""));
      const list = LIST.exec(after)[0];
      // part of a longer name ("Little" before, "Rock" after), or a one-word name with no "Trail" after it ("Osprey
      // and Tarn trails" gives it to both)
      const whole = !(pw && /^[A-Z0-9]/.test(pw[1]) && !LEAD_W.test(pw[1])) && !(nw && /^[A-Z0-9]/.test(nw[1]) && !TAIL_W.test(nw[1])) && (w.length > 1 || own || /^\s*trails?\b/i.test(after) || /\btrails\s*$/.test(list));
      // "X Trail is closed", "Closure: X and Y", "X, Y and Z trails are closed" (the other names of the list are stepped
      // over), never "the bridge on the X Trail is closed"
      const tail = SHUT_W.test(after.slice(list.length)) && !/\b(on|along|near|from|at|off|via|in)\s+(the\s+)?$/i.test(before);
      const cl = /^[\s\S]*\bclos(?:ed|ures?)\b([\s\S]*)$/i.exec(before), head = !!cl && !/(^|[^A-Za-z])(?!(?:the|and|or|of|to|for|trails?)(?![A-Za-z]))[a-z]/.test(cl[1]);
      // Open now: said of this trail right after its name, or somewhere in a sentence with no closed wording for it.
      // "Closed until further notice and will reopen in spring" is closed (code review, 2026-12-18).
      const open = OPEN_AT.test(after) || (OPEN_NOW.test(T.slice(s0, s1)) && !(tail || head));
      const r = { whole, open, shut: whole && !open && (tail || head), own: whole && !open && own }, rank = (x) => (x.shut ? 3 : x.own ? 2 : x.whole ? 1 : 0);
      if (!best || rank(r) > rank(best)) best = r;
      if (best.shut) break;
    }
    return best;
  }
  // Does this notice say the trail is closed? Only then is the trail marked closed; a notice that just names it
  // ("X trail has reopened", "bridge out on Y") is shown high on its card instead.
  // A name on a line of its own is closed when the notice is a closure, not a list under "Trails reopened".
  const bcShut = (a, r) => !!r && (r.shut || (r.own && (a.closed || /clos/i.test(a.type + " " + a.title)) && !(OPEN_NOW.test(a.title) && !/\bclos/i.test(a.title))));
  const pcShut = (b, name) => { const r = named(name, b.title); return !!r && r.shut; };
  // The BC Parks and Ontario Parks notices for a trail: [{ a, r (named), shut, near }], only parks the trail is in or near.
  const noticeMemo = new Map(), lowMemo = new WeakMap();
  function notices(name, ll) {
    const k = `${name}|${ll[0].toFixed(3)},${ll[1].toFixed(3)}`;
    if (noticeMemo.has(k)) return noticeMemo.get(k);
    const txt = (a) => a.title + "\n" + (a.desc || "");
    // A notice without the name's longest word can't name the trail: no need to read it through (most don't; each
    // notice's text is flattened once).
    const w = words(name), long = w.reduce((a, b) => (b.length > a.length ? b : a), ""), has = (a) => { let t = lowMemo.get(a); if (t == null) lowMemo.set(a, t = flat(txt(a)).toLowerCase()); return t.includes(long); };
    const many = w.length > 1, bc = [];
    (data.bc || []).forEach((a) => {
      const km = Math.min(...a.parks.map((p) => kmTo(p.c, ll)));
      if (km > (many ? WHOLE_KM : NAMED_KM)) return;
      const r = has(a) ? named(name, txt(a)) : null, near = km <= 3 || !!(a.c && kmTo(a.c, ll) <= 2);
      // past the usual reach, only a notice that gives the trail's whole name
      if (km <= NAMED_KM ? r || near : r && r.whole) bc.push({ a, r, shut: bcShut(a, r), near });
    });
    // An Alberta advisory about a trail the Kananaskis report already gives as closed is left out, and a warning about one
    // it gives a warning for: the same closure twice.
    const ap = apRow(name, ll), st = ap ? stClass(ap.row.st) : "ok", isIt = (n) => nameKey(n) === nameKey(name);
    const told = (a) => !!a.rep && !a.whole && st !== "ok" && (st === "bad" || !provShut(a)) && ((a.tr || []).some(isIt) || !!(named(name, a.title) || {}).whole);
    const reach = (a) => (a.wide ? inKananaskis(ll) : kmTo(a.c, ll) <= NAMED_KM);
    const on = PROV.flatMap((P) => (data[P.k] || []).filter((a) => a.c && reach(a) && !told(a)).map((a) => {
      const r = has(a) ? named(name, txt(a)) : null, partly = !!a.part || (!a.closed && P.k !== "on"), now = provShut(a);
      const tr = now && ((!!a.closed && !partly && (a.tr || []).some(isIt)) || (a.shut || []).some(isIt));   // a closed stretch doesn't close the trail
      return { P, a, r: r || (tr ? { whole: true } : null), shut: tr || (!!r && now && !partly && r.shut), near: !a.wide && kmTo(a.c, ll) <= 8, whole: !!a.whole && now && kmTo(a.c, ll) <= 3 }; }).filter((x) => x.r || x.near));
    if (noticeMemo.size > 4000) noticeMemo.clear();
    const out = { bc, on };
    noticeMemo.set(k, out);
    return out;
  }

  // ---------- trail details ----------
  let current = null;
  // A card with no closure check (a possible unmapped trail, a rider-added one): a check still running for the last card
  // writes nothing into it (MTB bug hunt 2026-12-15, M6).
  function forget() { current = null; }
  async function show(t) {
    current = t;
    const box = () => (current === t ? document.getElementById("closures") : null);
    if (!box()) return;
    const ll = llOf(t), name = nameOf(t), tags = t.tags || {};
    const parts = [];
    mapped(tags).forEach((x) => parts.push({ lead: x.bad, cls: x.bad ? "bad" : x.warn ? "warn" : "", html: `<h4>🚧 On the map</h4>${esc(x.text)}` }));
    if (whAlpine(name, ll)) {
      const m = new Date().getMonth(), closed = m >= 10 || m <= 4;
      parts.push({ lead: closed, cls: closed ? "bad" : "", html: `<h4>🏔 Whistler alpine trail network</h4>${closed ? "<b>Closed for the winter now.</b> " : ""}The alpine network closes for hiking and biking from November to May, and opens once the snow is gone: the Resort Municipality of Whistler posts the opening on its alpine trail page. <span class="muted">Source: <a href="https://www.whistler.ca/culture-recreation/trails/alpine-trail-program/alpine-trail-network" target="_blank" rel="noopener">RMOW</a>.</span>` });
    }
    await load();
    if (!box()) return;
    if (data) {
      const hit = apRow(name, ll);
      if (hit) {
        const { area, row } = hit, c = stClass(row.st), mine = (area.closures || []).filter((x) => nameIn(row.n, x));
        const acts = row.act || [], bikes = acts.includes("bike") || acts.includes("fatbike");
        parts.push({ lead: c === "bad", cls: c === "ok" ? "" : c, html: `<h4>Alberta Parks trail report: <span class="cl-st ${c}">${esc(row.st || "status not given")}</span></h4>
          ${row.warn ? `<p>${esc(row.warn)}</p>` : ""}${mine.length ? `<ul>${mine.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
          <p class="muted">${esc(area.name)}${area.updated ? `, updated ${esc(area.updated)}` : ""}. ${bikes ? `Listed for bikes${acts.includes("ebike") ? " and e-bikes" : " (not e-bikes)"}.` : "Not listed for bikes."}
          <a href="${esc(row.url || area.url)}" target="_blank" rel="noopener">Alberta Parks</a></p>
          ${area.note ? `<details><summary>Conditions in ${esc(area.name)}</summary><p>${esc(area.note)}</p>${(area.closures || []).length ? `<p><b>Closures:</b></p><ul>${area.closures.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</details>` : ""}` });
      }
      if (ll) {
        // BC Parks: a notice that says this trail is closed leads the card with the rule, its source and date, and
        // the trail reads closed (no Ride it); one that only names it sits high on the card; the park's others stay below.
        // The trail's name is looked for in the whole text, before it is cut (MTB bug hunt pass 5, 2026-12-18, B1).
        const N = notices(name, ll);
        const bcLi = ({ a }, full) => `<li><b>${esc(a.title)}</b> <span class="muted">${esc(a.type)} · ${esc(a.parks[0].name)}${a.date ? ` · ${full ? `posted ${esc(day(a.date))}` : esc(ago(a.date))}` : ""}</span>${a.desc && a.desc !== a.title ? `<br>${full ? esc(a.desc).replace(/\n/g, "<br>") : esc(a.desc.slice(0, 220))}${!full && a.desc.length > 220 ? "…" : ""}` : ""} <a href="${esc(a.parks[0].url)}" target="_blank" rel="noopener">Park page</a></li>`;
        const newest = (x, y) => String(y.a.date || "").localeCompare(String(x.a.date || ""));
        const bcShutBy = N.bc.filter((x) => x.shut).sort(newest), bcSays = N.bc.filter((x) => !x.shut && x.r && x.r.whole).sort(newest);
        const adv = N.bc.filter((x) => !x.shut && !(x.r && x.r.whole)).sort((x, y) => !!y.r - !!x.r || newest(x, y)).slice(0, 4);
        if (bcShutBy.length) parts.push({ lead: true, cls: "bad", html: `<h4>BC Parks lists this trail as closed</h4><ul>${bcShutBy.map((x) => bcLi(x, true)).join("")}</ul>` });
        if (bcSays.length) parts.push({ lead: true, cls: "warn", html: `<h4>BC Parks notice naming this trail</h4><ul>${bcSays.map((x) => bcLi(x, true)).join("")}</ul>` });
        if (adv.length) parts.push({ cls: adv.some(({ a }) => a.closed || /closure|closed/i.test(a.type + a.title)) ? "bad" : "warn", html: `<h4>BC Parks advisories nearby</h4><ul>${adv.map((x) => bcLi(x)).join("")}</ul>` });
        const park = pcParkAt(ll);
        const bul = park ? (data.pc || []).filter((b) => b.park === park) : [];
        if (bul.length) {
          // A bulletin leads when it names the whole trail, in red only when it says the trail is closed; each one
          // with its date (pass 5, C5 and B6).
          const hit = bul.filter((b) => { const r = named(name, b.title); return r && r.whole; }), rest = bul.filter((b) => !hit.includes(b)), shut = hit.some((b) => pcShut(b, name));
          const li = (b) => `<li><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.title)}</a>${b.date ? ` <span class="muted">${esc(day(b.date))}</span>` : ""}</li>`;
          parts.push({ lead: hit.length > 0, cls: shut ? "bad" : hit.length ? "warn" : "", html: `<h4>Parks Canada: ${esc(park)}</h4>${hit.length ? `<ul>${hit.map(li).join("")}</ul>` : ""}
            <details${hit.length ? "" : " open"}><summary>${rest.length} closure${rest.length === 1 ? "" : "s"} and warning${rest.length === 1 ? "" : "s"} in the park</summary><ul>${rest.map(li).join("")}</ul></details>${bul.some((b) => !b.date) && readAt("pcAt") ? `<p class="src">Parks Canada bulletins, checked ${esc(readAt("pcAt"))}</p>` : ""}` });
        }
      }
    }
    if (data && ll) {
      // Ontario, Alberta and Nova Scotia Parks: the notices of a park within 8 km (its spot is the park's middle), the
      // ones naming the trail first; one marked closed that says this trail is closed leads the card. Ontario and Nova
      // Scotia date nothing: the line says when our list last read the page (pass 5, B1 and B6).
      const all = notices(name, ll).on;
      PROV.forEach((P) => {
        const on = all.filter((x) => x.P === P);
        if (!on.length) return;
        const shut = on.filter((x) => x.shut), rest = on.filter((x) => !x.shut).sort((x, y) => !!y.r - !!x.r || y.whole - x.whole), at = readAt(P.at);   // whole: a closed park whose middle is within 3 km
        const many = new Set(on.map((x) => x.a.park)).size > 1, where = (a) => (many && !a.title.includes(a.park) ? ` (${esc(a.park)})` : "");
        const onLi = ({ a }, full) => `<li>${esc(a.title)}${where(a)}${a.date ? ` <span class="muted">${esc(day(a.date))}</span>` : ""}${a.desc ? `<br><span class="muted">${esc(full ? a.desc : a.desc.slice(0, 200))}</span>` : ""}</li>`;
        const src = `<p class="src"><a href="${esc(on.length === 1 ? on[0].a.url : P.url)}" target="_blank" rel="noopener">${P.list}</a>${at ? `<span>, checked ${esc(at)}</span>` : ""}</p>`;
        if (shut.length) parts.push({ lead: true, cls: "bad", html: `<h4>${P.src} lists this trail as closed</h4><ul>${shut.map((x) => onLi(x, true)).join("")}</ul>${src}` });
        if (rest.length) parts.push({ lead: rest.some((x) => (x.r && x.r.whole) || x.whole), cls: "warn", html: `<h4>${P.list}${many ? "" : `: ${esc(rest[0].a.park)}`}</h4><ul>${rest.slice(0, 5).map((x) => onLi(x)).join("")}</ul>${src}` });
      });
    }
    const el = box();
    if (!el) return;
    // A closure of this trail itself (mapped on it, its own park report, a notice naming it) leads the details, under
    // the trail's name and grade (alex 2026-11-30: "check for all zone and restriction"); nearby notices stay here.
    const lead = parts.filter((p) => p.lead), head = el.parentElement && el.parentElement.querySelector(".d-head");
    const old = el.parentElement && el.parentElement.querySelector(".cl-lead");
    if (old) old.remove();
    // A trail closed now offers no Ride it, Go to trail or To ride (closed-lead rule, #1076; Fable MTB review 2026-12-04).
    if (el.parentElement) el.parentElement.classList.toggle("cl-closed", !!head && lead.some((p) => p.cls === "bad"));
    if (lead.length && head) head.insertAdjacentHTML("afterend", `<div class="cl-lead" role="note">${lead.map((p) => `<div class="cl-box ${p.cls}">${p.html}</div>`).join("")}</div>`);
    el.innerHTML = parts.filter((p) => !(p.lead && head)).map((p) => `<div class="cl-box ${p.cls}">${p.html}</div>`).join("");
  }

  // ---------- Where to ride today (status.js): notices within km of a spot ----------
  // Each notice: { bad, text, url, src (the agency), date (its own date, in the page's language) or at (when our list
  // last read an agency that dates nothing) }, newest first. A read that failed answers an empty list marked
  // "failed", so nobody prints "nothing posted" without a read (MTB bug hunt pass 5, 2026-12-18, C2 and B2).
  async function near(c, km) {
    await load();
    if (!data) return Object.assign([], { failed: true });
    const out = [], t0 = (d) => Date.parse(/^\d{4}-\d\d-\d\d$/.test(d || "") ? d + "T00:00" : d) || 0;
    (data.ab || []).forEach((a) => {
      if (!a.c || kmTo(a.c, c) > km) return;
      (a.trails || []).filter((r) => /closed/i.test(r.st || "") && (r.act || []).some((x) => x === "bike" || x === "ebike"))
        .forEach((r) => out.push({ bad: true, text: `${r.n}: ${r.st}${r.warn ? ` (${r.warn.split("\n")[0].slice(0, 80)})` : ""}`, url: r.url || a.url, src: "Alberta Parks", t: t0(a.updated), date: day(a.updated), at: readAt("abAt") }));
    });
    // Not a park's standing rules or general wildlife notes ("Dogs must always remain on leash", bear and bat notices):
    // those aren't closures or warnings for a ride (Fable MTB review 2026-12-04).
    // Camp and food rules ("Protect bears by securing all food and garbage…") and a park's viewing platform aren't either
    // (MTB review 2026-12-09, B1: they showed on Alice Lake, Brackendale and Signal Hill).
    // Permits, passes, fees and reservations aren't either: 2024 "Park-use permit required…" notices sat above real
    // trail closures (pass 5, B2).
    const shutSays = (a) => a.closed || /closure/i.test(a.type || "") || /\bclos(ed|ures?)\b/i.test(a.title || "");
    const general = (a) => !shutSays(a) && /\b(dogs?|leash(ed)?|bats?|bears? (in|aware|activity|sighting)|wildlife (in the area|aware)|be bear aware|limited parking|parking (is )?(limited|full)|protect(ing)? (the )?bears?|(food|garbage) (and|&) (food|garbage)|attractants|campfires?|viewing platform|permits?|day-use pass(es)?|reservations?|fees?)\b/i.test(a.title || "");
    // A closure whatever its type (Shannon Falls' "Temporary trail closures and repairs" is "Park maintenance"): its
    // title says closed or closure, or a sentence of its text says trails are closed ("Trails … impacted by wildfire
    // remain closed" under "Park re-opened"; not "Showers are closed for the winter"). Or a warning about trails.
    const trailShut = (a) => String(a.desc || "").split(/\n|\. /).some((x) => /\btrails?\b/i.test(x) && /\bclos(ed|ures?)\b/i.test(x));
    // A type that isn't about trails counts only when its words are: the trail, bridge, road or access, or the park
    // itself closed. "Smuggler Cove is closed to sewage discharge", "Amphitheatre closure" and "Campground closed for
    // public safety…" were listed as red closures (code review, 2026-12-18).
    const forRide = (a) => /trail|bridge|wildlife|hazard|flood|wildfire|closure|access/i.test(a.type) || trailShut(a) || (shutSays(a) && /\b(trails?|bridges?|roads?|access|park (is |are |remains? |will be |will remain |has been )?((temporarily|currently|now|fully|still|partially|partly) )?closed|park closures?|closures? of the park)\b/i.test(a.title || ""));
    (data.bc || []).forEach((a) => { if (a.parks.some((p) => kmTo(p.c, c) <= km) && forRide(a) && !general(a)) out.push({ bad: shutSays(a), text: `${a.title} (${a.parks[0].name})`, url: a.parks[0].url, src: "BC Parks", t: t0(a.date), date: day(a.date), at: readAt("bcAt") }); });
    pcPins().forEach(([park, p]) => { if (kmTo(p, c) <= km + 15) (data.pc || []).filter((b) => b.park === park && /closure|closed|warning/i.test(b.title)).forEach((b) => out.push({ text: b.title, url: b.url, src: "Parks Canada", t: t0(b.date), date: day(b.date), at: readAt("pcAt") })); });
    // Alberta's advisory about a trail the Kananaskis report has as closed is left out: listed above, or not a bike trail. One for
    // Kananaskis Country (no one park) goes by the report area that lists its trail.
    const listed = new Set((data.ab || []).filter((x) => x.c && kmTo(x.c, c) <= km + 8).flatMap((x) => (x.trails || []).filter((r) => /closed/i.test(r.st || "")).map((r) => nameKey(r.n)))), said = (a) => a.rep && (a.tr || []).length && a.tr.every((n) => listed.has(nameKey(n)));
    (data.aa || []).filter((a) => a.wide && !said(a) && (data.ab || []).some((x) => x.c && kmTo(x.c, c) <= km + 8 && (x.trails || []).some((r) => (a.tr || []).some((n) => nameKey(n) === nameKey(r.n))))).forEach((a) => out.push({ bad: provShut(a), text: a.title, url: a.url, src: "Alberta Parks", t: t0(a.date), date: day(a.date), at: readAt("aaAt") }));
    provParks().forEach(({ P, park, c: pc, list }) => { if (kmTo(pc, c) <= km + 8) list.forEach((a) => { if (!said(a)) out.push({ bad: provShut(a), text: a.whole ? a.title : `${a.title} (${park})`, url: a.url, src: P.src, t: t0(a.date) || Date.parse(data[P.at] || data.builtAt) || 0, date: day(a.date), at: readAt(P.at) }); }); });
    return out.sort((x, y) => y.t - x.t);
  }

  // ---------- Loops (loops.js): a closure in force now on a trail ----------
  // The same closures a trail card leads with (closed-lead rule, #1076): mapped as closed now, Whistler's alpine network in
  // its winter months, an Alberta Parks report of Closed, a Parks Canada bulletin, a BC Parks notice or a province's park notice (PROV) saying it is closed. The short reason, or null.
  // MTB review 2026-12-09, A1: Westside's Technical loop and Big day used Lord of the Squirrels in December.
  // wait: at most this many ms for the park reports file the first time (the map tags and RMOW rule need no file).
  async function closedNow(t, wait) {
    const quick = closedSync(t);
    if (quick || data) return quick;
    await (wait ? Promise.race([load(), new Promise((ok) => setTimeout(ok, wait))]) : load());
    return data ? closedSync(t) : null;
  }
  // The same answer at once, from what is already read (the map tags, the RMOW rule, the park reports file once loaded):
  // for lists drawn without waiting (Prime loam). Starts the file loading for the next draw.
  // MTB bug hunt 2026-12-15, H1: closed trails were listed as "Likely prime now" and "Go ride".
  function closedSync(t) {
    const ll = llOf(t), name = nameOf(t), tags = t.tags || {};
    if (mapped(tags).some((x) => x.bad)) return "closed on the map";
    if (whAlpine(name, ll)) { const m = new Date().getMonth(); if (m >= 10 || m <= 4) return "closed for the winter (RMOW)"; }
    if (!data) { load().catch(() => {}); return null; }
    if (!ll || !name) return null;
    const hit = apRow(name, ll);
    // "Partially Closed" is said as Alberta Parks gives it, never as the whole trail closed; the report does not say which
    // part, so the trail still leads its card with it and is left out of suggestions (pass 5, C5).
    if (hit && stClass(hit.row.st) === "bad") return /partial/i.test(hit.row.st) ? "partly closed (Alberta Parks)" : "closed (Alberta Parks)";
    const park = pcParkAt(ll);
    if (park && (data.pc || []).some((b) => b.park === park && pcShut(b, name))) return "closed (Parks Canada)";
    // A BC Parks notice, or an Ontario, Alberta or Nova Scotia Parks one, that says this trail is closed (pass 5, B1).
    const N = notices(name, ll);
    if (N.bc.some((x) => x.shut)) return "closed (BC Parks)";
    const by = N.on.find((x) => x.shut);
    if (by) return `closed (${by.P.src})`;
    return null;
  }

  // ---------- map layer ----------
  if (!btn) { window.tfClosures = { show, forget, near, load, apRow, mapped, closedNow, closedSync, named, ago, parkAt: pcParkAt }; return; }
  map.createPane("closures").style.zIndex = 616;
  const layer = L.layerGroup(), pins = new Map();
  // Adventure moto keeps its own on/off, on at first (alex 2026-12-08, his ADV setup); the other sports share one, off at first.
  const key = (sp) => (sp === "moto" ? "tf:closuresMoto" : "tf:closures");
  const sportNow = () => { try { return JSON.parse(localStorage.getItem("tf:sport") || "null"); } catch { return null; } };
  const saved = (sp) => { try { const v = localStorage.getItem(key(sp)); return v == null ? sp === "moto" : JSON.parse(v) === true; } catch { return false; } };
  let on = saved(sportNow());
  // The app's pin (tfPin: dark ring, 40 px tap area, spread when two would touch; MTB bug hunt M7): red when closed,
  // amber for a warning, slate for a rider's report, with the sign's line drawing.
  const PIN_C = { bad: "#e5484d", rider: "#5c677d", "": "#f5a524" };
  const pinIcon = (cls, txt) => L.divIcon({ className: "", iconSize: [28, 28],
    html: window.tfPin ? window.tfPin(window.tfLine ? window.tfLine(txt, 16) : txt, { c: PIN_C[cls] || PIN_C[""], fg: cls ? "" : "#1d2420", size: "sm", cls: `cl-pin ${cls}` }) : `<span class="cl-pin-old">${txt}</span>` });
  function add(id, ll, cls, txt, title, html) {
    if (pins.has(id)) return;
    const m = L.marker(ll, { pane: "closures", icon: pinIcon(cls, txt), title, keyboard: false }).bindPopup(`<div class="road-pop cl-pop">${html}</div>`, { maxWidth: 300 });
    pins.set(id, m); layer.addLayer(m);
  }
  let riderAt = 0, riderBox = null;
  async function draw() {
    if (!on) { layer.clearLayers(); pins.clear(); return; }
    await load();
    if (!on || !data) return;
    (data.ab || []).forEach((a) => {
      const bad = (a.trails || []).filter((r) => !/^open$/i.test(r.st || "")), closed = bad.filter((r) => /closed/i.test(r.st || ""));
      if (!a.c || (!bad.length && !(a.closures || []).length)) return;
      add(`ab:${a.id}`, a.c, closed.length ? "bad" : "", "🚧", `Alberta Parks: ${a.name}`, `<h4>${esc(a.name)} (Alberta Parks)</h4>
        ${bad.length ? `<ul>${bad.map((r) => `<li><b>${esc(r.n)}</b>: ${esc(r.st)}${r.warn ? `<br><span class="muted">${esc(r.warn.slice(0, 160))}</span>` : ""}</li>`).join("")}</ul>` : ""}
        ${(a.closures || []).length ? `<p><b>Closures:</b></p><ul>${a.closures.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
        <p class="src">${a.updated ? `Updated ${esc(a.updated)} · ` : ""}<a href="${esc(a.url)}" target="_blank" rel="noopener">Trail report</a></p>`);
    });
    const byPark = new Map();
    (data.bc || []).forEach((a) => a.parks.forEach((p) => { if (!byPark.has(p.name)) byPark.set(p.name, { p, list: [] }); byPark.get(p.name).list.push(a); }));
    byPark.forEach(({ p, list }) => {
      const bad = list.some((a) => a.closed || /closure|closed/i.test(a.type + " " + a.title));
      add(`bc:${p.name}`, p.c, bad ? "bad" : "", "⚠", `BC Parks: ${p.name}`, `<h4>${esc(p.name)} (BC Parks)</h4><ul>${list.slice(0, 8).map((a) => `<li><b>${esc(a.title)}</b> <span class="muted">${esc(a.type)}${a.date ? ` · ${esc(ago(a.date))}` : ""}</span></li>`).join("")}</ul>
        <p class="src"><a href="${esc(p.url)}" target="_blank" rel="noopener">Park page and advisories</a></p>`);
    });
    provParks().forEach(({ P, park, c, list }) => add(`${P.k}:${park}`, c, list.some(provShut) ? "bad" : "", "⚠", `${P.src}: ${park}`, `<h4>${esc(park)} (${P.src})</h4><ul>${list.slice(0, 8).map((a) =>
      `<li>${esc(a.title)}${a.date ? ` <span class="muted">${esc(day(a.date))}</span>` : ""}</li>`).join("")}</ul><p class="src"><a href="${esc(P.url)}" target="_blank" rel="noopener">${P.list}</a>${readAt(P.at) ? `<span>, checked ${esc(readAt(P.at))}</span>` : ""}</p>`));
    pcPins().forEach(([park, ll]) => {
      const list = (data.pc || []).filter((b) => b.park === park);
      if (list.length) add(`pc:${park}`, ll, "", "⚠", `Parks Canada: ${park}`, `<h4>${esc(park)}</h4><ul>${list.map((b) => `<li><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.title)}</a>${b.date ? ` <span class="muted">${esc(day(b.date))}</span>` : ""}</li>`).join("")}</ul><p class="src"><span>Parks Canada bulletins</span>${readAt("pcAt") ? `<span>, checked ${esc(readAt("pcAt"))}</span>` : ""}</p>`);
    });
    if (!layer._map) layer.addTo(map);
    riders();
  }
  // Rider reports of a closed trail or trees down in the last 14 days, in view (zoom 9 and in), at most once a minute per view.
  // Riders' trail reports are mountain bike reports: not in Skiing's winter layer (MTB bug hunt P18, 2026-12-17)
  let sportIs = sportNow();   // set from the tf:sport event first: tf:sport in storage can still be the old sport then
  const ridersHere = (sp) => (sp || sportIs) !== "ski";
  const dropRiders = () => { [...pins.keys()].filter((k) => k.startsWith("r:")).forEach((k) => { layer.removeLayer(pins.get(k)); pins.delete(k); }); riderBox = null; };
  async function riders(sp) {
    const acct = window.tfAccount;
    if (!ridersHere(sp)) { dropRiders(); return; }
    if (!on || !acct || !acct.enabled || map.getZoom() < 9) return;
    const b = map.getBounds().pad(0.3);
    if (riderBox && riderBox.contains(map.getBounds()) && Date.now() - riderAt < 60000) return;
    riderBox = b; riderAt = Date.now();
    try {
      await acct.load();
      if (!acct.client) return;
      const { data: rows, error } = await acct.client.from("trail_reports").select("id, condition, note, created_at, lat, lon, trail_name")
        .in("condition", ["closed", "trees_down"]).gte("created_at", new Date(Date.now() - 14 * 864e5).toISOString())
        .gte("lat", b.getSouth()).lte("lat", b.getNorth()).gte("lon", b.getWest()).lte("lon", b.getEast()).order("created_at", { ascending: false }).limit(200);
      if (error || !on || !ridersHere()) return;
      rows.forEach((r) => add(`r:${r.id}`, [r.lat, r.lon], "rider", r.condition === "closed" ? "🚧" : "🌲", `Rider report: ${r.condition === "closed" ? "closed" : "trees down"}`,
        `<h4>${esc(r.trail_name || "A trail")}</h4><p><b>${r.condition === "closed" ? "Closed" : "Trees down"}</b>, says a rider ${esc(ago(r.created_at))}.</p>${r.note ? `<p>“${esc(r.note)}”</p>` : ""}`));
    } catch {}
  }
  map.on("moveend", () => { if (on) riders(); });
  // A tap on a bottom tab closes this layer's card: the sheet comes up over the map and left it half under the map
  // buttons (Skiing bug hunt N29, 2026-12-17; every sport shares this layer)
  const tabs = document.getElementById("tabbar");
  if (tabs) tabs.addEventListener("click", (e) => { if (e.target.closest("[data-nav]")) layer.eachLayer((m) => m.closePopup && m.closePopup()); });
  function sync() {
    btn.setAttribute("aria-pressed", String(on));
    btn.classList.toggle("on", on);
    btn.title = on ? "Hide the closures and warnings" : "Show closures and warnings from Alberta Parks, BC Parks, Ontario Parks, Parks Canada and riders";
  }
  btn.addEventListener("click", () => {
    on = !on;
    try { localStorage.setItem(key(document.body.classList.contains("sport-moto") ? "moto" : ""), JSON.stringify(on)); } catch {}
    window.dispatchEvent(new Event("tf:setting"));   // account.js saves it to the rider's account
    sync(); draw();
  });
  window.addEventListener("tf:sport", (e) => { sportIs = e.detail || sportNow(); const want = saved(e.detail || sportNow()); if (want !== on) { on = want; sync(); draw(); } else if (on) riders(e.detail); });
  sync();
  if (on) draw();
  window.tfClosures = { show, forget, near, load, apRow, mapped, closedNow, closedSync, named, ago, parkAt: pcParkAt, on: () => on };
})();
