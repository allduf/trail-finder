  // Lift card before its opening time (live check 2026-12-18).
  R.push([/^Not running yet today: opens at (.+)\.$/, function (m, t) { return "Pas encore en marche aujourd'hui : ouvre à " + t + "."; }]);
