  // Adventure moto sidecar (moto.js SIDECAR_CAP, closuresOf type "narrow", renderSpot), alex 2026-12-17.
  R.push([/^grade (\d) at most, and routes go around ways mapped as paths or trails \(likely too narrow\)\.$/, "cote $1 au maximum, et les itinéraires contournent les voies cartographiées comme sentiers (probablement trop étroits)."]);
  R.push([/^Mapped as a path or trail: (.+)$/, "Cartographié comme sentier : $1"]);
  R.push([/^likely too narrow for a sidecar \(mapped ([\d.]+) m wide\)$/, function (m, w) { return "probablement trop étroit pour un side-car (largeur cartographiée : " + w.replace(".", ",") + " m)"; }]);
  R.push([/^likely too narrow for a sidecar \(mapped as a path or trail\)$/, "probablement trop étroit pour un side-car (cartographié comme sentier)"]);
