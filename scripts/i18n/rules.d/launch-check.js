  // Full French check before launch (2026-12-18). Helpers are named lc* so they never clash.
  // A clock as lifts.js and others write it ("9:30am", "4pm", "9:30 a.m.") -> "9 h 30", "16 h".
  function lcClk(s) {
    return String(s).replace(/(\d{1,2})(?::(\d\d))?\s?([ap])\.?\s?m\.?/gi, function (x, h, mi, ap) { return ((+h % 12) + (ap.toLowerCase() === "p" ? 12 : 0)) + " h" + (mi && mi !== "00" ? " " + mi : ""); });
  }
  function lcNum(s) { return String(s).replace(/(\d),(\d{3})/g, "$1 $2"); }
  // Rules that a general rule in rules.js would catch first go in front (R.unshift).
  // Skiing bug hunt 2026-12-18: BC snowmobile closures read "1er nov. au 30 avr. every year." (rules.js's date range
  // rule took the text before rules.d/sled-closures-bc.js could).
  R.unshift([/^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}) to (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}) every year\.?$/, function (m, a, b, c, d) {
    var M = { Jan: "janvier", Feb: "février", Mar: "mars", Apr: "avril", May: "mai", Jun: "juin", Jul: "juillet", Aug: "août", Sep: "septembre", Oct: "octobre", Nov: "novembre", Dec: "décembre" };
    return "du " + (b === "1" ? "1er" : b) + " " + M[a] + " au " + (d === "1" ? "1er" : d) + " " + M[c] + ", chaque année.";
  }]);
  // ... and heights with a comma for thousands ("1,330 m") read as decimals in French: "1 330 m".
  R.unshift([/^Freezing level now about ([\d,\s]+) m, up to ([\d,\s]+) m in the next day\.$/, function (m, a, b) { return "Isotherme 0 °C vers " + lcNum(a) + " m en ce moment, jusqu'à " + lcNum(b) + " m d'ici demain."; }]);
  R.unshift([/^Avalanche weather at ([\d,\s]+) m$/, function (m, a) { return "Météo avalanche à " + lcNum(a) + " m"; }]);

  // Bike parks card (bikeparks.js): "18 pay-to-ride trails mapped".
  R.push([/^(\d[\d\s,]*) pay-to-ride trails? mapped$/, function (m, n) { return n.trim() === "1" ? "1 sentier payant cartographié" : lcNum(n.trim()) + " sentiers payants cartographiés"; }]);
  // Hunting town card (hunting.js): "Find Kamloops's firearm bylaw".
  R.push([/^Find (.+)'s firearm bylaw$/, "Trouver le règlement sur les armes à feu de $1"]);
  // Point info weather days (point-info.js): "Wind 10, gusts 41 km/h", "Wind 5 km/h".
  R.push([/^Wind (\d+), gusts (\d+) km\/h$/, "Vent $1, rafales $2 km/h"]);
  R.push([/^Wind (\d+) km\/h$/, "Vent $1 km/h"]);
  // ... and its note, cut in two by the Open-Meteo link.
  R.push([/^High \/ low, forecast for this point(?: at about ([\d\s,.\u00a0\u202f]+) m above sea level)?, from$/, function (m, e) { return "Max. / min., prévision pour ce point" + (e ? " à environ " + lcNum(e.trim()) + " m d'altitude" : "") + ", selon"; }]);
  // A spot you picked on the map (ski-points.js): "At 50.68004, -120.33995".
  R.push([/^At (-?\d+\.\d+), (-?\d+\.\d+)$/, "À $1, $2"]);
  // Fishing ecological reserves (fishing.js): "No fishing: Mcqueen Creek".
  R.push([/^No fishing: (.+)$/, "Pêche interdite : $1"]);
  // Slackcountry links and rows (slackcountry.js).
  R.push([/^Avalanche Canada forecast at (.+?)( ↗)?$/, function (m, p, a) { return "Prévision d'Avalanche Canada à " + p + (a || ""); }]);
  R.push([/^([\d\s,.\u00a0\u202f]+) m down$/, function (m, n) { return lcNum(n.trim()) + " m de descente"; }]);
  R.push([/^faces (north|north-east|east|south-east|south|south-west|west|north-west)$/, function (m, d) {
    return "orientée " + { north: "au nord", "north-east": "au nord-est", east: "à l'est", "south-east": "au sud-est", south: "au sud", "south-west": "au sud-ouest", west: "à l'ouest", "north-west": "au nord-ouest" }[d];
  }]);
  // Park names on the map (title on hover): "Parks Canada: Kluane National Park and Reserve".
  R.push([/^Parks Canada: (.+)$/, "Parcs Canada : $1"]);
  // Webcams on highways (data/webcams.json names): Québec's autoroutes keep their French word, other highways are "Route".
  var LC_A = { 5: 1, 10: 1, 15: 1, 50: 1, 55: 1, 73: 1, 400: 1 };
  function lcRoad(s) {
    return s.replace(/^Alaska Highway\b/, "Route de l'Alaska").replace(/^Highway (\d+)/, function (x, n) { return (LC_A[n] ? "Autoroute " : "Route ") + n; })
      .replace(/ at Highway (\d+)/, " à la route $1").replace(/\(southward\)/g, "(direction sud)").replace(/\(westward\)/g, "(direction ouest)").replace(/\(eastward\)/g, "(direction est)")
      .replace(/\(northward\)/g, "(direction nord)").replace(/ at exit (\d+)/, " à la sortie $1").replace(/ at kilom[eè]tre (\d+)/, " au kilomètre $1").replace(/ at km (\d+)/, " au km $1")
      .replace(/ at (.+?) rest area/, " à la halte routière $1").replace(/ at (.+?) border crossing/, " au poste frontalier de $1")
      .replace(/, east of /, ", à l'est de ").replace(/, north of /, ", au nord de ").replace(/, between (.+) and (.+)$/, ", entre $1 et $2")
      .replace(/ near /, " près de ").replace(/ at (rue|route) /, " à la $1 ").replace(/ at (pont|boulevard|boul\.|chemin|Chemin|Rang) /, function (x, w) { return " au " + w.toLowerCase() + " "; })
      .replace(/, entre route /, ", entre la route ").replace(/ at /, " à ").replace(/ in /, " à ").replace(/\((.+?) sector\)/, "(secteur $1)").replace(/\((Hull|Gatineau) side\)/, "(côté $1)");
  }
  R.push([/^(?:Alaska Highway|Highway \d+|Route \d+|Route du \S+)(?: \((?:south|west|east|north)ward\))?(?: at |, east of |, north of |, between | near ).+$/, function (m) { return lcRoad(m); }]);
  // Lift card (lifts.js): its kind and seats ("4 seats, high-speed, bubble"), hours ("9:30am – 4:00pm", "9am to 5pm,
  // last ride down 4:30pm") and where the gondola's status comes from.
  R.push([/^(?:(\d+) seats|(\d+)-person cabins)((?:, (?:high-speed|bubble|heated))*)$/, function (m, s, c, rest) {
    var W = { "high-speed": "débrayable", bubble: "avec bulle", heated: "chauffé" };
    return (s ? s + " places" : "cabines de " + c + " personnes") + rest.split(", ").slice(1).map(function (w) { return ", " + W[w]; }).join("");
  }]);
  R.push([/^(?:high-speed|bubble|heated)(?:, (?:high-speed|bubble|heated))*$/, function (m) { return m.replace("high-speed", "débrayable").replace("bubble", "avec bulle").replace("heated", "chauffé"); }]);
  R.push([/^(\d{1,2}(?::\d\d)?\s?[ap]\.?\s?m\.?|\?) (–|to) (\d{1,2}(?::\d\d)?\s?[ap]\.?\s?m\.?|\?)(?:, last ride down (\d{1,2}(?::\d\d)?\s?[ap]\.?\s?m\.?))?$/i, function (m, a, sep, b, d) {
    return lcClk(a) + (sep === "to" ? " à " : " – ") + lcClk(b) + (d ? ", dernière descente " + lcClk(d) : "");
  }]);
  R.push([/^From the gondola's own page(?:, updated (.+))?\.$/, function (m, ago) { return "Selon la page de la télécabine" + (ago ? ", mise à jour " + tt(ago) : "") + "."; }]);
  // The lift card's "Ride" row is the ride's length in time (elsewhere "Ride" is a bike ride: "Rouler").
  AMB.Ride = [["dialog.lf-dlg dt", "Durée du trajet"]];
  // A lift's line on the map, on hover (lifts.js): "Whistler Village Gondola Lower: Closed", "...: Open, 5 min wait". An
  // unnamed lift is its kind ("Chairlift"), which takes its French too; the status words fit any noun (code review).
  R.push([/^(.+): (Open|Standby \/ on hold|Closed|Opens later today|Status not given|No live status)(?:, (\d+) min wait)?$/, function (m, n, s, w) {
    return tt(n) + " : " + { Open: "En service", "Standby / on hold": "En attente / arrêt temporaire", Closed: "Hors service", "Opens later today": "Ouverture plus tard aujourd'hui", "Status not given": "État non fourni", "No live status": "Aucun état en direct" }[s] + (w ? ", " + w + " min d'attente" : "");
  }]);
  // Map credits pieces (map3d.js), split by their links: "| Winter: Copernicus Sentinel-2 data 2025-2026 (ESA) | Snow cover:".
  R.push([/^(\|\s)?Winter: Copernicus Sentinel-2 data ([\d-]+) \(ESA\)( \| Snow cover:)?$/, function (m, a, y, s) { return (a || "") + "Hiver : données Copernicus Sentinel-2 " + y + " (ESA)" + (s ? " | Couverture de neige :" : ""); }]);
  R.push([/^(.*\|\s)?Trails ©$/, function (m, a) { return (a || "") + "Sentiers ©"; }]);
  R.push([/^Snow cover:$/, "Couverture de neige :"]);
