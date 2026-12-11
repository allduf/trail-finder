  // Avalanche audit 2026-12-11: a way's forecast for another day than today, and one that has expired (winter.js safeHtml).
  // The bell's avalanche line (notify.js paintAvy).
  R.push([/^The official avalanche forecast, today and tomorrow: Considerable or more (in your regions|\(pick regions to watch them\))(?:, and Extra caution or Not recommended on the (\d+) tours? you watch|\. Watch a tour with the bell in its details in Skiing)\.$/, function (m, w, n) {
    return "La prévision d'avalanche officielle, aujourd'hui et demain : Considérable ou plus " + (w === "in your regions" ? "dans vos régions" : "(choisissez des régions à suivre)") + (n ? ", et Prudence accrue ou Non recommandé sur " + (n === "1" ? "la sortie" : "les " + n + " sorties") + " que vous suivez" : ". Suivez une sortie avec la cloche dans ses détails en Ski") + "."; }]);
  // slackcountry.js lightHtml: the line's light, with the band its rating is from.
  R.push([/^today: danger (\d) (Low|Moderate|Considerable|High|Extreme)(?: (in the alpine|in the treeline|below treeline))? on (simple|challenging|complex) terrain\.$/, function (m, n, r, b, c) {
    return "aujourd'hui : danger " + n + " " + { Low: "Faible", Moderate: "Modéré", Considerable: "Considérable", High: "Élevé", Extreme: "Extrême" }[r] + (b ? " " + { "in the alpine": "en alpin", "in the treeline": "à la limite forestière", "below treeline": "sous la limite forestière" }[b] : "") + " sur terrain " + { simple: "simple", challenging: "exigeant", complex: "complexe" }[c] + "."; }]);
  // The cabin trip's note under its days (cabin-trip.js daysHtml), sentence by sentence.
  R.push([/^Saved forecast from ((?:lun|mar|mer|jeu|ven|sam|dim)\. .+)$/, function (m, d) { return "Prévision enregistrée du " + d; }]);
  R.push([/^\(no signal now\)\.$/, "(aucun signal en ce moment)."]);
  R.push([/^Checked ((?:lun|mar|mer|jeu|ven|sam|dim)\. .+?)( \(updated by itself\))?\.$/, function (m, d, u) { return "Vérifiée " + d + (u ? " (mise à jour d'elle-même)" : "") + "."; }]);
  R.push([/^Weather forecast at the cabin \((.+?)\)(?:, about a week ahead: come back from (.+) for the first day)?( \(Open-Meteo, an estimate\))?\.$/, function (m, h, d, o) {
    return "Prévision météo au refuge (" + h.replace(/(\d),(\d{3})/g, "$1 $2") + ")" + (d ? ", environ une semaine à l'avance : revenez à partir du " + d + " pour le premier jour" : "") + (o ? " (Open-Meteo, une estimation)" : "") + "."; }]);
  R.push([/^Avalanche danger on the way in, from (Avalanche Canada|the Japan Avalanche Network)( \(example forecast\))?(, with the Avaluator light for its terrain( on days every band on the way is rated)?)?\.$/, function (m, w, ex, l, all) {
    return "Danger d'avalanche sur le chemin d'accès, " + (w === "Avalanche Canada" ? "d'Avalanche Canada" : "du Japan Avalanche Network") + (ex ? " (prévision d'exemple)" : "") + (l ? ", avec le feu de l'Avaluator pour son terrain" + (all ? " les jours où chaque bande d'altitude du chemin a un indice" : "") : "") + "."; }]);
  R.push([/^Check (avalanche\.ca|nadare\.jp) the morning you go\.$/, "Consultez $1 le matin de votre départ."]);
  // The route card's problem rows (winter.js avyHtml): where each problem sits on this route.
  R.push([/^on this route: ([a-z ,]+?)(?:, on its ([NSEWO, ]+) slopes|, but its steep slopes face other ways \(problem on ([NSEWO ]+)\))?$/, function (m, b, on, off) {
    var B = { alpine: "alpin", treeline: "limite forestière", "below treeline": "sous la limite forestière" };
    return "sur ce trajet : " + b.split(", ").map(function (x) { return B[x] || x; }).join(", ") + (on ? ", sur ses pentes " + on.replace(/W/g, "O") : off ? ", mais ses pentes raides font face à d'autres orientations (problème sur " + off.replace(/W/g, "O") + ")" : ""); }]);
  R.push([/^not in the bands this route goes through \(([a-z ,]+)\)$/, function (m, b) {
    var B = { alpine: "alpin", treeline: "limite forestière", "below treeline": "sous la limite forestière" };
    return "pas dans les bandes d'altitude que traverse ce trajet (" + b.split(", ").map(function (x) { return B[x] || x; }).join(", ") + ")"; }]);
