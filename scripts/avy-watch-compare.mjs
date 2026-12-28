// Avalanche watch (avy-watch.mjs): the app against Avalanche Canada, bulletin by bulletin. "Today" is the day where each
// bulletin's area is, as in the app since 2026-12-25: at 10:18 PM in B.C. it is past midnight in the Chic-Chocs, and the
// watch, still on B.C.'s day, pushed "2026-12-27 is missing in the app" to alex's phone while the app was right
// (2026-12-27). Checked by scripts/avy-watch-test.mjs.
const BANDS = ["alp", "tln", "btl"];
export const short = (t) => { t = String(t || ""); return t.length > 60 ? t.slice(0, 57) + "..." : t; };

export function compare(av, app, now = Date.now()) {
  const wrong = [];   // the app shows something Avalanche Canada doesn't (fails the run)
  const dayOf = (p) => new Date(now).toLocaleDateString("en-CA", { timeZone: p.tz });   // today where the bulletin's area is
  if (!app.areas) { wrong.push("The app didn't read Avalanche Canada live (tfSki.avyAreas stayed empty for a minute): it may be showing only its saved copy."); return wrong; }
  const appById = new Map(app.areas.map((a) => [a.id, a]));
  const outlined = new Set(av.areas.map((a) => a.id));
  for (const p of av.products) {
    const a = appById.get(p.areaId), f = a && a.forecast;
    const where = short(p.title) || p.areaId;
    if (!a) { if (outlined.has(p.areaId)) wrong.push(`${where}: the app has no area for this bulletin (area ${p.areaId.slice(0, 10)})`); continue; }
    if (!f) { wrong.push(`${where}: the app has the area but no bulletin`); continue; }
    if (f.id !== p.id) wrong.push(`${where}: the app has bulletin ${String(f.id).slice(0, 8)} issued ${f.issued}, Avalanche Canada ${p.id.slice(0, 8)} issued ${p.issued}`);
    if (Date.parse(f.validUntil) !== Date.parse(p.validUntil)) wrong.push(`${where}: valid until ${f.validUntil} in the app, ${p.validUntil} at Avalanche Canada`);
    const want = p.days.filter((d) => d.date >= dayOf(p));
    for (const d of want) {
      const g = f.days.find((x) => x.date === d.date);
      if (!g) { wrong.push(`${where}: ${d.date} is missing in the app`); continue; }
      const off = BANDS.filter((b) => g[b] !== d[b]);
      if (off.length) wrong.push(`${where}, ${d.date}: ${off.map((b) => `${b} ${g[b]} in the app, ${d[b]} at Avalanche Canada`).join("; ")}`);
    }
    for (const g of f.days) if (!want.some((d) => d.date === g.date)) wrong.push(`${where}: the app has a day (${g.date}) Avalanche Canada doesn't give`);
  }
  const byArea = new Map(av.products.map((p) => [p.areaId, p]));
  for (const pt of app.at) {
    const p = byArea.get(pt.id), where = short(p ? p.title : "") || `area ${pt.id.slice(0, 10)}`, t = pt.today || { none: "nothing" };
    if (pt.appArea !== pt.id) { wrong.push(`${where}: at ${pt.lat}, ${pt.lon} (${pt.km} km inside) the app finds ${pt.appArea ? "another area (" + pt.appArea.slice(0, 10) + ")" : "no area"}`); continue; }
    const d = p && !(p.validUntil && Date.parse(p.validUntil) < now) ? p.days.find((x) => x.date === dayOf(p)) : null;
    const has = d && BANDS.some((b) => d[b]);
    if (t.bands && t.bands.length) {
      if (!d) { wrong.push(`${where}: the Today card shows ratings at ${pt.lat}, ${pt.lon}, Avalanche Canada gives none for today`); continue; }
      const off = t.bands.filter(([b, r]) => d[b] !== r);
      if (off.length) wrong.push(`${where}: the Today card at ${pt.lat}, ${pt.lon} shows ${off.map(([b, r]) => `${b} ${r} (Avalanche Canada ${d[b]})`).join(", ")}`);
    } else if (has && !(p.early && t.none === "early")) {
      // Nothing shown while Avalanche Canada has today's ratings (the early season bulletin's mix of a level and
      // "early season" is left out on purpose: the card says why).
      wrong.push(`${where}: the Today card shows no ratings at ${pt.lat}, ${pt.lon} (${t.none === "old" ? "an expired bulletin" : t.none}) while Avalanche Canada gives ${BANDS.map((b) => d[b]).join("/")} for today`);
    }
  }
  return wrong;
}
