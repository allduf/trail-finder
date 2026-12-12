  // First answer card (first-win.js, simpler first minutes 2026-12-12): the source line with its time ("6:30 p.m.",
  // "Fri 11:00 p.m.", "today 4:00 p.m.") on a 24-hour clock, as French times read ("18 h 30").
  var FW_T = "((?:today|Sun|Mon|Tue|Wed|Thu|Fri|Sat) )?(\\d{1,2}):(\\d\\d) ([ap])\\.m\\.";
  function fwT(d, h, mi, ap) {
    var D = { "today ": "aujourd'hui ", "Sun ": "dim. ", "Mon ": "lun. ", "Tue ": "mar. ", "Wed ": "mer. ", "Thu ": "jeu. ", "Fri ": "ven. ", "Sat ": "sam. " };
    return (d ? D[d] + "à " : "à ") + ((+h % 12) + (ap === "p" ? 12 : 0)) + " h " + mi;
  }
  // The forecaster's own name (Avalanche Canada, Japan Avalanche Network, Avalanche Québec...) and area, as given.
  R.push([new RegExp("^([^,]+), (.+?), issued " + FW_T + "( \\(saved copy: a newer one may be out\\))?$"), function (m, w, a, d, h, mi, ap, old) {
    return w + ", " + a + ", publié " + fwT(d, h, mi, ap) + (old ? " (copie enregistrée : une plus récente peut être parue)" : ""); }]);
  R.push([new RegExp("^Open-Meteo soil and snow models, an estimate, checked " + FW_T + "$"), function (m, d, h, mi, ap) { return "Modèles de sol et de neige d'Open-Meteo, une estimation, vérifié " + fwT(d, h, mi, ap); }]);
  R.push([new RegExp("^Snow and trail condition: weather models, an estimate, checked " + FW_T + "; closures from the parks' feeds$"), function (m, d, h, mi, ap) { return "Neige et état du sentier : modèles météo, une estimation, vérifié " + fwT(d, h, mi, ap) + "; fermetures selon les avis des parcs"; }]);
  R.push([new RegExp("^Weather models \\(GEM, ECMWF, GFS\\), an estimate, checked " + FW_T + "$"), function (m, d, h, mi, ap) { return "Modèles météo (GEM, ECMWF, GFS), une estimation, vérifié " + fwT(d, h, mi, ap); }]);
