  // MTB bug hunt (2026-12-15): Plan a route leaves out or refuses a trail closed now; a mapped rule that isn't months.
  R.push([/^(.+): (closed for the winter \(RMOW\)|closed on the map|closed \(Alberta Parks\)|closed \(Parks Canada\))\. Not added\.$/, function (m, n, r) { return n + " : " + tt(r) + ". Pas ajouté."; }]);
  R.unshift([/^(Left out, .+?\.) (Left out, .+)$/, function (m, a, b) { return tt(a) + " " + tt(b); }]);
  R.push([/^Closed( to bikes)? when: (.+) \(mapped as (.+)\)$/, function (m, b, w, t) { return "Fermé" + (b ? " aux vélos" : "") + " quand : " + dt(w) + " (cartographié comme " + t + ")"; }]);
