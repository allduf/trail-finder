  // Skiing bug hunt 2027-01-01, third pass.
  R.push([/^Trail Finder keeps (\d+) trips: the oldest, (.+), was removed\.$/, "Trail Finder garde $1 sorties : la plus ancienne, « $2 », a été retirée."]);
  R.push([/^(\d+) of (\d+) people named$/, function (m, a, b) { return a + " personne" + (+a > 1 ? "s" : "") + " sur " + b + " nommée" + (+a > 1 ? "s" : ""); }]);
  R.push([/^(\d+) lifts? running, (\d+) with no status given$/, function (m, a, b) { return a + " remontée" + (+a > 1 ? "s" : "") + " en service, " + b + " sans état fourni"; }]);
  R.push([/^From the gondola's own page, checked (.+)\. No date could be read on it\.$/, function (m, a) { return "Selon la page de la télécabine, vérifiée " + tt(a) + ". Aucune date n'a pu y être lue."; }]);
  R.push([/^On the page of (.+):$/, "Sur la page de $1 :"]);
  R.push([/^\(outline: DataBC community watersheds, read (.+)\)$/, function (m, d) { return "(contour : bassins versants communautaires de DataBC, lu le " + tt(d) + ")"; }]);
  if (!AMB.Undo) AMB.Undo = [["#tfToast .tp-undo", "Annuler"]];
