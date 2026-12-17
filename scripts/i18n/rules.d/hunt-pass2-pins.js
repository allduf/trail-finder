  // Hunting pins, My hunts, What works, camera checks and the compass card (Fable Hunting bug hunt pass 2, 2026-12-14,
  // M13). Helpers are named hp2* so they never clash.
  var HP2_DIR = { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SO", W: "O", NW: "NO" }, HP2_D = "(N|NE|E|SE|S|SW|W|NW)";
  // A hunting pin's kind in a hunt's line: "tree stand", "2 sightings" (hunts.js kindsLine: lower case, an s for several).
  var HP2_KIND = { "trail camera": ["caméra de chasse", "caméras de chasse"], tracks: ["pistes", "pistes"], saline: ["saline", "salines"], cache: ["cache", "caches"],
    "tree stand": ["mirador", "miradors"], sighting: ["observation", "observations"], rub: ["frottis", "frottis"], scrape: ["grattage", "grattages"],
    "bedding area": ["aire de repos", "aires de repos"], "game trail": ["sentier de gibier", "sentiers de gibier"], water: ["eau", "eau"],
    "feeding area": ["aire d'alimentation", "aires d'alimentation"], "bait site": ["site d'appâtage", "sites d'appâtage"], "shed antlers": ["bois tombés", "bois tombés"],
    harvest: ["récolte", "récoltes"], camp: ["camp", "camps"], other: ["autre", "autres"] };
  R.push([/^(?:(\d+) )?(trail camera|tracks|saline|cache|tree stand|sighting|rub|scrape|bedding area|game trail|water|feeding area|bait site|shed antlers|harvest|camp|other)s?$/,
    function (m, n, k) { return (n ? n + " " : "") + HP2_KIND[k][n ? 1 : 0]; }]);
  R.push([/^(Hunts|Harvests|Cameras) \((\d+)\)$/, function (m, w, n) { return { Hunts: "Chasses", Harvests: "Récoltes", Cameras: "Caméras" }[w] + " (" + n + ")"; }]);
  R.push([/^(\d{4}-\d\d) season$/, "Saison $1"]);
  R.push([/^(\d+) hunts?$/, function (m, n) { return n + (n > 1 ? " chasses" : " chasse"); }]);
  R.push([/^(\d+ min|\d+ h(?: \d\d)?) out$/, "$1 sur le terrain"]);
  R.push([/^animals on (\d+)$/, function (m, n) { return "gibier trouvé à " + n + (n > 1 ? " chasses" : " chasse"); }]);
  // "lun. 14 déc., 23 h 49 to 23 h 53" (the day and times are already in French: hunts.js writes them in the app's language)
  R.push([/^(.+), (\d{1,2} h(?: \d\d)?) to (\d{1,2} h(?: \d\d)?)$/, "$1, de $2 à $3"]);
  R.push([new RegExp("^Wind " + HP2_D + " (\\d+) km/h$"), function (m, d, v) { return "Vent " + HP2_DIR[d] + " " + v + " km/h"; }]);
  R.push([/^([\d.,]+) mm rain$/, "$1 mm de pluie"]);
  R.push([new RegExp("^From " + HP2_D + "$"), function (m, d) { return "Du " + HP2_DIR[d]; }]);
  R.push([/^You found animals on (\d+) of (\d+) hunts\.$/, "Vous avez trouvé du gibier à $1 de vos $2 chasses."]);
  function hp2top(x) {
    var m = /^wind from (N|NE|E|SE|S|SW|W|NW)$/.exec(x);
    if (m) return "vent du " + HP2_DIR[m[1]];
    if (x === "calm wind") return "vent calme";
    var c = x.charAt(0).toUpperCase() + x.slice(1), f = D[x] || D[c];
    return f ? f.charAt(0).toLowerCase() + f.slice(1) : x;
  }
  R.push([/^Best so far: (.+)\.$/, function (m, x) { return "Le meilleur jusqu'ici : " + x.split(", ").map(hp2top).join(", ") + "."; }]);
  R.push([/^A hunt counts when you saved a sighting, tracks, a rub, scrape, bed or harvest point while you were out\. (?:Weather is in for (\d+) of (\d+)\. )?More hunts make the patterns surer\.$/,
    function (m, a, b) { return "Une chasse compte quand vous avez enregistré une observation, des pistes, un frottis, un grattage, une couche ou une récolte pendant votre sortie. " + (a != null ? "La météo est arrivée pour " + a + " de " + b + ". " : "") + "Plus de chasses rendent les tendances plus sûres."; }]);
  R.push([/^Track a few hunts and this shows when you find animals: the wind, pressure, moon, time of day and cold on the hunts you saved a sighting, sign or harvest, next to the ones you didn't\.(?: (\d+) so far, 3 needed\.)?$/,
    function (m, n) { return "Tracez quelques chasses et ceci montre quand vous trouvez du gibier : le vent, la pression, la lune, l'heure et le froid des chasses où vous avez enregistré une observation, des signes ou une récolte, à côté des autres." + (n ? " " + n + " jusqu'ici, il en faut 3." : ""); }]);
  // Trail cameras and their checks
  R.push([/^(\d+) checks?, last (.+)$/, function (m, n, d) { return n + (n > 1 ? " vérifications" : " vérification") + ", la dernière le " + d; }]);
  R.push([/^(\d+) animals seen$/, function (m, n) { return n + (n > 1 ? " animaux vus" : " animal vu"); }]);
  R.push([/^(\d+) seen$/, function (m, n) { return n + (n > 1 ? " vus" : " vu"); }]);
  // A saved point's card and form
  R.push([/^Saved (\d{1,2}(?:er)? \S+ \d{4})$/, "Enregistré le $1"]);
  R.push([/^Pin shows (.+), with \+(\d+)\.$/, function (m, k, n) { return "L'épingle montre " + tw(k) + ", avec +" + n + "."; }]);
  // (a truck's own name ends with its day, "Truck, Dec 14": the date rule then hands over the first half, with no ")")
  R.push([/^Finding you… \(to (.+?)(\))?$/, function (m, n, e) { return "Recherche de votre position… (vers " + tt(n) + (e || ""); }]);
  R.push([/^You're at (.+)$/, function (m, n) { return "Vous êtes à : " + tt(n); }]);
  // The compass card
  R.push([/^turn (\d+)° (left|right)$/, function (m, n, s) { return "tournez de " + n + "° à " + (s === "left" ? "gauche" : "droite"); }]);
