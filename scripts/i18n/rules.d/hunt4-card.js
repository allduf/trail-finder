  // Fable Hunting bug hunt pass 4 (Friday burn 2026-12-25): the Hunting spot card's French leftovers.
  // The wind line states the wind's drift only (no "approach from" line: facts, no advice on how to move).
  R.unshift([/^Your scent drifts ([NSEW]{1,3}) \(the orange cone\)\.$/, function (m, a) { return "Votre odeur dérive vers le " + a.replace(/W/g, "O") + " (le cône orange)."; }]);
  // Draw rows: "1 tag · 13 applied", "drawn from 1 pt (95%)".
  R.unshift([/^1 tag · (\d+) applied$/, function (m, n) { return "1 étiquette · " + n + (n === "1" ? " demande" : " demandes"); }]);
  R.unshift([/^drawn from 1 pt(?: \((\d+)%\))?$/, function (m, c) { return "tiré dès 1 pt" + (c ? " (" + c + "\u00a0%)" : ""); }]);
  // The harvest fold's summary: "Harvest in MU 3-32: mule deer 30%, black bear 38% success" (the species stayed English).
  R.unshift([/^Harvest in (.+): (.+) success$/, function (m, z, l) {
    return "Récolte en " + z + " : succès " + l.split(", ").map(function (x) {
      var h4p = /^(.+) (\d+)%$/.exec(x); if (!h4p) return x;
      var h4n = h4p[1].charAt(0).toUpperCase() + h4p[1].slice(1), h4f = tw(h4n);
      return (h4f === h4n ? h4p[1] : (h4f.charAt(0).toLowerCase() + h4f.slice(1))) + " " + h4p[2] + "\u00a0%";
    }).join(", ");
  }]);
  // Minor feeding times: "· minor 10 h 25 to 11 h 25, 18 h 40 to 19 h 40".
  R.unshift([/^· minor (.+)$/, function (m, t) { return "· mineures " + t.replace(/ to /g, " à "); }]);
  // A season row that starts with a number ("4 Point Bucks, Sept 1 - Sept 9"): its dates stayed English.
  R.push([new RegExp("^(\\d[^:]*?), (" + MONRE + " \\d.*)$"), function (m, a, d) { return tt(a) + ", " + dt(d); }]);
  // Dates joined by a dash ("Sept 10 – Dec 10").
  R.push([new RegExp("^" + MONRE + " \\d{1,2} – " + MONRE + " \\d{1,2}$"), function (m) { return dt(m.replace(" – ", " - ")); }]);
  // Two seasons on one draw row ("Rifle: Nov 1 - Nov 30; Archery only: Sept 1 - Oct 31"): only the first was read.
  R.unshift([new RegExp("^[^:;]+: " + MONRE + " \\d[^;]*(?:; [^:;]+: " + MONRE + " \\d[^;]*)+$"), function (m) { return m.split("; ").map(function (x) { return tt(x); }).join("; "); }]);
  // A place's kind with its name, and the land row naming the kind ("Wildlife reserve (Quebec): Réserve faunique des
  // Laurentides", "Land: public (Wildlife reserve (Quebec))"): only kinds the word list has.
  var H4KIND = "(Wilderness area \\(Alberta\\)|Military land \\(Alberta\\)|Provincial recreation area \\(Alberta\\)|Wildland park \\(Alberta\\)|Natural area \\(Alberta\\)|Heritage rangeland \\(Alberta\\)|Wildlife management area|First Nation reserve|Metis settlement|Town or city|Motor vehicle closure|Green Area \\(Alberta public forest\\)|Provincial forest \\(Manitoba\\)|Quebec national park|Hunting not allowed|Wildlife refuge or preserve|Crown game preserve \\(Ontario\\)|Closed to hunting \\(Manitoba\\)|Migratory bird sanctuary|National wildlife area|ZEC \\(controlled harvesting zone\\)|Wildlife reserve \\(Quebec\\)|Outfitter with exclusive rights|Community wildlife area \\(Quebec\\)|Conservation reserve \\(Ontario\\)|Conservation area|Wilderness area|Provincial pasture \\(Saskatchewan\\)|Road corridor game preserve \\(Saskatchewan\\))";
  R.push([new RegExp("^" + H4KIND + ": (.+)$"), function (m, k, n) { return tw(k) + " : " + n; }]);
  R.unshift([/^Land: public \((.+)\)$/, function (m, k) { return "Terre : publique (" + tw(k) + ")"; }]);
  // A unit the season file lists nothing for.
  R.push([/^The app has no season dates on file for (.+): any seasons there are in the$/, function (m, z) { return "L'appli n'a aucune date de saison en dossier pour " + z.replace(/^zone /, "la zone ").replace(/^(WMU|MU|GHA|WMZ|GMS) /, function (x) { return "l'unité " + x; }) + " : les saisons qui s'y tiennent, s'il y en a, sont dans le document"; }]);
