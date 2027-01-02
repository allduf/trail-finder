// New-trail notifications: a 🔔 in the header with the number of unread new trails in the regions the rider picked
// (or all regions). Tapping it opens the notification box; tapping a trail there opens it on the map.
// The list comes from data/new-trails.json, which the nightly job adds to (scripts/build-new-trails.mjs).
// The regions and what's been read are settings (tf:notify, tf:notifyRead), so account.js saves them to the
// rider's account when signed in; guests keep them on this device.
// index.html provides window.tfZones, window.tfClassify (same trail types as the map) and window.tfShowFound.
// Two switches (alex): tf:loamArea, trails in the picked regions (and on the To ride list) in prime loam right now
// (Loam index 40-59, damp), and tf:notifyNew, new trails mapped in the picked regions.
// Loam alerts: region trails come from the All trails lists (window.tfZoneTrails) grouped by riding area
// (data/riding-areas.json), To ride trails from window.tfToRideList (any region). An area or trail alerts once each
// time it turns prime; it can alert again after it dries out or gets too wet. The Loam index comes from
// window.tfLoamAt (index.html, Open-Meteo).
// Phone notifications (Web Push): a third switch saves this phone's push address and the settings above to Supabase
// (push_save(), supabase/push.sql); scripts/push-loam.mjs sends the same alerts a few times a day. Device only: tf:pushId.
// Across Canada (alex 2026-10-26: "make it available everywhere"): outside the home zones, "Around you" (and "Around
// where the map is") pick the Canada map chunks there (window.tfCaAround, ids "ca_<chunk>", the same ~130 km as the Area
// list's "Around you"). They go in tf:notify's zones like a zone, with ca: [{ n: name, c: spot, ids }] naming each group.
// New trails there come from ca/new-trails.json (scripts/build-new-trails.mjs ca, nightly with the Canada data).
// Fresh stocking (Fishing): tf:fishAlert = { c: [lat, lon], since } on, the lakes and rivers within FISH_KM of that spot
// (where the map was when it was saved) stocked in the last FISH_DAYS days, from data/fishing/stocked.json (nightly).
(() => {
  const APP_V = (Number(window.tfAppV) ? String(window.tfAppV) : "") || ((document.currentScript && document.currentScript.src.match(/[?&]v=(\d+)(?:&|$)/)) || [])[1] || "?";   // the job logs it per phone
  const ZONES = window.tfZones, slot = document.querySelector("[data-notify-slot]");
  if (!ZONES || !slot || !window.tfClassify || !window.tfShowFound) return;

  const DAY = 86400000;
  const SAME_VISIT_MS = 3600e3;   // a reload or return within an hour is still the same visit
  const LABEL = { mtb: "MTB tagged", looks: "Likely MTB" };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("tf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem("tf:" + k, JSON.stringify(v)); window.dispatchEvent(new Event("tf:setting")); } catch {} },
  };
  // { zones: ["all"] or zone ids (and Canada chunk ids), since: ISO date the rider turned it on, ca: [groups] }; null until they pick
  const prefs = () => store.get("notify", null);
  const readSet = () => new Set(store.get("notifyRead", []));
  const keyOf = (it) => String(it.ids[0]);
  const isCa = (id) => /^ca_/.test(id);
  const caGroups = (p) => (p && Array.isArray(p.ca) ? p.ca.filter((g) => g && Array.isArray(g.ids) && g.ids.length) : []);
  const zoneName = (id) => {
    const z = ZONES.find((z) => z.id === id);
    if (z) return z.name;
    const g = isCa(id) && caGroups(prefs()).find((g) => g.ids.includes(id));
    return g ? g.n : "";
  };
  // A Canada chunk's box from its id ("ca_45_-73.2": 1° x 1.2° from that south-west corner), as zones have.
  const caBox = (id) => { const [s, w] = id.slice(3).split("_").map(Number); return [s, w, s + 1, +(w + 1.2).toFixed(1)]; };
  // The picked zones, Canada chunks too, each with its box.
  const pickedZones = (p) => !p ? [] : (p.zones.includes("all") ? ZONES : ZONES.filter((z) => p.zones.includes(z.id)))
    .concat(p.zones.filter(isCa).map((id) => ({ id, box: caBox(id) })));
  // Names the regions picked in a sentence: "all regions", or "A, B and C" (the zones, then the Canada groups).
  const regionsList = (p) => [...(p.zones.includes("all") ? ["all regions"] : p.zones.filter((id) => !isCa(id)).map(zoneName)), ...caGroups(p).map((g) => g.n)].filter(Boolean);
  const regionsSentence = (p) => { const r = regionsList(p); return r.length > 1 ? `${r.slice(0, -1).join(", ")} and ${r[r.length - 1]}` : r[0] || "your regions"; };
  // The bell lists only trails that appeared since the rider's last visit (alex): older ones never show.
  // tf:notifyVisit = { at: last time the app was open, prev: when the visit before that ended }. Kept on this device
  // only: saving it to the account on every visit would make each device's settings look newest.
  const putVisit = (v) => { try { localStorage.setItem("tf:notifyVisit", JSON.stringify(v)); } catch {} };
  const visit = (() => {
    const v = store.get("notifyVisit", null), now = Date.now();
    const prev = !v ? null : now - Date.parse(v.at) < SAME_VISIT_MS ? v.prev : v.at;
    putVisit({ at: new Date(now).toISOString(), prev });
    return prev;
  })();
  const stampVisit = () => putVisit({ at: new Date().toISOString(), prev: visit });
  document.addEventListener("visibilitychange", () => { if (document.hidden) stampVisit(); });
  // New = appeared after the last visit and after notifications were turned on.
  const cutoff = (p) => (visit && visit > p.since ? visit : p.since);
  // By calendar day, as reports.js when(): a trail mapped yesterday morning read "today" until 24 hours had passed
  // (MTB bug hunt pass 5, 2026-12-18, B10).
  const ago = (iso) => { const a = new Date(iso), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); const d = Math.max(0, Math.round((b - a) / DAY)); return d < 1 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };

  const css = document.createElement("style");
  css.textContent = `
.notify-btn.notify-btn { position: relative; display: inline-flex; align-items: center; gap: 4px; }
.notify-btn .nt-count { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: #e5484d; color: #fff; font-size: .72rem; font-weight: 700; line-height: 18px; text-align: center; box-sizing: border-box; }
dialog.notify, dialog.notify * { box-sizing: border-box; }
dialog.notify { overflow-x: hidden; border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 18px; width: min(420px, calc(100vw - 32px)); max-height: min(640px, calc(100vh - 48px)); box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.notify::backdrop { background: rgba(0,0,0,.4); }
dialog.notify h2 { margin: 0 0 6px; font-family: var(--font-display); font-size: 1.35rem; text-transform: uppercase; letter-spacing: .02em; }
dialog.notify p { margin: 0 0 10px; color: var(--muted); font-size: .9rem; }
dialog.notify button { font: inherit; cursor: pointer; }
dialog.notify .nt-row { display: flex; gap: 8px; justify-content: space-between; align-items: center; flex-wrap: wrap; margin: 10px 0 0; }
dialog.notify .nt-row button { font-weight: 600; min-height: 42px; padding: 8px 13px; border-radius: 9px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); }
dialog.notify .nt-row button.go, dialog.notify .nt-pushrow button.go { background: var(--accent); color: var(--accent-fg, #fff); border-color: transparent; }
dialog.notify .nt-link { background: none; border: 0; padding: 2px 0; color: var(--accent); font-weight: 600; }
dialog.notify .nt-zones { display: flex; flex-wrap: wrap; gap: 6px; margin: 4px 0 6px; }
dialog.notify .nt-zones label { display: inline-flex; align-items: center; gap: 5px; padding: 6px 10px; border-radius: 999px; background: var(--chip); font-size: .86rem; cursor: pointer; }
dialog.notify .nt-zones label:has(input:checked) { background: var(--accent); color: var(--accent-fg, #fff); }
dialog.notify .nt-zones input { margin: 0; accent-color: var(--accent); }
dialog.notify ol { list-style: none; margin: 0; padding: 0; }
dialog.notify li button { display: block; width: 100%; text-align: left; padding: 10px 10px 10px 22px; border: 0; border-bottom: 1px solid var(--line); background: none; color: var(--fg); position: relative; }
dialog.notify li button strong { display: block; }
dialog.notify li button small { color: var(--muted); font-size: .8rem; }
dialog.notify li.unread button::before { content: ""; position: absolute; left: 6px; top: 16px; width: 8px; height: 8px; border-radius: 50%; background: #e5484d; }
dialog.notify li:not(.unread) strong { font-weight: 500; }
dialog.notify h3 { margin: 4px 0 2px; font-size: .78rem; text-transform: uppercase; letter-spacing: .05em; color: var(--muted); }
dialog.notify h3 + p { margin-bottom: 4px; }
dialog.notify .nt-loam li.unread button::before { background: var(--prime, #2f8f88); }
dialog.notify .nt-loam .lv { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; color: var(--fg); }
dialog.notify .nt-loam .lv i { width: 8px; height: 8px; border-radius: 50%; background: var(--prime, #2f8f88); display: inline-block; }
dialog.notify .nt-loam .lv.soon i { background: transparent; box-shadow: inset 0 0 0 2px var(--prime, #2f8f88); }
dialog.notify .nt-opt { display: flex; align-items: center; gap: 8px; margin: 8px 0 0; font-size: .9rem; cursor: pointer; }
dialog.notify .nt-opt input { margin: 0; accent-color: var(--accent); }
dialog.notify .nt-zhead { margin: 14px 0 6px; }
dialog.notify .nt-push { margin: 10px 0 0; padding: 8px 10px; border-radius: 10px; background: var(--chip); }
dialog.notify .nt-push .nt-opt { margin: 0; font-weight: 600; }
dialog.notify .nt-push p { margin: 4px 0 0; font-size: .82rem; }
dialog.notify .nt-push p:empty { display: none; }
dialog.notify .nt-pushrow { margin: 0 0 10px; padding: 8px 10px; border-radius: 10px; background: var(--chip); display: flex; gap: 10px; align-items: center; }
dialog.notify .nt-pushrow p { margin: 0; flex: 1; font-size: .85rem; line-height: 1.35; }
dialog.notify .nt-pushrow button { flex: none; margin: 0; min-height: 40px; }
dialog.notify .nt-opt:has(input:disabled) { opacity: .6; cursor: default; }
dialog.notify details summary { list-style: none; cursor: pointer; padding: 10px 10px 10px 22px; border-bottom: 1px solid var(--line); position: relative; }
dialog.notify details summary::-webkit-details-marker { display: none; }
dialog.notify details summary strong { display: block; }
dialog.notify details summary small { color: var(--muted); font-size: .8rem; }
dialog.notify details summary::after { content: "▸"; position: absolute; right: 10px; top: 14px; color: var(--muted); }
dialog.notify details[open] summary::after { content: "▾"; }
dialog.notify .nt-avy li.unread button::before { background: #e8590c; }
dialog.notify .nt-fish li.unread button::before { background: #0c8599; }
dialog.notify .nt-avy .lv i { background: var(--c); }
dialog.notify .nt-avy .nt-spaw { display: block; color: var(--err, #c0392b); font-weight: 600; }
dialog.notify .nt-loam li.unread summary::before { content: ""; position: absolute; left: 6px; top: 16px; width: 8px; height: 8px; border-radius: 50%; background: var(--prime, #2f8f88); }
dialog.notify details ol li button { padding-left: 34px; }
dialog.notify .nt-x { position: absolute; top: 8px; right: 8px; width: 40px; height: 40px; border: 0; border-radius: 50%; background: none; color: var(--muted); font-size: 1.1rem; }
dialog.notify h2 { padding-right: 36px; }
dialog.notify .nt-hunt { display: block; cursor: default; }
dialog.notify .nt-other { margin: 4px 0 8px; }
dialog.notify .nt-other summary::after { top: 7px; }
dialog.notify .nt-none { margin: 0 0 6px; font-size: .9rem; color: var(--muted); }
dialog.notify .nt-other summary { cursor: pointer; font-size: .86rem; font-weight: 700; color: var(--muted); padding: 6px 0; }
dialog.notify h3.nt-sp { margin: 12px 0 2px; font-size: 1rem; font-weight: 700; text-transform: none; letter-spacing: 0; color: var(--fg); }
dialog.notify:focus { outline: none; }
dialog.notify #ntList > .nt-grp > .nt-sp { display: none; }
dialog.notify .nt-hunt .nt-link { font: inherit; font-weight: 700; padding: 0; border: 0; background: none; color: var(--accent, #2f8f88); text-decoration: underline; cursor: pointer; }
/* Save / Done stay in reach under the long region list */
dialog.notify .nt-row { position: sticky; bottom: -18px; z-index: 1; margin: 10px -18px -18px; padding: 10px 18px 18px; background: var(--panel); box-shadow: 0 -1px 0 var(--line); }`;
  document.head.appendChild(css);

  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "linkish notify-btn";
  slot.appendChild(btn);

  const box = document.createElement("dialog");
  box.className = "notify";
  box.tabIndex = -1;
  box.innerHTML = `
<h2>Notifications</h2>
<div id="ntPick" hidden>
  <label class="nt-opt"><input type="checkbox" id="ntLoamArea">Tell me when trails in my regions or on my To ride list are likely in prime loam</label>
  <label class="nt-opt"><input type="checkbox" id="ntNewOn">Tell me when a new trail is mapped in my regions</label>
  <label class="nt-opt"><input type="checkbox" id="ntAvyOn">Tell me when the avalanche danger goes up in my regions or on ski tours I watch</label>
  <label class="nt-opt"><input type="checkbox" id="ntFishOn"><span>Tell me when a lake or river near me is stocked with fish <small id="ntFishWhere"></small></span></label>
  <div class="nt-push"><label class="nt-opt"><input type="checkbox" id="ntPushOn">Also send them to this phone as notifications</label><p id="ntPushMsg"></p></div>
  <p class="nt-zhead">My regions:</p>
  <div class="nt-zones" id="ntZones"></div>
  <div class="nt-row"><button type="button" data-close>Not now</button><button type="button" class="go" id="ntSave">Save</button></div>
</div>
<div id="ntList" hidden>
  <div id="ntPushRow" class="nt-pushrow" hidden><p id="ntPushRowText"></p><button type="button" class="go" id="ntPushGo">Turn on</button></div>
  <div id="ntAvy" class="nt-loam nt-avy" hidden><h3>Avalanche danger</h3><p id="ntAvyWhere"></p><ol id="ntAvyItems"></ol></div>
  <div id="ntFish" class="nt-loam nt-fish" hidden><h3>Fresh stocking</h3><p id="ntFishText"></p><ol id="ntFishItems"></ol></div>
  <div id="ntLoam" class="nt-loam" hidden><h3>Prime loam, now and soon</h3><p id="ntLoamWhere"></p><ol id="ntLoamItems"></ol></div>
  <div id="ntNew" class="nt-new"><h3>New trails</h3><p id="ntNewWhere"></p><ol id="ntItems"></ol></div>
  <div class="nt-row"><button type="button" class="nt-link" id="ntEdit">Change regions</button><span><button type="button" id="ntAll">Mark all read</button> <button type="button" class="go" data-close>Done</button></span></div>
</div>
<button type="button" class="nt-x" data-close aria-label="Close">✕</button>`;
  document.body.appendChild(box);
  const q = (id) => box.querySelector("#" + id);
  box.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => box.close()));
  box.addEventListener("click", (e) => { if (e.target === box) box.close(); });

  // ---------- the feed ----------
  let feed = [], fetchedAt = 0;
  async function load() {
    if (!/^https?:$/.test(location.protocol)) return;
    try {
      // The home zones' feed and the rest of Canada's (both nightly).
      const get = (u) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const [f, ca] = await Promise.all([get("data/new-trails.json"), get("ca/new-trails.json")]);
      if ((!f || f.v !== 1) && (!ca || ca.v !== 1)) return;
      const items = [...(f && f.v === 1 ? f.items : []), ...(ca && ca.v === 1 ? ca.items : [])].sort((a, b) => (b.at > a.at ? 1 : b.at < a.at ? -1 : 0));
      // Only trails the map would show: MTB tagged or looks like MTB, not hiking-only (scripts/push-loam.mjs does the same).
      const secret = window.tfPubSecret || (() => false);   // the public map: never a hidden trail (index.html pubHidden)
      feed = items.filter((it) => !secret(it.tags || {}, it.c, it.ids && it.ids[0]))
        .map((it) => ({ ...it, c: window.tfClassify(it.tags || {}, it.routes || [], it.routes && it.routes.length ? ["mtb"] : []) }))
        .filter((it) => it.c && LABEL[it.c.cat] && it.c.use !== "hike");
      fetchedAt = Date.now();
      paint();
    } catch {}
  }
  function mine() {
    const p = prefs(); if (!p) return [];
    const all = p.zones.includes("all"), from = cutoff(p);
    return feed.filter((it) => it.at > from && ((all && !isCa(it.z)) || p.zones.includes(it.z)));
  }
  function unread() {
    const p = prefs(); if (!p || !newOn()) return [];
    const read = readSet();
    return mine().filter((it) => !read.has(keyOf(it)));
  }
  function markRead(keys) {
    const read = store.get("notifyRead", []).filter((k) => !keys.includes(k)).concat(keys);
    store.set("notifyRead", read.slice(-800));
    paint();
  }

  // ---------- loam alerts ----------
  const LOAM_FRESH_MS = 30 * 60000;
  const AREA_KM = 10;   // a region trail belongs to the nearest riding area within 10 km (as in scripts/push-loam.mjs)
  // Before alex's two switches there were tf:loamNew (new trails) and tf:loamRide (To ride list): either one on keeps it on.
  const oldLoam = () => [store.get("loamNew", store.get("loamAlert", true)), store.get("loamRide", store.get("loamAlert", true))].some((v) => v !== false);
  const loamOn = () => store.get("loamArea", oldLoam()) !== false;
  const newOn = () => store.get("notifyNew", true) !== false;
  const isPrime = (v) => v != null && v >= 40 && v < 60;
  // tf:loamAlerts = { key: { p: prime when last checked, r: read since it turned prime } }. Device only, like the visit.
  // Keys: a To ride trail's key, or "a:<riding area>" for an area of the picked regions.
  let alertState = (() => { try { return JSON.parse(localStorage.getItem("tf:loamAlerts") || "{}") || {}; } catch { return {}; } })();
  const putAlerts = () => { try { localStorage.setItem("tf:loamAlerts", JSON.stringify(alertState)); } catch {} };
  let fromFile = false;
  let loamList = [], loamAt = 0, loamBusy = false, loamAgain = false;   // in prime loam now: To ride trails { key, name, type, ids, kind, c, v, why } and areas { key, name, area: true, trails, why }
  const rideList = () => (window.tfToRideList && loamOn() ? window.tfToRideList() : []).map((t) => ({ ...t, why: "On your To ride list" }));
  // The picked regions' zones. "All regions" means every zone's file, so only zones the page has already loaded.
  const regionZones = () => { const p = prefs(); return !p || !loamOn() ? [] : p.zones.includes("all") ? ZONES.map((z) => ({ id: z.id, loaded: true })).concat(p.zones.filter(isCa).map((id) => ({ id }))) : p.zones.map((id) => ({ id })); };
  let areasP = null;
  const ridingAreas = () => areasP || (areasP = fetch("data/riding-areas.json").then((r) => r.json()).then((f) => f.areas || []).catch(() => { areasP = null; return []; }));
  const kmTo = (a, b) => Math.hypot((a[1] - b[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180), (a[0] - b[0]) * 110.57);
  async function regionTrails() {
    const zs = regionZones();
    if (!zs.length || !window.tfZoneTrails) return [];
    const [areas, lists] = await Promise.all([ridingAreas(), Promise.all(zs.map((z) => window.tfZoneTrails(z.id, z.loaded).catch(() => [])))]);
    // No lift-only bike park trails in a region's alerts, as Where to ride today and Prime loam (pass 5, B3; rule 13):
    // "Likely prime loam" counted trails only the lifts reach, in December.
    return lists.flatMap((ts, i) => ts.filter((t) => !t.lift).map((t) => {
      let best = null, d = AREA_KM;
      areas.forEach((a) => { const k = kmTo(t.c, a.c); if (k < d) { d = k; best = a.name; } });
      return { ...t, area: best || (isCa(zs[i].id) ? `Other trails ${zoneName(zs[i].id).replace(/^Around/, "around")}` : `Other trails in ${zoneName(zs[i].id)}`) };
    }));
  }
  // Something to watch at all: To ride trails, or regions picked.
  const watching = () => loamOn() && (rideList().length > 0 || regionZones().length > 0);
  async function checkLoam(force) {
    if (!loamOn() || !window.tfLoamAt || (!force && Date.now() - loamAt < LOAM_FRESH_MS)) return;
    if (loamBusy) { loamAgain = true; return; }
    loamBusy = true;
    try {
      const ride = rideList(), region = await regionTrails();
      if (!ride.length && !region.length) { loamList = []; loamAt = Date.now(); throw null; }
      const pts = ride.map((t) => t.c).concat(region.map((t) => t.c));
      const vals = await window.tfLoamAt(pts);
      // No signal: a reading kept from an earlier visit (up to 3 days old) is no news.
      const kept = window.tfLoamKept ? window.tfLoamKept(pts) : [];
      kept.forEach((k, i) => { if (k) vals[i] = null; });
      // Loam forecast: the first coming day each spot turns prime (same readings, nothing more to download).
      const soon = window.tfLoamSoon ? await window.tfLoamSoon(pts).catch(() => pts.map(() => null)) : pts.map(() => null);
      // Snow on the ground (same readings): the soil under snow can read prime, but it isn't.
      const snow = window.tfSnowAt ? await window.tfSnowAt(pts).catch(() => pts.map(() => null)) : pts.map(() => null);
      // Frozen ground (soil surface at or below 0°C): frozen water reads as moisture, so it isn't prime either.
      const frozen = window.tfFrozenAt ? await window.tfFrozenAt(pts).catch(() => pts.map(() => false)) : pts.map(() => false);
      // Closed now (mapped, RMOW winter, park reports): no "prime loam" alert (MTB bug hunt 2026-12-15, H1).
      const CN = window.tfClosures && window.tfClosures.closedNow, all = ride.concat(region);
      const closed = CN ? await Promise.all(all.map((t) => CN(t, 600).catch(() => null))) : all.map(() => null);
      const primeAt = (i) => isPrime(vals[i]) && !(snow[i] >= (window.tfSnowCm || 5)) && !frozen[i] && !closed[i];
      const now = [], areas = new Map(), seen = new Set();
      const mark = (key, prime) => { const was = alertState[key]; if (prime) { if (!was || !was.p) alertState[key] = { p: 1, r: 0 }; } else if (was) alertState[key] = { p: 0, r: 1 }; };
      ride.forEach((t, i) => {
        const v = vals[i];
        if (v == null) { seen.add(t.key); seen.add("s:" + t.key); return; }   // no soil data: leave its state alone
        seen.add(t.key);
        if (primeAt(i)) now.push({ ...t, v });
        mark(t.key, primeAt(i));
        const s = !primeAt(i) && !closed[i] && soon[i];
        seen.add("s:" + t.key);
        if (s) now.push({ ...t, key: "s:" + t.key, v: s.v, soon: s, why: "On your To ride list" });
        mark("s:" + t.key, !!s);
      });
      region.forEach((t, i) => {
        const v = vals[ride.length + i], key = "a:" + t.area;
        seen.add(key);
        if (!areas.has(key)) areas.set(key, { key, name: t.area, area: true, trails: [], soonTrails: [], known: false });
        if (v == null) return;
        const a = areas.get(key);
        a.known = true;
        if (primeAt(ride.length + i)) a.trails.push({ ...t, v });
        else if (soon[ride.length + i] && !closed[ride.length + i]) a.soonTrails.push({ ...t, v: soon[ride.length + i].v, soon: soon[ride.length + i] });
      });
      areas.forEach((a) => {
        if (!a.known) { seen.add("s:" + a.key); return; }
        // Nothing prime now but some trails will be: one "prime loam <day>" line for the area, earliest day first.
        const sk = "s:" + a.key, first = a.trails.length ? null : a.soonTrails.map((t) => t.soon).sort((x, y) => x.d.localeCompare(y.d))[0];
        seen.add(sk);
        mark(sk, !!first);
        if (first) {
          const ts = a.soonTrails.filter((t) => t.soon.d === first.d).sort((x, y) => x.name.localeCompare(y.name)), vs = ts.map((t) => t.v);
          now.push({ key: sk, name: a.name, area: true, soon: first, trails: ts,
            why: `Likely prime loam ${first.day} · ${ts.length} trail${ts.length > 1 ? "s" : ""} · Loam ${Math.min(...vs) === Math.max(...vs) ? vs[0] : `${Math.min(...vs)} to ${Math.max(...vs)}`}` });
        }
        mark(a.key, a.trails.length > 0);
        if (!a.trails.length) return;
        const vs = a.trails.map((t) => t.v), lo = Math.min(...vs), hi = Math.max(...vs);
        a.trails.sort((x, y) => x.name.localeCompare(y.name));
        a.why = `${a.trails.length} trail${a.trails.length > 1 ? "s" : ""} · Loam ${lo === hi ? lo : `${lo} to ${hi}`}`;
        now.push(a);
      });
      // Forget trails and areas no longer watched, so the list doesn't grow forever.
      Object.keys(alertState).forEach((k) => { if (!seen.has(k)) delete alertState[k]; });
      putAlerts();
      // Unread first, prime now before prime soon, To ride trails before areas, bigger areas first.
      const rank = (t) => alertState[t.key].r * 4 + (t.soon ? 2 : 0) + (t.area ? 1 : 0);
      loamList = now.sort((a, b) => rank(a) - rank(b) || (b.trails || []).length - (a.trails || []).length || a.name.localeCompare(b.name));
      loamAt = Date.now();
      // A first look from the ready-made file (up to 26 h old) is checked once more: the second read waits for the live
      // values. The list stayed on the file's values for half an hour (pass 5, B4).
      if (!fromFile && window.tfLoamAsOf && window.tfLoamAsOf(pts).some(Boolean)) fromFile = loamAgain = true; else fromFile = false;
    } catch {}
    loamBusy = false;
    paint();
    if (loamAgain) { loamAgain = false; checkLoam(true); }
  }
  const loamUnread = () => (loamOn() ? loamList.filter((t) => alertState[t.key] && !alertState[t.key].r) : []);
  function markLoamRead(keys) {
    keys.forEach((k) => { if (alertState[k]) alertState[k].r = 1; });
    putAlerts();
    paint();
  }

  // ---------- avalanche alerts (Skiing) ----------
  // tf:avyAlert on: the Avalanche Canada forecast areas over the picked regions, when their highest rating for today or
  // tomorrow goes up to Considerable or more, and the ski tours watched with 🔔 Watch this tour (tf:skiWatch, winter.js),
  // when their trip planner light (ski-terrain.js) goes to Extra caution or Not recommended (in Japan, when the Japan
  // Avalanche Network's own rating on the tour's bands goes to Considerable or more: watchLevel there). Each alerts once each
  // time it goes up; again after it comes back down. From the live forecast Skiing reads (winter.js tfSki.avyAreas), or
  // data/avalanche.json; scripts/push-loam.mjs sends the same to phones (with a fresh read of the forecasts first). tf:avyAlerts = { key: { lv: level when last checked, r: read } }, device only.
  const TT = window.tfTerrain;
  const DANGER = ["No rating", "Low", "Moderate", "Considerable", "High", "Extreme"];
  const DANGER_C = ["#9aa3ad", "#52ba4a", "#fff300", "#f79218", "#ef1c29", "#1a1a1a"];
  const BANDS = [["alp", "alpine"], ["tln", "treeline"], ["btl", "below treeline"]];
  const bandN = (k) => (BANDS.find((b) => b[0] === k) || ["", ""])[1];
  const inBand = (k) => (k === "btl" ? "below treeline" : `in the ${bandN(k)}`);   // after a rating: "Considerable in the alpine"
  const avyOn = () => store.get("avyAlert", false) === true;
  const skiWatch = () => store.get("skiWatch", []);
  let avyState = (() => { try { return JSON.parse(localStorage.getItem("tf:avyAlerts") || "{}") || {}; } catch { return {}; } })();
  const putAvy = () => { try { localStorage.setItem("tf:avyAlerts", JSON.stringify(avyState)); } catch {} };
  let avyList = [], avyAt = 0;
  const ringBox = (a) => { let s = 90, w = 180, n = -90, e = -180; (a.rings || []).forEach((r) => { for (let i = 0; i < r.length; i += 2) { s = Math.min(s, r[i]); n = Math.max(n, r[i]); w = Math.min(w, r[i + 1]); e = Math.max(e, r[i + 1]); } }); return [s, w, n, e]; };
  async function checkAvy(force) {
    if (!avyOn() || !TT || (!force && Date.now() - avyAt < LOAM_FRESH_MS)) return;
    try {
      // The page's own copy when Skiing's script has it (live bulletins and current area outlines, winter.js), else the saved file.
      const areas = window.tfSki && window.tfSki.avyAreas ? await window.tfSki.avyAreas().catch(() => null) : null;
      const d = areas ? { areas } : await fetch("data/avalanche.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null));
      if (!d || !d.areas) throw null;
      const now = [], seen = new Set();
      const dayOf = (f) => (TT.today ? TT.today(f) : new Date().toLocaleDateString("en-CA"));   // today where the area is
      const live = (f) => f && f.days && !(f.validUntil && new Date(f.validUntil) < new Date());
      const justEnded = (f) => !!(f && f.validUntil && Date.now() - Date.parse(f.validUntil) < 48 * 3600e3);   // ran out under 2 days ago
      const soon = (f) => { const d = dayOf(f); return f.days.filter((x) => x.date >= d).slice(0, 2); };   // today and tomorrow
      const dayWord = (x, f) => (x.date === dayOf(f) ? "today" : x.label || x.date);
      // Nothing to compare yet: the bulletin ran out and the next isn't read. Its state is kept, so the same level doesn't
      // ring "up" again (audit 2026-12-25). Japan's ratings are gone once they end: the area
      // says when (ended), and the next can be 57 hours later (Central Hokkaido: Saturday 10 p.m. to Tuesday morning).
      const waiting = (a) => (a.forecast ? justEnded(a.forecast) && !live(a.forecast) : !!a.ended && Date.now() - Date.parse(a.ended) < 84 * 3600e3);
      // A Special Public Avalanche Warning flagged on the bulletin (its saved copy's spaw) is said on its alert, as on
      // the cards (avalanche audit 2027-01-01, B3). Never for Japan's areas (no such warning there).
      const spawOf = (f) => !!(f && f.spaw && !/^jan-/.test(String(f.id || "")));
      const mark = (key, lv) => { seen.add(key); const was = avyState[key]; if (!was || lv > was.lv) avyState[key] = { lv, r: 0 }; else was.lv = lv; };
      const zones = pickedZones(prefs());
      for (const a of d.areas) {
        const f = a.forecast, b = ringBox(a);
        if (!zones.some((z) => z.box[0] <= b[2] && z.box[2] >= b[0] && z.box[1] <= b[3] && z.box[3] >= b[1])) continue;
        // A bulletin just past its end, the next not read yet: its alert state is kept, so the same level doesn't ring
        // "up" again when the new one comes (2026-12-11 audit).
        if (!live(f)) { if (avyState["v:" + a.id] && waiting(a)) seen.add("v:" + a.id); continue; }
        let best = null;
        for (const x of soon(f)) { const r = Math.max(x.alp || 0, x.tln || 0, x.btl || 0); if (!best || r > best.r) best = { r, x }; }
        const key = "v:" + a.id;
        if (!best || best.r < 3) { if (avyState[key]) { avyState[key] = { lv: best ? best.r : 0, r: 1 }; seen.add(key); } continue; }
        mark(key, best.r);
        // The bands with that rating, named ("Alpine and treeline, in your regions"): Avalanche Canada rates each band
        // on its own, and the others can be lower or have none.
        const at = BANDS.filter(([k]) => best.x[k] === best.r).map(([, n]) => n), where = at.length === 3 ? "all bands" : at.join(" and ");
        now.push({ key, name: f.title || a.name, lv: best.r, color: DANGER_C[best.r], label: `${DANGER[best.r]} ${dayWord(best.x, f)}`, why: where ? `${where[0].toUpperCase()}${where.slice(1)}, in your regions` : "In your regions", c: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], spaw: spawOf(f) });
      }
      for (const t of skiWatch()) {
        const a = t.c && TT.areaAt(d.areas, t.c[0], t.c[1]), f = a && a.forecast, key = TT.watchKey ? TT.watchKey(t) : "t:" + t.k;
        if (!live(f)) { if (avyState[key] && a && waiting(a)) seen.add(key); continue; }
        let best = null;
        // A band of the tour with no rating that day (Early season, No rating) can't lower its light, so the rated bands'
        // light still rings (alex 2026-11-27). The tour's card shows no light then: the alert shows the rating instead,
        // and names the band with none.
        for (const x of soon(f)) { const dg0 = TT.dangerIn(x, TT.bandsFor(a.name), t.lo, t.hi), { l, dg, own } = TT.watchLevel ? TT.watchLevel(f, dg0, t.cls) : { l: -1, dg: dg0 }; if (l >= 0 && (!best || l > best.l)) best = { l, x, dg, dg0, own }; }
        if (!best || best.l < 1) { if (avyState[key]) { avyState[key] = { lv: best ? best.l : 0, r: 1 }; seen.add(key); } continue; }
        mark(key, best.l);
        const L = TT.LIGHTS[best.l], dg = best.dg, gaps = dg.gaps || [];
        const none = gaps.map((b) => `${bandN(b)}: ${TT.noWord ? TT.noWord(best.x, b) : "No rating"}`).join(", ").replace(/^./, (c) => c.toUpperCase());
        // With a band unrated, the tour's own rating (dg0), never another band's.
        const own = best.dg0 || dg;
        now.push(best.own ? { key, name: t.n, k: t.k, lv: best.l, color: DANGER_C[dg.r], label: `${DANGER[dg.r]} ${inBand(dg.band)} ${dayWord(best.x, f)}`, why: `Tour you watch · the Japan Avalanche Network's rating${none ? ` · ${none}` : ""}`, c: t.c }
          : gaps.length ? { key, name: t.n, k: t.k, lv: best.l, color: DANGER_C[own.r], label: `${DANGER[own.r]} ${inBand(own.band)} ${dayWord(best.x, f)}`, why: `Tour you watch · ${none}${dg.lifted ? ` · Light from the day's highest: ${DANGER[dg.r]} ${inBand(dg.band)}` : ""}`, c: t.c }
          : { key, name: t.n, k: t.k, lv: best.l, color: L.color, label: `${L.label} ${dayWord(best.x, f)}`, why: `Tour you watch · ${dg.lifted ? `Light from the day's highest: ${DANGER[dg.r]} ${inBand(dg.band)} (this tour: ${DANGER[best.dg0.r]} ${inBand(best.dg0.band)})` : `${DANGER[dg.r]} ${inBand(dg.band)}`}`, c: t.c });
        if (spawOf(f)) now[now.length - 1].spaw = true;
      }
      Object.keys(avyState).forEach((k) => { if (!seen.has(k)) delete avyState[k]; });
      putAvy();
      avyList = now.sort((x, y) => avyState[x.key].r - avyState[y.key].r || y.lv - x.lv);
      avyAt = Date.now();
    } catch {}
    paint();
  }
  const avyUnread = () => (avyOn() ? avyList.filter((t) => avyState[t.key] && !avyState[t.key].r) : []);
  function markAvyRead(keys) { keys.forEach((k) => { if (avyState[k]) avyState[k].r = 1; }); putAvy(); paint(); }
  function paintAvy() {
    q("ntAvy").hidden = !avyOn();
    if (!avyOn()) return;
    const fresh = new Set(avyUnread().map((t) => t.key)), n = skiWatch().length, jpTours = TT && TT.watchKey ? skiWatch().filter((t) => /^t:jp:/.test(TT.watchKey(t))).length : 0;
    q("ntAvyWhere").textContent = `The official avalanche forecast, today and tomorrow: Considerable or more ${prefs() ? "in your regions" : "(pick regions to watch them)"}${n ? `, and ${jpTours === n ? "Considerable or more" : "Extra caution or Not recommended"} on the ${n} tour${n > 1 ? "s" : ""} you watch${jpTours && jpTours < n ? " (in Japan, Considerable or more)" : ""}` : ". Watch a tour with the bell in its details in Skiing"}.`;
    q("ntAvyItems").innerHTML = avyList.length ? avyList.map((t, i) => `<li class="${fresh.has(t.key) ? "unread" : ""}"><button type="button" data-v="${i}"><strong>${esc(t.name)}</strong>
      <small><span class="lv" style="--c:${t.color}"><i></i>${esc(t.label)}</span> · ${esc(t.why)}</small>${t.spaw ? `<small class="nt-spaw">Special Public Avalanche Warning in effect.</small>` : ""}</button></li>`).join("")
      : `<li><p>${avyAt ? "No alert right now. Always read the full forecast before you go." : "Checking the avalanche forecast…"}</p></li>`;
    q("ntAvyItems").querySelectorAll("button[data-v]").forEach((b) => b.addEventListener("click", () => {
      const t = avyList[+b.dataset.v];
      markAvyRead([t.key]);
      box.close();
      if (window.tfSki && window.tfSki.show) window.tfSki.show(t.k, t.c);
    }));
  }

  // ---------- fresh stocking (Fishing) ----------
  const FISH_KM = 50, FISH_DAYS = 21;
  const fishPref = () => store.get("fishAlert", null), fishOn = () => !!(fishPref() && fishPref().c);
  let fishState = (() => { try { return JSON.parse(localStorage.getItem("tf:fishAlerts") || "{}") || {}; } catch { return {}; } })();
  const putFish = () => { try { localStorage.setItem("tf:fishAlerts", JSON.stringify(fishState)); } catch {} };
  let fishList = [], fishAt = 0;
  async function checkFish(force) {
    if (!fishOn() || (!force && Date.now() - fishAt < LOAM_FRESH_MS)) return;
    try {
      const d = await fetch("data/fishing/stocked.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null));
      if (!d || !d.waters) throw null;
      const p = fishPref(), from = new Date(Math.max(Date.now() - FISH_DAYS * DAY, Date.parse(p.since || 0) - 14 * DAY)).toISOString().slice(0, 10), now = [], seen = new Set();
      for (const w of d.waters) {
        if (Math.abs(w.c[0] - p.c[0]) > 0.6 || Math.abs(w.c[1] - p.c[1]) > 1) continue;
        const km = kmTo(p.c, w.c); if (km > FISH_KM) continue;
        const fresh = w.r.filter((r) => /^\d{4}-\d\d-\d\d$/.test(r[0]) && r[0] >= from);
        if (!fresh.length) continue;
        const key = `k:${w.id || w.n}:${fresh[0][0]}`;
        seen.add(key); if (!fishState[key]) fishState[key] = { r: 0 };
        const fish = [...new Set(fresh.filter((r) => r[0] === fresh[0][0]).map((r) => `${r[2] ? r[2].toLocaleString() + " " : ""}${(d.sp[r[1]] || "fish").toLowerCase()}`))].join(", ");
        now.push({ key, name: w.n, day: fresh[0][0], c: w.c, km, label: `${new Date(fresh[0][0] + "T12:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}: ${fish}` });
      }
      Object.keys(fishState).forEach((k) => { if (!seen.has(k)) delete fishState[k]; });
      putFish();
      fishList = now.sort((x, y) => fishState[x.key].r - fishState[y.key].r || y.day.localeCompare(x.day) || x.km - y.km);
      fishAt = Date.now();
    } catch {}
    paint();
  }
  const fishUnread = () => (fishOn() ? fishList.filter((t) => fishState[t.key] && !fishState[t.key].r) : []);
  function markFishRead(keys) { keys.forEach((k) => { if (fishState[k]) fishState[k].r = 1; }); putFish(); paint(); }
  function paintFish() {
    q("ntFish").hidden = !fishOn();
    if (!fishOn()) return;
    const fresh = new Set(fishUnread().map((t) => t.key));
    q("ntFishText").textContent = `Lakes and rivers within ${FISH_KM} km of the spot you picked, stocked in the last 3 weeks (the BC, Alberta, Ontario, Manitoba and Nova Scotia stocking reports, which give dates).`;
    q("ntFishItems").innerHTML = fishList.length ? fishList.map((t, i) => `<li class="${fresh.has(t.key) ? "unread" : ""}"><button type="button" data-f="${i}"><strong>${esc(t.name)}</strong>
      <small>${esc(t.label)} · ${Math.round(t.km)} km away</small></button></li>`).join("")
      : `<li><p>${fishAt ? "Nothing stocked near you in the last 3 weeks. You'll see it here the morning after the report comes out." : "Checking the stocking reports…"}</p></li>`;
    q("ntFishItems").querySelectorAll("button[data-f]").forEach((b) => b.addEventListener("click", () => {
      const t = fishList[+b.dataset.f];
      markFishRead([t.key]);
      box.close();
      // fishing.js loads with Fishing (winter.js): from another sport, it comes first.
      (window.tfLoadSport ? window.tfLoadSport("fish") : Promise.resolve()).catch(() => {}).then(() => { if (window.tfFish && window.tfFish.show) window.tfFish.show(t.c[0], t.c[1], t.name); });
    }));
  }
  const fishWhere = () => { const m = window.tfLeaflet; return m ? [Math.round(m.getCenter().lat * 100) / 100, Math.round(m.getCenter().lng * 100) / 100] : null; };

  // ---------- painting ----------
  function paint() {
    // Only this sport's own alerts count (alex 2026-12-12, "I don't understand the notification": Skiing's You tab showed a
    // red 1 for a new MTB trail). The other sports' alerts wait, with their count, in the box's "Alerts for other sports".
    // Hunting, Adventure moto and Hiking have none of their own, so their bell counts the ones turned on there.
    const c = counts(), n = c.own;
    const any = !c.mtb && !c.ski && !c.fish;   // a sport with no alerts of its own names them all
    const nNew = (c.mtb || any) && c.nNew, nLoam = (c.mtb || any) && c.nLoam, nAvy = (c.ski || any) && c.nAvy, nFish = (c.fish || any) && c.nFish;
    btn.innerHTML = `<span aria-hidden="true">🔔</span>${n ? `<span class="nt-count">${n > 99 ? "99+" : n}</span>` : ""}`;
    const parts = [nFish && `${nFish} fresh stocking${nFish > 1 ? "s" : ""}`, nAvy && `${nAvy} avalanche alert${nAvy > 1 ? "s" : ""}`, nNew && `${nNew} new trail${nNew > 1 ? "s" : ""}`, nLoam && `${nLoam} prime loam alert${nLoam > 1 ? "s" : ""}`].filter(Boolean);
    // Bike words only in MTB: the other sports' 🔔 holds their own alerts (alarms, avalanche, stocking).
    const bike = !document.body.classList.contains("sport-alt");
    btn.title = parts.length ? parts.join(", ") : !bike ? "Notifications" : prefs() ? "No new trails" : "Get notified about new trails and prime loam";
    btn.setAttribute("aria-label", btn.title);
    if (box.open && !q("ntList").hidden) { paintList(); paintPushRow(); }
  }
  // Unread alerts per kind, how many the bell counts in the sport the app is in now (own), and how many wait in the box's
  // "Alerts for other sports" (other).
  function counts() {
    const sp = sportNow(), nNew = prefs() ? unread().length : 0, nLoam = loamUnread().length, nAvy = avyUnread().length, nFish = fishUnread().length;
    // Hunting, Adventure moto and Hiking have no alerts of their own: their bell counts the ones turned on there.
    const own = sp === "mtb" ? nNew + nLoam : sp === "ski" ? nAvy : sp === "fish" ? nFish : nNew + nLoam + nAvy + nFish;
    const mine = sp === "mtb" ? nNew + nLoam : sp === "ski" ? nAvy : sp === "fish" ? nFish : 0;   // in this sport's own part of the box
    return { nNew, nLoam, nAvy, nFish, own, other: nNew + nLoam + nAvy + nFish - mine, mtb: sp === "mtb", ski: sp === "ski", fish: sp === "fish" };
  }
  // Canada groups the picker offers: the ones picked, then "Around you" and "Around where the map is" (outside the home
  // regions only, and not when a picked group already covers that spot). Filled in by paintPick, read by Save.
  let caOffer = [], caReady = false;
  const near = (g, c) => kmTo(g.c, c) < 40;
  async function caChoices(p) {
    const picked = caGroups(p).map((g) => ({ ...g, on: true }));
    if (!window.tfCaAround) return picked;
    const m = window.tfLeaflet && window.tfLeaflet.getCenter(), spots = [];
    const home = window.tfCaHomeLL && window.tfCaHomeLL();
    if (home) spots.push(["Around you", home]);
    if (m) spots.push(["Around where the map is", [m.lat, m.lng]]);
    const areas = await ridingAreas();
    for (const [label, ll] of spots) {
      if ([...picked, ...caOffer].some((g) => near(g, ll))) continue;
      const g = await window.tfCaAround(ll).catch(() => null);
      if (!g) continue;
      // Named after the nearest riding area (data/riding-areas.json) within 40 km, so a saved group still reads right later.
      let best = null, d = 40;
      areas.forEach((a) => { const k = kmTo(ll, a.c); if (k < d) { d = k; best = a.name; } });
      const n = best ? `Around ${best}` : label;
      if (!picked.concat(caOffer).some((x) => x.n === n)) caOffer.push({ ...g, n, label: best ? `${label} (${best})` : label });
    }
    return picked.concat(caOffer);
  }
  async function paintCa() {
    caOffer = []; caReady = false;
    const p = prefs(), groups = await caChoices(p);
    caOffer = groups; caReady = true;
    q("ntZones").querySelectorAll("label.nt-ca").forEach((l) => l.remove());
    // Nothing picked yet and living outside the home regions: "Around you" instead of All regions.
    const first = !p && groups[0] && /^Around you/.test(groups[0].label || "");
    if (first) { groups[0].on = true; const all = q("ntZones").querySelector('input[value="all"]'); if (all) all.checked = false; }
    q("ntZones").insertAdjacentHTML("afterbegin", groups.map((g, i) => `<label class="nt-ca"><input type="checkbox" value="ca:${i}"${g.on ? " checked" : ""}>${esc(g.label || g.n)}</label>`).join(""));
  }
  // The sport the app is in now (the body's sport-* class, set by index.html).
  function sportNow() {
    const b = document.body.classList;
    return b.contains("sport-ski") ? "ski" : b.contains("sport-hunt") ? "hunt" : b.contains("sport-fish") ? "fish" : b.contains("sport-moto") ? "moto" : b.contains("sport-hike") ? "hike" : "mtb";
  }
  let picked = false;   // a box ticked since the picker opened: kept as it is when the account answers
  q("ntPick").addEventListener("change", () => { picked = true; });
  function paintPick() {
    picked = false;
    const p = prefs(), on = new Set(p ? p.zones : ["all"]);
    q("ntZones").innerHTML = [["all", "All regions"], ...ZONES.map((z) => [z.id, z.name])]
      .map(([id, name]) => `<label><input type="checkbox" value="${id}"${on.has(id) ? " checked" : ""}>${esc(name)}</label>`).join("");
    paintCa();
    // Someone setting up alerts for the first time from another sport (Skiing's avalanche alerts) doesn't get MTB's prime
    // loam and new trails by default: those boxes, folded under "Alerts for other sports", start unticked there.
    const firstOther = !p && sportNow() !== "mtb" && store.get("loamArea", null) == null && store.get("notifyNew", null) == null
      && !(window.tfToRideList ? window.tfToRideList().length : 0);   // loam alerts already at work on a To ride list stay as they are
    q("ntLoamArea").checked = !firstOther && loamOn();
    q("ntNewOn").checked = !firstOther && newOn();
    q("ntAvyOn").checked = avyOn();
    q("ntFishOn").checked = fishOn();
    q("ntFishWhere").textContent = fishOn() ? `(within ${FISH_KM} km of the spot you picked; saving again moves it to where the map is now)` : `(within ${FISH_KM} km of where the map is now)`;
    q("ntPick").hidden = false; q("ntList").hidden = true;
    paintPush();
  }
  // "All regions" and single regions don't mix.
  q("ntZones").addEventListener("change", (e) => {
    const all = q("ntZones").querySelector('input[value="all"]');
    if (e.target === all && all.checked) q("ntZones").querySelectorAll('input:not([value=all]):not([value^="ca:"])').forEach((i) => { i.checked = false; });
    else if (e.target !== all && e.target.checked && !/^ca:/.test(e.target.value)) all.checked = false;   // a Canada area adds to All regions
  });
  q("ntSave").addEventListener("click", () => {
    const picks = [...q("ntZones").querySelectorAll("input:checked")].map((i) => i.value);
    // Saved before the Canada choices showed up: keep the groups picked before.
    const ca = !caReady ? caGroups(prefs()) : picks.filter((v) => /^ca:/.test(v)).map((v) => caOffer[+v.slice(3)]).filter(Boolean).map(({ n, c, ids }) => ({ n, c, ids }));
    const zones = [...new Set(picks.filter((v) => !/^ca:/.test(v)).concat(ca.flatMap((g) => g.ids)))];
    store.set("loamArea", q("ntLoamArea").checked);
    store.set("notifyNew", q("ntNewOn").checked);
    store.set("avyAlert", q("ntAvyOn").checked);
    if (!q("ntFishOn").checked) store.set("fishAlert", null);
    else { const c = fishWhere(), f = fishPref(); if (c) store.set("fishAlert", { c, since: f ? f.since : new Date().toISOString() }); }
    if (!zones.length) { try { localStorage.removeItem("tf:notify"); } catch {} window.dispatchEvent(new Event("tf:setting")); }
    else { const p = prefs(); store.set("notify", { zones, since: p ? p.since : new Date().toISOString(), ...(ca.length ? { ca } : {}) }); }
    checkLoam(true); checkAvy(true); checkFish(true);
    pushSync(0, true);   // right away (on iPhone the app is often put away straight after Save), even if nothing looks changed
    if (zones.length || watching() || (avyOn() && skiWatch().length) || fishOn()) showList(); else box.close();
    paint();
  });
  q("ntEdit").addEventListener("click", paintPick);
  q("ntAll").addEventListener("click", () => { markFishRead(fishUnread().map((t) => t.key)); markAvyRead(avyUnread().map((t) => t.key)); markLoamRead(loamUnread().map((t) => t.key)); markRead(unread().map(keyOf)); });

  function paintLoam() {
    q("ntLoam").hidden = !loamOn();
    if (!loamOn()) return;
    const fresh = new Set(loamUnread().map((t) => t.key)), items = loamList;
    const what = [prefs() && "the trails in your regions", "your To ride trails"].filter(Boolean);
    q("ntLoamWhere").textContent = `Damp hero dirt (Loam index 40 to 59, an estimate from Open-Meteo soil moisture) on ${what.join(" and ")}, now and in the next 3 days.`;
    const trailBtn = (t, data) => `<button type="button" ${data}><strong>${esc(t.name)}</strong>
      <small><span class="lv${t.soon ? " soon" : ""}"><i></i>Loam ${t.v}${t.soon ? ` ${esc(t.soon.day)}` : ""}</span>${t.why ? ` · ${esc(t.why)}` : t.kind ? ` · ${esc(t.kind)}` : ""}</small></button>`;
    q("ntLoamItems").innerHTML = items.length ? items.map((t, i) => `<li class="${fresh.has(t.key) ? "unread" : ""}">${t.area
      ? `<details data-a="${i}"><summary><strong>${esc(t.name)}</strong><small><span class="lv${t.soon ? " soon" : ""}"><i></i>${esc(t.why)}</span></small></summary>
        <ol>${t.trails.map((x, j) => `<li>${trailBtn(x, `data-l="${i}" data-j="${j}"`)}</li>`).join("")}</ol></details>`
      : trailBtn(t, `data-l="${i}"`)}</li>`).join("")
      : `<li><p>${loamBusy || (!loamAt && watching()) ? "Checking the loam…" : watching() ? "Nothing you watch is likely in prime loam now or in the next 3 days. You'll see trails here when they are." : "Pick regions, or add trails to your To ride list (☆ To ride in a trail's details), to hear when they're in prime loam."}</p></li>`;
    q("ntLoamItems").querySelectorAll("details[data-a]").forEach((d) => d.addEventListener("toggle", () => {
      if (d.open) { const t = items[+d.dataset.a]; if (alertState[t.key] && !alertState[t.key].r) { alertState[t.key].r = 1; putAlerts(); d.parentNode.classList.remove("unread"); paint(); } }
    }));
    q("ntLoamItems").querySelectorAll("button[data-l]").forEach((b) => b.addEventListener("click", () => {
      const a = items[+b.dataset.l], t = b.dataset.j == null ? a : a.trails[+b.dataset.j];
      markLoamRead([a.key]);
      box.close();
      toMtb();
      // center: the spot the Loam index was read at, so the trail's details show the same number.
      window.tfShowFound({ type: t.type || "w", items: t.ids.map((id) => ({ id })), name: t.name, kind: t.kind, center: window.L && t.c ? window.L.latLng(t.c[0], t.c[1]) : undefined });
    }));
  }
  function paintList() {
    paintList0();
    paintOther();
    // Skiing and Fishing: their own alert off says so (the list would hold only the folded other sports), and the
    // button reads "Change alerts" (the regions are MTB's words).
    const sp = sportNow(), own = { ski: ["ntAvy", "Avalanche alerts are off."], fish: ["ntFish", "Fresh stocking alerts are off."] }[sp];
    if (own) { listNone.textContent = q(own[0]).hidden ? own[1] : ""; listNone.hidden = !listNone.textContent; if (!listNone.isConnected) q("ntList").insertBefore(listNone, listOther); }
    else if (sp === "mtb") listNone.remove();
    if (sp !== "mtb") q("ntEdit").textContent = "Change alerts";
  }
  function paintList0() {
    paintFish();
    paintAvy();
    paintLoam();
    const p = prefs();
    q("ntEdit").textContent = p ? "Change regions" : "Pick regions";
    q("ntAll").hidden = !unread().length && !loamUnread().length && !avyUnread().length && !fishUnread().length;
    if (!newOn()) {
      q("ntNewWhere").textContent = "New trail notifications are off.";
      q("ntItems").innerHTML = "";
      return;
    }
    if (!p) {
      q("ntNewWhere").textContent = "Pick regions to hear about every new trail mapped there.";
      q("ntItems").innerHTML = "";
      return;
    }
    const items = mine(), fresh = new Set(unread().map(keyOf));
    const from = new Date(cutoff(p)).toLocaleDateString(document.documentElement.lang || undefined, { month: "short", day: "numeric" });   // "11 déc." in French
    // One plain sentence: what these are, where they come from, since when and where (was a run-on "region, region · new
    // since your last visit (Dec 11)" that alex couldn't read, 2026-12-12).
    q("ntNewWhere").textContent = `Trails first mapped on OpenStreetMap since ${visit && visit > p.since ? "your last visit" : "you turned this on"} (${from}), in ${regionsSentence(p)}.`;
    q("ntItems").innerHTML = items.length ? items.map((it, i) => `<li class="${fresh.has(keyOf(it)) ? "unread" : ""}"><button type="button" data-i="${i}">
      <strong>${esc(it.name || "Unnamed trail")}</strong>
      <small>${esc(LABEL[it.c.cat])} · ${esc(zoneName(it.z))} · mapped ${ago(it.ft || it.at)}</small></button></li>`).join("")
      : `<li><p>No new trails since ${visit && visit > p.since ? "your last visit" : "you turned this on"}. When someone maps one, it shows up here the next morning.</p></li>`;
    q("ntItems").querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => {
      const it = items[+b.dataset.i];
      markRead([keyOf(it)]);
      box.close();
      toMtb();
      window.tfShowFound({ type: "w", items: it.ids.map((id) => ({ id })), name: it.name || "Unnamed trail", kind: LABEL[it.c.cat] });
    }));
  }
  // A new trail or a prime loam trail opens in Mountain biking, where its card lives: tapped from Skiing's bell it opened
  // an MTB card the Skiing page hides, so the sheet stayed blank white (alex's iPhone, 2026-12-12).
  function toMtb() {
    const sel = document.getElementById("sport");
    if (sportNow() === "mtb" || !sel) return;
    sel.value = "mtb"; sel.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function showList() { q("ntPick").hidden = true; q("ntList").hidden = false; paintList(); paintPushRow(); }
  // Alerts picked in this box show here when Trail Finder is open; without phone notifications nothing reaches the
  // phone while it's closed, and testers who picked regions thought they'd hear about them (usage, Nov 2026: many
  // picked regions, almost none turned the phone switch on). So the list says so, with a Turn on button (a tap, as
  // iPhone requires). Only where this device can get them, never after the phone's Don't Allow; after "Not now" on
  // the ask card it's the plain line without the button.
  function paintPushRow() {
    const row = q("ntPushRow");
    const any = !!prefs() || loamOn() || avyOn() || fishOn();
    row.hidden = !any || !pushOk || pushIsOn() || perm() === "denied";
    if (row.hidden) return;
    const said = !!askState().no;
    q("ntPushRowText").textContent = said
      ? (sportNow() === "mtb" ? "These alerts show here when you open Trail Finder. Phone notifications are off: Change regions has the switch to turn them on."
        : "These alerts show here when you open Trail Finder. Phone notifications are off: Change alerts has the switch to turn them on.")
      : "These alerts show here when you open Trail Finder. Turn on phone notifications to also get them on this phone.";
    q("ntPushGo").hidden = said;
  }

  btn.addEventListener("click", () => {
    openBox();
  });
  // Each sport's own alerts first, the other sports' folded under them (alex, 2026-10-26: every mode its own features).
  const other = document.createElement("details");
  other.className = "nt-other";
  other.innerHTML = "<summary>Alerts for other sports</summary>";
  const huntRow = document.createElement("p");
  huntRow.className = "nt-opt nt-hunt";
  huntRow.innerHTML = `⏰ Legal light alarms (shooting light starts and ends): tick them in <button type="button" class="nt-link">Light and moon</button> on the Hunting panel.`;
  huntRow.querySelector("button").addEventListener("click", () => {
    box.close();
    const a = document.getElementById("hnAlarms");
    if (a) { a.open = true; (window.tfPanelScrollTo || ((el) => el.scrollIntoView()))(a, "center", true); }
  });
  const noneRow = document.createElement("p");
  noneRow.className = "nt-none";
  const noneText = (sp) => `${sp === "moto" ? "Adventure moto" : "Hiking"} has no alerts of its own yet. You can turn on another sport's alerts below.`;
  function sortOpts() {
    const sp = sportNow();
    const MINE = { mtb: ["ntLoamArea", "ntNewOn"], ski: ["ntAvyOn"], hunt: [], fish: ["ntFishOn"], moto: [], hike: [] }[sp];
    const opts = ["ntLoamArea", "ntNewOn", "ntAvyOn", "ntFishOn"].map((id) => q(id).closest("label"));
    const pick = q("ntPick"), first = pick.querySelector(".nt-push");
    if (sp === "hunt") pick.insertBefore(huntRow, first); else huntRow.remove();
    // A sport without alerts of its own (Adventure moto, Hiking) says so, so the card isn't a lone "Also send them to this
    // phone" under a closed list.
    if (!MINE.length && sp !== "hunt") { noneRow.textContent = noneText(sp); pick.insertBefore(noneRow, first); }
    else noneRow.remove();
    opts.filter((l) => MINE.includes(l.querySelector("input").id)).forEach((l) => pick.insertBefore(l, sp === "hunt" ? huntRow : first));
    opts.filter((l) => !MINE.includes(l.querySelector("input").id)).forEach((l) => other.append(l));
    pick.insertBefore(other, first);
    // The regions are for loam, new trails and avalanches: in Hunting and Fishing they go with the other sports' alerts.
    const zh = pick.querySelector(".nt-zhead"), zs = q("ntZones"), row = pick.querySelector(".nt-row");
    if (sp === "hunt" || sp === "fish" || sp === "moto" || sp === "hike") other.append(zh, zs); else { pick.insertBefore(zh, row); pick.insertBefore(zs, row); }
  }
  // The list (after saving) follows the same rule: this sport's alerts, then the other sports' folded under them, so
  // Skiing's bell doesn't open on MTB's prime loam (deep test 2026-11-27). Each sport's alerts sit in a group named after
  // the sport, so in the fold they read "Mountain biking", "Skiing", "Fishing" (alex 2026-12-12: an MTB trail under
  // Skiing's bell didn't say it was about mountain biking).
  const listOther = document.createElement("details");
  listOther.className = "nt-other";
  listOther.innerHTML = "<summary></summary>";
  const listNone = document.createElement("p");
  listNone.className = "nt-none";
  const GROUPS = { mtb: ["Mountain biking", ["ntLoam", "ntNew"]], ski: ["Skiing", ["ntAvy"]], fish: ["Fishing", ["ntFish"]] };
  const grp = {};
  Object.entries(GROUPS).forEach(([k, [name, ids]]) => {
    const g = grp[k] = document.createElement("div");
    g.className = "nt-grp"; g.dataset.sp = k;
    g.innerHTML = `<h3 class="nt-sp">${esc(name)}</h3>`;
    ids.forEach((id) => g.append(q(id)));
  });
  sortList();   // in the box from the start, so q() always finds them
  function sortList() {
    const sp = sportNow(), list = q("ntList"), row = list.querySelector(".nt-row");
    if (grp[sp]) list.insertBefore(grp[sp], row);
    Object.keys(grp).filter((k) => k !== sp).forEach((k) => listOther.append(grp[k]));
    if (!grp[sp]) { listNone.textContent = sp === "hunt" ? "Hunting's legal light alarms are on the Hunting panel, in Light and moon." : noneText(sp); listNone.hidden = false; list.insertBefore(listNone, row); } else listNone.remove();
    list.insertBefore(listOther, row);
  }
  // In the fold, a group shows only what is on (an alert that's off is said on its own sport's bell), and the fold says
  // how many unread alerts it holds.
  function paintOther() {
    const sp = sportNow();
    if (sp !== "mtb") q("ntNew").hidden = !newOn() || !prefs();
    else q("ntNew").hidden = false;
    Object.values(grp).forEach((g) => { g.hidden = [...g.children].filter((x) => !x.classList.contains("nt-sp")).every((x) => x.hidden); });
    const n = counts().other;
    listOther.querySelector("summary").textContent = n ? `Alerts for other sports · ${n} new` : "Alerts for other sports";
    listOther.hidden = !Object.keys(grp).some((k) => k !== sp && !grp[k].hidden);
  }
  function openBox() {
    sortOpts(); sortList();
    prefs() || (loamOn() && loamList.length) || (avyOn() && skiWatch().length) || fishOn() ? showList() : paintPick();
    // The box itself takes the focus, not its first control (the fold showed a focus ring on alex's iPhone).
    if (!box.open) { box.showModal(); box.focus({ preventScroll: true }); }
    checkLoam(); checkAvy(); checkFish();
  }

  paint();
  load();
  // Pick up the next night's trails on a page left open, and settings pulled from the rider's account.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (Date.now() - fetchedAt > 3 * 3600e3) load(); else checkLoam();
    checkAvy(); checkFish();
    pushSync();   // an iPhone app brought back from the background: send a change it didn't get to send before it was put away
  });
  window.addEventListener("tf:settings-synced", (e) => { if (e.detail.some((k) => /^(avyAlert|fishAlert|skiWatch|folders|want|notify|notifyNew|loam(New|Ride|Alert|Area))$/.test(k))) { paint(); if (box.open && !q("ntPick").hidden && !picked && e.detail.some((k) => /^(avyAlert|fishAlert|notify|notifyNew|loam)/.test(k))) paintPick(); setTimeout(rewatch, 300); } });   // from another device: this phone's notifications follow
  window.addEventListener("storage", (e) => { if (/^tf:(notify|notifyNew|avyAlert|fishAlert|skiWatch|loam(New|Ride|Alert|Area))$/.test(e.key || "")) paint(); });
  // A trail added to (or taken off) the To ride list, or settings pulled from the account: check its loam soon.
  let watchKey = "";
  const rewatch = () => {
    const k = loamOn() + "," + newOn() + "," + avyOn() + "|" + JSON.stringify(prefs()) + "|" + rideList().map((t) => t.key).join(";") + "|" + skiWatch().map((t) => t.k).join(";") + "|" + JSON.stringify(fishPref());
    if (k !== watchKey) { watchKey = k; checkLoam(true); checkAvy(true); checkFish(true); pushSync(); }
  };
  window.addEventListener("tf:setting", () => setTimeout(rewatch, 300));
  window.addEventListener("tf:sport", () => setTimeout(paint));
  window.addEventListener("tf:account", () => setTimeout(rewatch, 1500));
  setTimeout(rewatch, 2000);   // the To ride list, once index.html has it

  // ---------- phone notifications (Web Push) ----------
  // Sent by scripts/push-loam.mjs (.github/workflows/loam-push.yml) from what push_save() stored for this phone.
  // On iPhone, web pages can't get them: only the site added to the Home Screen can (iOS 16.4 or newer).
  // Inside the iPhone app (ios-app) there's no web push at all: the app's own notifications (PushNotifications plugin)
  // give Apple's device token instead, saved as a subscription whose endpoint is Apple's push address ({ apns }),
  // and the job sends those through Apple (APNs) with the same messages. The Android app does the same with a Firebase
  // token ({ fcm }), sent through Firebase Cloud Messaging.
  // True all year: the job runs every 3 hours from 14:07 to 02:07 UTC (loam-push.yml), 6 am to 6 pm Pacific in winter
  // and 7 am to 7 pm in summer. "about 7 am, 10 am…" was an hour late in winter and named no time zone (pass 5, B11).
  const inLang = (s) => (window.tfLang && window.tfLang.t ? window.tfLang.t(s) : s);
  const PUSH_TIMES = "about every 3 hours through the day (Pacific time)";
  const CAP = window.Capacitor;
  const NATIVE = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform() && (CAP.PluginHeaders || []).some((h) => h.name === "PushNotifications"));
  const NP = NATIVE ? (CAP.registerPlugin ? CAP.registerPlugin("PushNotifications") : (CAP.Plugins || {}).PushNotifications) : null;
  const pushOk = NATIVE || ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window && window.isSecureContext);
  let nativePerm = "prompt";
  const perm = () => (NATIVE ? nativePerm : Notification.permission);
  const tokenWaits = [];
  if (NP) {
    NP.addListener("registration", (t) => tokenWaits.splice(0).forEach((w) => w.ok(t.value)));
    NP.addListener("registrationError", (e) => tokenWaits.splice(0).forEach((w) => w.no(new Error((e && e.error) || "the phone didn't give a push address"))));
    NP.addListener("pushNotificationActionPerformed", () => openBox());   // a tapped notification opens the 🔔 box
    NP.checkPermissions().then((p) => { nativePerm = p.receive; }, () => {});
  }
  // This phone's push token: Apple's in the iPhone app, Firebase's in the Android app (asked each time; it's the same
  // unless the phone changed it).
  const nativeToken = () => new Promise((ok, no) => {
    tokenWaits.push({ ok, no });
    setTimeout(() => no(new Error("no answer from the push service")), 20000);
    NP.register().catch(no);
  });
  // The Android app (android-app, built with the Firebase file) gets a Firebase token instead: saved as { fcm }, and the
  // job sends those through Firebase Cloud Messaging.
  const ANDROID = NATIVE && CAP.getPlatform && CAP.getPlatform() === "android";
  const nativeSub = (tok) => (ANDROID
    ? { endpoint: `https://fcm.googleapis.com/fcm/send/${tok}`, toJSON: () => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${tok}`, fcm: tok }) }
    : { endpoint: `https://api.push.apple.com/3/device/${tok}`, toJSON: () => ({ endpoint: `https://api.push.apple.com/3/device/${tok}`, apns: tok }) });
  const iPhone = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} };
  const pushId = () => lsGet("tf:pushId");
  async function rpc(fn, args) {
    const a = window.tfAccount;
    if (!a || !a.url) throw new Error("no server");
    const r = await fetch(`${a.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: a.key, "Content-Type": "application/json" }, body: JSON.stringify(args || {}) });
    if (!r.ok) throw new Error(r.status === 404 ? "setup" : "HTTP " + r.status);
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  }
  // The site's public push key, fetched when the box opens: iPhone only allows subscribing right after the tap.
  let pushKey = null;
  const getKey = () => pushKey || (pushKey = rpc("push_key").then((k) => { if (!k) pushKey = null; return k; }, (e) => { pushKey = null; throw e; }));
  const keyBytes = (b64) => { const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - b64.length % 4) % 4)); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
  const r5 = (x) => Math.round(x * 1e5) / 1e5;
  // What this phone wants, for the job: the same switches and regions as the 🔔, and the To ride trails' spots.
  const pushWatch = () => {
    const p = prefs();
    return { v: APP_V, zones: p ? p.zones : [], ca: caGroups(p).map((g) => ({ n: g.n, ids: g.ids })), since: p ? p.since : null, loam: loamOn(), newt: newOn() && !!p,
      ride: rideList().filter((t) => t.c).map((t) => ({ k: t.key, n: t.name, c: [r5(t.c[0]), r5(t.c[1])] })),
      avy: avyOn(), tours: avyOn() ? skiWatch().map((t) => ({ k: t.k, n: t.n, c: t.c, lo: t.lo, hi: t.hi, cls: t.cls })) : [],
      fish: fishOn() ? { c: fishPref().c, since: fishPref().since } : null,
      ...(window.tfLang && window.tfLang.lang === "fr" ? { l: "fr" } : {}),   // the app's language: its alerts come in French (scripts/push-words.mjs)
      ...(window.tfFriend ? { f: 1 } : {}) };   // alex or a friend (friends.js): new-trail alerts include unofficial trails
  };
  const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error("no service worker")), 8000))]);
  const lastSave = () => { try { return JSON.parse(lsGet("tf:pushSaved") || "{}") || {}; } catch { return {}; } };
  async function pushSave(sub, force) {
    const watch = pushWatch(), body = { p_id: pushId(), p_sub: sub.toJSON(), p_watch: watch };
    const hash = JSON.stringify([sub.endpoint, watch]), last = lastSave();
    if (!force && last.h === hash && Date.now() - last.at < 3 * 86400e3) return;   // nothing new (re-saved every few days anyway)
    await rpc("push_save", body);
    lsSet("tf:pushSaved", JSON.stringify({ h: hash, at: Date.now() }));
    lsSet("tf-alertPhone", null);   // a fresh save may have re-made this phone's row: ask again for the alert list
  }
  // alex's own phone (signed in with an admin account: friends.js "tf-admin") also gets the crash and error alerts
  // (scripts/app-alert.mjs, alex 2026-11-27). The server checks the account and adds this phone's push id
  // (supabase/alert-phones.sql). Asked once per push id; nothing for anyone else.
  async function alertPhone() {
    let admin = false;
    try { admin = localStorage.getItem("tf-admin") === "1"; } catch {}
    const a = window.tfAccount, id = pushId();
    if (!admin || !id || !a || !a.client || typeof a.client.rpc !== "function" || lsGet("tf-alertPhone") === id) return;
    try { const { data, error } = await a.client.rpc("tf_alert_phone_set", { p_id: id }); if (!error && data === true) lsSet("tf-alertPhone", id); } catch {}
  }
  // Signed out (or another account): this phone leaves the alert list.
  window.addEventListener("tf:admin", () => {
    let admin = false;
    try { admin = localStorage.getItem("tf-admin") === "1"; } catch {}
    if (admin) { if (pushId() && perm() === "granted") alertPhone(); return; }
    const id = lsGet("tf-alertPhone");
    if (id) rpc("tf_alert_phone_drop", { p_id: id }).then(() => lsSet("tf-alertPhone", null), () => {});
  });
  // Keep the job's copy of this phone's settings and To ride list up to date, and renew an expired push address.
  // A failure is kept (tf:pushErr) and shown on the 📱 line, so a phone that stops updating says why.
  let syncT = 0, pushErr = lsGet("tf:pushErr") || "";
  function pushSync(wait = 1500, force = false) {
    if (!pushOk || !pushId()) return;
    clearTimeout(syncT);
    syncT = setTimeout(async () => {
      try {
        let sub;
        if (NATIVE) {
          nativePerm = (await NP.checkPermissions()).receive;
          if (nativePerm !== "granted") throw new Error("notifications not allowed");
          sub = nativeSub(await nativeToken());
        } else {
          if (Notification.permission !== "granted") throw new Error("notifications not allowed");
          const reg = await swReady();
          sub = await reg.pushManager.getSubscription();
          if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(await getKey()) })
            .catch(() => { throw new Error("the phone dropped its push address: turn “Also send them to this phone” off and on again"); });
        }
        await pushSave(sub, force);
        alertPhone();
        pushErr = "";
      } catch (e) { pushErr = (e && e.message) || String(e); }
      lsSet("tf:pushErr", pushErr || null);
      if (box.open) paintPush();
    }, wait);
  }
  // What the job will check for this phone, so a phone with nothing picked (the Home Screen app keeps its own
  // settings, apart from Safari's) says so instead of staying quiet.
  function watchingText() {
    const p = prefs(), n = p ? (p.zones.includes("all") ? ZONES.length : p.zones.filter((id) => !isCa(id)).length) + caGroups(p).length : 0, r = loamOn() ? rideList().length : 0, st = avyOn() ? skiWatch().length : 0;
    const fishLine = fishOn() ? ` Fresh stocking: lakes and rivers within ${FISH_KM} km of the spot you picked.` : "";
    if (!n && !r && !st) return fishLine ? fishLine.trim() : "It's watching nothing yet: pick your regions below and tap Save, or sign in to bring them over.";
    const parts = [n && (p.zones.includes("all") ? "all regions" : `${n} region${n > 1 ? "s" : ""}`), r && `${r} To ride trail${r > 1 ? "s" : ""}`, st && `${st} ski tour${st > 1 ? "s" : ""}`].filter(Boolean);
    const what = [loamOn() && "prime loam", newOn() && n && "new trails", avyOn() && "avalanche danger"].filter(Boolean);
    return what.length ? `Watching ${parts.join(", ")} for ${what.join(", ")}.${fishLine}` : fishLine ? fishLine.trim() : "The switches above are off, so it won't send anything.";
  }
  function pushMsg(text) { q("ntPushMsg").textContent = text; }
  function paintPush() {
    const on = q("ntPushOn");
    on.checked = !!pushId() && pushOk && perm() === "granted";
    on.disabled = !pushOk;
    if (!pushOk) return pushMsg(CAP && CAP.isNativePlatform && CAP.isNativePlatform() ? (CAP.getPlatform && CAP.getPlatform() === "android"
      ? "Phone notifications aren't in this version of the Android app yet." : "Update Trail Finder in TestFlight to get notifications in the app.")
      : iPhone && !navigator.standalone
      ? "On iPhone, this works from the Home Screen: in Safari tap Share, then Add to Home Screen. Open Trail Finder from that icon and turn this on there."
      : iPhone ? "Phone notifications need iOS 16.4 or newer." : "This browser can't show notifications.");
    if (perm() === "denied") return pushMsg("Notifications are blocked for Trail Finder. Allow them in your phone's settings, then turn this on.");
    const at = lastSave().at, ago = at && Math.round((Date.now() - at) / 60000);
    const sent = !at ? "" : ago < 2 ? " Sent to Trail Finder just now." : ago < 120 ? ` Sent to Trail Finder ${ago} min ago.`
      : ` Last sent to Trail Finder ${new Date(at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\.$/, "")}.`;   // "4:05 p.m.." (pass 5, B14)
    // The reason in plain words, never the server's own ("HTTP 500", pass 5, B14).
    const why = /^(notifications not allowed|the phone dropped)/.test(pushErr) ? pushErr : "no signal or the server is busy";
    pushMsg(!on.checked ? "" : pushErr ? `On for this phone, but your latest changes didn't reach Trail Finder (${why}). Tap Save to try again.`
      : `On for this phone. ${watchingText()}${sent}`);
    // its own piece of text, so its French doesn't depend on the sentence before it
    if (on.checked && !pushErr) { const t = document.createElement("span"); t.textContent = ` Checked ${PUSH_TIMES}.`; q("ntPushMsg").append(t); }
    if (!NATIVE) getKey().catch(() => {});
  }
  // Turn phone notifications on for this device: asks the phone (from a tap: iPhone requires it), then saves its push
  // address. Used by the 📱 switch and by the ask after a save (below). Throws "blocked", "not allowed" or "setup".
  async function pushTurnOn() {
    if (NATIVE) {
      // The app: the phone asks once (Allow / Don't Allow; Android 13 and newer), then Apple or Firebase gives this phone's push address.
      let p = (await NP.checkPermissions()).receive;
      if (p !== "granted") p = (await NP.requestPermissions()).receive;
      nativePerm = p;
      if (p !== "granted") throw new Error(p === "denied" ? "blocked" : "not allowed");
      const sub = nativeSub(await nativeToken());
      if (!pushId()) lsSet("tf:pushId", crypto.randomUUID());
      lsSet("tf:pushSaved", null);
      await pushSave(sub);
    } else {
      // Ask first, straight from the tap (iPhone requires it), then subscribe.
      const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (perm !== "granted") throw new Error(perm === "denied" ? "blocked" : "not allowed");
      const key = await getKey();
      if (!key) throw new Error("setup");
      const reg = await swReady();
      const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
      if (!pushId()) lsSet("tf:pushId", crypto.randomUUID());
      lsSet("tf:pushSaved", null);
      await pushSave(sub);
      reg.showNotification(inLang("Phone notifications are on"), { body: inLang(`Trail Finder checks ${PUSH_TIMES}.`), icon: "icons/icon-192.png", tag: "tf-on" }).catch(() => {});
    }
  }
  const pushFail = (err) => (err.message === "blocked" ? "Notifications are blocked for Trail Finder. Allow them in your phone's settings, then try again."
    : err.message === "setup" ? "Phone notifications aren't set up on the site yet. Try again later."
    : err.message === "not allowed" ? "Tap Allow when your phone asks, to get notifications."
    : `Couldn't turn on notifications (${(window.tfErrText ? window.tfErrText(err) : err.message)}). Try again in a moment.`);
  q("ntPushOn").addEventListener("change", async (e) => {
    const on = e.target;
    on.disabled = true;
    try {
      if (on.checked) await pushTurnOn();
      else {
        const id = pushId();
        lsSet("tf:pushId", null); lsSet("tf:pushSaved", null);
        if (id) await rpc("push_delete", { p_id: id }).catch(() => {});
        const reg = !NATIVE && await swReady().catch(() => null), sub = reg && await reg.pushManager.getSubscription();
        if (sub) await sub.unsubscribe().catch(() => {});
      }
      on.disabled = false;
      paintPush();
    } catch (err) {
      on.checked = false; on.disabled = false;
      lsSet("tf:pushId", null);
      pushMsg(pushFail(err));
    }
  });
  // ---------- the ask after a save (alex 2026-11-19: "ask for notifications right after someone saves an area or tour") ----------
  // Nothing asks for notifications when the app opens. Right after someone saves something their sport's phone
  // notifications can follow, a small card says what they'd get and why ("why" first, then the phone's own Allow box):
  //  - Mountain biking: a trail added to the To ride list (prime loam) or regions saved (new trails, loam);
  //  - Skiing: a tour saved or watched (avalanche danger, Avalanche Canada);
  //  - Fishing: a fishing trip saved (fresh stocking near where the map is).
  // Hiking, hunting and Adventure moto have no phone notifications yet, so they're never asked.
  // "Not now" (or the phone's Don't Allow) means never again; the 📱 switch in the bell's box stays the way to turn it
  // on later. A card left alone closes after 25 s and can come back at a later save (3 days apart, 3 times at most).
  // Only within 4 s of a tap, so lists that grow from the account (another device) never ask. tf:pushAsk, this device only.
  const ASK_KEY = "tf:pushAsk", ASK_WHY = {
    mtb: "Trail Finder can send a notification when a trail on your To ride list is likely in prime loam (an estimate from Open-Meteo soil moisture), and when new trails are mapped in regions you pick.",
    ski: "Trail Finder can send a notification when Avalanche Canada's danger rating goes up to Considerable or more in regions you pick, or on a tour you watch. Always read the full forecast before you go.",
    fish: "Trail Finder can send a notification when a lake or river within 50 km of where the map is now shows up in the BC, Alberta, Ontario, Manitoba or Nova Scotia stocking reports.",
  };
  const askState = () => { try { return JSON.parse(lsGet(ASK_KEY) || "{}") || {}; } catch { return {}; } };
  const askPut = (st) => lsSet(ASK_KEY, JSON.stringify(st));
  const nowSport = () => { const sel = document.getElementById("sport"); return (sel && sel.value) || store.get("sport", "mtb"); };
  const count = (k, f) => { try { return f(store.get(k, null)); } catch { return 0; } };
  const len = (v) => (Array.isArray(v) ? v.length : 0);
  const ASK_SAVES = {   // what counts as a save in each sport: a number that goes up
    mtb: [() => count("folders", (f) => { const x = Array.isArray(f) && f.find((x) => x && x.id === "want"); return x && Array.isArray(x.trails) ? x.trails.length : 0; }), () => count("notify", (p) => (p && p.zones ? p.zones.length : 0))],
    ski: [() => count("skiTours", len), () => count("skiWatch", len)],
    fish: [() => count("fishingTrips", len)],
  };
  const askSnap = () => { const o = {}; for (const sp in ASK_SAVES) o[sp] = ASK_SAVES[sp].map((f) => f()); return o; };
  let askLast = askSnap(), askTap = 0;
  document.addEventListener("click", (e) => { if (e.isTrusted !== false && e.target.closest && e.target.closest("button, [role=button], a, label")) askTap = Date.now(); }, true);
  const pushIsOn = () => !!pushId() && perm() === "granted";
  window.addEventListener("tf:setting", () => {
    const cur = askSnap(), was = askLast; askLast = cur;
    if (Date.now() - askTap > 4000 || !pushOk || pushIsOn() || perm() === "denied") return;
    const sp = nowSport();
    if (!ASK_SAVES[sp] || !cur[sp].some((n, i) => n > was[sp][i])) return;
    const st = askState(), now = Date.now();
    if (st.no || (st.shown || 0) >= 3 || now - (st.at || 0) < 3 * DAY) return;
    st.shown = (st.shown || 0) + 1; st.at = now; askPut(st);
    setTimeout(() => showAsk(sp), 2600);   // after the page's own "Saved" toast
  });
  const askCss = document.createElement("style");
  askCss.textContent = `
.nt-ask, .nt-ask * { box-sizing: border-box; }
.nt-ask { position: fixed; left: 50%; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); transform: translate(-50%, 16px); z-index: 2400; width: min(380px, calc(100vw - 32px));
  background: var(--panel); color: var(--fg); border: 1px solid var(--line); border-radius: 14px; padding: 14px; box-shadow: 0 10px 30px rgba(0,0,0,.28); opacity: 0; transition: opacity .2s, transform .2s; }
.nt-ask.on { opacity: 1; transform: translate(-50%, 0); }
.nt-ask strong { display: flex; align-items: center; gap: 8px; font-size: 1rem; margin-bottom: 4px; }
.nt-ask strong svg { flex: none; }
.nt-ask p { margin: 0 0 8px; font-size: .9rem; color: var(--muted); line-height: 1.35; }
.nt-ask p.nt-ask-small { font-size: .8rem; }
.nt-ask .nt-ask-row { display: flex; gap: 8px; justify-content: flex-end; align-items: center; }
.nt-ask button { margin: 0; min-height: 40px; line-height: 1.2; font: inherit; font-weight: 600; padding: 8px 14px; border-radius: 9px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
.nt-ask button.go { background: var(--accent); color: var(--accent-fg, #fff); border-color: transparent; }`;
  document.head.appendChild(askCss);
  // Turn phone notifications on for a sport (from a tap) and switch on that sport's alert; none = no regions picked yet.
  async function turnOnFor(sp, spot) {
    await pushTurnOn();   // straight from the tap: the phone's own Allow box
    if (sp === "ski" && !avyOn()) store.set("avyAlert", true);
    if (sp === "fish" && !fishOn()) { const c = spot ? await spot().catch(() => null) : fishWhere(); if (c) store.set("fishAlert", { c, since: new Date().toISOString() }); }
    pushSync(0, true);
    return { none: sp === "fish" ? !fishOn() : /^It's watching nothing/.test(watchingText()), text: watchingText() };
  }
  function showAsk(sp) {
    if (pushIsOn() || document.querySelector(".nt-ask")) return;
    if (document.querySelector(".acct-nudge, dialog[open]")) { const st = askState(); st.shown = Math.max(0, (st.shown || 1) - 1); st.at = 0; askPut(st); return; }   // the Sign in card (or a dialog: Today card, a sheet) is up: one card at a time, so ask at the next save
    const el = document.createElement("div");
    el.className = "nt-ask"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Phone notifications");
    el.innerHTML = `<strong></strong><p class="nt-ask-why"></p><p class="nt-ask-small"></p><div class="nt-ask-row"><button type="button" data-a="no">Not now</button><button type="button" class="go" data-a="on">Turn on</button></div>`;
    const icon = window.tfLine ? window.tfLine("🔔", 20) : "";
    el.querySelector("strong").innerHTML = (icon && icon !== "🔔" ? icon : "") + "<span></span>";
    el.querySelector("strong span").textContent = "Get phone notifications?";
    el.querySelector(".nt-ask-why").textContent = ASK_WHY[sp];
    el.querySelector(".nt-ask-small").textContent = "Checked a few times a day. Notifications can be late or missed, so check the source before you go. You can change this anytime with the bell.";
    let timer = setTimeout(() => close(), 25000);
    const close = () => { clearTimeout(timer); el.classList.remove("on"); setTimeout(() => el.remove(), 250); };
    el.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-a]"); if (!b) return;
      if (b.dataset.a === "no") { const st = askState(); st.no = 1; askPut(st); close(); return; }
      if (b.dataset.a === "ok") { close(); return; }
      if (b.dataset.a === "pick") { close(); openBox(); return; }
      clearTimeout(timer);
      el.querySelectorAll("button").forEach((x) => { x.disabled = true; });
      try {
        const { none } = await turnOnFor(sp);
        el.querySelector("strong span").textContent = "Phone notifications are on";
        el.querySelector(".nt-ask-why").textContent = sp === "fish" ? "It watches lakes and rivers within 50 km of where the map is now for fresh stocking reports."
          : none ? "Pick the regions it watches with the bell." : watchingText();
        if (none) { el.querySelector(".nt-ask-small").hidden = true; el.querySelector(".nt-ask-row").innerHTML = `<button type="button" data-a="ok">OK</button><button type="button" class="go" data-a="pick">Pick regions</button>`; timer = setTimeout(() => close(), 15000); return; }
      } catch (err) {
        lsSet("tf:pushId", null);
        if (err.message === "blocked") { const st = askState(); st.no = 1; askPut(st); }   // the phone's Don't Allow: never ask again
        el.querySelector("strong span").textContent = "Notifications aren't on";
        el.querySelector(".nt-ask-why").textContent = pushFail(err);
      }
      el.querySelector(".nt-ask-small").hidden = true;
      el.querySelector(".nt-ask-row").innerHTML = `<button type="button" class="go" data-a="ok">OK</button>`;
      timer = setTimeout(() => close(), 15000);
      if (box.open) paintPush();
    });
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add("on"));
  }
  q("ntPushGo").addEventListener("click", async () => {
    const go = q("ntPushGo");
    go.disabled = true;
    try {
      await pushTurnOn();   // straight from the tap: the phone's own Allow box
      pushSync(0, true);
      q("ntPushRowText").textContent = `Phone notifications are on. ${watchingText()}`;
      go.hidden = true;
    } catch (err) {
      lsSet("tf:pushId", null);
      if (err.message === "blocked") { const st = askState(); st.no = 1; askPut(st); }
      q("ntPushRowText").textContent = pushFail(err);
    }
    go.disabled = false;
  });
  // Was the first-open welcome's last step (alex 2026-11-21); the welcome is two screens since alex's simpler first
  // minutes (2026-12-12), so notifications are offered after a save, in each sport's Get notified and in Alerts. Kept for
  // the phone test and other callers: only for sports with phone notifications, on a device that can get them, not
  // already on or blocked.
  window.tfPushAsk = {
    show: showAsk,   // for the phone test
    can: (sp) => !!ASK_WHY[sp] && pushOk && !pushIsOn() && perm() !== "denied" && !askState().no,
    why: (sp) => (sp === "fish" ? ASK_WHY.fish.replace("of where the map is now", "of you") : ASK_WHY[sp] || ""),
    later: () => { const st = askState(); st.at = Date.now(); askPut(st); },
    turnOn: async (sp, spot) => {
      try { return { ok: true, ...(await turnOnFor(sp, spot)) }; }
      catch (err) {
        lsSet("tf:pushId", null);
        if (err.message === "blocked") { const st = askState(); st.no = 1; askPut(st); }
        return { ok: false, text: pushFail(err) };
      }
    },
    pickRegions: () => openBox(),
  };

  // Tapping a notification opens this box: in this window (sw.js sends a message) or a new one (#notify).
  if (pushOk && !NATIVE) navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.tf === "loam") openBox(); });
  if (location.hash === "#notify" || location.hash === "#loam") { history.replaceState(null, "", location.pathname + location.search); setTimeout(openBox, 600); }
})();
