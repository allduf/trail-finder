// The fishing video is filmed as a past day (its clock): the river gauges answer with that day's real recorded flows.
// The app asks Environment Canada's real-time readings (kept 30 days only); while filming, the same question goes to
// the published daily means (hydrometric-daily-mean), up to the clock's day, one reading per day at local noon.
// The video says on screen which day the conditions are from.
export async function setup({ ctx, spec, api }) {
  const end = spec.clock.slice(0, 10);
  // Stocking as it stood that day: the app's stocking file keeps every past stocking, so later ones are left out.
  await ctx.route(/\/data\/fishing\/stocked\.json/, async (r) => {
    try {
      const res = await fetch(r.request().url()); if (!res.ok) throw new Error(`stocking file: HTTP ${res.status}`);
      const j = await res.json(); j.updated = end;
      // every water stays (lake facts too); only its releases after the clock's day are left out
      j.waters = j.waters.map((w) => (w.r ? { ...w, r: w.r.filter((x) => x[0] <= end) } : w));
      await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(j) });
    } catch (e) { api.problem(`stocking replay failed: ${e.message}`); await r.continue(); }
  });
  await ctx.route(/api\.weather\.gc\.ca\/collections\/hydrometric-realtime\/items/, async (r) => {
    const u = new URL(r.request().url()), q = u.searchParams;
    u.pathname = u.pathname.replace("hydrometric-realtime", "hydrometric-daily-mean");
    const dt = (q.get("datetime") || "").split("/"); q.set("datetime", `${(dt[0] || end).slice(0, 10)}/${end}`);
    if (q.get("sortby")) q.set("sortby", q.get("sortby").replace("DATETIME", "DATE"));
    if (q.get("properties")) q.set("properties", q.get("properties").replace("DATETIME", "DATE"));
    try {
      const res = await fetch(u); if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = await res.json();
      if (!(j.features || []).length) api.problem(`river replay: no daily means for ${u.toString().slice(0, 140)}`);
      for (const f of j.features || []) { const p = f.properties; p.DATETIME = `${p.DATE}T19:00:00Z`; delete p.DATE; }
      await r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(j) });
    } catch (e) { api.problem(`river replay failed: ${e.message}`); await r.abort(); }
  });
}
