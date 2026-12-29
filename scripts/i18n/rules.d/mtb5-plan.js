  // MTB bug hunt pass 5 (2026-12-18), Plan a route, Loops and Ask (planner.js, loops.js, ask.js).
  // A forest road of a saved ride that can't be found again (planner.js); the line may follow a "Left out, closed…" one
  // (rules.d/mtb-hunt.js splits the two).
  R.push([/^Left out, forest road not found again: (.+)\.$/, function (m, l) { return (l.indexOf(", ") >= 0 ? "Laissés de côté, chemins forestiers introuvables : " : "Laissé de côté, chemin forestier introuvable : ") + l + "."; }]);
  // A forest road of a kept ride whose roads file did not load this time (late, or no signal): it stays in the kept plan.
  R.push([/^Left out, forest roads not loaded yet: (.+)\.$/, function (m, l) { return (l.indexOf(", ") >= 0 ? "Laissés de côté, chemins forestiers pas encore chargés : " : "Laissé de côté, chemins forestiers pas encore chargés : ") + l + "."; }]);
  // A loop's parking lot with no name on the map, more than 1 km from the nearest loop trail (loops.js; also the
  // planner's Start line).
  R.push([/^Parking lot about (\d+(?:[.,]\d+)?) (km|m|mi|ft) from (.+)$/, function (m, x, u, n) { return "Stationnement à environ " + x.replace(".", ",") + " " + (u === "ft" ? "pi" : u) + " de " + n; }]);
  // Ask's loam line with the time of a reading from the ready-made file (ask.js). A time from tfAsOf: today's is only
  // the hour ("9 h 12"), another day's has its month ("17 déc., 9 h 12").
  R.push([/^Loam is an estimate from Open-Meteo soil moisture, as of (.+): the ground can differ\.$/, function (m, w) {
    return "Le loam est une estimation tirée de l'humidité du sol d'Open-Meteo, en date " + (/[a-zéû]{3}/i.test(w) ? "du " : "de ") + w + " : le terrain peut être différent."; }]);
