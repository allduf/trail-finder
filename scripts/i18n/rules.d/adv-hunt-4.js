  // Adventure moto bug hunt pass 4 (2026-12-17): route check not fully read, Dirt today's place and time, Looking hint,
  // ADV route months. Helpers are named adv4* so they never clash.
  function adv4clk(s) {
    return String(s).replace(/^(\d{1,2}):(\d\d)\s*([ap])\.?\s*m\.?$/i, function (x, h, mi, ap) { return ((+h % 12) + (/p/i.test(ap) ? 12 : 0)) + " h " + mi; })
      .replace(/^(\d{1,2}):(\d\d)$/, "$1 h $2");
  }
  var ADV4_W = { "forest roads": "les chemins forestiers", "parks and closures": "les parcs et fermetures", "wildfires": "les feux de forêt" };
  function adv4list(l) { return l.split(", ").map(function (x) { return ADV4_W[x] || tt(x); }).join(", "); }
  R.push([/^ ?couldn't read (.+) for all of this route \(weak or no signal, or a very long route\)\. Closures there may be missing from this card\.$/, function (m, l) {
    return "impossible de lire " + adv4list(l) + " pour tout cet itinéraire (réseau faible ou absent, ou itinéraire très long). Des fermetures peuvent manquer sur cette fiche."; }]);
  var ADV4_P = { "Near you": "Près de vous", "At the spot you picked": "À l'endroit choisi", "At the map's centre": "Au centre de la carte" };
  R.push([/^(Near you|At the spot you picked|At the map's centre) · forecast read (.+)$/, function (m, p, t) { return ADV4_P[p] + " · prévision lue à " + adv4clk(t); }]);
  R.push([/^Looking… Ask someone in the group to tap Let others nearby join \(or the leader to tap Start a group (.+)\), and keep the phones close\.$/, function (m, w) {
    return "Recherche… Demandez à quelqu'un du groupe de toucher « Laisser les autres à proximité se joindre » (ou au meneur de toucher « " + tt("Start a group " + w) + " »), et gardez les téléphones proches."; }]);
  // ADV route months ("Jun-Sep", "May-Jun, Sep-Oct", "Jul-Sep (usually open Jun-Oct)")
  var ADV4_M = { Jan: "janv.", Feb: "févr.", Mar: "mars", Apr: "avr.", May: "mai", Jun: "juin", Jul: "juill.", Aug: "août", Sep: "sept.", Oct: "oct.", Nov: "nov.", Dec: "déc." };
  function adv4mo(s) { return s.replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, function (x) { return ADV4_M[x]; }).replace(/-/g, " à ").replace(/, /g, ", "); }
  var ADV4_R = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:-(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))?";
  R.push([new RegExp("^(" + ADV4_R + "(?:, " + ADV4_R + ")*)$"), function (m, a) { return adv4mo(a); }]);
  R.push([new RegExp("^(" + ADV4_R + "(?:, " + ADV4_R + ")*) \\(usually open (" + ADV4_R + ")\\)$"), function (m, a, b) { return adv4mo(a) + " (habituellement ouvert de " + adv4mo(b) + ")"; }]);
