  // Hiking's there and back with no climb of its own: "(9.2 km)" reads "(9,2 km)".
  R.push([/^\(([\d.,]+ k?m)\)$/, function (m, d) { return "(" + d.replace(".", ",").replace(/(\d),(\d{3})/, "$1 $2") + ")"; }]);
