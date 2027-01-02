// Hut card's booking box (winter.js bookHtml), monthly hut check 2027-01-01: the beds and the checked date stayed in English.
R.push([/^(?:(.+) · )?Sleeps (\d+)$/, function (m, a, n) { return (a ? (a === "Free" ? "Gratuit" : a) + " · " : "") + n + (n === "1" ? " place pour dormir" : " places pour dormir"); }]);
R.unshift([/^, checked (\d{4}-\d{2}-\d{2})$/, ", vérifié le $1"]);
