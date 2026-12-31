  // Hiking's main trail as a part of the hike's length (hike.js renderHike).
  R.push([/^([\d.,]+ k?m) of it is the main trail, from the start to the far end; the rest is side branches\.$/, function (m, d) { return d.replace(".", ",").replace(/(\d),(\d{3})/, "$1 $2") + " de cette longueur forment le sentier principal, du départ jusqu'au bout ; le reste, ce sont des embranchements."; }]);
