  // Hiking bug hunt (2026-12-25): when each notice was posted, or when its list was last read.
  R.push([/^BC Parks, posted (.+)$/, function (m, d) { return "BC Parks, publié le " + dt(d); }]);
  R.push([/^list read (.+)$/, function (m, d) { return "liste lue le " + dt(d); }]);
  R.push([/^updated ([A-Z][a-z]+ \d{1,2}(?:, \d{4})?)$/, function (m, d) { return "mis à jour le " + dt(d); }]);
  R.push([/^Lists last read (.+)\.$/, function (m, d) { return "Listes lues la dernière fois le " + dt(d) + "."; }]);
  // Plan a hike's way down ("down 22 m" stayed in English beside "montée 1 084 m").
  R.push([/^down ([\d,]+) m$/, function (m, h) { return "descente " + h.replace(",", " ") + " m"; }]);
  R.push([/^Highest point ([\d,]+) (m|ft)\.$/, function (m, h, u) { return "Point le plus haut : " + h.replace(",", " ") + " " + u + "."; }]);
