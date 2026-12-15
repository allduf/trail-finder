  // Skiing: crevasse reports (glaciers.js, 2026-12-15): how many are near, the tip on a pin, how old the list is.
  function crAgo(t) { var a = /^(\d+) min ago$/.exec(t), h = /^(\d+) h ago$/.exec(t), d = /^(\d+) days ago$/.exec(t); return t === "just now" ? "à l'instant" : a ? "il y a " + a[1] + " min" : h ? "il y a " + h[1] + " h" : t === "1 day ago" ? "il y a 1 jour" : d ? "il y a " + d[1] + " jours" : t; }
  R.push([/^Crevasse reports within ([\d.]+) (km|m): (\d+)\.$/, function (m, a, u, n) { return (n === "1" ? "Rapport de crevasse" : "Rapports de crevasses") + " à moins de " + a + " " + u + " : " + n + "."; }]);
  R.push([/^Crevasse report, (.+)$/, function (m, d) { return "Rapport de crevasse, " + dt(d); }]);
  R.push([/^Report list updated (.+)\.$/, function (m, t) { return "Liste des rapports mise à jour " + crAgo(t) + "."; }]);
