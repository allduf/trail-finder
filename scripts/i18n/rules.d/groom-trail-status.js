  // Skiing: a club snowmobile trail's own status and last grooming on its card, and the club's grooming times (winter.js
  // trailLead and lastTxt, sledwhistler.com, 2026-12-19).
  var sgM = { Jan: "janvier", Feb: "février", Mar: "mars", Apr: "avril", May: "mai", Jun: "juin", Jul: "juillet", Aug: "août", Sep: "septembre", Oct: "octobre", Nov: "novembre", Dec: "décembre" };
  var sgT = function (x) {
    var m = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}), (\d{1,2}):(\d\d) (a|p)\.m\.(?: \((\d+) (day|week|month|year)s? ago\))?$/.exec(x);
    if (!m) return null;
    var h = +m[3] % 12 + (m[5] === "p" ? 12 : 0), U = { day: ["jour", "jours"], week: ["semaine", "semaines"], month: ["mois", "mois"], year: ["an", "ans"] };
    return (m[2] === "1" ? "1er" : m[2]) + " " + sgM[m[1]] + ", " + h + " h " + m[4] + (m[6] ? " (il y a " + m[6] + " " + U[m[7]][m[6] === "1" ? 0 : 1] + ")" : "");
  };
  var sgS = function (s, pl) { return (s === "Open" || s === "open" ? "ouvert" : "fermé") + (pl ? "s" : ""); };
  R.push([/^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}, \d{1,2}:\d\d (?:a|p)\.m\.(?: \(\d+ (?:day|week|month|year)s? ago\))?$/, function (m) { return sgT(m); }]);
  R.push([/^Last groomed ((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{1,2}, \d{1,2}:\d\d (?:a|p)\.m\.(?: \(\d+ (?:day|week|month|year)s? ago\))?)\.?$/, function (m, w) { return "Dernier damage : " + sgT(w) + "."; }]);
  R.push([/^Club lists these (\d+) trails as (open|closed)$/, function (m, n, s) { return "Selon le club, ces " + n + " sentiers sont " + sgS(s, true); }]);
  R.push([/^Club lists (\d+) of these (\d+) trails as closed$/, function (m, a, b) { return "Selon le club, " + a + " de ces " + b + " sentiers " + (a === "1" ? "est fermé" : "sont fermés"); }]);
  R.push([/^Club lists (.+) as (open|closed)$/, function (m, t, s) { return "Selon le club, " + t + " est " + sgS(s); }]);
  R.push([/^(.+): (Open|Closed), last groomed (.+)\.$/, function (m, t, s, w) { return t + " : " + sgS(s) + ", dernier damage " + (sgT(w) || sgT(w + ".") || w) + "."; }]);
  R.push([/^(.+): (Open|Closed), not groomed this season\.$/, function (m, t, s) { return t + " : " + sgS(s) + ", pas damé cette saison."; }]);
  R.push([/^(.+): (Open|Closed)\.$/, function (m, t, s) { return t + " : " + sgS(s) + "."; }]);
  R.push([/^Club gives no status for (.+)$/, function (m, t) { return "Le club ne donne pas d'état pour " + t; }]);
  R.push([/^Club's status for these (\d+) trails$/, function (m, n) { return "État de ces " + n + " sentiers selon le club"; }]);
  R.push([/^(.+): no status given\.$/, function (m, t) { return t + " : aucun état donné."; }]);
