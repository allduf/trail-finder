  // Fable Hunting bug hunt, pass 2 (2026-12-14): the spot card where hunting is off, file dates, the next alarm.
  // unshift: before rules.js's "Seasons in (.+)" and "Land: (.+)".
  R.unshift([/^Seasons in the unit around it: (.+)$/, function (m, z) { return "Saisons dans l'unité autour : " + z; }]);
  R.push([/^List: file built (\d{4}-\d\d-\d\d)\.$/, "Liste : fichier produit le $1."]);
  R.push([/^Outlines: file built (\d{4}-\d\d-\d\d)\.$/, "Contours : fichier produit le $1."]);
  R.push([/^Next alarm: (.+?) at (.+)$/, function (m, n, t) { return "Prochaine alarme : " + tt(n).toLowerCase() + " à " + t; }]);
  R.push([/^as of (\d.*)$/, "en date de $1"]);
  R.push([/^(No hunting here|Hunting closed or limited here|Ask first): (.+?)(?: \((.+)\))?$/, function (m, h, l, n) { return tt(h) + " : " + tt(l) + (n ? " (" + n + ")" : ""); }]);
  R.push([/^(.+): no hunting zone here on the map$/, function (m, p) { return ({ "British Columbia": "Colombie-Britannique", Quebec: "Québec", "New Brunswick": "Nouveau-Brunswick", "Nova Scotia": "Nouvelle-Écosse", "Newfoundland and Labrador": "Terre-Neuve-et-Labrador", "Prince Edward Island": "Île-du-Prince-Édouard", "Northwest Territories": "Territoires du Nord-Ouest" }[p] || p) + " : aucune zone de chasse ici sur la carte"; }]);
  R.push([/^Source: (.+)$/, function (m, x) { return "Source : " + tt(x); }]);
