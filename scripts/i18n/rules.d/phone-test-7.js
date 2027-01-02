  // Deep phone test round 7 (2027-01-01).
  // Who rated a trail (ratings.js, lists without a grade in quotes): "Rated blue by the Resort Municipality of Whistler (Cut
  // Yer Bars)." stayed wholly in English. Only the sources ratings.js knows, so a club's own sentence keeps its rule.
  (function () {
    var LV = { "green": "vert", "blue": "bleu", "black": "noir", "double black": "double noir", "pro line": "ligne pro" };
    var SRC = ["Sépaq", "the City of Ottawa", "Utah's trail data (UGRC)", "Pennsylvania state parks", "the Resort Municipality of Whistler", "the Columbia Shuswap Regional District", "the Fernie Trails Alliance",
      "the Regional District of Okanagan-Similkameen", "the Cranbrook Community Forest Society trail map", "the Greater Vernon trail map (City of Vernon, Tourism Vernon)", "the Kimberley Nature Park Society trail guide",
      "the District of Squamish", "the City of Kamloops"].map(function (s) { return s.replace(/[()]/g, "\\$&"); }).join("|");
    var END = { "": "", " Their rating is for everyone on the trail, not only bikes.": " Leur cote est pour tous les usagers du sentier, pas seulement les vélos.",
      " It is the City's general park level for everyone on the trail, not a bike grade.": " C'est le niveau général de parc de la Ville, pour tous les usagers du sentier, pas une cote de vélo." };
    R.unshift([new RegExp("^Rated (?:“(.+)”|(" + Object.keys(LV).join("|") + ")) by (" + SRC + ")( \\(.+\\))?\\.(" + Object.keys(END).slice(1).join("|").replace(/\./g, "\\.") + ")?$"),
      function (m, q, l, s, n, e) { return "Coté " + (q ? "« " + tw(q) + " »" : LV[l]) + " par " + srcFr(s) + (n || "") + "." + END[e || ""]; }]);
  })();
  // A wind arrow's own letters, alone in an hourly table: W is O in French.
  R.push([/^(W|SW|NW|WSW|WNW|SSW|NNW)$/, function (m, d) { return d.replace(/W/g, "O"); }]);
  // Manitoba's provincial forests, by name (crownland.js).
  R.push([/^Crown land \((.+) Provincial Forest\)$/, "Terre publique (forêt provinciale $1)"]);
  // A forest whose name has no "Provincial Forest" in it ("Duck Mountain"), or any place with no line of its own.
  R.push([/^Crown land \((.+)\)$/, "Terre publique ($1)"]);
