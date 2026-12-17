  // Levels from a club, resort or official list (ratings.js HAND entries with src, e.g. the Columbia Valley Cycling Society's
  // Recreation Sites and Trails BC ratings, 2026-12-16): "Rated blue by <source>. It has no rating on OpenStreetMap yet."
  // A rider's own level (", who rides it") has its own wording and is left out here. Helpers are named cr* so they never clash.
  var CR_LV = { "green": "vert", "blue": "bleu", "black": "noir", "double black": "double noir", "pro line": "ligne pro" };
  function crSrc(s) { return tw(s).replace("Recreation Sites and Trails BC rating", "cote de Sites et sentiers récréatifs de la C.-B."); }
  R.push([/^Rated (green|blue|black|double black|pro line) by (?!.*, who rides it)(.+?)\. (It has no rating on OpenStreetMap yet|OpenStreetMap rates it differently)\.$/, function (m, l, s, o) { return "Coté " + CR_LV[l] + " par " + crSrc(s) + ". " + (o.indexOf("no rating") >= 0 ? "Pas encore de cote sur OpenStreetMap." : "OpenStreetMap le cote autrement."); }]);
  R.push([/^(?!.*, who rides it)(.+) calls it a mountain bike trail$/, function (m, s) { return crSrc(s) + " le décrit comme un sentier de vélo de montagne"; }]);
