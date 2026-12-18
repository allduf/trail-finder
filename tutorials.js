// Tutorials (alex, 2026-11-11: "a place with multiple tutorial video that shows you how to use every feature"). One list
// of short vertical videos, one per feature, opened from More › Tutorials (the computer's ☰ Menu too), from the top of
// How it works, and from a "Watch how" button inside each feature that has a video (cabin-trip.js uses button()).
//  - The videos are in videos/ (720 × 1280 H.264, +faststart, ~8 MB a minute and a half). Nothing is downloaded when the
//    app opens: the list's small pictures come when the list is opened, a video only when it is tapped.
//  - sw.js leaves videos/ alone (no saved copy): iPhones ask for a video in pieces (Range), which a saved copy can't answer.
//  - To add a video: put the .mp4 (and a .jpg of one frame for its picture) in videos/, add one line to LIST below, and
//    its title and sub in French to scripts/i18n/fr-N.txt. A feature's own "Watch how" button: tfTutorials.button(id).
//  - window.tfTutorials = { list, open(id), button(id, label, { small }), has(id), fill() }: open() shows the list,
//    open(id) plays that video, open([ids]) lists just those.
//  - Short clips next to each feature (alex 2026-12-01: one 30 to 50 s overview per sport, then 20 to 30 s clips, each
//    shown next to the feature it explains). A feature's ▶ lists its clips by id, and stays hidden until one is in
//    LIST, so adding a clip is only its LIST line. Where each one is (ids):
//      MTB Find page: new-trails · Where to ride today: ridden-today · trail card's Weather and Loam: loam-index
//      Skiing avalanche section: avalanche-map, avalanche-why · Layers "Avalanche and terrain": terrain-layers,
//      terrain-slopes, terrain-bands · Layers "Snow and weather": snow-rain · Cabin trips: cabin-trip, cabin-crew,
//      cabin-pack · Offline maps: offline-maps, offline-use · Hunting Conditions: hunt-scent · This spot: hunt-spot ·
//      glassing row: hunt-glassing · Moto Plan a route:
//      moto-plan-route · ADV routes: moto-adv-routes
(() => {
  "use strict";
  if (window.tfTutorials) return;
  // sport: the line icon and heading it's listed under (mtb, ski, hunt, fish, moto, hike, or all for the whole app).
  // overview: true on a sport's "what it's all about" video, listed first in its sport. Within a sport, the other lines
  // stay in LIST order: most used feature first (alex 2026-11-30, usage page, last 30 days).
  // Only videos alex picked (2026-11-11: "dont put any video in until i tell you which one to put"). While it's
  // empty, nothing shows: no More › Tutorials, no button in How it works, no Watch how in a feature.
  // cabin-trip: alex 2026-11-11 ("you can add that in the tutorial video for skiing mode").
  const LIST = [
    // new-trails: alex 2026-11-30 ("perfect add it to the app"). Filmed in the iPhone app on Satellite in Squamish (Ditch Pig), real loam that day.
    { id: "new-trails", sport: "mtb", title: "New trails near you", sub: "Near me, opening a trail from the map, a trail card with its grade, length and loam, what the Loam index means, and marking a trail Ridden, at Diamond Head in Squamish", src: "videos/new-trails.mp4", poster: "videos/new-trails.jpg", secs: 86 },
    // loam-index: alex 2026-11-29 picked the short cut (option B). Filmed in the iPhone app at Diamond Head (Squamish) with that day's real readings (alex 2026-11-30: "use diamond head area", "we should use satellite layer too"), on Satellite.
    { id: "loam-index", sport: "mtb", title: "The Loam moisture index", sub: "What the map colours mean, a trail's reading and next days, where it comes from, and trails likely in prime loam (an estimate)", src: "videos/loam-index.mp4", poster: "videos/loam-index.jpg", secs: 42 },
    // moto-overview: alex 2026-12-15 ("I like it", v4: 72 degree fly-over, Riders and bikes; v5 without the spoken "All estimates"; then the video maker's remake, adv-trip-maker-v2, alex 2026-12-15 "i like it"). The Adventure moto overview as a two-day trip story from Lillooet (Bridge River), filmed on the website at iPhone size with a native iPhone fly-over; the group ride's two riders are simulated, and the video says so.
    { id: "moto-overview", sport: "moto", overview: true, title: "Adventure moto in Trail Finder", sub: "A two-day dirt ride from Lillooet: Plan a route, a trip with each rider's bike, gas for every bike and where you sleep, Fuel & camp, the trip checklist, the map saved offline, Day ride, ADV routes, a group ride and Ride", src: "videos/moto-overview.mp4", poster: "videos/moto-overview.jpg", secs: 62 },
    // fishing: alex 2026-11-30 ("i like it", "add it to the app"). The Fishing overview, filmed in the iPhone app on Satellite on the Squamish River in Brackendale with that day's real readings.
    { id: "fishing", sport: "fish", overview: true, title: "Fishing in Trail Finder", sub: "Today's bite estimate, where to fish today, a river's fish, seasons and licence, what to use, a lake's stocking and depth, a private catch log and lake depth lines, on a September day at Squamish", src: "videos/fishing.mp4", poster: "videos/fishing.jpg", secs: 43 },
    // avalanche-map: alex 2026-11-27 ("perfect add it to the app"). Filmed in the iPhone app with an example forecast.
    { id: "avalanche-map", sport: "ski", title: "The avalanche map", sub: "Avalanche Canada's ratings on the slopes, stripes for today's problems, why a slope is striped, and hiding the card (an example forecast)", src: "videos/avalanche-map.mp4", poster: "videos/avalanche-map.jpg", secs: 83 },
    // snow-rain: alex 2026-11-14 ("add those two video in the tutorial section").
    { id: "snow-rain", sport: "ski", title: "Snow and rain layers", sub: "See where snow and rain fell in the last 24 hours, and where they're forecast in the next 24 hours, 2 days or 3 days", src: "videos/snow-rain.mp4", poster: "videos/snow-rain.jpg", secs: 42 },
    { id: "cabin-trip", sport: "ski", title: "Plan a cabin trip", sub: "Pick a hut, the way in, your crew, ski lines, packing, meals and costs, then share the trip", src: "videos/cabin-trip-2.mp4", poster: "videos/cabin-trip-2.jpg", secs: 113 },
    // terrain-layers: alex 2026-11-27 ("i like it add it to the app"); replaces the older Avalanche and terrain layers video.
    { id: "terrain-layers", sport: "ski", title: "Terrain layers", sub: "Slope angle, slope direction, elevation bands and flats, turned on from Layers, over the Wedge Mountain backcountry", src: "videos/terrain-layers.mp4", poster: "videos/terrain-layers.jpg", secs: 71 },
    // snowmobile-view: alex 2026-12-17 ("i like it", the video maker's v4). Skiing's Snowmobile view at the Brandywine trailhead, in a rider's order (park, pay, ride), filmed in the iPhone app (native 3D, fly-over at one height above sea level) on the live site's data that day.
    { id: "snowmobile-view", sport: "ski", title: "Snowmobile view", sub: "Park, pay and ride at the Brandywine trailhead: the staging area, passes, grooming, sled trails, winter closures, parks, the club webcam, glaciers, crevasse reports, reporting what you saw and the avalanche forecast", src: "videos/snowmobile-view.mp4", poster: "videos/snowmobile-view.jpg", secs: 86 },
    // offline-maps: alex 2026-11-26 ("add it to the tutorial in the app"). Every sport saves maps, so it's in the whole app's group.
    { id: "offline-maps", sport: "all", title: "Save a map for no signal", sub: "Pick a square, see its size, save it, pick up a stopped save, then use the map with no signal", src: "videos/offline-maps-2.mp4", poster: "videos/offline-maps.jpg", secs: 44 },
  ];
  const SPORTS = { all: ["The whole app", "✨"], mtb: ["MTB", "🚵"], ski: ["Skiing", "⛷"], hunt: ["Hunting", "🦌"], fish: ["Fishing", "🎣"], moto: ["Adventure moto (ADV)", "🏍"], hike: ["Hiking", "🥾"] };
  // The list's order (alex 2026-11-30: "you first see the video of the app after it i sort by the most popular sport"):
  // the whole app first, then the sports by time and visits on the usage page (last 30 days, 2026-11-30).
  const ORDER = ["all", "mtb", "ski", "moto", "hunt", "hike", "fish"];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const line = (e, size = 18) => (window.tfLine ? window.tfLine(e, size) : e);
  const len = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

  const css = document.createElement("style");
  css.textContent = `
dialog.tut { border: 1px solid var(--line); border-radius: 16px; background: var(--panel); color: var(--fg); padding: 14px 14px 12px; width: min(440px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; box-sizing: border-box; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.tut::backdrop { background: rgba(0,0,0,.5); }
dialog.tut .tut-top { display: flex; align-items: center; gap: 8px; margin: 0 0 6px; }
dialog.tut h2 { margin: 0; flex: 1; font-family: var(--font-display); font-size: 1.2rem; line-height: 1.2; }
dialog.tut .tut-x, dialog.tut .tut-back { font: inherit; border: 0; background: none; color: var(--fg); cursor: pointer; padding: 8px; margin: -8px; min-width: 40px; min-height: 40px; border-radius: 10px; }
dialog.tut .tut-back { color: var(--accent); font-weight: 700; display: inline-flex; align-items: center; gap: 2px; padding-right: 10px; min-width: 0; }
dialog.tut h3 { display: flex; align-items: center; gap: 6px; margin: 12px 0 4px; font-size: .74rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
dialog.tut ul { list-style: none; margin: 0; padding: 0; }
dialog.tut li + li { border-top: 1px solid var(--line); }
dialog.tut .tut-row { display: flex; gap: 12px; align-items: center; width: 100%; text-align: left; font: inherit; color: inherit; background: none; border: 0; padding: 8px 0; cursor: pointer; }
dialog.tut .tut-pic { position: relative; flex: 0 0 auto; width: 54px; height: 96px; border-radius: 8px; overflow: hidden; background: var(--line); }
dialog.tut .tut-pic img { width: 100%; height: 100%; object-fit: cover; display: block; }
dialog.tut .tut-pic .tut-play { position: absolute; inset: 0; display: grid; place-items: center; color: #fff; filter: drop-shadow(0 1px 3px rgba(0,0,0,.6)); }
dialog.tut .tut-tx { display: grid; gap: 2px; min-width: 0; }
dialog.tut .tut-tx b { font-size: 1rem; }
dialog.tut .tut-tx small { color: var(--muted); font-size: .86rem; line-height: 1.3; }
dialog.tut .tut-tx .tut-len { color: var(--muted); font-size: .8rem; font-variant-numeric: tabular-nums; }
dialog.tut .tut-note { color: var(--muted); font-size: .82rem; line-height: 1.35; margin: 10px 0 0; }
dialog.tut video { display: block; width: 100%; max-height: calc(100dvh - 150px); aspect-ratio: 9 / 16; object-fit: contain; background: #000; border-radius: 12px; margin: 0 auto; }
dialog.tut .tut-sub { color: var(--muted); font-size: .88rem; line-height: 1.3; margin: 8px 0 0; }
.tut-watch { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-weight: 700; font-size: .92rem; color: var(--accent); background: none; border: 0; padding: 8px 0; cursor: pointer; }
.tut-watch small { color: var(--muted); font-weight: 400; }
.tut-watch.tut-small { font-size: .8rem; gap: 3px; padding: 4px 8px; margin: -4px 0 -4px auto; min-height: 32px; border-radius: 999px; text-transform: none; letter-spacing: 0; }
.tut-watch.tut-small small { font-size: .76rem; }
.tut-h { display: flex; align-items: center; gap: 6px; }
[data-tut-ids]:empty { display: none; }
dialog.tut .tut-all { display: block; font: inherit; font-weight: 700; color: var(--accent); background: none; border: 0; padding: 12px 0 4px; cursor: pointer; }`;
  document.head.append(css);

  let dlg = null;
  function stop() {
    const v = dlg && dlg.querySelector("video");
    if (v) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch {} }   // stops the download too
  }
  function ensure() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.className = "tut";
    dlg.setAttribute("aria-labelledby", "tutTitle");
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) { dlg.close(); return; }   // a tap outside the card
      if (e.target.closest(".tut-x")) { dlg.close(); return; }
      if (e.target.closest(".tut-back")) { stop(); showList(only); return; }
      if (e.target.closest("[data-tut-all]")) { showList(); return; }
      const r = e.target.closest("[data-tut]");
      if (r) play(r.dataset.tut);
    });
    dlg.addEventListener("close", stop);
    document.body.append(dlg);
    return dlg;
  }
  const head = (title, back) => `<div class="tut-top">${back ? `<button type="button" class="tut-back" aria-label="${only ? "Back" : "All tutorials"}"><span aria-hidden="true">‹</span><span>${only ? "Back" : "Tutorials"}</span></button>` : ""}<h2 id="tutTitle">${esc(title)}</h2><button type="button" class="tut-x" aria-label="Close">✕</button></div>`;
  // Every sport is listed, each under its own heading (alex 2026-11-30), so every sport has the list once there's a video.
  const hasFor = () => LIST.length > 0;
  const sorted = (sp) => LIST.filter((t) => t.sport === sp).sort((a, b) => (b.overview ? 1 : 0) - (a.overview ? 1 : 0));
  // ids: a feature's own clips (a "Watch how" button with several, alex 2026-12-01: short clips next to each feature);
  // without ids, every video. A video opened from either list goes back to that same list.
  let only = null;
  function showList(ids) {
    only = ids && ids.length ? ids : null;
    // the whole app first, then each sport by popularity (ORDER); in a sport, its overview first, then features by use
    const groups = ORDER.map((s) => [s, sorted(s).filter((t) => !only || only.includes(t.id))]).filter(([, l]) => l.length);
    dlg.innerHTML = head(only ? "How it works" : "Tutorials", false) + groups.map(([s, l]) => `${only ? "" : `<h3>${line(SPORTS[s][1], 14)}${esc(SPORTS[s][0])}</h3>`}<ul>${l.map((t) => `<li><button type="button" class="tut-row" data-tut="${esc(t.id)}">
      <span class="tut-pic">${t.poster ? `<img src="${esc(t.poster)}" alt="" loading="lazy" decoding="async">` : ""}<span class="tut-play">${line("▶", 26)}</span></span>
      <span class="tut-tx"><b>${esc(t.title)}</b><small>${esc(t.sub)}</small><span class="tut-len">${len(t.secs)}</span></span></button></li>`).join("")}</ul>`).join("")
      + (only ? `<button type="button" class="tut-all" data-tut-all>All tutorials</button>` : `<p class="tut-note">Short videos showing how the app works, with example trips. The app may look a little different from the video.</p>`);
    dlg.scrollTop = 0;
  }
  function play(id) {
    const t = LIST.find((x) => x.id === id);
    if (!t) { showList(); return; }
    // preload="auto" only now that it was tapped; playsinline keeps it in the card on iPhones (the ⤢ in its controls
    // still goes full screen).
    dlg.innerHTML = head(t.title, (only || LIST.map((x) => x.id)).some((x) => x !== t.id && have(x))) + `<video controls playsinline preload="auto" ${t.poster ? `poster="${esc(t.poster)}" ` : ""}src="${esc(t.src)}"></video><p class="tut-sub">${esc(t.sub)}</p>`;
    dlg.scrollTop = 0;
    const v = dlg.querySelector("video");
    const p = v.play();   // a tap started this, so phones let it play with sound
    if (p && p.catch) p.catch(() => {});
    v.addEventListener("error", () => { if (window.tfToast) window.tfToast("Couldn't load the video. Try again with signal."); }, { once: true });
  }
  const have = (id) => LIST.some((x) => x.id === id);
  // open(): every video. open(id): plays it. open([ids]) or open("a,b"): a feature's clips that exist (one plays).
  function open(id) {
    ensure();
    const many = Array.isArray(id) || String(id || "").includes(",");
    const ids = (Array.isArray(id) ? id : String(id || "").split(",")).filter(have);
    if (ids.length === 1) { only = many ? ids : null; play(ids[0]); }
    else if (ids.length) showList(ids);
    else showList();
    if (!dlg.open) dlg.showModal();
  }
  // A feature's own "Watch how" button, next to the feature (empty until one of its videos is in LIST). id: one clip, or
  // a list of the feature's clips: one shows its length, several open a short list of just those. o.small: an icon
  // and the length only, for a heading (Layers groups, card headings). Clicks are caught below.
  function button(id, label = "Watch how it works", o = {}) {
    const ids = (Array.isArray(id) ? id : [id]).filter(have);
    if (!ids.length) return "";
    const n = ids.length > 1 ? `${ids.length} videos` : len(LIST.find((t) => t.id === ids[0]).secs);
    if (o.small) return `<button type="button" class="tut-watch tut-small" data-tut-open="${esc(ids.join(","))}" aria-label="${esc(label)}" title="${esc(label)}">${line("▶", 14)}<small>${esc(n)}</small></button>`;
    return `<button type="button" class="tut-watch" data-tut-open="${esc(ids.join(","))}">${line("▶", 18)}<span>${esc(label)}</span><small>${esc(n)}</small></button>`;
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tut-open]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const a = document.getElementById("about");
    if (a && !a.hidden && a.contains(b)) a.hidden = true;   // from How it works: the list takes its place
    open(b.dataset.tutOpen || undefined);
  }, true);
  // How it works' own button (index.html #about): shown once there is a video, with the same line ▶.
  // Shown in every sport once there is a video.
  const ab = document.querySelector("#about .about-tut");
  if (ab && LIST.length) {
    ab.querySelector("button").insertAdjacentHTML("afterbegin", line("▶", 18));
    const sync = () => { ab.hidden = !hasFor(); };
    sync(); window.addEventListener("tf:sport", () => setTimeout(sync));
  }
  // Slots in a page built before this file loads (Skiing's Layers groups): <span data-tut-ids="a,b" data-tut-small>.
  const fill = (root = document) => root.querySelectorAll("[data-tut-ids]").forEach((el) => { el.innerHTML = button(el.dataset.tutIds.split(","), undefined, { small: el.hasAttribute("data-tut-small") }); });
  fill();
  window.tfTutorials = { list: LIST, open, button, hasFor, has: have, fill };
})();
