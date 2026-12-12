  // Phone test round 4 (2026-12-11): a planned stocking date on a fishing spot card ("2027 (planned)", "Spring (planned)").
  R.push([/^(.+) \(planned\)$/, function (m, a) { return tt(a) + " (prévu)"; }]);
