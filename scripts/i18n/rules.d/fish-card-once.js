// A river gauge with a level but no usual for the month: "Level 6.55 m" stayed English on a French card (2027-01-01).
R.push([/^Level ([\d.]+) m$/, function (m, a) { return "Niveau " + a.replace(".", ",") + " m"; }]);
