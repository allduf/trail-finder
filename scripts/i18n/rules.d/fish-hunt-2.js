  // Fishing bug hunt 2 (2026-12-25): a day with no sunrise or sunset, and a limit that has conditions.
  R.unshift([/^(Sun up all day|No sunrise today)( ·)?$/, function (m, a, d) { return (a === "Sun up all day" ? "Soleil levé toute la journée" : "Pas de lever du soleil aujourd'hui") + (d || ""); }]);
  R.unshift([/^(no sunrise|\d{1,2} h \d{2})(–| · )(no sunset|\d{1,2} h \d{2})( ·)?$/, function (m, a, s, b, d) { return (a === "no sunrise" ? "pas de lever du soleil" : a) + s + (b === "no sunset" ? "pas de coucher du soleil" : b) + (d || ""); }]);
  R.unshift([/^(.+): (\d+) a day, with conditions$/, function (m, sp, n) { return tt(sp) + " : " + n + " par jour, sous conditions"; }]);
