// Is a freshly built data/avalanche.json complete enough to replace the last one? (2026-12-14: the 16:25 UTC rebuild
// got only Avalanche Canada's per-point answers, not its full forecast list, and saved 15 of its 24 areas with no name
// and no forecast: Waterton, Glacier, Jasper, the Coquihalla, the Chic-Chocs, the Island... Phones with no signal, and
// any app that couldn't reach Avalanche Canada, showed nothing there.) Better the last good copy (its own dates say how
// old it is, and an expired bulletin shows as expired) than a copy that drops forecasts Avalanche Canada still gives.
// Used by scripts/build-winter.mjs before it writes, and by scripts/avy-saved-check-test.mjs (phone test).
//
// areas: the Avalanche Canada areas just built ({ id, name, forecast }; Japan's "jan-" areas are left out here).
// list: { ok, forecasts } - whether Avalanche Canada's full forecast list (forecasts/en/products) was read, and how
//   many distinct areas it gave a forecast for.
// old: the last data/avalanche.json (or null).
// Returns the reasons not to save (empty: fine to save).
export function avySavedProblems(areas, list, old, now = Date.now()) {
  const why = [];
  const ca = (areas || []).filter((a) => !/^jan-/.test(a.id || ""));
  const has = (a) => !!(a && a.forecast && a.forecast.days && a.forecast.days.length);
  const oldLive = (old?.areas || []).filter((a) => !/^jan-/.test(a.id || "") && has(a) && !(a.forecast.validUntil && Date.parse(a.forecast.validUntil) < now));
  if (!list || !list.ok) {
    // Without the full list only the points asked were read: keep the last copy while it still has bulletins in date.
    if (oldLive.length) why.push(`Avalanche Canada's forecast list wasn't read (${oldLive.length} saved bulletins still in date)`);
  } else if (!list.forecasts && oldLive.length) {
    why.push(`Avalanche Canada's forecast list came back empty while ${oldLive.length} saved bulletins are still in date`);
  }
  const withFc = ca.filter(has);
  if (list && list.ok && withFc.length < list.forecasts) why.push(`only ${withFc.length} of the ${list.forecasts} areas Avalanche Canada forecasts got their forecast`);
  const nameless = withFc.filter((a) => !String(a.name || "").trim());
  if (nameless.length) why.push(`${nameless.length} area(s) with a forecast but no name (${nameless.map((a) => a.id.slice(0, 10)).join(", ")})`);
  return why;
}
