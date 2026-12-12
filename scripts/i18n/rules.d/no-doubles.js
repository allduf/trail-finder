  // Never the same information twice (2026-12-12): the Today card names places in the same avalanche forecast area once.
  R.push([/^The same forecast area covers (.+)\.$/, function (m, n) { return "Le même secteur de prévision couvre " + n + "."; }]);
  // Every condition shows when it was read (2026-12-12). Times come as toLocaleTimeString writes them.
  R.push([/^Weather read at (.+)\.$/, function (m, t) { return "Météo lue à " + t + "."; }]);
  R.push([/^Loam read at (.+)\.$/, function (m, t) { return "Loam lu à " + t + "."; }]);
