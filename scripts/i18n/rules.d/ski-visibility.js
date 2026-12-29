  // Skiing's This spot card: where the visibility row comes from and when it was read (winter.js spotVis).
  R.push([/^Middle value of (\d+) weather models, through Open-Meteo(?:, read (.+))?\.$/, function (m, n, t) { return "Valeur du milieu de " + n + " modèles météo, par Open-Meteo" + (t ? ", lue " + (/^\d{1,2}(?: h|:)/.test(t) ? "à " : "") + tt(t) : "") + "."; }]);
