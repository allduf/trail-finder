  // Adventure moto French, second pass (2026-12-11): road and stop cards, the route card and ride bar, Directions,
  // Trips (bikes and gas), the group ride dialog and Ask's moto answers. Helpers are named ah2* so they never clash.
  var AH2_D = "([\\d.,]+ (?:km|m|mi|ft))";   // a distance as moto.js fmtKm writes it
  function ah2n(s) { return String(s).replace(/(\d),(\d{3})/g, "$1 $2"); }
  function ah2lc(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  // "3:45 pm", "3:45 p.m." -> "15 h 45" (a French clock already in the text stays as it is)
  function ah2clk(s) {
    return String(s).replace(/(\d{1,2}):(\d\d)\s?([ap])\.?\s?m\.?/gi, function (x, h, mi, ap) { return ((+h % 12) + (ap.toLowerCase() === "p" ? 12 : 0)) + " h " + mi; })
      .replace(/(\d{1,2})\s?([ap])\.?\s?m\.?/gi, function (x, h, ap) { return ((+h % 12) + (ap.toLowerCase() === "p" ? 12 : 0)) + " h"; });
  }
  // trip-core.js when(): "Fri, Dec 4, 3:45 p.m." -> "ven. 4 déc., 15 h 45"
  function ah2when(s) {
    var WD = { Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam.", Sun: "dim." };
    return ah2clk(dt(String(s).replace(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun),? /, function (x, d) { return WD[d] + " "; })));
  }
  function ah2q(s) { return s.replace(/“/g, "« ").replace(/”/g, " »"); }
  var AH2_G = "(Paved|Good gravel|Rough gravel or two-track|Rough two-track|Very rough)";
  // OpenStreetMap tags of a road (moto.js gradeOfTags and roadDetails), one piece at a time.
  var AH2_SURF = { asphalt: "asphalte", paved: "revêtue", concrete: "béton", chipseal: "enduit superficiel", "paving stones": "pavés", compacted: "compactée",
    "fine gravel": "gravier fin", gravel: "gravier", unpaved: "non revêtue", pebblestone: "galets", dirt: "terre", ground: "terre", earth: "terre", grass: "herbe",
    sand: "sable", mud: "boue", rock: "roc", stone: "pierre", wood: "bois", metal: "métal" };
  var AH2_SMOOTH = { excellent: "état excellent", good: "bon état", intermediate: "état moyen", bad: "mauvais état", "very bad": "très mauvais état",
    horrible: "état horrible", "very horrible": "état très horrible", impassable: "impraticable" };
  function ah2bit(b) {
    var m;
    if ((m = /^surface (.+)$/.exec(b))) { var s = AH2_SURF[m[1]]; return !s ? "surface " + m[1] : /^(revêtue|compactée|non revêtue)$/.test(s) ? "surface " + s : "surface en " + s; }
    if ((m = /^track grade (\d) of 5$/.exec(b))) return "piste de niveau " + m[1] + " sur 5";
    if ((m = /^smoothness (.+)$/.exec(b))) return AH2_SMOOTH[m[1]] || "état " + m[1];
    if ((m = /^motorcycle scale (.+)$/.exec(b))) return "échelle moto " + m[1];
    if ((m = /^steepest about (\d+)%$/.exec(b))) return "pente max. d'environ " + m[1] + " %";
    return { "marked 4x4 only": "4x4 seulement", "mapped as disused or abandoned": "cartographié comme désaffecté ou abandonné",
      "a note says it's deactivated or washed out": "une note le dit désaffecté ou emporté", "a ford (water crossing)": "un gué (traversée de cours d'eau)",
      "seasonal road": "route saisonnière" }[b] || b;
  }
  R.push([/^Dirt today: (.+)$/, function (m, x) { return "Terre aujourd'hui : " + tt(x); }]);
  R.push([/^(\d+) mm in 3 days$/, "$1 mm en 3 jours"]);
  R.push([/^(\d+) mm of rain in 24 h$/, "$1 mm de pluie en 24 h"]);
  R.push([/^(\d+) mm of rain or snow \(as water\) in 24 h$/, "$1 mm de pluie ou de neige (en eau) en 24 h"]);
  R.push([new RegExp("^Grade ([1-5]): " + AH2_G + "$"), function (m, n, g) { return "Cote " + n + " : " + tw(g); }]);
  R.push([/^From OpenStreetMap: (.+?)(,|\.)?$/, function (m, x, p) { return "D'après OpenStreetMap : " + x.split(", ").map(ah2bit).join(", ") + (p || ""); }]);
  R.push([/^closed to motorcycles \((.+)\)$/, function (m, x) { return "fermé aux motos (" + ({ no: "non", "private": "privé" }[x] || x) + ")"; }]);
  // BC's forest tenure roads (moto.js renderSpot, d.ften)
  R.push([/^BC (Forest Service Road|Road Permit|Special Use Permit|Cutting Permit|road)$/, function (m, k) { return { "Forest Service Road": "Chemin du Service forestier", "Road Permit": "Permis de chemin", "Special Use Permit": "Permis d'utilisation spéciale", "Cutting Permit": "Permis de coupe", road: "Chemin" }[k] + " de la C.-B."; }]);
  R.push([/^(.*?): listed as$/, function (m, a) { return (a ? a + " " : "") + ": inscrit comme"; }]);
  R.push([/^, likely no longer maintained, often deactivated(, .+?)?\. From BC's forest tenure road data \(DataBC\), which may be out of date\.$/, function (m, c) { return ", probablement plus entretenu, souvent désaffecté" + (c || "") + ". Selon les données des chemins de tenure forestière de la C.-B. (DataBC), qui peuvent ne plus être à jour."; }]);
  R.push([/^(.*?): (listed as active \(held under a permit, so likely maintained; its condition isn't recorded\)|listed as ([a-z ]+)|no status listed)(, .+?)?\. From BC's forest tenure road data \(DataBC\), which may be out of date\.$/, function (m, a, s, code, c) {
    var st = /active \(/.test(s) ? "inscrit comme actif (détenu sous permis, donc probablement entretenu; son état n'est pas consigné)" : code ? "inscrit comme " + ({ pending: "en attente", proposed: "proposé", retired: "retiré", active: "actif" }[code] || code) : "aucun statut inscrit";
    return (a ? a + " " : "") + ": " + st + (c || "") + ". Selon les données des chemins de tenure forestière de la C.-B. (DataBC), qui peuvent ne plus être à jour."; }]);
  R.push([/^(.+): riding rules$/, function (m, p) { return tt(p) + " : règles pour rouler"; }]);
  // Near you, a stop's card and Fuel & camp
  R.push([new RegExp("^Nearest gas " + AH2_D + " away as the crow flies\\. A tank takes you about (\\d+) km with 20% left \\(estimate\\)\\.$"), function (m, d, k) { return "Essence la plus proche à " + ah2n(d) + " à vol d'oiseau. Un plein vous mène à environ " + k + " km avec 20 % restant (estimation)."; }]);
  R.push([new RegExp("^The nearest gas is " + AH2_D + " away as the crow flies: past your estimated range\\.$"), function (m, d) { return "L'essence la plus proche est à " + ah2n(d) + " à vol d'oiseau : au-delà de votre autonomie estimée."; }]);
  R.push([new RegExp("^" + AH2_D + " from you as the crow flies(, within your estimated (\\d+) km range)?(:)?$"), function (m, d, w, k, c) { return "À " + ah2n(d) + " de vous à vol d'oiseau" + (w ? ", dans votre autonomie estimée de " + k + " km" : "") + (c ? " :" : ""); }]);
  R.push([/^past your estimated (\d+) km range$/, "au-delà de votre autonomie estimée de $1 km"]);
  R.push([/^(\d[\d,]*) sites$/, function (m, n) { return ah2n(n) + " emplacements"; }]);
  R.push([/^(\d+) km since the last fill-up$/, "$1 km depuis le dernier plein"]);
  R.push([new RegExp("^" + AH2_D + " since the last gas$"), function (m, d) { return ah2n(d) + " depuis la dernière essence"; }]);
  R.push([/^Tank full: about ([\d,]+) km to go\. The ride bar counts it down\.$/, function (m, k) { return "Plein fait : environ " + ah2n(k) + " km d'autonomie. La barre de route en fait le décompte."; }]);
  // The map key
  R.push([/^Dirt roads for your (.+)$/, function (m, b) { return "Chemins de terre pour votre " + tt(b); }]);
  R.push([/^Dashed: a track \(two-track\)\. Solid: a gravel road\. Your bike rides grade (\d) well\.$/, "Tirets : une piste (deux traces). Trait plein : un chemin de gravier. Votre moto roule bien la cote $1."]);
  // Plan a route
  R.push([/^(\d+) points · tap to add more$/, "$1 points · touchez pour en ajouter"]);
  R.push([/^No signal: point (\d+) isn't near a road your bike can ride in your saved maps\. Move it onto a road\.$/, "Pas de réseau : le point $1 n'est près d'aucune route que votre moto peut rouler dans vos cartes enregistrées. Déplacez-le sur une route."]);
  R.push([/^Reading your saved maps: (\d+)%$/, "Lecture de vos cartes enregistrées : $1 %"]);
  R.push([/^Forest road ([A-Z0-9][A-Z0-9 .-]*)$/, "Chemin forestier $1"]);
  R.push([/^(.+)\. Planned again around it\.$/, function (m, l) { return l.split("; ").map(tt).join("; ") + ". Replanifié en le contournant."; }]);
  R.push([/^(.+?[.…!?]) (One of your points is right there: move it to go around\.|Today's road conditions are off, so the route doesn't go around it\.|Going around it adds \d+ km, so the route goes through: check it before you go\.|No way around it was found for this style\.)$/, function (m, l, s) {
    var f = tt(l.replace(/\.$/, "")); return f + (/[.…!?]$/.test(f) ? "" : ".") + " " + tt(s); }]);
  R.push([/^(.+?): (closed to vehicles|impassable \(washed out, deactivated or abandoned\)|heavily degraded)$/, function (m, n, s) { return tt(n) + " : " + tw(s); }]);
  R.push([/^(Locked gate|Barrier across the road|Bridge out|Closed to motor vehicles|Ecological reserve: no motor vehicles|Wilderness area: no motor vehicles|Military land: closed): (.+)$/, function (m, k, n) { return tw(k) + " : " + n; }]);
  R.push([/^(.+?): (likely snowed in|may be snowed in) \((.+)\)$/, function (m, n, s, w) { return n + " : " + tw(s) + " (" + tt(w) + ")"; }]);
  R.push([/^(.+?), (road conditions|closed at set times): ([\s\S]+)$/, function (m, n, k, x) { return n + ", " + (k === "road conditions" ? "état des routes" : "fermé à certaines heures") + " : " + x; }]);
  // The route card: city traffic (moto.js trafficHtml)
  var AH2_TW = "(?: Picked the way through (.+?) that's (\\d+) min faster at that hour\\.)?";
  function ah2tw(c, n) { return c ? " A choisi le passage par " + c.replace(/ and /g, " et ") + ", plus rapide de " + n + " min à cette heure." : ""; }
  R.push([/^City traffic: about \+(\d+) min$/, "Circulation en ville : environ +$1 min"]);
  R.push([new RegExp("^through (.+) \\(there around (.+?)\\)\\." + AH2_TW + "$"), function (m, w, h, c, n) { return "par " + w.replace(/ and /g, " et ") + " (vers " + ah2clk(h) + ")." + ah2tw(c, n); }]);
  R.push([new RegExp("^Little city traffic through (.+) at that hour \\(there around (.+?)\\): about (\\d+) min faster than usual\\." + AH2_TW + "$"), function (m, w, h, k, c, n) { return "Peu de circulation en ville par " + w.replace(/ and /g, " et ") + " à cette heure (vers " + ah2clk(h) + ") : environ " + k + " min plus rapide que d'habitude." + ah2tw(c, n); }]);
  R.push([new RegExp("^Normal city traffic through (.+) \\(there around (.+?)\\)\\." + AH2_TW + "$"), function (m, w, h, c, n) { return "Circulation normale en ville par " + w.replace(/ and /g, " et ") + " (vers " + ah2clk(h) + ")." + ah2tw(c, n); }]);
  // The route card: closures (moto.js closuresHtml)
  R.push([/^Going around it adds (\d+) km, so the route goes through: check it before you go\.$/, "Le contourner ajoute $1 km, alors le parcours passe par là : vérifiez-le avant de partir."]);
  R.push([/^You chose to go around (\d+) spots?\.$/, function (m, n) { return "Vous avez choisi de contourner " + n + (n === "1" ? " endroit." : " endroits."); }]);
  // The route card: gas, surfaces, ferry, cell signal
  R.push([new RegExp("^" + AH2_D + " with no mapped gas$"), function (m, d) { return ah2n(d) + " sans essence cartographiée"; }]);
  R.push([/^from (.+) to (.+): more than your estimated (\d+) km range\.$/, "de $1 à $2 : plus que votre autonomie estimée de $3 km."]);
  R.push([/^is more than your estimated (\d+) km range\.$/, "dépasse votre autonomie estimée de $1 km."]);
  R.push([new RegExp("^" + AH2_D + " of (paved|good gravel|rough gravel or two-track|rough two-track|very rough)(?: on (.+))?\\.$"), function (m, d, g, n) { return ah2n(d) + " de " + ah2lc(tw(g.charAt(0).toUpperCase() + g.slice(1))) + (n ? " sur " + n : "") + "."; }]);
  R.push([/^: (.+)\. Check the sailings and if bikes need a booking\.$/, " : $1. Vérifiez les départs et si les motos doivent réserver."]);
  R.push([new RegExp("^About " + AH2_D + " likely with no cell signal$"), function (m, d) { return "Environ " + ah2n(d) + " probablement sans réseau cellulaire"; }]);
  R.push([new RegExp("^, the longest " + AH2_D + " \\(ISED's coverage data, an estimate\\)\\.$"), function (m, d) { return ", le plus long tronçon de " + ah2n(d) + " (données de couverture d'ISDE, une estimation)."; }]);
  R.push([/^Saved "(.+)"\. Find it under Saved routes\.$/, "« $1 » enregistré. Retrouvez-le sous Trajets enregistrés."]);
  // The ride bar
  R.push([new RegExp("^(?!starts )([^·]+?) " + AH2_D + " (away|on the route)$"), function (m, n, d, w) { return tw(n) + " à " + ah2n(d) + (w === "away" ? " à vol d'oiseau" : " sur le trajet"); }]);
  R.push([/^about ([\d,]+) km in the tank$/, function (m, k) { return "environ " + ah2n(k) + " km dans le réservoir"; }]);
  // The check-in alarm
  R.push([/^Check-in: (\d+) min$/, "Suivi : $1 min"]);
  R.push([/^Check-in alarm on: (\d+) minutes without moving while you ride\.$/, "Alarme de suivi activée : $1 minutes sans bouger pendant que vous roulez."]);
  R.push([/^No answer and a text to (.+) opens with where you are\.$/, function (m, n) { return "Sans réponse, un texto à " + (n === "your contact" ? "votre contact" : n) + " s'ouvre avec votre position."; }]);
  // Before the rule in rules.js that left this sentence's end in English: every way the alarm note can start.
  R.unshift([/^([\s\S]+?) For a crash far from signal, use your phone's Crash Detection or Emergency SOS via satellite, or a satellite messenger \(inReach, ZOLEO, SPOT\)\.$/, function (m, a) {
    var T = "utilisez la Détection des accidents ou SOS d'urgence par satellite de votre téléphone, ou un messager satellite (inReach, ZOLEO, SPOT).";
    var f = tt(a);
    if (f === a) { var g = tt(a + " For a crash far from signal, @@"); if (g.slice(-2) === "@@") return g.slice(0, -2) + T; }
    return f + " Pour un accident loin du réseau, " + T; }]);
  // My bike, rides list and a route's card (ADV routes)
  R.push([/^Electric: about ([\d,]+) km on a charge \(less on dirt and in the cold\)\. Change it to your range\.$/, function (m, k) { return "Électrique : environ " + ah2n(k) + " km par recharge (moins sur la terre et au froid). Ajustez selon votre autonomie."; }]);
  R.push([new RegExp("^" + AH2_D + " dirt$"), function (m, d) { return ah2n(d) + " de terre"; }]);
  R.push([/^(-?\d+)°C, ([\d.]+) mm rain$/, function (m, t, r) { return t + " °C, " + r.replace(".", ",") + " mm de pluie"; }]);
  R.push([/^usually open (.+)$/, function (m, s) { var x = new RegExp("^(" + MONRE + ") to (" + MONRE + ")$").exec(s); return "habituellement ouvert " + (x ? "de " + MON[x[1]] + " à " + MON[x[2]] : s); }]);
  R.push([/^Gas on the way \((\d+)\)$/, "Essence en chemin ($1)"]);
  R.push([/^Camping on the way \((\d+)\)$/, "Camping en chemin ($1)"]);
  R.push([/^Points in the file \((\d+)\)$/, "Points du fichier ($1)"]);
  // Trips: riders, bikes and gas (moto-trip.js)
  R.push([/^about ([\d,]+) km a (tank|charge)(?: \(([\d.]+) L, ([\d.]+) L\/100 km\))?(, from My bike)?$/, function (m, k, w, l, c, mine) {
    return "environ " + ah2n(k) + " km par " + (w === "tank" ? "plein" : "recharge") + (l ? " (" + l.replace(".", ",") + " L, " + c.replace(".", ",") + " L/100 km)" : "") + (mine ? ", selon Ma moto" : ""); }]);
  R.push([/^(.+): about ([\d,]+) km a (tank|charge)\.$/, function (m, n, k, w) { return n + " : environ " + ah2n(k) + " km par " + (w === "tank" ? "plein" : "recharge") + "."; }]);
  R.push([/^Start: (.+)$/, "Départ : $1"]);
  R.push([/^, about (\d+) km before it's down to 20% of the tank\. The gas check below uses each bike's own range\.$/, ", environ $1 km avant de descendre à 20 % du réservoir. La vérification d'essence ci-dessous utilise l'autonomie de chaque moto."]);
  R.push([new RegExp("^\\((.+), about (\\d+) km with 20% left\\): gas mapped at least every " + AH2_D + "\\.$"), function (m, n, k, d) { return "(" + n + ", environ " + k + " km avec 20 % restant) : essence cartographiée au moins tous les " + ah2n(d) + "."; }]);
  R.push([new RegExp("^(.+): " + AH2_D + " with no gas mapped$"), function (m, n, d) { return n + " : " + ah2n(d) + " sans essence cartographiée"; }]);
  R.push([/^From (.+) to (.+), more than (.+)'s (\d+) km with 20% left\. About (\d+) L more would cover it \(estimate\)\.$/, "De $1 à $2, plus que les $4 km avec 20 % restant de $3. Environ $5 L de plus suffiraient (estimation)."]);
  R.push([new RegExp("^" + AH2_D + " · (\\d+) (stations?) · longest gap " + AH2_D + "$"), function (m, d, n, s, g) { return ah2n(d) + " · " + n + " " + s + " · plus long écart " + ah2n(g); }]);
  R.push([new RegExp("^Longest stretch with no gas mapped: " + AH2_D + "\\.$"), function (m, d) { return "Plus long tronçon sans essence cartographiée : " + ah2n(d) + "."; }]);
  R.push([/^: no bike picked, so not checked against a range\.$/, " : aucune moto choisie, donc pas comparé à une autonomie."]);
  R.push([/^(.+): electric, and chargers aren't mapped here\.$/, "$1 : électrique, et les bornes de recharge ne sont pas cartographiées ici."]);
  // Trips: scenic places, where you sleep, the weather
  R.push([/^(\d+) places?$/, function (m, n) { return n + (n === "1" ? " endroit" : " endroits"); }]);
  R.push([/^(.+) · km (\d+) of day (\d+)$/, function (m, k, km, d) { return tt(k) + " · km " + km + " du jour " + d; }]);
  R.push([/^(\(no signal to look again\)\. )?(Some of the route couldn't be checked \(the server was busy\)\. )?Mapped on OpenStreetMap within 2 km of your routes, checked (.+?)\. Some are on private land or behind a gate: what's mapped isn't always open to visit\.( Photos from Wikipedia and Wikimedia Commons\.)?$/, function (m, o, p, w, ph) {
    return (o ? "(pas de réseau pour chercher de nouveau). " : "") + (p ? "Une partie de l'itinéraire n'a pas pu être vérifiée (le serveur était occupé). " : "") + "Cartographiés dans OpenStreetMap à moins de 2 km de vos itinéraires, vérifiés le " + ah2when(w) + ". Certains sont sur des terres privées ou derrière une barrière : ce qui est cartographié n'est pas toujours ouvert aux visiteurs." + (ph ? " Photos de Wikipédia et de Wikimedia Commons." : ""); }]);
  R.push([/^Same as night (\d+): (.+)$/, "Comme la nuit $1 : $2"]);
  R.push([new RegExp("^(.+) \\((campground|BC rec site|motel|hotel|guest house|hostel|cabin|place)(?:, " + AH2_D + " from the end of day (\\d+))?\\)$"), function (m, n, k, d, j) { return n + " (" + ah2lc(tw(k)) + (d ? ", à " + ah2n(d) + " de la fin du jour " + j : "") + ")"; }]);
  R.unshift([/^Saved forecast from (.+)$/, function (m, w) { return "Prévision enregistrée du " + ah2when(w); }]);
  // Before rules.js's general date rule, which read these as a date.
  R.unshift([/^(\(no signal now\)\. |Checked (.+?)\. )?Weather where you sleep, a weather model's estimate \(Open-Meteo, the middle of up to three models\)(, about two weeks ahead at most: come back closer to the trip)?\. Passes and high roads on the way can be colder, wetter and windier, with snow\.$/, function (m, a, c, far) {
    return (!a ? "" : c ? "Vérifié le " + ah2when(c) + ". " : "(pas de réseau en ce moment). ") + "Météo là où vous dormez, une estimation d'un modèle météo (Open-Meteo, la valeur du milieu de trois modèles au plus)" + (far ? ", environ deux semaines à l'avance au plus : revenez plus près du voyage" : "") + ". Les cols et les routes en altitude en chemin peuvent être plus froids, plus mouillés et plus venteux, avec de la neige."; }]);
  R.push([/^In your trip: (.+)$/, "Dans votre voyage : $1"]);
  R.push([/^(.+) for every night: change any night under Where you sleep\.$/, "$1 pour chaque nuit : changez n'importe quelle nuit sous Où vous dormez."]);
  // Directions (go-there.js)
  R.push([/^via ([^·]+)$/, "par $1"]);
  R.push([/^arrive about ([^·]+)$/, function (m, h) { return "arrivée vers " + ah2clk(h); }]);
  // The group ride dialog (live.js)
  R.push([/^(\d+) min ago$/, "il y a $1 min"]);
  R.push([/^(\d+) h (\d+) min ago$/, "il y a $1 h $2 min"]);
  R.push([/^Since (.+?), (?:last sent (.+?) ago|(waiting for your location…))\.? Stops by itself at (.+?)(?:\. Back by (.+?))?\.$/, function (m, s, a, w, u, b) {
    return "Depuis " + ah2clk(s) + ", " + (w ? "en attente de votre position… " : "dernier envoi il y a " + a + ". ") + "S'arrête d'elle-même à " + ah2clk(u) + (b ? ". De retour à " + ah2clk(b) : "") + "."; }]);
  R.push([/^overdue by (.+)$/, "en retard de $1"]);
  R.push([/^back by (.+)$/, function (m, h) { return "de retour à " + ah2clk(h); }]);
  R.push([/^(\d{1,2}:\d\d [ap]\.?m\.?) \((\d+) h\)$/, function (m, h, n) { return ah2clk(h) + " (" + n + " h)"; }]);
  R.push([/^Showing (\d+) people's live locations$/, "Affichage de la position en direct de $1 personnes"]);
  R.push([/^Showing (.+) live location$/, "Affichage de la position en direct de $1"]);
  R.push([/^(.+)'s group ride: see every rider on one map, and tap Join the group ride to show on it too:$/, "Sortie en groupe de $1 : voyez tous les motocyclistes sur une seule carte, et touchez Se joindre à la sortie en groupe pour y apparaître aussi :"]);
  // Before rules.js's catch-all "Couldn't load …", which read it as a list.
  R.unshift([/^Couldn't load the live location: (.+?)\.?$/, function (m, x) { return "Impossible de charger la position en direct : " + tw(x) + "."; }]);
  // Ask's moto answers (ask.js)
  R.push([/^(Other )?ADV routes near (.+)$/, function (m, o, n) { return (o ? "Autres itinéraires ADV" : "Itinéraires ADV") + " près " + (n === "you" ? "de vous" : n === "the middle of the map" ? "du milieu de la carte" : "de " + n); }]);
  R.push([/^No ADV route like that within (\d+) km of (.+?)(: plan your own routes in the trip)?\.$/, function (m, k, n, p) { return "Aucun itinéraire ADV comme celui-là dans un rayon de " + k + " km " + (n === "you" ? "de vous" : n === "the middle of the map" ? "du milieu de la carte" : "de " + n) + (p ? " : planifiez vos propres itinéraires dans le voyage" : "") + "."; }]);
  R.push([/^Open (.+): gas, camping, riding access$/, "Ouvrir $1 : essence, camping, accès pour rouler"]);
  R.push([/^Finding (.+)…$/, "Recherche de $1…"]);
  R.push([/^Couldn't find (.+) on the map\. Say where you start, like “from Squamish”, or turn on your location \(◎ on the map\) and say “from here”\.$/, function (m, x) { return "Impossible de trouver " + ah2q(x).replace(/, /g, ", ") + " sur la carte. Dites d'où vous partez, comme « from Squamish », ou activez votre position (◎ sur la carte) et dites « from here »."; }]);
  R.push([/^Couldn't find (.+) on the map: left out\. Tap the map to add it once the route is drawn\.$/, function (m, x) { return "Impossible de trouver " + ah2q(x) + " sur la carte : laissé de côté. Touchez la carte pour l'ajouter une fois l'itinéraire tracé."; }]);
  R.push([/^A loop from (.+)$/, "Une boucle à partir de $1"]);
  R.push([/^A ride from (.+?)((?:, via [^,]+?)*)(?: to ([^,]+?))?(, and back)?$/, function (m, a, v, b, back) { return "Une balade à partir de " + a + (v ? v.replace(/, via /g, ", par ") : "") + (b ? " jusqu'à " + b : "") + (back ? ", aller-retour" : ""); }]);
  R.push([/^to (?!the |be |go |do |see |get |make |try |add |use |ride |plan )(.+)$/, "à $1"]);
  R.push([/^(Most dirt|Mix|Paved back roads), for your bike, on OpenStreetMap roads \(Valhalla\)\. Its card shows the surfaces, closures and gas on the way\. Roads and conditions change faster than any map\.$/, function (m, s) { return tw(s) + ", pour votre moto, sur les routes d'OpenStreetMap (Valhalla). Sa fiche montre les surfaces, les fermetures et l'essence en chemin. Les routes et les conditions changent plus vite que n'importe quelle carte."; }]);
  R.push([/^(\d+)% dirt$/, "$1 % de terre"]);
  R.push([/^grade ([1-5])$/, "cote $1"]);
  R.push([new RegExp("^starts " + AH2_D + " away$"), function (m, d) { return "départ à " + ah2n(d); }]);
  R.push([new RegExp("^(" + MONRE + ") to (" + MONRE + ")$"), function (m, a, b) { return MON[a] + " à " + MON[b]; }]);
  // Before rules.js's own versions: the "you didn't say how long" note comes before the period, and a weekday is lowercase in French.
  R.unshift([/^of about (.+?)( of riding \(estimate\))?( \(you didn't say how long: type it, like “250 km loop”\))?\. The app picks two points on the way to make it that long, checked with the route planner: (gas stations|gas stations, campsites or BC rec sites)\.$/, function (m, x, r, g, k) {
    return "d'environ " + x + (r ? " de route (estimation)" : "") + (g ? " (vous n'avez pas dit combien de temps : écrivez-le, comme « 250 km loop »)" : "") + ". L'appli choisit deux points en chemin pour lui donner cette longueur, vérifiés avec le planificateur d'itinéraire : " + (k === "gas stations" ? "des stations-service." : "des stations-service, des terrains de camping ou des sites récréatifs de la C.-B."); }]);
  R.unshift([/^Start a (\d+)-day moto trip from (where you are|the middle of the map|.+), (today|tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/, function (m, n, w, d) {
    return "Commencer un voyage moto de " + n + " jours " + (w === "where you are" ? "à partir d'où vous êtes" : w === "the middle of the map" ? "à partir du milieu de la carte" : "au départ de " + w) + ", " +
      { today: "aujourd'hui", tomorrow: "demain", Monday: "lundi", Tuesday: "mardi", Wednesday: "mercredi", Thursday: "jeudi", Friday: "vendredi", Saturday: "samedi", Sunday: "dimanche" }[d]; }]);
  R.push([/^Season: (.+)$/, function (m, x) { return "Saison : " + x.replace(/\bspring\b/g, "printemps").replace(/\bsummer\b/g, "été").replace(/\bautumn\b|\bfall\b/g, "automne").replace(/\bwinter\b/g, "hiver"); }]);
