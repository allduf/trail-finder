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
// list.areasOk: whether Avalanche Canada's area outlines were read.
// Returns { areas, kept, problems }: the areas to save, the names of areas whose last bulletin was kept, and what still
// isn't right (an area with a forecast but no name anywhere: saved with no forecast, and said in the run's log).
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
  // Avalanche Canada's outlines weren't read (list.areasOk false): the last file's outlines, each with no bulletin of its
  // own yet, and every bulletin just read put on its area (one not in the last file is added as it came).
  if (oldCa.length && list && list.areasOk === false) {
    const fresh = new Map(ca.map((a) => [a.id, a]));
    ca = oldCa.map((o) => { const f = fresh.get(o.id); return f ? { ...o, name: f.name || o.name, forecast: f.forecast } : { ...o, forecast: null }; })
      .concat(ca.filter((a) => !oldById.has(a.id)));
  }
  // An empty list while saved bulletins are still in date counts as not read (a bad answer, not the end of the season:
  // at the season's end the saved bulletins expire first).
  const listOk = !!(list && list.ok) && (ids.size > 0 || !oldCa.some((o) => has(o) && inDate(o.forecast, now)));
  const kept = [], problems = [];
  const out = ca.map((a) => {
    const o = oldById.get(a.id), oldName = o && o.name && !GENERIC.test(o.name) ? o.name : "";
    // Not read this time: no bulletin at all came back for it (one that came back with no danger days is Avalanche
    // Canada's latest word and stands), and the list wasn't read or does name it.
    const missed = !a.forecast && (!listOk || ids.has(a.id));
    let b = a;
    // liveAt: when it was last read from Avalanche Canada (the last file's build), so after 12 hours the app's cards say
    // it is a saved copy and a newer forecast may be out (winter.js avyStale), as for any copy not read live.
    if (missed && has(o) && inDate(o.forecast, now)) {
      kept.push(oldName || a.id.slice(0, 10));
      // A kept bulletin keeps the name it was saved with (even the stand-in label, which belongs to that bulletin).
      b = { ...a, name: a.name || o.name, forecast: { ...o.forecast, liveAt: o.forecast.liveAt || Date.parse(old.builtAt || "") || undefined } };
    }
    if (!b.name) b = { ...b, name: oldName || (b.forecast && !GENERIC.test(b.forecast.title || "") ? b.forecast.title || "" : "") };
    // Never an area with a forecast and no name (2026-12-14): its forecast is left out and the run says so.
    if (has(b) && !String(b.name || "").trim()) { problems.push(`area ${a.id.slice(0, 10)} has a forecast but no name: left out`); b = { ...b, forecast: null }; }
    return b;
  });
  return { areas: out.concat(jan), kept, problems };
}

// Japan's areas (jan-...) the same way, in place: one whose page didn't answer this time (failed: true, set by
// japan-avalanche.mjs) keeps the last file's bulletin while it is in date. One read with no bulletin, or for another
// area, is the network's latest word and stands. Returns the names kept.
export function janKeep(jan, old, now = Date.now()) {
  const oldById = new Map((old?.areas || []).filter(isJan).map((a) => [a.id, a])), kept = [];
  for (const a of jan || []) {
    const o = oldById.get(a.id);
    if (a.failed && !a.forecast && has(o) && inDate(o.forecast, now)) {
      a.forecast = { ...o.forecast, liveAt: o.forecast.liveAt || Date.parse(old.builtAt || "") || undefined };
      kept.push(a.name);
    } else if (a.failed && !a.forecast && o) {   // when its last ratings ended, for the alerts' last level (notify.js, push-loam.mjs)
      const end = o.ended || o.forecast?.validUntil;
      if (end) a.ended = end;
    }
    // When this area's page was really read, shown with "No danger rating here" in Japan (second look Z13, 2027-01-01).
    if (!a.failed) a.readAt = new Date(now).toISOString(); else if (o && o.readAt) a.readAt = o.readAt;
    delete a.failed;
  }
  return kept;
}
