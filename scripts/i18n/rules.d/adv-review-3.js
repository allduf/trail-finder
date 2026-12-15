  // Adventure moto, review fixes 2026-12-15 (ADV bug hunt M11): with no bike set up, the range lines and the map key
  // speak of "a typical bike", not "your" bike. Uses adv-hunt-2.js's AH2_D and ah2n (loaded before this file).
  R.push([new RegExp("^The nearest gas is " + AH2_D + " away as the crow flies: past a typical bike's estimated range\\.$"), function (m, d) { return "L'essence la plus proche est à " + ah2n(d) + " à vol d'oiseau : au-delà de l'autonomie estimée d'une moto type."; }]);
  R.push([new RegExp("^" + AH2_D + " from you as the crow flies, within a typical bike's estimated (\\d+) km range$"), function (m, d, k) { return "À " + ah2n(d) + " de vous à vol d'oiseau, dans l'autonomie estimée d'une moto type (" + k + " km)"; }]);
  R.push([/^past a typical bike's estimated (\d+) km range$/, "au-delà de l'autonomie estimée d'une moto type ($1 km)"]);
  R.push([/^from (.+) to (.+): more than a typical bike's estimated (\d+) km range\.$/, "de $1 à $2 : plus que l'autonomie estimée d'une moto type ($3 km)."]);
  R.push([/^is more than a typical bike's estimated (\d+) km range\.$/, "dépasse l'autonomie estimée d'une moto type ($1 km)."]);
  R.push([/^Dirt roads for a typical (.+)$/, function (m, b) { return "Chemins de terre pour une moto type (" + tt(b) + ")"; }]);
  R.push([/^Dashed: a track \(two-track\)\. Solid: a gravel road\. A typical one rides grade (\d) well\.$/, "Tirets : une piste (deux traces). Trait plein : un chemin de gravier. Une moto type roule bien la cote $1."]);
  R.push([/^(\d+) road reports saved with no signal couldn't be posted\.$/, "$1 signalements de route gardés sans signal n'ont pas pu être publiés."]);
  // A GPX track in several pieces (ride-files.js segLines)
  R.push([/^(.+) \(part (\d+)\)$/, "$1 (partie $2)"]);
  R.push([/^Part (\d+)$/, "Partie $1"]);
