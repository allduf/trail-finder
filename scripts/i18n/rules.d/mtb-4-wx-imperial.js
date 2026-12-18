  // The models-disagree line in imperial units (wxcheck.js range, PR #1380): rules.js's line takes metric units only, so
  // "Low: Fri (7 to 16 °F)" stayed English in French (MTB bug hunt P17, 2026-12-17).
  R.push([/^(Wind|High|Low|Snow|Rain or snow \(water\)): ((?:Today|Sun|Mon|Tue|Wed|Thu|Fri|Sat)(?:, (?:Today|Sun|Mon|Tue|Wed|Thu|Fri|Sat))*) \((-?[\d.,]+) to (-?[\d.,]+) (°F|mph|in)\)$/, function (m, w, ds, a, b, u) {
    var DJ = { Today: "aujourd'hui", Sun: "dim.", Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam." };
    var WW = { Wind: "Vent", High: "Max.", Low: "Min.", Snow: "Neige", "Rain or snow (water)": "Pluie ou neige (eau)" };
    return WW[w] + " : " + ds.split(", ").map(function (d) { return DJ[d]; }).join(", ") + " (" + a.replace(".", ",") + " à " + b.replace(".", ",") + " " + (u === "in" ? "po" : u) + ")"; }]);
