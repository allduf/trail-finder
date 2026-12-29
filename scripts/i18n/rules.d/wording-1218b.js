// Avalanche weather signs, weather facts only (winter.js avyWeather, alex 2026-12-18). Directions in French (W -> O),
// thousands with a space. Helpers are named wf1218* so they never clash.
function wf1218o(x) { return String(x).replace(/W/g, "O"); }
function wf1218n(x) { return String(x).replace(/(\d),(\d{3})/g, "$1 $2"); }
R.unshift([/^Wind with snow to move: from the ([NESW]{1,3}), with new snow in the last 3 days or the next day\.?$/, function (m, d) { return "Vent avec de la neige à déplacer : du " + wf1218o(d) + ", avec de la neige fraîche dans les 3 derniers jours ou d'ici demain."; }]);
R.unshift([/^Rain on snow: about (\S+ (?:mm|in)) of rain at ([\d,.]+ (?:m|ft))\.?$/, function (m, r, h) { return "Pluie sur la neige : environ " + r + " de pluie à " + wf1218n(h) + "."; }]);
R.unshift([/^Warming: up to (-?\d+) ?°([CF]) at ([\d,.]+ (?:m|ft)) in the next day\.?$/, function (m, t, u, h) { return "Réchauffement : jusqu'à " + t + " °" + u + " à " + wf1218n(h) + " d'ici demain."; }]);
