  // The bell's box made clear (alex 2026-12-12): the new trails line, a trail's line and the other sports' fold (notify.js).
  R.push([/^Trails first mapped on OpenStreetMap since (your last visit|you turned this on) \((.+?)\), in (.+)\.$/, function (m, w, d, r) {
    return "Sentiers cartographiés pour la première fois sur OpenStreetMap depuis " + (w === "your last visit" ? "votre dernière visite" : "que vous avez activé ceci") + " (" + d + "), dans : " + r.replace(/^all regions(?=,| and |$)/, "toutes les régions").replace(/^your regions$/, "vos régions").replace(/ and ([^,]+)$/, " et $1") + "."; }]);
  R.push([/^(MTB tagged|Likely MTB) · (.+) · mapped (today|yesterday|(\d+) days ago)$/, function (m, k, z, a, n) {
    return tt(k) + " · " + z + " · cartographié " + (n ? "il y a " + n + " jours" : a === "today" ? "aujourd'hui" : "hier"); }]);
  R.push([/^Alerts for other sports · (\d+) new$/, function (m, n) { return "Alertes pour les autres sports · " + n + (n === "1" ? " nouvelle" : " nouvelles"); }]);
