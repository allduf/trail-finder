  // Alberta Parks' and Nova Scotia Parks' advisories on hike and mountain bike cards (hike.js, closures.js), 2026-12-26.
  var PN26 = { "Alberta Parks": "Alberta Parks", "Nova Scotia Parks": "Parcs Nouvelle-Écosse" };
  R.unshift([/^(Alberta Parks|Nova Scotia Parks), in effect (.+)$/, function (m, p, d) { return PN26[p] + ", en vigueur le " + dt(d); }]);
  R.push([/^(Alberta Parks|Nova Scotia Parks) advisories: (.+)$/, function (m, p, r) { return "Avis " + (p === "Alberta Parks" ? "d'" : "de ") + PN26[p] + " : " + r; }]);
  R.push([/^Nova Scotia Parks: (.+)$/, "Parcs Nouvelle-Écosse : $1"]);
  R.push([/^(.+) \(Nova Scotia Parks\)$/, "$1 (Parcs Nouvelle-Écosse)"]);
