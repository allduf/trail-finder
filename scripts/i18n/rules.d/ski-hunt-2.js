  // Skiing bug hunt, second pass (2026-12-17): lines with a number or a name in them.
  R.push([/^Freezing level now at the valley floor or lower, up to ([\d,.\s]+ (?:m|ft)) in the next day\.$/, function (m, h) { return "Isotherme 0 °C au fond des vallées ou plus bas en ce moment, jusqu'à " + h.replace(/(\d),(\d{3})/g, "$1 $2") + " d'ici demain."; }]);
  R.push([/^In the report of (.+?) at (.+):$/, function (m, t, r) { return "Dans le rapport de " + t + " à " + r + " :"; }]);
  R.push([/^(Where you are|Middle of the map): weather models' estimate, read (.+)$/, function (m, w, t) { return (w === "Where you are" ? "Là où vous êtes" : "Centre de la carte") + " : estimation des modèles météo, lue à " + t; }]);
