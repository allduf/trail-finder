  // MTB bug hunt 6 (2027-01-01): texts that stayed in English on a French phone.
  // Every trail on screen, Trails by level, Near me (index.html showBox): "401 MTB trails on screen",
  // "No blue or black trails in Whistler", "3 e-bike OK unofficial trails within 10 km of you".
  R.unshift([/^(No|\d+) ((?:e-bike OK )?)((?:(?:Green|Blue|Black|Double black|Pro line)(?: or (?:Green|Blue|Black|Double black|Pro line))*(?: or unrated)? )?)(unofficial trail|MTB trail|trail)s? (on screen|in your square|in ((?:(?! (?:is|are) ).)+)|within (\d+) km of ((?:(?! (?:is|are) ).)+))$/, function (m, n, eb, lv, kind, w, inW, km, of) {
    var one = n === "1", none = n === "No";
    var s = (none ? "Aucun sentier" : n + (one ? " sentier" : " sentiers")) + (kind === "unofficial trail" ? (one || none ? " non officiel" : " non officiels") : kind === "MTB trail" ? " de vélo de montagne" : "");
    if (lv) s += " de niveau " + lv.trim().replace(/ or unrated$/, "").split(" or ").map(function (x) { return tt(x); }).join(" ou ") + (/ or unrated $/.test(lv) ? " ou non " + (one || none ? "classé" : "classés") : "");
    if (eb) s += ", vélos électriques probablement OK,";
    return s + " " + (w === "on screen" ? "à l'écran" : w === "in your square" ? "dans votre carré" : km ? "à moins de " + km + " km " + (of === "you" ? "de vous" : deV(of)) : inW === "this area" ? "dans ce secteur" : "dans " + whereFr(inW));
  }]);
  R.push([/^\+ (\d+) unnamed bits? \(on the map\)$/, function (m, n) { return "+ " + n + (n === "1" ? " bout sans nom" : " bouts sans nom") + " (sur la carte)"; }]);
  R.unshift([/^No unofficial trails (on screen|in your square|in .+?|within \d+ km of .+?)( rated (.+) or unrated)?: every trail here is tagged for MTB or marked official\.$/, function (m, w, r, lv) {
    return tt("No unofficial trails " + w).replace(/^Aucun sentier non officiel/, "Aucun sentier non officiel" + (lv ? " de niveau " + lv.split(" or ").map(function (x) { return tt(x); }).join(" ou ") + " ou non classé" : "")) + " : chaque sentier ici est identifié vélo de montagne ou marqué officiel."; }]);
  R.unshift([/^No trails (on screen|in your square|in .+?|within \d+ km of .+?) are open to e-bikes, from the map tags and the park and province rules\.$/, function (m, w) {
    return tt("No trails " + w) + " n'est ouvert aux vélos électriques, selon les étiquettes de la carte et les règles des parcs et des provinces."; }]);
  // "added 2+ years ago" (a trail older than the two years the new-trails files hold).
  R.unshift([/^added 2\+ years ago$/, "ajouté il y a plus de 2 ans"]);
  // New trails: the count of short bits left out, after the count of new trails.
  R.unshift([/^(\d+ new (?:[a-z]+ )?trails? from the last .+?, newest first\.) (\d+) short bits? and re-drawn old trails? left out \(tick “Bits & re-drawn old trails” to see them\)\.(.*)$/, function (m, head, n, rest) {
    return tt(head) + " " + (n === "1" ? "1 bout ou ancien sentier redessiné laissé de côté" : n + " bouts et anciens sentiers redessinés laissés de côté") + " (cochez « Bouts et anciens sentiers redessinés » pour les voir)." + rest; }]);
  // Where to ride today (status.js): the day comes in the phone's own language ("Likely prime lundi").
  R.unshift([/^(L|l)ikely prime (lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)$/, function (m, l, d) { return (l === "L" ? "Probablement" : "probablement") + " parfait " + d; }]);
  // Prime loam over the whole home region: "in Sea to Sky and the Sunshine Coast" is a name, not one sector.
  R.unshift([/^(.*) in Sea to Sky and the Sunshine Coast ((?:is|are) likely in prime loam right now[\s\S]*)$/, function (m, a, b) {
    return tt(a + " in SeaToSkyAll " + b).replace("le secteur SeaToSkyAll", "le secteur Sea to Sky et Sunshine Coast"); }]);
  // The place alone, inside the hints that carry it ("Aucun sentier in Whistler n'a le niveau bleu", launch-1.js).
  R.push([/^in (?!your square$)([A-Z][^.:]*|this part of the map|this area)$/, function (m, w) { return w === "this area" ? "dans ce secteur" : "dans " + whereFr(w); }]);
  R.unshift([/^within (\d+) km of (you|[A-Z].*)$/, function (m, km, of) { return "à moins de " + km + " km " + (of === "you" ? "de vous" : deV(of)); }]);
  // The levels picked, inside the same hints: "Blue or Black".
  R.push([/^(Green|Blue|Black|Double black|Pro line)((?: or (?:Green|Blue|Black|Double black|Pro line))+)$/, function (m) { return m.split(" or ").map(function (x) { return tt(x); }).join(" ou "); }]);
