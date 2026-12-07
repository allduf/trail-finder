// Units: metric (km, m, °C, km/h, cm, mm) or imperial (mi, ft, °F, mph, in), alex 2026-12-07 (North America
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
  // A distance in metres: feet up to about a tenth of a mile (rounded like the metric text: to 10 ft, or 1 ft when
  // fine is set), then miles with one decimal under 10, whole miles after.
  function dist(m, fine) {
    if (!isFinite(m)) return "";
    const ft = m * FT;
    if (m < 160) return `${num(fine || ft < 100 ? Math.round(ft) : Math.round(ft / 10) * 10)} ft`;
    const mi = m / MI;
    return `${mi < 10 ? num(mi, 1) : num(Math.round(mi))} mi`;
  }
  const api = {
    imp,
    pick: () => pick,
    // Only alex's devices show the choice for now.
    canPick: admin,
    set(v) {
      pick = v === "imperial" ? "imperial" : "metric";
      try { localStorage.setItem(KEY, JSON.stringify(pick)); } catch {}
      location.reload();
    },
    dist,
    km: (k, fine) => dist(k * 1000, fine),
    // A height or a climb in metres: "4,049 ft".
    ele: (m) => (isFinite(m) ? `${num(Math.round(m * FT))} ft` : ""),
    // Under one unit, as the metric "under 1 km".
    under1: () => "under 1 mi",
    // Temperature in °C to the shown number (no unit sign: each place adds "°" or "°F" as it does now).
    temp: (c) => (imp() ? (c * 9) / 5 + 32 : c),
    tempUnit: () => (imp() ? "°F" : "°C"),
    // Wind in km/h to mph; snow in cm and rain in mm to inches.
    speed: (kmh) => `${num(Math.round(kmh / 1.609344))} mph`,
    snow: (cm) => `${num(cm / 2.54, cm < 25 ? 1 : 0)} in`,
    rain: (mm) => `${num(mm / 25.4, 2)} in`,
    area: (m2) => (m2 >= 2589988 ? `${num(m2 / 2589988, 1)} sq mi` : `${num(Math.round(m2 / 4046.86))} acres`),
  };
  window.tfUnits = api;
})();
