  // Skiing's This spot card: when the visibility was read (winter.js spotVis).
  R.push([/^\(Open-Meteo, read (.+)\)\.$/, function (m, t) { return "(Open-Meteo, lu " + (/^\d{1,2}(?: h|:)/.test(t) ? "à " : "le ") + t + ")."; }]);
