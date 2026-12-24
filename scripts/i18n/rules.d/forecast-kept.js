  // The last forecast kept on the phone (wxcheck.js, 2026-12-23), and an offline area named after a ski resort.
  R.push([/^For a spot about ([\d.,]+) (km|mi) from here\.$/, function (m, n, u) { return "Pour un endroit à environ " + n.replace(".", ",") + " " + u + " d'ici."; }]);
  R.push([/^Weather and snow: saved forecast read (.+?)\.$/, function (m, t) { return "Météo et neige : prévision enregistrée, lue le " + t + "."; }]);
  R.unshift([/^(Where you are|Middle of the map): weather models' estimate, saved forecast read (.+)$/, function (m, w, t) { return (w === "Where you are" ? "Là où vous êtes" : "Centre de la carte") + " : estimation des modèles météo, prévision enregistrée lue le " + t; }]);
  R.push([/^Area near (\D.*)$/, "Région près de $1"]);
  R.push([/^For a spot about ([\d.,]+) (km|mi) from here, at (.+)\.$/, function (m, n, u, h) { return "Pour un endroit à environ " + n.replace(".", ",") + " " + u + " d'ici, à " + h.replace(/,/g, " ").replace(/ ft$/, " pi") + "."; }]);
  R.push([/^Next (\d) days$/, "$1 prochains jours"]);
