  // MTB bug hunt pass 5 (2026-12-18, B12): the Today line's source and time ("Environment Canada, 9:15 a.m."); the time
  // is already in French (tfAsOf).
  R.push([/^Environment Canada, (.+)$/, "Environnement Canada, $1"]);
