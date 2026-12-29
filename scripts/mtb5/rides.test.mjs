// MTB bug hunt pass 5 (2026-12-18), rides and sharing: the parts that are plain logic, run in node with no browser.
// `node scripts/mtb5/rides.test.mjs` exits 1 on a failure. Each check names the finding it guards (D1...D9, B7).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const src = (f) => readFileSync(root + f, "utf8");
globalThis.window = globalThis;
globalThis.indexedDB = {};
(0, eval)(src("ride-stats.js"));
(0, eval)(src("ride-files.js"));
const S = window.tfRideStats, RF = window.tfRideFiles;
const bad = [];
const check = (ok, what) => { if (!ok) bad.push(what); };

// ---------- D6: no climb across a Pause ----------
// What the hunter rode: 2 km flat at 600 m, Pause, a shuttle up, on again at 1,100 m and 2 km down to 900 m: climb 500.
{
  const pts = []; let t = 1750000000000;
  for (let i = 0; i <= 400; i++) pts.push([50.1 + i * 0.000045, -122.9, 600, t += 1000, 5]);
  const brk = pts.length; t += 25 * 60000;
  for (let i = 0; i <= 400; i++) pts.push([50.2 + i * 0.000045, -122.8, 1100 - i * 0.5, t += 1000, 5]);
  const st = S.statsOf(pts, pts[0][3], t, [brk]);
  check(st.climb === 0, `D6: a ride paused at 600 m and carried on at 1,100 m counts ${st.climb} m of climb (0 expected)`);
  check(Math.abs(st.descent - 200) <= 4, `D6: its descent is ${st.descent} m (200 expected)`);
  const one = S.statsOf(pts, pts[0][3], t, []);
  check(one.climb === 500, `D6: the same points with no Pause should still climb 500 m, got ${one.climb}`);
  // heights from the map (mapClimb): the cut follows the sampled points
  const ud = S.upDown([600, 600, 1100, 1000, 900], new Set([2]));
  check(ud.up === 0 && ud.down === 200, `D6: upDown with a cut gives up ${ud.up}, down ${ud.down} (0 and 200 expected)`);
  check(S.upDown([600, 700, 650]).up === 100, "D6: upDown with no cuts changed");
  for (const f of ["navigate.js", "ride.html"]) check(/async function mapClimb\(pts, breaks\)/.test(src(f)) && /upDown\([^\n]*, cuts\)/.test(src(f)), `D6: ${f} mapClimb does not cut the map's heights at a Pause`);
}

// ---------- D4: FIT sports ----------
function fit({ sport, t0, n, lat0, alt }) {
  const out = [];
  const u8 = (v) => out.push(v & 255), u16 = (v) => { u8(v); u8(v >> 8); }, u32 = (v) => { v >>>= 0; u8(v); u8(v >>> 8); u8(v >>> 16); u8(v >>> 24); };
  const def = (local, global, fields) => { u8(0x40 | local); u8(0); u8(0); u16(global); u8(fields.length); fields.forEach((f) => { u8(f[0]); u8(f[1]); u8(f[2]); }); };
  const semi = (d) => Math.round(d * 2 ** 31 / 180);
  def(0, 20, [[253, 4, 0x86], [0, 4, 0x85], [1, 4, 0x85], [2, 2, 0x84], [78, 4, 0x86]]);
  const fitT = Math.round((t0 - 631065600000) / 1000);
  for (let i = 0; i < n; i++) { u8(0); u32(fitT + i * 2); u32(semi(lat0 + i * 0.00006)); u32(semi(-115.35)); u16(0xffff); u32(Math.round((alt + i * 0.1 + 500) * 5)); }
  def(1, 18, [[253, 4, 0x86], [5, 1, 0x00], [6, 1, 0x00]]); u8(1); u32(fitT + n * 2); u8(sport); u8(0);
  const data = Buffer.from(out), head = Buffer.alloc(14);
  head[0] = 14; head[1] = 0x20; head.writeUInt16LE(2140, 2); head.writeUInt32LE(data.length, 4); head.write(".FIT", 8);
  return Buffer.concat([head, data, Buffer.from([0, 0])]);
}
const jan = Date.parse("2026-01-16T18:00:00Z"), jul = Date.parse("2026-07-16T16:00:00Z");
for (const [sport, month, want, why] of [[21, jan, "mtb", "an e-bike ride in January at 1,400 m"], [2, jan, "mtb", "a bike ride in January at 1,400 m"], [17, jul, "hike", "a hike"], [1, jul, "hike", "a run"], [11, jul, "hike", "a walk"], [13, jan, "ski", "a ski day"]]) {
  const buf = fit({ sport, t0: month, n: 300, lat0: 51.08, alt: 1400 });
  const got = await RF.read({ arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });
  const kind = RF.kindOf({ sport: got.sport, title: "Morning", start: got.points[0][3], points: got.points });
  check(kind === want, `D4: a FIT file of ${why} (sport ${sport}, read as "${got.sport}") is filed as ${kind}, not ${want}`);
}
check(/e\[-_ \]\?\(mountain \)\?bik/.test(src("share.js")), "D4: share.js does not read the FIT e-bike type as an e-bike");
// The import on MTB's My rides tags a file with no type as a bike ride
check(/SP === "mtb" && !sid && !ride\.sport[^\n]*ride\.sport = "mtb"/.test(src("ride.html")), "D4: ride.html does not tag an import with no type as an MTB ride");

