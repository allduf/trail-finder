  // Last French check before launch (2026-12-28): the trip plan, packing list, meals, catches and calendar events a rider
  // sends to a friend (trip-core.js inLang, one line at a time), the "This spot" and live location messages, and dates.
  // "Tue, Dec 29" read "mar., 29 déc.": no comma between the day and the date in French.
  var FL_WD = { Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam.", Sun: "dim.", Monday: "lundi", Tuesday: "mardi", Wednesday: "mercredi", Thursday: "jeudi", Friday: "vendredi", Saturday: "samedi", Sunday: "dimanche" };
  var FL_D = "(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), " + MONRE + "\\.? \\d{1,2}";
  R.unshift([new RegExp("^(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (" + MONRE + ")\\.? (\\d{1,2})(?:, (\\d{4}))?$"), function (m, d, mo, n, y) { return FL_WD[d] + " " + (n === "1" ? "1er" : n) + " " + MON[mo] + (y ? " " + y : ""); }]);
  // A length and the words of a trip: "2 nights", "day trip".
  function flN(s) { var m = /^(\d+) nights?$/.exec(s); return m ? m[1] + (m[1] === "1" ? " nuit" : " nuits") : s === "day trip" ? "sortie d'un jour" : s; }
  R.push([/^\d+ nights?$/, function (m) { return flN(m); }]);
  var FL_T = { "cabin trip": "Séjour en refuge", "hike trip": "Sortie rando", "bike trip": "Voyage vélo", "moto trip": "Voyage moto", "fishing trip": "Voyage de pêche", "hunting trip": "Voyage de chasse" };
  var FL_K = { "backcountry ski trip": "sortie de ski hors-piste", "camping trip": "voyage de camping", "hut-to-hut hiking trip": "randonnée de refuge en refuge", "backpacking trip": "longue randonnée",
    "bikepacking trip": "voyage de bikepacking", "mountain bike trip with a base camp": "voyage de vélo de montagne avec camp de base", "fishing, from shore": "pêche du bord", "fishing, from a boat": "pêche en bateau",
    "fishing, fly fishing (wading)": "pêche à la mouche, à gué", "fishing, ice fishing": "pêche sur la glace" };
  R.push([/^TRIP PLAN: (.+?) \((backcountry ski trip|camping trip|hut-to-hut hiking trip|backpacking trip|bikepacking trip|mountain bike trip with a base camp|fishing, (?:from shore|from a boat|fly fishing \(wading\)|ice fishing))\)$/, function (m, n, k) { return "PLAN DE VOYAGE : " + n + " (" + FL_K[k] + ")"; }]);
  R.push([/^Who: (.+?)(?: \((\d+) people\))?$/, function (m, w, n) { return "Qui : " + (w === "me" ? "moi" : w) + (n ? " (" + n + " personnes)" : ""); }]);
  // Before the older rules that took a part of these lines.
  R.unshift([new RegExp("^(First day|Day): (" + FL_D + ")(?:\\. Nights: (\\d+))?\\. Back( at the car| at the truck)? by (.+)$"), function (m, k, d, n, c, w) {
    return (k === "Day" ? "Jour : " : "Premier jour : ") + tt(d).replace(/\.$/, "") + "." + (n ? " Nuits : " + n + "." : "") + " De retour" + (c === " at the car" ? " à l'auto" : c ? " au camion" : "") + " au plus tard le " + hp2when(w); }]);
  R.unshift([/^Nights: (\d+)\. Back at the car by (.+)$/, function (m, n, w) { return "Nuits : " + n + ". De retour à l'auto au plus tard le " + hp2when(w); }]);
  R.unshift([new RegExp("^Going in: (" + FL_D + ")(?:, (.+) \\(([-\\d.]+, [-\\d.]+)\\), ([\\d.]+) km and (.+) up, about (.+))?$"), function (m, d, f, at, k, up, h) {
    if (!f) return "Départ : " + tt(d);
    var p = /^parking (beside|at) (?:(the winter parking)|(the parking lot)(?: by (.+))?|(the parking for )?(.+))$/.exec(f);
    f = f === "Your own way in" ? "votre propre accès" : !p ? f : p[2] ? "stationnement d'hiver" : p[3] ? "stationnement" + (p[4] ? " près de " + p[4] : "")
      : p[1] === "beside" ? "auto stationnée le long de " + (p[6] === "the paved road" ? "la route pavée" : p[6]) : "stationnement : " + p[6];
    return "Départ : " + tt(d) + ", " + f + " (" + at + "), " + k.replace(".", ",") + " km et " + up.replace(/(\d)[,\s](\d{3})/g, "$1\u00a0$2").replace(/ ft$/, " pi") + " de montée, environ " + h.replace(".", ","); }]);
  R.push([/^Way in: via (.+)$/, "Accès : par $1"]);
  R.push([/^Lines we may ski: (.+)$/, "Descentes possibles : $1"]);
  R.push([/^Hikes we plan: (.+)$/, "Randonnées prévues : $1"]);
  R.push([/^Walks we plan: (.+)$/, "Marches prévues : $1"]);
  R.push([/^Lines: (.+)$/, "Tracés : $1"]);
  R.push([/^Hunting zone: (.+)$/, "Zone de chasse : $1"]);
  R.push([/^(Cabin|Camp|Water|Boat launch|Start|Place): (.+ https:\/\/\S+)$/, function (m, k, x) { return { Cabin: "Refuge", Camp: "Camp", Water: "Plan d'eau", "Boat launch": "Rampe de mise à l'eau", Start: "Départ", Place: "Endroit" }[k] + " : " + x; }]);
  R.push([/^Cars park at: (.+)$/, "Les autos sont stationnées à : $1"]);
  R.push([/^(Car|Truck): (?!\d[\d.,]* (?:km|m|mi|ft)\b)(.+?)( at the parking above)?$/, function (m, k, x, p) { return (k === "Car" ? "Auto : " : "Camion : ") + x + (p ? " au stationnement ci-dessus" : ""); }]);
  R.push([/^Bikes: (.+)$/, "Motos : $1"]);
  R.push([/^- Day (\d+): (.+) \((\d+) km\), from ([-\d.]+, [-\d.]+)$/, "- Jour $1 : $2 ($3 km), depuis $4"]);
  R.unshift([new RegExp("^- (" + FL_D + "): (.+)$"), function (m, d, x) { return "- " + tt(d) + " : " + x; }]);
  R.push([/^Gear: (avalanche beacons, shovels, probes, first aid|first aid, bear spray, headlamps|first aid, bear spray, lights, bike tools and spares)(, satellite messenger)?, (\d+) days of food \+ a spare day$/, function (m, g, s, n) {
    return "Équipement : " + (/^av/.test(g) ? "DVA, pelles, sondes, premiers soins" : /headlamps$/.test(g) ? "premiers soins, chasse-ours, lampes frontales" : "premiers soins, chasse-ours, lumières, outils et pièces de vélo") + (s ? ", messager satellite" : "") + ", nourriture pour " + n + " jours + une journée de réserve"; }]);
  R.push([/^The cabin is run by (.+)\.$/, "Le refuge est géré par $1."]);
  // Back: the message that ends the late alert.
  R.unshift([/^(.+): back from (.+), ((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), .+)\. You can delete the late alert\.$/, function (m, w, n, d) { return (w === "We" ? "Nous sommes" : w + " :") + " de retour de " + n + ", " + hp2when(d) + ". Vous pouvez supprimer l'alerte de retard."; }]);
  var FL_OV = { "a backcountry ski trip": "une sortie de ski hors-piste", "a bikepacking trip": "un voyage de bikepacking", "a mountain bike trip": "un voyage de vélo de montagne", "a fishing trip": "un voyage de pêche",
    "a hiking trip": "une sortie de randonnée", "a hunting trip": "un voyage de chasse", "a motorcycle trip": "un voyage à moto" };
  // Calendar events (the late alert, the evening before, booking).
  R.push([/^Heard from (.+)\? \((.+) trip\)$/, function (m, w, n) { return "Des nouvelles de " + (w === "your friend" ? "votre proche" : w) + "? (" + n + ")"; }]);
  R.push([/^Not heard from (.+) yet\? If they haven't told you they're back, call (\d+) and say they're overdue on (.+)\.$/, function (m, w, n, k) { return "Pas encore de nouvelles de " + (w === "your friend" ? "votre proche" : w) + "? Si cette personne ne vous a pas dit qu'elle est de retour, appelez le " + n + " et dites qu'elle n'est pas revenue comme prévu d'" + (FL_OV[k] || "un voyage") + "."; }]);
  R.push([/^Not heard from (.+)\? Call (\d+)$/, function (m, w, n) { return "Pas de nouvelles de " + (w === "your friend" ? "votre proche" : w) + "? Appelez le " + n; }]);
  R.push([/^Open Trail Finder(?:: update| to update) your (.+) trip$/, "Ouvrez Trail Finder pour mettre à jour votre voyage : $1"]);
  R.push([/^Your trip starts tomorrow\. Open Trail Finder with signal: (.+) update by themselves\.$/, function (m, x) {
    var U = { "the trip's weather and loam estimate": "la météo et l'estimation du loam du voyage", "the trip's weather, avalanche danger and offline copy": "la météo, le danger d'avalanche et la copie hors ligne du voyage", "the trip's weather, fishing estimate and tides": "la météo, l'estimation de pêche et les marées du voyage",
      "the trip's weather and snow line": "la météo et la limite de la neige du voyage", "the trip's wind and weather": "le vent et la météo du voyage", "the trip's weather": "la météo du voyage" };
    return "Votre voyage commence demain. Ouvrez Trail Finder avec du réseau : mise à jour automatique (" + (U[x] || "le voyage") + ")."; }]);
  R.unshift([/^Book (.+) \(((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [^,)]+), (\d+ nights?|day trip)\)$/, function (m, n, d, l) { return "Réserver " + n + " (" + tt(d) + ", " + flN(l) + ")"; }]);
  R.push([/^Book (.+?)(?: for (\d+) (?:people|person)\.)$/, function (m, w, n) {
    w = w === "the cabin" ? "le refuge" : w === "the camp" ? "le camp" : w === "where you sleep" ? "l'endroit où vous dormez" : w === "what the trip needs (lodge, campsite, boat or guide)" ? "ce qu'il faut pour le voyage (pourvoirie, camping, bateau ou guide)" : w;
    return "Réservez " + w + " pour " + n + (n === "1" ? " personne." : " personnes."); }]);
  // A trip shared with a group, its packing list, meals and catches.
  R.unshift([/^(.+) (cabin trip|hike trip|bike trip|moto trip|fishing trip|hunting trip), ((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [^,]+), (\d+ nights?|day trip)\. Open it in Trail Finder to see the lines and add to the packing list, meals and costs:$/, function (m, n, k, d, l) {
    return FL_T[k] + " : " + n + ", " + tt(d) + ", " + flN(l) + ". Ouvrez-le dans Trail Finder pour voir les tracés et compléter la liste de bagages, les repas et les coûts :"; }]);
  R.unshift([/^Packing for (.+), ((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [^,]+), (\d+ nights?|day trip):$/, function (m, n, d, l) { return "Bagages pour " + n + ", " + tt(d) + ", " + flN(l) + " :"; }]);
  R.push([/^- (Breakfast|Lunch|Dinner): (.+)$/, function (m, k, x) { return "- " + { Breakfast: "Déjeuner", Lunch: "Dîner", Dinner: "Souper" }[k] + " : " + x; }]);
  R.push([/^Catches: (.+)$/, "Prises : $1"]);
  R.unshift([/^Catches on our (.+) trip \(((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), [^,]+), (\d+ nights?|day trip)\): (\d+) fish$/, function (m, n, d, l, q) { return "Prises pendant notre voyage " + n + " (" + tt(d) + ", " + flN(l) + ") : " + q + (q === "1" ? " poisson" : " poissons"); }]);
  // "- Rainbow trout, 45 cm, Woolly bugger, released (Dana), Tue, Dec 29"
  R.unshift([new RegExp("^- (.+?), (?:(\\d+) cm, )?(?:(.+), )?(kept|released)( \\([^)]*\\))?(?:, (" + FL_D + "))?$"), function (m, sp, cm, fly, k, by, d) { return "- " + tt(sp) + (cm ? ", " + cm + " cm" : "") + (fly ? ", " + fly : "") + (k === "kept" ? ", gardé" : ", remis à l'eau") + (by || "") + (d ? ", " + tt(d) : ""); }]);
  // "This spot" shared with a friend, and the live location link.
  R.push([/^([\d\s,.\u00a0]+ (?:m|ft)), (?:flat|faces ([NESW]{1,2}), (\d+)°)$/, function (m, h, a, g) { return h.replace(/(\d)[,\s](\d{3})/g, "$1\u00a0$2").replace(/ ft$/, " pi") + ", " + (a ? "orientation " + a.replace("W", "O") + ", " + g + "°" : "plat"); }]);
  R.push([/^(.+) is (riding|skiing|hunting|fishing|hiking|on the map)\. See where I am(?:, back by (.+))?:$/, function (m, n, k, b) { return n + " " + { riding: "roule", skiing: "fait du ski", hunting: "est à la chasse", fishing: "est à la pêche", hiking: "est en randonnée", "on the map": "est sur la carte" }[k] + ". Voyez où je suis" + (b ? ", de retour à " + hp2clk(hp2tz(b)) : "") + " :"; }]);
  R.push([/^Hunting light at (.+) \(Trail Finder\)$/, "Heures légales de chasse à $1 (Trail Finder)"]);
  // The bell's regions away from the home areas ("Around Bromont").
  R.push([/^Around (?!the |where )(.+)$/, "Autour de $1"]);
  // The fishing log's and harvest log's spreadsheet columns (ski-points.js colWord).
  var FL_COL = { Season: "Saison", Date: "Date", Time: "Heure", Species: "Espèce", Animal: "Animal", Zone: "Zone", Latitude: "Latitude", Longitude: "Longitude", Name: "Nom", Notes: "Notes", Fish: "Poisson", "Length (cm)": "Longueur (cm)",
    Kept: "Gardé", "Fly or lure": "Mouche ou leurre", "Air (C)": "Air (C)", "Wind (km/h)": "Vent (km/h)", "Pressure (hPa)": "Pression (hPa)", "Pressure trend": "Tendance de la pression", Moon: "Lune", Light: "Moment du jour", River: "Rivière",
    Flow: "Débit", Tide: "Marée", "Sea (C)": "Mer (C)" };
  R.push([/^Log column (.+)$/, function (m, c) { return FL_COL[c] || m; }]);
  // Two feeding times or more in a row, and a clock time on its own.
  R.push([/^\d{1,2}:\d\d [ap]\.m\. to \d{1,2}:\d\d [ap]\.m\.(?:, \d{1,2}:\d\d [ap]\.m\. to \d{1,2}:\d\d [ap]\.m\.)+$/, function (m) { return hp2clk(m).replace(/ to /g, " à "); }]);
  R.push([/^\d{1,2}:\d\d [ap]\.m\.$/, function (m) { return hp2clk(m); }]);
  R.unshift([/^Press Find new trails to see trails in Sea to Sky and the Sunshine Coast\.$/, "Appuyez sur Trouver de nouveaux sentiers pour voir les sentiers de Sea to Sky et de la Sunshine Coast."]);
  // A rider's road report on a route's closure list ("Rider report: Locked gate, 2 days ago (Dec 26), Test Rd. Reported
  // by riders, may be out of date"), alone or with the closures after it: only its first words had French.
  R.unshift([/^Rider report: ([^,]+), (today|yesterday|\d+ days? ago) \(([^)]+)\)(?:, (.+?))?\. Reported by riders, may be out of date(?:; (.+))?$/, function (m, k, a, d, r, x) {
    return "Signalement d'un motocycliste : " + tt(k).toLowerCase() + ", " + tt(a) + " (" + dt(d) + ")" + (r ? ", " + r : "") + ". Signalé par des motocyclistes, peut-être pas à jour" + (x ? "; " + tt(x) : ""); }]);
  R.unshift([/^From (.+), streamed by (.+), (shown from their own feed|on their own page)\.$/, function (m, c, s, w) { return "Source : " + c + ", diffusé par " + s + (w[0] === "s" ? ", affiché depuis leur propre flux." : ", sur leur propre page."); }]);
  R.unshift([/^(·? ?)up ([\d,. ]+ (?:m|ft)) · about (.+?)( ·)?$/, function (m, a, h, t, e) { return a + "montée " + h.replace(/ ft$/, " pi") + " · environ " + t.replace(/(\d)\.(\d)/g, "$1,$2") + (e || ""); }]);
  R.unshift([/^Add this to your calendar: it rings at (.+) if you haven't heard from (.+?)\.$/, function (m, w, n) { return "Ajoutez ceci à votre calendrier : une alarme sonne le " + hp2when(w) + " si vous n'avez pas eu de nouvelles de " + (n === "me" ? "moi" : n) + "."; }]);
  R.push([/^Saved (\S+): send it to your friend to open\.$/, "$1 est enregistré : envoyez-le à votre ami pour l'ouvrir."]);
  R.push([/^Book ([^().]+)$/, "Réserver $1"]);
  R.unshift([/^(.+) live webcam$/, "Webcam en direct : $1"]);
