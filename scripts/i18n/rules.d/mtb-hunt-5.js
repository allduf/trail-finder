  // MTB bug hunt round 5 (2026-12-15, M11): Plan a route's bar, steps and totals, the loops' Time chip, the bike trip's
  // loam line in French.
  function nbMtb5(s) { return s.replace(/(\d)\.(\d)/g, "$1,$2"); }
  // The bar's totals are cut by its tags into pieces joined with " · ": each piece read on its own.
  var PIECE_MTB5 = [
    [/^Drive (\S+ k?m)$/, function (m, d) { return "En voiture " + nbMtb5(d); }],
    [/^(\d+) trails?$/, function (m, n) { return n + (n === "1" ? " sentier" : " sentiers"); }],
    [/^([↑↓]) ([\d,.  ]+ m)$/, function (m, a, d) { return a + " " + d; }],
    [/^finding the way…$/, function () { return "recherche du chemin…"; }]];
  function pieceMtb5(p) { for (var i = 0; i < PIECE_MTB5.length; i++) { var x = PIECE_MTB5[i][0].exec(p); if (x) return PIECE_MTB5[i][1].apply(null, x); } return null; }
  R.push([/^(·\s*)?((?:Drive \S+ k?m|\d+ trails?|[↑↓] [\d,.  ]+ m|finding the way…)(?:\s*·\s*(?:Drive \S+ k?m|\d+ trails?|[↑↓] [\d,.  ]+ m|finding the way…))*)(\s*·)?$/, function (m, a, list, z) {
    return (a ? "· " : "") + list.split(/\s*·\s*/).map(function (p) { return pieceMtb5(p) || p; }).join(" · ") + (z ? " ·" : ""); }]);
  R.push([/^Ride (\S+ k?m)$/, function (m, d) { return "À vélo " + nbMtb5(d); }]);
  R.push([/^Added (.+)$/, "Ajouté : $1"]);
  R.push([/^on (.+)$/, "sur $1"]);
  R.push([/^(\d+) trails? picked · building the ride…$/, function (m, n) { return n + (n === "1" ? " sentier choisi" : " sentiers choisis") + " · préparation de la sortie…"; }]);
  R.push([/^(\d+) gates? to check$/, function (m, n) { return n + (n === "1" ? " barrière à vérifier" : " barrières à vérifier"); }]);
  R.push([/^(\d+) stretch(?:es)? off mapped trails( \(dashed\)| \(looking for streets and paths…\))?$/, function (m, n, x) {
    return n + (n === "1" ? " tronçon hors des sentiers cartographiés" : " tronçons hors des sentiers cartographiés") + (!x ? "" : /dashed/.test(x) ? " (pointillés)" : " (recherche de rues et de sentiers…)"); }]);
  R.push([/^No shuttle from your start: a locked gate or road block is mapped (near it|on (.+)), so you ride it all$/, function (m, w, g) {
    return "Pas de navette depuis votre départ : une barrière verrouillée ou un barrage routier est cartographié " + (g ? "sur " + g : "à proximité") + ", donc vous roulez tout le trajet"; }]);
  R.push([/^about (\d+ h(?: \d\d)?|\d+ min)( at your pace)?$/, function (m, d, p) { return "environ " + d + (p ? " à votre rythme" : ""); }]);
  R.push([/^(↺ )?Back to start: (on|off)$/, function (m, a, v) { return (a || "") + "Retour au départ : " + (v === "on" ? "oui" : "non"); }]);
  R.push([/^your (ride|route) \((\S+ k?m)\)$/, function (m, k, d) { return (k === "ride" ? "votre sortie (" : "votre itinéraire (") + nbMtb5(d) + ")"; }]);
  R.push([/^Loam (\d+): (.+)$/, function (m, n, w) { return "Loam " + n + " : " + tt(w); }]);
  // The loops' Time chip is how long a ride lasts, not the time of day.
  AMB.Time = [[".lp-want", "Durée"]].concat(AMB.Time || []);
  R.unshift([/^to where (.+) starts$/, "jusqu'au début de $1"]);
