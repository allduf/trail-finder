// Road events reader, on Cloudflare (alex 2026-12-11: "Move it to Cloudflare"), for Adventure moto's Plan a route.
//
// What closes or slows a highway in the provinces whose 511 sites the browser can't read (no CORS header): Alberta 511,
// Saskatchewan's Highway Hotline, Manitoba 511, Ontario 511, New Brunswick 511, Nova Scotia 511, PEI 511,
// Newfoundland and Labrador 511 and Yukon 511. They all run on the same 511 platform: /map/mapIcons/<layer> gives each
// event's spot, /List/GetData/<layer> its road, text and whether every lane is closed. BC (DriveBC Open511) and Quebec
// (Québec 511) are read live by the browser, so they aren't here.
//
// Why here and not a GitHub workflow: GitHub ran the "every 15 minutes" job 2 or 3 times a day, and the 511 sites
// turned its machines down (HTTP 403) from 2026-12-06, so the list was 28 hours old on 2026-12-10.
//
// How it runs: a cron trigger every 2 minutes reads ONE province (they take turns, so each is read about every 18
// minutes and one run stays under the free plan's 50 outside requests), keeps the other provinces' events as they were,
// and writes the whole list to the R2 bucket trailfinder-photos as live/road-events.json, public at
// https://photos.trailfinderapp.ca/live/road-events.json (the page: ROAD_EVENTS in moto.js).
//   { v, built, read: {ab: time, ...}, ok: {ab: n, ...}, failed: [...], ev: [[lat, lon, prov, kind, closed, road, text, updated], ...] }
// built: this run's time. read: when each province was last read. failed: provinces not read for over an hour.
// kind: closure / incident / work / weather / event. closed: 1 = every lane closed, 2 = only a ramp or exit is closed,
// 3 = closed at set times only (nightly roadwork), 0 = open (lanes, speed, delays).
//
// Deployed by hand with Cloudflare's API (Worker "tf-road-events", binding LIVE = the R2 bucket, cron "*/2 * * * *"):
// after changing this file, upload it again and say so in the pull request. No secret is needed.

