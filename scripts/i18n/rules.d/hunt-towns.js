  // The source of a town's rule outside BC and Alberta (hunting.js TOWN_BY).
  R.unshift([/^(Source: )?([^()]+) \(outline: Statistics Canada population centres, 2021\)( · .+)?$/, function (m, s, w, x) { return (s ? "Source : " : "") + tt(w) + " (contour : centres de population de Statistique Canada, 2021)" + (x ? " · " + tt(x.slice(3)) : ""); }]);
  R.unshift([/^(Source: )?Parks Canada \(outline: ([^()]+)\)( · .+)?$/, function (m, s, w, x) { return (s ? "Source : " : "") + "Parcs Canada (contour : " + tt(w).replace(/^Données/, "données") + ")" + (x ? " · " + tt(x.slice(3)) : ""); }]);
  R.push([/^Find the (.+) firearm bylaw$/, "Trouver le règlement sur les armes à feu de $1"]);
  R.push([/^Hunting seasons and rules near (.+)$/, function (m, p) { return "Saisons et règles de chasse " + (p === "you" ? "près de vous" : "près de " + p); }]);
  R.push([/^Shooting limits in town: (.+)$/, "Limites de tir en ville : $1"]);
