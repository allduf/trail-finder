  // Skiing's Today card: places with the same reason for no avalanche rating, named once (2027-01-02).
  R.push([/^No rating for (.+) either\.$/, function (m, n) { return "Aucun indice non plus pour " + n + "."; }]);
