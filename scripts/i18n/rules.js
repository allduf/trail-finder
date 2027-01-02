  // ---- texts with numbers or names in them (from scripts/i18n/rules.js) ----
  // Each: [pattern on the whole text, French]. A function gets the pieces; tw() translates a piece that's itself a word.
  function tw(s) { var f = D[s]; return f === undefined ? s : f; }
  // Words with two meanings, by where they sit (engine.js look): [selector, French], the first that fits; "" fits anywhere
  // on the page. Pre-launch check 2026-12-10: a clear sky read "Effacer" (the Clear button's word), Sunday read "Soleil",
  // and the day table's High and Low read "Haut" and "Faible" (a river level and an avalanche rating).
  var AMB = {
    Clear: [["button", "Effacer"], ["", "Dégagé"]],
    Sun: [["", "dim."]],
    Start: [["button", "Commencer"], ["", "Départ"]],
    End: [["button", "Terminer"], ["", "Arrivée"]],
    High: [["table.sk-days", "Max."]],
    Low: [["table.sk-days", "Min."]],
    Today: [["table.sk-days", "Auj."]],   // seven days across a phone
    Poor: [["table.sk-days, .sk-viskey", "Faible"]],   // the visibility row ("visibilité faible, moyenne, bonne")
    Fair: [["table.sk-days", "Moy."], [".sk-viskey", "Moyenne"]],
    Good: [["table.sk-days, .sk-viskey", "Bonne"]],
    Closed: [[".jr-st", "Fermée"]],   // a lift in Japan ("une remontée": Arrêtée, En marche beside it)
    Bike: [["dialog.welc", "Moto"]],   // the Adventure moto welcome's tag (elsewhere "Bike" is a bicycle)
    Hunt: [[".hh, .hh-bar", "Chasse"]],   // an untitled hunt in My hunts (elsewhere "Hunt" is the tab: "Chasser")
    Light: [["#rdKey", "Faible"]],   // the radar key's light rain or snow (the fishing catch card's "Light" is the time of day)
    light: [["#hnNow, #peekToday", "faible"]],   // Hunting today: Wind light
    Plan: [["dialog.sz-dlg", "Plan"]],   // a snowmobile closure box's land use plan (2026-12-16 hunt M3: read "Planifier")
  };
  var UNIT = { minute: "minute", minutes: "minutes", hour: "heure", hours: "heures", day: "jour", days: "jours", week: "semaine", weeks: "semaines", month: "mois", months: "mois", year: "an", years: "ans" };
  function tt(s) { var f = tr(s); return f == null ? s : f.trim(); }   // a piece that may itself need the rules
  var MON = { Jan: "janv.", January: "janvier", Feb: "févr.", February: "février", Mar: "mars", March: "mars", Apr: "avr.", April: "avril", May: "mai",
    June: "juin", Jun: "juin", July: "juillet", Jul: "juill.", Aug: "août", August: "août", Sept: "sept.", Sep: "sept.", September: "septembre",
    Oct: "oct.", October: "octobre", Nov: "nov.", November: "novembre", Dec: "déc.", December: "décembre" };
  var MONRE = "(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)";
  // "Oct 3, 2026" -> "3 oct. 2026", "April 1st, 2026" -> "1er avril 2026"
  function dt(s) {
    return s.replace(new RegExp("\\b(" + MONRE + ") (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?\\b", "g"), function (m, mo, d, y) {
      return (d === "1" ? "1er" : d) + " " + MON[mo] + (y ? " " + y : "");
    }).replace(/ to /g, " au ").replace(/ - /g, " au ");
  }
  // "the last 3 months" / "the last month" in French: "des 3 derniers mois", "du dernier mois" (d = "des" or "dans").
  function lastP(p, d) {
    var U = { week: ["semaine", "semaines", "f"], month: ["mois", "mois", "m"], year: ["année", "années", "f"] };
    var m = /^(?:(\d+) )?(week|month|year)s?$/.exec(p); if (!m) return (d === "des" ? "des derniers " : "dans les derniers ") + p;
    var u = U[m[2]];
    if (m[1] && m[1] !== "1") return (d === "des" ? "des " : "dans les ") + m[1] + (u[2] === "f" ? " dernières " : " derniers ") + u[1];
    return u[2] === "f" ? (d === "des" ? "de la dernière " : "dans la dernière ") + u[0] : (d === "des" ? "du dernier " : "dans le dernier ") + u[0];
  }
  var DATES = new RegExp("^" + MONRE + " \\d");
  // "Wild turkey, Snowshoe hare, Coyote +6 more": each animal on its own.
  function tl(s) { return s.split(", ").map(function (p) { var n = /^(.+?) \+(\d+)(?: more)?$/.exec(p); return n ? tt(n[1]) + " +" + n[2] + (/ more$/.test(p) ? " autres" : "") : tt(p); }).join(", "); }
  // Avalanche words (winter.js, notify.js): ratings, trip planner lights, "in the alpine", band names, and a list of bands
  // with no rating in Avalanche Canada's words ("treeline: Early season, below treeline: No rating").
  var AVR = { Low: "Faible", Moderate: "Modéré", Considerable: "Considérable", High: "Élevé", Extreme: "Extrême" };
  var AVL = { "Normal caution": "Prudence", "Extra caution": "Prudence accrue", "Not recommended": "Non recommandé" };
  var AVIN = { "in the alpine": "en alpin", "in the treeline": "à la limite forestière", "below treeline": "sous la limite forestière" };
  var AVB = { alpine: "alpin", treeline: "limite forestière", "below treeline": "sous la limite forestière" };
  var AVP = { unlikely: "peu probable", possible: "possible", likely: "probable", "very likely": "très probable", certain: "certain" };   // Avalanche Canada's likelihood words
  var AVA = { north: "nord", northeast: "nord-est", east: "est", southeast: "sud-est", south: "sud", southwest: "sud-ouest", west: "ouest", northwest: "nord-ouest" };
  var AVBC = { Alpine: "Alpin", Treeline: "Limite forestière", "Below treeline": "Sous la limite forestière" };
  // A forecast's issuer (winter.js avyOwner): as the subject, and after "de".
  function avBy(w) { w = w.replace(/'s$/, ""); return /Japan/.test(w) ? "Le Japan Avalanche Network" : w === "Parks Canada" ? "Parcs Canada" : w; }
  function avOf(w) { w = avBy(w); return /^Le /.test(w) ? "du " + w.slice(3) : /^A/.test(w) ? "d'" + w : "de " + w; }
  function avNone(s) { return s.split(", ").map(function (p) { var n = /^(alpine|treeline|below treeline): (.+)$/.exec(p); return n ? AVB[n[1]] + " : " + tw(n[2]) : p; }).join(", "); }
  // "de" before a place: "du stationnement", not "de le stationnement".
  function deOf(n) { var x = tw(n); return /^le /.test(x) ? "du " + x.slice(3) : /^les /.test(x) ? "des " + x.slice(4) : "de " + x; }
  // Turn by turn in French (ADV review C15, 2026-12-10): the route server's English directions (Valhalla, moto.js,
  // go-there.js), the offline road router's (moto-roads.js) and Ride's own spoken lines (navigate.js), shown and said in
  // Québec French: "carrefour giratoire", "traversier", "sur" a road. Street names stay as they are. A text that isn't
  // one of these sentences comes back as it is (the rule at the end of R).
  var TSIDE = { left: "à gauche", right: "à droite", straight: "tout droit" };
  var TCARD = { north: "le nord", northeast: "le nord-est", east: "l'est", southeast: "le sud-est", south: "le sud", southwest: "le sud-ouest", west: "l'ouest", northwest: "le nord-ouest" };
  var TROAD = { "the walkway": "l'allée", "the cycleway": "la piste cyclable", "the mountain bike trail": "le sentier de vélo de montagne", "the crosswalk": "le passage pour piétons",
    "the stairs": "l'escalier", "the bridge": "le pont", "the tunnel": "le tunnel", "the road": "la route", "a track": "un chemin de terre", "a gravel road": "un chemin de gravier",
    "an unnamed road": "une route sans nom", "the forest road": "le chemin forestier", "the street": "la rue", "a path": "un sentier", "an unnamed trail": "un sentier sans nom",
    "a connector": "une liaison", "the trail": "le sentier", "this trail": "ce sentier", "the shuttle": "la navette", "a stretch off the mapped trails": "un passage hors des sentiers cartographiés",
    "your destination": "votre destination", "your stop": "votre arrêt" };
  // "1.5 kilometres" (the app) or "1.5 kilometers" (the route server) -> "1,5 kilomètre"
  function tlen(s) {
    var m = /^(less than )?([\d.,]+) (kilomet(?:re|er)s?|met(?:re|er)s?)$/.exec(s);
    if (!m) return s;
    var n = m[2].replace(/,/g, ""), f = parseFloat(n), km = /^k/.test(m[3]);
    return (m[1] ? "moins de " : "") + n.replace(".", ",") + (km ? " kilomètre" : " mètre") + (f >= 2 ? "s" : "");
  }
  // A road or trail name: the app's own words in French, a trail's level after its name ("Crank It Up, blue").
  function troad(s) {
    if (TROAD[s] !== undefined) return TROAD[s];
    var l = /^(.+), ([a-z][a-z -]+)$/.exec(s);
    if (l) { var c = tw(l[2].charAt(0).toUpperCase() + l[2].slice(1)); if (c !== l[2].charAt(0).toUpperCase() + l[2].slice(1)) return troad(l[1]) + ", " + c.toLowerCase(); }
    return s;
  }
  // The end of a turn: "onto X", "to stay on X", "at X", "toward X", "for 2 kilometers" (in any of those orders the router uses)
  function ttail(s) {
    var out = "", m;
    while (s) {
      if ((m = /^ (?:onto|on) (.+?)(?= toward | for |$)/.exec(s))) { out += " sur " + troad(m[1]); }
      else if ((m = /^ to stay on (.+?)(?= toward | for |$)/.exec(s))) { out += " pour rester sur " + troad(m[1]); }
      else if ((m = /^ to take exit (\S+)(?= onto | to stay | toward | for |$)/.exec(s))) { out += " pour prendre la sortie " + m[1]; }
      else if ((m = /^ to take the (?:(.+?) )?ramp(?= toward |$)/.exec(s))) { out += " pour prendre la bretelle" + (m[1] ? " " + m[1] : ""); }
      else if ((m = /^ to take (.+?)(?= toward | for |$)/.exec(s))) { out += " pour prendre " + troad(m[1]); }
      else if ((m = /^ at the fork(?= |$)/.exec(s))) { out += " à l'embranchement"; }
      else if ((m = /^ at (.+?)(?= onto | to stay on | toward | for |$)/.exec(s))) { out += " à " + troad(m[1]); }
      else if ((m = /^ toward (.+?)(?= for |$)/.exec(s))) { out += " vers " + m[1]; }
      else if ((m = /^ for (.+)$/.exec(s))) { var L = tlen(m[1]); if (L === m[1]) return null; out += " pendant " + L; }
      else return null;
      s = s.slice(m[0].length);
    }
    return out;
  }
  var TORD = { "1st": "1re", "2nd": "2e", "3rd": "3e", "4th": "4e", "5th": "5e", "6th": "6e", "7th": "7e", "8th": "8e", "9th": "9e", "10th": "10e" };
  // One sentence, without its final period. null: not a turn sentence.
  function tone(s, sp) {
    var m, t;
    // "In 300 metres, …" first: what follows may itself be any of the turns below
    if ((m = /^In (.+?), (.+)$/.exec(s))) { var L2 = tlen(m[1]); t = tone(m[2].charAt(0).toUpperCase() + m[2].slice(1), sp); if (t == null && TROAD[m[2]] === undefined && !/^[A-Z]/.test(m[2])) return null; if (t == null) t = troad(m[2]); return L2 === m[1] ? null : "Dans " + L2 + ", " + (t === m[2] ? t : tlow(t)); }
    if ((m = /^(?:Head|Drive|Walk|Bike) (north|northeast|east|southeast|south|southwest|west|northwest)(.*)$/.exec(s))) { t = ttail(m[2]); return t == null ? null : "Dirigez-vous vers " + TCARD[m[1]] + t; }
    if ((m = /^Turn (sharp )?(left|right)(.*)$/.exec(s))) { t = ttail(m[3]); return t == null ? null : "Tournez " + (m[1] ? "fortement " : "") + TSIDE[m[2]] + t; }
    if ((m = /^Make a sharp (left|right)(.*)$/.exec(s))) { t = ttail(m[2]); return t == null ? null : "Tournez fortement " + TSIDE[m[1]] + t; }
    if ((m = /^Bear (left|right)(.*)$/.exec(s))) { t = ttail(m[2]); return t == null ? null : "Tournez légèrement " + TSIDE[m[1]] + t; }
    if ((m = /^(?:Make a (?:left |right )?U-turn|Turn around)(.*)$/.exec(s))) { t = ttail(m[1]); return t == null ? null : "Faites demi-tour" + t; }
    if ((m = /^Continue(.*)$/.exec(s))) { t = ttail(m[1]); return t == null ? null : "Continuez" + t; }
    if ((m = /^Keep (left|right|straight)(.*)$/.exec(s))) { t = ttail(m[2]); return t == null ? null : (m[1] === "straight" ? "Continuez tout droit" : "Gardez la " + (m[1] === "left" ? "gauche" : "droite")) + t; }
    if ((m = /^Stay straight(.*)$/.exec(s))) { t = ttail(m[1]); return t == null ? null : "Continuez tout droit" + t; }
    if ((m = /^Merge(?: (left|right))?(.*)$/.exec(s))) { t = ttail(m[2]); return t == null ? null : "Engagez-vous" + (m[1] ? " " + TSIDE[m[1]] : "") + t; }
    if ((m = /^Take the (?:(.+?) )?ramp(?: on the (left|right))?(.*)$/.exec(s))) { t = ttail(m[3]); return t == null ? null : "Prenez la bretelle" + (m[1] ? " " + m[1] : "") + (m[2] ? " " + TSIDE[m[2]] : "") + t; }
    if ((m = /^Take (?:the (?:(.+?) )?exit|exit (\S+))(?: on the (left|right))?(.*)$/.exec(s))) { t = ttail(m[4]); return t == null ? null : "Prenez la sortie" + (m[1] || m[2] ? " " + (m[1] || m[2]) : "") + (m[3] ? " " + TSIDE[m[3]] : "") + t; }
    if ((m = /^Enter (the roundabout|.+?)(?: and take the (?:(\d+(?:st|nd|rd|th)) )?exit(.*))?$/.exec(s)) && (m[1] === "the roundabout" || m[3] != null)) {
      t = m[3] != null ? ttail(m[3]) : ""; if (t == null) return null;
      return "Entrez dans " + (m[1] === "the roundabout" ? "le carrefour giratoire" : m[1]) + (m[3] != null ? " et prenez la " + (m[2] ? TORD[m[2]] + " " : "") + "sortie" : "") + t;
    }
    if ((m = /^Exit the roundabout(.*)$/.exec(s))) { t = ttail(m[1]); return t == null ? null : "Sortez du carrefour giratoire" + t; }
    if (/^Take the [Ff]erry$/.test(s)) return "Prenez le traversier";
    if ((m = /^Take the ferry toward (.+)$/.exec(s))) return "Prenez le traversier vers " + m[1];
    if ((m = /^Take the (.+) Ferry$/.exec(s))) return "Prenez le traversier " + m[1];
    if ((m = /^You have arrived at (.+?)(?:, on the (left|right))?$/.exec(s))) return "Vous voici à " + troad(m[1]) + (m[2] ? ", " + TSIDE[m[2]] : "");
    if ((m = /^You will arrive at (.+)$/.exec(s))) return "Vous arriverez à " + troad(m[1]);
    if ((m = /^(Your destination|.+?) (is|will be) on the (left|right)$/.exec(s))) return (m[1] === "Your destination" ? "Votre destination" : m[1]) + (m[2] === "is" ? " est " : " sera ") + TSIDE[m[3]];
    if ((m = /^Stop: (.+)$/.exec(s))) return "Arrêt : " + troad(m[1]);
    if ((m = /^(.+) becomes (.+)$/.exec(s))) return m[1] + " devient " + m[2];
    // Ride's own lines (navigate.js); "On X", "End of X" and "First, X" only when said (a screen text could start that way)
    if ((m = /^Starting your route: (.+)$/.exec(s))) { t = tlen(m[1]); return t === m[1] ? null : "Début de votre itinéraire : " + t; }
    if ((m = /^Starting your ride: (?:(\d+) trails, )?(.+)$/.exec(s))) { t = tlen(m[2]); return t === m[2] ? null : "Début de votre sortie : " + (m[1] ? m[1] + " sentiers, " : "") + t; }
    if (sp && (m = /^First, (.+)$/.exec(s))) return "D'abord, " + troad(m[1]);
    if (s === "You have arrived") return "Vous voici à destination";
    if (s === "End of the route") return "Fin de l'itinéraire";
    if (s === "Nice ride") return "Belle sortie";
    if (sp && (m = /^Here, (.+)$/.exec(s))) return "Ici, " + troad(m[1]);
    if (sp && (m = /^End of (.+)$/.exec(s))) return "Fin de " + m[1];
    if (sp && (m = /^On (.+)$/.exec(s))) return "Sur " + troad(m[1]);
    if ((m = /^Wrong way: (.+) is one-way$/.exec(s))) return "Mauvais sens : " + troad(m[1]) + " est à sens unique";
    if ((m = /^Junction in (.+?): (.+?)(?:; and (\d+) more)?$/.exec(s))) {
      t = tlen(m[1]); if (t === m[1]) return null;
      var JS = { left: "à gauche", right: "à droite", "straight on": "tout droit", back: "en arrière" };
      return "Intersection dans " + t + " : " + m[2].split("; ").map(function (p) { var q = /^(left|right|straight on|back), (.+)$/.exec(p); return q ? JS[q[1]] + ", " + q[2] : p; }).join("; ") + (m[3] ? "; et " + m[3] + " autres" : "");
    }
    if ((m = /^(.+?) to the end$/.exec(s))) { t = tlen(m[1]); return t === m[1] ? null : "Encore " + t + " jusqu'au bout"; }
    if (s === "Back on the route") return "De retour sur l'itinéraire";
    if (s === "Off route") return "Hors de l'itinéraire";
    if ((m = /^The route is (.+?) away(?:, to the (north|northeast|east|southeast|south|southwest|west|northwest))?$/.exec(s))) { t = tlen(m[1]); return t === m[1] ? null : "L'itinéraire est à " + t + (m[2] ? ", vers " + TCARD[m[2]] : ""); }
    if (s === "Finding a new route") return "Recherche d'un nouvel itinéraire";
    if (s === "New route") return "Nouvel itinéraire";
    if (s === "Voice on") return "Voix activée";
    if ((m = /^([\d.,]+ kilomet(?:re|er)s?|1 kilometre)$/.exec(s))) return tlen(m[1]);
    if ((m = /^(\d+) metres of climbing$/.exec(s))) return m[1] + " mètres de montée";
    if ((m = /^(?:(\d+) hours? )?(\d+) minutes? riding$/.exec(s))) return (m[1] ? m[1] + (m[1] === "1" ? " heure " : " heures ") : "") + m[2] + (+m[2] >= 2 ? " minutes" : " minute") + " en mouvement";
    return null;
  }
  // A whole text: sentences split at ". " before a known start, and "Then" (the route server's two turns in one).
  // A French turn's first word in lower case after "Dans 300 mètres," or "Ensuite,"; a road's name stays as it is.
  var TVERB = /^(?:Dirigez|Tournez|Faites|Continuez|Gardez|Engagez|Prenez|Entrez|Sortez|Vous|Votre|Arrêt|Ici|Sur|Fin|Début|D'abord)\b/;
  function tlow(t) { return TVERB.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t; }
  function turnFr(k, sp) {
    // Riding free (navigate.js): the trail's name, then how far to its end. The name is a name, whatever words it has.
    var nm = sp && /^(.+)\. ((?:less than )?[\d.,]+ (?:kilomet|met)\w*) to the end\.$/.exec(k);
    if (nm) { var L0 = tlen(nm[2]); return L0 === nm[2] ? null : troad(nm[1]) + ". Encore " + L0 + " jusqu'au bout."; }
    // On screen (the turn list, the turn on top of the map), a bare word ("Merge", a trail's name) isn't read as a turn:
    // only a sentence (with its period) or one with a road after it.
    if (!sp && !/\.$/.test(k) && !/ (?:onto|on|toward|at|to stay on|to take|for|and take) /.test(k)) return null;
    if (!/^(?:Head|Drive|Walk|Bike|Turn|Make a|Bear|Continue|Keep|Stay straight|Merge|Take|Enter|Exit|You |Your destination|Stop:|In (?:less than )?[\d.,]+ (?:kilomet|met)|Starting your|End of|Wrong way|Junction in|Back on the route|Off route|Here, |New route|Voice on|\d[\d.,]* kilomet|1 kilometre|.+ becomes |.+ to the end\.?$|.+ is on the |.+ will be on the |On )/.test(k)) return null;
    var SPLIT = /\.? Then,? (?=[A-Za-z])|[.!] (?=[A-Z0-9])/g, parts = k.split(SPLIT), stops = k.match(SPLIT) || [], out = "";
    // "St. Mary Road" is one name: put back what a short form's period split
    for (var j = parts.length - 2; j >= 0; j--) if (/\b(?:St|Ste|Mt|Ft|Hwy|Rd|Ave|Dr|Blvd|Cres|Pl|Hts|Mtn)$/.test(parts[j]) && stops[j] === ". ") { parts.splice(j, 2, parts[j] + ". " + parts[j + 1]); stops.splice(j, 1); }
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], end = i === parts.length - 1 ? (/[.!]$/.exec(p) || [""])[0] : "";
      if (end) p = p.slice(0, -1);
      if (i > 0 && /Then/.test(stops[i - 1])) p = p.charAt(0).toUpperCase() + p.slice(1);
      var f = tone(p, sp);
      if (f == null) return null;
      if (i > 0) {
        var st = stops[i - 1];
        if (/Then/.test(st)) { out += ". Ensuite, "; f = tlow(f); }
        else out += st.charAt(0) + " ";
      }
      out += f + end;
    }
    return out;
  }
  // Said out loud (navigate.js): the turn, else the usual translation.
  window.tfLang.say = function (s) { var f = turnFr(String(s).replace(/\s+/g, " ").trim(), true); return f == null ? window.tfLang.t(s) : f; };
  var R = [
    // MTB Where to ride today (status.js) and Suggested loops (loops.js), MTB review 2 F1 (2026-12-10).
    [/^(From where you are|From the middle of the map \(location not shared\)), within (\d+) km\. Loam is an estimate from Open-Meteo soil moisture, not a trail report\.$/, function (m, f, n) {
      return (f === "From where you are" ? "Depuis votre position" : "Depuis le centre de la carte (position non partagée)") + ", dans un rayon de " + n + " km. Le loam est une estimation tirée de l'humidité du sol d'Open-Meteo, pas un rapport de sentier."; }],
    [/^No trails within (\d+) km\. Move the map to a riding town and try again\.$/, "Aucun sentier dans un rayon de $1 km. Déplacez la carte vers une ville de vélo et réessayez."],
    [/^No riding areas within (\d+) km\.( Move the map to a riding town and try again\.)?$/, function (m, n, mv) { return "Aucun secteur de vélo dans un rayon de " + n + " km." + (mv ? " Déplacez la carte vers une ville de vélo et réessayez." : ""); }],
    [/^No trail you haven't ridden within (\d+) km is likely in prime loam now or in the next 3 days\.$/, "Aucun sentier que vous n'avez pas roulé dans un rayon de $1 km n'est probablement en loam parfait maintenant ou dans les 3 prochains jours."],
    [/^([Ll])ikely prime (now|today|tomorrow|[A-Za-z]+day)$/, function (m, l, d) { var w = { now: "maintenant", today: "aujourd'hui", tomorrow: "demain" }[d]; return (l === "L" ? "P" : "p") + "robablement parfait " + (w || tt(d).toLowerCase()); }],
    [/^(\d+) of (\d+)$/, "$1 sur $2"],
    [/^under 1 km away$/, "à moins de 1 km"],
    [/^added (?!by )(.+)$/, function (m, x) { return "ajouté " + tt(x); }],
    [/^(\d+ of \d+) trails likely in prime loam$/, function (m, n) { return nSur(n) + " probablement en loam parfait"; }],
    [/^middle (\d+)$/, "médiane $1"],
    [/^(\d+) (closure|closures) or (warning|warnings)$/, function (m, n, c) { return n + (c === "closure" ? " fermeture ou avertissement" : " fermetures ou avertissements"); }],
    [/^and (\d+) more$/, "et $1 autres"],
    [/^(\d+) wildfires, nearest (\d+) km away \((.+)\)$/, function (m, n, k, st) { return n + " feux de forêt, le plus proche à " + k + " km (" + tt(st) + ")"; }],
    [/^(About|Roughly) (\d+\.\d) km$/, function (m, a, x) { return (a === "About" ? "Environ " : "À peu près ") + x.replace(".", ",") + " km"; }],
    [/^Roughly (\d+) km$/, "À peu près $1 km"],
    [/^(\d+(?:[.,]\d+)? k?m) from the trails$/, function (m, x) { return "à " + x.replace(".", ",") + " des sentiers"; }],
    [/^Parking lot by (.+)$/, function (m, n) { return "Stationnement près de " + n; }],
    [/^Leave out (.+)$/, function (m, n) { return "Laisser de côté " + n; }],
    [/^No other (easy loop|classic loop|technical loop|big day|mixed loop) here$/, function (m, k) { return "Aucune autre " + { "easy loop": "boucle facile", "classic loop": "boucle classique", "technical loop": "boucle technique", "big day": "grosse journée", "mixed loop": "boucle mixte" }[k] + " ici"; }],
    [/^(.+) is a bike park: its trails are only reached by the lifts, so no pedal loop here\.$/, "$1 est un parc de vélo : on accède à ses sentiers par les remontées, donc pas de boucle à pédaler ici."],
    [/^Not enough rated trails mapped around (.+?) to build a loop( without the ones you left out)?\.$/, function (m, a, w) { return "Pas assez de sentiers cotés cartographiés autour de " + a + " pour faire une boucle" + (w ? " sans ceux que vous avez laissés de côté" : "") + "."; }],
    // ride.html gapsNote: "No GPS position for 12 min (2 stretches), likely while the phone was locked."
    [/^No GPS position for (\d+) min(?: \((\d+) stretches\))?, likely (with no GPS signal or while the app was closed|while the phone was locked)\.$/, function (m, n, k, w) { return "Aucune position GPS pendant " + n + " min" + (k ? " (" + k + " passages)" : "") + ", probablement " + (/^with/.test(w) ? "sans signal GPS ou pendant que l'appli était fermée" : "pendant que le téléphone était verrouillé") + "."; }],
    [/^(\d+) filled in along the trails, the rest straight dashed lines\. The distance counts them as drawn\.$/, "$1 complétés le long des sentiers, les autres en lignes droites pointillées. La distance les compte comme tracés."],
    // Plan a route's loop from Ask (moto.js askedHtml): asked vs planned, by length or riding time
    [/^You asked for a loop of about (.+?)(?: from (.+?))?: this one is (.+)\.$/, function (m, a, f, g) {
      var fr = function (x) { return x.replace(/^about /, "environ ").replace(/ of riding/, " de route").replace(/\(estimate\)/, "(estimation)"); };
      return "Vous avez demandé une boucle d'environ " + fr(a) + (f ? " à partir de " + f : "") + " : celle-ci fait " + fr(g) + "."; }],
    [/^About (\d+(?: h(?: \d\d)?)?|\d+ min|\d+ km)$/, function (m, x) { return "Environ " + x; }],
    // Fishing's "Closed to fishing now" lead (fishing.js shutToday, 2026-12-10).
    [/^(.+): every season in its rules and its zone's is closed today$/, "$1 : toutes les saisons de ses règles et de sa zone sont fermées aujourd'hui"],
    [/^Rain or snow today: (\d+) mm( \(estimate\))?$/, function (m, n, e) { return "Pluie ou neige aujourd'hui : " + n + " mm" + (e ? " (estimation)" : ""); }],
    // Fishing (fishing.js, review F1 2026-12-10): river gauges, the Today line, stocking, boating, rules and tides.
    [new RegExp("^([\\d.,]+ m³/s) now, usual for (" + MONRE + ") ([\\d.,]+ m³/s) \\((\\d+)%\\)$"), function (m, a, mo, b, p) { return a + " maintenant, habituel en " + (MON[mo] || mo) + " : " + b + " (" + p + " %)"; }],
    [new RegExp("^Level ([\\d.]+) m, usual for (" + MONRE + ") ([\\d.]+) m \\(([+-]?\\d+) cm\\)$"), function (m, a, mo, b, c) { return "Niveau " + a.replace(".", ",") + " m, habituel en " + (MON[mo] || mo) + " : " + b.replace(".", ",") + " m (" + c + " cm)"; }],
    [/^([\d.,]+ m³\/s) now$/, "$1 maintenant"],
    [/^gauge (\w+)$/, "station $1"],
    [/^River (very low|low|normal|high|blown out)$/i, function (m, w) { return "Rivière " + { "very low": "très basse", low: "basse", normal: "normale", high: "haute", "blown out": "trop haute" }[w.toLowerCase()]; }],
    [/^(Pressure|hPa) (falling fast|falling|rising fast|rising|steady)$/, function (m, a, w) { return (a === "hPa" ? "hPa " : "Pression ") + { "falling fast": "en chute rapide", falling: "en baisse", "rising fast": "en hausse rapide", rising: "en hausse", steady: "stable" }[w]; }],
    [/^(\d+ km\/h|km\/h) (N|NE|E|SE|S|SW|W|NW)$/, function (m, a, d) { return a + " " + { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SO", W: "O", NW: "NO" }[d]; }],
    [new RegExp("^Hatch chart: (" + MONRE + ")$"), function (m, mo) { return "Éclosions : " + MON[mo]; }],
    [new RegExp("^Coming in (" + MONRE + "):?$"), function (m, mo) { return "À venir en " + MON[mo] + " :"; }],
    [/^Stocked: (.+)$/, "Ensemencé : $1"],
    [/^(\d+) more \(minnows, suckers, darters…\)$/, "$1 de plus (ménés, meuniers, dards…)"],
    [/^Speed limit (\d+) km\/h$/, "Vitesse maximale de $1 km/h"],
    [/^Motors up to ([\d.]+) kW \((\d+) hp\)$/, function (m, k, h) { return "Moteurs jusqu'à " + k.replace(".", ",") + " kW (" + h + " ch)"; }],
    [/^(\d+) hp max$/, "$1 ch max."],
    [/^(.+) \(part of the water\)$/, function (m, x) { return tt(x) + " (sur une partie du plan d'eau)"; }],
    [/^((?:No motors|No boats|Electric only|No towing|No wake surf|No events|\d+ km\/h|\d+ hp max)(?:, (?:No motors|No boats|Electric only|No towing|No wake surf|No events|\d+ km\/h|\d+ hp max))*) in parts$/, function (m, x) { return x.split(", ").map(tt).join(", ") + " par endroits"; }],
    [/^(.+) isn't on Transport Canada's list of restricted waters\.$/, function (m, n) { return (n === "This water" ? "Ce plan d'eau n'est pas" : n + " n'est pas") + " sur la liste des eaux à restrictions de Transports Canada."; }],
    [/^(.+) isn't on Transport Canada's list of restricted waters, but the sources above give these limits: follow any signs at the launch\.$/, function (m, n) { return (n === "This water" ? "Ce plan d'eau n'est pas" : n + " n'est pas") + " sur la liste des eaux à restrictions de Transports Canada, mais les sources ci-dessus donnent ces limites : suivez les panneaux à la mise à l'eau."; }],
    [/^(.+) · management unit ([\w-]+): exceptions to Region (\w+)'s rules\.$/, "$1 · unité de gestion $2 : exceptions aux règles de la région $3."],
    [/^(.+) \((\d+) waters with this name: management units (.+)\): exceptions to Region (\w+)'s rules\.$/, "$1 ($2 plans d'eau portent ce nom : unités de gestion $3) : exceptions aux règles de la région $4."],
    [/^(.+) isn't in Region (\w+)'s list of exceptions: the region's general seasons and quotas apply\.$/, "$1 n'est pas dans la liste d'exceptions de la région $2 : les saisons et quotas généraux de la région s'appliquent."],
    [/^From the BC Freshwater Fishing Regulations Synopsis \((\d{4}-\d\d-\d\d)\)\.$/, "Tiré du Synopsis de la réglementation de la pêche en eau douce de la C.-B. ($1)."],
    [/^From Quebec's fishing regulations \((\d{4}-\d\d-\d\d)\)\.$/, "Tiré de la réglementation de la pêche du Québec ($1)."],
    [/^From Ontario's fishing regulations summary \((\d{4}-\d\d-\d\d)\)\.$/, "Tiré du résumé des règlements de la pêche de l'Ontario ($1)."],
    [/^(.+): its own rules$/, "$1 : ses propres règles"],
    [/^Rest of (Zone \d+)$/, "Reste de la $1"],
    [/^(.+) follows the rules of (Zone \d+)\.$/, "$1 suit les règles de la $2."],
    [/^Zone (\d+) seasons and limits$/, "Saisons et limites de la zone $1"],
    [/^Zone (\d+) regulations$/, "Règlements de la zone $1"],
    [/^Ontario Fisheries Management Zone (\d+)$/, "Zone de gestion des pêches $1 de l'Ontario"],
    [/^(.+) has no exception in Zone (\d+): the zone's seasons and limits apply\.$/, "$1 n'a pas d'exception dans la zone $2 : les saisons et limites de la zone s'appliquent."],
    [/^(\d+) with a sport licence$/, "$1 avec un permis sportif"],
    [/^(\d+) with a conservation licence$/, "$1 avec un permis de conservation"],
    [/^BC Region (\d\w?): (.+)$/, function (m, r, n) { return "C.-B., région " + r + " : " + tt(n); }],
    [/^Region (\d\w?) regulations \(PDF\)$/, "Règlements de la région $1 (PDF)"],
    [/^Tidal waters: Pacific Fishery Management Area (\d+)$/, "Eaux à marée : zone de gestion des pêches du Pacifique $1"],
    [/^Area (\d+) limits, (closures and notices|openings and closures)$/, function (m, a, w) { return "Zone " + a + " : limites, " + (w === "closures and notices" ? "fermetures et avis" : "ouvertures et fermetures"); }],
    [/^Area (\d+) seasons, limits and exceptions$/, "Zone $1 : saisons, limites et exceptions"],
    [/^Area (\d+) page$/, "page de la zone $1"],
    [/^Nova Scotia Recreational Fishing Area (\d+)$/, "Zone de pêche récréative $1 de la Nouvelle-Écosse"],
    [/^\(Anglers' Handbook, page (\d+)\)$/, "(Guide des pêcheurs, page $1)"],
    [/^Alberta Fish Management Zone (\w+)$/, "Zone de gestion du poisson $1 de l'Alberta"],
    [/^Closures and special rules \((\d+)\)$/, "Fermetures et règles particulières ($1)"],
    [/^Shellfish safety closures \((\d+) subareas\)$/, "Fermetures sanitaires des mollusques ($1 sous-zones)"],
    [/^Other species \((\d+)\)$/, "Autres espèces ($1)"],
    [/^Subareas (.+)$/, function (m, x) { return "Sous-zones " + x.replace(/ and /g, " et ").replace(/ to /g, " à "); }],
    [/^([A-Z][A-Za-z ]{2,30}): no fishing$/, function (m, x) { return tt(x) + " : pêche interdite"; }],
    [/^Streams: release wild trout and char$/, "Cours d'eau : remettre à l'eau les truites et ombles sauvages"],
    [/^up to ([\d.]+) m deep \(average ([\d.]+) m\)$/, function (m, a, b) { return "jusqu'à " + a.replace(".", ",") + " m de profondeur (moyenne " + b.replace(".", ",") + " m)"; }],
    [/^(cool|warm|cold) water$/, function (m, w) { return { cool: "eau fraîche", warm: "eau chaude", cold: "eau froide" }[w]; }],
    [/^All of area (\d+)$/, "Toute la zone $1"],
    [/^(\d+) nearby$/, "$1 à proximité"],
    [/^Tides(?: at|:) (.+)$/, "Marées : $1"],
    [/^(High|Low|high|low) tide (.+?)(, [\d.]+ m)?$/, function (m, w, t, h) { var f = (/^h/i.test(w) ? "marée haute " : "marée basse ") + t + (h ? h.replace(".", ",") : ""); return /^[HL]/.test(w) ? f.charAt(0).toUpperCase() + f.slice(1) : f; }],
    [/^Next:$/, "Prochaine :"],
    [/^, ([\d.]+) m\. Best: the end of the rising tide and the start of the fall\.$/, function (m, h) { return ", " + h.replace(".", ",") + " m. Le mieux : la fin de la marée montante et le début de la descendante."; }],
    [/^, ([\d.]+) m\. Best: the hour either side of the turn\.$/, function (m, h) { return ", " + h.replace(".", ",") + " m. Le mieux : l'heure avant et après l'étale."; }],
    [/^Waves ([\d.]+) m every (\d+) s offshore \(Open-Meteo marine forecast\)\.$/, function (m, h, s) { return "Vagues de " + h.replace(".", ",") + " m toutes les " + s + " s au large (prévision marine Open-Meteo)."; }],
    [/^(.+), ([\d.]+) km away\.$/, function (m, n, k) { return n + ", à " + k.replace(".", ",") + " km."; }],
    [/^([A-Z][A-Za-z ]{1,30}), ([A-Za-z][A-Za-z ]{1,30}) open$/, function (m, a, b) { return "Ouverts : " + tt(a) + ", " + tt(b).toLowerCase(); }],
    [/^Nothing stocked or with a river reading within (\d+) km\. Move the map or zoom in\.$/, "Aucun plan d'eau ensemencé ni rivière mesurée à moins de $1 km. Déplacez la carte ou zoomez."],
    [/^Official rules for (.+)$/, function (m, p) { return "Règles officielles : " + tt(p); }],
    // A fishing trip's day closed by the water's own line (fishing-trip.js rulesHtml, 2026-12-10): "Sat, Dec 12".
    [new RegExp("^Closed to fishing on (Sun|Mon|Tue|Wed|Thu|Fri|Sat), (" + MONRE + " \\d{1,2})$"), function (m, d, x) {
      return "Fermé à la pêche le " + { Sun: "dim.", Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam." }[d] + " " + dt(x); }],
    [/^BC Freshwater Fishing Regulations Synopsis, Region (\d)$/, "Synopsis de la réglementation de la pêche en eau douce de la C.-B., région $1"],
    [/^of about (.+?)( of riding \(estimate\))?\.( \(you didn't say how long: type it, like “250 km loop”\))? The app picks two points on the way to make it that long, checked with the route planner: (gas stations|gas stations, campsites or BC rec sites)\.$/, function (m, x, r, g, k) {
      return "d'environ " + x + (r ? " de route (estimation)" : "") + "." + (g ? " (vous n'avez pas dit quelle longueur : tapez-la, comme « boucle de 250 km »)" : "") + " L'appli choisit deux points en chemin pour lui donner cette longueur, vérifiés avec le planificateur d'itinéraire : " + (k === "gas stations" ? "des stations-service" : "des stations-service, des terrains de camping ou des sites récréatifs de la C.-B.") + "."; }],
    [/^No (campsites or rec sites|gas stations or campsites|gas stations) reached by road in the right places for a loop of about (.+) from here: tap the map where you want to go\.$/, function (m, c, x) {
      return ({ "campsites or rec sites": "Aucun terrain de camping ni site récréatif", "gas stations or campsites": "Aucune station-service ni aucun terrain de camping", "gas stations": "Aucune station-service" })[c] + " accessible par la route aux bons endroits pour une boucle d'environ " + x + " à partir d'ici : touchez la carte là où vous voulez aller."; }],
    // A route's ground line under Slopes (winter.js elevHtml): steepest, average, km on 30°+ and 35°+
    [/^steepest about (\d+)°(?:, average about (\d+)°)?(?:; ([\d.]+) km on slopes of 30° or more(?: \(([\d.]+) km of 35°\+\))?|; (only short stretches of 30° or more)|; (no slopes of 30° or more under the route, as far as the terrain map can see))?$/, function (m, mx, av, k30, k35, sh, no) {
      return "la plus raide environ " + mx + "°" + (av ? ", moyenne environ " + av + "°" : "") + (k30 ? " ; " + k30.replace(".", ",") + " km sur des pentes de 30° ou plus" + (k35 ? " (" + k35.replace(".", ",") + " km de 35°+)" : "") : sh ? " ; seulement de courts passages de 30° ou plus" : no ? " ; aucune pente de 30° ou plus sous le trajet, d'après la carte du terrain" : ""); }],
    // Day ride (moto-day.js)
    // The Avalanche card's problems button (winter.js)
    [/^(\d+) videos$/, "$1 vidéos"],
    [/^(\d+) problems?$/, function (m, n) { return n + (n === "1" ? " problème" : " problèmes"); }],
    [/^Checking loop ideas on the roads \((\d+)\)…$/, "Vérification des idées de boucles sur les routes ($1)…"],
    [/^No hot springs, viewpoints or scenic roads mapped in the right places for a (\d+) h loop from here\. Try another riding time, or plan your own in Plan a route\.$/, "Aucune source chaude, aucun point de vue ni aucune route panoramique cartographiés aux bons endroits pour une boucle de $1 h à partir d'ici. Essayez un autre temps de route, ou planifiez la vôtre dans Planifier un itinéraire."],
    [/^None of the loop ideas came close to (\d+) h on the roads\. Try another riding time or other roads\.$/, "Aucune idée de boucle n'approche $1 h sur les routes. Essayez un autre temps de route ou d'autres routes."],
    [/^Highest point, about ([\d,]+) m: new snow next 24 h$/, function (m, h) { return "Point le plus haut, environ " + h.replace(/,/g, " ") + " m : neige fraîche, prochaines 24 h"; }],
    [/^About (.+) from the road$/, "À environ $1 de la route"],
    [/^About (\d+) cm here \(estimate\)$/, "Environ $1 cm ici (estimation)"],
    [/^Surface: (paved|partly gravel|gravel)$/, function (m, x) { return "Surface : " + tw(x); }],
    [/^No closures, gates, washouts or fire closures found on it in the sources the app reads \(couldn't load (.+)\)\.$/, "Aucune fermeture, barrière, route emportée ou fermeture pour feu trouvée sur le trajet dans les sources que lit l'appli (impossible de charger $1)."],
    [/^Via (.+) and (.+)$/, "Par $1 et $2"],
    [/^Via (.+)$/, "Par $1"],
    // BC lake facts and survey depth (fishing.js)
    [/^Elevation ([\d,]+) m$/, function (m, h) { return "Altitude " + h.replace(/,/g, " ") + " m"; }],
    [/^[Uu]p to (\d+) m( · depth map \(PDF\)| · depth map)?$/, function (m, d, x) { return (m[0] === "U" ? "J" : "j") + "usqu'à " + d + " m" + (x ? (/PDF/.test(x) ? " · carte bathymétrique (PDF)" : " · carte bathymétrique") : ""); }],
    [/^depth map \(PDF\)$/, "carte bathymétrique (PDF)"],
    [/^(\d+)\.(\d) ha$/, "$1,$2 ha"],
    [/^(\d{1,3}(?:,\d{3})+) ha$/, function (m, n) { return n.replace(/,/g, " ") + " ha"; }],
    // Alberta and Ontario lake facts and Alberta release sizes (fishing.js)
    [/^Deepest ([\d.]+) m$/, function (m, d) { return "Profondeur max. " + d.replace(".", ",") + " m"; }],
    [/^Average depth ([\d.]+) m$/, function (m, d) { return "Profondeur moyenne " + d.replace(".", ",") + " m"; }],
    [/^([\d.]+) cm, (All Female )?(Diploid|Triploid)$/, function (m, l, af, g) { return l.replace(".", ",") + " cm, " + (af ? "tout-femelle " : "") + (g === "Diploid" ? "diploïde" : "triploïde"); }],
    [/^(?:, average (\d+) m)?(?: \(BC lake survey, (\d{4})\))?\.$/, function (m, a, y) { return (a ? ", moyenne " + a + " m" : "") + (y ? " (relevé de lac de la C.-B., " + y + ")" : "") + "."; }],
    // Saskatchewan stocked waters and Nova Scotia release lengths (fishing.js)
    [/^The guide's location: (.+)\. The spot on the map is the lake or stream of that name closest to it, an estimate\.$/, "Lieu selon le guide : $1. Le point sur la carte est le lac ou le cours d'eau de ce nom le plus proche, une estimation."],
    [/^(\d+)\.(\d) cm$/, "$1,$2 cm"],
    [/^And (\d+) more releases?\.$/, function (m, n) { return "Et " + n + " autre" + (n > 1 ? "s ensemencements." : " ensemencement."); }],
    // Fishing trips (fishing-trip.js)
    [/^wind (\d+) km\/h (N|NE|E|SE|S|SW|W|NW)(?:, gusts (\d+))?$/, function (m, w, d, g) { return "vent " + w + " km/h " + d.replace(/W/g, "O") + (g ? ", rafales " + g : ""); }],
    [/^sun (.+) to (.+)$/, "soleil $1 à $2"],
    [/^(\d+) mm of rain \((\d+)% chance\)$/, "$1 mm de pluie ($2 % de risque)"],
    [/^The profile, climb and descent cover the longest joined stretch, (.+) of (.+): the trail's mapped pieces don't all join\.$/, "Le profil, la montée et la descente couvrent le plus long tronçon relié, $1 sur $2 : les morceaux cartographiés du sentier ne se rejoignent pas tous."],
    [/^(high|low) tide (.+), (-?[\d.]+) m$/, function (m, k, t, h) { return "marée " + (k === "high" ? "haute" : "basse") + " " + t + ", " + h.replace(".", ",") + " m"; }],
    [/^Fish here on (.+)$/, "Pêcher ici pendant $1"],
    [/^The water of your trip: (.+)$/, "Le plan d'eau de votre voyage : $1"],
    [/^River now: (.+)$/, "Rivière maintenant : $1"],
    [/^Flies for (\w+): (.+)$/, function (m, mo, f) { return "Mouches pour " + tt(mo).toLowerCase() + " : " + f; }],
    [/^(\d+) fish$/, function (m, n) { return n + " poisson" + (n > 1 ? "s" : ""); }],
    // Hike trips (hike-trip.js)
    [/^High point of (.+) \(([\d,]+) m\): (-?\d+°|–), low (-?\d+°|–)$/, function (m, n, e, a, b) { return "Point culminant de " + n + " (" + e.replace(",", " ") + " m) : " + a + ", min. " + b; }],
    [/^Day (\d+)$/, "Jour $1"],
    [/^Which day for (.+)$/, "Quel jour pour $1"],
    [/^(.+) \((campsite|hut or shelter|trailhead)\)$/, function (m, n, k) { return n + " (" + tw(k) + ")"; }],
    [/^low (-?\d+)°$/, "min. $1°"],
    [/^at (?!the |least |most |any |all |first |last |night |dawn |dusk )(.+)$/, "à $1"],
    [/^wind (\d+) km\/h(?:, gusts (\d+))?$/, function (m, w, g) { return "vent " + w + " km/h" + (g ? ", rafales " + g : ""); }],
    [/^snow above about ([\d,]+) m$/, function (m, n) { return "neige au-dessus d'environ " + n.replace(",", " ") + " m"; }],
    [/^sunset (\d+):(\d\d) ([AaPp])\.? ?[Mm]\.?$/, function (m, h, mi, ap) { return "coucher du soleil " + ((+h % 12) + (/p/i.test(ap) ? 12 : 0)) + " h " + mi; }],   // French times read 17 h 13
    [/^sunset (.+)$/, "coucher du soleil $1"],
    [/^(\d+) cm of snow$/, "$1 cm de neige"],
    [/^(\d+) mm of rain$/, "$1 mm de pluie"],
    [/^(\d+)% chance$/, "$1 % de risque"],
    [/^Night (\d+) · (.+)$/, function (m, n, d) { return "Nuit " + n + " · " + tt(d); }],
    [/^Night (\d+) of (.+)$/, function (m, n, t) { return "Nuit " + n + " de " + t; }],
    [/^Sleep here: night (\d+) of (.+)$/, function (m, n, t) { return "Dormir ici : nuit " + n + " de " + t; }],
    [/^Start (.+) here$/, function (m, t) { return "Commencer " + t + " ici"; }],
    [/^Where you sleep night (\d+)$/, function (m, n) { return "Où vous dormez la nuit " + n; }],
    [/^Sleeping bag rated to (-?\d+)°C or (warmer|colder)$/, function (m, n, w) { return "Sac de couchage coté pour " + n + " °C ou plus " + (w === "warmer" ? "chaud" : "froid"); }],
    [/^Tents? (?:for (\d+) \(about (\d+)\))?, poles and pegs$/, function (m, p, n) { return (p ? "Tentes pour " + p + " (environ " + n + ")" : "Tente") + ", arceaux et piquets"; }],
    [/^Stove and about (\d+) g of fuel$/, function (m, g) { return "Réchaud et environ " + g + " g de combustible"; }],
    [/^Water bottles or a bladder: 2 L( each)?$/, function (m, e) { return "Gourdes ou sac d'hydratation : 2 L" + (e ? " chacun" : ""); }],
    [/^Snacks for (\d+) days$/, function (m, n) { return "Collations pour " + n + " jours"; }],
    [/^Warm layer, toque and gloves: down to (-?\d+)°C at camp$/, function (m, n) { return "Couche chaude, tuque et gants : jusqu'à " + n + " °C au camp"; }],
    [/^Dry socks for (\d+) nights?$/, function (m, n) { return "Bas secs pour " + n + " nuit" + (n > 1 ? "s" : ""); }],
    [/^(\d+) breakfasts?, (\d+) lunches and (\d+) dinners?(?: for (\d+))?$/, function (m, b, l, d, p) { return b + " déjeuner" + (b > 1 ? "s" : "") + ", " + l + " dîners et " + d + " souper" + (d > 1 ? "s" : "") + (p ? " pour " + p : ""); }],
    [/^Bear spray( each)?, where you can reach it$/, function (m, e) { return "Vaporisateur anti-ours" + (e ? " chacun" : "") + ", à portée de main"; }],
    // Moto trips (moto-trip.js)
    [/^Day (\d+): (.+)$/, function (m, n, r) { return "Jour " + n + " : " + r; }],
    [/^(.+) \((campground|BC rec site|motel|hotel|guest house|hostel|cabin|place)(?:, (.+) from the end of day (\d+))?\)$/, function (m, n, k, d, j) { var K = { campground: "camping", "BC rec site": "site récréatif de la C.-B.", motel: "motel", hotel: "hôtel", "guest house": "gîte", hostel: "auberge", cabin: "chalet", place: "endroit" }; return n + " (" + K[k] + (d ? ", à " + d + " de la fin du jour " + j : "") + ")"; }],
    [/^Start a (\d+)-day moto trip from (where you are|the middle of the map|.+), (.+)$/, function (m, n, w, d) { return "Commencer un voyage moto de " + n + " jours " + (w === "where you are" ? "à partir d'où vous êtes" : w === "the middle of the map" ? "à partir du milieu de la carte" : "au départ de " + w) + ", " + tt(d); }],
    [/^Added to (.+) as day (\d+)\.$/, function (m, t, n) { return "Ajouté à " + t + " comme jour " + n + "."; }],
    [/^\+ Add to the trip: (.+)$/, function (m, t) { return "+ Ajouter au voyage : " + t; }],
    [/^Spare fuel: about (\d+) L \(see Gas for every bike\)$/, "Essence de réserve : environ $1 L (voir Essence pour chaque moto)"],
    [/^Gloves, and a warm pair: down to (-?\d+)°C$/, "Gants, et une paire chaude : jusqu'à $1 °C"],
    [/^(\d+) breakfasts? and (\d+) dinners?(?: for (\d+))?$/, function (m, b, d, p) { return b + " déjeuner" + (b > 1 ? "s" : "") + " et " + d + " souper" + (d > 1 ? "s" : "") + (p ? " pour " + p : ""); }],
    [/^Tents?(?: for (\d+) \(about (\d+)\))?$/, function (m, p, n) { return p ? "Tentes pour " + p + " (environ " + n + ")" : "Tente"; }],
    [/^(\d+) of (\d+) bikes?$/, "$1 moto(s) sur $2"],
    [/^(.+)'s bike$/, "Moto de $1"],
    [/^Use (?!.*\b(?:to|the|or|and|for|in|on|when|terrain|slopes?|caution|care|travel|techniques?|selection|extra|small)\b)([^.]+)$/, "Utiliser $1"],   // a name, never a sentence: Avalanche Canada's English advice came out half French
    [/^Trip started\. Tap a route below, then \+ Add to moto trip\.$/, "Voyage commencé. Touchez un itinéraire plus bas, puis + Ajouter au voyage moto."],
    // Weather checked across models (wxcheck.js)
    [/^Middle value of (\d+) weather models checked against each other:?$/, function (m, n) { return "Valeur du milieu de " + n + " modèles météo comparés entre eux :"; }],
    [/^middle value of (\d+) weather models read directly from their makers:?$/, function (m, n) { return "valeur du milieu de " + n + " modèles météo lus directement chez leurs producteurs :"; }],
    [/^((?:Environment Canada \(HRDPS 2\.5 km and GDPS\)|Environment Canada GEM \(HRDPS 2\.5 km, GDPS where it doesn't reach\)|ECMWF \(9 km\)|NOAA \(GFS\)|DWD \(ICON\))(?:, (?:Environment Canada \(HRDPS 2\.5 km and GDPS\)|Environment Canada GEM \(HRDPS 2\.5 km, GDPS where it doesn't reach\)|ECMWF \(9 km\)|NOAA \(GFS\)|DWD \(ICON\)))*)$/, function (m, l) { return l.split(/, (?!GDPS)/).map(tw).join(", "); }],
    [/^Hours and wind: middle of (\d+) models$/, "Heures et vent : milieu de $1 modèles"],
    [/^Sky, gusts and other values: middle of (\d+) models$/, "Ciel, rafales et autres valeurs : milieu de $1 modèles"],
    [/^((?:Environment Canada \(GEM\)|Japan Meteorological Agency \(JMA\)|ECMWF \(Europe\)|NOAA \(GFS\))(?:, (?:Environment Canada \(GEM\)|Japan Meteorological Agency \(JMA\)|ECMWF \(Europe\)|NOAA \(GFS\)))*)$/, function (m, l) { return l.split(", ").map(tw).join(", "); }],
    [/^(Wind|High|Low|Snow|Rain or snow \(water\)): ((?:Today|Sun|Mon|Tue|Wed|Thu|Fri|Sat)(?:, (?:Today|Sun|Mon|Tue|Wed|Thu|Fri|Sat))*) \((-?[\d.]+) to (-?[\d.]+) (mm|cm|°C|km\/h)\)$/, function (m, w, ds, a, b, u) {
      var DJ = { Today: "aujourd'hui", Sun: "dim.", Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam." };
      var WW = { Wind: "Vent", High: "Max.", Low: "Min.", Snow: "Neige", "Rain or snow (water)": "Pluie ou neige (eau)" };
      return WW[w] + " : " + ds.split(", ").map(function (d) { return DJ[d]; }).join(", ") + " (" + a.replace(".", ",") + " à " + b.replace(".", ",") + " " + u + ")"; }],
    [/^Added to your trip to (.+)\.$/, function (m, h) { return "Ajouté à votre séjour : " + tt(h) + "."; }],
    [/^(paid by (.+)|who paid\?)(?: · split with (.+))?$/, function (m, a, by, w) { return (by ? "payé par " + by : "qui a payé?") + (w ? " · partagé avec " + (w === "everyone" ? "tout le monde" : w) : ""); }],
    [/^Part (\d+) of (\d+) \((north|west) to (south|east)\), a road splits it$/, function (m, i, n, a, b) { var C = { north: "nord", south: "sud", west: "ouest", east: "est" }; return "Partie " + i + " sur " + n + " (du " + C[a] + " au " + C[b] + "), une route la coupe"; }],
    [/^added by (.+)$/, function (m, n) { return "ajouté par " + n; }],
    [/^Got it: what you add shows "added by (.+)"\.$/, function (m, n) { return "C'est noté : ce que vous ajoutez affiche « ajouté par " + n + " »."; }],
    [/^(\d+) shared items? (?:has|have) no one yet: tap Who\? beside it\.$/, function (m, n) { return n + (n === "1" ? " article commun n'a" : " articles communs n'ont") + " personne pour l'instant : touchez Qui ? à côté."; }],
    [/^(.+) brings it\.$/, function (m, n) { return n + " l'apporte."; }],
    [/^Added you to the group as (.+)\.$/, function (m, n) { return "Vous êtes ajouté au groupe : " + n + "."; }],
    [/^Open Trail Finder: update your (.+) trip$/, function (m, h) { return "Ouvrez Trail Finder : mettez à jour votre séjour " + h; }],
    // liability-safe wording (2026-11-11)
    [/^Smokiest (.+): (.+), (\d+) µg\/m³\.(?: (Very little smoke the rest of the time\.|Smoke the whole time in the forecast\.|Next with very little smoke: (.+)\.))?$/, function (m, w, r, n, tail, nx) {
      return "Le plus enfumé " + tt(w) + " : " + tt(r) + ", " + n + " µg/m³." + (!tail ? "" : /^Very/.test(tail) ? " Très peu de fumée le reste du temps." : /^Smoke/.test(tail) ? " De la fumée tout le temps dans la prévision." : " Prochaine période avec très peu de fumée : " + tt(nx + (/[ap]\.m$/.test(nx) ? "." : "")) + "."); }],
    [/^In season today: (.+)$/, function (m, l) { return "En saison aujourd'hui : " + tl(l); }],
    [/^(\d+) in season today$/, "$1 en saison aujourd'hui"],
    // Riders' trip reports (build-winter.mjs): "1 avalanche size 1.5", "2 avalanches size 1-2, someone caught", "avalanche seen".
    [/^(\d+) avalanches?(?: size ([\d.]+(?:-[\d.]+)?))?(, someone caught)?$/, function (m, n, z, c) { return n + " avalanche" + (n === "1" ? "" : "s") + (z ? " de taille " + z.replace(/\./g, ",") : "") + (c ? ", une personne prise" : ""); }],
    [/^avalanche seen(, someone caught)?$/, function (m, c) { return "avalanche vue" + (c ? ", une personne prise" : ""); }],
    [/^(\d+) reports? of avalanches$/, function (m, n) { return n + " rapport" + (n === "1" ? "" : "s") + " d'avalanches"; }],
    // The rest of a riders' report line (winter.js minHtml): ", 3 km away: Metal Dome", ", 3 reports in all.", "…and 4 more on".
    // Heli and cat list (helicat.js): "12 km to its terrain", "0 km to its base".
    [/^([\d,]+) km to its (terrain|base)$/, function (m, n, w) { return "à " + n.replace(/,/g, "\u00a0") + " km " + (w === "terrain" ? "de son territoire" : "de sa base"); }],
    [/^(\d+) km away(?:: (.+))?$/, function (m, n, t) { return "à " + n + " km" + (t ? " : " + t : ""); }],
    // Group ride (live.js, Adventure moto): "2.4 km away", "300 m away", "12 km away NE", "seen 3 min ago", "seen 1 h 5 min ago".
    [/^(\d+)(?:\.(\d))? (k?m) away(?: (N|NE|E|SE|S|SW|W|NW))?$/, function (m, a, b, u, d) { return "à " + a + (b ? "," + b : "") + " " + u + (d ? " " + d.replace(/W/g, "O") : ""); }],
    [/^Stopped (?:(\d+) h )?(\d+) min$/, function (m, h, n) { return "Arrêté depuis " + (h ? h + " h " : "") + n + " min"; }],
    [/^Battery (\d+)%$/, "Batterie $1 %"],
    [/^(.+) shared a meeting spot$/, "$1 a partagé un point de rencontre"],
    [/^(.+) has not moved for (\d+) min$/, "$1 n'a pas bougé depuis $2 min"],
    [/^Meeting spot, shared by you$/, "Point de rencontre, partagé par vous"],
    [/^Meeting spot, shared by (.+)$/, "Point de rencontre, partagé par $1"],
    [/^You shared one at (.+)\. It shows on everyone's map in the group\.$/, function (m, t) { return "Vous en avez partagé un à " + tt(t + (/[ap]\.m$/.test(t) ? "." : "")) + ". Il s'affiche sur la carte de tout le groupe."; }],
    [/^No contact for (\d+) min$/, "Aucun contact depuis $1 min"],
    [/^No contact for (\d+) h (\d+) min$/, "Aucun contact depuis $1 h $2 min"],
    [/^seen (just now|(\d+) min ago|(\d+) h (\d+) min ago)$/, function (m, t, a, h, hm) { return "vu " + (t === "just now" ? "à l'instant" : a ? "il y a " + a + " min" : "il y a " + h + " h " + hm + " min"); }],
    [/^(\d+) reports? in all$/, function (m, n) { return n + " rapport" + (n === "1" ? "" : "s") + " en tout"; }],
    [/^and (\d+) more on$/, "et $1 de plus sur"],
    [/^No avalanches in these reports, (\d+) reports? in all\.$/, function (m, n) { return "Aucune avalanche dans ces rapports, " + n + " rapport" + (n === "1" ? "" : "s") + " en tout."; }],
    [/^(.+): the closest paved road or lot \(usually plowed\) for a less exposed way in\. Logging roads past it are usually not plowed, so they're part of the ski\.$/, function (m, p) { return tt(p) + " : la route asphaltée ou le stationnement le plus proche (habituellement déneigé) pour un chemin moins exposé. Les chemins forestiers au-delà ne sont habituellement pas déneigés : ils font partie de la sortie à ski."; }],
    // ask.js: a mountain or ridge with no tour mapped on it, planned from the closest road (2026-11-10)
    [/^No tour mapped on (.+): finding the closest road to it…$/, "Aucune sortie tracée sur $1 : recherche de la route la plus proche…"],
    [/^No ski tour is mapped on (.+) in the app yet, so this one starts from the closest road to it\.$/, "Aucune sortie de ski n'est encore tracée sur $1 dans l'appli : celle-ci part donc de la route la plus proche."],
    [/^A tour to (.+)$/, "Une sortie vers $1"],
    [/^No ski tour is mapped on (.+) in the app yet\.$/, "Aucune sortie de ski n'est encore tracée sur $1 dans l'appli."],
    [/^Two less exposed ways are worked out: from the closest road, (.+), and from the paved road or parking lot within 9 km that gives a less exposed way in\. Both are drawn on the map: tap the one you want\.$/, "Deux chemins moins exposés sont calculés : depuis la route la plus proche, $1, et depuis la route asphaltée ou le stationnement à moins de 9 km qui donne un chemin moins exposé. Les deux sont tracés sur la carte : touchez celui que vous voulez."],
    [/^Two ways to (.+)$/, "Deux chemins vers $1"],
    [/^Way A: from (.+)…$/, "Chemin A : depuis $1…"],
    [/^([AB]): from another spot on (.+), ([\d.]+) km from A's start$/, "$1 : depuis un autre endroit sur $2, à $3 km du départ de A"],
    [/^([AB]): from (.+)$/, "$1 : depuis $2"],
    [/^No ski tour is mapped on (.+) in the app yet\. Pick how to go$/, "Aucune sortie de ski n'est encore tracée sur $1 dans l'appli. Choisissez comment y aller"],
    [/^From the closest road, (.+)$/, "Depuis la route la plus proche, $1"],
    [/^(.+) from the top in a straight line$/, function (m, d) { return (d === "under 1 km" ? "moins de 1 km" : d) + " du sommet à vol d'oiseau"; }],
    [/^at the top of (.+)$/, "au sommet de $1"],
    [/^about ([\d,\s]+) m high$/, function (m, h) { return "environ " + h.replace(/,/g, " ") + " m d'altitude"; }],
    [/^No drivable road is mapped within 15 km of (.+)\. The map is there now: tap it where you start, then ✎ Edit my tour adds the rest\.$/, "Aucune route carrossable n'est tracée à moins de 15 km de $1. La carte y est maintenant : touchez-la là où vous partez, puis ✎ Modifier ma sortie ajoute le reste."],
    [/^Show the (\d+) ski tours nearby instead$/, "Voir plutôt les $1 sorties de ski à proximité"],
    // lifts.js: a resort's run and lift counts today, and a run's status on its card (2026-11-10)
    [/^(\d+) of (\d+) runs open$/, "$1 pistes ouvertes sur $2"],
    [/^(\d+) of (\d+) (chairlifts|lifts) running$/, function (m, a, b, k) { return a + " " + (k === "chairlifts" ? "télésièges" : "remontées") + " en marche sur " + b; }],
    [/^(\d+) of (\d+) magic carpets$/, "$1 tapis magiques sur $2"],
    [/^Today at (.+?)(:?)$/, function (m, n, c) { return "Aujourd'hui à " + n + (c ? " :" : ""); }],
    // jp-resorts.js: a Japan ski resort's card (2026-11-14)
    [/^Ski resort · (\d+) lifts? on the map$/, function (m, n) { return "Station de ski · " + n + (n === "1" ? " remontée" : " remontées") + " sur la carte"; }],
    [/^Part of (Niseko United|Kagura)$/, function (m, n) { return "Fait partie de " + n; }],
    [/^(.+) says (\d+) of its (\d+) lifts run today( but not which ones)?\.$/, function (m, n, a, b, w) { return n + " indique que " + a + " de ses " + b + " remontées fonctionnent aujourd'hui" + (w ? ", sans dire lesquelles" : "") + "."; }],
    [/^The resort's report has no time on it: checked (.+)\.$/, function (m, t) { var a = /^(\d+) min ago$/.exec(t), h = /^(\d+) h ago$/.exec(t); return "Le rapport de la station n'indique pas d'heure : vérifié " + (t === "just now" ? "à l'instant" : a ? "il y a " + a[1] + " min" : h ? "il y a " + h[1] + " h" : t) + "."; }],
    [/^From the resort's own report, checked (.+):$/, function (m, t) { var a = /^(\d+) min ago$/.exec(t), h = /^(\d+) h ago$/.exec(t), d = /^(\d+) days? ago$/.exec(t); return "Du rapport de la station, vérifié " + (t === "just now" ? "à l'instant" : a ? "il y a " + a[1] + " min" : h ? "il y a " + h[1] + " h" : d ? "il y a " + d[1] + " j" : t) + " :"; }],
    // winter.js: the map's snow at This spot's height, when it differs from the card (2026-11-10)
    [/^The map's New snow and Snow forecast colours at (.+?) here: (\d+) cm in the last 24 h, (\d+) cm in the next 3 days\. The map blends the forecast points around \(7 to 11 km apart\), this card is the forecast for this spot\.$/, function (m, h, a, b) { return "Les couleurs Neige récente et Prévision de neige de la carte à " + h.replace(/,/g, " ") + " ici : " + a + " cm dans les 24 dernières heures, " + b + " cm dans les 3 prochains jours. La carte mélange les points de prévision autour (à 7 à 11 km les uns des autres), cette fiche est la prévision pour cet endroit."; }],
    // winter.js: the tour picked on its card is the start of Plan a tour (2026-11-10)
    [/^(.+) is in your tour\. Tap the map to go on from its end\.$/, "$1 est dans votre sortie. Touchez la carte pour continuer depuis sa fin."],
    [/^Putting (.+) in your tour…$/, "Ajout de $1 à votre sortie…"],
    // winter.js: Go asks where you start (2026-12-04)
    [/^(.+) is in your tour after your start\. Tap Go on your tour to follow it\.$/, "$1 est dans votre sortie après votre départ. Touchez Go sur votre sortie pour la suivre."],
    [/^(.+) goes in your tour after it\.$/, "$1 s'ajoute à votre sortie après ce point."],
    [/^Lift top, (.+)$/, "Haut de la remontée, $1"],
    [/^(.+) is more than (\d+) km from (.+)\. Pick a start closer to it\.$/, "$1 est à plus de $2 km de $3. Choisissez un départ plus proche."],
    [/^A start you tap or search goes in Plan a tour with (.+) after it, joined by a straight line between the points\. Less exposed there draws a way over the terrain instead \(an estimate\)\.$/, "Un départ touché ou cherché s'ajoute à Planifier une sortie, suivi de $1, reliés par une ligne droite entre les points. Moins exposé y trace plutôt un chemin selon le terrain (une estimation)."],
    [/^📂 Saved tours \((\d+)\)$/, "📂 Sorties enregistrées ($1)"],   // winter.js, the tour card
    [/^✓ Saved as (.+)$/, "✓ Enregistrée sous « $1 »"],
    // winter.js noFcWhy: why a Less exposed way has no avalanche forecast in it
    [/^(Avalanche Canada|Avalanche Québec|Parks Canada|Kananaskis|The Japan Avalanche Network) hasn't published a forecast for (.+) today\.(?: (.+))?$/, function (m, w, a, x) { return avBy(w) + " n'a pas publié de prévision pour " + (a === "this area" ? "ce secteur" : a) + " aujourd'hui." + (x ? " " + tt(x) : ""); }],
    [/^(Avalanche Canada|Avalanche Québec|Parks Canada|Kananaskis|The Japan Avalanche Network)'s forecast(?: for (.+))? gives no danger rating today\.$/, function (m, w, a) { return "La prévision " + avOf(w) + (a ? " pour " + a : "") + " ne donne aucun indice de danger aujourd'hui."; }],
    // Skiing bug hunt 2026-12-10 (G4), winter.js: the tour card names the day its ratings are for (never "today" for
    // another day), the 50 saved tours limit, and "How it weighs it" as the card words it now.
    [/^Avalanche danger on (.+)$/, function (m, d) { return "Danger d'avalanche pour " + tt(d).toLowerCase(); }],
    [/^No route drawn: avalanche danger is High or Extreme here on (.+)\.$/, function (m, d) { return "Aucun itinéraire tracé : le danger d'avalanche est Élevé ou Extrême ici pour " + tt(d).toLowerCase() + "."; }],
    [/^(Avalanche Canada|Avalanche Québec|Parks Canada|Kananaskis|The Japan Avalanche Network)'s forecast(?: for (.+?))? gives no danger rating for (.+)\.$/, function (m, w, a, d) { return "La prévision " + avOf(w) + (a ? " pour " + a : "") + " ne donne aucun indice de danger pour " + (d === "that day" ? "ce jour-là" : tt(d).toLowerCase()) + "."; }],
    [/^How it weighs it (today|for (.+)), on skins: 1 min on a 30-35° slope counts like (\d+) min on gentle ground, 35-40° like (\d+) min \((\d+) min sidehilling across it\)\. So it drops to flatter ground, crosses and climbs back when that's less time exposed, even if it's longer\.$/, function (m, w, d, a, b, c) {
      return "Comment il pèse le temps " + (d ? "pour " + tt(d).toLowerCase() : "aujourd'hui") + ", en peaux : 1 min sur une pente de 30-35° compte comme " + a + " min en terrain doux, 35-40° comme " + b + " min (" + c + " min en traversée à flanc). Il descend donc vers du terrain plus plat, traverse et remonte quand on y est moins longtemps exposé, même si c'est plus long."; }],
    [/^Keeps off (today's|the forecast's) problem aspects where it can: (.+?)\.(?: Still (.+) on them\.)?$/, function (m, w, l, x) {
      return "Évite les orientations des problèmes d'avalanche " + (w === "today's" ? "du jour" : "de la prévision") + " quand c'est possible : " + l.replace(/in the alpine|in the treeline|below treeline/g, function (k) { return AVIN[k]; }) + "." + (x ? " Encore " + x + " sur celles-ci." : ""); }],
    [/^Saved keeps 50 tours: the oldest, (.+), was removed\.$/, "Enregistrés garde 50 sorties : la plus ancienne, « $1 », a été retirée."],
    [/^(Avalanche Canada|Avalanche Québec|Parks Canada|Kananaskis|The Japan Avalanche Network)'s forecast(?: for (.+?))? has no rating for (.+), the day shown on the map\.$/, function (m, w, a, d) { return "La prévision " + avOf(w) + (a ? " pour " + a : "") + " n'a pas d'indice pour " + (d === "that day" ? "ce jour-là" : d) + ", le jour affiché sur la carte."; }],
    [/^This bulletin has no rating for (.+)\.$/, function (m, d) { return "Cette prévision n'a pas d'indice pour " + (d === "that day" ? "ce jour-là" : d) + "."; }],
    // The same, as its first sentence on the line above the map (winter.js syncNow, no period), 2026-11-21
    [/^This bulletin has no rating for ([^.]+)$/, function (m, d) { return "Cette prévision n'a pas d'indice pour " + (d === "that day" ? "ce jour-là" : d); }],
    [/^(alpine|treeline|below treeline) and (alpine|treeline|below treeline) meet at about (.+) here\. That height is an estimate, so this spot may be in either band\. The (alpine|treeline|below treeline) rating (?:today|on (.+)) is (\d) (.+)\.$/, function (m, a, b, h, c, dn, n, r) {
      var B = { alpine: "l'alpin", treeline: "la limite forestière", "below treeline": "le dessous de la limite forestière" }, G = { alpine: "de l'alpin", treeline: "de la limite forestière", "below treeline": "sous la limite forestière" };
      return B[a].charAt(0).toUpperCase() + B[a].slice(1) + " et " + B[b] + " se rejoignent vers " + h.replace(/,/g, " ") + " ici. Cette altitude est une estimation : cet endroit peut être dans l'une ou l'autre bande d'altitude. L'indice " + G[c] + (dn ? " pour " + tw(dn).toLowerCase() : " aujourd'hui") + " est " + n + " " + (AVR[r] || tw(r)) + "."; }],
    // A band with no rating (Early season, No rating), 2026-11-27: the band edge with no rating next door, the spot card on
    // another day, the route check, and the bell's tour and region lines (winter.js, notify.js).
    [/^(alpine|treeline|below treeline) and (alpine|treeline|below treeline) meet at about (.+) here\. That height is an estimate, so this spot may be in either band\.$/, function (m, a, b, h) {
      var B = { alpine: "l'alpin", treeline: "la limite forestière", "below treeline": "le dessous de la limite forestière" };
      return B[a].charAt(0).toUpperCase() + B[a].slice(1) + " et " + B[b] + " se rejoignent vers " + h.replace(/,/g, " ") + " ici. Cette altitude est une estimation : cet endroit peut être dans l'une ou l'autre bande d'altitude."; }],
    [/^No danger rating (in the alpine|in the treeline|below treeline) on (.+)$/, function (m, b, d) { return "Aucun indice de danger " + AVIN[b] + " pour " + tt(d).toLowerCase(); }],
    [/^(.+?): (?:(Low|Moderate|Considerable|High|Extreme) (in the alpine|in the treeline|below treeline), )?no danger rating (on part of this route|on this route) \((.+)\), so no trip planner light\. Check$/, function (m, d, r, b, w, g) {
      return tt(d) + " : " + (r ? AVR[r] + " " + AVIN[b] + ", " : "") + "aucun indice de danger " + (w === "on this route" ? "sur ce trajet" : "sur une partie de ce trajet") + " (" + avNone(g) + "), donc aucun feu du planificateur. Consultez"; }],
    [/^No danger rating (yet|here today), so no trip planner light\. Check$/, function (m, w) { return "Aucun indice de danger " + (w === "yet" ? "pour l'instant" : "ici aujourd'hui") + ", donc aucun feu du planificateur. Consultez"; }],
    [/^Check (\S+) before you go\.$/, "Consultez $1 avant de partir."],
    [/^(Low|Moderate|Considerable|High|Extreme|Normal caution|Extra caution|Not recommended)(?: (in the alpine|in the treeline|below treeline))? (today|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b.*)$/, function (m, r, b, d) { return (AVR[r] || AVL[r]) + (b ? " " + AVIN[b] : "") + " " + (d === "today" ? "aujourd'hui" : tt(d).toLowerCase()); }],
    [/^(Low|Moderate|Considerable|High|Extreme) (in the alpine|in the treeline|below treeline)$/, function (m, r, b) { return AVR[r] + " " + AVIN[b]; }],
    // A watched tour's alert when its light reads the day's highest rating (notify.js, Challenging and Complex terrain).
    [/^Light from the day's highest: (Low|Moderate|Considerable|High|Extreme) (in the alpine|in the treeline|below treeline)(?: \(this tour: (Low|Moderate|Considerable|High|Extreme) (in the alpine|in the treeline|below treeline)\))?$/, function (m, r, b, r2, b2) {
      return "Feu selon l'indice le plus élevé du jour : " + AVR[r] + " " + AVIN[b] + (r2 ? " (cette sortie : " + AVR[r2] + " " + AVIN[b2] + ")" : ""); }],
    [/^(?:[Aa]lpine|[Tt]reeline|[Bb]elow treeline): (?:Early season|No rating|No forecast|Spring|Off season)(?:, (?:alpine|treeline|below treeline): (?:Early season|No rating|No forecast|Spring|Off season))*$/, function (m) { var f = avNone(m.charAt(0).toLowerCase() + m.slice(1)); return /^[A-Z]/.test(m) ? f.charAt(0).toUpperCase() + f.slice(1) : f; }],
    [/^(Alpine|Treeline|Below treeline|All bands)(?: and (treeline|below treeline))?, in your regions$/, function (m, a, b) {
      return { Alpine: "Alpin", Treeline: "Limite forestière", "Below treeline": "Sous la limite forestière", "All bands": "Toutes les bandes d'altitude" }[a] + (b ? " et " + AVB[b] : "") + ", dans vos régions"; }],
    // A problem's likelihood, size, aspects and bands in Avalanche Canada's own French (avalanche.ca/fr, 2026-11-29).
    [/^Likelihood: ([A-Za-z \-–]+)$/, function (m, l) { var w = l.toLowerCase().split(/ to | ?[-–] ?/).map(function (x) { return AVP[x.trim()] || x; }).join(" à "); return "Probabilité : " + w.charAt(0).toUpperCase() + w.slice(1); }],
    [/^([Ss])ize ([\d.]+(?:-[\d.]+)?)$/, function (m, s, z) { return (s === "S" ? "T" : "t") + "aille " + z.replace(/\.0\b/g, "").replace(/\./g, ","); }],
    [/^(Low|Moderate|Considerable|High|Extreme|Faible|Modéré|Considérable|Élevé|Extrême), (alpine|treeline|below treeline)$/, function (m, r, b) { return (AVR[r] || r) + ", " + AVB[b]; }],
    [/^(?:Alpine|Treeline|Below treeline)(?:, (?:Alpine|Treeline|Below treeline))+$/, function (m) { return m.split(", ").map(function (b) { return AVBC[b]; }).join(", "); }],
    [/^(north|northeast|east|southeast|south|southwest|west|northwest)-facing (in the alpine|in the treeline|below treeline)$/, function (m, a, b) { return "orientée " + AVA[a] + " " + AVIN[b]; }],
    [/^On other aspects \(([NSEWO ]+)\), not this (north|northeast|east|southeast|south|southwest|west|northwest)-facing slope$/, function (m, l, a) { return "Sur d'autres orientations (" + l.replace(/W/g, "O") + "), pas sur cette pente orientée " + AVA[a]; }],
    [/^📂 Or open a saved tour \((\d+)\)$/, "📂 Ou ouvrir une sortie enregistrée ($1)"],
    [/^Delete "(.+)"\?$/, "Supprimer « $1 »?"],
    [/^Leg (\d+) of (\d+) · (.+)$/, function (m, a, b, t) { return "Tronçon " + a + " sur " + b + " · " + tt(t); }],   // ski-route.js, a tour with stops
    [/^Near (?!me\b|you\b|the\b|a band edge\b)([^:.!?()]{1,40})$/, "Près de $1"],   // the Area box: "Near Cumberland"
    [/^(\d+) (minute|minutes|hour|hours|day|days|week|weeks|month|months|year|years) ago$/, function (m, n, u) { return "il y a " + n + " " + UNIT[u]; }],
    [/^Stocked (\d+) (day|days|week|weeks|month|months|year|years) ago, (.+)$/, function (m, n, u, f) { return "Ensemencé il y a " + n + " " + UNIT[u] + ", " + tw(f); }],
    [/^Stocked (today|yesterday), (.+)$/, function (m, w, f) { return "Ensemencé " + (w === "today" ? "aujourd'hui" : "hier") + ", " + tw(f); }],
    [/^just now$/i, "à l'instant"],
    [/^Was called (.+)$/, "Autrefois appelé $1"],
    [/^Photos on (.+) ↗$/, "Photos sur $1 ↗"],
    [/^Photo: (.+), ([^,]+), Wikimedia Commons$/, function (m, by, lic) { return "Photo : " + by + ", " + (lic === "Public domain" ? "domaine public" : lic) + ", Wikimedia Commons"; }],   // moto.js route photo credit
    [/^Satellite photo of (.+)$/, function (m, d) { return "Photo satellite du " + dt(d); }],
    [/^(Sentinel-2|NASA HLS) photo of (.+)$/, function (m, w, d) { return "Photo " + w + " du " + dt(d); }],   // map3d.js Live note
    [/^✓ Saved: (.+)$/, "✓ Enregistré : $1"],
    [/^⚠ Saved: (.+)$/, "⚠ Enregistré : $1"],
    [/^Biggest square allowed \((?:about )?(.+) of map\)$/, function (m, n) { return "Le plus grand carré permis (" + (/^\d/.test(n) ? "environ " : "") + n.replace("under 1 MB", "moins de 1 Mo").replace(" MB", " Mo").replace(" GB", " Go") + " de carte)"; }],
    // Offline maps' square, by detail (offline.js, 2026-11-21)
    [/^(About|Under) (.+?), full detail\. Move the map, or drag a corner$/, function (m, a, n) { return (a === "Under" ? "Moins de " : "Environ ") + n.replace(" MB", " Mo").replace(" GB", " Go") + ", tous les détails. Déplacez la carte ou tirez un coin"; }],
    [/^(About|Under) (.+?), full detail\. Zoom out or drag a corner for more ground$/, function (m, a, n) { return (a === "Under" ? "Moins de " : "Environ ") + n.replace(" MB", " Mo").replace(" GB", " Go") + ", tous les détails. Dézoomez ou tirez un coin pour plus de terrain"; }],
    [/^Heights every ([\d.]+) m up close instead of 1\.5 m(, Winter photos less sharp)?$/, function (m, h, w) { return "Altitudes aux " + h.replace(".", ",") + " m de près au lieu de 1,5 m" + (w ? ", photos d'hiver moins nettes" : ""); }],
    [/^Recommended size, full detail \((?:about )?(.+)\)\. Bigger saves more ground with less detail$/, function (m, n) { return "Taille recommandée, tous les détails (" + (/^\d/.test(n) ? "environ " : "") + n.replace("under 1 MB", "moins de 1 Mo").replace(" MB", " Mo").replace(" GB", " Go") + "). Plus grand couvre plus de terrain avec moins de détails"; }],
    [/^Biggest square allowed \((?:about )?(.+)\)$/, function (m, n) { return "Le plus grand carré permis (" + (/^\d/.test(n) ? "environ " : "") + n.replace("under 1 MB", "moins de 1 Mo").replace(" MB", " Mo").replace(" GB", " Go") + ")"; }],
    [/^(About|Under) (.+?)\. Bigger than recommended, so less detail: heights every ([\d.]+) m up close instead of 1\.5 m(, Winter photos less sharp)?$/, function (m, a, n, h, w) { return (a === "Under" ? "Moins de " : "Environ ") + n.replace(" MB", " Mo").replace(" GB", " Go") + ". Plus grand que recommandé, donc moins de détails : altitudes aux " + h.replace(".", ",") + " m de près au lieu de 1,5 m" + (w ? ", photos d'hiver moins nettes" : ""); }],
    [/^1 saved area · save another for no signal$/, "1 zone enregistrée · en enregistrer une autre pour les endroits sans réseau"],
    [/^(\d+) saved areas · save another for no signal$/, "$1 zones enregistrées · en enregistrer une autre pour les endroits sans réseau"],
    [/^1 saved route$/, "1 trajet enregistré"],
    [/^(\d+) saved routes$/, "$1 trajets enregistrés"],
    [/^([\d.,]+) km long$/, "$1 km de long"],
    [/^Winter route · ([\d.,]+) km long$/, "Itinéraire d'hiver · $1 km de long"],
    [/^within ([\d.,]+ k?m)$/, "à moins de $1"],
    [/^new trails, ([\d.,]+ k?m)$/, "nouveaux sentiers, $1"],   // the New near me tile (MTB review U9)
    [/^(\d+) more$/, "$1 de plus"],
    [/^Show (\d+) more$/, "En afficher $1 de plus"],
    [/^(\d+) more in view$/, "$1 de plus à l'écran"],
    [/^and (\d+) more \(🚧 layer\)$/, "et $1 de plus (couche 🚧)"],
    [/^and (\d+) more \(Closures and warnings layer\)$/, "et $1 de plus (couche Fermetures et avertissements)"],
    [/^(\d+) closures or warnings$/, "$1 fermetures ou avertissements"],
    [/^(\d+) open now$/, "$1 ouvertes maintenant"],
    [/^(\d+) tags$/, "$1 étiquettes"],
    [/^(\d+) nearby$/, "$1 à proximité"],
    [/^(\d+) map points$/, "$1 points sur la carte"],
    [/^(\d+) map segments$/, "$1 segments sur la carte"],
    [/^(\d) out of 5$/, "$1 sur 5"],
    [/^Bite today (\d)\/5$/, "Activité aujourd'hui $1/5"],
    [/^All tags \((\d+)\)$/, "Toutes les étiquettes ($1)"],
    [/^(\S+) (Green|Blue|Black|Double black|Pro line) to (\S+) (Green|Blue|Black|Double black|Pro line)$/, function (m, a, x, b, y) { return a + " " + tw(x) + " à " + b + " " + tw(y); }],
    [/^Est\. (green|blue|black|double black)\?$/, function (m, c) { return "Estim. " + { green: "vert", blue: "bleu", black: "noir", "double black": "double noir" }[c] + "?"; }],
    [/^(.+): tap to zoom in$/, "$1 : touchez pour zoomer"],
    [/^Sport: (.+) \(tap to change\)$/, function (m, s) { return "Sport : " + tw(s) + " (touchez pour changer)"; }],
    [/^Sport: (.+)\. Change sport$/, function (m, s) { return "Sport : " + tw(s) + ". Changer de sport"; }],
    [/^Wildfire ([\d.,]+ km) away \((.+)\)$/, function (m, d, s) { return "Feu de forêt à " + d + " (" + tw(s) + ")"; }],
    [/^From the ([NSEW]{1,3}), (\d+) km\/h$/, function (m, d, n) { return "Du " + d.replace(/W/g, "O") + ", " + n + " km/h"; }],
    [/^Feels (-?\d+)°$/, "Ressenti $1°"],
    [/^Elevation profile: from (.+) to (.+) over (.+)$/, "Profil d'altitude : de $1 à $2 sur $3"],
    [/^Route from where you are to the top of the trail \((.+)\)\.$/, "Trajet de votre position au haut du sentier ($1)."],
    [/^([\d.,]+ k?m) from the trail$/, "$1 du sentier"],
    [/^([\d.,]+ k?m) from$/, "à $1 de"],
    [/^Burned in (\d{4})$/, "Brûlé en $1"],
    [/^Town or city: (.+)$/, "Ville ou village : $1"],
    [/^No shooting: (.+)$/, "Tir interdit : $1"],
    [/^Draw only: (.+)$/, "Tirage seulement : $1"],
    [/^LEH zone: (.+)$/, function (m, s) { return "Zone d'accès limité (LEH) : " + tl(s); }],
    [/^(.+) \(draw\)$/, function (m, s) { return tt(s) + " (tirage)"; }],
    [/^(.+) \(permit\)$/, function (m, s) { return tt(s) + " (permis)"; }],
    [/^(.+) \(tag\)$/, function (m, s) { return tt(s) + " (étiquette)"; }],
    // Manitoba seasons (hunting.js mbHtml, mbFoot)
    [/^Licence notes in GHA (.+)$/, "Notes sur les permis, zone de chasse $1"],
    [/^Big game dates typed in from the$/, "Dates du gros gibier saisies à partir du"],
    [/^, for Manitoba residents \(Canadian and non-Canadian residents can have other dates\); game birds, wolf and coyote from Manitoba's GHA Hunting Season Table\. Licences, tags and the exact rules are in the guide: always check it before you hunt\.$/, ", pour les résidents du Manitoba (les résidents canadiens et non canadiens peuvent avoir d'autres dates); oiseaux, loup et coyote selon le tableau des saisons par zone de chasse du Manitoba. Les permis, les étiquettes et les règles exactes sont dans le guide : vérifiez-le toujours avant de chasser."],
    [/^Tap the map to place it: (.+)$/, function (m, k) { return "Touchez la carte à l'endroit voulu : " + tt(k); }],
    // Hunting alarms (hunting.js): the in-app notice and the phone's own notification.
    [/^Alarms: (.+)$/, function (m, l) { return "Alarmes : " + l.split(", ").map(function (x) { var f = tw(x.charAt(0).toUpperCase() + x.slice(1)); return f.charAt(0).toLowerCase() + f.slice(1); }).join(", "); }],
    [/^(Legal light starts|Sunrise|Sunset|Legal light ends) at (.+?)(?: \(in (\d+) min\))?$/, function (m, n, t, b) { return tw(n) + " à " + t + (b ? " (dans " + b + " min)" : ""); }],
    [/^This phone rings these alarms even with Trail Finder closed, for the next (\d+) days at this place\. Opening the app adds more days\.( Android can ring them a few minutes late while the phone sleeps\.)?$/, function (m, n, a) { return "Ce téléphone sonne ces alarmes même quand Trail Finder est fermé, pour les " + n + " prochains jours à cet endroit. Ouvrir l'application ajoute d'autres jours." + (a ? " Android peut les faire sonner quelques minutes en retard quand le téléphone est en veille." : ""); }],
    [/^Open now: (.+)$/, function (m, l) { return "Ouvert maintenant : " + tl(l); }],
    [/^Land: (Crown land.*)$/, function (m, l) { return "Terre : " + tt(l).replace(/^T/, "t"); }],
    [/^Land: (.+)$/, function (m, l) { return "Terre : " + tt(l); }],
    [/^Hatch chart: (.+)$/, "Éclosions : $1"],
    [/^(\d+) new trails? from the last (.+), newest first\.(.*)$/, function (m, n, p, rest) { return (n === "1" ? "1 nouveau sentier" : n + " nouveaux sentiers") + " " + lastP(p, "des") + ", les plus récents d'abord." + rest; }],
    [/^Freezing level now about ([\d,\s]+ m), up to ([\d,\s]+ m) in the next day\.$/, "Niveau de gel vers $1 en ce moment, jusqu'à $2 d'ici demain."],
    [/^Avalanche weather at ([\d,\s]+ m)$/, "Météo avalanche à $1"],
    [/^Up high, at ([\d,\s]+) m$/, function (m, e) { return "En altitude, à " + e.replace(/,/g, " ") + " m"; }],
    [/^Weather models at ([\d,\s]+) m: (\d+) cm of new snow in the last day, (\d+) cm in 3 days, about (\d+) cm in the next day, wind up to (\d+) km\/h in the last day and the next 12 hours\.$/, function (m, e, a, b, c, w) { return "Modèles météo à " + e.replace(/,/g, " ") + " m : " + a + " cm de neige fraîche dans les 24 dernières heures, " + b + " cm en 3 jours, environ " + c + " cm d'ici demain, vent jusqu'à " + w + " km/h dans les 24 dernières heures et les 12 prochaines."; }],
    [/^Freezing level about ([\d,\s]+) m now and in the next day\.$/, function (m, e) { return "Niveau de gel vers " + e.replace(/,/g, " ") + " m en ce moment et d'ici demain."; }],
    [/^(\d+) operations: (\d+) heli-skiing, (\d+) cat skiing(?: \((\d+) do both\))?\. Tap one for terrain, season, trips, price and booking\.$/, function (m, n, h, c, b) { return n + " entreprises : " + h + " d'héliski, " + c + " de ski en chenillette" + (b ? " (" + b + " font les deux)" : "") + ". Touchez-en une pour le terrain, la saison, les séjours, le prix et la réservation."; }],
    [/^The weather model shows no warning signs at ([\d,\s]+ m)\. It can miss what's happening on the slope: check the avalanche forecast too\.?$/, "Le modèle météo ne montre aucun signe d'alerte à $1. Il peut manquer ce qui se passe sur la pente : vérifiez aussi la prévision d'avalanche."],
    [/^(\d+)°: gentle\. Most slab avalanches start on slopes of 30° or more\. That says nothing about the slopes around it\.?$/, "$1° : pente douce. La plupart des avalanches de plaque partent sur des pentes de 30° ou plus. Cela ne dit rien des pentes autour."],
    [/^(\d+)°: gentle\. Most slab avalanches start on slopes of 30° or more, but one from steeper ground can still reach it\.?$/, "$1° : pente douce. La plupart des avalanches de plaque partent sur des pentes de 30° ou plus, mais une avalanche venant d'un terrain plus raide peut quand même l'atteindre."],
    [/^(\d+)°: low-angle avalanche terrain\. It can slide when the snow is unstable\.?$/, "$1° : terrain avalancheux peu incliné. Il peut glisser quand la neige est instable."],
    [/^(\d+)°: prime avalanche angle \(30° to 45°, where most slab avalanches start\)\.?$/, "$1° : angle typique des avalanches (30° à 45°, où partent la plupart des avalanches de plaque)."],
    [/^(\d+)°: very steep\. Sluffs run often and a fall here is serious\.?$/, "$1° : très raide. Les coulées de neige sans cohésion sont fréquentes et une chute ici est grave."],
    [/^Steeper ground close by: up to (\d+)° within (\d+) m\.?$/, "Terrain plus raide tout près : jusqu'à $1° dans un rayon de $2 m."],
    // Snow signs on the ski card (winter.js): heavy or new snow, storm forecast, wind loading (French check 2026-12-11).
    [/^Heavy new snow: (.+?) in the last day, (.+?) in 3 days\. New slabs can be touchy until they settle\.?$/, "Beaucoup de neige fraîche : $1 au cours des 24 dernières heures, $2 en 3 jours. Les nouvelles plaques peuvent être sensibles jusqu'à ce qu'elles se tassent."],
    [/^New snow: (.+?) in the last day, (.+?) in 3 days\. New slabs can form\.?$/, "Neige fraîche : $1 au cours des 24 dernières heures, $2 en 3 jours. De nouvelles plaques peuvent se former."],
    [/^Storm forecast: about (.+?) of snow in the next day\.?$/, "Tempête prévue : environ $1 de neige d'ici demain."],
    [/^Wind loading: ([NESW]{1,3}) wind up to (.+?) with snow to move\. Slopes facing (.+?) \(and below ridges\) can get wind slabs\.?$/, function (m, d, v, l) { var o = function (x) { return x.replace(/W/g, "O"); }; return "Transport par le vent : vent de direction " + o(d) + " jusqu'à " + v + " avec de la neige à déplacer. Les pentes orientées " + l.split(", ").map(o).join(", ") + " (et sous les crêtes) peuvent recevoir des plaques à vent."; }],
    // Hunting light and feeding times: "1 h 10 to 3 h 10, 13 h 40 to 15 h 40" (hunting.js).
    [/^\d{1,2} h \d{2} to \d{1,2} h \d{2}(?:, \d{1,2} h \d{2} to \d{1,2} h \d{2})*$/, function (m) { return m.replace(/ to /g, " à "); }],
    // The MTB panel's loam line before its number ("Loam here: Wet and muddy").
    [/^Loam here: ([A-Z][a-z]+(?:,? [a-z]+)*)$/, function (m, x) { return "Loam ici : " + tt(x); }],
    [/^Rain on snow: about (\d+) mm of rain at (.+?)\. Wet slides get more likely, and a crust can form after\.?$/, "Pluie sur la neige : environ $1 mm de pluie à $2. Les coulées humides deviennent plus probables, et une croûte peut se former ensuite."],
    [/^Warming: up to (-?\d+)°C at (.+?) in the next day\. Wet avalanches and falling cornices get more likely, most on sunny steep slopes as the day warms\.?$/, "Réchauffement : jusqu'à $1 °C à $2 d'ici demain. Les avalanches humides et les chutes de corniches deviennent plus probables, surtout sur les pentes raides ensoleillées quand la journée se réchauffe."],
    [/^([\d,\s]+ m), ([\d.,]+ km) away$/, "$1, à $2"],
    [/^([\d,\s]+) m above sea level$/, "$1 m d'altitude"],
    // Uphill routes (uphill.js): "Read 5 min ago." on a route's box, a single date ("Nov 21, 2026"), "Updated 3 h ago".
    [/^Read (just now|(\d+) min ago|(\d+) h ago|1 day ago|(\d+) days ago)\.$/, function (m, t, a, h, d) { return "Lu " + (t === "just now" ? "à l'instant" : a ? "il y a " + a + " min" : h ? "il y a " + h + " h" : t === "1 day ago" ? "il y a 1 jour" : "il y a " + d + " jours") + "."; }],
    [/^The page didn't answer just now: this is what it said (\d+) min ago\.$/, "La page n'a pas répondu à l'instant : voici ce qu'elle indiquait il y a $1 min."],
    // Skiing bug hunt 2026-12-10 (G5): a failed read shows the last good one's age; a route status set long ago.
    [/^The resort's (page|map) didn't answer just now: this is what it (said|showed) (just now|(\d+) min ago)\.$/, function (m, w, x, t, a) { return (w === "page" ? "La page de la station n'a pas répondu à l'instant : voici ce qu'elle indiquait " : "La carte de la station n'a pas répondu à l'instant : voici ce qu'elle montrait ") + (a ? "il y a " + a + " min" : "à l'instant") + "."; }],
    [/^Status not updated by the resort since (.+)\.$/, function (m, d) { return "État non mis à jour par la station depuis le " + dt(d) + "."; }],
    [/^Resort's report updated (just now|(\d+) min ago|(\d+) h ago|1 day ago|(\d+) days ago)\.$/, function (m, t, a, h, d) { return "Rapport de la station mis à jour " + (t === "just now" ? "à l'instant" : a ? "il y a " + a + " min" : h ? "il y a " + h + " h" : t === "1 day ago" ? "il y a 1 jour" : "il y a " + d + " jours") + "."; }],
    [/^(\d+) of (\d+) open$/, "$1 sur $2 ouverts"],
    [/^\(read (just now|(\d+) min ago|(\d+) h ago|1 day ago|(\d+) days ago)\)$/, function (m, t, a, h, d) { return "(lu " + (t === "just now" ? "à l'instant" : a ? "il y a " + a + " min" : h ? "il y a " + h + " h" : t === "1 day ago" ? "il y a 1 jour" : "il y a " + d + " jours") + ")"; }],
    [/^This is what it showed (just now|(\d+) min ago|(\d+) h ago|1 day ago|(\d+) days ago)\.$/, function (m, t, a, h, d) { return "Voici ce qu'elle indiquait " + (t === "just now" ? "à l'instant" : a ? "il y a " + a + " min" : h ? "il y a " + h + " h" : t === "1 day ago" ? "il y a 1 jour" : "il y a " + d + " jours") + "."; }],
    [/^(.+) uphill: (Open|Closed|Opening in stages|Opens later|Status not given)$/, function (m, n, w) { return n + ", montée : " + ({ Open: "ouvert", Closed: "fermé", "Opening in stages": "ouverture progressive", "Opens later": "ouvre plus tard", "Status not given": "état non indiqué" })[w]; }],
    [/^(.+) uphill: (\d+) of (\d+) open$/, "$1, montée : $2 sur $3 ouverts"],
    [/^(Randonnée alpine|Uphill travel): (Open|Closed|Opening in stages|Opens later|Status not given)$/, function (m, n, w) { return (n === "Uphill travel" ? "Montée" : n) + " : " + ({ Open: "ouvert", Closed: "fermé", "Opening in stages": "ouverture progressive", "Opens later": "ouvre plus tard", "Status not given": "état non indiqué" })[w]; }],
    [/^Updated (just now|(\d+) min ago|(\d+) h ago)$/, function (m, t, a, h) { return "Mis à jour " + (t === "just now" ? "à l'instant" : a ? "il y a " + a + " min" : "il y a " + h + " h"); }],
    [new RegExp("^" + MONRE + " \\d{1,2}, \\d{4}$"), function (m) { return dt(m); }],
    [/^Updated (\d+) (minute|minutes|hour|hours) ago$/, function (m, n, u) { return "Mis à jour il y a " + n + " " + UNIT[u]; }],
    [/^Signed in as (.+)$/, "Connecté en tant que $1"],
    [/^All of (.+)$/, "Tout : $1"],
    [/^Show all (\d+)$/, "Tout afficher ($1)"],
    [/^Show all (\d+) (ski tours|Nordic trails|snowshoe routes|snowmobile trails)$/, function (m, n, k) { return "Afficher les " + n + " " + ({ "ski tours": "sorties de ski", "Nordic trails": "pistes de ski de fond", "snowshoe routes": "itinéraires de raquette", "snowmobile trails": "sentiers de motoneige" })[k]; }],
    [/^Only (\d+|none) of the (\d+) .+ here (?:is|are) mapped as (Simple|Challenging or easier|Complex or easier) terrain\.$/, function (m, a, n, c) { return (a === "none" ? "Aucune" : "Seulement " + a) + " sur " + n + " ici en terrain " + ({ Simple: "simple", "Challenging or easier": "exigeant ou plus facile", "Complex or easier": "complexe ou plus facile" })[c] + "."; }],
    [/^None within (\d+) km, so these go out to (\d+) km\.$/, "Aucune à moins de $1 km : la liste va jusqu'à $2 km."],
    [/^(\d+) (ski tours?|Nordic trails?|snowshoe routes?|snowmobile trails?) (?:around|near) (.+)$/, function (m, n, k, w) { return n + " " + ({ "ski tours": "sorties de ski", "Nordic trails": "pistes de ski de fond", "snowshoe routes": "itinéraires de raquette", "snowmobile trails": "sentiers de motoneige", "ski tour": "sortie de ski", "Nordic trail": "piste de ski de fond", "snowshoe route": "itinéraire de raquette", "snowmobile trail": "sentier de motoneige" })[k] + " près de " + (w === "you" ? "vous" : w); }],
    [/^Trails within (\d+) km of where you are$/, "Sentiers à moins de $1 km de vous"],
    [/^Looking for (.+)…$/, "Recherche de $1…"],
    [/^(\d+) areas$/, "$1 secteurs"],
    [/^Press Find new trails to see trails in (.+)\.$/, "Appuyez sur Trouver de nouveaux sentiers pour voir les sentiers de $1."],
    [/^(Skills or jump park|Bike park|Lift-served bike park|Bike park, likely lift-served|Pump track|BMX track|MTB centre): (.+)$/, function (m, k, n) { return ({ "Bike park, likely lift-served": "Parc de vélo, probablement avec remontée" })[k] ? "Parc de vélo, probablement avec remontée : " + n : tw(k) + " : " + n; }],
    [/^in an MTB trail network \(near (.+) and (.+)\)$/, "dans un réseau de vélo de montagne (près de $1 et $2)"],
    [/^bike park trail run by (.+)$/, "sentier de parc de vélo géré par $1"],
    [/^run by (.+)$/, "géré par $1"],
    [/^listed by (.+) as “(.+)”, with bikes allowed$/, function (m, s, n) { return "listé par " + srcFr(s) + " sous « " + n + " », vélos permis"; }],
    [/^listed by (.+) as “(.+)”$/, function (m, s, n) { return "listé par " + srcFr(s) + " sous « " + n + " »"; }],
    [/^Rated “(.+)” by (.+) \((.+)\)\. It is the City's general park level for everyone on the trail, not a bike grade\.$/, function (m, r, b, n) { return "Coté « " + tw(r) + " » par " + b + " (" + n + "). C'est le niveau général de parc de la Ville, pour tous les usagers du sentier, pas une cote de vélo."; }],
    [/^Rated “(.+)” by (.+) \((.+)\)\.$/, function (m, r, b, n) { return "Coté « " + tw(r) + " » par " + b + " (" + n + ")."; }],
    [/^Rated (.+) by the (.+) map \((\d{4})\)\. It has no rating on OpenStreetMap yet\.$/, function (m, r, b, y) { return "Coté " + tw(r).toLowerCase() + " selon la carte " + b + " (" + y + "). Pas encore de cote sur OpenStreetMap."; }],
    [/^Part of MTB route “(.+)”$/, "Fait partie de l'itinéraire de vélo « $1 »"],
    [/^Slackcountry at (.+)$/, "Slackcountry à $1"],
    [/^Freeride lines here \((\d+)\)$/, "Lignes freeride ici ($1)"],
    [/^In the ski area \((\d+)\)$/, "Dans la station ($1)"],
    [/^Backcountry: no ski patrol \((\d+)\)$/, "Hors-piste : pas de patrouille ($1)"],
    [/^Issued (.+), for the middle of the map\.$/, "Publié le $1, pour le centre de la carte."],
    [/^This forecast expired (.+): the slopes are no longer coloured\. Check (.+) for the latest\.$/, "Cette prévision a expiré le $1 : les pentes ne sont plus colorées. Consultez $2 pour la plus récente."],
    [/^This forecast expired (.+)$/, "Cette prévision a expiré le $1"],   // its start, on the line above the map
    [/^Saved copy from (.+): a newer forecast may be out\. Check ([\w.]+) before you go\.$/, "Copie enregistrée du $1 : une prévision plus récente peut être parue. Consultez $2 avant de partir."],
    [/^Avalanche: (.+)$/, function (m, a) { return "Avalanche : " + tw(a); }],
    [/^Seasons in (.+?)(:?)$/, function (m, z, c) { return "Saisons en " + z + (c ? " :" : ""); }],
    [/^Limited entry hunts in (.+): (\d+) · best odds (.+)$/, "Chasses à tirage en $1 : $2 · meilleures chances $3"],
    [/^Limited entry zone: (.+)$/, function (m, l) { return "Zone à tirage : " + tl(l); }],
    [/^Region (\d+) (.+?), game management zone (\w+)\. Bag limits and closures:$/, "Région $1 $2, zone de gestion du gibier $3. Limites de prises et fermetures :"],
    [/^Region (\d+) (.+?)\. Bag limits and closures:$/, "Région $1 $2. Limites de prises et fermetures :"],
    [/^Region (\d+) synopsis \(PDF\)$/, "Synopsis de la région $1 (PDF)"],
    [/^Harvest in (.+): (.+) success$/, "Récolte en $1 : succès $2"],
    [/^(\d+) in view\. Green: normal flow, light green: low, orange: very low or high, red: blown out, grey: no reading\. Tap one for more$/, "$1 à l'écran. Vert : débit normal, vert pâle : bas, orange : très bas ou haut, rouge : en crue, gris : pas de lecture. Touchez-en un pour plus"],
    [/^([\d.,]+ km) · (boat launch|fishing spot), (.+)$/, function (m, d, k, r) { return d + " · " + (k === "boat launch" ? "mise à l'eau" : "endroit de pêche") + ", " + r; }],
    [/^Search started (.+?): (\d+) map squares\.(.*)$/, function (m, d, n, r) { return "Recherche lancée " + d + " : " + n + " carrés de carte." + r; }],
    // Manitoba's season words and notes (scripts/hunting-mb.mjs rows), for the season-line rule above ("Archery: <notes>,
    // <dates>"), which translates the season and the notes each as one piece: a piece made only of these words, joined
    // with ", " or "; ".
    (function () {
      var MBW = { Archery: "Arc", Muzzleloader: "Arme à chargement par la bouche", "Youth muzzleloader": "Arme à chargement par la bouche (jeunes)",
          "General (rifle)": "Générale (carabine)", "Shotgun and muzzleloader": "Fusil de chasse et arme à chargement par la bouche", "All equipment": "Toutes les armes",
          "Licence by draw": "Permis par tirage", "Landowner draw": "Tirage des propriétaires", "Spring and fall": "Printemps et automne", "Archery only": "Arc seulement",
          Spring: "Printemps", "Youth spring": "Printemps (jeunes)", Fall: "Automne", Winter: "Hiver", "Manitoba resident youth": "jeunes résidents du Manitoba",
          "Manitoba residents": "résidents du Manitoba", "one bull": "un mâle", "one male": "un mâle", "one elk": "un wapiti", "one antlerless elk": "un wapiti sans bois",
          "one elk or one bull moose": "un wapiti ou un orignal mâle", "one bull in the fall": "un mâle à l'automne", "one elk in December": "un wapiti en décembre",
          "on the licence holder's own land": "sur la terre du titulaire du permis", "excludes CFB Shilo": "sauf la BFC Shilo", "one bearded turkey": "un dindon barbu",
          "one turkey": "un dindon", "one wolf": "un loup", "two wolves": "deux loups", "one coyote": "un coyote", "written landowner permission": "permission écrite du propriétaire",
          "the Whiteshell Game Bird Refuge is closed": "le refuge d'oiseaux de Whiteshell est fermé", "only the part in the RM of Macdonald": "seulement la partie dans la MR de Macdonald",
          "Hecla Island closed": "île Hecla fermée", "an elk archery tag is also needed until Sept 20": "une étiquette de wapiti à l'arc est aussi requise jusqu'au 20 sept.",
          "fall ends Sept 20 here": "l'automne finit le 20 sept. ici", "closed in parts of this GHA": "fermé dans certaines parties de cette zone",
          "not in the Swan-Pelican Provincial Forest": "pas dans la forêt provinciale Swan-Pelican",
          "only west of the Swan-Pelican Provincial Forest and south of Dawson Bay": "seulement à l'ouest de la forêt provinciale Swan-Pelican et au sud de la baie Dawson",
          "the licence is for the fall or the winter season": "le permis est pour la saison d'automne ou d'hiver",
          "only with a draw moose licence for the area": "seulement avec un permis d'orignal par tirage pour la zone",
          "no possession limit": "aucune limite de possession", "an elk draw licence: one elk or one bull moose": "un permis de wapiti par tirage : un wapiti ou un orignal mâle" };
      var esc = function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); };
      var P = "(?:" + Object.keys(MBW).sort(function (a, b) { return b.length - a.length; }).map(esc).join("|") + "|\\d+ (?:daily|possession)|bear zone [ABC]|In game bird zone \\d+|archery " + MONRE + " \\d{1,2} - " + MONRE + " \\d{1,2})";
      var one = function (x) {
        var n = /^(\d+) (daily|possession)$/.exec(x), z = /^bear zone ([ABC])$/.exec(x), g = /^In game bird zone (\d+)$/.exec(x), a = /^archery (.+)$/.exec(x);
        return MBW[x] || (n ? n[1] + (n[2] === "daily" ? " par jour" : " en possession") : z ? "zone d'ours " + z[1] : g ? "Dans la zone d'oiseaux " + g[1] : a ? "à l'arc " + dt(a[1]) : x);
      };
      return [new RegExp("^" + P + "(?:(?:, |; )" + P + ")*$"), function (m) { return m.split("; ").map(function (p) { return MBW[p] || p.split(", ").map(one).join(", "); }).join("; "); }];
    })(),
    [new RegExp("^(.+?): (?:(.+?), )?(" + MONRE + " \\d.*)$"), function (m, w, a, d) { return tt(w) + " : " + (a ? tt(a) + ", " : "") + dt(d); }],
    [new RegExp("^" + MONRE + " \\d.*(?: to | - )" + MONRE + " \\d.*$"), function (m) { return dt(m); }],
    // A season row with no licence type: "Bucks, Sept 10 - Nov 30" (Fable Hunting bug hunt C1, 2026-12-10).
    [new RegExp("^([A-Z][^:]*?), (" + MONRE + " \\d.*)$"), function (m, a, d) { return tt(a) + ", " + dt(d); }],
    // Light and moon: "0 h 10 to 2 h 10, 12 h 40 to 14 h 40" (major feeding times) and "· rises 10 h 01, sets 17 h 15".
    [/^(\d{1,2} h \d{2}) to (\d{1,2} h \d{2})((?:, \d{1,2} h \d{2} to \d{1,2} h \d{2})*)$/, function (m) { return m.replace(/ to /g, " à "); }],
    [/^· rises (.+), sets (.+)$/, "· lever $1, coucher $2"],
    [/^(\S+) (New moon|Waxing crescent|First quarter|Waxing gibbous|Full moon|Waning gibbous|Last quarter|Waning crescent), (\d+)%$/, function (m, i, p, n) { return i + " " + tt(p) + ", " + n + " %"; }],
    [/^(\d+) a day$/, "$1 par jour"],
    [/^(\d+) in all$/, "$1 en tout"],
    [/^(\d+) (?:cm|mm) or more$/, function (m) { return m.replace("or more", "ou plus"); }],
    [/^(.+): (\d+ (?:a day|in all).*)$/, function (m, sp, r) { return tt(sp) + " : " + r.replace(/ a day/, " par jour").replace(/ to /g, " à ").replace(/ in all/, " en tout").replace(/ or more/, " ou plus"); }],
    [/^(\d) of 5$/, "$1 sur 5"],
    [/^This water follows the rules of Zone (.+)\.$/, "Ce plan d'eau suit les règles de la zone $1."],
    [/^From Quebec's fishing regulations \((.+)\)\.$/, "Selon les règlements de pêche du Québec ($1)."],
    [/^From (.+)'s fishing regulations \((.+)\)\.$/, "Selon les règlements de pêche ($1, $2)."],
    [/^gauge (.+)$/, "station $1"],
    [/^zone (.+) map \(PDF\)$/, "carte de la zone $1 (PDF)"],
    [/^Nothing stocked or with a river reading within (\d+ km)\. Move the map or zoom in\.$/, "Rien d'ensemencé ni de station de débit à moins de $1. Déplacez la carte ou zoomez."],
    [/^No new trails here in the last (.+)\. Try a longer time or another area\.$/, function (m, p) { return "Aucun nouveau sentier ici " + lastP(p, "dans") + ". Essayez une période plus longue ou une autre zone."; }],
    // The spot card's band line (winter.js spotAvyHtml), with or without its period; "2,000 m" -> "2 000 m" (French check 2026-12-11)
    [/^(Alpine|Treeline|Below treeline) here \((above ~|below ~)?(.+)\)(\.?)$/, function (m, b, w, h, d) {
      return AVBC[b] + " ici (" + (w === "above ~" ? "au-dessus de ~" : w ? "sous ~" : "") + h.replace(/(\d),(\d{3})/g, "$1 $2").replace(" to ", " à ") + ")" + d; }],
    [/^(\d+) mm of rain in 24 h$/, "$1 mm de pluie en 24 h"],
    [/^Nearest gas ([\d.,]+ km) away\. A tank takes you about (\d+ km) with 20% left\.$/, "Essence la plus proche à $1. Un plein vous mène à environ $2 avec 20 % restant."],
    // Why a download failed, in words (i18n.js tfErrText), inside the app's own "Couldn't load …" lines.
    [/^Couldn't load the radar \((.+)\)\.$/, function (m, x) { return "Impossible de charger le radar (" + tw(x) + ")."; }],
    [/^Couldn't load the smoke forecast \((.+)\)\.$/, function (m, x) { return "Impossible de charger la prévision de fumée (" + tw(x) + ")."; }],
    [/^Couldn't load the smoke forecast here \((.+)\)\.$/, function (m, x) { return "Impossible de charger la prévision de fumée ici (" + tw(x) + ")."; }],
    [/^Couldn't load all the clouds \((.+)\)\.$/, function (m, x) { return "Impossible de charger tous les nuages (" + tw(x) + ")."; }],
    [/^Couldn't load clouds by height \((.+)\)\.$/, function (m, x) { return "Impossible de charger les nuages selon l'altitude (" + tw(x) + ")."; }],
    [/^Couldn't load the heights \((.+)\)\.$/, function (m, x) { return "Impossible de charger les altitudes (" + tw(x) + ")."; }],
    [/^Couldn't load the weather here: (.+)\.$/, function (m, x) { return "Impossible de charger la météo ici : " + tw(x) + "."; }],
    [/^Couldn't load the elevation \((.+)\)\.$/, function (m, x) { return "Impossible de charger l'altitude (" + tw(x) + ")."; }],
    [/^Couldn't load the history \((.+)\)\. Use the “Full history” link instead\.$/, function (m, x) { return "Impossible de charger l'historique (" + tw(x) + "). Utilisez plutôt le lien « Historique complet »."; }],
    [/^Couldn't load this trail \((.+)\)\.$/, function (m, x) { return "Impossible de charger ce sentier (" + tw(x) + ")."; }],
    [/^Couldn't load (.+) \((.+)\)\. Try again in a moment\.$/, function (m, n, x) { return "Impossible de charger " + n + " (" + tw(x) + "). Réessayez dans un moment."; }],
    [/^Couldn't save the ride: (.+)\. Your ride is still kept on this page\.$/, function (m, x) { return "Impossible d'enregistrer la sortie : " + tw(x) + ". Votre sortie reste sur cette page."; }],
    [/^Couldn't read the archive: (.+)\.$/, function (m, x) { return "Impossible de lire l'archive : " + tw(x) + "."; }],
    [/^Couldn't gather your data: (.+)\. Try again in a minute\.$/, function (m, x) { return "Impossible de rassembler vos données : " + tw(x) + ". Réessayez dans une minute."; }],
    [/^Couldn't delete the account: (.+)\. Try again, or write to us from the Support page\.$/, function (m, x) { return "Impossible de supprimer le compte : " + tw(x) + ". Réessayez, ou écrivez-nous depuis la page Aide et soutien."; }],
    [/^(.+)\. Couldn't load all the clouds \((.+)\)\.$/, function (m, a, x) { return tt(a) + ". Impossible de charger tous les nuages (" + tw(x) + ")."; }],
    [/^Imported (\d+) tours?\.$/, function (m, n) { return n + (n === "1" ? " sortie de ski importée." : " sorties de ski importées."); }],
    [/^(\d+) (was|were) already in My tours\.$/, function (m, n) { return n + (n === "1" ? " était déjà dans Mes sorties de ski." : " étaient déjà dans Mes sorties de ski."); }],
    [/^(\d+) tours? · ([\d.]+) km · ([\d,]+) m climbed · (.+) moving$/, function (m, n, d, c, t) { return n + (n === "1" ? " sortie" : " sorties") + " · " + d.replace(".", ",") + " km · " + c.replace(/,/g, " ") + " m de montée · " + t + " en mouvement"; }],
    [/^Couldn't load the weather: (.+)$/, function (m, x) { return "Impossible de charger la météo : " + tw(x); }],
    [/^Couldn't load the weather \((.+)\)\.$/, function (m, x) { return "Impossible de charger la météo (" + tw(x) + ")."; }],
    [/^(\d+) report(?:s)? this week$/, function (m, n) { return n + (n === "1" ? " rapport cette semaine" : " rapports cette semaine"); }],
    [/^latest: (.+)$/, function (m, r) { return "dernier : " + r.replace(/ on /, " sur ").replace(/\((\d+) days? ago\)/, "(il y a $1 j)"); }],
    [/^(Legal light is half an hour before sunrise .+ a traditional guide\.) (.+)$/, function (m, a, b) { return tt(a + " Times on this device's clock.").replace(/ Heures selon l'horloge de cet appareil\.$/, "") + " " + (/^Local time at the spot \((.+)\)\.$/.test(b) ? b.replace(/^Local time at the spot \((.+)\)\.$/, "Heure locale à l'endroit ($1).") : tt(b)); }],
    [/^minor (.+)$/, function (m, t) { return "mineure " + t.replace(/ to /g, " à "); }],
    [/^((?:[A-Z][a-z]+(?: [a-z]+)*)(?: \([^)]*\))?, (?:[A-Z][a-z]+(?: [a-z]+)*(?: \([^)]*\))?, )*[A-Z][a-z]+(?: [a-z]+)* \+\d+(?: more)?)$/, function (m) { return tl(m); }],
    [/^Quebec zone (.+)$/, "Québec, zone $1"],
    [/^([NSEW]{1,3}) (\d+)$/, function (m, d, n) { return d.replace(/W/g, "O") + " " + n; }],
    [/^The nearest is (.+), ([\d.]+) (km|mi) away(?: \((low|moderate|considerable|high|extreme) at its worst today\))?: snow and danger can be very different here\.$/, function (m, n, k, u, r) {
      var RD = { low: "faible", moderate: "modéré", considerable: "considérable", high: "élevé", extreme: "extrême" };
      return "La plus proche est " + n + ", à " + k.replace(".", ",") + " " + u + (r ? " (" + RD[r] + " au pire aujourd'hui)" : "") + " : la neige et le danger peuvent être très différents ici.";
    }],
    [/^(\d+) rider reports? within 40 km in the last (\d+) days(?:, (\d+) with avalanches)?\.$/, function (m, n, d, a) {
      return n + " observation" + (n === "1" ? "" : "s") + " d'usagers à moins de 40 km ces " + d + " derniers jours" + (a ? ", dont " + a + " avec avalanches" : "") + ".";
    }],
    [/^No rider reports within 40 km in the last (\d+) days\.$/, "Aucune observation d'usagers à moins de 40 km ces $1 derniers jours."],
    // Trail name search (index.html refreshHits): the Area picked first, elsewhere only when nothing matched there.
    [/^Nothing named “(.+)” in (.+?)( yet)?\. Found elsewhere in Canada:$/, function (m, q, z, y) { return "Rien nommé « " + q + " » dans " + tt(z) + (y ? " pour l'instant" : "") + ". Trouvé ailleurs au Canada :"; }],
    [/^Nothing named “(.+)” in (.+)\. Found in other areas:$/, function (m, q, z) { return "Rien nommé « " + q + " » dans " + tt(z) + ". Trouvé dans d'autres secteurs :"; }],
    [/^(More trails|Trails) in (.+)$/, function (m, w, z) { return (w === "Trails" ? "Sentiers" : "Autres sentiers") + " dans " + tt(z); }],
    // The status after Forest roads and Wildfires in Layers (index.html layerStatsNow).
    [/^([\d.]+) km (impassable|closed|very rough|rough|good)$/, function (m, n, w) { return n.replace(".", ",") + " km " + { impassable: "impraticables", closed: "fermés", "very rough": "très abîmés", rough: "abîmés", good: "en bon état" }[w]; }],
    [/^(\d+) (out of control|being held|under control|burning)$/, function (m, n, w) { return n + " " + { "out of control": "hors de contrôle", "being held": "contenu" + (n > 1 ? "s" : ""), "under control": "maîtrisé" + (n > 1 ? "s" : ""), burning: "en feu" }[w]; }],
    [/^within (\d+) km$/, "dans un rayon de $1 km"],
    [/^No active fires within (\d+) km$/, "Aucun feu actif dans un rayon de $1 km"],
    // Skiing Safest way, "Why this way": time exposed and how it's weighed (ski-route.js, winter.js safeHtml)
    [/^About (.+) exposed$/, "Environ $1 exposé"],
    [/^of (.+) on the move: (.+)\. Time on or under a slope that could slide is what it keeps short\.$/, function (m, t, rest) { return "sur " + t + " en mouvement : " + rest.replace(/ on 30°\+ slopes/, " sur des pentes de 30°+").replace(/ under steep slopes/, " sous des pentes raides") + ". Le temps passé sur ou sous une pente qui peut partir, c'est ce qu'il garde court."; }],
    [/^in (.+) on the move: no 30°\+ slopes and nothing steep above, as far as the terrain map can see\.$/, "sur $1 en mouvement : aucune pente de 30°+ et rien de raide au-dessus, d'après le modèle de terrain."],
    [/^How it weighs it today, on skins: 1 min on a 30-35° slope counts like (\d+) min on gentle ground, 35-40° like (\d+) min \((\d+) min sidehilling across it\), under a steep slope like (\d+) min\. So it drops to flatter ground, crosses and climbs back when that's less time exposed, even if it's longer\.$/,
      "Comment il pèse le temps aujourd'hui, en peaux : 1 min sur une pente de 30-35° compte comme $1 min en terrain doux, 35-40° comme $2 min ($3 min en traversée à flanc), sous une pente raide comme $4 min. Il descend donc vers du terrain plus plat, traverse et remonte quand on y est moins longtemps exposé, même si c'est plus long."],
    [/^Leaves the usual skin track \((.+)\) before its crux: that track sidehills (.+) on 30°\+ slopes, about (.+) exposed\. This way: (.+?), about (.+?)(?:, for about (.+) more on the move)?\.$/,
      function (m, n, a, b, c, d, e) { return "Quitte la trace habituelle (" + n + ") avant son passage clé : cette trace traverse à flanc " + a + " de pentes de 30°+, environ " + b + " d'exposition. Par ici : " + (c === "none" ? "aucun" : c) + ", environ " + d + (e ? ", pour environ " + e + " de plus en mouvement" : "") + "."; }],
    [/^Today's weather \(at (.+?)\) shows no new snow, (?:wind loading|wind with snow to move), rain or warming to add\.$/, "La météo du jour (à $1) n'ajoute ni neige fraîche, ni transport par le vent, ni pluie, ni réchauffement."],
    [/^Today's weather is in it too \(at (.+?)\): (.+)\.$/, function (m, at, rest) {
      return "La météo du jour compte aussi (à " + at + ") : " + rest
        .replace(/(\d+) cm of new snow in the last day, (\d+) cm in 3 days: every slope counts ([\d.]+)x/, function (m2, a, b, f) { return a + " cm de neige fraîche en 24 h, " + b + " cm en 3 jours : chaque pente compte " + f.replace(".", ",") + "x"; })
        .replace(/wind up to (\d+) km\/h with snow to move: (.+?)-facing slopes in the alpine and at treeline count 1\.5x(?: \(wind slabs\))?/, function (m2, w, a) { return "vent jusqu'à " + w + " km/h avec de la neige à transporter : pentes orientées " + a.replace(/northeast/g, "nord-est").replace(/northwest/g, "nord-ouest").replace(/southeast/g, "sud-est").replace(/southwest/g, "sud-ouest").replace(/north/g, "nord").replace(/south/g, "sud").replace(/east/g, "est").replace(/west/g, "ouest") + " en alpin et à la limite forestière : 1,5x"; })
        .replace(/rain on snow up to about (.+?): 1\.5x below that/, "pluie sur la neige jusqu'à environ $1 : 1,5x en dessous")
        .replace(/warming to (-?\d+)°C at (.+?): sunny slopes count up to 1\.4x/, "réchauffement jusqu'à $1 °C à $2 : pentes ensoleillées jusqu'à 1,4x") + ".";
    }],
    // Frozen ground on MTB trails (index.html frostAt, status.js), 2026-11-19
    [/^Above 0°C at 1 p\.m\. from about (.+)\.$/, function (m, d) { return "Au-dessus de 0 °C à 13 h à partir d'environ " + (d === "tomorrow" ? "demain" : d === "today" ? "aujourd'hui" : tt(d).toLowerCase()) + "."; }],
    // Freeze line by height (index.html loadFreeze), 2026-11-19
    [/^Ground likely frozen above about ([\d,]+) m( now)?$/, function (m, n, w) { return "Sol probablement gelé au-dessus d'environ " + n.replace(/,/g, " ") + " m" + (w ? " maintenant" : ""); }],
    [/^Models: (.+) to ([\d,]+) m$/, function (m, a, b) { return "Modèles : " + a.replace(/,/g, " ").replace("over", "plus de") + " à " + b.replace(/,/g, " ") + " m"; }],
    [/^Models: (.+) to over 3,000 m$/, function (m, a) { return "Modèles : " + a.replace(/,/g, " ") + " à plus de 3 000 m"; }],
    [/^This trail: ([\d,]+) to ([\d,]+) m$/, function (m, a, b) { return "Ce sentier : " + a.replace(/,/g, " ") + " à " + b.replace(/,/g, " ") + " m"; }],
    [/^Ground height of the weather model here: ([\d,]+) m$/, function (m, a) { return "Hauteur du sol du modèle météo ici : " + a.replace(/,/g, " ") + " m"; }],
    [/^(7 a\.m\.|1 p\.m\.) (?:about ([\d,]+) m|(down to the valley)|(none below 3,000 m))$/, function (m, h, n, v, x) { return (h === "7 a.m." ? "7 h" : "13 h") + " " + (n ? "environ " + n.replace(/,/g, " ") + " m" : v ? "jusqu'au fond de la vallée" : "aucun sous 3 000 m"); }],
    [/^Freeze line: the height where the soil reaches 0°C, the middle of (\d) weather models \((.+)\)\. An estimate: shade, sun and snow change it on the ground\.$/, function (m, n, l) { return "Limite de gel : la hauteur où le sol atteint 0 °C, la valeur du milieu de " + n + " modèles météo (" + l.replace(/(\d),(\d)/g, "$1 $2").replace(/over /g, "plus de ") + "). Une estimation : l'ombre, le soleil et la neige la changent sur le terrain."; }],
    [/^(All|\d+ of \d+) trails?: ground likely frozen now \(soil temperature estimate\)$/, function (m, n) { return nSur(n) + " : sol probablement gelé maintenant (estimation de la température du sol)"; }],
    // Second soil model on the trail card (index.html renderWeather), 2026-11-21
    [/^Local ground holds (less|more) water than the weather model's soil \(SoilGrids soil map\), so the number is moved (\d+) (up|down)\. An estimate\.$/, function (m, lm, k, ud) {
      return "Le sol local retient " + (lm === "less" ? "moins" : "plus") + " d'eau que le sol du modèle météo (carte des sols SoilGrids), alors le chiffre est " + (ud === "up" ? "relevé" : "abaissé") + " de " + k + ". Une estimation.";
    }],
    [/^Tuned by (\d+) rider reports? of how the dirt felt(?: around (.+?))?(?:: the soil model reads too (high|low) here, so the number is moved (\d+) (up|down)|: they match the soil model, so no change)\.$/, function (m, n, z, hl, k, ud) {
      return "Ajusté par " + n + " rapport" + (n > 1 ? "s" : "") + " de cyclistes sur l'état de la terre" + (z ? " autour de " + z : "") +
        (hl ? " : le modèle de sol indique trop " + (hl === "high" ? "haut" : "bas") + " ici, alors le chiffre est " + (ud === "up" ? "relevé" : "abaissé") + " de " + k : " : ils concordent avec le modèle de sol, donc aucun changement") + ".";
    }],
    [/^Moved (\d+) (up|down) from rider reports in this region\.$/, function (m, k, ud) { return (ud === "up" ? "Relevé" : "Abaissé") + " de " + k + " selon les rapports des cyclistes de cette région."; }],
    [/^Check: Environment Canada's GEM model reads (.+) here \((\d+), top 10 cm of soil, not tuned by rider reports\)\. An estimate\.$/, function (m, l, n) { return "Vérification : le modèle GEM d'Environnement Canada indique " + tt(l).toLowerCase() + " ici (" + n + ", 10 premiers cm du sol, non ajusté par les rapports des cyclistes). Une estimation."; }],
    // Snow checked against Environment Canada, and trails that may be icy (status.js), 2026-11-20
    [/^(All|\d+ of \d+) trails? likely under snow \(up to about (\d+) cm, (Environment Canada snow analysis|Open-Meteo snow depth), an estimate\)$/, function (m, n, c, f) { return nSur(n) + " probablement sous la neige (jusqu'à environ " + c + " cm, " + (f === "Open-Meteo snow depth" ? "épaisseur de neige Open-Meteo" : "analyse de neige d'Environnement Canada") + ", une estimation)"; }],
    [/^(All|\d+ of \d+) trails?: ground likely froze overnight, so it may be icy in spots \(soil temperature estimate\)$/, function (m, n) { return nSur(n) + " : le sol a probablement gelé pendant la nuit, il peut donc être glacé par endroits (estimation de la température du sol)"; }],
    [/^Snow \((\d+) cm or more, estimate\)$/, "Neige ($1 cm ou plus, estimation)"],
    // The Today card in every sport (today.js), 2026-11-19
    [/^In season today \(from (.+)\): (.+)$/, function (m, f, l) { return "En saison aujourd'hui (selon " + f + ") : " + tl(l); }],
    [/^Nothing in season today \(from (.+)\)$/, "Rien en saison aujourd'hui (selon $1)"],
    [/^New snow (\d+) cm in the last 24 h, (\d+) cm forecast in the next 24 h$/, "Neige fraîche : $1 cm dans les dernières 24 h, $2 cm prévus dans les prochaines 24 h"],
    [/^Bite estimate (\d)\/5(?:: (.+))?$/, function (m, n, w) { return "Activité estimée " + n + "/5" + (w ? " : " + w.split(", ").map(tt).join(", ") : ""); }],
    [/^Rain or snow at the start: (\d+) mm in the last 2 days, (\d+) mm in the next 24 h$/, "Pluie ou neige au départ : $1 mm dans les 2 derniers jours, $2 mm dans les prochaines 24 h"],
    [/^(Wind )?from (N|NE|E|SE|S|SW|W|NW), up to (\d+) km\/h(?:, gusts (\d+))?(?:: your scent drifts (N|NE|E|SE|S|SW|W|NW))?$/, function (m, w, d, v, g, sc) { var o = function (x) { return x.replace(/W/g, "O"); }; return (w ? "Vent du " : "du ") + o(d) + ", jusqu'à " + v + " km/h" + (g ? ", rafales " + g : "") + (sc ? " : votre odeur dérive vers le " + o(sc) : ""); }],
    [/^(\d+) mm of rain or snow$/, "$1 mm de pluie ou de neige"],
    [/^rain or snow (\d+)%$/, "pluie ou neige $1 %"],
    [/^(\d+) cm new snow$/, "$1 cm de neige fraîche"],
    [/^(\d+) km · (\d+)% dirt · season (.+)$/, function (m, k, d, se) { return k + " km · " + d + " % de terre · saison " + se.split("-").map(function (x) { return MON[x] || x; }).join(" à "); }],
    [/^Bite estimate$/, "Activité estimée"],
    [/^Snow on the ground, about (\d+) cm$/, "Neige au sol, environ $1 cm"],
    // Hiking: a trail's closed season, in its source's words (hike.js seasonClosed)
    [/^(The Resort Municipality of Whistler|Alberta Parks|.+?) lists (this trail|its alpine trails, this one included,|.+?) as closed (from (\w+) to (\w+)|from (\w+ \d+) to (\w+ \d+)|at this time of year)$/, function (m, by, what, say, m1, m2, d1, d2) {
      var who = by === "The Resort Municipality of Whistler" ? "La Municipalité de villégiature de Whistler" : by === "The trail's manager" ? "Le gestionnaire du sentier" : by;
      var w = what === "this trail" ? "ce sentier" : what === "its alpine trails, this one included," ? "ses sentiers alpins, dont celui-ci," : what === "the part from Jewell Bay Campground south to Lorette Creek" ? "le tronçon du camping Jewell Bay vers le sud jusqu'au ruisseau Lorette" : what;
      var when = m1 ? "de " + (MON[m1] || m1) + " à " + (MON[m2] || m2) : d1 ? "du " + dt(d1) + " au " + dt(d2) : "à cette période de l'année";
      return who + " indique une fermeture pour " + w + " " + when; }],
    [/^([\d.]+) mm rain or snow \(as water\)$/, "$1 mm de pluie ou de neige (en eau)"],
    // Hiking's Along the way: places with no name on the map, counted on one line (hike.js alongHike)
    [/^(\d+) (huts or shelters|campsites|summits|viewpoints|waterfalls|drinking water points)$/, function (m, n, w) { return n + " " + { "huts or shelters": "refuges ou abris", campsites: "campings", summits: "sommets", viewpoints: "belvédères", waterfalls: "chutes", "drinking water points": "points d'eau potable" }[w]; }],
    // Hiking's Avalanche Canada line (hike.js avyLineOf): which band the top is likely in, an estimate
    [/^The top \(([\d,]+ m)\) is likely (below treeline|at treeline|in the alpine): an estimate of where treeline is here\.$/, function (m, h, b) {
      return "Le sommet (" + h.replace(",", " ") + ") est probablement " + { "below treeline": "sous la limite forestière", "at treeline": "à la limite forestière", "in the alpine": "dans l'alpin" }[b] + " : une estimation de la limite forestière ici."; }],
    // Hiking in French (Hiking review upgrade 8, 2026-12-01): the hike card, Today and the Snow line card (hike.js)
    [/^· up ([\d,]+) m( from the low end| from the start)?$/, function (m, u, f) { return "· montée " + u.replace(",", " ") + " m" + (f === " from the low end" ? " depuis le bas" : f ? " depuis le départ" : ""); }],
    [/^\(4 km\/h plus 1 h for every 500 m up; add breaks\)$/, "(4 km/h plus 1 h par 500 m de montée; ajoutez les pauses)"],
    [/^About (\d+) cm of snow at the top \(([\d,]+) m\) now$/, function (m, c, h) { return "Environ " + c + " cm de neige au sommet (" + h.replace(",", " ") + " m) en ce moment"; }],
    [/^Little or no snow at the top \(([\d,]+) m\)$/, function (m, h) { return "Peu ou pas de neige au sommet (" + h.replace(",", " ") + " m)"; }],
    [/^(\d+) cm of snow coming at the top in the next day$/, "$1 cm de neige prévus au sommet d'ici un jour"],
    [/^Next 24 h up there: (-?\d+) to (-?\d+)°C(, ice likely in the shade)?$/, function (m, a, b, i) { return "Prochaines 24 h là-haut : " + a + " à " + b + " °C" + (i ? ", glace probable à l'ombre" : ""); }],
    [/^(No snow or closures found today|Snow on the trail|Check first) \((\d+)\)$/, function (m, w, n) { return { "No snow or closures found today": "Pas de neige ni de fermeture trouvée aujourd'hui", "Snow on the trail": "Neige sur le sentier", "Check first": "À vérifier d'abord" }[w] + " (" + n + ")"; }],
    [/^top ([\d,\s]+) m$/, function (m, h) { return "sommet " + h.replace(",", " ") + " m"; }],
    [/^(-?\d+)°C up top$/, "$1 °C au sommet"],
    [/^(rain|snow|Rain|Snow) (\d+)%$/, function (m, w, n) { return { rain: "pluie", snow: "neige", Rain: "Pluie", Snow: "Neige" }[w] + " " + n + " %"; }],
    // Hiking bug hunt 2026-12-10: the Now line, the list, place facts and Parks Canada's bulletin dates
    [/^(-?\d+)°C here$/, "$1 °C ici"],
    [/^Sunset (\d.*)$/, "Coucher du soleil $1"],
    [/^(-?\d+) to (-?\d+)°C$/, "$1 à $2 °C"],
    [/^(\d+) hikes? in view$/, function (m, n) { return n + (n === "1" ? " rando" : " randos") + " à l'écran"; }],
    [/^(\d+)\.(\d) km$/, "$1,$2 km"],
    [/^(\d+)(?:\.(\d))? (k?m) of trail$/, function (m, a, b, u) { return a + (b ? "," + b : "") + " " + u + " de sentier"; }],
    [/^(\d+) beds$/, function (m, n) { return n + (n === "1" ? " lit" : " lits"); }],
    [/^(\d+) spots$/, function (m, n) { return n + (n === "1" ? " place" : " places"); }],
    [/^heat: (.+)$/, function (m, x) { return "chauffage : " + tw(x); }],
    [/^Hours: (.+)$/, "Heures : $1"],
    [/^([\d,.\s]+) m (high|drop)$/, function (m, h, w) { return h.replace(",", " ").replace(".", ",") + " m " + (w === "high" ? "d'altitude" : "de chute"); }],
    [/^Parks Canada, posted (.+)$/, function (m, d) { return "Parcs Canada, publié le " + dt(d); }],
    [/^(\d+) cm snow$/, "$1 cm de neige"],
    [/^Here today: (-?\d+) to (-?\d+)°C(.*)$/, function (m, a, b, rest) {
      rest = rest.replace(/, rain (\d+)%/, ", pluie $1 %").replace(/, snow (\d+)%/, ", neige $1 %").replace(/, sunset (\d+ h \d\d)/, ", coucher du soleil $1").replace(/, snow above about ([\d,]+) m/, function (x, h) { return ", neige au-dessus d'environ " + h.replace(",", " ") + " m"; })
        .replace(/, sunset (\d+):(\d\d) ([AaPp])\.? ?[Mm]\.?/, function (x, h, mi, ap) { return ", coucher du soleil " + ((+h % 12) + (/p/i.test(ap) ? 12 : 0)) + " h " + mi; });
      return "Ici aujourd'hui : " + a + " à " + b + " °C" + rest; }],
    [/^Nearest (\d+) hikes within (\d+) km of the middle of the map\. Move the map and tap Today again for another area\.$/, "Les $1 randonnées les plus proches, à moins de $2 km du centre de la carte. Déplacez la carte et touchez Aujourd'hui de nouveau pour un autre secteur."],
    [/^Around the middle of the map \(the valley here is about ([\d,]+) m\)\. The snow line is a model estimate: above it, snow on the trail is likely\. Snow already on the ground can stay well below it into early summer: tap a hike for the snow at its top\. Weather: Open-Meteo\.$/, function (m, h) {
      return "Autour du centre de la carte (la vallée ici est à environ " + h.replace(",", " ") + " m). La limite de neige est une estimation d'un modèle : au-dessus, de la neige sur le sentier est probable. La neige déjà au sol peut rester bien plus bas jusqu'au début de l'été : touchez une randonnée pour la neige à son sommet. Météo : Open-Meteo."; }],
    [/^(No|No other) closures or wildfires reported near it in the parks' and wildfire services' lists\. They post new ones often: check before you go\.$/, function (m, w) { return (w === "No" ? "Aucune fermeture ni aucun feu signalé" : "Aucune autre fermeture ni aucun feu signalé") + " près d'ici dans les listes des parcs et des services des feux de forêt. Ils en publient souvent de nouveaux : vérifiez avant de partir."; }],
    [/^· ((?:dirt|wood|gravel|rock|ground|grass|paved|asphalt|compacted|fine gravel|sand|roots|boardwalk|unpaved|concrete|earth|mud|pebblestone|stone)(?:, (?:dirt|wood|gravel|rock|ground|grass|paved|asphalt|compacted|fine gravel|sand|roots|boardwalk|unpaved|concrete|earth|mud|pebblestone|stone))*)$/, function (m, l) {
      var F = { dirt: "terre", wood: "bois", gravel: "gravier", rock: "roc", ground: "sol naturel", grass: "herbe", paved: "revêtu", asphalt: "asphalte", compacted: "compacté", "fine gravel": "gravier fin", sand: "sable", roots: "racines", boardwalk: "trottoir de bois", unpaved: "non revêtu", concrete: "béton", earth: "terre", mud: "boue", pebblestone: "galets", stone: "pierre" };
      return "· " + l.split(", ").map(function (x) { return F[x] || x; }).join(", "); }],
    // Ask in Hiking (ask.js): the list's heading and the empty answer
    [/^((?:Easy|Moderate|Hard|Expert)(?: or (?:easy|moderate|hard|expert))*)? ?hikes near (.+)$/i, function (m, g, w) { var G = { easy: "faciles", moderate: "modérées", hard: "difficiles", expert: "expertes", or: "ou" }; return "Randonnées " + (g ? g.toLowerCase().split(" ").map(function (x) { return G[x] || x; }).join(" ") + " " : "") + "près de " + (w === "you" ? "vous" : w); }],
    [/^No (.*?)hikes( with that along the way)? found within (\d+) km of (.+) on the map\. Try fewer words, or move the map and ask again\.$/, function (m, g, a, r, w) { var G = { easy: "facile", moderate: "modérée", hard: "difficile", expert: "experte", or: "ou" }; return "Aucune randonnée " + (g ? g.trim().split(" ").map(function (x) { return G[x] || x; }).join(" ") + " " : "") + (a ? "avec cela en chemin " : "") + "trouvée à moins de " + r + " km de " + w + " sur la carte. Essayez avec moins de mots, ou déplacez la carte et redemandez."; }],
    // Hiking's main trail and there and back (hike.js renderHike)
    [/^Along the main trail, ([\d.,]+ k?m) from the start to the far end; side branches not counted\.$/, function (m, d) { return "Sur le sentier principal, " + d.replace(".", ",").replace(/(\d),(\d{3})/, "$1 $2") + " du départ jusqu'au bout ; les embranchements ne sont pas comptés."; }],
    [/^\(([\d.,]+ k?m), up ([\d,]+) m in all\)$/, function (m, d, u) { return "(" + d.replace(".", ",") + ", montée " + u.replace(",", " ") + " m en tout)"; }],
    [/^up ([\d,]+) m$/, function (m, h) { return "montée " + h.replace(",", " ") + " m"; }],
    // A climbing crag's facts (hike.js climbFacts) and Plan approach's name
    [/^(\d+) climbing routes$/, "$1 voies d'escalade"],
    [/^Rock: (.+)$/, function (m, r) { var F = { granite: "granite", limestone: "calcaire", sandstone: "grès", gneiss: "gneiss", quartzite: "quartzite", basalt: "basalte", conglomerate: "conglomérat", dolomite: "dolomie", schist: "schiste", diorite: "diorite", andesite: "andésite", rhyolite: "rhyolite", volcanic: "volcanique", slate: "ardoise", marble: "marbre" }; return "Roche : " + (F[r] || r); }],
    [/^Wall faces (north|north-east|east|south-east|south|south-west|west|north-west)$/, function (m, d) { return "Paroi orientée " + { north: "au nord", "north-east": "au nord-est", east: "à l'est", "south-east": "au sud-est", south: "au sud", "south-west": "au sud-ouest", west: "à l'ouest", "north-west": "au nord-ouest" }[d]; }],
    [/^Approach: (.+)$/, function (m, n) { return "Approche : " + (n === "Climbing area" ? "Site d'escalade" : n); }],
    // Plan a hike's off-trail last stretch and a hike card's way from its start place (hike.js offHtml, linkHtml)
    [/^([\d.,]+ k?m) off trail$/, function (m, d) { return d.replace(".", ",") + " hors sentier"; }],
    [/^Last ([\d.,]+ k?m) off trail(?: \((.+)\))?$/, function (m, d, g) { return "Fin du trajet : " + d.replace(".", ",") + " hors sentier" + (g ? " (" + g.split(", ").map(tw).join(", ") + ")" : ""); }],
    [/^Last ([\d.,]+ k?m): about ([\d.,]+ k?m) off trail(?: \((.+)\))?$/, function (m, d, o, g) { return "Fin du trajet, " + d.replace(".", ",") + " : environ " + o.replace(".", ",") + " hors sentier" + (g ? " (" + g.split(", ").map(tw).join(", ") + ")" : ""); }],
    [/^Last ([\d.,]+ k?m) on paths the route server doesn't use$/, function (m, d) { return "Fin du trajet : " + d.replace(".", ",") + " sur des sentiers que le serveur d'itinéraires n'utilise pas"; }],
    [/^The trails on the map end ([\d.,]+ k?m) from your last point(: estimating the last stretch over the ground…)?$/, function (m, d, e) { return "Les sentiers de la carte s'arrêtent à " + d.replace(".", ",") + " de votre dernier point" + (e ? " : estimation du dernier bout sur le terrain…" : ""); }],
    [/^The trail on the map starts ([\d.,]+ k?m) from (.+?)(: estimating the way between them over the ground…)?$/, function (m, d, n, e) { return "Le sentier de la carte commence à " + d.replace(".", ",") + " " + deOf(n) + (e ? " : estimation du passage entre les deux sur le terrain…" : ""); }],
    [/^About ([\d.,]+ k?m) from (.+) to the trail, (?:all|about ([\d.,]+ k?m)) off trail(?: \((.+)\))?$/, function (m, d, n, o, g) { return "Environ " + d.replace(".", ",") + " " + deOf(n) + " jusqu'au sentier, " + (o ? "environ " + o.replace(".", ",") : "entièrement") + " hors sentier" + (g ? " (" + g.split(", ").map(tw).join(", ") + ")" : ""); }],
    [/^About ([\d.,]+ k?m) from (.+) to the trail, on paths and roads on the map$/, function (m, d, n) { return "Environ " + d.replace(".", ",") + " " + deOf(n) + " jusqu'au sentier, sur des sentiers et chemins de la carte"; }],
    [/^Steepest ground on it about (\d+)°\.$/, "Pente la plus forte sur ce bout : environ $1°."],
    [/^(\d+) creeks on it\.$/, "$1 ruisseaux sur ce bout."],
    [/^Phone battery while recording: (?:about (\d+)%|under 1%) an hour \(estimate from this phone over ([\d.]+) h\)\.$/, function (m, p, h) { return "Pile du téléphone pendant l'enregistrement : " + (p ? "environ " + p + " %" : "moins de 1 %") + " par heure (estimation sur ce téléphone, sur " + h.replace(".", ",") + " h)."; }],
    [/^([1-5]) (Low|Moderate|Considerable|High|Extreme)$/, function (m, n, w) { return n + " " + { Low: "Faible", Moderate: "Modéré", Considerable: "Considérable", High: "Élevé", Extreme: "Extrême" }[w]; }],
    // Plan a route steps while the route is checked (moto.js buildRoute, 2026-12-08).
    [/^Found a way of ([\d.,]+) km: checking closures, gates and road reports along it…$/, "Trajet trouvé de $1 km : vérification des fermetures, barrières et signalements le long du trajet…"],
    [/^Going around (a closure|(\d+) closures): checking the new way…$/, function (m, a, n) { return "Contournement " + (n ? "de " + n + " fermetures" : "d'une fermeture") + " : vérification du nouveau trajet…"; }],
    // ADV rider road reports (road-reports.js label): "Rider report: Locked gate, 3 days ago (Dec 4), Duffey Lake Rd. Reported by riders, may be out of date."
    [/^Rider report: (Locked gate|Washout|Snow on the road|Trees down), (today|yesterday|(\d+) days ago) \((.+?)\)(?:, (.+?))?\. Reported by riders, may be out of date\.?$/, function (m, k, a, d, w, r) {
      return "Signalement de motocycliste : " + tw(k) + ", " + (a === "today" ? "aujourd'hui" : a === "yesterday" ? "hier" : "il y a " + d + " jours") + " (" + dt(w) + ")" + (r ? ", " + r : "") + ". Signalé par des motocyclistes, peut ne plus être à jour" + (/\.$/.test(m) ? "." : ""); }],
    // Road report sites (road-reports.js, 2026-12-08): "Latest from ISurvivedTheHurley.com", "Posted Dec 4, 2026", and the
    // closure check's line "Hurley River FSR (...), latest post on ISurvivedTheHurley.com (Dec 4, 2026): “...” May be out of date."
    [/^Latest from (.+)$/, "Dernières nouvelles du site $1"],
    [/^Road reports on (.+)$/, "Rapports de route sur $1"],
    [/^Posted (.+)$/, function (m, d) { return "Publié le " + dt(d); }],
    [/^No post there in the last (\d+) days\.$/, "Aucune publication dans les $1 derniers jours."],
    [/^(.+?), latest post on (.+?) \((.+?)\): (“[\s\S]*”) May be out of date\.?$/, function (m, n, src, d, q) { return tt(n) + ", dernière publication sur " + src + " (" + dt(d) + ") : " + q + " Peut ne plus être à jour" + (/\.$/.test(m) ? "." : ""); }],
    [/^(\d+) reports waiting for signal to post\.$/, "$1 signalements attendent du réseau pour être publiés."],
    [/^(\d+) more rider road reports on this route: see the map\.$/, "$1 autres signalements de motocyclistes sur ce parcours : voyez la carte."],
    // ADV review 2026-12-08: a route's card outside its months, and Ride it's list head in Adventure moto.
    [/^Outside this route's usual season \((.+?)\)\.$/, function (m, a) { return "Hors de la saison habituelle de ce parcours (" + tt(a) + ")."; }],   // months in French (ADV bug hunt K7)
    [/^Road (\d+) of (\d+)$/, "Route $1 sur $2"],
    // ADV review 2026-12-08: the planned route card (moto.js renderRoute, closuresHtml).
    [/^Forest road ([A-Z0-9][A-Z0-9 .-]*): (.+)$/, function (m, n, st) { return "Chemin forestier " + n + " : " + tt(st); }],
    [/^On: rings after (\d+) minutes without moving$/, "Activée : sonne après $1 minutes sans bouger"],
    [/^Post “(.+?)” at this spot\? Other riders see it, and routes planned with Today's road conditions on go around it for 7 days\.$/, function (m, k) { return "Publier « " + tt(k) + " » à cet endroit? Les autres motocyclistes le voient, et les itinéraires planifiés avec Conditions routières du jour activé le contournent pendant 7 jours."; }],
    // Skiing's trailhead notes (road-reports.js, set "ski", 2026-12-10).
    [/^(\d+) notes waiting for signal to post\.$/, "$1 notes attendent du réseau pour être publiées."],
    [/^Post “(.+?)” at this spot\? Everyone sees it for up to (\d+) days?\.$/, function (m, k, d) { return "Publier « " + tt(k) + " » à cet endroit? Tout le monde la voit pendant " + d + (d === "1" ? " jour" : " jours") + " au plus."; }],
    [/^Post “(.+?)” at this spot\? Other riders see it for up to (\d+) days\.$/, function (m, k, d) { return "Publier « " + tt(k) + " » à cet endroit? Les autres motocyclistes le voient pendant " + d + " jours au plus."; }],
    // The check-in alarm (moto.js openSafe, ring, phoneSafe).
    [/^You haven't moved for (\d+) minutes\. Open Trail Finder to answer or to text your contact\.$/, "Vous n'avez pas bougé depuis $1 minutes. Ouvrez Trail Finder pour répondre ou pour texter votre contact."],
    [/^You haven't moved for (\d+) minutes\.$/, "Vous n'avez pas bougé depuis $1 minutes."],
    [/^(\d+) minutes without moving$/, "$1 minutes sans bouger"],
    [/^In the app, this phone also shows a notification with its sound when the time runs out, with the screen locked too, if notifications are allowed for Trail Finder( \(they are off in this phone's settings now\)| \(not allowed yet: the phone asks when you tap the button below\))?\. The text to your contact is prepared only once you open the app\. Phones can delay or silence notifications \(Focus, battery saving\), so it may not ring\. For a crash far from signal, (.+)$/, function (m, off, rest) { return "Dans l'appli, ce téléphone affiche aussi une notification avec son quand le délai est écoulé, même avec l'écran verrouillé, si les notifications sont autorisées pour Trail Finder" + (!off ? "" : /not allowed yet/.test(off) ? " (pas encore autorisées : le téléphone le demande quand vous touchez le bouton ci-dessous)" : " (elles sont désactivées dans les réglages de ce téléphone en ce moment)") + ". Le texto à votre contact n'est préparé qu'une fois l'appli ouverte. Les téléphones peuvent retarder ou couper les notifications (Concentration, économie d'énergie), alors elle peut ne pas sonner. Pour un accident loin du réseau, " + rest; }],
    [/^Route points \((\d+)\)$/, "Points de l'itinéraire ($1)"],
    [/^Turns \((\d+)\)$/, "Virages ($1)"],
    [/^Camping near the end \((\d+)\)$/, "Camping près de l'arrivée ($1)"],
    [/^Show point ([A-Z0-9]+)$/, "Afficher le point $1"],
    [/^(Paved|Good gravel|Rough gravel or two-track|Rough two-track|Very rough) ([\d.,]+ k?m)$/, function (m, g, d) { return tt(g) + " " + d; }],
    [/^Grade (\d): ([\d.,]+ k?m)$/, "Cote $1 : $2"],
    [/^([\d.,]+ k?m) from the end$/, "à $1 de l'arrivée"],
    [/^Every road on it is within (your|a) (.+)'s grade, from the map's surface data\.$/, function (m, w, b) { return "Toutes les routes de l'itinéraire sont dans la cote " + (w === "your" ? "de votre " : "d'une ") + b + ", selon les données de surface de la carte."; }],
    [/^Mapped gas stations are at most (.+?) apart \((?:your estimated range|estimated range of a (.+?)): (\d+) km with 20% left\)\. (\d+) stations? on the way\.$/, function (m, d, b, r, n) { return "Les stations-service cartographiées sont à " + d + " au plus l'une de l'autre (" + (b ? "autonomie estimée d'une " + b : "votre autonomie estimée") + " : " + r + " km avec 20 % en réserve). " + n + " station" + (n > 1 ? "s" : "") + " en chemin."; }],
    [/^For (your|a) (.+?) \(rides grade (\d) well\)(: no bike is set up yet, so these numbers are for a typical one)?\.(?: (.+))?$/, function (m, w, b, g, no, rest) { return "Pour " + (w === "your" ? "votre " : "une ") + b + " (roule bien la cote " + g + ")" + (no ? " : aucune moto n'est encore configurée, alors ces chiffres sont ceux d'une moto typique" : "") + "." + (rest ? " " + tt(rest) : ""); }],
    [/^(Checked with what is saved on this phone \(no signal\)|Checked): forest road status and gates \(BC and Alberta from the government and OpenStreetMap, the rest of Canada from OpenStreetMap\), motor vehicle closures, reserves, wildfire closures and evacuations, and every province's 511 \(highway closures, washouts, bridges out, incidents, roadwork, winter road conditions\), checked again every 10 minutes while this route is open(?: \(last (.+?)\))?\.(?: (Gates and washouts change faster than any map\.))?$/, function (m, c, at, g) { return (c === "Checked" ? "Vérifié" : "Vérifié avec ce qui est enregistré sur ce téléphone (pas de réseau)") + " : état des chemins forestiers et barrières (C.-B. et Alberta selon le gouvernement et OpenStreetMap, le reste du Canada selon OpenStreetMap), fermetures aux véhicules à moteur, réserves, fermetures et évacuations pour feux de forêt, et le 511 de chaque province (fermetures de routes, affouillements, ponts emportés, incidents, travaux, conditions routières hivernales), vérifié de nouveau toutes les 10 minutes tant que cet itinéraire est ouvert" + (at ? " (dernière fois à " + at + ")" : "") + "." + (g ? " Les barrières et les affouillements changent plus vite que n'importe quelle carte." : ""); }],
    // Before the catch-all below: prime loam's and Find's trail list (index.html loadPrime, boxes), French check 2026-12-11
    [/^Couldn't load the trail list for (.+?)\.( Reload the page and try again\.)?$/, function (m, z, r) { return "Impossible de charger la liste des sentiers de " + z.replace(/ and /g, " et ") + "." + (r ? " Rechargez la page et réessayez." : ""); }],
    [/^Couldn't load (.+)$/, function (m, x) { return "Impossible de charger : " + x.split(", ").map(tt).join(", "); }],
    // After "Impossible de charger : …" (its own colon): a new sentence, not a second colon (ADV review pass 2, 2026-12-10)
    [/^: try again with signal\. Gates and washouts change faster than any map\.$/, ". Réessayez avec du réseau. Les barrières et les affouillements changent plus vite que n'importe quelle carte."],
    [/^Delete (.+)\?$/, function (m, x) { return "Supprimer " + tt(x) + " ?"; }],
    [/^Remove point (S|E|\d+)\?$/, "Retirer le point $1 ?"],
    [/^Measuring the roads to (\d+) stops: (\d+)%$/, "Mesure des routes vers $1 arrêts : $2 %"],
    [/^Trying loop (\d+)…$/, "Essai de la boucle $1…"],
    // Prime loam while the readings come in (index.html, MTB review 2026-12-09)
    [/^Checking the Loam index of (\d+) trails…( Below: the (\d+) trails? closest to prime so far\.)?$/, function (m, n, x, k) { return "Vérification de l'indice Loam de " + n + " sentiers…" + (x ? (k === "1" ? " Ci-dessous : le sentier le plus proche du loam parfait jusqu'ici." : " Ci-dessous : les " + k + " sentiers les plus proches du loam parfait jusqu'ici.") : ""); }],
    // Loops left out today (loops.js, MTB review 2026-12-09)
    [/^Left out: (\d+) trails? likely under snow now \(estimate\)\.$/, function (m, n) { return (n === "1" ? "Laissé de côté : 1 sentier" : "Laissés de côté : " + n + " sentiers") + " probablement sous la neige en ce moment (estimation)."; }],
    [/^Left out, (closed for the winter \(RMOW\)|closed on the map|closed \(Alberta Parks\)|closed \(Parks Canada\)): (.+?)( and (\d+) more)?\.$/, function (m, r, l, x, n) { var pl = x || l.indexOf(", ") >= 0 ? "s" : ""; return "Laissé" + pl + " de côté, " + (r === "closed on the map" ? "fermé" + pl + " sur la carte" : /RMOW/.test(r) ? "fermé" + pl + " pour l'hiver (RMOW)" : r.replace("closed", "fermé" + pl)) + " : " + l + (x ? " et " + n + " autres" : "") + "."; }],
    [/^Most rated trails around (.+) are closed or likely under snow now \(estimate\), so no loop is suggested today\.$/, "La plupart des sentiers cotés autour de $1 sont fermés ou probablement sous la neige en ce moment (estimation), alors aucune boucle n'est suggérée aujourd'hui."],
    [/^(1 part|\d+ parts) of the area couldn't be checked for brand-new trails \(OpenStreetMap was busy\)\. Showing saved results\.$/, function (m, p) { return (p === "1 part" ? "1 partie" : p.replace("parts", "parties")) + " de la zone n'a pas pu être vérifiée pour les tout nouveaux sentiers (OpenStreetMap était occupé). Résultats enregistrés affichés."; }],
    [/^No mapped trailhead within ([\d.]+) km or parking within ([\d.]+) km\.$/, function (m, a, b) { return "Aucun départ de sentier cartographié à moins de " + a.replace(".", ",") + " km ni stationnement à moins de " + b.replace(".", ",") + " km."; }],
    // Where to ride today's grey line on the MTB Trails page (index.html mtbNowSub, MTB review U2)
    [/^Loam here: (.+) \((\d+), estimate\)$/, function (m, x, n) { return "Loam ici : " + tt(x) + " (" + n + ", estimation)"; }],
    [/^Riding areas nearest (you|the middle of the map \(location not shared\)), within (\d+) km\.$/, function (m, w, n) { return "Secteurs de vélo les plus près " + (w === "you" ? "de vous" : "du centre de la carte (position non partagée)") + ", dans un rayon de " + n + " km."; }],
    // My rides' own yes/no box (ride.html sure(), MTB review 2026-12-09)
    [/^Delete “(.+)”\? This can't be undone\.$/, "Supprimer « $1 »? C'est irréversible."],
    [/^Discard this (ride|tour|hunt|fishing day|adventure ride|hike)\? It won't be saved\.$/, function (m, k) { var f = { ride: "cette sortie", tour: "cette sortie de ski", hunt: "cette chasse", "fishing day": "cette sortie de pêche", "adventure ride": "cette sortie d'aventure", hike: "cette randonnée" }[k]; return "Jeter " + f + "? Elle ne sera pas enregistrée."; }],
    [/^Closest so far: (.+)\. Trying loop (\d+) for one nearer to (.+)…$/, "La plus proche jusqu'ici : $1. Essai de la boucle $2 pour s'approcher de $3…"],
    [/^up to grade (\d), (.+?)(?:; grade (\d) is hard, more is too hard)?\.$/, function (m, g, w, h) { return "jusqu'à la cote " + g + ", " + tt(w.charAt(0).toUpperCase() + w.slice(1)).toLowerCase() + (h ? "; la cote " + h + " est difficile, au-delà c'est trop difficile" : "") + "."; }],
    [/^about ([\d,.\s]+) km a tank; routes warn when gas is more than ([\d,.\s]+) km apart\.$/, "environ $1 km par plein; les itinéraires avertissent quand l'essence est à plus de $2 km."],    // Last: a turn's words (turnFr above), shown in a route's turn list and the turn on top of the map.
    // An uphill route's label on the map when its status is old (uphill.js label, Skiing bug hunt 2026-12-10)
    [/^(.+) \(not updated since (.+)\)$/, function (m, x, d) { return tt(x) + " (pas mis à jour depuis le " + tt(d) + ")"; }],
    // French leftovers 2026-12-11: texts that still showed English in French mode (packing lists, trip cards, offline maps,
    // radar and smoke lines, hike cards, ADV routes, MTB titles and the avalanche spot card). Numbers may come with spaces
    // ("1 054 m", the phone's own number format), so these take spaces as well as commas.
    [/^Take (.+) off the list$/, function (m, x) { return "Retirer « " + tt(x) + " » de la liste"; }],
    [/^(\d+) of (\d+) packed$/, "$1 sur $2 dans le sac"],
    [/^(.+?)( for each person who fishes)?: on your phone or printed$/, function (m, n, e) { return tt(n) + (e ? " pour chaque personne qui pêche" : "") + " : sur votre téléphone ou imprimé"; }],
    [/^Warm layer, toque and gloves: down to (-?\d+)°C$/, "Couche chaude, tuque et gants : jusqu'à $1 °C"],
    [/^Warm layers, toque and gloves: down to (-?\d+)°C at camp$/, "Couches chaudes, tuque et gants : jusqu'à $1 °C au camp"],
    [/^Warm layer, toque and gloves for camp: down to (-?\d+)°C$/, "Couche chaude, tuque et gants pour le camp : jusqu'à $1 °C"],
    [/^Tent heater: down to (-?\d+)°C at camp$/, "Chauffage de tente : jusqu'à $1 °C au camp"],
    [/^Life jacket or PFD for each person on board \((\d+)\)$/, "Gilet de sauvetage ou VFI pour chaque personne à bord ($1)"],
    [/^Launch fee or pass for (.+), if it has one$/, "Frais ou laissez-passer de mise à l'eau pour $1, s'il y en a"],
    [/^For a lodge, a campsite, a boat rental or a guide(?: near (.+))?: keep the confirmation here\.$/, function (m, n) { return "Pour une pourvoirie, un camping, une location de bateau ou un guide" + (n ? (/^[AEIOUÉÈÎaeiou]/.test(n) ? " près d'" : " près de ") + n : "") + " : gardez la confirmation ici."; }],
    [/^Saves (.+), and keeps this forecast, for no signal\. The trip stays on this phone\.$/, function (m, x) { return "Enregistre " + tt(x) + ", et garde cette prévision, pour quand il n'y a pas de réseau. Le voyage reste sur ce téléphone."; }],
    [/^From the day before the trip, each time you open the app with signal, (.+) update by themselves\. The app can't do it while it's closed: the reminder is a calendar alert the evening before that tells you to open it\.$/, function (m, x) {
      return "À partir de la veille du voyage, chaque fois que vous ouvrez l'appli avec du réseau, ces éléments se mettent à jour automatiquement : " + tt(x) + ". L'appli ne peut pas le faire quand elle est fermée : le rappel est une alerte de calendrier la veille au soir qui vous dit de l'ouvrir."; }],
    // Offline maps (offline.js): the card's first line, the size estimate and the storage line
    [/^Save the area on screen, or pick a square on the map, to use (.+) with no signal\. With no signal, each saved area shows as a green dashed square on the map\.( Inside it the 3D map keeps last winter's photos, like online; the flat map uses the Sharp outdoor style\.| The map uses the Sharp outdoor style there\. Saved on Satellite, it also keeps our own summer satellite photos \(Esri's photos can't be saved\)\.)?$/, function (m, w, e) {
      return "Enregistrez la zone à l'écran, ou choisissez un carré sur la carte, pour utiliser " + tt(w) + " sans réseau. Sans réseau, chaque zone enregistrée s'affiche en carré pointillé vert sur la carte." +
        (!e ? "" : /Inside/.test(e) ? " À l'intérieur, la carte 3D garde les photos de l'hiver dernier, comme en ligne; la carte plane utilise le style Plein air net." : " La carte y utilise le style Plein air net. Enregistrée sur Satellite, elle garde aussi nos propres photos satellite d'été (les photos d'Esri ne peuvent pas être enregistrées)."); }],
    [/^About (under 1 MB|[\d.,]+ [MG]B): ([\d\s  ,]+) map tiles([\s\S]*)$/, function (m, a, n, rest) { return (a === "under 1 MB" ? "Moins de 1 Mo" : "Environ " + mbF(a)) + " : " + n.replace(/,/g, " ") + " tuiles de carte" + offRest(rest); }],
    [/^This site is using (under 1 MB|[\d.,]+ [MG]B) of the (under 1 MB|[\d.,]+ [MG]B) your browser allows it\.$/, function (m, a, b) { return "Ce site utilise " + mbF(a) + " des " + mbF(b) + " que votre navigateur lui permet."; }],
    [/^The app is using (under 1 MB|[\d.,]+ [MG]B) of about (under 1 MB|[\d.,]+ [MG]B) the phone lets it use \(the phone's estimate\)\.$/, function (m, a, b) { return "L'appli utilise " + mbF(a) + " sur environ " + mbF(b) + " que le téléphone lui permet (estimation du téléphone)."; }],
    // Fishing notifications, What's new, radar and smoke at the map centre, the photo finder, titled land
    [/^\(within (\d+) km of where the map is now\)$/, "(à moins de $1 km de l'endroit où se trouve la carte)"],
    [/^\(within (\d+) km of the spot you picked; saving again moves it to where the map is now\)$/, "(à moins de $1 km de l'endroit choisi; enregistrer de nouveau le déplace là où se trouve la carte)"],
    [/^and (\d+) more in More › What's new$/, function (m, n) { return "et " + n + (n === "1" ? " autre" : " autres") + " dans Plus › Quoi de neuf"; }],
    [/^Map centre (now \(radar (?:a minute ago|\d+ min ago)\)|at .+?): (no rain on the radar|light rain|moderate rain|heavy rain|very heavy rain|no snow on the radar|light snow|moderate snow|heavy snow|very heavy snow)(?:, ([\d.]+) (mm\/h|cm\/h))?\.( Could be snow up high: try Snow\.)?( Tap (?:Snow|Rain) to see it on the map\.)?$/, function (m, w, r, v, u, sn, tap) {
      var when = /^now/.test(w) ? "maintenant (radar " + (/a minute/.test(w) ? "il y a une minute" : "il y a " + /(\d+) min/.exec(w)[1] + " min") + ")" : "à " + clockFr(w.slice(3));
      return "Centre de la carte " + when + " : " + (r === "light snow" ? "neige faible" : tw(r)) + (v ? ", " + v.replace(".", ",") + " " + u : "") + "." + (sn ? " Il pourrait neiger en altitude : essayez Neige." : "") + (tap ? (/Snow/.test(tap) ? " Touchez Neige pour la voir sur la carte." : " Touchez Pluie pour la voir sur la carte.") : ""); }],
    [/^Map centre (now \(radar (?:a minute ago|\d+ min ago)\)|at .+?): no radar here \(too far from a radar station\), or nothing falling\.$/, function (m, w) {
      var when = /^now/.test(w) ? "maintenant (radar " + (/a minute/.test(w) ? "il y a une minute" : "il y a " + /(\d+) min/.exec(w)[1] + " min") + ")" : "à " + clockFr(w.slice(3));
      return "Centre de la carte " + when + " : pas de radar ici (trop loin d'une station radar), ou rien ne tombe."; }],
    // The radar's forecast frames (radar.js fcHere): "Forecast, Today 3 pm to 6 pm, map centre: 0.4 mm rain, 2 cm snow."
    [/^Forecast, (?:Next 3 days, to (.+?)|(.+?) to (.+?)), map centre: (.+?)\.( Tap (?:Snow|Rain) to see it on the map\.)?$/, function (m, end, a, b, w, tap) {
      var bits = w === "little or no rain or snow" ? "peu ou pas de pluie ni de neige" : w.split(", ").map(function (x) { var q = /^([\d.]+) (mm|cm) (rain|snow)$/.exec(x); return q ? q[1].replace(".", ",") + " " + q[2] + (q[3] === "rain" ? " de pluie" : " de neige") : null; });
      if (Array.isArray(bits)) { if (bits.indexOf(null) >= 0) return m; bits = bits.join(", "); }
      return "Prévision, " + (end ? "3 prochains jours, jusqu'à " + clockFr(end) : clockFr(a) + " à " + clockFr(b)) + ", centre de la carte : " + bits + "." + (tap ? (/Snow/.test(tap) ? " Touchez Neige pour la voir sur la carte." : " Touchez Pluie pour la voir sur la carte.") : ""); }],
    [/^Wildfire smoke at the map centre: (very little smoke|a little smoke \(low risk\)|smoky \(moderate risk\)|very smoky \(high risk\)|thick smoke \(very high risk\)), (under 1|\d+) µg\/m³( \(AQHI\+ \d+\))?\.( Health Canada's advice: [^.]+\.)?(?: (.+))?$/, function (m, w, n, q, adv, note) {
      return "Fumée des feux au centre de la carte : " + tw(w) + ", " + (n === "under 1" ? "moins de 1" : n) + " µg/m³" + (q ? q.replace("AQHI+", "CAS+") : "") + "." + (adv ? " " + tt(adv.trim()) : "") + (note ? " " + tt(note) : ""); }],
    [/^Finding the photos taken here… (\d+) so far$/, "Recherche des photos prises ici… $1 jusqu'ici"],
    [/^ParcelMap BC lists this titled parcel's owner as (.+)\. Ask the owner before you hunt, camp or ride off the road here\.$/, function (m, o) {
      var O = { "local government": "une administration locale", private: "un propriétaire privé", federal: "le gouvernement fédéral", provincial: "le gouvernement provincial", municipal: "une municipalité", "crown agency": "un organisme de la Couronne", "first nation": "une Première Nation", "mixed ownership": "plusieurs types de propriétaires", unclassified: "non classé", "not given": "non indiqué", none: "aucun", "untitled provincial": "provincial sans titre", "untitled federal": "fédéral sans titre" };
      return "ParcelMap BC indique comme propriétaire de cette parcelle titrée : " + (O[o] || tt(o)) + ". Demandez au propriétaire avant de chasser, camper ou rouler hors route ici."; }],
    // Hiking cards (hike.js): the grade note, the height profile, snow at the top, and a time from the trail's source
    [/^(.+) \(the hardest part\)$/, function (m, x) { return tt(x) + " (la partie la plus difficile)"; }],
    [/^Height profile: (\d+) to (\d+) (m|ft)$/, "Profil d'altitude : $1 à $2 $3"],
    [/^About (\d+) cm of snow at the top \(([\d\s  ,.]+ (?:m|ft))\) now$/, function (m, c, h) { return "Environ " + c + " cm de neige au sommet (" + h.replace(/,/g, " ") + ") en ce moment"; }],
    [/^Little or no snow at the top \(([\d\s  ,.]+ (?:m|ft))\)$/, function (m, h) { return "Peu ou pas de neige au sommet (" + h.replace(/,/g, " ") + ")"; }],
    // A time from the trail's source, then its own words: only when the rest has French too, never half and half.
    [/^About (\d+) (min|hours?), ([\d\s,]+) m of climbing\.(?: ([\s\S]+))?$/, function (m, n, u, c, rest) { var r = rest ? tt(rest) : ""; return rest && r === rest ? m : "Environ " + n + " " + (u === "min" ? "min" : n === "1" ? "heure" : "heures") + ", " + c.replace(/,/g, " ") + " m de montée." + (rest ? " " + r : ""); }],
    // The plan's snow at the top (hike.js plan card), without the height
    [/^About (\d+) cm of snow at the top now$/, "Environ $1 cm de neige au sommet en ce moment"],
    [/^(\d+) cm of snow coming at the top$/, "$1 cm de neige prévus au sommet"],
    // Hunting, ADV routes, MTB titles
    [/^(.+): (\d+) webcams$/, "$1 : $2 webcams"],
    [/^([\d\s\u00a0\u202f,]+) people an hour$/, function (m, n) { return n.replace(/,/g, " ") + " personnes à l'heure"; }],
    [/^Limited entry hunts in (.+): (\d+)$/, "Chasses à tirage en $1 : $2"],
    [/^(\d+) of (\d+) routes$/, function (m, a, b) { return a + (a === "0" || a === "1" ? " itinéraire sur " : " itinéraires sur ") + b; }],
    [/^The grade is for the roughest part, coloured for (your|a) (.+)\. Distance is from (you|the map's centre) to the start\.$/, function (m, w, b, f) {
      var n = b === "Street or touring" ? "moto de route ou de tourisme" : tt(b); if (n !== b) n = n.charAt(0).toLowerCase() + n.slice(1);
      return "La cote est celle de la partie la plus difficile, en couleur pour " + (w === "your" ? "votre " : "une ") + n + ". La distance est mesurée " + (f === "you" ? "de vous" : "du centre de la carte") + " jusqu'au départ."; }],
    [/^About (\d+) cm of snow likely on the ground here \((Environment Canada snow analysis|Open-Meteo snow depth), an estimate\)$/, function (m, c, s) { return "Environ " + c + " cm de neige probablement au sol ici (" + (/^Env/.test(s) ? "analyse de neige d'Environnement Canada" : "épaisseur de neige Open-Meteo") + ", une estimation)"; }],
    [/^Loam moisture index now: (.+) \((.+)\)$/, function (m, a, b) { return "Indice d'humidité du loam maintenant : " + tt(a) + " (" + tt(b) + ")"; }],
    [/^Loam moisture index (\d+) out of 100$/, "Indice d'humidité du loam : $1 sur 100"],
    [/^Loam moisture index at 1 p\.m\.$/, "Indice d'humidité du loam à 13 h"],
    [/^No (official |unofficial )trails in (.+?) are likely in prime loam right now\. Turn off “(?:Official|Unofficial) only” to see the others\.$/, function (m, o, w) {
      return "Aucun sentier " + (o === "official " ? "officiel" : "non officiel") + " dans " + whereFr(w) + " n'est probablement en loam parfait en ce moment. Désactivez « " + (o === "official " ? "Officiels seulement" : "Non officiels seulement") + " » pour voir les autres."; }],
    [/^Still loading the trail list for (.+?) from OpenStreetMap(?: \(busy, asking again in (\d+) s\))?…$/, function (m, z, w) { return "Chargement de la liste des sentiers de " + z + " depuis OpenStreetMap" + (w ? " (occupé, nouvel essai dans " + w + " s)" : "") + "…"; }],
    [/^(No trails|\d+ (?:[a-z]+ )?trails?) in (.+?) (?:is|are) likely in prime loam right now \(Loam index estimate(, 40 to 59)?\)\.([\s\S]*)$/, function (m, n, w, r, rest) { return primeFr(n, w, r, rest); }],
    [/^Yes: (.+)\.$/, function (m, x) { var bp = /^bike park trail run by (.+)$/.exec(x), f = officialFr(x) || (bp ? "sentier de parc de vélo géré par " + bp[1] : tt(x)); return f !== x ? "Oui : " + f + "." : m; }],
    [/^(listed by .+|official trail.*, listed by .+)$/, function (m, x) { return officialFr(x) || m; }],
    [/^listed for bikes by (.+)$/, function (m, s) { return "listé pour les vélos par " + srcFr(s); }],
    [/^Directions to the (.+)$/, function (m, p) {
      var P = { trailhead: "le départ de sentier", parking: "le stationnement", "bc recreation site or trail": "le site ou sentier récréatif de la C.-B.", "drinking water": "l'eau potable", toilets: "les toilettes", "bike repair station": "la station de réparation de vélo", shelter: "l'abri" };
      return P[p] ? "Itinéraire vers " + P[p] : m; }],
    // Skiing (winter.js, slackcountry.js): avalanche weather, the spot card's headings and wind, snow station change
    [/^(Snow|Weather) at ([\d\s  ,.]+ (?:m|ft))$/, function (m, w, h) { return (w === "Snow" ? "Neige à " : "Météo à ") + h.replace(/,/g, " "); }],
    [/^Weather at the top \(([\d\s  ,.]+ (?:m|ft))\)$/, function (m, h) { return "Météo au sommet (" + h.replace(/,/g, " ") + ")"; }],
    [/^(· )?wind (\d+ (?:km\/h|mph)) from the (N|NE|E|SE|S|SW|W|NW)$/, function (m, d, v, c) { return (d || "") + "vent " + v + " " + duDir(c); }],
    [/^3 days ([+\-−]?[\d.,]+ (?:cm|in)|–)$/, function (m, v) { return "3 jours " + v.replace(/(\d)\.(\d)/, "$1,$2"); }],
    [/^(.+): slackcountry, outside ski patrol$/, "$1 : slackcountry, hors de la patrouille de ski"],
    // The avalanche spot card (winter.js spotAvyHtml): Avalanche Canada's own French words (Faible, Modéré, Considérable,
    // Élevé, Extrême; en alpin, à la limite forestière, sous la limite forestière; terrain simple, exigeant, complexe). The
    // rating is never changed, only put in French.
    [/^(.+?): (Low|Moderate|Considerable|High|Extreme) (in the alpine|in the treeline|below treeline) × (Simple|Challenging|Complex) terrain( \(estimate\))?$/, function (m, d, r, b, c, e) {
      return tt(d) + " : " + AVR[r] + " " + AVIN[b] + " × terrain " + { Simple: "simple", Challenging: "exigeant", Complex: "complexe" }[c] + (e ? " (estimation)" : ""); }],
    [/^, ((?:Avalanche Canada|Avalanche Québec|Parks Canada|Kananaskis|the Japan Avalanche Network)'s) (alpine|treeline|below treeline) rating: (\d+)° (north|northeast|east|southeast|south|southwest|west|northwest)-facing, (striped because it faces a direction in (?:today's|this bulletin's) problems|not a direction in (?:today's|this bulletin's) problems|no problems listed in this band)\.$/, function (m, w, b, d, a, x) {
      return ", indice de danger " + avOf(w) + " " + { alpine: "en alpin", treeline: "à la limite forestière", "below treeline": "sous la limite forestière" }[b] + " : pente de " + d + "° orientée " + AVA[a] + ", " +
        (/^striped/.test(x) ? "rayée parce qu'elle fait face à une orientation des problèmes " + (/bulletin/.test(x) ? "de cette prévision" : "du jour") : /^not/.test(x) ? "pas une orientation des problèmes " + (/bulletin/.test(x) ? "de cette prévision" : "du jour") : "aucun problème indiqué dans cette bande d'altitude") + "."; }],
    [/^Slopes of 25° and more, in the colour of ((?:Avalanche Canada|Avalanche Québec|Parks Canada|Kananaskis|the Japan Avalanche Network)'s) rating for their band, never changed by the app\. Treeline is about (.+?) here \(an estimate, so check both ratings near a band edge\)\. Where you go is your decision and your risk\.$/, function (m, w, h) {
      return "Pentes de 25° et plus, dans la couleur de l'indice de danger " + avOf(w) + " pour leur bande d'altitude, jamais modifié par l'appli. La limite forestière est à environ " + h + " ici (une estimation : vérifiez les deux indices près de la limite d'une bande). L'endroit où vous allez est votre décision et votre risque."; }],
    [/^[\s\S]+$/, function (k) { var f = turnFr(k, false); return f == null ? k : f; }],
  ];
  // Helpers for the "French leftovers 2026-12-11" rules above (function declarations: usable from R).
  // A radar frame's time ("3:05 pm", "Today 3 pm", "Fri 3 pm") on a 24-hour clock: "15 h 05", "aujourd'hui 15 h".
  function clockFr(s) {
    var c = s.replace(/(\d{1,2})(?::(\d\d))? ([ap])\.?m\.?$/, function (x, h, mi, ap) { return ((+h % 12) + (ap === "p" ? 12 : 0)) + " h" + (mi ? " " + mi : ""); });
    var d = /^(Today|Mon|Tue|Wed|Thu|Fri|Sat|Sun) (.+)$/.exec(c);
    return d ? ({ Today: "aujourd'hui", Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam.", Sun: "dim." })[d[1]] + " " + d[2] : c === "Latest" ? "la plus récente" : c;
  }
  function mbF(s) { return s === "under 1 MB" ? "moins de 1 Mo" : s.replace(/\./g, ",").replace(/ MB$/, " Mo").replace(/ GB$/, " Go"); }
  // The rest of an offline size estimate (offline.js estimate), one sentence at a time.
  // The places a saved area's trails are for: zones by name, and the provinces outside them ("du Québec", "de l'Ontario").
  var OF_PROV = { "Alberta": "de l'Alberta", "British Columbia": "de la Colombie-Britannique", "Manitoba": "du Manitoba", "New Brunswick": "du Nouveau-Brunswick",
    "Newfoundland and Labrador": "de Terre-Neuve-et-Labrador", "Northwest Territories": "des Territoires du Nord-Ouest", "Nova Scotia": "de la Nouvelle-Écosse", "Nunavut": "du Nunavut",
    "Ontario": "de l'Ontario", "Prince Edward Island": "de l'Île-du-Prince-Édouard", "Quebec": "du Québec", "Saskatchewan": "de la Saskatchewan", "Yukon": "du Yukon" };
  function ofPlaces(l) { return l.split(", ").map(function (p) { return OF_PROV[p] || deV(p); }).join(", "); }
  function offRest(r) {
    return r.replace(/^ plus trails and forest roads for (.+?)\./, function (x, l) { return " plus les sentiers et chemins forestiers " + ofPlaces(l) + "."; })
      .replace(/^ plus trails, roads and tracks for (.+?)\./, function (x, l) { return " plus les sentiers, routes et pistes " + ofPlaces(l) + "."; })
      .replace(/^\. This area is outside the trail data region, so trails and roads aren't saved\./, ". Cette zone est hors de la région des données de sentiers : les sentiers et les routes ne sont pas enregistrés.")
      .replace(/^\. This area is outside the trail data region, so only the map is saved\./, ". Cette zone est hors de la région des données de sentiers : seule la carte est enregistrée.")
      .replace(" Skiing: ski routes, the avalanche forecast, snow stations and the terrain for slope angles.", " Ski : itinéraires de ski, prévision d'avalanche, stations de neige et le terrain pour l'angle des pentes.")
      .replace(" Hunting: zones, seasons and draws (turn on a hunting layer to save it too).", " Chasse : zones, saisons et tirages (activez une couche de chasse pour l'enregistrer aussi).")
      .replace(/ Hunting: zones, seasons and draws and (.+?)\.(?= 3D:| Satellite:| You're|$)/, function (x, l) { return " Chasse : zones, saisons et tirages, et " + w25l(l) + "."; })
      .replace(" Fishing: the waters, fish, rules, stocking, launches and hidden spots, and the terrain for Route to a spot.", " Pêche : les plans d'eau, poissons, règles, ensemencements, mises à l'eau et endroits cachés, et le terrain pour Trajet vers un endroit.")
      .replace(" Moto: gas, camping, hot springs and ferries.", " Moto : stations-service, camping, sources thermales et traversiers.")
      .replace(/ 3D: ([\d\s  ,]+) terrain tiles(?: and ([\d\s  ,]+) winter photos)? \(about (under 1 MB|[\d.,]+ [MG]B)\), (full detail|bigger than recommended, so less detail: heights every ([\d.]+) m up close instead of 1\.5 m(, Winter photos less sharp)?)\./, function (x, t, p, a, d, e, w) {
        return " 3D : " + t.replace(/,/g, " ") + " tuiles de relief" + (p ? " et " + p.replace(/,/g, " ") + " photos d'hiver" : "") + " (environ " + mbF(a) + "), " + (d === "full detail" ? "tous les détails" : "plus grande que recommandé, donc moins de détails : altitudes aux " + e.replace(".", ",") + " m de près au lieu de 1,5 m" + (w ? ", photos d'hiver moins nettes" : "")) + "."; })
      .replace(/ Satellite: ([\d\s  ,]+) of our own summer photos for no signal \((under 1 MB|about [\d.,]+ [MG]B)\)\./, function (x, n, a) { return " Satellite : " + n.replace(/,/g, " ") + " de nos propres photos d'été pour quand il n'y a pas de réseau (" + (a === "under 1 MB" ? "moins de 1 Mo" : "environ " + mbF(a.slice(6))) + ")."; })
      .replace(" You're offline: connect to save it.", " Vous êtes hors ligne : connectez-vous pour l'enregistrer.");
  }
  // Prime loam's status line (index.html loadPrime): each sentence in French; a sentence it doesn't know stays English.
  // "de" or "d'" before a name (French check 2026-12-11: "autour d'Invermere").
  function deV(p) { return (/^[AEIOUYÉÈÊÎÔaeiouyéèêîô]/.test(p) ? "d'" : "de ") + p; }
  // Where prime loam looked: "10 km around Invermere", "this part of the map" or a zone's name.
  function whereFr(w) {
    var where = w.replace(/^(\d+) km around (you|.+)$/, function (x, k, p) { return "un rayon de " + k + " km autour " + (p === "you" ? "de vous" : deV(p)); });
    return where === "this part of the map" ? "cette partie de la carte" : where === w ? "le secteur " + w : where;
  }
  // "from the E" -> "de l'E", "from the NW" -> "du NO" (W is O in French).
  function duDir(c) { var f = c.replace(/W/g, "O"); return /^[EO]/.test(f) ? "de l'" + f : "du " + f; }
  function primeFr(n, w, r, rest) {
    var pl = function (k, one, many) { return k === "1" ? one : many; };
    var where = whereFr(w);
    var head;
    if (n === "No trails") head = "Aucun sentier dans " + where + " n'est probablement en loam parfait en ce moment (estimation de l'indice Loam" + (r ? ", 40 à 59" : "") + ").";
    else { var k = /^\d+/.exec(n)[0], o = / unofficial /.test(n) ? pl(k, " non officiel", " non officiels") : / official /.test(n) ? pl(k, " officiel", " officiels") : ""; head = k + " " + pl(k, "sentier", "sentiers") + o + " dans " + where + " " + pl(k, "est", "sont") + " probablement en loam parfait en ce moment (estimation de l'indice Loam" + (r ? ", 40 à 59" : "") + ")."; }
    var lv = function (s) { return s.split(" to ").map(function (x) { return tt(x.charAt(0).toUpperCase() + x.slice(1)).toLowerCase(); }).join(" à "); };
    rest = rest.replace(/ Right now it's (\d+(?: to \d+)?) on trails without estimated snow or frozen ground here \((.+?)\)\./, function (x, v, l) { return " En ce moment, c'est " + v.replace(" to ", " à ") + " sur les sentiers sans neige ni sol gelé estimés ici (" + lv(l) + ")."; })
      .replace(/ (\d+)( more)? trails? (?:is|are) in the 40 to 59 range but under snow \(snow estimate\)\./g, function (x, k, mo) { return " " + k + " " + pl(k, "sentier", "sentiers") + (mo ? " de plus" : "") + " dans la plage de 40 à 59, mais sous la neige (estimation de neige)."; })
      .replace(/ (\d+)( more)? trails? (?:is|are) in the 40 to 59 range but the ground is likely frozen \(soil temperature estimate\)\./g, function (x, k, mo) { return " " + k + " " + pl(k, "sentier", "sentiers") + (mo ? " de plus" : "") + " dans la plage de 40 à 59, mais le sol est probablement gelé (estimation de la température du sol)."; })
      .replace(/ Forecast: (\d+) trails? here turns? prime (tomorrow|on (.+?))\. The bell can tell you when\./, function (x, k, d, day) { return " Prévision : " + k + " " + pl(k, "sentier ici devrait devenir parfait", "sentiers ici devraient devenir parfaits") + " " + (d === "tomorrow" ? "demain" : tt(day).toLowerCase()) + ". La cloche peut vous avertir."; })
      .replace(" None look prime in the next few days either.", " Aucun ne semble parfait dans les prochains jours non plus.")
      .replace(/ Below: the (\d+) trails? closest to prime (right now|so far)\./, function (x, k, t) { return " Ci-dessous : " + pl(k, "le sentier le plus proche", "les " + k + " sentiers les plus proches") + " du loam parfait " + (t === "right now" ? "en ce moment" : "jusqu'ici") + "."; })
      .replace(" Pick Month, Year… to see new trails instead.", " Choisissez Mois, An… pour voir plutôt les nouveaux sentiers.")
      .replace(/^ Couldn't load the trail list for (.+?)\.$/, function (x, z) { return " Impossible de charger la liste des sentiers de " + z + "."; })
      .replace(/^ (Checking the Loam index of .+|Loading the trails here…|Still loading .+)$/, function (x, b) { return " " + tt(b); });
    return head + rest;
  }
  // "3 of 9 trails", "All trails", "The trail" -> "3 sentiers sur 9", "1 sentier sur 9", "Tous les sentiers", "Le sentier".
  function nSur(n) {
    if (/^The trail/.test(n)) return "Le sentier";
    if (/^All/.test(n)) return "Tous les sentiers";
    return n.replace(/^(\d+) of (\d+)(?: trails)?$/, function (m, a, b) { return a + (a === "1" ? " sentier sur " : " sentiers sur ") + b; });
  }
  // Who lists a trail as official (official.js NAMES), in French where it has a French name.
  function srcFr(s) {
    return { "Parks Canada": "Parcs Canada", "the City of Ottawa": "la Ville d'Ottawa", "the Resort Municipality of Whistler": "la Municipalité de villégiature de Whistler",
      "the Columbia Shuswap Regional District": "le district régional de Columbia-Shuswap", "the District of Squamish": "le District de Squamish", "the City of Kamloops": "la Ville de Kamloops",
      "the Regional District of Okanagan-Similkameen": "le district régional d'Okanagan-Similkameen", "the Fernie Trails Alliance": "la Fernie Trails Alliance",
      "the Cranbrook Community Forest Society trail map": "la carte des sentiers de la Cranbrook Community Forest Society",
      "the Greater Vernon trail map (City of Vernon, Tourism Vernon)": "la carte des sentiers du Grand Vernon (Ville de Vernon, Tourism Vernon)",
      "the Kimberley Nature Park Society trail guide": "le guide des sentiers de la Kimberley Nature Park Society",
      "Utah's trail data (UGRC)": "les données de sentiers de l'Utah (UGRC)", "Pennsylvania state parks": "les parcs d'État de la Pennsylvanie",
      "Alberta designated trails": "les sentiers désignés de l'Alberta", "Ontario Trails": "Ontario Trails" }[s] || s;
  }
  // A trail's official line (official.js why): "listed by X as “Y”, with bikes allowed" and the other kinds; null if not one.
  function officialFr(x) {
    var a = /^listed by (.+?)(?: as part of “(.+)”| as “(.+)”)?(?: in the (.+?) trails| in the (.+?)|, run by (.+?))?(, with bikes allowed)?$/.exec(x);
    if (a) return "listé par " + srcFr(a[1]) + (a[2] ? " comme partie de « " + a[2] + " »" : a[3] ? " sous « " + a[3] + " »" : "") + (a[4] ? " dans les sentiers " + deV(a[4]) : a[5] ? " dans " + leP(a[5]) : a[6] ? ", géré par " + a[6] : "") + (a[7] ? ", vélos permis" : "");
    var b = /^official trail(?: in “(.+)”| “(.+)”)?, listed by (.+?)( for (.+) \(bikes aren't on its list\)|; it doesn't say whether bikes are allowed)?$/.exec(x);
    if (b) return "sentier officiel" + (b[1] ? " dans « " + b[1] + " »" : b[2] ? " « " + b[2] + " »" : "") + ", listé par " + srcFr(b[3]) + (!b[4] ? "" : b[5] ? " pour " + usesFr(b[5]) + " (les vélos ne sont pas sur sa liste)" : "; il ne dit pas si les vélos sont permis");
    return null;
  }
  // A Sépaq park after "dans": "le Parc national…", "la Réserve faunique…", "l'…".
  function leP(p) { return /^[AEIOUÉÈÎ]/.test(p) ? "l'" + p : /^(Parc|Centre|Domaine|Site)\b/.test(p) ? "le " + p : /^(Réserve|Station|Base|Forêt)\b/.test(p) ? "la " + p : p; }
  // Ontario Trails' uses ("hiking, snowshoeing"), each in French.
  function usesFr(u) {
    var U = { hiking: "randonnée", walking: "marche", snowshoeing: "raquette", skiing: "ski", "cross-country skiing": "ski de fond", horses: "équitation", "horseback riding": "équitation", equestrian: "équitation",
      running: "course", "nordic skiing": "ski de fond", snowmobiling: "motoneige", "atv": "VTT", paddling: "pagaie", canoeing: "canot", portage: "portage", "accessible": "accessible" };
    return u.split(/(, | and |; )/).map(function (p) { return /^(, | and |; )$/.test(p) ? (p === " and " ? " et " : p) : U[p] || tt(p); }).join("");
  }
