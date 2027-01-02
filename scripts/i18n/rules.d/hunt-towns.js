  // The source of a town's rule outside BC and Alberta (hunting.js TOWN_BY).
  R.unshift([/^(Source: )?([^()]+) \(outline: Statistics Canada population centres, 2021\)( · .+)?$/, function (m, s, w, x) { return (s ? "Source : " : "") + tt(w) + " (contour : centres de population de Statistique Canada, 2021)" + (x ? " · " + tt(x.slice(3)) : ""); }]);
  R.unshift([/^(Source: )?Parks Canada \(outline: ([^()]+)\)( · .+)?$/, function (m, s, w, x) { return (s ? "Source : " : "") + "Parcs Canada (contour : " + tt(w).replace(/^Données/, "données") + ")" + (x ? " · " + tt(x.slice(3)) : ""); }]);
  R.push([/^Find the (.+) firearm bylaw$/, "Trouver le règlement sur les armes à feu de $1"]);
  R.push([/^Hunting seasons and rules near (.+)$/, function (m, p) { return "Saisons et règles de chasse " + (p === "you" ? "près de vous" : "près de " + p); }]);
  R.push([/^Shooting limits in town: (.+)$/, "Limites de tir en ville : $1"]);
  // Ask's hunting answer: "In season tomorrow: Snowshoe hare", "Not in season on Sunday", "No general season today".
  var HT_DAY = { Monday: "lundi", Tuesday: "mardi", Wednesday: "mercredi", Thursday: "jeudi", Friday: "vendredi", Saturday: "samedi", Sunday: "dimanche" };
  var HT_M = { January: "janvier", February: "février", March: "mars", April: "avril", May: "mai", June: "juin", July: "juillet", August: "août", September: "septembre", October: "octobre", November: "novembre", December: "décembre" };
  function htDay(d) {
    var m = /^on (\w+) (\d+)$/.exec(d);
    return d === "today" ? "aujourd'hui" : d === "tomorrow" ? "demain" : m ? "le " + (m[2] === "1" ? "1er" : m[2]) + " " + HT_M[m[1]] : HT_DAY[d.slice(3)];
  }
  R.unshift([/^(In season|Not in season|No general season) (today|tomorrow|on [A-Z][a-z]+(?: \d+)?)$/, function (m, k, d) { return (k === "In season" ? "En saison " : k === "Not in season" ? "Hors saison " : "Aucune saison générale ") + htDay(d); }]);
  R.unshift([/^In season (tomorrow|on [A-Z][a-z]+(?: \d+)?): (.+)$/, function (m, d, l) { return tt("In season today: " + l).replace(/aujourd['’]hui/, htDay(d)); }]);
  R.push([/^(\d+) more on the card$/, "$1 de plus sur la fiche"]);
  R.push([/^Seasons: file built (\d{4}-\d\d-\d\d)\.$/, "Saisons : fichier produit le $1."]);
