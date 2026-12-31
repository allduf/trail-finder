  // Trail grades (grades.js): a refused grade, said once the trail's card is closed ("Trail name: Couldn't save...").
  R.push([/^(?:(.+): )?Couldn't save your grade: (.+)\.$/, function (m, n, e) { return (n ? n + " : " : "") + "Impossible d'enregistrer votre niveau : " + tt(e) + "."; }]);
