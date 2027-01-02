  // webcams.js: a picture stuck for days (2026-12-31).
  R.push([/^This picture hadn't changed since (.+) when checked (.+)\.$/, function (m, a, b) { return "Image inchangée depuis le " + ah2clk(dt(a)) + " lors de la vérification du " + ah2clk(dt(b)) + "."; }]);
