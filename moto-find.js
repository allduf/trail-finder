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
    ridge: { w: 1.3, k: "rg", re: W("ridge(?:s| ?lines?| ?tops?)?(?: (?:road|roads|ride|top))?|spine|crest", "crêtes?|cretes?|arêtes?|aretes?|ligne de crête"),
      s: (r) => cap1(len(r, "rg") / 2.5), y: "On a ridge top", n: "Not on a ridge top", v: (r) => fmtKm(r.rg) },
    alp: { w: 1.2, k: "al", re: W("alpine|above (?:the )?tree ?-?line|above (?:the )?trees|high alpine", "alpin(?:e|es|s)?|au-dessus de la (?:limite|ligne) des arbres|haute montagne"),
      s: (r) => cap1(len(r, "al") / 2 + len(r, "su") / 20), y: "Above the treeline", n: "Not above the treeline", v: (r) => fmtKm(r.al), has: (r) => r.al },
    sub: { w: 1.1, k: "su", re: W("sub-? ?alpine|near (?:the )?tree ?-?line|at tree ?-?line", "sub-?alpin(?:e|es|s)?"),
      s: (r) => cap1((len(r, "su") + len(r, "al") * .5) / 3), y: "Near the treeline", n: "Not near the treeline", v: (r) => fmtKm(r.su), has: (r) => r.su },
    // "alpine or subalpine", "up high": either one
    high: { w: 1.2, k: "hi", re: W("up high|high above|above the clouds|highest(?: roads?)?|somewhere high|to the (?:top|summit)|high(?! ?-?(?:way|line|street|school|quality|speed|clearance|land))|high (?:up|elevation|country|road|roads|altitude|mountain|mountains|places?)|mountain ?tops?|(?:the )?(?:highest|top) (?:road|roads|spot|spots)|summits?|(?:mountain )?peaks?|way up", "en altitude|au-dessus des nuages|(?:le |la |les )?plus haute?s?|sommets?|en hauteur|en haut(?: d'une montagne| des montagnes)?|haute?s?(?!-| saison)|très haut"),
      s: (r) => cap1((len(r, "al") + len(r, "su")) / 3), y: "Alpine or subalpine", n: "Not alpine or subalpine", v: (r) => fmtKm(Math.min(r.km, len(r, "al") + len(r, "su"))), has: (r) => len(r, "al") + len(r, "su") > 0 },
    view: { w: 1.2, k: "vk", re: W("(?:mountain )?views?(?: ?points?)?(?: of (?:the )?(?:mountains?|peaks|valley|rockies))?|sunsets?|sunrises?|vistas?|scenery|scenic|panoram(?:a|as|ic)|lookouts?|see (?:forever|everything|for miles|far)", "vues?(?: (?:sur|de|des) (?:les |la )?(?:montagnes?|vallée))?|couchers? de soleil|panoramas?|panoramiques?|paysages?|points? de vue|belvédères?|belvederes?"),
      s: (r) => Math.max(cap1((r.vw - 20) / 50) * (.2 + .8 * cap1((r.dn || 0) / 600)), cap1(len(r, "sv") / 2) * (.4 + .4 * cap1((r.dn || 0) / 300))), y: "Wide view", n: "Little view", v: (r) => (r.vk || r.sv ? fmtKm(r.vk || r.sv) : ""), has: (r) => r.vk || r.vw >= 45 || len(r, "sv") >= 1 },   // (the sea in sight is one)
    ice: { w: 1, k: "ic", re: W("glaciers?|ice ?fields?", "glaciers?|champs? de glace"),
      s: (r) => cap1(len(r, "ic") / 2), y: "Glaciers in sight", n: "No glacier in sight", v: (r) => fmtKm(r.ic) },
    lake: { w: 1.1, k: "lk", re: W("lake(?:s|side|shore|front)?(?: road)?", "lacs?|bord du lac"),
      s: (r) => cap1(len(r, "lk") / 2.5), y: "Beside a lake", n: "Not beside a lake", v: (r) => (r.on && r.on.lake) || fmtKm(r.lk) },
    river: { w: 1, k: "wa", re: W("(?:river|creek)(?:s|side|bank)?(?: road)?", "rivières?|rivieres?|ruisseaux?"),
      s: (r) => cap1((len(r, "wa") - len(r, "lk") - len(r, "se")) / 3), y: "Beside a river or creek", n: "Not beside a river", v: (r) => fmtKm(len(r, "wa") - len(r, "lk") - len(r, "se")), has: (r) => len(r, "wa") - len(r, "lk") - len(r, "se") >= .6 },
    sea: { w: 1.2, k: "se", re: W("(?:ocean|sea)(?:side|shore|front)?(?: road)?|coast(?:al|line)?(?! mountains?| range)(?: road)?", "(?:bord de (?:la )?)?mer|océan|fleuve|côtiers?|côtières?|la côte"),
      s: (r) => cap1(len(r, "se") / 2), y: "Beside the sea", n: "Not beside the sea", v: (r) => fmtKm(r.se) },
    seav: { w: 1.2, k: "sv", re: W("(?:ocean|sea|coastal|pacific|atlantic) views?|views? (?:of|over|on) (?:the )?(?:ocean|sea|pacific|atlantic|coast|bay|gulf|strait)|overlook(?:ing|s)? the (?:ocean|sea|bay)", "vues? sur (?:la mer|le fleuve|le golfe|l'océan|la baie)"),
      s: (r) => cap1(len(r, "sv") / 2), y: "The sea in sight", n: "The sea isn't in sight", v: (r) => fmtKm(r.sv) },
    lakev: { w: 1.2, k: "wv", re: W("(?:lake|water) views?|views? (?:of|over|on|above) (?:the |a )?(?:lakes?|water)|overlook(?:ing|s)? (?:the |a )?(?:lakes?|water)|above (?:the |a )?lake", "vues? sur (?:le |les |un |des )?(?:lacs?|l'eau)"),
      s: (r) => cap1(len(r, "wv") / 2) * (.6 + .4 * cap1((r.dn || 0) / 300)), y: "A lake or river in sight", n: "No lake or river in sight", v: (r) => fmtKm(r.wv) },
    water: { w: 1, k: "wa", re: W("(?:water|shore)(?:s|side|line|front)?(?: road)?", "l'eau|eau|bord de l'eau"),
      s: (r) => cap1(len(r, "wa") / 3), y: "Beside water", n: "Not beside water", v: (r) => fmtKm(r.wa) },
    pass: { w: 1.1, k: "ps", re: W("(?:mountain |high )?pass(?:es)?|summit pass", "cols?(?: de montagne)?"),
      s: (r) => (r.ps != null ? .6 + .4 * cap1((r.el[1] - 800) / 900) : 0), y: "Over a pass", n: "No pass on it", v: (r) => ele(r.el[1]) },
    mtn: { w: 1, re: W("mountains?(?:ous)?|foothills", "montagnes?|montagneux|montagneuses?"),
      s: (r) => cap1(((r.dn || 0) / 600 + r.vw / 60 + r.up / 900) / 2.4), y: "Mountain country", n: "Not in the mountains", v: () => "", has: (r) => (r.dn || 0) >= 350 || r.up >= 600 },
    hill: { w: 1, re: W("(?<!ski )hills?(?! ?-?climb)|hilly|rolling", "collines?|vallonnée?s?|côteuse?s?"),
      s: (r) => cap1((r.up / Math.max(1.5, r.km) - 5) / 30), y: "Hilly", n: "Fairly flat", v: () => "", has: (r) => r.up / Math.max(1.5, r.km) >= 14 },
    twist: { w: .9, re: W("twist(?:y|ies|ing)|winding|wind(?:s|y) road|curv(?:y|es)|corners|switch ?backs?", "sinueux|sinueuses?|virages?|courbes?|lacets?|tortueux"),
      s: (r) => cap1((turns(r) - 50) / 130), y: "Lots of turns", n: "Fairly straight", v: () => "", has: (r) => turns(r) >= 110 },
    remote: { w: .8, re: W("remote|isolated|(?:not|don't|never|without) (?:see|seeing|meet|meeting) (?:anyone|anybody|people|a soul)|there (?:are|is) no (?:people|one|body|traffic)|secluded|quiet|peaceful|lonely|wilderness|middle of nowhere|away from (?:people|it all|everything|the crowds?|crowds|town|civili[sz]ation)|(?:no|without|low|little) (?:traffic|people|crowds?|cars)|off the beaten (?:path|track)|less travell?ed", "(?:sans voir|voir) personne|isolée?s?|tranquilles?|reculée?s?|perdue?s?|loin de tout|au milieu de nulle part|(?:sans|pas de|peu de) (?:trafic|monde|circulation|voitures)|peu fréquentée?s?"),
      s: (r) => cap1((r.rm || 0) / 20), y: "Far from towns", n: "Not far from a town", v: (r) => fmtKm(r.rm), has: (r) => r.rm >= 12 },
    low: { w: 1, re: W("snow[- ]?free|(?:no|without|below the|under the) snow(?: ?-?line)?|low(?:er)? elevation|valley bottom|not snowed in|not under snow", "sans neige|pas de neige|(?:en )?basse altitude|fond de (?:la )?vallée"),
      s: (r) => cap1(1.1 - r.el[1] / 1400), y: "Lower road", n: "Higher road", v: () => "", has: (r) => r.el[1] <= 900 },
    mine: { w: 2.2, re: W("(?:old |abandoned |historic )*(?:mines?|ghost ?towns?|gold rush|mining)(?: sites?| road| country)?", "(?:vieilles? |anciennes? )?mines?|villages? (?:fantômes?|abandonnés?)"),
      s: (r) => (r.on && r.on.mine != null ? 1 : 0), y: "Old mine or ghost town", n: "No old mine mapped on it", v: (r) => r.on.mine },
    light: { w: 2.2, re: W("light ?houses?", "phares?"),
      s: (r) => (r.on && r.on.light != null ? 1 : 0), y: "Lighthouse", n: "No lighthouse mapped on it", v: (r) => r.on.light },
    tower: { w: 2.2, re: W("(?:fire )?(?:lookout |observation )?towers?|fire look-?outs?", "tours? (?:à feu|d'observation|de garde|de guet)"),
      s: (r) => (r.on && r.on.tower != null ? 1 : 0), y: "Lookout tower", n: "No lookout tower mapped on it", v: (r) => r.on.tower },
    gorge: { w: 2.2, re: W("canyons?|gorges?", "canyons?|gorges?"),
      s: (r) => (r.on && r.on.gorge != null ? 1 : 0), y: "Canyon or gorge", n: "No canyon mapped on it", v: (r) => r.on.gorge },
    climb: { w: .8, re: W("(?:hill ?)?climbs?|climbing|steep|elevation gain", "montées?|montees?|grimpe(?:r|tte)?|abrupte?s?|dénivelé|denivele"),
      s: (r) => cap1(r.up / 900), y: "Long climb", n: "Short climb", v: (r) => ele(r.up), has: (r) => r.up >= 400 },
    open: { w: .8, re: W("(?:high )?barrens|tundra|open (?:country|terrain|land|spaces?)|meadows?|grasslands?|no trees|treeless|desert", "prés|prairies?|plein ciel|sans arbres|toundra|désert"),
      s: (r) => cap1((r.op || 0) / 60), y: "Open land around it", n: "Mostly forest", v: (r) => `${r.op}%`, has: (r) => r.op >= 40 },
    fall: { w: .9, re: W("water ?falls?", "chutes?(?: d'eau)?|cascades?"), s: (r) => (r.on && r.on.fall != null ? 1 : 0), y: "Waterfall", n: "No waterfall mapped on it", v: (r) => r.on.fall },
    hot: { w: .9, re: W("hot ?springs?", "sources? (?:thermales?|chaudes?)"), s: (r) => (r.on && r.on.hot != null ? 1 : 0), y: "Hot spring", n: "No hot spring mapped on it", v: (r) => r.on.hot },
    camp: { w: .7, re: W("camp(?:ing|site|sites|ground|grounds|s)?|rec ?sites?|sleep out|overnight spot", "camper|campings?|terrains? de camping"), s: (r) => (r.on && r.on.camp != null ? 1 : 0), y: "Campsite", n: "No campsite mapped on it", v: (r) => r.on.camp },
    easy: { w: .6, re: W("easy|smooth|mellow|chill|beginner|relaxed|big bike friendly|(?:for )?(?:a |my )?big (?:bikes?|gs)|2 ?-?up|two ?-?up|passengers?|newbies?|not (?:too )?(?:hard|technical|rough)", "faciles?|relax|à deux|passag(?:er|ère)s?|pas (?:trop )?(?:difficile|technique|dur)e?|pas de roches?|débutants?|roulantes?"), s: (r) => [.6, 1, .7, .2, 0][r.r || 0], y: "Smoother surface", n: "Not mapped as smooth", v: () => "", has: (r) => r.r === 1 || r.r === 2 },
    rough: { w: .6, re: W("rough|hard|technical|gnarly|challenging|rocky|difficult|4x4|enduro|mud(?:dy)?|single ?track", "difficiles?|techniques?|(?:gros )?défis?|enduro|bouette|boue|cahoteux|cahoteuses?|rocailleu(?:x|ses?)|exigeante?s?"), s: (r) => [.4, .1, .5, .9, 1][r.r || 0], y: "Rough surface", n: "Not mapped as rough", v: () => "", has: (r) => r.r >= 3 },
  };
  const EXTRA = /^(?:camp|hot|easy|rough|fall|remote)$/;
  // How much a road turns: degrees a kilometre, along its line (25 m detail).
  function turns(r) {
    if (r.tw != null) return r.tw;
    const l = lineOf(r), k = Math.cos((l[0][0] * Math.PI) / 180); let t = 0, p = null;
    for (let i = 1; i < l.length; i++) { const a = Math.atan2(l[i][0] - l[i - 1][0], (l[i][1] - l[i - 1][1]) * k); if (p != null) { const d = Math.abs(a - p); t += Math.min(d, 2 * Math.PI - d); } p = a; }
    return (r.tw = (t * 180) / Math.PI / Math.max(.5, r.km));
  }
  // Measured since the second version of the data: until it is there, asked for nothing.
  const NEW = new Set(["light", "sea", "seav", "lakev", "remote", "mine", "tower", "gorge"]);
  // Asked for, but no map says it of a road: the card says so instead of leaving it out in silence.
  const MISS = [[/old[- ]growth|forêts? (?:anciennes?|vierges?|matures?)/iu, "old growth"], [/(?<!\p{L})(?:bridges?|ponts?)(?!\p{L})/iu, "bridges"], [/single ?-?track|sentiers? étroits?/iu, "singletrack"], [/wildlife|(?<!\p{L})(?:bears?|animals|animaux|faune)(?!\p{L})/iu, "wildlife"], [/wild ?flowers?|fleurs/iu, "flowers"], [/(?:fall|autumn) colou?rs?|couleurs (?:d'automne|de l'automne)/iu, "fall colours"]];
  // Words that belong to any ride: they ask for nothing more.
  const PLAIN = new Set(("i i'd i'll i'm we us me my our want wants wanna would like love need looking look find show give plan make suggest propose take go going get do ride rides riding rider ridden drive road roads route routes trail trails track tracks fsr fsrs forest service forestry logging dirt gravel backroad backroads offroad off back country backcountry adv adventure moto motorcycle bike bikes dual sport dualsport trip day days today tomorrow weekend afternoon morning evening this next loop loops out round with and or on in at to the a an of for from some any all lots lot more most mostly not no too very really that which where what how who there here it is are be can could you please somewhere something anywhere nice good great best cool fun epic awesome amazing beautiful big long short few km kms kilometers kilometres hour hours h hr hrs min mins half full about around near nearby close within less under than up top mountain mountains way twisty curvy spot spots place places area areas gas fuel stop stops see without got valley country anyone anybody anything bikes where's taking new cottage two three multi virée journée bin gros grosse d'une coulees colours colors west east north south crazy insane insanely super pretty kind kinda type like something's best better top time free lunch picnic have eat coffee photo photos picture pictures group buddies friends wife along above over beside between through toward towards start starting finish end back there's it's that's i've want to do gs ktm exc klr klx crf drz tenere ténéré himalayan vstrom woods woodsy gravelly unpaved sandy double doubletrack old far style explore exploring discover solo few couple " +
    "je j'aimerais j'veux veux voudrais voudrait aimerais aimerait cherche trouve trouver montre faire rouler route routes chemin chemins forestier forestiers forestière forestières piste pistes gravier terre balade randonnée tour boucle une un des de du la le les l' d' avec et ou sur dans en au aux par pour près pres proche autour moi nous mon ma mes belle beau belles beaux bonne bon grande grand quelque part où ou qui il y a heures heure journée jour demain aujourd'hui fin semaine plus moins très tres haut montagne montagnes ride rides gravelle garnotte bois sentier sentiers sortie sorties petit petite petits petites tranquille écoeurant écoeurante écoeurants malade débile pas loin endroit endroits coin coins aller faire tout toute tous suis veut quoi très juste vraiment rouler roule roulerai après-midi matin soir ce cette cet avoir voir beaucoup paysage chum chums blonde gang ma sans rang rangs").split(/\s+/));
  const PLACE_AT = /(?:^|[\s,])(near|above|au-dessus de|nearby|around|close to|not far from|outside(?: of)?|from|starting (?:in|at|from)|in|at|by|north of|south of|east of|west of|près de|pres de|proche de|autour de|aux alentours de|à partir de|depuis|dans le coin de|pas loin de|loin de|partant de|au nord de|au sud de|à l'est de|à l'ouest de|à)\s+(?:the |l'|la |le |les )?([\p{L}][\p{L}0-9'’.-]*(?:[ ][\p{L}][\p{L}0-9'’.-]*){0,4})/giu;
  const RIDE_AB = /(?:^|[\s,])(?:from |de )?([\p{L}'’.-]+(?: [\p{L}'’.-]+){0,3}) (?:to|via|à|jusqu'à) ([\p{L}][\p{L}'’.-]+(?: [\p{L}'’.-]+){0,3})/iu;

  // Regions riders name that the place search doesn't know: their middle, how far around it to look (km), and for one with
  // water or another province close by, the circles its roads are in.
  const REGIONS = [
    ["(?:bc |canadian )?rock(?:ies|y mountains?)|rocheuses", "the Rockies", 51.1, -115.9, 200], ["east kootenays?", "the East Kootenay", 49.7, -115.6, 110], ["(?:west |central )?kootenays?", "the Kootenays", 49.7, -117.2, 120],
    ["okanagan(?: valley)?", "the Okanagan", 49.8, -119.5, 120], ["shuswap", "the Shuswap", 50.9, -119.1, 70], ["(?:south )?chilcotins?", "the Chilcotin", 51.5, -123.3, 150], ["cariboo", "the Cariboo", 52.6, -121.7, 150],
    ["sea[- ]to[- ]sky(?: corridor)?", "Sea to Sky", 50.1, -122.9, 80], ["vancouver island|île de vancouver", "Vancouver Island", 49.5, -125.6, 240, [[48.6, -124, 60], [49.1, -124.3, 35], [49.2, -125, 75], [49.9, -126, 75], [50.4, -127.2, 70]]], ["sunshine coast", "the Sunshine Coast", 49.7, -123.9, 48], ["fraser valley", "the Fraser Valley", 49.3, -121.9, 70],
    ["similkameen", "the Similkameen", 49.3, -120.3, 70], ["monashees?", "the Monashees", 50.4, -118.4, 100], ["selkirks?", "the Selkirks", 50.6, -117.3, 110], ["purcells?", "the Purcells", 50.1, -116.4, 100],
    ["kananaskis(?: country)?", "Kananaskis", 50.7, -115.1, 70], ["crowsnest(?: pass)?", "Crowsnest Pass", 49.6, -114.5, 60], ["gasp[eé](?:sie)?(?: peninsula)?", "Gaspésie", 48.8, -65.7, 140, [[49, -65, 70], [48.6, -66.2, 60], [48.5, -67.2, 45]]], ["laurentians?|laurentides", "Laurentides", 46.3, -74.6, 90],
    ["charlevoix", "Charlevoix", 47.65, -70.4, 75, [[47.45, -70.55, 22], [47.62, -70.25, 22], [47.8, -70, 22], [47.95, -69.8, 16], [47.75, -70.6, 35]]], ["eastern townships|estrie|cantons[- ]de[- ]l'est", "Estrie", 45.4, -71.6, 70], ["saguenay(?:[- –]lac[- ]saint[- ]jean)?", "Saguenay", 48.5, -71.3, 100], ["mauricie", "Mauricie", 46.9, -72.9, 90],
    ["cape breton highlands", "the Cape Breton Highlands", 46.7, -60.65, 55], ["cape breton(?: island)?", "Cape Breton", 46.5, -60.7, 90], ["long range mountains", "the Long Range Mountains", 49.3, -57.6, 130], ["northern peninsula", "the Northern Peninsula", 50.5, -57, 130],
    ["chic[- ]?chocs?", "Chic-Chocs", 48.95, -66.2, 70], ["outaouais", "Outaouais", 46, -76, 110], ["lanaudi[eè]re", "Lanaudière", 46.5, -73.8, 80], ["bas[- ]saint[- ]laurent", "Bas-Saint-Laurent", 48, -68.7, 110], ["côte[- ]nord|cote[- ]nord", "Côte-Nord", 49.6, -67.5, 200], ["abitibi(?:[- ]témiscamingue)?|temiscamingue|témiscamingue", "Abitibi-Témiscamingue", 48, -78.5, 150], ["beauce", "Beauce", 46.1, -70.7, 60], ["portneuf", "Portneuf", 46.9, -71.9, 50],
    ["lac[- ]saint[- ]jean|lac[- ]st[- ]jean", "Lac Saint-Jean", 48.6, -72, 75], ["lake superior|lac supérieur", "Lake Superior", 48.3, -86.8, 260, [[48.6, -89, 70], [48.8, -87.6, 55], [48.7, -86.3, 50], [48, -84.9, 50], [47, -84.6, 45]]], ["lake huron|lac huron", "Lake Huron", 45.6, -82.2, 200, [[46.2, -82.5, 45], [45.7, -82.2, 60], [44.3, -81.6, 45], [45.1, -81.4, 40]]], ["georgian bay|baie georgienne", "Georgian Bay", 45.3, -80.6, 110], ["bruce peninsula", "the Bruce Peninsula", 45, -81.3, 45], ["manitoulin(?: island)?", "Manitoulin Island", 45.7, -82.2, 65],
    ["algonquin(?: park)?", "Algonquin", 45.6, -78.4, 90], ["ottawa (?:river|valley)|rivière des outaouais", "the Ottawa Valley", 45.8, -77, 110], ["kawarthas?", "the Kawarthas", 44.6, -78.3, 60], ["bay of fundy|fundy(?: coast)?|baie de fundy", "the Bay of Fundy", 45.3, -65, 140, [[45.3, -66, 45], [45.6, -65, 40], [45.3, -64.4, 40], [44.7, -65.8, 45]]], ["annapolis valley", "the Annapolis Valley", 44.9, -65, 65],
    ["forestry trunk(?: road)?", "the Forestry Trunk Road", 51.3, -115, 200, [[49.8, -114.4, 40], [50.6, -114.7, 40], [51.5, -115.1, 45], [52.3, -115.7, 45], [53, -116.6, 50]]], ["squamish valley", "the Squamish Valley", 49.98, -123.25, 35], ["pemberton meadows|pemberton valley", "Pemberton Meadows", 50.42, -122.95, 30], ["hurley(?: pass| river(?: road)?| road| fsr)?", "the Hurley", 50.62, -122.95, 45], ["(?:alberta )?foothills", "the Foothills", 51.3, -115, 200, [[49.8, -114.3, 45], [50.6, -114.6, 45], [51.4, -115, 45], [52.2, -115.6, 50], [53, -116.6, 55]]], ["(?:drumheller |alberta )?badlands", "the Badlands", 51.4, -112.5, 80], ["cypress hills", "the Cypress Hills", 49.6, -110, 60], ["peace (?:country|region|river country)", "the Peace Country", 55.9, -120.5, 150], ["fraser canyon", "the Fraser Canyon", 50, -121.5, 70], ["thompson (?:valley|river|country)", "the Thompson", 50.7, -120.8, 100], ["bulkley(?: valley)?", "the Bulkley Valley", 54.7, -127, 90], ["skeena", "the Skeena", 54.6, -128.5, 100], ["cassiar", "the Cassiar", 57.5, -129.8, 200], ["robson valley", "the Robson Valley", 53.1, -119.8, 80],
    ["coast mountains", "the Coast Mountains", 50.4, -123, 130], ["klondike", "the Klondike", 63.9, -138.8, 130],
    ["yukon", "Yukon", 62.5, -136.5, 380], ["newfoundland|terre-neuve", "Newfoundland", 48.8, -56.3, 230], ["haliburton(?: highlands)?", "Haliburton", 45.1, -78.5, 60], ["muskokas?", "Muskoka", 45.1, -79.4, 60]]
    .map((g) => [new RegExp(`^(?:the |les? |la |l')?(?:${g[0]})$`, "i"), ...g.slice(1), new RegExp(`(?<![\\p{L}])(?:${g[0]})(?![\\p{L}])`, "iu")]);
  // A whole province: around the rider when they are in it, or where its dirt roads and hills are. [words, name, box, middle]
  const PROVS = [["bc|b\\.c\\.?|british columbia|colombie[- ]britannique", "British Columbia", [48.2, -139, 60, -114.05], [50.5, -120.3], "bc"], ["alberta", "Alberta", [49, -120, 60, -110], [51.3, -115], "ab"], ["saskatchewan", "Saskatchewan", [49, -110, 60, -101.4], [50, -106], "sk"], ["manitoba", "Manitoba", [49, -102, 60, -89], [50.6, -99.8], "mb"],
    ["ontario", "Ontario", [41.6, -95.2, 56.9, -74.3], [45.4, -78.4], "on"], ["qu[eé]bec", "Québec", [45, -79.8, 62, -57.1], [47.1, -71.4], "qc"], ["new brunswick|nouveau[- ]brunswick", "New Brunswick", [44.6, -69.1, 48.1, -63.8], [46.8, -66.4], "nb"], ["nova scotia|nouvelle[- ][eé]cosse", "Nova Scotia", [43.4, -66.4, 47.1, -59.7], [45.3, -63.3], "ns"], ["pei|p\\.e\\.i\\.?|prince edward island|[iî]le[- ]du[- ]prince[- ][eé]douard", "Prince Edward Island", [45.9, -64.5, 47.1, -61.9], [46.4, -63.2], "pe"], ["labrador", "Labrador", [51.5, -67.9, 60.4, -55.6], [53, -61.5], "nl"], ["northwest territories|nwt|territoires du nord[- ]ouest", "Northwest Territories", [60, -136.5, 70, -102], [62.4, -115.5], "nt"]];
  const PROV = PROVS.map((g) => [new RegExp(`^(?:${g[0]})$`, "i"), new RegExp(`[\\s,]+(?:${g[0]})$`, "i"), g, new RegExp(`^[\\s,]+(?:${g[0]})(?![\\p{L}])`, "iu")]);
  function provAt(g, dir) {
    if (H.provOf) H.provOf(50, -100);   // reads the outlines
    const y = H.you ? H.you() : null, b = g[2], mid = [(g[2][0] + g[2][2]) / 2, (g[2][1] + g[2][3]) / 2], home = !dir && y && y[0] >= b[0] && y[0] <= b[2] && y[1] >= b[1] && y[1] <= b[3];
    const to = dir ? [mid[0] + ({ N: .1, S: -.25 }[dir] || 0) * (b[2] - b[0]), dir === "N" || dir === "S" ? (g[3][1] + mid[1]) / 2 : mid[1] + (dir === "E" ? .25 : -.25) * (b[3] - b[1])] : g[3];
    return { c: home ? y : to, mid, name: g[1], R: home ? 200 : 240, region: true, in: null, box: b, prov: g[4] };
  }
  const regionOf = (place, prov, dir) => {
    if (prov) { const g = PROV.find((x) => x[2][1] === prov); return g ? provAt(g[2], dir) : null; }
    const p0 = PROV.find(([re, , g]) => g[1] !== "Québec" && re.test(String(place || "").trim())); if (p0) return provAt(p0[2]);
    const p = String(place || "").trim(), g = REGIONS.find(([re]) => re.test(p)); return g ? { c: [g[2], g[3]], name: g[1], R: g[4], region: true, in: typeof g[5] === "object" && Array.isArray(g[5]) ? g[5] : null } : null;
  };

  // What the words ask for, or null when they describe no kind of ride (the usual answers then).
  function read(q0) {
    const q = String(q0 || "").replace(/[’]/g, "'");
    if (q.trim().length < 5) return null;
    // Only a gas, camping or "can I ride here" question: the spot card's.
    const o = { q: q0, want: [], not: [], place: "", km: 0, hours: 0, away: 0, clean: "", left: [], now: /(?<!\p{L})(?:today|tonight|tomorrow|this (?:weekend|afternoon|morning|evening)|after work|aujourd'hui|demain|ce (?:soir|matin|week-?end)|cette fin de semaine|en fin de semaine|après (?:le travail|la job))(?!\p{L})/iu.test(q), miss: MISS.filter(([re]) => re.test(q)).map((x) => x[1]), any: false, near: false, dir: "", btw: null, prov: "", river: "", here: false, top: /(?<!\p{L})(?:highest|plus haute?s?)(?!\p{L})/iu.test(q) };
    let s = q.replace(/(?<!\p{L})open to(?!\p{L})/giu, (x) => " ".repeat(x.length)).replace(/(?:fall|autumn) colou?rs?|couleurs (?:d'automne|de l'automne)/giu, (x) => " ".repeat(x.length)), m;
    const cut = (re, rep) => { s = s.replace(re, (x, ...a) => { const r = rep ? rep(x, ...a) : 1; return r === false ? x : typeof r === "string" ? r.padEnd(x.length) : " ".repeat(Math.max(0, x.length - 1)) + ","; }); };
    const num = (n) => +(/^\d{1,3}(?:[, ]\d{3})+$/.test(n) ? n.replace(/[, ]/g, "") : n.replace(",", ".")), MI = 1.609;   // "1,000 km" and "2,5 h"
    const N = "(\\d{1,3}(?:[, ]\\d{3})+|\\d+(?:[.,]\\d+)?)", KM = "(km|kms|kilomet\\w*|kilomèt\\w*|mi|miles?)(?![\\p{L}]| House)";
    const kmOf = (n, u) => num(n) * (/^mi/i.test(u) ? MI : 1);
    // "a couple of hours", "three hours", "deux heures"
    const NUM = { a: 1, an: 1, one: 1, two: 2, "a couple": 2, "a couple of": 2, couple: 2, "a few": 3, few: 3, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, une: 1, deux: 2, "une couple d'": 2, "quelques": 3, trois: 3, quatre: 4, cinq: 5, sept: 7, huit: 8 };
    s = s.replace(/(?<!\p{L})(a couple of|a couple|couple|a few|few|an|one|two|three|four|five|six|seven|eight|une couple d'|une|deux|trois|quatre|cinq|sept|huit|quelques)\s*(hours?|heures?)(?!\p{L})/giu, (x, n, h) => `${NUM[n.toLowerCase()]} ${h}`);
    // How long, how far (blanked, so "80 km" isn't part of a place)
    cut(new RegExp(`(?:\\b(?:within|less than|under)|moins de|à moins de)?\\s*${N}\\s*-?\\s*${KM}\\s*(?:of|from|de|away)(?![\\p{L}])`, "giu"), (x, n, u) => { o.away = kmOf(n, u); return " near"; });
    cut(new RegExp(`(?:\\bwithin|dans un rayon de)\\s*${N}\\s*${KM}`, "giu"), (x, n, u) => { o.away = kmOf(n, u); });
    cut(new RegExp(`(?<![\\d.,])${N}\\s*-?\\s*${KM}`, "giu"), (x, n, u) => { o.km = kmOf(n, u); });
    // "within 30 min of Hope", "à moins de 2 h de Québec": how far out, not how long a ride (about 40 km in a straight line an hour).
    cut(new RegExp(`(?:\\b(?:within|less than|under|about)|à moins de|moins de|à)?\\s*${N}\\s*-?\\s*(h|hrs?|hours?|heures?|mins?|minutes?)\\s*(?:of|from|de|away)(?![\\p{L}])(?!\\s+(?:route|ride|riding|sortie|gravel|dirt|fun|fsrs?|back ?roads?|moto|gravelle|garnotte|terre|bois|piste|chemin|easy|scenic|twist))`, "giu"), (x, n, u) => { o.away = Math.max(15, num(n) / (/^m/i.test(u) ? 60 : 1) * 40); return " near"; });
    cut(/\b(\d+)\s*h\s*([0-5]\d)\b/giu, (x, a, b) => { o.hours = +a + +b / 60; });
    cut(/\b(\d+(?:[.,]\d+)?)\s*-?\s*(?:h|hr|hrs|hours?|heures?)(?![\p{L}])/giu, (x, n) => { o.hours = num(n); });
    cut(/\b(\d+)\s*-?\s*min(?:s|utes?)?(?![\p{L}])/giu, (x, n) => { o.hours += +n / 60; });
    cut(/\bhalf[- ]day|demi-journée/giu, () => { o.hours = 4; });
    cut(/\b(?:full|all)[- ]day|(?<!(?:\d|two|three|four|five|six|seven|multi|multiple|few|several|more)[- ]?)\bday (?:trip|ride|loop)|d'une journée|toute la journée|journée complète/giu, () => { o.hours = 7; });
    if ((m = s.match(/\b(?:avoid|without|no|not|sans|pas de)\s+(?:\p{L}+\s+)?(?:highways?|pavement|autoroutes?|asphalte)/iu))) cut(/\b(?:avoid|without|no|not|sans|pas de)\s+(?:\p{L}+\s+)?(?:highways?|pavement|autoroutes?|asphalte)/giu);
    if (!o.hours && !o.away) { if (/(?<!\p{L})(?:afternoon|après-midi|avant-midi|this morning|ce matin)(?!\p{L})/iu.test(s)) o.hours = 4; else if (/(?<!\p{L})(?:after work|this evening|tonight|après (?:le travail|la job)|ce soir|quick|short|courte?s?|petite (?:ride|sortie|balade|virée))(?!\p{L})/iu.test(s)) o.hours = 2.5; }
    cut(/(?<!\p{L})(?:not too far|not far|close by|nearby|close to (?:home|here|me)|pas (?:trop |très )?loin(?: d'ici| de (?:chez (?:nous|moi)|moi))?|tout près|proche d'ici|proche de chez (?:nous|moi))(?!\p{L})(?!\s+(?:from|of|de|d'))/giu, () => { o.near = true; });
    // "from where I am now", "starting here", "d'où je suis": the ride starts at the rider, whatever place is named (alex 2027-01-01).
    cut(/(?<!\p{L})(?:(?:start(?:ing)?|leav(?:e|ing)) )?(?:from|at) (?:(?:right )?here|where (?:i am|i'm)(?: at)?|(?:my|our) (?:current )?(?:location|position|place|spot|house)|home)(?: (?:right )?now)?(?!\p{L})|(?<!\p{L})(?:start(?:ing)?|leav(?:e|ing)) here(?!\p{L})|(?<!\p{L})(?:(?:à partir|en partant) )?(?:d'où je suis|d'ici|de (?:chez (?:nous|moi)|ma position|la maison))(?: (?:en ce moment|maintenant))?(?!\p{L})/giu, () => { o.here = true; });
    if ((m = s.match(/(?<!\p{L})(north|south|east|west)(?:ern)? (?:of|from)(?!\p{L})|(?:au |à l')(nord|sud|est|ouest) (?:de|du|d')/iu))) o.dir = { n: "N", s: "S", e: "E", w: "W", o: "W" }[(m[1] || m[2])[0].toLowerCase()];
    // A place's own name keeps its words. In order: a region ("on Vancouver Island"), a name in capitals after near, in,
    // on, to... ("near Lake Louise", "to Whistler", "near 100 Mile House", "near Big White"), a feature's name in capitals
    // ("Rogers Pass"), and typed small after near or from ("near lost lake").
    const DATE = "(?:I|Today|Tomorrow|Christmas|Spring|Summer|Fall|Winter|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?|January|February|March|April|May|June|July|August|September|October|November|December|Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche|Janvier|Février|Mars|Avril|Mai|Juin|Juillet|Août|Septembre|Octobre|Novembre|Décembre)";
    const keep = []; let round = false;
    const hold = (at, t) => { if (!keep.some(([a, b]) => at < b && at + t.length > a)) { keep.push([at, at + t.length, t]); return true; } return false; };
    const asked = (t) => Object.values(WANT).some((w) => { w.re.lastIndex = 0; const y = w.re.test(t); w.re.lastIndex = 0; return y; });
    // "along harrison lake", "above Okanagan Lake", "autour du lac Mékinac": its name, and the lake asked for too. "squamish valley".
    for (const x of s.matchAll(/(?<!\p{L})(along|above|over|overlooking|beside|around|by|on|near|le long|au-dessus|au bord|autour|près|proche|sur)\s+(?:the |du |de la |de |le |la )?((?:lake|lac) [\p{L}'-]+|(?:[\p{L}'-]+ ){1,2}lake)(?!\p{L})/giu)) {
      const w = x[2].toLowerCase().split(" ").filter((t) => t !== "lake" && t !== "lac");
      if (w.some((t) => PLAIN.has(t) || /^(?:with|and|or|quiet|remote|alpine|mountain|nice|small|hidden|glacial|avec|et|où|ou|pour)$/.test(t))) continue;
      hold(x.index + x[0].lastIndexOf(x[2]), x[2]);
      // Along it or above it asks for the lake; near it may be a town (Williams Lake, Lake Louise). Around it: when nothing else is asked.
      const k = /^(?:above|over|au-dessus)/i.test(x[1]) ? "lakev" : /^(?:along|beside|le long|au bord)/i.test(x[1]) ? "lake" : "";
      if (k && !o.want.includes(k)) o.want.push(k); else if (/^(?:around|autour)/i.test(x[1])) round = true;
    }
    // "by the Fraser river", "le long de la rivière Chaudière": that river, found by its line (riverOf), not a place to look around.
    // "near Gold River" is the town: only after the, along, beside, by... "along a wild river" is any river.
    const ADJ = /^(?:a|an|any|some|the|quiet|remote|wild|rushing|raging|alpine|scenic|small|little|hidden|glacial|salmon|pretty|fast|slow|clear|dirty|deep|local|main|river|road|ridge|view|views|avec|et|où|ou|pour|près|dans|sur|qui|sans)$/i;
    for (const x of s.matchAll(/(?<!\p{L})(the|along|beside|by|above|following|follow|overlooking) ((?:[\p{L}'.-]+ ){1,3})rivers?(?!\p{L})/giu)) {
      const w = x[2].trim().split(" "), name = [];
      while (w.length) { const t = w.pop(), l = t.toLowerCase(); if (ADJ.test(t) || asked(t) || (PLAIN.has(l) && !(name.length && /^(?:north|south|east|west)$/.test(l)))) break; name.unshift(t); }
      if (!name.length || /^(?:an?|any|some)$/i.test(w[w.length - 1] || "")) continue;
      const at = x.index + x[0].toLowerCase().lastIndexOf(`${name.join(" ").toLowerCase()} river`);
      if (hold(at, s.slice(at, x.index + x[0].length))) { o.river = name.join(" "); break; }
    }
    if (!o.river) for (const x of s.matchAll(/(?<!\p{L})rivi[èe]re ((?:(?:du|des|de la|de l'|de|aux|à la|la) ?)?([\p{L}-]{3,}))(?!\p{L})/giu)) {
      if (ADJ.test(x[2]) || PLAIN.has(x[2].toLowerCase()) || asked(x[2])) continue;
      if (hold(x.index, x[0])) { o.river = x[1]; break; }
    }
    if (o.river && !o.want.includes("river")) o.want.push("river");   // what is asked for when no river has that name
    for (const g of REGIONS) { const x = s.match(g[g.length - 1]); if (x) hold(x.index, x[0]); }
    // "between Whistler and Lillooet": around the middle of the two.
    if ((m = s.match(/(?<!\p{L})(?:between|entre)\s+([\p{L}][\p{L}'.-]*(?: [\p{L}'.-]+){0,2}?)\s+(?:and|et)\s+([\p{L}][\p{L}'.-]*(?: (?!with|on|in|that|for|this|next|near|today|tomorrow|from|to|by|and|or|avec|sur|dans|qui|pour|près|demain|cette|ce|et)[\p{L}'.-]+){0,2})/iu)) && ![m[1], m[2]].some((t) => PLAIN.has(t.toLowerCase()) || asked(t))) { o.btw = [m[1], m[2]]; keep.length = 0; hold(m.index + m[0].indexOf(m[1]), m[0].slice(m[0].indexOf(m[1]))); }
    for (const x of s.matchAll(/(?<!\p{L})([\p{L}'-]+ valley)(?!\p{L})/giu)) if (!PLAIN.has(x[1].split(" ")[0].toLowerCase()) && !/^(?:deep|river|green|wide|mountain|remote|quiet)/i.test(x[1])) hold(x.index, x[1]);
    if ((m = s.match(/(?<![\p{L}\d])\d+ mile (?:house|ranch)(?!\p{L})/iu))) hold(m.index, m[0]);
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
    for (const k of ["remote", "low", "fall", "seav", "lakev", "mine", "light", "tower", "gorge", "sub", "alp", "ridge", "hot", "ice", "pass", "view", "high", "lake", "river", "sea", "water", "open", "easy", "climb", "twist", "camp", "rough", "mtn", "hill"]) {
      cut(WANT[k].re, (x, ...a) => { const n = a.findIndex((v) => typeof v === "number"), i = a[n]; if (inName(i, x.length)) return false; add(k, a[n + 1].slice(0, i)); });
    }
    if (round && !o.want.length) o.want.push("lake");
    o.not = o.not.filter((k) => !o.want.includes(k));
    if (o.want.some((k) => /^(?:ridge|alp|sub|high|pass|view|ice)$/.test(k))) o.want = o.want.filter((k) => k !== "mtn");   // these are in the mountains already
    if (o.want.includes("lakev") && /(?<!\p{L})high above(?!\p{L})/iu.test(q)) o.want = o.want.filter((k) => k !== "high");   // above the lake, not in the alpine
    if (o.want.includes("seav") || o.want.includes("lakev")) o.want = o.want.filter((k) => k !== "view");
    if (o.want.includes("high") && (o.want.includes("alp") || o.want.includes("sub"))) o.want = o.want.filter((k) => k !== "high");
    if (o.want.includes("alp") && o.want.includes("sub")) o.want = o.want.filter((k) => k !== "alp" && k !== "sub").concat("high");
    o.clean = s.replace(/[\s,]*,[\s,]*/g, ", ").replace(/\s+/g, " ").replace(/^[\s,]+|[\s,]+$/g, "");
    // Where: the last words after near, around, from, in... that aren't ride words.
    const real = (t) => { const w = t.split(/\s+/); while (w.length && PLAIN.has(w[w.length - 1].toLowerCase())) w.pop(); while (w.length && PLAIN.has(w[0].toLowerCase()) && !(w.length > 1 && /^(?:north|south|east|west|old|sandy|big)$/i.test(w[0]))) w.shift(); return w.join(" "); };
    // The river and a town: the town is the place, the river is what to be near.
    if (o.river && !o.btw && keep.length > 1) { const i = keep.findIndex((k) => k[2].toLowerCase().includes(o.river.toLowerCase())); if (i >= 0) keep.splice(i, 1); }
    const typed = (s, near) => {   // the last words after near, around, from... that aren't ride words
      let p = "";
      for (const x of s.matchAll(PLACE_AT)) {
        if (near && !/^(?:near|around|close|outside|pr[èe]s|proche|autour)/i.test(x[1])) continue;   // "by the Fraser River in July" names no town
        let t = x[2].split(/\s+(?:with|and|or|for|on|in|that|to|where|avec|et|ou|pour|sur|dans|qui|today|tomorrow|this|next|demain|aujourd'hui)(?=\s|$)/i)[0];
        t = real(t);
        if (t.length >= 3 && !/^(?:ici|here|home|chez|couple|cause|summer|winter|spring|autumn|été|hiver|automne|printemps|lighthouse|phare)(?!\p{L})/iu.test(t)) p = t;
      }
      return p;
    };
    const town = o.river && !o.btw && keep.length === 1 && keep[0][2].toLowerCase().includes(o.river.toLowerCase()) ? typed(s.replace(new RegExp(`(?<!\\p{L})(?:the )?${keep[0][2].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu"), ","), true) : "";   // "... near lillooet", no capital
    if (o.river && keep.length <= 1 && !town && !o.btw) o.riverOnly = keep.length === 0 || keep[0][2].toLowerCase().includes(o.river.toLowerCase());
    if (town) o.place = town;
    else if (keep.length) o.place = (o.btw ? keep[0] : keep.slice().sort((x, y) => x[0] - y[0])[keep.length - 1])[2].trim();
    else o.place = typed(s) || o.place;
    // "ride to whistler with big views": only when nothing else named a place.
    if (!o.place) {
      const x = s.match(/(?:ride|trip|road|go|going|up|head|heading|out)\s+to\s+([\p{L}][\p{L}'.-]*(?: [\p{L}][\p{L}'.-]*){0,3})/iu);
      const t = x && !/^(?:an?|some|any|une?|the) /iu.test(x[1]) ? real(x[1].split(/\s+(?:with|and|or|for|on|in|that|to|where|near|around|from|avec|today|tomorrow|this|next)(?=\s|$)/i)[0]) : "";
      if (t.length >= 3 && !/^(?:explore|see|do|find|enjoy|discover|visit|check|look|camp|swim|try|take|get|reach|a|an|some|the|have|ride)(?!\p{L})/iu.test(t)) o.place = t;
    }
    // "in BC", "au Québec" (not "près de Québec", the city), "near Hope BC"
    const pv = o.btw ? null : PROV.find(([re, , g]) => (o.place ? re.test(o.place) : new RegExp(`(?<![\\p{L}])(?:${g[0]})(?![\\p{L}])`, "iu").test(q)) && (g[1] !== "Québec" || /(?<!\p{L})(?:in|across|around|au|du|le) qu[eé]bec/iu.test(q)));
    if (pv) { o.prov = pv[2][1]; if (!o.place || pv[0].test(o.place)) o.place = o.prov; }
    else {
      for (const [, end, g] of PROV) if (end.test(o.place)) { o.place = o.place.replace(end, ""); o.prov = g[1]; }
      // "Hope, Ontario"
      const i = o.place && !o.prov ? s.toLowerCase().indexOf(o.place.toLowerCase()) : -1, after = i >= 0 ? s.slice(i + o.place.length) : "", pa = after && PROV.find((x) => x[3].test(after));
      if (pa) o.prov = pa[2][1];
      // "northern BC", "Southern Ontario"
      if (o.prov && (m = o.place.match(/^(north|south|east|west)(?:ern)?$/i))) { o.dir = m[1][0].toUpperCase(); o.place = o.prov; }
    }
    // From one place to another: a ride to plan, not one to look for.
    const ab = o.clean.match(RIDE_AB), a1 = ab && real(ab[1]), b1 = ab && real(ab[2]);
    o.ab = !o.btw && !!(a1 && b1 && a1.length > 2 && b1.length > 2);
    const inPlace = new Set(`${o.place} ${o.river ? `${o.river} river rivière` : ""} ${o.prov ? `${o.prov} ontario manitoba alberta nova scotia brunswick quebec northern southern eastern western` : ""}`.toLowerCase().split(/[^\p{L}']+/u));
    o.left = o.clean.toLowerCase().split(/[^\p{L}']+/u).filter((w) => w.length > 2 && !PLAIN.has(w) && !inPlace.has(w));
    // Gas, a campsite, a hot spring or "easy" by itself isn't a kind of road: the usual answers know those better.
    const isRide = /(?<!\p{L})(?:rid(?:e|es|ing)|roads?|fsrs?|gravel|dirt|tracks?|trails?|back ?roads?|chemins?|sentiers?|moto|motos|dual[- ]?sports?|virées?|adv|dirt ?bik(?:e|es|ing)|pistes?|sorties?|balades?|rouler|gravelle|garnotte|rangs?)(?!\p{L})/iu.test(q), plan = o.km || /(?<!\p{L})(?:loops?|routes?|trips?|boucles?|itinéraires?|days?|jours?|paved|asphalte|gas|fuel|essence)(?!\p{L})/iu.test(q);
    if (!o.want.some((k) => !/^(?:camp|hot|easy|rough|climb|remote)$/.test(k)) && (!o.want.length || !isRide || plan)) {
      // "gravel road in Kananaskis", "chemin de garnotte en Mauricie": the best of what is there.
      const dirt = /(?<!\p{L})(?:dirt|gravel|fsrs?|trails?|back ?roads?|(?:forest|forestry|logging|woods?|bush) roads?|chemins? (?:de |forestiers?)|pistes?|gravelle|garnotte|gravier|(?:route|chemin) de terre|unpaved)(?!\p{L})/iu.test(q) || (isRide && keep.some((g) => REGIONS.some(([re]) => re.test(g[2]))));
      if (o.want.length || o.not.length || !o.place || !dirt || plan && !/route de terre|gravel route/i.test(q) || o.hours || o.ab || /(?<!\p{L})(?:from|depuis|partir de)(?!\p{L})/iu.test(q)) return null;
      o.any = true;
    }
    if (/^(?:lakes?|rivers?|mount|mt|lac|mont|col|pass|creek|falls)\s+(?:of|on|de|du|des|à)(?![\p{L}])/iu.test(q.trim()) && !/(?<![\p{L}])(?:with|near|ride|road|avec|près)(?![\p{L}])/iu.test(q)) return null;   // "Lake of the Woods"
    // A place's own name ("Duffey Lake Road", "Flute Ridge"): a word nobody knows, and nothing that describes.
    if (o.want.length === 1 && o.want[0] !== "twist" && !o.not.length && o.left.length && !o.place && !/(?<![\p{L}])(?:with|near|along|over|on|to|by|a|an|the|ride|some|somewhere|avec|sur|une?|des|le long|près)(?![\p{L}])/iu.test(q)) return null;
    return o;
  }
  // Ask's AI (ask.js) read it too: anything it names that the phone missed is added.
  function merge(o, ai) {
    const t = [...(ai.words || []), ai.summary || ""].join(", "), x = t ? read(t) : null;
    const r = o || (x ? { q: ai.q, want: [], not: [], place: "", km: 0, hours: 0, away: 0, left: [], clean: "" } : null);
    if (!r) return null;
    for (const [k, v] of [["miss", []], ["btw", null], ["dir", ""], ["prov", ""], ["near", false], ["any", false], ["now", false]]) if (r[k] === undefined) r[k] = v;
    if (x) x.want.forEach((k) => { if (!r.want.includes(k) && !r.not.includes(k) && !(k === "high" && (r.want.includes("alp") || r.want.includes("sub"))) && !((k === "alp" || k === "sub") && r.want.includes("high"))) r.want.push(k); });
    if (!r.place && ai.place && !ai.near_me) r.place = ai.place;
    if (!r.hours && ai.hours) r.hours = ai.hours;
    if (!r.km && ai.km) r.km = ai.km;
    if (!r.away && ai.km_away) r.away = ai.km_away;
    return r.want.length || r.any ? r : null;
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
  // The cities, towns, villages and big lakes of Canada, for the words typed: found at once, with no search server to wait
  // for. The one with that exact name: a city anywhere before a village, the nearest of two alike. null = not in the list.
  let placesP = null;
  const flat = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b(?:saint|st)\b\.?/g, "st").replace(/\b(?:sainte|ste)\b\.?/g, "ste").replace(/[^a-z0-9]+/g, " ").trim();
  const places = () => placesP || (placesP = getJ("data/moto-views/places.json").then((d) => { const by = new Map(); for (const x of d.places || []) for (const n of [x[0], ...(x[4] || [])]) { const k = flat(n); if (!by.has(k)) by.set(k, []); by.get(k).push(x); } return by; }).catch(() => { placesP = null; return null; }));
  async function placeOf(name, prov) {
    const j = await late(places(), 1500);
    let hits = (j && j.get(flat(name))) || [];
    const b = prov && (PROVS.find((g) => g[1] === prov) || [])[2];
    if (b) hits = hits.filter((x) => x[1] >= b[0] && x[1] <= b[2] && x[2] >= b[1] && x[2] <= b[3]);
    if (!hits.length) return null;
    const m = map.getCenter(), you = (H.you && H.you()) || [m.lat, m.lng], v = (x) => kmB(you, [x[1], x[2]]) - [300, 100, 700, 2500][x[3]];
    const x = hits.reduce((a, q) => (v(q) < v(a) ? q : a));
    return { c: [x[1], x[2]], name: x[0] };
  }
  // A river by its name (data/rivers.json, Natural Earth: accurate to a km or two), the nearest one to ll when two share
  // it, one letter wrong allowed ("Frazer"). { name, p: its nearest point, d: km to it, segs: its line, as pairs of points }
  let riversP = null;
  const rivers = () => riversP || (riversP = getJ("data/rivers.json").then((d) => d.r || []).catch(() => { riversP = null; return null; }));
  const riverKey = (n) => flat(n).replace(/^(?:r|riviere|river)\s+/, "").replace(/^(?:du|des|de la|de l|de|aux|a la|la)\s+/, "");
  const slip = (a, b) => {   // one letter changed, added or left out, on a name of 5 letters or more
    if (a === b || a.length < 5 || a[0] !== b[0] || Math.abs(a.length - b.length) > 1) return a === b;
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  };
  // A short one far away is a namesake, not the one meant ("rivière du Nord" by Montréal): no answer, so the words read as
  // beside any river. A long one (Ottawa, Thompson) counts from anywhere, unless a town was named with it (max, km).
  async function riverOf(name, ll, max) {
    const list = await late(rivers(), 4000), k = riverKey(name);
    if (!list || !k) return null;
    const exact = list.filter((x) => riverKey(x[0]) === k), hits = exact.length ? exact : list.filter((x) => slip(k, riverKey(x[0])));
    let best = null;
    const lines = hits.map(([n, d]) => { const l = []; let a = 0, b = 0, km = 0; for (let i = 0; i < d.length; i += 2) { a += d[i]; b += d[i + 1]; l.push([a / 1000, b / 1000]); const j = l.length - 1; if (j) km += kmB(l[j - 1], l[j]); } return { n, l, long: km > 200 }; });
    for (const x of lines) for (let i = 1; i < x.l.length; i++) { const q = onSeg(ll, x.l[i - 1], x.l[i]); if (q.d <= (max || (x.long ? 1e9 : 300)) && (!best || q.d < best.d)) best = { d: q.d, p: q.p, n: x.n }; }
    if (!best) return null;
    const segs = []; for (const x of lines) if (x.n === best.n) for (let i = 1; i < x.l.length; i++) segs.push([x.l[i - 1], x.l[i]]);
    return { name: /^(?:R\.|Rivi)/.test(best.n) ? best.n.replace(/^R\./, "Rivière") : `${best.n} River`, p: best.p, d: best.d, segs };
  }
  // The nearest point of a short line to p, and how far it is (km).
  function onSeg(p, a, b) {
    const k = Math.cos((p[0] * Math.PI) / 180), x = (a[1] - p[1]) * k, y = a[0] - p[0], dx = (b[1] - a[1]) * k, dy = b[0] - a[0], l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, -(x * dx + y * dy) / l)) : 0;
    return { d: Math.hypot(x + t * dx, y + t * dy) * 111, p: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] };
  }
  const BY_RIVER = 6;   // km: a road farther from the river than this isn't "by" it
  // Only the roads near that river, each with how far it is from it (x.rv), within R km of c.
  function byRiver(roads, river, c, R) {
    const segs = river.segs.filter(([a, b]) => Math.min(kmB(c, a), kmB(c, b)) < R + 60);
    return roads.filter((r) => {
      const l = lineOf(r), n = Math.max(4, Math.min(24, Math.round(r.km))), ps = [...Array(n + 1)].map((_, i) => l[Math.round((i / n) * (l.length - 1))]); let d = 1e9;
      for (const [a, b] of segs) { if (Math.abs(a[0] - ps[0][0]) > 1.5 && Math.abs(b[0] - ps[0][0]) > 1.5) continue; for (const p of ps) { const q = onSeg(p, a, b).d; if (q < d) d = q; } }
      r.rv = d; return d <= BY_RIVER;
    });
  }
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
      const key = WANT[k].k, g = key === "hi" ? [r.sg.al, r.sg.su].filter(Boolean) : key === "ps" ? (r.ps != null ? [[Math.max(0, r.ps - .1), Math.min(1, r.ps + .1)]] : []) : key === "vk" && !r.sg.vk && r.sg.sv ? [r.sg.sv] : key && r.sg[key] ? [r.sg[key]] : [];
      g.forEach(([x, y]) => { a = Math.min(a, x); b = Math.max(b, y); });
    }
    return b > a ? [a, b] : [0, 1];
  }
  const has = (k, r) => { const w = WANT[k]; return w.has ? !!w.has(r) : w.k && w.k !== "ps" ? !!r[w.k] : w.s(r) > 0; };
  // The kind of road asked for decides, all of it together: one thing missing pulls the whole score down, and a road with
  // everything asked comes before one that lacks something. A campsite, a waterfall or an easy surface on it then counts
  // for less: an alpine road without a campsite beats a campsite in the valley.
  // Where no view is wide (most of Ontario), the widest ones there are what was asked for.
  const look = (r) => Math.max(r.vw * (.4 + .6 * cap1((r.dn || 0) / 300)), 45 * cap1(len(r, "sv") / 1.5));
  // "Gravel road in Kananaskis": nothing particular asked, so the ones with the most to see.
  const best = (r) => .25 + .75 * cap1((cap1(look(r) / 60) + .5 * cap1(len(r, "rg") / 2) + .4 * cap1((len(r, "al") + len(r, "su") / 2) / 3) + .5 * cap1(len(r, "wa") / 4) + .3 * cap1(turns(r) / 180)) / 1.5);
  function score(r, want, not = [], widest = 0, high = null) {
    if (!want.length) return best(r) * (r.ret ? .45 : 1);
    const kind = want.some((k) => !EXTRA.test(k));
    let t = 0, n = 0, x = 1;
    for (const k of want) {
      if (kind && EXTRA.test(k)) { x *= .6 + .4 * WANT[k].s(r); continue; }
      const w = WANT[k].w, near = k === "view" && widest ? .75 * look(r) / widest : k === "high" && high ? .75 * Math.max(0, (r.el[1] - high[0]) / (high[1] - high[0])) : 0;
      t += w * Math.log(.12 + .88 * Math.max(near, WANT[k].s(r))); n += w; if (!has(k, r) && near < .5) x *= .6;
    }
    for (const k of not) if (has(k, r)) x *= EXTRA.test(k) ? .5 : .3;
    return (n ? Math.exp(t / n) : 1) * x * (r.ret ? .45 : 1) * (.9 + .1 * cap1(r.vw / 80));
  }
  const FAR = 3000;   // km: any road of a province, from anywhere in it
  // box: only a province's own squares, the 60 nearest, and what came within 1.2 s.
  async function near(c, R, box, ms = 1200) {
    const j = await index(), k = Math.cos((c[0] * Math.PI) / 180), dl = R / 110.57, dn = R / (111.32 * k); let ks = [];
    for (let a = Math.floor(c[0] - dl); a <= Math.floor(c[0] + dl); a++) for (let b = Math.floor(c[1] - dn); b <= Math.floor(c[1] + dn); b++) if (j.cells[`${a}_${b}`]) ks.push(`${a}_${b}`);
    if (box) {
      const at = (x) => x.split("_").map(Number), d = (x) => { const [a, b] = at(x); return kmB(c, [a + .5, b + .5]); }, inBox = ks.filter((x) => { const [a, b] = at(x); return a + 1 >= box[0] && a <= box[2] && b + 1 >= box[1] && b <= box[3]; });
      ks = inBox.sort((x, y) => d(x) - d(y)).slice(0, 60);
    }
    let bad = 0;
    const got = await Promise.all(ks.map((x) => { const p = cell(x).catch(() => { bad++; return []; }); return box ? late(p, ms).then((l) => { if (!l) bad++; return l || []; }) : p; }));
    if (ks.length && bad === ks.length) throw new Error("no data");
    return { roads: got.flat(), built: j.built, v: j.v };
  }
  // "Highest road in BC": the squares with the province's highest roads (the list of squares says how high each one goes),
  // then only those where a road could still come before the first 12 (60 squares at most). null: a list that doesn't say,
  // or a side, a length or a time asked too, which the highest squares may not have (near() reads the ones around instead).
  async function highest(at, ask, ours, from) {
    const j = await index(), hi = j.hi, b = at.box;
    if (!hi || ask.left.length || ask.dir || ask.km || ask.hours || ask.away || ask.near) return null;
    const ks = Object.keys(hi).filter((x) => { const [a, o] = x.split("_").map(Number); return a + 1 >= b[0] && a <= b[2] && o + 1 >= b[1] && o <= b[3]; }).sort((x, y) => hi[y] - hi[x]);
    const top = ks.slice(0, 16), rest = ks.slice(16), end = Date.now() + 6000;
    let ok = 0;   // a square that fails or is slow is left out, as near() does
    const get = async (l) => (await Promise.all(l.map((x) => late(cell(x).catch(() => null), Math.max(0, end - Date.now())).then((r) => { if (r) ok++; return r || []; })))).flat();
    let roads = await get(top);
    // The province outlines decide what is inside: without them BC's box has some of Alberta's high roads.
    for (let i = 0; H.provOf && !H.provOf(50, -100) && i < 40; i++) await new Promise((ok) => setTimeout(ok, 50));
    roads = roads.filter(ours);
    if (rest.length) {
      const peak = Math.max(1, ...roads.map((r) => r.el[1])), last = (pick(roads, at.c, FAR, ask, from, true, at.mid)[11] || { v: 0 }).v;
      // (few high roads or wide views: pick() goes by the highest there are, so more of them are read)
      const few = ["high", "view"].some((k) => ask.want.includes(k) && roads.filter((r) => has(k, r)).length < 3);
      roads = roads.concat(await get(rest.filter((x) => few || (hi[x] / peak) ** 3 > last).slice(0, 44))).filter(ours);
    }
    if (ks.length && !ok) throw new Error("no data");
    return { roads, built: j.built, v: j.v };
  }
  // While the words are being typed: the list of squares, the places and the roads around the rider, so the answer waits for less.
  function warm() {
    const y = H.you ? H.you() : null;
    places(); index().then(() => (y ? near(y, 110) : null)).catch(() => {});
  }
  function pick(roads, c, R, ride, from, far, mid) {
    const want = ride.want;
    let widest = 0, high = null;
    // "Somewhere high" where no road comes near the treeline (around Montréal, Toronto): the highest ones there are.
    if (want.includes("high")) {
      const by = roads.filter((r) => { const l = lineOf(r); return kmB(c, l[l.length >> 1]) < R; });
      if (by.length > 5 && by.filter((r) => has("high", r)).length < 3) { const e = by.map((r) => r.el[1]).sort((x, y) => x - y); high = [e[e.length >> 1], Math.max(e[e.length - 1], e[e.length >> 1] + 100)]; }
    }
    if (want.includes("view")) {
      const by = roads.filter((r) => { const l = lineOf(r); return kmB(c, l[l.length >> 1]) < R; });
      if (by.length && by.filter((r) => has("view", r)).length < 3) widest = Math.max(...by.map(look));
    }
    const peak = ride.top ? roads.reduce((h, r) => { const l = lineOf(r); return kmB(c, l[l.length >> 1]) < R ? Math.max(h, r.el[1]) : h; }, 1) : 1;
    const out = [], names = ride.left.concat(!want.includes("lakev") && /\b(?:lake|lac|pass|hurley|trunk)\b/i.test(ride.place) ? ride.place.toLowerCase().split(/[^\p{L}'-]+/u) : []).filter((w) => w.length > 3 && !/^(?:lake|pass|road|river)$/.test(w));
    const named = (r) => { const t = ` ${[r.n, r.of, r.nr, r.on && r.on.lake].filter(Boolean).join(" ").toLowerCase()} `; return names.some((w) => t.includes(` ${w} `)); }, any = names.length && roads.some(named);
    const o = mid || c, side = { N: (p) => p[0] > o[0] + .03, S: (p) => p[0] < o[0] - .03, E: (p) => p[1] > o[1] + .04, W: (p) => p[1] < o[1] - .04 }[ride.dir];
    for (const r of roads) {
      let s = score(r, want, ride.not, widest, high);
      // A road named in the words ("the old Hurley road with views").
      if (any) s = named(r) ? Math.min(1, s * 1.8) : s * .6;
      if (ride.top) s *= Math.min(1, r.el[1] / peak) ** 3;
      if (s < .1) continue;
      const l = lineOf(r); if (side && !side(l[l.length >> 1])) continue;
      const d = Math.min(kmB(c, l[0]), kmB(c, l[l.length >> 1]), kmB(c, l[l.length - 1]));
      if (d > R) continue;
      // The length or time asked, before the route planner's own time: roads wind about 1.4 times the straight line.
      const df = from === c ? d : from ? kmB(from, l[l.length >> 1]) : 0;
      const all = df * 2.8 + Math.min(r.km, 20) * 2;
      if (ride.km && all > ride.km * 1.35 || ride.hours && all / 45 > ride.hours * 1.35) continue;
      out.push({ r, s, d, wide: widest && look(r) >= widest * .6, tall: !!high && r.el[1] >= high[0] + (high[1] - high[0]) * .6, v: s * (far ? 1 : Math.exp(-d / 90)) });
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

  // ask: read()'s answer; at: { c, name, you, mid, river }. true when it answered (also when nothing fits).
  async function find(ask, at, stale) {
    next = null;
    const my = ++seq, off = () => my !== seq || (stale && stale());
    let R = at.region ? at.R : ask.away || (ask.near ? 60 : 0) || (ask.hours ? Math.max(30, Math.min(220, ask.hours * 20)) : ask.km ? Math.max(20, Math.min(220, ask.km / 2.6)) : 110), wider = 0;
    // A region named: its roads, and the ride starts where you are when that is within a day's ride (400 km).
    const you = (H.you && H.you()) || at.from || null, y = at.region ? you : null, from = ask.here && you ? { c: you, you: true } : !at.region ? at : y && kmB(y, at.c) < 400 ? { c: y, you: true } : null;
    let data;
    const all = at.prov && ask.top;   // the highest of a whole province: all of it at once, waited for on a slow signal, or it would name the wrong one
    const inProv = (r) => { const l = lineOf(r), m = l[l.length >> 1]; return m[0] >= at.box[0] && m[0] <= at.box[2] && m[1] >= at.box[1] && m[1] <= at.box[3] && (!H.provOf || (H.provOf(m[0], m[1]) || at.prov) === at.prov); };
    if (all) R = 500;
    try {
      data = all ? await highest(at, ask, inProv, from && from.c) : null;
      if (data) R = FAR; else data = await near(at.c, R, all && at.box, 6000);
    } catch (e) { return { err: navigator.onLine ? "load" : "signal" }; }
    if (off()) return null;
    // A province named: only its own roads. What the first version of the data doesn't measure is asked for in its nearest words.
    if (at.prov) data.roads = data.roads.filter(inProv);
    // "Vue sur le fleuve" up the river from Québec City: river there, not sea.
    if (/fleuve/i.test(ask.q) && at.c[1] < -71.3 && at.c[0] < 47) ask = { ...ask, want: [...new Set(ask.want.map((k) => ({ seav: "lakev", sea: "river" }[k] || k)))] };
    if (!(data.v >= 2) && ask.want.some((k) => NEW.has(k))) {
      const w = [...new Set(ask.want.flatMap((k) => ({ lakev: ["lake", "view"], seav: ["water", "view"], sea: ["water"] }[k] || (NEW.has(k) ? [] : [k]))))];
      if (!w.length) return { err: "load" };
      ask = { ...ask, want: w };
    }
    const c = at.c, origin = from && from.c;
    // By a river named: its own roads only, and being near it replaces "beside a river or creek".
    if (at.river) { ask = { ...ask, want: ask.want.filter((k) => k !== "river") }; if (!ask.want.length) ask.any = true; data.roads = byRiver(data.roads, at.river, c, R); }
    const spread = at.region && !at.river;   // anywhere in a region; along a river, the nearest count more
    if (at.in) data.roads = data.roads.filter((r) => { const l = lineOf(r), m = l[l.length >> 1]; return at.in.some((g) => kmB(m, g) < g[2]); });
    let list = pick(data.roads, c, R, ask, origin, spread, at.prov && at.mid);
    const good = (l) => l.filter((x) => x.s >= .5).length;
    // A province: farther across it, when little fits around the rider.
    if (at.prov && !all && good(list) < 3) {
      const far = await near(at.c, 500, at.box).catch(() => null);
      if (off()) return null;
      if (far) { const rs = far.roads.filter(inProv); list = pick(at.river ? byRiver(rs, at.river, c, 500) : rs, c, 500, ask, origin, true, at.mid); }
    }
    // Nothing close that really fits: farther, and the card says so (not past a distance or a length asked for).
    if (!ask.away && !ask.near && !ask.hours && !ask.km && !spread && good(list) < 2) {
      const far = await near(at.c, 240).catch(() => null);
      if (off()) return null;
      const rs = far ? (at.prov ? far.roads.filter(inProv) : far.roads) : [], l2 = pick(at.river ? byRiver(rs, at.river, c, 240) : rs, c, 240, ask, origin);
      if (good(l2) > good(list) || (!list.length && l2.length)) { list = l2; wider = 240; }
    }
    // (kept aside until it is shown: the card on screen still belongs to the question before)
    const nu = { my, ask, at, from, list, wider, built: data.built, page: 0, shown: [] };
    const first = list.slice(0, 12);
    // The times are in before anything shows: the first ones in order of fit and riding time, not straight-line distance.
    const order = nu.order = () => {
      if (ask.top) return;   // the highest first, however far
      // (from the rider, not from the middle of a region: one without a time yet isn't closer than one with)
      const d = (x) => { const l = lineOf(x.r); return origin ? kmB(origin, l[l.length >> 1]) : x.d; };
      const v = (x) => x.s * Math.exp(-(x.t != null ? x.t / 3600 : x.lost ? Math.max(3.5, d(x) / 20) : d(x) / 35) / 4.5);
      first.sort((a, b) => v(b) - v(a)); nu.list.splice(0, first.length, ...first);
    };
    const timed = reach(nu, first, () => { if (!nu.open) order(); });
    first.slice(0, PER).forEach(shutOf);   // closures asked now, beside the times, not once the rides show
    // "Snow free", or a ride for today: the snow there now on the lower roads found decides, when it comes in time.
    if (ask.now || ask.want.includes("low")) {
      let gone = false;   // too late to change the order: it only shows on the cards
      await late(snowOf(first).then(() => { nu.snowAt = Date.now(); if (!gone) first.forEach((x) => { if (x.snow > 2) x.s *= x.snow > 15 ? .3 : .6; }); }).catch(() => {}), 900);
      gone = true;
    }
    await late(timed, 700);   // the times usually come in well under a second; if not, the rides show and the times fill in
    if (off()) return null;
    order();
    live(nu).slice(0, PER).forEach(shutOf);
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
  const live = (s = st) => s.list.filter((x) => !x.gone && !x.shut);
  const shownNow = () => live().slice(st.page * PER, st.page * PER + PER);

  const nameOf = (r) => (r.n ? `<span translate="no">${esc(r.n)}</span>` : r.of ? `<span>Dirt road off</span> <span translate="no">${esc(r.of)}</span>` : r.nr ? `<span>Dirt road near</span> <span translate="no">${esc(r.nr)}</span>` : "<span>Dirt road with no name</span>");
  const plainName = (r) => r.n || r.of || r.nr || "";
  const tick = '<path d="M5 12.5l4.5 4.5L19 7.5"/>', dash = '<path d="M6 12h12"/>';
  // Where the riding time is counted from: "about 34 min" from a place the rider never heard of read as from home (alex 2027-01-01).
  const fromTxt = (f) => (f.you ? "<span>To get there from where you are</span>" : f.mid ? "<span>To get there from the middle of the map</span>" : `<span>To get there from</span> <span translate="no">${esc(f.name || "")}</span>`);
  function cardHtml(x, i) {
    const r = x.r, W1 = st.ask.want, c = COLS[i];
    const chips = W1.map((k) => { const w = WANT[k], y = has(k, r), v = y ? w.v(r) : ""; const near = !y && (k === "view" && x.wide ? "One of the wider views around here" : k === "high" && x.tall ? "One of the higher roads around here" : ""), t = y || near; return `<li class="${t ? "y" : "n"}">${svg(t ? tick : dash, 14)}<span>${y ? w.y : near || w.n}</span>${v ? ` <b>${esc(v)}</b>` : ""}</li>`; }).concat(st.at.river && r.rv != null ? `<li class="y">${svg(tick, 14)}<span>Near</span> <span translate="no">${esc(st.at.river.name)}</span> <b><span>about</span> ${esc(fmtKm(Math.max(1, Math.round(r.rv))).replace(/[.,]0(?= )/, ""))}</b></li>` : []).concat(st.ask.not.map((k) => `<li class="${has(k, r) ? "n" : "y"}">${svg(has(k, r) ? dash : tick, 14)}<span>${has(k, r) ? WANT[k].y : WANT[k].n}</span></li>`)).join("");
    // What else it has, not asked: the two that stand out most.
    const more = ["ridge", "alp", "ice", "pass", "lake", "sea", "river", "view", "fall", "hot", "mine", "light", "tower", "twist"].filter((k) => !W1.includes(k) && !st.ask.not.includes(k) && !(k === "alp" && W1.includes("high")) && !(k === "river" && (st.at.river || W1.includes("water") || r.lk)) && !(k === "lake" && W1.includes("water")) && !(k === "sea" && (W1.includes("water") || W1.includes("seav"))) && has(k, r) && WANT[k].s(r) >= .5).slice(0, W1.length ? 2 : 3)
      .map((k) => `<span>${WANT[k].y}</span>${WANT[k].v(r) ? ` ${esc(WANT[k].v(r))}` : ""}`);
    const kv = (k, v) => `<div class="mf-kv"><span>${k}</span><b>${v}</b></div>`;
    const rough = ["", "smooth gravel or dirt", "some bumps and ruts", "rough", "very rough or 4x4"][r.r || 0];
    return `<article class="mf-ride" style="--c:${c}" data-ride="${i}">
      <h4>${nameOf(r)}</h4>
      ${chips ? `<ul class="mf-fit">${chips}</ul>` : ""}
      ${x.t != null ? kv(fromTxt(st.from), `<span>about</span> ${esc(fmtH(x.t))}`) : (st.from && !st.from.you || !st.at.region ? kv("Straight-line distance", esc(fmtKm(x.d))) : "")}
      ${kv("Length", esc(fmtKm(r.km)))}
      ${r.ps != null && W1.includes("pass") ? "" : kv("Highest point", esc(ele(r.el[1])))}
      ${(r.dn || 0) >= 200 && (W1.includes("view") || r.vw >= 45) ? kv("Height above the land in sight", `<span>up to</span> ${esc(ele(r.dn))}`) : ""}
      ${rough ? kv("Surface in OpenStreetMap", rough) : ""}
      ${more.length ? kv("Also", more.join(" · ")) : ""}
      ${x.snow != null ? kv("Snow on the ground now", `${esc(cmOf(x.snow))}`) : ""}
      ${r.ret ? `<p class="mt-note">Its BC forest road permit has ended: the road may be deactivated or grown in.</p>` : ""}
      <div class="mt-row"><button type="button" class="mt-pill go" data-plan="${i}"${x.chk ? "" : " disabled"}>${svg(IC.loop, 16)}${x.chk ? "Plan this ride" : "Checking closures…"}</button><button type="button" class="mt-pill" data-see="${i}">${svg(IC.pin, 16)}Show on the map</button></div></article>`;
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
#motoPane .mf-shut { display: flex; gap: 6px; margin: 8px 0 0; font-size: .84rem; }
#motoPane .mf-shut svg { flex: none; color: var(--err, #c0392b); }
#motoPane .mf-shut b { color: var(--err, #c0392b); }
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
      if (b.dataset.plan) return plan(st.shown[+b.dataset.plan]);
      if (b.dataset.see) { const x = st.shown[+b.dataset.see]; if (window.tfLowerSheet) window.tfLowerSheet(); map.fitBounds(L.latLngBounds(lineOf(x.r)).pad(.25)); return; }
      if (b.dataset.f === "again") return window.tfAsk && window.tfAsk.open(st.ask.q, { edit: true });
      if (b.dataset.f === "more") { st.page = (st.page + 1) * PER < live().length ? st.page + 1 : 0; next = null; show(); }
    });
    return el;
  }
  const whereTxt = (at) => (at.you ? "<span>near you</span>" : at.mid ? "<span>near the middle of the map</span>" : `<span>near</span> <span translate="no">${esc(at.name)}</span>`);
  function render() {
    const el = card(), xs = shownNow(), all = live().length, shut = st.list.filter((x) => x.shut && !x.gone), unsure = xs.filter((x) => x.chk === "part"), snow = st.snowAt && xs.some((x) => x.snow != null), meas = xs.map((x) => x.meas && x.meas.at).filter(Boolean);
    st.shown = xs;   // what the buttons on screen are for: a closure found later can move the list under them
    el.hidden = false;
    el.innerHTML = `<header>${svg(IC.loop)}<h3>Rides like you described</h3><button type="button" class="mt-x" aria-label="Close">${svg(IC.x, 16)}</button></header>
      <p class="mf-you"><q>${esc(st.ask.q)}</q> ${st.at.name && st.ask.q.toLowerCase().includes(String(st.ask.place || st.at.name).toLowerCase()) ? "" : whereTxt(st.at)}</p>
      <div class="mt-row"><button type="button" class="mt-pill" data-f="again">Change the words</button></div>
      ${xs.length ? "" : `<p class="mt-note">No dirt road like that was found around there. Ask for fewer things, more time, or another place.</p>`}
      ${st.wider && xs.length ? `<p class="mt-note"><span>Few roads fit close by: these are up to</span> ${esc(fmtKm(st.wider))} <span>away.</span></p>` : ""}
      ${st.ask.miss.length ? `<p class="mt-note"><span>Not in the map data, so not looked for:</span> ${st.ask.miss.map((t) => `<span>${t}</span>`).join(", ")}</p>` : ""}
      ${xs.map(cardHtml).join("")}
      ${shut.map((x) => `<p class="mf-shut">${svg(IC.warn, 16)}<span><b>${esc(x.shut)}</b>. <span>Left out:</span> ${nameOf(x.r)}</span></p>`).join("")}
      ${unsure.length ? `<p class="mt-note mf-part"><span>Closures not fully checked (weak signal?). Plan this ride checks them again.</span>${unsure.length < xs.length ? ` ${esc(unsure.map((x) => x.r.n || "").filter(Boolean).join(", "))}` : ""}</p>` : ""}
      ${all > PER ? `<div class="mt-row"><button type="button" class="mt-pill" data-f="more">${(st.page + 1) * PER < all ? "Show other rides" : "Back to the best matches"}</button></div>` : ""}
      ${xs.length ? `<p class="mt-note"><span>Estimates, measured along each road from terrain heights (AWS Terrain Tiles), satellite land cover (ESA WorldCover 2021) and OpenStreetMap. Roads updated</span> ${esc(new Date(st.built).toLocaleDateString(document.documentElement.lang || undefined, { month: "short", day: "numeric", year: "numeric" }))}<span>.</span> <span>Times: the route planner's estimate (Valhalla).</span>${snow ? ` <span>${meas.length ? "Snow: Environment Canada's snow analysis and stations, read" : "Snow: Environment Canada's snow analysis (CaLDAS, 2.5 km grid), read"}</span> ${esc(new Date(Math.min(st.snowAt, ...meas)).toLocaleTimeString(document.documentElement.lang || undefined, { hour: "numeric", minute: "2-digit" }))}<span>.</span>` : ""} <span>A road on the map may be gated, private, washed out or overgrown.</span></p>` : ""}
      ${window.tfRiskLine ? window.tfRiskLine() : ""}`;
  }
  function draw() {
    layer.clearLayers();
    // A dark edge and a white band under its colour, as on a planned route: it stands out from the other coloured roads
    // and the land outlines (alex 2027-01-02 picked it from pictures). Made in the order they are drawn in, which the 3D
    // maps follow: every edge, every band, then every colour, so rides that cross stay clean.
    const rides = shownNow(), goTo = (i) => () => { const el = document.querySelector(`#mtFind [data-ride="${i}"]`); if (el && H.showCard) H.showCard(el); };
    for (const [c, more, opacity] of [["#14213d", 7, .55], ["#fff", 3.5, 1], [null, 0, 1]]) rides.forEach((x, i) => {
      for (const [ll, w] of [[lineOf(x.r), 4.5], ...(x.seg ? [[x.seg, 7]] : [])]) layer.addLayer(L.polyline(ll, { color: c || COLS[i], weight: w + more, opacity, tfRide: 1 }).on("click", goTo(i)));
    });
    rides.forEach((x, i) => {
      const mid = (x.seg || lineOf(x.r)), at = mid[mid.length >> 1];
      if (window.tfPinDot) layer.addLayer(window.tfPinDot(at, { icon: "binoculars", c: COLS[i], side: 28, title: plainName(x.r) || "Dirt road", tfSub: "Ride" }).on("click", goTo(i)));
    });
    layer.addTo(map);
  }
  // The card and the lines: at once, then the closures and the snow fill in.
  function show() {
    if (next) { st = next; next = null; }
    if (!st) return;
    const s = st, page = s.page;
    s.open = 1;
    // The "Tap the map where you start" bar goes, and the sheet comes up: the rides opened behind both (alex 2027-01-01).
    if (H.stopPlanning) H.stopPlanning();
    if (H.toPanel) H.toPanel();
    render(); draw();
    if (window.tfSnapTo) window.tfSnapTo("half");
    const xs = shownNow();
    if (xs.length) map.fitBounds(L.latLngBounds(xs.flatMap((x) => lineOf(x.r))).pad(.12));
    const el = card();
    if (H.showCard) H.showCard(el);
    const same = () => st === s && s.page === page && !el.hidden;
    const again = () => { if (same()) { render(); draw(); } };
    xs.forEach((x) => shutOf(x).then(again));
    (async () => {
      await s.timed; if (!same()) return;
      if (!s.sorted) { s.sorted = 1; if (!page) s.order(); }   // once, as the last riding times fill in
      // A dropped one lets the next one up, which needs its own check.
      for (let i = 0; i < 6 && shownNow().some((x) => !x.asked || x.lost); i++) { await reach(s, shownNow()).catch(() => {}); if (!same()) return; }
      again();
      // A closed one goes to "Left out", and the next ride comes up in its place, checked the same way.
      const snowed = new Set();
      for (let i = 0; i < 40; i++) {
        const now = shownNow().filter((x) => !x.chk), cold = shownNow().filter((x) => !snowed.has(x));
        if (!now.length && !cold.length) return;
        cold.forEach((x) => snowed.add(x));
        if (cold.length) snowOf(cold).then(() => { s.snowAt = Date.now(); again(); }).catch(() => {});
        await Promise.all(now.map((x) => shutOf(x).then(again)));
        if (!same()) return;
        for (let j = 0; j < 6 && shownNow().some((x) => !x.asked || x.lost); j++) { await reach(s, shownNow()).catch(() => {}); if (!same()) return; }
        again();
      }
    })();
  }
  async function snowOf(xs) {
    const Lm = window.tfLoam;
    if (!Lm || !Lm.snowReady || !Lm.snowLL) return;
    const at = xs.map((x) => (x.seg || lineOf(x.r))[(x.seg || lineOf(x.r)).length >> 1]);
    await Lm.snowReady(at.map((p) => `${p[0]},${p[1]}`));
    xs.forEach((x, i) => { const e = x.r.el && (x.r.el[0] + x.r.el[1]) / 2, v = Lm.snowLL(at[i][0], at[i][1], e);   // read at its middle: about its middle height
      if (v != null) x.snow = Math.round(v); x.meas = Lm.measuredLL ? Lm.measuredLL(at[i][0], at[i][1], e) : null; });
  }
  // A closure on the stretch itself leads the card, with its source in the words (rule 13), and takes Plan this ride away.
  // Until it is checked there is no plan button; a check that didn't load everything says so.
  const shutOf = (x) => x.shutP || (x.shutP = shutNow(x));   // asked once for each road
  async function shutNow(x) {
    if (!H.checkLoop) { x.chk = "part"; return; }   // (an old copy of moto.js)
    const line = x.seg || lineOf(x.r);
    let c = null;
    try { c = await late(H.checkLoop({ line, km: x.skm || x.r.km, legAt: [[0, line.length]], parts: [] }, [], { dirt: { name: x.r.n || "" } }), 12000); } catch { c = null; }
    const k = c && c.closures, hit = k && (k.items || []).find((i) => i.stop && !/^(?:season|narrow|cond)$/.test(i.type));   // cond: snow on a highway beside it is no closure of this road
    x.chk = k && !(k.failed || []).length ? "ok" : "part";
    if (x.chk === "part") x.shutP = null;   // asked again the next time it shows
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

  window.tfMotoFind = { placeOf, riverOf, fresh: () => { idxP = null; cells.clear(); }, plain: (t) => String(t || "").toLowerCase().split(/\s+/).every((w) => PLAIN.has(w)), read, warm, merge, regionOf, find, show, close, score, WANT, state: () => st };
})();
