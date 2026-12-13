  // Skiing: BC's legal snowmobile closures (sled-zones.js mvHtml, 2026-12-13). Helpers are named szc* so they never clash.
  var SZC_M = { Jan: "janvier", Feb: "février", Mar: "mars", Apr: "avril", May: "mai", Jun: "juin", Jul: "juillet", Aug: "août", Sep: "septembre", Oct: "octobre", Nov: "novembre", Dec: "décembre" };
  function szcD(mo, d) { return (d === "1" ? "1er" : d) + " " + SZC_M[mo]; }
  var SZC_W = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\\d{1,2}) to (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\\d{1,2}) every year";
  R.push([new RegExp("^" + SZC_W + "\\.$"), function (m, a, b, c, d) { return "du " + szcD(a, b) + " au " + szcD(c, d) + ", chaque année."; }]);
  R.push([new RegExp("^Closure: Wildlife Act, Motor Vehicle Prohibition Regulation \\(B\\.C\\. Reg\\. 18/2024\\), BC Laws, read (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\\d{1,2}), (\\d{4})\\.$"), function (m, mo, d, y) { return "Fermeture : Wildlife Act, Motor Vehicle Prohibition Regulation (B.C. Reg. 18/2024), BC Laws, lu le " + szcD(mo, d) + " " + y + "."; }]);
  R.push([/^Closure: Wildlife Act, Motor Vehicle Prohibition Regulation \(B\.C\. Reg\. 18\/2024\), BC Laws\.$/, function () { return "Fermeture : Wildlife Act, Motor Vehicle Prohibition Regulation (B.C. Reg. 18/2024), BC Laws."; }]);
  R.push([new RegExp("^Closures and watersheds: BC Data Catalogue and BC Laws, read (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\\d{1,2}), (\\d{4})$"), function (m, mo, d, y) { return "Fermetures et bassins versants : catalogue de données de la C.-B. et BC Laws, lu le " + szcD(mo, d) + " " + y; }]);
  R.push([/^(.+): closed to snowmobiles now$/, function (m, n) { return n + " : fermé aux motoneiges en ce moment"; }]);
  R.push([/^(.+): closed to snowmobiles at other times of year$/, function (m, n) { return n + " : fermé aux motoneiges à d'autres moments de l'année"; }]);
  R.push([/^(.+): snowmobiles only where the regulation allows$/, function (m, n) { return n + " : motoneiges seulement là où le règlement le permet"; }]);
  R.push([/^(.+) \(includes (.+)\)$/, function (m, n, w) { return n + " (comprend " + w + ")"; }]);
