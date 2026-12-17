// Skiing's crevasse and avalanche reports (road-reports.js set "hazard", glaciers.js rider pins; 2026-12-16).
  R.push([/^([\d,]+) m away$/, function (m, n) { return "à " + n.replace(/,/g, " ") + " m"; }]);
  R.unshift([/^(\d+),(\d) km away$/, function (m, a, b) { return "à " + a + "," + b + " km"; }]);   // fr-CA numbers (units.js on the French page)
  R.push([/^(\d+) reports saved with no signal couldn't be posted\.$/, function (m, n) { return n + " signalements enregistrés sans réseau n'ont pas pu être publiés."; }]);
  R.unshift([/^Crevasse seen, rider report, (.+)$/, function (m, d) { return "Crevasse vue, signalement d'un usager, " + dt(d); }]);
