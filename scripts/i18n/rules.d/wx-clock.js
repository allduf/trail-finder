  // The radar, smoke and clouds sliders' hour (phone test round 6, B4): "Today 3 p.m." (the other days have their rule).
  R.unshift([/^Today (\d{1,2}) ([ap])\.m\.?$/, function (m, h, a) { return "Aujourd'hui " + ((+h % 12) + (a === "p" ? 12 : 0)) + " h"; }]);
