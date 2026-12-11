  // Avalanche audit 2026-12-11: a way's forecast for another day than today, and one that has expired (winter.js safeHtml).
  R.push([/^No route drawn: avalanche danger is High or Extreme here (?!today)(.+)\.$/, "Aucun itinéraire tracé : le danger d'avalanche est Élevé ou Extrême ici $1."]);
  R.push([/^The avalanche forecast used here expired (.+)\.$/, function (m, d) { return "La prévision d'avalanche utilisée ici a expiré le " + dt(d) + "."; }]);
  // slackcountry.js lightHtml: the line's light, with the band its rating is from.
  R.push([/^today: danger (\d) (Low|Moderate|Considerable|High|Extreme)(?: (in the alpine|in the treeline|below treeline))? on (simple|challenging|complex) terrain\.$/, function (m, n, r, b, c) {
    return "aujourd'hui : danger " + n + " " + { Low: "Faible", Moderate: "Modéré", Considerable: "Considérable", High: "Élevé", Extreme: "Extrême" }[r] + (b ? " " + { "in the alpine": "en alpin", "in the treeline": "à la limite forestière", "below treeline": "sous la limite forestière" }[b] : "") + " sur terrain " + { simple: "simple", challenging: "exigeant", complex: "complexe" }[c] + "."; }]);
