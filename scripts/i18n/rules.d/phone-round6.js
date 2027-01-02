  // Phone test round 6 (2026-12-25): the map's credits (i button). Two credits share one text piece: "(CC BY 4.0), Smoke:".
  var CREDIT = { "Smoke": "Fumée", "Clouds": "Nuages", "Satellite clouds": "Nuages par satellite", "Radar": "Radar", "Forecast": "Prévision", "Sun and shade: an estimate from": "Soleil et ombre : une estimation à partir de",
    "Elevation lines": "Courbes de niveau", "Land": "Terres", "Crown land": "Terres publiques", "Private land": "Terres privées", "Lots": "Lots", "Roads": "Routes", "Forest": "Forêt", "Burns": "Brûlis", "Cut blocks": "Blocs de coupe", "Wetlands": "Milieux humides", "Terrain": "Terrain",
    "Slope angle": "Inclinaison des pentes", "Slope direction": "Orientation des pentes", "Flats": "Plats", "Ski heatmap": "Carte de chaleur ski", "Snow cover": "Couverture de neige", "Photos": "Photos", "Avalanche forecast": "Prévision d'avalanche",
    "snow level": "limite pluie-neige", "Snow (estimate): middle value of up to 3 weather models through": "Neige (estimation) : valeur médiane d'au plus 3 modèles météo par" };
  R.push([/^((?:\([^()]+\))?, )((?:Smoke|Clouds|Satellite clouds|Radar|Forecast|Elevation lines|Land|Crown land|Private land|Lots|Roads|Forest|Burns|Cut blocks|Wetlands|Terrain|Slope angle|Slope direction|Flats|Ski heatmap|Snow cover|Photos|Avalanche forecast|snow level)(?=:$)|Sun and shade: an estimate from$|Snow \(estimate\): middle value of up to 3 weather models through$)(:?)$/, function (m, a, b, c) { return a + CREDIT[b] + (c ? "\u00a0:" : ""); }]);
  R.push([/^(\([^()]+\)), ((?:Forest loss|Rider heatmap|Lake depth): .+)$/, function (m, a, b) { return a + ", " + tt(b); }]);
  R.push([/^(.+) doesn't publish a lift status the app can read yet\.$/, function (m, a) { return (a === "This resort" ? "Cette station" : a) + " ne publie pas encore d'état des remontées que l'application peut lire."; }]);
  // What a trail's photos are: "4 photos from Whistler Blackcomb's website, labelled with this trail's name. Tap one ..."
  R.push([/^(?:(\d+) photos? from (.+)'s website, labelled with this trail's name\. ?)?(?:(\d+) photos? (linked to this trail on the map|taken on or within (\d+) m of the trail), from (.+?)\. ?)?(Tap one for its author and licence\.)?$/, function (m, n, src, k, how, d, from, tap) {
    if (!n && !k) return m;
    var ph = function (x) { return x + " photo" + (+x > 1 ? "s" : ""); }, and = function (x) { return x.replace(/ and /g, " et "); }, out = [];
    if (n) out.push(ph(n) + " du site Web de " + and(src) + ", au nom de ce sentier.");
    if (k) out.push(ph(k) + (d ? " prise" + (+k > 1 ? "s" : "") + " sur le sentier ou à moins de " + d + " m" : " liée" + (+k > 1 ? "s" : "") + " à ce sentier sur la carte") + ", de " + and(from) + ".");
    if (tap) out.push(tt(tap));
    return out.join(" ");
  }]);
