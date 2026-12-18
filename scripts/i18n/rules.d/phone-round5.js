  // Phone test round 5 (2026-12-18): Fishing's conditions say their source and time under the numbers.
  R.push([/^Weather from Open-Meteo · as of (\d.*)$/, "Météo d'Open-Meteo · en date de $1"]);
  R.push([/^As of (\d.*)$/, "En date de $1"]);
