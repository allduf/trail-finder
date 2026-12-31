  // webcams.js: a camera with no new picture says when its last one was and leads to the closest one that has some (2026-12-30).
  R.unshift([/^Last picture: (.+)$/, function (m, w) { return "Dernière photo : " + dt(w); }]);
  R.unshift([/^See (.+): picture from (.+)$/, function (m, n, w) { return "Voir " + tt(n) + " : photo du " + dt(w); }]);
