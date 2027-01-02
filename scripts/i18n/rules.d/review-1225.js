  // Feature review 2026-12-25: times on the radar, clouds and smoke bars, the clouds' line and chart, kinds of place in
  // the place search, At this spot's sunrise and rec site record, What's new.
  function rv25day(s) { var f = clockFr(s); return f.charAt(0).toUpperCase() + f.slice(1); }
  R.push([/^(?:Today|Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [ap]\.?m\.?$/, function (m) { return rv25day(m); }]);
  R.unshift([/^Forecast, next 3 days, to (.+?), map centre: (.+?)\.( Tap (?:Snow|Rain) to see it on the map\.)?$/, function (m, end, w, tap) {
    var bits = w === "little or no rain or snow" ? "peu ou pas de pluie ni de neige" : w.replace(/([\d.]+) (mm|cm) (rain|snow)/g, function (x, n, u, k) { return n.replace(".", ",") + " " + u + (k === "rain" ? " de pluie" : " de neige"); });
    return "Prévision, 3 prochains jours, jusqu'à " + clockFr(end) + ", centre de la carte : " + bits + "." + (tap ? (/Snow/.test(tap) ? " Touchez Neige pour la voir sur la carte." : " Touchez Pluie pour la voir sur la carte.") : ""); }]);
  R.push([/^Satellite (\d{1,2}:\d\d [ap]\.?m\.?)$/, function (m, t) { return "Satellite, " + clockFr(t); }]);
  R.push([/^(Satellite \d{1,2}:\d\d [ap]\.?m\.?|Satellite|Forecast now|Forecast) · (.+)$/, function (m, a, rest) {
    return (a === "Forecast" ? "Prévision" : a === "Forecast now" ? "Prévision actuelle" : a === "Satellite" ? a : "Satellite, " + clockFr(a.slice(10))) + " · " + rest.split(" · ").map(function (x) {
      var c = /^(\d+)% cloud$/.exec(x), r = /^(rain|snow) ([\d.]+) (mm|cm)\/h$/.exec(x);
      return c ? c[1] + " % de nuages" : r ? (r[1] === "rain" ? "pluie " : "neige ") + r[2].replace(".", ",") + " " + r[3] + "/h" : /^in cloud above /.test(x) ? "dans les nuages au-dessus de " + x.slice(15).replace(/,(?=\d{3})/g, " ") : x === "cloud down to the valleys" ? "nuages jusque dans les vallées" : tw(x);
    }).join(" · "); }]);
  R.push([/^(Here|Route|Top|Bottom) ([\d,. ]+ (?:m|ft))$/, function (m, w, h) { return { Here: "Ici", Route: "Itinéraire", Top: "Haut", Bottom: "Bas" }[w] + " " + h; }]);
  R.push([/^(Town|Village|Hamlet|Neighbourhood|Ridge|Pass|Bay|Island|Glacier|Plateau) · (.+)$/, function (m, k, w) {
    return { Town: "Ville", Village: "Village", Hamlet: "Hameau", Neighbourhood: "Quartier", Ridge: "Crête", Pass: "Col", Bay: "Baie", Island: "Île", Glacier: "Glacier", Plateau: "Plateau" }[k] + " · " + w.split(" · ").map(tw).join(" · "); }]);
  R.unshift([/^(Sunrise|Sunset) (\d{1,2}):(\d\d) ([ap])\.m\.$/, function (m, w, h, mi, ap) { return (w === "Sunrise" ? "Lever du soleil à " : "Coucher du soleil à ") + ((+h % 12) + (ap === "p" ? 12 : 0)) + " h " + mi; }]);
  R.push([/^(\d+) campsites? on record$/, function (m, n) { return n + (n === "1" ? " emplacement de camping" : " emplacements de camping") + " au dossier"; }]);
  R.push([/^From the province's recreation site record \(DataBC, (REC\w+)\); roads and sites change\.$/, "Selon le dossier du site récréatif de la province (DataBC, $1); les routes et les sites changent."]);
  R.push([/^From BC Wildfire Service \(DataBC\), checked (.+?)\. Their$/, function (m, t) { return "Selon le BC Wildfire Service (DataBC), vérifié " + (/ h/.test(t) && !/,/.test(t) ? "à " + t : "le " + t) + ". Leur"; }]);
  R.push([/^Show older changes \((\d+)\)$/, "Afficher les changements plus anciens ($1)"]);
