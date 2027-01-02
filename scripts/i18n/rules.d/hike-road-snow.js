  // Hiking in winter: the snow at a hike's start and on the forest road there (hike.js roadHtml), and Ask's hike lines (ask.js).
  R.push([/^About (\d+) cm of snow estimated at the start \(([\d\s  ,.]+ (?:m|ft))\)$/, function (m, c, h) { return "Environ " + c + " cm de neige estimés au départ (" + h.replace(/,/g, " ") + ")"; }]);
  R.push([/^About (\d+) cm estimated at its low end \(([\d\s  ,.]+ (?:m|ft))\)\.$/, function (m, c, h) { return "Environ " + c + " cm estimés à son point le plus bas (" + h.replace(/,/g, " ") + ")."; }]);
  R.push([/^Little or none estimated at its low end \(([\d\s  ,.]+ (?:m|ft))\)\.$/, function (m, h) { return "Peu ou pas de neige estimée à son point le plus bas (" + h.replace(/,/g, " ") + ")."; }]);
  R.push([/^Read at (.+?) from the middle of three weather models; not a road report\.$/, "Lu à $1, valeur médiane de trois modèles météo ; ce n'est pas un rapport sur l'état du chemin."]);
  R.push([/^Little or no snow first: the snow is an estimate at each hike's top, read at (.+?) from the middle of three weather models\.$/, "Peu ou pas de neige en premier : la neige est une estimation au sommet de chaque randonnée, lue à $1, valeur médiane de trois modèles météo."]);
  R.push([/^([\d.,]+ (?:k?m|mi|ft)) one way$/, function (m, d) { return d.replace(/(\d)\.(\d)/, "$1,$2") + " aller simple"; }]);
  R.push([/^([\d.,]+ (?:k?m|mi|ft)) loop$/, function (m, d) { return "boucle de " + d.replace(/(\d)\.(\d)/, "$1,$2"); }]);
  R.push([/^about (\d+ h(?: \d\d)?|\d+ min) there and back$/, "environ $1 aller-retour"]);
  R.push([/^about (\d+ h(?: \d\d)?|\d+ min)$/, "environ $1"]);
