  // Where to ride today (status.js, 2026-12-30): the place picked, and the snow lines said once.
  function quiRW(n) { return n === "All trails" ? "Tous les sentiers" : n.replace(/^(\d+) of (\d+) trails$/, "$1 sentiers sur $2"); }
  function neigeRW(s, w) { return (s === "Open-Meteo snow depth" ? "épaisseur de neige Open-Meteo" : stationNeige[s] || "analyse de neige d'Environnement Canada") + ", une estimation" + (w ? ", lue " + (/[a-zéû]{3}/i.test(w) ? "le " : "à ") + w : ""); }
  R.push([/^From (?!where you are|the middle of the map)(.+), within (\d+) km\. Loam is an estimate from Open-Meteo soil moisture, not a trail report\.$/,
    "À partir de $1, dans un rayon de $2 km. Le loam est une estimation tirée de l'humidité du sol d'Open-Meteo, pas un rapport de sentier."]);
  R.push([/^No trails within (\d+) km\. Pick another place above\.$/, "Aucun sentier dans un rayon de $1 km. Choisissez un autre endroit ci-dessus."]);
  R.push([/^under 1 km$/, "moins de 1 km"]);
  R.push([/^Snow: (Environment Canada snow analysis|Environment Canada snow analysis and stations|Environment Canada snow station nearby|Open-Meteo snow depth), an estimate(?:, read (.+))?$/, function (m, s, w) { return "Neige : " + neigeRW(s, w); }]);
  R.push([/^Up to about (\d+) cm(?: \((Environment Canada snow analysis|Environment Canada snow analysis and stations|Environment Canada snow station nearby|Open-Meteo snow depth), an estimate(?:, read (.+))?\))?$/, function (m, c, s, w) { return "Jusqu'à environ " + c + " cm" + (s ? " (" + neigeRW(s, w) + ")" : ""); }]);
  R.push([/^(The trail:|All trails|\d+ of \d+ trails)( likely under snow)?, up to about (\d+) cm(?: \((Environment Canada snow analysis|Environment Canada snow analysis and stations|Environment Canada snow station nearby|Open-Meteo snow depth), an estimate(?:, read (.+))?\))?$/, function (m, n, u, c, s, w) {
    return (n === "The trail:" ? "Le sentier :" : quiRW(n)) + (u ? " probablement sous la neige" : "") + ", jusqu'à environ " + c + " cm" + (s ? " (" + neigeRW(s, w) + ")" : ""); }]);
  R.unshift([/^(?:Now|As of (.+)) \(soil temperature estimate\)$/, function (m, w) { return (w ? "En date " + (/[a-zéû]{3}/i.test(w) ? "du " : "de ") + w : "Maintenant") + " (estimation de la température du sol)"; }]);
  R.push([/^(All trails|\d+ of \d+ trails) (now|as of (.+)) \(soil temperature estimate\)$/, function (m, n, a, w) {
    return quiRW(n) + " " + (w ? "en date " + (/[a-zéû]{3}/i.test(w) ? "du " : "de ") + w : "maintenant") + " (estimation de la température du sol)"; }]);
