  // MTB bug hunt round 3 (2026-12-15): every condition says its source and when it was read (rule 9).
  // A time from tfAsOf: today's is only the hour ("21 h 10": "à …"), another day's has its month ("14 déc., 21 h 10": "le …").
  function quandMtb3(w) { return /[a-zéû]{3}/i.test(w) ? "le " + w : "à " + w; }
  var SNOW_MTB3 = { "Environment Canada snow analysis": "analyse de la neige d'Environnement Canada", "Open-Meteo snow depth": "épaisseur de neige Open-Meteo",
    "Environment Canada snow analysis and Open-Meteo snow depth": "analyse de la neige d'Environnement Canada et épaisseur de neige Open-Meteo" };
  R.push([/^Open-Meteo weather models, read at (.+)$/, function (m, w) { return "Modèles météo Open-Meteo, lus " + quandMtb3(w); }]);
  // Only the lists status.js names (fireBy, with index.html's FIRE_AGENCY names), so no other "… list" text is caught.
  R.push([/^(BC Wildfire Service|Alberta Wildfire|Alberta Emergency Alert|Emergency Management BC|CWFIS|Saskatchewan Public Safety Agency|Manitoba Wildfire Service|Ontario Forest Fires|SOPFEU|New Brunswick|Nova Scotia|PEI|Newfoundland and Labrador|Yukon Wildland Fire Management|NWT Fire|Nunavut|Parks Canada) list(?:, read (.+))?$/, function (m, by, w) {
    var f = by === "Emergency Management BC" ? "Gestion des urgences C.-B." : tt(by);
    return "Liste " + (/^Service /.test(f) ? "du " + f : /^Alerte /.test(f) ? "de l'" + f : /^[AEIOUÉ]/.test(f) ? "d'" + f : "de " + f) + (w ? ", lue " + quandMtb3(w) : ""); }]);
  R.push([/^· loam as of (.+)$/, function (m, w) { return "· loam en date " + (/[a-zéû]{3}/i.test(w) ? "du " : "de ") + w; }]);
  R.push([/^as of (\D.*)$/, function (m, w) { return "en date du " + w; }]);
  R.push([/^Left out: (\d+) trails? likely under snow now \(estimate, (.+), read at (.+)\)\.$/, function (m, n, s, w) {
    return (n === "1" ? "Laissé de côté : 1 sentier" : "Laissés de côté : " + n + " sentiers") + " probablement sous la neige en ce moment (estimation, " + (SNOW_MTB3[s] || stationNeige[s] || s) + ", lue " + quandMtb3(w) + ")."; }]);
