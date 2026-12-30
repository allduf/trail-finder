  // Canadian French pass over the week of 2026-12-18 to 12-25: texts with a number or a name in them that still showed in
  // English or half in English. "unshift" where an older, more general rule caught the text first.
  // Hunting season tables ("Daily limit of five and possession limit of 15, Sept 15 - Dec 31"): the row's rule in
  // rules.js takes each piece on its own, so a piece needs its French here or in fr-week-1225.txt.
  var W25N = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  function w25n(x) { return W25N[x] || x; }
  R.push([/^(Combined daily|Daily) limits? of (\w+) and (?:possession limits? of (\w+)|no possession limit)$/, function (m, c, a, b) {
    return "Limite quotidienne " + (c === "Daily" ? "" : "combinée ") + "de " + w25n(a) + " et " + (b ? "limite de possession de " + w25n(b) : "aucune limite de possession"); }]);
  R.unshift([/^(\d+) a day, (\d+) in possession$/, "$1 par jour, $2 en possession"]);
  R.push([/^(\d+) males? a day$/, function (m, n) { return n + (n === "1" ? " mâle" : " mâles") + " par jour"; }]);
  R.unshift([/^males, (\d+) a day$/, "mâles, $1 par jour"]);
  R.push([/^males, (\d+)(?:: (.+)| (\(area limits apply\)|\(please leave the Ethel Lake herd, [\d, to-]+\)))?$/, function (m, n, a, b) {
    return "mâles, " + n + (a ? " : " + tt(a) : b ? (/^\(area/.test(b) ? " (des limites par secteur s'appliquent)" : " (veuillez épargner la harde d'Ethel Lake, " + b.replace(/^.*?herd, |\)$/g, "").replace(/ to /g, " à ") + ")") : ""); }]);
  R.push([/^(\d+) a year in total, spring and fall$/, "$1 par année au total, printemps et automne"]);
  R.push([/^1 every (\d+) years in total$/, "1 tous les $1 ans au total"]);
  R.push([/^1: dates on the permit$/, "1 : dates inscrites sur le permis"]);
  R.push([/^no (deer|bear) hunting in WMZ ([\d, and]+)$/, function (m, a, z) { return "aucune chasse " + (a === "deer" ? "au cerf" : "à l'ours") + " dans les zones (WMZ) " + z.replace(" and ", " et "); }]);
  R.push([new RegExp("^(bow or crossbow only|bow only|no dogs) (" + MONRE + ") (\\d{1,2}) - (\\d{1,2})$"), function (m, w, mo, a, b) {
    return { "bow or crossbow only": "arc ou arbalète seulement", "bow only": "arc seulement", "no dogs": "sans chiens" }[w] + " du " + (a === "1" ? "1er" : a) + " au " + b + " " + MON[mo]; }]);
  R.push([/^(\d+) either-sex(?: and (\d+) male-only)? resident licences(?:, (\d+)% success in (\d{4}))?$/, function (m, a, b, s, y) {
    return a + " permis de résident (mâle ou femelle)" + (b ? " et " + b + " (mâle seulement)" : "") + (s ? ", " + s + "\u00a0% de succès en " + y : ""); }]);
  R.push([/^(H?\d) Point (Bucks|Bulls)$/, function (m, n) { return "Mâles à " + n + " pointes"; }]);
  R.unshift([/^(\d{4}) wolf\/coyote tag: (.+?) to (.+ \d+) (\d{4}) wolf\/coyote tag: (.+?) to (.+ \d+)((?:, .+ - .+)?)$/, function (m, y, a, b, z, c, d, r) {
    return "étiquette de loup ou coyote " + y + " : du " + dt(a) + " au " + dt(b) + "; étiquette " + z + " : du " + dt(c) + " au " + dt(d) + dt(r); }]);
  R.push([/^bear zone ([ABC]); GHA (\w+): Manitoba residents only$/, "zone d'ours $1; GHA $2 : résidents du Manitoba seulement"]);
  // A row that starts with a small letter or closes the season ("no limit, Sept 1 - Sept 19", "males, 1, Aug 1 - Oct 31").
  R.push([new RegExp("^([a-z][^:]*?), (" + MONRE + " \\d.*)$"), function (m, a, d) { var f = tt(a); return f === a ? m : f + ", " + dt(d); }]);
  R.push([new RegExp("^(\\d+), (" + MONRE + " \\d{1,2} - " + MONRE + " \\d{1,2})$"), function (m, n, d) { return n + ", " + dt(d); }]);
  R.push([/^((?:no|only|closed|lottery|along|between|Cape|Donjek|Ddhaw|Kluane) .+), Closed$/, function (m, a) { return tt(a) + ", fermé"; }]);
  R.push([/^(Ddhaw Ghro Habitat Protection Area|Kluane Game Sanctuary): (closed to .+)$/, function (m, a, b) { return tw(a) + " : " + tw(b); }]);
  R.unshift([/^(Permit by lottery \(PHA\)): (1: dates on the permit), See permit$/, function (m, a, b) { return tw(a) + " : " + tt(b); }]);
  R.unshift([new RegExp("^(Licence by draw): (\\d+ either-sex .+?), (\\*|Zone \\d+:) (" + MONRE + " \\d.*)$"), function (m, a, b, z, d) { return tt(a) + " : " + tt(b) + ", " + z + " " + dt(d); }]);
  // Alberta's and BC's dates: "Fall 2026, Sept. 1 – Nov. 30", "(Wed – Sat only), Nov 4 - Nov 7", "(Monday to Saturday only)".
  var W25D = MONRE + "\\.? ?\\d{1,2}(?:,? \\d{4})?", W25S = W25D + " ?[–-] ?" + W25D;
  var W25NOTE = { "Monday to Saturday only": "du lundi au samedi seulement", "WMU 624 – Monday to Friday only": "WMU 624 : du lundi au vendredi seulement", "west of Highway 40": "à l'ouest de la route 40" };
  function w25d(s) {
    return dt(s.replace(/([a-z])\. ?(\d)/g, "$1 $2").replace(/([a-z])(\d)/g, "$1 $2").replace(/ ?[–-] ?/g, " - ").replace(/(\d{4}) (?=[A-Z])/g, "$1, "));
  }
  R.unshift([new RegExp("^(?:([A-Z][^:]*?): )?(?:([^:]+?), )?(\\(Wed – Sat only\\), )?(" + W25S + "(?:(?:,? )" + W25S + ")*)(?: \\((" + Object.keys(W25NOTE).join("|") + ")\\))?$"),
    function (m, l, a, w, d, n) {
      return (l ? tt(l) + " : " : "") + (a ? tt(a) + ", " : "") + w25d(d) + (w ? " (du mercredi au samedi seulement)" : "") + (n ? " (" + W25NOTE[n] + ")" : ""); }]);
  R.push([/^(Fall|Spring) (\d{4})$/, function (m, w, y) { return (w === "Fall" ? "automne " : "printemps ") + y; }]);
  // Animals whose name is also a trail's name (Raven, Wolverine, Goat...): only inside a season table and the in-season line.
  var W25A = { Raven: "Grand corbeau", Wolverine: "Carcajou", Goat: "Chèvre de montagne", Sheep: "Mouflon", Deer: "Cerf", Turkey: "Dindon", Skunk: "Mouffette", Grouse: "Tétras", Quail: "Colin", Brant: "Bernache cravant" };
  Object.keys(W25A).forEach(function (k) { AMB[k] = (AMB[k] || []).concat([[".hn-seasons", W25A[k]]]); });
  // The in-season line's animals: a name can have a comma of its own ("Raccoon, skunk", "Grouse: sooty (Blue), ruffed & spruce").
  function w25list(l, one) {
    var ps = l.split(", "), out = [];
    for (var i = 0; i < ps.length; i++) for (var j = Math.min(ps.length, i + 4); j > i; j--) {
      var x = ps.slice(i, j).join(", "), f = one(x, j === i + 1);
      if (f != null) { out.push(f); i = j - 1; break; }
    }
    return out.join(", ");
  }
  R.unshift([/^In season today(?: \(from (.+)\))?: (.+)$/, function (m, f, l) {
    return "En saison aujourd'hui" + (f ? " (selon " + f + ")" : "") + " : " + w25list(l, function (p, last) {
      var x = /^(.+?)( \+\d+(?: more)?| \((?:draw|permit|tag)\))?$/.exec(p), k = x[1], r = W25A[k] || (D[k] !== undefined ? D[k] : last ? tt(k) : null);
      return r == null ? null : r + (x[2] || "").replace(" more", " autres").replace("(draw)", "(tirage)").replace("(permit)", "(permis)").replace("(tag)", "(étiquette)"); }); }]);
  // Hunting: offline zones, harvest, units together.
  R.push([/^Zones, seasons, draws(?: and (.+?))? for (the square you drew|the area on screen, or a square you draw), for no signal\. Offline maps \((Saved tab|Layers menu)\) saves them with the base map and the 3D map in one go\.$/, function (m, l, a, w) {
    return "Zones, saisons et tirages" + (l ? ", ainsi que ces couches : " + w25l(l) + "," : "") + " pour " + (a === "the square you drew" ? "le carré que vous avez dessiné" : "la partie de carte à l'écran, ou un carré que vous dessinez") + ", pour quand il n'y a pas de réseau. Cartes hors ligne (" + (w === "Saved tab" ? "onglet Enregistrés" : "menu Couches") + ") les enregistre avec la carte de base et la carte 3D d'un seul coup."; }]);
  // Layer names in small letters, joined with commas (a name can have a comma of its own: "private and public land, property lines").
  function w25l(s) {
    return w25list(s, function (x, last) {
      var c = x.charAt(0).toUpperCase() + x.slice(1), f = tw(c);
      return f === c ? (last ? x : null) : /^[A-ZÉÀ][a-zà-ÿ' ]/.test(f) ? f.charAt(0).toLowerCase() + f.slice(1) : f; });
  }
  R.push([/^Estimated resident harvest in (\d{4}(?:-\d+)?) from Alberta's$/, "Récolte estimée des résidents en $1, selon les"]);
  R.push([/^((?:WMU|MU|GHA|WMZ)s) ([\w, -]+) together$/, "$1 $2 ensemble"]);
  R.unshift([/^([\d.,]+ (?:km|m|mi|ft)) around the spot$/, "$1 autour de l'endroit"]);
  // Closures.
  R.push([/^(\d+) closures? and warnings? in the park$/, function (m, n) { return n === "1" ? "1 fermeture ou avertissement dans le parc" : n + " fermetures et avertissements dans le parc"; }]);
  R.push([/^, says a rider (just now|(\d+) (min|mins|minutes?|hours?|h) ago|.+)\.$/, function (m, w, n, u) {
    return ", selon un usager " + (w === "just now" ? "à l'instant" : n ? "il y a " + n + (/^m/.test(u) ? " min" : u === "h" ? " h" : n === "1" ? " heure" : " heures") : tt(w)) + "."; }]);
  R.unshift([/^(Forest road|Unnamed trail): (closed|partly closed|private)(.*)\. Not added\.$/, function (m, w, c, r) {
    var f = tt(c + r); return (w === "Forest road" ? "Chemin forestier" : "Sentier sans nom") + " : " + f + ". Non ajouté."; }]);
  // Avalanche: signs, days and links. "Neige fraîche" and "niveau de gel" are Avalanche Canada's own words.
  function w25h(h) { return h === "the top" ? "au sommet" : h === "the hut" ? "au refuge" : "à " + h.replace(/(\d),(\d{3})/g, "$1 $2"); }
  R.push([/^🌧 Rain on snow: about (.+?) of rain at (.+)\.$/, function (m, n, h) { return "🌧 Pluie sur la neige : environ " + n + " de pluie " + w25h(h) + "."; }]);
  R.push([/^☀ Warming: up to (.+?) at (.+) in the next day\.$/, function (m, t, h) { return "☀ Réchauffement : jusqu'à " + t.replace(/(\d)°/, "$1\u00a0°") + " " + w25h(h) + " d'ici demain."; }]);
  R.push([/^Rain on snow: about (.+?) of rain at (.+)\.?$/, function (m, n, h) { return "Pluie sur la neige : environ " + n + " de pluie " + w25h(h); }]);
  R.push([/^Warming: up to (.+?) at (.+) in the next day\.?$/, function (m, t, h) { return "Réchauffement : jusqu'à " + t.replace(/(\d)°/, "$1\u00a0°") + " " + w25h(h) + " d'ici demain"; }]);
  var W25W = { Monday: "lundi", Tuesday: "mardi", Wednesday: "mercredi", Thursday: "jeudi", Friday: "vendredi", Saturday: "samedi", Sunday: "dimanche", Tomorrow: "demain", tomorrow: "demain" }, W25WR = "(" + Object.keys(W25W).join("|") + ")";
  R.unshift([new RegExp("^(.+?)'s forecast(?: for (.+?))? has no rating for " + W25WR + ", the day shown on the map\\.$"), function (m, o, a, d) {
    return "La prévision " + avOf(o) + (a ? " pour " + a : "") + " n'a pas d'indice pour " + W25W[d] + ", le jour affiché sur la carte."; }]);
  R.push([new RegExp("^(" + Object.keys(W25W).join("|") + "|Lundi|Mardi|Mercredi|Jeudi|Vendredi|Samedi|Dimanche)'s avalanche danger$"), function (m, d) { return "Danger d'avalanche de " + (W25W[d] || d.toLowerCase()); }]);
  R.push([/^⚠ Open the avalanche forecast for (.+)$/, "⚠ Ouvrir la prévision d'avalanche pour $1"]);
  R.push([/^Full (?:forecast|bulletin) on ([\w.-]+)$/, "Prévision complète sur $1"]);
  R.unshift([new RegExp("^The forecast has the next days too: look for (.+?)\\. (The light on each tour follows .+)$"), function (m, d, r) { return "La prévision couvre aussi les jours suivants : cherchez " + (W25W[d] || d) + ". " + tt(r); }]);
  // A rating with its band on its own ("Tour you watch · Moderate in the treeline").
  R.push([/^(Low|Moderate|Considerable|High|Extreme|No rating) (in the alpine|in the treeline|below treeline)$/, function (m, r, b) { return (AVR[r] || "Aucun indice") + " " + AVIN[b]; }]);
  // The problem rose's name for screen readers: "Wind slab: NE, E aspects, alp, tln".
  R.push([/^([A-Z][\w ]+): ((?:N|NE|E|SE|S|SW|W|NW)(?:, (?:N|NE|E|SE|S|SW|W|NW))*) aspects?((?:, (?:alp|tln|btl))*)$/, function (m, p, a, b) {
    return tt(p) + " : orientations " + a.replace(/W/g, "O") + b.replace("alp", "alpin").replace("tln", "limite forestière").replace("btl", "sous la limite forestière"); }]);
  // Loam and MTB weather.
  R.push([/^Loam (\d+) to (\d+)$/, "Loam $1 à $2"]);
  R.push([/^about (\d+ cm) here \((weather model|.+?), an estimate, at ([\d,\s]+ m)\)\.?$/, function (m, n, s, h) { return "environ " + n + " ici (" + (s === "weather model" ? "modèle météo" : tt(s)) + ", une estimation, à " + h.replace(",", " ") + ")."; }]);
  // The loam card (index.html endsTxt, snowFrom): one height or the trail's lowest and highest points, and where it comes from.
  R.push([/^Patches of snow likely: about (?:(\d+) cm here|(\d+) cm at its lowest point \(([\d,\s]+) m\)(?:, (\d+) cm at its middle)? and (\d+) cm at its highest point \(([\d,\s]+) m\)) \((Environment Canada snow analysis, an estimate; the days ahead add the weather model's change|Environment Canada snow (?:station|analysis and a station) nearby, (?:measured [^;]+?, an estimate here|an estimate); the days ahead add the weather model's change|weather model, an estimate(?:, at ([\d,\s]+) m)?)\)\.$/, function (m, n, a, lo, mid, b, hi, s, h) {
    var num = function (x) { return x.replace(/,/g, "\u00a0"); };
    return "Plaques de neige probables : environ " + (n ? n + " cm ici" : a + " cm à son point le plus bas (" + num(lo) + " m)" + (mid ? ", " + mid + " cm au milieu" : "") + " et " + b + " cm à son point le plus haut (" + num(hi) + " m)") +
      " (" + (/station nearby/.test(s) ? stationFr(s) : /^Env/.test(s) ? tw(s) : "modèle météo, une estimation" + (h ? ", à " + num(h) + " m" : "")) + ")."; }]);
  R.push([/^(\d+–\d+) (Wet and muddy|Low moisture, dusty|Dry|Damp|Wet)$/, function (m, n, w) { return n + " " + { "Wet and muddy": "Mouillé et boueux", "Low moisture, dusty": "Peu humide, poussiéreux", Dry: "Sec", Damp: "Humide", Wet: "Mouillé" }[w]; }]);
  // Offline maps: while a save runs.
  R.push([/^([\d,.\s]+) map tiles…$/, "$1 tuiles de carte…"]);
  R.push([/^([\d,.\s]+) map tiles plus trails and roads for (.+)…$/, "$1 tuiles de carte, plus les sentiers et les routes pour $2…"]);
  R.push([/^About ([\d.,]+) (MB|GB)$/, function (m, n, u) { return "Environ " + n.replace(".", ",") + (u === "MB" ? " Mo" : " Go"); }]);
  // Planner: how the riding time is worked out.
  R.unshift([/^From your pace on (\d+) saved rides?, riding time only \(no stops( or driving)?\)\.$/, function (m, n, d) { return "Selon votre rythme sur " + (n === "1" ? "1 sortie enregistrée" : n + " sorties enregistrées") + ", temps de roulage seulement (sans les arrêts" + (d ? " ni la conduite" : "") + ")."; }]);
  R.unshift([/^For an average trail rider: (\d+) km an hour on the flat, (\d+) m of climbing an hour\. Import or record rides and it learns your pace, riding time only \(no stops( or driving)?\)\.$/, function (m, a, b, d) {
    return "Pour un cycliste de sentier moyen : " + a + " km à l'heure sur le plat, " + b + " m de montée à l'heure. Importez ou enregistrez des sorties et le calcul apprend votre rythme, temps de roulage seulement (sans les arrêts" + (d ? " ni la conduite" : "") + ")."; }]);
  // Lifts and webcams.
  R.unshift([/^The app found no lifts in (.+)'s lift report\.$/, function (m, r) { return "L'appli n'a trouvé aucune remontée dans le rapport de " + (r === "the resort" ? "la station" : r) + "."; }]);
  R.push([/^In the report of (.+) at$/, "Dans le rapport de $1 à"]);
  R.unshift([/^In the report of (.+?) at the resort:$/, "Dans le rapport de $1 à la station :"]);
  R.unshift([/^On (.+) at the resort:$/, function (m, d) { return "Le " + dt(d) + " à la station :"; }]);
  R.unshift([/^Today at the resort:$/, "Aujourd'hui à la station :"]);
  R.push([/^Lift status (no signal|.+), from each resort's own lift report$/, function (m, w) { return "État des remontées : " + (w === "no signal" ? "pas de réseau" : tt(w)) + ", selon le rapport de chaque station"; }]);
  R.push([/^Other webcams at (.+)$/, "Autres webcams à $1"]);
  R.push([/^(.+): slackcountry lines from the lifts$/, "$1 : descentes de slackcountry à partir des remontées"]);
  // Lists, search and small bits.
  R.push([/^Nothing named “(.*)” in what's shown\.$/, "Rien ne porte le nom « $1 » dans ce qui est affiché."]);
  R.push([/^Saved tours \((\d+)\)$/, "Sorties enregistrées ($1)"]);
  R.push([/^(.+) \(tap to take the pin away\)$/, "$1 (touchez pour enlever l'épingle)"]);
  R.push([/^· ([\d.,\s]+) (km|m|mi|ft) long ·$/, function (m, n, u) { return "· " + n.replace(/(\d),(\d{3})/g, "$1 $2").replace(".", ",") + " " + u + " de long ·"; }]);
  R.push([/^([\d.,]+ (?:km|m|mi|ft)) from Start$/, "à $1 du départ"]);
  R.push([/^forecast read (.+)$/, "prévision lue à $1"]);
  R.push([/^No rider reports within (.+?) in the last (\d+) days\.$/, "Aucun rapport d'usager à moins de $1 dans les $2 derniers jours."]);
  R.unshift([/^, ([\d.,]+) (km|mi) away: (.+)$/, function (m, n, u, x) { return ", à " + n.replace(".", ",") + " " + u + " : " + x; }]);
  R.unshift([/^This water has no exception in Zone (\d+): the zone's seasons and limits apply\.$/, "Ce plan d'eau n'a pas d'exception dans la zone $1 : les saisons et limites de la zone s'appliquent."]);
  R.push([/^Waves ([\d.,]+ m) offshore \(Open-Meteo marine forecast\)\.$/, function (m, h) { return "Vagues de " + h.replace(".", ",") + " au large (prévision marine d'Open-Meteo)."; }]);
  R.push([/^(\d+) in view: tap inside one for its rules and fees$/, "$1 à l'écran : touchez-en une pour ses règles et ses tarifs"]);
  R.unshift([/^Every lift was closed in the resort's last lift report, (.+), with no report since\.$/, function (m, d) { return "Toutes les remontées étaient fermées dans le dernier rapport de la station, le " + dt(d) + ", sans rapport depuis."; }]);
  R.push([/^(\d+)° slope$/, "pente de $1°"]);
  R.push([/^of the way is under 30°(?:, (\d+)% under 25°)?\.$/, function (m, p) { return "du trajet est sous 30°" + (p ? ", " + p + "\u00a0% sous 25°" : "") + "."; }]);
  R.push([/^About (.+) on 30°\+ slopes$/, "Environ $1 sur des pentes de 30°+"]);
  R.push([/^of (.+) on the move\. Time on a slope that could slide is what it keeps short\.$/, "sur $1 en mouvement. C'est le temps passé sur une pente qui pourrait se décrocher qu'il garde court."]);
  R.push([/^([\d,\s]+ ft) high$/, "$1 d'altitude"]);
  // The same weather signs in feet and inches.
  R.push([/^Freezing level about ([\d,\s]+ ft) now and in the next day\.$/, "Niveau de gel vers $1 en ce moment et d'ici demain."]);
  R.push([/^Freezing level now about ([\d,\s]+ ft), up to ([\d,\s]+ ft) in the next day\.$/, "Niveau de gel vers $1 en ce moment, jusqu'à $2 d'ici demain."]);
  R.push([/^Weather models at ([\d,\s]+ ft): (?:([\d.,]+) in of new snow in the last day, ([\d.,]+) in in 3 days, about ([\d.,]+) in in the next day, )?wind up to (\d+) mph in the last day and the next 12 hours\.$/, function (m, e, a, b, c, w) {
    return "Modèles météo à " + e + " : " + (a ? a + " in de neige fraîche dans les 24 dernières heures, " + b + " in en 3 jours, environ " + c + " in d'ici demain, " : "") + "vent jusqu'à " + w + " mph dans les 24 dernières heures et les 12 prochaines."; }]);
  // The map's land credits: "Land: ParcelMap BC, DataBC | Leases: Alberta Recreational Access | Crown land: GeoNB...".
  var W25C = { Land: "Terres", Leases: "Baux", "Crown land": "Terres publiques", "Crown titles": "Titres de la Couronne", "Private land": "Terres privées", "Agricultural Crown land": "Terres publiques agricoles", "Fish and Wildlife Development Fund land": "Terres du Fish and Wildlife Development Fund" };
  var W25CR = "(" + Object.keys(W25C).join("|") + ")";
  R.unshift([new RegExp("^(\\| |, )?" + W25CR + ": .+ \\| .+$"), function (m) {
    return m.split(" | ").map(function (p) { var x = new RegExp("^(\\| |, )?" + W25CR + ": (.+)$").exec(p); return x ? (x[1] || "") + W25C[x[2]] + " : " + x[3] : tt(p); }).join(" | "); }]);