const UA = "trail-finder road events (https://github.com/allduf/trail-finder)";
const SITES = {
  ab: "https://511.alberta.ca", sk: "https://hotline.gov.sk.ca", mb: "https://www.manitoba511.ca", on: "https://511on.ca",
  nb: "https://511.gnb.ca", ns: "https://511.novascotia.ca", pe: "https://511.gov.pe.ca", nl: "https://511nl.ca", yt: "https://511yukon.ca",
};
const PROVS = Object.keys(SITES);
const KEY = "live/road-events.json";
const STALE = 60 * 60e3;   // a province not read for this long is listed in failed
// The layers that say something about driving a road now (not cameras, rest areas, future roadwork...).
const WANT = /^(Closures|IncidentClosures|SubIncidentClosures|ConstructionClosures|SubCurrentRoadworkClosure|Incidents|Construction|CurrentRoadwork|WeatherIncidents|SpecialEvents|MajorEvents)$/;
const KIND = (l) => /Closure/.test(l) ? "closure" : /Incident/.test(l) && !/Weather/.test(l) ? "incident" : /Weather/.test(l) ? "weather" : /Event/.test(l) ? "event" : "work";
const text = (h) => String(h || "").replace(/<div class='cellSpacer'>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const RAMP = /\b(on-?ramp|off-?ramp|ramp|exit|interchange|collector|transfer|bretelle|sortie)\b/i;
// Each site also shows its neighbours' events (511 Yukon has all of DriveBC): keep the province's own.
const AB = (la, lo) => la > 48.9 && la < 60.1 && lo <= -109.9 && lo > -120.1 && (la >= 53.8 || lo > -114.07 - (la - 49) * 0.7);
const IN = {
  ab: AB, sk: (la, lo) => la > 48.9 && la < 60.1 && lo > -110.1 && lo < -101.3, mb: (la, lo) => la > 48.9 && la < 60.1 && lo > -102.1 && lo < -88.9,
  on: (la, lo) => la > 41.6 && la < 57 && lo > -95.2 && lo < -74.3, nb: (la, lo) => la > 44.5 && la < 48.1 && lo > -69.1 && lo < -63.7,
  ns: (la, lo) => la > 43.3 && la < 47.1 && lo > -66.5 && lo < -59.6, pe: (la, lo) => la > 45.9 && la < 47.1 && lo > -64.5 && lo < -61.9,
  nl: (la, lo) => la > 46.5 && la < 60.5 && lo > -67.9 && lo < -52.5, yt: (la, lo) => la > 59.9 && la < 69.7 && lo < -123.7 && lo > -141.1,
};

// One province: its events, or an error. At most 45 requests (the free plan allows 50 a run).
async function site(prov, base) {
  let left = 45;
  const get = async (url, json = true) => {
    if (--left < 0) throw new Error("too many requests for one run");
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: json ? "application/json" : "text/html" }, signal: AbortSignal.timeout(20000) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${new URL(url).pathname.slice(0, 60)}`);
    return json ? r.json() : r.text();
  };
  const page = await get(`${base}/map`, false);
  const layers = [...new Set([...String(page || "").matchAll(/data-layerid="([^"]+)"/g)].map((m) => m[1]))].filter((l) => WANT.test(l));
  if (!layers.length) throw new Error("no layers on the map page");
  const out = [];
  let read = 0;
  for (const layer of layers) {
    const icons = await get(`${base}/map/mapIcons/${layer}`).catch(() => undefined);
    if (icons === undefined) continue;
    read++;
    const spots = new Map(((icons && icons.item2) || []).map((x) => [String(x.itemId), x.location]));
    if (!spots.size) continue;
    const q = encodeURIComponent(JSON.stringify({ columns: [], start: 0, length: 2000 }));
    const list = await get(`${base}/List/GetData/${layer}?query=${q}&lang=en`).catch(() => null);
    const rows = new Map(((list && list.data) || []).map((r) => [String(r.id), r]));
    for (const [id, at] of spots) {
      const r = rows.get(id);
      if (!r || !at || r.showOnMap === false || !IN[prov](at[0], at[1])) continue;
      const desc = text(r.description || r.comment || "");
      const lanes = `${r.laneDescription || ""} ${desc}`;
      const all = r.isFullClosure === true || /all lanes (are )?closed|road (is )?closed|closed to (all )?traffic|highway (is )?closed/i.test(lanes);
      // "Road Closed" next to "on site detour" or "one-lane alternating traffic" still lets you through.
      const closed = !all || /single lane|alternating|one lane|lane closed\b|reduced/i.test(r.laneDescription || "") || /on.?site detour|one\s*-?\s*lane (alt|traffic)|alternating traffic|single.?lane|lane direction reversal/i.test(desc) ? 0
        : RAMP.test(`${r.roadwayName || ""} ${desc.slice(0, 120)}`) ? 2 : /\d:\d\d\s*[AP]M/i.test(r.recurrenceDescription || "") || /\b(daily|nightly|overnight|night-?time)\b/i.test(desc.slice(0, 80)) ? 3 : 1;
      out.push([+at[0].toFixed(5), +at[1].toFixed(5), prov, KIND(layer), closed, text(r.roadwayName).slice(0, 60), desc.slice(0, 240), r.lastUpdated || ""]);
    }
  }
  if (!read) throw new Error("no layer could be read");
  // Same spot and text twice (an event listed in two layers): keep one, the closed one first.
  const seen = new Set(), keep = [];
  out.sort((a, b) => b[4] - a[4]).forEach((e) => { const k = `${e[0].toFixed(3)},${e[1].toFixed(3)},${e[6].slice(0, 60)}`; if (!seen.has(k)) { seen.add(k); keep.push(e); } });
  return keep;
}

async function run(env, when, only) {
  const prov = only || PROVS[Math.floor(when / 120e3) % PROVS.length];
  const old = await env.LIVE.get(KEY).then((o) => (o ? o.json() : null)).catch(() => null);
  const file = old && old.v === 1 && old.read ? old : { v: 1, read: {}, ok: {}, ev: [], err: {} };
  file.err = file.err || {};
  let note;
  try {
    const list = await site(prov, SITES[prov]);
    file.ev = file.ev.filter((e) => e[2] !== prov).concat(list);
    file.ok[prov] = list.length;
    file.read[prov] = new Date(when).toISOString();
    delete file.err[prov];
    note = `${prov}: ${list.length} events`;
  } catch (e) {
    file.err[prov] = String(e && e.message || e).slice(0, 120);   // the last good events of this province stay
    note = `${prov}: failed (${file.err[prov]})`;
  }
  file.built = new Date(when).toISOString();
  file.failed = PROVS.filter((p) => !(when - Date.parse(file.read[p] || "") < STALE));
  // An hour after its last good read, a province's events are dropped: the page then says it wasn't read.
  file.ev = file.ev.filter((e) => !file.failed.includes(e[2]));
  await env.LIVE.put(KEY, JSON.stringify(file), { httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=120" } });
  console.log(note);
  return note;
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(run(env, event.scheduledTime || Date.now())); },
};
