// Japan's towns as the Japan Meteorological Agency names them for its warnings (class20 areas), for camper stop cards
// (japan-snow.js tfJpAlerts.town): code -> [office file, English name, south, west, north, east]. Built from JMA's
// own area.json (names, offices) and class20relm.json (each town's box), so the app can find a stop's town without
// asking JMA first (also with no signal). Run by hand when JMA changes towns: node scripts/jma-towns.mjs
import { writeFileSync } from "node:fs";
const C = "https://www.jma.go.jp/bosai/common/const/";
const [area, relm] = await Promise.all(["area.json", "class20relm.json"].map((f) => fetch(C + f).then((r) => { if (!r.ok) throw new Error(f + " " + r.status); return r.json(); })));
const r4 = (x) => Math.round(x * 1e4) / 1e4, out = {};
for (const [code, t] of Object.entries(area.class20s)) {
  const b = relm[code], c15 = area.class15s[t.parent], c10 = c15 && area.class10s[c15.parent];
  if (!b || !c10 || !area.offices[c10.parent]) continue;
  out[code] = [c10.parent, t.enName || t.name, r4(b.sw[0]), r4(b.sw[1]), r4(b.ne[0]), r4(b.ne[1])];
}
if (Object.keys(out).length < 1500) throw new Error("only " + Object.keys(out).length + " towns");
writeFileSync(new URL("../data/jma-towns.json", import.meta.url), JSON.stringify({ source: "Japan Meteorological Agency (jma.go.jp/bosai/common/const)", built: new Date().toISOString().slice(0, 10), towns: out }));
console.log(Object.keys(out).length, "towns");
