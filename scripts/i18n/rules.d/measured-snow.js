  // Snow measured by an Environment Canada station nearby (index.html measuredLL, alex 2026-12-30, Pemberton).
  var stationNeige = { "Environment Canada snow analysis and stations": "analyse de neige et stations d'Environnement Canada", "Environment Canada snow station nearby": "station de neige d'Environnement Canada à proximité" };
  // "…, measured 10:00 a.m., an estimate here; the days ahead add the weather model's change" (the trail card).
  function mesureNeige(w) { return w ? ", mesurée " + (/[a-zéû]{3}/i.test(w) ? "le " : "à ") + w : ""; }
  function stationFr(s) { var w = (/measured (.+?), an estimate here/.exec(s) || [])[1];
    return (/analysis and/.test(s) ? "analyse de neige d'Environnement Canada et neige à une station à proximité" : "neige à la station d'Environnement Canada à proximité") + mesureNeige(w) + ", une estimation" + (w ? " ici" : "") + "; les jours à venir ajoutent le changement du modèle météo"; }
  R.push([/^Environment Canada snow station nearby, measured (.+)$/, function (m, w) { return "neige à la station d'Environnement Canada à proximité" + mesureNeige(w); }]);
  R.push([/^About (\d+) cm of snow likely on the ground here \(Environment Canada snow station nearby, an estimate\)$/, "Environ $1 cm de neige probablement au sol ici (station de neige d'Environnement Canada à proximité, une estimation)"]);
