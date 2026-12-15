  // Launch French pass, batch 2 (2026-12-15): Fishing texts with a number or a name in them.
  function l2sents(s) { var ps = s.replace(/([.!?]) (?=[A-Z0-9])/g, "$1\u0000").split("\u0000"), hit = false; var out = ps.map(function (p) { var f = tt(p); if (f !== p) hit = true; return f; }); return hit ? out.join(" ") : s; }
  R.push([/^Needed in (.+) instead of the provincial licence\.$/, "Requis dans $1 au lieu du permis provincial."]);
  R.push([/^(.+) in parts$/, function (m, s) { var f = tt(s); return f === s ? m : f + " par endroits"; }]);
  R.push([/^You're in the (.+)$/, function (m, z) { return "Vous êtes dans : " + tt(z); }]);
  R.push([/^From the (.+)\. Zones on the map are drawn from the sign's map: follow the buoys\.$/, "Selon $1. Les zones sur la carte sont tracées d'après la carte du panneau : suivez les bouées."]);
  R.push([/^(\d+) a day, up to (\d+) wild$/, "$1 par jour, dont au plus $2 sauvages"]);
  R.push([/^(\d+) a day, hatchery only \(clipped fin\)$/, "$1 par jour, d'élevage seulement (nageoire coupée)"]);
  R.push([/^No fishing here: (.+) is an ecological reserve$/, "Pêche interdite ici : $1 est une réserve écologique"]);
  R.push([/^Rest of (.+)$/, "Reste de : $1"]);
  R.push([/^(.+) follows the rules of (.+)\.$/, function (m, a, b) { return (a === "This water" ? "Ce plan d'eau" : a) + " suit les règles de : " + b + "."; }]);
  R.push([/^what (.+) is known for$/, function (m, r) { return "ce qui fait la réputation de : " + tt(r.replace(/^the /, "")); }]);
  R.push([/^Nova Scotia's survey of (.+)$/, "l'inventaire de la Nouvelle-Écosse pour $1"]);
  R.push([/^Rules for (.+)$/, function (m, w) { return "Règles pour " + (w === "this water" ? "ce plan d'eau" : w); }]);
  R.push([/^New Brunswick Recreational Fishing Area (\w+): (.+)$/, "Zone de pêche récréative du Nouveau-Brunswick $1 : $2"]);
  R.push([/^(.+) fishing regulations$/, function (m, p) { return "Réglementation de la pêche : " + tt(p); }]);
  R.push([/^([24])WD road$/, "chemin $1x4"]);
  R.push([/^(?:hPa )?(rising fast|rising|steady|dropping slowly|dropping|falling fast|falling)$/, function (m, w) { return (/^hPa/.test(m) ? "hPa " : "") + tw(w); }]);
  R.push([/^(rising fast|rising|steady|dropping slowly|dropping|falling fast|falling) \(24 h\)$/, function (m, w) { return tw(w) + " (24 h)"; }]);
  R.push([/^Stocked, and no road reaches it: the nearest mapped road is more than ([\d.]+) km from the shore \((BC Digital Road Atlas and forest roads|Ontario Road Network and MNRF forest roads)\), so few anglers make the walk\. (.+)$/, function (m, k, s, r) {
    return "Ensemencé, et aucune route ne s'y rend : la route cartographiée la plus proche est à plus de " + k.replace(".", ",") + " km de la rive (" + (/^BC/.test(s) ? "BC Digital Road Atlas et chemins forestiers" : "Ontario Road Network et chemins forestiers du MRNF") + "), donc peu de pêcheurs font la marche. " + l2sents(r); }]);
  R.push([/^stocked, no road within ([\d.]+) km$/, "ensemencé, aucune route à moins de $1 km"]);
  R.push([/^no road within ([\d.]+) km$/, "aucune route à moins de $1 km"]);
  R.push([/^(Rising|Falling), ([\d.]+) h after (low|high)$/, function (m, r, h, l) { return (r === "Rising" ? "Montante" : "Descendante") + ", " + h.replace(".", ",") + " h après la marée " + (l === "low" ? "basse" : "haute"); }]);
  R.push([/^Near (you|the spot|the map): (.+)\.$/, function (m, w, r) { return "Près " + { you: "de vous", "the spot": "de l'endroit choisi", "the map": "du centre de la carte" }[w] + " : " + tt(r) + "."; }]);
  R.push([/^Park at the parking lot on (.+)$/, "Stationnez au stationnement sur $1"]);
  R.push([/^Park at the parking lot$/, "Stationnez au stationnement"]);
  R.push([/^Park at the parking for (.+)$/, "Stationnez au stationnement de $1"]);
  R.push([/^Park at ((?!the )[^.:]{1,60})$/, "Stationnez à $1"]);
  R.push([/^Park on (.+)$/, function (m, r) { return "Stationnez sur " + tt(r); }]);
  R.push([/^through (.+)$/, function (m, g) { return "à travers " + tt(g); }]);
  // the note under a walk in: several short sentences in one text
  R.push([/^((?:You're more than 5 km away|One creek to cross|\d+ creeks to cross|Crosses a? ?rivers?|Heights didn't load|Steepest bit off trail).*?\. [A-Z0-9].*)$/, function (m) {   // two sentences or more (a lone one would call itself)
    return m.replace(/\. (?=[A-Z0-9])/g, ".\u0000").split("\u0000").map(function (p) {
      if (p === "One creek to cross.") return "Un ruisseau à traverser.";
      var c = /^(\d+) creeks to cross\.$/.exec(p); if (c) return c[1] + " ruisseaux à traverser.";
      c = /^Steepest bit off trail about (\d+)°\.$/.exec(p); if (c) return "Passage le plus raide hors sentier : environ " + c[1] + "°.";
      return tt(p); }).join(" "); }]);
  R.push([/^Walk in to (.+)$/, function (m, n) { return "Marche d'approche vers " + tt(n); }]);
  R.push([/^Book what the trip needs \(lodge, campsite, boat or guide\) for (\d+) people\.$/, "Réservez ce qu'il faut pour le voyage (pourvoirie, camping, bateau ou guide) pour $1 personnes."]);
  R.push([/^(high|low) tide (.+), ([\d.]+) m$/, function (m, k, t, h) { return "marée " + (k === "high" ? "haute" : "basse") + " " + t + ", " + h.replace(".", ",") + " m"; }]);
  R.push([/^Catches you saved with Save a catch during these dates near this water\. Adding one copies the fish into this trip, not where you caught it(, and only you see it until you tap Share)?\.$/, function (m, s) {
    return "Prises enregistrées avec Enregistrer une prise pendant ces dates près de ce plan d'eau. En ajouter une copie le poisson dans ce voyage, pas l'endroit où vous l'avez pris" + (s ? ", et vous seul la voyez jusqu'à ce que vous touchiez Partager" : "") + "."; }]);
  R.push([/^Food for (\d+) days(?: for (\d+))?$/, function (m, n, p) { return "Nourriture pour " + n + " jours" + (p ? " pour " + p : ""); }]);
  R.push([/^(.+) added to the (group's|trip's) log\.$/, function (m, s, w) { return "Ajouté au journal " + (w === "group's" ? "du groupe" : "du voyage") + " : " + tt(s) + "."; }]);
  R.push([/^the middle of (\d+) weather models$/, "la valeur médiane de $1 modèles météo"]);
