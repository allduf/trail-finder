  // Skiing: the climb by the trail next to the less exposed way (alex 2027-01-01).
  R.push([/^(By the trail|Less exposed) · ([\d.,\s]*\d) (km|mi|m|ft)$/, function (m, w, n, u) { return (w === "By the trail" ? "Par le sentier" : "Moins exposé") + " · " + n.replace(".", ",") + " " + u; }]);
  R.push([/^([\d.,\s]*\d) (km|mi|m|ft) on 30°\+ slopes$/, function (m, n, u) { return n.replace(".", ",") + " " + u + " sur des pentes de 30° et plus"; }]);
  R.push([/^([\d.,\s]*\d (?:m|ft|km|mi)) of it is on (today's|the forecast's) problem aspects: (.+)\.$/, function (m, d, w, l) {
    var k = tt("Keeps off " + w + " problem aspects where it can: " + l + "."); return S3.nb(d) + " sont " + k.replace(/^Évite les/, "sur les").replace(" quand c'est possible : ", " : "); }]);
  R.push([/^([\d.,\s]*\d (?:km|mi|m|ft))\. Make it your tour\?$/, function (m, d) { return S3.nb(d) + ". En faire votre sortie?"; }]);
  R.push([/^of (.+) on the move\.$/, "sur $1 en mouvement."]);
  R.push([/^One of (today's|the forecast's) problems is on every aspect\.$/, function (m, w) { return "Un des problèmes " + S3.whose(w) + " touche toutes les orientations."; }]);
  R.push([/^in (.+) on the move: (none|only short bits), as far as the terrain map can see\.$/, function (m, t, w) { return "sur " + t + " en mouvement : " + (w === "none" ? "aucune" : "seulement de courts passages") + ", d'après la carte du terrain."; }]);
