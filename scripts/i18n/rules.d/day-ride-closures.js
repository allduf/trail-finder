  // Day ride (moto-day.js), 2026-12-14: loops checked for closures before they are offered.
  R.push([/^Checking surfaces and closures on loop idea (\d+)…$/, "Vérification des surfaces et des fermetures de l'idée de boucle $1…"]);
  R.push([/^None of the loop ideas came close to (\d+) h on the roads without a closure\. Try another riding time or other roads\.$/, "Aucune idée de boucle n'approche $1 h sur les routes sans fermeture. Essayez un autre temps de route ou d'autres routes."]);
  // BC motor vehicle closures by type and dates (moto.js mvprFor), 2026-12-14: "Closed to motor vehicles (year round)",
  // "Motor vehicle hunting closure (September 1 to November 30): no vehicle use for hunting: Elephant Hills", and the
  // spot card's "…. BC Motor Vehicle Prohibition Regulation." Helpers are named mv14* so they never clash.
  var MV14_M = { january: "janvier", february: "février", march: "mars", april: "avril", may: "mai", june: "juin", july: "juillet", august: "août", september: "septembre", october: "octobre", november: "novembre", december: "décembre",
    jan: "janvier", feb: "février", mar: "mars", apr: "avril", jun: "juin", jul: "juillet", aug: "août", sep: "septembre", sept: "septembre", oct: "octobre", nov: "novembre", dec: "décembre" };
  function mv14d(s) {
    return String(s)
      .replace(/\(February 29 in a leap year\)/i, "(29 février les années bissextiles)")
      .replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\.? (\d{1,2})\b/g, function (m, mo, d) { return (d === "1" ? "1er" : d) + " " + MV14_M[mo.toLowerCase()]; })
      .replace(/(\d{1,2}):(\d{2}) a\.m\./g, function (m, h, mi) { return h + " h " + mi; })
      .replace(/(\d{1,2}):(\d{2}) p\.m\./g, function (m, h, mi) { return (+h + 12) + " h " + mi; })
      .replace(/^year round without a permit$/i, "toute l'année sans permis").replace(/^year round$/i, "toute l'année")
      .replace(/^Road Closure$/i, "fermeture de route").replace(/^Seasonal Closure /i, "fermeture saisonnière du ").replace(/^Open /i, "ouvert du ")
      .replace(/\bbetween\b/g, "entre").replace(/\bfrom\b/g, "du").replace(/ to /g, " au ").replace(/ and /g, " et ");
  }
  var MV14_K = { "Closed to motor vehicles": "Fermé aux véhicules motorisés", "Motor vehicle hunting closure": "Fermeture de chasse aux véhicules motorisés", "ATV and e-bike hunting closure": "Fermeture de chasse aux VTT et vélos électriques", "ATV and e-bike closure": "Fermeture aux VTT et vélos électriques" };
  var MV14_S = { ": no vehicle use for hunting": " : aucun véhicule pour la chasse", ": check whether it covers your bike": " : vérifiez si elle vise votre moto" };
  R.push([/^(Closed to motor vehicles|Motor vehicle hunting closure|ATV and e-bike hunting closure|ATV and e-bike closure) \((.+?)\)(: no vehicle use for hunting|: check whether it covers your bike)?(; outside these dates today)?(\. BC Motor Vehicle Prohibition Regulation: check it and the signs on site\.|: (.+))?$/,
    function (m, k, d, x, off, tail, name) { return MV14_K[k] + " (" + mv14d(d) + ")" + (x ? MV14_S[x] : "") + (off ? "; hors de ces dates aujourd'hui" : "") + (name ? " : " + name : tail ? ". Règlement de la C.-B. sur l'interdiction des véhicules à moteur (Motor Vehicle Prohibition Regulation) : vérifiez-le ainsi que les panneaux sur place." : ""); }]);
  // Day ride's ADV route stops (data/moto-routes.json): "Surface: about 66% dirt", "Season in the app's ADV route list: May-Oct".
  R.push([/^Surface: about (\d+)% dirt$/, "Surface : environ $1 % de terre"]);
  R.push([/^Season in the app's ADV route list: ([A-Z][a-z]{2})-([A-Z][a-z]{2})$/, function (m, a, b) { return "Saison dans la liste d'itinéraires aventure de l'appli : " + MV14_M[a.toLowerCase()] + " à " + MV14_M[b.toLowerCase()]; }]);
  R.push([/^The start is inside a closure: (.+)\. Pick a start on a public road outside it\.$/, function (m, x) { return "Le départ est dans une fermeture : " + x + ". Choisissez un départ sur une route publique hors de celle-ci."; }]);
