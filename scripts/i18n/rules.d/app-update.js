  // The "New version of the app" card (app-update.js, alex 2026-12-13): which build is out, and which one the phone has.
  R.push([/^Build (\d+) is ready for you in TestFlight\.(?: You have build (\d+)\.)?$/, function (m, b, h) { return "La version " + b + " vous attend dans TestFlight." + (h ? " Vous avez la version " + h + "." : ""); }]);
  R.push([/^Build (\d+) is out for testers in Google Play\.(?: You have build (\d+)\.)?$/, function (m, b, h) { return "La version " + b + " est offerte aux testeurs dans Google Play." + (h ? " Vous avez la version " + h + "." : ""); }]);
