  // French for launch, batch 3 (2026-12-15): Skiing's tiles, avalanche check, planner and spot cards. Ratings and bands in
  // Avalanche Canada's own French words (Faible, Modéré, Considérable, Élevé, Extrême; Alpin, Limite forestière, Sous la limite forestière).
  var S3 = (function () {
    var RATE = { Low: "Faible", Moderate: "Modéré", Considerable: "Considérable", High: "Élevé", Extreme: "Extrême" };
    var IB = { "in the alpine": "en alpin", "in the treeline": "à la limite forestière", "below treeline": "sous la limite forestière" };
    var BN = { alpine: "alpin", treeline: "limite forestière", "below treeline": "sous la limite forestière" };
    var BNC = { Alpine: "Alpin", Treeline: "Limite forestière", "Below treeline": "Sous la limite forestière" };
    var ASP = { north: "nord", northeast: "nord-est", east: "est", southeast: "sud-est", south: "sud", southwest: "sud-ouest", west: "ouest", northwest: "nord-ouest" };
    var TER = { Simple: "simple", Challenging: "exigeant", Complex: "complexe" };
    var nb = function (x) { return String(x).replace(/(\d),(\d{3})/g, "$1 $2"); };
    var hr = function (x) { return x.replace(/(\d+) ([ap])(?:m\b|\.m\.?)/gi, function (q, n, a) { return (+n % 12 + (a.toLowerCase() === "p" ? 12 : 0)) + " h"; }); };
    var span = function (w) { return w === "all day" ? "toute la journée" : w === "part of the day" ? "une partie de la journée" : "de " + hr(w).replace(" to ", " à "); };
    var c8 = function (x) { return x.replace(/W/g, "O"); };
    var who = function (w) { return w === "Parks Canada" ? "Parcs Canada" : /Japan/.test(w) ? (/^[Tt]he /.test(w) ? "le Japan Avalanche Network" : "Japan Avalanche Network") : w; };
    var whose = function (w) { return /Japan/.test(w) ? "du Japan Avalanche Network" : w === "today's" ? "du jour" : w === "the forecast's" ? "de la prévision" : avOf(w); };
    var WD = { Mon: "lun.", Tue: "mar.", Wed: "mer.", Thu: "jeu.", Fri: "ven.", Sat: "sam.", Sun: "dim." };
    var day = function (d) { return WD[d] || tt(d); };
    var de = function (x) { return x === "Start" ? "du départ" : x === "End" ? "de l'arrivée" : x.replace(/^Point/, "du point"); };
    var au = function (x) { return x === "Start" ? "au départ" : x === "End" ? "à l'arrivée" : x.replace(/^Point/, "au point"); };
    var gw = function (s) { return s.split(", ").map(function (p) { var m = /^(alpine|treeline|below treeline): (.+)$/.exec(p); return m ? BN[m[1]] + " : " + tt(m[2]) : tt(p); }).join(", "); };
    return { de: de, au: au, RATE: RATE, IB: IB, BN: BN, BNC: BNC, ASP: ASP, TER: TER, nb: nb, hr: hr, span: span, c8: c8, who: who, whose: whose, day: day, gw: gw };
  })();
  // Conditions tiles on a tour card
  R.push([/^Height profile: from (.+) up to (.+) over (.+)$/, function (m, a, b, c) { return "Profil d'altitude : de " + S3.nb(a) + " à " + S3.nb(b) + " sur " + c; }]);
  R.push([/^at the top \((.+)\) \/ bottom$/, function (m, h) { return "au sommet (" + S3.nb(h) + ") / en bas"; }]);
  R.push([/^(Light wind|Breezy|Windy|Very windy): (\S+ (?:km\/h|mph)) ([NESW]{1,2}), gusts (\d+)$/, function (m, w, s, d, g) { return { "Light wind": "Vent faible", Breezy: "Brise", Windy: "Venteux", "Very windy": "Très venteux" }[w] + " : " + s + " " + S3.c8(d) + ", rafales " + g; }]);
  R.push([/^(\S+ (?:cm|in|mm)) of (snow up high|rain at the top|rain low down)$/, function (m, n, w) { return n + " " + { "snow up high": "de neige en altitude", "rain at the top": "de pluie au sommet", "rain low down": "de pluie en bas" }[w]; }]);
  R.push([/^Likely (clear at the top|over a cloud sea) (all day|\d+ [ap]\.?m\.? to \d+ [ap]\.?m\.?)(, cloud lower down)?\.$/, function (m, w, s, c) { return "Probablement " + (w === "clear at the top" ? "dégagé au sommet" : "au-dessus d'une mer de nuages") + " " + S3.span(s) + (c ? ", nuages plus bas" : "") + "."; }]);
  R.push([/^Under the clouds (part of the day|\d+ [ap]\.?m\.? to \d+ [ap]\.?m\.?): bumps and drops are hard to see\.$/, function (m, s) { return "Sous les nuages " + S3.span(s) + " : les bosses et les creux sont difficiles à voir."; }]);
  R.push([/^(\d+ [ap]\.?m\.? to \d+ [ap]\.?m\.?) at the top$/, function (m, s) { return S3.span(s) + " au sommet"; }]);
  R.push([/^Fresh powder: (\S+ (?:cm|in)) since it last thawed$/, "Poudreuse fraîche : $1 depuis le dernier dégel"]);
  R.push([/^(.+); wet or crusty low down$/, function (m, s) { return tt(s) + "; mouillée ou croûtée plus bas"; }]);
  R.push([/^(\S+ (?:cm|in)) (new|that day|in 3 days|in the 3 days before|more in the next day)$/, function (m, n, w) { return n + " " + { "new": "de neige fraîche", "that day": "ce jour-là", "in 3 days": "en 3 jours", "in the 3 days before": "dans les 3 jours avant", "more in the next day": "de plus dans la prochaine journée" }[w]; }]);
  R.push([/^last 24 h at the top, (\S+ (?:cm|in)) in 3 days$/, "dernières 24 h au sommet, $1 en 3 jours"]);
  R.push([/^Station (.+), (\d{1,3}(?:[, ]\d{3})*(?:\.\d+)? (?:m|ft)): (.+) \((.+) in 24 h\)$/, function (m, n, e, d, p) { return "Station " + n + ", " + S3.nb(e) + " : " + d + " (" + p + " en 24 h)"; }]);
  R.push([/^(.+), 8 a\.?m\.? to 4 p\.?m\.? Model forecasts \(Open-Meteo\) and (Avalanche Canada|Avalanche Québec|Parks Canada|Kananaskis|the Japan Avalanche Network); the snow surface is a guess from the last 3 days' weather\. Tap a box for the details\.$/, function (m, d, w) {
    return S3.day(d) + ", de 8 h à 16 h. Prévisions des modèles (Open-Meteo) et " + S3.who(w) + "; l'état de la surface de la neige est une supposition d'après la météo des 3 derniers jours. Touchez une case pour les détails."; }]);
  R.unshift([/^Rain on snow: about (\S+ (?:mm|in)) of rain at (.+)\. Wet slides get more likely, and a crust can form after\.?$/, function (m, r, h) { return "Pluie sur la neige : environ " + r + " de pluie à " + S3.nb(h) + ". Les coulées humides deviennent plus probables, et une croûte peut se former ensuite."; }]);
  R.push([/^(\d[\d,]*) ha: mapped as an area \(a bowl or zone\), not a line to follow$/, function (m, n) { return S3.nb(n) + " ha : cartographié comme une zone (une cuvette ou un secteur), pas une ligne à suivre"; }]);
  R.push([/^(Alpine|Treeline|Below treeline) ([\d.]+ (?:km|mi))$/, function (m, b, d) { return S3.BNC[b] + " " + d; }]);
  R.push([/^(alpine|treeline) ~(.+)$/, function (m, b, h) { return S3.BN[b] + " ~" + S3.nb(h); }]);
  R.push([/^([\d.]+ (?:km|mi)) of the route$/, "$1 du trajet"]);
  // Riders' reports on the avalanche card
  R.push([/^Reported by riders within (\S+ (?:km|mi)), last (\d+) days$/, "Signalé par des usagers à moins de $1, $2 derniers jours"]);
  R.push([/^, (\d+) reports? in all\.$/, function (m, n) { return ", " + n + (n === "1" ? " rapport" : " rapports") + " en tout."; }]);
  R.push([/^…and (\d+) more on$/, "…et $1 autres sur"]);
  // Avalanche check on a tour
  R.push([/^official ATES rating from$/, "classe ATES officielle, source :"]);
  // Planned tour
  R.push([/^Steepest (\d+)° ·$/, "Le plus raide : $1° ·"]);
  R.push([/^(?:Steepest (\d+)° · )?(?:([\d.]+ (?:km|mi)) on 30°\+ slopes|(only short bits on 30°\+ slopes)|(no 30°\+ slopes under it on the terrain map))$/, function (m, s, d, o, n) {
    return (s ? "Le plus raide : " + s + "° · " : "") + (d ? d + " sur des pentes de 30° et plus" : o ? "seulement de courts passages sur des pentes de 30° et plus" : "aucune pente de 30° et plus dessous sur la carte du terrain"); }]);
  R.push([/^from another spot on (.+), (\S+ (?:km|mi)) from A's start$/, "depuis un autre endroit sur $1, à $2 du départ de A"]);
  R.push([/^(.+?) to (.+?) is (\S+ (?:km|mi)) in a straight line:$/, function (m, a, b, d) { var f = S3.de(a); return f.charAt(0).toUpperCase() + f.slice(1) + " " + S3.au(b) + " : " + d + " en ligne droite :"; }]);
  R.push([/^too far for one ski tour \((\S+ (?:km|mi)) at most between two points\)\. Put your points closer, or tap points along the way you want to go\.$/, "trop loin pour une seule sortie de ski (" + "$1 au plus entre deux points). Rapprochez vos points, ou touchez des points le long du chemin que vous voulez suivre."]);
  R.unshift([/^Keeps off (today's|the forecast's) problem aspects where it can: (.+?)\.( Still (.+) on them\.)?$/, function (m, w, p, s, h) {
    var ps = p.split("; ").map(function (x) {
      return x.replace(/\(([^()]+)\)$/, function (q, n) { return "(" + tt(n) + ")"; })
        .replace(/([NESW]+(?: [NESW]+)*) (in the (?:alpine|treeline|below treeline)(?:, (?:alpine|treeline|below treeline))+|in the alpine|in the treeline|below treeline)/g, function (q, a, b) {
          return S3.c8(a) + " " + (S3.IB[b] || b.slice(7).split(", ").map(function (y) { return S3.IB[(y === "below treeline" ? "" : "in the ") + y]; }).join(", ")); }); });
    return "Évite les orientations des problèmes d'avalanche " + S3.whose(w) + " quand c'est possible : " + ps.join("; ") + "." + (s ? " Encore " + S3.nb(h) + " sur celles-ci." : ""); }]);
  R.push([/^(.+) on slopes up to (\d+)°$/, function (m, d, s) { return S3.nb(d) + " sur des pentes jusqu'à " + s + "°"; }]);
  R.push([/^, (north|northeast|east|southeast|south|southwest|west|northwest)-facing \((alpine|treeline|below treeline)\)[.,]?$/, function (m, a, b) { return ", orientée " + S3.ASP[a] + " (" + S3.BN[b] + ")" + (/[.,]$/.test(m) ? m.slice(-1) : ""); }]);
  R.push([/^ ?\((alpine|treeline|below treeline)\)\.?$/, function (m, b) { return "(" + S3.BN[b] + ")" + (/\.$/.test(m) ? "." : ""); }]);
  R.push([/^(, )?on an aspect in (today's|the forecast's) avalanche problems$/, function (m, c, w) { return (c || "") + "sur une orientation des problèmes d'avalanche " + S3.whose(w); }]);
  R.unshift([/^(\d+) spots?$/, function (m, n) { return n + (n === "1" ? " endroit" : " endroits"); }]);
  R.push([/^(.+) is in your tour, from (.+) to (.+)\.$/, function (m, n, a, b) { return n + " est dans votre sortie, " + S3.de(a) + " " + S3.au(b) + "."; }]);
  // Spot card (a tap on a slope)
  R.push([/^this slope faces (north|northeast|east|southeast|south|southwest|west|northwest), downwind of the (\S+ (?:km\/h|mph)) wind with snow to move\. Wind slabs may have formed \(weather model estimate\)\.$/, function (m, a, s) {
    return "cette pente est orientée " + S3.ASP[a] + ", sous le vent (vent de " + s + ") avec de la neige à déplacer. Des plaques à vent ont pu se former (estimation d'un modèle météo)."; }]);
  R.push([/^Avalanche danger: (.+)$/, "Danger d'avalanche : $1"]);
  R.unshift([/^Avalanche: (Low|Moderate|Considerable|High|Extreme)$/, function (m, w) { return "Avalanche : " + S3.RATE[w]; }]);
  // Lists, route facts, sources, clubs and snow stations
  var wh3 = function (x) { var m = /^(\d+) days ago$/.exec(x); return x === "today" ? "aujourd'hui" : x === "yesterday" ? "hier" : m ? "il y a " + m[1] + " jours" : dt(x); };
  R.push([/^rated (\S+)$/, "cotation $1"]);
  R.push([/^sleeps (\d+)$/, function (m, n) { return n + (n === "1" ? " place pour dormir" : " places pour dormir"); }]);
  R.push([/^A (.+) classic$/, function (m, w) { return "Un classique " + (w === "Western Canada" ? "de l'Ouest canadien" : w === "Whistler" ? "de Whistler" : "(" + w + ")"); }]);
  R.push([/^by (.+) \($/, "par $1 ("]);
  R.push([/^, CC BY-SA 4\.0\): full guide, photos and topo map there$/, ", CC BY-SA 4.0) : guide complet, photos et carte topographique sur leur site"]);
  R.push([/^Whistler Blackcomb's own backcountry access map:$/, "Carte d'accès à l'arrière-pays de Whistler Blackcomb :"]);
  R.push([/^; the line follows trails on$/, "; le tracé suit des sentiers sur"]);
  R.push([/^\((.+), (\S+ (?:km|mi)) away\): grooming report and trail pass$/, "($1, à $2) : rapport de damage et droit d'accès aux sentiers"]);
  R.push([/^Grooming report(?: dated (.+?))?, read (.+?)(?:, last changed (.+))?$/, function (m, d, r, c) { return "Rapport de damage" + (d ? " du " + dt(d) : "") + ", lu " + wh3(r) + (c ? ", modifié " + wh3(c) : ""); }]);
  R.push([/^Snow station at (\d{1,3}(?:[, ]\d{3})*(?:\.\d+)? (?:m|ft))$/, function (m, h) { return "Station de neige à " + S3.nb(h); }]);
  R.push([/^read (today|yesterday|\d+ days ago|.*\d{4})$/, function (m, d) { return "lu " + wh3(d); }]);
  R.unshift([/^last reading (.+): the figures are from then$/, function (m, d) { return "dernière lecture " + wh3(d) + " : les valeurs datent de ce moment"; }]);
  R.push([/^(?:Last 24 h: low (.+?), high (.+?)\. )?(?:Water in the snow: (.+?)\. )?Measured by (Environment Canada, at the station \(often a valley or airport, not the mountain\)|Quebec's climate network \(Ministère de l'Environnement\), at the station|BC's River Forecast Centre)\. The snow on the slopes around can be quite different\.$/, function (m, lo, hi, w, by) {
    return (lo ? "Dernières 24 h : min. " + lo + ", max. " + hi + ". " : "") + (w ? "Eau dans la neige : " + w + ". " : "") + "Mesuré par " + ({
      "BC's River Forecast Centre": "le River Forecast Centre de la Colombie-Britannique",
      "Quebec's climate network (Ministère de l'Environnement), at the station": "le réseau climatologique du Québec (ministère de l'Environnement), à la station"
    }[by] || "Environnement Canada, à la station (souvent dans une vallée ou un aéroport, pas sur la montagne)") + ". La neige sur les pentes autour peut être bien différente."; }]);
  R.push([/^under (\d+)°$/, "moins de $1°"]);
  R.unshift([/^Avalanche weather at (.+)$/, function (m, h) { return "Météo avalanche à " + S3.nb(h); }]);
  // Cabin trip (cabin-trip.js)
  R.push([/^Book the cabin for (\d+) people\.$/, function (m, n) { return "Réservez le refuge pour " + n + (n === "1" ? " personne." : " personnes."); }]);
  R.push([/^Way in to (.+)$/, "Accès à $1"]);
  R.push([/^(.+) is the cabin for this trip\.$/, "$1 est le refuge de ce voyage."]);
  R.push([/^low (-?−?\d+°[CF]?)$/, "min. $1"]);
  R.push([/^Before you go in \((\d+) days\):( no new snow)?(, wind up to (\d+) km\/h\.)?$/, function (m, n, s, w, k) { return "Avant d'entrer (" + n + " jours) :" + (s ? " aucune neige fraîche" : "") + (w ? ", vent jusqu'à " + k + " km/h." : ""); }]);
  R.push([/^, wind up to (\d+) km\/h\.$/, ", vent jusqu'à $1 km/h."]);
  R.unshift([/^(\d+) cm of new snow$/, "$1 cm de neige fraîche"]);
  R.push([/^Sleeping bag rated to (-?−?\d+)°C( \(no heat: inside gets near the outside cold\))?$/, function (m, n, h) { return "Sac de couchage coté pour " + n + " °C" + (h ? " (pas de chauffage : l'intérieur est presque aussi froid que dehors)" : ""); }]);
  R.push([/^Avalanche beacon each, fresh batteries(?: \((\d+)\))?$/, function (m, n) { return "Un DVA chacun, piles neuves" + (n ? " (" + n + ")" : ""); }]);
  R.push([/^Ski crampons: the way in gets to (\d+)°$/, "Couteaux : l'accès atteint $1°"]);
  R.push([/^Cabin fee: (.+)$/, "Frais du refuge : $1"]);
  R.push([/^Run by (.+?)\. Check with them before you go: some cabins need booking or a permit\.$/, "Géré par $1. Vérifiez auprès d'eux avant de partir : certains refuges demandent une réservation ou un permis."]);
  R.push([/^([\d.]+) km of it is on gravel or logging roads$/, function (m, k) { return k.replace(".", ",") + " km sont sur des chemins de gravier ou forestiers"; }]);
  R.unshift([/^Use this cabin for (.+)$/, "Utiliser ce refuge pour $1"]);
  R.unshift([/^(.+?) · (ski in|ski out)$/, function (m, d, w) { return tt(d) + " · " + (w === "ski in" ? "entrée en ski" : "sortie en ski"); }]);
  // Heli and cat skiing (helicat.js), lifts (lifts.js), Rogers Pass (rogers.js)
  var km2 = function (x) { return S3.nb(x); };
  R.push([/^(?:(\d+) tenure areas, )?(\d{1,3}(?:[, ]\d{3})*(?:\.\d+)? km²) in all( \(some still applied for\))?: shaded on the map\. Tap "Show its terrain" to see it\.$/, function (m, n, k, a) {
    return (n ? n + " secteurs de tenure, " : "") + km2(k) + " en tout" + (a ? " (certains encore en demande)" : "") + " : ombré sur la carte. Touchez « Montrer son terrain » pour le voir."; }]);
  R.push([/^(?:(The pin is placed roughly \(the town or lodge area\)\.) )?(?:(Member of HeliCat Canada\.) )?Prices, dates and trips change every season: check the operator's website before you book\.$/, function (m, a, b) {
    return (a ? "L'épingle est placée approximativement (secteur de la ville ou du pavillon). " : "") + (b ? "Membre de HeliCat Canada. " : "") + "Les prix, les dates et les sorties changent chaque saison : vérifiez le site de l'entreprise avant de réserver."; }]);
  R.push([/^Crown land where the province allows a commercial (heli|cat)-skiing operation: about (\d{1,3}(?:[, ]\d{3})*(?:\.\d+)? km²)\.( Granted\.)?$/, function (m, k, a, g) { return "Terre publique où la province permet une entreprise commerciale " + (k === "heli" ? "d'héliski" : "de ski en dameuse") + " : environ " + km2(a) + "." + (g ? " Accordée." : ""); }]);
  R.push([/^A tenure usually doesn't close the area to public skiing, but the operator's helicopters or cats may be working there\. From DataBC Crown land tenures \(file (.+)\)\.$/, "Une tenure ne ferme habituellement pas le secteur au ski public, mais les hélicoptères ou les dameuses de l'entreprise peuvent y être au travail. Source : tenures des terres publiques de DataBC (dossier $1)."]);
  var ago3 = function (x) { var m = /^(\d+) (min|h|days?) ago$/.exec(x); return x === "just now" ? "à l'instant" : m ? "il y a " + m[1] + " " + (m[2] === "min" || m[2] === "h" ? m[2] : m[1] === "1" ? "jour" : "jours") : tt(x); };
  R.push([/^(\d+) h ago$/, "il y a $1 h"]);
  R.push([/^Live for (\d+) resorts$/, "En direct pour $1 stations"]);
  R.push([/^Resort's lift report updated (.+?)(?:, checked (.+?))?\.$/, function (m, a, b) { return "Rapport des remontées de la station mis à jour " + ago3(a) + (b ? ", vérifié " + ago3(b) : "") + "."; }]);
  R.push([/^(.+) lift status ↗$/, "État des remontées de $1 ↗"]);
  R.push([/^Facts from (.+?)'s own pages \(checked (.+?)\)(?:, live status checked (.+?))?\. Gondola line from OpenStreetMap\.$/, function (m, n, d, l) { return "Faits tirés des pages de " + n + " (vérifiées le " + dt(d) + ")" + (l ? ", état en direct vérifié " + ago3(l) : "") + ". Tracé de la télécabine d'OpenStreetMap."; }]);
  R.push([/^Today's open and closed areas aren't on the site yet( \(loading…\))?\. Check$/, function (m, l) { return "Les secteurs ouverts et fermés du jour ne sont pas encore sur le site" + (l ? " (chargement…)" : "") + ". Consultez"; }]);
  R.push([/^ATES class (\d): (Simple|Challenging|Complex)$/, function (m, n, c) { return "Classe ATES " + n + " : " + { Simple: "Simple", Challenging: "Exigeant", Complex: "Complexe" }[c]; }]);
  R.push([/^ATES (\d) (Simple|Challenging|Complex)$/, function (m, n, c) { return "ATES " + n + " " + { Simple: "Simple", Challenging: "Exigeant", Complex: "Complexe" }[c]; }]);
  R.push([/^: (permit needed|closed all winter|open today|closed today)\.$/, function (m, w) { return " : " + tt(w) + "."; }]);
  R.push([/^Parking \((\d+) of (\d+) open\)$/, "Stationnement ($1 sur $2 ouverts)"]);
  R.push([/^\(Parks Canada, “(.+)”\)$/, "(Parcs Canada, « $1 »)"]);
  // Uphill status (uphill.js), Japan advisories, slackcountry lines, sled zones, trail cameras
  R.push([/^The resort's (page|map) didn't answer just now: this is what it (said|showed) (.+)\.$/, function (m, p, w, a) { return (p === "page" ? "La page" : "La carte") + " de la station n'a pas répondu à l'instant : voici ce qu'elle " + (w === "said" ? "disait" : "montrait") + " " + ago3(a) + "."; }]);
  R.push([/^(?:(The pin is placed roughly\.) )?Rules, roads and closures change: check the sources before you go\. This page doesn't replace avalanche training or the day's forecast\.$/, function (m, p) {
    return (p ? "L'épingle est placée approximativement. " : "") + "Les règles, les routes et les fermetures changent : vérifiez les sources avant de partir. Cette page ne remplace pas une formation en avalanche ni la prévision du jour."; }]);
  R.push([/^Worked out from the shape of the ground, like the ATES scale: (.+)\. Forest, cornices and glaciers aren't seen\.$/, function (m, w) {
    return "Calculé d'après la forme du terrain, comme l'échelle ATES : " + (w === "the terrain map" ? "la carte du terrain" : w.split("; ").map(function (x) { return tt(x); }).join("; ")) + ". La forêt, les corniches et les glaciers ne sont pas vus."; }]);
  R.push([/^Back in through: (.+)\.$/, "Retour par : $1."]);
  R.push([/^Reached from (.+) through the (.+?)( gate)?\.$/, function (m, r, g, x) { return "Accès depuis " + r + " par " + (g === "backcountry" && x ? "la barrière hors-piste" : "la barrière " + g) + "."; }]);
  R.push([/^up to (\d+)°$/, "jusqu'à $1°"]);
  R.push([/^Couldn't tell: (the photo AI didn't answer|no connection|.+)\. Try again later\.$/, function (m, w) { return "Impossible de savoir : " + (w === "the photo AI didn't answer" ? "l'IA photo n'a pas répondu" : w === "no connection" ? "pas de connexion" : "le service n'a pas répondu") + ". Réessayez plus tard."; }]);
  R.push([/^Finding you… \(to (.+)\)$/, "Recherche de votre position… (vers $1)"]);
  R.push([/^(\d+) checks?, last (.+?)(?: · (\d+) animals seen)?$/, function (m, n, d, a) { return n + (n === "1" ? " vérification" : " vérifications") + ", dernière : " + dt(d) + (a ? " · " + a + " animaux vus" : ""); }]);
  // Cloud chart words (clouds.js): "The top now: in the clouds. Likely views in daylight (forecast): clear Tue 7 pm to 11 pm; ..."
  R.push([/^(The top|Here|The summit|The lake|The hut) now:$/, function (m, w) { return { "The top": "Le sommet", Here: "Ici", "The summit": "Le sommet", "The lake": "Le lac", "The hut": "Le refuge" }[w] + " maintenant :"; }]);
  R.push([/^Top (\d{1,3}(?:[, ]\d{3})*(?:\.\d+)? (?:m|ft))$/, function (m, h) { return "Sommet " + S3.nb(h); }]);
  R.push([/^Show all (\d+) photos$/, "Afficher les $1 photos"]);
  var views = function (s) {
    return s.replace(/^\. Likely views in daylight \(forecast\): ?/, ". Vues probables de jour (prévision) : ")
      .replace(/\bclear (?=now|Mon|Tue|Wed|Thu|Fri|Sat|Sun)/g, "dégagé ")
      .replace(/\b(now|Mon|Tue|Wed|Thu|Fri|Sat|Sun) (\d+ [ap](?:m\b|\.m\.)) to (\d+ [ap](?:m\b|\.m\.))/gi, function (m, d, a, b) { return (d === "now" ? "maintenant" : S3.day(d)) + " de " + S3.hr(a) + " à " + S3.hr(b); }) + (/p\.m\.$|a\.m\.$/.test(s) ? "." : "");   // the sentence's own period
  };
  R.push([/^(?:\. Likely views in daylight \(forecast\): ?)?(?:; )?(?:clear )?(?:now|Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+ [ap]\.?m\.? to \d+ [ap]\.?m\.?(?:(?:; (?:clear )?(?:now|Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d+ [ap]\.?m\.? to \d+ [ap]\.?m\.?)*)(?:;|\.)?$/i, views]);
  R.push([/^\. Likely views in daylight \(forecast\):$/, ". Vues probables de jour (prévision) :"]);
  R.unshift([/^\. No clear daylight hours (here|at .+) in the forecast for the next 3 days\.$/, function (m, w) { return ". Aucune heure de jour dégagée " + (w === "here" ? "ici" : w === "at the top" ? "au sommet" : "à " + tt(w.slice(3))) + " dans la prévision des 3 prochains jours."; }]);
  R.push([/^Run by (.+?)(\.?)$/, "Géré par $1$2"]);
