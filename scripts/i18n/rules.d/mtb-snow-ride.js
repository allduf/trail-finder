  // MTB: 15 cm of snow or more is too much to ride (alex 2027-01-01), in Ask's answers and the suggested loops.
  function jourNeige(d) { return d === "now" ? "en ce moment" : d === "today" ? "aujourd'hui" : d === "tomorrow" ? "demain" : /^on /.test(d) ? tt(d.slice(3)).toLowerCase() : d; }
  function srcNeige(s) { return s === "the Environment Canada snow analysis" ? "l'analyse de la neige d'Environnement Canada" : s === "the Environment Canada snow analysis and Open-Meteo snow depth" ? "l'analyse de la neige d'Environnement Canada et de l'épaisseur de neige Open-Meteo" : "l'épaisseur de neige Open-Meteo"; }
  R.unshift([/^Likely too much snow to ride near (.+?) (today|tomorrow|[^\s:]+): (\d+) cm or more on most trails \(estimate\)\.(?:( The nearest riding areas that read less snow come first\.)| No riding area within (\d+) km reads under (\d+) cm (.+)\.)?$/, function (m, w, d, cm, first, km, cm2, d2) {
    return "Probablement trop de neige pour rouler près " + near(w) + " " + jourNeige(d) + " : " + cm + " cm ou plus sur la plupart des sentiers (estimation)."
      + (first ? " Les secteurs les plus proches où il y a moins de neige viennent en premier." : km ? " Aucun secteur à moins de " + km + " km n'indique moins de " + cm2 + " cm " + jourNeige(d2) + "." : ""); }]);
  R.unshift([/^The riding areas that likely have too much snow to ride (.+) \((\d+) cm or more on most trails, estimate\) come last\.$/, function (m, d, cm) {
    return "Les secteurs où il y a probablement trop de neige pour rouler " + jourNeige(d) + " (" + cm + " cm ou plus sur la plupart des sentiers, estimation) viennent en dernier."; }]);
  R.unshift([/^Snow is an estimate from (the Environment Canada snow analysis and Open-Meteo snow depth|the Environment Canada snow analysis|Open-Meteo snow depth)(, with the weather model's change for the days ahead)?(?:, read at (.+?))?\.$/, function (m, s, ahead, w) {
    return "La neige est une estimation tirée de " + srcNeige(s) + (ahead ? ", avec le changement prévu par le modèle météo pour les jours à venir" : "") + (w ? ", lue " + quandMtb3(w) : "") + "."; }]);
  R.unshift([/^About (\d+) cm of snow at its middle (.+) \(estimate\)$/, function (m, cm, d) { return "Environ " + cm + " cm de neige en son milieu " + jourNeige(d) + " (estimation)"; }]);
  R.unshift([/^Likely too much snow to ride (.+): (\d+) of (\d+) trails? at (\d+) cm or more, up to about (\d+) cm \(estimate\)$/, function (m, d, a, b, cm, max) {
    return "Probablement trop de neige pour rouler " + jourNeige(d) + " : " + a + " des " + b + " sentiers à " + cm + " cm ou plus, jusqu'à environ " + max + " cm (estimation)"; }]);
  R.unshift([/^snow likely on (\d+) of (\d+) trails?, up to about (\d+) cm \(estimate\)$/, function (m, a, b, max) { return "neige probable sur " + a + " des " + b + " sentiers, jusqu'à environ " + max + " cm (estimation)"; }]);
  R.unshift([/^(Likely too much snow to ride|Snow likely), about (\d+) cm \(estimate\) ([^·]+)$/, function (m, h, cm, d) {
    return (h === "Snow likely" ? "Neige probable" : "Probablement trop de neige pour rouler") + ", environ " + cm + " cm (estimation) " + jourNeige(d); }]);
  R.unshift([/^Likely too much snow to ride on these trails (.+): (\d+) cm or more \(estimate\)\.$/, function (m, d, cm) { return "Probablement trop de neige pour rouler sur ces sentiers " + jourNeige(d) + " : " + cm + " cm ou plus (estimation)."; }]);
  R.unshift([/^Riding areas that read less snow (.+)$/, function (m, d) { return "Secteurs où il y a moins de neige " + jourNeige(d); }]);
  // Suggested loops (loops.js).
  R.unshift([/^Left out: (\d+) trails? with likely too much snow to ride (now|tomorrow|on \S+) \((\d+) cm or more, estimate(?:, (.+), read at (.+))?\)\.$/, function (m, n, d, cm, s, w) {
    return (n === "1" ? "Laissé de côté : 1 sentier" : "Laissés de côté : " + n + " sentiers") + " où il y a probablement trop de neige pour rouler " + jourNeige(d) + " (" + cm + " cm ou plus, estimation"
      + (s ? ", " + (SNOW_MTB3[s] || s) + ", lue " + quandMtb3(w) : "") + ")."; }]);
  R.unshift([/^(\d+) trails? kept likely ha(?:s|ve) (\d+) to (\d+) cm of snow (now|tomorrow|on \S+) \(estimate\)\.$/, function (m, n, a, b, d) {
    return (n === "1" ? "1 sentier gardé a" : n + " sentiers gardés ont") + " probablement de " + a + " à " + b + " cm de neige " + jourNeige(d) + " (estimation)."; }]);
  R.unshift([/^Most rated trails around (.+) are closed or likely have too much snow to ride (now|tomorrow|on \S+) \(estimate\), so no loop is suggested\.$/, function (m, a, d) {
    return "La plupart des sentiers cotés autour de " + a + " sont fermés ou ont probablement trop de neige pour rouler " + jourNeige(d) + " (estimation), alors aucune boucle n'est suggérée."; }]);
  R.unshift([/^Likely too much snow to ride near (.+?) (today|tomorrow|[^\s:]+): (\d+) cm or more on most trails \(estimate\)\. Looking for the nearest riding areas that read less snow…$/, function (m, w, d, cm) {
    return tt("Likely too much snow to ride near " + w + " " + d + ": " + cm + " cm or more on most trails (estimate).") + " Recherche des secteurs les plus proches où il y a moins de neige…"; }]);
  R.push([/^Loam not known (today|tomorrow|[^\s:]+)$/, function (m, d) { return "Loam inconnu " + jourNeige(d); }]);
  R.push([/^Loam (\d+) (today|tomorrow)$/, function (m, v, d) { return "Loam " + v + " " + jourNeige(d); }]);
