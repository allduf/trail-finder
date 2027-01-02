  // Alarms and emergency test (2027-01-02): trip plans with their time zone, the check-in text with no location.
  R.push([/^These times are (.+ time)\.$/, function (m, z) { return "Ces heures sont à l'" + hp2tz(z) + "."; }]);
  R.unshift([/^Delete your trip to (.+)\? (Votre contact .+|Your contact .+)$/, function (m, n, r) { return "Supprimer votre voyage : " + n + "? " + tt(r); }]);
  // The forecast note under a hike trip's and a bike trip's days: with the time it was checked in front, only some of its
  // words had French ("the middle of up au three models").
  var AT_FAR = "(, about two weeks ahead at most: come back closer to the trip)?";
  function atHead(m, w, u, f) { return (w ? "Vérifié " + hp2when(w) + (u ? " (mis à jour de lui-même)" : "") + ". " : /^\(no signal/.test(m) ? "(pas de signal en ce moment). " : ""); }
  function atFar(f) { return f ? ", environ deux semaines à l'avance au plus : revenez plus près du voyage" : ""; }
  R.unshift([new RegExp("^(?:\\(no signal now\\)\\. |Checked (.+?)( \\(updated by itself\\))?\\. )?Weather where you sleep, a weather model's estimate \\(Open-Meteo, the middle of up to three models\\)" + AT_FAR + "\\. (High point: .+|Add your hikes .+)$"), function (m, w, u, f, x) {
    return atHead(m, w, u) + "Météo où vous dormez, une estimation d'un modèle météo (Open-Meteo, le milieu de trois modèles au plus)" + atFar(f) + ". " + (x[0] === "H"
      ? "Point haut : l'endroit le plus élevé des randos de la journée (choisissez un jour à côté de chaque rando dans Vos randos; une rando sans jour compte pour chaque jour qui n'en a pas), son altitude d'après les données d'altitude de la carte, les mêmes modèles à cette altitude."
      : "Ajoutez vos randos pour voir aussi la météo à leur point haut. En altitude, il peut faire plus froid, plus humide et plus venteux qu'au camp."); }]);
  R.unshift([new RegExp("^(?:\\(no signal now\\)\\. |Checked (.+?)( \\(updated by itself\\))?\\. )?Weather and loam where you sleep each night, a weather model's estimate \\(Open-Meteo: the weather is the middle of up to three models; the Loam moisture index is from its soil moisture forecast at 1 p\\.m\\.\\)" + AT_FAR + "\\. The dirt on a trail can differ from the model's: shade, rock and drainage change it\\.$"), function (m, w, u, f) {
    return atHead(m, w, u) + "Météo et loam où vous dormez chaque nuit, une estimation d'un modèle météo (Open-Meteo : la météo est le milieu de trois modèles au plus; l'indice d'humidité du loam vient de sa prévision d'humidité du sol à 13 h)" + atFar(f) + ". La terre d'un sentier peut différer de celle du modèle : l'ombre, le roc et le drainage la changent."; }]);
  R.unshift([/^We're back from (.+), ((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), .+)\. You can delete the late alert\.$/, function (m, n, d) { return "Nous sommes de retour de " + n + ", " + hp2when(d) + ". Vous pouvez supprimer l'alerte de retard."; }]);
