  // MTB bug hunt French hand-off (A4, B5, E6, E7, E8; 2026-12-18). Helpers are named mh* so they never clash.
  // An access point's pin title (index.html, flat map hover and native 3D): "Trailhead: Lost Lake", "Parking: Lot 4".
  // The place's own name after the colon stays as it is.
  var MH_KIND = { "Trailhead": "Départ de sentier", "Parking": "Stationnement", "BC recreation site or trail": "Site ou sentier récréatif de la C.-B.",
    "Drinking water": "Eau potable", "Toilets": "Toilettes", "Bike repair station": "Station de réparation de vélo", "Shelter": "Abri" };
  R.push([/^(Trailhead|Parking|BC recreation site or trail|Drinking water|Toilets|Bike repair station|Shelter): (.+)$/, function (m, k, n) { return MH_KIND[k] + " : " + n.replace(/ \((open|closed)\)/g, function (x, o) { return o === "open" ? " (ouvert)" : " (fermé)"; }); }]);
  var MH_NOTE = {
    "Harper Mountain's dedicated uphill route (Kamloops)": "L'itinéraire réservé à la montée de Harper Mountain (Kamloops)",
    "Kalamalka Lake Provincial Park's classic climb to The Lookout (Vernon)": "La montée classique vers The Lookout du parc provincial Kalamalka Lake (Vernon)",
    "SORCA calls it the Climb Trail; it was Legacy Climb (Squamish)": "La SORCA l'appelle Climb Trail; c'était Legacy Climb (Squamish)",
    "UROC's ascent-only climbing trail (Cumberland)": "Le sentier de montée seulement de l'UROC (Cumberland)",
    "A Big White bike park descent": "Une descente du parc de vélo de Big White",
    "A Fernie bike park descent": "Une descente du parc de vélo de Fernie",
    "A Gillard descent (Kelowna)": "Une descente de Gillard (Kelowna)",
    "A Gillard descent from the Kettle Valley Railway (Kelowna)": "Une descente de Gillard depuis le Kettle Valley Railway (Kelowna)",
    "A Gillard descent to the parking lot (Kelowna)": "Une descente de Gillard jusqu'au stationnement (Kelowna)",
    "A Kamloops Bike Ranch descent": "Une descente du Kamloops Bike Ranch",
    "A Kicking Horse bike park descent": "Une descente du parc de vélo de Kicking Horse",
    "A Mount Washington bike park descent": "Une descente du parc de vélo de Mount Washington",
    "A Panorama bike park descent": "Une descente du parc de vélo de Panorama",
    "A Revelstoke bike park descent": "Une descente du parc de vélo de Revelstoke",
    "A SilverStar Bike Park descent (no uphill riding on its downhill trails)": "Une descente du SilverStar Bike Park (pas de montée à vélo sur ses sentiers de descente)",
    "A Sun Peaks bike park descent": "Une descente du parc de vélo de Sun Peaks",
    "A Whistler Bike Park descent": "Une descente du Whistler Bike Park",
    "A Whistler Bike Park descent in Creekside, mapped the wrong way round": "Une descente du Whistler Bike Park à Creekside, cartographiée dans le mauvais sens",
    "A WinSport bike park descent (Calgary)": "Une descente du parc de vélo de WinSport (Calgary)",
    "A bike descent (Mount Tzouhalem, North Cowichan)": "Une descente à vélo (mont Tzouhalem, North Cowichan)",
    "A bike-only flow descent (Mount Tzouhalem, North Cowichan)": "Une descente fluide réservée aux vélos (mont Tzouhalem, North Cowichan)",
    "A black descent (Three Blind Mice, Penticton)": "Une descente noire (Three Blind Mice, Penticton)",
    "A black diamond descent (Hartland, Victoria)": "Une descente losange noir (Hartland, Victoria)",
    "A black-rated climb (Hartland, Victoria)": "Une montée cotée noire (Hartland, Victoria)",
    "A climb after Yellow Brick Road (Three Blind Mice, Penticton)": "Une montée après Yellow Brick Road (Three Blind Mice, Penticton)",
    "A climb from Teddy Bear Junction toward Boris (Kelowna)": "Une montée de Teddy Bear Junction vers Boris (Kelowna)",
    "A climb from the Campbell Mountain trailhead (Penticton)": "Une montée depuis le départ de sentier de Campbell Mountain (Penticton)",
    "A climb in the Mount Macpherson trails (Revelstoke)": "Une montée dans les sentiers du mont Macpherson (Revelstoke)",
    "A climb to a lookout (Campbell Mountain, Penticton)": "Une montée vers un belvédère (Campbell Mountain, Penticton)",
    "A climb to the top of Three Blind Mice (Penticton)": "Une montée jusqu'au sommet de Three Blind Mice (Penticton)",
    "A climb toward the top of Switchback (Hartland, Victoria)": "Une montée vers le haut de Switchback (Hartland, Victoria)",
    "A climbing trail (Rockwood Park, Saint John)": "Un sentier de montée (parc Rockwood, Saint John)",
    "The climb of WORCA's Far Out and Flashback adaptive loop (Whistler)": "La montée de la boucle adaptée Far Out et Flashback de WORCA (Whistler)",
    "With Sirloin, a westside climbing route above Stonebridge (Whistler)": "Avec Sirloin, un parcours de montée du côté ouest au-dessus de Stonebridge (Whistler)",
    "With Darwin's, a westside climbing route above Stonebridge (Whistler)": "Avec Darwin's, un parcours de montée du côté ouest au-dessus de Stonebridge (Whistler)",
    "Used as a climb from Perth Road into Alice Lake Park, and also ridden down (Squamish)": "Utilisé comme montée du chemin Perth jusqu'au parc Alice Lake, et aussi roulé en descente (Squamish)",
    "The climb into the Malde Creek trails (Rossland)": "La montée vers les sentiers de Malde Creek (Rossland)",
    "A climb with switchbacks on Knox Mountain (Kelowna)": "Une montée en lacets sur le mont Knox (Kelowna)",
    "A climb to My Crowning Achievement and Upper Ed, with a descent over its last third (Vernon)": "Une montée vers My Crowning Achievement et Upper Ed, avec une descente sur son dernier tiers (Vernon)",
    "With 50 Shades of Green, an uphill-only climbing trail above Alice Lake (Squamish)": "Avec 50 Shades of Green, un sentier de montée seulement au-dessus du lac Alice (Squamish)",
    "A climbing trail on the west side (Whistler)": "Un sentier de montée du côté ouest (Whistler)",
    "An ascending-only trail for bikes, built with the District of North Vancouver (Mount Fromme)": "Un sentier de montée seulement pour les vélos, construit avec le District de North Vancouver (mont Fromme)",
    "A climbing-only trail for bikes from Penny Lane to the Baden Powell trail (Mount Seymour)": "Un sentier de montée seulement pour les vélos, de Penny Lane au sentier Baden Powell (mont Seymour)",
    "With Lone Pine, the climbing route from the base of Iron Mountain (Merritt)": "Avec Lone Pine, le parcours de montée à partir du pied d'Iron Mountain (Merritt)",
    "With Too Much Info, the climbing route from the base of Iron Mountain (Merritt)": "Avec Too Much Info, le parcours de montée à partir du pied d'Iron Mountain (Merritt)",
    "The climbing route to the Moose Mountain trails (Bragg Creek)": "Le parcours de montée vers les sentiers de Moose Mountain (Bragg Creek)",
    "A singletrack climbing trail to the upper descents (Bragg Creek)": "Un sentier étroit de montée vers les descentes du haut (Bragg Creek)",
    "The climb trail on Boulder Mountain (Revelstoke)": "Le sentier de montée de Boulder Mountain (Revelstoke)",
    "A purpose-built climbing trail, one way uphill (Revelstoke)": "Un sentier de montée aménagé, à sens unique vers le haut (Revelstoke)",
    "A climbing trail (Squamish)": "Un sentier de montée (Squamish)",
    "A climbing trail (Whistler)": "Un sentier de montée (Whistler)",
    "A climbing trail (Woolastook, near Fredericton)": "Un sentier de montée (Woolastook, près de Fredericton)",
    "A climbing trail for bikes up to Hidden Valley (Cypress Hills Provincial Park)": "Un sentier de montée pour vélos jusqu'à Hidden Valley (parc provincial Cypress Hills)",
    "A climbing trail on the EPIC 979 route (Cumberland)": "Un sentier de montée sur le parcours EPIC 979 (Cumberland)",
    "A connector ridden either way (Kalamalka Lake Provincial Park)": "Un sentier de liaison roulé dans les deux sens (parc provincial Kalamalka Lake)",
    "A connector to the Cougar Canyon parking lot, ridden either way (Vernon)": "Un sentier de liaison vers le stationnement de Cougar Canyon, roulé dans les deux sens (Vernon)",
    "A dedicated singletrack climb to the top of SilverStar (Vernon)": "Une montée en monotrace réservée jusqu'au sommet de SilverStar (Vernon)",
    "A descent (Kalamalka Lake Provincial Park)": "Une descente (parc provincial Kalamalka Lake)",
    "A descent (Smith Creek, West Kelowna)": "Une descente (Smith Creek, West Kelowna)",
    "A descent after a short climb from Connector (Crawford, Kelowna)": "Une descente après une courte montée depuis Connector (Crawford, Kelowna)",
    "A descent after the Holy Pail climb (Smith Creek, West Kelowna)": "Une descente après la montée Holy Pail (Smith Creek, West Kelowna)",
    "A descent from the Kettle Valley Railway (Crawford, Kelowna)": "Une descente depuis le Kettle Valley Railway (Crawford, Kelowna)",
    "A descent from the top of Mt. Morrisey (Sun Peaks)": "Une descente depuis le sommet du mont Morrisey (Sun Peaks)",
    "A descent into Feel the Love (Smith Creek, West Kelowna)": "Une descente vers Feel the Love (Smith Creek, West Kelowna)",
    "A descent off Feel the Love (Smith Creek, West Kelowna)": "Une descente depuis Feel the Love (Smith Creek, West Kelowna)",
    "A descent to Cosens Bay also used as a climb (Kalamalka Lake Provincial Park)": "Une descente vers Cosens Bay aussi utilisée comme montée (parc provincial Kalamalka Lake)",
    "A descent to the Sovereign Lake sign (Vernon)": "Une descente jusqu'au panneau de Sovereign Lake (Vernon)",
    "A descent toward Roxy Roller (Cartwright Mountain, Summerland)": "Une descente vers Roxy Roller (Cartwright Mountain, Summerland)",
    "A descent with many drops (Three Blind Mice, Penticton)": "Une descente avec beaucoup de sauts de marche (Three Blind Mice, Penticton)",
    "A descent; Mount Prevost's trails are for downhill riding": "Une descente; les sentiers du mont Prevost sont pour la descente",
    "A down-only mountain bike trail (Sea to Sea Regional Park)": "Un sentier de vélo de montagne en descente seulement (parc régional Sea to Sea)",
    "A downhill trail (Mount Tzouhalem, North Cowichan)": "Un sentier de descente (mont Tzouhalem, North Cowichan)",
    "A downhill-only bike trail (Mount Tzouhalem, North Cowichan)": "Un sentier de vélo en descente seulement (mont Tzouhalem, North Cowichan)",
    "A downhill-only blue trail from Lord of the Squirrels toward the valley (Whistler)": "Un sentier bleu en descente seulement de Lord of the Squirrels vers la vallée (Whistler)",
    "A downhill-only flow trail (Woolastook, near Fredericton)": "Un sentier fluide en descente seulement (Woolastook, près de Fredericton)",
    "A fast descent (Crawford, Kelowna)": "Une descente rapide (Crawford, Kelowna)",
    "A flow descent (Knox Mountain, Kelowna)": "Une descente fluide (mont Knox, Kelowna)",
    "A flow descent (Three Blind Mice, Penticton)": "Une descente fluide (Three Blind Mice, Penticton)",
    "A flowing descent (Campbell Mountain, Penticton)": "Une descente fluide (Campbell Mountain, Penticton)",
    "A freeride descent (Three Blind Mice, Penticton)": "Une descente freeride (Three Blind Mice, Penticton)",
    "A long descent from the King Eddy Plateau (Vernon)": "Une longue descente depuis le plateau King Eddy (Vernon)",
    "A machine-built descent (Knox Mountain, Kelowna)": "Une descente construite à la machine (mont Knox, Kelowna)",
    "A short climbing trail from the lower Sovereign Lake parking area (Vernon)": "Un court sentier de montée depuis le stationnement du bas de Sovereign Lake (Vernon)",
    "A short, steep descent (Ellison Provincial Park)": "Une descente courte et raide (parc provincial Ellison)",
    "A singletrack climb (Whistler)": "Une montée en monotrace (Whistler)",
    "A steep climb (Campbell Mountain, Penticton)": "Une montée raide (Campbell Mountain, Penticton)",
    "A technical ascent up Mount Proctor (Fernie)": "Une montée technique du mont Proctor (Fernie)",
    "A trail whose preferred use is downhill riding, ending at the Grassi Lakes parking lot (Canmore)": "Un sentier dont l'usage préféré est la descente, qui finit au stationnement de Grassi Lakes (Canmore)",
    "A trail whose preferred use is downhill riding, from Whiteman's Pond to the Quarry Lake parking lot (Canmore)": "Un sentier dont l'usage préféré est la descente, de Whiteman's Pond au stationnement de Quarry Lake (Canmore)",
    "A two-way blue trail (Hartland, Victoria)": "Un sentier bleu à double sens (Hartland, Victoria)",
    "A two-way trail, climbed or descended (Crawford, Kelowna)": "Un sentier à double sens, en montée ou en descente (Crawford, Kelowna)",
    "A well built climb into the Alice Lake and Mashiter trails (Squamish)": "Une montée bien construite vers les sentiers d'Alice Lake et de Mashiter (Squamish)",
    "Almost always ridden down (Kalamalka Lake Provincial Park)": "Presque toujours roulé en descente (parc provincial Kalamalka Lake)",
    "An access skid road ridden as a climbing trail (Whistler)": "Un chemin de débardage d'accès roulé comme sentier de montée (Whistler)",
    "An intermediate climbing trail in the Alice Lake network (Squamish)": "Un sentier de montée intermédiaire du réseau d'Alice Lake (Squamish)",
    "Built to be ridden uphill (Squamish)": "Construit pour être roulé en montée (Squamish)",
    "Downhill only (Cartwright Mountain, Summerland)": "Descente seulement (Cartwright Mountain, Summerland)",
    "Downhill only (Millennium Cycle Bike Park, Quispamsis)": "Descente seulement (Millennium Cycle Bike Park, Quispamsis)",
    "Downhill only (Penniac, Fredericton)": "Descente seulement (Penniac, Fredericton)",
    "Downhill only, bikes only (Cypress Hills Provincial Park)": "Descente seulement, vélos seulement (parc provincial Cypress Hills)",
    "Listed for downhill riding (Mount Tzouhalem, North Cowichan)": "Inscrit pour la descente (mont Tzouhalem, North Cowichan)",
    "Mostly ridden as a climb to the King Eddy Plateau trails (Vernon)": "Surtout roulé comme montée vers les sentiers du plateau King Eddy (Vernon)",
    "Mostly ridden down from Upper Veedol (Ellison Provincial Park)": "Surtout roulé en descente depuis Upper Veedol (parc provincial Ellison)",
    "Mostly ridden downhill (Cartwright Mountain, Summerland)": "Surtout roulé en descente (Cartwright Mountain, Summerland)",
    "Part of the singletrack climb up Mount Seymour": "Une partie de la montée en monotrace du mont Seymour",
    "Ridden both as a climb and as a descent (Ellison Provincial Park)": "Roulé autant en montée qu'en descente (parc provincial Ellison)",
    "Ridden both ways at Predator Ridge (Vernon)": "Roulé dans les deux sens à Predator Ridge (Vernon)",
    "The 6 km singletrack climb to the top of Mt. Morrisey (Sun Peaks)": "La montée de 6 km en monotrace jusqu'au sommet du mont Morrisey (Sun Peaks)",
    "The Bike Ranch's XC Trail, the main way up and the easiest way down, ridden both ways": "Le XC Trail du Bike Ranch, la principale montée et la descente la plus facile, roulé dans les deux sens",
    "The Kicking Horse bike park's uphill-only trail": "Le sentier en montée seulement du parc de vélo de Kicking Horse",
    "The Take It Easy Climb, a climbing trail at Revelstoke Mountain Resort": "Le Take It Easy Climb, un sentier de montée de Revelstoke Mountain Resort",
    "The all-downhill bypass of Danimal South (Whistler)": "Le contournement tout en descente de Danimal South (Whistler)",
    "The climb before the Flovid flow trail (Vernon)": "La montée avant le sentier fluide Flovid (Vernon)",
    "The climb to the base of Swine Flu (Fernie)": "La montée jusqu'au bas de Swine Flu (Fernie)",
    "The climbing trail from Golden to the Mount 7 launch": "Le sentier de montée de Golden jusqu'au site d'envol du mont 7",
    "The cross-country climb at Smith Creek (West Kelowna)": "La montée cross-country de Smith Creek (West Kelowna)",
    "The easy way to climb Morning Mountain (Nelson)": "La façon facile de monter Morning Mountain (Nelson)",
    "The first leg of the Mackenzie climb (Pemberton)": "Le premier tronçon de la montée Mackenzie (Pemberton)",
    "The last leg of the Mackenzie climb (Pemberton)": "Le dernier tronçon de la montée Mackenzie (Pemberton)",
    "The main climb at Three Blind Mice (Penticton)": "La montée principale de Three Blind Mice (Penticton)",
    "The main climb into the Crawford trails (Kelowna)": "La montée principale vers les sentiers de Crawford (Kelowna)",
    "The start of the main climb at Predator Ridge (Vernon)": "Le début de la montée principale de Predator Ridge (Vernon)",
    "The warm-up climb to the Cheakamus descents (Whistler)": "La montée d'échauffement vers les descentes de Cheakamus (Whistler)",
    "Two-way since 2022, when climbing lines were added (Thetis Lake)": "À double sens depuis 2022, quand des lignes de montée ont été ajoutées (Thetis Lake)",
    "Usually ridden as a climb (Kalamalka Lake Provincial Park)": "Habituellement roulé comme montée (parc provincial Kalamalka Lake)",
  };
  var MH_WHO = {
    "Alberta Parks' Canmore and Area trail report": "le rapport sur les sentiers de Canmore et environs d'Alberta Parks",
    "Big White's bike park trail chart": "le tableau des sentiers du parc de vélo de Big White",
    "Fernie Alpine Resort's bike park trail list (2026)": "la liste des sentiers du parc de vélo de Fernie Alpine Resort (2026)",
    "Kicking Horse's bike park map": "la carte du parc de vélo de Kicking Horse",
    "Kicking Horse's bike park map and trail report": "la carte et le rapport sur les sentiers du parc de vélo de Kicking Horse",
    "Mount Washington's bike park trail guide (every descent in the park)": "le guide des sentiers du parc de vélo de Mount Washington (toutes les descentes du parc)",
    "Panorama's 2024 DH trail map": "la carte des sentiers de descente 2024 de Panorama",
    "Revelstoke Mountain Resort's bike park map": "la carte du parc de vélo de Revelstoke Mountain Resort",
    "River Valley Cycling's Woolastook trailhead map (2025)": "la carte du départ de sentier Woolastook de River Valley Cycling (2025)",
    "SORCA's trail report (Oct/Nov 2025) and the District of Squamish trail data": "le rapport sur les sentiers de la SORCA (oct./nov. 2025) et les données de sentiers du District de Squamish",
    "Singletracks and Tourism Pemberton": "Singletracks et Tourism Pemberton",
    "Sun Peaks Resort's bike trail status": "l'état des sentiers de vélo de Sun Peaks Resort",
    "Tourism Squamish's Alice Lake and Highlands map": "la carte d'Alice Lake et Highlands de Tourism Squamish",
    "United Riders of Cumberland's EPIC 979 page (2026)": "la page EPIC 979 des United Riders of Cumberland (2026)",
    "Visit Westside's riders' guide": "le guide des cyclistes de Visit Westside",
    "Vital MTB's Whistler guide": "le guide de Whistler de Vital MTB",
    "WinSport's 2026 summer trail map": "la carte des sentiers d'été 2026 de WinSport",
    "alex, who rides it": "alex, qui le roule",
    "the Revelstoke Cycling Association": "la Revelstoke Cycling Association",
    "the Kootenay Columbia Trails Society": "la Kootenay Columbia Trails Society",
    "the Moose Mountain Bike Trail Society": "la Moose Mountain Bike Trail Society",
    "the Capital Regional District's Sea to Sea park map (2022)": "la carte du parc Sea to Sea du District régional de la Capitale (2022)",
    "the City of Kamloops' Bike Ranch trail map": "la carte des sentiers du Bike Ranch de la Ville de Kamloops",
    "the Fernie trail map": "la carte des sentiers de Fernie",
    "the Greater Vernon trail map": "la carte des sentiers du Grand Vernon",
    "the Millennium Cycle Bike Park map (Quispamsis)": "la carte du Millennium Cycle Bike Park (Quispamsis)",
    "the Mount Prevost Forest Reserve map (2024)": "la carte de la réserve forestière du mont Prevost (2024)",
    "the Mount Tzouhalem Forest Reserve map (2023)": "la carte de la réserve forestière du mont Tzouhalem (2023)",
    "the NSMBA": "la NSMBA",
    "the SilverStar Bike Park downhill map": "la carte des descentes du SilverStar Bike Park",
    "the South Island Mountain Bike Society (2021)": "la South Island Mountain Bike Society (2021)",
    "the South Island Mountain Bike Society (2022)": "la South Island Mountain Bike Society (2022)",
    "the South Island Mountain Bike Society (September 2026)": "la South Island Mountain Bike Society (septembre 2026)",
    "the Whistler Mountain Bike Park map (2026)": "la carte du Whistler Mountain Bike Park (2026)",
  };
  var MH_MON = { January: "janvier", February: "février", March: "mars", April: "avril", May: "mai", June: "juin", July: "juillet", August: "août", September: "septembre", October: "octobre", November: "novembre", December: "décembre" };
  // Which way a trail is ridden (directions.js, the trail card's direction note), from a local source:
  // "Mostly ridden downhill (Cartwright Mountain, Summerland), says Summerland.com (summerland.com)."
  // In front (R.unshift): rules.js's date rules took the lines whose source has a month ("worca.com, October 2025").
  var MH_RE = new RegExp("^(" + Object.keys(MH_NOTE).map(function (k) { return k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|") + "), says (.+?)(?: \\(([a-z0-9-]+(?:\\.[a-z0-9-]+)+(?:, [A-Z][a-z]+ \\d{4})?)\\))?\\.$");
  R.unshift([MH_RE, function (m, note, who, where) {
    var w = MH_WHO[who] || who;
    return MH_NOTE[note] + ", selon " + w + (where ? " (" + where.replace(/, ([A-Z][a-z]+) (\d{4})$/, function (x, mo, y) { return ", " + (MH_MON[mo] || mo) + " " + y; }) + ")" : "") + ".";
  }]);
  // ... from OpenStreetMap or official trail data (directions.js SRC_WHY and rules).
  R.push([/^Tagged one-way and (uphill|downhill) on OpenStreetMap\.$/, function (m, d) { return "Étiqueté à sens unique et en " + (d === "uphill" ? "montée" : "descente") + " sur OpenStreetMap."; }]);
  R.push([/^Tagged one-way for bikes on OpenStreetMap, and its name says it's a (climb|descent)\.$/, function (m, d) { return "Étiqueté à sens unique pour les vélos sur OpenStreetMap, et son nom dit que c'est une " + (d === "climb" ? "montée" : "descente") + "."; }]);
  R.push([/^Tagged one-way for bikes on OpenStreetMap, and it goes (up|down) ([\d\s,]+) m\.$/, function (m, d, h) { return "Étiqueté à sens unique pour les vélos sur OpenStreetMap, et il va en " + (d === "up" ? "montée" : "descente") + " sur " + h.replace(/,/g, " ") + " m."; }]);
  R.push([/^Another piece of the same trail(?: \((.+)\))?, joined to this one, is marked that way\.$/, function (m, n) { return "Un autre tronçon du même sentier" + (n ? " (" + n + ")" : "") + ", relié à celui-ci, est indiqué dans ce sens."; }]);
  R.push([/^The Resort Municipality of Whistler's trail data says (“.+”|so)\.$/, function (m, n) { return "Les données de sentiers de la Municipalité de villégiature de Whistler " + (n === "so" ? "le disent." : "disent " + n + "."); }]);
  R.push([/^The Columbia Shuswap Regional District's trail data says (“.+”|so)\.$/, function (m, n) { return "Les données de sentiers du District régional de Columbia Shuswap " + (n === "so" ? "le disent." : "disent " + n + "."); }]);
  // The trail card's Getting there (index.html endRow): "no mapped forest road within 400 m, so likely a pedal or hike out."
  R.push([/^[Nn]o mapped forest road within ([\d\s,]+) m, so likely a pedal or hike (up|out)\.$/, function (m, d, w) { return "aucun chemin forestier cartographié à moins de " + d.replace(/,/g, " ") + " m, donc probablement " + (w === "up" ? "une montée à vélo ou à pied." : "une sortie à vélo ou à pied."); }]);
  // A trail being loaded (index.html setStatus): "Loading Pleasure Trail…". The trail's own name stays as it is.
  R.push([/^Loading (.+)…$/, function (m, n) {
    var f = tt("Loading " + n);   // a dictionary line ("Loading 3D") first
    if (f !== "Loading " + n) return f + "…";
    return "Chargement " + (/^[AEIOUYHÀÂÉÈÊÎÔaeiouyh]/.test(n) ? "d'" : "de ") + n + "…";
  }]);
  // The loam line on a trail card, beside its level: "(69, estimate)".
  R.push([/^\((\d+), estimate\)$/, "($1, estimation)"]);
  // A forest road's condition, in brackets after it (index.html roadLine, ftenRoadStatus).
  var MH_WHY = { "listed as active (held under a permit, so likely maintained; its condition isn't recorded)": "inscrit comme actif (détenu sous permis, donc probablement entretenu; son état n'est pas noté)",
    "OpenStreetMap has no condition for it": "OpenStreetMap n'indique pas son état" };
  R.push([/^\((listed as active \(held under a permit, so likely maintained; its condition isn't recorded\)|tenure retired(?: \d{4}(?:-\d\d){0,2})?: likely no longer maintained, often deactivated|tenure status [A-Z_]+)(; OpenStreetMap has no condition for it)?\)$/, function (m, a, b) {
    var f = MH_WHY[a] || a.replace(/^tenure retired( [\d-]+)?: likely no longer maintained, often deactivated$/, function (x, d) { return "tenure retirée" + (d || "") + " : probablement plus entretenu, souvent désactivé"; }).replace(/^tenure status (.+)$/, "statut de tenure $1");
    return "(" + f + (b ? "; " + MH_WHY["OpenStreetMap has no condition for it"] : "") + ")";
  }]);
  // The bell's region groups (index.html): "Tout : Calgary & the Rockies" kept the group's English (rules.js "All of").
  R.unshift([/^All of (?!area \d+$)(.+)$/, function (m, g) { return "Tout : " + tt(g); }]);
  // The MTB card's weather now (index.html): "Partly cloudy · feels -3°". The weather's "Clear" is "Dégagé" here, not the Clear button.
  R.push([/^(.+) · feels (-?\d+)°$/, function (m, sky, d) { return (sky === "Clear" ? "Dégagé" : tt(sky)) + " · ressenti " + d + "°"; }]);
