  // Japan's avalanche ratings (winter.js jpNone, noFcWhy; 2026-12-31): the nearest area's own bulletins, and none right now.
  R.push([/^(Hakuba|Myoko|Kagura Tanigawa Hotaka|Tateyama|Central Hokkaido|SW Hokkaido) on nadare\.jp$/, "$1 sur nadare.jp"]);
  R.push([/^The Japan Avalanche Network has no danger rating(?: for (.+?)| here) right now\. (The Japan .+)$/, function (m, a, s) { return "Le Japan Avalanche Network n'a aucun indice de danger " + (a ? "pour " + a : "ici") + " en ce moment. " + tt(s); }]);
