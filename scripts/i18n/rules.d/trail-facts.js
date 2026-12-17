  // Mountain biking: the facts line above a trail's park or club description (index.html officialAbout, 2026-12-15):
  // "Club rating: Blue square", "Map letter K". Helpers are named tfc* so they never clash.
  var tfcWho = { "Park": "du parc", "Club": "du club", "Association": "de l'association", "District of North Vancouver": "du District of North Vancouver", "Tourism Calgary": "de Tourism Calgary" };
  R.push([/^(Park|Club|Association|District of North Vancouver|Tourism Calgary) rating: (.+)$/, function (m, w, l) { return "Niveau " + tfcWho[w] + " : " + tt(l); }]);
  R.push([/^Rating: (.+)$/, function (m, l) { return "Niveau : " + tt(l); }]);
  R.push([/^Map letter ([A-Z])$/, function (m, l) { return "Lettre " + l + " sur la carte"; }]);
