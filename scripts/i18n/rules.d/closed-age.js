  // Closed places and data age (rules 9 and 13 check, 2027-01-01): the dates of a closure and when a list was read.
  var CA_M = { jan: "janvier", feb: "février", mar: "mars", apr: "avril", may: "mai", jun: "juin", jul: "juillet", aug: "août", sep: "septembre", oct: "octobre", nov: "novembre", dec: "décembre" };
  function caDates(s) {   // "Jan 1 to Apr 14 and Oct 16 to Dec 31", "January 1-June 30"
    return s === "all year" ? "toute l'année" : s.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? (\d{1,2})\b/g, function (m, mo, d) { return (d === "1" ? "1er" : d) + " " + CA_M[mo.toLowerCase()]; })
      .replace(/ ?(?: to |-|–) ?/g, " au ").replace(/ and /g, " et du ");
  }
  function caDu(s) { return s === "all year" ? "toute l'année" : "du " + caDates(s); }
  function caRead(t) { return (/^(\d{1,2}(?: h|:)|today|yesterday)/.test(t) ? "lu " + (/^\d/.test(t) ? "à " : "") : "lu le ") + tt(t); }
  R.push([/^read (\d{1,2}(?::| h).+|[A-Z][a-z]{2} \d{1,2}, .+)$/, function (m, t) { return caRead(t); }]);
  R.push([/^Alberta's sportfishing regulations map, read (.+)$/, function (m, t) { return "Carte des règlements de pêche de l'Alberta, " + caRead(t).replace(/^lu /, "lue "); }]);
  R.push([/^River levels: Environment Canada gauges, read (.+ [ap]\.m\.|.+?)\.?$/, function (m, t) { return "Niveaux des rivières : stations hydrométriques d'Environnement Canada, " + caRead(t).replace(/^lu /, "lues ").replace(/\.$/, "") + "."; }]);
  R.push([/^Ontario Fishing Regulations Summary, Zone (\w+)$/, "Résumé des règlements de la pêche de l'Ontario, zone $1"]);
  R.push([/^Quebec's fishing regulations \((.+)\)$/, "Règlements de pêche du Québec ($1)"]);
  R.unshift([/^Closed to angling, (.+)$/, function (m, d) { return "Fermé à la pêche à la ligne, " + caDu(d); }]);
  R.push([/^\(((?:[A-Z][a-z]{2} \d{1,2} to [A-Z][a-z]{2} \d{1,2}(?: and )?)+|all year)\)$/, function (m, d) { return "(" + caDu(d) + ")"; }]);
  R.unshift([/^No fishing in streams(?: of MU 1-1 to 1-6)?, (.+)$/, function (m, d) { return "Pêche interdite dans les cours d'eau" + (/of MU/.test(m) ? " des UG 1-1 à 1-6" : "") + ", " + caDu(d); }]);
  R.push([/^Nothing to suggest within (\d+) km today: waters closed by their rules are left out\. Move the map or zoom in\.$/, "Rien à proposer dans un rayon de $1 km aujourd'hui : les plans d'eau fermés par leurs règles sont laissés de côté. Déplacez la carte ou zoomez."]);
  R.push([/^Region (\d[AB]?)$/, "Région $1"]);
  // Ontario's whole-lake closures, with the season wording already put in French by fish-hunt-2.js (fh2On).
  R.unshift([/^(Fish sanctuary - )?(no fishing|closed to all species|closed to angling for all species) from (.+ to .+)$/i, function (m, f, k, d) {
    return (f ? "Refuge de poissons : p" : "P") + "êche interdite" + (/species/i.test(k) ? " pour toutes les espèces" : "") + " du " + fh2On(d).replace(/ to | au (?=lendemain)/g, " au ").replace(/ and | et (?=lendemain)/g, " et du "); }]);
  R.unshift([/^Source: (Capital Regional District|Metro Vancouver) \(outline: DataBC community watersheds\)( · .+)?$/, function (m, w, x) { return "Source : " + w + " (contour : bassins versants communautaires de DataBC)" + (x ? " · " + tt(x.slice(3)) : ""); }]);
  R.push([/^file built (\d{4}-\d\d-\d\d)$/, "fichier produit le $1"]);
  R.push([/^Map read (.+)$/, function (m, t) { return "Carte " + caRead(t).replace(/^lu /, "lue "); }]);
