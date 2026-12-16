  // Saskatchewan's season words and notes (scripts/hunting-sk.mjs rows, alex 2026-12-15), for the season lines
  // ("Rifle: one buck, Nov 20 - Nov 30"): rules.js translates the season and the notes each as one piece. A piece here is
  // made only of these words, joined with "; ".
  var HSK_W = { "Muzzleloader and crossbow": "Arme à chargement par la bouche et arbalète", Rifle: "Carabine", "Archery and crossbow": "Arc et arbalète",
    Shotgun: "Fusil de chasse", "All weapons": "Toutes les armes", "Archery, muzzleloader and crossbow": "Arc, arme à chargement par la bouche et arbalète",
    "Archery, muzzleloader, crossbow and rifle": "Arc, arme à chargement par la bouche, arbalète et carabine",
    "one buck": "un mâle", "one bull": "un mâle", "either-sex": "mâle ou femelle", "one wolf": "un loup",
    "an antlerless licence has the same dates": "un permis de cerf sans bois a les mêmes dates", "no rifles in this zone": "pas de carabine dans cette zone",
    "archery and crossbow only in this zone": "arc et arbalète seulement dans cette zone", archery: "arc", "muzzleloader and crossbow": "arme à chargement par la bouche et arbalète",
    rifle: "carabine", "archery and crossbow": "arc et arbalète", muzzleloader: "arme à chargement par la bouche", shotgun: "fusil de chasse",
    "one moose, either-sex": "un orignal, mâle ou femelle", "one antlerless moose": "un orignal sans bois",
    "archery, muzzleloader, crossbow, shotgun and rifle": "arc, arme à chargement par la bouche, arbalète, fusil de chasse et carabine",
    "archery, muzzleloader, crossbow and shotgun (no rifles in this zone)": "arc, arme à chargement par la bouche, arbalète et fusil de chasse (pas de carabine dans cette zone)",
    "one elk, either-sex": "un wapiti, mâle ou femelle", "one antlerless elk": "un wapiti sans bois", "two antlerless elk": "deux wapitis sans bois",
    "one pronghorn, either-sex": "une antilope d'Amérique, mâle ou femelle", "archery, muzzleloader and crossbow": "arc, arme à chargement par la bouche et arbalète",
    "one bear, either-sex": "un ours, mâle ou femelle", "daily limit 3, cocks only": "limite quotidienne de 3, coqs seulement",
    "daily limit 10 of each": "limite quotidienne de 10 de chaque espèce",
    "a federal Migratory Game Bird Permit is also needed": "un permis fédéral de chasse aux oiseaux migrateurs considérés comme gibier est aussi requis",
    "no game bird seasons in the Prince Albert zone": "aucune saison de gibier à plumes dans la zone de Prince Albert",
    "not in Duck Mountain Provincial Park": "pas dans le parc provincial Duck Mountain",
    "not in the Fort à la Corne wildlife management unit, which has its own draw": "pas dans l'unité de gestion de la faune de Fort-à-la-Corne, qui a son propre tirage",
    "not in the Fort à la Corne wildlife management unit": "pas dans l'unité de gestion de la faune de Fort-à-la-Corne",
    "only north of Highway 3": "seulement au nord de la route 3", Spring: "Printemps", Fall: "Automne" };
  var HSK_P = "(?:" + Object.keys(HSK_W).sort(function (a, b) { return b.length - a.length; }).map(function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + "|daily limit \\d+)";
  function hskOne(x) { var n = /^daily limit (\d+)$/.exec(x); return HSK_W[x] || (n ? "limite quotidienne de " + n[1] : x); }
  function hskAll(s) { return s.split("; ").map(hskOne).join("; "); }
  R.push([new RegExp("^" + HSK_P + "(?:; " + HSK_P + ")*$"), function (m) { return hskAll(m); }]);
  // A season line with notes and no season name: "one wolf, Oct 15 - Mar 15", "daily limit 8, Sept 15 - Dec 31".
  R.push([new RegExp("^(" + HSK_P + "(?:; " + HSK_P + ")*), (" + MONRE + " \\d.*)$"), function (m, a, d) { return hskAll(a) + ", " + dt(d); }]);
  R.push([new RegExp("^(" + HSK_P + "(?:; " + HSK_P + ")*), Closed$"), function (m, a) { return hskAll(a) + ", fermé"; }]);
