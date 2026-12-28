// The avalanche watch goes by the day where each bulletin's area is (scripts/avy-watch-compare.mjs). What alex saw,
// 2026-12-27 at 10:18 PM in B.C.: "Avalanche watch: app differs. Chic-Chocs: 2026-12-27 is missing in the app", past
// midnight in Quebec, where the app had rightly moved on to Monday. Real differences must still be found.
// Run: node scripts/avy-watch-test.mjs (phone test).
import { compare } from "./avy-watch-compare.mjs";

let bad = 0;
const ok = (cond, what) => { console.log(`${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) bad++; };
const day = (date, alp, tln = 0, btl = 0) => ({ date, alp, tln, btl });
const S = day("2026-12-27", 1), M = day("2026-12-28", 2), until = "2026-12-28T23:00:00Z";
const product = (tz) => ({ id: "b1", areaId: "a1", title: "Chic-Chocs", issued: "2026-12-25T21:30:19Z", validUntil: until, tz, days: [S, M], early: false });
const app = (days, today) => ({ areas: [{ id: "a1", name: "Chic-Chocs", forecast: { id: "b1", validUntil: until, days } }], at: [{ id: "a1", lat: 48.9, lon: -66.1, km: 5, appArea: "a1", today: { none: "", bands: ["alp", "tln", "btl"].map((b) => [b, today[b]]) } }] });
const run = (tz, a, at) => compare({ products: [product(tz)], areas: [{ id: "a1" }] }, a, Date.parse(at));
const late = "2026-12-28T05:18:00Z", QC = "America/New_York", BC = "America/Vancouver";

let w = run(QC, app([M], M), late);
ok(!w.length, `10:18 PM in B.C., past midnight in Quebec, the app on Monday: no difference${w.length ? ` (${w[0]})` : ""}`);
w = run(QC, app([S, M], S), late);
ok(w.length === 2, `the same minute, the app still on Sunday there: found (${w.length})`);
w = run(QC, app([S, M], S), "2026-12-28T04:30:00Z");
ok(!w.length, `half an hour before midnight in Quebec, the app on Sunday: no difference${w.length ? ` (${w[0]})` : ""}`);
w = run(BC, app([M], M), late);
ok(w.some((x) => /2026-12-27 is missing in the app/.test(x)), "a B.C. bulletin with its own Sunday missing at 10:18 PM: found");
w = run(QC, app([{ ...M, alp: 3 }], { ...M, alp: 3 }), late);
ok(w.length === 2 && w.every((x) => /alp 3/.test(x)), "a wrong level: found on the bulletin and the Today card");

if (bad) { console.log(`${bad} failed`); process.exit(1); }
console.log("Avalanche watch day checks passed");
