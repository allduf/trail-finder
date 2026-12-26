  // This spot's Avalanche weather line without the snow numbers (alex 2026-12-18, N15).
  R.push([/^Weather models at ([\d,\s]+) m: wind up to (\d+) km\/h in the last day and the next 12 hours\.$/, function (m, e, w) { return "Modèles météo à " + e.replace(/,/g, " ") + " m : vent jusqu'à " + w + " km/h dans les 24 dernières heures et les 12 prochaines."; }]);
