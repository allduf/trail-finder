// A river gauge with a level but no usual for the month: "Level 6.55 m" stayed English on a French card (2027-01-01).
R.push([/^Level ([\d.]+) m$/, function (m, a) { return "Niveau " + a.replace(".", ",") + " m"; }]);
// Fishing's Land line keeps ParcelMap BC's fact apart from its own ask (2027-01-01).
R.push([/^ParcelMap BC lists this titled parcel's owner as (.+)\.$/, function (m, o) {
  var O = { "local government": "une administration locale", private: "un propriétaire privé", federal: "le gouvernement fédéral", provincial: "le gouvernement provincial", municipal: "une municipalité", "crown agency": "un organisme de la Couronne", "first nation": "une Première Nation", "mixed ownership": "plusieurs types de propriétaires", unclassified: "non classé", "not given": "non indiqué", none: "aucun", "untitled provincial": "provincial sans titre", "untitled federal": "fédéral sans titre" };
  return "ParcelMap BC indique comme propriétaire de cette parcelle titrée : " + (O[o] || tt(o)) + "."; }]);