// ---------- B7 (and D4): Season counts a ride in the sport My rides files it under ----------
{
  const s = src("season.js"), a = s.indexOf("const SPECIAL"), b = s.indexOf("function metres");
  const sportOfRide = (0, eval)("(() => { const SPORTS = { mtb: 1, ski: 1, hike: 1, fish: 1, hunt: 1, moto: 1 }; " + s.slice(a, b) + " return sportOfRide; })()");
  const pts = (h) => [[50.1, -122.9, h], [50.11, -122.91, h + 50]];
  const D = (d) => Date.parse(d);
  const rides = [
    [{ sport: "mtb", title: "Evening ride", start: D("2026-07-01"), points: pts(700) }, "mtb"],
    [{ sport: "", title: "Ski tour, the col", start: D("2026-01-10"), points: pts(1900) }, "ski"],
    [{ sport: "", title: "Morning", start: D("2026-01-10"), points: pts(1900) }, "ski"],
    [{ sport: "BackcountrySki", title: "Morning", start: D("2026-01-10"), points: pts(1900) }, "ski"],
    [{ sport: "Snowshoe", title: "x", start: D("2026-02-02"), points: pts(900) }, "ski"],
    [{ sport: "Hike", title: "x", start: D("2026-08-10"), points: pts(1500) }, "hike"],
    [{ sport: "Run", title: "x", start: D("2026-08-10"), points: pts(200) }, "hike"],
    [{ sport: "hiking", title: "x", start: D("2026-08-10"), points: pts(200) }, "hike"],
    [{ sport: "motorcycling", title: "x", start: D("2026-08-10"), points: pts(200) }, "moto"],
    [{ sport: "MountainBikeRide", title: "x", start: D("2026-11-02"), points: pts(1390) }, "mtb"],
    [{ sport: "Swim", title: "x", start: D("2026-08-10"), points: pts(10) }, null],
    // A GPX with <type>1</type> or <type>2</type> (the numeric bike types some apps and watches write) is saved with that
    // number as its sport: My rides files it under MTB, and Season counted it in no sport (code review 2026-12-18).
    [{ sport: "1", title: "Morning Ride", start: D("2026-07-01"), points: pts(700) }, "mtb"],
    [{ sport: "2", title: "x", start: D("2026-07-01"), points: pts(700) }, "mtb"],
    [{ sport: "cycling", title: "x", start: D("2026-07-01"), points: pts(700) }, "mtb"],
  ];
  for (const [r, want] of rides) {
    const got = sportOfRide(r), kind = RF.kindOf(r);
    check(got === want, `B7: Season counts a ride of type "${r.sport}" named "${r.title}" as ${got}, not ${want} (My rides: ${kind})`);
    if (want) check(kind === want, `B7: My rides files a ride of type "${r.sport}" named "${r.title}" as ${kind}, not ${want}`);
  }
}

