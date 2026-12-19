// Avalanche weather signs, weather facts only (winter.js avyWeather, alex 2026-12-18). Directions in French (W -> O),
// thousands with a space.
function wfo(x) { return String(x).replace(/W/g, "O"); }
function wfn(x) { return String(x).replace(/(\d),(\d{3})/g, "$1 $2"); }
R.push([/^Strong ([NESW]{1,3}) wind up to (.+?) with new snow to move\.?$/, function (m, d, v) { return "Vent fort de direction " + wfo(d) + " jusqu'à " + v + " avec de la neige récente à déplacer."; }]);
R.push([/^Rain on snow: about (\S+ (?:mm|in)) of rain at (.+?)\.?$/, function (m, r, h) { return "Pluie sur la neige : environ " + r + " de pluie à " + wfn(h) + "."; }]);
R.push([/^Warming: up to (-?\d+) ?°([CF]) at (.+?) in the next day\.?$/, function (m, t, u, h) { return "Réchauffement : jusqu'à " + t + " °" + u + " à " + wfn(h) + " d'ici demain."; }]);
