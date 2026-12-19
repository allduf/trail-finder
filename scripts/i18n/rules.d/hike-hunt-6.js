  // Hiking and Hunting bug hunt (2026-12-18): parking spaces, charges in the app's words, the trip forecast's reasons.
  R.push([/^(\d+) parking spaces$/, "$1 places de stationnement"]);
  R.push([/^\$(\d+)(?:\.(\d{1,2}))?( an hour| a day| a night)?$/, function (m, d, c, u) { return d + (c ? "," + (c.length === 1 ? c + "0" : c) : "") + " $" + ({ " an hour": " l'heure", " a day": " par jour", " a night": " par nuit" }[u] || ""); }]);
  R.unshift([/^Couldn't load the forecast \((no signal or the weather service is busy|the weather service is busy|no signal|no camp yet|no place yet|no water yet|no forecast)\)\.$/, function (m, w) {
    return "Impossible de charger la prévision (" + ({ "no signal or the weather service is busy": "pas de signal ou service météo occupé", "the weather service is busy": "service météo occupé", "no signal": "pas de signal",
      "no camp yet": "pas encore de camp", "no place yet": "pas encore d'endroit", "no water yet": "pas encore de plan d'eau", "no forecast": "pas de prévision" }[w]) + ").";
  }]);
  R.push([/^times on this phone's clock \((.+)\)$/, "heures selon l'horloge de ce téléphone ($1)"]);
