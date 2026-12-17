  // Hunting and Fishing bug hunt 2026-12-17 (T7, G4): draws, harvest, the moon line, depths and fish sources.
  R.unshift([/^Draws in WMU (\S+): (\d+) hunts?$/, function (m, z, n) { return "Tirages en WMU " + z + " : " + n + (n === "1" ? " chasse" : " chasses"); }]);
  R.unshift([/^(\d+) tags · (\d+) applied$/, "$1 étiquettes · $2 demandes"]);
  R.unshift([/^(\d+) applied$/, "$1 demandes"]);
  R.unshift([/^drawn from (\d+) pts(?: \((\d+)%\))?$/, function (m, p, c) { return "tiré dès " + p + " pts" + (c ? " (" + c + "\u00a0%)" : ""); }]);
  R.unshift([/^Estimated resident harvest in (\d{4}) from Alberta's$/, "Récolte estimée des résidents en $1 selon les"]);
  R.unshift([/^· (rises .+|no moonrise today), (sets .+|no moonset today)$/, function (m, a, b) {
    return "· " + (a === "no moonrise today" ? "pas de lever de lune aujourd'hui" : a.replace(/^rises /, "lever ")) + ", " + (b === "no moonset today" ? "pas de coucher de lune aujourd'hui" : b.replace(/^sets /, "coucher "));
  }]);
  R.push([/^up to ([\d.,]+) m$/, function (m, d) { return "jusqu'à " + d.replace(".", ",") + " m"; }]);
  R.push([/^(\d+(?:\.\d+)?) ?kg a day$/, function (m, k) { return k.replace(".", ",") + " kg par jour"; }]);
  R.push([/^From what (.+) is known for, fish recorded within about 5 km \(GBIF\.org: museum collections, surveys and iNaturalist\)\. Not a guarantee they're there now\.$/,
    function (m, w) { return "Selon ce pour quoi " + w.replace(/^the /i, "") + " est connu, poissons signalés à environ 5 km (GBIF.org : collections de musées, relevés et iNaturalist). Pas une garantie qu'ils y sont maintenant."; }]);
  R.unshift([/^Rights: (hunting and fishing|hunting|fishing)\.$/, function (m, r) { return "Droits : " + ({ "hunting and fishing": "chasse et pêche", hunting: "chasse", fishing: "pêche" })[r] + "."; }]);
  R.push([/^Area (\S+?)(?:: (.+?))?\. Fisheries and Oceans Canada(?:, updated (\S+))?( \(may be out of date\))?\. Where a row names subareas, see the$/, function (m, a, t, u, old) {
    return "Secteur " + a + (t ? " : " + t : "") + ". Pêches et Océans Canada" + (u ? ", mis à jour le " + u : "") + (old ? " (peut-être plus à jour)" : "") + ". Quand une ligne nomme des sous-secteurs, voyez la";
  }]);
  // Sea rows by subarea ("28-1 to 28-7,28-9 and 28-11 to 28-14: open, 8 a day"): the app's own words around DFO's numbers.
  R.push([/^(\d+-\d+(?:(?: to |,| and )\d+-\d+)*): ((?:open|closed|release only|none to keep|\d+(?:\.\d+)? ?(?:kg )?a day|hatchery only \(clipped fin\))(?:, (?:open|closed|release only|none to keep|\d+(?:\.\d+)? ?(?:kg )?a day|hatchery only \(clipped fin\)))*)$/, function (m, z, w) {
    var W = { open: "ouvert", closed: "fermé", "release only": "remise à l'eau seulement", "none to keep": "aucune prise à garder", "hatchery only (clipped fin)": "d'élevage seulement (nageoire coupée)" };
    return z.replace(/ to /g, " à ").replace(/ and /g, " et ") + " : " + w.split(", ").map(function (x) { var d = /^(\d+(?:\.\d+)?) ?(kg )?a day$/.exec(x); return d ? d[1].replace(".", ",") + (d[2] ? " kg" : "") + " par jour" : W[x] || x; }).join(", ");
  }]);
