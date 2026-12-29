  // Rider reports in the Closures and warnings layer (closures.js, MTB bug hunt P18, 2026-12-17): ", says a rider today."
  R.push([/^, says a rider (today|yesterday|(\d+) days ago)\.$/, function (m, a, d) { return ", selon un cycliste, " + (a === "today" ? "aujourd'hui" : a === "yesterday" ? "hier" : "il y a " + d + " jours") + "."; }]);
