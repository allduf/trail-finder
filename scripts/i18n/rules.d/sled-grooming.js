  // Skiing: snowmobile club conditions by zone (winter.js zonesHtml, 2026-12-13).
  R.push([/^(\d+) of (\d+) open$/, function (m, a, b) { return a + " sur " + b + " ouverts"; }]);
  R.push([/^prices checked today$/, function () { return "prix vérifiés aujourd'hui"; }]);
  R.push([/^prices checked yesterday$/, function () { return "prix vérifiés hier"; }]);
  R.push([/^prices checked (\d+) days ago$/, function (m, n) { return "prix vérifiés il y a " + n + " jours"; }]);
