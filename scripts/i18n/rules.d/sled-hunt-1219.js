  // Snowmobile hunt 2026-12-19 (C1): a trail card's Club line names only what the club has.
  R.push([/^\((.+), (\S+ (?:km|mi)) away\): grooming report$/, "($1, à $2) : rapport de damage"]);
  R.push([/^\((.+), (\S+ (?:km|mi)) away\): trail pass$/, "($1, à $2) : droit d'accès aux sentiers"]);
  R.push([/^\((.+), (\S+ (?:km|mi)) away\): the club's details$/, "($1, à $2) : renseignements du club"]);
  R.push([/^\((.+), (\S+ (?:km|mi)) away\): club updates$/, "($1, à $2) : nouvelles du club"]);
  R.push([/^\((.+), (\S+ (?:km|mi)) away\): club updates and trail pass$/, "($1, à $2) : nouvelles du club et droit d'accès aux sentiers"]);
