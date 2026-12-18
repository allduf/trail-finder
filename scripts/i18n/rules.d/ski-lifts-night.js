  // Lift card before its opening time (live check 2026-12-18).
  R.push([/^The resort's report was read before its opening time, (.+)\.$/, function (m, t) { return "Le rapport de la station a été lu avant son heure d'ouverture, " + t + "."; }]);
