  // Japan second look (2027-01-01): the calendar alarm of a trip in Japan, and the list of Japan's ski touring areas.
  R.push([/^Not heard from (.+)\? The plan has who to call$/, function (m, w) { return "Pas de nouvelles de " + (w === "your friend" ? "votre proche" : w) + "? Le plan dit qui appeler"; }]);
  R.push([/^(\d+) touring areas?\. Tap one for access, huts, rules and avalanche info\.$/, "$1 secteurs de ski de randonnée. Touchez-en un pour voir l'accès, les refuges, les règles et l'info avalanche."]);
