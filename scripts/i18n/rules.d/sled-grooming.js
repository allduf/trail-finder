  // Skiing: snowmobile club conditions by zone (winter.js zonesHtml, 2026-12-13).
  R.push([/^(\d+) of (\d+) open$/, function (m, a, b) { return a + " sur " + b + (a === "0" || a === "1" ? " ouvert" : " ouverts"); }]);
  R.push([/^prices checked today$/, function () { return "prix vérifiés aujourd'hui"; }]);
  R.push([/^prices checked yesterday$/, function () { return "prix vérifiés hier"; }]);
  R.push([/^prices checked (\d+) days ago$/, function (m, n) { return "prix vérifiés il y a " + n + " jours"; }]);
  R.push([/^prices checked (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}), (\d{4})$/, function (m, mo, d, y) {
    var M = { Jan: "janvier", Feb: "février", Mar: "mars", Apr: "avril", May: "mai", Jun: "juin", Jul: "juillet", Aug: "août", Sep: "septembre", Oct: "octobre", Nov: "novembre", Dec: "décembre" };
    return "prix vérifiés le " + (d === "1" ? "1er" : d) + " " + M[mo] + " " + y;
  }]);
  R.push([/^More clubs \((\d+)\)$/, function (m, n) { return "Autres clubs (" + n + ")"; }]);
