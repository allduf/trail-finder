  // Skiing bug hunt 2026-12-10, second half (lifts, webcams, snow stations, routes and cards).
  // Named to come before prelaunch-check.js (files are read in name order): its "Weather at (.+)" would take "Weather at the hut (…)" first.
  // lifts.js: a lift report that isn't today's, or the report's own time (Skiing bug hunt 2026-12-10, G6)
  R.push([/^From the resort's own report of (.+?), checked (.+):$/, function (m, w, t) { var a = /^(\d+) min ago$/.exec(t), h = /^(\d+) h ago$/.exec(t), d = /^(\d+) days? ago$/.exec(t); return "Du rapport de la station de " + w + ", vérifié " + (t === "just now" ? "à l'instant" : a ? "il y a " + a[1] + " min" : h ? "il y a " + h[1] + " h" : d ? "il y a " + d[1] + " j" : t) + " :"; }]);
  R.push([/^Hours on (\d{1,2} [a-zéû]+\.?|[A-Z][a-z]{2} \d{1,2})$/, function (m, d) { return "Heures le " + d; }]);
  R.push([/^On (\d{1,2} [a-zéû]+\.?|[A-Z][a-z]{2} \d{1,2}) at (.+?)(:?)$/, function (m, d, n, c) { return "Le " + d + " à " + n + (c ? " :" : ""); }]);
  R.push([/^From the gondola's timetable \(checked (.+)\)\.$/, function (m, d) { return "Selon l'horaire de la télécabine (vérifié le " + d + ")."; }]);
  R.push([/^The gondola's page was last updated (.+)\.$/, function (m, d) { return "La page de la télécabine a été mise à jour le " + d + "."; }]);
  R.push([/^The gondola's page said on (.+?):?$/, function (m, d) { return "La page de la télécabine indiquait le " + d + " :"; }]);
  R.push([/^On the way up, from the gondola's page on (.+)$/, function (m, d) { return "En montant, selon la page de la télécabine du " + d; }]);
  R.push([/^Picture loaded from (\S+) at (.+?); the camera doesn't give the picture's own time\.$/, function (m, h, t) { return "Image chargée depuis " + h + " à " + t + "; la caméra ne donne pas l'heure de l'image elle-même."; }]);
  // winter.js snow stations: a reading over a day old (Skiing bug hunt 2026-12-10, G6)
  R.push([/^last reading (today|yesterday|(\d+) days ago|.+): the figures are from then$/, function (m, w, d) { return "dernière lecture " + (w === "today" ? "aujourd'hui" : w === "yesterday" ? "hier" : d ? "il y a " + d + " jours" : w) + " : les valeurs datent de ce moment"; }]);
  R.push([/^(\d+) days ago$/, function (m, d) { return "il y a " + d + " jours"; }]);
  R.push([/^Up high, at ([\d,\s]+) ft$/, function (m, e) { return "En altitude, à " + e.replace(/,/g, " ") + " pi"; }]);
  // Skiing bug hunt 2026-12-10 (G3), winter.js: a name used for several side-by-side lines, in the list and on the card.
  R.push([/^(\d+) lines$/, "$1 lignes"]);
  // The route card's Conditions: the thaw only when the top's own temperature is above 0 (B14).
  R.push([/^Freezing level ([\d,\s]+) (m|ft)(: above the top(, so thaw likely all the way up)?)?$/, function (m, e, u, a, t) { return "Isotherme 0 °C à " + e.replace(/,/g, " ") + " " + (u === "ft" ? "pi" : "m") + (a ? " : au-dessus du sommet" + (t ? ", donc dégel probable jusqu'en haut" : "") : ""); }]);
  R.push([/^Weather at (the top|the hut) \(([\d,\s]+) (m|ft)\)$/, function (m, w, e, u) { return "Météo " + (w === "the hut" ? "au refuge" : "au sommet") + " (" + e.replace(/,/g, " ") + " " + (u === "ft" ? "pi" : "m") + ")"; }]);
  R.push([/^(\d+) (route|hut)(s?) named “(.+)”, (trip planner order|nearest the middle of the map first)$/, function (m, n, w, pl, q, o) { return n + " " + (w === "hut" ? "refuge" : "itinéraire") + (pl ? "s" : "") + " nommé" + (pl ? "s" : "") + " « " + q + " », " + (o === "trip planner order" ? "dans l'ordre du planificateur" : "du plus proche au plus loin du centre de la carte"); }]);
  R.push([/^([\d.,]+) (km|mi|ft) on slopes of (30|35)° or more$/, function (m, n, u, d) { return n.replace(".", ",") + " " + (u === "ft" ? "pi" : u) + " sur des pentes de " + d + "° ou plus"; }]);
  R.push([/^([\d,]+(?:\.\d)?) (km|mi|ft) away$/, function (m, n, u) { return "à " + n.replace(/,/g, " ").replace(".", ",") + " " + (u === "ft" ? "pi" : u); }]);   // ski-areas.js
  R.push([/^One of (\d+) lines with this name here: this card is for the one you picked\.$/, "Une de $1 lignes portant ce nom ici : cette fiche est pour celle que vous avez choisie."]);
