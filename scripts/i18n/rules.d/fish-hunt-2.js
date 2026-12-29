  // Fishing bug hunt 2 (2026-12-25): a day with no sunrise or sunset, and a limit that has conditions.
  R.unshift([/^(Sun up all day|No sunrise today)( ·)?$/, function (m, a, d) { return (a === "Sun up all day" ? "Soleil levé toute la journée" : "Pas de lever du soleil aujourd'hui") + (d || ""); }]);
  R.unshift([/^(no sunrise|\d{1,2} h \d{2})(–| · )(no sunset|\d{1,2} h \d{2})( ·)?$/, function (m, a, s, b, d) { return (a === "no sunrise" ? "pas de lever du soleil" : a) + s + (b === "no sunset" ? "pas de coucher du soleil" : b) + (d || ""); }]);
  R.unshift([/^(.+): (\d+) a day, with conditions$/, function (m, sp, n) { return tt(sp) + " : " + n + " par jour, sous conditions"; }]);
  // Ontario's seasons and limits (G13, 2026-12-25): they read half French ("1er janvier au 31 mars and second Saturday in
  // May au 31 décembre · 6 with a sport licence"). The season and limit wording is put in French piece by piece, with
  // Ontario's own French words for its two licences; a water's own free-text rules stay in Ontario's words.
  var FH2_ORD = { first: "premier", second: "deuxième", third: "troisième", fourth: "quatrième", last: "dernier" };
  var FH2_DAY = { Monday: "lundi", Tuesday: "mardi", Wednesday: "mercredi", Thursday: "jeudi", Friday: "vendredi", Saturday: "samedi", Sunday: "dimanche" };
  var FH2_MON = { January: "janvier", February: "février", March: "mars", April: "avril", May: "mai", June: "juin", July: "juillet", August: "août", September: "septembre", October: "octobre", November: "novembre", December: "décembre" };
  var FH2_M = "(January|February|March|April|May|June|July|August|September|October|November|December)";
  function fh2De(mo) { var f = FH2_MON[mo]; return (/^[aeiouhéèêàâîôûAO]/.test(f) ? "d'" : "de ") + f; }
  function fh2On(s) {
    return s
      .replace(/\b(not more than|possession limit of) (two|three|four|five)\b/g, function (m, a, w) { return a + " " + { two: 2, three: 3, four: 4, five: 5 }[w]; }).replace(/\bis greater than\b/g, "greater than").replace(/ to the (?=first|second|third|fourth|last)/g, " to ")
      .replace(/\bnone between ([\d.]+)(?: centimetres to |[-–])([\d.]+) centimetres\b/g, "aucun entre $1 et $2 cm").replace(/\bmust be between ([\d.]+)(?: centimetres to |[-–])([\d.]+) centimetres\b/g, "doit mesurer entre $1 et $2 cm")
      .replace(/\bonly (\d+) may be greater than ([\d.]+) centimetres\b/g, "seulement $1 peuvent mesurer plus de $2 cm")
      .replace(/, of which /g, ", dont ").replace(/\b(?:the )?rest of (?:the )?season\b/g, "le reste de la saison").replace(/\bany size\b/g, "toute taille").replace(/\(extended fall season\)/g, "(saison d'automne prolongée)")
      .replace(/\bday after Labour Day\b/g, "lendemain de la fête du Travail").replace(new RegExp("\\blast day in " + FH2_M, "g"), function (m, mo) { return "dernier jour " + fh2De(mo); })
      .replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) (before|after) (?:the )?(?=first|second|third|fourth|last|Labour Day)/g, function (m, d, w) { return FH2_DAY[d] + (w === "before" ? " précédant le " : " suivant le "); })
      .replace(new RegExp("\\b(first|second|third|fourth|last) (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) in " + FH2_M, "g"), function (m, o, d, mo) { return FH2_ORD[o] + " " + FH2_DAY[d] + " " + fh2De(mo); })
      .replace(new RegExp("\\b" + FH2_M + " (\\d{1,2})\\b", "g"), function (m, mo, d) { return (d === "1" ? "1er" : d) + " " + FH2_MON[mo]; })
      .replace(/\bLabour Day\b/g, "la fête du Travail").replace(/\b(précédant|suivant) le la fête\b/g, "$1 la fête")
      .replace(/\bEarly catch and release season\s*:/g, "Saison hâtive avec remise à l'eau :").replace(/\bRegular season\s*:/g, "Saison régulière :")
      .replace(/\bOntario and Canadian residents\b/g, "Résidents de l'Ontario et du Canada").replace(/\bNon-Canadian residents\b/g, "Non-résidents du Canada")
      .replace(/\bDaily catch and retain limit\b/g, "Limite quotidienne de prise et de garde").replace(/\bPossession limit\b/g, "Limite de possession")
      .replace(/\b(\d+) with a sport licence\b/g, "$1 avec un permis de pêche sportive").replace(/\b(\d+) with a conservation licence\b/g, "$1 avec un permis de pêche écologique")
      .replace(/\bnot more than (\d+) greater than ([\d.]+) centimetres\b/g, "pas plus de $1 de plus de $2 cm").replace(/\bnot more than (\d+) less than ([\d.]+) centimetres\b/g, "pas plus de $1 de moins de $2 cm")
      .replace(/\bnone greater than ([\d.]+) centimetres\b/g, "aucun de plus de $1 cm").replace(/\bnone less than ([\d.]+) centimetres\b/g, "aucun de moins de $1 cm")
      .replace(/\bmust be greater than ([\d.]+) centimetres\b/g, "doit mesurer plus de $1 cm").replace(/\bmust be less than ([\d.]+) centimetres\b/g, "doit mesurer moins de $1 cm")
      .replace(/\bno size limit\b/g, "aucune limite de taille")
      .replace(/\bin 1 day(,| and) possession limit of (\d+)/g, function (m, a, n) { return "en 1 jour" + (a === "," ? "," : " et") + " limite de possession de " + n; }).replace(/\bpossession limit of (\d+)/g, "limite de possession de $1")
      .replace(/\bno size limits\b/g, "aucune limite de taille").replace(/\bClosed to all species\b/g, "Fermé pour toutes les espèces").replace(/\bAll species\b/g, "Toutes les espèces")
      .replace(/\btotal daily catch and possession limit for all trout and salmon species combined\b/g, "limite quotidienne de prise et de possession pour toutes les espèces de truites et de saumons combinées")
      .replace(/\bopen all year\b/g, "ouvert toute l'année").replace(/\bclosed all year\b/g, "fermé toute l'année").replace(/\bOpen all year\b/g, "Ouvert toute l'année").replace(/\bClosed all year\b/g, "Fermé toute l'année")
      .replace(/\b[Nn]o [Ff]ishing(?: -)?(?: from)? (?=\d|1er|premier|deuxième|troisième|quatrième|dernier|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lendemain)/g, "pêche interdite du ").replace(/\bopen (?:from )?(?=\d|1er|premier|deuxième|troisième|quatrième|dernier)/g, "ouvert du ").replace(/\bclosed (?:from )?(?=\d|1er|premier|deuxième|troisième|quatrième|dernier)/g, "fermé du ").replace(/\bfrom (?=\d|1er|premier|deuxième|troisième|quatrième|dernier|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lendemain)/g, "du ")
      .replace(/ to (?=\d|1er|premier|deuxième|troisième|quatrième|dernier|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lendemain|la fête)/g, " au ").replace(/\bau la fête\b/g, "à la fête")
      .replace(/ and /g, " et ").replace(/\s*;\s*/g, " ; ").replace(/([^\s]): /g, "$1 : ");
  }
  function fh2Line(m) {
    var pre = (m.match(/^[^A-Za-z0-9]+/) || [""])[0], s = m.slice(pre.length), i = s.indexOf(": "), head = "";
    // "Lake trout: open from ..." (a water's own line): the fish's name by the page's own words ("Lake trout and Atlantic
    // salmon": each fish).
    if (i > 0 && i < 60 && !/\d/.test(s.slice(0, i)) && !/season|residents|limit|species/i.test(s.slice(0, i))) {
      var h = s.slice(0, i), hf = tr(h);
      if (hf == null) { var hp = h.split(/ and |, /), hq = hp.map(function (x, k) { var f = tr(x) || tr(x.charAt(0).toUpperCase() + x.slice(1)); return f == null ? null : k ? f.trim().charAt(0).toLowerCase() + f.trim().slice(1) : f.trim(); }); hf = hq.indexOf(null) < 0 ? hq.join(hp.length > 2 ? ", " : " et ") : h; }
      head = hf.trim() + " : "; s = s.slice(i + 2);
    }
    var out = pre + head + s.split(" · ").map(function (p) {
      var f = fh2On(p); if (f === p) return tt(p);
      if (/^(?:ouvert|fermé|pêche interdite) du /.test(f)) f = f.replace(/ et (?=\d|1er|premier|deuxième|troisième|quatrième|dernier|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lendemain)/g, " et du ");
      return /^[A-Z]/.test(p) ? f.charAt(0).toUpperCase() + f.slice(1) : f;
    }).join(" · ");
    // Any English word left (a sentence in Ontario's own words, a turn of phrase not known here): the line stays whole in
    // English, never half and half.
    return /\b(?:to|from|and|before|after|day|days|last|in|of|the|limit|limits|size|open|closed|all|year|no|fishing|with|licence|must|be|not|more|than|greater|less|none|between|only|may|is|are|used|season|residents|catch|daily|species|new|retained|caught|released|small|fish|at|most|least|per|whichever|measuring|inclusively|length|except|including|waters|refer|portions|within|prohibited|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|January|February|March|April|May|June|July|August|September|October|November|December)\b/i.test(out) ? m : out;
  }
  // The rule fits a text only when the whole line comes out in French: a line it can't finish is left to the other rules.
  // While a line is being worked out, its pieces (a fish's name, a part left as it was) go to the other rules only: asking
  // this rule again for the same text never ended ("Maximum call stack size exceeded", phone check 2026-12-26).
  var fh2Busy = false;
  function fh2Once(k) { if (fh2Busy) return k; fh2Busy = true; try { return fh2Line(k); } finally { fh2Busy = false; } }
  function fh2Rule(re) { re.test = function (k) { return !fh2Busy && RegExp.prototype.test.call(re, k) && fh2Once(k) !== k; }; return [re, fh2Once]; }
  // Ontario's own turns of phrase (its two licences, "third Saturday in May", limits by residency): before every other rule.
  R.unshift(fh2Rule(/^(?:.*(?:with a (?:sport|conservation) licence|\b(?:first|second|third|fourth|last) (?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day in (?:January|February|March|April|May|June|July|August|September|October|November|December)\b|Labour Day)|(?:Ontario and Canadian|Non-Canadian) residents\b|(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2} to ).*$/));
  // Plain seasons ("No fishing - April 1 to June 14", "open July 1 to December 31"): after the other rules, so a line another
  // sport already has in French keeps it.
  R.push(fh2Rule(/^(?:(?:[^:]{1,60}: )?(?:[Oo]pen|[Cc]losed|[Nn]o [Ff]ishing)(?: all year| from | - | (?=[A-Z]|first|second|third|fourth|last))).*$/));
  R.unshift([/^Ontario lists this water's rules under Zone (\d+), so that zone's seasons and limits are shown\. Our map puts this spot in Zone (\d+), near the line between the two: an estimate\.$/, "L'Ontario place les règles de ce plan d'eau dans la zone $1 : ce sont les saisons et limites de cette zone qui sont affichées. Notre carte situe cet endroit dans la zone $2, près de la limite entre les deux : une estimation."]);
  // Words that mean something else outside Fishing (a skate ski, a trout as a trail's name): French only on Fishing's page.
  AMB.Skate = [["#fishPane", "Raie"]]; AMB.Trout = [["#fishPane", "Truite"]]; AMB.Pike = [["#fishPane", "Brochet"]];
  AMB.Bass = [["#fishPane", "Achigan"]];
  // Quebec's limits and sizes (its rules come from the English pages): the few turns of phrase the zones use (G13).
  var FH2_QF = { "arctic char": "omble chevalier", walleye: "doré jaune", "brook trout": "omble de fontaine", char: "omble" };
  function fh2Num(n) { return String(n).replace(".", ","); }
  R.push([/^(\d+) in all with at most (\d+) (arctic char|walleye)$/, function (m, a, b, f) { return a + " en tout, dont au plus " + b + " " + FH2_QF[f]; }]);
  R.push([/^(\d+)( in all)? or ([\d.]+) kg \+ 1 (brook trout|char), whichever is reached first$/, function (m, a, all, kg, f) { return a + (all ? " en tout" : "") + " ou " + fh2Num(kg) + " kg + 1 " + FH2_QF[f] + ", selon la première limite atteinte"; }]);
  R.push([/^(\d+) with at most (\d+) large$/, "$1, dont au plus $2 grand"]);
  function fh2Size(s) {
    return s.replace(/\b([\d.]+) cm to ([\d.]+) cm( inclusively)?(?![\w])/g, function (m, a, b, i) { return fh2Num(a) + " cm à " + fh2Num(b) + " cm" + (i ? " inclusivement" : ""); })
      .replace(/\bless than ([\d.]+) cm\b/g, function (m, a) { return "moins de " + fh2Num(a) + " cm"; }).replace(/\b([\d.]+) cm and less\b/g, function (m, a) { return fh2Num(a) + " cm ou moins"; })
      .replace(/ with at most (\d+) measuring ([\d.]+) cm or more\b/g, function (m, a, b) { return ", dont au plus " + a + " de " + fh2Num(b) + " cm ou plus"; }).replace(/\b[Nn]o length limit\b/g, "aucune limite de longueur")
      .replace(/\bWalleye: /g, "Doré jaune : ").replace(/ Sauger: /g, " · Doré noir : ").replace(/\bLake sturgeon: /g, "Esturgeon jaune : ").replace(/ Atlantic sturgeon: /g, " · Esturgeon noir : ");
  }
  var fh2SizeRe = /^(?:(?:Walleye|Lake sturgeon): )?(?:[\d.]+ cm to [\d.]+ cm(?: inclusively)?|less than [\d.]+ cm|[\d.]+ cm and less)(?: with at most \d+ measuring [\d.]+ cm or more)?(?: (?:Sauger|Atlantic sturgeon): (?:[Nn]o length limit|[\d.]+ cm to [\d.]+ cm inclusively))?$/;
  R.push([fh2SizeRe, function (m) { return fh2Size(m); }]);
  R.push([/^(.{3,160}): no fishing$/, function (m, a) { return tt(a) + " : pêche interdite"; }]);
  R.push([/^(Quebec fishing )?Zone (\d+) (north|south|east|west)$/, function (m, q, n, d) { return (q ? "Zone de pêche " : "Zone ") + n + " " + { north: "nord", south: "sud", east: "est", west: "ouest" }[d] + (q ? " du Québec" : ""); }]);
  // In short, a water's own line: "Lake Simcoe: Lake trout" kept the fish's English name (G17). Only where the second part
  // is a fish, or fishes joined by "and", that the page already has in French.
  var fh2FishRe = /trout|salmon|bass|pike|walleye|sauger|perch|whitefish|herring|cisco|muskellunge|sturgeon|char|splake|crappie|sunfish|burbot|catfish|smelt|shad|kokanee/i;
  function fh2Fish(h) {
    if (!fh2FishRe.test(h)) return null;
    var f = tr(h) || { Pike: "Brochet", Bass: "Achigan", Trout: "Truite" }[h]; if (f != null) return f.trim();
    var hp = h.split(/ and |, /), hq = hp.map(function (x, k) { var g = tr(x) || tr(x.charAt(0).toUpperCase() + x.slice(1)); return g == null ? null : k ? g.trim().charAt(0).toLowerCase() + g.trim().slice(1) : g.trim(); });
    return hq.indexOf(null) < 0 ? hq.join(hp.length > 2 ? ", " : " et ") : null;
  }
  var fh2OwnRe = /^([^:]{2,60}): ([A-Z][A-Za-z ,()'-]{2,70})$/;
  fh2OwnRe.test = function (k) { if (fh2Busy) return false; var m = RegExp.prototype.exec.call(fh2OwnRe, k); if (!m) return false; fh2Busy = true; try { return fh2Fish(m[2]) != null; } finally { fh2Busy = false; } };
  R.push([fh2OwnRe, function (m, a, b) { fh2Busy = true; try { return a + " : " + (fh2Fish(b) || b); } finally { fh2Busy = false; } }]);
  // BC sea gear ("angling, spear fishing while diving") and Fisheries and Oceans Canada's restriction lines ("closed: dip
  // net (year round), trap (year round)"): the gear words stay in this list, so "trap" keeps its own French in Hunting.
  var FH2_GEAR = { "barbless hook and line": "hameçon sans ardillon et ligne", angling: "pêche à la ligne", "spear fishing while diving": "pêche au harpon en plongée", "dip net": "épuisette", "herring jig": "turlutte à hareng",
    "herring rake": "râteau à hareng", "cast net": "épervier", "gill net": "filet maillant", "hand digging": "creusage à la main", "hand picking": "cueillette à la main", "hand picking while diving": "cueillette à la main en plongée",
    "ring net": "filet à anneau", trap: "casier", diving: "plongée", "hand picking while snorkeling": "cueillette à la main en apnée", "hand pump": "pompe à main", jigging: "pêche à la turlutte", "any gear or method": "tout engin ou toute méthode" };
  var FH2_MS = { Jan: "janv.", Feb: "févr.", Mar: "mars", Apr: "avr.", May: "mai", Jun: "juin", Jul: "juill.", Aug: "août", Sep: "sept.", Oct: "oct.", Nov: "nov.", Dec: "déc." };
  function fh2When(w) { return w === "year round" ? "toute l'année" : w.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\b/g, function (m, mo, d) { return (d === "1" ? "1er" : d) + " " + FH2_MS[mo]; }).replace(/ to /g, " au "); }
  var FH2_WHEN = "(?:year round|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \\d{1,2} to (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \\d{1,2})";
  // a list of gear, each with or without its period; null when a piece isn't gear
  function fh2GearList(s) {
    var ps = s.split(", "), out = [];
    for (var i = 0; i < ps.length; i++) { var m = ps[i].match(new RegExp("^(.+?)(?: \\((" + FH2_WHEN + ")\\))?$")), g = m && FH2_GEAR[m[1]]; if (!g) return null; out.push(g + (m[2] ? " (" + fh2When(m[2]) + ")" : "")); }
    return out.join(", ");
  }
  function fh2Hook(s) {
    var m = s.match(new RegExp("^Not allowed: (.+?) \\((" + FH2_WHEN + ")\\)$")); if (!m) return null;
    var h = m[1] === "barbed hook" ? "hameçon à ardillon" : m[1] === "a hook having more than one point" ? "un hameçon à plus d'une pointe" : (m[1].match(/^a hook having a single point greater than (\d+) mm from point to shank$/) || [])[1];
    if (!h) return null;
    return "Interdit : " + (/^\d+$/.test(h) ? "un hameçon simple de plus de " + h + " mm de la pointe à la hampe" : h) + " (" + fh2When(m[2]) + ")";
  }
  var FH2_NIGHT = "From one hour after sunset to one hour before sunrise only - ";
  function fh2Sea(b) {
    var pre = b.indexOf(FH2_NIGHT) === 0 ? "D'une heure après le coucher du soleil à une heure avant le lever du soleil seulement - " : "", rest = pre ? b.slice(FH2_NIGHT.length) : b;
    var f = fh2GearList(rest) || fh2Hook(rest); return f ? pre + f : null;
  }
  // a gear list on its own: two or more, or one that isn't a word with another meaning elsewhere
  var fh2ListRe = /^[a-z][a-z ]+(?: \([A-Za-z0-9 ]+\))?(?:, [a-z][a-z ]+(?: \([A-Za-z0-9 ]+\))?)*$/;
  fh2ListRe.test = function (k) { return RegExp.prototype.test.call(fh2ListRe, k) && k !== "trap" && k !== "diving" && fh2GearList(k) != null; };
  R.unshift([fh2ListRe, function (m) { return fh2GearList(m) || m; }]);
  AMB.trap = [["#fishPane", "casier"]]; AMB.diving = [["#fishPane", "plongée"]];
  var FH2_KIND = { "shore fishing only": "pêche du rivage seulement", "gear restriction": "restriction d'engin", "daily limit pieces": "limite quotidienne (pièces)", reminder: "rappel", closed: "fermé",
    "possession limit pieces": "limite de possession (pièces)", "annual limit pieces": "limite annuelle (pièces)", "packaging and transporting": "emballage et transport", "season planning": "planification de la saison",
    "dioxin contamination (g/w)": "contamination par les dioxines (g/sem.)", "time of day restrictions": "restrictions selon l'heure", "minimum size (cm)": "taille minimale (cm)" };
  // The label in French; what follows in French when it is a gear list or a hook rule, in the department's own words otherwise.
  R.unshift([/^(shore fishing only|gear restriction|daily limit pieces|reminder|closed|possession limit pieces|annual limit pieces|packaging and transporting|season planning|dioxin contamination \(g\/w\)|time of day restrictions|minimum size \(cm\)):(?: ([\s\S]*))?$/, function (m, k, b) { return FH2_KIND[k] + " :" + (b ? " " + (fh2Sea(b) || b) : ""); }]);
  // Quebec's In short: "Brook trout: 15 or 8 kg + 1 brook trout, whichever is reached first".
  // (Ontario's wording first, by its own function: asked through the rules here, it would be kept as "no French" for later)
  var fh2OnRe = /with a (?:sport|conservation) licence|day in (?:January|February|March|April|May|June|July|August|September|October|November|December)\b|Labour Day|residents\b|^(?:open|closed|no fishing)\b|^(?:January|February|March|April|May|June|July|August|September|October|November|December) \d/i;
  // English left in a line that another rule put half in French ("37 cm à 53 cm with at most 1 measuring 53 cm ou plus")
  var fh2HalfRe = /\b(?:with|at most|at least|measuring|retained|caught|released|whichever|and|or|the|of|in all|less than|more than|per day|only|from|to)\b/;
  function fh2Rest(s) { var o = fh2Rest0(s); return o != null && !fh2HalfRe.test(o) ? o : null; }
  function fh2Rest0(s) { if (fh2OnRe.test(s)) { var o = fh2Line(s); return o !== s ? o : null; } var f = tr(s); if (f != null) return f.trim(); var ps = s.split(", "), out = []; for (var i = 0; i < ps.length; i++) { var g = /^[\d.]+$/.test(ps[i]) ? ps[i] : tr(ps[i]); if (g == null) return null; out.push(String(g).trim()); } return out.join(", "); }
  var fh2LimRe = /^([A-Z][^:]{2,90}): (.{2,200})$/;
  function fh2Lim(k) { var m = RegExp.prototype.exec.call(fh2LimRe, k); if (!m) return null; var a = fh2Fish(m[1]), b = a == null ? null : fh2Rest(m[2]); return b == null ? null : a + " : " + b; }
  fh2LimRe.test = function (k) { if (fh2Busy) return false; fh2Busy = true; try { return fh2Lim(k) != null; } finally { fh2Busy = false; } };
  R.unshift([fh2LimRe, function (m) { fh2Busy = true; try { return fh2Lim(m) || m; } finally { fh2Busy = false; } }]);
  R.unshift([/^In the waters within managed territories: (.+)$/, function (m, a) { return "Dans les eaux des territoires structurés : " + tt(a); }]);
  R.push([/^Quebec fishing Zone (\d+)$/, "Zone de pêche $1 du Québec"]);
  // A sea animal's name that is also a place's or a trail's (the town of Sturgeon, a trail named Octopus): French on
  // Fishing's page only (code review 2026-12-28).
  var FH2_SEA = {"Codfish": "Morue", "Eulachon": "Eulakane", "Greenling": "Sourcil", "Halibut": "Flétan", "Herring": "Hareng", "Lingcod": "Morue-lingue", "Sablefish": "Morue charbonnière", "Sculpin": "Chabot", "Surfperch": "Perche de mer", "Wolf Eel": "Loup ocellé", "Cockles": "Coques", "Geoduck": "Panope", "Whelks": "Buccins", "Abalone": "Ormeau", "Limpet": "Patelle", "Octopus": "Pieuvre", "Sand Dollar": "Dollar des sables", "Sea Cucumber": "Concombre de mer", "Sea Urchin": "Oursin", "Sturgeon": "Esturgeon", "Shad": "Alose", "Finfish": "Poissons à nageoires", "Shellfish": "Mollusques et crustacés", "Groundfish": "Poissons de fond", "Bivalve Species": "Bivalves"};
  Object.keys(FH2_SEA).forEach(function (k) { AMB[k] = [["#fishPane", FH2_SEA[k]]]; });
  R.push([/^(\d+) retained and at most (\d+) caught and released$/, function (m, a, b) { return (a === "0" ? "aucun gardé" : a + " gardé") + " et au plus " + b + " pris et remis à l'eau"; }]);
  R.push([/^(\d+) small fish caught and retained or (\d+) caught and released according to the quota caught first$/, "$1 petit poisson pris et gardé ou $2 pris et remis à l'eau, selon le premier quota atteint"]);
  R.unshift([/^This water follows the rules of (.+)\.$/, function (m, z) { return "Ce plan d'eau suit les règles de la " + tt(z).replace(/^Zone/, "zone") + "."; }]);
  R.push([/^(\d+) in all with at most (\d+) lake trout \(or splake trout\)$/, "$1 en tout, dont au plus $2 touladi (ou truite moulac)"]);
