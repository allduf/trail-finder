  // MTB bug hunt round 2 (2026-12-15): a rider photo that couldn't go up says why in our own words.
  R.push([/^Couldn't upload: (.+)\.$/, function (m, w) { return "Impossible de téléverser : " + tt(w) + "."; }]);
