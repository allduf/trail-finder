  // Launch French pass, batch 2 (2026-12-15): Hunting and closures texts with a number or a name in them.
  R.push([/^([\d.]+) km around the spot$/, function (m, k) { return k.replace(".", ",") + " km autour de l'endroit"; }]);
  R.push([/^Local time at the spot \((.+)\)\.$/, "Heure locale à l'endroit ($1)."]);
  R.push([/^From the (N|NE|E|SE|S|SW|W|NW|NNE|ENE|ESE|SSE|SSW|WSW|WNW|NNW), (\d+) km\/h$/, function (m, d, s) { return "Du " + d.replace(/W/g, "O") + ", " + s + " km/h"; }]);
  R.push([/^Alberta WMU (\w+)$/, "UGF $1 de l'Alberta"]);
  R.push([/^about (\d+) years old$/, "environ $1 ans"]);
  R.push([/^(\d+) m tall$/, "$1 m de haut"]);
  R.push([/^Burned in (\d{4})$/, "Brûlé en $1"]);
  R.push([/^Fire ((?:[A-Z0-9][^.,]{0,39})?)(?:, ([\d, ]+) ha)?\.( Young burns grow back as browse and berries that draw deer, elk, moose and bears\.)?$/, function (m, l, ha, y) {
    return "Feu " + l + (ha ? ", " + ha.replace(/,/g, " ") + " ha" : "") + "." + (y ? " Les jeunes brûlis repoussent en ramilles et en petits fruits qui attirent cerfs, wapitis, orignaux et ours." : ""); }]);
  R.push([/^(.+) \(Alberta Wildfire fuel map\)\.$/, function (m, f) { return tt(f) + " (carte des combustibles d'Alberta Wildfire)."; }]);
  R.push([/^Area at (-?[\d.]+°? ?[NS]?,? -?[\d.]+°? ?[EWO]?)$/, "Zone à $1"]);
  R.push([/^Hunting layers for this square, about (.+)$/, function (m, s) { return "Couches de chasse pour ce carré, environ " + s.replace(/(\d)\.(\d)/, "$1,$2").replace("MB", "Mo"); }]);
  R.push([/^BC Hunting and Trapping Regulations Synopsis, Region (\d+)$/, "Synopsis de la réglementation de chasse et de piégeage de la C.-B., région $1"]);
  R.push([/^(.+) \(big game, typed in\) and Manitoba's GHA Hunting Season Table$/, "$1 (gros gibier, saisi) et le tableau des saisons de chasse par ZGC du Manitoba"]);
  R.push([/^Hunt in (.+)$/, "Chasse dans $1"]);
  R.push([/^Book the camp for (\d+) (?:people|person)\.$/, function (m, n) { return "Réservez le camp pour " + n + (n === "1" ? " personne." : " personnes."); }]);
  R.push([/^Dry socks for (\d+) days$/, "Bas secs pour $1 jours"]);
  R.push([/^Hunting zone: (.+)$/, "Zone de chasse : $1"]);
  R.push([/^Walks we plan: (.+)$/, "Marches prévues : $1"]);
  R.push([/^Camp for (.+) set here\.$/, "Camp de $1 placé ici."]);
  R.push([/^Move (.+)'s camp here$/, "Déplacer le camp de $1 ici"]);
  R.push([/^Camp here: (.+)$/, "Camper ici : $1"]);
  R.push([/^You found animals on (\d+) of (\d+) hunts\.$/, "Vous avez trouvé des animaux lors de $1 chasses sur $2."]);
  R.push([/^Weather is in for (\d+) of (\d+)\.$/, "La météo est connue pour $1 sur $2."]);
  R.push([/^Best so far: (.+)\.$/, function (m, l) { return "Meilleurs jusqu'ici : " + l.split(", ").map(tt).join(", ") + "."; }]);
  // crownland.js: who owns the land (BC, NB)
  R.push([/^Private parcel on ParcelMap BC\. (.+)$/, function (m, a) { return "Parcelle privée sur ParcelMap BC. " + tt(a); }]);
  R.push([/^ParcelMap BC lists this titled parcel's owner as (.+?)\. (.+)$/, function (m, o, a) { return "ParcelMap BC indique comme propriétaire de cette parcelle titrée : " + (o === "not given" ? "non indiqué" : o) + ". " + tt(a); }]);
  R.push([/^Provincial Crown parcel on ParcelMap BC \((.+)\)\. Parks, reserves and closures have their own rules: check the regulations\.$/, "Parcelle de la Couronne provinciale sur ParcelMap BC ($1). Les parcs, réserves et fermetures ont leurs propres règles : vérifiez la réglementation."]);
  R.push([/^Property PID (\w+)$/, "Propriété NID $1"]);
  // closures.js
  R.unshift([/^(Closed now|Closed part of the year)( to bikes)?: (.+) \(mapped as (.+)\)$/, function (m, n, b, w, t) { return (n === "Closed now" ? "Fermé maintenant" : "Fermé une partie de l'année") + (b ? " aux vélos" : "") + " : " + dt(w) + " (cartographié comme " + t + ")"; }]);
  R.push([/^Map note: “(.+)”$/, "Note de la carte : « $1 »"]);
  R.push([/^Conditions in (.+)$/, "Conditions : $1"]);
  R.push([/^(Alberta Parks|BC Parks|Ontario Parks): (.+)$/, function (m, p, r) { var f = tt(r); return f === r ? m : p + " : " + f; }]);
  R.push([/^(.+) \((BC Parks|Alberta Parks|Ontario Parks)\)$/, function (m, r, p) { var f = tt(r); return f === r ? m : f + " (" + p + ")"; }]);
