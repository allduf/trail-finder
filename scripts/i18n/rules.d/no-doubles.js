  // Never the same information twice (2026-12-12): the Today card names places in the same avalanche forecast area once.
  R.push([/^The same forecast area covers (.+)\.$/, function (m, n) { return "Le même secteur de prévision couvre " + n + "."; }]);
