  // Ask's ski list by terrain class (ask.js).
  var JAW = { "ski tours": "sorties de ski", "Nordic trails": "pistes de ski de fond", "snowshoe routes": "itinéraires de raquette", "snowmobile trails": "sentiers de motoneige" };
  R.push([/^None of the (\d+) (?:ski tours|Nordic trails|snowshoe routes|snowmobile trails) here is mapped as (Simple|Challenging or easier|Complex or easier) terrain\.$/, function (m, n, c) { return "Aucune sur " + n + " ici en terrain " + ({ Simple: "simple", "Challenging or easier": "exigeant ou plus facile", "Complex or easier": "complexe ou plus facile" })[c] + "."; }]);
  R.push([/^No terrain estimate yet for (\d+) of the (\d+) (ski tours|Nordic trails|snowshoe routes|snowmobile trails) here: not in this list\.$/, function (m, a, n, w) { return "Pas encore d'estimation du terrain pour " + a + " des " + n + " " + JAW[w] + " ici : pas dans cette liste."; }]);
  R.push([/^(.+), on this card$/, function (m, a) { return a + ", sur cette fiche"; }]);
