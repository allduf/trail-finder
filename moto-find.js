// Describe a ride (Adventure moto's Ask). alex 2026-12-22: "I would like for the user to describe what type of ride they
// want to do and it propose it. Example: I want to ride some fsr on top of a ridge in the alpine or subalpine with epic
// view", and "I want it to be really good".
//  1. read(q): the words, in English or French, become what the ride should have (WANT below: a ridge top, the alpine, a
//     big view, glaciers, water, a pass...), where, and how long. Read on the phone, at once. ask.js asks the AI too only
//     when words are left over that nothing here knows, and its answer is read the same way.
//  2. find(): the dirt roads around that place, from data/moto-views/ (scripts/build-moto-views.py measures every dirt
//     road in Canada once a week from the terrain, satellite land cover and OpenStreetMap), scored on every thing asked.
//     A road missing one of them scores far lower, and its card says what is missing.
//  3. The best are checked with the route planner: how long to get there, and whether a motorcycle route reaches the road
//     at all (one that doesn't is left out), then today's closures (moto.js checkLoop) and the snow on the ground there.
//  4. Each is a line on the map and a card saying why it fits, with Plan this ride (moto.js planAsk: there, along the best
//     stretch and back, around closures, with turns, gas, GPX and offline).
// Everything is an estimate from maps and satellites and says so; nothing says a road is open or how to ride it.
(() => {
  "use strict";
  const map = window.tfLeaflet, H = window.tfMoto && window.tfMoto.trip;
  if (!map || !window.L || !H || !H.planAsk || window.tfMotoFind) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const svg = H.svg, IC = H.IC, kmB = H.kmBetween, fmtKm = H.fmtKm, fmtH = H.fmtH;
  const U = window.tfUnits, ele = (m) => (U && U.ele ? U.ele(m) : `${Math.round(m)} m`), cmOf = (c) => (U && U.snow ? U.snow(c) : `${Math.round(c)} cm`);
  const logUse = (...a) => (window.tfUse ? window.tfUse(...a) : (window.tfUseQ = window.tfUseQ || []).push(a));
  const cap1 = (v) => Math.max(0, Math.min(1, v));

  // ---------- 1. the words ----------
  // One thing a ride can have: re = how riders say it (English | French), s(r) = how much of it a road has (0 to 1),
  // y / n = the card's words when it has it or not, v(r) = the amount next to it, k = the stretch to ride for it.
  const ANY = "(?:the |a |an |some |une? |des |de la |du |la |le |les |l')?(?:very |really |super |tres |très )?(?:epic|big|huge|great|good|nice|amazing|awesome|beautiful|stunning|wide|open|insane|killer|sick|high|long|belles?|beau|grandes?|superbes?|magnifiques?|épiques?|epiques?)?(?: and |,? et )?(?:epic |big |huge |open |wide |grandes? )?\\s*";
  const PRE = "(?:(?:on top of|up on|on|along|over|across|through|with|in|into|up|by|beside|next to|near|to|sur le dessus de|sur le haut de|en haut de|sur|le long de|le long d'une?|au bord d'une?|au bord de|avec|dans|à|a|en|au|aux|près d'une?|pres d'une?)\\s+)?(?:(?:the )?(?:top|crest) of )?";
  const W = (en, fr) => new RegExp(`(?<![\\p{L}])${PRE}${ANY}(?:${en}|${fr})(?![\\p{L}])`, "giu");
  const len = (r, k) => r[k] || 0;
  const WANT = {
    ridge: { w: 1.3, k: "rg", re: W("ridge(?:s|line|lines|top|tops)?(?: (?:road|roads|ride|top))?|spine|crest", "crêtes?|cretes?|arêtes?|aretes?|ligne de crête"),
      s: (r) => cap1(len(r, "rg") / 2.5), y: "On a ridge top", n: "Not on a ridge top", v: (r) => fmtKm(r.rg) },
    alp: { w: 1.2, k: "al", re: W("alpine|above (?:the )?tree ?-?line|above (?:the )?trees|high alpine", "alpin(?:e|es|s)?|au-dessus de la (?:limite|ligne) des arbres|haute montagne"),
      s: (r) => cap1(len(r, "al") / 2 + len(r, "su") / 20), y: "Above the treeline", n: "Not above the treeline", v: (r) => fmtKm(r.al), has: (r) => r.al },
    sub: { w: 1.1, k: "su", re: W("sub-? ?alpine|near (?:the )?tree ?-?line|at tree ?-?line", "sub-?alpin(?:e|es|s)?"),
      s: (r) => cap1((len(r, "su") + len(r, "al") * .5) / 3), y: "Near the treeline", n: "Not near the treeline", v: (r) => fmtKm(r.su), has: (r) => r.su },
    // "alpine or subalpine", "up high": either one
    high: { w: 1.2, k: "hi", re: W("up high|high (?:up|elevation|country|road|roads|altitude|mountain|mountains|places?)|mountain ?tops?|(?:the )?(?:highest|top) (?:road|roads|spot|spots)|summits?|(?:mountain )?peaks?|way up", "en altitude|sommets?|en hauteur|très haut"),
      s: (r) => cap1((len(r, "al") + len(r, "su")) / 3), y: "Alpine or subalpine", n: "Not alpine or subalpine", v: (r) => fmtKm(Math.min(r.km, len(r, "al") + len(r, "su"))), has: (r) => len(r, "al") + len(r, "su") > 0 },
    view: { w: 1.2, k: "vk", re: W("views?(?: ?points?)?|vistas?|scenery|scenic|panoram(?:a|as|ic)|lookouts?|see (?:forever|everything|for miles|far)", "vues?|panoramas?|panoramiques?|paysages?|points? de vue|belvédères?|belvederes?"),
      s: (r) => cap1((r.vw - 20) / 50) * (.2 + .8 * cap1((r.dn || 0) / 600)), y: "Wide view", n: "Little view", v: (r) => (r.vk ? fmtKm(r.vk) : ""), has: (r) => r.vk || r.vw >= 45 },
    ice: { w: 1, k: "ic", re: W("glaciers?|ice ?fields?", "glaciers?|champs? de glace"),
      s: (r) => cap1(len(r, "ic") / 2), y: "Glaciers in sight", n: "No glacier in sight", v: (r) => fmtKm(r.ic) },
    lake: { w: 1.1, k: "lk", re: W("lake(?:s|side|shore|front)?(?: road)?", "lacs?|bord du lac"),
      s: (r) => cap1(len(r, "lk") / 2.5), y: "Beside a lake", n: "Not beside a lake", v: (r) => (r.on && r.on.lake) || fmtKm(r.lk) },
    water: { w: 1, k: "wa", re: W("(?:river|creek|water|ocean|sea|shore)(?:s|side|shore|front)?(?: road)?", "rivières?|rivieres?|ruisseaux?|l'eau|eau|fleuve|mer|bord de l'eau"),
      s: (r) => cap1(len(r, "wa") / 3), y: "Beside water", n: "Not beside water", v: (r) => fmtKm(r.wa) },
    pass: { w: 1.1, k: "ps", re: W("(?:mountain |high )?pass(?:es)?|summit pass", "cols?(?: de montagne)?"),
      s: (r) => (r.ps != null ? .6 + .4 * cap1((r.el[1] - 800) / 900) : 0), y: "Over a pass", n: "No pass on it", v: (r) => ele(r.el[1]) },
    climb: { w: .8, re: W("(?:hill ?)?climbs?|climbing|switch ?backs?|steep|elevation gain", "montées?|montees?|grimpe(?:r|tte)?|lacets?|dénivelé|denivele"),
      s: (r) => cap1(r.up / 900), y: "Long climb", n: "Short climb", v: (r) => ele(r.up), has: (r) => r.up >= 400 },
    open: { w: .8, re: W("open (?:country|terrain|land|spaces?)|meadows?|grasslands?|no trees|treeless|desert", "prés|prairies?|plein ciel|sans arbres|désert"),
      s: (r) => cap1((r.op || 0) / 60), y: "Open land around it", n: "Mostly forest", v: (r) => `${r.op}%`, has: (r) => r.op >= 40 },
    fall: { w: .9, re: W("water ?falls?", "chutes?(?: d'eau)?|cascades?"), s: (r) => (r.on && r.on.fall != null ? 1 : 0), y: "Waterfall", n: "No waterfall mapped on it", v: (r) => r.on.fall },
    hot: { w: .9, re: W("hot ?springs?", "sources? (?:thermales?|chaudes?)"), s: (r) => (r.on && r.on.hot != null ? 1 : 0), y: "Hot spring", n: "No hot spring mapped on it", v: (r) => r.on.hot },
    camp: { w: .7, re: W("camp(?:ing|site|sites|ground|grounds|s)?|rec ?sites?|sleep out|overnight spot", "camper|campings?|terrains? de camping"), s: (r) => (r.on && r.on.camp != null ? 1 : 0), y: "Campsite", n: "No campsite mapped on it", v: (r) => r.on.camp },
    easy: { w: .6, re: W("easy|smooth|mellow|chill|beginner|relaxed|big bike friendly", "faciles?|tranquilles?|débutants?|roulantes?"), s: (r) => [.6, 1, .7, .2, 0][r.r || 0], y: "Smoother surface", n: "Not mapped as smooth", v: () => "", has: (r) => r.r === 1 || r.r === 2 },
    rough: { w: .6, re: W("rough|hard|technical|gnarly|challenging|rocky|difficult|4x4|single ?track", "difficiles?|techniques?|cahoteux|cahoteuses?|rocailleu(?:x|ses?)|exigeante?s?"), s: (r) => [.4, .1, .5, .9, 1][r.r || 0], y: "Rough surface", n: "Not mapped as rough", v: () => "", has: (r) => r.r >= 3 },
  };
  // Words that belong to any ride: they ask for nothing more.
  const PLAIN = new Set(("i i'd i'll i'm we us me my our want wants wanna would like love need looking look find show give plan make suggest propose take go going get do ride rides riding rider ridden drive road roads route routes trail trails track tracks fsr fsrs forest service forestry logging dirt gravel backroad backroads offroad off back country backcountry adv adventure moto motorcycle bike bikes dual sport dualsport trip day days today tomorrow weekend afternoon morning evening this next loop loops out round with and or on in at to the a an of for from some any all lots lot more most mostly not no too very really that which where what how who there here it is are be can could you please somewhere something anywhere nice good great best cool fun epic awesome amazing beautiful big long short few km kms kilometers kilometres hour hours h hr hrs min mins half full about around near nearby close within less under than up top mountain mountains way twisty curvy spot spots place places area areas gas fuel stop stops see " +
    "je j'aimerais j'veux veux voudrais voudrait aimerais aimerait cherche trouve trouver montre faire rouler route routes chemin chemins forestier forestiers forestière forestières piste pistes gravier terre balade randonnée tour boucle une un des de du la le les l' d' avec et ou sur dans en au aux par pour près pres proche autour moi nous mon ma mes belle beau belles beaux bonne bon grande grand quelque part où ou qui il y a heures heure journée jour demain aujourd'hui fin semaine plus moins très tres haut montagne montagnes").split(/\s+/));
  const PLACE_AT = /(?:^|[\s,])(near|nearby|around|close to|not far from|outside(?: of)?|from|starting (?:in|at|from)|in|at|by|north of|south of|east of|west of|près de|pres de|proche de|autour de|aux alentours de|à partir de|depuis|dans le coin de|à|au|de|d')\s*(?:the |l'|la |le |les )?([\p{L}][\p{L}0-9'’.-]*(?:[ ][\p{L}][\p{L}0-9'’.-]*){0,4})/giu;
  const RIDE_AB = /(?:^|[\s,])(?:from |de )?([\p{L}'’.-]+(?: [\p{L}'’.-]+){0,3}) (?:to|via|à|jusqu'à) ([\p{L}][\p{L}'’.-]+(?: [\p{L}'’.-]+){0,3})/iu;

  // Regions riders name that the place search doesn't know: their middle, how far around it to look (km), and for one with
  // water or another province close by, the circles its roads are in.
  const REGIONS = [
    ["(?:bc |canadian )?rock(?:ies|y mountains?)|rocheuses", "the Rockies", 51.1, -115.9, 200], ["east kootenays?", "the East Kootenay", 49.7, -115.6, 110], ["(?:west |central )?kootenays?", "the Kootenays", 49.7, -117.2, 120],
    ["okanagan(?: valley)?", "the Okanagan", 49.8, -119.5, 120], ["shuswap", "the Shuswap", 50.9, -119.1, 70], ["(?:south )?chilcotins?", "the Chilcotin", 51.5, -123.3, 150], ["cariboo", "the Cariboo", 52.6, -121.7, 150],
    ["sea[- ]to[- ]sky(?: corridor)?", "Sea to Sky", 50.1, -122.9, 80], ["vancouver island|île de vancouver", "Vancouver Island", 49.5, -125.6, 240, [[48.6, -124, 60], [49.1, -124.3, 35], [49.2, -125, 75], [49.9, -126, 75], [50.4, -127.2, 70]]], ["sunshine coast", "the Sunshine Coast", 49.7, -123.9, 48], ["fraser valley", "the Fraser Valley", 49.3, -121.9, 70],
    ["similkameen", "the Similkameen", 49.3, -120.3, 70], ["monashees?", "the Monashees", 50.4, -118.4, 100], ["selkirks?", "the Selkirks", 50.6, -117.3, 110], ["purcells?", "the Purcells", 50.1, -116.4, 100],
    ["kananaskis(?: country)?", "Kananaskis", 50.7, -115.1, 70], ["crowsnest(?: pass)?", "Crowsnest Pass", 49.6, -114.5, 60], ["gasp[eé](?:sie)?(?: peninsula)?", "Gaspésie", 48.8, -65.7, 140, [[49, -65, 70], [48.6, -66.2, 60], [48.5, -67.2, 45]]], ["laurentians?|laurentides", "Laurentides", 46.3, -74.6, 90],
    ["charlevoix", "Charlevoix", 47.7, -70.6, 70], ["eastern townships|estrie|cantons[- ]de[- ]l'est", "Estrie", 45.4, -71.6, 70], ["saguenay(?:[- –]lac[- ]saint[- ]jean)?", "Saguenay", 48.5, -71.3, 100], ["mauricie", "Mauricie", 46.9, -72.9, 90],
    ["cape breton(?: island)?", "Cape Breton", 46.5, -60.7, 90], ["yukon", "Yukon", 62.5, -136.5, 380], ["newfoundland|terre-neuve", "Newfoundland", 48.8, -56.3, 230], ["haliburton(?: highlands)?", "Haliburton", 45.1, -78.5, 60], ["muskokas?", "Muskoka", 45.1, -79.4, 60]]
    .map((g) => [new RegExp(`^(?:the |les? |la |l')?(?:${g[0]})$`, "i"), ...g.slice(1), new RegExp(`(?<![\\p{L}])(?:${g[0]})(?![\\p{L}])`, "iu")]);
  const regionOf = (place) => { const p = String(place || "").trim(), g = REGIONS.find(([re]) => re.test(p)); return g ? { c: [g[2], g[3]], name: g[1], R: g[4], region: true, in: typeof g[5] === "object" && Array.isArray(g[5]) ? g[5] : null } : null; };

  // What the words ask for, or null when they describe no kind of ride (the usual answers then).
  function read(q0) {
    const q = String(q0 || "").replace(/[’]/g, "'");
    if (q.trim().length < 5) return null;
    // Only a gas, camping or "can I ride here" question: the spot card's.
    const o = { q: q0, want: [], not: [], place: "", km: 0, hours: 0, away: 0, clean: "", left: [] };
    let s = q, m;
    const cut = (re, rep) => { s = s.replace(re, (x, ...a) => { const r = rep ? rep(x, ...a) : 1; return r === false ? x : typeof r === "string" ? r.padEnd(x.length) : " ".repeat(Math.max(0, x.length - 1)) + ","; }); };
    const num = (n) => +(/^\d{1,3}(?:[, ]\d{3})+$/.test(n) ? n.replace(/[, ]/g, "") : n.replace(",", ".")), MI = 1.609;   // "1,000 km" and "2,5 h"
    const N = "(\\d{1,3}(?:[, ]\\d{3})+|\\d+(?:[.,]\\d+)?)", KM = "(km|kms|kilomet\\w*|kilomèt\\w*|mi|miles?)(?![\\p{L}]| House)";
    const kmOf = (n, u) => num(n) * (/^mi/i.test(u) ? MI : 1);
    // How long, how far (blanked, so "80 km" isn't part of a place)
    cut(new RegExp(`(?:\\b(?:within|less than|under)|moins de|à moins de)?\\s*${N}\\s*-?\\s*${KM}\\s*(?:of|from|de|away)(?![\\p{L}])`, "giu"), (x, n, u) => { o.away = kmOf(n, u); return " near"; });
    cut(new RegExp(`(?:\\bwithin|dans un rayon de)\\s*${N}\\s*${KM}`, "giu"), (x, n, u) => { o.away = kmOf(n, u); });
    cut(new RegExp(`(?<![\\d.,])${N}\\s*-?\\s*${KM}`, "giu"), (x, n, u) => { o.km = kmOf(n, u); });
    // "within 30 min of Hope", "à moins de 2 h de Québec": how far out, not how long a ride (about 40 km in a straight line an hour).
    cut(new RegExp(`(?:\\b(?:within|less than|under|about)|à moins de|moins de|à)?\\s*${N}\\s*-?\\s*(h|hrs?|hours?|heures?|mins?|minutes?)\\s*(?:of|from|de|away)(?![\\p{L}])(?!\\s+(?:route|ride|riding|sortie))`, "giu"), (x, n, u) => { o.away = Math.max(15, num(n) / (/^m/i.test(u) ? 60 : 1) * 40); return " near"; });
    cut(/\b(\d+)\s*h\s*([0-5]\d)\b/giu, (x, a, b) => { o.hours = +a + +b / 60; });
    cut(/\b(\d+(?:[.,]\d+)?)\s*-?\s*(?:h|hr|hrs|hours?|heures?)(?![\p{L}])/giu, (x, n) => { o.hours = num(n); });
    cut(/\b(\d+)\s*-?\s*min(?:s|utes?)?(?![\p{L}])/giu, (x, n) => { o.hours += +n / 60; });
    cut(/\bhalf[- ]day|demi-journée/giu, () => { o.hours = 4; });
    cut(/\b(?:full|all)[- ]day|toute la journée|journée complète/giu, () => { o.hours = 7; });
    if ((m = s.match(/\b(?:avoid|without|no|not|sans|pas de)\s+(?:\p{L}+\s+)?(?:highways?|pavement|traffic|autoroutes?|asphalte)/iu))) cut(/\b(?:avoid|without|no|not|sans|pas de)\s+(?:\p{L}+\s+)?(?:highways?|pavement|traffic|autoroutes?|asphalte)/giu);
    // A place's own name keeps its words. In order: a region ("on Vancouver Island"), a name in capitals after near, in,
    // on, to... ("near Lake Louise", "to Whistler", "near 100 Mile House", "near Big White"), a feature's name in capitals
    // ("Rogers Pass"), and typed small after near or from ("near lost lake").
    const DATE = "(?:I|Today|Tomorrow|Christmas|Spring|Summer|Fall|Winter|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?|January|February|March|April|May|June|July|August|September|October|November|December|Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche|Janvier|Février|Mars|Avril|Mai|Juin|Juillet|Août|Septembre|Octobre|Novembre|Décembre)";
    const keep = [];
    const hold = (at, t) => { if (!keep.some(([a, b]) => at < b && at + t.length > a)) keep.push([at, at + t.length, t]); };
    for (const g of REGIONS) { const x = s.match(g[g.length - 1]); if (x) hold(x.index, x[0]); }
    const words = q.match(/[\p{L}']+/gu) || [], title = words.length > 3 && words.filter((w) => /^\p{Lu}/u.test(w)).length > words.length * .8;   // "Alpine Ridge Road With Views": capitals say nothing
    const CAP = "\\p{Lu}[\\p{L}'.-]*", FEAT = "(?:lakes?|pass|ridge|river|creek|falls|peak|mountain|glacier|col|hot springs?)";
    if (!title) {
      for (const x of s.matchAll(new RegExp(`(?:^|[\\s,])(?:[Nn]ear|[Aa]round|[Oo]utside(?: of)?|[Cc]lose to|[Ff]rom|[Ii]n|[Oo]n|[Aa]t|[Bb]y|[Tt]o|[Oo]f|[Tt]oward|[Pp]r[eè]s de|[Aa]utour de|[Dd]epuis|[Vv]ers|[Àà]|[Dd]e|[Dd]u|[Ss]ur|[Dd]ans) (?:the |le |la |les |l')?((?:\\d+ )?${CAP}(?: (?:(?:of|the|la|le|les|de|du|des|à|aux) )*(?:${CAP}|\\d+))*)`, "gu"))) {
        const t = x[1].replace(new RegExp(`(?: ${DATE})+(?: \\d+)?$`), ""); if (new RegExp(`^(?:FSRs?|ADV|${DATE})(?: \\d+)?$`).test(t)) continue;
        hold(x.index + x[0].lastIndexOf(x[1]), t);
      }
      for (const x of s.matchAll(new RegExp(`(?<=[\\p{Ll},.] )((?:${CAP}\\s+){1,3}(?:Lakes?|Pass|Ridge|River|Creek|Falls|Peak|Mountain|Glacier|Springs?)|(?:Lake|Mount|Mt|River|Lac|Mont|Col|Rivière|Chutes?)[ -](?:(?:de|du|des|à|la|aux|of|the) )*${CAP})(?![\\p{L}])`, "gu"))) hold(x.index, x[1]);
    }
    for (const x of s.matchAll(new RegExp(`(?:near|around|from|close to|outside|près de|pres de|autour de|depuis)\\s+(?:the |l'|la |le )?((?:lake|mount|lac|mont) (?!with|and|or|in|on|that)[\\p{L}'-]+|(?:[\\p{L}'.-]+\\s+){1,3}${FEAT})(?![\\p{L}])`, "giu"))) {
      const t = x[1];
      // "near a high ridge", "near the big lake": a description, not a name
      if (/^(?:a|an|some|any|big|high|epic|nice|alpine|mountain|the|une?|des)\s/i.test(t) || !t.split(/\s+/).some((w) => !PLAIN.has(w.toLowerCase()) && !new RegExp(`^${FEAT}$`, "i").test(w))) continue;
      hold(x.index + x[0].lastIndexOf(t), t);
    }
    const inName = (i, n) => keep.some(([a, b]) => i < b && i + n > a);
    // "alpine or subalpine" is one thing asked, not two.
    cut(new RegExp(`(?<![\\p{L}])${PRE}(?:the )?(?:alpine\\s*(?:or|and|\\/|,|&)\\s*(?:the )?sub-? ?alpine|sub-? ?alpine\\s*(?:or|and|\\/|,|&)\\s*(?:the )?alpine|(?:sub-?)?alpine? (?:ou|et) (?:sub-?)?alpine?)(?![\\p{L}])`, "giu"), (x, i, all) => { add("high", all.slice(0, i)); });
    // "not in the alpine", "without rough roads", "sans montée": asked not to have it.
    function add(k, before) {
      // It carries on over "or" ("without rough or steep roads"); "not far from a lake" and "not only" don't refuse anything.
      const l = /(?<![\p{L}])(?:no|not(?!\s+(?:too\s+|very\s+)?(?:far|only|just))|without|avoid(?:ing)?|sans|pas(?!\s+(?:trop\s+)?(?:loin|seulement|juste))|éviter|evite[rz]?|évite[rz]?|except)\s+(?:(?!and|but|et|mais|with|avec)[\p{L}']+\s+){0,3}$/iu.test(before.replace(/ {2,},/g, " x")) ? o.not : o.want;
      if (!l.includes(k)) l.push(k);
    }
    for (const k of ["fall", "sub", "alp", "ridge", "hot", "ice", "high", "view", "pass", "lake", "water", "open", "climb", "camp", "easy", "rough"]) {
      cut(WANT[k].re, (x, ...a) => { const n = a.findIndex((v) => typeof v === "number"), i = a[n]; if (inName(i, x.length)) return false; add(k, a[n + 1].slice(0, i)); });
    }
    o.not = o.not.filter((k) => !o.want.includes(k));
    if (o.want.includes("high") && (o.want.includes("alp") || o.want.includes("sub"))) o.want = o.want.filter((k) => k !== "high");
    if (o.want.includes("alp") && o.want.includes("sub")) o.want = o.want.filter((k) => k !== "alp" && k !== "sub").concat("high");
    o.clean = s.replace(/[\s,]*,[\s,]*/g, ", ").replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
    // Where: the last words after near, around, from, in... that aren't ride words.
    const real = (t) => { const w = t.split(/\s+/); while (w.length && PLAIN.has(w[w.length - 1].toLowerCase())) w.pop(); while (w.length && PLAIN.has(w[0].toLowerCase())) w.shift(); return w.join(" "); };
    if (keep.length) o.place = keep.slice().sort((x, y) => x[0] - y[0])[keep.length - 1][2].trim();
    else for (const x of s.matchAll(PLACE_AT)) {
      let t = x[2].split(/\s+(?:with|and|or|for|on|in|that|to|where|avec|et|ou|pour|sur|dans|qui|today|tomorrow|this|next|demain|aujourd'hui)(?=\s|$)/i)[0];
      t = real(t);
      if (t.length >= 3) o.place = t;
    }
    // "ride to whistler with big views": only when nothing else named a place.
    if (!o.place) {
      const x = s.match(/(?:ride|trip|road|go|going|up|head|heading|out)\s+to\s+([\p{L}][\p{L}'.-]*(?: [\p{L}][\p{L}'.-]*){0,3})/iu);
      const t = x ? real(x[1].split(/\s+(?:with|and|or|for|on|in|that|to|where|near|around|from|avec|today|tomorrow|this|next)(?=\s|$)/i)[0]) : "";
      if (t.length >= 3 && !/^(?:explore|see|do|find|enjoy|discover|visit|check|look|camp|swim|try|take|get|reach)(?!\p{L})/iu.test(t)) o.place = t;
    }
    // From one place to another: a ride to plan, not one to look for.
    const ab = o.clean.match(RIDE_AB), a1 = ab && real(ab[1]), b1 = ab && real(ab[2]);
    o.ab = !!(a1 && b1 && a1.length > 2 && b1.length > 2);
    const inPlace = new Set(o.place.toLowerCase().split(/[^\p{L}']+/u));
    o.left = o.clean.toLowerCase().split(/[^\p{L}']+/u).filter((w) => w.length > 2 && !PLAIN.has(w) && !inPlace.has(w));
    // Gas, a campsite, a hot spring or "easy" by itself isn't a kind of road: the usual answers know those better.
    if (!o.want.some((k) => !/^(?:camp|hot|easy|rough|climb)$/.test(k))) return null;
    if (/^(?:lakes?|rivers?|mount|mt|lac|mont|col|pass|creek|falls)\s+(?:of|on|de|du|des|à)(?![\p{L}])/iu.test(q.trim()) && !/(?<![\p{L}])(?:with|near|ride|road|avec|près)(?![\p{L}])/iu.test(q)) return null;   // "Lake of the Woods"
    // A place's own name ("Duffey Lake Road", "Flute Ridge"): a word nobody knows, and nothing that describes.
    if (o.want.length === 1 && !o.not.length && o.left.length && !o.place && !/(?<![\p{L}])(?:with|near|along|over|on|to|by|a|an|the|ride|some|somewhere|avec|sur|une?|des|le long|près)(?![\p{L}])/iu.test(q)) return null;
    return o;
  }
  // Ask's AI (ask.js) read it too: anything it names that the phone missed is added.
  function merge(o, ai) {
    const t = [...(ai.words || []), ai.summary || ""].join(", "), x = t ? read(t) : null;
    const r = o || (x ? { q: ai.q, want: [], not: [], place: "", km: 0, hours: 0, away: 0, left: [], clean: "" } : null);
    if (!r) return null;
    if (x) x.want.forEach((k) => { if (!r.want.includes(k) && !r.not.includes(k) && !(k === "high" && (r.want.includes("alp") || r.want.includes("sub"))) && !((k === "alp" || k === "sub") && r.want.includes("high"))) r.want.push(k); });
    if (!r.place && ai.place && !ai.near_me) r.place = ai.place;
    if (!r.hours && ai.hours) r.hours = ai.hours;
    if (!r.km && ai.km) r.km = ai.km;
    if (!r.away && ai.km_away) r.away = ai.km_away;
    return r.want.length ? r : null;
  }

  // ---------- 2. the roads ----------
  let idxP = null;
  const cells = new Map();
  const getJ = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  const index = () => idxP || (idxP = getJ("data/moto-views/index.json").catch((e) => { idxP = null; throw e; }));
  const cell = (k) => { if (!cells.has(k)) cells.set(k, getJ(`data/moto-views/${k}.json`).then((j) => (j.roads || []).map((r, i) => ({ ...r, id: `${k}:${i}` }))).catch((e) => { cells.delete(k); throw e; })); return cells.get(k); };
  function decode(str) {
    const out = []; let i = 0, a = 0, b = 0;
    while (i < str.length) for (const w of [0, 1]) {
      let sh = 0, v = 0, c; do { c = str.charCodeAt(i++) - 63; v |= (c & 31) << sh; sh += 5; } while (c >= 32);
      v = v & 1 ? ~(v >> 1) : v >> 1; if (w) { b += v; out.push([a / 1e5, b / 1e5]); } else a += v;
    }
    return out;
  }
  const lineOf = (r) => r.line || (r.line = decode(r.g));
  // The part of the line between two fractions of its length.
  function part(line, f0, f1) {
    const d = [0]; for (let i = 1; i < line.length; i++) d.push(d[i - 1] + kmB(line[i - 1], line[i]));
    const L1 = d[d.length - 1], at = (f) => { const x = f * L1; let i = 1; while (i < d.length - 1 && d[i] < x) i++; const t = d[i] > d[i - 1] ? (x - d[i - 1]) / (d[i] - d[i - 1]) : 0; return [line[i - 1][0] + t * (line[i][0] - line[i - 1][0]), line[i - 1][1] + t * (line[i][1] - line[i - 1][1])]; };
    return [at(f0), ...line.filter((_, i) => d[i] > f0 * L1 && d[i] < f1 * L1), at(f1)];
  }
  // The stretch to ride: everything asked that has one on this road, taken together.
  function stretch(r, want) {
    let a = 1, b = 0;
    for (const k of want) {
      const key = WANT[k].k, g = key === "hi" ? [r.sg.al, r.sg.su].filter(Boolean) : key === "ps" ? (r.ps != null ? [[Math.max(0, r.ps - .1), Math.min(1, r.ps + .1)]] : []) : key && r.sg[key] ? [r.sg[key]] : [];
      g.forEach(([x, y]) => { a = Math.min(a, x); b = Math.max(b, y); });
    }
    return b > a ? [a, b] : [0, 1];
  }
  const has = (k, r) => { const w = WANT[k]; return w.has ? !!w.has(r) : w.k && w.k !== "ps" ? !!r[w.k] : w.s(r) > 0; };
  // The kind of road asked for decides, all of it together: one thing missing pulls the whole score down, and a road with
  // everything asked comes before one that lacks something. A campsite, a waterfall or an easy surface on it then counts
  // for less: an alpine road without a campsite beats a campsite in the valley.
  const EXTRA = /^(?:camp|fall|hot|easy|rough)$/;
  // Where no view is wide (most of Ontario), the widest ones there are what was asked for.
  const look = (r) => r.vw * (.4 + .6 * cap1((r.dn || 0) / 300));
  function score(r, want, not = [], widest = 0) {
    const kind = want.some((k) => !EXTRA.test(k));
    let t = 0, n = 0, x = 1;
    for (const k of want) {
      if (kind && EXTRA.test(k)) { x *= .6 + .4 * WANT[k].s(r); continue; }
      const w = WANT[k].w, near = k === "view" && widest ? .75 * look(r) / widest : 0;
      t += w * Math.log(.12 + .88 * Math.max(near, WANT[k].s(r))); n += w; if (!has(k, r) && near < .5) x *= .6;
    }
    for (const k of not) if (has(k, r)) x *= EXTRA.test(k) ? .5 : .3;
    return (n ? Math.exp(t / n) : 1) * x * (r.ret ? .45 : 1) * (.9 + .1 * cap1(r.vw / 80));
  }
  async function near(c, R) {
    const j = await index(), k = Math.cos((c[0] * Math.PI) / 180), dl = R / 110.57, dn = R / (111.32 * k), ks = [];
    for (let a = Math.floor(c[0] - dl); a <= Math.floor(c[0] + dl); a++) for (let b = Math.floor(c[1] - dn); b <= Math.floor(c[1] + dn); b++) if (j.cells[`${a}_${b}`]) ks.push(`${a}_${b}`);
    let bad = 0;
    const got = await Promise.all(ks.map((x) => cell(x).catch(() => { bad++; return []; })));
    if (ks.length && bad === ks.length) throw new Error("no data");
    return { roads: got.flat(), built: j.built };
  }
  function pick(roads, c, R, ride, from, far) {
    const want = ride.want;
    let widest = 0;
    if (want.includes("view")) {
      const by = roads.filter((r) => { const l = lineOf(r); return kmB(c, l[l.length >> 1]) < R; });
      if (by.length && by.filter((r) => has("view", r)).length < 3) widest = Math.max(...by.map(look));
    }
    const out = [];
    for (const r of roads) {
      const s = score(r, want, ride.not, widest); if (s < .1) continue;
      const l = lineOf(r), d = Math.min(kmB(c, l[0]), kmB(c, l[l.length >> 1]), kmB(c, l[l.length - 1]));
      if (d > R) continue;
      // The length or time asked, before the route planner's own time: roads wind about 1.4 times the straight line.
      const df = from === c ? d : from ? kmB(from, l[l.length >> 1]) : 0;
      const all = df * 2.8 + Math.min(r.km, 20) * 2;
      if (ride.km && all > ride.km * 1.35 || ride.hours && all / 45 > ride.hours * 1.35) continue;
      out.push({ r, s, d, wide: widest && look(r) >= widest * .6, v: s * (far ? 1 : Math.exp(-d / 90)) });
    }
    out.sort((a, b) => b.v - a.v);
    // Not two pieces of the same road, nor two roads on the same hillside, in the first ones.
    const first = [], rest = [];
    for (const x of out) (first.length < 24 && !first.some((y) => (y.r.n && y.r.n === x.r.n && kmB(lineOf(y.r)[0], lineOf(x.r)[0]) < 45) || kmB(lineOf(y.r)[lineOf(y.r).length >> 1], lineOf(x.r)[lineOf(x.r).length >> 1]) < 3) ? first : rest).push(x);
    return first.concat(rest);
  }

  // ---------- 3. checked, and drawn ----------
  const COLS = ["#5f3dc4", "#1098ad", "#a61e4d", "#2b4c9b"];   // Day ride's, and one more
  const PER = 4;
  const layer = L.layerGroup();
  let st = null, next = null, seq = 0;
  const late = (p, ms) => Promise.race([p, new Promise((ok) => setTimeout(() => ok(undefined), ms))]);

  // ask: read()'s answer; at: { c, name, you, mid }. true when it answered (also when nothing fits).
  async function find(ask, at, stale) {
    next = null;
    const my = ++seq, off = () => my !== seq || (stale && stale());
    let R = at.region ? at.R : ask.away || (ask.hours ? Math.max(30, Math.min(220, ask.hours * 20)) : ask.km ? Math.max(20, Math.min(220, ask.km / 2.6)) : 110), wider = 0;
    // A region named: its roads, and the ride starts where you are when that is within a day's ride (400 km).
    const y = at.region && H.you ? H.you() : null, from = !at.region ? at : y && kmB(y, at.c) < 400 ? { c: y, you: true } : null;
    let data;
    try { data = await near(at.c, R); } catch (e) { return { err: navigator.onLine ? "load" : "signal" }; }
    if (off()) return null;
    const c = at.c, origin = from && from.c;
    if (at.in) data.roads = data.roads.filter((r) => { const l = lineOf(r), m = l[l.length >> 1]; return at.in.some((g) => kmB(m, g) < g[2]); });
    let list = pick(data.roads, c, R, ask, origin, at.region);
    const good = (l) => l.filter((x) => x.s >= .5).length;
    // Nothing close that really fits: farther, and the card says so (not past a distance or a length asked for).
    if (!ask.away && !ask.hours && !ask.km && !at.region && good(list) < 2) {
      const far = await near(at.c, 240).catch(() => null);
      if (off()) return null;
      const l2 = far ? pick(far.roads, c, 240, ask, origin) : [];
      if (good(l2) > good(list)) { list = l2; wider = 240; }
    }
    // (kept aside until it is shown: the card on screen still belongs to the question before)
    const nu = { my, ask, at, from, list, wider, built: data.built, page: 0, shown: [] };
    const first = list.slice(0, 12);
    // The times are in before anything shows: the first ones in order of fit and riding time, not straight-line distance.
    const order = nu.order = () => {
      const v = (x) => x.s * Math.exp(-(x.t != null ? x.t / 3600 : x.lost ? Math.max(3.5, x.d / 20) : x.d / 35) / 4.5);
      first.sort((a, b) => v(b) - v(a)); nu.list.splice(0, first.length, ...first);
    };
    const timed = reach(nu, first, () => { if (!nu.open) order(); });
    await late(timed, 700);   // the times usually come in well under a second; if not, the rides show and the times fill in
    if (off()) return null;
    nu.timed = timed;
    next = nu;
    return { n: list.length };
  }
  // The route planner's time to both ends of each stretch. A road no motorcycle route reaches is dropped.
  async function reach(s, xs, quick) {
    const fresh = xs.filter((x) => !x.asked);
    fresh.forEach((x) => { x.asked = 1; const [a, b] = stretch(x.r, s.ask.want); x.seg = part(lineOf(x.r), a, b); x.skm = Math.max(.2, x.r.km * (b - a)); });
    if (!H.timesTo || !s.from) return;
    // The route server answers nothing at all when one point is over 150 km away: those are asked one by one, below.
    const ends = (x) => [x.seg[0], x.seg[x.seg.length - 1]], far = (x) => Math.max(...ends(x).map((p) => kmB(s.from.c, p))) > 140;
    fresh.forEach((x) => { x.lost = far(x); });
    const by = fresh.filter((x) => !x.lost), t = by.length ? (await H.timesTo(s.from.c, by.flatMap(ends), "dirt").catch(() => null)) || [] : [];
    by.forEach((x, i) => {
      const a = t[i * 2], b = t[i * 2 + 1];
      if (!a || !b) return;   // no answer: shown without a time
      if (a.t == null && b.t == null && H.wayTo) x.lost = true; else settle(s, x, a, b);
    });
    if (quick) quick();
    // "No way" from the quick table is often only far: the ones on screen are asked with a full route each.
    await Promise.all(live(s).slice(s.page * PER, s.page * PER + PER).filter((x) => x.lost).map(async (x) => {
      x.lost = false;
      const [a, b] = await Promise.all(ends(x).map((p) => (H.wayTo ? H.wayTo(s.from.c, p, "dirt").catch(() => null) : null)));
      if (a || b) settle(s, x, a || { t: null }, b || { t: null }, !a || !b);   // no answer: the card keeps the straight-line distance
    }));
  }
  // The riding time to a road's two ends: neither reached, or too long for the time asked, and it isn't listed.
  function settle(s, x, a, b, half) {
    const ok = [a, b].map((q) => (q.t != null && q.off < .4 ? q.t : null));
    if (ok[0] == null && ok[1] == null) { if (!half) x.gone = 1; return; }
    if (ok[0] == null || (ok[1] != null && ok[1] < ok[0])) x.seg.reverse();
    x.half = ok[0] == null || ok[1] == null;   // only one end is reached: there and back to it
    x.t = Math.min(...ok.filter((v) => v != null));
    if (s.ask.hours && (x.t * 2 + (x.skm / 25) * 3600) / 3600 > s.ask.hours * 1.15) x.gone = 1;
  }
  const live = (s = st) => s.list.filter((x) => !x.gone);
  const shownNow = () => live().slice(st.page * PER, st.page * PER + PER);

  const nameOf = (r) => (r.n ? `<span translate="no">${esc(r.n)}</span>` : r.of ? `<span>Dirt road off</span> <span translate="no">${esc(r.of)}</span>` : r.nr ? `<span>Dirt road near</span> <span translate="no">${esc(r.nr)}</span>` : "<span>Dirt road with no name</span>");
  const plainName = (r) => r.n || r.of || r.nr || "";
  const tick = '<path d="M5 12.5l4.5 4.5L19 7.5"/>', dash = '<path d="M6 12h12"/>';
  function cardHtml(x, i) {
    const r = x.r, W1 = st.ask.want, c = COLS[i];
    const chips = W1.map((k) => { const w = WANT[k], y = has(k, r), v = y ? w.v(r) : ""; const t = y || (k === "view" && x.wide); return `<li class="${t ? "y" : "n"}">${svg(t ? tick : dash, 14)}<span>${y ? w.y : k === "view" && x.wide ? "One of the wider views around here" : w.n}</span>${v ? ` <b>${esc(v)}</b>` : ""}</li>`; }).concat(st.ask.not.map((k) => `<li class="${has(k, r) ? "n" : "y"}">${svg(has(k, r) ? dash : tick, 14)}<span>${has(k, r) ? WANT[k].y : WANT[k].n}</span></li>`)).join("");
    // What else it has, not asked: the two that stand out most.
    const more = ["ridge", "alp", "ice", "pass", "lake", "water", "view", "fall", "hot"].filter((k) => !W1.includes(k) && !st.ask.not.includes(k) && !(k === "alp" && W1.includes("high")) && !(k === "water" && (W1.includes("lake") || r.lk)) && has(k, r) && WANT[k].s(r) >= .5).slice(0, 2)
      .map((k) => `<span>${WANT[k].y}</span>${WANT[k].v(r) ? ` ${esc(WANT[k].v(r))}` : ""}`);
    const kv = (k, v) => `<div class="mf-kv"><span>${k}</span><b>${v}</b></div>`;
    const rough = ["", "smooth gravel or dirt", "some bumps and ruts", "rough", "very rough or 4x4"][r.r || 0];
    const bad = x.shut ? `<p class="mf-shut">${svg(IC.warn, 16)}<span>${esc(x.shut)}</span></p>` : "";
    return `<article class="mf-ride" style="--c:${c}" data-ride="${i}">${bad}
      <h4>${nameOf(r)}</h4>
      <ul class="mf-fit">${chips}</ul>
      ${x.t != null ? kv("To get there", `<span>about</span> ${esc(fmtH(x.t))}`) : (st.from && !st.from.you || !st.at.region ? kv("Straight-line distance", esc(fmtKm(x.d))) : "")}
      ${kv("Length", esc(fmtKm(r.km)))}
      ${r.ps != null && W1.includes("pass") ? "" : kv("Highest point", esc(ele(r.el[1])))}
      ${(r.dn || 0) >= 200 && (W1.includes("view") || r.vw >= 45) ? kv("Height above the land in sight", `<span>up to</span> ${esc(ele(r.dn))}`) : ""}
      ${rough ? kv("Surface in OpenStreetMap", rough) : ""}
      ${more.length ? kv("Also", more.join(" · ")) : ""}
      ${x.snow != null ? kv("Snow on the ground now", `${esc(cmOf(x.snow))}`) : ""}
      ${r.ret ? `<p class="mt-note">Its BC forest road permit has ended: the road may be deactivated or grown in.</p>` : ""}
      <div class="mt-row">${x.shut ? "" : `<button type="button" class="mt-pill go" data-plan="${i}"${x.chk ? "" : " disabled"}>${svg(IC.loop, 16)}${x.chk ? "Plan this ride" : "Checking closures…"}</button>`}<button type="button" class="mt-pill" data-see="${i}">${svg(IC.pin, 16)}Show on the map</button></div></article>`;
  }
  const css = document.createElement("style");
  css.textContent = `
#motoPane .mf-ride { border: 1px solid var(--line); border-left: 5px solid var(--c); border-radius: 10px; padding: 9px 10px; display: flex; flex-direction: column; gap: 6px; margin: 8px 0 0; }
#motoPane .mf-ride h4 { margin: 0; font-size: .98rem; }
#motoPane .mf-fit { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 5px; }
#motoPane .mf-fit li { display: inline-flex; align-items: center; gap: 4px; font-size: .78rem; padding: 3px 9px 3px 6px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip, #eef1f4); }
#motoPane .mf-fit li.y svg { color: var(--c); }
#motoPane .mf-fit li.n { color: var(--muted); background: none; }
#motoPane .mf-kv { display: flex; justify-content: space-between; gap: 10px; font-size: .82rem; }
#motoPane .mf-kv > span { color: var(--muted); }
#motoPane .mf-kv > b { text-align: right; font-weight: 650; }
#motoPane .mf-shut { display: flex; gap: 6px; margin: 0; font-size: .84rem; font-weight: 700; color: #b42318; }
#motoPane .mf-you { margin: 0; font-size: .9rem; }
#motoPane .mf-you q { font-weight: 650; }`;
  document.head.append(css);

  function card() {
    let el = $("mtFind");
    if (el) return el;
    const by = $("mtDay") || $("mtRoute");
    el = document.createElement(by ? by.tagName : "section");
    el.id = "mtFind"; el.className = by ? by.className : "mt-card"; el.hidden = true;
    if (by) by.after(el); else $("motoPane").append(el);
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || !st) return;
      if (b.matches(".mt-x")) return close();
      if (b.dataset.plan) return plan(shownNow()[+b.dataset.plan]);
      if (b.dataset.see) { const x = shownNow()[+b.dataset.see]; map.fitBounds(L.latLngBounds(lineOf(x.r)).pad(.25)); return; }
      if (b.dataset.f === "again") return window.tfAsk && window.tfAsk.open(st.ask.q);
      if (b.dataset.f === "more") { st.page = (st.page + 1) * PER < live().length ? st.page + 1 : 0; next = null; show(); }
    });
    return el;
  }
  const whereTxt = (at) => (at.you ? "<span>near you</span>" : at.mid ? "<span>near the middle of the map</span>" : `<span>near</span> <span translate="no">${esc(at.name)}</span>`);
  function render() {
    const el = card(), xs = shownNow(), all = live().length, unsure = xs.filter((x) => x.chk === "part" && !x.shut), snow = xs.some((x) => x.snow != null);
    el.hidden = false;
    el.innerHTML = `<header>${svg(IC.loop)}<h3>Rides like you described</h3><button type="button" class="mt-x" aria-label="Close">${svg(IC.x, 16)}</button></header>
      <p class="mf-you"><q>${esc(st.ask.q)}</q> ${st.at.name && st.ask.q.toLowerCase().includes(String(st.ask.place || st.at.name).toLowerCase()) ? "" : whereTxt(st.at)}</p>
      <div class="mt-row"><button type="button" class="mt-pill" data-f="again">Change the words</button></div>
      ${xs.length ? "" : `<p class="mt-note">No dirt road like that was found around there. Ask for fewer things, more time, or another place.</p>`}
      ${st.wider && xs.length ? `<p class="mt-note"><span>Few roads fit close by: these are up to</span> ${esc(fmtKm(st.wider))} <span>away.</span></p>` : ""}
      ${xs.map(cardHtml).join("")}
      ${unsure.length ? `<p class="mt-note mf-part"><span>Closures not fully checked (weak signal?). Plan this ride checks them again.</span>${unsure.length < xs.length ? ` ${esc(unsure.map((x) => x.r.n || "").filter(Boolean).join(", "))}` : ""}</p>` : ""}
      ${all > PER ? `<div class="mt-row"><button type="button" class="mt-pill" data-f="more">${(st.page + 1) * PER < all ? "Show other rides" : "Back to the best matches"}</button></div>` : ""}
      ${xs.length ? `<p class="mt-note"><span>Estimates, measured along each road from terrain heights (AWS Terrain Tiles), satellite land cover (ESA WorldCover 2021) and OpenStreetMap. Roads updated</span> ${esc(new Date(st.built).toLocaleDateString(document.documentElement.lang || undefined, { month: "short", day: "numeric", year: "numeric" }))}<span>.</span> <span>Times: the route planner's estimate (Valhalla).</span>${snow ? ` <span>Snow: Environment Canada's snow analysis (CaLDAS, 2.5 km grid), read</span> ${esc(new Date(st.snowAt).toLocaleTimeString(document.documentElement.lang || undefined, { hour: "numeric", minute: "2-digit" }))}<span>.</span>` : ""} <span>A road on the map may be gated, private, washed out or overgrown.</span></p>` : ""}
      ${window.tfRiskLine ? window.tfRiskLine() : ""}`;
  }
  function draw() {
    layer.clearLayers();
    shownNow().forEach((x, i) => {
      const go = () => { const el = document.querySelector(`#mtFind [data-ride="${i}"]`); if (el && H.showCard) H.showCard(el); };
      layer.addLayer(L.polyline(lineOf(x.r), { color: COLS[i], weight: 4, opacity: .75 }).on("click", go));
      if (x.seg) layer.addLayer(L.polyline(x.seg, { color: COLS[i], weight: 7, opacity: .95 }).on("click", go));
      const mid = (x.seg || lineOf(x.r)), at = mid[mid.length >> 1];
      if (window.tfPinDot) layer.addLayer(window.tfPinDot(at, { icon: "binoculars", c: COLS[i], side: 28, title: plainName(x.r) || "Dirt road", tfSub: "Ride" }).on("click", go));
    });
    layer.addTo(map);
  }
  // The card and the lines: at once, then the closures and the snow fill in.
  function show() {
    if (next) { st = next; next = null; }
    if (!st) return;
    const s = st, page = s.page;
    s.open = 1;
    if (H.toPanel) H.toPanel();
    render(); draw();
    const xs = shownNow();
    if (xs.length) map.fitBounds(L.latLngBounds(xs.flatMap((x) => lineOf(x.r))).pad(.12));
    const el = card();
    if (H.showCard) H.showCard(el);
    const same = () => st === s && s.page === page && !el.hidden;
    const again = () => { if (same()) { render(); draw(); } };
    (async () => {
      await s.timed; if (!same()) return;
      if (!s.sorted) { s.sorted = 1; if (!page) s.order(); }   // once, as the last riding times fill in
      // A dropped one lets the next one up, which needs its own check.
      for (let i = 0; i < 6 && shownNow().some((x) => !x.asked || x.lost); i++) { await reach(s, shownNow()).catch(() => {}); if (!same()) return; }
      again();
      const now = shownNow();
      snowOf(now).then(() => { s.snowAt = Date.now(); again(); }).catch(() => {});
      await Promise.all(now.map((x) => shutOf(x).then(again)));
    })();
  }
  async function snowOf(xs) {
    const Lm = window.tfLoam;
    if (!Lm || !Lm.snowReady || !Lm.snowLL) return;
    const at = xs.map((x) => (x.seg || lineOf(x.r))[(x.seg || lineOf(x.r)).length >> 1]);
    await Lm.snowReady(at.map((p) => `${p[0]},${p[1]}`));
    xs.forEach((x, i) => { const v = Lm.snowLL(at[i][0], at[i][1]); if (v != null) x.snow = Math.round(v); });
  }
  // A closure on the stretch itself leads the card, with its source in the words (rule 13), and takes Plan this ride away.
  // Until it is checked there is no plan button; a check that didn't load everything says so.
  async function shutOf(x) {
    if (x.chk === "ok" || !H.checkLoop) { x.chk = x.chk || "part"; return; }
    const line = x.seg || lineOf(x.r);
    let c = null;
    try { c = await late(H.checkLoop({ line, km: x.skm || x.r.km, legAt: [[0, line.length]], parts: [] }, []), 12000); } catch { c = null; }
    const k = c && c.closures, hit = k && (k.items || []).find((i) => i.stop && i.type !== "season" && i.type !== "narrow");
    x.chk = k && !(k.failed || []).length ? "ok" : "part";
    if (hit) x.shut = hit.label;
  }
  function plan(x) {
    if (!x) return;
    logUse("pick", "Ask moto ride");
    const seg = x.seg || lineOf(x.r), a = seg[0], b = seg[seg.length - 1], s = st, r = x.r;
    // No start near the region named: the road itself, to add your start to.
    const f = s.from, pts = f ? [{ ll: f.c, name: f.you ? "Where you are" : f.mid ? "The middle of the map" : f.name }] : [];
    pts.push({ ll: a, name: plainName(r) });
    if (!x.half && kmB(a, b) > .3) pts.push({ ll: b, name: plainName(r) });
    hide();
    H.planAsk({ pts, loop: !!f, style: "dirt" });
  }
  function hide() { const el = $("mtFind"); if (el) el.hidden = true; layer.remove(); }
  function close() { seq++; next = null; hide(); layer.clearLayers(); st = null; }
  window.addEventListener("tf:sport", () => { if (!document.body.classList.contains("sport-moto") && st) hide(); });

  window.tfMotoFind = { plain: (t) => String(t || "").toLowerCase().split(/\s+/).every((w) => PLAIN.has(w)), read, merge, regionOf, find, show, close, score, WANT, state: () => st };
})();
