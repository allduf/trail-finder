  // Adventure moto trips cut into day stages (moto-trip.js stagesOf, alex 2026-12-15).
  R.push([/^(.+), day (\d+)$/, "$1, jour $2"]);
  R.push([/^Split into (\d+) days, each ending at a mapped campsite: change any night under Where you sleep\.$/, "Divisé en $1 jours, chacun se terminant à un camping cartographié : changez une nuit sous « Où vous dormez »."]);
  R.push([/^Split into (\d+) days, (\d+) of (\d+) nights ending at a mapped campsite: change any night under Where you sleep\.$/, "Divisé en $1 jours, $2 nuits sur $3 se terminant à un camping cartographié : changez une nuit sous « Où vous dormez »."]);
  R.push([/^Split into (\d+) days by distance \(no campsite mapped near the route\)\.$/, "Divisé en $1 jours selon la distance (aucun camping cartographié près de l'itinéraire)."]);
