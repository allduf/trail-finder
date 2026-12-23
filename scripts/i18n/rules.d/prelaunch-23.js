  // Pre-launch check, crawl of the live site in French on 2026-12-23 (every sport): texts with a number or a date in
  // them that still showed in English. French phones write 1,041 as "1 041" (with a no-break space): the hike card's
  // height lines did not match with it.
  R.push([/^Snow (\d+) cm$/, "Neige $1 cm"]);
  R.push([/^About (\d+) cm of snow likely on the ground here \((.+)\)$/, function (m, n, s) { return "Environ " + n + " cm de neige probablement au sol ici (" + tt(s) + ")"; }]);
  R.push([/^(\d+) photos of this spot\. Drag the ⇆ handle across the map\.$/, "$1 photos de cet endroit. Glissez la poignée ⇆ sur la carte."]);
  R.push([/^(◀ )?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})( \(archive\))?( ▶)?$/, function (m, a, mo, y, ar, b) { return (a || "") + MON[mo] + " " + y + (ar ? " (archives)" : "") + (b || ""); }]);
  R.unshift([/^· up (\d{1,3}(?:[,\s]\d{3})*) (m|ft)( from the low end| from the start)?$/, function (m, u, un, f) { return "· montée " + u.replace(/[,\s]/g, "\u00a0") + " " + (un === "ft" ? "pi" : "m") + (f === " from the low end" ? " depuis le bas" : f ? " depuis le départ" : ""); }]);
  R.unshift([/^\(([\d.,\s]+ (?:km|m|mi|ft)), up (\d{1,3}(?:[,\s]\d{3})*) (m|ft) in all\)$/, function (m, d, u, un) { return "(" + d.replace(/(\d)[,\s](\d{3})/g, "$1\u00a0$2").replace(/\.(\d)/, ",$1").replace(/ ft$/, " pi") + ", montée " + u.replace(/[,\s]/g, "\u00a0") + " " + (un === "ft" ? "pi" : "m") + " en tout)"; }]);
  // Adventure moto, the location message sent to a contact (and shown when it can only be copied).
  R.push([/^(My last known location|My location) \(Trail Finder(, [^)]+)?\): (https:\/\/\S+)$/, function (m, k, t, u) { return (k === "My location" ? "Ma position" : "Ma dernière position connue") + " (Trail Finder" + (t || "") + ") : " + u; }]);
  R.push([/^I may need help: I haven't moved for (\d+) minutes on my moto ride\. (.+)$/, function (m, n, r) { return "J'ai peut-être besoin d'aide : je n'ai pas bougé depuis " + n + " minutes pendant ma sortie à moto. " + tt(r); }]);