// ---------- D8: the map's My rides fills nothing in across a Pause ----------
{
  const s = src("rides.js"), a = s.indexOf("  const CELL = "), b = s.indexOf("  // For one trail (a list of lines)");
  const api = (0, eval)("(() => { const STEP_M = 10, NEAR_M = 25;\n" + s.slice(a, b) + "\n return { set: (r) => { rides = r; buildGrid(); }, near: (lat, lon) => ridesNear(lat, lon).size }; })()");
  // Two pieces 1.2 km apart (a shuttle): the middle of the jump is on no ride
  const ride = { points: [[50.1, -122.9], [50.1005, -122.9], [50.111, -122.9], [50.1115, -122.9]], start: 1 };
  api.set([{ ...ride, breaks: [2] }]);
  check(api.near(50.105, -122.9) === 0, "D8: a point under the straight jump across a Pause counts as ridden");
  check(api.near(50.1002, -122.9) === 1, "D8: a point between two fixes of the same piece is no longer filled in");
  api.set([ride]);
  check(api.near(50.105, -122.9) === 1, "D8: a ride with no Pause should still be filled between its points");
  check(/points: pts, breaks \}/.test(s), "D8: the light copy of a ride drops its breaks");
}

// ---------- D1: the kept-back rides are part of the account's settings, every device's ----------
{
  const s = src("account.js");
  const list = /const SETTINGS = \[([\s\S]*?)\];/.exec(s)[1];
  check(/"shareKeep"/.test(list), "D1: the rides kept back from sharing are not saved to the account");
  const a = s.indexOf("    shareKeep: (a, b) => {"), b = s.indexOf("    planGone: (a, b) => {");
  const merge = a < 0 ? null : (0, eval)("(() => { const jparse = (v, d) => { try { const x = JSON.parse(v); return x == null ? d : x; } catch { return d; } }; return ({\n" + s.slice(a, b) + "\n}).shareKeep; })()");
  check(!!merge, "D1: account.js has no merge for the kept-back rides");
  if (merge) {
    const J = JSON.stringify, P = JSON.parse;
    const both = P(merge(J({ a: [10, 1] }), J({ b: [20, 2] })));
    check(both.a && both.b, "D1: two devices' kept-back rides are not both kept");
    check(merge(J({ a: [10, 1] }), null) === J({ a: [10, 1] }) && merge(null, J({ a: [10, 1] })) === J({ a: [10, 1] }), "D1: a list on one side only is lost");
    check(merge(null, null) === null, "D1: nothing on both sides should stay nothing");
    check(P(merge(J({ a: [10, 1] }), J({ a: [30, 0] }))).a[1] === 0, "D1: a ride shared again later on another device stays kept back");
    check(P(merge(J({ a: [40, 2] }), J({ a: [30, 0] }))).a[1] === 2, "D1: a ride kept back later on another device is shared again");
    check(P(merge(J({ a: [40, 2] }), J({ a: [40, 1] }))).a[1] === 1 && P(merge(J({ a: [40, 1] }), J({ a: [40, 2] }))).a[1] === 1, "D2: a delete that went through on one device is asked again on the other");
    check(merge(J({ a: [10, 1], b: [20, 2] }), J({ b: [20, 2], a: [10, 1] })) === merge(J({ b: [20, 2], a: [10, 1] }), J({ a: [10, 1], b: [20, 2] })), "D1: the merge depends on which side is the device");
  }
  // Signing out takes the list off the device (after the last save), so the next rider on this phone starts without it
  const prefs = /const PREFS = new Set\(\[([^\]]*)\]/.exec(s)[1];
  check(!/shareKeep/.test(prefs), "D1: the kept-back rides stay on the phone for the next rider after Sign out");
}

// ---------- D9: nothing the phone's GPS kept during a Pause is added to the ride ----------
check(/tfGps\.leftover && !cur\.end && !cur\.paused && await tfGps\.leftover\(cur\.points(?:, cur\.sport)?\)/.test(src("navigate.js")), "D9: Ride mode adds the GPS fixes kept during a Pause when the app reopens");
check(/!rec\.end && !rec\.paused && [^\n]*tfGps\.leftover\(rec\.points(?:, rec\.sport)?\)/.test(src("ride.html")), "D9: ride.html adds the GPS fixes kept during a Pause when the page reopens");

if (bad.length) { console.error(`${bad.length} problem(s):\n- ` + bad.join("\n- ")); process.exit(1); }
console.log("MTB pass 5, rides and sharing: all logic checks passed.");
