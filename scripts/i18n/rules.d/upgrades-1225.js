  // The four upgrades of 2026-12-25: Directions in every sport, hours in At this spot, height difference.
  R.push([/^This way ends about ([\d.,  ]+ (?:m|km|ft|mi)) from the place, in a straight line\.$/, function (m, d) { return "Ce trajet se termine à environ " + d.replace(".", ",") + " de l'endroit, en ligne droite."; }]);
  R.push([/^about ([\d,.   ]+ (?:m|ft)) height difference$/, "environ $1 de différence d'altitude"]);
  R.unshift([/^(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat) )?(\d{1,2}) ([ap])\.m\.$/, function (m, d, h, ap) { return (d ? { Sun: "dim.", Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam." }[d] + " " : "") + ((+h % 12) + (ap === "p" ? 12 : 0)) + " h"; }]);
