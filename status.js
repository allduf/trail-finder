// Where to ride today (alex, from other apps' region status and "discover"): one card that answers "where do I go?".
//  - Go ride: up to 5 trails near you that aren't in your Ridden list and are in prime loam now or in the next 3 days,
//    new trails first (first mapped in the last 6 months), then nearest. It ranks; it never hides anything else.
//  - Riding areas near you: loam now (how many trails are prime, or the day they turn prime), rider reports from the
//    last 7 days (trees down called out), and wildfires or evacuation areas close by. Each area: Trails here, Save offline.
//  - Snow: trails still under snow (tfSnowAt: Environment Canada's snow analysis where it has one, else Open-Meteo snow
//    depth) never count as prime, and an area says so, with the source.
//  - Icy: trails where the ground froze overnight and is thawing now (tfFrostAt, soil temperature estimate) may be icy.
//  - Closures and warnings close by (closures.js: Alberta Parks trail reports, BC Parks advisories, Parks Canada).
//  - 🔁 Loops: ready-made loops for the area, with distance, climb and ride time (loops.js), opened in Plan a route.
// Reads the same things as the rest of the app: tfZoneTrails (index.html, the All trails list), tfLoamAt / tfLoamSoon
// (the shared Loam readings), trail_reports (reports.js), data/fires*.json, data/riding-areas.json, data/closures.json.
(() => {
  "use strict";
  const T = window.tfToday, map = window.tfLeaflet;
  if (!T || !map || !window.L || !window.tfZoneTrails) return;
  const CLOSE_KM = 5, NEAR_KM = 40, PLACE_KM = 25, AUTO_KM = 12, AREA_KM = 10, FIRE_KM = 25, NEW_DAYS = 183, REPORT_DAYS = 7, GO_MAX = 5;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const kmTo = (a, b) => Math.hypot((a[1] - b[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180), (a[0] - b[0]) * 110.57);
  const isPrime = (v) => v != null && v >= 40 && v < 60;
  const LEVELS = [[20, "Low moisture", "#d9a35a"], [40, "Tacky", "#5aa86a"], [60, "Prime", "#3f8f8c"], [80, "Wet", "#3b6fb0"], [101, "Saturated", "#33468f"]];
  const level = (v) => LEVELS.find((l) => v < l[0]);
  const dot = (v) => `<i class="td-dot" style="background:${v == null ? "#8a8f98" : level(v)[2]}"></i>`;
  // By calendar day (MTB bug hunt L4): a report from 11 PM yesterday reads "yesterday" the next morning, not "today".
  const ago = (t) => { const a = new Date(t), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); const d = Math.max(0, Math.round((b - a) / 864e5)); return d < 1 ? "today" : d === 1 ? "yesterday" : d < 30 ? `${d} days ago` : d < 60 ? "a month ago" : `${Math.round(d / 30)} months ago`; };
  // Who listed a fire (the same names as the wildfire card in index.html), and when our nightly list read it.
  const fireBy = (x) => (x.src === "ab" ? "Alberta Wildfire" : x.src === "cwfis" ? (T.fireAgency && T.fireAgency(x.ag)) || "CWFIS" : "BC Wildfire Service");
  const readAt = (t) => (t && window.tfAsOf ? window.tfAsOf(t) : "");
  // Mid-sentence ("latest: Dry") the word is shown without its emoji: only an emoji that starts a text becomes a line drawing.
  const REPORT = { dry: "☀️ Dry", tacky: "🤎 Tacky, loamy", muddy: "💧 Muddy", trees_down: "🌲 Trees down", snow: "❄️ Snow", closed: "🚧 Closed" };

  const css = document.createElement("style");
  css.textContent = `
dialog.today { border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 16px; width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 32px); overflow: auto; box-sizing: border-box; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.today::backdrop { background: rgba(0,0,0,.45); }
dialog.today h2 { margin: 0; font-family: var(--font-display); font-size: 1.3rem; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
dialog.today h2 button { font: inherit; border: 0; background: none; color: var(--muted); font-size: 1.2rem; cursor: pointer; padding: 2px 6px; }
dialog.today h3 { margin: 16px 0 6px; font-size: .78rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
dialog.today .td-from { margin: 4px 0 0; color: var(--muted); font-size: .85rem; }
dialog.today ol, dialog.today ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
dialog.today .td-go button { width: 100%; text-align: left; font: inherit; padding: 9px 11px; border-radius: 10px; border: 1px solid var(--line); background: var(--chip, #fff); color: var(--fg); cursor: pointer; display: flex; flex-direction: column; gap: 2px; }
dialog.today .td-go b { font-size: .98rem; }
dialog.today small { color: var(--muted); font-size: .8rem; }
dialog.today .td-new { display: inline-block; font-size: .7rem; font-weight: 800; padding: 1px 7px; border-radius: 999px; background: #b8f03a; color: #10230f; margin-left: 6px; vertical-align: 1px; }
dialog.today .td-dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 5px; vertical-align: 0; }
dialog.today .td-area { border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; }
dialog.today .td-area header { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
dialog.today .td-area p { margin: 4px 0 0; font-size: .88rem; }
dialog.today { --td-warn: #b45309; --td-snow: #3a679d; --td-ice: #6a58a8; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) dialog.today { --td-warn: #f0ad63; --td-snow: #9cc4f2; --td-ice: #c9bdf0; } }
:root[data-theme="dark"] dialog.today { --td-warn: #f0ad63; --td-snow: #9cc4f2; --td-ice: #c9bdf0; }
dialog.today .td-warn { color: var(--td-warn); }
dialog.today .td-snow { color: var(--td-snow); }
dialog.today .td-frozen, dialog.today .td-icy { color: var(--td-ice); }
dialog.today .td-snow svg { vertical-align: -2px; }
dialog.today .td-act { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
dialog.today .td-act button { font: inherit; font-size: .82rem; font-weight: 600; padding: 5px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip, #fff); color: var(--fg); cursor: pointer; }
dialog.today .td-where { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 8px; }
dialog.today .td-where button { font: inherit; font-size: .85rem; font-weight: 600; padding: 6px 12px; min-height: 40px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip, #fff); color: var(--fg); cursor: pointer; }
dialog.today .td-where button[aria-pressed="true"] { background: var(--accent, #1c6fe0); border-color: var(--accent, #1c6fe0); color: var(--accent-fg, #fff); }
dialog.today #tdOther { margin: 0 0 8px; }
dialog.today #tdSnowBy { margin: 0 0 8px; }
dialog.today .td-wait { color: var(--muted); font-size: .9rem; }
button.btn.today-btn { width: 100%; margin: 4px 0 8px; }`;
  document.head.append(css);

  const dlg = document.createElement("dialog");
  dlg.className = "today";
  dlg.innerHTML = `<h2>Where to ride today <button type="button" data-x aria-label="Close">✕</button></h2><div class="td-where" id="tdWhere" role="group" aria-label="Where you want to ride"></div><div id="tdOther" hidden></div><p class="td-from" id="tdFrom"></p><div data-tut-ids="ridden-today"></div>
    <h3>Go ride: new to you, likely in prime loam</h3><ol class="td-go" id="tdGo"><li class="td-wait">Checking the loam…</li></ol>
    <h3 id="tdNearH">Riding areas near you</h3><p class="td-from" id="tdSnowBy" hidden></p><ul id="tdAreas"><li class="td-wait">Loading…</li></ul>`;
  document.body.append(dlg);
  const $ = (id) => document.getElementById(id);
  dlg.querySelector("[data-x]").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  // Entry points: a button above My trails (MTB), and the phone's More menu (index.html, data-act="today").
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "btn today-btn"; btn.id = "todayBtn";
  btn.textContent = "☀ Where to ride today";
  btn.title = "Trails near you likely in prime loam that you haven't ridden, and each riding area's loam, reports and fires";
  const anchor = $("wantList");
  if (anchor) anchor.before(btn);
  btn.addEventListener("click", () => open());
  window.tfTodayOpen = (o) => open(o);

  let areasP = null;
  const ridingAreas = () => areasP || (areasP = fetch("data/riding-areas.json").then((r) => r.json()).then((f) => (f.areas || []).filter((a) => Array.isArray(a.c))).catch(() => { areasP = null; return []; }));
  let firesP = null;
  const fireData = () => firesP || (firesP = Promise.all(["fires.json", "fires-ca.json"].map((f) => T.nightly(f).catch(() => null))).then((fs) => {
    const out = { fires: [], evac: [] };
    // Each fire and evacuation keeps when our nightly list read it (rule 9: every condition says its source and age).
    fs.forEach((f) => { if (f && f.v === 1) { const at = Date.parse(f.builtAt) || null; out.fires.push(...(f.fires || []).map((x) => ({ ...x, at }))); out.evac.push(...(f.evac || []).map((x) => ({ ...x, at }))); } });
    return out;
  }));
  // The nearest point of a zone's box, to pick the zones within reach.
  const zoneKm = (z, c) => { const b = z.bounds; return kmTo(c, [Math.max(b.getSouth(), Math.min(b.getNorth(), c[0])), Math.max(b.getWest(), Math.min(b.getEast(), c[1]))]); };

  let token = 0, lastKm = NEAR_KM;
  // auto: the once-a-day open when the app starts (today.js): only the trails within AUTO_KM, so a daily open on a weak
  // signal doesn't pull the neighbouring towns' trail files (Squamish and Pemberton from Whistler, ~2.5 MB). Tapping
  // Where to ride today later still looks within NEAR_KM.
  // Where from: the dot on the map if it's there, else the middle of the map at once, and the phone's own fix when it
  // comes. The card showed only "Finding where you are…" for up to 8 s on a slow fix (MTB bug hunt pass 5, 2026-12-18,
  // B8; rule 5). A fix within 1 km of what is drawn changes the line only: no redraw, nothing jumps.
  const fromLine = (from, km) => { $("tdFrom").textContent = `${from.name ? `From ${from.name}` : from.you ? "From where you are" : from.wait ? "From the middle of the map while your location is found" : "From the middle of the map (location not shared)"}, within ${km} km. Loam is an estimate from Open-Meteo soil moisture, not a trail report.`; };
  let shown = null;

  // Where you want to ride (alex 2026-12-30, in Whistler: "If I want to go ride in Pemberton or Squamish, how do I let the
  // app know?"): Near me, the riding towns nearest you, or any other place typed in. It stays until another is picked or
  // the app is closed, and the map doesn't move.
  // Every riding area in data/riding-areas.json is within 25 km of one of these, coast to coast (where-check.mjs). A town
  // more than 150 km away is no suggestion: someone in St. John's gets Near me and Other place only.
  const TOWN_KM = 150, TOWNS = [
    ["Whistler", 50.116, -122.957], ["Squamish", 49.702, -123.156], ["Pemberton", 50.32, -122.805], ["North Shore", 49.345, -123.04], ["Sechelt", 49.474, -123.754],
    ["Cumberland", 49.618, -125.03], ["Kamloops", 50.675, -120.327], ["Kelowna", 49.888, -119.496], ["Penticton", 49.499, -119.594], ["Vernon", 50.267, -119.272],
    ["Revelstoke", 50.998, -118.196], ["Rossland", 49.079, -117.799], ["Nelson", 49.493, -117.295], ["Fernie", 49.504, -115.063], ["Golden", 51.296, -116.963],
    ["Canmore", 51.088, -115.348], ["Calgary", 51.045, -114.072], ["Bromont", 45.294, -72.649], ["Mont-Sainte-Anne", 47.105, -70.9], ["Mont-Tremblant", 46.198, -74.577],
    ["Gatineau Park", 45.502, -75.851], ["Fredericton", 45.985, -66.578], ["Lillooet", 50.686, -121.942], ["Powell River", 49.833, -124.524], ["Maple Ridge", 49.219, -122.602],
    ["Abbotsford", 49.058, -122.253], ["Chilliwack", 49.166, -121.953], ["Hope", 49.383, -121.441], ["Princeton", 49.458, -120.511], ["Merritt", 50.112, -120.794],
    ["Sun Peaks", 50.876, -119.911], ["Williams Lake", 52.142, -122.145], ["Salmon Arm", 50.7, -119.269], ["Osoyoos", 49.032, -119.468], ["Grand Forks", 49.033, -118.436],
    ["Castlegar", 49.323, -117.658], ["Invermere", 50.517, -116.035], ["Kimberley", 49.671, -115.978], ["Cranbrook", 49.5, -115.769], ["Valemount", 52.833, -119.252],
    ["Kaslo", 49.917, -116.919], ["Clearwater", 51.641, -120.028], ["Prince George", 53.917, -122.753], ["Quesnel", 52.978, -122.493], ["Mackenzie", 55.336, -123.094],
    ["Tumbler Ridge", 55.13, -120.994], ["Smithers", 54.78, -127.174], ["Victoria", 48.436, -123.352], ["Nanaimo", 49.166, -123.94], ["Duncan", 48.783, -123.703],
    ["Campbell River", 50.016, -125.245], ["Bowser", 49.445, -124.689], ["Sooke", 48.375, -123.728], ["Logan Lake", 50.492, -120.815], ["Edmonton", 53.55, -113.469],
    ["Jasper", 52.879, -118.08], ["Hinton", 53.4, -117.586], ["Edson", 53.583, -116.436], ["Fox Creek", 54.4, -116.802], ["Medicine Hat", 50.039, -110.677],
    ["Crowsnest Pass", 49.6, -114.435], ["Lake Louise", 51.425, -116.179], ["Whitehorse", 60.716, -135.054], ["Dauphin", 51.149, -100.05], ["Toronto", 43.706, -79.399],
    ["Milton", 43.517, -79.883], ["Guelph", 43.546, -80.256], ["Kitchener", 43.425, -80.511], ["Woodstock", 43.133, -80.75], ["London", 42.983, -81.233], ["St. Marys", 43.25, -81.133],
    ["Turkey Point", 42.711, -80.341], ["Collingwood", 44.483, -80.216], ["Barrie", 44.4, -79.666], ["Huntsville", 45.333, -79.216], ["Cobourg", 43.96, -78.165],
    ["Ottawa", 45.411, -75.698], ["Thunder Bay", 48.382, -89.25], ["Caledon", 43.865, -79.993], ["Montréal", 45.509, -73.588], ["Sherbrooke", 45.4, -71.899],
    ["Coaticook", 45.133, -71.799], ["Magog", 45.267, -72.149], ["Sutton", 45.1, -72.616], ["Sainte-Adèle", 45.95, -74.133], ["Saint-Jérôme", 45.78, -74.004],
    ["Rigaud", 45.479, -74.302], ["Rawdon", 46.05, -73.716], ["Québec", 46.812, -71.215], ["Saint-Raymond", 46.89, -71.834], ["Baie-Saint-Paul", 47.441, -70.499],
    ["La Malbaie", 47.654, -70.153], ["Trois-Rivières", 46.345, -72.548], ["Shawinigan", 46.567, -72.749], ["La Tuque", 47.433, -72.782], ["Saguenay", 48.417, -71.066],
    ["Saint-Félicien", 48.65, -72.449], ["Matane", 48.829, -67.522], ["Gaspé", 48.833, -64.482], ["Carleton-sur-Mer", 48.107, -66.128], ["Rouyn-Noranda", 48.237, -79.023],
    ["Drummondville", 45.883, -72.482], ["Victoriaville", 46.05, -71.966], ["Thetford Mines", 46.094, -71.305], ["Sept-Îles", 50.2, -66.382],
    ["Sainte-Anne-des-Monts", 49.124, -66.492], ["Ripon", 45.783, -75.099], ["Ferme-Neuve", 46.7, -75.449], ["Saint-Donat", 46.319, -74.222], ["Saint John", 45.271, -66.056],
    ["Campbellton", 48.008, -66.673], ["Halifax", 44.643, -63.577], ["Cochrane", 51.183, -114.469], ["Salmo", 49.194, -117.278], ["Parksville", 49.319, -124.316],
    ["Saint-Côme", 46.278, -73.783], ["Mactaquac", 45.87, -66.899], ["Sainte-Geneviève-de-Batiscan", 46.567, -72.407], ["South Chilcotin", 50.95, -122.92],
    ["Bragg Creek", 50.948, -114.6], ["Kananaskis", 50.98, -115.09], ["Big White", 49.738, -118.946], ["New Denver", 49.992, -117.374], ["Nordegg", 52.497, -116.081],
    ["Elkwater", 49.651, -110.291], ["McBride", 53.323, -120.145], ["Carcross", 60.149, -134.701], ["Riding Mountain", 50.702, -99.881], ["Buffalo Pound", 50.58, -105.396],
    ["Bridgewater", 44.537, -64.695], ["Ski Wentworth", 45.63, -63.559], ["Kouchibouguac", 46.8, -64.945], ["Vallée Bras-du-Nord", 47.089, -71.888], ["Massif du Sud", 46.608, -70.46],
    ["Murdochville", 48.983, -65.444], ["Bonaventure", 48.312, -65.722], ["Lac-Sainte-Marie", 45.943, -75.871], ["Montebello", 45.655, -74.948], ["Minto", 46.077, -66.106],
    ["Mount Washington", 49.749, -125.308]
  ].map(([name, lat, lng]) => ({ name, c: [lat, lng] }));
  let place = null, typed = null, towns = [], placeBox = null;   // place: picked (null: near me); typed: the last one typed in
  const same = (a, b) => !!a && !!b && a.name === b.name && kmTo(a.c, b.c) < 15;   // the town list and the place search put a town's middle a km or two apart
  function renderWhere() {
    // The picked place and the last typed one always have a button, also when they aren't among the nearest towns.
    const list = [...towns];
    for (const p of [typed, place]) if (p && !list.some((t) => same(t, p))) list.unshift(p);
    const on = (p) => (p ? same(p, place) : !place);
    // The buttons are drawn again: the keyboard's place stays on the same one (else the picked one).
    const f = $("tdWhere").contains(document.activeElement) ? document.activeElement.textContent : null;
    $("tdWhere").innerHTML = `<button type="button" data-p="-1" aria-pressed="${on(null)}">Near me</button>${list.map((p, i) => `<button type="button" data-p="${i}" aria-pressed="${on(p)}">${esc(p.name)}</button>`).join("")}${window.tfPlaceSearch && window.tfPlaceSearch.box ? `<button type="button" data-other aria-expanded="${!$("tdOther").hidden}">Other place</button>` : ""}`;
    $("tdWhere").querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => go(list[+b.dataset.p] || null)));
    const o = $("tdWhere").querySelector("[data-other]");
    if (o) o.addEventListener("click", () => {
      const el = $("tdOther");
      if (!placeBox) el.append(placeBox = window.tfPlaceSearch.box({ placeholder: "Town or area", label: "Type where you want to ride", onPick: (p) => { typed = { name: p.name, c: [p.lat, p.lon] }; go(typed); $("tdWhere").querySelector('[aria-pressed="true"]').focus({ preventScroll: true }); } }));
      el.hidden = !el.hidden;
      o.setAttribute("aria-expanded", String(!el.hidden));
      if (!el.hidden) placeBox.tfInput.focus();
    });
    if (f != null) ([...$("tdWhere").children].find((b) => b.textContent === f) || $("tdWhere").querySelector('[aria-pressed="true"]')).focus({ preventScroll: true });
  }
  function go(p) {
    place = p;
    $("tdOther").hidden = true;
    start(NEAR_KM);
  }

  const townsNear = (c) => { towns = TOWNS.map((t) => [kmTo(t.c, c), t]).filter((x) => x[0] <= TOWN_KM).sort((a, b) => a[0] - b[0]).slice(0, 4).map((x) => x[1]); };
  function open(opts) {
    const km = opts && opts.auto ? AUTO_KM : NEAR_KM;
    if (!dlg.open) { try { dlg.showModal(); } catch { dlg.setAttribute("open", ""); } }
    const at = T.you() || T.center();
    townsNear([at.lat, at.lng]);
    $("tdOther").hidden = true;
    return start(km);
  }
  function start(km) {
    renderWhere();
    // A picked town looks 25 km around it (Squamish listed the North Shore's trails at 36 km), and 40 where that has none.
    if (place) return draw({ c: place.c, name: place.name }, PLACE_KM);
    const ll = T.you(), m = T.center(), first = ll ? { c: [ll.lat, ll.lng], you: true } : { c: [m.lat, m.lng], you: false, wait: !!navigator.geolocation };
    const done = draw(first, km);
    if (first.wait) navigator.geolocation.getCurrentPosition((p) => {
      if (!dlg.open || shown !== first) return;
      const c = [p.coords.latitude, p.coords.longitude];
      if (kmTo(c, first.c) < 1) { first.you = true; fromLine(first, km); } else { townsNear(c); renderWhere(); draw({ c, you: true }, km); }
    }, () => { if (dlg.open && shown === first) { first.wait = false; fromLine(first, km); } }, { timeout: 8000, maximumAge: 600000 });
    return done;
  }
  async function draw(from, km) {
    const my = ++token;
    shown = from; lastKm = km;
    fromLine(from, km);
    $("tdNearH").textContent = from.name ? "Riding areas nearby" : "Riding areas near you";
    $("tdSnowBy").hidden = true;
    $("tdGo").innerHTML = `<li class="td-wait">Checking the loam…</li>`;
    $("tdAreas").innerHTML = `<li class="td-wait">Loading…</li>`;
    // Home zones, and anywhere else in Canada the map chunks around you (Bromont, Mont-Sainte-Anne...).
    const zs = T.zonesNear ? await T.zonesNear(from.c, km) : T.zones.filter((z) => zoneKm(z, from.c) <= km);
    if (my !== token) return;
    if (!zs.length) {
      if (km < NEAR_KM && from.name) return draw(from, NEAR_KM);
      $("tdGo").innerHTML = `<li class="td-wait">No trails within ${km} km. Pick another place above.</li>`;
      $("tdAreas").innerHTML = "";
      return;
    }
    const listsP = Promise.all([Promise.all(zs.map((z) => window.tfZoneTrails(z.id).catch(() => []))), ridingAreas(), T.firstMappedIn(zs).catch(() => null)]);
    // Side by side with the trail lists (asked first, they show first), not after them: the readings, the snow, the park reports.
    if (window.tfLoamWarm) window.tfLoamWarm(from.c, km);
    if (navigator.onLine && window.tfClosures && window.tfClosures.load) Promise.resolve(window.tfClosures.load()).catch(() => {});
    const [lists, areasAll, born] = await listsP;
    if (my !== token) return;
    const trails = lists.flat().filter((t) => t.c && kmTo(t.c, from.c) <= km).map((t) => ({ ...t, km: kmTo(t.c, from.c) }));
    if (!trails.length && km < NEAR_KM && from.name) return draw(from, NEAR_KM);
    const areas = areasAll.filter((a) => zs.some((z) => z.id === a.zone) && kmTo(a.c, from.c) <= km)   // "within 40 km" means it (Fable MTB review)
      .map((a) => ({ ...a, km: kmTo(a.c, from.c), trails: [] })).sort((a, b) => a.km - b.km);
    trails.forEach((t) => {
      let best = null, d = AREA_KM;
      areas.forEach((a) => { const k = kmTo(t.c, a.c); if (k < d) { d = k; best = a; } });
      t.area = best; if (best) best.trails.push(t);
    });
    // The areas, rider reports, fires and closures show at once; the loam fills in when it's read (it can take a while
    // the first time: hundreds of spots, spread out to stay inside the weather service's limits).
    renderAreas(areas);
    addReports(areas, my);
    addFires(areas, my);
    addClosures(areas, my);
    const pts = trails.map((t) => t.c);
    // Closed now (mapped, RMOW winter, park reports): never "Go ride" or prime (MTB bug hunt 2026-12-15, H1).
    const CN = window.tfClosures && window.tfClosures.closedNow;
    const closedP = CN ? Promise.all(trails.map((t) => CN(t, 600).catch(() => null))) : Promise.resolve(trails.map(() => null));
    // A first look from the ready-made file (data/loam-now.json, up to 26 h old) is read again: the second read waits for
    // the live values, and the card is drawn again with them. It stopped at the file's "Ground likely frozen now"
    // before (MTB bug hunt pass 5, 2026-12-18, B4; rule 9).
    const ask = () => Promise.all([window.tfLoamAt ? window.tfLoamAt(pts).catch(() => pts.map(() => null)) : pts.map(() => null),
      window.tfLoamSoon ? window.tfLoamSoon(pts).catch(() => pts.map(() => null)) : pts.map(() => null),
      window.tfSnowAt ? window.tfSnowAt(pts).catch(() => pts.map(() => null)) : pts.map(() => null),
      window.tfFrostAt ? window.tfFrostAt(pts).catch(() => pts.map(() => null))
        : window.tfFrozenAt ? window.tfFrozenAt(pts).then((a) => a.map((x) => (x ? 2 : 0))).catch(() => pts.map(() => null)) : pts.map(() => null)]);
    const first = ask();   // asked while the closures are read, not after them
    const closed = await closedP;
    if (my !== token) return;
    const read = async (asked) => {
    const [vals, soon, snow, frozen] = await asked;
    if (my !== token) return false;
    // Snow on the ground (5 cm or more): not prime loam, whatever the soil under it reads.
    // Frozen ground (soil surface at or below 0°C, an estimate): not prime loam either.
    trails.forEach((t, i) => { t.snow = snow[i] >= (window.tfSnowCm || 5) ? snow[i] : 0; t.frozen = !t.snow && frozen[i] === 2; t.icy = !t.snow && frozen[i] === 1; t.v = vals[i]; t.closed = closed[i] || null; t.prime = isPrime(t.v) && !t.snow && !t.frozen && !t.closed; t.soon = t.prime || t.closed ? null : soon[i]; });
    const newSince = Date.now() - NEW_DAYS * 864e5;
    trails.forEach((t) => { const ts = born ? t.ids.map((id) => born.get(id)).filter(Boolean) : []; t.born = ts.length === t.ids.length && ts.length ? Math.min(...ts) : null; t.isNew = !!t.born && t.born >= newSince; });
    const src = window.tfSnowSrcAt ? window.tfSnowSrcAt(pts) : pts.map(() => "om"), asOf = window.tfLoamAsOf ? window.tfLoamAsOf(pts) : [], snAt = window.tfSnowReadAt ? window.tfSnowReadAt(pts) : [];
    trails.forEach((t, i) => { t.snowSrc = src[i]; t.asOf = asOf[i] || null; t.snowAt = snAt[i] || null; });
    renderGo(trails);
    // No loam read anywhere: "Couldn't read the loam" above says it once, not "Loam not available" on every area too
    // (alex 2026-12-12: never the same information twice on one screen).
    const noneRead = goNoLoam;   // renderGo said the loam couldn't be read
    const withEl = areas.filter((a) => a.el), snowed = withEl.flatMap((a) => a.trails.filter((t) => t.snow));
    // Whose snow depth it is and when it was read (rule 9): said once above the areas, not on every card (rule 3). With
    // both sources, an area read from the model says "(Open-Meteo)" and the line above explains it.
    const ec = snowed.filter((t) => t.snowSrc === "ec"), st = snowed.filter((t) => t.snowSrc === "st"),   // st: measured by an Environment Canada station nearby
      om = snowed.filter((t) => t.snowSrc !== "ec" && t.snowSrc !== "st"), both = om.length > 0 && om.length < snowed.length, by = $("tdSnowBy");
    const said = (name, ts) => { const at = Math.min(...ts.map((t) => t.snowAt || Infinity)); return `${name}, an estimate${at < Infinity ? `, read ${readAt(at)}` : ""}`; };   // each source its own (oldest) time
    by.hidden = !snowed.length;
    by.textContent = snowed.length ? `Snow: ${[ec.length && said("Environment Canada snow analysis", ec), st.length && said("Environment Canada snow station nearby", st), om.length && said(`Open-Meteo snow depth${both ? " where noted" : ""}`, om)].filter(Boolean).join(" · ")}` : "";
    withEl.forEach((a) => fillLoam(a, noneRead, both));
    return trails.some((t) => t.asOf);
    };
    if (await read(first)) await read(ask());
  }

  let goNoLoam = false;   // the Go list says "Couldn't read the loam" (each area then doesn't say it again)
  function renderGo(trails) {
    const ridden = T.ridden();
    // No lift-only bike park trails, and one slot per trail: "Cut Yer Bars" and "Cut Yer Bars Middle", "Emerald Forest"
    // and "Emerald Forest 2" took two each (Fable MTB review 2026-12-04).
    const base = (n) => T.nameKey(n).replace(/\s+(\d+|upper|middle|lower|north|south|east|west|part \d+|extension|ext)$/i, "");
    const seen = new Set();
    const pick = trails.filter((t) => !t.lift && !t.closed && !ridden.has(T.nameKey(t.name)) && (t.prime || t.soon))
      .sort((a, b) => (b.prime - a.prime) || (b.isNew - a.isNew) || (a.soon && b.soon ? a.soon.d.localeCompare(b.soon.d) : 0) || a.km - b.km)
      .filter((t) => { const k = base(t.name); if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, GO_MAX);
    const el = $("tdGo");
    goNoLoam = !pick.length && !trails.some((t) => t.v != null);
    if (!pick.length) {
      const read = trails.some((t) => t.v != null);
      el.innerHTML = `<li class="td-wait">${read ? `No trail you haven't ridden within ${lastKm} km is likely in prime loam now or in the next 3 days.` : navigator.onLine ? "Couldn't read the loam right now. Try again in a few minutes." : "No signal: the loam estimate needs a connection."}</li>`;
      return;
    }
    el.innerHTML = pick.map((t, i) => `<li><button type="button" data-i="${i}"><b>${esc(t.name)}${t.isNew ? `<span class="td-new">New</span>` : ""}</b>
      <small>${dot(t.prime ? t.v : t.soon.v)}${t.prime ? `Likely prime now · Loam ${t.v}` : `Likely prime ${esc(t.soon.day)} · Loam ${t.soon.v}`}${t.area ? ` · ${esc(t.area.name)}` : ""} · ${t.km < 1 ? "under 1" : Math.round(t.km)}\u00a0km${shown && shown.name ? "" : " away"}${t.isNew ? ` · added ${ago(t.born)}` : ""}${t.prime && t.asOf ? `<span class="td-asof"> · loam as of ${esc(readAt(t.asOf))}</span>` : ""}</small></button></li>`).join("");
    el.querySelectorAll("button[data-i]").forEach((b) => b.addEventListener("click", () => {
      const t = pick[+b.dataset.i];
      dlg.close();
      window.tfShowFound({ type: "w", items: t.ids.map((id) => ({ id })), name: t.name, kind: t.kind, center: L.latLng(t.c[0], t.c[1]) });
    }));
  }

  function renderAreas(areas) {
    const shown = areas.filter((a) => a.trails.length);
    // A bike park (named one, or most of its rated trails within 2 km lift-only: loops.js parkOf) gets no Loops button:
    // it only said "no pedal loop here" (MTB review 2026-12-09, B2). A line says what it is instead.
    const parkOf = (a) => (window.tfLoops && window.tfLoops.parkOf ? window.tfLoops.parkOf(a, a.trails) : /\bbike ?park\b/i.test(a.name));
    $("tdAreas").innerHTML = !shown.length ? `<li class="td-wait">No riding areas within ${lastKm} km.</li>` : shown.map((a, i) => {
      const park = parkOf(a);
      return `<li class="td-area" data-a="${i}"><header><b>${esc(a.name)}</b><small>${Math.round(a.km)} km</small></header>${park ? `<p class="td-park"><small>Lift-access bike park: its trails are reached by the lifts.</small></p>` : ""}
        <p class="td-loam">${dot(null)}<small>Checking the loam…</small></p><p class="td-close"></p><p class="td-snow" hidden></p><p class="td-frozen" hidden></p><p class="td-icy" hidden></p><p class="td-rep"><small>Checking rider reports…</small></p><p class="td-fire"></p>
        <div class="td-act"><button type="button" data-go>Trails here</button>${window.tfLoops && !park ? `<button type="button" data-loops aria-expanded="false">🔁 Loops</button>` : ""}${window.tfOffline ? `<button type="button" data-off>⤓ Save offline</button>` : ""}</div><div class="td-loops" hidden></div></li>`;
    }).join("");
    $("tdAreas").querySelectorAll("[data-a]").forEach((li) => {
      const a = shown[+li.dataset.a];
      a.el = li;
      li.querySelector("[data-go]").addEventListener("click", () => { dlg.close(); map.flyTo(a.c, 13); });
      // Ready-made loops (loops.js), built when asked.
      const lb = li.querySelector("[data-loops]"), lbox = li.querySelector(".td-loops");
      if (lb) lb.addEventListener("click", () => {
        const show = lbox.hidden;
        lbox.hidden = !show; lb.setAttribute("aria-expanded", String(show));
        if (show && !lbox.dataset.done) { lbox.dataset.done = "1"; window.tfLoops.show(lbox, a, () => dlg.close()); }
      });
      const off = li.querySelector("[data-off]");
      if (off) off.addEventListener("click", () => {
        const lat = a.trails.map((t) => t.c[0]), lon = a.trails.map((t) => t.c[1]);
        dlg.close();
        window.tfOffline.saveBox([Math.min(...lat), Math.min(...lon), Math.max(...lat), Math.max(...lon)], a.name);
      });
    });
  }

  // An area's loam, snow and frozen ground, once the readings are in.
  function fillLoam(a, noneRead, both) {
    const snowed = a.trails.filter((t) => t.snow), frozen = a.trails.filter((t) => t.frozen);
    // The headline reads only trails not under snow or frozen: an area all under snow said "Prime · Loam 56" above
    // "126 of 132 trails likely under snow" (Fable MTB review, 2026-12-04).
    const all = a.trails.filter((t) => t.v != null), read = all.filter((t) => !t.snow && !t.frozen), prime = read.filter((t) => t.prime);
    const vs = read.map((t) => t.v).sort((x, y) => x - y), mid = vs.length ? vs[Math.floor(vs.length / 2)] : null;
    const soonDay = !prime.length && a.trails.map((t) => t.soon).filter(Boolean).sort((x, y) => x.d.localeCompare(y.d))[0];
    // 15 cm or more on most of the snowy trails: too much to ride (alex 2027-01-01); less: snow, with its depth.
    const RIDE = window.tfSnowRideCm || 15, SNOWW = snowed.filter((t) => t.snow >= RIDE).length * 2 >= snowed.length ? "Likely too much snow to ride" : "Snow likely on the trails";
    const blocked = mid == null && all.length ? (snowed.length >= frozen.length ? SNOWW : "Ground likely frozen") : null;
    const loam = blocked ? `${blocked}${soonDay ? ` · <b>likely prime ${esc(soonDay.day)}</b>` : ""}` : mid == null ? "Loam not available" : prime.length ? `<b>${prime.length} of ${all.length} trails likely in prime loam</b> · middle ${mid}`
      : `${level(mid)[1]} · Loam ${mid}${soonDay ? ` · <b>likely prime ${esc(soonDay.day)}</b>` : ""}`;
    // "The trail" for an area of one: "All trail likely under snow" (pass 5, B14).
    const n = a.trails.length, who = (k) => (n === 1 ? "The trail:" : `${k === n ? "All" : `${k} of ${n}`} trails`);
    // Snow or frozen ground still from the ready-made file says when it was read, and not "now" (pass 5, B4): the
    // oldest reading among those trails. Environment Canada's snow analysis is read fresh, not from the file.
    const fileAt = (ts) => { const t = Math.min(...ts.map((x) => x.asOf || Infinity)); return t < Infinity ? readAt(t) : ""; };
    const lo = a.el.querySelector(".td-loam");
    // Readings still from the ready-made file say how old they are (MTB bug hunt M4): the oldest one in the area.
    const asOf = !blocked && mid != null ? Math.min(...read.map((t) => t.asOf || Infinity)) : Infinity;
    lo.innerHTML = `${dot(prime.length ? prime[0].v : mid)}${loam}${asOf < Infinity ? `<span class="td-asof"> · loam as of ${esc(readAt(asOf))}</span>` : ""}`;
    lo.hidden = !!noneRead && !all.length;
    a.el.dataset.loam = blocked ? "blocked" : mid == null ? "" : String(mid);
    const sn = a.el.querySelector(".td-snow"), fr = a.el.querySelector(".td-frozen"), icy = a.el.querySelector(".td-icy"), icyN = a.trails.filter((t) => t.icy).length;
    sn.hidden = !snowed.length;
    // The snowflake as a line drawing (line-icons.js), and where the number comes from.
    // The headline already says "Likely under snow" (or "Ground likely frozen"): the line under it adds only how many
    // trails and how deep (alex's screenshot 2026-12-30: each area said it twice).
    const frAt = fileAt(frozen), saidSnow = blocked === SNOWW, saidFrozen = blocked === "Ground likely frozen";
    if (snowed.length) {
      const deep = `p to about ${Math.max(...snowed.map((t) => t.snow))} cm`;
      sn.innerHTML = `${window.tfLineName ? window.tfLineName("snow", 14) : ""} <span>${saidSnow ? (n === 1 ? `U${deep}` : `${who(snowed.length)}, u${deep}`) : `${who(snowed.length)} likely under snow, u${deep}`}${both && snowed.some((t) => t.snowSrc !== "ec" && t.snowSrc !== "st") ? " (Open-Meteo)" : ""}</span>`;
    }
    // Froze overnight, above 0°C now: roots, rocks and wet spots may be icy (alex 2026-11-20, Whistler: "no snow on the
    // ground but it might be icy").
    if (icy) {
      icy.hidden = !icyN;
      if (icyN) icy.textContent = `${who(icyN).replace(/:$/, "")}: ground likely froze overnight, so it may be icy in spots (soil temperature estimate)`;
    }
    fr.hidden = !frozen.length;
    // The count belongs to the headline: under "Ground likely frozen" it comes before the snow line, which read as its own.
    if (saidFrozen) sn.before(fr); else sn.after(fr);
    if (frozen.length) fr.textContent = `${saidFrozen && n === 1 ? (frAt ? "As" : "Now") : `${who(frozen.length).replace(/:$/, "")}${saidFrozen ? "" : ": ground likely frozen"} ${frAt ? "as" : "now"}`}${frAt ? ` of ${frAt}` : ""} (soil temperature estimate)`;
  }

  // Rider reports from the last week, per area: how many, the latest, trees down.
  async function addReports(areas, my) {
    const acct = window.tfAccount, shown = areas.filter((a) => a.el);
    const say = (a, html) => { const p = a.el && a.el.querySelector(".td-rep"); if (p) p.innerHTML = html; };
    if (!shown.length) return;
    let rows = null;
    try {
      if (acct && acct.enabled) await acct.load();
      if (acct && acct.client) {
        const lat = shown.map((a) => a.c[0]), lon = shown.map((a) => a.c[1]), pad = AREA_KM / 100;
        const { data, error } = await acct.client.from("trail_reports").select("condition, note, created_at, lat, lon, trail_name")
          .gte("created_at", new Date(Date.now() - REPORT_DAYS * 864e5).toISOString())
          .gte("lat", Math.min(...lat) - pad).lte("lat", Math.max(...lat) + pad).gte("lon", Math.min(...lon) - pad * 1.5).lte("lon", Math.max(...lon) + pad * 1.5)
          .order("created_at", { ascending: false }).limit(300);
        if (!error) rows = data;
      }
    } catch {}
    if (my !== token) return;
    // Said once, on the first area, not repeated on every card (Fable MTB review 2026-12-04).
    if (!rows) { shown.forEach((a, i) => say(a, i ? "" : `<small>${navigator.onLine ? "Rider reports aren't available right now." : "No signal: rider reports need a connection."}</small>`)); return; }
    shown.forEach((a) => {
      const mine = rows.filter((r) => { let best = null, d = AREA_KM; shown.forEach((b) => { const k = kmTo([r.lat, r.lon], b.c); if (k < d) { d = k; best = b; } }); return best === a; });
      if (!mine.length) { say(a, `<small>No rider reports this week.</small>`); return; }
      const trees = mine.filter((r) => r.condition === "trees_down").length, last = mine[0];
      // A rider's Closed report stands out, like trees down (Fable MTB review 2026-12-04: Today ignored it).
      const closed = mine.filter((r) => r.condition === "closed");
      say(a, `${mine.length} report${mine.length > 1 ? "s" : ""} this week · latest: ${esc((REPORT[last.condition] || last.condition).replace(/^\S+\s/, ""))}${last.trail_name ? ` on ${esc(last.trail_name)}` : ""} (${ago(Date.parse(last.created_at))})${trees ? ` · <span class="td-warn">🌲 ${trees} tree${trees > 1 ? "s" : ""} down</span>` : ""}${closed.length ? ` · <span class="td-warn">Reported closed: ${esc([...new Set(closed.map((r) => r.trail_name).filter(Boolean))].slice(0, 2).join(", ") || "a trail")} (rider report)</span>` : ""}`);
    });
  }

  // Closures and warnings from the land managers within the area (closures.js): Alberta Parks closed trails, BC Parks
  // advisories, Parks Canada bulletins.
  // Each line says whose notice it is and its date, newest first (closures.js near): "BC Parks, Dec 10", or when our
  // list last read an agency that dates nothing (MTB bug hunt pass 5, 2026-12-18, B2; rule 9). A read that failed says
  // so once, on the first area, instead of showing no closures.
  async function addClosures(areas, my) {
    if (!window.tfClosures) return;
    let said = false;
    const seen = new Set();
    for (const a of areas.filter((x) => x.el)) {
      const all = await window.tfClosures.near(a.c, CLOSE_KM).catch(() => Object.assign([], { failed: true }));
      if (my !== token) return;
      const p = a.el.querySelector(".td-close");
      if (!p) continue;
      if (all.failed) { if (!said) p.innerHTML = `<small>Closures and warnings couldn't be checked right now.</small>`; said = true; continue; }
      // A notice that covers two areas is listed once, under the first (nearest) of them (alex 2026-12-12: never the
      // same information twice on one screen).
      const list = all.filter((x) => !seen.has(x.src + x.text));
      list.forEach((x) => seen.add(x.src + x.text));
      if (!list.length) continue;
      const bad = list.filter((x) => x.bad), by = (x) => [x.src, x.date || (x.at ? `checked ${x.at}` : "")].filter(Boolean).join(", ");
      p.innerHTML = `<span class="${bad.length ? "td-warn" : ""}">🚧 ${list.length} closure${list.length > 1 ? "s" : ""} or warning${list.length > 1 ? "s" : ""}:</span> ${list.slice(0, 3).map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.text)}</a>${by(x) ? ` <small>(${esc(by(x))})</small>` : ""}`).join(" · ")}${list.length > 3 ? ` <small>and ${list.length - 3} more (Closures and warnings layer)</small>` : ""}`;
    }
  }

  // Wildfires within 25 km and evacuation orders or alerts close by.
  async function addFires(areas, my) {
    const f = await fireData().catch(() => null);
    if (my !== token || !f) return;
    areas.filter((a) => a.el).forEach((a) => {
      const near = f.fires.filter((x) => x.st !== "Out" && x.lat != null && kmTo([x.lat, x.lon], a.c) <= FIRE_KM).map((x) => ({ ...x, km: kmTo([x.lat, x.lon], a.c) })).sort((x, y) => x.km - y.km);
      const evac = f.evac.filter((e) => (e.g || []).some((ring) => { for (let i = 0; i + 1 < ring.length; i += 2) if (kmTo([ring[i], ring[i + 1]], a.c) <= AREA_KM) return true; return false; }));
      const p = a.el.querySelector(".td-fire");
      const parts = [];
      if (near.length) parts.push([`🔥 ${near.length > 1 ? `${near.length} wildfires, nearest` : "Wildfire"} ${Math.round(near[0].km)} km away (${esc(near[0].st || "active")})`, fireBy(near[0]), near[0].at]);
      if (evac.length) parts.push([`⚠ Evacuation ${evac.some((e) => e.kind !== "alert") ? "order" : "alert"} nearby: ${esc(evac[0].n || evac[0].st || "")}`, evac[0].src === "ab" ? "Alberta Emergency Alert" : "Emergency Management BC", evac[0].at]);
      p.innerHTML = parts.length ? `<span class="td-warn">${parts.map(([x, by, at]) => `<span>${x}</span> <small class="td-src">${esc(by)} list${at ? `, read ${esc(readAt(at))}` : ""}</small>`).join(" · ")}</span>` : "";
      p.hidden = !parts.length;
    });
  }
})();
