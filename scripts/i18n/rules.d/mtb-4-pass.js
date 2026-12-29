  // MTB bug hunt pass 4 (2026-12-17, P10-P12): rider counts and one-way arrows on the trail card (community.js), the
  // rider-added trail card (rider-trails.js), the card's lead after a rider report (reports.js). Named mtb-4-* so it is read
  // before mtb-hunt-5.js's general "Added (.+)". Helpers are named p4* so they never clash.
  function p4r(n) { return n === "1" ? "cycliste" : "cyclistes"; }
  var P4_SRC = { "drawn on the map": "tracé sur la carte", "from a GPS file": "d'un fichier GPS", "from a ride": "d'une sortie" };
  R.push([/^Ridden by (\d+) Trail Finder riders? in the last 12 months$/, function (m, n) { return "Roulé par " + n + " " + p4r(n) + " de Trail Finder au cours des 12 derniers mois"; }]);
  R.push([/^Ridden by (\d+) Trail Finder riders? in the last 2 years$/, function (m, n) { return "Roulé par " + n + " " + p4r(n) + " de Trail Finder au cours des 2 dernières années"; }]);
  R.push([/^Ridden by (\d+) Trail Finder riders?$/, function (m, n) { return "Roulé par " + n + " " + p4r(n) + " de Trail Finder"; }]);
  R.push([/^Riders mostly go one way \((\d+)% of (\d+) passes\): see the pink arrows\.?$/, "Les cyclistes roulent surtout dans un sens ($1 % de $2 passages) : voir les flèches roses."]);
  R.push([/^Added (.+?)(?:, (drawn on the map|from a GPS file|from a ride))?\.$/, function (m, d, s) { return "Ajouté le " + d + (s ? ", " + P4_SRC[s] : "") + "."; }]);
  R.push([/^✓ (\d+) riders? says? they rode it\.$/, function (m, n) { return "✓ " + n + (n === "1" ? " cycliste dit l'avoir roulé." : " cyclistes disent l'avoir roulé."); }]);
  R.push([/^(.+) · added by a rider$/, "$1 · ajouté par un cycliste"]);
  R.unshift([/^Delete “(.+)” for everyone\?$/, "Supprimer « $1 » pour tout le monde?"]);   // before rules.js's general "Delete …?"
  R.push([/^, (today|yesterday|(\d+) days ago) \((one rider|(\d+) riders), not checked\)$/, function (m, a, d, w, n) {
    return ", " + (a === "today" ? "aujourd'hui" : a === "yesterday" ? "hier" : "il y a " + d + " jours") + " (" + (n ? n + " cyclistes" : "un cycliste") + ", non vérifié)"; }]);
