  // Skiing's search box: Japan's ski resorts (winter.js localHits, 2026-12-22)
  R.push([/^(\d+) ski resorts · Japan · (.+)$/, function (m, n, d) { return n + " stations de ski · Japon · " + d; }]);
  R.push([/^Ski resort · Japan · (.+)$/, function (m, d) { return "Station de ski · Japon · " + d; }]);
