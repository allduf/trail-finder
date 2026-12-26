  // Skiing bug hunt, second pass (2026-12-17): lines with a number or a name in them.
  R.push([/^Freezing level now at the valley floor or lower, up to ([\d,.\s]+ (?:m|ft)) in the next day\.$/, function (m, h) { return "Niveau de gel au fond des vallées ou plus bas en ce moment, jusqu'à " + h.replace(/(\d),(\d{3})/g, "$1 $2") + " d'ici demain."; }]);
  R.push([/^In the report of (.+?) at (.+):$/, function (m, t, r) { return "Dans le rapport de " + t + " à " + r + " :"; }]);
  R.push([/^(Where you are|Middle of the map): weather models' estimate, read (.+)$/, function (m, w, t) { return (w === "Where you are" ? "Là où vous êtes" : "Centre de la carte") + " : estimation des modèles météo, lue à " + t; }]);
  // The avalanche card's issue line names the bulletin's own issuer (Parks Canada, Avalanche Québec...).
  R.push([/^by (.+), for the middle of the map\.$/, function (m, o) { return "par " + (o === "Parks Canada" ? "Parcs Canada" : o) + ", pour le centre de la carte."; }]);
  R.push([/^From (.+), for the middle of the map\.$/, function (m, o) { return "Source : " + (o === "Parks Canada" ? "Parcs Canada" : o) + ", pour le centre de la carte."; }]);
  R.push([/^The app found no lifts in (.+)'s lift report\.$/, function (m, r) { return "L'appli n'a trouvé aucune remontée dans le rapport de " + r + "."; }]);
  R.push([/^Every lift was closed in the resort's last lift report, (.+), with no report since\.$/, function (m, d) { return "Toutes les remontées étaient fermées dans le dernier rapport de la station, le " + d + ", sans rapport depuis."; }]);
