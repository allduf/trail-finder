  // Launch French pass, batch 1 (2026-12-15): texts with a number or a name in them (map, Mountain biking, rides, account).
  R.push([/^Closed, says Recreation Sites and Trails BC: “(.+)”$/, "Fermé, selon Recreation Sites and Trails BC : « $1 »"]);
  R.push([/^named trail in the (.+) riding area, where few trails have bike tags$/, "sentier nommé dans le secteur de vélo $1, où peu de sentiers ont une étiquette vélo"]);
  R.push([/^trail in the (.+) riding area, where every path is a bike trail$/, "sentier dans le secteur de vélo $1, où chaque sentier est un sentier de vélo"]);
  R.push([/^on the (.+) \(Recreation Sites and Trails BC\)$/, "sur le site $1 (Recreation Sites and Trails BC)"]);
  R.push([/^([\d.]+) km around (.+)$/, function (m, k, w) { return k + " km autour " + (w === "you" ? "de vous" : "de " + w); }]);
  R.push([/^Tap Find trails to list every trail in (.+), old or new\.$/, function (m, w) { return "Touchez Trouver des sentiers pour lister tous les sentiers de " + tt(w) + ", anciens ou nouveaux."; }]);
  R.push([/^Press (.+?) to see trails in (.+)\.$/, function (m, b, w) { return "Touchez " + tt(b) + " pour voir les sentiers de " + tt(w) + "."; }]);
  R.push([/^(\d+) more trails? (?:is|are) in the 40 to 59 range but under snow \(snow estimate\)\.$/, function (m, n) { return n + (n === "1" ? " autre sentier est" : " autres sentiers sont") + " entre 40 et 59 mais sous la neige (estimation de la neige)."; }]);
  R.push([/^Below: the (\d+) trails? closest to prime (so far|right now)\.$/, function (m, n, w) { return "Ci-dessous : " + (n === "1" ? "le sentier le plus proche" : "les " + n + " sentiers les plus proches") + " du loam parfait " + (w === "so far" ? "jusqu'ici" : "en ce moment") + "."; }]);
  R.push([/^Showing (\d+) saved trails? from the last (.+)\. Click Find new trails to check for newer ones\.$/, function (m, n, l) { return n + (n === "1" ? " sentier enregistré" : " sentiers enregistrés") + " " + lastP(l, "des") + ". Touchez Trouver de nouveaux sentiers pour en chercher de plus récents."; }]);
  R.push([/^Click Find new trails to search (.+)\.$/, function (m, w) { return "Touchez Trouver de nouveaux sentiers pour chercher dans " + tt(w) + "."; }]);
  R.push([/^#(\d+) on the official map$/, "no $1 sur la carte officielle"]);
  R.push([/^([\d.,]+ k?m) from the (.+)$/, function (m, d, f) { var F = { trail: "du sentier", route: "de l'itinéraire", hut: "du refuge", lift: "de la remontée", run: "de la piste" }[f]; return F ? "à " + d.replace(".", ",") + " " + F : m; }]);
  R.push([/^From the map: (.+)\.$/, function (m, w) { return "D'après la carte : " + tt(w) + "."; }]);
  R.push([/^typical bike speed (\d+) km\/h$/, "vitesse à vélo typique de $1 km/h"]);
  R.push([/^The traces: (.+)$/, "Les traces : $1"]);
  R.push([/^Hide your (.+)$/, function (m, w) { return "Masquer vos " + tt(w); }]);
  R.push([/^Show your (.+) on the map$/, function (m, w) { return "Afficher vos " + tt(w) + " sur la carte"; }]);
  R.push([/^Ground likely frozen above (.+)$/, function (m, h) { return "Sol probablement gelé au-dessus de " + tt(h); }]);
  R.push([/^mapped as (disused|abandoned)$/, function (m, w) { return "cartographié comme " + (w === "disused" ? "inutilisé" : "abandonné"); }]);
  R.push([/^tracktype=(\w+) \(part soft ground\)$/, "tracktype=$1 (sol mou par endroits)"]);
  R.push([/^tenure status (.+)$/, function (m, s) { return "statut de tenure " + (s === "unknown" ? "inconnu" : s); }]);
  R.push([/^(.+) and the local fire agency$/, "$1 et l'agence locale des feux"]);
  R.push([/^(Logging planned|Logged) April (\d{4}) to March (\d{4})$/, function (m, k, a, b) { return (k === "Logged" ? "Coupé" : "Coupe prévue") + " d'avril " + a + " à mars " + b; }]);
  R.push([/^Ontario MNR (Annual Work Schedule|Annual Report), (.+) Forest(, block (.+))?$/, function (m, k, u, b, id) { return (k === "Annual Report" ? "Rapport annuel" : "Calendrier annuel des travaux") + " du MRN de l'Ontario, forêt " + u + (b ? ", bloc " + id : ""); }]);
  R.push([/^No active fires listed within (\d+) km$/, "Aucun feu actif signalé dans un rayon de $1 km"]);
  R.push([/^Driving directions: (.+)$/, "Pour s'y rendre en auto : $1"]);
  R.push([/^has a (.+)$/, function (m, l) { var x = l.split(", ").map(tt); return x.join(", ") === l ? m : "a : " + x.join(", "); }]);
  R.push([/^Snow \((\d+) cm or more, estimate\)$/, "Neige ($1 cm ou plus, estimation)"]);
  R.push([/^Quebec: logged (\d{4}) to (\d{4})$/, "Québec : coupé de $1 à $2"]);
  R.push([/^(.+) is in the middle of the map\.$/, "$1 est au centre de la carte."]);
  R.push([/^Not in (.+)\. Looking in the other areas around…$/, function (m, w) { return "Pas dans " + tt(w) + ". Recherche dans les autres régions autour…"; }]);
  R.push([/^Loading trail names in (.+)…$/, function (m, w) { return "Chargement des noms de sentiers dans " + tt(w) + "…"; }]);
  R.push([/^Loading trail names: (\d+) of (\d+) areas…$/, "Chargement des noms de sentiers : $1 régions sur $2…"]);
  R.push([/^Loading trail names in (.+)… OpenStreetMap is busy, so this can take a minute\.$/, function (m, w) { return "Chargement des noms de sentiers dans " + tt(w) + "… OpenStreetMap est occupé, ça peut prendre une minute."; }]);
  R.push([/^Loading trail names: (\d+) of (\d+) areas… OpenStreetMap is busy, so this can take a minute\.$/, "Chargement des noms de sentiers : $1 régions sur $2… OpenStreetMap est occupé, ça peut prendre une minute."]);
  R.push([/^Names for (.+) didn't load\.$/, "Les noms pour $1 ne se sont pas chargés."]);
  R.push([/^No trail or town named “(.+)” found(?: (near|in) (.+?))?( or the other areas around)?\. Check the spelling or type part of the name\.$/, function (m, q, p, w, o) {
    return "Aucun sentier ni aucune ville nommés « " + q + " »" + (p ? (p === "near" ? " près de " : " dans ") + tt(w) : "") + (o ? " ni dans les autres régions autour" : "") + ". Vérifiez l'orthographe ou tapez une partie du nom."; }]);
  R.push([/^Couldn't check this spot \((.+)\)$/, function (m, e) { return "Impossible de vérifier cet endroit (" + tt(e) + ")"; }]);
  R.push([/^No MTB trails are mapped within (\d+) km\. Pick a bigger distance\.$/, "Aucun sentier de vélo de montagne n'est cartographié dans un rayon de $1 km. Choisissez une plus grande distance."]);
  R.push([/^No place called (.+) found in Canada\. Try the nearest town\.$/, "Aucun lieu nommé $1 au Canada. Essayez la ville la plus proche."]);
  R.push([/^(\d+) traces by (\d+) (person|different people)$/, function (m, t, r) { return t + " traces par " + r + (r === "1" ? " personne" : " personnes différentes"); }]);
  R.push([/^No trails (.+?) are rated (.+?)( and open to e-bikes)? in OpenStreetMap\. Only trails with a difficulty rating show up here\.$/, function (m, w, l, e) {
    return "Aucun sentier " + tt(w) + " n'a le niveau " + tt(l) + (e ? " et n'est ouvert aux vélos électriques" : "") + " dans OpenStreetMap. Seuls les sentiers avec un niveau de difficulté s'affichent ici."; }]);
  R.push([/^within (\d+) km of (.+)$/, function (m, k, w) { return "dans un rayon de " + k + " km de " + tt(w); }]);
  // Record page (ride.html) in each sport: ride, tour, hunt, fishing day, adventure ride, hike (all feminine in French).
  var RIDEW = { ride: ["sortie", "sorties"], tour: ["sortie de ski", "sorties de ski"], hunt: ["chasse", "chasses"], "fishing day": ["sortie de pêche", "sorties de pêche"],
    "adventure ride": ["sortie d'aventure", "sorties d'aventure"], hike: ["rando", "randos"] };
  var RW = "(ride|tour|hunt|fishing day|adventure ride|hike)";
  function rw(w) { var s = w.replace(/s$/, ""), p = w !== s && !RIDEW[w]; var x = RIDEW[s] || RIDEW[w]; return x ? x[p ? 1 : 0] : w; }
  R.push([new RegExp("^Keep this page open while you record\\. Your phone's screen stays on while recording if the browser allows it\\. If the page is closed, the " + RW + " so far is kept and you can carry on\\.$"),
    function (m, w) { return "Gardez cette page ouverte pendant l'enregistrement. L'écran de votre téléphone reste allumé pendant l'enregistrement si le navigateur le permet. Si la page se ferme, la " + rw(w) + " jusqu'ici est gardée et vous pouvez continuer."; }]);
  R.push([new RegExp("^Save your " + RW + "$"), function (m, w) { return "Enregistrer votre " + rw(w); }]);
  R.push([new RegExp("^Edit " + RW + "$"), function (m, w) { return "Modifier la " + rw(w); }]);
  R.push([new RegExp("^(?:Ride|Tour|Hunt|Fishing day|Adventure ride|Hike) saved\\. Press Start for the next one\\.$"), function (m) { return rw(m.split(" saved")[0].toLowerCase()).replace(/^./, function (c) { return c.toUpperCase(); }) + " enregistrée. Touchez Commencer pour la prochaine."; }]);
  R.push([new RegExp("^Imported (\\d+) " + RW + "s?\\.$"), function (m, n, w) { return n + " " + RIDEW[w][n === "1" ? 0 : 1] + (n === "1" ? " importée." : " importées."); }]);
  R.push([/^No new (rides|tours|hunts|fishing days|adventure rides|hikes) imported\.$/, function (m, w) { return "Aucune nouvelle " + RIDEW[w.replace(/s$/, "")][0] + " importée."; }]);
  R.push([/^Couldn't read ([^ ,]+\.\w{2,4}(?:, [^ ,]+\.\w{2,4})*)\.$/, "Impossible de lire $1."]);   // the files an import couldn't read
  R.push([/^Height along the ride, from (\d+) to (\d+) m$/, "Altitude le long de la sortie, de $1 à $2 m"]);
  R.push([/^Weak GPS signal \(±(\d+) m\)\. Waiting for a better fix…$/, "Signal GPS faible (±$1 m). En attente d'une meilleure position…"]);
  R.push([/^Recording · GPS ±(\d+) m$/, "Enregistrement · GPS ±$1 m"]);
  R.push([/^GPS ready \(±(\d+) m\)$/, "GPS prêt (±$1 m)"]);
  R.push([/^Reading ride (\d+) of (\d+)… (\d+) imported(?:, (\d+) already in My rides)?(?:, (\d+) not bike rides)?\.$/, function (m, a, b, c, d, e) {
    return "Lecture de la sortie " + a + " sur " + b + "… " + c + (c === "1" ? " importée" : " importées") + (d ? ", " + d + " déjà dans Mes sorties" : "") + (e ? ", " + e + " pas à vélo" : "") + "."; }]);
  R.push([/^(.+): (\d+) possible new trails?$/, function (m, d, n) { return tt(d) + " : " + n + (n === "1" ? " nouveau sentier possible" : " nouveaux sentiers possibles"); }]);
  R.push([/^Checking ride (\d+) of (\d+) \((.+)\)… (\d+) possible new trails? so far\.$/, function (m, a, b, t, n) { return "Vérification de la sortie " + a + " sur " + b + " (" + t + ")… " + n + (n === "1" ? " nouveau sentier possible" : " nouveaux sentiers possibles") + " jusqu'ici."; }]);
  R.push([/^Moved (\d+) rides? from this device into your account\.$/, function (m, n) { return n + (n === "1" ? " sortie déplacée" : " sorties déplacées") + " de cet appareil vers votre compte."; }]);
  R.push([/^\(started (.+), ([\d.]+) km so far\) when the page closed\.$/, function (m, t, k) { return "(commencée " + t + ", " + k.replace(".", ",") + " km jusqu'ici) quand la page s'est fermée."; }]);   // after <b>You were recording a ride</b>
  R.push([/^You stopped a ride \((.+), ([\d.]+) km\) but didn't save it yet\.$/, function (m, t, k) { return "Vous avez arrêté une sortie (" + tt(t) + ", " + k.replace(".", ",") + " km) sans l'enregistrer encore."; }]);
  // account.js
  R.push([/^Almost done: we emailed a code to (.+)\. Type it below \(or tap the link in the email\)\.$/, "Presque fini : nous avons envoyé un code par courriel à $1. Entrez-le ci-dessous (ou touchez le lien dans le courriel)."]);
  R.push([/^We emailed a code to (.+)\. Type it below\. Once you're in, you can set a new password under Account → Settings\.$/, "Nous avons envoyé un code par courriel à $1. Entrez-le ci-dessous. Une fois connecté, vous pourrez choisir un nouveau mot de passe dans Compte → Réglages."]);
  R.push([/^Name saved\. Friends will see “(.+)”\.$/, "Nom enregistré. Vos amis verront « $1 »."]);
  R.push([/^Couldn't (change the password|save the name|change the email): (.+)\.$/, function (m, w, e) { return { "change the password": "Impossible de changer le mot de passe", "save the name": "Impossible d'enregistrer le nom", "change the email": "Impossible de changer le courriel" }[w] + " : " + tt(e) + "."; }]);
  R.push([/^Couldn't gather your data: (.+)\. Try again in a minute\.$/, function (m, e) { return "Impossible de rassembler vos données : " + tt(e) + ". Réessayez dans une minute."; }]);
  R.push([/^Couldn't delete the account: (.+)\. Try again, or write to us from the Support page\.$/, function (m, e) { return "Impossible de supprimer le compte : " + tt(e) + ". Réessayez, ou écrivez-nous depuis la page Aide et soutien."; }]);
  // notify.js (phone notifications box)
  R.push([/^Other trails in (.+)$/, function (m, z) { return "Autres sentiers : " + tt(z); }]);
  R.push([/^Other trails around (.+)$/, function (m, z) { return "Autres sentiers autour de " + tt(z); }]);
  var NTW = { "fresh stocking": ["ensemencement récent", "ensemencements récents"], "avalanche alert": ["alerte avalanche", "alertes avalanche"], "new trail": ["nouveau sentier", "nouveaux sentiers"],
    "prime loam alert": ["alerte de loam parfait", "alertes de loam parfait"], region: ["région", "régions"], "To ride trail": ["sentier À rouler", "sentiers À rouler"], "ski tour": ["sortie de ski", "sorties de ski"] };
  function ntw(p) { var m = /^(\d+) (.+?)s?$/.exec(p); if (m && NTW[m[2]]) return m[1] + " " + NTW[m[2]][m[1] === "1" ? 0 : 1]; return tt(p); }
  R.push([/^(\d+ (?:fresh stockings?|avalanche alerts?|new trails?|prime loam alerts?))((?:, \d+ (?:fresh stockings?|avalanche alerts?|new trails?|prime loam alerts?))*)$/, function (m) { return m.split(", ").map(ntw).join(", "); }]);
  R.push([/^Lakes and rivers within (\d+) km of the spot you picked, stocked in the last 3 weeks \(the BC, Alberta, Ontario, Manitoba and Nova Scotia stocking reports, which give dates\)\.$/,
    "Lacs et rivières dans un rayon de $1 km de l'endroit choisi, ensemencés dans les 3 dernières semaines (rapports d'ensemencement de la C.-B., de l'Alberta, de l'Ontario, du Manitoba et de la Nouvelle-Écosse, qui donnent les dates)."]);
  var NTWHAT = { "the trails in your regions": "les sentiers de vos régions", "your To ride trails": "vos sentiers À rouler", "prime loam": "loam parfait", "new trails": "nouveaux sentiers", "avalanche danger": "danger d'avalanche", "all regions": "toutes les régions" };
  function ntl(s) { return s.split(/, | and /).map(function (p) { return NTWHAT[p] || ntw(p); }).join(", ").replace(/, ([^,]+)$/, s.indexOf(" and ") > 0 ? " et $1" : ", $1"); }
  R.push([/^Damp hero dirt \(Loam index 40 to 59, an estimate from Open-Meteo soil moisture\) on (.+), now and in the next 3 days\.$/, function (m, w) {
    return "Loam parfait humide (indice de loam 40 à 59, une estimation selon l'humidité du sol d'Open-Meteo) sur " + ntl(w) + ", maintenant et dans les 3 prochains jours."; }]);
  function ntSent(s) {   // the pieces after "On for this phone."
    return s.replace(/Watching (.+?) for (.+?)\.(?= |$)/, function (m, a, b) { return "Surveille " + ntl(a) + " pour : " + ntl(b) + "."; })
      .replace(/Fresh stocking: lakes and rivers within (\d+) km of the spot you picked\./, "Ensemencement récent : lacs et rivières dans un rayon de $1 km de l'endroit choisi.")
      .replace(/Sent to Trail Finder just now\./, "Envoyé à Trail Finder à l'instant.").replace(/Sent to Trail Finder (\d+) min ago\./, "Envoyé à Trail Finder il y a $1 min.")
      .replace(/Last sent to Trail Finder (.+?)\.(?= |$)/, function (m, d) { return "Dernier envoi à Trail Finder : " + dt(d) + "."; })
      .replace(/Checked at about 7 am, 10 am, 1 pm, 4 pm and 7 pm\./, "Vérifié vers 7 h, 10 h, 13 h, 16 h et 19 h.")
      .replace(/It's watching nothing yet: pick your regions below and tap Save, or sign in to bring them over\./, "Rien n'est surveillé pour l'instant : choisissez vos régions ci-dessous et touchez Enregistrer, ou connectez-vous pour les récupérer.")
      .replace(/The switches above are off, so it won't send anything\./, "Les interrupteurs ci-dessus sont désactivés : rien ne sera envoyé.");
  }
  R.push([/^On for this phone\. (.+)$/, function (m, r) { return "Activé pour ce téléphone. " + ntSent(r); }]);
  R.push([/^Watching (.+?) for (.+?)\.(.*)$/, function (m, a, b, r) { return ntSent(m); }]);
  R.push([/^Fresh stocking: lakes and rivers within (\d+) km of the spot you picked\.$/, "Ensemencement récent : lacs et rivières dans un rayon de $1 km de l'endroit choisi."]);
  R.push([/^Trail Finder checks at about 7 am, 10 am, 1 pm, 4 pm and 7 pm\.$/, "Trail Finder vérifie vers 7 h, 10 h, 13 h, 16 h et 19 h."]);
  R.push([/^On for this phone, but your latest changes didn't reach Trail Finder \((.+)\)\. Tap Save to try again\.$/, function (m, e) { return "Activé pour ce téléphone, mais vos derniers changements ne se sont pas rendus à Trail Finder (" + tt(e) + "). Touchez Enregistrer pour réessayer."; }]);
  // navigate.js (following a route)
  R.push([/^Weak GPS \(±(\d+) m\)\. Waiting for a better fix…$/, "GPS faible (±$1 m). En attente d'une meilleure position…"]);
  R.push([/^GPS stopped for (.+?) \((no signal|phone locked)\?\)(?:\. I filled in (.+?) along the trails|, so that stretch is a straight line)\.(.*)$/, function (m, w, why, f, rest) {
    return "Le GPS s'est arrêté pendant " + w + " (" + (why === "no signal" ? "pas de signal" : "téléphone verrouillé") + "?)" + (f ? ". J'ai complété " + f.replace(/(\d)\.(\d)/, "$1,$2") + " le long des sentiers." : " : ce bout est donc une ligne droite.") + (rest ? " " + tt(rest.trim()) : ""); }]);
  R.push([/^(.+) · ([\d.,]+ k?m) left of ([\d.,]+ k?m)$/, function (m, a, l, t) { return tt(a) + " · " + l.replace(".", ",") + " restants sur " + t.replace(".", ","); }]);
  R.push([/^Following (.+)$/, "Suivi : $1"]);
  R.push([/^The phone stopped the GPS for (\d+) min while the screen was off\. It's back on now\.( Next time tap Pocket instead of locking the phone\.)?$/, function (m, n, p) {
    return "Le téléphone a arrêté le GPS pendant " + n + " min pendant que l'écran était éteint. Il est revenu." + (p ? " La prochaine fois, touchez Poche au lieu de verrouiller le téléphone." : ""); }]);
  R.unshift([/^Your ride from (.+) isn't saved yet$/, "Votre sortie ($1) n'est pas encore enregistrée"]);   // before rules.js's general "<day>, <date>" rule
  R.push([/^End of (.+)\.$/, "Fin de $1."]);
  // trip-core.js (trip planners, every sport)
  R.push([/^(\d+) days to go$/, "encore $1 jours"]);
  R.push([/^\(last change by (.+)\)$/, "(dernier changement par $1)"]);
  R.push([/^Couldn't (sync the trip|share the trip|make a new link|open the shared trip): (.+?)\.?$/, function (m, w, e) {
    return { "sync the trip": "Impossible de synchroniser le voyage", "share the trip": "Impossible de partager le voyage", "make a new link": "Impossible de créer un nouveau lien", "open the shared trip": "Impossible d'ouvrir le voyage partagé" }[w] + " : " + tt(e) + "."; }]);
  R.push([/^You joined the (.+) (cabin trip|hike trip|bike trip|moto trip|fishing trip|hunting trip)\.$/, function (m, n, k) { return "Vous avez rejoint " + { "cabin trip": "le séjour en refuge", "hike trip": "la sortie rando", "bike trip": "le voyage vélo", "moto trip": "le voyage moto", "fishing trip": "le voyage de pêche", "hunting trip": "le voyage de chasse" }[k] + " " + n + "."; }]);
  R.push([/^Not finished: (\d+) files? still missing\.$/, function (m, n) { return "Pas fini : " + n + (n === "1" ? " fichier manque encore." : " fichiers manquent encore."); }]);
  R.push([/^Packing for (.+)$/, "Bagages pour $1"]);
  R.push([/^Meals for (.+)$/, "Repas pour $1"]);
  R.push([/^Trip plan: (.+)$/, "Plan de voyage : $1"]);
  R.push([/^Saved the GPX of your (.+) trip\.$/, "GPX de votre voyage $1 enregistré."]);
  R.push([/^Add this to your calendar: it rings at (.+) if you haven't heard from (.+)\.$/, function (m, w, who) { return "Ajoutez ceci à votre calendrier : il sonne à " + tt(w) + " si vous n'avez pas eu de nouvelles " + (who === "me" ? "de moi" : "de " + who) + "."; }]);
  R.push([/^Take the (.+) trip off your phone\? The rest of the group keeps it\.$/, "Retirer le voyage $1 de votre téléphone? Le reste du groupe le garde."]);
  R.unshift([/^Delete your trip to (.+)\?$/, "Supprimer votre voyage : $1?"]);   // before rules.js's general "Delete …?"
  // planner.js, rider-trails.js, offline.js, clouds.js, radar.js, friends.js, share.js, strava.js and other shared screens
  var GATEW = { "mapped as open": ["cartographiée ouverte", "cartographiées ouvertes"], "probably open": ["probablement ouverte", "probablement ouvertes"], "open or locked not known": ["ouverte ou verrouillée : inconnu", "ouvertes ou verrouillées : inconnu"] };
  R.push([/^(🚧 )?Drives through (a gate|\d+ gates)(.*?) \((.+)\)\. Check (it's|they're) open before you go\.$/, function (m, ic, g, on, why, it) {
    var k = g === "a gate" ? 0 : 1, p = /^probably open: (.+)$/.exec(why);
    var w = p ? GATEW["probably open"][k] + " : " + tt(p[1]) : GATEW[why] ? GATEW[why][k] : why.replace(/^(\d+) not known if open or locked$/, "$1 : ouverture inconnue");
    return (ic || "") + "Passe par " + (k ? g.replace("gates", "barrières") : "une barrière") + on.replace(/^ on /, " sur ") + " (" + w + "). Vérifiez " + (k ? "qu'elles sont ouvertes" : "qu'elle est ouverte") + " avant de partir."; }]);
  R.push([/^Up to (\d+) trails in one ride\.$/, "Jusqu'à $1 sentiers par sortie."]);
  R.push([/^road ahead (.+), ride from here$/, function (m, s) { return "route devant " + tt(s) + ", roulez à partir d'ici"; }]);
  R.push([/^Saved "(.+)"\. Find it again in Saved\.$/, "« $1 » enregistré. Retrouvez-le dans Enregistrés."]);
  R.push([/^Couldn't (delete it|save that|send it|use that file|save it|save your grade|upload|delete just now|change it just now): (.+?)\.?$/, function (m, w, e) {
    return { "delete it": "Impossible de le supprimer", "save that": "Impossible d'enregistrer ça", "send it": "Impossible de l'envoyer", "use that file": "Impossible d'utiliser ce fichier", "save it": "Impossible de l'enregistrer",
      "save your grade": "Impossible d'enregistrer votre niveau", upload: "Impossible de téléverser", "delete just now": "Impossible de supprimer pour l'instant", "change it just now": "Impossible de le changer pour l'instant" }[w] + " : " + tt(e) + "."; }]);
  R.push([/^heights every (\d+) m up close instead of 1\.5 m(, Winter photos less sharp)?$/, function (m, n, w) { return "altitudes aux " + n + " m de près au lieu de 1,5 m" + (w ? ", photos d'hiver moins nettes" : ""); }]);
  R.push([/^Area near (-?[\d.]+), (-?[\d.]+)$/, "Région près de $1, $2"]);
  R.unshift([/^Delete the saved map of (.+?)\?( Keep my home area saved on Wi-Fi turns off\.)?$/, function (m, n, h) { return "Supprimer la carte enregistrée de " + n + "?" + (h ? " « Garder ma région enregistrée par Wi-Fi » se désactive." : ""); }]);
  R.push([/^Almost there: (\d+) files? to go$/, function (m, n) { return "Presque fini : encore " + n + (n === "1" ? " fichier" : " fichiers"); }]);
  R.push([/^(.+) \(([\d.,]+ [MGk]B)\) is on this (phone|device)\. Tap Show below to see it on the map\.$/, function (m, n, s, d) {
    return n + " (" + s.replace(".", ",").replace("MB", "Mo").replace("GB", "Go").replace("kB", "ko") + ") est sur " + (d === "phone" ? "ce téléphone" : "cet appareil") + ". Touchez Afficher ci-dessous pour la voir sur la carte."; }]);
  R.push([/^in cloud above (.+)$/, function (m, h) { return "dans les nuages au-dessus de " + h; }]);
  R.push([/^Snow coming, (.+) \(cm\)$/, function (m, w) { return "Neige à venir, " + tt(w) + " (cm)"; }]);
  R.push([/^Rain instead, (.+) \(mm\)$/, function (m, w) { return "Pluie plutôt, " + tt(w) + " (mm)"; }]);
  R.push([/^Next 3 days, to (.+)$/, function (m, w) { return "3 prochains jours, jusqu'à " + tt(w); }]);
  R.push([/^Tap (Snow|Rain) to see it on the map\.$/, function (m, k) { return "Touchez " + (k === "Snow" ? "Neige" : "Pluie") + " pour la voir sur la carte."; }]);
  R.push([/^Name for (.+)$/, "Nom pour $1"]);
  R.push([/^(.+) will stop seeing unofficial trails\.$/, "$1 ne verra plus les sentiers non officiels."]);
  R.push([/^Couldn't save: (only alex can change the list\.|no connection, try again\.)$/, function (m, w) { return "Impossible d'enregistrer : " + (/alex/.test(w) ? "seul alex peut changer la liste." : "pas de connexion, réessayez."); }]);
  R.push([/^Add where most rides start \((.+)\)$/, "Ajouter l'endroit où commencent la plupart des sorties ($1)"]);
  R.push([/^Deleted (\d+) shared rides?\.$/, function (m, n) { return n + (n === "1" ? " sortie partagée supprimée." : " sorties partagées supprimées."); }]);
  R.push([/^Brought in (\d+) rides?\.( More to come: tap again\.)?( My rides now go back to (.+)\.)?$/, function (m, n, more, b, d) {
    return n + (n === "1" ? " sortie importée." : " sorties importées.") + (more ? " D'autres suivent : touchez de nouveau." : "") + (b ? " Mes sorties remontent maintenant au " + dt(d) + "." : ""); }]);
  R.push([/^(No older rides there\.|No new rides\.)( More to come: tap again\.)?( My rides now go back to (.+)\.)?$/, function (m, a, more, b, d) {
    return (/older/.test(a) ? "Aucune sortie plus ancienne." : "Aucune nouvelle sortie.") + (more ? " D'autres suivent : touchez de nouveau." : "") + (b ? " Mes sorties remontent maintenant au " + dt(d) + "." : ""); }]);
  R.push([/^Strava is connected: brought in (\d+) rides?\.( More come next time\.)?$/, function (m, n, more) { return "Strava est connecté : " + n + (n === "1" ? " sortie importée." : " sorties importées.") + (more ? " D'autres viendront la prochaine fois." : ""); }]);
  R.push([/^(\d+) m (down|up)$/, function (m, n, d) { return n + " m de " + (d === "down" ? "descente" : "montée"); }]);
  R.push([/^(One stretch|\d+ stretches) of this ride follows? no trail, path or road on OpenStreetMap\. If it's a real trail, save it: it shows on the main map with My rides, and then Add for everyone puts it on every rider's map \(or add it to OpenStreetMap\)\.$/, function (m, s) {
    return (s === "One stretch" ? "Un bout" : s.replace("stretches", "bouts")) + " de cette sortie ne sui" + (s === "One stretch" ? "t" : "vent") + " aucun sentier, chemin ou route d'OpenStreetMap. Si c'est un vrai sentier, enregistrez-le : il s'affiche sur la carte principale avec Mes sorties, puis Ajouter pour tous le met sur la carte de chaque cycliste (ou ajoutez-le à OpenStreetMap)."; }]);
  R.push([/^Looking… Ask the leader to tap Start a group (.+), and keep the phones close\.$/, function (m, w) { return "Recherche… Demandez au meneur de toucher « " + tt("Start a group " + w) + " », et gardez les téléphones proches."; }]);
  R.push([/^(\d+) mm rain$/, "$1 mm de pluie"]);
  R.push([/^(\d+) mm rain or snow \(as water\)$/, "$1 mm de pluie ou de neige (en eau)"]);
  R.push([/^(\d+) cm snow$/, "$1 cm de neige"]);
  R.push([/^Wildfire smoke at the map centre: (.+?), (under 1|\d+) µg\/m³( \(AQHI\+ \d+\))?\.(.*)$/, function (m, w, u, a, r) {
    return "Fumée des feux de forêt au centre de la carte : " + tt(w) + ", " + (u === "under 1" ? "moins de 1" : u) + " µg/m³" + (a || "") + "." + (r ? " " + tt(r.trim()) : ""); }]);
  R.push([/^Next with very little smoke: (.+)\.$/, function (m, w) { return "Prochaine période avec très peu de fumée : " + (w === "now" ? "maintenant" : tt(w + (/[ap]\.m$/.test(w) ? "." : ""))) + "."; }]);
  R.push([/^No trail you haven't ridden within (\d+) km is likely in prime loam now or in the next 3 days\.$/, "Aucun sentier non roulé dans un rayon de $1 km ne sera probablement en loam parfait maintenant ou dans les 3 prochains jours."]);
  R.push([/^(.+) of rain or snow$/, "$1 de pluie ou de neige"]);
  R.push([/^(.+) new snow$/, "$1 de neige fraîche"]);
  R.unshift([/^Picture from (.+)$/, function (m, w) { return "Photo : " + dt(w); }]);
  R.push([/^You have build (\d+)\.$/, "Vous avez la version $1."]);
  R.push([/^You're at (.+)$/, "Vous êtes à $1"]);
  R.push([/^(.+) lists this trail(?: \((.+)\))? for (.+), not for bikes\.$/, function (m, s, n, u) { return s + " répertorie ce sentier" + (n ? " (" + n + ")" : "") + " pour " + (u === "other uses" ? "d'autres usages" : tt(u)) + ", pas pour les vélos."; }]);
  R.push([/^Rider report: (.+)$/, function (m, w) { return "Rapport de cycliste : " + tt(w); }]);
  R.push([/^(\d+) min ago$/, "il y a $1 min"]);
  // ask.js (Ask in plain words), bike-trip.js, bikeparks.js, ebike.js
  function near(w) { return w === "you" ? "de vous" : w === "the middle of the map" ? "du centre de la carte" : w === "the map" ? "de la carte" : "de " + w; }
  R.push([/^No trails within (\d+) km of (.+)\.$/, function (m, k, w) { return "Aucun sentier dans un rayon de " + k + " km " + near(w) + "."; }]);
  R.push([/^No riding areas within (\d+) km of (.+)\.$/, function (m, k, w) { return "Aucun secteur de vélo dans un rayon de " + k + " km " + near(w) + "."; }]);
  R.push([/^(\d+) of (\d+) trails likely in prime loam (.+)$/, function (m, a, b, d) { return nSur(a + " of " + b) + " probablement en loam parfait " + tt(d); }]);
  R.push([/^No trail likely in prime loam (.+)$/, function (m, d) { return "Aucun sentier probablement en loam parfait " + tt(d); }]);
  R.push([/^Loam (.+) not known$/, function (m, d) { return "Loam " + tt(d) + " inconnu"; }]);
  R.push([/^Only bike parks near (.+): their trails are reached by the lifts, so no pedal loop\.$/, function (m, w) { return "Seulement des parcs de vélo près " + near(w) + " : leurs sentiers se rejoignent par les remontées, donc pas de boucle à pédaler."; }]);
  R.push([/^Each area has an easy, a classic, a technical and a big loop: the (Easy|Technical|Classic) loop is (green and blue|black and double black|blue and black) trails\.$/, function (m, k) {
    return "Chaque secteur a une boucle facile, une classique, une technique et une grande : " + { Easy: "la boucle Facile prend des sentiers verts et bleus.", Technical: "la boucle Technique prend des sentiers noirs et double noirs.", Classic: "la boucle Classique prend des sentiers bleus et noirs." }[k]; }]);
  R.push([/^Loops where the loam is best (.+)$/, function (m, d) { return "Boucles où le loam est le meilleur " + tt(d); }]);
  R.push([/^Loops near (.+)$/, function (m, w) { return "Boucles près " + near(w); }]);
  R.push([/^None of them is in prime loam (.+): the nearest are first\.$/, function (m, d) { return "Aucun n'est en loam parfait " + tt(d) + " : les plus proches sont en premier."; }]);
  R.push([/^The best (\d+) of (\d+)\. Ask for a level, new trails or an area to narrow it down\.$/, "Les $1 meilleurs sur $2. Demandez un niveau, de nouveaux sentiers ou un secteur pour préciser."]);
  R.push([/^No trail like that within (\d+) km of (.+?)\.( Nothing new was mapped there in the last 6 months\.)?$/, function (m, k, w, n) { return "Aucun sentier comme ça dans un rayon de " + k + " km " + near(w) + "." + (n ? " Rien de nouveau n'y a été cartographié dans les 6 derniers mois." : ""); }]);
  R.push([/^Couldn't find those names near (.+)\.$/, function (m, w) { return "Impossible de trouver ces noms près " + near(w) + "."; }]);
  R.push([/^Huts near (.+)$/, function (m, w) { return "Refuges près " + near(w); }]);
  R.push([/^No huts or cabins mapped within (\d+) km of (.+)\.$/, function (m, k, w) { return "Aucun refuge ni chalet cartographié dans un rayon de " + k + " km " + near(w) + "."; }]);
  var ASKW = { "ski tours": "sortie de ski", "Nordic trails": "sentier de ski de fond", "snowshoe routes": "parcours de raquette", "snowmobile trails": "sentier de motoneige" };
  R.push([/^No (ski tours|Nordic trails|snowshoe routes|snowmobile trails) like that mapped within (\d+) km of (.+)\.$/, function (m, w, k, p) { return "Aucun" + (w === "ski tours" ? "e " : " ") + ASKW[w] + " comme ça dans un rayon de " + k + " km " + near(p) + "."; }]);
  R.push([/^No stocked waters(?: with (.+?))? within (\d+) km of (.+) in the stocking reports\.$/, function (m, s, k, w) { return "Aucun plan d'eau ensemencé" + (s ? " avec " + tt(s) : "") + " dans un rayon de " + k + " km " + near(w) + " dans les rapports d'ensemencement."; }]);
  R.push([/^No (a waterfall|a viewpoint|a summit|a hut|a campsite|.+?)( with that along the way)? found within (\d+) km of (.+) on the map\. Try fewer words, or move the map and ask again\.$/, function (m, w, a, k, p) {
    var W = { "a waterfall": "chute", "a viewpoint": "point de vue", "a summit": "sommet", "a hut": "refuge", "a campsite": "camping" };
    return "Aucun" + (w === "a waterfall" ? "e " : " ") + (W[w] || tt(w)) + (a ? " avec ça en chemin" : "") + " dans un rayon de " + k + " km " + near(p) + " sur la carte. Essayez moins de mots, ou déplacez la carte et redemandez."; }]);
  R.push([/^Start a (\d+)-day moto trip from (where you are|the middle of the map|.+), (.+)$/, function (m, n, w, d) {
    return "Commencer un voyage moto de " + n + " jours " + (w === "where you are" ? "à partir d'où vous êtes" : w === "the middle of the map" ? "à partir du centre de la carte" : "à partir de " + w) + ", " + tt(d); }]);
  R.push([/^ ?\(under the forecast snow line, about ([\d,]+) m\)$/, "(sous la limite de neige prévue, environ $1 m)"]);
  R.push([/^No rides yet\. Tap a trail on the map and then 🏕 Add to bike trip on its card, or tap Plan a ride to plan a route and add it from there\.$/, "Aucune sortie pour l'instant. Touchez un sentier sur la carte, puis 🏕 Ajouter au voyage vélo sur sa fiche, ou touchez Planifier une sortie pour planifier un trajet et l'ajouter de là."]);
  R.push([/^(\d+) seats? and (\d+) bike spots? for (\d+) (?:people|person)(.*)$/, function (m, s, b, p, r) {
    return s + (s === "1" ? " place" : " places") + " et " + b + (b === "1" ? " place vélo" : " places vélo") + " pour " + p + (p === "1" ? " personne" : " personnes") + (r ? r.replace(/^: (\d+) more seats? needed/, function (x, n) { return " : il manque " + n + (n === "1" ? " place" : " places"); }).replace(/^: (\d+) more bike/, " : $1 more bike").replace(/(\d+) more bike spots? needed/, function (x, n) { return "il manque " + n + (n === "1" ? " place vélo" : " places vélo"); }) : ""); }]);
  R.push([/^Bear spray( each)?, where you can reach it on the bike$/, function (m, e) { return "Chasse-ours" + (e ? " (un chacun)" : "") + ", à portée de main sur le vélo"; }]);
  R.push([/^Chain lube( \(wet lube: damp or wet days in the forecast\))? and a rag$/, function (m, w) { return "Lubrifiant à chaîne" + (w ? " (lubrifiant humide : jours humides ou mouillés dans la prévision)" : "") + " et un chiffon"; }]);
  R.push([/^Ride snacks for (\d+) days$/, "Collations de route pour $1 jours"]);
  R.push([/^Cars park at: (.+)$/, "Les autos se stationnent à : $1"]);
  R.push([/^At the end: (.+)$/, "À la fin : $1"]);
  R.push([/^Other rides we may do: (.+)$/, "Autres sorties possibles : $1"]);
  // A trip plan's last line, every sport (Japan: 110; elsewhere 911)
  var OVERDUE = { "mountain bike trip": "un voyage de vélo de montagne", "fishing trip": "un voyage de pêche", "fishing trip on the water": "un voyage de pêche sur l'eau", "fishing trip on the ice": "un voyage de pêche sur la glace",
    "hiking trip": "une sortie de randonnée", "hunting trip": "un voyage de chasse", "motorcycle trip": "un voyage à moto", "backcountry ski trip": "une sortie de ski hors-piste" };
  R.unshift([/^If you haven't heard from us by (.+): call (110 \(police, who run mountain rescue in Japan\)|911 \(or the RCMP\)) and say we're overdue on a (.+?)\.( They call Search and Rescue\.)? Read them this plan\.$/, function (m, w, c, k, sar) {
    if (!OVERDUE[k]) return m;
    return "Si vous n'avez pas eu de nouvelles de nous avant le " + hp2when(w) + " : appelez le " + (/^110/.test(c) ? "110 (la police, qui gère le sauvetage en montagne au Japon)" : "911 (ou la GRC)") + " et dites que nous ne sommes pas revenus comme prévu d'" + OVERDUE[k] + "." + (sar ? " Ils font appel à une équipe de recherche et de sauvetage." : "") + " Lisez-leur ce plan."; }]);
  R.push([/^(.+) bike lift$/, "Remontée vélo $1"]);
  R.push([/^Lifts mapped for bikes: (.+)$/, "Remontées cartographiées pour les vélos : $1"]);
  R.push([/^(\d+) MTB trails? mapped on the hill$/, function (m, n) { return n + (n === "1" ? " sentier de vélo de montagne cartographié" : " sentiers de vélo de montagne cartographiés") + " sur la montagne"; }]);
  R.push([/^Unnamed (.+)$/, function (m, k) {
    // "Unnamed lake (Lost Lake, near Alta Lake)": the fishing data's note on where a lake with no name sits keeps its names.
    var w = / \((.+), near (.+)\)$/.exec(k), tail = w ? " (" + w[1] + ", près de " + w[2] + ")" : "";
    if (w) k = k.slice(0, w.index);
    var K = k.replace(/^./, function (c) { return c.toUpperCase(); }), f = tt(K); return f === K ? m : f + " sans nom" + tail;
  }]);   // a kind with no French stays English
  R.push([/^Alberta Parks trail report, (.+)$/, "Rapport de sentiers d'Alberta Parks, $1"]);
  R.push([/^(.+) \(Metro Vancouver\): e-bikes only on roads and parking lots, or where a posted sign allows them\.$/, "$1 (Metro Vancouver) : vélos électriques seulement sur les routes et les stationnements, ou là où un panneau les permet."]);
