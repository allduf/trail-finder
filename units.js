// Units: metric (km, m; later °C, km/h, cm, mm) or imperial (mi, ft; later °F, mph, in), alex 2026-12-07 (North America
// groundwork). For now only alex's own devices (tf-admin, friends.js) see the setting and can turn imperial on:
// everyone else keeps metric, the same text as before (alex: "build that on the side and dont share it with the
// tester for now"). Each script keeps its own metric wording and asks this file only when imperial is on:
//   const U = window.tfUnits;  U && U.imp() ? U.dist(m) : <the metric text as before>
// Picked in More > Settings > Units (index.html hubHtml); the page reloads so every list and card redraws.
(() => {
  const KEY = "tf:units";
  const admin = () => { try { return localStorage.getItem("tf-admin") === "1"; } catch { return false; } };
  let pick = "metric";
  try { pick = JSON.parse(localStorage.getItem(KEY) || '"metric"') === "imperial" ? "imperial" : "metric"; } catch {}
  const imp = () => pick === "imperial" && admin();
  const LOC = (document.documentElement.lang || "en").startsWith("fr") ? "fr-CA" : "en-CA";
  const num = (v, d = 0) => Number(v).toLocaleString(LOC, { maximumFractionDigits: d, minimumFractionDigits: d });
  const FT = 3.28084, MI = 1609.344;
  // Metric text for a caller that didn't check imp() first: a helper never shows imperial to someone who can't pick it.
  const mDist = (m) => (m < 1000 ? `${num(Math.round(m))} m` : `${num(m / 1000, m < 10000 ? 1 : 0)} km`);
  // A distance in metres: feet up to 0.2 mile (to 10 ft, or 1 ft under 100 ft or when fine is set: the measure tools),
  // then miles: two decimals under 1 mile when fine, else one decimal under 10 miles, whole miles after.
  function dist(m, fine) {
    if (!isFinite(m)) return "";
    if (!imp()) return mDist(m);
    const ft = m * FT, mi = m / MI;
    if (mi < 0.2) return `${num(fine || ft < 100 ? Math.round(ft) : Math.round(ft / 10) * 10)} ft`;
    return `${num(mi, fine && mi < 1 ? 2 : mi < 10 ? 1 : 0)} mi`;
  }
  const api = {
    imp,
    pick: () => pick,
    // Only alex's devices show the choice for now.
    canPick: admin,
    set(v) {
      pick = v === "imperial" ? "imperial" : "metric";
      try { localStorage.setItem(KEY, JSON.stringify(pick)); } catch {}
      (window.tfReload || (() => location.reload()))();   // i18n.js: one reload at a time
    },
    dist,
    km: (k, fine) => dist(k * 1000, fine),
    // A height or a climb in metres, to 10 ft: "4,050 ft" (heights here are rounded estimates; no false precision).
    ele: (m) => (!isFinite(m) ? "" : imp() ? `${num(Math.round((m * FT) / 10) * 10)} ft` : `${num(Math.round(m))} m`),
    // Under one unit, as the metric "under 1 km".
    under1: () => (imp() ? "under 1 mi" : "under 1 km"),
    // Not used yet (°F, mph, inches come with the weather cards): each keeps metric unless imperial is on.
    temp: (c) => (imp() ? (c * 9) / 5 + 32 : c),
    tempUnit: () => (imp() ? "°F" : "°C"),
    speed: (kmh) => (imp() ? `${num(Math.round(kmh / 1.609344))} mph` : `${num(Math.round(kmh))} km/h`),
    snow: (cm) => (imp() ? `${num(cm / 2.54, cm < 25 ? 1 : 0)} in` : `${num(Math.round(cm))} cm`),
    rain: (mm) => (imp() ? `${num(mm / 25.4, 2)} in` : `${num(mm, mm < 10 ? 1 : 0)} mm`),
    area: (m2) => (!imp() ? `${num(m2 / 1e4, 1)} ha` : m2 >= 2589988 ? `${num(m2 / 2589988, 1)} sq mi` : `${num(m2 / 4046.86, m2 < 40468.6 ? 1 : 0)} acres`),
  };
  window.tfUnits = api;
})();
