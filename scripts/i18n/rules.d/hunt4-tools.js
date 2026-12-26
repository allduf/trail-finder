  // Hunting trip log, My hunts and the compass (Hunting bug hunt pass 4, 2026-12-25). Helpers are named ht4* so they never clash.
  var HT4_KIND = "(Seen|Sign|Heard|Shot at|Harvest|Note)";
  // The trip log's count chips: "Harvest: 1"
  R.push([new RegExp("^" + HT4_KIND + ": (\\d+)$"), function (m, k, n) { return tw(k) + "\u00a0: " + n; }]);
  // A line of the log: "Harvest: Moose × 2 · Bull / buck / male" (the species is typed by the hunter: in French when the app has it)
  R.push([new RegExp("^" + HT4_KIND + ": ([^·×]+?)( × \\d+)?(?: · (.+))?$"), function (m, k, sp, x, sex) { return tw(k) + "\u00a0: " + tt(sp) + (x || "") + (sex ? " · " + tt(sex) : ""); }]);
  R.push([/^(\d+) harvests? in the log\. Reporting, tagging and inspection rules are in the regulations\.$/,
    function (m, n) { return n + (n > 1 ? " récoltes" : " récolte") + " dans le journal. Les règles de déclaration, d'étiquetage et d'inspection sont dans la réglementation."; }]);
  // What works: the kinds of point that count (hunts.js SEEN), game trail and shed antlers named too
  R.push([/^A hunt counts when you saved a sighting, tracks, a rub, scrape, bed, game trail, shed antlers or harvest point while you were out\. (?:Weather is in for (\d+) of (\d+)\. )?More hunts make the patterns surer\.$/,
    function (m, a, b) { return "Une chasse compte quand vous avez enregistré une observation, des pistes, un frottis, un grattage, une couche, un sentier de gibier, des bois tombés ou une récolte pendant votre sortie. " + (a != null ? "La météo est arrivée pour " + a + " de " + b + ". " : "") + "Plus de chasses rendent les tendances plus sûres."; }]);
