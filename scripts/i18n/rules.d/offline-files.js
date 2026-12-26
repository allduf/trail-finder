  // Offline maps' save messages (offline.js showState), which stayed in English (offline test 2026-12-25).
  var OFF_N = function (n) { return n.replace(/,/g, " "); }, OFF_F = function (n) { return OFF_N(n) + (n === "1" ? " fichier" : " fichiers"); };
  R.push([/^⚠ Not saved yet: ([\d,]+) files? missing$/, function (m, n) { return "⚠ Pas encore enregistré : il manque " + OFF_F(n); }]);
  R.push([/^Missing: (.+)\. The rest is saved\. It tries again by itself when you have signal\.$/, function (m, l) { return "Il manque : " + l.split(", ").map(tt).join(", ") + ". Le reste est enregistré. L'appli réessaie d'elle-même quand vous avez du réseau."; }]);
  R.push([/^Saving (.+)…$/, "Enregistrement de $1…"]);
  R.push([/^Saving (.+)… (\d+)%$/, "Enregistrement de $1… $2 %"]);
  R.push([/^([\d,]+) of ([\d,]+) files\. Keep the app open until it says Saved\.$/, function (m, a, b) { return OFF_N(a) + " fichiers sur " + OFF_N(b) + ". Gardez l'appli ouverte jusqu'à ce qu'elle indique Enregistré."; }]);
  R.push([/^Almost there: ([\d,]+) files? to go$/, function (m, n) { return "Presque fini : encore " + OFF_F(n); }]);
  R.push([/^(It hasn't|They haven't) come yet\. Trying again in (\d+) s \((\d) of (\d)\)…$/, function (m, w, s, a, b) { return (w === "It hasn't" ? "Il n'est pas encore arrivé" : "Ils ne sont pas encore arrivés") + ". Nouvel essai dans " + s + " s (" + a + " sur " + b + ")…"; }]);
  R.push([/^(The save stopped|Couldn't reach the map)\. Try again with signal\.$/, function (m, w) { return tt(w) + ". Réessayez quand vous aurez du réseau."; }]);
