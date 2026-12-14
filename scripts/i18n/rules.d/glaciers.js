  // Skiing: glacier outlines' sources and heights (glaciers.js, 2026-12-14). Helpers are named gl* so they never clash.
  function glY(a, b) { return b ? "de " + a + " à " + b : "de " + a; }
  function glN(x) { return x.replace(/(\d),(\d{3})/g, "$1 $2"); }
  R.push([/^Glacier outlines: (.+), from images of (\d{4})(?: to (\d{4}))?\.$/, function (m, s, a, b) { return "Contours des glaciers : " + s.replace(/ and /g, " et ") + ", d'après des images " + glY(a, b) + "."; }]);
  R.push([/^Glacier outlines: (.+)\.$/, function (m, s) { return "Contours des glaciers : " + s.replace(/ and /g, " et ") + "."; }]);
  R.push([/^Outline: (.+), from images of (\d{4})(?: to (\d{4}))?\.$/, function (m, s, a, b) { return "Contour : " + s + ", d'après des images " + glY(a, b) + "."; }]);
  R.push([/^Outline: (.+)\.$/, function (m, s) { return "Contour : " + s + "."; }]);
  R.push([/^From ([\d,  ]+ (?:m|ft)) to ([\d,  ]+ (?:m|ft)) high\.$/, function (m, a, b) { return "De " + glN(a) + " à " + glN(b) + " d'altitude."; }]);
