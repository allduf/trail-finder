  // Skiing Key: the lift status line with its age (lifts.js; 2026-12-16 snowmobile and glacier hunt L4: only "just now" had French).
  R.push([/^Lift status updated (\d+) min ago, from each resort's own lift report$/, function (m, n) { return "État des remontées mis à jour il y a " + n + " min, selon le rapport de chaque station"; }]);
  R.push([/^Lift status updated (\d+) h ago, from each resort's own lift report$/, function (m, n) { return "État des remontées mis à jour il y a " + n + " h, selon le rapport de chaque station"; }]);
  R.push([/^Lift status updated (\d+) days? ago, from each resort's own lift report$/, function (m, n) { return "État des remontées mis à jour il y a " + n + (n === "1" ? " jour" : " jours") + ", selon le rapport de chaque station"; }]);
  R.push([/^Lift status loading, from each resort's own lift report$/, function () { return "État des remontées en chargement, selon le rapport de chaque station"; }]);
  R.push([/^Lift status couldn't reach the lift status: tries again in 3 min, from each resort's own lift report$/, function () { return "État des remontées injoignable : nouvel essai dans 3 min, selon le rapport de chaque station"; }]);
  R.push([/^Lift status live status isn't available yet, from each resort's own lift report$/, function () { return "État des remontées en direct pas encore disponible, selon le rapport de chaque station"; }]);
  R.push([/^Lift status live status is not set up, from each resort's own lift report$/, function () { return "État des remontées en direct non configuré, selon le rapport de chaque station"; }]);
  // A club snowmobile trail's card: the club's own count of open trails (winter.js clubLead, alex 2026-12-16).
  R.push([/^Club lists (\d+) of (\d+) trails open$/, function (m, a, b) { return "Le club indique " + a + " sentier" + (a === "0" || a === "1" ? "" : "s") + " ouvert" + (a === "0" || a === "1" ? "" : "s") + " sur " + b; }]);
  R.push([/^(.+)'s grooming report, read today\.$/, function (m, c) { return "Rapport de damage de " + c + ", lu aujourd'hui."; }]);
  R.push([/^(.+)'s grooming report, read yesterday\.$/, function (m, c) { return "Rapport de damage de " + c + ", lu hier."; }]);
  R.push([/^(.+)'s grooming report, read (\d+) days ago\.$/, function (m, c, n) { return "Rapport de damage de " + c + ", lu il y a " + n + " jours."; }]);
  R.push([/^(.+)'s grooming report, read (.+)\.$/, function (m, c, d) { return "Rapport de damage de " + c + ", lu le " + d + "."; }]);
  R.push([/^Last groomed: not yet this season\.$/, function () { return "Dernier damage : pas encore cette saison."; }]);
  R.push([/^Last groomed: (.+)\.$/, function (m, d) { return "Dernier damage : " + d + "."; }]);
