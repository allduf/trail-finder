  // Hunting trips and "Tell someone your plan" (Fable Hunting bug hunt pass 2, 2026-12-14: H3, M13). The trip card's own
  // lines stayed in English in French. Helpers are named hp2* so they never clash.
  var HP2T_DIRS = "(N|NE|E|SE|S|SW|W|NW)";
  var HP2_WD = { Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam.", Sun: "dim." };
  var HP2_MOON = { "new moon": "nouvelle lune", "waxing crescent": "premier croissant", "first quarter": "premier quartier", "waxing gibbous": "gibbeuse croissante",
    "full moon": "pleine lune", "waning gibbous": "gibbeuse décroissante", "last quarter": "dernier quartier", "waning crescent": "dernier croissant" };
  function hp2o(d) { return d.replace(/W/g, "O"); }
  // "10:00 a.m." (also with its last dot cut) -> "10 h", "6:18 p.m." -> "18 h 18"; a French clock stays as it is.
  function hp2clk(s) { return String(s).replace(/(\d{1,2}):(\d\d)\s?([ap])\.?\s?m\b\.?/gi, function (x, h, mi, ap) { return ((+h % 12) + (ap.toLowerCase() === "p" ? 12 : 0)) + " h" + (mi === "00" ? "" : " " + mi); }); }
  // trip-core.js when() and dayWord(): "Wed, Oct 28, 10:00 a.m." -> "mer. 28 oct., 10 h"; "Fri, Oct 30" -> "ven. 30 oct."
  // A plan's time with its zone (risk.js tfTzWord): "8:00 p.m. (Vancouver time)" -> "20 h (heure de Vancouver)".
  function hp2tz(s) { return String(s).replace(/\b(?!Trail)([A-Z][^()]*) time\b/, function (x, c) { return "heure " + (/^[AEIOUYÉ]/.test(c) ? "d'" : "de ") + c; }); }
  function hp2when(s) { s = hp2tz(s); return hp2clk(dt(String(s).replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun),? /g, function (x, d) { return HP2_WD[d] + " "; }))); }
  // A trip's days (trip-core.js dayWord), every sport's trips: "Sun, Nov 1" read "Soleil, 1er nov." (the sky's Sun), and
  // "Fri, Oct 30 to Mon, Nov 2" read "ven., 30 oct. au Mon, 2 nov.".
  var HP2_DAY = "((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2,3} \\d{1,2})";
  function hp2day(s) { return dt(String(s).replace(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), /, function (x, d) { return HP2_WD[d] + " "; })); }   // no comma between the day and the date (OQLF)
  R.unshift([new RegExp("^" + HP2_DAY + "(?: to " + HP2_DAY + ")?((?: · [^·]+)*?)( ·)?$"), function (m, a, b, rest, e) {
    return hp2day(a) + (b ? " au " + hp2day(b) : "") + (rest ? rest.split(" · ").map(function (x) { return x ? tt(x) : x; }).join(" · ") : "") + (e || ""); }]);
  R.unshift([/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), ([A-Z][a-z]{2,3}) (\d{1,2}), (\d{1,2}:\d\d [ap]\.m\.)( \([^()]+ time\))?$/, function (m) { return hp2when(m); }]);
  R.push([new RegExp("^(\\d+) km/h(?:, gusts (\\d+))?: your scent drifts " + HP2T_DIRS + "$"), function (m, v, g, d) { return v + " km/h" + (g ? ", rafales " + g : "") + " : votre odeur dérive vers le " + hp2o(d); }]);
  R.push([/^Legal light ([^·]+) to ([^·]+)$/, function (m, a, b) { return "Heures légales de chasse : de " + a + " à " + b; }]);
  R.push([/^moon ([a-z ]+), (\d+)%$/, function (m, p, n) { return "lune : " + (HP2_MOON[p] || p) + ", " + n + " %"; }]);
  R.unshift([/^(?:\(no signal now\)\. |Checked (.+?)( \(updated by itself\))?\. )?Wind and weather at camp: a weather model's estimate \(Open-Meteo, the middle of up to three models\), up to about two weeks ahead\. Wind turns with the hills and the hour\. Legal light: the usual hours, 30 min before sunrise to 30 min after sunset; some provinces and hunts differ, the regulations decide\. Times on (the camp's|this device's) clock\.$/,
    function (m, w, u, c) { return (w ? "Vérifié " + hp2when(w) + (u ? " (mis à jour de lui-même)" : "") + ". " : /^\(no signal/.test(m) ? "(pas de signal en ce moment). " : "") + "Vent et météo au camp : une estimation d'un modèle météo (Open-Meteo, le milieu de trois modèles au plus), jusqu'à environ deux semaines à l'avance. Le vent tourne avec les collines et l'heure. Heures légales de chasse : les heures habituelles, 30 min avant le lever du soleil à 30 min après le coucher; certaines provinces et chasses diffèrent, la réglementation décide. " + (c === "the camp's" ? "Heures selon l'horloge du camp." : "Heures selon l'horloge de cet appareil."); }]);
  R.push([/^(.+): (\d+) species with a season on your dates, as read$/, function (m, z, n) { return z + " : " + n + (n === "1" ? " espèce avec une saison" : " espèces avec une saison") + " à vos dates, selon la lecture"; }]);
  R.push([/^(.+): no season read on your dates$/, "$1 : aucune saison lue à vos dates"]);
  R.push([/^No general season read for (.+)\. It may be a draw only \(limited entry\), closed, or not in the app's list: see the regulations\.$/, "Aucune saison générale lue pour $1. Elle peut être par tirage seulement (accès limité), fermée ou absente de la liste de l'appli : voyez la réglementation."]);
  R.push([/^The other (\d+) species in the zone$/, function (m, n) { return n === "1" ? "L'autre espèce de la zone" : "Les " + n + " autres espèces de la zone"; }]);
  R.push([/^All (\d+) species in the zone$/, function (m, n) { return n === "1" ? "L'espèce de la zone" : "Les " + n + " espèces de la zone"; }]);
  R.push([/^\(((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2,3} \d{1,2}(?:, (?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2,3} \d{1,2})*)\)$/, function (m, l) { return "(" + hp2when(l) + ")"; }]);
  R.push([/^(?:, checked (.+?))?\. † part of the zone only or has a footnote\. Licences, tags, weapons, bag limits and closures are in the regulations: always check them before you hunt\.$/,
    function (m, w) { return (w ? ", vérifié " + hp2when(w) : "") + ". † une partie de la zone seulement ou avec une note. Les permis, étiquettes, armes, limites de prises et fermetures sont dans la réglementation : vérifiez-la toujours avant de chasser."; }]);
  R.push([/^, or add a walk you recorded on a past hunt \(below\)\.$/, ", ou ajoutez une marche enregistrée lors d'une chasse passée (ci-dessous)."]);
  R.push([/^Camp: (-?\d[\d.]*, -?\d[\d.]*)$/, "Camp : $1"]);
  R.push([/^Tents for (\d+) or wall tent$/, "Tentes pour $1 ou tente de prospecteur"]);
  R.push([/^Dry socks for (\d+) days$/, "Bas secs pour $1 jours"]);
  R.push([/^(\d+) days to go$/, "dans $1 jours"]);
  R.push([/^Seasons: $/, "Saisons : "]);
