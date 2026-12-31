  // Pre-launch check: the last app texts built from pieces that still showed in English on the live site in French
  // (crawl of 2026-12-15, every sport). Names of places, trails and routes stay as they are.
  R.push([/^(\d+) lines? skied from the lifts through the backcountry gates\. Tap one for its gate, way up, way back and avalanche terrain\.$/, function (m, n) { return n + (n === "1" ? " ligne skiée" : " lignes skiées") + " depuis les remontées par les barrières hors-piste. Touchez-en une pour voir sa barrière, la montée, le retour et le terrain avalancheux."; }]);
  R.push([/^1 line$/, "1 ligne"]);
  R.push([/^No gate: (.+)$/, "Sans barrière : $1"]);
  R.push([/^(\d+) touring areas?, traverses and expeditions\. Tap one for access, huts, rules and avalanche info\.$/, "$1 secteurs de ski de randonnée, traversées et expéditions. Touchez-en un pour voir l'accès, les refuges, les règles et l'info avalanche."]);
  R.push([/^(\d{4}) map \(PDF\)$/, "Carte de $1 (PDF)"]);
  R.push([/^(Provincial park|National park|Recreation area|Conservancy|Ecological reserve|Protected area|Regional park): (.+)$/, function (m, k, n) { return tt(k) + " : " + n; }]);
  // The operator's own level, quoted on a hike's card: "Easy to moderate" · and Easy to moderate · 7.5 km
  R.push([/^"(Easy|Moderate|Difficult|Easy to moderate|Moderate to difficult)" ·$/, function (m, l) { return "« " + tt(l) + " » ·"; }]);
  R.push([/^(Easy to moderate|Moderate to difficult) · (.+)$/, function (m, l, r) { return tt(l) + " · " + tt(r); }]);
  // Hunting, the forest stand on record at a spot: "Douglas-fir (coast) 60%, Western hemlock 20%, about 50 years old,
  // 28 m tall, 65% canopy." Species codes with no name (H, B) stay as the inventory gives them.
  R.push([/^((?:Trees on record: )?)((?:[^,.]+, )*?)((?:about \d+ years old|\d+ m tall|\d+% canopy|logged \d{4})(?:, (?:about \d+ years old|\d+ m tall|\d+% canopy|logged \d{4}))*)\.$/, function (m, pre, sp, facts) {
    var kinds = sp.split(", ").filter(Boolean).map(function (x) { var p = /^(.+?) (\d+)%$/.exec(x); return p ? tt(p[1]) + " " + p[2] + " %" : tt(x); });
    var f = facts.split(", ").map(function (x) {
      var a;
      if ((a = /^about (\d+) years old$/.exec(x))) return "environ " + a[1] + " ans";
      if ((a = /^(\d+) m tall$/.exec(x))) return a[1] + " m de haut";
      if ((a = /^(\d+)% canopy$/.exec(x))) return "couvert de " + a[1] + " %";
      a = /^logged (\d{4})$/.exec(x); return "coupé en " + a[1];
    });
    return (pre ? "Arbres inventoriés : " : "") + kinds.concat(f).join(", ") + ".";
  }]);
  // Fishing, the zone's stream rules in short: "Streams: single barbless hook, all year (Apr 1-Jun 30)"
  var STREAM_FR = {
    "single barbless hook, all year": "hameçon simple sans ardillon, toute l'année",
    "single barbless hook and bait ban, all year": "hameçon simple sans ardillon et appâts interdits, toute l'année",
    "bait ban, all year (some exceptions)": "appâts interdits, toute l'année (quelques exceptions)",
    "bait ban in the Skeena and Nass and their tributaries, all year": "appâts interdits dans la Skeena, la Nass et leurs affluents, toute l'année",
    "no fishing": "pêche fermée",
    "no fishing for steelhead (main rivers excepted)": "pêche à la truite arc-en-ciel anadrome fermée (sauf les rivières principales)",
    "no fishing of MU 1-1 to 1-6": "pêche fermée dans les unités de gestion 1-1 à 1-6",
    "no fishing of the Fraser watershed (not the Fraser itself)": "pêche fermée dans le bassin du Fraser (sauf le Fraser lui-même)",
    "no fishing of the upper Skeena (above Cedarvale) and upper Nass": "pêche fermée dans la haute Skeena (en amont de Cedarvale) et la haute Nass",
    "trout and char catch and release": "remise à l'eau de la truite et de l'omble",
    "rainbow trout catch and release": "remise à l'eau de la truite arc-en-ciel",
    "release wild trout and char": "remettre à l'eau la truite et l'omble sauvages",
    "release wild trout and char; keep hatchery trout only": "remettre à l'eau la truite et l'omble sauvages; garder seulement la truite d'écloserie",
  };
  R.push([new RegExp("^Streams: (.+?)(?: \\((" + MONRE + ") (\\d+)-(" + MONRE + ") (\\d+)\\))?$"), function (m, r, m1, d1, m2, d2) {
    if (!STREAM_FR[r]) return m;
    var day = function (d) { return d === "1" ? "1er" : d; };
    return "Cours d'eau : " + STREAM_FR[r] + (m1 ? " (" + day(d1) + " " + MON[m1] + " au " + day(d2) + " " + MON[m2] + ")" : "");
  }]);
  // Mountain biking, a trail card under snow: "about 5 cm on the ground here (Environment Canada snow analysis, an
  // estimate; …). The Loam index reads the soil under it, so it isn't prime loam until the snow melts."
  R.push([/^(?:about (\d+) cm on the ground here|about (\d+) cm at its lowest point \(([\d,]+) m\)(?:, (\d+) cm at its middle)? and (\d+) cm at its highest point \(([\d,]+) m\)) \((Environment Canada snow analysis, an estimate; the days ahead add the weather model's change|Environment Canada snow (?:station|analysis and a station) nearby, (?:measured [^;]+?, an estimate here|an estimate); the days ahead add the weather model's change|weather model, an estimate(?:, at (\d+) m)?)\)\. The Loam index reads the soil (under it, so it|at one spot, so the snowy part) isn't prime loam until the snow melts\.(?: Likely snow-free from about (.+)\.)?$/,
    function (m, here, lo, loM, mid, hi, hiM, src, at, part, free) {
      var num = function (x) { return x.replace(/,/g, " "); };
      var where = here ? "environ " + here + " cm au sol ici" : "environ " + lo + " cm à son point le plus bas (" + num(loM) + " m)" + (mid ? ", " + mid + " cm au milieu" : "") + " et " + hi + " cm à son point le plus haut (" + num(hiM) + " m)";
      var from = /station nearby/.test(src) ? stationFr(src) : /^Env/.test(src) ? "analyse de neige d'Environnement Canada, une estimation; les jours à venir ajoutent le changement du modèle météo" : "modèle météo, une estimation" + (at ? ", à " + at + " m" : "");
      return where + " (" + from + "). L'indice de loam lit le sol " + (/^under/.test(part) ? "en dessous : ce n'est pas du loam parfait" : "à un seul endroit : la partie enneigée n'est pas du loam parfait") + " tant que la neige n'a pas fondu." + (free ? " Probablement sans neige à partir d'environ " + tt(free) + "." : "");
    }]);
