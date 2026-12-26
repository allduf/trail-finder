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
    var s = m, i = s.indexOf(": "), head = "";
    // "Lake trout: open from ..." (a water's own line): the fish's name by the page's own words ("Lake trout and Atlantic
    // salmon": each fish).
    if (i > 0 && i < 60 && !/\d/.test(s.slice(0, i)) && !/season|residents|limit|species/i.test(s.slice(0, i))) {
      var h = s.slice(0, i), hf = tr(h);
      if (hf == null) { var hp = h.split(/ and |, /), hq = hp.map(function (x, k) { var f = tr(x) || tr(x.charAt(0).toUpperCase() + x.slice(1)); return f == null ? null : k ? f.trim().charAt(0).toLowerCase() + f.trim().slice(1) : f.trim(); }); hf = hq.indexOf(null) < 0 ? hq.join(hp.length > 2 ? ", " : " et ") : h; }
      head = hf.trim() + " : "; s = s.slice(i + 2);
    }
    var out = head + s.split(" · ").map(function (p) {
      var f = fh2On(p); if (f === p) return tt(p);
      if (/^(?:ouvert|fermé|pêche interdite) du /.test(f)) f = f.replace(/ et (?=\d|1er|premier|deuxième|troisième|quatrième|dernier|lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|lendemain)/g, " et du ");
      return /^[A-Z]/.test(p) ? f.charAt(0).toUpperCase() + f.slice(1) : f;
    }).join(" · ");
    // Any English word left (a sentence in Ontario's own words, a turn of phrase not known here): the line stays whole in
    // English, never half and half.
    return /\b(?:to|from|and|before|after|day|days|last|in|of|the|limit|limits|size|open|closed|all|year|no|fishing|with|licence|must|be|not|more|than|greater|less|none|between|only|may|is|are|used|season|residents|catch|daily|species|new|except|including|waters|refer|portions|within|prohibited|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|January|February|March|April|May|June|July|August|September|October|November|December)\b/i.test(out) ? m : out;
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
