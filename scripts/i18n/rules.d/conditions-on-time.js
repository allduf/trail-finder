  // Day ride's card when a wildfire list wasn't read for a week and another source didn't load either (moto-day.js).
  R.push([/^\(couldn't load (.+)\)$/, function (m, x) { return "(impossible de charger : " + x.split(", ").map(function (s) { return tt(s); }).join(", ") + ")"; }]);
