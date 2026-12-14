// A freshly built data/avalanche.json never drops a bulletin Avalanche Canada still gives (2026-12-14: the 16:25 UTC
// rebuild got only Avalanche Canada's per-point answers, not its full forecast list, and saved 15 of its 24 areas with
// no name and no forecast: Waterton, Glacier, Jasper, the Coquihalla, the Chic-Chocs, the Island... Phones with no signal,
// and any app that couldn't reach Avalanche Canada, showed nothing there).
// Per area: the bulletin just read when there is one; otherwise, when this run couldn't have read it (the full list
// wasn't read, or the list has it but it didn't join), the last file's bulletin for that area while it is still in date,
// exactly as saved (its own issued and valid-until dates, so the app shows its age and expiry as it always does). Never a
// rating that isn't Avalanche Canada's; an area whose bulletin expired is left with none.
// Used by scripts/build-winter.mjs before it writes, and by scripts/avy-saved-check-test.mjs (phone test).
//
// areas: the Avalanche Canada areas just built ({ id, name, rings, forecast }; Japan's "jan-" areas are left alone).
// list: { ok, ids } - whether Avalanche Canada's full forecast list (forecasts/en/products) was read, and the area ids
//   it gave a bulletin with danger days for.
// old: the last data/avalanche.json (or null).
// Returns { areas, kept, problems }: the areas to save, the names of areas whose last bulletin was kept, and what still
// isn't right (a forecast with no name: build-winter.mjs then keeps the last file's Canadian areas).
const isJan = (a) => /^jan-/.test(a?.id || "");
const has = (a) => !!(a && a.forecast && a.forecast.days && a.forecast.days.length);
// A missing valid-until counts as expired: never kept for ever.
const inDate = (f, now) => !!(f && f.validUntil && Date.parse(f.validUntil) > now);
// A saved name that is a stand-in label, not the area's own (build-winter.mjs shortTitle()): never carried to an area.
const GENERIC = /early season bulletin/i;

export function avyMerge(areas, list, old, now = Date.now()) {
  const ids = list && list.ids instanceof Set ? list.ids : new Set(list?.ids || []);
  const oldCa = (old?.areas || []).filter((a) => !isJan(a));
  const oldById = new Map(oldCa.map((a) => [a.id, a]));
  let ca = (areas || []).filter((a) => !isJan(a));
  const jan = (areas || []).filter(isJan);
  // No outlines came back (Avalanche Canada's areas didn't answer): the last file's outlines, with any bulletin just
  // read put on its own area.
  if (oldCa.length && !ca.some((a) => a.rings && a.rings.length)) {
    const fresh = new Map(ca.filter(has).map((a) => [a.id, a]));
    ca = oldCa.map((o) => (fresh.has(o.id) ? { ...o, name: fresh.get(o.id).name || o.name, forecast: fresh.get(o.id).forecast } : { ...o }));
  }
  // An empty list while saved bulletins are still in date counts as not read (a bad answer, not the end of the season:
  // at the season's end the saved bulletins expire first).
  const listOk = !!(list && list.ok) && (ids.size > 0 || !oldCa.some((o) => has(o) && inDate(o.forecast, now)));
  const kept = [];
  const out = ca.map((a) => {
    const o = oldById.get(a.id), oldName = o && o.name && !GENERIC.test(o.name) ? o.name : "";
    const missed = !has(a) && (!listOk || ids.has(a.id));
    // liveAt: when it was last read from Avalanche Canada (the last file's build), so after 12 hours the app's cards say
    // it is a saved copy and a newer forecast may be out (winter.js avyStale), as for any copy not read live.
    if (missed && has(o) && inDate(o.forecast, now)) {
      kept.push(o.name || a.id.slice(0, 10));
      return { ...a, name: a.name || o.name, forecast: { ...o.forecast, liveAt: o.forecast.liveAt || Date.parse(old.builtAt || "") || undefined } };
    }
    return a.name || !oldName ? a : { ...a, name: oldName };
  });
  const nameless = out.filter((a) => has(a) && !String(a.name || "").trim());
  const problems = nameless.length ? [`${nameless.length} area(s) with a forecast but no name (${nameless.map((a) => a.id.slice(0, 10)).join(", ")})`] : [];
  return { areas: out.concat(jan), kept, problems };
}
