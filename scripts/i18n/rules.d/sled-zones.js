  // Skiing: snowmobile closures and community watersheds (sled-zones.js, 2026-12-13). Helpers are named sz* so they never clash.
  var SZ_M = { Jan: "janvier", Feb: "février", Mar: "mars", Apr: "avril", May: "mai", Jun: "juin", Jul: "juillet", Aug: "août", Sep: "septembre", Oct: "octobre", Nov: "novembre", Dec: "décembre" };
  var SZ_D = "(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\\d{1,2}), (\\d{4})";
  function szD(mo, d, y) { return (d === "1" ? "1er" : d) + " " + SZ_M[mo] + " " + y; }
  R.push([new RegExp("^Zone outline from the Sea to Sky plan's map in the BC Data Catalogue, read " + SZ_D + "\\.$"), function (m, mo, d, y) { return "Contour de la zone selon la carte du plan Sea to Sky du catalogue de données de la C.-B., lu le " + szD(mo, d, y) + "."; }]);
  R.push([/^Zone outline from the Sea to Sky plan's map in the BC Data Catalogue\.$/, function () { return "Contour de la zone selon la carte du plan Sea to Sky du catalogue de données de la C.-B."; }]);
  R.push([new RegExp("^Watershed outline from the BC Data Catalogue \\(Community Watersheds\\), read " + SZ_D + "\\.$"), function (m, mo, d, y) { return "Contour du bassin versant selon le catalogue de données de la C.-B. (bassins versants communautaires), lu le " + szD(mo, d, y) + "."; }]);
  R.push([/^Watershed outline from the BC Data Catalogue \(Community Watersheds\)\.$/, function () { return "Contour du bassin versant selon le catalogue de données de la C.-B. (bassins versants communautaires)."; }]);
  R.push([/^Drinking water source for (.+)\.$/, function (m, w) { return "Source d'eau potable pour " + w + "."; }]);
  R.push([/^Supplies (.+)\.$/, function (m, w) { return "Alimente " + w + "."; }]);
  R.push([/^Water from (.+)\.$/, function (m, w) { return "Eau de " + w + "."; }]);
  R.push([/^Drinking water source \((.+)\)\.$/, function (m, w) { return "Source d'eau potable (" + w + ")."; }]);
  R.push([new RegExp("^Closures and watersheds: BC Data Catalogue, read " + SZ_D + "$"), function (m, mo, d, y) { return "Fermetures et bassins versants : catalogue de données de la C.-B., lu le " + szD(mo, d, y); }]);
  R.push([/^(.+): closed to snowmobiles until May 31$/, function (m, n) { return n + " : fermé aux motoneiges jusqu'au 31 mai"; }]);
  R.push([/^(.+): closed to snowmobiles Dec 1 to May 31$/, function (m, n) { return n + " : fermé aux motoneiges du 1er décembre au 31 mai"; }]);
  R.push([/^(.+): drinking water source$/, function (m, n) { return n + " : source d'eau potable"; }]);
