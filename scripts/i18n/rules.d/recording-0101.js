  // alex's recordings of 2027-01-01: when the loam, the snow and the day's weather were read.
  (function () {
    var at = function (w) { return (/[a-zéû]{3}/i.test(w) ? "le " : "à ") + w; };
    R.unshift([/^Soil: Open-Meteo, read (.+)$/, function (m, w) { return "Sol : Open-Meteo, lu " + at(w); }]);
    R.unshift([/^Snow: Environment Canada snow stations, (measured|read) (.+)$/, function (m, v, w) { return "Neige : stations de neige d'Environnement Canada, " + (v === "read" ? "lue " : "mesurée ") + at(w); }]);
    R.unshift([/^Snow: Environment Canada snow analysis, read (.+)$/, function (m, w) { return "Neige : analyse de neige d'Environnement Canada, lue " + at(w); }]);
    R.unshift([/^Snow: Open-Meteo snow depth( in places)?, read (.+)$/, function (m, p, w) { return "Neige : épaisseur de neige Open-Meteo" + (p ? " par endroits" : "") + ", lue " + at(w); }]);
    R.unshift([/^Weather models' estimate, read (.+)$/, function (m, w) { return "Estimation des modèles météo, lue " + at(w); }]);
  })();
