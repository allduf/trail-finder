// Skiing's crevasse and avalanche reports (road-reports.js set "hazard", glaciers.js rider pins; 2026-12-16).
  R.push([/^([\d,]+) m away$/, function (m, n) { return "à " + n.replace(/,/g, " ") + " m"; }]);
  R.unshift([/^Crevasse seen, rider report, (.+)$/, function (m, d) { return "Crevasse vue, signalement d'un usager, " + dt(d); }]);
