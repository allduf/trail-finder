  // Pre-launch check 2026-12-10: texts found in English with the app in French, sport by sport.
  R.push([/^The 511 list for the provinces and territories outside BC and Quebec was last read on (.+):$/, "La liste 511 des provinces et territoires hors de la C.-B. et du Québec a été lue pour la dernière fois le $1 :"]);
  R.push([/^Snow at (.+)$/, "Neige à $1"]);
  R.push([/^Weather at (.+)$/, "Météo à $1"]);
  R.push([/^wind (.+) from the (N|NE|E|SE|S|SW|W|NW)$/, function (m, a, d) { return "vent de " + a + " du " + { N: "N", NE: "NE", E: "E", SE: "SE", S: "S", SW: "SO", W: "O", NW: "NO" }[d]; }]);
  R.push([/^about (\d+) min$/, "environ $1 min"]);
  R.push([/^([\d\s,.]+) people an hour$/, "$1 personnes à l'heure"]);
  R.push([/^and (\d+) more in More › What's new$/, "et $1 de plus dans Plus › Quoi de neuf"]);
  R.push([/^How (.+) works$/, function (m, a) { return "Fonctionnement : " + tt(a); }]);
  R.push([/^(.+): slackcountry, outside ski patrol$/, "$1 : slackcountry, hors patrouille"]);
