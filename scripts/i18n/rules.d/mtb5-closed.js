  // MTB bug hunt pass 5 (2026-12-18), closures and conditions: closures.js, status.js, notify.js, clouds.js, radar.js.
  // A time from tfAsOf: today's is only the hour ("9 h 12": "à …"), another day's has its month ("17 déc., 9 h 12": "le …").
  function quand5c(w) { return /[a-zéû]{3}/i.test(w) ? "le " + w : "à " + w; }
  var AG5C = { "BC Parks": "BC Parks", "Alberta Parks": "Parcs Alberta", "Parks Canada": "Parcs Canada", "Ontario Parks": "Parcs Ontario", "Nova Scotia Parks": "Parcs Nouvelle-Écosse" };
  var WHY5C = { "closed (BC Parks)": "fermé (BC Parks)", "closed (Ontario Parks)": "fermé (Parcs Ontario)", "closed (Alberta Parks)": "fermé (Alberta Parks)", "closed (Nova Scotia Parks)": "fermé (Parcs Nouvelle-Écosse)", "partly closed (Alberta Parks)": "partiellement fermé (Parcs Alberta)" };
  // A notice's date and who posted it (closures.js cards and the layer's cards; status.js Where to ride today).
  R.push([/^posted (.+)$/, "publié le $1"]);
  R.push([/^, checked (.+)$/, function (m, w) { return ", vérifié " + quand5c(w); }]);
  R.push([/^Parks Canada bulletins, checked (.+)$/, function (m, w) { return "Bulletins de Parcs Canada, vérifiés " + quand5c(w); }]);
  R.push([/^(BC Parks|Alberta Parks|Parks Canada|Ontario Parks|Nova Scotia Parks), (checked )?(.+)$/, function (m, a, c, w) { return AG5C[a] + ", " + (c ? "vérifié " + quand5c(w) : w); }]);
  // A trail closed by a BC Parks notice or an Ontario Parks alert, or partly closed in Alberta Parks' report, where the
  // reason is shown (loops.js, planner.js, rider-trails.js).
  R.push([/^Left out, (closed \((?:BC|Ontario|Alberta|Nova Scotia) Parks\)|partly closed \(Alberta Parks\)): (.+?)( and (\d+) more)?\.$/, function (m, r, l, x, n) {
    var pl = x || l.indexOf(", ") >= 0 ? "s" : ""; return "Laissé" + pl + " de côté, " + WHY5C[r].replace("fermé", "fermé" + pl) + " : " + l + (x ? " et " + n + " autres" : "") + "."; }]);
  R.push([/^(.+): (closed \((?:BC|Ontario|Alberta|Nova Scotia) Parks\)|partly closed \(Alberta Parks\))\. Not added\.$/, function (m, n, r) { return n + " : " + WHY5C[r] + ". Pas ajouté."; }]);
  // Where to ride today (status.js): drawn at once from the middle of the map while the phone finds its place.
  R.push([/^From the middle of the map while your location is found, within (\d+) km\. Loam is an estimate from Open-Meteo soil moisture, not a trail report\.$/,
    "Depuis le centre de la carte, le temps de trouver votre position, dans un rayon de $1 km. Le loam est une estimation tirée de l'humidité du sol d'Open-Meteo, pas un rapport de sentier."]);
  // Snow, frozen ground and ice lines: "The trail" for an area of one, and "as of" a time for a reading from the file.
  function qui5c(n) { return n === "The trail" ? "Le sentier" : n === "All trails" ? "Tous les sentiers" : n.replace(/^(\d+) of (\d+) trails$/, "$1 sentiers sur $2"); }
  R.push([/^(The trail:|All trails|\d+ of \d+ trails) likely under snow \(up to about (\d+) cm, (Environment Canada snow analysis|Open-Meteo snow depth), an estimate(?:, as of (.+))?\)$/, function (m, n, c, f, w) {
    return (n === "The trail:" ? "Le sentier : " : qui5c(n) + " ") + "probablement sous la neige (jusqu'à environ " + c + " cm, " + (f === "Open-Meteo snow depth" ? "épaisseur de neige Open-Meteo" : "analyse de neige d'Environnement Canada") + ", une estimation" + (w ? ", en date " + (/[a-zéû]{3}/i.test(w) ? "du " : "de ") + w : "") + ")"; }]);
  R.push([/^(The trail|All trails|\d+ of \d+ trails): ground likely frozen (now|as of (.+)) \(soil temperature estimate\)$/, function (m, n, a, w) {
    return qui5c(n) + " : sol probablement gelé " + (w ? "en date " + (/[a-zéû]{3}/i.test(w) ? "du " : "de ") + w : "maintenant") + " (estimation de la température du sol)"; }]);
  R.push([/^The trail: ground likely froze overnight, so it may be icy in spots \(soil temperature estimate\)$/, "Le sentier : le sol a probablement gelé pendant la nuit, il peut donc être glacé par endroits (estimation de la température du sol)"]);
  // Loam alerts (notify.js): "Likely prime loam tomorrow", "Likely prime loam Saturday".
  R.push([/^Likely prime loam (tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/, function (m, d) {
    return "Loam probablement parfait " + ({ tomorrow: "demain", Monday: "lundi", Tuesday: "mardi", Wednesday: "mercredi", Thursday: "jeudi", Friday: "vendredi", Saturday: "samedi", Sunday: "dimanche" })[d]; }]);
  // The phone notifications line when the last save didn't go through, in plain words.
  R.unshift([/^On for this phone, but your latest changes didn't reach Trail Finder \((no signal or the server is busy)\)\. Tap Save to try again\.$/, "Activé pour ce téléphone, mais vos derniers changements ne se sont pas rendus à Trail Finder (pas de signal ou le serveur est occupé). Touchez Enregistrer pour réessayer."]);
  // Clouds and Rain radar forecast lines (clouds.js, radar.js): whose estimate, and when it was read.
  R.push([/^Estimate: Environment Canada (model \(Open-Meteo\)|RDPS model)(?:, read (.+))?$/, function (m, k, w) {
    return "Estimation : modèle " + (k === "RDPS model" ? "SRPD d'Environnement Canada" : "d'Environnement Canada (Open-Meteo)") + (w ? ", lu " + quand5c(w) : ""); }]);
