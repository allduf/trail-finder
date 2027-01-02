// Skiing, the second sport in the header's sport menu (MTB / Skiing / Hunting). This file owns the menu: each sport
// sets body.sport-<id>, every non-MTB sport also body.sport-alt (which hides the MTB parts), and "tf:sport" is sent
// on every change (hunting.js listens).
// In Skiing the map shows ski routes and huts instead of the MTB trails. The panel (alex: "simplify the skiing mode")
// is four buttons, Touring / Nordic / Snowmobile / Resorts, each turning on a group of route types, then the
// Avalanche card (with Touring), the route details, the snowmobile clubs (with Snowmobile) and a list of the routes in
// view. The heatmap, your ski tours and each single route type are switches in the map's Layers menu, next to the
// "Avalanche risk" button that shades the mountain faces by Avalanche Canada's forecast, on the flat
// map and on the 3D map: each slope steep enough to slide (about 25° and more) gets the danger colour of its
// elevation band (always Avalanche Canada's own rating, never raised or lowered), with stripes of a darker shade where its aspect and elevation are named in the day's avalanche problems.
// Also a "Ski heatmap" of winter OpenStreetMap GPS traces, "Your ski tours" from the rider's own rides, and
// snowmobile trails with the region's snowmobile clubs and their latest grooming reports.
// Data: data/ski.json (.github/workflows/winter-data.yml) and data/avalanche.json (avalanche-data.yml); data/ski-heat.json, made
// by .github/workflows/ski-heat.yml; data/snowmobile-clubs.json (hand-kept club list) and data/grooming.json (the
// clubs' grooming reports, read every 2 hours by avalanche-data.yml where a club's page can be read); your tours from this browser's IndexedDB "trail-finder-rides" (ride.html).
// A route's details: heights, profile and slopes from the terrain tiles, the avalanche forecast for the bands it goes
// through, riders' avalanche reports near it (data/avalanche-reports.json, Avalanche Canada's Mountain Information
// Network, made by avalanche-data.yml), and the weather at its top (Open-Meteo, free, no key).
// Terrain heights: AWS Terrain Tiles (Mapzen, open, no key).
// Hold ☰ and drag a row up or down a list (alex 2026-11-11: "click and hold to drag up and down in the list with the 3
// bar icon"): the packing list of a cabin trip and the points of a tour. One listener on root; o.list: the list a row is
// in, o.row: the rows that move, o.head: titles a row can be dropped under (sections), o.done(rows): the new order.
// Pointer events with touch-action: none on the handle, so on an iPhone the finger moves the row, not the page.
window.tfGrip = '<span class="tf-grip" role="button" tabindex="-1" aria-label="Hold and drag to move"><svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 5h12M3 9h12M3 13h12"/></svg></span>';
window.tfDragSort = (root, o) => {
  const scrollerOf = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const v = getComputedStyle(p).overflowY; if ((v === "auto" || v === "scroll") && p.scrollHeight > p.clientHeight) return p; } return document.scrollingElement; };
  const stop = (e) => { if (e.target.closest && e.target.closest(".tf-grip")) e.stopPropagation(); };
  root.addEventListener("touchstart", stop, { passive: true });   // the panel's own swipe stays out of it
  root.addEventListener("pointerdown", (e) => {
    const g = e.target.closest(".tf-grip"), row = g && g.closest(o.row), list = row && row.closest(o.list);
    if (!list || !root.contains(list) || (e.pointerType === "mouse" && e.button)) return;
    e.preventDefault(); e.stopPropagation();
    try { g.setPointerCapture(e.pointerId); } catch (_) {}
    const sc = scrollerOf(list), before = [...list.querySelectorAll(o.row)], home = row.nextSibling;
    let y = e.clientY, raf = 0;
    row.classList.add("tf-dragging");
    if (navigator.vibrate) try { navigator.vibrate(10); } catch (_) {}
    const place = () => {
      const all = [...list.querySelectorAll(o.head ? `${o.row}, ${o.head}` : o.row)].filter((x) => x !== row);
      let at = null;
      for (const it of all) { const r = it.getBoundingClientRect(); if (y < r.top + r.height / 2) { at = it; break; } }
      if (at && o.head && at === all[0] && at.matches(o.head)) at = all[1] || null;   // never above the first title
      if (at) { if (row.nextElementSibling !== at) at.before(row); }
      else { const last = all[all.length - 1]; if (last && last.nextElementSibling !== row) last.after(row); }
    };
    const tick = () => {   // near the top or bottom of the panel: it scrolls along
      const r = sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : sc.getBoundingClientRect();
      const d = y < r.top + 60 ? -Math.ceil((r.top + 60 - y) / 6) : y > r.bottom - 60 ? Math.ceil((y - r.bottom + 60) / 6) : 0;
      if (d) { sc.scrollTop += d; place(); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const move = (ev) => { if (ev.pointerId !== e.pointerId) return; ev.preventDefault(); y = ev.clientY; place(); };
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", move); removeEventListener("pointerup", end); removeEventListener("pointercancel", end);
      row.classList.remove("tf-dragging");
      const after = [...list.querySelectorAll(o.row)];
      const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };   // the tap at the end isn't a tap on the row
      root.addEventListener("click", eat, true); setTimeout(() => root.removeEventListener("click", eat, true), 350);
      const sec = (r) => { if (!o.head) return ""; let p = r.previousElementSibling; while (p && !p.matches(o.head)) p = p.previousElementSibling; return p ? (p.dataset.h || p.textContent) : ""; };
      if (after.some((r, i) => r !== before[i]) || (o.head && sec(row) !== row.dataset.sec)) o.done(after, row);
      // Dropped in the same order, but past rows that don't move (a tour's steps): back where it was (alex's recording
      // 2027-01-01 8:11 PM: all the steps, then Start, Point 1 and End under them).
      else if (row.nextSibling !== home && list.contains(row)) list.insertBefore(row, home && home.parentNode === list ? home : null);
    };
    // On the window, not the handle: moving the row in the page drops the handle's pointer capture.
    addEventListener("pointermove", move, { passive: false }); addEventListener("pointerup", end); addEventListener("pointercancel", end);
  });
};
(() => {
  "use strict";
  const map = window.tfLeaflet, sel = document.getElementById("sport"), avyBtn = document.getElementById("avyBtn"), T = window.tfTerrain;
  if (!map || !sel || !window.L || !T) return;
  // What's typed in the Skiing search box goes to the usage page (usage.js).
  const logUse = (...a) => (window.tfUse ? window.tfUse(...a) : (window.tfUseQ = window.tfUseQ || []).push(a));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("tf:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) {   // "tf:setting" tells account.js (optional sign-in) to save settings to the rider's account
      // false: it couldn't be kept (the device's storage is full or switched off), so a caller that tells the person
      // "saved" can check first (Skiing bug hunt 2026-12-10, C7: "Tour saved" showed over a tour that wasn't). Others ignore it.
      try { const s = JSON.stringify(v); if (localStorage.getItem("tf:" + k) === s) return true; localStorage.setItem("tf:" + k, s); window.dispatchEvent(new Event("tf:setting")); return true; } catch { return false; }
    },
  };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const siteOf = (v) => (window.tfPlaceSite && window.tfPlaceSite.url ? window.tfPlaceSite.url(v) : "");   // a web address or nothing: anyone can edit the map's tags
  // Units (units.js, alex 2026-12-07): the same metric text as before unless imperial is picked (alex's devices only for now).
  const IMP = () => !!(window.tfUnits && window.tfUnits.imp());
  // Imperial: feet under 0.2 mi (units.js), else at least one decimal under 10 mi, so nothing reads "0.0 mi" or "0 mi".
  const uKm = (k, d = 1) => { if (!IMP()) return `${k.toFixed(d)} km`; const mi = k / 1.609344; return mi < 0.2 ? window.tfUnits.dist(k * 1000) : `${mi.toFixed(mi < 10 ? Math.max(d, 1) : d)} mi`; };
  const uKmN = (k) => uKm(k, k < 10 ? 1 : 0);
  const uCm = (cm) => (IMP() ? window.tfUnits.snow(cm) : `${Math.round(cm)} cm`);
  const uMm = (mm) => (IMP() ? window.tfUnits.rain(mm) : `${Math.round(mm)} mm`);
  const uKmh = (v) => (IMP() ? window.tfUnits.speed(v) : `${Math.round(v)} km/h`);
  const uSpd = () => (IMP() ? "mph" : "km/h");
  const uSpdN = (v) => Math.round(IMP() ? v / 1.609344 : v);
  const uDeg = (c) => { const v = Math.round(IMP() ? (c * 9) / 5 + 32 : c); return v === 0 ? 0 : v; };   // a temperature's number
  const uC = (c) => `${uDeg(c)}°${IMP() ? "F" : "C"}`;
  const uSnowN = (cm) => (IMP() ? +(cm / 2.54).toFixed(cm < 25 ? 1 : 0) : Math.round(cm));   // a snow number for a table
  const uRainN = (mm) => (IMP() ? +(mm / 25.4).toFixed(2) : Math.round(mm));
  // Layers that paint colour over the whole ground can't be read on top of each other (alex 2026-10-29: "i dont want
  // them to be open at the same time"), and each one is a painted tile layer more for the phone: in every sport only
  // one of them is on at a time (Skiing below, hunting.js, moto.js). tfOneGround(shown, k, keys): k was just turned
  // on, so the others in keys go off. With k null (a list saved before this rule), the first one in keys stays.
  // Returns the keys it turned off.
  window.tfOneGround = (shown, k, keys) => {
    if (k != null && (!keys.includes(k) || !shown.has(k))) return [];
    const keep = k != null ? k : keys.find((x) => shown.has(x));
    const off = keys.filter((x) => x !== keep && shown.has(x));
    off.forEach((x) => shown.delete(x));
    return off;
  };

  const TYPES = {
    // Light blue on a white edge, as FATMAP drew tours (alex 2026-10-26: "add everything" from the FATMAP look): it
    // stands out on white snow and on dark forest alike.
    tour: { label: "Ski touring", color: "#1c9be6", weight: 4 },
    // Trails to the start of the skiing: OpenStreetMap ways tagged ski=yes with no piste type (Elfin Lakes Trail...).
    access: { label: "Approach trails", color: "#1c9be6", weight: 2.5, dashArray: "8 6" },
    nordic: { label: "Nordic / cross-country", color: "#0b9bb5", weight: 3 },
    snowshoe: { label: "Snowshoe", color: "#8b4fe0", weight: 3, dashArray: "6 5" },
    snowmobile: { label: "Snowmobile trails", color: "#c2255c", weight: 3, dashArray: "12 4" },
    resort: { label: "Ski resort runs", color: "#6b7787", weight: 2 },
    // Ungroomed in-bounds terrain (bowls, glades, chutes) inside a ski resort's boundary: resort skiing, not touring.
    offpiste: { label: "Resort off-piste and bowls", color: "#7a8fb8", weight: 2, dashArray: "5 4" },
    other: { label: "Other winter routes", color: "#8e9aab", weight: 2 },
  };
  // Uphill ski routes (skin tracks): the nightly job marks them up (scripts/build-winter.mjs uphillKind: Mont Sutton's
  // "Piste d'Ascension" and "Skimo" paths, alex 2026-11-03); a ski touring route named for the way up counts too.
  const UPHILL = /skimo|ski[- ]?alpinisme|skin ?(track|trail|route)|uphill|mont[ée]es? (de|en|à|a) peaux?|randonn[ée]e alpine|rando alpine|ascensio[nm]|skin ?up/i;
  const isUphill = (r) => !!r && r.lat == null && (r.up === 1 || (r.type === "tour" && !r.area && UPHILL.test(`${r.name || ""} | ${(r.tags && r.tags["piste:name"]) || ""}`)));
  const UP_LABEL = "Uphill ski route (skin track)";
  const UP_ABOUT = "A way up for skinning, not a run down. At a ski resort, skinning up usually needs an uphill pass and is only allowed at set hours and on set runs: check the resort's uphill rules before you go.";
  window.tfSkiIsUphill = isUphill;
  // In-resort traverses and boot-packs (scripts/build-winter.mjs resortTerrain, r.walk; alex 2026-11-19): OpenStreetMap
  // maps them as walk-on-snow paths, so they used to show as snowshoe trails under Nordic. They're the resort's.
  const WALK_LABEL = "Resort traverse or boot-pack";
  const WALK_ABOUT = "A traverse or hike inside the ski resort's boundary that skiers use to reach terrain, as mapped on OpenStreetMap. Whether it is open, and its conditions, are set by the resort: check with the resort.";
  const kindLabel = (r, t) => isUphill(r) ? UP_LABEL : r && r.walk ? WALK_LABEL : t.label;
  // Sledding and tubing hills (type "sled") aren't drawn: alex asked to take out what isn't needed.
  const HUT = { label: "Huts and cabins", color: "#7a2e10" };
  // Where to leave the car for a tour: blue P pins (alex 2026-10-25: "all ski access that i see look like parking lot").
  // Village and resort lots are left out (tidyAccess).
  const PARK = { label: "Trailhead parking", color: "#1f5fe0" };
  const START = { label: "camptocamp route starts", color: "#d9480f" };   // drawn with Ski touring
  // 1, 2, 3-5, 6+ traces. Violets, light to deep (alex 2026-12-10, a better heat map): the old blue to orange matched the
  // tour lines' blue and the avalanche danger yellow and orange, which no other layer may use.
  const HEAT = { label: "Ski heatmap", ramp: ["#a984ff", "#7c3aed", "#5b13c4", "#3b0764"] };
  const MINE = { label: "Your ski tours", color: "#e0218a" };
  const CLUB = { label: "Snowmobile clubs", color: "#c2255c" };
  // The four buttons at the top of the panel: each one turns its group of layers on or off (more than one can be on).
  const VIEWS = {
    tour: { icon: "⛷", label: "Touring", sub: "backcountry", layers: ["tour", "park", "other", "hut", "snow"],
      // Turned off with Touring but not back on by it (alex 2026-11-05: Skiing opens with a short set, faster): each is a
      // switch in Layers.
      quiet: ["other", "snow", "hut"] },
    nordic: { icon: "🎿", label: "Nordic", sub: "and snowshoe", layers: ["nordic", "snowshoe"] },
    sled: { icon: "🛷", label: "Snowmobile", sub: "trails, clubs", layers: ["snowmobile", "club", "sledzone"] },
    resort: { icon: "🚡", label: "Resorts", sub: "runs, bowls", layers: ["resort", "offpiste"] },
  };
  // The Skiing switches in the map's Layers menu, in groups like Hunting's (alex 2026-10-24: "i like how all the layers
  // in hunting or set. can we do the same for skiing"). A group's slot holds switches other files own (Avalanche risk,
  // Webcams, Rogers Pass, Ski areas, Slackcountry, Lift status: window.tfSkiSlot); "routes" groups are what the four panel buttons turn on.
  const GROUPS = [
    { g: "Backcountry", keys: ["tour", "park", "other", "hut", "glacier"], routes: true },
    // Picture tiles, 3 to a row, like FATMAP's terrain layers: what each one looks like on the mountains.
    // tut: the short videos for the group, a ▶ by its heading (tutorials.js fills it once one of them is in the app).
    { g: "Avalanche and terrain", slot: "avy", keys: ["slope", "aspect", "flats", "elev"], tiles: true, tut: "terrain-layers,terrain-slopes,terrain-bands" },
    { g: "Snow and weather", keys: ["snow", "fresh", "snowfc1", "snowfc2", "snowfc"], slot: "wx", slotAfter: true, tut: "snow-rain" },
    { g: "Nordic and snowmobile", keys: ["nordic", "snowshoe", "snowmobile", "club", "sledzone"], routes: true },
    { g: "Resorts", keys: ["resort", "offpiste"], routes: true, slot: "resort", slotAfter: true },
    { g: "Places and tracks", slot: "places", keys: ["heat", "mine"] },
  ];
  const SNOW = { label: "Snow stations", color: "#0b7285" };
  const LABEL = (k) => (TYPES[k] || { hut: HUT, park: PARK, heat: HEAT, mine: MINE, club: CLUB, snow: SNOW, slope: { label: "Slope angle" }, aspect: { label: "Slope direction" },
    flats: { label: "Flats" }, elev: { label: "Elevation bands" }, fresh: { label: "New snow and rain (24 h)" }, snowfc1: { label: "Snow and rain forecast (24 h)" }, snowfc2: { label: "Snow and rain forecast (2 days)" }, snowfc: { label: "Snow and rain forecast (3 days)" },
    sledzone: { label: "Snowmobile closures and watersheds" }, glacier: { label: "Glaciers" } }[k]).label;   // sled-zones.js and glaciers.js draw them
  // Avalanche Canada's danger scale colours.
  const DANGER = [
    { label: "No rating", color: "#9aa3ad" }, { label: "1 Low", color: "#52ba4a" }, { label: "2 Moderate", color: "#fff300" },
    { label: "3 Considerable", color: "#f79218" }, { label: "4 High", color: "#ef1c29" }, { label: "5 Extreme", color: "#1a1a1a" },
  ];
  // A rating's word on its own ("High"). In French, Avalanche Canada's own word, written here: the word alone would go
  // through the general French list, where "High" is a river level ("Haut"), not "Élevé" (alex 2026-11-29).
  const acFr = () => !!(window.tfLang && window.tfLang.lang === "fr");
  const AC_FR = ["Aucun indice", "Faible", "Modéré", "Considérable", "Élevé", "Extrême"];
  const dangerWord = (r) => (acFr() ? AC_FR[r] : DANGER[r].label.replace(/^\d /, ""));
  // The darker shade of each colour, for slopes that face a direction (and sit in a band) named in today's avalanche
  // problems (alex 2026-11-09: "if the alpine is in yellow and Avalanche Canada says to watch certain things (like
  // face orientation) make it a darker yellow"; was stripes). Same hue, darker, so the level still reads at a glance.
  const DARK = ["#5f666d", "#2c7a25", "#c4a000", "#b35d00", "#a30d16", "#000000"];
  // The map's problem-aspect stripes (alex 2026-11-26: stripes of the darker shade, since the plain darker shade was too
  // hard to tell apart), for the legend, the colour bar and the slope chip: the rating's own colour with stripes of its
  // darker shade, running bottom-left to top-right as on the map.
  const STRIPES = (r, w = 3) => `repeating-linear-gradient(135deg,${DARK[r]} 0 ${w}px,${DANGER[r].color} ${w}px ${w * 2.25}px)`;
  const BANDS = [["alp", "Alpine"], ["tln", "Treeline"], ["btl", "Below treeline"]];
  // A band with no danger level, in Avalanche Canada's own word for it (Banff 2026-11-27: alpine Moderate, treeline
  // Early season, below treeline No rating). Each day keeps the word's kind, d.no = { tln: "early" } (acForecast(),
  // scripts/build-winter.mjs); none kept is "No rating". Never shown as a level, never coloured on the map. The words
  // are in ski-terrain.js, shared with the alerts (notify.js, scripts/push-loam.mjs).
  const noWord = (d, b) => (T.noWord ? T.noWord(d, b) : "No rating");
  const noWords = (d, bs) => { const w = [...new Set(bs.map((b) => noWord(d, b)))]; return w.length === 1 ? w[0] : "No rating"; };   // one word for several bands, if they share it
  const bandLabel = (d, b) => { const r = (d && d[b]) || 0; return r ? DANGER[r].label : noWord(d, b); };   // "2 Moderate", or the word for none
  const bandName = (b) => (BANDS.find((x) => x[0] === b) || ["", ""])[1].toLowerCase();
  const inBand = (b) => (b === "btl" ? "below treeline" : `in the ${bandName(b)}`);   // after a rating: "Moderate in the alpine", "Low below treeline"
  // The bands where today's problems, together, name all 8 directions: every shaded slope there is striped (alex
  // 2026-11-26 asked why everything was striped: one Storm slab on all aspects, alpine and treeline).
  // A problem's aspects in one elevation band: from its own pairs when the bulletin gave them apart (p.ae, acPairs),
  // else every aspect it lists (Skiing bug hunt 2026-12-10, C6: cards go by the same pairs as the stripes).
  const probAsp = (p, b) => (p.ae ? p.ae.filter((x) => x.endsWith("_" + b)).map((x) => x.split("_")[0]) : (p.elevations || []).includes(b) ? p.aspects || [] : []);
  // Where a problem is, in words: aspects then bands, each band's own aspects when the bulletin gave them apart (audit
  // 2026-12-25: "N NE E SE S SW W NW · Alpine, Treeline, Below treeline" beside a rose with pairs left out).
  const probWhere = (p) => {
    const by = new Map();
    for (const [b, n] of BANDS) { if (!(p.elevations || []).includes(b)) continue; const a = probAsp(p, b).slice().sort((x, y) => ASPECTS.indexOf(x) - ASPECTS.indexOf(y)).map(aspUp).join(" "); if (a) by.set(a, (by.get(a) || []).concat(n)); }
    return [...by].map(([a, ns]) => `<span>${esc(a)}</span> · <span>${esc(ns.join(", "))}</span>`).join("; ");
  };
  const allWays = (f) => BANDS.filter(([b]) => new Set((f.problems || []).flatMap((p) => (p.ae ? p.ae.filter((x) => x.endsWith("_" + b)).map((x) => x.split("_")[0]) : (p.elevations || []).includes(b) ? p.aspects || [] : []))).size >= 8).map(([, n]) => n);
  // Avalanche Canada's likelihood codes ("veryLikely_likely") in words, lower end first: "likely to very likely".
  const LIKELY = ["unlikely", "possible", "likely", "veryLikely", "certain"];
  const likely = (v) => {
    const parts = String(v || "").split("_").filter(Boolean);
    if (!parts.length || !parts.every((x) => LIKELY.includes(x))) return String(v || "");
    const w = [...new Set(parts)].sort((a, b) => LIKELY.indexOf(a) - LIKELY.indexOf(b)).map((x) => (x === "veryLikely" ? "very likely" : x)).join(" to ");
    return w[0].toUpperCase() + w.slice(1);
  };
  const ASPECTS = ["n", "ne", "e", "se", "s", "sw", "w", "nw"];
  const aspUp = (s) => (acFr() ? s.toUpperCase().replace(/W/g, "O") : s.toUpperCase());   // Avalanche Canada's French: O for west
  // Each avalanche problem and size in plain words, so the forecast reads easily (alex 2026-11-08: "help people to
  // understand better the forecast"). Sizes are Avalanche Canada's destructive size scale.
  const PROB_WHAT = {
    "storm slab": "New snow from the last storms that hasn't bonded to the snow under it yet.",
    "wind slab": "Snow the wind has piled onto slopes on the side away from the wind: below ridges, in gullies, behind rolls.",
    "persistent slab": "A weak layer buried in the snowpack. It can stay touchy for weeks and be triggered from thin spots.",
    "deep persistent slab": "A weak layer deep near the ground. Hard to trigger, but huge when it goes.",
    "loose wet": "Wet surface snow sliding as the sun or warm air heats it.",
    "loose dry": "Loose dry snow sluffing off steep slopes.",
    "wet loose": "Wet surface snow sliding as the sun or warm air heats it.",   // Avalanche Canada's own names (2026-12-11)
    "dry loose": "Loose dry snow sluffing off steep slopes.",
    "wet slab": "A whole slab letting go as meltwater weakens the layers under it.",
    "cornice": "Overhanging snow on ridgetops that can break off and trigger the slope below.",
    "glide slab": "The whole snowpack sliding on smooth ground like rock or grass.",
  };
  const SIZE_WHAT = ["", "Size 1: relatively harmless to people.", "Size 2: can bury, injure or kill a person.",   // wording-ok: Avalanche Canada's size definition
    "Size 3: can bury and destroy a car.", "Size 4: can destroy a railway car.", "Size 5: the largest known, can gouge the landscape."];
  const probWhat = (p) => PROB_WHAT[String(p.type || "").toLowerCase()] || "";
  const sizeWhat = (p) => { const n = Math.floor(Math.max(...String(p.size || "").split(/[^\d.]+/).map(Number).filter((x) => x > 0), 0)); return SIZE_WHAT[Math.min(5, n)] || ""; };
  // seen: one Set per list of problems, so a note two problems share (two size 3 problems: "Size 3: can bury and destroy
  // a car.") is printed once, under the first (alex 2026-12-12 rule: never the same information twice on one screen;
  // phone test round 5, 2026-12-18, This spot with a Storm slab and a Persistent slab both size 3).
  const probNotes = (p, seen) => [probWhat(p), sizeWhat(p)].filter((x) => x && (!seen || (!seen.has(x) && seen.add(x)))).map((x) => `<p class="sk-note">${esc(x)}</p>`).join("");
  // Avalanche Canada's own travel and terrain advice and the forecaster's confidence, quoted as they wrote them.
  const adviceHtml = (f) => `${(f.advice || []).length ? `<h5>What ${esc(avyOwner(f))} says to do</h5><ul class="av-adv">${f.advice.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${f.confidence ? `<p class="sk-note"><span>Forecaster confidence</span>: <b>${esc(f.confidence)}</b></p>` : ""}`;
  const bandsFor = (area) => T.bandsFor(area.name);   // where treeline and alpine start, roughly (ski-terrain.js)
  // Who forecasts avalanches at a spot. Japan (Skiing only; alex 2026-10-30, a winter trip to Hakuba and Hokkaido): the
  // Japan Avalanche Network's danger ratings, read into data/avalanche.json as "jan-" areas by scripts/japan-avalanche.mjs.
  const inJapan = (lat, lon) => lat > 24 && lat < 46.5 && lon > 122 && lon < 146.5;
  const AVY_SITE = {
    ca: { name: "Avalanche Canada map", host: "avalanche.ca", url: "https://avalanche.ca/map", season: "Avalanche Canada's daily forecasts run from about late November to April." },
    jp: { name: "Japan Avalanche Network", host: "nadare.jp", url: "https://data.nadare.jp/avalanche_informations?locale=en",
      season: "The Japan Avalanche Network posts bulletins for Hakuba, Myoko, Kagura-Tanigawa-Hotaka, Tateyama, Central Hokkaido and SW Hokkaido, from about December to April. Its danger ratings are for the day they come out, until 10 p.m. in Japan." },
  };
  // Outside every forecast area in Canada (Mont-Sainte-Anne, pre-launch check 2026-12-11): a map tap said forecasts "run from
  // about late November to April" in December, as if one were coming, while the Ski page said no area covers the spot.
  // One sentence everywhere (today.js says the same): no area, so no rating, and that isn't a statement about the danger.
  const NO_AREA = "No avalanche forecast covers this spot, so no danger rating is shown. That says nothing about the avalanche danger here.";
  const avySite = (lat, lon) => AVY_SITE[lat != null && inJapan(lat, lon) ? "jp" : "ca"];
  const siteLink = (x) => `<a href="${x.url}" target="_blank" rel="noopener">${x.name}</a>`;
  // JAN rates the conditions when it came out, not a forecast, and its rules let an app show the ratings only (alex
  // 2026-12-31: "Ratings and link only"): both said on every card that shows one, with what the ratings are for (native
  // 3D's slope card has it as a row, so it isn't av-native: that would show it twice there).
  const janNote = (f) => janF(f) ? `<p class="sk-note"><span>These danger ratings are only one part of the Japan Avalanche Network's bulletin: its avalanche problems and advice are on nadare.jp.</span> <span>They describe the backcountry when the bulletin came out: not a forecast, and not for inside ski resorts.</span></p>` : "";
  const janF = (f) => !!f && /^jan-/.test(f.id || "");
  // No rating at a spot in Japan: in one of JAN's areas, or the nearest one and how far (its base villages lie just outside
  // JAN's own outlines), with that area's own bulletins a tap away.
  // (when that area's page was last really read, scripts/avy-saved-check.mjs: a copy kept from last night isn't this
  // morning's "none"; second look Z13)
  const janReadAt = (a) => (a && a.readAt && Date.parse(a.readAt)) || 0;
  function jpNone(a, lat, lon) {
    const nb = a ? null : nearestArea(lat, lon, true), at = a || (nb && nb.a), id = at && /^jan-(\d+)$/.exec(at.id || "");
    const link = siteLink(id ? { ...AVY_SITE.jp, name: `${at.name.replace(/ \(Japan\)$/, "")} on nadare.jp`, url: `${AVY_SITE.jp.url}&area_id=${id[1]}` } : AVY_SITE.jp);
    return `<span>${a ? "No danger rating here right now." : "No avalanche bulletin covers this spot."}</span> ${nb ? `<span>${esc(`The nearest is ${at.name.replace(/ \(Japan\)$/, "")}, ${uKm(Math.max(nb.km, 1), 0)} away: snow and danger can be very different here.`)}</span> ` : ""}<span>${AVY_SITE.jp.season}</span>${janReadAt(at) ? ` <span>Last read</span> <span>${esc(issuedAt(janReadAt(at), true))}</span>.` : ""} ${link}`;
  }
  // Whose rating a card shows: the bulletin's own source (before 2026-12-10, cards in Japan said Avalanche Canada).
  const isJan = (f, lat, lon) => (f ? /^jan-/.test(f.id || "") : lat != null && inJapan(lat, lon));
  // When a bulletin was issued, in the app's language (Skiing bug hunt 2026-12-17, N4/N5).
  // jp: Japan's own time, said so (alex 2026-12-30, at home before the trip: "Issued Dec 30 at 2 PM" was Vancouver time for
  // a bulletin of December 31).
  const issuedAt = (t, jp) => {
    const d = new Date(t), fr = window.tfLang && window.tfLang.lang === "fr";
    if (isNaN(d)) return "";
    const s = d.toLocaleString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...(jp ? { timeZone: "Asia/Tokyo" } : {}) }).replace(/:00(?=\s?[ap])| h 00$/i, (m) => (m.trim() === "h 00" ? " h" : ""));
    return jp ? `${s} ${fr ? "(heure du Japon)" : "(Japan time)"}` : s;
  };
  // The bulletin's own issuer (Parks Canada, Avalanche Québec, Kananaskis... not always Avalanche Canada).
  const avyOwner = (f, lat, lon) => (isJan(f, lat, lon) ? "the Japan Avalanche Network" : (f && f.owner) || "Avalanche Canada");
  // Every card names that issuer (audit 2026-12-25: This spot in the Chic-Chocs said "Avalanche Canada's rating").
  const avyWho = avyOwner, avyWhose = (f, lat, lon) => `${avyOwner(f, lat, lon)}'s`;
  const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
  // Today where a bulletin's area is, not the phone's own date (ski-terrain.js today(), audit 2026-12-25).
  const fcDay = (f) => (T.today ? T.today(f) : localDay());
  // Who issued a bulletin and when, on the cards that show its ratings (every condition says its source and age).
  const issuedHtml = (f) => (f && f.issued && issuedAt(f.issued) ? `<span>Issued</span> <span>${esc(issuedAt(f.issued, janF(f)))}</span> <span>by ${esc(avyOwner(f))}.</span>` : f ? `<span>From ${esc(avyOwner(f))}.</span>` : "");
  // A local avalanche report on the area (Niseko Avalanche Info, scripts/niseko-avalanche.mjs: no danger rating, text
  // only), for a spot inside its own ring: its English text as written, with its number, date and link. Over 30 hours old
  // it says a newer one may be out; the data job drops it after 4 days.
  // Japan's weather advisories and volcano levels near a spot (japan-snow.js, guarded: it loads with Skiing's extras).
  // A JMA volcano level near a hut or tour leads its card (rule 13; Japan report E4): refilled on "tf:jp-alerts".
  const jpVolc = (lat, lon) => { if (example || lat == null) return ""; let h = ""; try { h = window.tfJpAlerts && window.tfJpAlerts.volcano ? window.tfJpAlerts.volcano(lat, lon) : ""; } catch { h = ""; } return `<div data-jp-volc="${lat},${lon}">${h}</div>`; };
  const jpAlerts = (lat, lon) => { if (example) return ""; try { return window.tfJpAlerts && window.tfJpAlerts.html ? window.tfJpAlerts.html(lat, lon) : ""; } catch { return ""; } };
  const localHtml = (area, lat, lon) => {
    const L = area && area.local;
    if (!L || !L.text || lat == null || !Array.isArray(L.ring) || example) return "";
    const ring = []; for (let i = 0; i + 1 < L.ring.length; i += 2) ring.push([L.ring[i], L.ring[i + 1]]);
    if (!inPoly(lat, lon, ring)) return "";
    // (yesterday's report talks of "this morning": said so as soon as Japan's day has changed; second look Z5, 2027-01-01)
    const t = Date.parse(L.issued), age = Date.now() - t, jpDay = (x) => Math.floor((x + 9 * 3600e3) / 864e5), ago = jpDay(Date.now()) - jpDay(t);
    if (!(t > 0) || age > 96 * 3600e3) return "";
    // (the report's own first line is its title again, "Niseko Avalanche Information No.21": said once, phone test 7, 2027-01-01)
    const text = String(L.text).replace(/^\s*Niseko Avalanche Info(?:rmation)?\s*(?:No\.?)?\s*\d+\s*\.?\s*(?:\n+|$)/i, "");
    return `<h5>${esc(L.title)}${L.no ? ` No. ${esc(L.no)}` : ""}</h5><p class="sk-note"><span>${esc(L.owner)}</span>${t > 0 ? ` (<span>${esc(issuedAt(t, true))}</span>)` : ""}. <span>In their own words, with no danger rating.</span></p>${ago > 0 ? `<p class="sk-note"><b>${ago === 1 ? "This is yesterday's report." : "This report is more than a day old."}</b> <span>A newer report may be out.</span></p>` : ""}${text.split(/\n\n+/).filter(Boolean).map((x) => `<p class="sk-pre">${esc(x)}</p>`).join("")}<p><a href="${esc(L.url)}" target="_blank" rel="noopener">Full report on niseko.nadare.info</a></p>`;
  };

  const css = document.createElement("style");
  css.textContent = `
#skSpot:has(#skSpotRep:not([hidden]) .rr-min) .sk-minform { display: none; }
.brand .sport-pick { font: inherit; font-size: .85rem; font-weight: 700; color: #fff; padding: 6px 28px 6px 12px; border-radius: 999px; cursor: pointer;
  background: rgba(255,255,255,.1) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23fff' stroke-width='1.6'/%3E%3C/svg%3E") right 11px center no-repeat;
  border: 1px solid rgba(255,255,255,.28); appearance: none; -webkit-appearance: none; }
.brand .sport-pick:hover { background-color: rgba(255,255,255,.18); }
.brand .sport-pick option { color: #15211a; background: #fff; }
.map-tools #sportMapBtn { display: inline-flex; align-items: center; justify-content: center; gap: 2px; padding: 0 8px 0 9px; min-width: 52px; }
.map-tools #sportMapBtn .spb-i { font-size: 1.25rem; line-height: 1; }
.map-tools #sportMapBtn .spb-c { font-size: .6rem; opacity: .6; }
.map-tools #sportMapBtn .spb-l { display: none; }
.map-tools #sportMapBtn.open { background: var(--forest, #15211a); border-color: var(--forest, #15211a); color: #fff; }
.sport-menu { position: absolute; z-index: 3; top: 48px; right: 0; width: 210px; box-sizing: border-box; padding: 8px; display: flex; flex-direction: column; gap: 6px;
  background: var(--panel); color: var(--fg); border: 1px solid var(--line); border-radius: 16px; box-shadow: var(--shadow, 0 6px 24px rgba(0,0,0,.2)); }
.sport-menu[hidden] { display: none; }
.sport-menu button + .spm-head { margin-top: 6px; }
.sport-menu .spm-head { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin: 2px 4px 0; }
.map-tools .sport-menu button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 46px; padding: 8px 12px; border-radius: 12px; text-align: left;
  font-size: 1rem; font-weight: 700; box-shadow: none; background: var(--chip, #fff); border: 1px solid var(--line); }
.map-tools .sport-menu button span { font-size: 1.35rem; line-height: 1; width: 28px; text-align: center; }
.map-tools .sport-menu button[aria-checked="true"] { background: var(--forest, #15211a); border-color: var(--forest, #15211a); color: #fff; }
.map-tools .sport-menu button[aria-checked="true"]::after { content: "✓"; margin-left: auto; }
@media (max-width: 760px) {
  .map-tools #sportMapBtn { order: -1; width: 46px; min-width: 46px; padding: 0; }
  .map-tools #sportMapBtn .spb-c { display: none; }
  /* room for the sport chip: Skiing and Hunting have extra chips, so there Layers is its icon and count, Hunting's
     Compass and Save point their symbols; a phone too narrow still scrolls the row sideways (the menus are fixed) */
  .map-tools { overflow-x: auto; overflow-y: visible; }
  body.sport-alt .map-tools #layersBtn > span:not(.layers-n) { display: none; }
  body.sport-alt .map-tools #layersBtn { padding-left: 12px; padding-right: 10px; }
  body.sport-hunt .map-tools { gap: 5px; }
  body.sport-hunt .map-tools #compassBtn { font-size: 0; gap: 0; width: 44px; min-width: 44px; padding: 0; justify-content: center; }
  body.sport-hunt .map-tools #compassBtn svg { width: 20px; height: 20px; }
  body.sport-hunt .map-tools #spAdd { width: 44px; min-width: 44px; padding: 0; justify-content: center; }
  body.sport-hunt .map-tools #spAdd::before { content: "📍"; font-size: 1.15rem; }
  .sport-menu { position: fixed; top: calc(env(safe-area-inset-top, 0px) + 60px); left: 12px; right: auto; width: min(260px, calc(100vw - 24px));
    /* Small phones (iPhone SE, zoomed display): the list scrolls above the bottom sheet instead of going under it. */
    max-height: calc(100vh - env(safe-area-inset-top, 0px) - 72px - var(--sheet-vis, 0px));
    max-height: calc(100dvh - env(safe-area-inset-top, 0px) - 72px - var(--sheet-vis, 0px));   /* Safari's bar showing */
    overflow-y: auto; overscroll-behavior: contain; }
}
/* Quick sport row at open (alex 2026-12-09): over the map, never a window; above the phone's sheet (--sheet-vis). */
.sport-row { position: absolute; z-index: 1200; left: 50%; bottom: calc(var(--sheet-vis, 0px) + 12px); transform: translateX(-50%); width: min(420px, calc(100% - 24px));
  box-sizing: border-box; padding: 10px 10px 8px; background: var(--panel); color: var(--fg); border: 1px solid var(--line); border-radius: 16px;
  box-shadow: var(--shadow, 0 6px 24px rgba(0,0,0,.25)); transition: opacity .25s, transform .25s; }
@media (min-width: 761px) { .sport-row { bottom: 24px; } }
.sport-row.out { opacity: 0; transform: translateX(-50%) translateY(8px); pointer-events: none; }
.sport-row .spr-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 0 2px 8px; font-size: .92rem; }
.sport-row .spr-top small { color: var(--muted); font-size: .8rem; text-align: right; }
.sport-row .spr-btns { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.sport-row .spr-btns button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 58px; padding: 6px 2px; font: inherit; font-size: .76rem;
  font-weight: 700; color: var(--fg); background: var(--chip, #fff); border: 1px solid var(--line); border-radius: 12px; cursor: pointer; }
.sport-row .spr-btns button[aria-pressed="true"] { background: var(--forest, #15211a); border-color: var(--forest, #15211a); color: #fff; }
.sport-row .spr-btns span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.sport-row .spr-bar { height: 3px; margin: 8px 2px 0; border-radius: 2px; background: var(--line); overflow: hidden; }
.sport-row .spr-bar i { display: block; height: 100%; width: 100%; background: #2f8a3e; transform-origin: left; transition: transform .25s linear; }
.sport-row .spr-off { display: block; margin: 6px 2px 0 auto; padding: 4px 0; font: inherit; font-size: .8rem; font-weight: 600; color: var(--accent-ink, #2f6b3e);
  background: none; border: 0; text-decoration: underline; cursor: pointer; }
.sport-row .spr-note { margin: 2px; font-size: .88rem; }
@media (prefers-reduced-motion: reduce) { .sport-row, .sport-row .spr-bar i { transition: none; } }
@media (max-width: 760px) and (max-height: 700px) {
  .sport-menu { gap: 4px; padding: 6px; }
  .map-tools .sport-menu button { min-height: 40px; padding: 6px 12px; }
}
body.sport-alt .panel .modes, body.sport-alt .panel .pane, body.sport-alt #boxBtn, body.sport-alt .box-row-btns, body.sport-alt .tap-hint, body.sport-alt #boxRes,
body.sport-alt #status, body.sport-alt #debug, body.sport-alt #list, body.sport-alt #detail, body.sport-alt #allBtn,
body.sport-alt details.legend, body.sport-alt #searchArea { display: none !important; }
body:not(.sport-ski) #avyBtn, body:not(.sport-ski) #skiPane { display: none !important; }
html body #skNow.sk-now-day:not([hidden])::before, html body #peekToday:has(.sk-nb-day):not([hidden])::before { content: none !important; }
/* The full Avalanche card sits at the top of the pane, so its one-line summary isn't shown there too (alex 2026-12-12:
   "we see avalache twice", picked the full card at the top). It is still filled: the map's peek line on phones copies it. */
html body #skiPane #skNow { display: none !important; }
#skiPane { display: flex; flex-direction: column; gap: 12px; font-size: .9rem; }
#skiPane .sk-hint { color: var(--muted); margin: 0; font-size: .85rem; }
#skiPane .sk-hint.sk-up { margin: 4px 0 2px; line-height: 1.35; }
.sk-ates .sk-est { font-weight: 500; opacity: .85; font-size: .9em; }
#skiPane .sk-views { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
#skiPane .sk-view { font: inherit; font-size: .8rem; font-weight: 700; padding: 8px 2px; border-radius: 12px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 1px; min-width: 0; }
#skiPane .sk-view .ic { font-size: 1.3rem; line-height: 1.2; }
#skiPane .sk-view small { font-weight: 500; font-size: .66rem; color: var(--muted); white-space: nowrap; }
#skiPane .sk-view[aria-pressed="true"] { background: #1f5fe0; border-color: #1f5fe0; color: #fff; }
#skiPane .sk-view[aria-pressed="true"] small { color: #fff; }
#skiPane .sk-acts { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
#skiPane .sk-act { font: inherit; font-size: .88rem; font-weight: 700; padding: 10px 8px; border-radius: 12px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
#skiPane #skSaveBtn { display: none; }
/* Simple at first (alex 2026-11-11, "over information for just opening the app"): Record a tour has its home on the map
   (computer) and in the Track tab (phones); the lists across Canada are one row of small buttons, not 3-4 big ones. */
#skiPane #skRecBtn { display: none !important; }
#skiPane .sk-explore { display: flex; flex-wrap: wrap; gap: 6px; }
#skiPane .sk-explore:not(:has(> :not([hidden]))) { display: none !important; }
#skiPane .sk-explore > button { width: auto !important; min-height: 34px !important; margin: 0 !important; padding: 6px 12px !important; border-radius: 999px !important; font-size: .82rem !important; font-weight: 600 !important; text-align: center !important; }
#skiPane .sk-explore > button::after { content: none !important; }
#skiPane .sk-explore > .sa-open { order: 1 !important; } #skiPane .sk-explore > .hc-open { order: 2 !important; } #skiPane .sk-explore > .sc-open { order: 3 !important; } #skiPane .sk-explore > .fr-open { order: 4 !important; }
#skiPane details.av-wxd > summary { cursor: pointer; font-weight: 700; font-size: .86rem; margin: 6px 0 2px; }
#skiPane .av-wxold { display: block; color: var(--muted); font-weight: 400; font-size: .76rem; }
#skiPane .av-wxn { display: inline-block; min-width: 18px; padding: 0 5px; margin-left: 6px; border-radius: 9px; background: #495057; color: #fff; font-size: .72rem; text-align: center; }
#skiPane details.sk-est-why > summary { cursor: pointer; font-weight: 700; margin-top: 6px; }
#skiPane details.sk-est-why > p { margin: 4px 0 0; }
@media (max-width: 760px) {
  #skiPane .sk-acts { grid-template-columns: repeat(3, 1fr); }
  #skiPane .sk-act { font-size: .8rem; padding: 10px 4px; }
  #skiPane #skSaveBtn { display: block; }
}
#skiPane .sk-act[aria-pressed="true"] { background: #1f5fe0; border-color: #1f5fe0; color: #fff; }
#skiPane .sk-slopekey { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-size: .78rem; }
#skiPane .sk-slopekey i { display: inline-block; width: 14px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; opacity: .8; }
#skiPane .sk-plan p { margin: 0; font-size: .85rem; }
.sk-planning, .sk-planning .leaflet-interactive { cursor: crosshair !important; }
.sk-planning .leaflet-tooltip { display: none; }   /* a tap while planning is a point, not a name popping up */
/* A tour on the map: the other names and pins smaller and fainter (routeFocus) */
body.sk-route-focus :is(.sc-pin:not(.on), .sc-gate, .sc-resort, .leaflet-tooltip.fr-name) { font-size: 7.5px !important; padding: 0 4px !important; opacity: .75; }
body.sk-route-focus :is(.wc-gl, .hc-pin, .sk-pin.park) { transform: scale(.75); opacity: .75; }
.sk-planbar { position: absolute; z-index: 1001; left: 50%; top: 12px; transform: translateX(-50%); display: flex; flex-wrap: wrap; gap: 8px 10px; align-items: center; width: max-content; max-width: calc(100% - 24px); box-sizing: border-box;
  background: var(--panel); color: var(--fg); border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 6px 18px rgba(0,0,0,.2); padding: 8px 8px 8px 12px; font-size: .88rem; }
.sk-planbar .pb-msg { display: flex; align-items: center; gap: 9px; flex: 1 1 auto; min-width: 0; line-height: 1.25; }
.sk-planbar .pb-msg small { display: block; color: var(--muted); font-size: .76rem; font-weight: 400; margin-top: 1px; }
.sk-planbar .pb-dot { flex: none; width: 12px; height: 12px; border-radius: 50%; background: #1f5fe0; box-shadow: 0 0 0 0 #1f5fe088; animation: pbPulse 1.6s ease-out infinite; }
.sk-planbar .pb-dot.busy { background: none; border: 2px solid #1c7ed6; border-right-color: transparent; width: 10px; height: 10px; animation: sksafespin .8s linear infinite; box-shadow: none; }
.sk-planbar .pb-dot.line { background: #ffd43b; box-shadow: 0 0 0 0 #fab00588; }
@keyframes pbPulse { 0% { box-shadow: 0 0 0 0 #1f5fe088; } 80%, 100% { box-shadow: 0 0 0 9px #1f5fe000; } }
.sk-planbar .pb-btns { display: flex; align-items: center; gap: 6px; margin-left: auto; }
.sk-planbar .pb-btns button { margin: 0; line-height: 1.2; }
.sk-planbar button { font: inherit; font-weight: 700; border: 1px solid var(--line); border-radius: 999px; background: var(--chip); color: var(--fg); padding: 7px 12px; cursor: pointer; white-space: nowrap; }
.sk-planbar button:disabled { opacity: .45; cursor: default; }
.sk-planbar .pb-ask { flex: 1 1 100%; display: flex; gap: 6px; margin: 0; }
.sk-planbar .pb-ask input { flex: 1; min-width: 0; font: inherit; font-size: 16px; padding: 7px 12px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel); color: var(--fg); }
.sk-planbar button.go { background: #1f5fe0; border-color: #1f5fe0; color: #fff; }
@media (max-width: 999px) { .sk-planbar { top: calc(env(safe-area-inset-top, 0px) + 70px); width: calc(100% - 24px); } .sk-planbar .pb-msg { flex-basis: 100%; } }
#skiPane .sk-row { display: flex; flex-wrap: wrap; gap: 6px; }
#skiPane .sk-lowlink { background: none; border: 0; padding: 4px 0; min-height: 32px; font: inherit; font-size: .9rem; color: var(--accent, #1d5fbf); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
#skiPane .sk-tourrow { display: flex; flex-direction: column; gap: 6px; }
#skiPane .sk-tourrow .btn, #skiPane .sk-tourname .btn, #skiPane .sk-tourscard .sk-row .btn { font-size: .9rem; padding: 9px 14px; min-height: 40px; }
#skiPane .sk-tour-ok { color: var(--accent); font-weight: 700; }
#skiPane .sk-planx { min-width: 44px; min-height: 44px; margin: -12px -12px -12px 6px; }
#skiPane .sk-tour-ok .linkish { font: inherit; font-weight: 600; color: var(--fg); background: none; border: 0; padding: 4px 6px; text-decoration: underline; cursor: pointer; }
#skiPane .sk-tourrow .sk-row { align-items: center; }
#skiPane .sk-tourrow .sk-row .btn { flex: 1 1 auto; }
#skiPane .sk-tourname { display: flex; flex-direction: column; gap: 6px; }
#skiPane .sk-tourname label { font-size: .82rem; font-weight: 700; }
#skiPane .sk-tourname input { font: inherit; font-size: 16px; padding: 9px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--panel); color: var(--fg); min-width: 0; }
#skiPane .sk-tours-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
#skiPane .sk-tours-h .btn { padding: 4px 10px; }
#skiPane .sk-tours { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
#skiPane .sk-tours li { display: flex; align-items: stretch; border-top: 1px solid var(--line); }
#skiPane .sk-tour-open { flex: 1; min-width: 0; text-align: left; font: inherit; background: none; border: 0; color: var(--fg); padding: 10px 2px; cursor: pointer; display: flex; flex-direction: column; gap: 2px; }
#skiPane .sk-tour-open b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#skiPane .sk-tour-open small { color: var(--muted); font-size: .78rem; }
#skiPane .sk-tour-del { font: inherit; background: none; border: 0; color: var(--muted); padding: 0 12px; min-width: 44px; cursor: pointer; }
#skiPane .sk-row .btn { font-size: .82rem; padding: 6px 10px; }
/* The Less exposed way in sky blue, on the tour card and the planning bar (alex 2026-12-29: "To make it pop a bit").
   Never green, yellow, orange or red: those read as avalanche danger ratings. */
:root { --lx: #0b62a8; --lx-soft: rgba(11, 98, 168, .1); --lx-fg: #fff; }
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { --lx: #7cc4ff; --lx-soft: rgba(124, 196, 255, .13); --lx-fg: #0c1a16; } }
:root[data-theme="dark"] { --lx: #7cc4ff; --lx-soft: rgba(124, 196, 255, .13); --lx-fg: #0c1a16; }
#skiPane .sk-row .sk-safebtn { flex: 1 1 100%; display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; font-size: .95rem; font-weight: 700; border: 1.5px solid var(--lx); background: var(--lx-soft); color: var(--lx); }
#skiPane .sk-row .sk-safebtn[aria-pressed="true"] { background: var(--lx); color: var(--lx-fg); }
#skiPane .sk-warn { background: #fff0e0; color: #7a3b00; border-radius: 8px; padding: 6px 8px; font-size: .82rem; }
#skiPane .sk-est { margin: 0 0 10px; line-height: 1.4; }
#skiPane .sk-est-src { display: block; margin-top: 4px; font-size: .78rem; }
#skiPane .sk-est-dg { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; margin-top: 6px; font-weight: 600; }
#skiPane .sk-est-b { display: inline-flex; align-items: center; gap: 4px; }
#skiPane .sk-warn .sk-dg { background: #fff; border-color: #e3b98c; color: #5c2c00; }   /* was light text on the peach box (alex's recording 2026-11-05) */
#skiPane .sk-spark { display: flex; align-items: flex-end; gap: 3px; height: 44px; }
#skiPane .sk-spark span { flex: 1; background: #74c0fc; border-radius: 2px 2px 0 0; min-height: 1px; position: relative; }
#skiPane .sk-spark span:last-child { background: #1f5fe0; }
#skiPane div.sk-days { display: flex; gap: 3px; font-size: .66rem; color: var(--muted); }   /* the day letters under a snow station's bars; the weather tables are table.sk-days */
#skiPane div.sk-days span { flex: 1; text-align: center; }
.sk-snow { display: inline-block; transform: translate(-50%, -100%); white-space: nowrap; font: 700 11px/1 system-ui, sans-serif; color: #fff; background: #0b7285; border: 2px solid #fff; border-radius: 10px; padding: 3px 6px; box-shadow: 0 1px 3px #0006; }
.sk-snow.on { outline: 3px solid #ffe14d; }
.tf-grip { flex: none; width: 34px; height: 34px; padding: 0; border: 0; background: none; color: var(--muted); display: grid; place-items: center; cursor: grab; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.tf-grip svg { width: 18px; height: 18px; pointer-events: none; }
.tf-dragging { position: relative; z-index: 3; background: var(--panel, #fff); border-radius: 10px; box-shadow: 0 6px 18px rgba(0,0,0,.22); }
.tf-dragging .tf-grip { cursor: grabbing; color: var(--fg); }
.sk-snow.none { background: #6b7787; }
.sk-safe-pt { position: absolute; transform: translate(-50%, -50%); background: #1a1a1a; color: #fff; font: 800 11px/1 system-ui, sans-serif; padding: 4px 7px; border-radius: 999px; border: 2px solid #fff; box-shadow: 0 1px 3px #0006; white-space: nowrap; }
.sk-safe-pt.gl { position: static; transform: none; }
.sk-safe-pt.drag { font-size: 12px; padding: 7px 10px; border-width: 2.5px; cursor: grab; touch-action: none; pointer-events: auto; }
.sk-safe-pt.drag:active { cursor: grabbing; }
.sk-safe-pt.first { background: #1c7ed6; }
.sk-safe-pt.new { animation: skPtPop .5s ease-out; }
@keyframes skPtPop { 0% { scale: .3; } 60% { scale: 1.25; } 100% { scale: 1; } }
#skiPane .sk-safe { display: flex; flex-direction: column; gap: 14px; border: 1px solid var(--line); border-radius: 14px; padding: 14px; background: var(--panel); }
#skiPane .sk-safe h4 { margin: 0; font-size: 1rem; font-weight: 700; letter-spacing: -.01em; }
#skiPane .sk-sec { display: flex; flex-direction: column; gap: 8px; }
#skiPane .sk-sec + .sk-sec { border-top: 1px solid var(--line); padding-top: 14px; }
#skiPane details.sk-fold > summary { list-style: none; display: flex; align-items: center; gap: 8px; cursor: pointer; }
#skiPane details.sk-fold > summary::-webkit-details-marker { display: none; }
#skiPane details.sk-fold > summary span { margin-left: auto; font-size: .76rem; font-weight: 600; color: color-mix(in srgb, var(--c) 70%, var(--fg)); }
#skiPane details.sk-fold > summary::after { content: ""; width: 7px; height: 7px; border-right: 2px solid var(--muted); border-bottom: 2px solid var(--muted); transform: rotate(45deg); margin: 0 4px 3px 2px; transition: transform .15s; }
#skiPane details.sk-fold[open] > summary::after { transform: rotate(-135deg); margin-bottom: -3px; }
#skiPane details.sk-fold[open] > summary { margin-bottom: 2px; }
#skiPane .sk-lbl { font-size: .68rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin: 0; }
#skiPane .ss-names { margin: 0; font-size: .78rem; color: var(--muted); line-height: 1.45; }
#skiPane .ss-names span { color: var(--fg); font-weight: 600; }
#skiPane ol.ss-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; font-size: .85rem; line-height: 1.3; }
#skiPane ol.ss-list li { position: relative; display: grid; grid-template-columns: 24px 1fr auto; gap: 0 10px; align-items: center; padding: 4px 0; cursor: pointer; }
#skiPane ol.ss-list li::before { content: ""; position: absolute; left: 11px; top: 0; bottom: 0; width: 2px; background: var(--line); }
#skiPane ol.ss-list li:first-child::before { top: 50%; }
#skiPane ol.ss-list li:last-child::before { bottom: 50%; }
#skiPane ol.ss-list li.ss-pt { align-items: center; }
#skiPane ol.ss-list .ss-ic { position: relative; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--panel); color: var(--muted); box-shadow: inset 0 0 0 1.5px var(--line); }
#skiPane ol.ss-list .ss-ic svg { width: 13px; height: 13px; }
#skiPane ol.ss-list li.hz .ss-ic { color: var(--c); box-shadow: inset 0 0 0 1.5px var(--c); }
#skiPane ol.ss-list .ss-pin { position: relative; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: #1f5fe0; color: #fff; font: 700 11px/1 system-ui, sans-serif; box-shadow: 0 0 0 3px var(--panel); }
#skiPane ol.ss-list .ss-pin.end { background: #1a1a1a; }
#skiPane ol.ss-list .ss-pin svg { width: 11px; height: 11px; }
#skiPane ol.ss-list .ss-mv { display: flex; gap: 4px; }
#skiPane ol.ss-list .ss-mv button { width: 28px; height: 28px; padding: 0; border-radius: 8px; border: 1px solid var(--line); background: var(--panel); color: var(--muted); display: grid; place-items: center; cursor: pointer; }
#skiPane ol.ss-list .ss-mv button svg { width: 13px; height: 13px; }
#skiPane ol.ss-list .ss-mv button:active { background: var(--line); }
#skiPane ol.ss-list .ss-mv button.ss-del { margin-left: 4px; }
#skiPane ol.ss-list .ss-mv .tf-grip { width: 32px; height: 30px; margin-right: -4px; }
#skiPane .ss-add { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; min-height: 44px; margin: 8px 0 0; font: inherit; font-weight: 700; font-size: .92rem; border-radius: 12px; border: 1.5px dashed color-mix(in srgb, var(--accent) 55%, transparent); background: none; color: var(--accent); cursor: pointer; }
#skiPane .ss-add span { font-size: 1.1rem; line-height: 1; }
#skiPane ol.ss-list .ss-mv button.ss-del:hover { color: var(--err, #c0392b); border-color: currentColor; }
#skiPane ol.ss-list .ss-t { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
#skiPane ol.ss-list .ss-t b { font-weight: 600; }
#skiPane ol.ss-list .ss-t small { color: color-mix(in srgb, var(--fg) 82%, transparent); font-size: .82rem; }
#skiPane ol.ss-list .ss-m { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; white-space: nowrap; }
#skiPane ol.ss-list .ss-m small { display: inline; margin-left: 6px; color: color-mix(in srgb, var(--fg) 82%, transparent); font-size: .8rem; font-weight: 500; }
#skiPane ol.ss-list .ss-hz { align-self: flex-start; display: inline-flex; align-items: center; gap: 5px; margin-top: 2px; padding: 2px 7px 2px 3px; border-radius: 6px; font-size: .72rem; font-weight: 600; color: var(--fg); background: color-mix(in srgb, var(--c) 12%, var(--panel)); }
#skiPane ol.ss-list .ss-hz i { font-style: normal; min-width: 15px; height: 15px; padding: 0 3px; box-sizing: border-box; border-radius: 4px; display: inline-grid; place-items: center; background: var(--c); color: #fff; font-size: .66rem; font-weight: 800; }
.sk-safe-n { width: 18px; height: 18px; border-radius: 50%; color: #fff; font: 800 11px/18px system-ui, sans-serif; text-align: center; border: 2px solid #fff; box-shadow: 0 1px 3px #0006; box-sizing: content-box; }
#skiPane .sk-mode { border: 1px solid var(--line); border-left: 4px solid var(--c); border-radius: 10px; padding: 9px 11px; display: flex; flex-direction: column; gap: 3px; }
#skiPane .sk-mode-h { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
#skiPane .sk-mode-h b { font-size: .95rem; }
#skiPane .sk-mode-h span { font-size: .72rem; font-weight: 600; color: color-mix(in srgb, var(--c) 70%, var(--fg)); }
#skiPane .sk-mode p { margin: 0; font-size: .8rem; line-height: 1.4; color: var(--muted); }
#skiPane .sk-fc-g { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
#skiPane .sk-fc-g div { display: flex; flex-direction: column; gap: 4px; font-size: .7rem; color: var(--muted); font-weight: 600; }
#skiPane .sk-fc-g .av-chip { display: block; width: auto; min-width: 0; padding: 4px 6px; border-radius: 6px; font-size: .74rem; font-weight: 700; text-align: center; }
#skiPane .sk-fc-r { font-size: .74rem; color: var(--muted); margin: 0; line-height: 1.35; }
#skiPane .sk-safe-bar { display: flex; height: 8px; border-radius: 99px; overflow: hidden; background: var(--line); gap: 1px; }
#skiPane .sk-safe-bar i { display: block; height: 100%; }
#skiPane .sk-safe-key { display: flex; flex-direction: column; gap: 3px; font-size: .78rem; margin-bottom: 4px; }
#skiPane .sk-safe-key span { display: flex; align-items: center; gap: 6px; color: var(--muted); }
#skiPane .sk-safe-key span::before { content: ""; width: 8px; height: 8px; border-radius: 2px; background: var(--c); flex: none; }
#skiPane .sk-safe-key span b { margin-left: auto; white-space: nowrap; color: var(--fg); font-weight: 600; font-variant-numeric: tabular-nums; }
#skiPane ul.sk-safe-why, #skiPane ol.sk-safe-watch { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; font-size: .8rem; line-height: 1.4; }
#skiPane ul.sk-safe-why li { position: relative; padding-left: 14px; }
#skiPane ul.sk-safe-why li::before { content: ""; position: absolute; left: 2px; top: .55em; width: 5px; height: 5px; border-radius: 50%; background: var(--muted); }
#skiPane ol.sk-safe-watch li { display: grid; grid-template-columns: 22px 1fr; gap: 0 9px; cursor: pointer; padding: 8px 10px; border-radius: 10px; background: color-mix(in srgb, var(--c) 7%, var(--panel)); border: 1px solid color-mix(in srgb, var(--c) 25%, var(--line)); }
#skiPane ol.sk-safe-watch li i { font-style: normal; height: 20px; border-radius: 5px; display: grid; place-items: center; background: var(--c); color: #fff; font-size: .7rem; font-weight: 800; }
#skiPane .sk-safe-ok { margin: 0; font-size: .8rem; color: var(--muted); }
#skiPane .sk-safe-dis { font-size: .72rem; color: var(--muted); margin: 0; line-height: 1.45; border-top: 1px solid var(--line); padding-top: 12px; }
#skiPane .sk-safe-dis b { color: var(--fg); }
/* Safest way card: calm greys, one navy for hazards (alex 2026-11-04: "too much colour"; no danger colours, 2026-12-11) */
#skiPane .sk-safe { --hz: #1b3a8c; }
#skiPane ol.ss-list li.hz .ss-ic { color: var(--muted); box-shadow: inset 0 0 0 1.5px var(--line); }
#skiPane ol.ss-list .ss-pin, #skiPane ol.ss-list .ss-pin.end { background: var(--fg); color: var(--panel); }
#skiPane ol.ss-list .ss-hz { background: color-mix(in srgb, var(--fg) 6%, var(--panel)); }
#skiPane ol.ss-list .ss-hz i, #skiPane ol.sk-safe-watch li i { background: var(--hz); }
#skiPane .sk-mode { border-left: 1px solid var(--line); }
#skiPane details.sk-fold { display: block; }
#skiPane details.sk-fold > p.sk-lbl { margin-top: 18px; }
#skiPane details.sk-fold > * + * { margin-top: 10px; }
#skiPane details.sk-fold > .sk-fc-g, #skiPane details.sk-fold > .sk-safe-key { margin-top: 6px; }
#skiPane .sk-mode-h span, #skiPane details.sk-fold > summary span { color: var(--muted); }
#skiPane ol.sk-safe-watch li { background: transparent; border-color: var(--line); }
#skiPane .sk-dg { display: flex; align-items: center; gap: 6px; padding: 5px 8px; border: 1px solid var(--line); border-radius: 8px; color: var(--fg); font-size: .72rem; font-weight: 600; white-space: nowrap; padding: 5px 6px; gap: 5px; }
#skiPane .sk-dg i { width: 8px; height: 8px; border-radius: 50%; flex: none; }
#skiPane .sk-safe-wait { display: flex; align-items: center; gap: 8px; font-size: .84rem; color: var(--muted); }
#skiPane .sk-wbst { margin: 6px 0; padding: 6px 10px; border-radius: 8px; background: #f1f3f5; font-weight: 600; }
#skiPane .sk-wbst.open { background: #d3f9d8; color: #1b5e20; }
#skiPane .sk-wbst.experts { background: #fff3bf; color: #7a4f00; }
#skiPane .sk-wbst.closed { background: #ffe3e3; color: #a51111; }
#skiPane .sk-safe-wait::before { content: ""; width: 14px; height: 14px; border-radius: 50%; border: 2px solid #1c7ed6; border-right-color: transparent; animation: sksafespin .8s linear infinite; flex: none; }
@keyframes sksafespin { to { transform: rotate(360deg); } }
.sk-planbar button.safe { border-color: var(--lx); color: var(--lx); }
.sk-planbar button.safe[aria-pressed="true"] { background: var(--lx); color: var(--lx-fg); }
.sk-plan-pt { width: 12px; height: 12px; border-radius: 50%; background: #fff; border: 3px solid #e8590c; box-sizing: border-box; }
body:not(.sport-ski) .lm-ski { display: none !important; }
/* Skiing layers in the Layers menu: grouped rows with a colour icon and a switch, the same as Hunting's */
.layers-menu .lm-ski { display: flex; flex-direction: column; }
.lm-ski .sk-group { display: flex; align-items: center; gap: 6px; margin: 0; font-size: .66rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); padding-top: 8px; }
.lm-ski .sk-note { color: var(--muted); font-size: .74rem; margin: 4px 0 2px; }
.lm-ski .sk-layer, .map-tools .layers-menu .lm-ski .sk-slot button { display: grid; grid-template-columns: 22px 1fr auto; gap: 10px; align-items: center; padding: 6px 0; cursor: pointer;
  font: inherit; color: var(--fg); background: none; border: 0; border-radius: 0; min-height: 0; width: 100%; text-align: left; box-shadow: none; }
.lm-ski .sk-layer b, .lm-ski .sk-slot button b { display: block; font-size: .86rem; }
.lm-ski .sk-layer small { display: block; color: var(--muted); font-size: .74rem; line-height: 1.25; font-weight: 400; }
.lm-ski .sk-lic { width: 22px; height: 22px; border-radius: 6px; box-sizing: border-box; display: grid; place-items: center; font-size: 12px; line-height: 1; color: #fff; }
.lm-ski .sk-sw, .map-tools .layers-menu .lm-ski .sk-slot button::after { appearance: none; -webkit-appearance: none; width: 40px; height: 24px; border-radius: 999px; margin: 0; flex: none; cursor: pointer; transition: background .15s;
  background: radial-gradient(circle at 12px 50%, #fff 8.5px, transparent 9.5px), var(--sw-off, var(--line)); box-shadow: none; }
.map-tools .layers-menu .lm-ski .sk-slot button::after { content: ""; padding: 0; }
.lm-ski .sk-sw:checked, .map-tools .layers-menu .lm-ski .sk-slot button[aria-pressed="true"]::after { background: radial-gradient(circle at 28px 50%, #fff 8.5px, transparent 9.5px), #2f8a3e; }   /* every Layers switch is the same green in every sport (alex 2026-11-26) */
.lm-ski .sk-sw:focus-visible, .lm-ski .sk-slot button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
#skiPane .sk-sw { width: 18px; height: 4px; border-radius: 2px; flex: none; display: inline-block; }
#skiPane .sk-dot { width: 10px; height: 10px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px #0003; flex: none; display: inline-block; }
#skiPane .sk-listwrap[hidden] { display: none; }
#skiPane .sk-listwrap { display: flex; flex-direction: column; gap: 8px; }
#skiPane .sk-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; background: var(--chip); padding: 4px; border-radius: 12px; }
#skiPane .sk-tabs[hidden] { display: none; }
#skiPane .sk-tabs button { font: inherit; font-size: .88rem; font-weight: 700; padding: 7px 8px; border: 0; border-radius: 9px; background: none; color: var(--muted); cursor: pointer; }
#skiPane .sk-tabs button b { font-weight: 600; font-size: .78rem; margin-left: 2px; opacity: .8; }
#skiPane .sk-tabs button[aria-selected="true"] { background: var(--panel); color: var(--fg); box-shadow: 0 1px 3px #0002; }
#skiPane .sk-find { font: inherit; font-size: .9rem; flex: 1; min-width: 0; width: 100%; box-sizing: border-box; padding: 9px 12px 9px 34px; border: 1px solid var(--line); border-radius: 12px; color: var(--fg);
  background: var(--panel) no-repeat 11px 50% / 16px url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2.4' stroke-linecap='round'%3E%3Ccircle cx='10.5' cy='10.5' r='6.5'/%3E%3Cpath d='m15.5 15.5 5 5'/%3E%3C/svg%3E"); }
#skiPane .sk-findform { margin: 0; }
#skiPane .sk-count { margin: 0; color: var(--muted); font-size: .78rem; }
#skiPane .sk-count:empty { display: none; }
#skiPane ul.sk-list { list-style: none; margin: 0 -4px; padding: 0; display: flex; flex-direction: column; }
#skiPane .sk-list li + li { border-top: 1px solid var(--line); }
#skiPane .sk-list li button { all: unset; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 10px; padding: 9px 8px; border-radius: 10px; cursor: pointer; }
#skiPane .sk-list li button:hover, #skiPane .sk-list li button[aria-current="true"] { background: var(--chip); }
#skiPane .sk-list li button:focus-visible { outline: 2px solid #1f5fe0; outline-offset: -2px; }
#skiPane .sk-ic { width: 24px; flex: none; display: grid; place-items: center; }
#skiPane .sk-ic .sk-sw { width: 22px; height: 5px; }
#skiPane .sk-ic .sk-pin { width: 22px; height: 22px; font-size: 11px; }
#skiPane .sk-ic .sk-dot { width: 13px; height: 13px; }
#skiPane .sk-tx { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
#skiPane .sk-list .nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; font-size: .92rem; }
#skiPane .sk-list .sub:empty { display: none; }
#skiPane .sk-list .sub { color: var(--muted); font-size: .76rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#skiPane .sk-away { flex: none; text-align: right; font-size: .82rem; font-weight: 700; display: flex; flex-direction: column; line-height: 1.15; }
#skiPane .sk-away small { font-size: .66rem; font-weight: 500; color: var(--muted); }
#skiPane .sk-diff { color: var(--c); font-weight: 700; }
#skiPane .sk-diff i { font-style: normal; font-size: .7em; margin-right: 3px; vertical-align: 1px; }
#skiPane .sk-empty { color: var(--muted); font-size: .85rem; padding: 10px 4px; }
#skiPane .sk-showmore { display: flex; align-items: center; gap: 10px; padding: 8px 0 4px; color: var(--muted); font-size: .8rem; }
#skiPane li.sk-showmore .sk-more-btn { min-height: 44px; padding: 8px 16px; }
#skiPane p.sk-fine { color: var(--muted); font-size: .8rem; line-height: 1.45; margin: 12px 2px 0; }
#skiPane .sk-card { border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; background: var(--panel); display: flex; flex-direction: column; gap: 6px; }
#skiPane .sk-card h3 { margin: 0; font-size: 1rem; }
#skiPane .sk-card dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; font-size: .82rem; }
#skiPane .sk-card dt { color: var(--muted); }
#skiPane .sk-card dd { margin: 0; overflow-wrap: anywhere; }
#skiPane .sk-x { float: right; font: inherit; border: 0; background: none; color: var(--muted); cursor: pointer; font-size: 1rem; }
#skiPane .av-days { display: flex; gap: 4px; flex-wrap: wrap; }
#skiPane .av-days button { font: inherit; font-size: .8rem; font-weight: 600; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; }
#skiPane .av-days button[aria-pressed="true"] { background: var(--fg); color: var(--panel); border-color: var(--fg); }
#skiPane .av-chip { font-weight: 700; font-size: .78rem; padding: 2px 8px; border-radius: 6px; text-align: center; min-width: 108px; }
#skiPane .sk-stripe { margin: 2px 0 8px; line-height: 1.6; }
#skiPane .sk-stripe .av-chip { min-width: 0; display: inline-block; }
#skiPane .av-prob { display: grid; grid-template-columns: 74px 1fr; gap: 10px; align-items: start; border-top: 1px solid var(--line); padding-top: 8px; }
#skiPane .av-prob b { display: block; }
#skiPane .av-prob p, #skiPane .av-card p { margin: 2px 0; font-size: .82rem; }
#skiPane .av-card { gap: 8px; }
#skiPane .av-top { display: flex; flex-direction: column; gap: 1px; }
#skiPane .av-top h3 { font-size: .95rem; }
#skiPane .av-where { color: var(--muted); font-size: .78rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#skiPane .av-line { margin: 0; font-size: .85rem; }
#skiPane .av-bands { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; }
#skiPane .av-band { background: var(--c); color: var(--t); border-radius: 8px; padding: 6px 4px; text-align: center; display: flex; flex-direction: column; gap: 1px; min-width: 0; }
#skiPane .av-band b { font-size: .8rem; line-height: 1.15; overflow-wrap: break-word; hyphens: auto; }
#skiPane .av-band span { font-size: .66rem; opacity: .85; white-space: nowrap; }
#skiPane .av-foot { display: flex; flex-wrap: wrap; gap: 5px; }
#skiPane .av-pill { font: inherit; font-size: .76rem; font-weight: 700; padding: 5px 10px; white-space: nowrap; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; text-decoration: none; }
#skiPane .av-sw { display: inline-block; width: 14px; height: 9px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; background: linear-gradient(90deg, #52ba4a, #fff300, #f79218, #ef1c29); }
#skiPane .av-pill[aria-pressed="true"] { background: #f79218; border-color: #f79218; color: #1a1a1a; }
#skiPane .av-card > details > summary { font-size: .82rem; color: var(--muted); }
/* The bulletin's problems, notes and riders' reports (alex 2026-11-26: small grey text was easy to miss, "make that more
   tape a l'oeil"): a dark, full-width button with a warning line icon, the number of problems and an arrow. Its dark
   blue-grey is the problem roses' colour, not a danger colour. */
#skiPane #avMore > summary { list-style: none; display: flex; align-items: center; gap: 8px; margin: 10px 0 6px; padding: 11px 12px; border-radius: 12px; background: #2a3b4c; color: #fff; font-size: .92rem; font-weight: 700; line-height: 1.25; box-shadow: 0 1px 3px #0003; }
#skiPane #avMore > summary::-webkit-details-marker { display: none; }
#skiPane #avMore > summary .tf-line { flex: none; }
#skiPane #avMore > summary .av-mt { flex: 1; min-width: 0; }
#skiPane #avMore > summary .av-mn { flex: none; white-space: nowrap; padding: 2px 8px; border-radius: 10px; background: #fff; color: #2a3b4c; font-size: .78rem; text-align: center; }
#skiPane #avMore > summary::after { content: ""; flex: none; width: 8px; height: 8px; border-right: 2px solid #fff; border-bottom: 2px solid #fff; transform: rotate(45deg); margin: 0 3px 4px 2px; transition: transform .15s; }
#skiPane #avMore[open] > summary::after { transform: rotate(-135deg); margin-bottom: -3px; }
#skiPane #avMore > summary:hover { background: #33495e; }
#skiPane #avMore > summary:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
#skiPane .av-warn { background: #fff3cd; color: #5c4400; border-radius: 8px; padding: 6px 8px; font-size: .82rem; font-weight: 600; }
#skiPane .av-card h5 { margin: 12px 0 2px; font-size: .85rem; }
#skiPane .av-adv { margin: 4px 0 6px; padding-left: 18px; font-size: .82rem; }
#skiPane .av-adv li { margin: 2px 0; }
#skiPane .av-card > h5 { margin: 4px 0 -6px; }   /* (the card itself spaces its parts) */
#skiPane .av-card > .av-adv { margin: 0; }
#skiPane .av-legend { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 3px 10px; font-size: .8rem; }
#skiPane .av-legend i.av-dk { margin-left: -6px; }
#skiPane .av-legend i { display: inline-block; width: 14px; height: 10px; border-radius: 2px; margin-right: 6px; vertical-align: -1px; border: 1px solid #0002; }
#skiPane details summary { cursor: pointer; font-weight: 600; font-size: .85rem; }
#skiPane details p { white-space: pre-line; }
/* Skiing's pins in the app's one pin look (line-icons.js tfPin, alex 2026-12-02): a rounded square, white edge, white line icon. */
.sk-pin { box-sizing: border-box; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; border: 2px solid #fff; box-shadow: 0 1px 4px #0008; color: #fff; font-size: 13px; line-height: 1; cursor: pointer; }
.sk-pin > svg { width: 15px; height: 15px; }
.sk-pin.on { border-color: #ffe14d; box-shadow: 0 0 0 3px #ffe14d, 0 1px 4px #0008; }
/* Hut pins (zoomed in): a brown house above the spot, drawn over webcams so a hut with a camera beside it still shows. */
.sk-hutpin { position: relative; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; background: #7a2e10; border: 2px solid #fff; box-shadow: 0 1px 4px #0008; cursor: pointer; box-sizing: border-box; }
.sk-hutpin:after { content: ""; position: absolute; left: 50%; bottom: -7px; margin-left: -5px; border: 5px solid transparent; border-top: 6px solid #fff; border-bottom: 0; }
.sk-hutpin svg { width: 16px; height: 16px; fill: #fff; }
.sk-hutpin.book b { position: absolute; top: -8px; right: -10px; padding: 0 4px; border-radius: 7px; background: #0b7a3e; color: #fff; font: 800 9px/14px system-ui, sans-serif; border: 1.5px solid #fff; }
.sk-hutpin.on { box-shadow: 0 0 0 3px #ffe14d, 0 1px 4px #0008; }
.sk-hutgl { z-index: 3; }
.sk-plangl { z-index: 5; }
.sk-way { position: absolute; transform: translate(-50%, -50%); background: var(--c); color: #fff; font: 800 13px/1 system-ui, sans-serif; padding: 9px 12px; border-radius: 999px; border: 2px solid #fff; box-shadow: 0 1px 4px #0008; white-space: nowrap; cursor: pointer; }
.sk-way.gl { position: static; transform: none; }
.sk-ways { display: flex; flex-direction: column; gap: 8px; margin: 8px 0; }
.sk-way-btn { display: block; width: 100%; text-align: left; white-space: normal; border: 2px solid var(--c) !important; }
.sk-way-btn b { color: var(--c); }
.sk-way-btn small { display: block; }
div.sk-way-btn { box-sizing: border-box; padding: 9px 14px; border-radius: 12px; cursor: default; }
.sk-book { display: grid; gap: 4px; margin: 8px 0 4px; padding: 10px 12px; border-radius: 10px; background: #f6efe9; border: 1px solid #e3d3c6; color: #3b1d0d; }
.sk-hutphs { margin: 8px 0 2px; }
.sk-hutph { display: block; position: relative; width: 100%; padding: 0; border: 0; border-radius: 10px; overflow: hidden; background: var(--chip, #eee); cursor: zoom-in; }
.sk-hutph img { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
.sk-hutph-n { position: absolute; right: 8px; bottom: 8px; padding: 2px 8px; border-radius: 999px; background: rgba(0,0,0,.6); color: #fff; font-size: 13px; font-weight: 700; }
.sk-hutph-row { display: flex; gap: 6px; margin-top: 6px; overflow-x: auto; }
.sk-hutph-t { flex: 0 0 auto; padding: 0; border: 0; border-radius: 8px; overflow: hidden; background: var(--chip, #eee); }
.sk-hutph-t img { display: block; width: 72px; height: 54px; object-fit: cover; }
.sk-hutph-credit { margin: 4px 0 0; font-size: 11px; }
.sk-hutph-none { margin: 0; }
.sk-book.must { background: #fff4e0; border-color: #f0b85a; }
.sk-book b { font-size: 15px; }
.sk-book .sk-bookbtn { justify-self: start; margin-top: 2px; padding: 8px 16px; border-radius: 999px; background: #0b7a3e; color: #fff; font-weight: 700; text-decoration: none; }
.leaflet-tooltip.sk-hutname { background: none; border: 0; box-shadow: none; padding: 0; color: #7a2e10; font: 700 12px/1.2 system-ui, sans-serif; text-shadow: 0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff; }
.leaflet-tooltip.sk-hutname:before { display: none; }
.sk-pin.park { font-weight: 800; font-family: system-ui, sans-serif; }
body.sport-ski details.legend.sk-key { display: block !important; }
body:not(.sport-ski) details.legend.sk-key { display: none !important; }
.legend.sk-key .sk-kic { width: 34px; flex: none; display: flex; justify-content: center; }
.legend.sk-key .sk-kic i { width: 30px; }
.legend.sk-key .sk-kdot { width: 12px; height: 12px; border-radius: 50%; border: 2px solid #fff; box-shadow: 0 0 0 1px #0005; }
.legend.sk-key .sk-pin { width: 20px; height: 20px; border-radius: 6px; font-size: 10px; box-shadow: none; } .legend.sk-key .sk-pin > svg { width: 12px; height: 12px; }
.legend.sk-key .sk-snow { transform: none; font-size: 9px; padding: 2px 4px; }
#skiPane .sk-safe { font-size: .78rem; color: var(--muted); margin: 0; }
#skiPane .sb-club { border-top: 1px solid var(--line); padding-top: 8px; margin-top: 8px; display: flex; flex-direction: column; gap: 3px; font-size: .82rem; }
#skiPane .sb-club b { font-size: .9rem; }
#skiPane .sb-areas, #skiPane .sb-when { color: var(--muted); }
#skiPane .sb-z { display: grid; gap: 4px; background: var(--chip); border-radius: 8px; padding: 6px 8px; }
#skiPane .sb-z .sb-today { font-weight: 600; }
#skiPane .sb-z .sb-nums { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--muted); }
#skiPane .sb-z .sb-nums b { color: var(--fg); font-size: .82rem; }
#skiPane .sb-z details summary { cursor: pointer; }
#skiPane .sb-z table { width: 100%; border-collapse: collapse; margin: 4px 0 2px; font-size: .78rem; }
#skiPane .sb-z td { padding: 2px 8px 2px 0; border-top: 1px solid var(--line); vertical-align: top; }
#skiPane .sb-z td:nth-child(2) { white-space: nowrap; }
#skiPane .sb-buy { display: flex; flex-wrap: wrap; gap: 6px; }
#skiPane .sb-buy a { display: inline-flex; align-items: center; min-height: 32px; padding: 4px 10px; border-radius: 999px; border: 1px solid var(--line); font-weight: 600; text-decoration: none; }
#skiPane .sb-rep { white-space: pre-line; background: var(--chip); border-radius: 8px; padding: 6px 8px; max-height: 9em; overflow: auto; }
#skiPane .sb-links { display: flex; flex-wrap: wrap; gap: 4px 12px; }
#skiPane .sb-club.on { outline: 2px solid #ffe14d; outline-offset: 4px; border-radius: 4px; }
#skiPane .sk-sec { border-top: 1px solid var(--line); padding-top: 8px; display: flex; flex-direction: column; gap: 6px; font-size: .85rem; }
#skiPane .sk-sec h4 { margin: 0; font-size: .92rem; }
#skiPane .sk-sec h5 { margin: 4px 0 0; font-size: .85rem; }
#skiPane .sk-sec p { margin: 0; }
#skiPane .sk-note { color: var(--muted); font-size: .78rem; font-weight: 400; }
#skiPane .sk-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; text-align: center; }
#skiPane .sk-stats div { background: var(--chip); border-radius: 8px; padding: 5px 2px; display: flex; flex-direction: column; }
#skiPane .sk-stats b { font-size: .88rem; white-space: nowrap; }
#skiPane .sk-stats span { color: var(--muted); font-size: .72rem; }
#skiPane .sk-prof { width: 100%; height: auto; display: block; touch-action: none; cursor: crosshair; }
#skiPane .sk-prof .pf-fill { fill: #1f5fe0; opacity: .14; }
#skiPane .sk-prof .pf-line { fill: none; stroke: #1f5fe0; stroke-width: 2; stroke-linejoin: round; }
#skiPane .sk-prof .pf-steep { fill: none; stroke: #e8590c; stroke-width: 3; stroke-linecap: round; }
#skiPane .sk-prof .pf-band { stroke: var(--muted); stroke-dasharray: 3 3; stroke-width: 1; opacity: .7; }
#skiPane .sk-prof .pf-lbl { font-size: 9px; fill: var(--muted); }
#skiPane .sk-prof .pf-cur { stroke: #e8590c; stroke-width: 1.2; }
#skiPane .pf-read { font-size: .78rem; color: var(--muted); min-height: 1.2em; }
#skiPane table.sk-avt, #skiPane table.sk-wx { border-collapse: collapse; width: 100%; font-size: .8rem; }
#skiPane .sk-avt th, #skiPane .sk-avt td, #skiPane .sk-wx th, #skiPane .sk-wx td { padding: 3px 4px; text-align: left; vertical-align: middle; }
#skiPane .sk-wx th { font-weight: 600; color: var(--muted); font-size: .72rem; }
#skiPane .sk-wx tr > th:first-child, #skiPane .sk-avt tr > th:first-child { color: var(--fg); font-size: .8rem; white-space: nowrap; }
#skiPane .sk-wx td { white-space: nowrap; }
#skiPane .sk-avt .av-chip { min-width: 0; display: block; font-size: .72rem; padding: 2px 4px; white-space: nowrap; }
#skiPane .sk-avt th .sk-note { display: block; font-size: .7rem; }
#skiPane .sk-avt td + td { width: 28px; }
#skiPane .sk-avt tr.off, #skiPane .av-prob.off { opacity: .45; }
#skiPane .sk-pre { white-space: pre-line; }
#skiPane ul.sk-min { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
#skiPane ul.sk-min li { border-left: 3px solid var(--line); padding-left: 8px; }
#skiPane ul.sk-min li.av { border-left-color: #ef1c29; }
#skiPane .ab-photos { margin: 0; }
#skiPane .sk-light { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; color: var(--fg); }
#skiPane .sk-light i { width: 10px; height: 10px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 1px #0003; flex: none; }
#skiPane .sk-ates { display: inline-block; font-weight: 700; font-size: .72rem; line-height: 1.4; padding: 0 6px; border-radius: 5px; color: #fff; background: var(--c); box-shadow: 0 0 0 1px #fff3; }
#skiPane .sk-countrow { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
#skiPane .sk-sort { font: inherit; font-size: .76rem; font-weight: 700; border: 0; background: none; color: #1f5fe0; cursor: pointer; padding: 2px 0; white-space: nowrap; }
#skiPane .sk-sort[hidden] { display: none; }
#skiPane .sk-check { border-radius: 10px; padding: 8px 10px; background: color-mix(in srgb, var(--c) 16%, var(--panel)); border-left: 6px solid var(--c); display: flex; flex-direction: column; gap: 2px; }
#skiPane .sk-check b { font-size: 1.02rem; }
#skiPane ul.sk-checkdays, #skiPane ul.sk-signs, #skiPane ul.sk-why { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 3px; font-size: .82rem; }
#skiPane ul.sk-why li::before { content: "· "; color: var(--muted); }
#skiPane ul.sk-signs li { border-left: 4px solid #f2b705; padding: 1px 0 1px 8px; }
#skiPane ul.sk-signs li.hi { border-left-color: #e03131; }
#skiPane ul.sk-signs li.ok { border-left-color: #2f9e44; }
#skiPane ul.sk-signs li.info { border-left-color: #adb5bd; }   /* terrain facts: grey, never a green "all clear" */
#skiPane .sk-spot h4 { margin: 6px 0 2px; font-size: .92rem; }
#skiPane .sk-spot h5 { margin: 4px 0 0; font-size: .82rem; }
#skiPane .sk-spot .sk-stats .sk-spotslope { background: color-mix(in srgb, var(--c) 45%, var(--panel)); box-shadow: inset 0 -4px 0 var(--c); }
#skiPane .sk-spot .sk-stats.sk-spotg { grid-template-columns: minmax(0, .8fr) minmax(0, .8fr) minmax(0, 1.1fr) minmax(0, 1.3fr); gap: 5px; }
#skiPane .sk-spot .sk-stats div { min-width: 0; }
#skiPane .sk-spot .sk-stats b { overflow: hidden; text-overflow: ellipsis; }
#skiPane .sk-spot .sk-stats .sk-spotates { background: color-mix(in srgb, var(--c) 22%, var(--panel)); box-shadow: inset 0 -4px 0 var(--c), inset 0 0 0 1px color-mix(in srgb, var(--c) 45%, var(--muted)); }
#skiPane .sk-spot .sk-stats .sk-spotates b { color: var(--fg); font-size: .8rem; letter-spacing: -.01em; line-height: 1.35; }
#skiPane .sk-spotdays { display: grid; grid-template-columns: repeat(auto-fit, minmax(0, 1fr)); gap: 6px; text-align: center; font-size: .74rem; color: var(--muted); }
#skiPane .sk-spotdays div { display: flex; flex-direction: column; gap: 2px; }
#skiPane .sk-spotdays .av-chip { min-width: 0; font-size: .72rem; padding: 3px 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#skiPane .sk-stats.sk-stats3 { grid-template-columns: repeat(3, 1fr); }
#skiPane .sk-spot .sk-snowlbl { margin: 4px 0 0; font-size: .78rem; font-weight: 700; color: var(--muted); }
#skiPane .sk-daysx { overflow-x: auto; -webkit-overflow-scrolling: touch; }
#skiPane table.sk-days { color: var(--muted); border-collapse: collapse; width: 100%; font-size: .74rem; text-align: center; }
#skiPane .sk-days th, #skiPane .sk-days td { padding: 2px 1px; white-space: nowrap; line-height: 1.25; }
#skiPane .sk-days th { text-align: left; color: var(--muted); font-weight: 600; padding-right: 4px; }
#skiPane .sk-days tr:first-child td { font-size: .72rem; }
#skiPane .sk-days tr + tr td { border-top: 1px solid var(--line); }
#skiPane .sk-days small { color: var(--muted); font-size: .66rem; }
#skiPane .sk-days .sk-dsnow { display: inline-block; min-width: 1.8em; border-radius: 4px; padding: 0 2px; }
#skiPane .sk-days .sk-dvis { display: inline-block; padding: 0 3px; line-height: 1.1; vertical-align: middle; }
#skiPane .sk-days .sk-dvis svg { display: block; margin: 0 auto; }
#skiPane .sk-viskey { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; margin: 8px 0 4px; font-size: .72rem; line-height: 1.25; color: var(--muted); }
#skiPane .sk-viskey div { display: flex; align-items: center; gap: 6px; }
#skiPane .sk-viskey svg { flex: none; color: var(--fg); }
#skiPane .sk-viskey .sk-nb { white-space: nowrap; }
#skiPane .sk-viskey b { display: block; color: var(--fg); }
#skiPane .sk-spot .now-src { color: var(--muted); font-size: .74rem; white-space: nowrap; }
/* Snow amounts on the snow map's colours: dark numbers in both themes (alex 2026-12-28: a grey 2 on a grey box). */
#skiPane .sk-tint, #skiPane .sk-stats .sk-tint { background: var(--c); color: #10141a; }
#skiPane .sk-stats .sk-tint span { color: #10141a; }
#skiPane .sk-spot .sk-fold summary { cursor: pointer; font-weight: 700; font-size: .85rem; padding: 4px 0; }
html body #skiPane .sk-spot .sk-acts.sk-spotplan { order: 0; margin: 0; }
html body #skiPane .sk-spot .sk-acts.sk-spotplan { grid-template-columns: 1fr 1fr; }
#skiPane .sk-spot .sk-lxact { border: 1.5px solid var(--lx); background: var(--lx-soft); color: var(--lx); }   /* the same sky blue as the tour card's (alex 2026-12-29) */
#skiPane .sk-spot .sk-spotplan .sk-act:is([data-act=plan], [data-act=safe]:last-child) { grid-column: 1 / -1; }   /* right under the spot's name and any rule there (alex 2026-12-26): it was a full screen down */
#skiPane .sk-watch[aria-pressed="true"] { background: #1f5fe0; border-color: #1f5fe0; color: #fff; }
#skiPane .sk-keyrow { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-size: .78rem; }
#skiPane .sk-keyrow i { display: inline-block; width: 14px; height: 10px; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
/* Avalanche and terrain layers as picture tiles, 3 to a row (FATMAP's layer menu) */
.lm-ski .sk-tilegrid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 8px; padding: 6px 0 4px; }
.lm-ski .sk-tilegrid .sk-slot, .lm-ski .sk-tilegrid .sk-rows { display: contents; }
.lm-ski .sk-tile, .map-tools .layers-menu .lm-ski .sk-tilegrid .sk-slot button { position: relative; display: flex; flex-direction: column; align-items: stretch; gap: 4px; padding: 0; margin: 0;
  cursor: pointer; background: none; border: 0; border-radius: 0; font: inherit; color: var(--fg); min-height: 0; min-width: 0; width: auto; box-shadow: none; text-align: center; }
.lm-ski .sk-thumb, .map-tools .layers-menu .lm-ski .sk-tilegrid .sk-slot .sk-lic { position: relative; display: grid; place-items: center; width: 100%; height: auto; aspect-ratio: 1; border-radius: 12px;
  box-sizing: border-box; border: 2px solid var(--line); background-size: cover; background-position: center; font-size: 22px; color: #fff; text-shadow: 0 1px 3px #0008; }
.lm-ski .sk-tcap, .map-tools .layers-menu .lm-ski .sk-tilegrid .sk-slot button b { display: block; font-size: .74rem; font-weight: 700; line-height: 1.15; overflow-wrap: anywhere; }
.lm-ski .sk-tile .sk-sw { position: absolute; opacity: 0; width: 1px; height: 1px; pointer-events: none; }
.map-tools .layers-menu .lm-ski .sk-tilegrid .sk-slot button::after { display: none; }
.lm-ski .sk-tile:has(.sk-sw:checked) .sk-thumb, .map-tools .layers-menu .lm-ski .sk-tilegrid .sk-slot button[aria-pressed="true"] .sk-lic { border-color: #2f8a3e; box-shadow: 0 0 0 2px #2f8a3e; }
.lm-ski .sk-tile:has(.sk-sw:checked) .sk-thumb::after, .map-tools .layers-menu .lm-ski .sk-tilegrid .sk-slot button[aria-pressed="true"] .sk-lic::after { content: "✓"; position: absolute; top: 4px; right: 4px;
  width: 18px; height: 18px; border-radius: 50%; background: #28823a; color: #fff; font: 800 11px/18px system-ui, sans-serif; text-align: center; text-shadow: none; }
.lm-ski .sk-tile:has(.sk-sw:focus-visible) .sk-thumb { outline: 2px solid var(--accent); outline-offset: 2px; }
.lm-ski .sk-palrow { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: .76rem; color: var(--muted); padding: 2px 0 4px; }
.lm-ski .sk-palrow[hidden] { display: none; }
.map-tools .layers-menu .lm-ski .sk-palrow button { font: inherit; font-weight: 700; font-size: .76rem; padding: 4px 10px; min-height: 0; width: auto; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); box-shadow: none; cursor: pointer; }
.map-tools .layers-menu .lm-ski .sk-palrow button[aria-pressed="true"] { background: #1f5fe0; border-color: #1f5fe0; color: #fff; }
/* The colour key of the shaded layers, top left of the map, on the flat and the 3D map (FATMAP's key bar) */
.leaflet-control.sk-bars { display: flex; flex-direction: column; gap: 4px; margin-top: 6px; pointer-events: auto; }
.leaflet-control.sk-bars[hidden] { display: none; }
.sk-bar { all: unset; box-sizing: border-box; display: block; min-width: 188px; max-width: calc(100vw - 130px); cursor: pointer; border-radius: 8px; overflow: hidden; background: rgba(18, 26, 34, .82);
  box-shadow: 0 1px 4px #0005; color: #fff; font: 700 10px/1 system-ui, sans-serif; }
/* As wide as its words need (each label its own room, the title never cut), the keys under each other all one width */
.sk-bar .bt { display: block; padding: 3px 6px 2px; font-size: 9.5px; line-height: 1.2; letter-spacing: .04em; text-transform: uppercase; opacity: .85; }
.sk-bar .bc, .sk-bar .bl { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); }
.sk-bar .bc { height: 8px; }
.sk-bar .bl { padding: 2px 0 3px; }
.sk-bar .bl span { padding: 0 2px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 9.5px; }
.sk-bar:focus-visible { outline: 2px solid #ffe14d; }
/* A route's short card at the top of its details (FATMAP's route card) */
#skiPane .sk-rc { display: flex; flex-direction: column; gap: 8px; }
#skiPane .sk-rc-ph { display: block; width: 100%; aspect-ratio: 16 / 7; object-fit: cover; border-radius: 10px; background: var(--chip); }
#skiPane .sk-rc-ph[hidden] { display: none; }
#skiPane .sk-rc-tag { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-size: .82rem; }
#skiPane .sk-rc-word { font-weight: 800; color: var(--c); }
#skiPane .sk-rc-elev { display: flex; flex-direction: column; gap: 6px; }
#skiPane .sk-rc-elev .sk-stats b { font-variant-numeric: tabular-nums; }
#skiPane .sk-rc-elev .sk-prof { touch-action: pan-y; }
#skiPane .sk-rc-elev .sk-note { margin: 0; }
#skiPane .sk-rc-btns { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 6px; }
#skiPane .sk-rc-btns button { font: inherit; font-size: .78rem; font-weight: 700; padding: 8px 2px; border-radius: 12px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer;
  display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 0; }
#skiPane .sk-rc-btns button .ic { font-size: 1.1rem; line-height: 1.1; }
#skiPane .sk-rc-btns button.go { background: #1c9be6; border-color: #1c9be6; color: #fff; }
#skiPane .sk-rc-btns button[aria-pressed="true"] { background: #1f5fe0; border-color: #1f5fe0; color: #fff; }
#skiPane .sk-from { margin-top: 8px; padding: 10px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel); display: flex; flex-direction: column; gap: 8px; }
#skiPane .sk-from-h { margin: 0; font-weight: 700; font-size: .95rem; }
#skiPane .sk-from-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
#skiPane .sk-from-row button { font: inherit; font-size: .88rem; font-weight: 700; min-height: 44px; padding: 8px; border-radius: 12px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; }
#skiPane .sk-from .sk-note { margin: 0; }
#skiPane .sk-cond { display: flex; flex-direction: column; gap: 6px; }
#skiPane .sk-cond-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
#skiPane .sk-cond-head h4 { margin: 0; font-size: .92rem; }
#skiPane .sk-cond-days { display: flex; gap: 3px; }
#skiPane .sk-cond-days button { font: inherit; font-size: .74rem; font-weight: 700; padding: 4px 9px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); cursor: pointer; }
#skiPane .sk-cond-days button[aria-pressed="true"] { background: #1f5fe0; border-color: #1f5fe0; color: #fff; }
#skiPane .sk-cond-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
#skiPane .sk-ct { font: inherit; text-align: left; display: flex; flex-direction: column; gap: 1px; min-width: 0; padding: 7px 9px 8px; border-radius: 12px; cursor: pointer;
  border: 1px solid var(--line); border-top: 5px solid var(--c, var(--line)); background: color-mix(in srgb, var(--c, transparent) 12%, var(--panel)); color: var(--fg); }
#skiPane .sk-ct > small { font-size: .66rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
#skiPane .sk-ct > b { font-size: 1.02rem; line-height: 1.2; }
#skiPane .sk-ct > span { font-size: .76rem; line-height: 1.3; }
#skiPane .sk-ct > span.m { color: var(--muted); }
#skiPane .sk-ct .sk-strip { display: flex; gap: 1px; height: 7px; margin: 3px 0 1px; border-radius: 3px; overflow: hidden; }
#skiPane .sk-ct .sk-strip i { flex: 1; }
#skiPane .sk-cond-signs { display: flex; flex-wrap: wrap; gap: 4px; }
#skiPane .sk-cond-signs button { font: inherit; font-size: .74rem; font-weight: 700; padding: 3px 9px; border-radius: 999px; border: 1px solid #f2b705; background: color-mix(in srgb, #f2b705 15%, var(--panel)); color: var(--fg); cursor: pointer; }
#skiPane .sk-cond-signs button.hi { border-color: #e03131; background: color-mix(in srgb, #e03131 14%, var(--panel)); }
#skiPane .sk-cond .sk-note { margin: 0; }
#skiPane .sk-more-btn { font: inherit; font-size: .85rem; font-weight: 700; padding: 8px; border-radius: 10px; border: 1px dashed var(--line); background: none; color: #1f5fe0; cursor: pointer; }
.sk-fly { position: absolute; z-index: 1002; left: 50%; bottom: calc(18px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); display: flex; gap: 8px; align-items: center;
  background: rgba(18, 26, 34, .88); color: #fff; border-radius: 999px; padding: 6px 6px 6px 14px; font: 600 .85rem system-ui, sans-serif; box-shadow: 0 4px 14px #0006; max-width: calc(100% - 24px); box-sizing: border-box; }
.sk-fly span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sk-fly button { font: inherit; font-weight: 700; border: 0; border-radius: 999px; background: #fff; color: #15211a; padding: 7px 14px; cursor: pointer; white-space: nowrap; }
/* One card at a time (layout plan, alex 2026-11-29): on phones, a tapped spot's card shows alone; the Ski page's
   search, tiles, Today and cards come back when it is closed (the slope keys and the fine print stay). */
@media (max-width: 760px) { html.on-skspot body #skiPane#skiPane > :not(#skSpot, #skSlopeKey, #skLayerKey, .sk-fine) { display: none; } }
/* Wider screens show the avalanche card and This spot side by side: the same area's warning stays on the card (spawOnce). */
@media (min-width: 761px) { #skSpotAvy .av-spaw.av-same { display: none; } }
@media (max-width: 760px) { .sk-fly { bottom: auto; top: calc(env(safe-area-inset-top, 0px) + 74px); left: auto; right: 10px; transform: none; max-width: calc(100% - 130px); } }`;
  document.head.append(css);

  // ---------- the sport menu ----------
  const SPORTS = ["mtb", "ski", "hunt", "fish", "moto", "hike"];   // Hiking (hike.js) since 2026-11-02
  let sport = SPORTS.includes(store.get("sport", window.tfFirstSport || "mtb")) ? store.get("sport", window.tfFirstSport || "mtb") : "mtb";   // a new device: the season's sport (welcome.js)
  let avyOn = store.get("avy", false);

  // ---------- panel ----------
  const pane = document.createElement("section");
  pane.id = "skiPane";
  pane.setAttribute("aria-label", "Skiing");
  pane.innerHTML = `
    <div class="sk-views" id="skViews" role="group" aria-label="Show these routes"></div>
    <form class="sk-findform" id="skFindForm" role="search"><div class="ps-row"><input type="search" class="sk-find" id="skFind" placeholder="Search or ask" aria-label="Search a route, hut, resort, freeride line or place, or ask in plain words" autocomplete="off" spellcheck="false" enterkeyhint="search"><button type="submit" class="ps-go">Search</button></div></form>
    <p class="ps-msg" id="skPlaceMsg" role="status"></p><ul class="ps-hits" id="skPlaces" aria-label="Search results"></ul>
    <button type="button" class="sk-now" id="skNow" hidden></button>
    <div class="av-card sk-card" id="avCard" hidden></div>
    <div class="sk-acts"><button type="button" class="sk-act" id="skPlanBtn">✎ Plan a tour</button><button type="button" class="sk-act" id="skRecBtn">▶ Record a tour</button><button type="button" class="sk-act" id="skSaveBtn" title="Save a point on the map with a name, a description and a photo">📍 Save a point</button><button type="button" class="sk-act" id="skNewBtn" hidden>＋ Plan a new tour</button><button type="button" class="sk-act" id="skToursBtn" hidden>📂 Saved tours</button></div>
    <div class="sk-explore" id="skExplore" role="group" aria-label="Explore"></div>
    ${window.tfPartsHtml ? window.tfPartsHtml() : ""}${window.tfPhotosRow ? window.tfPhotosRow() : ""}
    <div class="sk-slopekey" id="skSlopeKey" hidden></div>
    <div class="sk-slopekey" id="skLayerKey" hidden></div>
    <div class="sk-card sk-plan" id="skPlan" hidden></div>
    <div class="sk-card sk-tourscard" id="skTours" hidden></div>
    <div class="sk-card sk-spot" id="skSpot" hidden></div>
    <div class="sk-card" id="skStation" hidden></div>
    <div class="sk-card" id="skDetail" hidden></div>
    <details class="sk-card" id="sbCard" hidden><summary id="sbSum">Snowmobile clubs and grooming</summary><div id="sbBody"></div></details>
    <div class="sk-listwrap" hidden>
      <div class="sk-tabs" id="skTabs" role="tablist" aria-label="List"><button type="button" role="tab" data-tab="routes">Routes</button><button type="button" role="tab" data-tab="huts">Huts</button></div>
      <div class="sk-countrow"><p class="sk-count" id="skCount">Routes in view</p><button type="button" class="sk-sort" id="skSort" hidden></button></div>
      <ul class="sk-list" id="skList"></ul>
    </div>
    <p class="sk-fine" id="skFine">Open maps can be wrong and no route is avalanche-safe. Trail Finder helps you plan; it doesn't replace avalanche training (<a href="https://avysavvy.avalanche.ca/" target="_blank" rel="noopener">free online course</a>, then an AST 1), a beacon, probe and shovel, <a href="https://avalanche.ca/map" target="_blank" rel="noopener">Avalanche Canada's forecast</a> or what you see on the day. Where you go is your decision and your risk.</p>`;
  const head = document.querySelector(".panel-head");
  const modes = head && head.querySelector(".modes");
  if (modes) modes.after(pane); else if (head) head.append(pane);
  const $ = (id) => document.getElementById(id);
  // The fine print names the forecast of where the map is: in Japan, the Japan Avalanche Network's bulletin, never Avalanche
  // Canada's (Japan report E3, 2026-12-16). Changes only when the map crosses into or out of Japan.
  const fineEl = pane.querySelector("#skFine"), fineCa = fineEl ? fineEl.innerHTML : "";
  const fineJp = `Open maps can be wrong and no route is avalanche-safe. Trail Finder helps you plan; it doesn't replace avalanche training, a beacon, probe and shovel, <a href="https://data.nadare.jp/avalanche_informations?locale=en" target="_blank" rel="noopener">the Japan Avalanche Network's bulletin</a>, the resort's own rules or what you see on the day. Where you go is your decision and your risk.`;
  const fineSet = () => { if (!fineEl) return; let c; try { c = map.getCenter(); } catch { return; } const jp = inJapan(c.lat, c.lng) ? "1" : ""; if (fineEl.dataset.jp === jp) return; fineEl.dataset.jp = jp; fineEl.innerHTML = jp ? fineJp : fineCa; };
  map.on("moveend", fineSet); fineSet();

  // ---------- canvases over the ski routes (lifts.js, slackcountry.js) ----------
  // Leaflet sends a tap only to the canvas on top, so a canvas over the ski routes' canvas would swallow the taps on the
  // routes (and on any other canvas below it). Those canvases call tfSkiTapThrough(renderer): their canvas lets taps
  // through (pointer-events: none), and a tap that lands on one of their own tappable lines is caught here first (the
  // highest pane wins) and sent to that line as a click, as Leaflet would have.
  const through = [];
  // opt.skip(): true while this renderer's shapes must not take a tap (uphill.js: planning a tour, the tap is the map's).
  // opt.under: big areas drawn under the ski runs (uphill.js closed areas): a ski run or tour line there keeps its tap.
  window.tfSkiTapThrough = (renderer, opt) => {
    renderer._tfThrough = opt || {};
    through.push(renderer);
    const pane = renderer.options.pane;
    document.head.insertAdjacentHTML("beforeend", `<style>.leaflet-${pane}-pane > canvas { pointer-events: none !important; }</style>`);
  };
  const hitOn = (r, lp) => {
    let hit = null;
    for (let o = r._drawFirst; o; o = o.next) { const l = o.layer; if (l.options.interactive && l._containsPoint && l._containsPoint(lp)) hit = l; }   // the last drawn is on top
    return hit;
  };
  // A pin (webcam, gate, parking, resort...) or a map button keeps its own tap: webcams sit at lift stations, so the
  // lift line under them took the tap and the camera never opened (alex's iPhone, 2026-10-27). Taps on the 3D map are
  // map3d.js's (it finds the lines itself); the flat map hidden under it lines up with the 3D ground only from straight above.
  const ownTap = ".leaflet-marker-icon, .leaflet-control, .leaflet-popup, .leaflet-tooltip, #map3d";
  map.getContainer().addEventListener("click", (e) => {
    if (!through.length || (map.dragging && map.dragging.moved())) return;
    if (e.target && e.target.closest && e.target.closest(ownTap)) return;
    const cp = map.mouseEventToContainerPoint(e), lp = map.containerPointToLayerPoint(cp);
    const rs = through.filter((r) => r._map && r._container).sort((a, b) => (+map.getPane(b.options.pane).style.zIndex || 0) - (+map.getPane(a.options.pane).style.zIndex || 0));
    for (const r of rs) {
      const o = r._tfThrough || {};
      if (o.skip && o.skip()) continue;
      const l = hitOn(r, lp);
      if (!l) continue;
      if (o.under && skiRenderer._map && hitOn(skiRenderer, lp)) return;   // the run's own canvas takes it
      e.stopPropagation(); e.preventDefault();
      l.fire("click", { latlng: map.containerPointToLatLng(cp), layerPoint: lp, containerPoint: cp, originalEvent: e }, true);
      return;
    }
  }, true);

  // ---------- ski routes ----------
  map.createPane("ski").style.zIndex = 420;
  const skiRenderer = L.canvas({ pane: "ski", padding: 0.3, tolerance: L.Browser.touch ? 10 : 5 });
  const skiLayer = L.layerGroup();
  const hutLayer = L.layerGroup();
  let ski = null, skiLoading = null, skiErr = "";
  // "skiLayers2": the simpler Skiing starts everyone again on Touring (and their own tours), the old 13 chips forgotten.
  // Skiing opens with a short set (alex 2026-11-05: "those should be by default", "take huts and cabin of the default
  // layer"): touring routes, approaches, parking and the rider's own tours (+ Lift status, lifts.js; Rogers Pass permits
  // ask when the map is there, rogers.js). The 3D ground was ready about 14% sooner, 397 -> ~27 pins at Whistler. Everyone gets it once ("skiShort"); after that their own choice stays.
  // alex 2026-11-07 (Layers screenshot, "make it like that instead"): Your ski tours start off, Slackcountry on
  // (slackcountry.js). Everyone gets "Your ski tours" off once ("skiMineOff"); after that their own choice stays.
  // alex 2026-11-08 (screen recording, "make those layer by default when you are not sign in"): a device that isn't
  // signed in opens Skiing on Ski touring + Snowmobile trails, with Webcams, Lift status and Slackcountry on (webcams.js,
  // lifts.js, slackcountry.js read the tf:ski* switches written here; they load after this file). Approach trails,
  // parking and every ground colour start off. Signed-out devices get it once ("skiGuest"); after that their own choice
  // stays. Signed-in devices keep their own layers.
  const signedIn = (() => { try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)); } catch { return false; } })();
  // Snowmobile clubs (staging areas, passes, grooming) come with Snowmobile trails (alex 2026-12-20, snowmobile hunt B1:
  // the Snowmobile button showed lit without its club pins, so one tap turned it all off). Their file loads anyway.
  const GUEST_START = ["tour", "snowmobile", "club", "sledzone", "glacier"];
  // alex 2026-11-22 (one starting set, "yes"): a device signed in before its first Skiing visit gets the same set too.
  // Layers already saved on a signed-in device stay.
  const SKI_START = GUEST_START;
  const savedSki = store.get("skiLayers2", null);
  let shown = new Set(savedSki || SKI_START);
  if ((!signedIn || !savedSki) && !store.get("skiGuest", false)) {
    shown = new Set(GUEST_START);
    try { ["tf:skiCams", "tf:skiLifts", "tf:skiSlack"].forEach((k) => localStorage.setItem(k, "true")); } catch {}
    store.set("avy", false); avyOn = false;
    ["skiShort", "skiMineOff", "skiSnowAdded", "skiParkAdded", "skiGuest"].forEach((k) => store.set(k, true));   // the older one-time changes don't touch it after
    store.set("skiLayers2", [...shown]);
  }
  // alex 2026-11-18 ("we lost the live webcam?", signed in at Whistler): signed-in devices start with Webcams on too.
  // Every device gets it once ("skiCamsOn"); after that a Webcams switched off stays off.
  if (!store.get("skiCamsOn", false)) {
    try { localStorage.setItem("tf:skiCams", "true"); } catch {}
    store.set("skiCamsOn", true);
  }
  if (!store.get("skiShort", false)) {
    ["other", "snow", "hut"].forEach((k) => shown.delete(k));
    store.set("skiSnowAdded", true); store.set("skiParkAdded", true); store.set("skiShort", true); store.set("skiLayers2", [...shown]);
  }
  // Runout zones and terrain traps taken out (alex 2026-11-11: "Don't show the terrain traps and what is above you
  // because the data is not accurate enough"): a phone that had the layer on drops it.
  if (shown.delete("runout")) store.set("skiLayers2", [...shown]);
  if (!store.get("skiMineOff", false)) { shown.delete("mine"); store.set("skiMineOff", true); store.set("skiLayers2", [...shown]); }
  if (!store.get("skiSnowAdded", false)) { if (shown.has("tour")) shown.add("snow"); store.set("skiSnowAdded", true); store.set("skiLayers2", [...shown]); }
  if (!store.get("skiParkAdded", false)) { if (shown.has("access")) shown.add("park"); store.set("skiParkAdded", true); store.set("skiLayers2", [...shown]); }
  // Approach trails are part of Ski touring (alex 2026-11-22: "do you think it should be all in Ski touring?", chose yes):
  // no switch of their own; they show whenever Ski touring does (typeOn). An old saved "access" is dropped.
  if (shown.delete("access")) store.set("skiLayers2", [...shown]);
  // Snowmobile closures come with Snowmobile trails (a tester via alex 2026-12-13, "closed means closed"): once.
  if (!store.get("skiSledZone", false)) { if (shown.has("snowmobile") || shown.has("club")) shown.add("sledzone"); store.set("skiSledZone", true); store.set("skiLayers2", [...shown]); }
  // Snowmobile clubs come with Snowmobile trails (alex 2026-12-20, B1 above): once, for phones that opened before.
  if (!store.get("skiSledClub", false)) { if (shown.has("snowmobile")) shown.add("club"); store.set("skiSledClub", true); store.set("skiLayers2", [...shown]); }
  // Glaciers come with Ski touring and Snowmobile trails (alex 2026-12-14, crevasses for skiing and sleds): once.
  if (!store.get("skiGlacier", false)) { if (shown.has("tour") || shown.has("snowmobile")) shown.add("glacier"); store.set("skiGlacier", true); store.set("skiLayers2", [...shown]); }
  const typeOn = (t) => shown.has(t === "access" ? "tour" : t);
  // The ground colours (Avalanche risk and the shaded terrain and snow layers): one at a time (window.tfOneGround).
  const GROUND = ["avy", "slope", "aspect", "flats", "elev", "fresh", "snowfc1", "snowfc2", "snowfc"];
  // k just went on: the other ground colours go off. Returns the keys turned off (the caller redraws them).
  function oneGround(k) {
    const s = new Set(shown);
    if (avyOn) s.add("avy");
    const off = window.tfOneGround(s, k, GROUND);
    off.forEach((x) => shown.delete(x));
    if (off.includes("avy")) { avyOn = false; store.set("avy", false); }
    return off;
  }
  if (oneGround(null).length) store.set("skiLayers2", [...shown]);
  // While a ground colour is on, every other Skiing layer is off too (alex 2026-11-11: "when you activate one of those
  // layer turn off all the other layer until you close it. so the app wont lag as much"): the lines, pins and other
  // files' switches (Webcams, Lift status...) that were on are kept in quiet.was and come back when the last ground
  // colour goes off. One turned on by hand meanwhile stays on. Plan a tour's own Slope angle doesn't do this (its route
  // lines are needed), nor does a list saved before.
  const quiet = { was: store.get("skiQuietWas", null) };
  const groundOn = () => GROUND.some((x) => (x === "avy" ? avyOn : shown.has(x)));
  // A list kept while no ground colour is on any more (the colour went off some other way, or the page closed in
  // between) is put back, never dropped: dropping it left Snowmobile closures and the other layers off for good (alex
  // 2026-12-18, computer 3D: "when i turned it of all the close area desapeared"). Other files' buttons load after this
  // file: the ones still to tap back on are kept ("skiQuietBack") and tapped when tfSkiSlot places them.
  const pendBack = new Set(store.get("skiQuietBack", null) || []);
  const tapBack = (b) => {
    if (!b || !pendBack.has(b.id)) return;
    pendBack.delete(b.id); store.set("skiQuietBack", pendBack.size ? [...pendBack] : null);
    setTimeout(() => { if (b.getAttribute("aria-pressed") !== "true") b.click(); }, 0);   // after its own file has set it up
  };
  const backLater = (ids) => { ids.forEach((id) => pendBack.add(id)); store.set("skiQuietBack", pendBack.size ? [...pendBack] : null); ids.forEach((id) => tapBack($(id))); };
  if (quiet.was && !groundOn()) {
    const w = quiet.was;
    quiet.was = null; store.set("skiQuietWas", null);
    (w.keys || []).forEach((x) => shown.add(x));
    store.set("skiLayers2", [...shown]);
    backLater(w.btns || []);
  }
  // Other files' switches that are on, in the Skiing Layers menu (not Avalanche risk, a ground colour, nor the Japan
  // topo map, a base map).
  const slotsOn = () => [...document.querySelectorAll('.lm-ski .sk-slot button[aria-pressed="true"]')].filter((b) => b.id && b.id !== "avyBtn" && b.id !== "jpTopoBtn");
  function quietOthers() {
    if (quiet.was || !groundOn()) return;   // already quiet: one ground colour for another keeps the first list
    const keys = [...shown].filter((x) => !GROUND.includes(x)), btns = slotsOn();
    if (!keys.length && !btns.length) return;
    quiet.was = { keys, btns: btns.map((b) => b.id) };
    store.set("skiQuietWas", quiet.was);
    keys.forEach((x) => shown.delete(x));
    btns.forEach((b) => b.click());
    const qn = $("skQuietNote"); if (qn) qn.hidden = false;
  }
  function bringBack() {
    if (!quiet.was || groundOn()) return;
    const w = quiet.was;
    quiet.was = null; store.set("skiQuietWas", null);
    w.keys.forEach((x) => shown.add(x));
    w.btns.forEach((id) => { const b = $(id); if (b && b.getAttribute("aria-pressed") !== "true") b.click(); });
    backLater(w.btns.filter((id) => !$(id)));   // a file not loaded yet: tapped back on when it is
    const qn = $("skQuietNote"); if (qn) qn.hidden = true;
    if (w.keys.includes("club")) loadClubs();
  }
  let selected = null;   // route or hut object
  // A tour being planned: the points tapped on the map (kept on this device), drawn as an orange line.
  const plan = { on: false, pts: store.get("skiPlan", []), layer: L.layerGroup(), slopeWas: false, groundWas: [], timer: 0,
    safe: store.get("skiSafe", false) === true,   // off until turned on for this tour (alex 2026-11-06, liability review: a choice, not the default)
    path: store.get("skiPlanPath", null), run: 0, wait: "", fail: "", hist: [], offer: null, flash: -1, dragAt: 0, show: false,   // safe: the 🛡 Safest way (ski-route.js)
    tour: store.get("skiPlanTour", null), naming: false,
    startFor: null, fromStart: false };   // startFor: { r, group, title } of a Go waiting for a tap where you start   // tour: the saved tour (tf:skiTours) on the card, if it's one
  (window.tfToolLayers = window.tfToolLayers || {}).skiPlan = [plan.layer];   // native 3D draws it itself (native-tools.js)
  // The ?demo=forecast past forecast (taken out 2026-11-07) left its flag on the phones that opened it, and a way found
  // with it kept that day's "3 Considerable" as today's danger (alex's screenshot 2026-11-07). Both go; the way is found
  // again with the real forecast.
  try { if (localStorage.getItem("tf:demoAvy") != null) { localStorage.removeItem("tf:demoAvy"); plan.path = null; store.set("skiPlanPath", null); } } catch {}
  // Greys and blues, never the danger colours or a green all-clear (alex 2026-12-11, avalanche audit Q1): the line shows
  // slope angle, not Avalanche Canada's rating. Same in ski-route.js CLS.
  const SAFE_CLS = {
    ok: { color: "#6b7785", label: "Gentle ground" }, mid: { color: "#4dabf7", label: "25° to 30°" }, steep: { color: "#1b3a8c", label: "30°+ slope" },
  };
  // A way found before 2026-11-11 kept "under steep slopes" and "terrain trap" pieces, which aren't shown any more (alex:
  // "the data is not accurate enough"): it's found again.
  try { if (plan.path && JSON.stringify([plan.path.runs, plan.path.legs]).match(/"(cls|worst|safeWorst)":"(under|trap)"/)) { plan.path = null; store.set("skiPlanPath", null); } } catch {}
  // A way found before 2026-12-21 was weighed with downwind and sunny slopes from the weather models (alex: "Forecast
  // only"): it's found again, so its card never says slope directions come only from the forecast when they didn't.
  try { if (plan.path && /"lee":\[/.test(JSON.stringify(plan.path))) { plan.path = null; store.set("skiPlanPath", null); } } catch {}
  const SAFE_ASP = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"], SAFE_BAND = ["alpine", "treeline", "below treeline"];
  // The places to watch on a found way: its 30°+ pieces, those less than 150 m apart as one stretch.
  function safeWatch(sp) {
    const out = [];
    let cur = null, gap = 0;
    for (const r of sp.runs || []) {
      if (r.cls !== "steep") { if (cur) gap += r.m; continue; }
      if (cur && gap < 150) {
        cur.m += gap + r.m; cur.by[r.cls] = (cur.by[r.cls] || 0) + r.m; cur.hit = cur.hit || r.hit;
        if (r.maxDeg > cur.maxDeg) { cur.maxDeg = r.maxDeg; cur.asp = r.asp; cur.band = r.band; }
        if (r.m > cur.big) { cur.big = r.m; cur.mid = r.mid; }
        cur.at1 = r.at1;
      } else { cur = { ...r, by: { [r.cls]: r.m }, big: r.m }; out.push(cur); }
      gap = 0;
    }
    const res = out.filter((w) => w.m >= 40);
    return res;
  }
  // One set of numbers on the tour's card (alex 2026-12-29, the screen check of alex's recording: 47° at the top and 49° on
  // a step, 3.1 km on 30°+ and 3.2 km, steps that added up to 22.8 km under a 21.5 km tour). The way is found on a grid,
  // whose staircase is longer than the line drawn on the map, and its slopes are read cell by cell.
  //  - Length, climb and descent: the drawn line's own, for the total and for each step (its part of the line).
  //  - Steepest and the metres on 30°+: for each step, the higher of the way's own cells and the drawn line's reading
  //    (never the gentler one); the tour's are the steps' steepest and their sum.
  function wayNums(sp, info) {
    if (!sp || !info || !info.pts || info.pts.length < 2 || !(sp.stats && sp.stats.total > 0)) return null;
    if (sp._nums && sp._nums.info === info) return sp._nums;
    const pts = info.pts, k = info.total / sp.stats.total, st = { ...sp.stats };
    for (const x of ["total", "ok", "mid", "steep", "hit"]) st[x] *= k;
    // Climb and descent up to each spot, counted as the total is (ski-terrain.js: 5 m at a time).
    const U = [0], D = [0];
    for (let i = 1, ref = pts[0].e, u = 0, d = 0; i < pts.length; i++) { const e = pts[i].e; if (e - ref >= 5) { u += e - ref; ref = e; } else if (ref - e >= 5) { d += ref - e; ref = e; } U.push(u); D.push(d); }
    // Where each step starts on the line: the closest spot to it, going forward, near its share of the way (a tour that
    // comes back over the same ground passes there twice).
    const steps = (sp.legs || []).flatMap((l) => l.steps);
    if (!steps.length) return null;
    const all = steps.reduce((t, s) => t + s.m, 0) || 1, at = [0];
    let run = 0;
    for (let i = 1; i < steps.length; i++) {
      run += steps[i - 1].m;
      const want = (run / all) * info.total, kx = Math.cos((steps[i].at[0] * Math.PI) / 180);
      let best = at[i - 1], bd = Infinity;
      for (let j = at[i - 1]; j < pts.length; j++) { const q = Math.hypot((pts[j].lat - steps[i].at[0]) * 111000, (pts[j].lon - steps[i].at[1]) * 111000 * kx) + Math.abs(pts[j].d - want) * 0.1; if (q < bd) { bd = q; best = j; } }
      at.push(best);
    }
    at.push(pts.length - 1);
    let n = 0;
    const legs = (sp.legs || []).map((l) => ({ ...l, steps: l.steps.map((s) => { const a = at[n], b = at[++n], m = pts[b].d - pts[a].d; let top = 0, m30 = 0; for (let j = a; j <= b; j++) { const g = info.sl ? info.sl[j] : 0; if (g > top) top = g; if (j > a && g >= 30) m30 += pts[j].d - pts[j - 1].d; }
      const maxDeg = Math.max(s.maxDeg, Math.round(top)); return { ...s, m, up: U[b] - U[a], down: D[b] - D[a], maxDeg, worst: maxDeg >= 30 ? "steep" : s.worst, hzM: Math.min(m, Math.max(m30, s.m ? (s.hzM * m) / s.m : 0)) }; }) }));
    const all30 = legs.flatMap((l) => l.steps);
    st.maxDeg = Math.max(0, ...all30.map((s) => s.maxDeg)); st.steep = all30.reduce((t, s) => t + s.hzM, 0);
    st.mid = Math.min(st.mid, Math.max(0, info.total - st.steep)); st.ok = Math.max(0, info.total - st.steep - st.mid);
    const nums = { info, k, sp: { ...sp, stats: st, legs }, shown: { ...info, maxSlope: st.maxDeg, km30: st.steep / 1000, km35: Math.min(info.km35 || 0, st.steep / 1000) } };
    try { Object.defineProperty(sp, "_nums", { value: nums, configurable: true, writable: true }); } catch {}   // (not kept with the tour)
    return nums;
  }
  const pinLayer = L.layerGroup();     // drawPins(): the opened tour's start and top
  const lineOf = (flat) => { const out = []; for (let i = 0; i < flat.length; i += 2) out.push([flat[i], flat[i + 1]]); return out; };
  const km = (r) => {
    if (r.km != null) return r.km;
    if (!r.g) return 0;   // huts, starts and other points have no line (a tapped hut threw here on the 3D map)
    let m = 0;
    for (const part of r.g) for (let i = 2; i < part.length; i += 2) m += map.distance([part[i - 2], part[i - 1]], [part[i], part[i + 1]]);
    return (r.km = m / 1000);
  };
  // The size of a route mapped as a closed ring (r.area), in hectares.
  const hectares = (r) => {
    const p = r.g[0], k = Math.cos((p[0] * Math.PI) / 180) * 111320;
    let a = 0;
    for (let i = 2; i < p.length; i += 2) a += (p[i - 1] * k) * (p[i] * 110540) - (p[i + 1] * k) * (p[i - 2] * 110540);
    return Math.abs(a) / 2 / 10000;
  };
  // Each route's terrain class estimate and lowest and highest points, worked out every night (data/ski-terrain.json,
  // scripts/build-ski-terrain.mjs with ski-terrain.js): the trip planner light in the list without loading any terrain.
  let terrain = null, terrainP = null, terrainOk = false;
  function loadTerrain() {
    if (terrain) return;
    terrain = {};
    terrainP = fetch("data/ski-terrain.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { terrain = (d && d.routes) || {}; terrainOk = !!(d && d.routes); renderList(); if (selected && !$("skDetail").hidden) showCheck(); }).catch(() => { setTimeout(() => { terrain = null; }, 20000); });   // asked again at the next list
  }
  // Spelling slips in mapped names (alex 2026-11-04: "Steep Creek Forest Serivce Road" on the Duffey).
  // A map file's number left in a club trail's name (2026-12-16 hunt L2, OSM way 1288174341): the Powder Mountain
  // Snowmobile Club's own name for it.
  const NAME_FIX = [[/\bSerivce\b/g, "Service"], [/\bSevice\b/g, "Service"], [/\bFores\b(?= Service)/g, "Forest"], [/^Sea of White to Ring 001$/, "Sea of White to Ring Mountain"]];
  function fixName(r) { if (r.name) NAME_FIX.forEach(([re, to]) => { r.name = r.name.replace(re, to); }); }
  // The home regions come in 1° squares (data/ski-home/, scripts/ski-home.mjs; 2026-12-07, alex's 2-second rule): its
  // index holds the huts, tour starts and parking of the whole region, and the routes come square by square with the
  // rest of Canada's (loadCanada). Before the first data run that writes it, the whole data/ski.json as before.
  const HOME_DIR = "data/ski-home/";
  let homeIdxP = null;
  // A file index.html already asked for at the page's first line (tfSkiEarly) is taken from there, once.
  const askFile = (u) => {
    const early = window.tfSkiEarly, p = early && early[u], ask = () => fetch(u, { cache: "no-cache" });
    if (!p) return ask();
    delete early[u];
    return p.then((r) => r || ask());
  };
  const homeIdx = () => homeIdxP || (homeIdxP = askFile(HOME_DIR + "index.json")
    .then((r) => (r.ok ? r.json() : null)).then((d) => (d && d.tiles ? d : null)).catch(() => null));
  const skiFile = () => homeIdx().then((h) => h ? { ...h, tiles: undefined, routes: [] }
    : fetch("data/ski.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }));
  // The squares around the map are asked for as soon as the index is read, while the rest of Skiing still starts
  // (its scripts, the hut facts...), so they don't wait for all of that and then for the network again.
  const homePre = new Map();   // HOME_DIR + square -> its parsed file
  function preHome(h, warm) {
    if (!h || (sport !== "ski" && !warm)) return;
    const b = map.getBounds().pad(0.25);
    for (const [k, t] of Object.entries(h.tiles)) {
      if (homePre.has(HOME_DIR + k) || !b.intersects(L.latLngBounds([t.box[0], t.box[1]], [t.box[2], t.box[3]]))) continue;
      const key = HOME_DIR + k;
      // (one fetched ahead that failed isn't kept: Skiing asks again)
      homePre.set(key, askFile(`${key}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null)
        .then((t) => { if (!t && warm && homePre.get(key) === pre) homePre.delete(key); return t; }));
      const pre = homePre.get(key);
    }
  }
  function loadSki() {
    loadTerrain();
    if (ski || skiLoading) return skiLoading;
    // The squares' indexes side by side with the rest, not after it (only with the home index: built without it, the
    // home squares would never load).
    homeIdx().then((h) => { preHome(h); if (h) loadCanIdx(); });
    skiLoading = Promise.all([skiFile(), loadHutInfo()])
      .then(([d]) => {
        ski = d;
        tidyAccess(d);
        d.huts = hutFacts(d.huts || [], true);
        (d.routes || []).forEach((r) => { r.lines = r.g.map(lineOf); r.bounds = L.latLngBounds(r.lines.flat()); fixName(r); });
        window.tfSkiData = d;   // also for a file loaded after the event below (rogers.js came after it and missed it)
        window.dispatchEvent(new CustomEvent("tf:ski-data", { detail: d }));   // rogers.js: official terrain classes (r.ates)
        drawSki(); renderSwitches(); renderList(); loadCanadaView();
      })
      .catch((e) => { skiErr = e.message; renderList(); })
      .finally(() => { skiLoading = null; });
    return skiLoading;
  }
  // In another sport, Skiing's indexes, hut facts and the home squares around the map are fetched and read in a quiet
  // moment, so picking Skiing only has to add and draw its routes (alex 2026-12-07: sport switches under 2 s; MTB to
  // Skiing took ~4-6 s on a slowed phone, most of it these files waiting for the 3D map and Skiing's scripts to start).
  // Once a visit (the first view: panning around in another sport fetches nothing more), not offline or with Data Saver,
  // only once a sport was picked in the welcome. What failed isn't kept: Skiing asks for it again.
  let warmT = 0, warmed = false;
  const warmSki = () => {
    clearTimeout(warmT);
    warmT = setTimeout(() => {
      if (warmed || sport === "ski" || ski || !navigator.onLine || (navigator.connection && navigator.connection.saveData)) return;
      if (window.tfWelcome && window.tfWelcome.pending && !window.tfWelcome.picked) return;
      warmed = true;
      (window.requestIdleCallback || ((f) => setTimeout(f, 0)))(() => {
        if (sport === "ski" || ski) return;
        // (the squares' index only once the home index came: built without it, the home squares would never load; and
        // not kept when a folder's index failed, so Skiing builds it again)
        homeIdx().then((h) => {
          if (!h) { if (!ski && !skiLoading) homeIdxP = null; return; }
          if (sport !== "ski") preHome(h, true);
          loadCanIdx().then(() => { if (canIdx && canIdx.partial && !ski && !skiLoading) { canIdx = null; canIdxLoading = null; } });
        });
        loadHutInfo();
      }, { timeout: 5000 });
    }, 4000);
  };
  map.on("moveend", warmSki);
  window.addEventListener("tf:sport", warmSki);
  document.addEventListener("tf:welcomepick", warmSki);
  warmSki();
  // Hut facts from the clubs and parks that run them (data/huts.json; alex 2026-10-30: "There is huts missing! Look
  // for more and keep it updated. If you need to book it tell it and add the link to book"): booking, the link to
  // book, price, beds, heat, water, toilets. Each entry's tags go on the OpenStreetMap hut with the same name within
  // 5 km (or any hut within 250 m); an entry with no hut on the map is added as its own hut. Huts of a club or park
  // with no entry get the club's own rules (operators). The cabin trip planner reads the same tags off each hut.
  let hutInfo = null, hutInfoLoading = null;
  const loadHutInfo = () => hutInfo ? Promise.resolve(hutInfo) : hutInfoLoading || (hutInfoLoading = (window.tfFrDesc || ((n, p) => p))("huts", askFile("data/huts.json")
    .then((r) => (r.ok ? r.json() : null))).catch(() => null)   // French notes (i18n.js)
    .then((d) => {
      hutInfo = { huts: (d && d.huts) || [], checked: d && d.checked, ops: ((d && d.operators) || []).map((o) => ({ ...o, re: new RegExp(o.op, "i") })) };
      hutInfo.huts.forEach((e) => { e.keys = [e.name, ...(e.aka || [])].map(hutKey).filter(Boolean); });
      return hutInfo;
    }));
  // "Kees & Claire Hut", "Kees and Claire Memorial Hut" -> "keesclaire", "keesclairememorial"
  const hutKey = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(the|and|hut|huts|cabin|lodge|shelter|refuge|chalet)\b/g, "").replace(/[^a-z0-9]+/g, "");
  const hutM = (a, b) => Math.hypot((a.lat - b.lat) * 110540, (a.lon - b.lon) * 111320 * Math.cos((a.lat * Math.PI) / 180));
  function hutEntry(h) {
    const k = hutKey(h.name);
    let best = null, bestM = Infinity;
    for (const e of hutInfo.huts) {
      if (e.lat == null) continue;
      const m = hutM(h, e);
      const named = k && m < 5000 && e.keys.some((n) => n === k || (n.length >= 5 && k.length >= 5 && (n.includes(k) || k.includes(n))));
      if ((named || m < 250) && m < bestM) { best = e; bestM = m; }
    }
    return best;
  }
  // "hut:closed": listed as closed by its source. "hut:overnight" no: a day lodge or warm-up cabin. No stay there.
  const BEDS = ["capacity", "reservation", "reservation:website"];
  const noNight = (h) => !!h.tags && (h.tags["hut:closed"] === "yes" || h.tags["hut:overnight"] === "no");
  const opRule = (h) => hutInfo.ops.find((o) => o.re.test((h.tags && h.tags.operator) || ""));
  function withFacts(h, e) {
    if (e) { h.tags = { ...(h.tags || {}), ...e.tags }; h.facts = e; if (!h.name) h.name = e.name; }
    else if (h.facts && h.facts.keys) { h.tags = { ...h.tags, ...h.facts.tags }; }   // added again with the map's tags
    const o = opRule(h);
    if (o) { h.tags = { ...o.tags, ...h.tags }; if (!h.facts) h.facts = o; }
    // The map's own beds and booking are not for a day lodge, and a closed hut keeps nothing to book, pay or visit.
    if (noNight(h)) {
      const own = { ...(o && o.tags), ...(h.facts && h.facts.tags) }, shut = h.tags["hut:closed"];
      for (const k of shut ? [...BEDS, "fee", "charge", "website", "url", "contact:website"] : BEDS) if (shut || own[k] == null) delete h.tags[k]; else h.tags[k] = own[k];
    }
    // The ACC's old hut pages (alpineclubofcanada.ca/web/ACCMember/...), still on many map huts, are gone.
    if (/alpineclubofcanada\.ca\/web\//i.test((h.tags && h.tags.website) || "")) h.tags = { ...h.tags, website: "https://alpineclubofcanada.ca/huts/" };
    return h;
  }
  // The home file (first) adds the entries no map hut matched; the Canada squares loaded later leave out a hut
  // already added that way (its map tags join the added one).
  function hutFacts(list, first) {
    const gone = window.tfHiddenPlace || (() => false);   // hidden-places.js: huts taken off by hand (Tom's Hut)
    if (!hutInfo) return list.filter((h) => !gone(h));
    const out = [];
    for (const h of list) {
      if (gone(h)) continue;
      const e = hutEntry(h);
      if (e && e.added) {
        const a = e.added;
        if (a.src === "club") Object.assign(a, { id: h.id, src: h.src, kind: h.kind || a.kind, pv: h.pv });
        a.tags = { ...(h.tags || {}), ...a.tags }; withFacts(a); continue;
      }
      if (e) e.found = true;
      out.push(withFacts(h, e));
    }
    if (first) hutInfo.huts.forEach((e, i) => {
      if (e.found || e.added || e.lat == null || gone(e)) return;
      e.added = withFacts({ id: "club" + i, src: "club", name: e.name, kind: e.kind || "alpine_hut", lat: e.lat, lon: e.lon, tags: {} }, e);
      out.push(e.added);
    });
    return out;
  }

  // The rest of Canada (alex: "add all the backcountry route that you can find"): backcountry routes and huts outside
  // the home region, in squares of 3° by 6° (data/ski-canada/, scripts/build-winter.mjs). Only the squares the map
  // shows are loaded, then added to ski.routes / huts / starts like the home region's, so the list, search, details,
  // 3D map and alerts all work the same. Zoomed out further than CAN_MIN_Z nothing more is loaded (a phone would
  // otherwise load the whole country).
  // Resort runs, groomed nordic and snowmobile trails outside the home region come the same way, from the nightly Canada
  // job (ca/w/, scripts/build-canada-winter.mjs; alex 2026-10-26: everything everywhere). Squares are keyed "<dir><square>".
  const CAN_MIN_Z = 5;
  // Japan (jp/w/, scripts/build-japan.mjs, weekly; alex 2026-10-30, Skiing only) comes the same way, with its ski lifts.
  // Hokkaido Wilds' ski tours (data/ski-japan-hw/, scripts/hokkaido-wilds.py, hand-run; alex 2026-11-01) too.
  // Hand-kept routes no open source has (data/ski-hand/, alex 2026-11-03: Joffre Shoulder) too.
  // The home regions' squares first (HOME_DIR above).
  const CAN_DIRS = [HOME_DIR, "data/ski-canada/", "ca/w/", "jp/w/", "data/ski-japan-hw/", "data/ski-hand/"];
  let canIdx = null, canIdxLoading = null, canRedraw = 0, canPending = 0;
  const canGot = new Map();   // square -> its loading promise
  // Facts added by hand to a route (data/ski-hand/ "patch", by route id), kept until the square with the route comes:
  // the home squares and data/ski-hand/ load side by side, in either order.
  const patches = new Map(), patched = new Set();
  const otherIds = new Set();   // routes from squares outside the home folder: the home copy replaces one of them   // patched: one piece per id, as before (the first)
  const NO_IDX = { tiles: {} };
  const loadCanIdx = () => canIdx ? Promise.resolve(canIdx) : canIdxLoading || (canIdxLoading = Promise.all(CAN_DIRS.map((dir) => dir === HOME_DIR ? homeIdx() : askFile(dir + "index.json")
    // A folder with no index (404: not published there) is empty for good; a failed fetch (no signal, a server error)
    // is null, so the index read ahead in another sport is built again in Skiing (2026-12-08: counting a 404 as failed
    // threw the read-ahead away on every switch where one folder isn't published, as in the speed check's copy).
    .then((r) => (r.ok ? r.json() : r.status === 404 ? NO_IDX : null)).catch(() => null)))
    .then((idx) => {
      if (!idx.some((x) => x && x !== NO_IDX)) { canIdxLoading = null; return null; }
      const tiles = {};
      CAN_DIRS.forEach((dir, i) => Object.entries(idx[i]?.tiles || {}).forEach(([k, t]) => { tiles[dir + k] = t; }));
      return (canIdx = { ...(idx[1] && idx[1] !== NO_IDX ? idx[1] : {}), tiles, partial: idx.some((x) => !x) });
    }));
  // only: just one folder's squares (HOME_DIR, for a name search over the whole home region).
  function loadCanada(bounds, only) {
    if (!ski || !canIdx) return Promise.resolve();
    const hit = Object.entries(canIdx.tiles || {}).filter(([k, t]) => (!only || k.startsWith(only)) && bounds.intersects(L.latLngBounds([t.box[0], t.box[1]], [t.box[2], t.box[3]])));
    const want = hit.filter(([k]) => !canGot.has(k));
    // Squares already on their way count too: the Safest way's search (tfSki.trip.near) waits for them, or it would plan
    // without the hand-kept routes when the map had only just asked for them.
    const coming = hit.filter(([k]) => canGot.has(k)).map(([k]) => canGot.get(k));
    if (want.length) { canPending++; if (sport === "ski") renderList(); }
    const done = () => { canPending--; if (sport === "ski") renderList(); };
    const all = Promise.all([...coming, ...want.map(([k]) => {
      const pre = homePre.get(k);
      homePre.delete(k);
      const p = (pre ? pre.then((t) => t || Promise.reject(new Error("no square"))) : fetch(`${k}.json`, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return k.startsWith("data/ski-hand/") && window.tfFrDesc ? window.tfFrDesc("ski-hand", r.json()) : r.json(); })).then((t) => {
        const ids = new Set((ski.routes || []).map((r) => r.id));
        tidyAccess(t);
        // Facts added by hand to OpenStreetMap routes (data/ski-hand/ "patch", by route id): a name, tags, links
        // (alex 2026-11-03: the Sea to Sky Gondola's groomed Backcountry Access Road).
        for (const [id, x] of Object.entries(t.patch || {})) {
          patches.set(id, x);
          const r = !patched.has(id) && ski.routes.find((y) => y.id === id);
          if (r) patchRoute(r, x);
        }
        // A home square never repeats another's routes, but pieces of one route share its id and can fall in two
        // squares: all kept, as in the one file.
        const home = k.startsWith(HOME_DIR);
        // A route in both the home region and a Canada square (one starting just outside the region and crossing into
        // it): the home copy wins, whichever square came first, as when the home file always loaded first.
        if (home && otherIds.size) {
          const mine = new Set((t.routes || []).map((r) => r.id).filter((id) => otherIds.has(id)));
          if (mine.size) {
            let n = 0;
            for (const r of ski.routes) if (!mine.has(r.id) || r.home) ski.routes[n++] = r;
            ski.routes.length = n;
            mine.forEach((id) => otherIds.delete(id));
          }
        }
        for (const r of t.routes || []) {
          if (!home && ids.has(r.id)) continue;
          if (home) r.home = true; else otherIds.add(r.id);
          r.lines = r.g.map(lineOf); r.bounds = L.latLngBounds(r.lines.flat()); fixName(r);
          if (patches.has(r.id) && !patched.has(r.id)) patchRoute(r, patches.get(r.id));
          ski.routes.push(r);
        }
        ski.huts = dedupeHw([...(ski.huts || []), ...hutFacts(t.huts || [])]);
        ski.starts = [...(ski.starts || []), ...(t.starts || [])];
        ski.parking = [...(ski.parking || []), ...(t.parking || [])];
        // Ground the Safest way never crosses (data/ski-hand/ "nogo", ski-route.js): flat [lat, lon, ...] lines.
        ski.nogo = [...(ski.nogo || []), ...(t.nogo || []).map((n) => ({ ...n, pts: lineOf(n.g) }))];
        if (t.lifts && t.lifts.length && window.tfLifts) window.tfLifts.add(t);
        clearTimeout(canRedraw);
        // tf:ski-more first: rogers.js puts the official terrain classes on the new routes before they're drawn and listed.
        const redraw = () => { canRedraw = 0; window.dispatchEvent(new CustomEvent("tf:ski-more")); if (sport === "ski") { drawSki(); renderList(); } };   // freeride.js
        // Squares already read (ahead, in another sport) are drawn at once, all together once the others already in are
        // added: a 50 ms timer waited behind the 3D map's first frames and Skiing's setup, ~0.7 s on a slowed phone
        // (alex 2026-12-07: 2 s is the ceiling, sport switches too). Squares from the network still wait 50 ms for each other.
        if (pre) { if (canRedraw !== -1) { canRedraw = -1; queueMicrotask(() => { if (canRedraw === -1) redraw(); }); } }
        else canRedraw = setTimeout(redraw, 50);
      }).catch(() => canGot.delete(k));
      canGot.set(k, p);
      return p;
    })]);
    if (want.length) all.finally(done);
    return all;
  }
  function patchRoute(r, p) {
    patched.add(r.id);
    if (p.name) r.name = p.name;
    // A line redrawn from a GPS track (alex 2026-11-05: the Poop Chutes, skied down the Phalanx Glacier, not from
    // the ridge where OpenStreetMap starts it), and a documented way the Safest way follows (ski-route.js wayOf).
    if (p.g) { r.g = p.g; r.lines = p.g.map(lineOf); r.bounds = L.latLngBounds(r.lines.flat()); r.info = null; }
    if (p.way) r.way = true;
    r.tags = { ...(r.tags || {}), ...(p.tags || {}) };
    // In French the notes can come after the square (tfFrDesc swaps them into the patch): read from the patch each time,
    // or a slow connection kept them in English until the app was opened again (code review 2026-12-28).
    if (window.tfLang && window.tfLang.lang === "fr") for (const k of Object.keys(p.tags || {})) if (k.startsWith("hand:")) Object.defineProperty(r.tags, k, { get: () => p.tags[k], set: (v) => { p.tags[k] = v; }, enumerable: true, configurable: true });
    if (p.links) r.links = [...(r.links || []), ...p.links.filter((l) => !(r.links || []).some((x) => x.u === l.u))];
  }
  // A typed search covers the whole home region, as when it was one file: its squares are loaded once, on the first
  // search (the rest of Canada stays square by square around the map).
  let homeAll = null;
  // Kept only once every home square came; tried again on the next search when ski data or a square was missing.
  const loadHomeAll = () => {
    if (homeAll) return homeAll;
    if (!ski) return Promise.resolve();
    return (homeAll = loadCanIdx().then(() => (canIdx ? loadCanada(L.latLngBounds([-90, -180], [90, 180]), HOME_DIR) : null)).then(() => {
      if (!canIdx || Object.keys(canIdx.tiles || {}).some((k) => k.startsWith(HOME_DIR) && !canGot.has(k))) homeAll = null;
    }));
  };
  // A Hokkaido Wilds hut and the same hut from OpenStreetMap (within 300 m): one pin, Hokkaido Wilds' (its notes),
  // keeping the OpenStreetMap hut's Japanese name.
  function dedupeHw(huts) {
    const hw = huts.filter((h) => h.src === "hw");
    if (!hw.length) return huts;
    return huts.filter((h) => {
      if (h.src === "hw") return true;
      const twin = hw.find((x) => Math.abs(x.lat - h.lat) < 0.003 && Math.abs(x.lon - h.lon) < 0.004 && map.distance([x.lat, x.lon], [h.lat, h.lon]) < 300);
      if (!twin) return true;
      const ja = (h.tags && h.tags["name:ja"]) || (/[\u3040-\u30ff\u4e00-\u9fff]/.test(h.name || "") ? h.name : "");
      if (ja && !twin.tags["name:ja"]) twin.tags["name:ja"] = ja;
      return false;
    });
  }
  // The home regions' squares at any zoom (the one file they came in showed them all); the rest only from CAN_MIN_Z.
  function loadCanadaView() {
    if (sport !== "ski" || !ski) return;
    const b = map.getBounds().pad(0.25);
    loadCanIdx().then(() => loadCanada(map.getBounds().pad(0.25), map.getZoom() < CAN_MIN_Z ? HOME_DIR : ""));
    // The squares around the map now: the next opening asks for them first (index.html tfSkiEarly).
    homeIdx().then((h) => {
      if (!h) return;
      const keys = JSON.stringify(Object.entries(h.tiles).filter(([, t]) => b.intersects(L.latLngBounds([t.box[0], t.box[1]], [t.box[2], t.box[3]]))).slice(0, 6).map(([k]) => HOME_DIR + k));
      if (keys !== lastKeys) try { localStorage.setItem("tf:skiLast", (lastKeys = keys)); } catch {}
    });
  }
  let lastKeys = "";
  map.on("moveend", loadCanadaView);
  // "Ski access" was every OpenStreetMap way tagged ski=yes with no piste type: some are trails to the skiing, but the
  // closed rings with no path tag are parking lots (Whistler Village's Lots 1 to 3, Diamond Head's lot). The nightly
  // job (scripts/build-winter.mjs) now sends those as d.parking points; files made before it are sorted out here the
  // same way. Lots within 800 m of a resort run are village or resort parking, not a trailhead: left out. So are
  // private ways and bits of trail under 100 m (a bridge, a mapping slip).
  const RESORT_LOT_M = 800;
  function tidyAccess(d) {
    const lots = [...(d.parking || [])];
    d.routes = (d.routes || []).filter((r) => {
      if (r.type !== "access") return true;
      const t = r.tags || {}, p = r.g[0];
      if (/^(private|no)$/.test(t.access || "")) return false;
      const closed = r.g.length === 1 && p.length >= 8 && Math.hypot((p[0] - p.at(-2)) * 110540, (p[1] - p.at(-1)) * 71000) < 15;
      if (closed && !t.highway) {
        let lat = 0, lon = 0;
        for (let i = 0; i < p.length - 2; i += 2) { lat += p[i]; lon += p[i + 1]; }
        const n = (p.length - 2) / 2;
        lots.push({ id: r.id, src: r.src, kind: "parking", name: r.name || t.description || "", lat: +(lat / n).toFixed(5), lon: +(lon / n).toFixed(5), tags: t });
        return false;
      }
      let m = 0;
      for (const g of r.g) for (let i = 2; i < g.length; i += 2) m += Math.hypot((g[i] - g[i - 2]) * 110540, (g[i + 1] - g[i - 1]) * 71000);
      return m >= 100;
    });
    const runs = (d.routes || []).filter((r) => r.type === "resort" || r.type === "offpiste");
    d.parking = lots.filter((h) => {
      const kx = Math.cos((h.lat * Math.PI) / 180) * 111320, lim = RESORT_LOT_M * RESORT_LOT_M;
      for (const r of runs) for (const g of r.g) for (let i = 0; i < g.length; i += 2) {
        const dx = (g[i + 1] - h.lon) * kx, dy = (g[i] - h.lat) * 110540;
        if (dx * dx + dy * dy < lim) return false;
      }
      return true;
    });
  }
  // A tap on a route, hut or start: its details, or, while planning a tour, the next point of the plan.
  // A tap on the map opens the card and brings it up on phones, as a tap on an empty spot does (alex 2026-10-30).
  // A named ski line tapped while drawing asks first, like a freeride line: add the whole line, or just a point there
  // (alex 2026-11-11: "make it so we can add a line when you draw your own line").
  const tap = (e, it) => {
    L.DomEvent.stopPropagation(e);
    if (plan.on && !plan.startFor && it.lines && !it.area && it.lat == null && nameOf(it)) { planOffer({ name: nameOf(it), kind: (TYPES[it.type] || TYPES.other).label, at: e.latlng, lines: it.lines, add: () => planRouteLine(it) }); return; }
    if (plan.on) planAdd(e.latlng); else { select(it); cardInView($("skDetail"), it.lat, it.lon); }
  };
  // Only the routes around the view are drawn (2.5 screens each way, more than the 3D maps copy: 2 screens): the home
  // region is ~10,000 routes, each line drawn twice, ~5,000 map layers at Whistler that the phone worked through on
  // every move and zoom (2 s target, alex 2026-11-30). The data stays whole, so the list, search and details see every
  // route. Once the view leaves that box or zooms in 3 steps, routes are added and taken away (cullSki); the computer's
  // web 3D (it copies every line, not only the near ones) draws them all.
  let skiBox = null, skiBoxZ = 0;
  // The same "phone" as map3d.js, which copies only the near lines on phones.
  const skiAll = () => !(matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600) && !!document.querySelector(".is3d");
  const skiNear = (box, r) => !box || r === selected || !r.bounds || box.intersects(r.bounds);
  function routeLayers(r) {
    const t = TYPES[r.type] || TYPES.other, sel = selected === r, out = [];
    for (const line of r.lines) {
      // An area (a bowl or zone mapped as a closed ring): a light fill with a thin outline, not a route to follow.
      if (r.area) {
        const a = L.polygon(line, { renderer: skiRenderer, color: sel ? "#ffe14d" : t.color, weight: sel ? 3 : 1.5, opacity: 0.9, dashArray: sel ? null : "5 4", fillColor: t.color, fillOpacity: sel ? 0.25 : 0.12 });
        a.bindTooltip(esc(nameOf(r) || t.label), { sticky: true });
        a.on("click", (e) => tap(e, r));
        out.push(a);
        continue;
      }
      out.push(L.polyline(line, { renderer: skiRenderer, color: sel ? "#ffe14d" : "#fff", weight: t.weight + (sel ? 6 : 3), opacity: sel ? 1 : 0.8, interactive: false }));
      const l = L.polyline(line, { renderer: skiRenderer, color: t.color, weight: t.weight + (sel ? 1.5 : 0), opacity: 1, dashArray: t.dashArray, label: r.name || "", planOffer: !!r.name });   // map3d.js: a tap while drawing reaches it
      l.bindTooltip(esc(nameOf(r) || t.label), { sticky: true });
      l.on("click", (e) => tap(e, r));
      out.push(l);
    }
    return out;
  }
  function cullSki() {
    if (sport !== "ski" || !ski) return;
    const box = skiAll() ? null : map.getBounds().pad(2.5);
    skiBox = box; skiBoxZ = map.getZoom();
    for (const r of ski.routes || []) {
      const want = typeOn(r.type) && skiNear(box, r);
      if (want && !r.layers) { r.layers = routeLayers(r); r.layers.forEach((l) => skiLayer.addLayer(l)); }
      else if (!want && r.layers) { r.layers.forEach((l) => skiLayer.removeLayer(l)); r.layers = null; }
    }
  }
  function drawSki() {
    skiLayer.clearLayers(); hutLayer.clearLayers();
    if (!ski) return;
    const box = skiAll() ? null : map.getBounds().pad(2.5);
    skiBox = box; skiBoxZ = map.getZoom();
    for (const r of ski.routes || []) {
      r.layers = null;
      if (!typeOn(r.type) || !skiNear(box, r)) continue;
      r.layers = routeLayers(r);
      r.layers.forEach((l) => skiLayer.addLayer(l));
    }
    hutDots = new Map();
    // Each hut is a small house pin (line-icons.js tfPinDot; alex 2026-12-12, Japan in Skiing 3D: "why in japan i still
    // see dot?", "it is not clear what it is"); the nearest get the big house pin instead (drawHutPins).
    if (shown.has("hut")) for (const h of ski.huts || []) {
      const ll = [h.lat, h.lon], o = { renderer: skiRenderer, label: h.name || "", labelZoom: 12.5, title: h.name || KIND[h.kind] || "Hut", tfSub: "Hut or cabin" };
      const m = window.tfPinDot ? window.tfPinDot(ll, Object.assign(o, { icon: "hut", c: HUT.color, side: selected === h ? 32 : 28, on: selected === h }))
        : L.circleMarker(ll, Object.assign(o, { radius: selected === h ? 9 : 6, color: "#fff", weight: 2, fillColor: HUT.color, fillOpacity: 1 }));
      hutDots.set(h, m);
      m.bindTooltip(esc(h.name || "Hut"));
      m.on("click", (e) => tap(e, h));
      hutLayer.addLayer(m);
    }
    drawHutNames();
    drawHutPins();
    drawParking();
    if (shown.has("tour")) for (const h of ski.starts || []) {
      const m = L.marker([h.lat, h.lon], { icon: L.divIcon({ className: "", html: `<span class="sk-pin tour${selected === h ? " on" : ""}" style="background:${START.color}">⛷</span>`, iconSize: [28, 28], iconAnchor: [14, 14] }) });
      const nm = h.name ? c2cName(h.name)[0] : "";   // the summit only, as in the lists: the way up is camptocamp's own French (alex's recording 2026-12-29, "Depuis Hortmans Gl. et traversée…" on the 3D map)
      m.bindTooltip(esc(nm || "camptocamp route"));
      m.on("add", () => { const el = m.getElement(); if (el) el.setAttribute("aria-label", nm || "Start of a camptocamp ski route"); });   // its name for screen readers (the tooltip is drawn only on hover)
      m.on("click", (e) => tap(e, h));
      hutLayer.addLayer(m);
    }
  }
  // Hut names beside the brown dots once zoomed in close (alex 2026-10-30); the 3D map writes them from the dots' label.
  const HUT_NAME_ZOOM = 13;
  const hutNames = L.layerGroup();
  function drawHutNames() {
    hutNames.clearLayers();
    if (sport !== "ski" || !ski || !shown.has("hut") || map.getZoom() < HUT_NAME_ZOOM) return;
    const box = map.getBounds().pad(0.3);
    for (const h of ski.huts || []) {
      if (!h.name || !box.contains([h.lat, h.lon])) continue;
      hutNames.addLayer(L.tooltip({ permanent: true, direction: "right", offset: [8, 0], className: "sk-hutname", interactive: false }).setLatLng([h.lat, h.lon]).setContent(esc(h.name)));
    }
  }
  map.on("moveend", () => { if (sport === "ski") { drawHutNames(); drawHutPins(); } });
  const skiRedraw = () => { if (sport === "ski" && ski && (skiBox ? !skiBox.contains(map.getBounds().pad(2)) || map.getZoom() - skiBoxZ >= 3 : !skiAll())) cullSki(); };
  map.on("moveend", skiRedraw);
  map.on("resize", skiRedraw);
  addEventListener("tf:3d", () => { if (sport === "ski" && ski && skiAll() && skiBox) cullSki(); else skiRedraw(); });
  // Zoomed in, each hut in view is also a brown house pin (a "Book" tag when it must be booked), on the 3D map too and
  // over the webcam pins: Kees and Claire Hut's small dot was hidden under the Russet Lake webcam (alex 2026-10-30,
  // "There is huts missing!"). The dots stay under them (3D names and taps, and zoomed out).
  const HUT_PIN_ZOOM = 10, HUT_PIN_MAX = 80;
  let hutDots = new Map();   // hut -> its small pin (drawSki)
  const hutPins = L.layerGroup();
  let hutGl = [];
  const HOUSE = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 1 7.6l1 1.2 1-.9V14.5h4v-4h2v4h4V7.9l1 .9 1-1.2z"/></svg>`;
  const mustBook = (h) => /^(required|members_only)$/.test((h.tags && h.tags.reservation) || "");
  const hutPin = (h) => `<span class="sk-hutpin${mustBook(h) ? " book" : ""}${selected === h ? " on" : ""}">${HOUSE}${mustBook(h) ? "<b>Book</b>" : ""}</span>`;
  function drawHutPins() {
    hutPins.clearLayers();
    hutGl.forEach((m) => m.remove()); hutGl = [];
    // A hut with its big house pin hides its small one, so it never shows twice (CLAUDE.md: no doubles on screen).
    const big = new Set();
    const hideSmall = () => {
      let changed = false;
      hutDots.forEach((m, h) => {
        const hide = big.has(h), o = m.options;
        if (!o.pin3d || !!o.tfHidden === hide) return;
        o.tfHidden = hide; o.opacity = o.fillOpacity = hide ? 0 : 1; changed = true;
        m.redraw();
      });
      // (straight to the 3D map's pins, without copying every route line again as a restyle would)
      if (changed && window.tf3dPins) window.tf3dPins();
    };
    if (sport !== "ski" || !ski || !shown.has("hut") || map.getZoom() < HUT_PIN_ZOOM) { hideSmall(); return; }
    // (the whole ground a tilted 3D map shows, on the computer and in native 3D alike, index.html tfSeen)
    const c = map.getCenter(), box = window.tfSeen ? window.tfSeen(0.2) : map.getBounds().pad(0.2), gl = window.trailMap3d;
    const near = (ski.huts || []).filter((h) => box.contains([h.lat, h.lon]))
      .map((h) => ({ h, d: map.distance(c, [h.lat, h.lon]) })).sort((a, b) => a.d - b.d).slice(0, HUT_PIN_MAX);
    near.forEach(({ h }) => big.add(h));
    hideSmall();
    for (const { h } of near) {
      const label = h.name || KIND[h.kind] || "Hut";
      const m = L.marker([h.lat, h.lon], { icon: L.divIcon({ className: "", html: hutPin(h), iconSize: [26, 32], iconAnchor: [13, 32] }), title: label, zIndexOffset: 1000 });
      m.on("click", (e) => tap(e, h));
      hutPins.addLayer(m);
      if (gl && window.maplibregl) {
        const el = document.createElement("div");
        el.className = "sk-hutgl"; el.title = label; el.innerHTML = hutPin(h);
        el.addEventListener("click", (e) => { e.stopPropagation(); if (plan.on) planAdd(L.latLng(h.lat, h.lon)); else { select(h); cardInView($("skDetail"), h.lat, h.lon); } });
        hutGl.push(new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -4], opacityWhenCovered: 1 }).setLngLat([h.lon, h.lat]).addTo(gl));
      }
    }
  }
  window.addEventListener("tf:map3d", () => setTimeout(drawHutPins, 0));
  window.addEventListener("tf:seen", () => { if (sport === "ski") drawHutPins(); });   // the 3D map moved by itself (map3d.js)
  // Trailhead parking pins, on the 3D map too (it doesn't show Leaflet markers).
  const parkLayer = L.layerGroup();
  let parkGl = [];
  const pLetter = () => (window.tfLineName && window.tfLineName("pletter", 15)) || "P";
  const parkPin = (h) => `<span class="sk-pin park${selected === h ? " on" : ""}" style="background:${PARK.color}">${pLetter()}</span>`;
  function drawParking() {
    parkLayer.clearLayers();
    parkGl.forEach((m) => m.remove()); parkGl = [];
    if (sport !== "ski" || !ski || !shown.has("park")) return;
    const gl = window.trailMap3d;
    for (const h of ski.parking || []) {
      const label = h.name || PARK.label;
      const m = L.marker([h.lat, h.lon], { icon: L.divIcon({ className: "", html: parkPin(h), iconSize: [28, 28], iconAnchor: [14, 14] }), title: label });
      m.bindTooltip(esc(label));
      m.on("click", (e) => tap(e, h));
      parkLayer.addLayer(m);
      if (gl && window.maplibregl) {
        const el = document.createElement("div");
        el.title = label; el.innerHTML = parkPin(h);
        el.addEventListener("click", (e) => { e.stopPropagation(); if (plan.on) planAdd(L.latLng(h.lat, h.lon)); else { select(h); cardInView($("skDetail"), h.lat, h.lon); } });
        parkGl.push(new maplibregl.Marker({ element: el, anchor: "center", opacityWhenCovered: 1 }).setLngLat([h.lon, h.lat]).addTo(gl));
      }
    }
  }
  window.addEventListener("tf:map3d", () => setTimeout(drawParking, 0));
  // The four buttons in the panel, and the Skiing switches in the map's Layers menu (under Map style, like Hunting's).
  const lm = document.createElement("div");
  lm.className = "lm-ski";
  lm.innerHTML = `<div class="lm-head">Skiing layers</div>` + GROUPS.map((x, i) => {
    const slot = x.slot ? `<div class="sk-slot" id="lmSkiSlot-${x.slot}"></div>` : "";
    const rows = `<div class="sk-rows${x.routes ? " sk-routes" : ""}${x.tiles ? " sk-tiles" : ""}" data-g="${i}"></div>`;
    const h = `<h4 class="sk-group"><span>${esc(x.g)}</span>${x.tut ? `<span data-tut-ids="${x.tut}" data-tut-small></span>` : ""}</h4>`;
    if (x.tiles) return `${h}<div class="sk-tilegrid">${slot}${rows}</div><div class="sk-palrow" id="skPalRow" hidden></div><p class="sk-note" id="skQuietNote" hidden>While a ground colour such as Avalanche risk is on, the other Skiing layers are off so the map stays fast. They come back when you turn it off.</p>`;
    return `${h}${x.slotAfter ? "" : slot}${rows}${x.slotAfter ? slot : ""}`;
  }).join("") + `<p class="sk-note">What the lines and pins mean: tap Key on the map.</p>`;
  const lmStyle = document.querySelector("#layersMenu .lm-style");
  if (lmStyle) lmStyle.after(lm); else if (avyBtn) avyBtn.before(lm);
  // Puts another file's switch in a group, drawn as a row like the others: icon (a symbol on a colour), label, switch.
  window.tfSkiSlot = (slot, btn, ic) => {
    const box = $("lmSkiSlot-" + slot);
    if (!box) return false;
    if (!btn.querySelector(".sk-lic")) btn.innerHTML = `<span class="sk-lic" style="background:${ic.bg}" aria-hidden="true">${ic.sym || ""}</span><b>${esc(ic.label)}</b>`;
    if (btn.parentElement !== box) box.append(btn);
    tapBack(btn);
    return true;
  };
  if (avyBtn) window.tfSkiSlot("avy", avyBtn, { label: "Avalanche risk", sym: "⚠", bg: "linear-gradient(135deg, #52ba4a, #fff300 40%, #f79218 70%, #ef1c29)" });
  // The colour icon of each row: what the layer looks like on the map.
  const SW_ICON = {
    hut: `background:${HUT.color};border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 1px #0004`,
    park: `background:${PARK.color};border-radius:6px;color:#fff;font-weight:800;font-size:13px;display:grid;place-items:center`,
    club: `background:${CLUB.color};border-radius:50%`,
    sledzone: "background:linear-gradient(135deg, color-mix(in srgb, #e03131 35%, transparent) 50%, color-mix(in srgb, #0b7285 25%, transparent) 50%);border:2px solid #e03131;border-radius:4px",   // closures (red) and watersheds (cyan), sled-zones.js
    glacier: "background:color-mix(in srgb, #74c0fc 45%, #fff);border:2px dashed #1c6fb8;border-radius:4px",   // glaciers.js
    snow: `background:${SNOW.color}`,
    slope: "background:linear-gradient(135deg, #f2e14c, #f59f00 35%, #e8392f 60%, #9c36b5 80%, #1c3faa)",
    aspect: "background:conic-gradient(#1c7ed6, #0ca678, #74b816, #fab005, #f76707, #e03131, #ae3ec9, #5c5fd6, #1c7ed6)",
    flats: "background:#38d9a9",
    elev: "background:linear-gradient(180deg, #9775fa, #ffd43b 50%, #51cf66)",
    fresh: "background:linear-gradient(135deg, #d0ebff, #748ffc 50%, #e64980)",
    snowfc1: "background:linear-gradient(135deg, #d0ebff, #748ffc 50%, #e64980)",
    snowfc2: "background:linear-gradient(135deg, #d0ebff, #748ffc 50%, #e64980)",
    snowfc: "background:linear-gradient(135deg, #d0ebff, #748ffc 50%, #e64980)",
    heat: `background:linear-gradient(135deg, ${HEAT.ramp.join(", ")})`,
    mine: `border:3px solid ${MINE.color}`,
  };
  const SW_SYM = { snow: "❄", park: "P", fresh: "❄", snowfc1: "🌨", snowfc2: "🌨", snowfc: "🌨" };
  const swIcon = (k) => {
    const t = TYPES[k];
    const st = t ? `border:3px ${t.dashArray ? "dashed" : "solid"} ${t.color}` : SW_ICON[k] || "";
    // Huts and snowmobile clubs: their map pin's drawing on its colour, the size of every other row's icon (phone test
    // 2026-12-25: huts still had the old brown dot, and the full-size sled pin sat out of line with the rows).
    const pic = { hut: ["hut", HUT.color], club: ["sled", CLUB.color] }[k], ln = pic && window.tfLineName && window.tfLineName(pic[0], 15);
    if (ln) return `<span class="sk-lic" style="background:${pic[1]}" aria-hidden="true">${ln}</span>`;
    return `<span class="sk-lic" style="${st}" aria-hidden="true">${SW_SYM[k] || ""}</span>`;
  };
  const SW_TITLE = {
    glacier: "Where glaciers are, from glacier inventories (Randolph Glacier Inventory in Canada, GLIMS in Japan): crevasses are possible on any glacier. The outlines are from older images, so edges can be off",
    sledzone: "Areas closed to snowmobiles by BC government orders and regulations (the Sea to Sky non-motorized winter zones, Wildlife Act closures such as mountain caribou areas), and BC's community watersheds (drinking water sources), from BC's open map data and BC Laws",
    tour: "Backcountry ski routes, with the trails that lead to them (dashed), like the Elfin Lakes Trail",
    park: "Where to leave the car for a ski tour. Village and ski resort lots aren't shown",
    heat: "Public OpenStreetMap GPS traces from December to April, roads and lifts left out",
    mine: "Your tours from My rides (import or record them there)",
    // Skiing bug hunt 2026-12-10: the angle the picked colours start at (the FATMAP colours start at 25°, not 27°).
    get slope() { return store.get("slopePal", "ca") === "fatmap" ? "Colours the slopes by steepness: 25° and up, where most avalanches start" : "Colours the slopes by steepness: 27° and up, where most avalanches start"; },
    snow: "Snow stations (BC snow pillows, Quebec's climate network, Environment Canada elsewhere): snow depth, new snow and temperature, every 2 hours",
    aspect: "Colours the slopes of 25° and more by the way they face, to match the forecast's problem aspects",
    flats: "Nearly flat ground (under 5°): where you may have to skate, pole or skin out, and where a splitboard has to switch to walk mode",
    elev: "The three heights of the avalanche forecast: below treeline, treeline and alpine, at the heights used for that area",
    fresh: "Snow that fell in the last 24 hours, in centimetres; where it rained instead, the rain in millimetres in greens. Split by each spot's height and the freezing level (Open-Meteo weather model). An estimate: the snow line can be off by a few hundred metres",
    snowfc1: "Snow coming in the next 24 hours, in centimetres; where rain comes instead, the rain in millimetres in greens. Split by each spot's height and Environment Canada's snow level (the freezing level where it has none), with Open-Meteo's amounts. An estimate: the snow line can be off by a few hundred metres",
    snowfc2: "Snow coming in the next 2 days, in centimetres; where rain comes instead, the rain in millimetres in greens. Split by each spot's height and Environment Canada's snow level (the freezing level where it has none), with Open-Meteo's amounts. An estimate: the snow line can be off by a few hundred metres",
    snowfc: "Snow coming in the next 3 days, in centimetres; where rain comes instead, the rain in millimetres in greens. Split by each spot's height and Environment Canada's snow level (the freezing level where it has none), with Open-Meteo's amounts. An estimate: the snow line can be off by a few hundred metres",
  };
  const thumbs = {};   // picture tiles' pictures (makeThumbs)
  function renderSwitches() {
    const al = avyBtn && thumbs.avy && avyBtn.querySelector(".sk-lic");
    if (al) { al.style.background = `url(${thumbs.avy}) center / cover`; al.textContent = ""; }
    $("skViews").innerHTML = Object.entries(VIEWS).map(([k, v]) => `<button type="button" class="sk-view" data-view="${k}" aria-pressed="${v.layers.some((x) => shown.has(x))}"><span class="ic" aria-hidden="true">${v.icon}</span>${esc(v.label)}<small>${esc(v.sub)}</small></button>`).join("");
    const row = (k) => {
      const on = shown.has(k), extra = k === "heat" && !heat ? (heatErr ? "Not ready yet" : "") : k === "snow" && snowErr ? "Not ready yet" : k === "mine" && !mine.length ? "None yet: record or import them in My tours (Saved)" : "";
      return `<label class="sk-layer"${SW_TITLE[k] ? ` title="${esc(SW_TITLE[k])}"` : ""}>${swIcon(k)}<span><b>${esc(LABEL(k))}</b>${extra ? `<small>${esc(extra)}</small>` : ""}</span><input type="checkbox" class="sk-sw" role="switch" data-k="${k}"${on ? " checked" : ""} aria-label="${esc(LABEL(k))}"></label>`;
    };
    // A picture tile: a small painted piece of real mountain showing the layer (thumbs, painted once the menu opens).
    const tile = (k) => {
      const on = shown.has(k), bg = thumbs[k] ? `background:url(${thumbs[k]}) center / cover` : (SW_ICON[k] || "");
      return `<label class="sk-tile"${SW_TITLE[k] ? ` title="${esc(SW_TITLE[k])}"` : ""}><span class="sk-thumb" style="${bg}" aria-hidden="true"></span><span class="sk-tcap">${esc(LABEL(k))}</span><input type="checkbox" class="sk-sw" role="switch" data-k="${k}"${on ? " checked" : ""} aria-label="${esc(LABEL(k))}"></label>`;
    };
    lm.querySelectorAll(".sk-rows").forEach((el) => { const g = GROUPS[el.dataset.g]; el.innerHTML = g.keys.map(g.tiles ? tile : row).join(""); });
    renderPalRow();
    // The other layers turned off by a ground colour (quietOthers) say so (alex 2026-12-01, Skiing review).
    const qn = $("skQuietNote"); if (qn) qn.hidden = !quiet.was;
  }
  function applySwitches() {
    // The last ground colour went off without the layers it turned off coming back (alex 2026-12-18): bring them back.
    if (quiet.was && !groundOn()) bringBack();
    store.set("skiLayers2", [...shown]);
    if (shown.has("snow")) loadSnow();
    renderSwitches(); drawSki(); renderList(); refreshHeat(); refreshSlope(); refreshTerrainLayers(); refreshMoreLayers(); drawMine(); drawClubs(); drawSnow(); renderClubs(); renderForecast(); renderSkiKey();
    window.dispatchEvent(new Event("tf:ski-layers"));   // sled-zones.js
  }
  // The map key in Skiing: what each line, dot and pin on the map is, for the layers that are on (alex 2026-10-24:
  // "What are those?" about the brown hut dots). Folded by default, like the MTB trail colours key.
  const skiKey = L.control({ position: "bottomleft" });   // "Key", bottom left, like every sport
  skiKey.onAdd = () => {
    const el = L.DomUtil.create("details", "legend sk-key");
    el.innerHTML = `<summary><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 3 2 8l10 5 10-5z M2 13l10 5 10-5 M2 17.5l10 5 10-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Key</summary><ul id="skKeyList"></ul><p class="lg-note">Tap any line or pin on the map to see what it is.</p>`;
    L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el);
    return el;
  };
  skiKey.addTo(map);
  function renderSkiKey() {
    const ul = $("skKeyList");
    if (!ul) return;
    const line = (t) => `<li><span class="sk-kic"><i style="background:${t.dashArray ? `repeating-linear-gradient(90deg, ${t.color} 0 6px, transparent 6px 10px)` : t.color}"></i></span>${esc(t.label)}</li>`;
    const pin = (c, ic, label) => `<li><span class="sk-kic"><span class="sk-pin" style="background:${c}">${ic}</span></span>${esc(label)}</li>`;
    ul.innerHTML = Object.keys(TYPES).filter((k) => typeOn(k)).map((k) => line(TYPES[k])).join("")
      + (shown.has("hut") ? `<li><span class="sk-kic">${window.tfPin ? window.tfPin("hut", { c: HUT.color, size: "sm" }) : `<span class="sk-kdot" style="background:${HUT.color}"></span>`}</span>Huts, cabins and shelters (small brown pins; big house pins when zoomed in, “Book” when they must be booked ahead)</li>` : "")
      + (shown.has("park") ? `<li><span class="sk-kic"><span class="sk-pin park" style="background:${PARK.color}">${pLetter()}</span></span>Trailhead parking</li>` : "")
      + (shown.has("tour") ? pin(START.color, "⛷", "Start of a camptocamp ski route") : "")
      + (shown.has("club") && !document.body.classList.contains("tf-in-jp") ? `<li><span class="sk-kic">${window.tfPin ? window.tfPin("sled", { c: CLUB.color, size: "sm" }) : `<span class="sk-kdot" style="background:${CLUB.color}"></span>`}</span>Snowmobile club staging areas (trail pass where the club charges)</li>` : "")
      + (shown.has("snow") ? `<li><span class="sk-kic"><span class="sk-snow">❄</span></span>${esc(SNOW.label)}: snow depth</li>` : "")
      + (shown.has("mine") ? line(MINE) : "")
      + (pinLayer.getLayers().length ? `<li><span class="sk-kic"><span class="sk-kdot" style="background:#2f9e44"></span><span class="sk-kdot" style="background:#e03131;margin-left:3px"></span></span>Start and top of the tour you opened</li>` : "")
      + (window.tfSkiKeyExtra || []).map((f) => { try { return f() || ""; } catch { return ""; } }).join("")   // other files' layers (lifts.js)
      || `<li>No ski layers on. Turn some on in Layers.</li>`;
  }
  renderSkiKey();
  window.tfSkiKeyRender = renderSkiKey;
  $("skViews").addEventListener("click", (e) => {
    const b = e.target.closest("[data-view]"); if (!b) return;
    const view = VIEWS[b.dataset.view], v = view.layers, on = v.some((k) => shown.has(k));
    v.forEach((k) => (on ? shown.delete(k) : (view.quiet || []).includes(k) || shown.add(k)));
    if (!on && b.dataset.view === "sled") loadClubs();
    if (b.dataset.view === "sled") window.dispatchEvent(new CustomEvent("tf:sled-view", { detail: !on }));   // index.html: its plain forest roads
    applySwitches();
  });
  lm.addEventListener("change", (e) => {
    const b = e.target.closest("[data-k]"); if (!b) return;
    const k = b.dataset.k;
    if (b.checked) shown.add(k); else shown.delete(k);
    const off = b.checked ? oneGround(k) : [];
    if (GROUND.includes(k)) (b.checked ? quietOthers : bringBack)();
    if (k === "club" && b.checked) loadClubs();
    applySwitches();
    if (off.includes("avy")) refreshAvy();
  });
  // The list under the map: Routes or Huts, nearest the middle of the map first, each with how far it is, how long it
  // is and how hard (alex 2026-10-24: "make it user friendly, nice to use"). Typing a name searches everything shown,
  // not only the view.
  let listTab = store.get("skiTab", "routes") === "huts" ? "huts" : "routes", findText = "";
  const DIFF_PILL = { novice: ["●", "Beginner", "#2f9e44"], easy: ["●", "Easy", "#2f9e44"], intermediate: ["■", "Intermediate", "#1971c2"],
    advanced: ["◆", "Advanced", "var(--fg)"], expert: ["◆◆", "Expert", "var(--fg)"], extreme: ["◆◆", "Extreme", "#c92a2a"], freeride: ["◆", "Freeride", "#d9480f"] };
  const diffPill = (d) => { const x = DIFF_PILL[d]; return x ? `<span class="sk-diff" style="--c:${x[2]}"><i aria-hidden="true">${x[0]}</i>${x[1]}</span>` : ""; };
  const fmtAway = (m) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.dist(m) : (m < 950 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : m < 9500 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`));
  // Metres from a point to the closest point of a route (every few points of a long line: plenty for a list).
  function awayM(lat, lon, rs) {
    const kx = Math.cos((lat * Math.PI) / 180) * 111320;
    let best = Infinity;
    for (const r of rs) for (const line of r.lines) {
      const step = Math.max(1, line.length >> 5);
      for (let i = 0; i < line.length; i += step) { const dx = (line[i][1] - lon) * kx, dy = (line[i][0] - lat) * 110540, d = dx * dx + dy * dy; if (d < best) best = d; }
    }
    const m = Math.sqrt(best);
    return m > 1e6 && m < Infinity ? map.distance([lat, lon], rs[0].lines[0][0]) : m;   // far (Japan from Canada): round the earth, as flat sums go the long way
  }
  const ptAway = (lat, lon, h) => Math.abs(h.lon - lon) > 15 ? map.distance([lat, lon], [h.lat, h.lon]) : Math.hypot((h.lon - lon) * Math.cos((lat * Math.PI) / 180) * 111320, (h.lat - lat) * 110540);
  // camptocamp names are "Summit : way up": the summit is the title, the way up goes under it.
  const c2cName = (n) => { const i = (n || "").indexOf(" : "); return i > 0 ? [n.slice(0, i), n.slice(i + 3)] : [n || "camptocamp route", ""]; };
  const KIND = { alpine_hut: "Alpine hut", wilderness_hut: "Backcountry cabin", shelter: "Shelter", basic_hut: "Hut", cabin: "Cabin", parking: "Trailhead parking", trailhead: "Trailhead" };
  // One plain line at the top of a hut's details: what the brown dot on the map is.
  // Hokkaido Wilds' huts are of every kind (free refuges, club huts, a lodge's dormitory, one closed in winter): not all
  // "staffed or bookable" (Japan report E8, 2026-12-16), so their card says what the page is for.
  const HW_HUT = "A mountain hut listed by Hokkaido Wilds: its page says whether it's open in winter, how to book and what it costs.";
  const HUT_ABOUT = {
    alpine_hut: "A staffed or bookable mountain hut, for staying overnight on a ski tour.",
    wilderness_hut: "A backcountry cabin you ski or hike to: an unstaffed place to warm up or spend the night.",
    shelter: "A small shelter from the weather, usually not for sleeping in.",
    basic_hut: "A simple backcountry hut you ski or hike to.",
    cabin: "A cabin in the backcountry. It may be private: check before using it.",
    parking: "Where to leave the car to start a ski tour. Winter plowing isn't guaranteed: check the road before you drive up.",
    trailhead: "Where a ski tour or approach trail starts. Check the road and parking before you drive up.",
  };
  // Same-name pieces: which are one line, and which are far apart (Skiing bug hunt 2026-12-10, A8a, A8b). A name and a type
  // alone made one entry, one card and one light of six "Home Run" runs up to 464 km apart, and added side-by-side lines
  // end to end ("Cougar Creek East" at Rogers Pass: two lines 100 to 150 m apart read as one 2.9 km tour; the forks of
  // "Bonney Moraines"). Sections of one line share an end (an OSM way split at a node, as the Singing Pass Trail's two)
  // or meet end to end within 100 m without forking back alongside each other.
  const pcEnds = (r) => (r.lines || []).filter((l) => l.length > 1).map((l) => [l[0], l.at(-1)]);
  function pcJoin(a, b) {
    for (const [a0, a1] of pcEnds(a)) for (const [b0, b1] of pcEnds(b))
      for (const [pa, fa] of [[a0, a1], [a1, a0]]) for (const [pb, fb] of [[b0, b1], [b1, b0]]) {
        const d = T.dist(pa, pb);
        if (d >= 100) continue;
        if (d < 5) return true;
        const c = T.dist(fa, fb);
        if (c < 100 || c > Math.max(T.dist(pa, fa), T.dist(pb, fb))) return true;   // a loop, or a line that goes on (not a fork)
      }
    return false;
  }
  // Within about 1 km of each other (their boxes): the same place.
  const pcNear = (a, b) => { const p = a.bounds, q = b.bounds; if (!p || !q) return false; const dy = 0.009, dx = dy / Math.cos((p.getSouth() * Math.PI) / 180);
    return p.getSouth() - dy <= q.getNorth() && q.getSouth() - dy <= p.getNorth() && p.getWest() - dx <= q.getEast() && q.getWest() - dx <= p.getEast(); };
  // The pieces in sets joined by test, each in the order given.
  function pcSets(g, test) {
    const up = g.map((_, i) => i), top = (i) => (up[i] === i ? i : (up[i] = top(up[i])));
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (top(i) !== top(j) && test(g[i], g[j])) up[top(i)] = top(j);
    const m = new Map();
    g.forEach((r, i) => { const k = top(i); if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.values()];
  }
  const sumKm = (g) => g.reduce((s, r) => s + km(r), 0);
  // A name group as places (pieces near each other), each a list of its pieces with .lns, its lines, longest first (so a
  // place's first piece is on its longest line).
  const placesOf = (g) => (g.length < 2 ? [g] : pcSets(g, pcNear)).map((p) => {
    const ls = p.length < 2 ? [p] : pcSets(p, pcJoin).sort((x, y) => sumKm(y) - sumKm(x)), out = ls.flat();
    out.lns = ls;
    return out;
  });
  // The line of a place that piece r is on, r first.
  const pcLineOf = (p, r) => { const l = (p.lns || [p]).find((x) => x.includes(r)) || [r]; return [r, ...l.filter((x) => x !== r)]; };
  // The same-name pieces loaded around piece r: its place.
  const placeOf = (r) => (!r.name || !ski ? null : placesOf((ski.routes || []).filter((x) => x.type === r.type && x.name && x.name.toLowerCase() === r.name.toLowerCase())).find((p) => p.includes(r)) || null);
  // ---------- the trip planner light ----------
  // Avalanche Canada's Avaluator chart (ski-terrain.js): the day's danger rating in the bands a route goes through,
  // with its terrain class, gives Normal caution, Extra caution or Not recommended (alex 2026-10-24: "be a reference
  // on avalanche forecast and management").
  // A list entry's terrain (pieces with the same name): the hardest class of its pieces, its lowest and highest points.
  function groupTerrain(g) {
    let c = 0, lo = Infinity, hi = -Infinity, top = null, k30 = 0, k35 = 0, ab = 0, tr = 0;
    for (const r of g) {
      const t = terrain && terrain[r.id];
      if (!t) continue;
      c = Math.max(c, t.c); lo = Math.min(lo, t.lo); k30 += t.k30 || 0; k35 += t.k35 || 0; ab += t.ab || 0; tr += t.tr || 0;
      if (t.hi > hi) { hi = t.hi; top = t.top; }
    }
    if (!c) return null;
    // Pieces of one route add up: four short stretches under steep slopes are one long one.
    const sum = { km30: k30, km35: k35, above: ab, traps: tr };
    // An official ATES rating (r.ates = { cls, src, url }, from a park's own ratings) wins over the estimate.
    const off = g.find((r) => r.ates && r.ates.cls >= 1 && r.ates.cls <= 3);
    // Under 1 km the terrain map can't tell a class (a short expert couloir read Simple, so Normal caution: Skiing review,
    // alex chose 2026-12-01): class 0, "not estimated", and no trip planner light. An official rating still counts.
    // A guidebook's class (data/ski-hand "hand:cls") is a sourced fact too: kept.
    if (!off && !g.some((r) => r.tags && r.tags["hand:cls"]) && isShort(g.reduce((s, r) => s + km(r), 0))) return { c: 0, short: true, official: null, lo, hi, top, ...sum };
    return { c: off ? off.ates.cls : Math.max(c, T.terrainClass(sum).c), official: off ? off.ates : null, lo, hi, top, ...sum };
  }
  // A line too short for the terrain class (km): under 1 km.
  const SHORT_KM = 1, isShort = (k) => k > 0 && k < SHORT_KM;
  const SHORT_WHY = (IMP() ? "Under 0.62 mi" : "Under 1 km") + ": too short to estimate a terrain class from the terrain map, so no trip planner light.";
  // The forecast for a spot on a day: { r: the highest rating from lo to hi m (0 = none), band, area, d: the day },
  // or null when there's no forecast there (or it has expired). The day: the one shown on the map (dayOf, the same
  // date everywhere), or dayIdx, a day by its place in this area's own list.
  function dangerAt(lat, lon, lo, hi, dayIdx) {
    const a = avy || example ? areaAt(lat, lon) : null, f = a && a.forecast;
    if (!f || !f.days || !f.days.length) return null;
    if (!example && f.validUntil && new Date(f.validUntil) < new Date()) return null;
    const d = dayIdx == null ? dayOf(f) : f.days[Math.min(dayIdx, f.days.length - 1)];
    return d ? { ...T.dangerIn(d, a.bands, lo, hi), area: a, d } : null;
  }
  // The Avaluator light for a route's danger (dangerAt) and terrain class, or -1: none without a rating in every band
  // the route goes through (a band with "Early season" or "No rating" leaves its danger unknown there).
  // On Challenging or Complex terrain the light reads the day's highest band rating, as Avalanche Canada's trip planner
  // does (T.chartDanger); the rating stays the one Avalanche Canada gave that band, named with its band (liftNote).
  const chartOf = (dg, c) => (T.chartDanger ? T.chartDanger(dg, c) : dg);
  // None in Japan: the network's own rating and link only (T.ratingOnly, alex 2027-01-02).
  const noLight = (a) => !!(T.ratingOnly && a && T.ratingOnly(a.forecast || a));
  const lightOf = (dg, c) => (dg && dg.r && !noLight(dg.area) && !(dg.gaps && dg.gaps.length) ? T.light(chartOf(dg, c).r, c) : -1);
  const liftNote = (cd, short) => (cd && cd.lifted ? short ? `<span>The trip planner light uses the day's highest rating, as Avalanche Canada's trip planner does on challenging and complex terrain.</span>` : `<span>The trip planner light uses the day's highest rating, as Avalanche Canada's trip planner does on challenging and complex terrain:</span> <span>${esc(DANGER[cd.r].label.replace(/^\d /, ""))} ${inBand(cd.band)}</span>` : "");
  function riskOf(g) {
    const t = groupTerrain(g);
    if (!t) return null;
    // No light from the simulated example in the list or Ask's rows (Skiing bug hunt 2026-12-10, B11): nothing there says
    // it is an example, so they show the terrain class only. The route's card names it ("Avalanche check (example forecast)").
    const dg = t.top && !example ? dangerAt(t.top[0], t.top[1], t.lo, t.hi) : null;
    return { ...t, dg, l: noTrip(g[0]) ? -1 : lightOf(dg, t.c) };
  }
  // No trip planner light, no Watch and no ski-touring time on resort runs, nordic trails and snowmobile trails (Skiing bug
  // hunt 2026-12-10, B6: the Avaluator chart is for backcountry terrain; the nightly job rates only tours, approaches,
  // snowshoe and other winter routes). Freeride lines (freeride.js) keep what they show. The forecast table stays.
  const NO_TRIP = { resort: "The trip planner light is for backcountry terrain, not resort runs.", nordic: "The trip planner light is for backcountry terrain, not nordic trails.", snowmobile: "The trip planner light is for backcountry terrain, not snowmobile trails." };
  const noTrip = (r) => !!r && r.lat == null && !!NO_TRIP[r.type] && !(window.tfFreeride && window.tfFreeride.isFree && window.tfFreeride.isFree(r));
  // A place with several lines (A8a, A8b): the hardest of its lines' own, not their pieces added up.
  const placeRisk = (p) => (p.lns && p.lns.length > 1 ? p.lns.map(riskOf).filter(Boolean).sort((a, b) => b.c - a.c || b.l - a.l)[0] || null : riskOf(p));
  // The light's day, named when it isn't today ("Fri:"): the list's lights go by the day shown on the map (a day picked on
  // the avalanche card, an evening bulletin already on tomorrow) while the card's Conditions go by today's date, and
  // nothing said which day a light was for (Skiing bug hunt 2026-12-10, B3). In the page's language; nothing for today.
  // (eve: on a card whose Conditions open on tomorrow from 4 pm there, today's light says its day too)
  const lightDay = (d, f, eve) => (d && d.date && (d.date !== fcDay(f) || (eve && firstDay(zHour(new Date(), f && f.tz)) > 0)) && /^\d{4}-\d\d-\d\d$/.test(d.date) ? `<span>${esc(whenFmt(d.date + "T12:00", { weekday: "short" }))}:</span> ` : "");
  const lightPill = (l, d, f) => { const x = T.LIGHTS[l]; return `<span class="sk-light" style="--c:${x.color}"><i aria-hidden="true"></i>${lightDay(d, f)}<span>${x.label}</span></span>`; };
  // An estimated class says so on the pill itself, not only in a tooltip phones never show (Skiing review 2026-12-01).
  const classPill = (c, title) => { const x = T.CLASSES[c];
    if (!x) return `<span class="sk-ates" style="--c:#868e96" title="${esc(SHORT_WHY.split(", so no")[0])}.">Not estimated</span>`;   // a short line (class 0)
    return `<span class="sk-ates" style="--c:${x.color}" title="${esc(title || "Avalanche terrain, estimated")}">${x.label}${title ? "" : ` <small class="sk-est">estimate</small>`}</span>`; };
  const riskPill = (k) => (!k ? "" : k.l >= 0 ? lightPill(k.l, k.dg && k.dg.d, k.dg && k.dg.area && k.dg.area.forecast) : classPill(k.c, k.official ? "Official ATES rating" : ""));
  // Lowest risk first: by the light when there's a rating, else by the terrain class; routes not rated yet last.
  let sortSafe = store.get("skiSort", "near") === "safe";
  const riskRank = (x) => (!x.k ? 5 : x.k.l >= 0 ? x.k.l : x.k.c ? x.k.c - 1 : 4);
  $("skSort").addEventListener("click", () => { sortSafe = !sortSafe; store.set("skiSort", sortSafe ? "safe" : "near"); renderList(); });
  // The list opens short (alex 2026-11-11 "list too long": 100 rows to scroll past at Whistler). 10 at first,
  // "Show more" adds 20; back to 10 when the map moves, the tab, the sort or the search changes.
  const LIST_FIRST = 10, LIST_STEP = 20;
  let listLimit = LIST_FIRST, listKey = "";
  function renderList() {
    const list = $("skList");
    if (!ski) { $("skCount").textContent = ""; list.innerHTML = `<li class="sk-empty">${skiErr ? "The ski route list isn't on the site yet (it's collected every night). Try again later." : "Loading ski routes…"}</li>`; return; }
    const b = map.getBounds(), c = map.getCenter(), q = findText.trim().toLowerCase();
    // No routes list in the panel (alex 2026-11-11: "show no route there, users will find it on the map"): it shows
    // only while a name is typed in the search box.
    const wrap = list.closest(".sk-listwrap");
    if (wrap) wrap.hidden = !q;
    if (!q) { list.innerHTML = ""; return; }
    loadHomeAll();
    const has = (n) => (n || "").toLowerCase().includes(q);
    const inView = (r) => b.intersects(r.bounds);
    // Pieces with the same name and type are one entry.
    const groups = new Map();
    // Resort runs stay on the map but out of the list (alex 2026-11-11 "take the ski route out of there": 100 Whistler
    // runs pushed the touring routes away). Only when Resorts is the one thing on, or a search names a run, are they listed.
    const runsOnly = ![...shown].some((t) => TYPES[t] && t !== "resort" && t !== "offpiste");
    for (const r of ski.routes || []) {
      if (!q && !runsOnly && (r.type === "resort" || r.type === "offpiste")) continue;
      if (!typeOn(r.type) || (q ? !has(nameOf(r)) && !has(r.tags && r.tags["hand:aka"]) : !inView(r))) continue;
      const key = r.name ? r.type + "|" + r.name.toLowerCase() : r.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    const starts = (shown.has("tour") ? ski.starts || [] : []).filter((h) => (q ? has(h.name) : b.contains([h.lat, h.lon])));
    // Huts are few and far apart: count the ones around the view too, so a tight view of a village doesn't say "Huts 0"
    // (app review 2026-11-02, Whistler).
    const hb = b.pad(1);
    const huts = (shown.has("hut") ? ski.huts || [] : []).filter((h) => (q ? has(h.name) : hb.contains([h.lat, h.lon])));
    // In Touring, plain winter routes (valley walking and nordic loops at Lost Lake...) go after the ski tours: the list
    // opened with Nature Walking Trail, Tin Pants and Gipsy Drum at Whistler (app review 2026-11-02).
    const plainLast = (x) => (shown.has("tour") && x.g && x.g[0].type === "other" ? 1 : 0);
    // A route with no name and no peak close by goes after the named ones.
    // Each place a name is used in is its own entry, its lines not added up (Skiing bug hunt 2026-12-10, A8a, A8b).
    const routes = [...[...groups.values()].flatMap(placesOf).map((g) => ({ g, d: awayM(c.lat, c.lng, g), anon: !nameOf(g[0]), k: placeRisk(g) })), ...starts.map((h) => ({ h, d: ptAway(c.lat, c.lng, h), anon: false }))]
      .sort((x, y) => x.anon - y.anon || plainLast(x) - plainLast(y) || (sortSafe ? riskRank(x) - riskRank(y) : 0) || x.d - y.d);
    const hutRows = huts.map((h) => ({ h, d: ptAway(c.lat, c.lng, h) })).sort((x, y) => x.d - y.d);
    const tabs = $("skTabs");
    tabs.hidden = !shown.has("hut");
    if (tabs.hidden) listTab = "routes";
    tabs.querySelectorAll("[data-tab]").forEach((t) => {
      const n = t.dataset.tab === "huts" ? hutRows.length : routes.length;
      t.setAttribute("aria-selected", String(t.dataset.tab === listTab));
      t.innerHTML = `${t.dataset.tab === "huts" ? "Huts" : "Routes"} <b>${n}</b>`;
    });
    const rows = listTab === "huts" ? hutRows : routes;
    const key = [listTab, q, sortSafe, map.getZoom().toFixed(1), c.lat.toFixed(3), c.lng.toFixed(3)].join("|");
    if (key !== listKey) { listKey = key; listLimit = LIST_FIRST; }
    const selAt = rows.findIndex((x) => (x.g ? x.g.includes(selected) : selected && selected === x.h));
    const MAX = Math.min(rows.length, Math.max(listLimit, selAt + 1));
    const what = listTab === "huts" ? "hut" : "route";
    const rated = listTab === "routes" && routes.some((x) => x.k), safe = sortSafe && rated;
    $("skSort").hidden = !rated;
    const jpSort = inJapan(c.lat, c.lng);   // (no light there: the terrain class alone)
    $("skSort").textContent = safe ? jpSort ? "Sort: terrain class ⇅" : "Sort: trip planner ⇅" : "Sort: nearest ⇅";
    $("skSort").title = safe ? "Sort by distance instead" : jpSort ? "Terrain class order: Simple first, then Challenging, then Complex (estimates)" : "Trip planner order: Normal caution first, then Extra caution, then Not recommended, or the terrain class when there's no rating";
    // Nothing counted while the routes are still loading ("0 routes named" over "Loading ski routes…"), and the distance
    // says where it is from (Skiing bug hunt 2026-12-10, C14).
    $("skCount").textContent = q ? (!rows.length && canPending ? "" : `${rows.length} ${what}${rows.length === 1 ? "" : "s"} named “${findText.trim()}”, ${safe ? jpSort ? "terrain class order" : "trip planner order" : "nearest the middle of the map first"}`)
      : rows.length ? (safe ? jpSort ? "Terrain class order (Simple first), then nearest. Tap one for its details." : "Trip planner order (Normal caution first), then nearest. Tap one for its details." : "Nearest the middle of the map first. Tap one for its details.") : "";
    // The kind of route only when it isn't the list's usual kind (in Touring nearly all are ski touring).
    const kinds = new Map();
    for (const x of rows) if (x.g) kinds.set(x.g[0].type, (kinds.get(x.g[0].type) || 0) + 1);
    const usual = [...kinds].sort((a, b2) => b2[1] - a[1])[0]?.[0];
    const away = (d) => `<span class="sk-away">${fmtAway(d)}<small>away</small></span>`;
    list.innerHTML = rows.slice(0, MAX).map((x, i) => {
      const cur = x.g ? x.g.includes(selected) : selected === x.h;
      let ic, nm, sub;
      if (x.g) {
        const r = x.g[0], t = TYPES[r.type] || TYPES.other, nl = x.g.lns ? x.g.lns.length : 1, len = nl > 1 ? 0 : x.g.reduce((s2, y) => s2 + km(y), 0);
        ic = `<span class="sk-ic"><span class="sk-sw" style="background:${t.color}"></span></span>`;
        nm = esc(nameOf(r) || "Unnamed " + t.label.toLowerCase());
        sub = [riskPill(x.k), isUphill(r) ? "Uphill (skin track)" : r.walk ? WALK_LABEL : r.type !== usual && esc(SHORT[r.type] || t.label), r.area ? "bowl or area" : nl > 1 ? `${nl} lines` : len >= 0.05 ? `${uKmN(len)} long` : "", diffPill(r.diff)].filter(Boolean).join(" · ");
      } else if (x.h.src === "c2c") {
        const [top, way] = c2cName(x.h.name), tg = x.h.tags || {};
        ic = `<span class="sk-ic"><span class="sk-pin" style="background:${START.color}">⛷</span></span>`;
        nm = esc(top);
        sub = [tg.climb && "↑ " + esc(tg.climb), tg["ski rating"] && "rated " + esc(tg["ski rating"]), way && esc(way)].filter(Boolean).join(" · ");
      } else {
        const ele = x.h.tags?.ele && parseFloat(x.h.tags.ele);
        ic = `<span class="sk-ic"><span class="sk-dot" style="background:${HUT.color}"></span></span>`;
        nm = esc(x.h.name || "Hut");
        sub = [esc(KIND[x.h.kind] || "Hut"), x.h.tags?.["hut:closed"] ? "<b>Listed as closed</b>" : "", ele ? fmtM(ele) + " high" : "", x.h.tags?.capacity ? `sleeps ${esc(x.h.tags.capacity)}` : "",
          mustBook(x.h) ? "<b>book ahead</b>" : x.h.tags?.reservation === "no" ? "no booking" : ""].filter(Boolean).join(" · ");
      }
      return `<li><button type="button" data-i="${i}"${cur ? ' aria-current="true"' : ""}>${ic}<span class="sk-tx"><span class="nm">${nm}</span><span class="sub">${sub}</span></span>${away(x.d)}</button></li>`;
    }).join("")
      + (rows.length > MAX ? `<li class="sk-showmore"><button type="button" class="sk-more-btn" id="skListMore">Show ${Math.min(LIST_STEP, rows.length - MAX)} more</button><span>${rows.length - MAX} more in view</span></li>` : "")
      + (!rows.length ? `<li class="sk-empty">${canPending ? "Loading ski routes…" : q ? `Nothing named “${esc(findText.trim())}” in what's shown.` : listTab === "huts" ? "No huts in view. Zoom out or move the map." : shown.has("heat") ? "No mapped ski routes in view. The heatmap shows where people have toured here." : `<span>No mapped ski routes in view. Zoom out, or turn on the ski heatmap: it shows where people tour even where no route is mapped.</span> <button type="button" class="linkish" id="skHeatOn">Show the ski heatmap</button>`}</li>` : "");
    const moreBtn = $("skListMore");
    if (moreBtn) moreBtn.addEventListener("click", () => { listLimit = MAX + LIST_STEP; renderList(); });
    const heatBtn = $("skHeatOn");
    if (heatBtn) heatBtn.addEventListener("click", () => { shown.add("heat"); const off = oneGround("heat"); applySwitches(); if (off.includes("avy")) refreshAvy(); });
    list.querySelectorAll("button[data-i]").forEach((bt) => bt.addEventListener("click", () => { const x = rows[+bt.dataset.i]; select(x.g || x.h, true); }));
  }
  $("skTabs").addEventListener("click", (e) => {
    const t = e.target.closest("[data-tab]"); if (!t) return;
    listTab = t.dataset.tab; store.set("skiTab", listTab); renderList();
  });
  // The list and places are redrawn once the typing pauses (120 ms), like MTB's search: redrawn on every letter, the
  // letters lagged 130-390 ms each behind the fingers on a slowed phone (app test 2026-11-11). An emptied box is at once.
  let findTimer = 0;
  const findNow = () => { clearTimeout(findTimer); findTimer = 0; renderList(); renderPlaces(); };
  $("skFind").addEventListener("input", (e) => { findText = e.target.value; clearTimeout(findTimer); if (!findText.trim()) findNow(); else findTimer = setTimeout(findNow, 120); });
  // One search box at the top of Skiing, like every other sport (alex 2026-11-03: "can we add a search option like
  // every sport"). While typing, what matches shows right under the box: ski resorts, backcountry areas, heli and cat
  // skiing (ski-areas.js, helicat.js), slackcountry and freeride lines, routes and huts, then Canadian towns
  // (place-search.js). Go or Enter asks OpenStreetMap for any other place: a region, range or mountain ("Chic-Chocs",
  // "Rogers Pass") jumps the map there and the list fills with what's near it (alex 2026-10-26: "add search an region").
  let placeQ = "", placeFound = null, placeRows = [], placeLocal = 0;   // placeLocal: the app's own hits for the words typed
  let resorts = [], slack = [], past = false;   // past: the empty box shows the recent searches
  // Japan's ski resorts by name (data/jp-resorts.json, scripts/jp-resort-list.mjs), so one shows as it's typed wherever
  // the map is: its lifts and name tag come only once the map is there (alex 2026-12-22, recording from Squamish:
  // "Niseko" looked for on the network for 3 s, the resort never in the list). "Niseko" and "Hakuba" are several resorts.
  let jpRes = [], jpResP = null;
  const JP_WORDS = /\b(ski|snow|resort|area|park|field)\b/g, jpCore = (n) => plain(n).replace(JP_WORDS, " ").replace(/\s+/g, " ").trim();
  const loadJpRes = () => jpResP || (jpResP = fetch("data/jp-resorts.json").then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((d) => {
    const pad = (b) => [b[0] - 0.006, b[1] + 0.006, b[2] - 0.008, b[3] + 0.008];
    jpRes = [...(d.places || []).map(([name, , b, n]) => ({ name, n, bb: pad(b), lat: (b[0] + b[1]) / 2, lon: (b[2] + b[3]) / 2 })),
      ...(d.resorts || []).map(([name, , lat, lon, b, lifts, part]) => ({ name, lifts, lat, lon, bb: pad(b), full: part ? `${part.split(" ")[0]} ${name}` : "" }))];
    if (findText.trim()) renderPlaces();
  }).catch(() => { jpResP = null; }));
  // In Japan the list is kept for no signal too.
  window.addEventListener("tf:jp", () => { renderSkiKey(); if (document.body.classList.contains("tf-in-jp")) loadJpRes(); });
  for (const ev of ["focus", "click"]) $("skFind").addEventListener(ev, () => { if (!findText.trim() && !(past && placeRows.length)) { past = true; renderPlaces(); } });
  document.addEventListener("pointerdown", (e) => { if (past && !e.target.closest("#skFindForm, #skPlaces")) { past = false; if (!findText.trim()) renderPlaces(); } }, true);
  $("skFind").addEventListener("focus", loadJpRes);
  $("skFind").addEventListener("focus", () => window.tfLoadSport("ski").then(() => {   // ski-areas.js and helicat.js come with Skiing
    if (window.tfSkiAreas && window.tfSkiAreas.load) window.tfSkiAreas.load().then(renderPlaces);
    if (window.tfHeliCat && window.tfHeliCat.load) window.tfHeliCat.load().then(renderPlaces);   // heli and cat skiing (helicat.js)
    // The same files lifts.js and slackcountry.js read (cached).
    fetch("data/ski-lifts.json?v=4230").then((r) => (r.ok ? r.json() : null)).then((d) => {
      // Each resort's lifts give its outline: picking it fits the lifts on the screen (the runs sit around them).
      const bbs = {};
      for (const l of (d && d.lifts) || []) for (const [la, lo] of l.g || []) {
        const b = bbs[l.r] || (bbs[l.r] = [la, la, lo, lo]);
        b[0] = Math.min(b[0], la); b[1] = Math.max(b[1], la); b[2] = Math.min(b[2], lo); b[3] = Math.max(b[3], lo);
      }
      const pad = (b) => b && [b[0] - 0.006, b[1] + 0.006, b[2] - 0.008, b[3] + 0.008];
      resorts = Object.entries((d && d.resorts) || {}).map(([id, r]) => ({ id, name: r.name, lat: r.lat, lon: r.lon, live: r.live, access: r.access, bb: pad(bbs[id]) }));
      renderPlaces();
    }).catch(() => {});
    fetch("data/slackcountry.json").then((r) => (r.ok ? r.json() : null)).then((d) => {
      slack = ((d && d.resorts) || []).flatMap((rs) => (rs.lines || []).map((l) => ({ id: l.id, name: l.name, short: l.short, resort: rs.name, lat: rs.lat, lon: rs.lon })));
      renderPlaces();
    }).catch(() => {});
  }).catch(() => {}), { once: true });
  const plain = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  // 4 the whole name, 3 its start, 2 the start of a word in it, 1 anywhere in it (3 letters or more), under 1 a slip;
  // 0 no match.
  const score = (name, q) => {
    const n = plain(name);
    if (!n || !q) return 0;
    if (n === q) return 4;
    if (n.startsWith(q)) return 3;
    if (n.includes(" " + q)) return 2;
    // Each word typed starts a word of the name: "bromont exp" finds "Bromont, montagne d'expériences".
    const nw = n.split(" "), qw = q.split(" ");
    if (qw.length > 1 && qw.every((w) => nw.some((x) => x.startsWith(w)))) return nw[0].startsWith(qw[0]) ? 3 : 2;
    if (q.length >= 3 && n.includes(q)) return 1;
    // One slip off the start of the name or a word ("revol" -> Revelstoke, "whisler" -> Whistler), after the rest.
    const P = window.tfPlaceSearch, d = P && P.slips && q.length >= 4 ? P.slips(q, n) : -1;
    return d >= 0 ? 0.6 - d / 10 : 0;
  };
  const kmAway = (m) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.dist(m) : (m < 950 ? `${Math.max(100, Math.round(m / 100) * 100)} m` : `${m < 9500 ? (m / 1000).toFixed(1) : Math.round(m / 1000)} km`));
  const ROUTE_IC = { tour: "⛷", access: "🥾", nordic: "🎿", snowshoe: "❄", snowmobile: "🛷", resort: "🚡", offpiste: "◆", other: "❄" };
  // Routes (same-name pieces as one), tour starts and huts already loaded around the map, best match then nearest.
  function localHits(q) {
    const c = map.getCenter(), out = [];
    if (ski) {
      const groups = new Map();
      for (const r of ski.routes || []) {
        const n = nameOf(r), s = r.name ? score(n, q) : 0;   // unnamed routes ("Ski touring near ...") don't count
        if (!s) continue;
        const key = r.type + "|" + n.toLowerCase();
        if (!groups.has(key)) groups.set(key, { g: [], s });
        groups.get(key).g.push(r);
      }
      for (const { g: g0, s } of groups.values()) for (const g of placesOf(g0)) {   // each place its own hit (A8a)
        const r = g[0], d = awayM(c.lat, c.lng, g), free = window.tfFreeride && window.tfFreeride.isFree && window.tfFreeride.isFree(r);
        out.push({ name: (free && r.frName) || nameOf(r), sub: `${free ? "Freeride line" : kindLabel(r, TYPES[r.type] || TYPES.other)} · ${kmAway(d)}`, ic: free ? "◆" : ROUTE_IC[r.type] || "❄", s, d, route: g });
      }
      for (const h of [...(ski.huts || []), ...(ski.starts || [])]) {
        const s = score(h.name, q);
        if (!s) continue;
        const d = ptAway(c.lat, c.lng, h), hut = (ski.huts || []).includes(h);
        out.push({ name: h.name, sub: `${hut ? "Hut" : (TYPES[h.type] || TYPES.tour).label} · ${kmAway(d)}`, ic: hut ? "🛖" : "⛷", s, d, point: h });
      }
    }
    for (const l of slack) {
      const s = Math.max(score(l.name, q), score(l.short, q));
      if (s) out.push({ name: l.name, sub: `Slackcountry line · ${l.resort}`, ic: "⛷", s, d: ptAway(c.lat, c.lng, l), slack: l });
    }
    for (const r of resorts) {
      const s = score(r.name, q);
      // An access gondola (the Sea to Sky Gondola) isn't a ski resort: picking it opens its box (lifts.js).
      if (s) out.push({ name: r.name, sub: `${r.access ? "Backcountry access gondola" : "Ski resort"}${r.live ? " · live status" : ""} · ${kmAway(ptAway(c.lat, c.lng, r))}`, ic: "🚡", s: s + 0.5, d: ptAway(c.lat, c.lng, r), lat: r.lat, lon: r.lon, bb: r.bb || null, zoom: 15, access: r.access ? r.name : "" });
    }
    return out.sort((x, y) => y.s - x.s || x.d - y.d);
  }
  // Japan's resorts for the words typed, best match first, then the nearest (in Japan) or the biggest ("happo" from
  // Canada: Hakuba Happo One, not a one-lift hill that is closer).
  function jpHits(q, slip) {
    const c = map.getCenter(), inJp = document.body.classList.contains("tf-in-jp"), out = [];
    if (!inJp && q.length < 3) return out;
    for (const r of jpRes) {
      const s = Math.max(score(r.name, q), r.full ? score(r.full, q) : 0);
      if (!s || (s < 2 && !slip)) continue;
      const d = map.distance(c, [r.lat, r.lon]);   // round the earth: the flat distance went the long way over Asia
      out.push({ name: r.name, full: r.full, sub: `${r.n ? `${r.n} ski resorts` : "Ski resort"} · Japan · ${kmAway(d)}`, ic: "🚡", s, d: r.n ? 0 : inJp ? d : 1e7 - 1e3 * r.lifts, lat: r.lat, lon: r.lon, bb: r.bb, zoom: 15, jp: r.lifts || 99 });
    }
    return out.sort((x, y) => y.s - x.s || x.d - y.d);
  }
  function renderPlaces() {
    const P = window.tfPlaceSearch, ul = $("skPlaces"), msg = $("skPlaceMsg"), q = findText.trim(), pq = plain(q);
    if (!P || pq.length < 2) {
      // Tapped while empty: the places picked last, as in every sport's box (place-search.js, alex 2026-12-25).
      placeRows = past && !q && P.recent ? P.recent() : [];
      ul.innerHTML = placeRows.length ? P.pastHtml(placeRows) : ""; msg.textContent = ""; placeLocal = 0; return;
    }
    const areas = [...(window.tfSkiAreas && window.tfSkiAreas.match ? window.tfSkiAreas.match(q) : []),
      ...(window.tfHeliCat && window.tfHeliCat.match ? window.tfHeliCat.match(q) : [])];
    const asked = placeQ === q.toLowerCase();
    // The whole home region's routes for the search, once (loadHomeAll), then the list again with them.
    if (!homeAll) loadHomeAll().then(() => { if (findText.trim()) renderPlaces(); });
    const mine = localHits(pq);
    // Resorts first (the place people type most), then the backcountry areas, then the rest, then towns.
    // (an area whose name only has the word in the middle, "Marmot Basin backcountry and Whistlers Creek", after).
    const areaTop = areas.filter((a) => score(a.name, pq) >= 3), areaRest = areas.filter((a) => !areaTop.includes(a));
    const top = [...mine.filter((x) => x.zoom && x.s >= 3).slice(0, 2), ...areaTop.slice(0, asked ? 2 : 3)];
    const rest = [...mine.filter((x) => !top.includes(x)).slice(0, Math.max(2, 6 - top.length)), ...areaRest.slice(0, 2)];
    const towns = P.towns ? P.towns(q, asked ? 0 : 2, () => { if (findText.trim() === q) renderPlaces(); }) : [];
    // Japan's resorts after what's here by the letters typed ("white": Big White first; "canmore": the town), before
    // what's only a slip away (Niskonlith for "niseko"). A slip on their own names only when nothing else is found
    // ("Oshawa" is not Oshamambe). They don't count in placeLocal: "Sapporo" and Enter still goes to the city.
    const spelled = (x) => score(x.name, pq) >= 2 || (x.s || 0) >= 2.5, own = [...top, ...rest], here = [...own, ...towns].filter(spelled);
    const jp = jpHits(pq, !own.length && !towns.length).filter((x) => !own.some((y) => y.lat != null && y.name === x.name)).slice(0, here.length ? 3 : 6);
    const near = asked ? [...top.slice(0, 3), ...rest.slice(0, 3)] : [...own, ...towns];
    // With the map in Japan its resorts are what's here: one list, best match first, a resort before a run or a tour with
    // the same words, then the nearest ("moiwa" at Niseko: a run 54 km away came before Niseko Moiwa; rehearsal 2026-12-23).
    const inJp = document.body.classList.contains("tf-in-jp"), rank = (x) => (x.s != null ? x.s : score(x.name, pq)) + (x.jp ? 0.5 : 0);
    const first = inJp ? [...near.filter((x) => spelled(x) && !towns.includes(x)), ...jp].sort((a, b) => rank(b) - rank(a) || (a.d || 0) - (b.d || 0)).concat(near.filter((x) => spelled(x) && towns.includes(x)))
      : [...near.filter(spelled), ...jp];
    placeRows = [...first, ...near.filter((x) => !spelled(x)), ...(asked ? placeFound || [] : [])];
    placeLocal = own.length;
    // Mountains, lakes, parks and regions from Photon once the typing pauses (place-search.js live), not already listed.
    if (!asked && P.live) P.addNew(placeRows, P.live(q, () => { if (findText.trim() === q) renderPlaces(); }), placeRows.length + 3);
    logUse("search", "Ski find:" + q, placeRows.length);   // the usage page's "What people search for"
    ul.innerHTML = placeRows.map(P.hitHtml).join("")
      + (asked ? "" : `<li><button type="button" data-more><span class="ps-ic" aria-hidden="true">🔍</span><span class="ps-tx"><span class="ps-more">Search places named “${esc(q)}”</span><small>A region, range, mountain or town: the map goes there</small></span></button></li>`);
    if (!asked) msg.textContent = "";
  }
  async function askPlaces() {
    const P = window.tfPlaceSearch, q = findText.trim();
    if (!P || !q) return;
    const msg = $("skPlaceMsg");
    msg.textContent = `Finding ${q}…`;
    try {
      const found = await P.search(q);
      if (findText.trim() !== q) return;
      placeQ = q.toLowerCase(); placeFound = found;
      // No place by that name and several words: it's a question, so Ask answers it (alex 2026-11-06: "Simple ski tour
      // in the duffeys" said "No place named …": "Not clear where to ask").
      if (!found.length && window.tfAsk && q.split(/\s+/).length >= 3) { msg.textContent = ""; $("skFind").blur(); window.tfAsk.open(q); return; }
      // A place by the very name typed: straight there, no list to tap.
      // Not when the app has its own lines, huts or areas by that name and the place is outside Canada
      // (Skiing review 2026-12-01: "decker" at Whistler flew to Decker, Indiana, with Decker Glacier 8 km away): then
      // the list, the app's own first.
      const same = P.sameName ? P.sameName(found, q) : null, go = same || (found.length === 1 ? found[0] : null);
      const far = (x) => x.ca === false;   // a Canadian region ("Chic-Chocs") still jumps there (alex 2026-10-26)
      if (go && !(placeLocal && far(go))) { $("skFind").blur(); pickPlace(go); return; }
      msg.textContent = found.length ? "Tap a place to go there." : `No place named “${q}”.`;
      $("skFind").blur();   // the phone keyboard out of the way of the list
      renderPlaces();
    } catch { msg.textContent = "Couldn't reach the place search. Check your signal, or move the map yourself."; }
  }
  // Enter or Go with a resort, route or place by the very name typed already in the list: go there now, as a tap on
  // it would (alex 2026-11-18: typed "squamish", pressed Enter and still had to tap). Otherwise every place is searched.
  // A row in Japan: its tours and huts stay loaded after a look there ("Furano" from Whistler, once Niseko was open).
  const rowInJp = (x) => { const y = x.point || x.slack || x, [lat, lon] = x.route ? x.route[0].lines[0][0] : [y.lat, y.lon]; return inJapan(lat, lon); };
  $("skFindForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (findTimer) findNow();
    const P = window.tfPlaceSearch, same = P && P.sameName ? P.sameName(placeRows, findText) : null;
    // Outside Japan, a place in Canada with those words in its name keeps Search from jumping to Japan ("echo valley": the
    // park in Saskatchewan): it searches every place, the list first.
    const pq = plain(findText), here = !document.body.classList.contains("tf-in-jp") && placeRows.some((x) => !x.jp && !rowInJp(x) && score(x.name, pq) >= 2);
    if (same && !(same.jp && here)) { pickPlace(same); return; }
    // "Niseko Annupuri" (Annupuri on the map), and "Furano" for Furano Ski Resort: the only one of that name, with
    // nothing here by it. Not a small hill: its name is often a town's too (Matsuyama, Canmore in Hokkaido).
    const core = jpCore(findText), named = core ? placeRows.filter((x) => jpCore(x.name) === core) : [];
    const jp = placeRows.find((x) => x.jp && plain(x.full) === pq) || (named.length === 1 && named[0].jp >= 5 && !here ? named[0] : null);
    if (jp) { pickPlace(jp); return; }
    askPlaces();
  });
  $("skPlaces").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-more")) { askPlaces(); return; }
    if (b.hasAttribute("data-forget")) { window.tfPlaceSearch.forget(); renderPlaces(); return; }
    const p = placeRows[+b.dataset.i]; if (p) pickPlace(p);
  });
  function pickPlace(p) {
    logUse("pick", "Ski find");
    past = false;
    // A route, hut or line from the recent searches: found again by its name, so its card opens as it did. Not loaded
    // around here now: the map goes to where it was.
    if (p.find) {
      const near = (x) => { const y = x.route ? { lat: x.route[0].lines[0][0][0], lon: x.route[0].lines[0][0][1] } : x.point || x.slack; return y && map.distance([y.lat, y.lon], [p.lat, p.lon]) < 30000; };
      p = localHits(plain(p.find)).find((x) => plain(x.name) === plain(p.find) && near(x)) || p;
    }
    const P = window.tfPlaceSearch, spot = p.route ? { lat: p.route[0].lines[0][0][0], lon: p.route[0].lines[0][0][1] } : p.point || p.slack || p;
    if (P.remember) P.remember({ name: p.name, sub: p.sub, ic: p.ic, bb: p.bb, zoom: p.zoom, km: p.km, ca: p.ca, lat: spot.lat, lon: spot.lon },
      p.route || p.point || p.slack || p.find ? { find: p.find || p.name } : p.helicat ? { helicat: p.helicat } : p.access ? { access: p.access } : null);
    findText = ""; $("skFind").value = ""; $("skFind").blur();
    renderPlaces();
    // A route, hut or line: its card, as when it's tapped on the map (its kind of route goes on if it was off).
    const r = p.route ? p.route[0] : p.point;
    if (r) {
      $("skPlaceMsg").textContent = "";
      if (!typeOn(r.type) && TYPES[r.type]) { shown.add(r.type === "access" ? "tour" : r.type); applySwitches(); }
      select(p.route || p.point, true);
      const at = p.route ? r.lines[0][Math.floor(r.lines[0].length / 2)] : [r.lat, r.lon];
      cardInView($("skDetail"), at[0], at[1]);
      return;
    }
    if (p.slack) {
      $("skPlaceMsg").textContent = "";
      map.setView([p.slack.lat, p.slack.lon], Math.max(map.getZoom(), 13));
      if (window.tfSlack) window.tfSlack.load().then(() => window.tfSlack.open(p.slack.id)).catch(() => {});
      return;
    }
    $("skPlaceMsg").textContent = "";
    window.tfPlaceSearch.go(p);
    if (p.helicat && window.tfHeliCat) window.tfHeliCat.open(p.helicat);
    if (p.access && window.tfLifts) window.tfLifts.open(p.access);
    renderList();
  }
  // ---------- route details: heights, slopes, avalanche forecast and reports, weather ----------
  // A short name for each kind of route, for unnamed routes: "Ski touring near Ipsoot Mountain" (data/ski.json "near"
  // is the named peak closest to the route, found by the nightly job).
  const SHORT = { tour: "Ski touring", access: "Approach trail", nordic: "Nordic trail", snowshoe: "Snowshoe trail", snowmobile: "Snowmobile trail", resort: "Ski run", offpiste: "Resort off-piste", other: "Winter route" };
  const nameOf = (r) => r.name || (r.near ? `${SHORT[r.type] || "Route"} near ${r.near}` : "");
  const fmtM = (m) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.ele(m) : Math.round(m).toLocaleString(acFr() ? "fr-CA" : "en-CA").replace(/[\u00a0\u202f]/g, " ") + " m");   // the app's language, not the phone's (hunt 2026-12-17)
  // Heights, slopes, steep ground above and terrain traps along a route: ski-terrain.js, shared with the nightly job
  // that rates every route (scripts/build-ski-terrain.mjs), so both work a route out the same way.
  const chain = (group) => T.chain(group.flatMap((r) => r.lines));
  const DEFAULT_BANDS = { lo: 1500, hi: 1900 };
  const bandOf = (e, b) => (e >= b.hi ? "alp" : e >= b.lo ? "tln" : "btl");
  // Everything about the route's shape: heights, climb, slopes, which bands and aspects it crosses, what's above it.
  async function routeInfo(group) {
    const r = group[0];
    if (r.info) return r.info;
    const info = await T.info(group.flatMap((x) => x.lines), dem, r.src === "plan");
    if (r.src === "plan" && r.key) {
      planInfo.set(r.key, info);
      if (planInfo.size > 12) planInfo.delete(planInfo.keys().next().value);
    }
    return (r.info = info);
  }
  const bandKm = (info, b) => {
    const out = { alp: 0, tln: 0, btl: 0 };
    info.pts.forEach((p, i) => { if (i) out[bandOf(p.e, b)] += (p.d - info.pts[i - 1].d) / 1000; });
    return out;
  };
  // The bands a route goes through, as its rating and light read them (ski-terrain.js dangerIn: touching one counts),
  // so the table and the problems agree with them. An older cached ski-terrain.js: 50 m or more in the band.
  const bandsOnRoute = (info, b, km) => { const on = T.dangerIn(null, b, info.min, info.max).on; return on || BANDS.map(([k]) => k).filter((k) => km[k] >= 0.05); };
  // Height profile: distance across, height up; steep ground (30° and more) in orange, treeline and alpine heights dashed.
  // raw (a run's card): each reading itself, as its Steepest, not the middle of three.
  function profileSvg(info, bands, raw) {
    const W = 320, H = 130, L0 = 38, R0 = 6, T0 = 8, B0 = 18, pts = info.pts;
    const lo = Math.floor(info.min / 100) * 100, hi = Math.max(lo + 100, Math.ceil(info.max / 100) * 100);
    const X = (d) => L0 + (d / (info.total || 1)) * (W - L0 - R0), Y = (e) => T0 + (1 - (e - lo) / (hi - lo)) * (H - T0 - B0);
    const line = pts.map((p) => `${X(p.d).toFixed(1)},${Y(p.e).toFixed(1)}`).join(" ");
    let steep = "";
    const sl = raw ? pts.map((p) => p.slope) : info.sl;
    pts.forEach((p, i) => { if (i && sl[i] >= 30) steep += `M${X(pts[i - 1].d).toFixed(1)} ${Y(pts[i - 1].e).toFixed(1)}L${X(p.d).toFixed(1)} ${Y(p.e).toFixed(1)}`; });
    const bandLines = [[bands.lo, "treeline"], [bands.hi, "alpine"]].filter(([e]) => e > lo && e < hi)
      .map(([e, n]) => `<line x1="${L0}" x2="${W - R0}" y1="${Y(e).toFixed(1)}" y2="${Y(e).toFixed(1)}" class="pf-band"/><text x="${W - R0 - 2}" y="${(Y(e) - 3).toFixed(1)}" text-anchor="end" class="pf-lbl">${n} ~${IMP() ? fmtM(e) : `${e} m`}</text>`).join("");
    const kmMax = info.total / 1000, U = IMP() ? 1609.344 : 1000, uMax = info.total / U, tick = uMax > 20 ? 5 : uMax > 8 ? 2 : uMax > 3 ? 1 : 0.5;
    let ticks = "";
    for (let k = tick; k < uMax - tick / 3; k += tick) ticks += `<text x="${X(k * U).toFixed(1)}" y="${H - 4}" text-anchor="middle" class="pf-lbl">${k} ${IMP() ? "mi" : "km"}</text>`;
    const axis = (e) => (IMP() ? Math.round((e * 3.28084) / 10) * 10 : e);   // the height axis: metres, or feet when imperial
    return `<svg class="sk-prof" viewBox="0 0 ${W} ${H}" role="img" aria-label="Height profile: from ${fmtM(info.min)} up to ${fmtM(info.max)} over ${uKm(kmMax)}">
      <polygon points="${L0},${H - B0} ${line} ${W - R0},${H - B0}" class="pf-fill"/>
      ${bandLines}
      <polyline points="${line}" class="pf-line"/>
      <path d="${steep}" class="pf-steep"/>
      <text x="${L0 - 4}" y="${T0 + 4}" text-anchor="end" class="pf-lbl">${axis(hi)}</text><text x="${L0 - 4}" y="${H - B0}" text-anchor="end" class="pf-lbl">${axis(lo)}</text>
      ${ticks}<line class="pf-cur" x1="0" x2="0" y1="${T0}" y2="${H - B0}" visibility="hidden"/></svg>
      <div class="pf-read" aria-live="polite">Move along the profile to see the spot on the map.</div>`;
  }
  const hoverLayer = L.layerGroup();
  function bindProfile(el, info, raw) {
    const svg = el.querySelector(".sk-prof"), cur = svg && svg.querySelector(".pf-cur"), read = el.querySelector(".pf-read");
    if (!svg) return;
    const W = 320, L0 = 38, R0 = 6;
    const move = (e) => {
      const b = svg.getBoundingClientRect(), x = ((e.clientX - b.left) / b.width) * W;
      const d = Math.max(0, Math.min(1, (x - L0) / (W - L0 - R0))) * info.total;
      let i = 0;
      while (i < info.pts.length - 1 && info.pts[i].d < d) i++;
      const p = info.pts[i];
      cur.setAttribute("x1", x.toFixed(1)); cur.setAttribute("x2", x.toFixed(1)); cur.setAttribute("visibility", "visible");
      read.textContent = `${fmtM(p.e)} · ${uKm(p.d / 1000)} · ground ${Math.round(raw ? p.slope : info.sl[i])}° facing ${ASPECTS[p.asp].toUpperCase()}`;
      hoverLayer.clearLayers();
      hoverLayer.addLayer(L.circleMarker([p.lat, p.lon], { radius: 7, color: "#fff", weight: 3, fillColor: "#e8590c", fillOpacity: 1, interactive: false }));
      if (!map.hasLayer(hoverLayer)) hoverLayer.addTo(map);
    };
    svg.addEventListener("pointermove", move);
    svg.addEventListener("pointerdown", move);
    svg.addEventListener("pointerleave", () => { cur.setAttribute("visibility", "hidden"); read.textContent = "Move along the profile to see the spot on the map."; hoverLayer.clearLayers(); });
  }
  // Where the slope angles come from (a tester 2026-11-29 found run angles a little gentle): heights about 20 m apart
  // can't see a short roll or a cliff band, so a few metres of a run can be steeper than the number.
  const SLOPE_SRC = "Slope angles are estimates from elevation data (Mapzen Terrain Tiles, from Natural Resources Canada's model in Canada, heights about 20 to 30 m apart). Short pitches can be steeper.";
  // A run ridden down from a lift: not a resort traverse or boot-pack (walk), not a skin track (uphill).
  const isRun = (r) => !!r && (r.type === "resort" || r.type === "offpiste") && !r.walk && !isUphill(r);
  // A run's steepest: its steepest single reading (ski-terrain.js pitch; an older cached copy: maxSlope).
  const runPitch = (info) => (info.pitch != null ? info.pitch : info.maxSlope);
  function elevHtml(info, bands, area, onCard, run) {
    const bk = bandKm(info, bands), asp = info.faces.map((s) => s.toUpperCase()).join(", ");
    return `<h4>${onCard ? "Slopes" : "Elevation"}</h4>
      ${onCard ? "" : `<div class="sk-stats"><div><b>${fmtM(info.max)}</b><span>top</span></div><div><b>${fmtM(info.min)}</b><span>bottom</span></div>
        <div><b>↑ ${fmtM(info.up)}</b><span>climb</span></div><div><b>↓ ${fmtM(info.down)}</b><span>descent</span></div></div>
      ${profileSvg(info, bands)}`}
      <dl><dt>Ground</dt><dd>steepest about ${Math.round(run ? runPitch(info) : info.maxSlope)}°${run && info.avgSlope != null ? `, average about ${Math.round(info.avgSlope)}°` : ""}${info.km30 >= 0.05 ? `; ${uKm(info.km30)} on slopes of 30° or more${info.km35 >= 0.05 ? ` (${uKm(info.km35)} of 35°+)` : ""}` : (run ? runPitch(info) : info.maxSlope) >= 30 ? "; only short stretches of 30° or more" : "; no slopes of 30° or more under the route, as far as the terrain map can see"}</dd>
      ${asp ? `<dt>Steep parts face</dt><dd>${asp}</dd>` : ""}
      <dt>Bands</dt><dd>${BANDS.filter(([b]) => bk[b] >= 0.05).map(([b, n]) => `${n} ${uKm(bk[b])}`).join(" · ")}</dd></dl>
      ${onCard ? "" : `<p class="sk-note">Orange on the profile is 30° and steeper.</p>`}
      <p class="sk-note">${SLOPE_SRC}</p>`;
  }

  // Avalanche Canada forecast for the route, and riders' reports of avalanches near it (data/avalanche-reports.json).
  let minData = null, minLoading = null, minErr = "";
  function loadMin() {
    if (minData || minLoading) return minLoading;
    minLoading = fetch("data/avalanche-reports.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      // Only the reports of the last `days` days (a day's slack: the dates are noon, no zone): a file the job stopped
      // writing kept saying "last 14 days" over older ones (Skiing bug hunt 2026-12-10, C14).
      .then((d) => { const from = Date.now() - ((d && d.days) || 14) * 864e5 - 864e5; if (d && Array.isArray(d.reports)) d.reports = d.reports.filter((m) => !(Date.parse(m.date) < from)); minData = d; }).catch((e) => { minErr = e.message; }).finally(() => { minLoading = null; });
    return minLoading;
  }
  const near = (pts, lat, lon) => { let best = Infinity; for (let i = 0; i < pts.length; i += 4) best = Math.min(best, map.distance([pts[i].lat, pts[i].lon], [lat, lon])); return best / 1000; };
  const MIN_KM = 15;
  // Avalanche Canada's own report form (alex 2026-12-16): we never send anything for the rider. On This spot, once the
  // report box (road-reports.js) shows its own link, this one hides (CSS below), so it shows once.
  const MIN_FORM = () => `https://avalanche.ca/${window.tfLang && window.tfLang.lang === "fr" ? "fr/" : ""}mountain-information-network/submit`;
  const minFormLine = () => `<p class="sk-note sk-minform"><a href="${MIN_FORM()}" target="_blank" rel="noopener"><span>Saw an avalanche? Report it to Avalanche Canada</span></a></p>`;
  function minHtml(pts, noForm) {
    const form = noForm || !pts.length || inJapan(pts[0].lat, pts[0].lon) ? "" : minFormLine();
    if (!minData) return minErr ? `<p class="sk-note">Riders' avalanche reports aren't on the site yet (they're collected every 2 hours).</p>` : "<p class=\"sk-note\">Loading riders' reports…</p>";
    const days = minData.days || 14;
    const list = (minData.reports || []).map((m) => ({ m, km: near(pts, m.lat, m.lon) })).filter((x) => x.km <= MIN_KM)
      .sort((a, b) => (!!b.m.av?.seen - !!a.m.av?.seen) || (b.m.date > a.m.date ? 1 : -1));
    const seen = list.filter((x) => x.m.av?.seen).length;
    const head = `<h5>Reported by riders within ${uKm(MIN_KM, 0)}, last ${days} days</h5>`;
    if (!list.length) return `${head}<p class="sk-note">None near here (few people post, so that doesn't mean no avalanches).</p>${form}`;
    return `${head}<p>${seen ? `<b>${seen} report${seen === 1 ? "" : "s"} of avalanches</b>` : "No avalanches in these reports"}, ${list.length} report${list.length === 1 ? "" : "s"} in all.</p>
      <ul class="sk-min">${list.slice(0, 8).map(({ m, km }) => {
        // Each word in its own span, so the French page can put each one in its own words. The avalanche's trigger,
        // aspect and band right after it, then the signs the rider ticked (Avalanche Canada's own words): two riders can
        // tick the same one, and each report keeps its own (data-same-ok; CI 2026-12-25).
        const a = m.av || {}, sp = (t) => `<span>${esc(t)}</span>`, list2 = (s) => String(s).split(", ").map(sp).join(", ");
        const extra = [a.trigger && `${sp("trigger")}: ${list2(a.trigger)}`, a.aspect && `${sp("aspect")} ${esc(acFr() ? compassOrder(a.aspect).replace(/\b(N|S)?W\b/g, (w) => w.replace("W", "O")) : compassOrder(a.aspect))}`, a.band && list2(a.band)].filter(Boolean).join(", ");
        const what = [a.what && `${sp(a.what)}${extra ? ` (${extra})` : ""}`, a.signs && a.signs.length && `${a.what ? `${sp("also")} ` : ""}${a.signs.map((t) => `<span data-same-ok>${esc(t)}</span>`).join(", ")}`].filter(Boolean).join("; ");
        return `<li class="${a.seen ? "av" : ""}"><b>${esc(when(m.date) || "")}</b>, ${uKm(km, 0)} away${m.title ? `: ${esc(m.title)}` : ""}${what ? `<br>${what}` : ""}${m.text ? `<br><span class="sk-note">${esc(m.text.slice(0, 220))}${m.text.length > 220 ? "…" : ""}</span>` : ""}
          ${m.id ? `<br><a href="https://avalanche.ca/mountain-information-network/submissions/${encodeURIComponent(m.id)}" target="_blank" rel="noopener">Full report</a>` : ""}</li>`;
      }).join("")}</ul>${list.length > 8 ? `<p class="sk-note">…and ${list.length - 8} more on <a href="https://avalanche.ca/map" target="_blank" rel="noopener">avalanche.ca</a>.</p>` : ""}${form}`;
  }
  function avyHtml(area, info, pt) {
    const data = example ? exampleData() : avy;
    const at = pt || (info && info.pts && info.pts[0] ? [info.pts[0].lat, info.pts[0].lon] : null), site = at ? avySite(at[0], at[1]) : AVY_SITE.ca;
    const link = siteLink(site);
    if (!data) return `<h4>Avalanche</h4><p class="sk-note">${avyErr ? (/^HTTP/.test(avyErr) ? `The avalanche forecast isn't on the site yet. ${link}` : `Couldn't load the avalanche forecast. Check your signal. ${link}`) : "Loading the avalanche forecast…"}</p>`;
    // Every day of the bulletin is in its table (the day shown on the map may not be one of them).
    const f = area && area.forecast, d = f && f.days && f.days.length;
    const rated = f && f.days?.some((x) => x.alp || x.tln || x.btl);
    let html = `<h4 class="tut-h"><span>Avalanche${f ? `: ${esc(f.title || area.name)}` : ""}</span>${window.tfTutorials && window.tfTutorials.has ? window.tfTutorials.button(["avalanche-map", "avalanche-why"], "Watch how it works", { small: true }) : ""}</h4>`;
    if (example) html += `<div class="av-warn">EXAMPLE, not a real forecast.</div>`;
    else html += staleWarn(f, site);
    if (!f || (!d && !isEarly(f))) html += site === AVY_SITE.jp ? `<p>${jpNone(area, at[0], at[1])}</p>` : (area ? `<p><span>No avalanche forecast here right now.</span> <span>${site.season}</span> ${link}</p>` : `<p>${NO_AREA} ${link}</p>`);
    else {
      const expired = fcExpired(f);
      const on = info ? bandKm(info, area.bands) : null, crossed = on ? bandsOnRoute(info, area.bands, on) : null;
      // Today in words, later days as the number only, so three days fit across a phone. A band with no level: Avalanche
      // Canada's word for it (Early season, No rating...), "–" on later days.
      const chip = (x, b, short) => { const r = x[b] || 0, w = esc(bandLabel(x, b)); return `<span class="av-chip" title="${w}" style="background:${DANGER[r].color};color:${r >= 4 ? "#fff" : "#1a1a1a"}">${short ? r || "–" : w}</span>`; };
      if (expired) html += expiredWarn(f, site);
      if (rated) {
        html += `<table class="sk-avt" data-t="${esc(f.title || area.name || "")}"><tr><th></th>${f.days.map((x) => `<th>${esc((x.label || x.date || "").slice(0, 3))}</th>`).join("")}</tr>
          ${BANDS.map(([b, n]) => `<tr class="${crossed && !crossed.includes(b) ? "off" : ""}"><th>${n}${on ? `<span class="sk-note">${on[b] >= 0.05 ? `${uKm(on[b])} of the route` : crossed.includes(b) ? (IMP() ? "under 0.1 mi of the route" : "under 0.1 km of the route") : "not on the route"}</span>` : ""}</th>${f.days.map((x, j) => `<td>${chip(x, b, j > 0)}</td>`).join("")}</tr>`).join("")}</table>`;
      } else html += `<p>${esc(unratedLine(f))}</p>`;
      if (f.highlights) html += `<p><strong>${esc(f.highlights)}</strong></p>`;
      // Each problem, and whether it's where this route goes.
      const bandsOn = crossed;
      html += (f.problems || []).map((p) => {
        const bHit = bandsOn ? p.elevations.filter((b) => bandsOn.includes(b) && probAsp(p, b).length) : p.elevations;
        const onAsp = [...new Set(bHit.flatMap((b) => probAsp(p, b)))];
        const aHit = info && info.faces.length ? onAsp.filter((a) => info.faces.includes(a)) : [];
        const names = (bs) => bs.map((b) => BANDS.find((x) => x[0] === b)[1].toLowerCase()).join(", ");
        const where = !bandsOn ? probWhere(p)
          : !bHit.length ? `not in the bands this route goes through (${names(p.elevations)})`
          : `on this route: ${names(bHit)}${aHit.length ? `, on its ${aHit.map(aspUp).join(", ")} slopes` : info.faces.length ? `, but its steep slopes face other ways (problem on ${onAsp.map(aspUp).join(" ")})` : ""}`;
        return `<div class="av-prob${bandsOn && !bHit.length ? " off" : ""}">${rose(p)}<div><b>${esc(p.type)}</b><p>${where}</p><p>${p.likelihood ? "Likelihood: " + esc(likely(p.likelihood)) : ""}${p.size ? ` · size ${esc(p.size)}` : ""}</p></div></div>`;
      }).join("");
      const sum = f.summaries?.["avalanche-summary"] || f.summaries?.["avalanche summary"];
      if (sum) html += `<h5>Recent avalanches (forecaster)</h5><p class="sk-pre">${esc(sum.slice(0, 900))}${sum.length > 900 ? "…" : ""}</p>`;
      html += `${janNote(f)}${example ? "" : `<p class="sk-note">${issuedHtml(f)}</p>`}<p><a href="${esc(f.url || site.url)}" target="_blank" rel="noopener">Full ${/^jan-/.test(f.id || "") ? "bulletin" : "forecast"} on ${site.host}</a></p>`;
    }
    if (at) html += localHtml(area, at[0], at[1]);
    html += minHtml(info ? info.pts : [{ lat: pt[0], lon: pt[1] }]);
    return html;
  }

  // Mountain weather at the top of the route, from Open-Meteo (free, no key), adjusted to the top's height.
  const WX = "https://api.open-meteo.com/v1/forecast";
  const WICON = { 0: "☀️", 1: "🌤️", 2: "⛅", 3: "☁️", 45: "🌫️", 48: "🌫️", 51: "🌦️", 53: "🌦️", 55: "🌧️", 56: "🌧️", 57: "🌧️", 61: "🌦️", 63: "🌧️", 65: "🌧️",
    66: "🌧️", 67: "🌧️", 71: "🌨️", 73: "🌨️", 75: "❄️", 77: "🌨️", 80: "🌦️", 81: "🌧️", 82: "🌧️", 85: "🌨️", 86: "❄️", 95: "⛈️", 96: "⛈️", 99: "⛈️" };
  // The weather picture as a line drawing (line-icons.js), never a colour emoji (no emoji in the interface; Skiing
  // review 2026-12-01: the This spot card's 7-day tables showed them). Nothing when there is no drawing.
  const wic = (code) => { const e = WICON[code], h = e && window.tfLine ? window.tfLine(e, 16) : ""; return /^<svg/.test(h) ? `<span class="sk-wic" aria-hidden="true">${h}</span>` : ""; };
  const wxCache = new Map();
  const wxKept = (w) => !!(window.tfWx && window.tfWx.savedOf && window.tfWx.savedOf(w));   // the last forecast, kept on this phone
  const wxLate = (w, again) => { if (window.tfWx && window.tfWx.whenLate) window.tfWx.whenLate(w, again); };
  const wxNote = (w, noSaved) => (window.tfWx ? window.tfWx.noteHtml(w, { cls: "sk-note", noSaved }) : "");
  const wxKeptHtml = (w) => (wxKept(w) ? window.tfWx.savedHtml(w, "sk-note") : "");   // over the numbers it is for
  // saved: the last forecast kept on this phone when a new one can't be read (wxcheck.js), for cards that show wxNote.
  // Never for route planning, trip plans or the avalanche weather signs.
  // soon: called once with the forecast as it is when Environment Canada's snow level takes over 0.3 s, split by the freezing
  // level until then, as it is when that level never comes (alex's recording 2026-12-29: the Avalanche card said "Loading the
  // avalanche weather…" the whole time; the forecast was in after 0.3 s and waited up to 5 s, twice, for the snow level).
  function weather(lat, lon, ele, saved, soon) {
    const p = weatherRead(lat, lon, ele, saved);
    if (soon && p.first) {
      let done = false;
      p.then(() => { done = true; }, () => { done = true; });
      p.first.then((w) => new Promise((ok) => setTimeout(ok, 300)).then(() => { if (!done && w) soon(splitAtHeight(structuredClone(w), ele)); })).catch(() => {});
    }
    return p;
  }
  function weatherRead(lat, lon, ele, saved) {
    const key = `${lat.toFixed(2)},${lon.toFixed(2)},${Math.round(ele / 50) * 50}${saved ? ",s" : ""}`, c = wxCache.get(key);
    if (c && Date.now() - c.at < 30 * 60000) return c.p;
    // Checked across three weather models (wxcheck.js): the middle value of Environment Canada, ECMWF and NOAA.
    const read = (window.tfWx ? window.tfWx.getChecked : (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(r.status === 429 ? "too many requests today, try later" : `HTTP ${r.status}`); return r.json(); }))(`${WX}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}${ele != null ? `&elevation=${Math.round(ele)}` : ""}&timezone=auto&past_days=7&forecast_days=8`
      + "&daily=weather_code,temperature_2m_max,temperature_2m_min,snowfall_sum,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant"
      + "&hourly=freezing_level_height,temperature_2m,precipitation,snowfall,wind_speed_10m,wind_direction_10m&current=temperature_2m,weather_code", 15000, saved ? { saved: true } : undefined);
    const first = read.then((w) => (wxKept(w) ? null : w), () => null);
    const p = read.then((w) => {
        if (w && w.check && w.check.saved) wxCache.delete(key);
        else if (w && !w.readAt) w.readAt = Date.now();
        // Environment Canada's snow level for the wet hours (the rest don't matter), up to 5 s; without it the split
        // falls back on the freezing level.
        const h = w.hourly, off = (w.utc_offset_seconds || 0) * 1000;
        if (!h || !h.time || !h.precipitation || ele == null || wxKept(w)) return splitAtHeight(w, ele);   // a kept one shows now, not after 5 s of a weak signal
        const now = Date.now(), wet = [];
        h.time.forEach((t, i) => { const ms = Date.parse(t + "Z") - off; if (h.precipitation[i] > 0 && ms > now - 6 * 3600000) wet.push([i, ms]); });
        const sl = eccSnowLevels(lat, lon, wet.map((x) => x[1])).then((v) => { const a = h.time.map(() => null); wet.forEach(([i], k) => { a[i] = v[k]; }); return a; });
        return Promise.race([sl, new Promise((ok) => setTimeout(() => ok(null), 5000))]).catch(() => null).then((a) => splitAtHeight(w, ele, a));
      });
    p.first = first;
    p.catch(() => wxCache.delete(key));
    wxCache.set(key, { at: Date.now(), p });
    return p;
  }
  // Snow or rain at a height (alex 2026-11-10: "how accurate the rain/snow forecast is? check specially with the
  // elevation. im pretty sure it will rain in the valley", "keep it really accurate with the elevation and the freezing
  // level"). Open-Meteo's own snowfall comes from the weather model's smoothed ground: near Gold Bridge it gave 7 cm of
  // snow at 1,530 m and 8 cm at 1,315 m for the next 3 days with the freezing level never under 1,490 m, and the map's
  // grid points (7-11 km apart, often on a ridge) coloured the valleys between them with that snow. So the share of
  // snow is worked out here, hour by hour, at the real height.
  // Where it can, the split follows Environment Canada's own snow level (HRDPS 2.5 km for 2 days, then RDPS 10 km, the
  // "Height of snow level" of MSC GeoMet, see eccSnowLevels): half snow at that height, all rain 100 m under it, all snow
  // 100 m over it. Without it (outside Canada, the past 24 h, a refused answer), from Open-Meteo's freezing level: half
  // snow 200 m under it. alex 2026-11-14 ("the snow line seems low", Whistler): the old split (all rain from 600 m under
  // the freezing level, all snow from 200 m under) painted snow 300-500 m under Environment Canada's snow level in every
  // window. Over 743 wet hours at 40 points of southern BC for the next 3 days, the snow level ran a median 80 m (rain-
  // weighted 160 m) under Open-Meteo's freezing level, but it moves: 0 to 560 m under it at Whistler the same night.
  // The temperature at the height isn't used when there's a freezing level: it's the model ground's, carried up or
  // down at 6.5°C per km, and at the Gold Bridge spot (2,118 m) it read -0.4°C under a freezing level of 2,620 m in a
  // warm front, when Environment Canada's snow level was 2,240-2,370 m (rain). Only a model with no freezing level gets
  // the 0°C height from it. Open-Meteo counts 0.7 cm of snow for each mm of water; the same here.
  const SNOW_ALL = 75, RAIN_ALL = 325, SL_HALF = 100, LAPSE = 0.0065, CM_PER_MM = 0.7;
  // e: the height (m); fz: the hour's freezing level (m, or null); t: the temperature (°C) at height te; sl:
  // Environment Canada's snow level that hour (m, or null). 0 (rain) to 1 (snow), or null.
  function snowShare(e, fz, t, te, sl) {
    if (sl != null) return Math.max(0, Math.min(1, (e - (sl - SL_HALF)) / (2 * SL_HALF)));
    const z0 = fz != null ? fz : t != null && te != null ? te + t / LAPSE : null;
    if (z0 == null) return null;
    return Math.max(0, Math.min(1, (e - (z0 - RAIN_ALL)) / (RAIN_ALL - SNOW_ALL)));
  }
  // Environment Canada's snow level ("Height of snow level", WEonG), from MSC GeoMet's WCS: one small float picture
  // (2 by 2 degrees, a value every 0.05 degree; for the far-away grid 8 by 8 degrees, every 0.2) per block and per 3
  // hours, in between blended in time. HRDPS (2.5 km)
  // for its 48 hours, then RDPS (10 km) to 84 hours. A value of 0 or under means the snow level is under the model's
  // ground there (snow at its ground): the height under it isn't given, so that hour falls back on the freezing level.
  const GEOMET = "https://geo.weather.gc.ca/geomet", SL_LAYERS = ["HRDPS-WEonG_2.5km_SnowLevelHeight", "RDPS-WEonG_10km_SnowLevelHeight"];
  const SL_GRIDS = [[2, 0.05], [8, 0.2]], SL_STEP = 3 * 3600000, slBlocks = new Map();
  let slTimesP = null, slBusy = 0;
  const slQueue = [];
  const inCanadaGrid = (lat, lon) => lat > 41 && lat < 83 && lon > -141 && lon < -52;
  // The hours each model has now (from GetCapabilities): [Set of ms, Set of ms].
  function slTimes() {
    if (slTimesP) return slTimesP;
    slTimesP = Promise.all(SL_LAYERS.map((l) => fetch(`${GEOMET}?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities&LAYER=${l}`)
      .then((r) => (r.ok ? r.text() : ""))
      .then((x) => {
        const m = x.match(/<Dimension name="time"[^>]*>([^<]+)</), out = new Set();
        if (m) for (const part of m[1].split(",")) {
          const [a, b, st] = part.trim().split("/");
          if (!b) { out.add(Date.parse(a)); continue; }
          const h = +((st || "").match(/PT(\d+)H/) || [0, 1])[1] * 3600000;
          for (let t = Date.parse(a); t <= Date.parse(b) && h > 0; t += h) out.add(t);
        }
        return out;
      }).catch(() => new Set())));
    // Asked again in an hour (the next model run).
    slTimesP.then(() => setTimeout(() => { slTimesP = null; }, 3600000));
    return slTimesP;
  }
  // A little GeoTIFF reader: one band of 32-bit floats, not compressed (what GeoMet sends).
  function readTiff(buf) {
    const dv = new DataView(buf), le = dv.getUint16(0) === 0x4949, u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
    const ifd = u32(4), n = u16(ifd), tags = {};
    const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8 };
    for (let i = 0; i < n; i++) {
      const o = ifd + 2 + 12 * i, tag = u16(o), type = u16(o + 2), cnt = u32(o + 4), sz = SIZE[type] || 1;
      const at = sz * cnt <= 4 ? o + 8 : u32(o + 8), vals = [];
      for (let k = 0; k < Math.min(cnt, 64); k++) {
        const p = at + k * sz;
        vals.push(type === 3 ? u16(p) : type === 4 ? u32(p) : type === 12 ? dv.getFloat64(p, le) : type === 11 ? dv.getFloat32(p, le) : type === 5 ? u32(p) / u32(p + 4) : dv.getUint8(p));
      }
      tags[tag] = vals;
    }
    const w = tags[256][0], h = tags[257][0];
    if ((tags[258] || [32])[0] !== 32 || (tags[259] || [1])[0] !== 1 || (tags[339] || [3])[0] !== 3) throw new Error("tiff kind");
    const data = new Float32Array(w * h), offs = tags[273], rows = (tags[278] || [h])[0];
    let q = 0;
    offs.forEach((off) => { for (let k = 0; k < rows * w && q < w * h; k++, q++) data[q] = dv.getFloat32(off + 4 * k, le); });
    const sc = tags[33550], tp = tags[33922];
    return { w, h, data, x0: tp[3] - tp[0] * sc[0], y0: tp[4] + tp[1] * sc[1], sx: sc[0], sy: sc[1] };
  }
  function slPump() {
    while (slBusy < 4 && slQueue.length) {
      const [key, layer, t, bi, bj, g] = slQueue.shift(), b = slBlocks.get(key), [B, res] = SL_GRIDS[g];
      slBusy++;
      const la = bi * B, lo = bj * B;
      fetch(`${GEOMET}?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=${layer}&SUBSETTINGCRS=EPSG:4326&SUBSET=x(${lo},${lo + B})&SUBSET=y(${la},${la + B})`
        + `&OUTPUTCRS=EPSG:4326&RESOLUTION=x(${res})&RESOLUTION=y(${res})&FORMAT=image/tiff&TIME=${new Date(t).toISOString().slice(0, 19)}Z`)
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); })
        .then((buf) => { b.img = readTiff(buf); })
        .catch(() => { b.img = null; })
        .finally(() => { b.done = true; slBusy--; b.wait.forEach((f) => f()); b.wait = []; slPump(); });
    }
  }
  // One block-time picture (a promise of it, or null when it can't be had).
  function slBlock(layer, t, bi, bj, g) {
    const key = `${layer}|${t}|${bi}|${bj}|${g}`;
    let b = slBlocks.get(key);
    if (!b) {
      b = { done: false, img: null, wait: [] };
      slBlocks.set(key, b);
      if (slBlocks.size > 3000) for (const k of [...slBlocks.keys()].slice(0, 500)) slBlocks.delete(k);
      slQueue.push([key, layer, t, bi, bj, g]);
      slPump();
    }
    return b.done ? Promise.resolve(b.img) : new Promise((ok) => b.wait.push(() => ok(b.img)));
  }
  const slPixel = (img, lat, lon) => {
    if (!img) return null;
    const c = Math.floor((lon - img.x0) / img.sx), r = Math.floor((img.y0 - lat) / img.sy);
    if (c < 0 || r < 0 || c >= img.w || r >= img.h) return null;
    const v = img.data[r * img.w + c];
    return v > 0 && v < 9000 ? v : null;
  };
  // The snow level at one place for each of the hours asked (ms, UTC): an array of metres (null where unknown). far:
  // from the coarse pictures (the far-away grid points).
  async function eccSnowLevels(lat, lon, hours, far) {
    if (!inCanadaGrid(lat, lon) || !hours.length) return hours.map(() => null);
    const [hr, rd] = await slTimes(), g = far ? 1 : 0, B = SL_GRIDS[g][0];
    const bi = Math.floor(lat / B), bj = Math.floor(lon / B);
    const layerAt = (t) => (hr.has(t) ? SL_LAYERS[0] : rd.has(t) ? SL_LAYERS[1] : null);
    const need = new Map();
    for (const t of hours) for (const s of [Math.floor(t / SL_STEP) * SL_STEP, Math.ceil(t / SL_STEP) * SL_STEP]) if (!need.has(s)) {
      const l = layerAt(s);
      need.set(s, l ? slBlock(l, s, bi, bj, g).then((img) => slPixel(img, lat, lon)) : Promise.resolve(null));
    }
    const at = new Map();
    await Promise.all([...need].map(([s, p]) => p.then((v) => at.set(s, v))));
    return hours.map((t) => {
      const a = Math.floor(t / SL_STEP) * SL_STEP, b = Math.ceil(t / SL_STEP) * SL_STEP, va = at.get(a), vb = at.get(b);
      if (a === b) return va ?? null;
      const f = (t - a) / (b - a);
      if (va != null && vb != null) return va + (vb - va) * f;
      return f < 0.5 ? va ?? null : vb ?? null;
    });
  }
  window.tfSnowLevels = eccSnowLevels;   // the Snow at this height card and tests
  const SNOW_CODES = [71, 73, 75, 77, 85, 86], RAIN_CODES = [51, 53, 55, 61, 63, 65, 80, 81, 82];
  // The weather icon follows the split: a snow icon on a day that's rain at this height (or the other way) would say
  // the opposite of the numbers next to it. So would rain or snow on a day whose Snow and Rain both show a dash (under
  // 0.5 cm and 1 mm): a plain cloud there (alex 2026-12-28, a rain cloud at -6°C over two dashes). Thunder stays. hour: one
  // hour's amounts, for "Now": only snow or rain follows them, as the hour's water is the hour before.
  const codeFor = (code, snowCm, mm, hour) => {
    const wet = SNOW_CODES.includes(code) || RAIN_CODES.includes(code) || [56, 57, 66, 67].includes(code);
    if (!hour && wet && snowCm < 0.5 && mm - snowCm / CM_PER_MM < 1) return 3;
    if (SNOW_CODES.includes(code) && snowCm < 0.5 && mm >= 0.2) return mm >= 10 ? 65 : mm >= 2 ? 63 : 61;
    if (RAIN_CODES.includes(code) && snowCm >= (hour ? 0.01 : 0.5) && snowCm / CM_PER_MM >= mm / 2) return snowCm >= 10 ? 75 : 73;
    return code;
  };
  // The hours of a day made to add up to the day's own water. The middle of three models hour by hour adds up to less (or
  // more) than the middle of their day totals, and the tables show day total less snow as rain: alex 2026-12-28 saw 6, 2
  // and 3 mm of rain at 2,157 m on days that never got over -6°C. wxcheck.js does the same for the days its own blend covers.
  function hoursToDays(w) {
    const h = w.hourly, dd = w.daily;
    if (!dd || !dd.time || !dd.precipitation_sum) return;
    const by = new Map();
    h.time.forEach((t, i) => { const d = t.slice(0, 10); if (!by.has(d)) by.set(d, []); by.get(d).push(i); });
    dd.time.forEach((d, k) => {
      const idx = by.get(d), day = dd.precipitation_sum[k];
      if (day == null || !idx || idx.length < 23 || idx.some((i) => h.precipitation[i] == null)) return;   // whole days only (23 hours when the clocks go forward)
      const sum = idx.reduce((t, i) => t + h.precipitation[i], 0);
      idx.forEach((i) => { h.precipitation[i] = sum > 0.05 ? h.precipitation[i] * (day / sum) : day / idx.length; });
    });
  }
  // Every hour's (and day's) snowfall worked out again at the height asked for, from its precipitation (weather()).
  // sl: Environment Canada's snow level for each hour (or nothing).
  function splitAtHeight(w, ele, sl) {
    const h = w && w.hourly;
    if (!h || !h.precipitation || !h.freezing_level_height || ele == null) return w;
    hoursToDays(w);
    h.snowfall = h.precipitation.map((p, i) => {
      const s = snowShare(ele, h.freezing_level_height[i], h.temperature_2m ? h.temperature_2m[i] : null, ele, sl ? sl[i] : null);
      return s == null ? h.snowfall[i] : (p || 0) * s * CM_PER_MM;
    });
    const dd = w.daily;
    if (dd && dd.time && dd.snowfall_sum) {
      const by = new Map();
      h.time.forEach((t, i) => { const d = t.slice(0, 10); by.set(d, (by.get(d) || 0) + (h.snowfall[i] || 0)); });
      dd.snowfall_sum = dd.time.map((d, i) => (by.has(d) ? by.get(d) : dd.snowfall_sum[i]));
      if (dd.weather_code) dd.weather_code = dd.weather_code.map((c, i) => codeFor(c, dd.snowfall_sum[i] || 0, dd.precipitation_sum ? dd.precipitation_sum[i] || 0 : 0));
    }
    if (w.current && w.current.weather_code != null) {
      const i = h.time.indexOf(w.current.time.slice(0, 13) + ":00");
      if (i >= 0) w.current.weather_code = codeFor(w.current.weather_code, h.snowfall[i] || 0, h.precipitation[i] || 0, true);
    }
    return w;
  }
  const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  // A rider report's aspects in compass order, as the bulletin's problems are ("N NE E NW W SW SE" from the report's
  // own order, Skiing bug hunt 2026-12-22, N19's rider-report half).
  function compassOrder(x) { const t = String(x).split(/\s+/).filter(Boolean); return t.every((y) => COMPASS.includes(y)) ? COMPASS.filter((y) => t.includes(y)).join(" ") : String(x); }
  // Avalanche weather: the weather signs the avalanche courses teach (and Avalanche Canada's forecasts watch): lots of
  // new snow, wind moving snow onto the slopes facing away from it, rain on snow and warming. From the same
  // Open-Meteo forecast, at the height asked for (the route's top, or the alpine for the Avalanche card).
  function avyWeather(w, ele) {
    const h = w.hourly;
    if (!h || !h.snowfall || !w.current) return null;
    let i0 = h.time.findIndex((t) => t > w.current.time) - 1;
    if (i0 < 0) i0 = h.time.length - 1;
    const sum = (arr, a, b) => { let t = 0; for (let i = Math.max(0, a); i <= Math.min(arr.length - 1, b); i++) t += arr[i] || 0; return t; };
    const snow24 = sum(h.snowfall, i0 - 23, i0), snow72 = sum(h.snowfall, i0 - 71, i0), next24 = sum(h.snowfall, i0 + 1, i0 + 24);
    // Wind strong enough to move snow (25 km/h and more) in the last day and the next 12 hours.
    let wx = 0, wy = 0, windy = 0, maxW = 0;
    for (let i = Math.max(0, i0 - 23); i <= Math.min(h.time.length - 1, i0 + 12); i++) {
      const v = h.wind_speed_10m[i] || 0;
      maxW = Math.max(maxW, v);
      if (v < 25) continue;
      windy++;
      const a = ((h.wind_direction_10m[i] || 0) * Math.PI) / 180;
      wx += Math.sin(a) * v; wy += Math.cos(a) * v;
    }
    // Rain: the precipitation that isn't snow at this height (splitAtHeight), last day and next day.
    let rain = 0, warm = -99;
    for (let i = Math.max(0, i0 - 23); i <= Math.min(h.time.length - 1, i0 + 24); i++) {
      rain += Math.max(0, (h.precipitation[i] || 0) - (h.snowfall[i] || 0) / CM_PER_MM);
      if (i > i0) warm = Math.max(warm, h.temperature_2m[i] ?? -99);
    }
    const fzNow = h.freezing_level_height[i0], fzMax = Math.max(...h.freezing_level_height.slice(i0, i0 + 25).filter((v) => v != null));
    // Weather facts only (alex 2026-12-18, wording sweep): the signs say what the weather models show (new snow, wind with
    // snow to move, rain on snow, warming), never an avalanche problem, a slope direction or what may slide: those come
    // only from the avalanche forecast.
    const signs = [], at = fmtM(ele);
    if (snow24 >= 25 || snow72 >= 40) signs.push(["hi", "❄ Heavy new snow: in the last 1 to 3 days."]);
    else if (snow24 >= 10 || snow72 >= 20) signs.push(["", "❄ New snow: in the last 1 to 3 days."]);
    if (next24 >= 15) signs.push([next24 >= 30 ? "hi" : "", "🌨 Storm forecast: a lot of new snow in the next day."]);
    if (windy >= 3 && (snow72 >= 5 || next24 >= 5)) {
      const from = Math.round((((Math.atan2(wx, wy) * 180) / Math.PI + 360) % 360) / 45) % 8;
      signs.push([maxW >= 50 ? "hi" : "", `💨 Wind with snow to move: from the ${COMPASS[from]}, with new snow in the last 3 days or the next day.`]);
    }
    if (rain >= 2 && fzMax > ele) signs.push(["hi", `🌧 Rain on snow: about ${uMm(rain)} of rain at ${at}.`]);
    if (warm >= 3) signs.push([warm >= 6 ? "hi" : "", `☀ Warming: up to ${uC(warm)} at ${at} in the next day.`]);
    return { signs, fzNow, fzMax, snow24, snow72, next24, maxW, rain, warm };
  }
  // The signs above carry no numbers: they are on the models line under them, once (Skiing bug hunt 2026-12-17, N18).
  // A freezing level under about 50 m is the model's "below the ground" (Open-Meteo gives 0), not a height (N21).
  // The numbers are always shown (alex 2026-12-01, Skiing review: "no warning signs" read close to an all-clear on a
  // day Avalanche Canada expected up to 20 cm), each sentence its own piece for the French.
  const fzTxt = (m) => (m < 50 ? "low" : fmtM(m));
  // o.noSnow: This spot has its own Snow box, so the new-snow numbers show there only (alex's pick 2026-12-18, N15).
  function signsHtml(a, ele, o = {}) {
    if (!a) return "";
    const c = (v) => (Number.isFinite(v) ? uCm(v) : "–"), fzOk = Number.isFinite(a.fzNow) && Number.isFinite(a.fzMax), fz = fzOk ? fzTxt(a.fzNow) : "", fzMax = fzOk ? fzTxt(a.fzMax) : "";
    return `${a.signs.length ? `<ul class="sk-signs">${a.signs.map(([c, t]) => `<li class="${c}">${esc(t)}</li>`).join("")}</ul>` : ""}
      <p class="sk-note"><span>Weather models at ${fmtM(ele)}: ${o.noSnow ? "" : `${c(a.snow24)} of new snow in the last day, ${c(a.snow72)} in 3 days, about ${c(a.next24)} in the next day, `}wind up to ${Number.isFinite(a.maxW) ? uKmh(a.maxW) : "–"} in the last day and the next 12 hours.</span>
      ${!fzOk ? "" : `<span>${fz === fzMax ? (a.fzMax < 50 ? "Freezing level at the valley floor or lower, now and in the next day." : `Freezing level about ${fz} now and in the next day.`) : a.fzNow < 50 ? `Freezing level now at the valley floor or lower, up to ${fzMax} in the next day.` : `Freezing level now about ${fz}, up to ${fzMax} in the next day.`}</span>`}
      <span>Estimates: the models can miss what's happening on the slope, so check the avalanche forecast too.</span></p>`;
  }
  function wxHtml(w, ele, hut) {
    const dd = w.daily, today = dd.time.indexOf(new Date().toLocaleDateString("en-CA", { timeZone: w.timezone }));
    const t0 = today >= 0 ? today : 7;
    const past = dd.snowfall_sum.slice(Math.max(0, t0 - 3), t0).reduce((s, x) => s + (x || 0), 0);
    const fz = (date) => { const v = w.hourly.time.map((t, i) => (t.startsWith(date) ? w.hourly.freezing_level_height[i] : null)).filter((x) => x != null); return v.length ? Math.max(...v) : null; };
    const rain = (i) => (dd.precipitation_sum[i] || 0) - (dd.snowfall_sum[i] || 0) / CM_PER_MM;   // as This spot's table and the icon count it
    const rows = dd.time.slice(t0, t0 + 4).map((date, j) => {
      const i = t0 + j, dayName = j === 0 ? "Today" : new Date(date + "T12:00").toLocaleDateString(undefined, { weekday: "short" }), f = fz(date);
      return `<tr><th>${dayName}</th><td>${wic(dd.weather_code[i])}</td><td>${uDeg(dd.temperature_2m_min[i])}° / ${uDeg(dd.temperature_2m_max[i])}°</td>
        <td>${dd.snowfall_sum[i] >= 0.5 ? `<b>${uCm(dd.snowfall_sum[i])}</b>` : rain(i) >= 1 ? `${uMm(rain(i))} rain` : "–"}</td>
        <td>${uSpdN(dd.wind_speed_10m_max[i])}<span class="sk-note">/${uSpdN(dd.wind_gusts_10m_max[i])}</span> ${COMPASS[Math.round(dd.wind_direction_10m_dominant[i] / 45) % 8]}</td>
        <td>${f != null ? fzTxt(f) : "–"}</td></tr>`;
    }).join("");
    const aw = ele != null && !wxKept(w) ? avyWeather(w, ele) : null;   // no avalanche weather signs from a kept forecast
    // A hut's weather is at the hut, not "the top" (Skiing bug hunt 2026-12-10, C14).
    return `<h4>Weather at ${ele != null ? `${hut ? "the hut" : "the top"} (${fmtM(ele)})` : hut ? "the hut" : "this spot"}</h4>${wxKeptHtml(w)}
      ${aw ? `<h5>Avalanche weather</h5>${signsHtml(aw, ele)}` : `<p>New snow in the last 3 days: <b>${uCm(past)}</b></p>`}
      <table class="sk-wx"><tr><th></th><th></th><th>Low / high</th><th>Snow</th><th>Wind ${uSpd()}</th><th>Freezing level</th></tr>${rows}</table>
      <p class="sk-note">Model forecast from <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a>. Wind: strongest / gusts.</p>${wxNote(w, true)}`;
  }

  // Whistler Blackcomb's uphill and backcountry access routes (data/ski-hand/ "wb": the name on their map): today's state
  // from the operator's own terrain status map (an ArcGIS layer, open to any site), read when a card opens, kept 5 min.
  const WB_ST = { 1: { k: "open", label: "Open" }, 2: { k: "experts", label: "Experts only" }, 3: { k: "closed", label: "Closed" } };
  let wbSt = null;
  function wbStatus(name) {
    if (!wbSt || Date.now() - wbSt.at > 300000) {
      const q = "where=1%3D1&outFields=Name,status,Status&returnGeometry=false&f=json";
      const B = "https://services3.arcgis.com/XthfLqjm6BwtGUpE/arcgis/rest/services/";
      wbSt = { at: Date.now(), p: Promise.all(["Backcountry_Access", "Early_Season_Uphill_Access"].map((s) => fetch(`${B}${s}/FeatureServer/0/query?${q}`).then((r) => r.json())))
        .then((js) => { const m = new Map(); for (const j of js) for (const f of j.features || []) { const a = f.attributes || {}; m.set(String(a.Name || "").trim(), a); } return m; })
        .catch(() => { wbSt = null; return null; }) };
    }
    return wbSt.p.then((m) => {
      const a = m && m.get(name); if (!a) return null;
      return WB_ST[a.status || a.Status] || null;
    });
  }
  // OpenStreetMap tags in plain words; the rest are left out (alex: "take out everything unnecessary").
  const GROOM = { backcountry: "Not groomed (backcountry)", no: "Not groomed", classic: "Groomed for classic", skating: "Groomed for skate", "classic+skating": "Groomed for classic and skate", "classic;skating": "Groomed for classic and skate", scooter: "Packed by snowmobile", mogul: "Moguls" };
  const DIFF = { novice: "Novice", easy: "Easy", intermediate: "Intermediate", advanced: "Advanced", expert: "Expert", freeride: "Freeride (off-piste)", extreme: "Extreme" };
  const ON = { track: "a forest road or track", path: "a trail", footway: "a footpath", service: "a road", unclassified: "a road", bridleway: "a trail" };
  const yesNo = (v) => ({ yes: "mapped as allowed", designated: "mapped as allowed (signed for it)", permissive: "mapped as allowed", no: "mapped as not allowed", private: "mapped as private" }[v] || v);
  const PLAIN = {
    "piste:grooming": (v) => ["Grooming", GROOM[v] || v], "piste:difficulty": null, highway: (v) => ON[v] && ["Follows", ON[v]],
    description: (v) => ["Description", v], "winter:access": (v) => ["Winter access", v.replace(/^Winter: /, "")], "winter:closure": (v) => ["⚠️ Closures", v], "winter:closure:website": (v) => ["Closure notices", v], note: (v) => ["Note", v], operator: (v) => ["Run by", v], fee: (v, t) => !t.charge && ["Fee", v === "yes" ? "yes, a fee to use it" : v === "no" ? "free" : v],
    access: (v) => ["Access", yesNo(v)], ski: (v) => ["Skiing", yesNo(v)], snowmobile: (v) => ["Snowmobiles", yesNo(v)], "snowmobile:conditional": (v) => ["Snowmobiles when", v],
    "name:ja": (v) => ["Japanese name", v], "description:en": (v) => ["Description", v],
    seasonal: (v) => ["Seasonal", v], opening_hours: (v) => ["Hours", v], ref: (v) => ["Number", v], ele: (v) => ["Height", v + " m"],
    wikimedia_commons: null, image: null, wikidata: null, capacity: null, reservation: null, "reservation:website": null, "booking:note": null, charge: null, website: (v) => ["Website", v], url: (v, t) => !t.website && ["Website", v], "contact:website": (v, t) => !t.website && !t.url && ["Website", v],
    // Hut facts (data/huts.json): booking, price and beds are in the box at the top of the card (bookHtml).
    heating: (v) => ["Heat", { wood: "Wood stove", propane: "Propane heater", gas: "Gas heater", electric: "Electric", no: "None", none: "None" }[v] || v],
    drinking_water: (v, t) => ["Water", [{ yes: "Drinking water", no: "No drinking water" }[v] || v, t["drinking_water:note"]].filter(Boolean).join(": ")],
    "drinking_water:note": null, toilets: (v, t) => ["Toilet", [{ yes: "Yes", no: "None" }[v] || v, t["toilets:note"]].filter(Boolean).join(": ")], "toilets:note": null,
    season: (v) => ["Season", v], "hut:closed": null, "hut:overnight": null,
    "piste:type": null, name: null, "piste:name": null,
    // Sépaq and Parks Canada trails (data/ski-canada/)
    park: (v) => ["Park", v], sector: (v) => ["Sector", v], difficulty: (v) => ["Difficulty", FR_DIFF[v] || v], "winter difficulty": (v) => ["Difficulty in winter", v],
    use: (v) => ["For", v.split(", ").map((u) => FR_USE[u] || u).join(", ")],
    // Hokkaido Wilds routes (data/ski-japan-hw/)
    "hw:about": (v) => ["About", v], "hw:difficulty": (v) => ["Difficulty", v], "hw:distance": (v) => ["Distance", v], "hw:time": (v) => ["Time", v],
    "hw:ascent": (v) => ["Climb", v], "hw:high": (v) => ["Highest point", v], "hw:season": (v) => ["Best season", v], "hw:aspect": (v) => ["Main aspect", v],
    "hw:trailhead": (v) => ["Getting there", v], "hw:parking": (v) => ["Parking", v], "hw:safety": null, "hw:by": null,   // hw:safety: Hokkaido Wilds' own safety notes promise safety and name terrain traps; the full guide is linked
    // Hand-kept routes (data/ski-hand/)
    "hand:about": (v) => ["About", v], "hand:climb": (v) => ["Climb", v], "hand:high": (v) => ["Highest point", v], "hand:aspect": (v) => ["Main aspect", v],
    "hand:start": (v) => ["Getting there", v], "hand:safety": (v) => ["Safety", v], "hand:rules": (v) => ["Rules", v], "hand:line": (v) => ["The line", v],
    "hand:groomed": (v) => ["Groomed", v], "hand:classic": (v) => ["Classic", `A ${v} classic`], "hand:aka": (v) => ["Also called", v],
  };
  const FR_DIFF = { Facile: "Easy", "Débutant": "Beginner", "Intermédiaire": "Intermediate", Difficile: "Difficult", "Très difficile": "Very difficult", Polyvalent: "Mixed" };
  const FR_USE = { Raquette: "snowshoeing", "Ski nordique": "backcountry nordic skiing (not groomed)", "Randonnée alpine": "alpine ski touring", "Accès ski hors-piste": "access to off-piste skiing",
    "Pédestre sur neige": "winter walking", VPS: "fat biking", "Ski classique": "classic skiing", "Pas de patin": "skate skiing", "Ski Hok": "Hok skis" };
  const linksHtml = (r) => (r.links || []).map((l) => `<a href="${esc(l.u)}" target="_blank" rel="noopener">${esc(l.t)}</a>`).join(", ");
  const val2 = (v) => (/^https?:\/\//.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener">${esc(v.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a>` : esc(v));
  // A closure mapped on the route itself leads its card (alex 2026-11-30: "check for all zone and restriction").
  function closeLead(r) {
    const g = r.tags || {}, c = g["winter:closure"], no = (g.ski || g.access) === "no";
    if (!c && !no) return "";
    return `<p class="sk-wbst closed" role="note"><span>${c ? "Closure on the map" : "Mapped as closed to skiing"}</span>${c ? ` <b>${esc(c)}</b>` : ""}<small class="sk-note"> <span>Source: OpenStreetMap.</span> <span>Check posted signs.</span>${/^https?:\/\//.test(g["winter:closure:website"] || "") ? ` <a href="${esc(g["winter:closure:website"])}" target="_blank" rel="noopener">Closure notices</a>` : ""}</small></p>`;
  }
  function tagsHtml(r) {
    const plain = [];
    for (const [k, v] of Object.entries(r.tags || {})) {
      if (/^winter:closure/.test(k) && ((r.lat == null && !r.area) || r.tags["hut:closed"])) continue;   // at the top of the card (closeLead, bookHtml)
      const f = PLAIN[k];
      if (f === null) continue;
      const out = f ? f(v, r.tags) : r.src === "c2c" ? [k[0].toUpperCase() + k.slice(1), v] : null;
      if (out) plain.push(out);
    }
    // A hut or parking lot with a fee and no website mapped: an official one checked by hand, or its operator's
    // (place-site.js; alex 2026-12-07: "All the places that have fees add the link to their website").
    const PS = window.tfPlaceSite, g = r.tags || {};
    if (r.lat != null && /^[nwr]\d+$/.test(r.id || "") && PS && PS.find && !(PS.url(g.website) || PS.url(g.url) || PS.url(g["contact:website"]))) {
      const f = PS.find(r.id, g, r.kind === "parking" ? "park" : r.kind);
      if (f) plain.push([PS.label(f), f.u]);
    }
    return { plain: plain.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${val2(v)}</dd>`).join("") };
  }
  // The top of a hut's card: must it be booked, the Book button, price and beds (alex 2026-10-30: "If you need to book
  // it tell it and add the link to book").
  const BOOK = { required: "Must be booked ahead", yes: "Booking recommended", recommended: "Booking recommended", members_only: "Club members only", no: "No booking: first come, first served" };
  function bookHtml(h) {
    const t = h.tags || {}, how = BOOK[t.reservation];
    const from = h.facts && h.facts.src ? `<a href="${esc(h.facts.src)}" target="_blank" rel="noopener">${esc(h.facts.src.replace(/^https?:\/\/(www\.)?/, "").split("/")[0])}</a>` : "";
    if (t["hut:closed"]) return `<p class="sk-wbst closed" role="note"><span>Listed as closed</span><small class="sk-note"> <span>${esc(t["winter:closure"] || "")}</span> <span>Source:</span> ${from}</small></p>`;
    const link = siteOf(t["reservation:website"]) || (t.reservation && t.reservation !== "no" ? siteOf(t.website) : "");
    if (!how && !t.charge && !t.capacity && !link && !t["booking:note"]) return "";
    const facts = [t.charge || (t.fee === "no" ? "Free" : ""), t.capacity ? `Sleeps ${t.capacity}` : ""].filter(Boolean);
    const day = h.facts && h.facts.keys && (h.facts.checked || (hutInfo && hutInfo.checked));   // its own date when it was looked up before the rest
    return `<div class="sk-book${t.reservation === "required" || t.reservation === "members_only" ? " must" : ""}">
      ${how ? `<b>${esc(how)}</b>` : ""}${facts.length ? `<span>${facts.map(esc).join(" · ")}</span>` : ""}
      ${t["booking:note"] ? `<span class="sk-note">${esc(t["booking:note"])}</span>` : ""}
      ${link ? `<a class="sk-bookbtn" href="${esc(link)}" target="_blank" rel="noopener">${t.reservation === "no" ? "Hut page ↗" : "Book ↗"}</a>` : ""}
      ${from ? `<span class="sk-note">From ${from}${day ? `, checked ${esc(day)}` : ""}</span>` : ""}</div>`;
  }
  // Huts and camptocamp routes within 2 km of the route.
  function nearbyHtml(info) {
    if (!ski || !info) return "";
    const pts = info.pts, out = [];
    for (const h of [...(ski.huts || []), ...(ski.parking || []), ...(ski.starts || [])]) {
      const km = near(pts, h.lat, h.lon);
      if (km <= 2) out.push({ h, km });
    }
    if (!out.length) return "";
    out.sort((a, b) => a.km - b.km);
    return `<dt>Nearby</dt><dd>${out.slice(0, 6).map(({ h, km }) => `<a href="#" class="sk-go" data-id="${esc(h.id)}">${esc(h.name || (h.src === "c2c" ? "camptocamp route" : KIND[h.kind] || "Hut"))}</a> <span class="sk-note">${h.src === "c2c" ? "camptocamp route, " : h.kind === "parking" && h.name ? "parking, " : ""}${km < 0.1 ? "on the route" : uKm(km)}</span>`).join("<br>")}</dd>`;
  }
  // Photos of the route and its top: Wikimedia Commons pictures taken within PH_NEAR m of the line or PH_TOP m of
  // its high point, and the route's own photos on camptocamp.org. Open licences only, each credited.
  const PH_NEAR = 400, PH_TOP = 1500, PH_MAX = 24, PH_FIRST = 9;
  const C2C_MEDIA = "https://media.camptocamp.org/c2corg-active/";
  async function c2cPhotos(id) {
    const r = await fetch(`https://api.camptocamp.org/routes/${encodeURIComponent(id)}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    return ((j.associations && j.associations.images) || []).filter((im) => im.filename).map((im) => {
      const size = (k) => C2C_MEDIA + im.filename.replace(/\.(\w+)$/, k + ".$1"), loc = (im.locales || [])[0] || {};
      return { src: "camptocamp.org", thumb: size("MI"), big: size("BI"), full: C2C_MEDIA + im.filename, page: `https://www.camptocamp.org/images/${im.document_id}`,
        title: loc.title || "Route photo", about: "", author: "", licence: im.image_type === "personal" ? "CC BY-NC-ND 4.0" : "CC BY-SA 4.0", date: "", dist: 0, own: true };
    });
  }
  const metresTo = (pts, lat, lon) => { let best = Infinity; for (const p of pts) best = Math.min(best, map.distance([p.lat, p.lon], [lat, lon])); return best; };
  async function routePhotos(r, info) {
    if (r.photos) return r.photos;
    const P = window.tfPhotos;
    if (!P) return (r.photos = { list: [], failed: true });
    const pts = info ? info.pts : [{ lat: r.lat, lon: r.lon }], top = info ? info.top : pts[0];
    // Around the top, then a few points along the line.
    const picks = [top];
    if (info) { const step = Math.max(1, Math.floor(pts.length / 6)); for (let i = 0; i < pts.length && picks.length < 8; i += step) picks.push(pts[i]); }
    const jobs = picks.map((p, k) => P.commons({ generator: "geosearch", ggscoord: `${p.lat.toFixed(5)}|${p.lon.toFixed(5)}`, ggsradius: k ? "1000" : String(PH_TOP), ggsnamespace: "6", ggslimit: "50" }).catch(() => null));
    const own = r.src === "c2c" ? c2cPhotos(r.id.slice(3)).catch(() => []) : Promise.resolve([]);
    const [mine, ...lists] = await Promise.all([own, ...jobs]);
    const seen = new Set(), list = [...mine];
    mine.forEach((p) => seen.add(p.full));
    for (const p of lists.filter(Boolean).flat()) {
      if (seen.has(p.full) || !p.at) continue;
      seen.add(p.full);
      const dist = metresTo(pts, p.at[0], p.at[1]), dTop = map.distance([top.lat, top.lon], p.at);
      if (dist <= PH_NEAR || dTop <= PH_TOP) list.push({ ...p, dist, from: "route", top: dTop <= PH_TOP && dist > PH_NEAR });
    }
    list.sort((a, b) => !!b.own - !!a.own || a.dist - b.dist);
    return (r.photos = { list: list.slice(0, PH_MAX), failed: lists.every((l) => l == null) });
  }
  // A photo whose title names the route: every word of 4+ letters in the name (words like "the", "run" and "bowl"
  // alone don't count, so "Glacier Bowl" needs "glacier"), e.g. "Saudan Couloir from the lift" for Saudan Couloir.
  const PH_GENERIC = new Set(["bowl", "bowls", "chute", "chutes", "run", "runs", "face", "ridge", "glades", "trees", "trail", "route", "line", "upper", "lower", "main", "north", "south", "east", "west", "left", "right", "mount", "peak"]);
  const phNorm = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "");
  function namesIt(p, r) {
    const words = phNorm(r.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !PH_GENERIC.has(w));
    if (!words.length) return false;
    const t = phNorm(`${p.title || ""} ${p.about || ""}`);
    return words.every((w) => new RegExp(`\\b${w}`).test(t));
  }
  function photosHtml(ph, isHut) {
    const { list, failed } = ph;
    const credit = (p) => [p.author && `© ${p.author}`, p.licence, p.src].filter(Boolean).join(" · ");
    const body = list.length ? `<div class="ab-photos">${list.map((p, i) => `<button type="button" class="ab-ph" data-i="${i}"${i >= PH_FIRST ? " hidden" : ""} title="${esc(p.title + (credit(p) ? " · " + credit(p) : ""))}">
        <img src="${esc(p.thumb)}" alt="${esc(p.title)}" loading="lazy" referrerpolicy="no-referrer"></button>`).join("")}</div>
      ${list.length > PH_FIRST ? `<button class="linkish ab-all" type="button">Show all ${list.length} photos</button>` : ""}
`
      : `<p class="sk-note">${failed ? "Couldn't reach the photo sources right now." : `No open photos found ${isHut ? "here" : "on this route or around its top"} yet.`}</p>`;
    return `<h4>${isHut ? "Photos nearby" : "Photos"}</h4>${body}`;
  }
  function bindPhotos(el, list) {
    const all = el.querySelector(".ab-all");
    if (all) all.addEventListener("click", () => { el.querySelectorAll(".ab-ph[hidden]").forEach((b) => { b.hidden = false; }); all.remove(); });
    el.querySelectorAll(".ab-ph").forEach((b) => b.addEventListener("click", () => window.tfPhotos.open(list, +b.dataset.i)));
    el.querySelectorAll(".ab-ph img").forEach((img) => img.addEventListener("error", () => img.closest(".ab-ph").remove()));
  }
  // Photos of the hut itself (alex 2026-11-03: "find if there is any pictures of the cabin on the internet, if yes add
  // them to the cabin info"). Open licences only, credited: the files listed for the hut in data/huts.json ('photos'),
  // the map's wikimedia_commons / image tag, then a live Wikimedia Commons search by the hut's name (a picture counts
  // only when its title or caption names the hut and its own place is within 500 m of it), then a picture taken right at the hut.
  // Club sites' own photos are copyrighted: the card links to them instead.
  const HUT_WORD = /\b(hut|huts|cabin|cabins|shelter|lodge|refuge|chalet|cabane|abri|bothy|camp|hostel)\b/;
  const HUT_GEN = /\b(the|and|of|du|de|la|le|les|des|hut|huts|cabin|shelter|lodge|refuge|chalet|cabane|abri|memorial|emergency|backcountry|alpine|mount|mt)\b/g;
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const stem = (w) => w.replace(/s$/, "");
  async function hutPhotos(r) {
    if (r.hutPh) return r.hutPh;
    const P = window.tfPhotos;
    if (!P) return (r.hutPh = []);
    const t = r.tags || {}, files = [...((r.facts && r.facts.photos) || [])];
    const wc = t.wikimedia_commons || "";
    if (/^File:/i.test(wc)) files.push(wc);
    const img = /commons\.wikimedia\.org\/wiki\/(File:[^?#]+)/i.exec(t.image || "");
    if (img) files.push(decodeURIComponent(img[1]).replace(/_/g, " "));
    const there = (p) => (p.at ? map.distance([r.lat, r.lon], p.at) : null);
    const out = [], seen = new Set();
    const add = (list, from) => list.forEach((p) => { if (!seen.has(p.full)) { seen.add(p.full); out.push({ ...p, dist: there(p), from: "hut", own: true, why: from }); } });
    const jobs = [];
    if (files.length) jobs.push(P.commons({ titles: [...new Set(files)].slice(0, 20).join("|") }).then((l) => {
      // Keep the hand-picked order.
      const key = (p) => decodeURIComponent((p.page || "").split("/wiki/")[1] || "").replace(/_/g, " ").toLowerCase();
      const want = files.map((f) => f.toLowerCase()), at = (p) => { const i = want.indexOf(key(p)); return i < 0 ? 99 : i; };
      return l.sort((a, b) => at(a) - at(b));
    }).catch(() => []));
    else jobs.push(Promise.resolve([]));
    if (/^Category:/i.test(wc)) jobs.push(P.commons({ generator: "categorymembers", gcmtitle: wc, gcmtype: "file", gcmlimit: "20" }).catch(() => []));
    else jobs.push(Promise.resolve([]));
    // By name: every word of the name that isn't "hut", "the"... must be in the photo's title or caption.
    const names = [r.name, ...((r.facts && r.facts.aka) || [])].filter(Boolean);
    const cores = names.map((n) => norm(n).replace(HUT_GEN, " ").replace(/\s+/g, " ").trim()).filter((c) => c.length >= 4);
    const core = cores[0];
    jobs.push(core ? P.commons({ generator: "search", gsrsearch: `"${core}" filetype:bitmap`, gsrnamespace: "6", gsrlimit: "30" }).then((l) => l.filter((p) => {
      const text = " " + norm(p.title + " " + p.about) + " ", words = text.split(" ").map(stem);
      // Found by name only: it must carry its own place (alex 2026-12-06 saw cartoon photos on a trail card found by name).
      const d = there(p);
      if (d == null || d > 500) return false;                                      // no place on it, or not taken at the hut
      if (names.some((n) => text.includes(" " + norm(n) + " "))) return true;      // the full name: "Wedgemount Hut"
      const all = cores.some((c) => c.split(" ").every((w) => words.includes(stem(w))));
      return all && HUT_WORD.test(text);                                        // "Elfin lakes shelter", at the hut
    })).catch(() => []) : Promise.resolve([]));
    // Taken right at the hut (within 60 m): most likely the hut or the view from its door.
    jobs.push(P.commons({ generator: "geosearch", ggscoord: `${r.lat.toFixed(5)}|${r.lon.toFixed(5)}`, ggsradius: "60", ggsnamespace: "6", ggslimit: "10" }).catch(() => []));
    const [mine, cat, named, at] = await Promise.all(jobs);
    add(mine, "list"); add(cat, "list"); add(named, "name"); add(at.filter((p) => p.at), "at");
    return (r.hutPh = out.slice(0, 12));
  }
  // The club or park page (its photos are theirs to show), and a web image search, when no open photo is found.
  function hutPhotoLinks(r) {
    const t = r.tags || {}, page = siteOf(t.website) || siteOf(t.url) || siteOf(r.facts && r.facts.src);
    const site = page ? page.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] : "";
    const q = encodeURIComponent(`"${r.name}" ${HUT_WORD.test(norm(r.name)) ? "" : "hut "}${r.lat > 0 && r.lon < -50 ? "Canada" : ""}`.trim());
    return [page ? `<a href="${esc(page)}" target="_blank" rel="noopener">Photos on ${esc(site)} ↗</a>` : "",
      r.name ? `<a href="https://www.google.com/search?tbm=isch&q=${q}" target="_blank" rel="noopener">Search the web for photos ↗</a>` : ""].filter(Boolean).join(" · ");
  }
  function hutPhHtml(r, list) {
    const p = list[0];
    if (!p) {
      const links = hutPhotoLinks(r);
      return links ? `<p class="sk-note sk-hutph-none">No free-to-use photo of this hut yet. ${links}</p>` : "";
    }
    const credit = [p.author && `© ${p.author}`, p.licence, p.src].filter(Boolean).join(" · ");
    return `<button type="button" class="sk-hutph" data-i="0" aria-label="Open the hut's photos"><img src="${esc(p.big || p.thumb)}" alt="${esc(p.title)}" referrerpolicy="no-referrer">
        ${list.length > 1 ? `<span class="sk-hutph-n">📷 ${list.length}</span>` : ""}</button>
      ${list.length > 1 ? `<div class="sk-hutph-row">${list.slice(1, 6).map((x, i) => `<button type="button" class="sk-hutph-t" data-i="${i + 1}"><img src="${esc(x.thumb)}" alt="${esc(x.title)}" loading="lazy" referrerpolicy="no-referrer"></button>`).join("")}</div>` : ""}
      <p class="sk-note sk-hutph-credit">${p.why === "at" ? "Taken at the hut. " : ""}${esc(credit)}</p>`;
  }
  function bindHutPh(el, list) {
    el.querySelectorAll(".sk-hutph, .sk-hutph-t").forEach((b) => b.addEventListener("click", () => window.tfPhotos.open(list, +b.dataset.i)));
    el.querySelectorAll(".sk-hutph-t img").forEach((img) => img.addEventListener("error", () => img.closest("button").remove()));
    const big = el.querySelector(".sk-hutph img");
    if (big) big.addEventListener("error", () => { const p = list[0]; if (p.full && big.src !== p.full) big.src = p.full; else el.querySelector(".sk-hutph").remove(); });
  }
  // GPX of the route, with the heights when they're loaded.
  function gpx(title, group, info) {
    const x = (s) => esc(s);
    const segs = info ? Object.values(info.pts.reduce((o, p) => ((o[p.seg] = o[p.seg] || []).push(p), o), {})).map((s) => s.sort((a, b) => a.d - b.d))
      : group.flatMap((r) => r.lines).map((l) => l.map(([lat, lon]) => ({ lat, lon })));
    const body = segs.map((s) => `<trkseg>${s.map((p) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">${p.e != null ? `<ele>${p.e.toFixed(1)}</ele>` : ""}</trkpt>`).join("")}</trkseg>`).join("\n");
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Trail Finder" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>${x(title)}</name></metadata><trk><name>${x(title)}</name>\n${body}\n</trk></gpx>\n`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([xml], { type: "application/gpx+xml" }));
    a.download = (title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "ski-route") + ".gpx";
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  // ---------- the route card: stats, start and top pins, flyover ----------
  let moreOpen = store.get("skiMore", false) === true;
  // Time for a ski tour, the Munter way the avalanche courses teach: 4 "units" an hour on the way up (1 unit = 1 km
  // or 100 m of climb), 10 on the way down. Up and down split by where the top is.
  function tourHours(info) {
    const ti = info.pts.indexOf(info.top), upKm = (ti >= 0 ? info.pts[ti].d : info.total / 2) / 1000, downKm = info.total / 1000 - upKm;
    return (upKm + info.up / 100) / 4 + (downKm + info.down / 100) / 10;
  }
  const fmtHours = (h) => (h < 0.75 ? `${Math.max(15, Math.round((h * 60) / 15) * 15)} min` : `${Math.round(h * 2) / 2} h`);
  // alex 2026-11-03: "the same kind of info elevation table in the trail info, a bit like mtb trail": six boxes
  // (length, climb, descent, time, top, bottom) and the height profile right on the card, not only under More details.
  // Your planned tour's card, right above, has its length, climb, descent and top: not again here (alex 2026-12-29).
  const PLAN_HAS = ["Length", "Climb", "Descent", "Top"];
  const rcCells = (r, cells) => (r && r.src === "plan" ? cells.filter((c) => !PLAN_HAS.includes(c[1])) : cells);
  const rcGrid = (cells) => `<div class="sk-stats sk-stats3">${cells.map(([v, n, tip]) => `<div${tip ? ` title="${tip}"` : ""}><b>${v}</b><span>${n}</span></div>`).join("")}</div>`;
  // A ski run (resort run or resort off-piste) shows how steep it is in place of the climb and the touring time, which
  // say nothing about a run ridden from a lift.
  // ski-terrain.js reads a line from its lower end (a tour climbs), so a run's descent is the larger of the two.
  const RUN_TIP = "Estimate from elevation data: the steepest 25 m of ground under the run, and the average along it";
  const LINE_TIP = "Estimate from elevation data: the steepest 25 m of ground under the trail";   // nordic and snowmobile trails (B6)
  function fillCard(info, bands, run) {
    const el = $("skRcStats");
    if (!el) return;
    el.innerHTML = rcGrid(run ? [[uKm(info.total / 1000), "Length"], ["↓ " + fmtM(Math.max(info.up, info.down)), "Descent"], [`${Math.round(runPitch(info))}°`, "Steepest", RUN_TIP],
      [info.avgSlope != null ? `${Math.round(info.avgSlope)}°` : "—", "Average slope", RUN_TIP], [fmtM(info.max), "Top"], [fmtM(info.min), "Bottom"]]
      : rcCells(selected, [[uKm(info.total / 1000), "Length"], ["↑ " + fmtM(info.up), "Climb"], ["↓ " + fmtM(info.down), "Descent"],
      noTrip(selected) ? [`${Math.round(runPitch(info))}°`, "Steepest", LINE_TIP] : [fmtHours(tourHours(info)), "Est. time", "Munter estimate: 4 km or 400 m of climb an hour up, 10 km or 1000 m an hour down"], [fmtM(info.max), "Top"], [fmtM(info.min), "Bottom"]]))
      // Est. time said what it is only in a tooltip phones never show (Skiing bug hunt 2026-12-10, C14): one way, as mapped.
      + profileSvg(info, bands || DEFAULT_BANDS, run) + `<p class="sk-note">${run || noTrip(selected) ? "" : "<span>Est. time: one way along the line as mapped, a Munter estimate.</span> "}<span>Orange on the profile is 30° and steeper.</span></p>`;
    bindProfile(el, info, run);
  }
  // ---------- conditions on the route card ----------
  // alex 2026-10-27: "when i click on a ski route i would like to see all the weather information necessary for
  // backcountry skiing: weather, avalanche risk, visibility, snow condition. make it user friendly." Four boxes on the
  // card, for today or one of the next two days: weather at the top and the bottom, the avalanche danger in the bands
  // the route goes through, the visibility at the top (clouds by height, clouds.js) and the snow (new snow, a guess at
  // the surface from the last 3 days, the closest snow station). Each box opens its part of More details. Everything
  // comes from what the details already load (the same Open-Meteo asks, cached), plus one ask at the bottom's height.
  let condDay = 0, condPicked = "", cond = null;   // condPicked: the date tapped on the card (it stays while it is one of the days)
  const CHIGH = "#e03131", CMID = "#f08c00", COK = "#2f9e44", CINFO = "#1c7ed6", CGREY = "#868e96";
  const localDate = (d) => d.toLocaleDateString("en-CA");
  // The date and hour in the route's own time zone (Open-Meteo's answer names it), as the weather table reads them: the
  // phone's zone made "Today" and the visibility hours wrong for a route in another zone (Skiing bug hunt 2026-12-10, B14).
  const zDate = (d, tz) => { try { return tz ? d.toLocaleDateString("en-CA", { timeZone: tz }) : localDate(d); } catch (e) { return localDate(d); } };
  const zHour = (d, tz) => { try { return tz ? +d.toLocaleString("en-CA", { hour: "numeric", hourCycle: "h23", timeZone: tz }) % 24 : d.getHours(); } catch (e) { return d.getHours(); } };
  const firstDay = (h) => (h >= 16 ? 1 : 0);   // the day the card opens on, by the hour there
  function condStart(r, group, live) {
    cond = { r, live, info: null, top: null, bot: null, hrs: null, err: "" };
    if (r.info) showCond(r.info);
  }
  function showCond(info) {
    const c = cond;
    if (!c || !c.live() || c.info === info) return;
    c.info = info;
    const bot = info.pts.reduce((b, p) => (p.e < b.e ? p : b), info.pts[0]);
    const got = (k) => (v) => { if (cond === c && c.live()) { c[k] = v; renderCond(); } };
    const top = () => weather(info.top.lat, info.top.lon, info.max, true).then((w) => { got("top")(w); wxLate(w, () => { if (cond === c && c.live()) top(); }); }, (e) => { if (cond === c && !c.top) { c.err = e.message; renderCond(); } });
    const low = () => weather(bot.lat, bot.lon, info.min, true).then((w) => { got("bot")(w); wxLate(w, () => { if (cond === c && c.live()) low(); }); }, () => { if (!c.bot) got("bot")(null); });
    top(); low();
    if (window.tfClouds && window.tfClouds.hours) window.tfClouds.hours(info.top.lat, info.top.lon, info.min, info.max).then(got("hrs"), () => { if (cond === c) c.noHrs = true; got("hrs")([]); });
    renderCond();
  }
  function renderCond() {
    const el = $("skCond");
    if (!el || !cond || !cond.live()) return;
    el.innerHTML = condHtml(cond);
    el.querySelectorAll(".sk-cond-days button").forEach((b) => b.addEventListener("click", () => { condDay = +b.dataset.d; condPicked = b.dataset.date; renderCond(); }));
    el.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => openMore(b.dataset.go)));
  }
  // Opens More details (it stays open, as with its button) at one section.
  function openMore(id) {
    const box = $("skMore"), btn = $("skMoreBtn");
    if (box && box.hidden && btn) btn.click();
    const sec = $(id) && !$(id).hidden ? $(id) : box;
    if (!sec) return;
    if (window.tfPanelScrollTo) window.tfPanelScrollTo(sec); else sec.scrollIntoView({ block: "start" });
  }
  // The hours of one day (8 am to 4 pm, when people are out: the hours from 8 to 15 o'clock) in an Open-Meteo answer.
  const dayHours = (w, date, h0 = 8, h1 = 15) => w.hourly.time.map((t, i) => (t.startsWith(date) && +t.slice(11, 13) >= h0 && +t.slice(11, 13) <= h1 ? i : -1)).filter((i) => i >= 0);
  const avg = (arr, idx) => { const v = idx.map((i) => arr[i]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const hmax = (arr, idx) => { const v = idx.map((i) => arr[i]).filter((x) => x != null); return v.length ? Math.max(...v) : null; };
  const deg = (v) => (v == null ? "–" : `${uDeg(v)}°`);
  const zoneOk = (tz) => { try { new Date(0).toLocaleDateString("en-CA", { timeZone: tz }); return { timeZone: tz }; } catch (e) { return {}; } };
  const hourWord = (t, tz) => new Date(t * 1000).toLocaleTimeString("en-CA", { hour: "numeric", ...(tz ? zoneOk(tz) : {}) }).replace(/\s?([ap])\.?m\.?/i, (m, a) => ` ${a.toLowerCase()}m`);   // "9 am", never "9 Am" (iPhone gives "9 AM", alex 2026-12-04)
  function condHtml(c) {
    const head = (days) => `<div class="sk-cond-head"><h4>Conditions</h4>${days.length > 1 ? `<div class="sk-cond-days" role="group" aria-label="Day">${days.map((d, i) => `<button type="button" data-d="${i}" data-date="${d.date}" aria-pressed="${i === condDay}">${esc(d.label)}</button>`).join("")}</div>` : ""}</div>`;
    const tile = (go, col, label, big, lines, extra = "") => `<button type="button" class="sk-ct" data-go="${go}" style="--c:${col}"><small>${label}</small><b>${big}</b>${extra}${lines.filter(Boolean).map((l) => `<span${l.m ? ' class="m"' : ""}>${l.m || l}</span>`).join("")}</button>`;
    if (!c || !c.info) return `${head([])}<p class="sk-note">Working out the route's heights for the forecast…</p>`;
    const w = c.top, info = c.info;
    if (!w) return `${head([])}<p class="sk-note">${c.err ? "Couldn't load the weather. Check your connection and try again." : "Loading the weather at the top and the bottom…"}</p>`;
    const dd = w.daily, tz = w.timezone, today = zDate(new Date(), tz);
    let t0 = dd.time.indexOf(today);
    if (t0 < 0) t0 = 7;
    const days = dd.time.slice(t0, t0 + 3).map((date, j) => ({ date, i: t0 + j, label: j === 0 ? "Today" : new Date(date + "T12:00").toLocaleDateString("en-CA", { weekday: "short" }) }));
    // After 4 pm, today's 8 am to 4 pm is over: the card opens on tomorrow (alex's recording 2027-01-01 8:04 PM: "Daylight
    // is over" and no rating on a tour planned for the next day). Today is one tap away.
    const first = days[1] && days[0].date === today ? firstDay(zHour(new Date(), tz)) : 0, pick = days.findIndex((d) => d.date === condPicked);
    condDay = pick >= 0 ? pick : first;
    const D = days[condDay], hrsTop = dayHours(w, D.date), b = c.bot, hrsBot = b ? dayHours(b, D.date) : [];

    // Weather: the day's temperature at the top and the bottom, the strongest wind up there, rain or snow, freezing level.
    const tTop = avg(w.hourly.temperature_2m, hrsTop), tBot = b ? avg(b.hourly.temperature_2m, hrsBot) : null;
    const tMaxTop = hmax(w.hourly.temperature_2m, hrsTop);   // the day's warmest hour at the top: an afternoon thaw counts, though the day's average is below 0
    const wind = hmax(w.hourly.wind_speed_10m, hrsTop), gust = dd.wind_gusts_10m_max[D.i], from = COMPASS[Math.round((dd.wind_direction_10m_dominant[D.i] || 0) / 45) % 8];
    const fz = hmax(w.hourly.freezing_level_height, hrsTop);
    const snowDay = dd.snowfall_sum[D.i] || 0, rainBot = b ? b.daily.precipitation_sum[D.i] - (b.daily.snowfall_sum[D.i] || 0) / 0.7 : 0;
    const wet = (dd.precipitation_sum[D.i] || 0) - snowDay / 0.7;   // Open-Meteo counts 0.7 cm of snow for each mm of water; the rest fell as rain
    const precip = snowDay >= 0.5 ? `❄ ${uCm(snowDay)} of snow up high` : wet >= 1 ? `🌧 ${uMm(wet)} of rain at the top` : rainBot >= 1 ? `🌧 ${uMm(rainBot)} of rain low down` : "Little or no rain or snow";
    const windWord = wind >= 50 || gust >= 80 ? "Very windy" : wind >= 30 || gust >= 55 ? "Windy" : wind >= 15 ? "Breezy" : "Light wind";
    const wCol = wind >= 50 || gust >= 80 ? CHIGH : wind >= 30 || gust >= 55 || wet >= 2 ? CMID : CINFO;
    const wxTile = tile("skWx", wCol, "Weather", `${wic(dd.weather_code[D.i])} ${deg(tTop)} / ${deg(tBot)}`, [
      { m: `at the top (${fmtM(info.max)}) / bottom` }, `💨 ${windWord}: ${uKmh(wind || 0)} ${from}, gusts ${uSpdN(gust || 0)}`, precip,
      // The thaw only when the top's own temperature (the models' middle, at the day's warmest hour) is above 0: the freezing level is the day's highest
      // from one model, and "-2° at the top … so thaw likely all the way up" said two things at once (B14).
      fz != null ? (fz > info.max ? `Freezing level ${fmtM(fz)}: above the top${tMaxTop != null && tMaxTop > 0 ? ", so thaw likely all the way up" : ""}` : `Freezing level ${fmtM(fz)}`) : "",
    ]);

    // Avalanche: the highest rating in the bands the route goes through that day, the light, the problems there.
    let avTile;
    const area0 = (avy || example) ? areaAt(info.top.lat, info.top.lon) : null, fc = area0 ? area0.forecast : null, dgList = (fc && fc.days) || [];
    // The bulletin's own day for the day picked above, by its date (never another day's rating: in the evening the
    // new bulletin starts tomorrow, so today has none).
    const fIdx = dgList.findIndex((x) => x.date === D.date);
    const dg = fIdx >= 0 ? dangerAt(info.top.lat, info.top.lon, info.min, info.max, fIdx) : null;
    if (!avy && !example && !avyErr) avTile = tile("skAvy", CGREY, "Avalanche", "Loading…", []);
    else if (!dg || !dg.r) {
      // No band on the route rated that day: Avalanche Canada's word for it (Early season, No rating...).
      const none = !dgList.length ? (condDay === 0 ? "No forecast here today" : "No forecast here") : fcExpired(fc) ? "Forecast expired" : condDay === 0 && fIdx < 0 && D.date < (dgList[0].date || "") ? "Forecast now for the next day" : fIdx < 0 ? "Not forecast yet"
        : dg && dg.gaps && dg.gaps.length ? noWords(dg.d, dg.gaps) : "No rating";
      const site = avySite(info.top.lat, info.top.lon);
      avTile = tile("skAvy", CGREY, "Avalanche", none, [{ m: !dgList.length ? (site === AVY_SITE.ca && !areaAt(info.top.lat, info.top.lon) ? NO_AREA : site.season) : `Check ${site.host} before you go.` }]);
    } else {
      const g = selGroup || [cond.r], pre = cond.r.src === "plan" || cond.r.src === "trip" ? null : groupTerrain(g);
      const official = g.find((x) => x.ates && x.ates.cls >= 1 && x.ates.cls <= 3)?.ates;
      // Short as the list says (the group's pieces added up); a planned tour by its own length.
      const cls = official ? official.cls : (pre ? pre.short : isShort(info.total / 1000)) ? 0 : Math.max(T.terrainClass(info).c, pre ? pre.c : 0);
      const nt = noTrip(cond.r), li = nt ? -1 : lightOf(dg, cls), L1 = li >= 0 ? T.LIGHTS[li] : null, cd = li >= 0 ? chartOf(dg, cls) : null, jpR = noLight(dg.area);   // jpR: Japan, no light and no word of one
      const bandsOn = bandsOnRoute(info, dg.area.bands, bandKm(info, dg.area.bands));
      const probs = (dg.area.forecast.problems || []).filter((p) => p.elevations.some((e) => bandsOn.includes(e))).map((p) => p.type);
      const gaps = dg.gaps || [];
      // A band on the route without a rating (Early season, No rating): named with Avalanche Canada's word, and no
      // trip planner light, which needs the danger all the way.
      avTile = tile("skAvy", DANGER[dg.r].color, "Avalanche", esc(dangerWord(dg.r)) + (example ? " (example)" : ""), [
        `${inBand(dg.band)} on this route`,
        ...gaps.map((b) => `<span>${esc(BANDS.find((x) => x[0] === b)[1])}</span>: <span>${esc(noWord(dg.d, b))}</span>`),
        !cls ? `<span>Terrain class not estimated (${IMP() ? "under 0.62 mi" : "under 1 km"})</span>${jpR ? "" : " · <span>no trip planner light</span>"}` : L1 ? `<span class="sk-rc-word" style="--c:${L1.color}">● ${esc(L1.label)}</span> · <span>${esc(T.CLASSES[cls].label)} terrain</span>${official ? "" : " <span>(estimate)</span>"}` : `<span>${esc(T.CLASSES[cls].label)} terrain</span>${official ? "" : " <span>(estimate)</span>"}${nt || jpR ? "" : " · <span>no trip planner light</span>"}`,
        ...(cd && cd.lifted ? [{ m: `<span>Light from the day's highest:</span> <span>${esc(DANGER[cd.r].label.replace(/^\d /, ""))} ${inBand(cd.band)}</span>` }] : []),
        probs.length ? `⚠ ${[...new Set(probs)].slice(0, 3).map((x) => `<span>${esc(x)}</span>`).join(", ")}` : { m: janF(dg.area.forecast) ? "Avalanche problems: on nadare.jp" : `${esc(cap(avyWho(dg.area.forecast)))} lists no problems for its bands` },
      ]);
    }

    // Visibility at the top in daylight: in the cloud, under it (flat light), clear or above a cloud sea.
    let visTile;
    if (!c.hrs) visTile = tile("skClouds", CGREY, "Visibility", "Loading…", []);
    else {
      const hs = c.hrs.filter((x) => { if (!x.day) return false; const t = new Date(x.t * 1000), h = zHour(t, tz); return zDate(t, tz) === D.date && h >= 8 && h <= 15; });
      const S = window.tfClouds.STATES, fogCode = dd.weather_code[D.i] === 45 || dd.weather_code[D.i] === 48;
      if (!hs.length && c.noHrs && !fogCode) visTile = tile("skClouds", CGREY, "Visibility", "–", [{ m: "The clouds couldn't be read: no signal, or the service is busy." }]);
      else if (!hs.length) visTile = tile("skClouds", fogCode ? CHIGH : CGREY, "Visibility", fogCode ? "Fog" : condDay === 0 ? "Daylight is over" : "Not forecast yet", condDay === 0 ? [{ m: "Pick a day above for its forecast." }] : []);
      else {
        const n = (st) => hs.filter((x) => x.top === st).length, inside = n("inside"), under = n("under"), good = n("clear") + n("above");
        const run = (st) => { let best = null, cur = null; hs.forEach((x, i) => { if (x.top === st) { cur = cur && cur.e === i - 1 ? { ...cur, e: i } : { s: i, e: i }; if (!best || cur.e - cur.s > best.e - best.s) best = cur; } else cur = null; }); return best; };
        const span = (r) => (r.s === 0 && r.e === hs.length - 1 ? "all day" : `${hourWord(hs[r.s].t, tz)} to ${hourWord(hs[r.e].t + 3600, tz)}`);
        let big, col, line;
        if (inside >= hs.length / 2) { big = "Poor: in the cloud"; col = CHIGH; line = `The top is in the cloud ${span(run("inside"))}. Hard to see the slope and the way.`; }
        else if (good >= hs.length / 2 && hs.filter((x) => x.wet || x.top === "inside").length >= hs.length / 4) { big = "Fair"; col = CMID; line = "Snow, rain or cloud at the top for part of the day."; }   // as This spot's visibility row says it
        else if (good >= hs.length / 2) {
          const above = n("above") > n("clear");
          big = above ? "Good: above the clouds" : "Good"; col = COK;
          line = `${above ? "Likely over a cloud sea" : "Likely clear at the top"} ${span(run(above ? "above" : "clear") || { s: 0, e: hs.length - 1 })}${c.hrs.length && hs.some((x) => x.bottom === "inside") ? ", cloud lower down" : ""}.`;
        } else { big = "Flat light"; col = CMID; line = `Under the clouds ${under ? span(run("under")) : "part of the day"}: bumps and drops are hard to see.`; }
        const strip = `<span class="sk-strip" aria-hidden="true">${hs.map((x) => `<i style="background:${S[x.top][0]}"></i>`).join("")}</span>`;
        visTile = tile("skClouds", col, "Visibility", big, [line, { m: `${hourWord(hs[0].t, tz)} to ${hourWord(hs.at(-1).t + 3600, tz)} at the top` }], strip);
      }
    }

    // Snow: new snow (or the day's snowfall for a day ahead), a guess at the surface, the closest snow station.
    const h = w.hourly, nowIdx = Math.max(0, h.time.findIndex((t) => t > w.current.time) - 1);
    const ref = condDay === 0 ? nowIdx : Math.max(0, h.time.indexOf(D.date + "T08:00"));
    const sumH = (arr, a, z) => { let t = 0; for (let i = Math.max(0, a); i <= Math.min(arr.length - 1, z); i++) t += arr[i] || 0; return t; };
    const snow24 = sumH(h.snowfall, ref - 23, ref), snow72 = sumH(h.snowfall, ref - 71, ref);
    let lastWarm = -1, rainTop = 0, windy = 0;
    for (let i = Math.max(0, ref - 71); i <= ref; i++) {
      const t = h.temperature_2m[i] ?? -99;
      if (t > 0.5) { lastWarm = i; rainTop += Math.max(0, (h.precipitation[i] || 0) - (h.snowfall[i] || 0) / 0.7); }
      if (i > ref - 24 && (h.wind_speed_10m[i] || 0) >= 35) windy++;
    }
    const since = lastWarm < 0 ? snow72 : sumH(h.snowfall, lastWarm + 1, ref);
    let surf, sCol;
    if (since >= 10) { surf = windy >= 3 ? "Wind-blown new snow likely: soft in sheltered places, wind-packed in open ones" : `Fresh snow likely: ${uCm(since)} since it last thawed`; sCol = windy >= 3 ? CMID : COK; }
    else if (rainTop >= 2) { surf = "Rain crust likely: hard and icy until new snow covers it"; sCol = CMID; }
    else if (lastWarm >= 0) { surf = "Melt-freeze crust likely: hard in the morning, softer in the sun"; sCol = CINFO; }
    else if (snow72 >= 3) { surf = "A little new snow on older snow"; sCol = CINFO; }
    else { surf = "Older settled snow likely, wind-packed in open places"; sCol = CINFO; }
    const bNow = b && b.current ? b.current.temperature_2m : null;
    const lowWet = b && ((condDay === 0 && bNow > 1) || avg(b.hourly.temperature_2m, hrsBot) > 1);
    const next24 = condDay === 0 ? sumH(h.snowfall, ref + 1, ref + 24) : 0;
    const st = (() => { if (!snow && !snowErr) loadSnow(); const x = nearSnow(info.top.lat, info.top.lon)[0]; return x && x.st.sd != null ? x : null; })();
    // A local report of today (Niseko) measures the new snow the model only estimates, often far less: 14 cm beside 60 to
    // 120 cm on 2027-01-02. The model's number stays, named as one, with where the measured one is.
    const jl = condDay === 0 && !example && area0 && area0.local, jDay = (x) => Math.floor((x + 9 * 3600e3) / 864e5);
    const meas = !!jl && /\d\s*cm\s+(?:of\s+)?(?:(?:new|fresh)\s+snow|in\s+(?:the\s+)?(?:last|past)\s+24)(?![^.]{0,40}(?:expected|forecast|likely))/i.test(jl.text || "") && jDay(Date.parse(jl.issued)) === jDay(Date.now()) && !!localHtml(area0, info.top.lat, info.top.lon);
    const big = condDay === 0 ? (snow24 >= 0.5 ? `${uCm(snow24)} new` : snow72 >= 0.5 ? `${uCm(snow72)} in 3 days` : "No new snow") : snowDay >= 0.5 ? `${uCm(snowDay)} that day` : "No snow that day";
    const snowTile = tile("skSnowNear", sCol, "Snow", big, [
      condDay === 0 ? { m: [snow24 >= 0.5 ? `last 24 h at the top, ${uCm(snow72)} in 3 days` : snow72 >= 0.5 ? "at the top, none in the last day" : "", next24 >= 1 ? `${uCm(next24)} more in the next day` : ""].filter(Boolean).join(" · ") || "at the top" } : { m: `${uCm(snow72)} in the 3 days before` },
      `${surf}${lowWet ? "; wet or crusty low down" : ""}`,
      meas ? `<span>That is a weather model's estimate.</span> <span>Snow measured today:</span> <span>${esc(jl.title)}, on this card</span>` : "",
      st ? { m: `Station ${esc(st.st.name)}, ${fmtM(st.st.ele)}: ${cm(st.st.sd)} (${plus(st.st.sd24)} in 24 h)` } : "",
    ]);

    // The weather's avalanche warning signs (read from now: on today, and on the day the card opens on), as short words that open the full text.
    const aw = (condDay === 0 || condDay === first) && !wxKept(w) ? avyWeather(w, info.max) : null;
    const signs = aw && aw.signs.length ? `<div class="sk-cond-signs">${aw.signs.map(([cl, t]) => `<button type="button" class="${cl}" data-go="skWx" title="${esc(t)}">${esc(t.split(":")[0])}</button>`).join("")}</div>` : "";
    const kept = wxKept(w) ? w : wxKept(b) ? b : null;
    return `${head(days)}${kept ? `<p class="sk-note wx-saved">Weather and snow: saved forecast read ${esc(window.tfWx.savedWhen(window.tfWx.savedOf(kept).at).replace(/\.$/, ""))}.</p>` : ""}<div class="sk-cond-grid">${wxTile}${avTile}${visTile}${snowTile}</div>${signs}
      <p class="sk-note">${condDay === 0 ? "Today" : esc(D.label)}, 8 am to 4 pm. Model forecasts (Open-Meteo) and ${esc(avyWho(fc, info.top.lat, info.top.lon))}; the snow surface is a guess from the last 3 days' weather. Tap a box for the details.</p>`;
  }

  // The selected tour's start (its lower end, where you put the skins on) and top, as FATMAP pinned them.
  function drawPins(info) {
    pinLayer.clearLayers();
    const a = info.pts[0], b = info.pts[info.pts.length - 1], start = a.e <= b.e ? a : b, top = info.top;
    const pin = (p, fill, label) => L.circleMarker([p.lat, p.lon], { pane: "ski", radius: 8, color: "#fff", weight: 3, fillColor: fill, fillOpacity: 1, interactive: false }).bindTooltip(label);
    pinLayer.addLayer(pin(start, "#2f9e44", `Start, ${fmtM(start.e)}`));
    if (Math.hypot(top.lat - start.lat, (top.lon - start.lon) * 0.65) > 0.0008) pinLayer.addLayer(pin(top, "#e03131", `Top, ${fmtM(top.e)}`));
    renderSkiKey();
  }
  // Flyover: the 3D camera flies the tour from its start to its top and on to its end, like FATMAP's. Any touch on
  // the map or Stop ends it. Not too close (zoom 13 in 3D), so the phone doesn't load more ground than it can hold.
  let flying = null;
  function stopFly() {
    if (!flying) return;
    cancelAnimationFrame(flying.raf); flying.pill.remove();
    flying.off();
    flying = null;
    const b = $("skFly"); if (b) b.innerHTML = `<span class="ic" aria-hidden="true">✈</span>Flyover`;
  }
  async function flyover(info, title, live) {
    stopFly();
    const mapEl = map.getContainer();
    // From the flat map on alex's iPhone, native 3D flies it where the 3D button opens native 3D (native-flyover.js).
    if (!mapEl.classList.contains("is3d") && window.tfNativeFly && (await window.tfNativeFly(info.pts, title))) return;
    // An iPhone with native 3D only (no web 3D map): nothing else can fly it.
    if (window.tfNative && window.tfNative.full && window.tfNative.full()) { if (window.tfToast) window.tfToast("The 3D map isn't ready, so no flyover. Try again in a moment."); return; }
    if (!mapEl.classList.contains("is3d")) document.getElementById("btn3d")?.click();
    let gl = null;
    for (let n = 0; n < 150; n++) { gl = window.trailMap3d; if (gl && gl.getStyle() && mapEl.classList.contains("is3d")) break; await new Promise((ok) => setTimeout(ok, 100)); }
    // Another route picked while the 3D map opened: not this one's flyover (Skiing bug hunt 2026-12-10, C14).
    if (live && !live()) return;
    if (!gl || !mapEl.classList.contains("is3d")) { if (window.tfToast) window.tfToast("The 3D map isn't ready, so no flyover. Try again in a moment."); return; }
    let pts = info.pts.slice();
    if (pts[0].e > pts[pts.length - 1].e) pts.reverse();
    // Distance along the way it's flown (pts[].d runs the other way when reversed).
    const along = [0];
    for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + map.distance([pts[i - 1].lat, pts[i - 1].lon], [pts[i].lat, pts[i].lon]));
    const total = along[along.length - 1] || 1, dur = Math.max(15000, Math.min(50000, (total / 1000) * 5000));
    const at = (m) => {
      m = Math.max(0, Math.min(total, m));
      let i = 1;
      while (i < along.length - 1 && along[i] < m) i++;
      const t = (m - along[i - 1]) / ((along[i] - along[i - 1]) || 1), p = pts[i - 1], q = pts[i];
      return [p.lon + (q.lon - p.lon) * t, p.lat + (q.lat - p.lat) * t];
    };
    const bear = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI;
    const pill = document.createElement("div");
    pill.className = "sk-fly"; pill.setAttribute("role", "status");
    pill.innerHTML = `<span>✈ Flyover: ${esc(title)}</span><button type="button">Stop</button>`;
    pill.querySelector("button").addEventListener("click", stopFly);
    L.DomEvent.disableClickPropagation(pill);
    mapEl.append(pill);
    if (window.tfLowerSheet) window.tfLowerSheet();   // phones: the whole map for the flight
    const box = document.getElementById("map3d"), touch = () => stopFly();
    box && box.addEventListener("pointerdown", touch);
    const onSport = () => stopFly();
    window.addEventListener("tf:sport", onSport);
    const b = $("skFly"); if (b) b.innerHTML = `<span class="ic" aria-hidden="true">■</span>Stop`;
    let heading = bear(at(0), at(400)), t0 = 0;
    const zoom = PHONE_UI() ? 13 : 13.5;
    flying = { raf: 0, pill, off: () => { box && box.removeEventListener("pointerdown", touch); window.removeEventListener("tf:sport", onSport); } };
    const step = (now) => {
      if (!flying) return;
      if (!t0) t0 = now;
      const f = Math.min(1, (now - t0) / dur), m = f * total, here = at(m);
      // Look 400 m ahead, and turn smoothly so a zigzag skin track doesn't shake the camera.
      let want = bear(here, at(m + 400)), diff = ((want - heading + 540) % 360) - 180;
      heading += diff * 0.04;
      gl.jumpTo({ center: here, zoom, pitch: 68, bearing: heading });
      if (f >= 1) { stopFly(); return; }
      flying.raf = requestAnimationFrame(step);
    };
    gl.jumpTo({ center: at(0), zoom, pitch: 68, bearing: heading });
    flying.raf = requestAnimationFrame(step);
  }
  const PHONE_UI = () => matchMedia("(max-width: 760px)").matches;

  let selToken = 0;
  // Close the details and drop the highlight: the ✕, or a tap on the map away from any route (alex 2026-10-24).
  function unselect() {
    if (!selected) return;
    selected = null; selToken++; $("skDetail").hidden = true; hoverLayer.clearLayers(); pinLayer.clearLayers(); stopFly();
    drawSki(); renderList(); renderForecast(); renderSkiKey();
  }
  // Parks Canada's own terrain classes put on routes already drawn (rogers.js reads its areas file after them, Skiing bug
  // hunt 2026-12-22): the lines, the list and an open card of one of those routes show it instead of the estimate.
  window.addEventListener("tf:ski-ates", (e) => {
    if (sport !== "ski" || !ski) return;
    const got = (e.detail && e.detail.routes) || [];
    // An open card of one of them is drawn again with the lines and list (select redraws them); before: drawn right after.
    if (selected && !$("skDetail").hidden && (selGroup || [selected]).some((x) => got.includes(x))) select(selected, false);
    else if (!(e.detail && e.detail.before)) { drawSki(); renderList(); }
  });
  function select(it, fly) {
    if (spot) closeSpot();
    // A place's pieces (a list or search entry) or a tapped piece: the card is for the one line the piece is on, its
    // sections joined; side-by-side lines with the same name and the same name far away are not added in (Skiing bug hunt
    // 2026-12-10, A8a, A8b: before, a tap took every same-name piece in half the piece's size around it, and an entry all of them).
    const r0 = Array.isArray(it) ? it[0] : it;
    const place = r0 && r0.lat == null && r0.src !== "plan" && r0.src !== "trip" ? (Array.isArray(it) && it.lns ? it : placeOf(r0)) : null;
    const group = place ? pcLineOf(place, r0) : Array.isArray(it) ? it : [it];
    const r = group[0];
    if (selected !== r) { hoverLayer.clearLayers(); pinLayer.clearLayers(); stopFly(); }
    const was = selected;
    selGroup = group;
    selected = r;
    // Your tour swapped for its other way (🛡 Safest on or off): no mapped route changes its highlight, so the
    // whole Skiing layer (and the 3D map's copy of it) isn't redrawn.
    // Nor when your tour is picked with no mapped route highlighted before (drawSki only marks the selected mapped
    // route or hut): ~0.6 s of redrawing every Skiing line on a phone for nothing (alex 2026-11-09, quick tour lag).
    const redraw = !((!was || was.src === "plan") && r.src === "plan");
    const flyBox = fly && r.lat == null ? group.reduce((b, x) => b.extend(x.bounds), L.latLngBounds(r.bounds.getSouthWest(), r.bounds.getNorthEast())) : null;
    const token = ++selToken, live = () => token === selToken && selected === r;
    // Picked from a list while planning with no points yet: that tour is the start of the plan.
    if (fly && plan.on && !plan.pts.length && !plan.seeding && !plan.startFor && r.lat == null && r.src !== "plan") setTimeout(() => { if (selected === r) planFromSelected(); }, 0);
    const d = $("skDetail");
    // "Where do you start?" open on this card stays open, with what was typed, when the card is drawn again as more comes
    // in about the same line (its terrain class, the forecast). Before, it closed under the finger on a slow signal.
    const asking = was === r && !d.hidden && $("skFrom") && !$("skFrom").hidden ? $("skFrom") : null, typing = asking && asking.contains(document.activeElement) && document.activeElement;
    const isHut = r.lat != null, isStart = isHut && r.src === "c2c", t = isStart ? TYPES[r.type] || TYPES.tour : isHut ? HUT : TYPES[r.type] || TYPES.other;
    const osmType = { w: "way", r: "relation", n: "node" }[r.id[0]];
    const mine = r.src === "plan" || r.src === "trip";   // your planned tour, or a cabin trip's way in (cabin-trip.js)
    const src = mine ? "your plan" : r.src === "bc"
      ? `BC Recreation Sites and Trails (<a href="https://www.sitesandtrailsbc.ca/" target="_blank" rel="noopener">sitesandtrailsbc.ca</a>)`
      : r.src === "c2c"
      ? `<a href="https://www.camptocamp.org/routes/${esc(r.id.slice(3))}" target="_blank" rel="noopener">camptocamp.org</a> (CC BY-SA)`
      : r.src === "sepaq"
      ? `Sépaq winter trails (<a href="https://www.donneesquebec.ca/recherche/dataset/sentiers-hivernaux" target="_blank" rel="noopener">Données Québec</a>, CC BY 4.0)`
      : r.src === "club"
      ? `${r.facts && r.facts.src ? `<a href="${esc(r.facts.src)}" target="_blank" rel="noopener">${esc(r.tags.operator || "the hut's club")}</a>` : esc(r.tags.operator || "the hut's club")} (not on OpenStreetMap yet)`
      : r.src === "hw"
      ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a> by ${esc(r.tags["hw:by"] || "Rob Thomson")} (<a href="https://hokkaidowilds.org/" target="_blank" rel="noopener">hokkaidowilds.org</a>, CC BY-SA 4.0): full guide, photos and topo map there`
      : r.src === "hand" && r.official
      ? `Whistler Blackcomb's own backcountry access map: ${linksHtml(r)}`
      : r.src === "hand"
      ? `${r.osmLine ? "the operator's pages and guide notes" : "trip reports and guidebooks"}${(r.links || []).length ? ": " + linksHtml(r) : ""}${r.osmLine ? `; the line follows trails on <a href="https://www.openstreetmap.org/" target="_blank" rel="noopener">OpenStreetMap</a>` : " (not on OpenStreetMap yet)"}`
      : r.src === "pc"
      ? `Parks Canada trails (<a href="https://open.canada.ca/data/en/dataset/64a90e8d-5bc0-4027-8645-b5881b4068d4" target="_blank" rel="noopener">open.canada.ca</a>, Open Government Licence)`
      : `<a href="https://www.openstreetmap.org/${osmType}/${r.id.slice(1)}" target="_blank" rel="noopener">OpenStreetMap</a>${(r.links || []).length ? `; more facts from ${linksHtml(r)}` : ""}`;
    const tags = tagsHtml(r);
    const club = !isHut && r.type === "snowmobile" ? clubNear(r.lines[0][0][0], r.lines[0][0][1]) : null;
    const title = isHut ? r.name || (isStart ? "camptocamp route" : KIND[r.kind] || "Hut") : nameOf(r) || "Unnamed route";
    const pt = isHut ? [r.lat, r.lon] : r.lines[0][0];
    d.hidden = false;
    // A route to follow gets FATMAP's short card first (photo, how risky today, km / climb / time, Flyover, Watch,
    // GPX, Go); the rest is under "More details", which stays open once opened.
    const isRoute = !isHut && !r.area;
    const len = isRoute ? group.reduce((s, x) => s + km(x), 0) : 0;
    const shut = isHut && !isStart && !!(r.tags && r.tags["hut:closed"]);   // a hut listed as closed: that comes first, over its photos
    const card = isRoute ? `<div class="sk-rc">
        <img class="sk-rc-ph" id="skRcPh" alt="" hidden referrerpolicy="no-referrer">
        <div><button type="button" class="sk-x" data-back-close aria-label="Close">✕</button><h3>${esc(title)}</h3></div>
        <div class="sk-rc-tag" id="skRcTag">${[esc(kindLabel(r, t)), diffPill(r.diff)].filter(Boolean).join(" · ")}</div>
        ${r.wb ? `<p class="sk-wbst" id="skWbSt"><span>Whistler Blackcomb's status today</span> <b>…</b></p>` : ""}
        ${closeLead(r)}
        ${jpVolc(pt[0], pt[1])}
        ${r.src === "hw" ? `<div id="skGate"></div>` : ""}
        ${club ? clubLead(club.c, r) : ""}
        ${place && place.lns && place.lns.length > 1 ? `<p class="sk-hint sk-lines">One of ${place.lns.length} lines with this name here: this card is for the one you picked.</p>` : ""}
        ${isUphill(r) ? `<p class="sk-hint sk-up">⬆ ${esc(UP_ABOUT)}</p>` : r.walk ? `<p class="sk-hint">${esc(WALK_ABOUT)}</p>` : ""}
        <div class="sk-rc-elev" id="skRcStats"${isRun(r) ? " data-run" : ""}>${rcGrid(isRun(r) ? [[uKm(len), "Length"], ["…", "Descent"], ["…", "Steepest"], ["…", "Average slope"], ["…", "Top"], ["…", "Bottom"]] : rcCells(r, [[uKm(len), "Length"], ["…", "Climb"], ["…", "Descent"], ["…", noTrip(r) ? "Steepest" : "Est. time"], ["…", "Top"], ["…", "Bottom"]]))}<p class="sk-note">Loading heights…</p></div>
        <div class="sk-cond" id="skCond">${condHtml()}</div>
        <div class="sk-rc-btns">
          <button type="button" id="skFly" title="Fly along the route on the 3D map"><span class="ic" aria-hidden="true">✈</span>Flyover</button>
          ${mine || noTrip(r) ? "" : `<button type="button" id="skRcWatch" aria-pressed="false" disabled title="${inJapan(pt[0], pt[1]) ? "Alerts in the bell when the danger rating on this tour's heights goes to Considerable or more" : "Alerts in the bell when this tour turns to Extra caution or Not recommended"}"><span class="ic" aria-hidden="true">🔔</span>Watch</button>`}
          <button type="button" id="skGpx" title="Download the route as a GPX file"><span class="ic" aria-hidden="true">⬇</span>GPX</button>
          ${r.src === "plan" ? "" : `<button type="button" id="skAddTour" title="Put this line in your planned tour: the route follows it from its top to its bottom"><span class="ic" aria-hidden="true">＋</span>Add to tour</button>`}
          ${window.tfRide ? `<button type="button" class="go" id="skFollow" title="Follow this tour with your location"><span class="ic" aria-hidden="true">▶</span>Go</button>` : ""}
        </div>
        ${mine || !window.tfRide ? "" : `<div class="sk-from" id="skFrom" hidden></div>`}
        <button type="button" class="sk-more-btn" id="skMoreBtn" aria-expanded="${moreOpen}" aria-controls="skMore">${moreOpen ? "Fewer details ▴" : "More details: avalanche check, slopes, forecast, weather ▾"}</button>
      </div>` : `<div><button type="button" class="sk-x" data-back-close aria-label="Close">✕</button><h3>${esc(title)}</h3></div>${shut ? bookHtml(r) : ""}${isHut && !isStart && !/^(parking|trailhead)$/.test(r.kind) ? `<div id="skHutPh" class="sk-hutphs"><p class="sk-note sk-hutph-none">Looking for photos of the hut…</p></div>` : ""}${isHut && !isStart && !shut ? bookHtml(r) : ""}`;
    d.innerHTML = `${card}<div id="skMore"${isRoute && !moreOpen ? " hidden" : ""} class="sk-morebox">
      ${r.src === "hw" && r.tags && r.tags["hw:closed"] ? `<p class="sk-wbst closed" role="note"><span>Closed or gone, as Hokkaido Wilds says on its page</span><small class="sk-note"> <span>Source:</span> <a href="${esc(r.url)}" target="_blank" rel="noopener">hokkaidowilds.org</a></small></p>` : ""}
      ${isRoute ? "" : jpVolc(pt[0], pt[1])}
      ${isHut && !isStart && !noNight(r) ? `<p class="sk-hint">${esc(r.src === "hw" ? HW_HUT : HUT_ABOUT[r.kind] || HUT_ABOUT.basic_hut)}</p>` : ""}
      <dl><dt>Type</dt><dd>${esc(isStart ? t.label + " (start point only; see camptocamp for the route)" : isHut ? KIND[r.kind] || (r.kind || "hut").replace(/_/g, " ") : kindLabel(r, t))}</dd>
      ${isHut ? "" : r.area ? `<dt>Size</dt><dd>${hectares(r).toFixed(0)} ha: mapped as an area (a bowl or zone), not a line to follow</dd>`
        : `<dt>Length</dt><dd>${uKm(group.reduce((s, x) => s + km(x), 0))}${group.length > 1 ? ` (${group.length} pieces)` : ""}</dd>`}
      ${r.diff ? `<dt>Difficulty</dt><dd>${esc(DIFF[r.diff] || r.diff)}</dd>` : ""}
      ${r.kind === "parking" || r.kind === "trailhead" ? `<dt>Drive</dt><dd><a href="https://www.google.com/maps/dir/?api=1&destination=${r.lat},${r.lon}" target="_blank" rel="noopener">Directions to here</a></dd>` : ""}
      ${r.routes ? `<dt>Part of</dt><dd>${esc(r.routes.join(", "))}</dd>` : ""}
      ${club ? `<dt>Club</dt><dd><a href="#" class="sb-go">${esc(club.c.name)}</a> (${esc(club.a.name)}, ${uKm(club.km, 0)} away): ${clubHas(club.c, club.a)}</dd>` : ""}
      ${tags.plain}<span id="skNear"></span></dl>
      ${isHut || r.area ? "" : `<div class="sk-sec" id="skCheck"><h4>Avalanche check</h4><p class="sk-note">Working out the terrain…</p></div>`}
      ${isHut ? "" : `<div class="sk-sec" id="skElev"><h4>${isRoute ? "Slopes" : "Elevation"}</h4><p class="sk-note">Loading heights…</p></div>`}
      ${r.kind === "parking" || r.kind === "trailhead" ? `<div class="sk-sec rr-box" id="skTrailNotes"></div>` : ""}
      <div class="sk-sec" id="skLocal" hidden></div>
      <div class="sk-sec" id="skAvy"></div>
      <div class="sk-sec" id="skWx"><h4>Weather</h4><p class="sk-note">Loading the forecast…</p></div>
      <div class="sk-sec" id="skSnowNear" hidden></div>
      ${mine ? "" : `<div class="sk-sec" id="skPh"><h4>Photos</h4><p class="sk-note">Looking for photos…</p></div>
      <p class="sk-note">From ${src}</p>`}</div>`;
    // A tour that leaves through a resort's gates leads with that resort's rule (rule 13; Japan second look Z3, 2027-01-01:
    // Niseko's loop through Gate 2 or 3 never named the Niseko Rules). Written in data/ski-areas.json, filled once it's in.
    if (r.src === "hw" && window.tfSkiAreas && window.tfSkiAreas.gateOf) window.tfSkiAreas.gateOf(r.id).then((a) => {
      const el = $("skGate");
      if (!a || !a.gate || !el || !live()) return;
      el.innerHTML = `<p class="sk-wbst closed" role="note"><span>${esc(a.gate)}</span></p><button type="button" class="sk-more-btn">Access rules and sources: <span>${esc(a.name)}</span></button>`;
      el.querySelector("button").onclick = () => window.tfSkiAreas.open(a.id);
    }).catch(() => {});
    const moreBtn = $("skMoreBtn");
    if (moreBtn) moreBtn.addEventListener("click", () => {
      moreOpen = $("skMore").hidden; store.set("skiMore", moreOpen);
      $("skMore").hidden = !moreOpen;
      planBtnWord();
      moreBtn.setAttribute("aria-expanded", String(moreOpen));
      moreBtn.textContent = moreOpen ? "Fewer details ▴" : "More details: avalanche check, slopes, forecast, weather ▾";
    });
    if (r.wb) wbStatus(r.wb).then((st) => {
      const el = $("skWbSt");
      if (!el || !live()) return;
      el.className = `sk-wbst ${st ? st.k : ""}`;
      el.querySelector("b").textContent = st ? st.label : "Couldn't load it: check their terrain status map";
    });
    const rcw = $("skRcWatch");
    if (rcw) rcw.addEventListener("click", () => { const w = $("skWatch"); if (w) w.click(); });
    const flyBtn = $("skFly");
    if (flyBtn) flyBtn.addEventListener("click", () => {
      if (flying) { stopFly(); return; }
      flyBtn.disabled = true;
      routeInfo(group).then((info) => { if (live()) flyover(info, title, live); }, () => window.tfToast && window.tfToast("Couldn't load the route's heights for the flyover."))
        .finally(() => { flyBtn.disabled = false; });
    });
    window.dispatchEvent(new CustomEvent("tf:ski-select", { detail: { item: r, el: $("skLocal") } }));   // rogers.js: permit areas, huts
    // Trailhead notes from skiers (road-reports.js, set "ski"): parking plowed or full, snow on the road, a skin track.
    const tn = $("skTrailNotes");
    if (tn) loadJs("road-reports").then(() => { const R = window.tfRoadReports; if (R && R.fill && tn.isConnected) R.fill(tn, { lat: r.lat, lon: r.lon, set: "ski", isCurrent: () => selected === r }); }).catch(() => {});
    d.querySelector(".sk-x").addEventListener("click", unselect);
    const fol = $("skFollow");
    const goNow = () => { if (plan.on) setPlanning(false); window.tfRide.follow(r.info ? chain(group) : group.flatMap((x) => x.lines), title); };
    // Go on a run or route asks where you start (alex 2026-12-04: "I click on go but it just created that route. But
    // how do I say where I start? I think the easiest is to put a point on the map but we can have a search section
    // too"): where you are now (follow it as before), a point tapped on the map, or a place or lift searched. A start
    // you pick goes in Plan a tour with this line after it, from its top, and that tour's Go follows the whole way.
    let from = $("skFrom");
    if (from && asking && fol) { from.replaceWith(asking); from = asking; Object.assign(from.tfFrom || {}, { group, title, goNow }); fol.setAttribute("aria-expanded", "true"); if (typing) typing.focus({ preventScroll: true }); }
    if (fol) fol.addEventListener("click", () => {
      if (!from) { goNow(); return; }
      if (!from.hidden) { from.hidden = true; fol.setAttribute("aria-expanded", "false"); return; }
      fromHtml(from, r, group, title, goNow);
      from.hidden = false; fol.setAttribute("aria-expanded", "true");
      if (window.tfPanelScrollTo) setTimeout(() => window.tfPanelScrollTo(fol), 50);   // the card's buttons, then the choices
    });
    showNearSnow();
    renderForecast();
    const go = d.querySelector(".sb-go");
    if (go) go.addEventListener("click", (e) => { e.preventDefault(); showClub(club.c); });
    const gpxBtn = $("skGpx");
    if (gpxBtn) gpxBtn.addEventListener("click", () => gpx(title, group, r.info));
    // Add to tour (alex 2026-11-04: "make it so you can put line in your tour"): the line goes in Plan a tour as two
    // points, its top and its bottom (a skin track: bottom then top), and the leg between them follows it as drawn.
    const addBtn = $("skAddTour");
    if (addBtn) addBtn.addEventListener("click", () => {
      addBtn.disabled = true;
      planRouteLine(r, group, title).finally(() => { addBtn.disabled = false; });
    });

    // The card shows first, then the map catches up (alex 2026-11-09 app test: Singing Pass took 1.5 s to show its card
    // while every Skiing line was redrawn and the map started to move). On the next frame: the highlight, the list's
    // current row, and the move. In 3D the route is looked at 55° down like a search result (place-search.js), not 70°:
    // tilted all the way, the far valleys behind it took the screen and ~3 MB of map pieces (18 s on LTE).
    requestAnimationFrame(() => setTimeout(() => {
      if (!live()) return;
      if (redraw) drawSki();
      renderList();
      if (!fly) return;
      if (r.lat != null) map.setView([r.lat, r.lon], Math.max(map.getZoom(), 14));
      else {
        if (document.querySelector("#map.is3d") && window.tf3dSearchView) {
          const pad = window.tfMapPad ? window.tfMapPad() : { tl: [0, 0], br: [0, 0] }, c = flyBox.getCenter();
          window.tf3dSearchView({ lat: c.lat, lon: c.lng, dy: (pad.br[1] - pad.tl[1]) / 2 });
        }
        map.fitBounds(flyBox, { padding: [30, 30], maxZoom: 15 });
      }
    }, 0));
    // The avalanche forecast is needed here even with the shading off.
    if (!avy && !example && !avyErr) loadAvy();
    const showAvy = (info) => {
      if (!live()) return;
      const p = info ? [info.top.lat, info.top.lon] : pt;
      const area = (avy || example) ? areaAt(p[0], p[1]) : null;
      const el = $("skAvy");
      el.innerHTML = avyHtml(area, info, p);
      const elev = $("skElev");
      const bands = area ? area.bands : DEFAULT_BANDS;
      if (info && elev) { elev.innerHTML = elevHtml(r.src === "plan" ? shownInfo(info) : info, bands, area, isRoute, isRun(r)); bindProfile(elev, info); }
      if (info && isRoute) fillCard(info, bands, isRun(r));   // the card's profile shows the treeline and alpine of this forecast area
      showCheck();
      if (r.src === "plan") planBtnWord();
    };
    // Under the weather: clouds by height against the route's top and bottom (clouds.js).
    const showWx = (lat, lon, ele, lo) => weather(lat, lon, ele, true).then((w) => {
      if (!live()) return;
      wxLate(w, () => { if (live()) showWx(lat, lon, ele, lo); });
      $("skWx").innerHTML = wxHtml(w, ele, isHut && !isStart && !/^(parking|trailhead)$/.test(r.kind || "")) + (window.tfClouds ? `<div class="sk-sec" id="skClouds"></div>` : "");
      if (window.tfClouds) window.tfClouds.chart($("skClouds"), { lat, lon, lo: lo ?? ele, hi: ele, kind: lo != null && ele - lo >= 60 ? "route" : "here" });
    })
      .catch((e) => { if (live()) $("skWx").innerHTML = `<h4>Weather</h4><p class="sk-note">Couldn't load the weather. Check your connection and try again.</p>`; });
    showAvy(r.info || null);
    if (!minData && !minErr) loadMin().then(() => showAvy(r.info || null));
    if (isRoute) condStart(r, group, live);
    const showPh = (info) => mine ? null : routePhotos(r, info).then((ph) => {
      const el = $("skPh"); if (!live() || !el) return; el.innerHTML = photosHtml(ph, isHut); bindPhotos(el, ph.list);
      // The card's photo only when it's really of this route (alex 2026-11-03: "most of the time it is not a picture of
      // the line"): the route's own (camptocamp), or one whose title names it. The nearby photos stay in Photos below.
      const img = $("skRcPh"), i0 = ph.list.findIndex((p) => p.own || namesIt(p, r)), p0 = ph.list[i0];
      if (img && p0) { img.src = p0.big || p0.thumb; img.alt = p0.title || ""; img.hidden = false; img.onclick = () => window.tfPhotos.open(ph.list, i0); img.onerror = () => { img.hidden = true; }; }
    });
    if ($("skHutPh")) hutPhotos(r).then((list) => {
      const el = $("skHutPh"); if (!live() || !el) return;
      el.innerHTML = hutPhHtml(r, list); bindHutPh(el, list);
    });
    if (isHut) { showWx(r.lat, r.lon, parseFloat(r.tags?.ele) || null); showPh(null); return; }
    routeInfo(group).then((info) => {
      if (!live()) return;
      showAvy(info);
      showWx(info.top.lat, info.top.lon, info.max, info.min);
      showPh(info);
      if (isRoute) { drawPins(info); showCond(info); }
      if (mine) renderPlan();
      if (r.src === "plan") warmPlanOther();
      const nb = $("skNear");
      if (nb) {
        nb.outerHTML = nearbyHtml(info);
        d.querySelectorAll(".sk-go").forEach((a) => a.addEventListener("click", (e) => {
          e.preventDefault();
          const h = [...(ski.huts || []), ...(ski.parking || []), ...(ski.starts || [])].find((x) => x.id === a.dataset.id);
          if (h) select(h, true);
        }));
      }
    }).catch((e) => {
      if (!live()) return;
      $("skElev").innerHTML = `<h4>Elevation</h4><p class="sk-note">Couldn't load the heights. Check your connection and try again.</p>`;
      // The card's stats, Conditions and Avalanche check said "Loading…" for ever (Skiing bug hunt 2026-12-10, B12b): they
      // say it too, with Try again (a tile that failed isn't kept, so it is asked again).
      const failP = `<p class="sk-note"><span>Couldn't load the heights. Check your connection.</span> <button type="button" class="sk-lowlink" data-retry>Try again</button></p>`;
      // (the reason and Try again once, on the stats: the same line stood on the card up to three times, 2026-12-23)
      let told = false;
      const needs = (t) => { if (told) return `<p class="sk-note">${t}</p>`; told = true; return failP; };
      const st = $("skRcStats");
      if (st) { st.querySelectorAll("b").forEach((x) => { if (x.textContent === "…") x.textContent = "–"; }); const n = st.querySelector(".sk-note"); if (n) n.outerHTML = needs(); }
      const cd = $("skCond");
      if (cd && !(cond && cond.info)) cd.innerHTML = `<div class="sk-cond-head"><h4>Conditions</h4></div>${needs("Conditions need this route's heights.")}`;
      const ck = $("skCheck");
      if (ck && /Working out/.test(ck.textContent)) ck.innerHTML = `<h4>Avalanche check</h4>${needs("The avalanche check needs this route's heights.")}`;
      d.querySelectorAll("[data-retry]").forEach((b) => b.addEventListener("click", () => { if (live()) select(r); }));
      if (mine) renderPlan();
      showWx(pt[0], pt[1], null);
      showPh({ pts: group.flatMap((x) => x.lines.flat()).map(([lat, lon]) => ({ lat, lon })), top: { lat: pt[0], lon: pt[1] } });
    });
  }

  // The avalanche check at the top of a route's details: the trip planner light for each forecast day, the terrain
  // class with what it's based on, and 🔔 Watch this tour (alerts in the bell, notify.js, from tf:skiWatch).
  let selGroup = null;
  const watchList = () => store.get("skiWatch", []);
  const watchKeyOf = (r, top) => (r.src === "plan" || r.src === "trip" ? `p:${top.lat.toFixed(3)},${top.lon.toFixed(3)}` : r.id);
  function showCheck() {
    const el = $("skCheck"), g = selGroup;
    if (!el || !g || selected !== g[0]) return;
    const r = g[0], info = r.info || null;
    const pre = r.src === "plan" || r.src === "trip" ? null : groupTerrain(g);
    const live = info ? T.terrainClass(info) : null;
    const preCls = pre ? { ...T.terrainClass(pre), ...T.CLASSES[pre.c], c: pre.c } : null;   // pre.c: the pieces' hardest, or their sum
    const official = g.find((x) => x.ates && x.ates.cls >= 1 && x.ates.cls <= 3)?.ates || null;
    // A short line (under 1 km, no official rating): no class and no light (see groupTerrain).
    const short = !official && (pre ? !!pre.short : !!(info && isShort(info.total / 1000)));   // as the list decides
    const cls = short ? { c: 0, label: "Not estimated", color: "#868e96", why: [], what: "Too short to estimate from the terrain map." }
      : official ? { ...(live || preCls || { why: [] }), ...T.CLASSES[official.cls], c: official.cls } : live && (!preCls || live.c >= preCls.c) ? live : preCls;
    if (!cls || (!info && !pre)) { el.innerHTML = `<h4>Avalanche check</h4><p class="sk-note">Working out the terrain…</p>`; return; }
    const lo = info ? info.min : pre.lo, hi = info ? info.max : pre.hi, top = info ? info.top : { lat: pre.top[0], lon: pre.top[1] };
    const area = avy || example ? areaAt(top.lat, top.lon) : null, f = area && area.forecast;
    const expired = f && !example && f.validUntil && new Date(f.validUntil) < new Date();
    // A light only for a day with a rating in every band the route goes through (gaps: "Early season", "No rating").
    const all = f && !expired && f.days ? f.days.map((d, j) => ({ d, j, ...dangerAt(top.lat, top.lon, lo, hi, j) })) : [];
    const days = all.filter((x) => lightOf(x, cls.c) >= 0).map((x) => chartOf(x, cls.c));
    const dayName = (d) => (d.date && d.date === fcDay(f) ? "Today" : d.label || d.date);
    // The day shown on the map first (by its date), else this bulletin's first rated day, named.
    const isNow = (x) => (dayDate && x.d.date ? x.d.date === dayDate : x.j === Math.min(day, f.days.length - 1));
    // The day shown, when a band the route goes through has no rating then (or the first such day, with no light on
    // any day): said with the forecast's own words ("treeline: Early season"), never as a light.
    const gapDay = all.find((x) => isNow(x) && x.gaps && x.gaps.length) || (!days.length ? all.find((x) => x.gaps && x.gaps.length) : null);
    // The other days with a light, one line each.
    const dayList = (xs) => (xs.length ? `<ul class="sk-checkdays">${xs.map((x) => `<li>${esc(dayName(x.d, x.j))}: ${lightPill(T.light(x.r, cls.c))} <span class="sk-note">${esc(dangerWord(x.r))}, ${bandName(x.band)}${x.lifted ? `, <span>the day's highest</span>` : ""}</span></li>`).join("")}</ul>` : "");
    let head;
    const jpR = inJapan(top.lat, top.lon);   // Japan: no light; the network's rating and link are in Conditions and the bulletin on this card, not again here
    const nt = noTrip(r);   // B6: a resort run, nordic or snowmobile trail: no light, no Watch
    if (jpR) {
      head = "";
    } else if (nt) {
      head = `<div class="sk-check" style="--c:#868e96"><b>No trip planner light</b><span>${esc(NO_TRIP[r.type])}</span></div>`;
    } else if (short) {
      head = `<div class="sk-check" style="--c:#868e96"><b>No trip planner light</b><span><span>${esc(SHORT_WHY)}</span> <span>Check ${siteLink(avySite(top.lat, top.lon))} before you go.</span></span></div>`;
    } else if (gapDay) {
      // The rated part's rating as given, then the bands with none in Avalanche Canada's words.
      const gw = gapDay.gaps.map((b) => `${bandName(b)}: ${noWord(gapDay.d, b)}`).join(", ");
      const rated = gapDay.r ? `${DANGER[gapDay.r].label.replace(/^\d /, "")} ${inBand(gapDay.band)}, no danger rating on part of this route` : "no danger rating on this route";
      head = `<div class="sk-check" style="--c:${cls.color}"><b>${cls.label} terrain</b><span>${esc(dayName(gapDay.d))}: ${esc(rated)} (${esc(gw)}), so no trip planner light. Check ${siteLink(avySite(top.lat, top.lon))} before you go.</span></div>
        ${dayList(days)}`;
    } else if (days.length) {
      const now = days.find(isNow) || days[0], l = T.light(now.r, cls.c), L0 = T.LIGHTS[l];
      head = `<div class="sk-check" style="--c:${L0.color}"><b>${L0.label}</b><span>${esc(dayName(now.d, now.j))}: ${esc(DANGER[now.r].label.replace(/^\d /, ""))} ${inBand(now.band)} × ${cls.label} terrain</span></div>
        <p class="sk-note">${esc(L0.what)}${now.lifted ? ` ${liftNote(now, true)}` : ""}</p>
        ${dayList(days.filter((x) => x !== now))}`;
    } else {
      head = `<div class="sk-check" style="--c:${cls.color}"><b>${cls.label} terrain</b><span>${f && expired ? "The forecast here has expired" : `No danger rating ${f ? "yet" : "here today"}`}, so no trip planner light. Check ${siteLink(avySite(top.lat, top.lon))} before you go.</span></div>`;
    }
    const k = watchKeyOf(r, top), on = watchList().some((w) => w.k === k);
    // A short line watched before (with a class then): no light now, so its alerts stop; it can still be unwatched.
    if (short && on && watchList().some((w) => w.k === k && w.cls)) store.set("skiWatch", watchList().map((w) => (w.k === k ? { ...w, cls: 0 } : w)));
    // A route that goes into a second forecast area names it, with its link: the check reads the top's area only (Skiing bug
    // hunt 2026-12-10, C14). Every 10th point of the worked-out line.
    const others = [];
    if (info && area) for (let i = 0; i < info.pts.length; i += 10) { const a = areaAt(info.pts[i].lat, info.pts[i].lon); if (a && a !== area && !others.includes(a)) others.push(a); }
    const otherHtml = others.length ? `<p class="sk-note"><span>Part of this route is in another forecast area:</span> ${others.map((a) => { const fo = a.forecast, nm = esc((fo && fo.title) || a.name || ""); return fo && fo.url ? `<a href="${esc(fo.url)}" target="_blank" rel="noopener">${nm}</a>` : nm; }).join(", ")}. <span>This check reads the top's area.</span></p>` : "";
    el.innerHTML = `<h4>Avalanche check${example ? " (example forecast)" : ""}</h4>${head}${otherHtml}
      <dl><dt>Terrain</dt><dd>${classPill(cls.c, official ? "Official ATES rating" : "Avalanche terrain, estimated")} <span class="sk-note">${official ? `official ATES rating${official.src ? ` from ${official.url ? `<a href="${esc(official.url)}" target="_blank" rel="noopener">${esc(official.src)}</a>` : esc(official.src)}` : ""}` : short ? (IMP() ? "under 0.62 mi" : "under 1 km") : "estimate"}</span><br>${esc(cls.what)}</dd>
        ${cls.why.length ? `<dt>${official ? "Terrain seen" : "Because"}</dt><dd><ul class="sk-why">${cls.why.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></dd>` : ""}</dl>
      <div class="sk-row"${((short && !jpR) || nt) && !on ? " hidden" : ""}><button type="button" class="btn sk-watch" id="skWatch" aria-pressed="${on}">${on ? "🔔 Watching this tour" : "🔔 Watch this tour"}</button></div>
      <p class="sk-note">${on ? jpR ? "<span>The bell tells you when the Japan Avalanche Network rates this tour's heights Considerable or more (and your phone too, if “Also send them to this phone” is on).</span> " : "<span>The bell tells you when this tour turns to Extra caution or Not recommended (and your phone too, if “Also send them to this phone” is on).</span> " : ""}<span>The terrain class is worked out from the shape of the ground, like ATES (simple, challenging, complex): forest, cornices, glaciers and small features aren't seen.</span> ${inJapan(top.lat, top.lon) ? "" : `<span>Where an area has an official rating, it's on</span> <a href="https://avalanche.ca/planning/trip-planner" target="_blank" rel="noopener">Avalanche Canada's trip planner</a>. <span>The light follows Avalanche Canada's Avaluator chart: it's for planning, not a decision on the day.</span>`}</p>`;
    $("skWatch").addEventListener("click", () => {
      const list = watchList().filter((w) => w.k !== k);
      if (on && window.tfAccount && window.tfAccount.gone) window.tfAccount.gone("skiWatch", k);   // so the account doesn't bring it back
      if (!on) {
        list.unshift({ k, at: Date.now(), n: r.src === "plan" ? "Your planned tour" : r.src === "trip" ? r.name : nameOf(r) || "Unnamed tour", c: [Math.round(top.lat * 1e5) / 1e5, Math.round(top.lon * 1e5) / 1e5], lo: Math.round(lo), hi: Math.round(hi), cls: cls.c });
        if (store.get("avyAlert", null) !== true) store.set("avyAlert", true);   // watching a tour means wanting its alerts
      }
      store.set("skiWatch", list.slice(0, 40));
      showCheck();
    });
    // The card at the top: the light of the day shown (or the terrain class) as its coloured word, and Watch. Only that
    // day's, named when it isn't today (lightDay).
    const tg = $("skRcTag");
    if (tg) {
      const now = nt ? null : days.find(isNow), L1 = now ? T.LIGHTS[T.light(now.r, cls.c)] : null;
      tg.innerHTML = r.src === "plan" ? esc(kindLabel(r, TYPES[r.type] || TYPES.other)) : [L1 ? `<span class="sk-rc-word" style="--c:${L1.color}">● ${lightDay(now.d, f, true)}<span>${esc(L1.label)}</span></span>` : "", classPill(cls.c, official ? "Official ATES rating" : ""),
        esc(kindLabel(r, TYPES[r.type] || TYPES.other)), diffPill(r.diff)].filter(Boolean).join(" · ");
    }
    renderCond();
    const cw = $("skRcWatch");
    if (cw) { cw.disabled = short && !jpR && !on; cw.setAttribute("aria-pressed", String(on)); cw.innerHTML = `<span class="ic" aria-hidden="true">🔔</span>${on ? "Watching" : "Watch"}`; }
  }

  // The closest snow stations, under a route's or a hut's details.
  function showNearSnow() {
    const el = $("skSnowNear"), r = selected;
    if (!el || !r) return;
    const at = r.lat != null ? [r.lat, r.lon] : r.info ? [r.info.top.lat, r.info.top.lon] : r.lines[0][0];
    if (!snow && !snowErr) loadSnow();
    const list = nearSnow(at[0], at[1]);
    el.hidden = !list.length;
    el.innerHTML = `<h4>Snow stations nearby</h4>` + list.map(({ st, km }) =>
      `<p><a href="#" data-st="${esc(st.id)}">${esc(st.name)}</a> <span class="sk-note">${fmtM(st.ele)}, ${uKm(km, 0)} away</span><br>${st.sd != null ? `Snow <b>${cm(st.sd)}</b> · last 24 h <b>${plus(st.sd24)}</b> · 3 days ${plus(st.sd72)}` : "No snow depth sensor"}${st.ta != null ? ` · ${uC(st.ta)}` : ""}</p>`).join("");
    el.querySelectorAll("[data-st]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); const st = snow.stations.find((x) => x.id === a.dataset.st); if (st) { if (!shown.has("snow")) { shown.add("snow"); applySwitches(); } showStation(st); } }));
  }
  // ---------- plan a tour ----------
  // Tap the map for each point of the way (up the skin track, then the way down): the line goes straight between
  // them, as on CalTopo. As soon as there are two points the tour gets the same details as a mapped route (heights,
  // slopes under it and above it, the avalanche forecast for its bands, weather at the top, GPX and Follow). Slope
  // angles show while planning. The plan stays on this device until it's cleared.
  // 🛡 Safest way (ski-route.js): with it on, the line between the points is the one it found (kept with the points it
  // was found for), not straight.
  const planKey = () => JSON.stringify(plan.pts);
  // Planning a tour waits on the tour agreement (risk.js tfRiskOk("avy"): the same sheet the Less exposed way always
  // asked, kept per device and read again each winter), as MTB's Plan a route, Hiking's Plan a hike and Moto's routes
  // wait on theirs (CLAUDE.md "route or tour planning waits on tfRiskOk(kind)"; Skiing bug hunt 2026-12-10, B4: only the
  // Less exposed way asked; ✎ Plan a tour, a typed plan, Ask's Make this tour, a saved tour reopened, Add to tour and
  // Go's "Where do you start?" drew a tour in avalanche terrain with nothing agreed).
  // riskHas(): already agreed on this device, read at once so everything after the first time runs exactly as before
  // (same tap, nothing to wait for). An older cached risk.js with no .has: remembered for this visit once agreed.
  // riskThen(fn): fn now when agreed; otherwise the sheet first, fn after "I understand and accept", nothing after
  // Cancel (the map, the tour on it and the saved tours stay as they were).
  // Each way in below starts with the same line: it hands itself to riskThen and stops. setPlanning(true) has it too, so
  // a way in added later can't open planning without it. A tour kept from before still shows when the app opens (no
  // sheet at opening), with tfRiskLine() on its card.
  let riskSeen = false;
  const riskHas = () => !window.tfRiskOk || riskSeen || !!(window.tfRiskOk.has && window.tfRiskOk.has("avy"));
  const riskThen = (fn) => (riskHas() ? fn() : window.tfRiskOk("avy").then((ok) => { if (!ok) return false; riskSeen = true; return fn(); }));
  // The tour's line with the Less exposed way off: straight between the points, except along a line put in the tour
  // (Add to tour, Go's "Where do you start?"), which is followed as drawn. It was straight from its top to its bottom
  // (alex 2026-12-04, Flute North Bowl).
  // As ski-route.js viaOf: only while the leg still runs from one end of the line to the other (60 m), either way round;
  // a point moved up or down the list, or a reversed tour, goes straight again.
  const planLine = () => plan.pts.flatMap((p, i) => {
    const v = i && p[2] && p[2].via && p[2].via.length > 1 ? p[2].via : null;
    if (!v) return [[p[0], p[1]]];
    const a = plan.pts[i - 1], z = v[v.length - 1], near = (x, y) => map.distance([x[0], x[1]], [y[0], y[1]]) <= 60;
    if (near(v[0], a) && near(z, p)) return v.map((q) => [q[0], q[1]]);
    if (near(z, a) && near(v[0], p)) return v.map((q) => [q[0], q[1]]).reverse();
    return [[p[0], p[1]]];
  });
  // A found way is only good on the day it was found: its danger ratings are that day's forecast, shown as "today".
  const sameDay = (t) => !!t && new Date(t).toDateString() === new Date().toDateString();
  const safePath = () => (plan.safe && plan.path && plan.path.key === planKey() && sameDay(plan.path.at) && plan.path.line && plan.path.line.length > 1 ? plan.path : null);
  // Each way's heights and slopes are kept (by its points and whether it's the safest way), so turning 🛡 Safest on
  // and off shows the other way's numbers and card at once instead of working them out again (alex 2026-11-04: "It
  // lag when I activate and deactivate safest way").
  const planInfo = new Map();
  const planLineKey = () => (plan.pts.length < 2 ? "" : (safePath() ? "s" : "p") + planKey());
  function planRoute() {
    if (plan.pts.length < 2) return null;
    const sp = safePath(), line = sp ? sp.line.slice() : planLine(), key = planLineKey();
    const r = { id: "plan", src: "plan", type: "tour", name: sp ? (sp.by === "trail" ? "Your tour, by the trail" : "Your tour, less exposed way") : "Your planned tour", tags: {}, g: [line.flatMap((p) => [p[0], p[1]])], lines: [line], bounds: L.latLngBounds(line), key };
    if (planInfo.has(key)) r.info = planInfo.get(key);
    return r;
  }
  // Once one way's numbers are in, the other way's (straight between the points, or the safest way when it's been
  // found) are worked out quietly too, so even the first 🛡 Safest switch is instant.
  function warmPlanOther() {
    if (plan.pts.length < 2) return;
    const k = planKey(), sp = plan.path && plan.path.key === k && sameDay(plan.path.at) && plan.path.line && plan.path.line.length > 1 ? plan.path : null;
    const other = safePath() ? { key: "p" + k, line: planLine() } : sp ? { key: "s" + k, line: sp.line.slice() } : null;
    if (!other || planInfo.has(other.key)) return;
    setTimeout(() => {
      if (planInfo.has(other.key) || planKey() !== k) return;
      routeInfo([{ src: "plan", key: other.key, lines: [other.line] }]).catch(() => {});
    }, 800);
  }
  // A tour kept from last time (or from another device) had no numbers until a point moved: "Working out heights and
  // slopes…" stayed on for good (alex's recording 2026-11-05). Work them out quietly once, then show them.
  // planNoH: the line whose heights couldn't be had (Skiing bug hunt 2026-12-10, B12c: with no connection the read
  // failed, planWarming stayed set and "Working out heights and slopes…" / "Working it out…" stayed on for good, even
  // once the connection was back). The card and the plan bar now say so, with Try again; it is also tried again by
  // itself when the phone says it's back online, and whenever the line changes (another key).
  let planWarming = "", planNoH = "";
  function warmPlanNow() {
    const r = planRoute();
    if (!r || r.info || planWarming === r.key || planNoH === r.key) return;
    planWarming = r.key;
    routeInfo([r]).then(() => { if (planNoH === r.key) planNoH = ""; if (planLineKey() === r.key) renderPlan(); },
      () => { if (planWarming === r.key) planWarming = ""; planNoH = r.key; if (planLineKey() === r.key) renderPlan(); })
      .finally(() => { if (planWarming === r.key) planWarming = ""; });
  }
  const planRetryH = () => { if (!planNoH) return; planNoH = ""; if (plan.pts.length > 1) renderPlan(); };
  window.addEventListener("online", planRetryH);
  window.addEventListener("tf:uphill", () => { if (plan.pts.length > 1) renderPlan(); if (spot && $("skSpotShut")) $("skSpotShut").innerHTML = shutHere(spot.lat, spot.lon); });   // the resorts' closed areas are in (uphill.js)
  // The numbers for the way on the map now: none while the other way's are still showing.
  const planNowInfo = () => {
    const key = planLineKey();
    if (!key) return null;
    if (selected && selected.src === "plan" && selected.key === key && selected.info) return selected.info;
    return planInfo.get(key) || null;
  };
  // The same numbers the way's steps show, for the tour card, the plan bar and More details (wayNums).
  const shownInfo = (info) => { const w = info && wayNums(safePath(), info); return w ? w.shown : info; };
  // The plan's labels on the 3D map too (it doesn't show Leaflet markers): Start, 1, 2 ... End and the !n watch-outs
  // (alex 2026-11-04: "put point on map in the route").
  let planGl = [];
  function planGlPin(ll, html, z, onDrag, onTap) {
    const gl = window.trailMap3d;
    if (!gl || !window.maplibregl) return;
    const el = document.createElement("div");
    el.className = "sk-plangl"; el.style.zIndex = z; el.style.pointerEvents = onDrag || onTap ? "auto" : "none"; el.innerHTML = html;
    if (onTap) el.addEventListener("click", (e) => { e.stopPropagation(); onTap(); });
    const m = new maplibregl.Marker({ element: el, anchor: "center", opacityWhenCovered: 1, draggable: !!onDrag }).setLngLat([ll[1], ll[0]]).addTo(gl);
    if (onDrag) {
      // A tap on a point isn't a new point there; a drag moves it (alex 2026-11-04: "I want to move it on the map").
      el.addEventListener("click", (e) => e.stopPropagation());
      m.on("dragstart", () => { plan.dragAt = Date.now(); });
      m.on("dragend", () => { plan.dragAt = Date.now(); const c = m.getLngLat(); onDrag(L.latLng(c.lat, c.lng)); });
    }
    planGl.push(m);
  }
  // While a tour is planned or shown, everything else on the map steps back so the route reads first (alex 2026-11-05:
  // "When you set a route make everything else just a bit smaller", "Smaller highlighted line"): the other lines
  // (slackcountry, freeride, touring, runs, lifts...) thinner and a little fainter, their names and pins smaller, on the
  // flat map and in 3D (map3d.js copies the thinner lines; tf:routefocus for its names). The tour's own lines, its points
  // and a line offered while planning keep their size. Areas (polygons) are left as they are.
  const FOCUS_W = 0.5, FOCUS_O = 0.7;
  let focusOn = false;
  const thinIt = (l) => {
    if (!focusOn || !(l instanceof L.Polyline) || l instanceof L.Polygon || l._tfThin || plan.layer.hasLayer(l) || !(l.options.weight > 0)) return;
    l._tfThin = { w: l.options.weight, o: l.options.opacity };
    l.setStyle({ weight: Math.max(1.5, l.options.weight * FOCUS_W), opacity: (l.options.opacity == null ? 1 : l.options.opacity) * FOCUS_O });
  };
  map.on("layeradd", (e) => thinIt(e.layer));
  function routeFocus(want) {
    if (want === focusOn) return;
    focusOn = want;
    document.body.classList.toggle("sk-route-focus", want);
    map.eachLayer((l) => {
      if (want) thinIt(l);
      else if (l._tfThin) { const t = l._tfThin; delete l._tfThin; l.setStyle({ weight: t.w, opacity: t.o }); }
    });
    map.fire("trailfocus");   // map3d.js: copy the lines again
    window.dispatchEvent(new CustomEvent("tf:routefocus", { detail: want }));
  }
  function drawPlan() {
    routeFocus(sport === "ski" && (plan.on || (plan.show && plan.pts.length > 1)));
    plan.layer.clearLayers();
    planGl.forEach((m) => m.remove()); planGl = [];
    if (sport === "ski" && plan.choice) { drawChoice(); return; }
    if (sport !== "ski" || (!plan.pts.length && !plan.offer)) return;
    // The tour is on the map only while it's being planned or edited, or after Show on map (alex 2026-11-04: "are we
    // always seeing the ski route on the map? i dont want to always see it"). It stays saved either way.
    if (!plan.on && !plan.show) return;
    // Zoomed out, only the line: its numbered points and watch-outs piled up into one blob.
    const pins = plan.on || map.getZoom() >= 12;
    const sp = safePath();
    if (sp && otherOf()) drawOther(otherOf());
    if (sp) {
      const C = SAFE_CLS;
      // Easy to pick out among the runs and trails (alex 2026-11-04: "hard to see the route"): a dark halo, a white band, then the colours.
      for (const r of sp.runs) plan.layer.addLayer(L.polyline(r.pts, { pane: "ski", color: "#111", weight: 14, opacity: 0.45, lineCap: "round", lineJoin: "round", interactive: false }));
      for (const r of sp.runs) plan.layer.addLayer(L.polyline(r.pts, { pane: "ski", color: "#fff", weight: 10, opacity: 1, lineCap: "round", lineJoin: "round", interactive: false }));
      for (const r of sp.runs) plan.layer.addLayer(L.polyline(r.pts, { pane: "ski", color: (C[r.cls] || C.ok).color, weight: 6, opacity: 1, lineCap: "round", lineJoin: "round", interactive: false }));
      // No advice tags or regroup pins on the map (alex 2026-11-06: "that the advise off pls", "we need to be carefull
      // with the presition of the app"): the coloured line shows the terrain; the Watch out list says what's there.
    } else if (plan.pts.length > 1) {
      const pl = planLine();
      plan.layer.addLayer(L.polyline(pl, { pane: "ski", color: "#fff", weight: 8, opacity: 0.9, interactive: false }));
      plan.layer.addLayer(L.polyline(pl, { pane: "ski", color: plan.safe ? "#868e96" : "#e8590c", weight: 4, opacity: 1, dashArray: plan.on || plan.safe ? "10 6" : null, interactive: false }));
    }
    // A freeride or slackcountry line tapped while planning: lit up until it's added or passed over.
    if (plan.offer && !map.getPane("skiOffer")) { map.createPane("skiOffer").style.zIndex = 450; map.getPane("skiOffer").style.pointerEvents = "none"; }   // over the freeride and slackcountry lines
    if (plan.offer) for (const line of plan.offer.lines) {
      plan.layer.addLayer(L.polyline(line, { pane: "skiOffer", color: "#111", weight: 12, opacity: 0.55, lineCap: "round", interactive: false }));
      plan.layer.addLayer(L.polyline(line, { pane: "skiOffer", color: "#ffd43b", weight: 7, opacity: 1, lineCap: "round", interactive: false }));
    }
    // The points are labelled like the step list (Start, 1, 2 ... End). While planning they're bigger and can be
    // dragged to a new spot, on the flat map and in 3D (alex 2026-11-04: "I want to move it on the map").
    if (!map.getPane("skiSafePt")) { map.createPane("skiSafePt").style.zIndex = 660; map.getPane("skiSafePt").style.pointerEvents = "none"; }   // over the parking and hut pins
    const n = plan.pts.length, drag = plan.on;
    if (pins) plan.pts.forEach((q, i) => {
      const cls = `sk-safe-pt${drag ? " drag" : ""}${i ? "" : " first"}${plan.flash === i ? " new" : ""}`, name = esc(ptName(i, n, true));
      const m = L.marker(q, { pane: "skiSafePt", tfLabel: true, interactive: drag, draggable: drag, keyboard: false, autoPan: true,
        icon: L.divIcon({ className: "", html: `<div class="${cls}">${name}</div>`, iconSize: [0, 0], iconAnchor: [0, 0] }) });
      if (drag) {
        m.on("click", (e) => L.DomEvent.stopPropagation(e));
        m.on("dragstart", () => { plan.dragAt = Date.now(); });
        m.on("dragend", () => { plan.dragAt = Date.now(); movePt(i, m.getLatLng()); });
      }
      plan.layer.addLayer(m);
      planGlPin(q, `<div class="${cls} gl">${name}</div>`, 5, drag ? (ll) => movePt(i, ll) : null);
    });
    if (window.tfLabels3d) window.tfLabels3d(window.trailMap3d, planGl);   // no number behind another in 3D
    if (!map.hasLayer(plan.layer)) plan.layer.addTo(map);
  }
  window.addEventListener("tf:map3d", () => setTimeout(drawPlan, 0));
  // Its points come back in close (zoom 12) and go zoomed out.
  let planPinsWere = map.getZoom() >= 12;
  map.on("zoomend", () => { const z = map.getZoom() >= 12; if (z !== planPinsWere) { planPinsWere = z; if (plan.show && !plan.on) drawPlan(); } });
  // While planning, a bar on the map keeps the totals and the buttons in sight (on a phone the panel is lowered).
  const planBar = document.createElement("div");
  planBar.className = "sk-planbar"; planBar.hidden = true; planBar.setAttribute("role", "status");
  document.querySelector(".mapwrap").append(planBar);
  L.DomEvent.disableClickPropagation(planBar);
  // The tour's details card is open: its button on the tour card closes it (alex's recording 2026-12-29: "Show details"
  // stayed "Show details" with them showing).
  const planOpen = () => !!(selected && selected.src === "plan" && !$("skDetail").hidden);
  // The ratings are on the tour card, or in its details while their More details shows them: never both (alex 2026-12-29).
  // Only once the details really show that same bulletin's table (no signal, or a top in another forecast area: the card
  // keeps its own; second look 2026-12-29).
  const rateOpen = () => { const t = planOpen() && $("skMore") && !$("skMore").hidden && document.querySelector("#skAvy .sk-avt"), av = plan.path && plan.path.av; return !!(t && av && t.dataset.t === (av.title || "")); };
  let openWas = false;
  const planBtnWord = () => {
    if (rateOpen() !== openWas && !$("skPlan").hidden && !plan.wait && !plan.naming) { renderPlan(); return; }
    const b = $("skPlanShow"), w = planOpen() ? "Hide details" : "Show details"; if (b && b.dataset.w !== w) { b.dataset.w = w; b.textContent = w; }
  };
  window.addEventListener("tf:ski-select", planBtnWord);
  if ($("skDetail")) new MutationObserver(planBtnWord).observe($("skDetail"), { attributes: true, attributeFilter: ["hidden"] });
  // The trip planner's word for the day shown ("Tue: Not recommended") leads the tour's own card, worked out as the
  // details' Avalanche check does (it stood under every step of the way, alex 2026-12-29); the details' tag drops it.
  function tourLight(info) {
    if (!info || !info.top || !T || isShort(info.total / 1000)) return "";
    const c = T.terrainClass(info), a = avy && !example ? areaAt(info.top.lat, info.top.lon) : null, f = a && a.forecast;   // (no word from the example, as in the list: B11)
    if (!c || !c.c) return "";
    const live = f && f.days && !(f.validUntil && new Date(f.validUntil) < new Date());
    const x = live ? f.days.map((d, j) => ({ d, j, ...dangerAt(info.top.lat, info.top.lon, info.min, info.max, j) })).find((x) => (dayDate && x.d.date ? x.d.date === dayDate : x.j === Math.min(day, f.days.length - 1))) : null;
    const L1 = x && lightOf(x, c.c) >= 0 ? T.LIGHTS[lightOf(x, c.c)] : null;
    return `<p class="sk-rc-tag sk-tourlight">${L1 ? `<span class="sk-rc-word" style="--c:${L1.color}">● ${lightDay(x.d, f, true)}<span>${esc(L1.label)}</span></span> · ` : ""}${classPill(c.c)}</p>`;
  }
  // The list of points keeps its place on the screen when the card is written again: dropping a point swapped the long
  // step list for the short list of points, and the card slid away to the weather (alex's recording 2027-01-01 8:12 PM).
  function holdPts() {
    const card = $("skPlan"), rows = card.hidden ? [] : [...card.querySelectorAll("li.ss-pt")];
    let sc = card.parentElement;
    while (sc && !(/auto|scroll/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
    if (!sc || !sc.scrollTop || !rows.length) return null;
    const box = sc.getBoundingClientRect(), i = rows.findIndex((r) => { const b = r.getBoundingClientRect(); return b.height && b.top >= box.top && b.bottom <= box.bottom; });
    if (i < 0) return null;
    const y = rows[i].getBoundingClientRect().top;
    return () => { const now = card.querySelectorAll("li.ss-pt"), r = now[Math.min(i, now.length - 1)]; if (r && !card.hidden) sc.scrollTop += r.getBoundingClientRect().top - y; };
  }
  function renderPlan() {
    const hold = holdPts();
    writePlan();
    if (hold) hold();
  }
  function writePlan() {
    openWas = rateOpen();
    const card = $("skPlan"), info = shownInfo(planNowInfo()), n = plan.pts.length;
    planBar.hidden = !plan.on;
    if (plan.on) {
      // Always says what a tap does next, on its own line on a phone (alex 2026-11-04: "Is hard to know when you can
      // place a point"). A tapped freeride or slackcountry line asks first: the whole line, or just a point there.
      const o = plan.offer;
      const msg = o ? `<b>${esc(o.name)}</b> <small>${esc(o.kind)}${o.pick ? ". Make it your tour?" : ": add the whole line to your tour?"}</small>`
        : n === 0 && plan.startFor ? `<b>Tap the map where you start</b><small>${esc(plan.startFor.title)} goes in your tour after it.</small>`
        : plan.fromStart && plan.seeding ? `<b>Putting ${esc(plan.seeding)} in your tour…</b><small>After the start you picked.</small>`
        : n === 0 && plan.seeding ? `<b>Putting ${esc(plan.seeding)} in your tour…</b><small>Then tap the map to go on from its end.</small>`
        : n === 0 ? `<b>Tap the map where you start</b><small>Start where you park. Tap a ski line to add it all.</small>`
        : n === 1 ? `<b>Now tap where you want to go</b><small>Drag a point to move it.</small>`
        : `<b>${plan.wait ? esc(plan.wait) : info ? `${uKm(info.total / 1000)} · ↑ ${fmtM(info.up)} · steepest ${Math.round(info.maxSlope)}°` : planNoH && planNoH === planLineKey() ? "Couldn't get the heights here" : "Working it out…"}</b><small>Tap to add a point · drag a point to move it</small>`;
      // Or typed in plain words (alex 2026-11-07: "When I click plan a route I want to be able to ask what I want to plan"):
      // Ask (ask.js) reads the plan of the day and makes the tour from it.
      const askRow = !o && n === 0 && !plan.startFor && window.tfAsk ? `<form class="pb-ask" role="search"><input type="search" enterkeyhint="go" autocomplete="off" aria-label="Type your plan" placeholder="Type it: start at…, ski…"><button type="submit">Plan it</button></form>` : "";
      const was = planBar.querySelector(".pb-ask input"), wasQ = was ? was.value : "", wasF = was && document.activeElement === was;   // typing survives a redraw
      planBar.innerHTML = `<div class="pb-msg"><i class="pb-dot${o ? " line" : ""}${plan.wait && !o ? " busy" : ""}" aria-hidden="true"></i><span>${msg}</span></div>
        <div class="pb-btns">${o ? `<button type="button" data-p="line" class="go">${o.pick ? "Use this way" : "＋ Add line"}</button><button type="button" data-p="point">Just a point</button><button type="button" data-p="nope" aria-label="Neither">✕</button>`
          : `<button type="button" data-p="safe" class="safe" aria-pressed="${plan.safe}" title="Find a way between your points that tries to keep off steep and exposed slopes">${plan.safe ? "Less exposed: on" : "Less exposed: off"}</button><button type="button" data-p="undo" aria-label="Undo"${plan.hist.length || n ? "" : " disabled"}>↶ Undo</button><button type="button" data-p="done" class="go">✓ Done</button>`}</div>${askRow}`;
      const af = planBar.querySelector(".pb-ask");
      if (af && wasQ) { const i = af.querySelector("input"); i.value = wasQ; if (wasF) i.focus(); }
      if (af) af.addEventListener("submit", (e) => { e.preventDefault(); const i = af.querySelector("input"), q = i.value.trim(); i.blur(); window.tfAsk.open(q, { plan: true }); });
      planBar.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => {
        const p = b.dataset.p;
        if (p === "undo") planUndo();
        else if (p === "safe") setSafe(!plan.safe);
        else if (p === "line") { plan.offer = null; renderPlan(); o.add(); }
        else if (p === "point") { plan.offer = null; planAdd(o.at); }
        else if (p === "nope") { plan.offer = null; drawPlan(); renderPlan(); }
        else setPlanning(false);
      }));
    }
    $("skPlanBtn").setAttribute("aria-pressed", String(plan.on));
    $("skPlanBtn").textContent = plan.on ? "✓ Done planning" : n > 1 ? "✎ Edit my tour" : "✎ Plan a tour";
    // ＋ Plan a new tour and 📂 Saved tours sit with ✎ Plan a tour at the top of Routes (alex 2026-11-07, with a drawing
    // of the tour card: "should it go there?"), not on the tour card.
    const cnt = tours().length;
    $("skNewBtn").hidden = plan.on || n < 2;
    $("skToursBtn").hidden = !cnt;
    $("skToursBtn").textContent = `📂 Saved tours (${cnt})`;
    card.hidden = !plan.on && n < 2 && !plan.wait && !plan.fail && !plan.choice;
    if (card.hidden) return;
    if (plan.choice && !plan.wait) { choiceCard(card); return; }
    if (n > 1 && !info && !plan.wait) warmPlanNow();
    if (info && !plan.on && plan.tour) { const t = tourOf(); if (t && t.km == null && tourSame(t)) { keepTour(false); return; } }   // its length and climb, now known
    const noH = !info && !!planNoH && planNoH === planLineKey();   // B12c: said, with a way to try again, instead of working for good
    // A way kept on the phone, opened with no signal: its own steps still give its length, climb and descent.
    const kept = noH && safePath(), st = kept ? (kept.legs || []).flatMap((l) => l.steps || []) : [], add = (k) => st.reduce((t, x) => t + (x[k] || 0), 0);
    const legSum = st.length ? `<p><b>${uKm(add("m") / 1000)}</b> · ↑ ${fmtM(add("up"))} · ↓ ${fmtM(add("down"))}</p>`
      : noH ? `<p><b>${uKm(planLine().reduce((t, q, i, l) => t + (i ? map.distance(l[i - 1], q) : 0), 0) / 1000)}</b></p>` : "";   // (its length needs no heights: the details card leaves it to this one)
    const sum = n < 2 || (noH && plan.safe && plan.fail === "net") ? "" : noH ? `${legSum}<p>Couldn't get the heights here. Check your connection. <button type="button" class="sk-lowlink" id="skPlanRetryH">Try again</button></p>` : !info ? `<p>Working out heights and slopes…</p>`
      : `<p><b>${uKm(info.total / 1000)}</b> · ↑ ${fmtM(info.up)} · ↓ ${fmtM(info.down)} · top ${fmtM(info.max)}</p>
        <p>Steepest ${Math.round(info.maxSlope)}° · ${info.km30 >= 0.05 ? `<b>${uKm(info.km30)} on 30°+ slopes</b>` : info.maxSlope >= 30 ? "only short bits on 30°+ slopes" : "no 30°+ slopes under it on the terrain map"}</p>`;
    card.innerHTML = `${plan.on ? `<p><b>Tap the map</b> to add each point of your tour: ${plan.safe ? "where you start, then where you want to go (add more points to go a certain way). The Less exposed way finds a line between them." : "up the skin track, then the way down."} ${n ? "" : "Start where you park."}</p>` : `<div>${n ? `<button type="button" class="sk-x sk-planx" id="skPlanClear" aria-label="Close this tour">✕</button>` : ""}<p><b>${safePath() ? (safePath().by === "trail" ? "Your tour, by the trail" : "Your tour, less exposed way") : "Your planned tour"}</b></p></div>`}
      ${n > 1 && window.tfUphill && window.tfUphill.tourSlot ? window.tfUphill.tourSlot(safePath() ? safePath().line : planLine()) : ""}
      ${n > 1 ? tourLight(planNowInfo()) : ""}
      ${sum}
      ${n ? `<div class="sk-row">${plan.on ? `<button type="button" class="btn" id="skPlanUndo">↶ Undo</button><button type="button" class="btn" id="skPlanClear">Clear</button>` : n > 1 ? `<button type="button" class="btn" id="skPlanMap">${plan.show ? "Hide from map" : "Show on map"}</button><button type="button" class="btn" id="skPlanShow">${planOpen() ? "Hide details" : "Show details"}</button>` : ""}</div>` : ""}
      <div class="sk-row"><button type="button" class="btn sk-safebtn" id="skSafeBtn" aria-pressed="${plan.safe}">${(window.tfLineName && window.tfLineName("route", 19)) || ""}<span>${plan.safe ? "Less exposed way: on" : "Find a less exposed way"}</span></button></div>
      ${plan.safe ? "" : `<p class="sk-note">Looks for a way with less steep terrain. An estimate.</p>`}
      ${tourRow(n)}
      ${safeHtml()}
      ${safePath() ? "" : ptsHtml()}
      ${n > 1 && window.tfRiskLine ? window.tfRiskLine() : ""}`;   // the one line under every planned route (risk.js; Skiing bug hunt 2026-12-10, B4)
    const rh = $("skPlanRetryH"); if (rh) rh.addEventListener("click", planRetryH);
    const u = $("skPlanUndo"); if (u) u.addEventListener("click", planUndo);
    // ✕ closes the tour and leaves it in Saved tours; the buttons sit at the top (alex 2026-12-29: "How do I unselect or
    // delete the route?": Clear was a full screen down, under the whole less exposed way). Clear while planning.
    const c = $("skPlanClear"); if (c) c.addEventListener("click", () => {
      const saved = tourSame(tourOf()), on = plan.on;
      if (!saved && (on ? plan.pts.length > 2 && !confirm("Clear your planned tour?") : !confirm("This tour isn't saved. Close it anyway?"))) return;
      closeTour();
      if (saved && !on && window.tfToast) window.tfToast("Tour closed. It's still in Saved tours.");
    });
    tourWire(card);   // the next tour starts safest
    const sh = $("skPlanShow"); if (sh) sh.addEventListener("click", () => { if (planOpen()) { unselect(); planBtnWord(); return; } plan.show = true; drawPlan(); const r = planRoute(); if (r) select(r, true); });
    const pm = $("skPlanMap"); if (pm) pm.addEventListener("click", () => {
      plan.show = !plan.show; drawPlan(); renderPlan();
      if (plan.show) { const r = planRoute(); if (r) map.fitBounds(r.bounds, { padding: [30, 30], maxZoom: 15 }); }
    });
    $("skSafeBtn").addEventListener("click", () => setSafe(!plan.safe));
    // A tap on a point or step shows it up close (alex 2026-11-05: "i wanted to have a better view of the point you
    // click on to see it better on the map"; before, the map only slid over at the zoom it had, the point stayed small
    // and far): a 1 km square around it fills what the phone sheet leaves showing, in 3D tilted 55° and turned to
    // the side it's seen from best, not from behind a peak (alex: "make sure you are facing the point"), like a search
    // result (place-search.js go, map3d.js turnToSee).
    card.querySelectorAll("[data-safe-at]").forEach((li) => li.addEventListener("click", () => {
      const [la, lo] = li.dataset.safeAt.split(",").map(Number), ps = window.tfPlaceSearch;
      // (a phone sheet pulled all the way up comes down to half, so there's map to see the point on)
      const pad = window.tfMapPad ? window.tfMapPad() : null, tall = pad && pad.br[1] > innerHeight * 0.6;
      if (ps && ps.go) ps.go({ lat: la, lon: lo }, { km: 1, maxZoom: 16, sheet: tall ? "half" : false });
      else map.setView([la, lo], 16);
    }));
    const ot = $("skOther"); if (ot) ot.addEventListener("click", pickOther);
    const ag = $("skSafeAgain"); if (ag) ag.addEventListener("click", () => { plan.path = null; planChanged(); });
    // Reorder the points from the list (alex 2026-11-04: "make it so we can change the other way"): swap a point with
    // the one above or below, or reverse the whole tour; the safest way is found again in the new order.
    // Now by holding ☰ and dragging the point up or down the list (alex 2026-11-11), same as the cabin trip packing list.
    if (!card.dataset.drag) {
      card.dataset.drag = "1";
      window.tfDragSort(card, { list: "ol.ss-list", row: "li.ss-pt", done: (rows) => {
        const ix = rows.map((r) => +r.querySelector("[data-del]").dataset.del);
        if (ix.length !== plan.pts.length || !ix.some((v, k) => v !== k)) return;
        snap();
        const old = plan.pts.slice();
        plan.pts = ix.map((v) => old[v]);
        planChanged();
      } });
    }
    // Delete a point (alex 2026-11-04: "make it so i can delete point"); the way is found again without it.
    card.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      snap();
      plan.pts.splice(+b.dataset.del, 1);
      planChanged();
    }));
    const rv = $("skSafeRev"); if (rv) rv.addEventListener("click", () => { snap(); plan.pts.reverse(); planChanged(); });
    // ＋ Add a point under End (alex 2026-11-05: "i want to add point"): back to tapping the map; the point tapped is the
    // new End, and the way to it is found like the others. (A point between two others: drag the line, or move it up.)
    card.querySelectorAll("[data-add-pt]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      riskThen(() => {   // (B4: the toast only once planning really opens)
        if (!plan.on) setPlanning(true);
        if (window.tfSnapTo) setTimeout(() => window.tfSnapTo("peek"), 0);
        window.tfToast && window.tfToast("Tap the map where you want to go next: it becomes the new End.");
      });
    }));
  }
  // ---------- saved tours ----------
  // alex 2026-11-07: "once you are done planning a tour make it so we can save it and start planning another tour if we
  // want". ★ Save this tour (with a name) keeps it in tf:skiTours, on this phone and, signed in, on the account
  // (account.js); ＋ Plan a new tour starts again from nothing. Saved tours are in the Saved tab (and from the tour card);
  // opening one puts it back on the map to edit or follow. Only the points are kept: a less exposed way is found again
  // with that day's forecast when it's opened, never shown with an old day's danger.
  // Only real tours (Skiing bug hunt 2026-12-10, C7): a kept list that isn't a list, or an entry with no id or points
  // (a bad sync, an older build), took the tour card and Saved tours down with an error.
  const tours = () => { const t = store.get("skiTours", []); return Array.isArray(t) ? t.filter((x) => x && x.id && Array.isArray(x.pts)) : []; };
  // (or, after an Undo or from another device, the saved tour with exactly these points)
  const tourOf = () => (plan.tour && tours().find((t) => t.id === plan.tour)) || (plan.pts.length > 1 && tours().find((t) => JSON.stringify(t.pts) === planKey())) || null;
  const tourSame = (t) => !!t && JSON.stringify(t.pts) === planKey() && !!t.safe === !!plan.safe;
  const setTour = (id) => { plan.tour = id; plan.naming = false; store.set("skiPlanTour", id); };
  const tourDay = (at) => new Date(at).toLocaleDateString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { month: "short", day: "numeric" });
  // A first name for it: the lines it skis (Ask's or tapped freeride lines), else the day it was planned.
  function tourName() {
    const names = [...new Set(plan.pts.map((p) => p[2] && p[2].name).filter(Boolean))];
    const n = names.join(", ");
    return n ? (n.length > 48 ? n.slice(0, 46) + "…" : n) : `${window.tfLang && window.tfLang.lang === "fr" ? "Sortie" : "Tour"} ${tourDay(Date.now())}`;
  }
  function tourRow(n) {
    const cnt = tours().length;
    if (plan.on && n === 0 && cnt) return `<div class="sk-row"><button type="button" class="btn" data-tour="list">📂 Or open a saved tour (${cnt})</button></div>`;
    if (plan.on || n < 2) return "";
    const t = tourOf(), same = tourSame(t);
    if (plan.naming) return `<form class="sk-tourname" id="skTourForm"><label for="skTourName">Name this tour</label>
        <input id="skTourName" type="text" maxlength="60" autocomplete="off" enterkeyhint="done" value="${esc(t ? t.n : tourName())}">
        <div class="sk-row"><button type="submit" class="btn primary">★ Save</button><button type="button" class="btn" data-tour="cancel">Cancel</button></div></form>`;
    // Kept by itself (alex 2026-11-07: "a lot of step to organize a plan for ski tour"): a tour is saved when it's made
    // (✓ Done, or Ask's Make this tour) under the lines it skis, and follows its edits; Rename is there if wanted.
    // Planned on a computer, skied with the phone (Outmap comparison 2026-12-10): signed out on a computer, the tour stays
    // on that device only, so the card says how to have it on the phone too.
    const ac = window.tfAccount, deskOnly = same && !PHONE_UI() && !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())
      && !!(ac && ac.enabled && ac.open) && !(ac.signedIn ? ac.signedIn() : ac.user);
    return `<div class="sk-tourrow">${same ? `<p class="sk-tour-ok"><span>${esc("✓ Saved as " + t.n)}</span> <button type="button" class="linkish" data-tour="rename">Rename</button> <button type="button" class="linkish" data-tour="delete">Delete</button></p>` : ""}${deskOnly ? `<p class="sk-note">Saved on this device only. <button type="button" class="linkish" data-tour="signin">Sign in</button> to have your tours on your phone too.</p>` : ""}
      ${same ? "" : `<div class="sk-row"><button type="button" class="btn primary" data-tour="save">${t ? "★ Save changes" : "★ Save this tour"}</button></div>`}${same ? `<span id="skTripAdd" hidden></span>` : ""}</div>`;
  }
  function tourWire(card) {
    const ta = card.querySelector("#skTripAdd");   // 🏕 Add to cabin trip (cabin-trip.js), once you have a trip
    if (ta && window.tfCabinTrip && window.tfCabinTrip.addPlan) window.tfCabinTrip.addPlan(ta);
    const f = card.querySelector("#skTourForm");
    if (f) {
      const i = f.querySelector("input");
      setTimeout(() => { i.focus(); i.select(); }, 30);
      f.addEventListener("submit", (e) => { e.preventDefault(); saveTour(i.value); });
    }
    card.querySelectorAll("[data-tour]").forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      const a = b.dataset.tour;
      if (a === "save") { const t = tourOf(); saveTour(t ? t.n : tourName()); }   // one tap: named after its lines (Rename after)
      else if (a === "rename") { plan.naming = true; renderPlan(); }
      else if (a === "delete") { const t = tourOf(); if (t && delTour(t.id)) closeTour(); }
      else if (a === "cancel") { plan.naming = false; renderPlan(); }
      else if (a === "new") newTour();
      else if (a === "list") showTours();
      else if (a === "signin" && window.tfAccount && window.tfAccount.open) window.tfAccount.open();
    }));
  }
  function saveTour(name, quiet, silent) {
    if (plan.pts.length < 2) return;
    const old = tourOf(), info = planNowInfo(), now = Date.now(), b = planRoute().bounds;
    const t = { id: old ? old.id : "t" + now.toString(36), n: String(name || "").trim().slice(0, 60) || tourName(), pts: JSON.parse(planKey()), safe: !!plan.safe, at: old ? old.at : now, ed: now,
      bb: [+b.getSouth().toFixed(5), +b.getWest().toFixed(5), +b.getNorth().toFixed(5), +b.getEast().toFixed(5)] };
    if (info) Object.assign(t, { km: +(info.total / 1000).toFixed(1), up: Math.round(info.up), down: Math.round(info.down), top: Math.round(info.max) });
    // 50 tours are kept (account.js has the same limit). Past that the oldest goes, and the person is told which one
    // (Skiing bug hunt 2026-12-10, C7: it went without a word). A tour that couldn't be kept at all (storage full) says
    // so instead of "Tour saved", and isn't marked as the saved one.
    const all = [t, ...tours().filter((x) => x.id !== t.id)], lost = all.slice(50);
    if (store.set("skiTours", all.slice(0, 50)) === false) { window.tfToast && window.tfToast("Couldn't save this tour: this device's storage is full or switched off."); return; }
    setTour(t.id);
    renderPlan(); renderTours();
    if (lost.length) window.tfToast && window.tfToast(`Saved keeps 50 tours: the oldest, ${lost[0].n || "a tour"}, was removed.`);
    if ((quiet && old) || silent) return;   // an edit of a kept tour: no toast each time (a file's tour has its own)
    window.tfHappy && window.tfHappy("ski tour"); window.tfToast && window.tfToast(window.tfAccount && window.tfAccount.user ? "Tour saved: it's in Saved, on all your devices." : "Tour saved: it's in Saved.");
  }
  // A tour is kept as soon as it's made (✓ Done, Ask's Make this tour: force), then follows its edits (a point moved,
  // deleted or swapped on the card, Less exposed way on or off, Undo) without a Save tap. Its length and climb are
  // added once they're worked out. A tour deleted from Saved while on the map isn't put back until it's changed.
  function keepTour(force) {
    if (plan.on || plan.pts.length < 2 || planKey() === plan.noKeep) return;
    const t = tourOf();
    if (!force && !(plan.tour && t)) return;
    if (tourSame(t) && (t.km != null || !planNowInfo())) { if (plan.tour !== t.id) setTour(t.id); return; }
    saveTour(t ? t.n : tourName(), true);
  }
  // A new tour from nothing (the one before stays in Saved if it was saved; Undo brings it back if it wasn't).
  // The tour off the card and the map; the next one starts with the Less exposed way off. A saved tour stays saved.
  function closeTour() {
    snap(); plan.pts = []; plan.safe = false; store.set("skiSafe", false); setTour(null); planChanged();
  }
  function newTour() {
    if (!riskHas()) { riskThen(() => newTour()); return; }   // the tour agreement first (B4)
    if (plan.pts.length > 1 && !tourSame(tourOf()) && !confirm("This tour isn't saved. Start a new one anyway?")) return;
    snap();
    plan.pts = []; plan.fail = ""; plan.safe = false; store.set("skiSafe", false);
    setTour(null);
    planChanged();
    setPlanning(true);
    window.tfToast && window.tfToast("New tour: tap the map where you start.");
  }
  // The map's Plan button and This spot's "Plan a tour from here": a tour kept from before (saved) isn't carried on with,
  // or the first tap would go on from its end, maybe far away; it stays in Saved tours. A lone point left over goes too.
  // One not saved is never dropped. Nothing is left to Undo: Undo would bring the kept tour back, and the next taps
  // would change it (code review 2026-12-26).
  function putAway() {
    if (plan.on || !plan.pts.length || (plan.pts.length > 1 && !tourSame(tourOf()))) return;
    plan.offer = null; plan.hist.length = histTour.length = 0;
    plan.pts = []; plan.fail = ""; plan.safe = false; store.set("skiSafe", false);
    setTour(null);
    planChanged();
  }
  // Plan on the map (index.html): a new tour, with the line picked on the map in it first. ✎ Edit my tour (Ski page) and
  // Saved tours change one made before.
  function planNow() {
    riskThen(() => {
      if (plan.on) return;
      const had = plan.show && plan.pts.length > 1;
      putAway();
      if (had && !plan.pts.length && window.tfToast) window.tfToast("New tour. Your last one is in Saved tours.");
      if (!planFromSelected()) setPlanning(true);
    });
  }
  function openTour(id) {
    const t = tours().find((x) => x.id === id);
    if (!t) return;
    if (!riskHas()) { riskThen(() => openTour(id)); return; }   // the tour agreement first (B4)
    if (plan.pts.length > 1 && !tourSame(tourOf()) && JSON.stringify(t.pts) !== planKey() && !confirm("The tour on the map isn't saved. Open this one instead?")) return;
    if (sport !== "ski") setSport("ski");
    snap();
    plan.pts = JSON.parse(JSON.stringify(t.pts)); plan.fail = ""; plan.safe = !!t.safe; store.set("skiSafe", plan.safe);
    setTour(t.id);
    if (plan.on) setPlanning(false);
    plan.show = true;
    $("skTours").hidden = true;
    planChanged();
    if (t.bb) map.fitBounds([[t.bb[0], t.bb[1]], [t.bb[2], t.bb[3]]], { padding: [30, 30], maxZoom: 15 });
    if (window.tfSnapTo) setTimeout(() => window.tfSnapTo("half"), 0);
    if (window.tfPanelScrollTo) setTimeout(() => window.tfPanelScrollTo($("skPlan")), 60);
  }
  function delTour(id) {
    const t = tours().find((x) => x.id === id);
    if (!t || !confirm(`Delete "${t.n}"?`)) return;
    if (window.tfAccount && window.tfAccount.gone) window.tfAccount.gone("skiTours", id);   // so a sync doesn't bring it back
    store.set("skiTours", tours().filter((x) => x.id !== id));
    if (plan.tour === id || JSON.stringify(t.pts) === planKey()) { setTour(null); plan.noKeep = planKey(); }   // (kept off until it's changed)
    renderTours(); renderPlan();
    return true;
  }
  // The list of saved tours (a card in the Skiing pane; the Saved tab and the tour card open it).
  function renderTours() {
    const el = $("skTours");
    if (!el || el.hidden) return;
    const l = tours();
    el.innerHTML = `<div class="sk-tours-h"><b>Saved tours</b><button type="button" class="btn" data-tours="close" data-back-close aria-label="Close">✕</button></div>
      ${l.length ? `<ul class="sk-tours">${l.map((t) => `<li><button type="button" class="sk-tour-open" data-open-tour="${esc(t.id)}"><b>${esc(t.n)}</b><small>${t.km != null ? `${uKm(t.km)} · ↑ ${fmtM(t.up)} · ` : ""}${t.safe ? `<span>less exposed way</span> · ` : ""}${tourDay(t.ed || t.at)}</small></button><button type="button" class="sk-tour-del" data-del-tour="${esc(t.id)}" aria-label="Delete this tour">✕</button></li>`).join("")}</ul>`
        : `<p>No saved tours yet. Each tour you plan is kept here.</p>`}
      <div class="sk-row"><button type="button" class="btn primary" data-tours="new">＋ Plan a new tour</button><label class="btn sk-file">Open a GPX or KML file<input type="file" accept=".gpx,.kml,.kmz,.geojson,.json,application/gpx+xml" hidden></label></div>
      ${filePick ? `<div class="sk-pick"><p class="sk-note">Pick one of this file's lines to open as a tour.</p><ul class="sk-tours">${filePick.lines.slice(0, 50).map((l, i) => `<li><button type="button" class="sk-tour-open" data-line="${i}"><b>${esc(l.name || "Unnamed line")}</b><small>${uKm(+l.km.toFixed(1))}</small></button></li>`).join("")}</ul></div>` : ""}`;
    el.querySelectorAll("[data-line]").forEach((b) => (b.onclick = () => { const f = filePick, l = f && f.lines[+b.dataset.line]; if (l) tourFromLine(l, l.name ? "" : f.base); }));
    const fi = el.querySelector(".sk-file input");
    if (fi) fi.onchange = () => { const f = fi.files && fi.files[0]; fi.value = ""; openTourFile(f); };
  }
  // A tour from a file (GPX, KML, KMZ, GeoJSON from another app or a friend): its line goes in as one fixed leg, so it
  // gets the same length, climb, terrain class estimate and band-by-band avalanche check as a planned tour. The line is
  // the file's own: never re-planned, out-and-back parts kept. Points every 15 m or more, at most 1,500, so a tour
  // synced to the account stays small.
  let filePick = null;   // { lines, base } of a file with several lines, until one is picked or the card closes
  async function openTourFile(file) {
    filePick = null;
    if (!file) return;
    let got;
    try {
      if (!(window.tfRideFiles && window.tfRideFiles.lineFile)) throw new Error("bad");
      got = await window.tfRideFiles.lineFile(file, { gap: 0.015, most: 1500 });
    } catch (e) { window.tfToast && window.tfToast(e.message === "big" ? "This file is too big to open (over 25 MB)." : "This file couldn't be read as a GPX, KML or GeoJSON file."); return; }
    if (!got.lines.length) { window.tfToast && window.tfToast("No line in this file to make a tour from."); return; }
    const base = file.name.replace(/\.(gpx|kmz|kml|geojson|json)$/i, "").replace(/[_]+/g, " ").trim().slice(0, 60);
    if (got.lines.length === 1) { tourFromLine(got.lines[0], base); return; }
    filePick = { lines: got.lines, base };   // several lines (a tour with its options): pick one, in the Saved tours card
    renderTours();
  }
  function tourFromLine(l, base) {
    if (!riskHas()) { riskThen(() => tourFromLine(l, base)); return; }   // the tour agreement first (B4)
    if (plan.pts.length > 1 && !tourSame(tourOf()) && !confirm("The tour on the map isn't saved. Open this file instead?")) return;
    filePick = null;
    if (sport !== "ski") setSport("ski");
    snap();
    const line = l.pts.map((p) => [+p[0].toFixed(6), +p[1].toFixed(6)]), a = line[0], z = line[line.length - 1], name = (l.name || base || "Tour from a file").slice(0, 60);
    plan.pts = [[a[0], a[1]], [z[0], z[1], { via: line, name }]]; plan.fail = ""; plan.safe = false; store.set("skiSafe", false);
    setTour(null);
    if (plan.on) setPlanning(false);
    plan.show = true;
    $("skTours").hidden = true;
    planChanged();
    saveTour(name, true, true);
    window.tfToast && window.tfToast("Opened as a tour and kept in Saved.");
    const b = L.latLngBounds(line);
    map.fitBounds(b, { padding: [30, 30], maxZoom: 15 });
    if (window.tfSnapTo) setTimeout(() => window.tfSnapTo("half"), 0);
    if (window.tfPanelScrollTo) setTimeout(() => window.tfPanelScrollTo($("skPlan")), 60);
  }
  function showTours() {
    const el = $("skTours");
    el.hidden = false; renderTours();
    if (window.tfSnapTo) setTimeout(() => window.tfSnapTo("half"), 0);
    setTimeout(() => { if (window.tfPanelScrollTo) window.tfPanelScrollTo(el); else el.scrollIntoView({ block: "start" }); }, 60);
  }
  $("skTours").addEventListener("click", (e) => {
    const o = e.target.closest("[data-open-tour]"); if (o) { openTour(o.dataset.openTour); return; }
    const d = e.target.closest("[data-del-tour]"); if (d) { e.stopPropagation(); delTour(d.dataset.delTour); return; }
    const b = e.target.closest("[data-tours]"); if (!b) return;
    if (b.dataset.tours === "close") { $("skTours").hidden = true; filePick = null; }
    else { $("skTours").hidden = true; newTour(); }
  });
  window.addEventListener("tf:account", () => { if (sport === "ski") renderPlan(); });   // the computer's "Saved on this computer only" line goes once signed in
  // Another device saved or deleted a tour (account.js sync).
  window.addEventListener("tf:settings-synced", () => { renderTours(); if (sport === "ski") renderPlan(); });
  // Undo goes back one change, whatever it was (a point added, moved, deleted, swapped, a line added, a clear).
  // histTour: the saved tour that was open at each step of plan.hist, one for one (Skiing bug hunt 2026-12-10, B5: Undo
  // after opening another saved tour, a new tour or a file brought the old points back but left the newer tour open,
  // so the old points were saved over the newer tour, under its name). Undo now reopens the tour those points belong to.
  const histTour = [];
  function snap() {
    plan.offer = null;
    plan.hist.push(JSON.stringify(plan.pts)); histTour.push(plan.tour || null);
    if (plan.hist.length > 40) { plan.hist.shift(); histTour.shift(); }
  }
  function planUndo() {
    plan.offer = null;
    if (plan.hist.length) {
      plan.pts = JSON.parse(plan.hist.pop());
      const id = histTour.pop() || null;
      if (id !== (plan.tour || null)) setTour(id && tours().some((t) => t.id === id) ? id : null);   // (a tour deleted since: none)
    }
    else plan.pts.pop();
    planChanged();
  }
  // Dragging the end of an added line along it cuts the line there: the tour follows the line to that spot, then
  // goes on to the next point (alex 2026-11-04: "when i move a point that was put at the end of a line it mean that i
  // want to stop the line there and go to the next point"). The same at a line's start. Dropped away from the line,
  // the line is cut at its nearest spot and the tour goes on to where the point was dropped.
  function movePt(i, ll) {
    const q = plan.pts[i];
    if (!q) return;
    snap();
    const to = [+ll.lat.toFixed(6), +ll.lng.toFixed(6)], d = (a, b) => map.distance([a[0], a[1]], [b[0], b[1]]);
    // The spot on v nearest the drop: on segment j (v[j] to v[j + 1]), at p.
    const nearest = (v) => {
      const kx = Math.cos((to[0] * Math.PI) / 180);
      let best = { j: 0, p: v[0], far: Infinity };
      for (let j = 0; j + 1 < v.length; j++) {
        const a = v[j], b = v[j + 1], dx = (b[1] - a[1]) * kx, dy = b[0] - a[0], L2 = dx * dx + dy * dy;
        const t = L2 ? Math.max(0, Math.min(1, (((to[1] - a[1]) * kx) * dx + (to[0] - a[0]) * dy) / L2)) : 0;
        const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], m = d(p, to);
        if (m < best.far) best = { j, p, far: m };
      }
      return best;
    };
    // The line on the leg into this point (it ends here), or else on the leg out of it (it starts here).
    const into = q[2] && q[2].via && q[2].via.length > 1 ? q : null, nx = plan.pts[i + 1], out = !into && nx && nx[2] && nx[2].via && nx[2].via.length > 1 ? nx : null;
    const own = into || out;
    if (own) {
      const v = own[2].via, here = q;   // this point sits at one end of v
      // Which end: the nearer one, or by the leg on a loop or out-and-back (both ends at one spot, a tour from a file).
      const atLast = d(v[0], v[v.length - 1]) < 60 ? !!into : d(v[v.length - 1], here) <= d(v[0], here);
      const { j, p, far } = nearest(v), pt = [+p[0].toFixed(6), +p[1].toFixed(6)];
      const cut = atLast ? [...v.slice(0, j + 1), pt] : [pt, ...v.slice(j + 1)];
      if (map.distance(cut[0], cut[cut.length - 1]) > 30) {
        if (into) plan.pts[i] = [pt[0], pt[1], { ...q[2], via: cut }];
        else { plan.pts[i] = pt; plan.pts[i + 1] = [nx[0], nx[1], { ...nx[2], via: cut }]; }
        if (far > 60) plan.pts.splice(into ? i + 1 : i, 0, to);                   // then on to (or from) where it was dropped
        planChanged();
        return;
      }
    }
    plan.pts[i] = to;   // moved off an added line: a plain point
    planChanged();
  }
  // The heights the tour's card reads (ski-terrain.js: zoom 13 under the line and 350 m round it) start coming as soon as
  // the points change, not after the 350 ms wait and the heights first (alex 2026-11-09: a quick tour "took too long").
  function warmPlanDem() {
    const all = plan.pts.flatMap((p) => [[p[0], p[1]], ...((p[2] && p[2].via) || [])]);
    if (all.length < 2) return;
    const z = 13, n = 2 ** z, pad = 0.006, lat = all.map((p) => p[0]), lon = all.map((p) => p[1]);
    const tx = (lo) => Math.floor(((lo + 180) / 360) * n), ty = (la) => { const s = Math.sin((la * Math.PI) / 180); return Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n); };
    const x0 = tx(Math.min(...lon) - pad), x1 = tx(Math.max(...lon) + pad), y0 = ty(Math.max(...lat) + pad), y1 = ty(Math.min(...lat) - pad);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 16) return;   // a long tour: its card asks for what it needs as before
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) dem(z, x, y).catch(() => {});
  }
  function planChanged(now) {   // now: a switch tapped, not one of a run of points
    if (byTrail(plan.pts)) plan.pts = markTrail(plan.pts, true);   // a point moved or added keeps the climb by the trail
    if (!safePath() && plan.safe && plan.path && plan.path.other && plan.path.other.key === planKey() && sameDay(plan.path.other.at)) swapWays();   // Undo of a pick: already worked out
    store.set("skiPlan", plan.pts);
    warmPlanDem();
    if (plan.noKeep && planKey() !== plan.noKeep) plan.noKeep = "";
    keepTour(false);
    clearTimeout(plan.timer);
    plan.fail = "";
    if (plan.safe && plan.pts.length > 1 && !safePath()) {
      plan.run++; plan.wait = "Finding a less exposed way…";
      // Its terrain starts downloading now, while the taps settle and the risk sheet is read (ski-route.js warm).
      const pts = plan.pts.slice();
      loadJs("ski-route").then(() => window.tfSkiRoute && window.tfSkiRoute.warm && window.tfSkiRoute.warm(pts)).catch(() => {});
      // The details of the tour as it was (its weather, numbers and profile) go until the new way is there (2027-01-01).
      const hold = holdPts();
      if (selected && selected.src === "plan") { plan.reopen = true; selected = null; selToken++; $("skDetail").hidden = true; hoverLayer.clearLayers(); pinLayer.clearLayers(); stopFly(); renderForecast(); }
      drawPlan(); renderPlan();
      if (hold) hold();
      plan.timer = setTimeout(findSafe, now ? 0 : 600);   // a quick run of taps works it out once
      return;
    }
    // Points put down with Less exposed still off: the nearest terrain (about half a MB) starts coming now, so the switch
    // finds most of it here (alex's recordings 2027-01-01: 3 to 26 s after the tap). Not with the phone's Data Saver on.
    if (plan.on && plan.pts.length > 1 && !plan.safe && navigator.onLine && !(navigator.connection && navigator.connection.saveData)) {
      const pts = plan.pts.slice(-2);
      loadJs("ski-route").then(() => window.tfSkiRoute && window.tfSkiRoute.warm && window.tfSkiRoute.warm(pts, true)).catch(() => {});
    }
    plan.reopen = false;
    if (plan.pts.length < 2) { plan.run++; plan.wait = ""; }
    drawPlan();
    const r = planRoute();
    if (!r) {
      if (selected && selected.src === "plan") { selected = null; selToken++; $("skDetail").hidden = true; renderForecast(); }
      renderPlan(); return;
    }
    renderPlan();
    if (r.info) { select(r); return; }   // already worked out (🛡 Safest turned back on or off): at once
    plan.timer = setTimeout(() => select(r), 350);   // a quick run of taps works it out once
  }
  // ---------- 🛡 the safest way ----------
  // ski-route.js finds the way between the points with the least avalanche risk for today's forecast (or from the
  // best plowed parking to a spot, from the "This spot" card), with fish-route.js's grid and search.
  // Today's forecast where the tour starts, in the shape ski-route.js reads.
  // A forecast to weigh at a spot now (a way found without one offers to look again).
  avyFor.has = (lat, lon) => { const a = avy || example ? areaAt(lat, lon) : null, f = a && a.forecast, d = f && f.days && f.days.length && !(f.validUntil && !example && new Date(f.validUntil) < new Date()) ? dayOf(f) : null; return !!(d && (d.alp || d.tln || d.btl)); };
  async function avyFor(lat, lon) {
    if (!avy && !example && !avyErr) { try { await loadAvy(); } catch { /* no forecast file: the way is from the terrain only, said on the card */ } }
    // The saved copy is in before Avalanche Canada's live read is: wait for that too (10 s at most), so a bulletin out
    // this morning is used and "couldn't reach" is only said when it really couldn't.
    if (avyLoading && !example) { try { await avyLoading; } catch {} }
    const a = avy || example ? areaAt(lat, lon) : null, f = a && a.forecast;
    const bands = a ? a.bands : DEFAULT_BANDS, expired = f && !example && f.validUntil && new Date(f.validUntil) < new Date();
    const live = !!(f && f.days && f.days.length && !expired), d = live ? dayOf(f) : null;
    // No forecast to weigh: the way is drawn from the terrain alone (ski-route.js "terrain"), and the card says why
    // (alex 2026-11-09). why: "early" only Avalanche Canada's early season bulletin (no ratings), "net" Avalanche Canada couldn't be reached and the saved copy has none for today, "off"
    // no forecast area covers the spot, "noday" a forecast without the day shown on the map (another area's day
    // picked), "norating" a forecast with no danger rating today, "none" none published today.
    if (!d || !(d.alp || d.tln || d.btl)) {
      // "early" only for the early season bulletin's own words, never for a bulletin that rates some bands (Kananaskis
      // 2026-11-27: alpine Low, Early season lower down).
      const rated = !!(f && (f.days || []).some((x) => x.alp || x.tln || x.btl));
      const early = !rated && (d ? Object.values(d.no || {}).includes("early") || (!d.no && isEarly(f)) : isEarly(f));
      const why = !avy && !example ? "net" : !a ? "off" : early ? "early" : live && !d ? "noday" : d ? "norating" : !example && !avy.liveAt && !/^jan-/.test(a.id || "") ? "net" : "none";
      const area = (f && f.title) || (a && a.name) || "";
      return { r: {}, mask: {}, bands, none: true, why, area: area.length <= 40 ? area : "", date: dayDate, tz: f && f.tz, owner: f ? avyOwner(f) : "" };
    }
    // date: the day it's for (a way found for another day than the one shown is found again, refreshAvy).
    // no: the bands with no level, by kind (Early season...), for the card's words.
    return { r: { alp: d.alp || 0, tln: d.tln || 0, btl: d.btl || 0 }, no: d.no ? { ...d.no } : undefined, mask: { ...a.mask }, bands, title: f.title || a.name || "", day: d.label || d.date || "", date: d.date || dayDate, tz: f.tz, example: !!example, until: f.validUntil || "", issued: f.issued || "", owner: avyOwner(f),
      probs: (f.problems || []).map((p) => ({ type: p.type || "", aspects: p.aspects || [], elevations: p.elevations || [], ...(p.ae ? { ae: p.ae } : {}) })) };
  }
  // Who issued a way's ratings when it was kept before its card said so (its bulletin's own name, by its title).
  const ownerOf = (av) => { const a = ((avy && avy.areas) || []).find((x) => x.forecast && (x.forecast.title || x.name) === av.title); return a ? `<span>From ${esc(avyOwner(a.forecast))}.</span>` : ""; };
  // Why a way has no forecast in it (avyFor's why), in plain words.
  // The day a way's danger ratings are for, as the cards say it (Skiing bug hunt 2026-12-10, A2: with tomorrow picked on
  // the map the tour card said "Avalanche danger today:" over tomorrow's ratings). Same rule as This spot (spotAvyHtml):
  // "today" only when the ratings' own date is today's; another day by its name; no date kept with them: no day said.
  const fcOther = (av) => (av && av.date && av.date !== fcDay(av) ? String(av.day || weekday(av.date) || av.date) : "");
  const fcWhen = (av) => { const o = fcOther(av); return o ? `on ${o}` : av && av.date ? "today" : av && av.day ? `on ${av.day}` : ""; };
  const fcOf = (av) => (fcWhen(av) === "today" ? "today's" : "the forecast's");   // "today's problem aspects" only when they are today's
  function noFcWhy(av, pt) {
    const jp = pt && inJapan(pt[0], pt[1]), who = jp ? "The Japan Avalanche Network" : "Avalanche Canada", by = cap(av.owner || who), m = new Date().getMonth();
    const off = m >= 4 && m <= 10 || (m === 3 && new Date().getDate() > 15) ? ` ${avySite(pt ? pt[0] : null, pt ? pt[1] : null).season}` : "";
    if (jp && av.why === "none") return `The Japan Avalanche Network has no danger rating${av.area ? ` for ${av.area.replace(/ \(Japan\)$/, "")}` : " here"} right now. ${AVY_SITE.jp.season}`;
    return { net: `The app couldn't reach ${who} for today's forecast (no connection, or their site didn't answer), and its saved copy has none for this area today.`,
      off: "No avalanche forecast area covers this spot.",
      early: "Avalanche Canada has only its early season bulletin here, which gives no danger ratings. Their daily forecasts start about late November.",
      norating: `${by}'s forecast${av.area ? ` for ${av.area}` : ""} gives no danger rating ${av.date && av.date !== fcDay(av) ? `for ${weekday(av.date)}` : "today"}.`,   // the day shown may be tomorrow (Skiing bug hunt 2026-12-10, A2)
      noday: `${by}'s forecast${av.area ? ` for ${av.area}` : ""} has no rating for ${weekday(av.date)}, the day shown on the map.`,
      none: `${by} hasn't published a forecast${av.area ? ` for ${av.area}` : " for this area"} today.${off}` }[av.why] || "There's no avalanche forecast here today.";
  }
  // Today's weather signs for the safest way (ski-route.js wxF): Open-Meteo at the alpine height (the forecast's alpine
  // band) where the tour starts: new snow on every slope and rain below the freezing level, never by aspect (alex
  // 2026-12-21). { snowF, rainTo, warm, snow24, snow72, maxW, ele } or
  // { none: true } when it can't be had (offline, Open-Meteo's daily limit): the route then reads the forecast only.
  async function routeWx(pt, av) {
    const ele = Math.round(((av.bands && av.bands.hi) || DEFAULT_BANDS.hi) + 150);
    try {
      const w = await Promise.race([weather(pt[0], pt[1], ele), new Promise((_, no) => setTimeout(() => no(new Error("slow")), 8000))]);
      const a = avyWeather(w, ele);
      if (!a) return { none: true };
      const snowF = a.snow24 >= 25 || a.snow72 >= 40 ? 1.6 : a.snow24 >= 10 || a.snow72 >= 20 ? 1.25 : 1;
      return { snowF, rainTo: a.rain >= 2 && a.fzMax > 0 ? a.fzMax : 0, warm: Math.round(a.warm), snow24: Math.round(a.snow24), snow72: Math.round(a.snow72), maxW: Math.round(a.maxW), ele };
    } catch { return { none: true }; }
  }
  // What's kept of a found way (on this device, with the points it was found for).
  const slimSafe = (out, key) => ({ key, level: out.level || "balanced", line: out.line, legs: out.legs || [], from: out.from, park: out.park || "", stats: out.stats, straight: out.straight, av: out.av, weigh: out.weigh, alts: out.alts || [], safe: out.safe || [], at: Date.now(), ...(out.by ? { by: out.by } : {}),
    runs: out.runs.map((r) => ({ cls: r.cls, m: Math.round(r.m), at0: r.at0, at1: r.at1, pts: r.pts.map((p) => [+p[0].toFixed(6), +p[1].toFixed(6)]), mid: [+r.mid[0].toFixed(6), +r.mid[1].toFixed(6)], maxDeg: r.maxDeg, band: r.band, asp: r.asp, hit: r.hit, src: r.src ? { ...r.src, at: undefined } : null })) });
  function gotSafe(out, key) {
    plan.path = slimSafe(out, key);
    store.set("skiPlanPath", plan.path);
    plan.wait = ""; plan.fail = ""; plan.reopen = false;
    const hold = holdPts();
    drawPlan(); renderPlan();
    const r = planRoute();
    if (r) select(r, !plan.on);
    if (hold) hold();   // (the avalanche card above it goes as the details open)
  }
  // No way found, or Cancel on the risk sheet: the tour's details that were open before come back.
  function noWay() {
    drawPlan(); renderPlan();
    const r = plan.reopen && plan.safe && !selected && $("skSpot").hidden && planRoute();   // not over another card opened meanwhile
    plan.reopen = false;
    if (r) select(r);
  }
  // ---------- the climb by the trail, next to the less exposed way ----------
  // alex 2027-01-01 (Wedgemount: "The uphill should pass by the trail no?"), then "Show both, I pick on the map": the
  // climb's search stays as strict as it was; when a mapped trail is much shorter (ski-route.js trail()), the tour by it
  // is a second line on the map and a second button on the card. The one picked is the tour; the other stays there to go
  // back to (plan.path.other). The pick is kept on the tour's points ({ trail: 1 }), so it's saved, synced and undone
  // with them.
  const OTHER_C = "#7048e8";   // not a danger colour
  const byTrail = (pts) => pts.some((p) => p[2] && p[2].trail);
  const markTrail = (pts, on) => pts.map((p) => { const { trail, ...o } = p[2] || {}; if (on) o.trail = 1; return Object.keys(o).length ? [p[0], p[1], o] : [p[0], p[1]]; });
  const wayName = (sp) => (sp.by === "trail" ? "By the trail" : "Less exposed");
  const otherOf = () => { const sp = safePath(); return sp && sp.other && sp.other.line && sp.other.line.length > 1 ? sp.other : null; };
  function gotOther(out) {
    if (!safePath()) return;
    plan.path.other = slimSafe(out, JSON.stringify(markTrail(plan.pts, out.by === "trail")));
    store.set("skiPlanPath", plan.path);
    drawPlan(); if (!plan.naming) renderPlan();   // (a name being typed isn't written over)
  }
  // Its length, climb and metres on 30°+ slopes, read off its own line as the tour's are (wayNums), so they're the same
  // once it's picked. Read once; until then (or with no heights) the search's own.
  let otherAsked = "";
  function otherSum(o) {
    const info = planInfo.get("s" + o.key), w = info && wayNums(o, info);
    if (!info && otherAsked !== o.key) {
      otherAsked = o.key;
      routeInfo([{ src: "plan", key: "s" + o.key, lines: [o.line] }]).then(() => { if (otherOf() === o) { drawPlan(); if (!plan.naming) renderPlan(); } }, () => {});
    }
    const km = w ? w.shown.total : o.stats.total, up = w ? w.shown.up : o.legs.reduce((t, l) => t + l.up, 0), s30 = w ? w.shown.km30 * 1000 : o.stats.steep;
    return { km: uKm(km / 1000), up: `↑ ${fmtM(up)}`, s30: s30 >= 50 ? `${uKm(s30 / 1000)} on 30°+ slopes` : "little or no 30°+ slopes on the terrain map" };
  }
  // The other way becomes the tour's, and the tour's the other.
  function swapWays() {
    const { other, ...cur } = plan.path;
    plan.path = { ...other, other: cur }; store.set("skiPlanPath", plan.path);
  }
  function pickOther() {
    const o = otherOf();
    if (!o) return;
    snap();
    plan.pts = markTrail(plan.pts, o.by === "trail"); store.set("skiPlan", plan.pts);
    swapWays();
    plan.run++; plan.wait = ""; plan.fail = "";
    keepTour(false);
    drawPlan(); renderPlan();
    const r = planRoute();
    if (r) select(r, !plan.on);
  }
  // The other way on the map, under the tour: a dashed line and its name with its length; a tap on either makes it the tour.
  function drawOther(o) {
    if (!map.getPane("skiWayPt")) map.createPane("skiWayPt").style.zIndex = 665;
    // While planning, a tap on the line asks first (it may be meant as a point there), as a freeride line does.
    // A tap as close to the tour's own line (the two share the start, often the end) is a tap on the map, not a pick.
    const far = (line, p) => { let d = 1e9, a = null; for (const q of line) { const b = map.latLngToContainerPoint(q); if (a) d = Math.min(d, L.LineUtil.pointToSegmentDistance(p, a, b)); a = b; } return d; };
    const tap = (e) => { L.DomEvent.stop(e);
      const p = map.latLngToContainerPoint(e.latlng), sp = safePath(), d = far(o.line, p);
      const hl = e.hit && e.hit.getLatLngs ? e.hit.getLatLngs() : [], hd = Math.min(1e9, ...(Array.isArray(hl[0]) ? hl : [hl]).map((l) => far(l.flat(2), p)));
      if ((sp && far(sp.line, p) <= d + 2) || hd + 4 < d) {
        if (e.hit) e.hit.fire("click", { latlng: e.latlng });   // (native 3D: the trail under the finger)
        else map.fire("click", { latlng: e.latlng, layerPoint: map.latLngToLayerPoint(e.latlng), containerPoint: p });
      } else if (plan.on) planOffer({ name: wayName(o), kind: otherSum(o).km, at: e.latlng, lines: [o.line], pick: true, add: pickOther });
      else pickOther(); };
    const add = (opt) => { const l = L.polyline(o.line, { pane: "ski", lineCap: "round", lineJoin: "round", interactive: false, ...opt }); plan.layer.addLayer(l); return l; };
    add({ color: "#fff", weight: 8, opacity: 0.9 });
    add({ color: OTHER_C, weight: 4, opacity: 1, dashArray: "10 6", interactive: true, planOffer: true }).on("click", tap);
    add({ color: OTHER_C, weight: 28, opacity: 0, interactive: true, planOffer: true }).on("click", tap);   // planOffer: in 3D while planning, a tap on it comes here
    if (map.getZoom() < 11) return;
    const mid = o.line[Math.floor(o.line.length * 0.6)], txt = `${wayName(o)} · ${esc(otherSum(o).km)}`;
    const m = L.marker(mid, { pane: "skiWayPt", keyboard: false, tfTool: true, icon: L.divIcon({ className: "", html: `<button type="button" class="sk-way" style="--c:${OTHER_C}">${txt}</button>`, iconSize: [0, 0], iconAnchor: [0, 0] }) });
    m.on("click", (e) => { L.DomEvent.stop(e); pickOther(); });
    plan.layer.addLayer(m);
    planGlPin(mid, `<button type="button" class="sk-way gl" style="--c:${OTHER_C}">${txt}</button>`, 6, null, pickOther);
  }
  // On the card: the way on the map now (its numbers are the tour's own, above) and the other one with its numbers.
  function waysHtml(sp) {
    const o = otherOf();
    if (!o) return "";
    const n = otherSum(o), cur = `<div class="btn sk-way-btn" aria-current="true" style="--c:${SAFE_CLS.steep.color}"><b>${wayName(sp)}</b><small>Your tour now</small></div>`;
    const oth = `<button type="button" class="btn sk-way-btn" id="skOther" style="--c:${OTHER_C}"><b>${wayName(o)}</b><small><span>${n.km}</span> · <span>${n.up}</span> · <span>${n.s30}</span></small></button>`;
    return `<div class="sk-sec"><h4>Two ways up</h4><div class="sk-ways">${sp.by === "trail" ? oth + cur : cur + oth}</div><p class="sk-note">By the trail follows mapped trails, also across steep slopes. Slopes are read from a terrain model, not from the trail itself. An estimate.</p></div>`;
  }
  // No way is drawn when today's danger anywhere on the tour's bands is High or Extreme (alex 2026-11-06, "fix all
  // those": Avalanche Canada's "not recommended" days; the points and terrain stay). With no forecast the way is drawn
  // from the terrain only, with a warning that no forecast is in it and why (alex 2026-11-09).
  function avyGate(av) {
    if (!av || av.none) return "";
    const m = Math.max(av.r.alp || 0, av.r.tln || 0, av.r.btl || 0);
    return m >= 4 ? "high" : "";
  }
  async function findSafe() {
    const my = ++plan.run, pts = plan.pts.slice(), key = planKey();
    let t0 = Date.now();   // from the tap to the way drawn, without the time spent reading the risk sheet (usage page)
    const say = (t) => { if (my === plan.run) { plan.wait = t; renderPlan(); } };
    // The route finder, the forecast and the weather start coming now, while the risk sheet is read (they were one
    // after the other after it: ~1.5 s on a phone before the search even started).
    const jsP = loadJs("ski-route"), avP = avyFor(pts[0][0], pts[0][1]), wxP = avP.then((av) => (avyGate(av) || av.none ? null : routeWx(pts[0], av)));
    jsP.catch(() => {}); avP.catch(() => {}); wxP.catch(() => {});
    // The person accepts once that the tour and its risks are theirs (risk.js); Cancel leaves the points, no way.
    if (window.tfRiskOk && !(await window.tfRiskOk("avy"))) { if (my === plan.run) { plan.wait = ""; noWay(); } return; }
    if (Date.now() - t0 > 500) t0 = Date.now();
    say("Finding a less exposed way…");
    try {
      await jsP;
      const av = await avP;
      const gate = avyGate(av);
      if (gate) { if (my === plan.run) { plan.wait = ""; plan.fail = gate; plan.failAv = av; noWay(); } return; }
      av.wx = await wxP;
      const out = await window.tfSkiRoute.route(pts, av, say), want = byTrail(pts);
      if (my !== plan.run) return;
      if (out.fail) { plan.wait = ""; plan.fail = out.fail; plan.failAt = out; noWay(); return; }
      const timed = () => { if (window.tfUse) window.tfUse("speed", "less exposed", Date.now() - t0); };
      if (!want) { gotSafe(out, key); timed(); }   // on the map now; the climb by the trail joins it when it's worked out
      let broke = false;
      const tr = out.trail ? await out.trail().catch(() => { broke = true; return null; }) : null;
      if (my !== plan.run || planKey() !== key) return;
      if (want && !tr && !broke) { plan.pts = markTrail(plan.pts, false); store.set("skiPlan", plan.pts); }   // no trail on it any more: the pick goes, so a later change never turns it back by itself
      if (want) { gotSafe(tr ? { ...tr, by: "trail" } : out, planKey()); keepTour(false); timed(); }
      if (tr) gotOther(want ? out : { ...tr, by: "trail" });
    } catch (e) {
      if (my !== plan.run) return;
      plan.wait = ""; plan.fail = "net"; noWay();
    }
  }
  // ---------- two ways to a place, picked on the map (ask.js) ----------
  // alex 2026-11-11 (Ask, a ridge with no tour on it): "could be nice to see both option on the map and let the user
  // chose directly on the map". Both less exposed ways are worked out, one after the other: from the closest road
  // (start) and from the plowed road or parking lot the finder picks (fromRoad, as Safest way here). Both are drawn,
  // each in its own colour with its length and time on it; a tap on a line (2D or 3D) or on its button keeps it as the
  // tour. One way only (the other failed, or both start at the same spot): that one, as before.
  const WAY_C = ["#1c6fe0", "#c2255c"];
  function drawChoice() {
    const ws = plan.choice;
    if (!map.getPane("skiChoice")) map.createPane("skiChoice").style.zIndex = 455;
    if (!map.getPane("skiWayPt")) map.createPane("skiWayPt").style.zIndex = 665;
    ws.forEach((w, i) => {
      const pick = () => pickWay(i);
      for (const r of w.out.runs) plan.layer.addLayer(L.polyline(r.pts, { pane: "skiChoice", color: "#111", weight: 13, opacity: 0.45, lineCap: "round", lineJoin: "round", interactive: false }));
      for (const r of w.out.runs) plan.layer.addLayer(L.polyline(r.pts, { pane: "skiChoice", color: "#fff", weight: 9, opacity: 1, lineCap: "round", lineJoin: "round", interactive: false }));
      // One line over the whole way to tap (wide on a phone), named in 3D.
      const all = w.out.runs.flatMap((r) => r.pts);
      plan.layer.addLayer(L.polyline(all, { pane: "skiChoice", color: WAY_C[i], weight: 5, opacity: 1, lineCap: "round", lineJoin: "round", label: `${"AB"[i]}: ${w.sum}` }).on("click", (e) => { L.DomEvent.stop(e); pick(); }));
      plan.layer.addLayer(L.polyline(all, { pane: "skiChoice", color: WAY_C[i], weight: 28, opacity: 0, interactive: true }).on("click", (e) => { L.DomEvent.stop(e); pick(); }));
      // Its letter and length at its middle, a button on the flat map.
      const mid = all[Math.floor(all.length * (i ? 0.5 : 0.35))];
      const m = L.marker(mid, { pane: "skiWayPt", keyboard: false, tfTool: true, icon: L.divIcon({ className: "", html: `<button type="button" class="sk-way" style="--c:${WAY_C[i]}">${"AB"[i]} · ${esc(w.sum)}</button>`, iconSize: [0, 0], iconAnchor: [0, 0] }) });
      m.on("click", (e) => { L.DomEvent.stop(e); pick(); });
      plan.layer.addLayer(m);
      planGlPin(mid, `<button type="button" class="sk-way gl" style="--c:${WAY_C[i]}">${"AB"[i]} · ${esc(w.sum)}</button>`, 6, null, pick);
    });
    if (!map.hasLayer(plan.layer)) plan.layer.addTo(map);
  }
  function choiceCard(card) {
    const ws = plan.choice;
    card.innerHTML = `<p><b>Two ways to ${esc(plan.choiceName)}</b></p><p>Tap one on the map, or here, to keep it as your tour.</p>
      <div class="sk-ways">${ws.map((w, i) => `<button type="button" class="btn sk-way-btn" data-way="${i}" style="--c:${WAY_C[i]}"><b>${"AB"[i]}: ${esc(w.label)}</b><small>${esc(w.sum)}</small></button>`).join("")}</div>
      <div class="sk-row"><button type="button" class="btn" id="skWayCancel">Cancel</button></div>${window.tfRiskLine ? window.tfRiskLine() : ""}`;
    card.querySelectorAll("[data-way]").forEach((b) => b.addEventListener("click", () => pickWay(+b.dataset.way)));
    $("skWayCancel").addEventListener("click", () => { plan.choice = null; drawPlan(); renderPlan(); });
  }
  function pickWay(i) {
    const w = plan.choice && plan.choice[i];
    if (!w) return;
    plan.choice = null;
    plan.pts = w.pts; store.set("skiPlan", plan.pts);
    plan.show = true;
    gotSafe(w.out, planKey());
    keepTour(true);
  }
  async function twoWays(top, start, startName, name) {
    if (sport !== "ski") setSport("ski");
    if (plan.on) setPlanning(false);
    // Before the tour on the map is taken off (Skiing bug hunt 2026-12-10, C8: it went with no question, before the
    // risk sheet was even answered, and Undo couldn't bring it back): the unsaved-tour question, then the agreement
    // (Cancel on either leaves everything as it was), then an Undo step.
    if (!okToReplace()) return;
    if (window.tfRiskOk && !(await window.tfRiskOk("avy"))) return;
    snap();
    const my = ++plan.run;
    clearTimeout(plan.timer);
    plan.safe = true; store.set("skiSafe", true);
    plan.pts = []; store.set("skiPlan", plan.pts); plan.fail = ""; plan.choice = null; setTour(null);
    if (selected && selected.src === "plan") { selected = null; selToken++; $("skDetail").hidden = true; }
    const say = (t) => { if (my === plan.run) { plan.wait = t; renderPlan(); } };
    say("Working out two ways…");
    drawPlan();
    if (window.tfSnapTo) window.tfSnapTo("half");
    if (window.tfPanelScrollTo) window.tfPanelScrollTo($("skPlan"));
    if (window.tfRiskOk && !(await window.tfRiskOk("avy"))) { if (my === plan.run) { plan.wait = ""; renderPlan(); } return; }
    try {
      await loadJs("ski-route");
      const av = await avyFor(top[0], top[1]);
      const gate = avyGate(av);
      if (gate) { if (my === plan.run) { plan.wait = ""; plan.fail = gate; plan.failAv = av; renderPlan(); } return; }
      if (!av.none) av.wx = await routeWx(top, av);
      // One after the other: both share the route finder's grids.
      say("Way A: from " + startName + "…");
      const a = await window.tfSkiRoute.route([start, top], av, () => {}).catch(() => ({ fail: "net" }));
      if (my !== plan.run) return;
      say("Way B: from the road the finder picks…");
      const b = await window.tfSkiRoute.fromRoad(top, av, () => {}).catch(() => ({ fail: "net" }));
      if (my !== plan.run) return;
      const r6 = (p) => [+p[0].toFixed(6), +p[1].toFixed(6)];
      // The length as the tour card gives it once kept: along the line drawn.
      const lenOf = (o) => o.runs.reduce((t, r) => t + r.pts.reduce((u, p, i) => (i ? u + map.distance(r.pts[i - 1], p) : 0), 0), 0);
      const sumOf = (o) => `${uKm(lenOf(o) / 1000)}${o.stats.sec ? ` · about ${Math.max(1, Math.round(o.stats.sec / 1800) / 2)} h` : ""}`;
      const ws = [];
      if (!a.fail) ws.push({ out: a, pts: [r6(start), r6(top)], label: "from " + startName, sum: sumOf(a) });
      if (!b.fail && !(ws.length && map.distance(b.start, start) < 300)) {
        let label = b.park ? b.park.replace(/^Park (at|beside) /, "from ") : "from the road the finder picks";
        if (ws.length && label === ws[0].label) label = `from another spot on ${label.slice(5)}, ${uKm(map.distance(b.start, start) / 1000)} from A's start`;
        ws.push({ out: b, pts: [r6(b.start), r6(top)], label, sum: sumOf(b) });
      }
      plan.wait = "";
      if (!ws.length) { plan.fail = a.fail === "net" && b.fail === "net" ? "net" : b.fail || a.fail; renderPlan(); return; }
      if (ws.length === 1) { plan.pts = ws[0].pts; store.set("skiPlan", plan.pts); plan.show = true; gotSafe(ws[0].out, planKey());
        const key = planKey(), tr = ws[0].out === a && a.trail ? await a.trail().catch(() => null) : null;   // one way only: its climb by the trail beside it, as findSafe does
        if (tr && my === plan.run && planKey() === key) gotOther({ ...tr, by: "trail" });
        return;
      }
      delete a.trail;   // two ways are shown: its grid isn't kept
      plan.choice = ws; plan.choiceName = name || "the top";
      drawPlan(); renderPlan();
      const bb = L.latLngBounds(ws.flatMap((w) => w.out.runs.flatMap((r) => r.pts)));
      if (bb.isValid()) map.fitBounds(bb, { padding: [30, 30], maxZoom: 14 });
    } catch (e) {
      if (my !== plan.run) return;
      plan.wait = ""; plan.fail = "net"; renderPlan();
    }
  }
  // The "This spot" card's 🛡 Safest way here: from the best plowed parking within 9 km.
  async function safeTo(lat, lon) {
    if (!okToReplace()) return;   // as twoWays (Skiing bug hunt 2026-12-10, C8)
    if (window.tfRiskOk && !(await window.tfRiskOk("avy"))) return;
    snap();
    const my = ++plan.run;
    clearTimeout(plan.timer);
    plan.safe = true; store.set("skiSafe", true);
    plan.pts = []; store.set("skiPlan", plan.pts); plan.fail = ""; setTour(null);
    if (selected && selected.src === "plan") { selected = null; selToken++; $("skDetail").hidden = true; }
    const say = (t) => { if (my === plan.run) { plan.wait = t; renderPlan(); } };
    say("Looking for a less exposed way in from a paved road…");
    drawPlan();
    spotLayer.clearLayers(); spotLayer.addLayer(L.circleMarker([lat, lon], { radius: 9, color: "#fff", weight: 3, fillColor: "#2f9e44", fillOpacity: 1, interactive: false })); if (!map.hasLayer(spotLayer)) spotLayer.addTo(map);
    if (window.tfSnapTo) window.tfSnapTo("half");
    if (window.tfPanelScrollTo) window.tfPanelScrollTo($("skPlan"));
    if (window.tfRiskOk && !(await window.tfRiskOk("avy"))) { if (my === plan.run) { spotLayer.clearLayers(); plan.wait = ""; renderPlan(); } return; }
    try {
      await loadJs("ski-route");
      const av = await avyFor(lat, lon);
      const gate = avyGate(av);
      if (gate) { if (my === plan.run) { spotLayer.clearLayers(); plan.wait = ""; plan.fail = gate; plan.failAv = av; renderPlan(); } return; }
      if (!av.none) av.wx = await routeWx([lat, lon], av);   // no forecast: terrain only, no weather either
      const out = await window.tfSkiRoute.fromRoad([lat, lon], av, say);
      if (my !== plan.run) return;
      spotLayer.clearLayers();
      if (out.fail) { plan.wait = ""; plan.fail = out.fail; renderPlan(); return; }
      plan.pts = [[+out.start[0].toFixed(6), +out.start[1].toFixed(6)], [+lat.toFixed(6), +lon.toFixed(6)]];
      store.set("skiPlan", plan.pts);
      gotSafe(out, planKey());
    } catch (e) {
      if (my !== plan.run) return;
      spotLayer.clearLayers();
      plan.wait = ""; plan.fail = "net"; renderPlan();
    }
  }
  function setSafe(on) {
    plan.safe = on; store.set("skiSafe", on);
    if (!on) { plan.run++; plan.wait = ""; plan.fail = ""; plan.reopen = false; }
    planChanged(true);
  }
  const pct = (a, b) => Math.round((a / Math.max(1, b)) * 100);
  // Point names, the same on the map and in the list: Start, Point 1, Point 2 ... End (short: Start, 1, 2 ... End).
  const ptName = (i, n, short) => (i <= 0 ? "Start" : i >= n - 1 ? "End" : short ? String(i) : `Point ${i}`);
  // The route as a list, like MTB's Plan a route (alex 2026-11-04: "a list of the route like point 1 point 2 ... start
  // end", then "a list like we have for mtb ride"): the named tracks it uses in order (chips), then one row per stretch
  // (↗ skin up, ↘ ski down, → across, ↝ off trail) with its length and climb, the points (Start, 1, 2 ... End) between
  // them, and a ⚠ on the rows with steep or exposed ground (its !n on the map). A row's tap shows it on the map.
  function stepsHtml(sp, watch) {
    const legs = sp.legs || [], n = plan.pts.length;
    if (!legs.length) return "";
    const C = SAFE_CLS;
    const D = (m) => (IMP() ? window.tfUnits.dist(m) : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`);
    // Feet on devices set to miles and feet (Skiing bug hunt 2026-12-10, C15: bare metres sat under a distance in feet or miles).
    const udN = (m) => (IMP() ? ` ${window.tfUnits.ele(m)}` : `${Math.round(m)}`);
    const ud = (x) => [x.up >= 10 ? `↑${udN(x.up)}` : "", x.down >= 10 ? `↓${udN(x.down)}` : ""].filter(Boolean).join(" ");
    const svg = (d) => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const IC = { up: svg('<path d="M4 12 12 4M6 4h6v6"/>'), down: svg('<path d="M4 4l8 8M12 6v6H6"/>'), across: svg('<path d="M2 8h11M9 4l4 4-4 4"/>'), flag: svg('<path d="M4 14V2.5h8l-2 3 2 3H4"/>') };
    // Each Watch out stretch's number goes on the one step closest to it: two steps near one stretch both said "!4" (alex's
    // recording 2027-01-01 8:11 PM). The other one keeps its "!" and its own slope.
    const nos = new Map(), steep = legs.flatMap((l) => l.steps.filter((s) => (s.m >= 40 || l.steps.length === 1) && s.worst !== "ok" && s.worst !== "mid"));
    watch.map((w, i) => ({ i, near: steep.map((s) => ({ s, d: L.latLng(w.mid).distanceTo(s.mid) })).filter((x) => x.d < Math.max(300, x.s.m / 2)).sort((a, b) => a.d - b.d) }))
      .filter((x) => x.near.length).sort((a, b) => a.near[0].d - b.near[0].d).forEach((x) => { const at = x.near.find((y) => !nos.has(y.s)); if (at) nos.set(at.s, x.i + 1); });
    const watchNo = (s) => nos.get(s) || "";
    const hz = (s) => {
      if (s.worst === "ok" || s.worst === "mid") return "";
      const w = `${s.maxDeg}° slope`;
      const no = watchNo(s);
      return `<span class="ss-hz" style="--c:${C[s.worst].color}"><i>${no ? `!${no}` : "!"}</i>${w}${s.hzM && s.hzM < s.m * 0.6 ? ` · ${D(s.hzM)}` : ""}</span>`;
    };
    const row = (s) => {
      const climb = s.up >= 30 && s.up > s.down * 1.5, desc = s.down >= 30 && s.down > s.up * 1.5;
      const verb = climb ? "Skin up" : desc ? "Ski down" : "Traverse";
      const on = s.kind !== "off" ? (s.name ? esc(s.name) : s.kind === "road" ? "Road" : "Trail") : "Off trail";
      const bad = s.worst !== "ok" && s.worst !== "mid";
      return `<li class="ss-row${bad ? " hz" : ""}" style="--c:${(C[s.worst] || C.ok).color}" data-safe-at="${s.mid[0]},${s.mid[1]}"><span class="ss-ic">${climb ? IC.up : desc ? IC.down : IC.across}</span><span class="ss-t"><span><b>${verb}</b> <small>· ${on}</small></span>${hz(s)}</span><span class="ss-m">${D(s.m)}${ud(s) ? `<small>${ud(s)}</small>` : ""}</span></li>`;
    };
    const pt = (i) => {
      const q = plan.pts[i], mid = i && i < n - 1;
      return `<li class="ss-pt" data-safe-at="${q[0]},${q[1]}"><span class="ss-pin${mid ? "" : " end"}">${mid ? i : IC.flag}</span><span class="ss-t"><b>${esc(ptName(i, n))}</b>${i === 0 && sp.park ? `<small>${esc(sp.park)}</small>` : ""}</span><span class="ss-mv"><button type="button" class="ss-del" data-del="${i}" aria-label="Delete ${esc(ptName(i, n))}">${IC.up.replace("M4 12 12 4M6 4h6v6", "M4 4l8 8M12 4l-8 8")}</button>${n > 1 ? window.tfGrip : ""}</span></li>`;
    };
    let html = pt(0);
    legs.forEach((l, k) => { html += l.steps.filter((s) => s.m >= 40 || l.steps.length === 1).map(row).join("") + pt(k + 1); });
    // The named tracks in order, as MTB's "Trail → Trail" line.
    const names = [];
    for (const l of legs) for (const s of l.steps) if (s.name && s.m >= 100 && !names.includes(s.name)) names.push(s.name);
    const via = names.length ? `<p class="ss-names">Via ${names.slice(0, 8).map((x) => `<span>${esc(x)}</span>`).join(", ")}${names.length > 8 ? ` and ${names.length - 8} more` : ""}</p>` : "";
    // No totals here: the line at the top of the card has them (never the same information twice on one screen).
    return `<div class="sk-sec"><h4>Your route</h4>${via}<ol class="ss-list">${html}</ol><button type="button" class="ss-add" data-add-pt><span aria-hidden="true">＋</span> Add a point</button></div>`;
  }

  // The tour's points, always in sight under Undo and Clear (alex 2026-11-04: "WE SHOULD BE ABLE TO SEE THE LIST AT
  // ALL TIME"): while the safest way is worked out, with it off, or when it couldn't be found. Same rows and buttons
  // (move up/down, delete, tap to go there) as the step list the safest way shows.
  function ptsHtml() {
    const n = plan.pts.length;
    if (!n) return "";
    const svg = (d) => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const del = svg('<path d="M4 4l8 8M12 4l-8 8"/>'), flag = svg('<path d="M4 14V2.5h8l-2 3 2 3H4"/>');
    const km = (m) => (IMP() ? window.tfUnits.dist(m) : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
    const rows = plan.pts.map((q, i) => {
      const mid = i > 0 && i < n - 1, name = ptName(i, n), o = q[2];
      const leg = i ? (o && o.via ? `along ${o.name || "the line"}` : `${km(map.distance([plan.pts[i - 1][0], plan.pts[i - 1][1]], [q[0], q[1]]))} from ${ptName(i - 1, n)}`) : "";
      return `<li class="ss-pt" data-safe-at="${q[0]},${q[1]}"><span class="ss-pin${mid ? "" : " end"}">${mid ? i : flag}</span><span class="ss-t"><b>${esc(name)}</b>${leg ? `<small>${esc(leg)}</small>` : ""}</span><span class="ss-mv"><button type="button" class="ss-del" data-del="${i}" aria-label="Delete ${esc(name)}">${del}</button>${n > 1 ? window.tfGrip : ""}</span></li>`;
    }).join("");
    return `<div class="sk-sec sk-pts"><h4>Your points</h4><ol class="ss-list">${rows}</ol>${plan.on ? "" : '<button type="button" class="ss-add" data-add-pt><span aria-hidden="true">＋</span> Add a point</button>'}</div>`;
  }
  // A way's forecast past its validUntil (no signal, or Avalanche Canada late with the next one): its ratings are no
  // longer shown in colour (alex 2026-11-21: an expired bulletin colours nothing), the card says so (2026-12-11 audit).
  const avOld = (av) => !!(av && !av.none && !av.example && av.until && Date.parse(av.until) < Date.now());
  // "today", or the day the forecast used is for (a day picked on the card, or Ask "tomorrow").
  const oldLine = (av, fail) => `<b>${fail ? "No route drawn. " : ""}The avalanche forecast used here expired:</b> <span>${esc(plan.pts[0] && inJapan(plan.pts[0][0], plan.pts[0][1]) ? issuedAt(av.until, true) : whenFmt(av.until, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}</span> <span>${fail ? "Plan the tour again for the latest, or check" : "Tap ↻ Find again for the latest, or check"}</span> ${siteLink(avySite(plan.pts[0] ? plan.pts[0][0] : null, plan.pts[0] ? plan.pts[0][1] : null))}.`;
  function safeHtml() {
    if (!plan.safe) return "";
    if (plan.wait) return `<div class="sk-safe"><div class="sk-safe-wait">${esc(plan.wait)}</div></div>`;
    if (plan.fail === "far") { const f = plan.failAt || {}; return `<div class="sk-safe"><p><b>${esc(ptName(f.leg - 1, plan.pts.length))} to ${esc(ptName(f.leg, plan.pts.length))} is ${IMP() ? uKm(+f.km) : `${f.km} km`} in a straight line:</b> too far for one ski tour (${IMP() ? "7.5 mi" : "12 km"} at most between two points). Put your points closer, or tap points along the way you want to go.</p></div>`; }
    if (plan.fail === "high") {
      const av = plan.failAv || {}, dg = (b) => `<span class="sk-dg"><i style="background:${DANGER[av.r[b] || 0].color}"></i>${esc(bandLabel({ ...av.r, no: av.no }, b))}</span>`;
      if (avOld(av)) return `<div class="sk-safe"><div class="sk-warn sk-est">${oldLine(av, true)}</div></div>`;
      return `<div class="sk-safe"><div class="sk-warn sk-est"><b>No route drawn: avalanche danger is High or Extreme here${fcWhen(av) ? ` ${esc(fcWhen(av))}` : ""}.</b> ${plan.pts[0] && inJapan(plan.pts[0][0], plan.pts[0][1]) ? "The public avalanche danger scale doesn't recommend travel in avalanche terrain" : "Avalanche Canada doesn't recommend backcountry travel in avalanche terrain"} at this danger, so the app doesn't draw a way.${plan.pts.length ? " Your points stay on the map." : ""}
          <span class="sk-est-dg"><span>Avalanche danger${av.example ? " (example)" : fcWhen(av) ? ` ${esc(fcWhen(av))}` : ""}:</span>${BANDS.map(([b, n]) => `<span class="sk-est-b">${n} ${dg(b)}</span>`).join("")}</span></div></div>`;
    }
    if (plan.fail) return `<div class="sk-safe"><p>${esc({ water: "That point is out on open water: move it to the shore.", noway: "Couldn't find a way between these points (cliffs or open water in the way, or too far apart). Move a point or add one between.",
      noroad: `No paved road or parking within ${uKm(9, 0)} of this spot that the map knows of. Use ✎ Plan a tour and tap where you start.`, net: "Couldn't get the terrain for this area. Check your connection and try again." }[plan.fail] || "")}</p>${plan.fail === "net" && plan.pts.length > 1 ? `<div class="sk-row"><button type="button" class="btn" id="skSafeAgain">Try again</button></div>` : ""}</div>`;   // Try again (skSafeAgain: finds it again), Skiing bug hunt 2026-12-10, B12c
    const way = safePath(), num = way && wayNums(way, planNowInfo()), sp = num ? num.sp : way;
    if (!sp) return plan.pts.length < 2 ? `<p class="sk-note">Tap where you start and where you want to go: the way between them keeps off steep slopes${inJapan(map.getCenter().lat, map.getCenter().lng) ? "" : ` and ${dayDate && dayDate !== midDay() ? "the forecast's" : "today's"} avalanche problem aspects`} where it can.</p>`
      : `<div class="sk-row"><button type="button" class="btn" id="skSafeAgain">Find a less exposed way between my points</button></div>`;
    const st = sp.stats, av = sp.av || {}, old = avOld(av), tot = Math.max(1, st.total), C = SAFE_CLS, sl = sp.straight || { total: 0, steep: 0, under: 0 };
    const chip = (b) => `<span class="sk-dg"><i style="background:${DANGER[(av.r && av.r[b]) || 0].color}"></i>${esc(bandLabel({ ...av.r, no: av.no }, b))}</span>`;   // a band with no level: Avalanche Canada's word for it
    const K = { ok: C.ok.color, mid: C.mid.color, steep: C.steep.color };   // card key: the line's own colours
    // The forecast's worst rating sets how direct the way is. A band with no rating (Early season) can't be said to be
    // Low or Moderate: "where rated".
    const unrated = !av.none && BANDS.some(([b]) => !(av.r && av.r[b])) ? " where rated" : "";
    const LV = av.none ? ["#868e96", "Terrain only", "No avalanche forecast in it"] : old ? ["#868e96", { direct: "Direct", balanced: "Balanced", strict: "Most careful" }[sp.level || "balanced"], "From a forecast that has expired"] : { direct: ["#8a9bb0", "Direct", "Low or Moderate danger" + unrated], balanced: ["#52657c", "Balanced", "Considerable danger" + unrated], strict: ["#1f2937", "Most careful", "High or Extreme danger" + unrated] }[sp.level || "balanced"];
    const trail = sp.by === "trail";
    if (trail) { LV[0] = C.steep.color; LV[1] = "By the trail"; }
    const lvTxt = trail ? "The way up follows the mapped trail, also where it crosses 30°+ slopes. Off the trail, and on the way down, it's found as the less exposed way is." : av.none ? "The terrain map only, weighed the same at every height and on every aspect. The way up takes the least exposed line it finds. Skiing down, it goes round 30°+ slopes when there's a sensible way, and takes the shortest steep section when there isn't." : { direct: "The way up takes the least exposed line it finds. Skiing down, it takes slopes up to about 35° when that saves a long way round, while staying off the steepest ground where it can.",
      balanced: "The way up takes the least exposed line it finds. Skiing down, it goes round 30°+ slopes when there's a sensible way, and takes the shortest steep section when there isn't.",
      strict: "Keeps off 30°+ slopes where it can, however much longer that makes it." }[sp.level || "balanced"];
    const lvHtml = `<div class="sk-mode" style="--c:${LV[0]}"><div class="sk-mode-h"><b>${trail ? LV[1] : `${LV[1]} route`}</b><span>${LV[2]}</span></div><p>${lvTxt}</p></div>`;
    const fc = av.none ? `<p class="sk-lbl">Avalanche forecast</p><p class="sk-fc-r"><b>None in this way.</b> <span>${esc(noFcWhy(av, sp.line[0]))}</span></p>`
      : old ? `<p class="sk-lbl">Avalanche forecast</p><p class="sk-fc-r">Expired: its ratings are no longer shown.</p>`
      : `<p class="sk-lbl">Avalanche forecast${av.example ? " · Example" : ""}</p><div class="sk-fc-g"><div>Alpine${chip("alp")}</div><div>Treeline${chip("tln")}</div><div>Below treeline${chip("btl")}</div></div><p class="sk-fc-r">${esc(av.title)}${av.day ? ` · ${esc(av.day)}` : ""}</p>`;
    const kinds = ["ok", "mid", "steep"].filter((k) => st[k] >= 5);
    const why = [];
    why.push(`<b>${pct(st.ok + st.mid, tot)}%</b> of the way is under 30°${st.ok / tot > 0.5 ? `, ${pct(st.ok, tot)}% under 25°` : ""}.`);
    if (sl.total && sl.steep - st.steep >= 50) why.push(`Straight across would be ${fmtM(sl.steep)} on 30°+ slopes. This way: ${st.steep >= 5 ? fmtM(st.steep) : "none"}.`);
    // Time exposed, and how the search weighs it against a longer way (alex 2026-11-05: "sometime it safer to go down
    // traverse on flat and go up again instead to stay expose on a slope").
    const mins = (sec) => { const m = Math.max(1, Math.round(sec / 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`; };
    if (st.sec > 0) {
      const ex = st.steepSec;
      why.push(ex >= 30 ? `<b>About ${mins(ex)} on 30°+ slopes</b> of ${mins(st.sec)} on the move.${trail ? "" : " Time on a slope that could slide is what it keeps short."}`
        : `<b>Next to no time on 30°+ slopes</b> in ${mins(st.sec)} on the move: ${st.steep >= 5 ? "only short bits" : "none"}, as far as the terrain map can see.`);
    }
    const wg = sp.weigh;
    if (wg && !trail) why.push(`How it weighs it ${fcOther(av) ? `for ${esc(fcOther(av))}` : "today"}, on skins: 1 min on a 30-35° slope counts like ${Math.round(wg.s30)} min on gentle ground, 35-40° like ${Math.round(wg.s35)} min (${Math.round(wg.side35)} min sidehilling across it). So it drops to flatter ground, crosses and climbs back when that's less time exposed, even if it's longer.`);
    // Today's weather in the risk (routeWx).
    const wx = av.wx;
    const noWx = "Today's weather (new snow, rain on snow) couldn't be loaded, so only the avalanche forecast is in it.";
    if (trail) {
      why.push(av.none ? "Along the trail, the slopes don't change where it goes. Off the trail, they're weighed as in the less exposed way."
        : wx && !wx.none ? "Along the trail, the slopes, the avalanche forecast and the weather don't change where it goes. Off the trail, they're weighed as in the less exposed way."
        : "Along the trail, the slopes and the avalanche forecast don't change where it goes. Off the trail, they're weighed as in the less exposed way.");
      if (!av.none && wx && wx.none) why.push(noWx);
    } else if (wx && !wx.none) {
      const bits = [];
      if (wx.snowF > 1) bits.push(`${IMP() ? uCm(wx.snow24) : `${wx.snow24} cm`} of new snow in the last day, ${IMP() ? uCm(wx.snow72) : `${wx.snow72} cm`} in 3 days: every slope counts ${wx.snowF}x`);
      if (wx.rainTo) bits.push(`rain on snow up to about ${fmtM(wx.rainTo)}: 1.5x below that`);
      why.push(bits.length ? `Today's weather is in it too (at ${fmtM(wx.ele)}): ${bits.join("; ")}.` : `Today's weather (at ${fmtM(wx.ele)}) shows no new snow or rain on snow to add. Which slope directions count more comes only from the avalanche forecast.`);
    } else if (wx && wx.none) why.push(noWx);
    if (av.none) why.push("Terrain only: no avalanche forecast, no avalanche problems and no weather are in it.");
    for (const x of sp.alts || []) why.push(`Leaves the usual skin track (${esc(x.name)}) before its crux: that track sidehills ${fmtM(x.theirs.steep)} on 30°+ slopes, about ${mins(x.theirs.expo)} exposed. This way: ${x.mine.steep >= 20 ? fmtM(x.mine.steep) : "none"}, about ${mins(x.mine.expo)}${x.mine.sec - x.theirs.sec >= 120 ? `, for about ${mins(x.mine.sec - x.theirs.sec)} more on the move` : ""}.`);
    if (!av.none && !(av.probs || []).length && /Japan/.test(av.owner || "")) why.push("The bulletin's avalanche problems are not in it: read them on nadare.jp.");
    if (!av.none && (av.probs || []).length) {
      const up = (l) => l.map((x) => x.toUpperCase()).join(" ");
      const parts = (av.probs || []).filter((p) => p.aspects.length && p.aspects.length < 8).map((p) => `${p.ae ? p.elevations.filter((b) => probAsp(p, b).length).map((b) => `${up(probAsp(p, b))} ${inBand(b)}`).join(", ") : `${up(p.aspects)} ${p.elevations.length === 1 ? inBand(p.elevations[0]) : `in the ${p.elevations.map(bandName).join(", ")}`}`} (${esc(p.type)})`);
      if (parts.length && trail && st.hit >= 5) why.push(`${fmtM(st.hit)} of it is on ${fcOf(av)} problem aspects: ${parts.join("; ")}.`);
      if (parts.length && !trail) why.push(`Keeps off ${fcOf(av)} problem aspects where it can: ${parts.join("; ")}.${st.hit >= 5 ? ` Still ${fmtM(st.hit)} on them.` : ""}`);
      if ((av.probs || []).some((p) => p.aspects.length >= 8)) why.push(`One of ${fcOf(av)} problems is on every aspect${trail ? "" : ", so slope angle matters most"}.`);
    }
    if (sp.park) why.push(`${esc(sp.park)}: the closest paved road or lot (usually plowed) for a less exposed way in. Logging roads past it are usually not plowed, so they're part of the ski.`);
    const watch = safeWatch(sp), wk = num ? num.k : 1;
    const say = (r) => {
      const asp = r.asp >= 0 ? `${SAFE_ASP[r.asp]}-facing` : "";
      return `<b>${fmtM(r.m * wk)} on slopes up to ${r.maxDeg}°</b>${asp ? `, ${asp}` : ""} (${SAFE_BAND[r.band]})${r.hit ? `, <b>on an aspect in ${fcOf(av)} avalanche problems</b>` : ""}.`;
    };
    // Top of every planned tour (Safest way liability review 2026-11-06, alex picked "Rename + safer wording"): what it
    // is, that it can't see today's snowpack, that the call is theirs, and today's danger, before any step of the way.
    // One box, the essentials in view (alex 2026-11-11: too much to read when the app opens): both headlines, "you decide",
    // today's danger and "a forecast is in now"; why there's no forecast and the link to the forecast folded under Why.
    // The wording itself is unchanged (Safest way liability review 2026-11-06; no forecast, alex 2026-11-09).
    const fcNow = av.none && avyFor.has(sp.line[0][0], sp.line[0][1]);
    const topWarn = `<div class="sk-warn sk-est${av.none ? " sk-nofc" : ""}">${av.none ? `<b>No avalanche forecast included.</b> ` : ""}<b>A computer's estimate, not a safe route.</b> It can't see today's snowpack, cornices or wind loading. You decide whether and where to go.
      ${av.none ? "" : old ? ` ${oldLine(av)}` : rateOpen() ? `<span class="sk-est-dg"><span>The avalanche danger ratings are in the details below.</span></span>` : `<span class="sk-est-dg"><span>Avalanche danger${av.example ? " (example)" : fcWhen(av) ? ` ${esc(fcWhen(av))}` : ""}:</span>${BANDS.map(([b, n]) => `<span class="sk-est-b">${n} ${chip(b)}</span>`).join("")}</span><small class="sk-est-src">${av.example ? "Example, not a real forecast." : av.owner ? issuedHtml(av) : ownerOf(av)}</small>`}${fcNow ? ` <b>A forecast is in now: tap ↻ Find again below to use it.</b>` : ""}
      ${av.none ? `<details class="sk-est-why"><summary>Why no forecast</summary><p><span>${esc(noFcWhy(av, sp.line[0]))}</span> <span>This way is from the terrain map only. It doesn't know today's avalanche danger or avalanche problems. Check</span> ${siteLink(avySite(sp.line[0][0], sp.line[0][1]))}.</p></details>` : ""}</div>`;
    const noFc = "";
    return `<div class="sk-safe">
      ${noFc}
      ${topWarn}
      ${waysHtml(way)}
      ${stepsHtml(sp, watch)}
      <details class="sk-sec sk-fold"><summary><h4>Why this way</h4><span style="--c:${LV[0]}">${trail ? LV[1] : `${LV[1]} route`}</span></summary>
        ${lvHtml}
        ${fc}
        <p class="sk-lbl">Terrain on this route</p>
        <div class="sk-safe-bar" aria-hidden="true">${kinds.map((k) => `<i style="width:${(st[k] / tot) * 100}%;background:${K[k]}"></i>`).join("")}</div>
        <div class="sk-safe-key">${kinds.map((k) => `<span style="--c:${K[k]}">${C[k].label}<b>${fmtM(st[k])}</b></span>`).join("")}</div>
        <ul class="sk-safe-why">${why.map((t) => `<li>${t}</li>`).join("")}</ul>
      </details>
      ${watch.length ? `<details class="sk-sec sk-fold"><summary><h4>Watch out</h4><span style="--c:${C.steep.color}">${watch.length} ${watch.length === 1 ? "spot" : "spots"}</span></summary><ol class="sk-safe-watch">${watch.map((r, i) => `<li style="--c:${(C[r.cls] || C.ok).color}" data-safe-at="${r.mid[0]},${r.mid[1]}"><i>!${i + 1}</i><span>${say(r)}</span></li>`).join("")}</ol></details>`
        : (sp.legs || []).some((l) => l.steps.some((s) => s.worst === "steep" && s.hzM >= 40))
          ? `<div class="sk-sec"><p class="sk-safe-ok">Parts on 30°+ slopes are marked ! in the steps above.</p></div>`   // (read off the drawn line, not the grid: wayNums)
        : (sp.legs || []).some((l) => l.steps.some((s) => s.worst === "steep"))
          // Short bits (under 40 m) still show "!" on their step: the card says so instead of "no 30°+ slopes" (alex's
          // recording 2026-11-05: a step read "33° slope · 30 m" over "No 30°+ slopes on this route").
          ? `<div class="sk-sec"><p class="sk-safe-ok">Only short steep bits (under 40 m each), marked ! in the steps above. Nothing longer on 30°+ slopes, as far as the terrain map can see.</p></div>`
          : `<div class="sk-sec"><p class="sk-safe-ok">No 30°+ slopes on this route, as far as the terrain map can see.</p></div>`}
      <div class="sk-row"><button type="button" class="btn" id="skSafeRev">⇅ Reverse the tour</button><button type="button" class="btn" id="skSafeAgain">↻ Find again</button></div>
      <p class="sk-safe-dis"><b>Not a substitute for avalanche training.</b> This is a planning aid based on a terrain model (10 to 30 m)${av.none ? "" : " and the regional forecast"}. It can't see cornices, wind loading, small slopes, trees or today's snowpack, and a forecast covers a whole region. How much a minute on a steep slope weighs against a longer way is judgment taken from avalanche course rules of thumb, not measured odds. Take an avalanche course (AST 1), carry a transceiver, probe and shovel with partners who know how to use them, read the full forecast on ${siteLink(avySite(sp.line[0][0], sp.line[0][1]))}, and make your own decisions in the field.</p>
      
    </div>`;
  }
  // A line put in a tour never doubles back (noback.js): a line made of pieces joined end to end, or drawn with a knot,
  // is cut where it turns round or loops, so the tour doesn't follow it there and back (alex 2026-11-05).
  const noBackLine = (line) => (window.tfNoBack && line && line.length > 2 ? window.tfNoBack.clean(line, { loops: true }) : line);
  function planVia(line, name) {
    if (!riskHas()) { riskThen(() => planVia(line, name)); return; }   // the tour agreement first (B4): Add to tour from a card, a line tapped while planning
    line = noBackLine(line);
    snap();
    const a = line[0], z = line[line.length - 1], last = plan.pts[plan.pts.length - 1];
    if (last && map.distance([last[0], last[1]], a) < 60) plan.pts[plan.pts.length - 1] = last[2] && last[2].via ? last : [a[0], a[1]];
    else plan.pts.push([a[0], a[1]]);
    plan.pts.push([z[0], z[1], { via: line, name }]);
    if (!plan.on) setPlanning(true);
    planChanged();
    const n = plan.pts.length;
    if (!plan.fromStart) window.tfToast && window.tfToast(plan.seeding ? `${name} is in your tour. Tap the map to go on from its end.` : `${name} is in your tour, from ${ptName(n - 2, n)} to ${ptName(n - 1, n)}.`);
  }
  function planAdd(ll) {
    if (!riskHas()) { riskThen(() => planAdd(ll)); return; }   // the tour agreement first (B4)
    if (plan.dragAt && Date.now() - plan.dragAt < 400) return;   // the end of dragging a point, not a tap
    if (plan.seeding) return;   // the picked tour's line is still going in: taps go on from its end
    if (plan.offer) { plan.offer = null; drawPlan(); renderPlan(); }
    if (map.getZoom() < 12) {   // too far out to place a point well: zoom in there first
      map.setView(ll, 13);
      window.tfToast && window.tfToast("Zoomed in there: tap again to place your point.");
      return;
    }
    if (plan.startFor) { startFrom(plan.startFor, [ll.lat, ll.lng]); return; }
    snap();
    plan.pts.push([+ll.lat.toFixed(6), +ll.lng.toFixed(6)]);
    plan.flash = plan.pts.length - 1;
    setTimeout(() => { plan.flash = -1; }, 600);
    planChanged();
  }
  // While planning, a freeride or slackcountry line tapped on the map (freeride.js, slackcountry.js) lights up and the
  // bar asks: add the whole line, or just a point there (alex 2026-11-04: "make it so you can select and add a freeride
  // line or a slackcountry route"). o: { name, kind, at (latlng), lines ([[lat, lon]...] list), add() }.
  function planOffer(o) {
    if (!plan.on) return;
    if (plan.dragAt && Date.now() - plan.dragAt < 400) return;
    if (plan.startFor) { planAdd(o.at); return; }   // picking where you start: a tap on a line is just that spot
    plan.offer = o;
    drawPlan(); renderPlan();
  }
  // A ski route (a freeride line) in the tour as drawn, from where it's skied (a skin track from its bottom).
  // up: the line goes in from its lower end (a skin track, or a whole tour from its parking to its top).
  function planRouteLine(r, group, title, up) {
    if (!riskHas()) return Promise.resolve(riskThen(() => planRouteLine(r, group, title, up)));   // the tour agreement first (B4); still a promise for its callers' .finally
    return routeInfo(group || [r]).then((info) => {
      let line = info.pts.map((p) => [+p.lat.toFixed(6), +p.lon.toFixed(6)]);   // from its lower end
      if (!(up || isUphill(r))) line.reverse();                                  // skied from the top
      if (line.length > 300) { const k = Math.ceil(line.length / 300); line = line.filter((_, i) => i % k === 0 || i === line.length - 1); }
      planVia(line, title || nameOf(r) || "This line");
    }, () => { window.tfToast && window.tfToast("Couldn't load the line's heights. Try again."); });
  }
  // ---------- Go: where do you start? ----------
  // The card's Go asks where you start (alex 2026-12-04). s: { r, group, title } of the line on the card.
  function fromHtml(el, r, group, title, goNow) {
    const s = el.tfFrom = { r, group, title, goNow };   // (kept up to date when the card is drawn again)
    el.innerHTML = `<p class="sk-from-h">Where do you start?</p>
      <div class="sk-from-row"><button type="button" data-from="me">◎ Where I am</button><button type="button" data-from="tap">📍 Tap the map</button></div>
      <div class="sk-from-find"></div>
      <p class="sk-note">A start you tap or search goes in Plan a tour with ${esc(title)} after it, joined by a straight line between the points. Less exposed there draws a way over the terrain instead (an estimate).</p>`;
    el.querySelector("[data-from=me]").addEventListener("click", () => { el.hidden = true; s.goNow(); });
    el.querySelector("[data-from=tap]").addEventListener("click", () => { if (!okToReplace()) return; el.hidden = true; startPick(s); });
    const slot = el.querySelector(".sk-from-find");
    if (!window.tfPlaceSearch) { slot.remove(); return; }
    const c = r.bounds ? r.bounds.getCenter() : L.latLng(r.lat, r.lon);
    const box = window.tfPlaceSearch.box({ placeholder: "Or search a place or lift", label: "Search where you start: a place, a lift or a parking lot", button: "Use",
      local: (q) => startHits(q, c), onPick: (p) => {
        // A town or place far away would be joined to the line by one long straight line: the same 30 km as the lift tops.
        if (map.distance(c, [p.lat, p.lon]) > START_KM * 1000) { window.tfToast && window.tfToast(`${p.name} is more than ${uKm(START_KM, 0)} from ${title}. Pick a start closer to it.`); return; }
        if (!okToReplace()) return;
        el.hidden = true; startFrom(s, [p.lat, p.lon]);
      } });
    slot.replaceWith(box);
    // The lift tops come in after the box: what's typed by then is looked up again with them.
    loadStarts().then(() => { const i = box.tfInput; if (i && i.value.trim() && el.contains(i)) i.dispatchEvent(new Event("input", { bubbles: true })); });
  }
  // The tour on the map is replaced by the new one: asked first when it isn't saved, as Plan a new tour does.
  const okToReplace = () => !(plan.pts.length > 1 && !tourSame(tourOf()) && !confirm("This tour isn't saved. Start a new one anyway?"));
  const START_KM = 30;
  // Starts the search box knows itself: the top of each lift (data/ski-lifts.json draws every lift from its bottom to
  // its top) and the Skiing layer's parking lots, within 30 km of the line.
  let liftTops = [], liftTopsLoad = null;
  const loadStarts = () => (liftTopsLoad = liftTopsLoad || fetch("data/ski-lifts.json?v=4230").then((x) => (x.ok ? x.json() : null)).then((d) => {
    const rs = (d && d.resorts) || {};
    liftTops = ((d && d.lifts) || []).filter((l) => l.n && l.g && l.g.length > 1 && l.k !== "magic_carpet")
      .map((l) => { const z = l.g[l.g.length - 1], rn = rs[l.r] && rs[l.r].name; return { name: l.n, sub: rn ? `Lift top, ${rn}` : "Lift top", lat: z[0], lon: z[1], ic: "🚡" }; });
  }).catch(() => { liftTopsLoad = null; }));
  function startHits(q, c) {
    const w = plain(q);
    if (!w) return [];
    const park = ((ski && ski.parking) || []).filter((h) => h.name).map((h) => ({ name: h.name, sub: "Parking", lat: h.lat, lon: h.lon }));
    return [...liftTops, ...park].filter((h) => plain(h.name).includes(w))
      .map((h) => ({ ...h, d: map.distance(c, [h.lat, h.lon]) })).filter((h) => h.d <= START_KM * 1000)
      .sort((a, b) => a.d - b.d).slice(0, 5);
  }
  // Tap the map where you start: Plan a tour opens empty and the next tap is the start.
  function startPick(s) {
    if (!riskHas()) { riskThen(() => startPick(s)); return; }   // the tour agreement first (B4): Go's "Where do you start?"
    if (plan.on) setPlanning(false);   // the tour that was being planned is kept first (✓ Done)
    snap();
    s.prev = planKey();
    plan.pts = []; plan.path = null; plan.fail = ""; plan.safe = false; store.set("skiSafe", false); setTour(null);
    planChanged();
    plan.startFor = s;
    setPlanning(true);
    renderPlan();
  }
  // The start ll, then the line from where it's skied (as Add to tour puts it in). The tour is kept and its card shows,
  // with its own Go.
  function startFrom(s, ll) {
    if (!riskHas()) return Promise.resolve(riskThen(() => startFrom(s, ll)));   // the tour agreement first (B4)
    if (plan.on && plan.pts.length > 1) setPlanning(false);   // the tour that was being planned is kept first (✓ Done)
    plan.startFor = null;
    snap();
    const was = plan.hist.length;
    plan.pts = [[+ll[0].toFixed(6), +ll[1].toFixed(6)]]; plan.path = null; plan.fail = ""; plan.show = true;
    plan.safe = false; store.set("skiSafe", false); setTour(null);
    plan.seeding = s.title; plan.fromStart = true;
    if (!plan.on) setPlanning(true);
    renderPlan();
    const up = s.r.type === "tour" && !s.r.area;   // a tour goes in from its start, as on its card (planFromSelected)
    return planRouteLine(s.r, s.group, s.title, up).finally(() => {
      plan.seeding = ""; plan.fromStart = false;
      // The line couldn't go in (its heights didn't load): the tour from before comes back, not a lone start.
      const ok = plan.pts.length > 1;
      if (!ok && plan.hist.length === was) { const own = plan.hist.pop(); histTour.pop(); plan.pts = JSON.parse(s.prev || own); planChanged(); }
      if (plan.on) setPlanning(false);
      renderPlan();
      if (ok) window.tfToast && window.tfToast(`${s.title} is in your tour after your start. Tap Go on your tour to follow it.`);
    });
  }
  // The tour picked on its card (from Ask's list, Touring or the map) is where a plan starts (alex 2026-11-10: "when i
  // ask something and I select a plan, i want to be able to add point after but keep the line that i selected"): with
  // no tour of your own yet, Plan a tour puts that line in first, from its start to its top as the card pins it, and
  // each tap goes on from its end. Undo takes the taps back off, then the line.
  function planFromSelected() {
    const r = selected;
    if (!r || r.lat != null || r.src === "plan" || !r.lines || !r.lines.length || plan.pts.length > 1) return false;
    if (plan.pts.length) { snap(); plan.pts = []; }   // a lone point: the line is the start instead
    const group = selGroup && selGroup[0] === r ? selGroup : [r], up = r.type === "tour" && !r.area;
    plan.seeding = nameOf(r) || "This tour";
    setPlanning(true);
    planRouteLine(r, group, plan.seeding, up).finally(() => { plan.seeding = ""; renderPlan(); });
    return true;
  }
  function setPlanning(on) {
    if (plan.on === on) return;
    if (on && !riskHas()) { riskThen(() => setPlanning(true)); return; }   // the tour agreement first (B4): every way into planning ends here
    plan.on = on;
    plan.offer = null;
    if (!on) plan.startFor = null;
    // A new tour (no way drawn yet) starts with the Less exposed way off; people turn it on for each tour (alex 2026-11-06,
    // "fix all those" in the liability review, replacing the 2026-11-05 "on by default" rule).
    if (on && plan.pts.length < 2 && plan.safe) { plan.safe = false; store.set("skiSafe", false); }
    if (on) plan.show = true;   // just planned: it stays on the map until Hide from map (or the app is opened again)
    // The map's layers stay as they are while planning (alex 2026-11-04: "dont put the slope angle layer by default when
    // you plan a tour"); Slope angle is in Layers for whoever wants it.
    map.getContainer().classList.toggle("sk-planning", on);
    if (on && map.getZoom() < 12) map.setZoom(13);
    if (!on) keepTour(true);   // ✓ Done: the tour is saved, no extra Save tap
    // After the tap's own click reaches the panel (which raises a lowered sheet).
    if (window.tfSnapTo) setTimeout(() => window.tfSnapTo(on ? "peek" : plan.pts.length > 1 ? "half" : "peek"), 0);
    drawPlan(); renderPlan();
    if (plan.safe && plan.pts.length > 1 && !safePath() && !plan.wait) planChanged();   // points from another device, or from before 🛡 was on
    if (!on && selected && selected.src === "plan" && window.tfPanelScrollTo) window.tfPanelScrollTo($("skPlan"));
    window.dispatchEvent(new CustomEvent("tf:ski-plan", { detail: { on } }));   // cabin-trip.js: a way in drawn by hand
  }
  // ---------- this spot: a tap on the map away from everything ----------
  // alex 2026-10-27: "click anywhere on the map and see information about that terrain, avalanche risk, slope angle,
  // last snow". The ground there (slope, the way it faces, height, steep slopes above, gullies) from the same terrain
  // tiles as the slope shading; the avalanche forecast for that band and area; new snow, wind and warming from
  // Open-Meteo at that height (one ask per tap, kept 30 min for the same spot); the closest route, hut and snow
  // station. Pins and lines keep their own cards (their taps stop before the map).
  const spotLayer = L.layerGroup();
  let spotSeq = 0, spot = null;
  const SPOT_RING = 60;   // m: the steepest ground this close is shown too (the terrain tiles are ~15 m a pixel)
  const ASPECT_NAME = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
  const slopeCol = (deg) => { let c = "var(--chip)"; for (const b of SLOPE) if (deg >= b[0]) c = b[2]; return c; };
  function closeSpot() {
    spotSeq++; spot = null;
    $("skSpot").hidden = true;
    spotLayer.clearLayers();
    if (map.hasLayer(spotLayer)) map.removeLayer(spotLayer);
  }
  async function spotGround(lat, lon) {
    const dLat = SPOT_RING / 111320, dLon = dLat / Math.cos((lat * Math.PI) / 180);
    const pts = [{ lat, lon }];
    for (let a = 0; a < 8; a++) pts.push({ lat: lat + Math.cos((a * Math.PI) / 4) * dLat, lon: lon + Math.sin((a * Math.PI) / 4) * dLon });
    await T.heights(pts, 0, demSpot);
    const p = pts[0], steep = pts.reduce((b, x) => (x.slope > b.slope ? x : b), p);
    const c = [{ lat, lon, e: p.e, d: 0 }];
    const oh = await T.overhead(c, 0, demSpot).catch(() => null);
    // The lowest ground on the height picture already read here (about 3 km across): clouds can only be below the spot down to there.
    const n = 2 ** 13, sn = Math.sin((lat * Math.PI) / 180), E = await demSpot(13, Math.floor(((lon + 180) / 360) * n), Math.floor((0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * n)).catch(() => null);
    const low = E ? Math.max(0, E.reduce((a, b) => Math.min(a, b), p.e)) : p.e;
    return { e: p.e, low, slope: p.slope, asp: p.asp, max: steep.slope, above: oh ? c[0].above : null, trap: oh ? c[0].trap : null };
  }
  // The ground in avalanche terms, and an ATES-style class for this one spot (an estimate from the terrain only).
  function spotTerrain(g) {
    const s = g.slope, why = [];
    const c = s >= 35 || (g.above && g.trap) ? 3 : s >= 30 || g.max >= 30 || g.above || g.trap ? 2 : 1;
    // (The angle itself is in the box above: never twice, alex's recording 2026-12-29.)
    if (s < 5) why.push(["info", "Flat on the terrain map: avalanches rarely start on ground this gentle. That says nothing about the slopes around it."]);
    else if (s < 25) why.push(["info", "Gentle slope. Most slab avalanches start on slopes of 30° or more. That says nothing about the slopes around it."]);
    else if (s < 30) why.push(["", "Low-angle avalanche terrain. It can slide when the snow is unstable."]);
    else if (s <= 45) why.push(["hi", "Prime avalanche angle (30° to 45°, where most slab avalanches start)."]);
    else why.push(["hi", "Very steep. Sluffs run often and a fall here is serious."]);
    if (g.max >= 30 && g.max - s >= 4) why.push([g.max >= 35 ? "hi" : "", `Steeper ground close by: up to ${Math.round(g.max)}° within ${IMP() ? window.tfUnits.dist(SPOT_RING) : `${SPOT_RING} m`}.`]);
    // What's above the spot and terrain traps aren't shown (alex 2026-11-11: "Don't show the terrain traps and what is
    // above you because the data is not accurate enough"). They still never let the class read lower; when they're what
    // raised it, the card only says it comes from the ground around the spot.
    if (c > (s >= 35 ? 3 : s >= 30 || g.max >= 30 ? 2 : 1)) why.push(["", "The class also counts the shape of the ground around this spot on the terrain map (an estimate)."]);
    return { c, ...T.CLASSES[c], why };
  }
  // The slope chip in the map's own look: the band's colour, with the problem stripes over it where the map has them.
  const chipStyle = (r, hit) => `background-color:${DANGER[r].color};${hit ? `background-image:${STRIPES(r)};` : ""}color:${r >= 4 ? "#fff" : "#1a1a1a"}${hit ? `;text-shadow:0 0 3px ${r >= 4 ? "#000" : "#fff"},0 0 2px ${r >= 4 ? "#000" : "#fff"}` : ""}`;
  // The first line of a tapped slope that the map stripes (alex 2026-11-26: "Striped because: storm slab on this
  // direction"): Avalanche Canada's own problem names for this slope's band and direction, on the day shown. Exactly
  // the map's test (rating, 25°+, the band's problem directions); nothing when the slope isn't striped.
  function spotStripeHtml(lat, lon, g) {
    const data = example ? exampleData() : avy;
    const a = data ? areaAt(lat, lon) : null, f = a && a.forecast;
    if (!f || fcExpired(f) || g.slope < 25) return "";
    const d = dayOf(f), band = bandOf(g.e, a.bands), r = (d && d[band]) || 0;
    if (!r || !(a.mask[band] & (1 << g.asp))) return "";
    const asp = ASPECTS[g.asp], names = [...new Set((f.problems || []).filter((p) => (p.elevations || []).includes(band) && (p.aspects || []).includes(asp)).map((p) => p.type).filter(Boolean))];
    if (!names.length) return "";
    return `<p class="sk-stripe"><span class="av-chip" style="${chipStyle(r, true)}">Striped</span> <span>because:</span> <b>${esc(names.join(", "))}</b> <span>(${esc(avyWhose(f))} ${names.length > 1 ? "problems" : "problem"} for this slope's direction and band)</span></p>`;
  }
  function spotAvyHtml(lat, lon, g, cls) {
    const data = example ? exampleData() : avy;
    const site = avySite(lat, lon), link = siteLink(site);
    if (!data) return `<h4>Avalanche danger</h4><p class="sk-note">${avyErr ? (/^HTTP/.test(avyErr) ? `The avalanche forecast isn't on the site yet. ${link}` : `Couldn't load the avalanche forecast. Check your signal. ${link}`) : "Loading the avalanche forecast…"}</p>`;
    const a = areaAt(lat, lon), f = a && a.forecast, bands = a ? a.bands : DEFAULT_BANDS, band = bandOf(g.e, bands);
    const bandN = BANDS.find((x) => x[0] === band)[1];
    const where = `${bandN} here (${band === "alp" ? `above ~${fmtM(bands.hi)}` : band === "tln" ? `~${fmtM(bands.lo)} to ${fmtM(bands.hi)}` : `below ~${fmtM(bands.lo)}`})`;
    let html = `<h4>Avalanche danger${f ? `: ${esc(f.title || a.name)}` : ""}</h4>`;
    if (example) html += `<div class="av-warn">EXAMPLE, not a real forecast.</div>`;
    else html += staleWarn(f, site);
    const expired = fcExpired(f);
    if (!f || !f.days || !f.days.length || expired) return html + `${!a && site === AVY_SITE.jp ? "" : `<p class="sk-note"><span>${where}.</span> <span>Band heights are an estimate.</span></p>`}<p>${site === AVY_SITE.jp ? jpNone(a, lat, lon) : a ? `<span>No avalanche forecast here right now${expired ? " (the last one has expired)" : ""}.</span> <span>${site.season}</span> ${link}` : `${NO_AREA} ${link}`}</p>${jpAlerts(lat, lon)}${localHtml(a, lat, lon)}`;
    const d = dayOf(f), r = (d && d[band]) || 0;
    // Each fact once (alex's recording 2026-12-29: the band's rating, the slope and the terrain class each showed twice):
    // the rating is in the days' row below, the slope and class in the boxes above, the stripes' reason at the top.
    // The light: this band's rating, or on Challenging or Complex ground the day's highest (chartOf).
    const cd = r ? chartOf({ r, band, all: T.dangerIn(d, bands, g.e, g.e).all }, cls.c) : null, li = cd && !noLight(a) ? T.light(cd.r, cls.c) : -1;
    // A bulletin without the day shown on the map (it starts on another day): said, never another day's rating.
    if (!d) html += `<p>This bulletin has no rating for ${esc(weekday(dayDate))}.</p>`;
    const when = d && d.date && d.date !== fcDay(f) ? `on ${d.label || d.date}` : "today";   // the day shown may be tomorrow
    // This band without a level that day: Avalanche Canada's word for it (Early season, No rating...).
    const noneIn = (b) => `<span>No danger rating ${inBand(b)} ${esc(when)}</span> (<span>${esc(noWord(d, b))}</span>).`;
    if (d && !r) html += `<p>${noneIn(band)}</p>`;
    // Band heights are an estimate: near an edge, the next band's rating may be the one that applies here, or that band
    // may have none (Early season) where this one has one.
    const edge = d && (band === "btl" ? [["lo", "tln"]] : band === "alp" ? [["hi", "tln"]] : [["lo", "btl"], ["hi", "alp"]]).find(([k]) => Math.abs(g.e - bands[k]) < 150);
    if (edge) {
      const nb = edge[1], nr = d[nb] || 0;
      if (nr !== r) html += `<div class="sk-warn"><b>⚠ Near a band edge:</b> ${bandName(band)} and ${bandName(nb)} meet at about ${fmtM(bands[edge[0]])} here. That height is an estimate, so this spot may be in either band. ${nr ? `The ${bandName(nb)} rating ${esc(when)} is ${esc(DANGER[nr].label)}.` : noneIn(nb)}</div>`;
    }
    if (li >= 0) {
      const L0 = T.LIGHTS[li];
      html += `<div class="sk-check" style="--c:${L0.color}"><b>${L0.label}</b><span><span>${esc(d.label || d.date || "")}</span>: ${cd.lifted ? `<span>${esc(DANGER[cd.r].label.replace(/^\d /, ""))} ${inBand(cd.band)}</span> × <span>this terrain</span>` : `<span>the rating below × this terrain</span>`}</span></div>${cd.lifted ? `<p class="sk-note">${liftNote(cd, true)}</p>` : ""}`;
    }
    html += `<p class="sk-note"><span>${where}.</span> <span>Band heights are an estimate.</span></p>
      <div class="sk-spotdays">${f.days.map((x) => { const v = x[band] || 0; return `<div><span>${esc((x.label || x.date || "").slice(0, 3))}</span><span class="av-chip" style="background:${DANGER[v].color};color:${v >= 4 ? "#fff" : "#1a1a1a"}">${esc(bandLabel(x, band))}</span></div>`; }).join("")}</div>`;
    const asp = ASPECTS[g.asp], probs = (f.problems || []).filter((p) => probAsp(p, band).length);
    // Gentle ground (under 20°): said once above the problems, not again on each one (two problems printed it twice
    // on one screen, the phone test's doubles check, 2026-12-14 bulletin).
    if (probs.length && g.slope < 20) html += `<p class="sk-note">Gentle ground here, but the problems below can be on the slopes around it.</p>`;
    // The slope's aspect and band are named on the first problem on this slope only; the next ones say "On this slope"
    // (two problems printed "On this slope: east-facing at treeline" twice, phone test round 5 in French, 2026-12-18).
    const seenNotes = new Set();
    let slopeSaid = false;
    if (probs.length) html += probs.map((p) => {
      const on = g.slope >= 20 && probAsp(p, band).includes(asp), first = on && !slopeSaid;
      if (on) slopeSaid = true;
      return `<div class="av-prob${on ? "" : " off"}">${rose(p)}<div><b>${esc(p.type)}</b>${g.slope < 20 ? "" : `<p>${on ? (first ? `<b>On this slope:</b> ${esc(ASPECT_NAME[g.asp])}-facing ${inBand(band)}` : `<b>On this slope</b>`) : `On other aspects (${esc(probAsp(p, band).map(aspUp).join(" "))}), not this ${esc(ASPECT_NAME[g.asp])}-facing slope`}</p>`}<p>${p.likelihood ? "Likelihood: " + esc(likely(p.likelihood)) : ""}${p.size ? ` · size ${esc(p.size)}` : ""}</p>${on ? probNotes(p, seenNotes) : ""}</div></div>`;
    }).join("");
    else if ((f.problems || []).length) html += `<p class="sk-note">None of this bulletin's avalanche problems are ${inBand(band)}.</p>`;
    else if (r && !janF(f)) html += `<p class="sk-note">This bulletin lists no avalanche problems.</p>`;
    if (f.highlights) html += `<p><strong>${esc(f.highlights)}</strong></p>`;
    html += jpAlerts(lat, lon) + adviceHtml(f) + localHtml(a, lat, lon);
    return html + `${janNote(f)}${example ? "" : `<p class="sk-note">${issuedHtml(f)}</p>`}<p><a href="${esc(f.url || site.url)}" target="_blank" rel="noopener">Full ${/^jan-/.test(f.id || "") ? "bulletin" : "forecast"} on ${site.host}</a></p>`;
  }
  // Snow that fell (last 24 h, 3 days, week) and snow coming (next 24 h, 3 days, week) at the spot's height, each box
  // tinted with the New snow / Snow forecast map colours, then the weather day by day: the last 7 days and the next 7.
  function spotSnowHtml(w, g) {
    const aw = avyWeather(w, g.e), h = w.hourly, dd = w.daily;
    if (!aw) return `<h4>Snow and weather</h4>${wxHtml(w, null)}`;
    let i0 = h.time.findIndex((t) => t > w.current.time) - 1;
    if (i0 < 0) i0 = h.time.length - 1;
    const sum = (arr, a, b) => { let t = 0; for (let i = Math.max(0, a); i <= Math.min(arr.length - 1, b); i++) t += arr[i] || 0; return t; };
    const past = [aw.snow24, aw.snow72, sum(h.snowfall, i0 - 167, i0)], ahead = (b) => (i0 + b > h.time.length - 1 ? null : sum(h.snowfall, i0 + 1, i0 + b)), next = [24, 72, 168].map(ahead);   // null: a kept forecast stops before then, never a part of it
    const n = (v) => (v == null ? "–" : v >= 0.5 ? uCm(v) : "0");
    const tint = (v) => { const c = snowColor(v); return c ? ` style="--c:rgb(${c.map(Math.round).join(",")})"` : ""; };   // the map's own colour, with dark numbers on it (.sk-tint)
    const box = (v, label) => { const c = tint(v); return `<div${c ? ` class="sk-tint"${c}` : ""}><b>${n(v)}</b><span>${label}</span></div>`; };
    const LBL = ["24 h", "3 days", "7 days"];
    const wind = h.wind_speed_10m[i0], wdir = COMPASS[Math.round((h.wind_direction_10m[i0] || 0) / 45) % 8];
    let html = `<h4>Snow at ${fmtM(g.e)}</h4>${wxKeptHtml(w)}
      <p class="sk-snowlbl">❄ Fell in the last</p><div class="sk-stats sk-stats3">${past.map((v, k) => box(v, LBL[k])).join("")}</div>
      <p class="sk-snowlbl">🌨 Forecast, next</p><div class="sk-stats sk-stats3">${next.map((v, k) => box(v, LBL[k])).join("")}</div>
`;
    // Weather facts only (alex 2026-12-18, wording sweep): no "Wind loaded: wind slabs may have formed" on a slope from our
    // own weather guess. Avalanche problems and their aspects come only from the avalanche forecast.
    // Day by day: snow, rain, high / low and wind, the 7 days before today and today plus the 6 after.
    let t0 = dd.time.indexOf(new Date().toLocaleDateString("en-CA", { timeZone: w.timezone }));
    if (t0 < 0) t0 = 7;
    // Visibility (alex 2026-12-28), on the coming days only: filled in by spotVis when the clouds are in.
    const vis = !wxKept(w) && window.tfClouds && window.tfClouds.days;
    const strip = (title, a, b) => {
      const idx = [];
      for (let i = Math.max(0, a); i < Math.min(dd.time.length, b); i++) idx.push(i);
      if (!idx.length) return "";
      const day = (i) => (i === t0 ? "Today" : i === t0 - 1 ? "Yest." : new Date(dd.time[i] + "T12:00").toLocaleDateString("en-CA", { weekday: "short" }));
      const rain = (i) => (dd.precipitation_sum[i] || 0) - (dd.snowfall_sum[i] || 0) / 0.7;   // Open-Meteo counts 0.7 cm of snow for each mm of water
      const row = (head, f) => `<tr><th>${head}</th>${idx.map((i) => `<td>${f(i)}</td>`).join("")}</tr>`;
      return `<h5>${title}</h5><div class="sk-daysx"><table class="sk-days">
        ${row("", (i) => `<b>${day(i)}</b><br>${wic(dd.weather_code[i])}`)}
        ${row("Snow", (i) => { const v = dd.snowfall_sum[i] || 0, c = tint(v); return v >= 0.5 ? `<b class="sk-dsnow${c ? " sk-tint" : ""}"${c}>${uSnowN(v)}</b>` : "–"; })}
        ${row("Rain", (i) => (rain(i) >= 1 ? `${uRainN(rain(i))}` : "–"))}
        ${row("High", (i) => deg(dd.temperature_2m_max[i]))}
        ${row("Low", (i) => deg(dd.temperature_2m_min[i]))}
        ${row("Wind", (i) => `${uSpdN(dd.wind_speed_10m_max[i] || 0)}<br><small>${COMPASS[Math.round((dd.wind_direction_10m_dominant[i] || 0) / 45) % 8]}</small>`)}
        ${vis && a === t0 ? row("Visibility", (i) => `<span class="sk-dvis" data-vis="${esc(dd.time[i])}">…</span>`) : ""}
      </table></div>${vis && a === t0 ? `<div id="skVisNote" hidden></div>` : ""}`;
    };
    html += `<h4>Weather at ${fmtM(g.e)}</h4>
      <p>Now <b>${wic(w.current.weather_code ?? dd.weather_code[t0])} ${uC(w.current.temperature_2m)}</b> · wind ${uKmh(wind || 0)} from the ${wdir}${w.readAt && !(w.check && w.check.saved) && window.tfAsOf ? ` <small class="now-src">Open-Meteo, ${esc(window.tfAsOf(w.readAt))}</small>` : ""}</p>
      ${strip(dd.time.length >= t0 + 7 ? "Next 7 days" : `Next ${dd.time.length - t0} days`, t0, t0 + 7)}${strip("Last 7 days", t0 - 7, t0)}
      <p class="sk-note">${IMP() ? "Snow and rain in inches, wind in mph" : "Snow in cm, rain in mm, wind in km/h"} (strongest of the day, and where it comes from). Weather through <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> and the models named below, at this spot's height. Snow and rain split by Environment Canada's snow level where it has one, else by the freezing level.</p>${window.tfWx ? window.tfWx.noteHtml(w, { cls: "sk-note", noSaved: true, ahead: true }) : ""}`;
    if (!wxKept(w)) html += `<h5>Avalanche weather</h5>${signsHtml(aw, g.e, { noSnow: true })}`;
    return html;
  }
  // The visibility row of the Next 7 days table: poor, fair or good for each day from the clouds at this height (clouds.js
  // days). Nothing to show (no signal, the service busy): the row goes, never a guess.
  function spotVis(p, live, e) {
    const cells = () => [...document.querySelectorAll("#skSpotSnow [data-vis]")];
    if (!p || !cells().length) return;
    // Each picture, its word, and where the clouds are against this spot's height (alex 2026-12-28: "consider the cloud
    // elevation too", "Clarify it beside the icon explanation").
    const H = `<span class="sk-nb">${fmtM(e)}</span>`, VIS = {
      in: ["Poor", `<span>clouds at</span> ${H}`], part: ["Fair", "<span>in and out of clouds, or snow or rain</span>"],
      over: ["Fair", `<span>clouds above</span> ${H}<span>, flat light</span>`], below: ["Good", `<span>clouds below</span> ${H}`], clear: ["Good", "<span>mostly clear</span>"] };
    const pic = (k, z) => (window.tfLineName ? window.tfLineName("vis" + k, z) : "");
    const drop = () => { if (live()) cells().slice(0, 1).forEach((c) => c.closest("tr").remove()); };
    p.then((v) => {
      if (!live()) return;
      const sky = v.sky || {}, got = cells().map((c) => sky[c.dataset.vis]);
      if (!got.some((k) => VIS[k])) return drop();
      cells().forEach((c) => { const k = sky[c.dataset.vis]; c.innerHTML = VIS[k] ? `${pic(k, 22)}<span>${VIS[k][0]}</span>` : "–"; });
      const n = $("skVisNote"), at = window.tfAsOf ? window.tfAsOf(v.at) : "";
      if (!n) return;
      n.innerHTML = `<div class="sk-viskey">${Object.keys(VIS).filter((k) => got.includes(k)).map((k) => `<div>${pic(k, 26)}<span><b>${VIS[k][0]}</b>${VIS[k][1]}</span></div>`).join("")}</div>
        <p class="sk-note"><span>Visibility: an estimate for 8 am to 4 pm, up to 5 days ahead, from forecast cloud elevations</span> <span>(Open-Meteo${at ? `, read ${esc(at)}` : ""}).</span></p>`;
      n.hidden = false;
    }, drop);
  }
  // The closest route on the map (within 3 km), hut (within 10 km) and snow station (within 30 km).
  function spotNearHtml(lat, lon) {
    const out = [], here = L.latLng(lat, lon), box = here.toBounds(6000);
    if (ski) {
      let best = null, bestKm = 3;
      for (const r of ski.routes || []) {
        if (!typeOn(r.type) || !r.bounds || !r.bounds.intersects(box)) continue;
        for (const line of r.lines) for (let i = 0; i < line.length; i += 3) {
          const km = map.distance(line[i], here) / 1000;
          if (km < bestKm) { bestKm = km; best = r; }
        }
      }
      if (best) out.push(`<dt>Route</dt><dd><a href="#" class="sk-go" data-rid="${esc(best.id)}">${esc(nameOf(best) || (TYPES[best.type] || TYPES.other).label)}</a> <span class="sk-note">${bestKm < 0.05 ? "here" : uKm(bestKm)}</span></dd>`);
      const hut = (ski.huts || []).map((x) => ({ x, km: map.distance([x.lat, x.lon], here) / 1000 })).filter((x) => x.km <= 10).sort((a, b) => a.km - b.km)[0];
      if (hut) out.push(`<dt>Hut</dt><dd><a href="#" class="sk-go" data-hid="${esc(hut.x.id)}">${esc(hut.x.name || "Hut")}</a> <span class="sk-note">${uKm(hut.km)}</span></dd>`);
    }
    const st = nearSnow(lat, lon)[0];
    if (st) out.push(`<dt>Snow station</dt><dd><a href="#" class="sk-go" data-st="${esc(st.st.id)}">${esc(st.st.name)}</a> <span class="sk-note">${uKm(st.km, 0)}, ${fmtM(st.st.ele)}</span>${st.st.sd != null ? `<br>Snow <b>${cm(st.st.sd)}</b> · 24 h ${plus(st.st.sd24)} · 3 days ${plus(st.st.sd72)}` : ""}</dd>`);
    return out.length ? `<h4>Nearby</h4><dl>${out.join("")}</dl>` : "";
  }
  // Skiing's cards (This spot, a route's card, Avalanche) as line drawings too, like the map's sheet (index.html): an
  // emoji at the start of a line ("❄ 12 cm of snow up high", "💨 Windy") becomes its drawing (line-icons.js; Skiing
  // review 2026-12-01). Run again when a card changes.
  setTimeout(() => {
    if (!window.tfLineify) return;
    const roots = ["skSpot", "skDetail", "avCard"].map($).filter(Boolean);
    const watch = () => roots.forEach((r) => mo.observe(r, { childList: true, subtree: true, characterData: true }));
    // Only the cards that changed, and the observer off while they're redrawn as drawings (no loop).
    const mo = new MutationObserver((recs) => { const ch = new Set(); for (const m of recs) { const r = roots.find((x) => x.contains(m.target)); if (r) ch.add(r); }
      mo.disconnect(); ch.forEach((r) => window.tfLineify(r)); watch(); });
    roots.forEach((r) => window.tfLineify(r)); watch();
  }, 0);
  // Phones: the sheet up to half. The camera stays where it is (alex 2026-10-27: a tap that zoomed the 3D map out was
  // unwelcome); only on the flat map, a spot the sheet now covers slides up above it, at the same zoom.
  const spotInView = (lat, lon) => cardInView($("skSpot"), lat, lon);
  // Phones: the sheet up to half with the card at its top, and the tapped point slid clear of the sheet (flat map only).
  function cardInView(el, lat, lon) {
    if (!el || el.hidden) return;
    if (!PHONE_UI()) { if (window.tfPanelScrollTo) window.tfPanelScrollTo(el); return; }
    if (window.tfSnapTo) { const p = document.querySelector(".panel"); if (!p || p.classList.contains("sheet-peek")) window.tfSnapTo("half"); }   // only grows the sheet
    setTimeout(() => {
      // (the card can draw again meanwhile, a club's once its closures come in: the same card, found again by its id)
      if (!el.isConnected && el.id && document.getElementById(el.id)) el = document.getElementById(el.id);
      if (window.tfPanelScrollTo) window.tfPanelScrollTo(el);
      const panel = document.querySelector(".panel"), box = map.getContainer().getBoundingClientRect();
      if (lat == null || !panel || map.getContainer().closest(".is3d")) return;   // 3D: the class is on the map's wrapper
      const top = panel.getBoundingClientRect().top, y = box.top + map.latLngToContainerPoint([lat, lon]).y;
      if (y < top - 40) return;
      map.panBy([0, y - (box.top + (top - box.top) * 0.6)]);
    }, 320);
  }
  window.tfSkiSpot = (lat, lon) => { unselect(); showSpot(lat, lon); };   // a shared spot (ski-points.js #pin=)
  const shutHere = (lat, lon) => (window.tfUphill && window.tfUphill.spotSlot ? window.tfUphill.spotSlot(lat, lon) : "");   // a resort's closed area here leads the card
  async function showSpot(lat, lon) {
    const seq = ++spotSeq, el = $("skSpot");
    const ground = spotGround(lat, lon);   // asked first: drawing the card takes up to half a second on a phone
    ground.catch(() => {});
    spot = { lat, lon, g: null, cls: null };
    spotLayer.clearLayers();
    spotLayer.addLayer(L.circleMarker([lat, lon], { radius: 9, color: "#fff", weight: 3, fillColor: "#e8590c", fillOpacity: 1, interactive: false }));
    if (!map.hasLayer(spotLayer)) spotLayer.addTo(map);
    el.hidden = false;
    el.innerHTML = `<div><button type="button" class="sk-x" data-back-close aria-label="Close">✕</button>${window.tfShareBtn ? window.tfShareBtn(lat, lon, { sport: "ski" }) : ""}<h3>📍 This spot</h3></div>
      <p class="sk-hint">${lat.toFixed(4)}, ${lon.toFixed(4)}</p>
      <div id="skSpotZone"></div><div id="skSpotShut">${shutHere(lat, lon)}</div><div class="sk-acts sk-spotplan"><button type="button" class="sk-act" data-act="plan">✎ Plan a tour from here</button><button type="button" class="sk-act sk-lxact" data-act="safe">Less exposed way here</button>${shown.has("slope") ? "" : `<button type="button" class="sk-act" data-act="slope">Show slope angles</button>`}</div><div id="skSpotWhy"></div><div id="skSpotGlac"></div><div id="skSpotGround"><p class="sk-note">Reading the terrain…</p></div><div id="skSpotAvy"></div><div id="skSpotSnow"></div><div id="skSpotNear"></div><div id="skSpotMin"></div>${inJapan(lat, lon) ? "" : `<div class="sk-sec rr-box" id="skSpotRep" hidden></div>`}`;
    el.querySelector(".sk-x").addEventListener("click", closeSpot);
    // sled-zones.js leads the card with the closure, park or watershed rules here (closed means closed; hunt 2026-12-17 N1)
    window.dispatchEvent(new CustomEvent("tf:ski-spot", { detail: { lat, lon } }));
    el.querySelector("[data-act=plan]").addEventListener("click", () => riskThen(() => { closeSpot(); putAway(); setPlanning(true); planAdd(L.latLng(lat, lon)); }));   // (B4: Cancel leaves the card open)
    el.querySelector("[data-act=safe]").addEventListener("click", () => { closeSpot(); if (plan.on) setPlanning(false); safeTo(lat, lon); });
    const sb = el.querySelector("[data-act=slope]");
    if (sb) sb.addEventListener("click", () => { shown.add("slope"); const off = oneGround("slope"); applySwitches(); if (off.includes("avy")) refreshAvy(); sb.remove(); });
    spotInView(lat, lon);
    const live = () => seq === spotSeq;
    const fill = (id, html) => { if (live() && $(id)) $(id).innerHTML = html; };
    if (!avy && !example) loadAvy();
    if (!snow && !snowErr) loadSnow();
    // Rapid taps around the map ask Open-Meteo once, for the spot they stop on.
    const still = new Promise((ok) => setTimeout(ok, 400));
    // On a glacier (glaciers.js, guarded: it loads with Skiing's extras): its line as soon as its square is in.
    const gl = window.tfGlaciers;
    // With the terrain facts under it (which wait up to 1.2 s for it, as native 3D's card does): it came a second later
    // and pushed the card down (alex's recording 2026-12-29).
    const glacIn = gl && gl.ensure ? gl.ensure(lat, lon).then(() => gl.spotHtml(lat, lon), () => "") : Promise.resolve("");
    const glacWait = Promise.race([glacIn, new Promise((ok) => setTimeout(ok, 1200))]);   // (from the tap, beside the terrain's own read)
    // Crevasses and avalanches seen here by skiers and riders, and the form to report one (road-reports.js, set "hazard";
    // alex 2026-12-16). Canada only: the reports' table takes Canada, and Japan has its own avalanche network.
    const rep = $("skSpotRep");
    // (an older cached road-reports.js has no "hazard" kinds: it would offer road kinds here, so nothing shows then)
    if (rep) loadJs("road-reports").then(() => { const R = window.tfRoadReports; if (R && R.fill && R.KINDS && R.KINDS.crevasse && live() && rep.isConnected) R.fill(rep, { lat, lon, set: "hazard", isCurrent: live }); }).catch(() => {});
    let g;
    try { g = await ground; } catch { glacIn.then((h) => fill("skSpotGlac", h)); fill("skSpotGround", `<p class="sk-note">Couldn't read the terrain here (no connection?).</p>`); return; }
    // The weather is asked for as soon as the height is known, beside the rest of the card (it waited for the glacier line, the
    // riders' reports and 0.4 s more, one after the other: the snow came after 3.3 s, 2027-01-01). Shown under the terrain facts.
    still.then(() => {
      if (!live()) return null;
      const visP = window.tfClouds && window.tfClouds.days ? window.tfClouds.days(lat, lon, g.e, g.low) : null;   // asked with the weather, never holding it up
      if (visP) visP.catch(() => {});
      const show = (w) => glacWait.then(() => fill("skSpotSnow", spotSnowHtml(w, g)));
      const wxIn = () => weather(lat, lon, g.e, true, show).then(async (w) => {
        await show(w);
        spotVis(visP, live, g.e);
        wxLate(w, () => { if (live()) wxIn(); });
      });
      return wxIn().catch(() => fill("skSpotSnow", `<p class="sk-note">Couldn't load the weather here. Check your connection and try again.</p>`));
    });
    fill("skSpotSnow", `<p class="sk-note">Loading snow and weather…</p>`);
    await glacWait;
    if (!live()) return;
    glacIn.then((h) => fill("skSpotGlac", h));
    const cls = spotTerrain(g);
    Object.assign(spot, { g, cls });
    const flat = g.slope < 5;
    const shb = el.querySelector(".tf-share");   // the shared text says how high and which way it faces
    if (shb) shb.dataset.about = `${fmtM(g.e)}, ${flat ? "flat" : `faces ${ASPECTS[g.asp].toUpperCase()}, ${Math.round(g.slope)}°`}`;
    fill("skSpotGround", spotGroundHtml(g, cls));
    fillSpotAvy();
    const near = () => { if (!live()) return; fill("skSpotNear", spotNearHtml(lat, lon)); bindSpotNear(); };
    near();
    if (snow && !snow.stations.length) setTimeout(near, 1500);   // the stations file is still loading
    if (!minData) await loadMin();
    if (live()) fill("skSpotMin", `<details class="sk-fold"><summary>Avalanches reported by riders nearby</summary>${minHtml([{ lat, lon }])}</details>`);
  }
  // The spot's slope, aspect, height and terrain estimate, with what they mean (the top of This spot).
  function spotGroundHtml(g, cls) {
    const flat = g.slope < 5;
    return `<div class="sk-stats sk-spotg"><div class="sk-spotslope" style="--c:${slopeCol(g.slope)}"><b>${Math.round(g.slope)}°</b><span>slope</span></div>
        <div><b>${flat ? "flat" : aspUp(ASPECTS[g.asp])}</b><span>faces</span></div><div><b>${fmtM(g.e)}</b><span>height</span></div>
        <div class="sk-spotates" style="--c:${cls.color}" title="Estimated from the terrain map (ATES-style), not an official rating"><b>${cls.label}</b><span>terrain estimate</span></div></div>
      <ul class="sk-signs">${cls.why.map(([c, t]) => `<li class="${c}">${esc(t)}</li>`).join("")}</ul>`;
  }
  // A slope tapped in native 3D (native-avalanche.js): the same top and Avalanche danger part as This spot here, from
  // the same functions, so the native card can never say anything else. ground(lat, lon) reads the terrain once;
  // html(lat, lon, s) writes the parts for the day shown now (again after a new day is picked).
  window.tfSkiAvySpot = {
    // (the glacier's square waits at most 1.2 s: on a weak signal the card comes without its glacier line rather than late)
    ground: (lat, lon) => Promise.all([spotGround(lat, lon), window.tfGlaciers && window.tfGlaciers.ensure ? Promise.race([window.tfGlaciers.ensure(lat, lon).catch(() => null), new Promise((ok) => setTimeout(ok, 1200))]) : null]).then(([g]) => ({ g, cls: spotTerrain(g) })),
    html: (lat, lon, s) => ({ ground: (window.tfUphill && window.tfUphill.spotLines ? window.tfUphill.spotLines(lat, lon) : "") + spotStripeHtml(lat, lon, s.g) + (window.tfGlaciers && window.tfGlaciers.spotHtml ? window.tfGlaciers.spotHtml(lat, lon) : "") + spotGroundHtml(s.g, s.cls), avy: spotAvyHtml(lat, lon, s.g, s.cls) }),
  };
  // Japan's advisories and volcano levels came in (japan-snow.js): the cards that show them, again.
  window.addEventListener("tf:jp-alerts", () => { if (sport !== "ski") return; document.querySelectorAll("[data-jp-volc]").forEach((el) => { const [la, lo] = el.dataset.jpVolc.split(",").map(Number); let h = ""; try { h = window.tfJpAlerts && window.tfJpAlerts.volcano ? window.tfJpAlerts.volcano(la, lo) : ""; } catch { h = ""; } if (el.innerHTML !== h) el.innerHTML = h; }); if ($("avCard") && !$("avCard").hidden) renderForecast(); fillSpotAvy(); });
  function fillSpotAvy() {
    queueMicrotask(spawOnce);
    if (!spot || !spot.g || $("skSpot").hidden) return;
    $("skSpotAvy").innerHTML = spotAvyHtml(spot.lat, spot.lon, spot.g, spot.cls);
    const why = $("skSpotWhy"); if (why) why.innerHTML = spotStripeHtml(spot.lat, spot.lon, spot.g);
  }
  function bindSpotNear() {
    $("skSpotNear").querySelectorAll(".sk-go").forEach((a) => a.addEventListener("click", (e) => {
      e.preventDefault();
      const d = a.dataset;
      if (d.rid) { const r = (ski?.routes || []).find((x) => x.id === d.rid); if (r) select(r, true); }
      else if (d.hid) { const h = (ski?.huts || []).find((x) => x.id === d.hid); if (h) select(h, true); }
      else if (d.st) { const st = snow?.stations.find((x) => x.id === d.st); if (st) { if (!shown.has("snow")) { shown.add("snow"); applySwitches(); } showStation(st); } }
    }));
  }
  window.addEventListener("tf:sport", () => { if (!document.body.classList.contains("sport-ski") && spot) closeSpot(); });

  // Taps on routes, huts, pins, webcams and stations stop here (they open their own details), so a click that reaches
  // the map landed beside them: it closes an open route and shows what's at that spot. In 3D, map3d.js sends taps
  // that miss every line to this same click.
  let offTimer = 0;
  map.on("click", (e) => {
    if (sport !== "ski") return;
    if (plan.on) { planAdd(e.latlng); return; }
    if (document.body.classList.contains("sp-picking") || document.querySelector(".app.riding")) return;   // placing a saved point (ski-points.js), recording
    clearTimeout(offTimer);
    const ll = e.latlng;
    offTimer = setTimeout(() => { unselect(); showSpot(ll.lat, ll.lng); }, 260);   // a double-click zooms instead
  });
  map.on("dblclick", () => clearTimeout(offTimer));
  let dbl3d = null;
  window.addEventListener("tf:map3d", () => { const gl = window.trailMap3d; if (gl && gl !== dbl3d) { dbl3d = gl; gl.on("dblclick", () => clearTimeout(offTimer)); } });
  $("skPlanBtn").addEventListener("click", () => riskThen(() => { if (!plan.on && planFromSelected()) return; setPlanning(!plan.on); }));   // the tour agreement first (B4)
  $("skNewBtn").addEventListener("click", () => newTour());
  $("skToursBtn").addEventListener("click", () => showTours());
  // Save a point lives here on phones, so the map keeps the same four buttons in every sport
  $("skSaveBtn").addEventListener("click", () => { if (window.tfPoints) window.tfPoints.add(); });
  $("skRecBtn").addEventListener("click", () => {
    if (!window.tfRide) return;
    if (plan.on) setPlanning(false);
    window.tfRide.start();
  });

  // ---------- snowmobile clubs and their grooming reports ----------
  // Pins at each club's staging areas; the card lists every club with its latest grooming report when the nightly
  // job could read it (data/grooming.json), or a link to where the club posts it (often Facebook, which can't be read).
  const clubLayer = L.layerGroup();
  let clubs = null, clubLinks = [], grooming = null, clubOn = null, areaOn = null, clubOrder = "", permits = {};
  function loadClubs() {
    if (clubs) return;
    clubs = [];
    const get = (u) => fetch(u, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([get("data/snowmobile-clubs.json"), get("data/grooming.json")]).then(([c, g]) => {
      // The club list couldn't be downloaded (no signal): not kept as "no clubs", asked again on the next move or
      // Layers change (2026-12-16 hunt M2: one failed download hid the clubs card and pins until the app was reopened).
      if (!c) { clubs = null; return; }
      clubs = c.clubs || []; clubLinks = c.links || []; permits = c.permits || {}; grooming = g;
      renderSwitches(); drawClubs(); renderClubs();
    });
  }
  let clubsTry = 0;   // after a failed download (M2), asked again at most every 15 s while the map moves
  map.on("moveend", () => { if (sport === "ski" && clubs === null && shown.has("club") && Date.now() - clubsTry > 15e3) { clubsTry = Date.now(); loadClubs(); } });
  const when = (iso) => {
    if (!iso) return "";
    const t = Date.parse(iso);
    if (!t) return iso;
    // By the phone's calendar days (Skiing bug hunt 2026-12-10: 9 pm yesterday read as "today" after rounding hours).
    const a = /^\d{4}-\d\d-\d\d$/.test(iso) ? new Date(iso + "T12:00") : new Date(t), b = new Date();   // a bare date is that day here
    const d = Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 864e5);
    return d < 1 ? "today" : d === 1 ? "yesterday" : d < 45 ? `${d} days ago` : new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  };
  // What the club's card has for this staging area: never "grooming report" where the club posts none online, nor
  // "trail pass" where no pass is listed (2026-12-19 snowmobile hunt C1: Mount Sproatt and Roe Creek said both).
  const clubHas = (c, a) => {
    // (a club posting only on Facebook or Instagram has updates there, not a grooming report)
    const r = c.report || {}, social = !!r.url && /^Updates on /.test(r.label || ""), rep = !!((r.url && !social) || grooming?.reports?.[c.id]?.text);
    const pass = a && a.fee === false ? false : !!(a && a.pass != null ? a.pass : c.pass);   // (fee false: a staging area with no trail fee, the Hurley)
    const has = rep ? "grooming report" : social ? "club updates" : "";
    return has && pass ? `${has} and trail pass` : has || (pass ? "trail pass" : "the club's details");
  };
  function clubNear(lat, lon) {
    let best = null;
    for (const c of clubs || []) for (const a of c.areas || []) {
      if (a.lat == null) continue;
      const km = map.distance([lat, lon], [a.lat, a.lon]) / 1000;
      if (km <= (a.radiusKm || 25) && (!best || km < best.km)) best = { c, a, km };
    }
    return best;
  }
  function drawClubs() {
    clubLayer.clearLayers();
    if (!shown.has("club")) return;
    for (const c of clubs || []) for (const a of c.areas || []) {
      if (a.lat == null) continue;
      // The app's pin with a sled (2026-12-13, all BC clubs' paid staging areas: was a square with a snowflake emoji).
      const ll = [a.lat, a.lon], o = { title: a.name, tfSub: c.name }, on = clubOn === c && (!areaOn || areaOn === a);
      const m = window.tfPinDot ? window.tfPinDot(ll, Object.assign(o, { icon: "sled", c: CLUB.color, side: on ? 32 : 28, on }))
        : L.circleMarker(ll, Object.assign(o, { radius: 8, color: "#fff", weight: 2, fillColor: CLUB.color, fillOpacity: 1 }));   // pins-ok: only if line-icons.js failed to load
      m.bindTooltip(`${esc(a.name)} · ${esc(c.name)}`);
      m.on("click", (e) => { L.DomEvent.stopPropagation(e); if (plan.on) planAdd(e.latlng); else showClub(c, a); });
      clubLayer.addLayer(m);
    }
  }
  // The province under the map's centre, roughly (only to pick which trail permit to show; alex 2026-12-13: "Yes" to the
  // other provinces' snowmobile trail permits). Outside Canada (the US, Japan): none. Ontario and Quebec split along the
  // Ottawa River (river latitude by longitude), then the 79.5° W line; BC and Alberta along the Rockies' divide.
  const ONQC = [[-79.52, 47.0], [-79.4, 46.7], [-78.9, 46.4], [-78.7, 46.36], [-77.6, 46.18], [-76.9, 45.85], [-76.2, 45.52], [-75.7, 45.44], [-75.4, 45.58], [-74.9, 45.64], [-74.6, 45.63], [-74.38, 45.56]];
  const DIVIDE = [[49.0, -114.06], [49.63, -114.69], [50.0, -114.75], [50.5, -115.1], [51.0, -115.65], [51.4, -116.3], [52.2, -117.5], [52.9, -118.45], [53.8, -120.0]];
  const MAINE = [[-71.08, 43], [-71.08, 45.3], [-70.6, 45.6], [-70.25, 46.1], [-70.0, 46.7], [-69.23, 47.45], [-68.3, 47.36], [-67.8, 47.07], [-67.8, 45.7], [-67.45, 45.6], [-67.0, 44.8], [-67.0, 43]];
  const pLerp = (t, x, a, b) => { for (let i = 1; i < t.length; i++) if (x <= t[i][a]) { const p = t[i - 1], q = t[i]; return p[b] + (q[b] - p[b]) * (x - p[a]) / (q[a] - p[a]); } return t[t.length - 1][b]; };
  const pPoly = (lon, lat, P) => { let k = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > lat) !== (P[j][1] > lat) && lon < P[j][0] + (P[i][0] - P[j][0]) * (lat - P[j][1]) / (P[i][1] - P[j][1])) k = !k; return k; };
  function inCanada(lat, lon) {
    if (lat < 41.6 || lat > 84 || lon > -52 || lon < -141) return false;
    if (lat < 49 && lon < -95.15) return lon < -123 && lat > 48.25;   // the 49th parallel, Vancouver Island below it
    if (lon < -89.5) return lat > 48;   // Minnesota
    if (lon < -83.15) return lat > 46.3;   // Michigan (Windsor kept)
    if (lon < -79) return lat > 41.9;   // Ohio and Pennsylvania, under Lake Erie
    if (lon < -76.3) return lat > 43.6;   // New York, under Lake Ontario
    if (lon < -74.7) return lat > 44.2 + (lon + 76.3) * 0.5;   // the St. Lawrence
    if (lon < -71.08) return lat > 45;
    return !pPoly(lon, lat, MAINE);
  }
  function provAt(lat, lon) {
    if (!inCanada(lat, lon)) return null;
    if (lat > 60) return lon < -124 ? "yt" : lon < -102 ? "nt" : "nu";
    if (lon < -120 || (lat < 53.8 && lon < pLerp(DIVIDE, lat, 0, 1))) return "bc";
    if (lon < -110) return "ab";
    if (lon < -102) return "sk";
    if (lon < -95.15 || (lat > 52.8 && lon < -88.9)) return "mb";
    if (lat > 45.9 && lat < 47.1 && lon > -64.5 && lon < -61.9) return "pe";
    // Nova Scotia: south-east of the Bay of Fundy (Saint John is New Brunswick), east of the Chignecto isthmus.
    if (lat < 47.1 && lon > -66.4 && lon < -59.6 && (lon < -64.3 ? lat < 44.5 + (lon + 66.5) * 0.59 : !(lat > 45.6 && lon < -64.3))) return "ns";
    if (lon > -69.1 && lon < -63.7 && lat > 44.5 && lat < (lon < -67.8 ? 47.8 : 48.08)) return "nb";
    if (lon > -67.9 && lat > 46.5 && (lon > -59.5 || lat > 51.6)) return "nl";
    if (lon < -79.52) return "on";
    if (lon > -74.38 || lat >= 47.0) return "qc";
    return lat < pLerp(ONQC, lon, 0, 1) ? "on" : "qc";
  }
  const permitHere = () => { const c = map.getCenter(), k = provAt(c.lat, c.lng); return permits[k] ? Object.assign({ k }, permits[k]) : null; };
  const checked = (at) => (/^\d+ days ago$|^today$|^yesterday$/.test(when(at)) ? when(at) : new Date(at + "T12:00").toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }));
  const CLUB_LET_GO = 150e3;   // m from the map's centre to the tapped club's nearest staging area (C4)
  const clubKey = () => clubsByNear().map((c) => c.id).join() + ((permitHere() || {}).k || "");
  const clubsByNear = () => {
    const ctr = map.getCenter(), d = new Map((clubs || []).map((c) => [c, c === clubOn ? -1 : Math.min(1e12, ...(c.areas || []).filter((a) => a.lat != null).map((a) => map.distance(ctr, [a.lat, a.lon])))]));
    return (clubs || []).slice().sort((a, b) => d.get(a) - d.get(b));
  };
  // The card keeps the nearest clubs on top as the map moves (only redrawn when the order changes).
  map.on("moveend", () => {
    const card = $("sbCard");
    // A tapped club lets go of the top of the card once the map is far from all its staging areas (2026-12-19 snowmobile
    // hunt C4: a BC club stayed on top, outlined, under Quebec's permit 4,000 km away).
    if (clubOn && sport === "ski" && !(clubOn.areas || []).some((a) => a.lat != null && map.distance(map.getCenter(), [a.lat, a.lon]) < CLUB_LET_GO)) { clubOn = null; areaOn = null; drawClubs(); if (card && !card.hidden) renderClubs(); return; }
    // A tapped staging area shows alone only while its pin is on screen: moved away, the club lists all its areas again.
    if (areaOn && sport === "ski" && !map.getBounds().contains([areaOn.lat, areaOn.lon])) { areaOn = null; drawClubs(); if (card && !card.hidden) renderClubs(); return; }
    // (not while the person has a fold open: the redraw would close it and lose their place)
    if (sport !== "ski" || !shown.has("club") || !clubs || !clubs.length || !card || card.hidden || !card.open || card.querySelector("#sbBody details[open]")) return;
    if (clubKey() !== clubOrder) renderClubs();
  });
  // Opened after the map moved while it was closed: brought up to where the map is now (the province's permit too).
  const sbCardEl = $("sbCard");
  if (sbCardEl) sbCardEl.addEventListener("toggle", (e) => { if (e.target === sbCardEl && sbCardEl.open && clubs && clubs.length && (zonesLate || clubKey() !== clubOrder)) { zonesLate = false; renderClubs(); } });
  // alex 2026-12-13, iPhone native 3D at the Brandywine staging area: a tap on the club's pin seemed to do nothing. The
  // card opened inside the sheet left down at the bottom of the screen: the sheet now comes up to it (cardInView).
  // alex 2026-12-14 (Pemberton, Rutherford pin): the card listed the Hurley too, "It not at the Hurley trail head". A
  // tap on a staging area's pin shows only that area, with its own pass line where it has one (a.pass, a.buy).
  function showClub(c, a) {
    clubOn = c; areaOn = a || null;
    const card = $("sbCard");
    card.open = true;
    renderClubs(); drawClubs();
    const el = document.getElementById("sb-" + c.id);
    if (el) cardInView(el, a ? a.lat : null, a ? a.lon : null);
  }
  const link = (u, t) => (u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : "");
  // A club page read by trail (scripts/build-winter.mjs zonesReport: Powder Mountain's conditions page): the club's own
  // line for today, its numbers, and each zone with its trails folded (tester via alex 2026-12-13: "grooming status").
  const kmTxt = (k) => (k == null ? "" : window.tfUnits && window.tfUnits.imp() ? window.tfUnits.km(k) : `${k} km`);
  // A trail's last grooming: the club's time ("Dec 18, 9:48 p.m."), with how long ago when it was weeks or more before
  // the report was read (a time from last season), or the club's words ("Not groomed this season").
  const lastTxt = (t) => (t.ago && /week|month|year/.test(t.ago) ? `${t.last} (${t.ago})` : t.last || "");
  function zonesHtml(z) {
    const nums = [z.open != null && z.total ? `<span>Trails the club lists as open <b>${z.open} of ${z.total}</b></span>` : "", z.groomed24km != null ? `<span>Groomed in 24 h <b>${esc(kmTxt(z.groomed24km))}</b></span>` : "", z.last ? `<span>Last groomed <b>${esc(z.last)}</b></span>` : ""].filter(Boolean).join("");
    return `<div class="sb-z">${z.today ? `<span class="sb-today">${esc(z.today)}</span>` : ""}${nums ? `<div class="sb-nums">${nums}</div>` : ""}
      ${(z.zones || []).map((x) => `<details><summary><span>${esc(x.n)}</span>: <span>${x.open} of ${x.total} open</span>${x.km != null ? ` <span class="sb-when">(${esc(kmTxt(x.km))})</span>` : ""}</summary><table>${(x.trails || []).map((t) => `<tr><td>${esc(t.n)}</td><td>${esc(kmTxt(t.km))}</td><td>${esc(t.st)}</td><td>${esc(lastTxt(t))}</td></tr>`).join("")}</table></details>`).join("")}</div>`;
  }
  // A staging area inside a closure in effect today leads its line with the closure, its rule and source (closed means
  // closed; alex 2026-12-13: "Is that normal?", a pin north of Pemberton inside the South Creek zone). The closures load
  // once with the card, then it draws again.
  let zonesAsked = false, zonesWait = 0, zonesFail = false, parksFail = false, zonesLate = false;
  // A failed download is asked again 30 s later at most (no loop while offline), and the card draws again with the answer.
  function askZones(sz) {
    if (zonesAsked) return;
    zonesAsked = true;
    (sz.loadAll || sz.load)().then((d) => {
      zonesFail = !d; parksFail = !!d && !!sz.parksOk && !sz.parksOk();
      if (zonesFail || parksFail) setTimeout(() => { zonesAsked = false; }, 30e3); else zonesAsked = false;
      if (sport === "ski" && !$("sbCard").hidden) renderClubs();
    });
  }
  window.addEventListener("tf:sled-zones", () => {
    const sz = window.tfSledZones; if (!sz) return;
    zonesFail = !sz.data(); parksFail = !!sz.data() && !!sz.parksOk && !sz.parksOk();
    if (sport === "ski" && !$("sbCard").hidden) renderClubs();
  });
  // Said once at the top of the clubs card (closed means closed: never staging areas that only look free of closures;
  // 2026-12-16 hunt H1).
  const zonesNote = () => {
    const sz = window.tfSledZones;
    if (!sz || !sz.closedAt) return "";
    const t = zonesFail && !sz.data() ? ["Closures not checked", "Snowmobile closures couldn't be downloaded (no connection?): they show once the connection is back."]
      : parksFail && sz.parksOk && !sz.parksOk() ? ["Parks not checked", "Parks' snowmobile rules couldn't be downloaded (no connection?): they show once the connection is back."] : null;
    return t ? `<p class="sk-wbst sb-zone" role="note"><span>${esc(t[0])}</span><small class="sk-note"> <span>${esc(t[1])}</span></small></p>` : "";
  };
  function zoneLead(c, areas) {
    const sz = window.tfSledZones;
    // sled-zones.js can come in after the card first draws (the computer check, 2026-12-13): wait for it, then draw again.
    if (!sz || !sz.closedAt) {
      if (!zonesWait) { let n = 0; zonesWait = setInterval(() => { if (window.tfSledZones || ++n > 40) { clearInterval(zonesWait); if (window.tfSledZones && sport === "ski" && !$("sbCard").hidden) renderClubs(); } }, 500); }
      return "";
    }
    // The closures first; the parks may still be missing (said once at the top, zonesNote).
    // A folded card (clubs are on from Skiing's first open, 2026-12-19 hunt B1) waits: its leads show only once it opens,
    // and the closures stay after the map is drawn (pre-launch check B5).
    if (!sz.data() || (sz.parksOk && !sz.parksOk())) { if ($("sbCard").open) askZones(sz); else zonesLate = true; }
    if (!sz.data()) return "";
    // One block per club: each staging area inside a zone with the zone's name, each rule and source once (no doubles).
    const hits = (areas || c.areas || []).filter((a) => a.lat != null).map((a) => [a, sz.closedAt(a.lat, a.lon)]).filter(([, z]) => z.length);
    if (!hits.length) return "";
    const all = hits.flatMap(([, z]) => z);
    return `<p class="sk-wbst ${all.every((x) => x.park) ? "sz-park" : "closed"} sb-zone" role="note"><span>${all.some((x) => x.park) ? (all.every((x) => x.park) ? (hits.length > 1 ? "Staging areas inside a park:" : "Staging area inside a park:") : hits.length > 1 ? "Staging areas inside a closure or park:" : "Staging area inside a closure or park:") : hits.length > 1 ? "Staging areas inside a no-snowmobile zone:" : "Staging area inside a no-snowmobile zone:"}</span> <b>${hits.map(([a, z]) => `<span>${esc(a.name)}</span> (<span>${esc(z.map((x) => x.n).join(", "))}</span>)`).join("; ")}</b><small class="sk-note">${[...new Set(all.map((x) => x.rule))].map((r) => ` <span>${esc(r)}</span>`).join("")}${[...new Set(all.map((x) => x.src))].map((r) => ` <span>Source: ${esc(r)}.</span>`).join("")}</small></p>`;
  }
  // A club trail's card: the club's own count of open trails from its grooming report (alex 2026-12-16 "Yes, as in the
  // picture": Powder Mountain listed 0 of 13 open while its trails' cards said nothing). Only from a report read by trail,
  // with the club's name, when it was read and its link; none open is red (closed means closed), some open is plain
  // (the club's word, never a promise).
  // A club trail the club's report names (data/ski-hand "groom": { club, trails: codes or names }, alex 2026-12-19
  // sledwhistler.com): that trail's own status and last grooming lead instead, closed in red (closed means closed).
  function trailLead(c, r, rep) {
    const want = (r && r.groom && r.groom.club === c.id && r.groom.trails) || [];
    if (!want.length) return "";
    const all = (rep.z.zones || []).flatMap((x) => x.trails || []);
    const ts = want.map((k) => all.find((t) => t.n === k || t.n.split(" ")[0] === k)).filter(Boolean);
    // A trail the report no longer lists (renamed or recoded): the club-wide count instead, never a partial list.
    if (!ts.length || ts.length < want.length) return "";
    // Open or closed only when the club says so; any other word is the club's own, shown as it is.
    const shut = ts.filter((t) => /closed/i.test(t.st)), open = ts.filter((t) => /^open$/i.test(t.st)), read = when(rep.fetchedAt);
    const head = ts.length === 1 ? (ts[0].st ? `Club lists ${ts[0].n} as ${ts[0].st.toLowerCase()}` : `Club gives no status for ${ts[0].n}`)
      : shut.length === ts.length ? `Club lists these ${ts.length} trails as closed` : shut.length ? `Club lists ${shut.length} of these ${ts.length} trails as closed`
      : open.length === ts.length ? `Club lists these ${ts.length} trails as open` : `Club's status for these ${ts.length} trails`;
    // One trail: its name and status are in the heading, so only when it was groomed follows (never the same twice).
    const dot = (x) => (/\.$/.test(x) ? x : x + ".");
    const each = ts.length === 1 ? (ts[0].last ? [/^not groomed/i.test(ts[0].last) ? "Last groomed: not yet this season." : dot(`Last groomed ${lastTxt(ts[0])}`)] : [])
      : ts.map((t) => dot(!t.last ? `${t.n}: ${t.st || "no status given"}` : /^not groomed/i.test(t.last) ? `${t.n}: ${t.st}, ${t.last.toLowerCase()}` : `${t.n}: ${t.st}, last groomed ${lastTxt(t)}`));
    return `<p class="sk-wbst ${shut.length === ts.length ? "closed" : ""} sb-trail" id="sbTrail" role="note"><span>${esc(head)}</span><small class="sk-note"> <span>${esc(`${c.name}'s grooming report, read ${read}.`)}</span>${each.map((x) => ` <span>${esc(x)}</span>`).join("")} ${link(rep.url || (c.report || {}).url, "Grooming report")}</small></p>`;
  }
  function clubLead(c, route) {
    const rep = grooming?.reports?.[c.id], z = rep && rep.z, r = c.report || {};
    if (!z || z.open == null || !z.total || !rep.fetchedAt) return "";
    const own = trailLead(c, route, rep);
    if (own) return own;
    const none = z.open === 0, read = when(rep.fetchedAt);
    const head = none ? `Club lists 0 of ${z.total} trails open` : `Club lists ${z.open} of ${z.total} trails open`;
    return `<p class="sk-wbst ${none ? "closed" : ""} sb-trail" id="sbTrail" role="note"><span>${esc(head)}</span><small class="sk-note"> <span>${esc(`${c.name}'s grooming report, read ${read}.`)}</span>${z.last ? ` <span>${esc(`Last groomed: ${z.last}.`)}</span>` : ""} ${link(rep.url || r.url, "Grooming report")}</small></p>`;
  }
  function renderClubs() {
    const card = $("sbCard");
    card.hidden = !(clubs && clubs.length && shown.has("club"));
    if (card.hidden) return;
    zonesLate = false;   // (set again below while the card is folded and the closures aren't in: a pin's tap opens and draws it at once)
    $("sbSum").textContent = `Snowmobile clubs and grooming (${clubs.length})`;
    // Nearest to the map's centre first (the tapped club on top); past the nearest 4, folded under "More clubs".
    const order = clubsByNear();
    const pm = permitHere();
    clubOrder = clubKey();
    const one = (c) => {
      const rep = grooming?.reports?.[c.id], r = c.report || {};
      const only = clubOn === c && areaOn && (c.areas || []).includes(areaOn) ? areaOn : null, areas = only ? [only] : c.areas || [];
      const pass = only && only.pass != null ? only.pass : c.pass, buy = only && only.buy ? only.buy : c.buy || [];
      const got = rep && rep.text;
      // Skiing bug hunt 2026-12-10: a club page the nightly job can no longer read (rep.error) kept its old report as if current.
      const status = got
        ? `<span class="sb-when">Grooming report${rep.date ? ` dated ${esc(rep.date)}` : ""}, read ${esc(when(rep.fetchedAt))}${rep.changedAt ? `, last changed ${esc(when(rep.changedAt))}` : ""}</span>${rep.error ? `<span class="sb-when">The club's page couldn't be read on the latest try: the newest report may be on their page.</span>` : ""}${rep.z ? zonesHtml(rep.z) : `<div class="sb-rep">${esc(rep.text)}</div>`}`
        : `<span class="sb-when">${esc(r.note || "The club's grooming updates aren't on a page this site can read: open the link.")}</span>`;
      return `<div class="sb-club${clubOn === c ? " on" : ""}" id="sb-${esc(c.id)}"><b>${esc(c.name)}</b>
        ${c.town ? `<span class="sb-areas">${esc(c.town)}</span>` : ""}
        ${zoneLead(c, areas)}
        ${areas.map((a) => `<span class="sb-arow"><a href="#" class="sb-area" data-c="${esc(c.id)}" data-lat="${a.lat}" data-lon="${a.lon}">${esc(a.name)}</a>${a.note ? `: <span>${esc(a.note)}</span>` : ""}${a.pass && !only ? ` <span>${esc(a.pass)}</span>` : ""}</span>`).join("")}
        ${status}
        ${pass ? `<span>Trail pass: <span>${esc(pass)}</span>${c.passAt && c.passUrl ? ` <span class="sb-when">(${c.passUrl ? link(c.passUrl, c.passSrc || "club's page") : "club's page"}, <span>prices checked ${esc(checked(c.passAt))}</span>)</span>` : ""}</span>` : ""}
        ${buy.length ? `<div class="sb-buy">${buy.map((b) => link(b.url, b.label)).join("")}</div>` : ""}
        <div class="sb-links">${link(r.url, r.label || "Grooming report")}${(c.maps || []).map((m) => link(m.url, m.label || "Trail map")).join("")}${link(c.web, "Website")}</div></div>`;
    };
    // Outside BC: the province's own trail permit on top (one permit for its whole trail network), BC's clubs folded.
    const permit = pm ? `<div class="sb-club sb-permit" id="sb-permit-${esc(pm.k)}"><b>${esc(pm.title)}</b>${pm.note ? `<span>${esc(pm.note)}</span>` : ""}
        <span>Trail permit: <span>${esc(pm.pass)}</span> <span class="sb-when">(${link(pm.passUrl, pm.src)}, <span>prices checked ${esc(checked(pm.passAt))}</span>)</span></span>
        ${(pm.buy || []).length ? `<div class="sb-buy">${pm.buy.map((b) => link(b.url, b.label)).join("")}</div>` : ""}</div>` : "";
    // A tapped club stays in view on top; the rest fold (their count is in the card's title already).
    const top = pm && clubOn && order[0] === clubOn ? one(clubOn) : "", rest = top ? order.slice(1) : order;
    $("sbBody").innerHTML = zonesNote() + permit + top + (pm ? `<details class="sb-more"><summary>${top ? "Other BC snowmobile clubs" : "BC snowmobile clubs"}</summary>${rest.map(one).join("")}</details>`
      : order.slice(0, 4).map(one).join("") + (order.length > 4 ? `<details class="sb-more"><summary>More clubs (${order.length - 4})</summary>${order.slice(4).map(one).join("")}</details>` : "")) + (clubLinks.length && !pm ? `<div class="sb-club"><b>For the whole region</b><div class="sb-links">${clubLinks.map((l) => link(l.url, l.label)).join("")}</div></div>` : "") + (pm ? `<p class="sk-fine">The permit and its prices are the provincial snowmobile federation's own; their page has the latest. Pins are BC clubs' staging areas.</p>` : `<p class="sk-fine">Pins are the clubs' staging areas, from BC Recreation Sites and Trails, OpenStreetMap or the club's map. Prices and reports are the clubs' own (a provincial trail's from Recreation Sites and Trails BC); their page has the latest.</p>`);
    $("sbBody").querySelectorAll(".sb-area").forEach((el) => el.addEventListener("click", (e) => {
      e.preventDefault();
      if (el.dataset.lat !== "undefined") map.setView([+el.dataset.lat, +el.dataset.lon], Math.max(map.getZoom(), 11));
    }));
  }
  // ---------- snow stations (data/snow-stations.json, BC's automated snow pillows and Environment Canada's snow depth stations elsewhere, read every 2 hours) ----------
  // Measured snow depth, new snow and temperature high in the mountains, as pins showing the depth.
  const snowLayer = L.layerGroup();
  let snow = null, snowErr = "", snowOn = null;
  function loadSnow() {
    if (snow || snowErr) return;
    snow = { stations: [] };
    fetch("data/snow-stations.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => { snow = d; drawSnow(); renderSwitches(); if (selected) showNearSnow(); })
      .catch((e) => { snow = null; snowErr = e.message; renderSwitches(); });
  }
  const cm = (v) => (v == null ? "–" : uCm(v));
  const staleSnow = (st) => !(Date.now() - Date.parse(st.at) < 864e5);   // over a day old (or no time)
  const plus = (v) => (v == null ? "–" : `${v > 0 ? "+" : ""}${uCm(v)}`);
  function drawSnow() {
    snowLayer.clearLayers();
    if (!shown.has("snow") || !snow) return;
    for (const st of snow.stations || []) {
      // Skiing bug hunt 2026-12-10: a reading over a day old says how old on its pin (Crocker Creek's was 3 days old).
      const stale = staleSnow(st), label = (st.sd != null ? cm(st.sd) + (st.sd24 >= 2 && !stale ? ` +${uSnowN(st.sd24)}` : "") : st.ta != null ? `${uDeg(st.ta)}°` : "·") + (stale && (st.sd != null || st.ta != null) ? ` · ${when(st.at)}` : "");
      const m = L.marker([st.lat, st.lon], { icon: L.divIcon({ className: "", html: `<span class="sk-snow${st.sd == null ? " none" : ""}${snowOn === st ? " on" : ""}">❄ ${esc(label)}</span>`, iconSize: [0, 0] }) });
      m.bindTooltip(`${esc(st.name)}${st.ele == null ? "" : ` · ${IMP() ? fmtM(st.ele) : `${st.ele} m`}`}`);
      m.on("click", (e) => { L.DomEvent.stopPropagation(e); if (plan.on) planAdd(e.latlng); else showStation(st); });
      snowLayer.addLayer(m);
    }
  }
  function stationHtml(st, close) {
    const max = Math.max(1, ...st.days.filter((v) => v != null));
    const stale = staleSnow(st);   // Skiing bug hunt 2026-12-10: not "now" for a reading days old
    const day = (i) => (i === st.days.length - 1 && !stale ? "now" : new Date(Date.parse(st.at) - (st.days.length - 1 - i) * 864e5).toLocaleDateString(undefined, { weekday: "narrow" }));
    return `${close ? '<div><button type="button" class="sk-x" data-back-close aria-label="Close">✕</button>' : "<div>"}<h3>❄ ${esc(st.name)}</h3></div>
      <p class="sk-hint">${st.ele == null ? "Snow station" : `Snow station at ${fmtM(st.ele)}`} · ${stale ? `last reading ${esc(when(st.at))}: the figures are from then` : `read ${esc(when(st.at))}`}</p>
      <div class="sk-stats"><div><b>${cm(st.sd)}</b><span>snow</span></div><div><b>${plus(st.sd24)}</b><span>24 h</span></div><div><b>${plus(st.sd72)}</b><span>3 days</span></div><div><b>${st.ta == null ? "–" : uC(st.ta)}</b><span>${stale ? "air" : "air now"}</span></div></div>
      ${st.days.length && st.days.some((v) => v) ? `<div class="sk-spark" aria-label="Snow depth over the last 7 days">${st.days.map((v) => `<span style="height:${v == null ? 0 : Math.max(2, (v / max) * 100)}%" title="${cm(v)}"></span>`).join("")}</div><div class="sk-days">${st.days.map((_, i) => `<span>${day(i)}</span>`).join("")}</div>` : ""}
      <p class="sk-note">${st.lo24 != null ? `Last 24 h: low ${uC(st.lo24)}, high ${uC(st.hi24)}. ` : ""}${st.swe != null ? `Water in the snow: ${uMm(st.swe)}. ` : ""}Measured by ${st.src === "msc" ? "Environment Canada, at the station (often a valley or airport, not the mountain)" : st.src === "qc" ? "Quebec's climate network (Ministère de l'Environnement), at the station" : "BC's River Forecast Centre"}. The snow on the slopes around can be quite different.</p>`;
  }
  function showStation(st) {
    snowOn = st;
    const card = $("skStation");
    card.hidden = false;
    card.innerHTML = stationHtml(st, true);
    card.querySelector(".sk-x").addEventListener("click", () => { snowOn = null; card.hidden = true; drawSnow(); });
    drawSnow();
    cardInView(card, st.lat, st.lon);   // the sheet up to the card (it opened under the sheet left down, as a club's: 2026-12-13)
  }
  // The closest snow stations to a route or hut, for its details.
  function nearSnow(lat, lon) {
    return (snow?.stations || []).map((st) => ({ st, km: map.distance([lat, lon], [st.lat, st.lon]) / 1000 })).filter((x) => x.km <= 30 && (x.st.sd != null || x.st.ta != null))
      .sort((a, b) => a.km - b.km).slice(0, 2);
  }

  // A move to a forecast starting on another day draws everything again for that day; otherwise the list and the card.
  map.on("moveend", () => { if (sport !== "ski") return; const was = dayDate; if (syncDay() !== was) refreshAvy(); else { renderList(); renderForecast(); } });

  // ---------- avalanche forecast ----------
  let avy = null, avyLoading = null, avyErr = "", example = false, day = 0, avyAt = 0, pickDate = "", dayDate = "";   // the day shown: see syncDay()
  // Most accurate possible (alex 2026-11-09): the forecasts are read LIVE from Avalanche Canada's own forecast service
  // (open to any site) each time the app opens and when it comes back after 10 minutes, so a new or updated bulletin
  // shows at once. data/avalanche.json (area outlines + a saved copy of the forecasts, rebuilt every 2 hours) is
  // the backup when Avalanche Canada can't be reached. Same reading as scripts/build-winter.mjs normalizeForecast().
  const AVCAN = "https://api.avalanche.ca/forecasts/en/products";
  const acText = (v) => String(v == null ? "" : typeof v === "object" ? v.display || v.value || "" : v)
    .replace(/<(br|\/p|\/li)\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  const acVal = (v) => (v == null ? "" : typeof v === "object" ? String(v.value ?? v.display ?? "") : String(v));
  // Each day's date: Avalanche Canada gives a time in UTC and the day's name. BC's and Parks Canada's bulletins are
  // issued at 4 PM Pacific (00:00 UTC), so their UTC date is the next day ("2026-01-16T00:00:00Z", "Thursday" is
  // Thursday January 15): the date within a day of it that falls on the named day. A name that isn't a weekday (Japan's
  // "Today") leaves the date as it is. Same as scripts/build-winter.mjs dayDate().
  const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  function acDay(iso, label) {
    iso = String(iso || "").slice(0, 10);
    const w = String(label || "").trim().toLowerCase().match(/^[a-z]+/), wd = w ? WEEKDAYS.indexOf(w[0]) : -1;
    if (wd < 0 || !/^\d{4}-\d\d-\d\d$/.test(iso)) return iso;
    for (const k of [0, -1, 1]) { const t = new Date(iso + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + k); if (t.getUTCDay() === wd) return t.toISOString().slice(0, 10); }
    return iso;
  }
  const AC_LEVELS = { low: 1, moderate: 2, considerable: 3, high: 4, extreme: 5 };
  // Avalanche Canada's words for a band with no level, as kinds (ski-terrain.js noWord): "norating" (and any word not
  // known) is "No rating". Same as scripts/build-winter.mjs NO_KIND.
  const AC_NO = { norating: "", earlyseason: "early", noforecast: "nofc", spring: "spring", offseason: "off" };
  const acWord = (r) => acVal(r && typeof r === "object" && r.rating ? r.rating : r).toLowerCase().replace(/[^a-z]/g, "");
  // A level only from a level's own number or word ("3", "3 - Considerable", "considerable"): whole words, so a word
  // that only holds one ("below") is never read as a level, and a known no-level word is never a level.
  function acLevel(r) {
    if (r && typeof r === "object" && r.rating) r = r.rating;
    if (typeof AC_NO[acWord(r)] === "string") return 0;
    const s = (acVal(r) + " " + (r && typeof r === "object" ? r.display || "" : "")).toLowerCase();
    const n = s.match(/\b[1-5]\b/);
    if (n) return +n[0];
    for (const [k, v] of Object.entries(AC_LEVELS)) if (new RegExp(`\\b${k}\\b`).test(s)) return v;
    return 0;
  }
  // A day's bands with no level, by kind: { no: { tln: "early", btl: "nofc" } }, or nothing ("No rating" needs none).
  const acNo = (rt) => { const o = {}; for (const b of ["alp", "tln", "btl"]) { const k = AC_NO[acWord(rt[b])]; if (typeof k === "string" && k && !acLevel(rt[b])) o[b] = k; } return Object.keys(o).length ? { no: o } : {}; };
  // Below treeline first: "btl" also holds "tl", which used to read it as treeline, so below-treeline problems were dropped.
  const acBand = (s) => { s = acVal(s).toLowerCase(); return /btl|below/.test(s) ? "btl" : /alp/.test(s) ? "alp" : /tln|treeline|tl/.test(s) ? "tln" : ""; };
  const acAspect = (s) => { s = acVal(s).toLowerCase().replace(/[^a-z]/g, ""); const x = { north: "n", northeast: "ne", east: "e", southeast: "se", south: "s", southwest: "sw", west: "w", northwest: "nw" }[s] || s; return ASPECTS.includes(x) ? x : ""; };
  // Where a problem is, as Avalanche Canada gives it pair by pair ("n_alp", "ne_tln": aspectElevations), kept as
  // { ae: [...] } only when it isn't simply every aspect at every elevation (Skiing bug hunt 2026-12-10, C6: north in the
  // alpine with east at treeline striped east in the alpine too). So far every bulletin gives every pair. Same as
  // scripts/build-winter.mjs pairs().
  const acPairs = (v, aspects, elevations) => {
    const raw = (Array.isArray(v) ? v : []).map((x) => { const [a, b] = acVal(x).split("_"); return acAspect(a) && acBand(b) ? `${acAspect(a)}_${acBand(b)}` : ""; });
    // A pair we can't read means the list may be short: fall back to every aspect at every elevation (never fewer stripes).
    if (raw.includes("")) return {};
    const ae = [...new Set(raw)].sort();   // their service gives them in another order at each read (audit 2026-12-25): the same bulletin must read the same
    return ae.length && (ae.length !== aspects.length * elevations.length || ae.some((x) => !aspects.includes(x.split("_")[0]) || !elevations.includes(x.split("_")[1]))) ? { ae } : {};
  };
  function acForecast(p, old) {
    const r = p.report || p;
    const days = (r.dangerRatings || []).map((d) => {
      const rt = d.ratings || d, label = acText(d.date?.display || d.date);
      return { date: acDay(acVal(d.date).slice(0, 10) || acVal(d.date?.value).slice(0, 10), label), label, alp: acLevel(rt.alp), tln: acLevel(rt.tln), btl: acLevel(rt.btl), ...acNo(rt) };
    });
    const problems = (r.problems || []).map((pr) => {
      const d = pr.data || pr;
      const size = d.expectedSize ? [d.expectedSize.min, d.expectedSize.max].filter((x) => x != null).join("-") : "";
      const aspects = [...new Set((d.aspects || []).map(acAspect).filter(Boolean))].sort((x, y) => ASPECTS.indexOf(x) - ASPECTS.indexOf(y)), elevations = ((s) => ["alp", "tln", "btl"].filter((b) => s.has(b)))(new Set((d.elevations || []).map(acBand)));
      return { type: acText(pr.type) || acText(pr.name), typeCode: acVal(pr.type), aspects, elevations, ...acPairs(d.aspectElevations, aspects, elevations), likelihood: acText(d.likelihood), size, comment: acText(pr.comment).slice(0, 1200) };
    });
    const summaries = Object.fromEntries((r.summaries || []).map((x) => [acVal(x.type).toLowerCase(), acText(x.content).slice(0, 1500)]));
    return { ...(old || {}), id: p.id || r.id || "", url: p.url || (p.slug ? `https://avalanche.ca/forecasts/${p.slug}` : (old && old.url) || "https://avalanche.ca/map"),
      owner: acText(p.owner) || "Avalanche Canada", issued: acVal(r.dateIssued), validUntil: acVal(r.validUntil), tz: acVal(r.timezone) || (old && old.tz) || "", forecaster: acText(r.forecaster),
      highlights: acText(r.highlights).slice(0, 1500), confidence: acText(r.confidence?.rating), summaries,
      advice: (r.terrainAndTravelAdvice || []).map(acText).filter(Boolean).slice(0, 8), days, problems, allDays: undefined, live: true,
      // Avalanche Canada's early season bulletin: its ratings say "earlyseason" (no danger level), so the card can say why.
      early: acEarly(p),
      // A Special Public Avalanche Warning over this area, when the bulletin flags one (its notifications list, type
      // "spaw"): said on the cards with Avalanche Canada's own page linked, never turned into a rating.
      spaw: acSpaw(p) || acSpaw(r) };
  }
  const acSpaw = (p) => (Array.isArray(p.notifications) ? p.notifications : []).some((n) => acVal(n && n.type).toLowerCase() === "spaw");
  // In French, Avalanche Canada's own French text (its French service, same bulletins and ids) replaces its English
  // words: highlights, advice, notes, confidence and each problem's details, exactly as they wrote them (alex
  // 2026-11-29: the French must be Avalanche Canada's wording). Problem names stay in English here (the plain-words
  // notes and the alerts look them up) and show in Avalanche Canada's French through scripts/i18n. Ratings, days and
  // aspects always come from the English read, so a French copy can never change a level.
  function acFrench(f, q, old) {
    const r = q && (q.report || q);
    if (!f) return f;
    if (!r) {
      f.fr = false;
      // No French copy this time: the French text of the same bulletin (same id, same issue time) stays.
      if (old && old.fr && old.id === f.id && old.issued === f.issued) {
        for (const k of ["highlights", "confidence", "advice", "summaries"]) f[k] = old[k];
        (f.problems || []).forEach((p, i) => { const o = (old.problems || [])[i]; if (o && o.typeCode === p.typeCode) p.comment = o.comment; });
        f.fr = true;
      }
      return f;
    }
    f.fr = true;
    const put = (k, v) => { if (v) f[k] = v; };
    put("highlights", acText(r.highlights).slice(0, 1500));
    put("confidence", acText(r.confidence?.rating));
    const adv = (r.terrainAndTravelAdvice || []).map(acText).filter(Boolean).slice(0, 8);
    if (adv.length) f.advice = adv;
    const sum = {};
    for (const x of r.summaries || []) { const k = acVal(x.type).toLowerCase(), t = acText(x.content).slice(0, 1500); if (k && t && f.summaries && k in f.summaries) sum[k] = t; }
    f.summaries = { ...(f.summaries || {}), ...sum };
    const ps = r.problems || [];
    (f.problems || []).forEach((p, i) => {
      const q2 = ps[i];
      if (q2 && acVal(q2.type).toLowerCase() === acVal(p.typeCode).toLowerCase()) { const c = acText(q2.comment).slice(0, 1200); if (c) p.comment = c; }
    });
    return f;
  }
  // Put Avalanche Canada's live bulletins into the areas (matched by area id; titled as the saved file does). A live
  // bulletin replaces the saved one unless the saved one was issued later. Areas with no live bulletin keep theirs.
  // Each bulletin keeps when it was last read live (liveAt: how old it is, for the "saved copy" warning). quiet (read
  // again while the map stays open): the map is only drawn again when a bulletin changed.
  const avySig = () => JSON.stringify((avy?.areas || []).map((a) => a.id + ":" + JSON.stringify(a.forecast && { ...a.forecast, liveAt: 0, allDays: 0 })));
  // Avalanche Canada groups its BC areas again as conditions change (often each afternoon): each new group is a new
  // area with a new id and outline (Sky Pilot moving from Sea to Sky's group to the North Shore's, 2026-11-26). Until
  // the saved file is rebuilt, its outlines carry the old ids, which no live bulletin matches, so the old (expired)
  // bulletin stayed on the map. When a live bulletin's area isn't in the file, the current outlines are read live too
  // (same service, ~160 KB) and replace the file's Avalanche Canada areas; Japan's areas stay as they are.
  let liveAreas = null, liveAreasAt = 0;   // the last live read of the outlines: { ids: Set, areas: [{ id, name, rings }] }, and when
  // Outlines simplified to ~25 m, as scripts/build-winter.mjs areaRings() and simplify() (fewer points to test and paint).
  // Skiing bug hunt 2026-12-10 (C4): was 150 m, so up to 150 m of ground beside a forecast area line was painted with
  // the neighbour's rating. 25 m is one pixel of the terrain heights at zoom 12 (24.5 m at 50 degrees north), and
  // Avalanche Canada's own lines hold nothing finer (10 m keeps the same points). Measured 2026-12-11 on that day's
  // 23 outlines: the home areas go from 4,869 to 6,301 points, data/avalanche.json from 156 to 182 KB (47.5 to 55.2 KB
  // as sent, gzip), and painting 36 avalanche tiles (zooms 8, 10, 12 at Whistler) took 228 to 239 ms against 245 to
  // 304 ms before: no slower, since each row only works out the edges that cross it.
  function acSimplify(r, tol = 25) {
    const n = r.length / 2;
    if (n < 3) return r;
    const k = Math.cos((r[0] * Math.PI) / 180) * 111320, X = (i) => r[i * 2 + 1] * k, Y = (i) => r[i * 2] * 110540;
    // A closed ring (first point = last) is split at its point farthest from the first, as simplify() does.
    let m = 0, dm = -1;
    for (let i = 1; i < n - 1; i++) { const d = (X(i) - X(0)) ** 2 + (Y(i) - Y(0)) ** 2; if (d > dm) { dm = d; m = i; } }
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = keep[m] = 1;
    const stack = m ? [[0, m], [m, n - 1]] : [[0, n - 1]];
    while (stack.length) {
      const [a, b] = stack.pop(); let far = -1, best = tol;
      const ax = X(a), ay = Y(a), dx = X(b) - ax, dy = Y(b) - ay, len = Math.hypot(dx, dy) || 1;
      for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (X(i) - ax) - dx * (Y(i) - ay)) / len; if (d > best) { best = d; far = i; } }
      if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
    }
    const out = [];
    for (let i = 0; i < n; i++) if (keep[i]) out.push(r[i * 2], r[i * 2 + 1]);
    return out;
  }
  const acRings = (g) => (g?.type === "MultiPolygon" ? g.coordinates : g?.type === "Polygon" ? [g.coordinates] : [])
    .map((poly) => acSimplify((poly[0] || []).flatMap(([x, y]) => [Math.round(y * 1e5) / 1e5, Math.round(x * 1e5) / 1e5]))).filter((r) => r.length >= 8);
  // Names as scripts/build-winter.mjs: the outline's name, the bulletin's area name (never an id), then its title. A
  // title listing many areas is shortened only for a park (its name) or Avalanche Canada's early season bulletin; a
  // regrouped BC area keeps its whole title (13 areas, 2026-11-26). Same as shortTitle() there.
  const AC_PARKS = { "parks-byk": "Banff, Yoho and Kootenay", "parks-jasper": "Jasper", "parks-glacier": "Glacier", "parks-waterton": "Waterton" };
  const acAreaName = (v) => { const s = acText(v); return /^[0-9a-f]{24,}$/i.test(s) ? "" : s; };
  // Avalanche Canada's early season bulletin: no level on any day, and its ratings or title say early season. A bulletin
  // that rates some bands and says "Early season" for the others (Banff, Kananaskis 2026-11-27) isn't it.
  const acEarly = (p) => { const r = p.report || p, ds = r.dangerRatings || [];
    return !ds.some((d) => ["alp", "tln", "btl"].some((b) => acLevel((d.ratings || d)[b]))) && (ds.some((d) => /early\s*season/i.test(JSON.stringify(d.ratings || d))) || /early\s*season/i.test(acText(r.title))); };
  const acTitle = (p) => { const t = acText((p.report || p).title) || acAreaName(p.area?.name), o = acVal(p.owner?.value || p.owner);
    return !t || t.split("-").length <= 8 ? t : AC_PARKS[o] || (acEarly(p) && (o === "avalanche-canada" || !p.owner) ? "Avalanche Canada early season bulletin" : t); };
  const acName = (p) => acAreaName(p.area?.name) || acTitle(p);
  async function avyRegroup(list) {
    const known = new Set(avy.areas.map((a) => a.id)), missing = list.filter((p) => p.area?.id != null && !known.has(String(p.area.id)));
    if (!missing.length) return false;
    // Read again only for an id the last read didn't have, and at most every 30 minutes (an id that never has an outline).
    if (!liveAreas || (missing.some((p) => !liveAreas.ids.has(String(p.area.id))) && Date.now() - liveAreasAt > 30 * 60000)) {
      liveAreasAt = Date.now();
      const r = await fetch(AVCAN.replace(/\/products$/, "/areas"), { cache: "no-store", signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const fc = await r.json(), areas = (fc.features || []).map((f) => ({ id: String(f.id ?? f.properties?.id ?? ""), name: acAreaName(f.properties?.name), rings: acRings(f.geometry) })).filter((a) => a.id && a.rings.length);
      if (!areas.length) return false;
      liveAreas = { ids: new Set(areas.map((a) => a.id)), areas };
    }
    if (!avy || !missing.some((p) => liveAreas.ids.has(String(p.area.id)))) return false;
    const old = new Map(avy.areas.map((a) => [a.id, a])), byId = new Map(list.map((p) => [String(p.area?.id ?? ""), p]));
    // Live outlines of areas with a bulletin, or that the file already had (a quiet area keeps its "no forecast"), then
    // the file's areas the outlines don't have but a live bulletin still names (a bulletin drawn from its box) and Japan's.
    const fresh = liveAreas.areas.filter((a) => byId.has(a.id) || old.has(a.id))
      .map((a) => { const o = old.get(a.id) || {}; return { id: a.id, name: o.name || a.name || (byId.has(a.id) ? acName(byId.get(a.id)) : ""), rings: a.rings, forecast: o.forecast || null }; });
    avy.areas = [...fresh, ...avy.areas.filter((a) => !liveAreas.ids.has(a.id) && (/^jan-/.test(a.id) || byId.has(a.id)))];
    return true;
  }
  async function avyLive(quiet) {
    const tmo = () => (AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined);   // never hold the map up long
    const r = await fetch(AVCAN, { cache: "no-store", signal: tmo() });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    // The French copy, read while the English one is read in; without it the English text stays (the words around it
    // are still French), or the French already shown for the same bulletin.
    const frRead = acFr() ? fetch(AVCAN.replace("/en/", "/fr/"), { cache: "no-store", signal: tmo() }).then((x) => (x.ok ? x.json() : null)).catch(() => null) : null;
    const all = await r.json(), list = (Array.isArray(all) ? all : all.products || all.data || [])
      .filter((p) => p && (p.report || p.dangerRatings) && (!acVal(p.type) || /forecast/i.test(acVal(p.type))));
    const frAll = frRead ? await frRead : null;
    const frById = new Map((Array.isArray(frAll) ? frAll : []).filter((q) => q && q.id).map((q) => [String(q.id), q]));
    if (!avy) return;
    const before = quiet ? avySig() : "", wasStale = quiet && avy.areas.some((a) => a.forecast && avyStale(a.forecast)), now = Date.now();
    let n = 0;
    const apply = () => {
      for (const p of list) {
        const a = avy.areas.find((x) => x.id === String(p.area?.id ?? ""));
        if (!a || (a.forecast && a.forecast.liveAt === now)) continue;
        const f = acFrench(acForecast(p, a.forecast), frById.get(String(p.id || "")), a.forecast);
        if (a.forecast && a.forecast.issued && f.issued && Date.parse(f.issued) < Date.parse(a.forecast.issued)) { a.forecast.liveAt = now; continue; }   // the saved one is newer: still current
        // The bulletin's own title, read as the hourly file does: a saved title can be from another bulletin (an area
        // that had the early season bulletin and now has its own forecast).
        f.title = acTitle(p) || (a.forecast && a.forecast.title) || a.name;
        a.name = acName(p) || a.name;   // the name sets the estimated band heights (bandsFor): from this bulletin too
        f.liveAt = now;
        a.forecast = f; n++;
      }
      avy = prepAreas(avy);
      avy.liveAt = now;
      avyAt = now;
    };
    apply();   // the areas the file knows at once, then (when Avalanche Canada regrouped them) the new ones
    if (!quiet || wasStale || avySig() !== before) refreshAvy();
    const sig = avySig();
    if (await avyRegroup(list).catch(() => false) && avy) { apply(); if (avySig() !== sig) refreshAvy(); }   // no outlines: the file's areas stay until its next rebuild
    return n;
  }
  // A new day (the app back after midnight, or left open on the map): past days dropped, a day picked before today
  // forgotten, the example's days made again.
  function newDay() { trimDays(avy); exampleCache = null; refreshAvy(); }
  // Back in the app: past days dropped after midnight, and the forecasts read again when over 10 minutes old, so a
  // phone left open overnight never keeps showing yesterday's bulletin.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !avy) avyRetry();
    if (document.visibilityState !== "visible" || !avy) return;
    if (trimmedFor !== trimKey(avy)) newDay();
    // A bulletin that expired (or a copy that got old) while the app was away: drawn again at once, signal or not
    // (Skiing bug hunt 2026-12-10: with no signal both reads below fail and draw nothing, so the expired colours
    // stayed until the minute's check further down, up to 60 s).
    else if (avyClock() !== clockWas) refreshAvy();
    if (Date.now() - avyAt > 10 * 60000 && !avyLoading) {
      avyLoading = fetch("data/avalanche.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then((d) => {
          // A bulletin already here stays when it was issued at the same time or later than the saved copy's (that copy
          // can be the phone's older one with no signal): never back to an older bulletin, and its live read time kept.
          janRaw = janText(d); janAt = Date.now();
          const had = new Map((avy?.areas || []).map((a) => [a.id, a.forecast]));
          for (const a of d.areas || []) {
            const o = had.get(a.id), n = a.forecast;
            if (o && o.issued && (!n || !n.issued || Date.parse(o.issued) >= Date.parse(n.issued))) {
              // The same bulletin, kept in the file from an earlier read (scripts/avy-saved-check.mjs): its read time too.
              if (n && n.liveAt && !o.liveAt && o.issued === n.issued) o.liveAt = n.liveAt;
              a.forecast = o;
            }
          }
          avy = prepAreas(d); avyAt = Date.now(); refreshAvy();
        }, () => {})
        .then(() => avyLive()).catch(() => {})
        .finally(() => { avyLoading = null; });
    }
  });
  // Left open on the map (a phone on the dash, a laptop all day): the same at midnight, and Avalanche Canada read again
  // every 30 minutes while its forecast is on screen in Skiing, so an updated bulletin shows without leaving the app.
  // What the clock alone changes (a bulletin expiring, a copy getting old) is drawn again when it does: an expired
  // bulletin's colours go, and its card says so, even with no signal.
  const avyClock = () => (avy?.areas || []).map((a) => (a.forecast ? (fcExpired(a.forecast) ? "x" : "") + (avyStale(a.forecast) ? "s" : "") : "-")).join(",");   // "-": gone (Japan's, ended), so the slopes are drawn again
  let avyTry = 0, avyBg = null, clockWas = "";
  // Japan's bulletins come only in the data file: with Skiing left open there, the file is read again too (audit
  // 2026-12-25: the card stayed on "This forecast expired" hours after the morning's bulletin was in the file).
  let janRaw = "", janAt = 0, janBusy = false;
  const janText = (d) => JSON.stringify((d.areas || []).filter((a) => /^jan-/.test(a.id || "")));
  async function janRead() {
    if (janBusy) return;
    janBusy = true; janAt = Date.now();
    try {
      const r = await fetch("data/avalanche.json", { cache: "no-cache", signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined });
      if (!r.ok) return;
      const d = await r.json(), raw = janText(d);
      if (!avy || raw === janRaw) return;
      const was = trimmedFor, at = Date.parse(d.builtAt || "") || Date.now();
      const fresh = prepAreas({ areas: d.areas.filter((a) => /^jan-/.test(a.id || "")) }).areas;
      trimmedFor = was;
      // Never back to an older bulletin (a phone's own saved copy of the file).
      for (const n of fresh) {
        const i = avy.areas.findIndex((a) => a.id === n.id), o = i >= 0 ? avy.areas[i] : null;
        if (o && janReadAt(n) > janReadAt(o)) o.readAt = n.readAt;
        if (o && o.forecast && !(n.forecast && Date.parse(n.forecast.issued) >= Date.parse(o.forecast.issued))) continue;
        if (n.forecast) n.forecast.liveAt = n.forecast.liveAt || at;
        if (o) avy.areas[i] = n; else avy.areas.push(n);
      }
      janRaw = raw;
      refreshAvy();
    } catch { /* no signal: the next minute's check tries again later */ } finally { janBusy = false; }
  }
  setInterval(() => {
    if (!avy && document.visibilityState === "visible") avyRetry();
    if (!avy || document.visibilityState !== "visible") return;
    if (trimmedFor !== trimKey(avy)) newDay();
    else if (avyClock() !== clockWas) refreshAvy();
    // An expired bulletin in the middle of the map is read again 5 minutes after the last read, not 30 (Skiing bug hunt
    // 2026-12-10, C1: the new bulletin is usually out by then, and the card said "expired" for up to half an hour). Only in
    // the 2 hours after it expired: past that, every 30 minutes.
    const mid = map.getCenter(), at = areaAt(mid.lat, mid.lng), fx = at && at.forecast, every = fx && fcExpired(fx) && Date.now() - new Date(fx.validUntil) < 2 * 3600000 ? 5 : 30;
    // Also from the villages just outside an area (Hakuba's), whose slopes are on the same screen.
    const janNear = at ? janF({ id: at.id }) : inJapan(mid.lat, mid.lng) && (nearestArea(mid.lat, mid.lng, true) || { km: 99 }).km < 25;
    if (sport === "ski" && !example && !avyLoading && janNear && Date.now() - janAt > (fx ? 30 : 10) * 60000) janRead();
    // Its own read, apart from avyLoading: a way being found doesn't wait for it (the forecast is already in).
    if (sport === "ski" && !example && !avyLoading && !avyBg && (avyOn || !$("avCard").hidden) && Date.now() - Math.max(avyAt, avyTry) > every * 60000) {
      avyTry = Date.now();
      avyBg = avyLive(true).catch(() => {}).finally(() => { avyBg = null; });
    }
  }, 60000);
  // Stale = a bulletin last read over 12 hours ago: not read live from Avalanche Canada (no signal, or not in its live
  // list) and the saved copy is that old (the hourly rebuild stopped), or read live and the app left open offline
  // since. Per bulletin (f), or the whole forecast without one: the cards say so, with that time.
  const avyAge = (f) => (f ? f.liveAt : avy && avy.liveAt) || Date.parse((avy && avy.builtAt) || "") || 0;
  const avyStale = (f) => !example && !!avy && avyAge(f) > 0 && Date.now() - avyAge(f) > 12 * 3600e3;
  const whenFmt = (t, o) => new Date(t).toLocaleString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", o);
  const weekday = (date) => (/^\d{4}-\d\d-\d\d$/.test(date || "") ? whenFmt(date + "T12:00", { weekday: "long" }) : "that day");   // in the page's language
  // Avalanche Canada's Special Public Avalanche Warning, when the bulletin flags one (acForecast spaw), on every card
  // that shows the bulletin (monthly avalanche check 2027-01-01: 14 bulletins flagged one, the app showed nothing).
  // Not from a bulletin past its valid time (it would claim a warning that may be over). No issuer named: Parks Canada
  // and Kananaskis bulletins carry it too; the link is Avalanche Canada's warning page.
  const spawWarn = (f) => (f && f.spaw && !fcExpired(f) ? `<div class="av-warn av-spaw" data-a="${esc(String(f.id || f.title || ""))}"><span>Special Public Avalanche Warning in effect here.</span> <a href="${acFr() ? "https://avalanche.ca/fr/spaw" : "https://avalanche.ca/spaw"}" target="_blank" rel="noopener">Read it on avalanche.ca</a></div>` : "");
  // Wider screens show the avalanche card and This spot side by side: when both give the warning for the same area, it
  // stays on the card only (no doubles, rule 3; Fable second look and code review 2027-01-01). Phones show one at a time.
  function spawOnce() {
    const sp = $("skSpotAvy"), card = $("avCard"), c = card && !card.hidden ? card.querySelector(".av-spaw") : null;
    if (sp) for (const w of sp.querySelectorAll(".av-spaw")) w.classList.toggle("av-same", !!(c && c.dataset.a && c.dataset.a === w.dataset.a));
  }
  const staleWarn = (f, site) => spawWarn(f) + (avyStale(f) ? `<div class="av-warn">Saved copy from ${esc(janF(f) ? issuedAt(avyAge(f), true) : whenFmt(avyAge(f), { weekday: "short", hour: "numeric", minute: "2-digit" }))}: a newer forecast may be out. Check ${esc((site || AVY_SITE.ca).host)} before you go.</div>` : "");
  // An expired bulletin (past Avalanche Canada's "valid until": no signal for a while, or not updated): still readable
  // on the cards, said plainly with that time, and no slope colours from it (alex 2026-11-21).
  const fcExpired = (f) => !example && !!f && !!f.validUntil && new Date(f.validUntil) < new Date();
  const expiredWarn = (f, site) => `<div class="av-warn av-expired">This forecast expired ${esc(janF(f) ? issuedAt(f.validUntil, true) : whenFmt(f.validUntil, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}: the slopes are no longer coloured. Check ${site.host} for the latest.</div>`;
  // Only today and later: Avalanche Canada's bulletins list a few days from the day they were issued, so the first
  // day can be yesterday (alex 2026-11-09: "no mistakes are allowed"). Each day's "date" is its local date; a day
  // without a date (none so far) is kept. Run again when the app comes back after midnight.
  const localDay = () => new Date().toLocaleDateString("en-CA");
  let trimmedFor = "";
  const trimKey = (d) => [...new Set([localDay(), ...((d && d.areas) || []).map((a) => (a.forecast ? fcDay(a.forecast) + (janOver(a.forecast) ? "x" : "") : ""))])].sort().join();   // every area's own today
  // A Japan Avalanche Network rating counts until 10 p.m. in Japan the day it came out (its own rule: after that not shown
  // and not kept). By that day, also for a file saved on the phone before the app knew the rule.
  const janOver = (f) => { const d = janF(f) && (((f.allDays || f.days || [])[0]) || {}).date; return !!d && !(Date.now() < Date.parse(`${d}T22:00:00+09:00`)); };
  function trimDays(d) {
    (d.areas || []).forEach((a) => {
      if (janOver(a.forecast)) { a.ended = a.forecast.validUntil || a.ended; a.forecast = null; }   // ended: notify.js
      const f = a.forecast;
      if (janF(f)) Object.assign(f, { problems: [], advice: [], summaries: {}, confidence: "", highlights: "" });   // ratings only, also from a file saved before that rule
      if (!f || !f.days) return;
      // Each date on its named day, once (a saved copy made before acDay() has the UTC dates).
      if (!f.allDays) { f.allDays = f.days; f.allDays.forEach((x) => { if (x.date) x.date = acDay(x.date, x.label); }); }
      // Japan's day named in the page's language (the data job writes it in English).
      if (/^jan-/.test(f.id || "")) f.allDays.forEach((x) => { if (/^\d{4}-\d\d-\d\d$/.test(x.date || "")) x.label = whenFmt(x.date + "T12:00", { weekday: "short", month: "short", day: "numeric" }); });
      if (!f.tz && /^jan-/.test(f.id || "")) f.tz = "Asia/Tokyo";
      const today = fcDay(f);
      f.days = f.allDays.filter((x) => !x.date || x.date >= today);
    });
    if (!d.example) trimmedFor = trimKey(d);   // the real forecast's (the example has its own days)
  }
  function prepAreas(d) {
    trimDays(d);
    (d.areas || []).forEach((a) => {
      a.polys = (a.rings || []).map((r) => { const pts = []; for (let i = 0; i < r.length; i += 2) pts.push([r[i], r[i + 1]]); return pts; });
      const all = a.polys.flat();
      a.box = all.length ? [Math.min(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[0])), Math.max(...all.map((p) => p[1]))] : null;
      a.bands = bandsFor(a);
      // Bit masks of the aspects named in the problems, per elevation band.
      a.mask = { alp: 0, tln: 0, btl: 0 };
      // A problem's own pairs when the bulletin gave them apart (p.ae, acPairs), else every aspect at every elevation.
      (a.forecast?.problems || []).forEach((p) => (p.ae ? p.ae.map((x) => x.split("_")) : (p.elevations || []).flatMap((b) => (p.aspects || []).map((s) => [s, b])))
        .forEach(([s, b]) => { if (b in a.mask && ASPECTS.includes(s)) a.mask[b] |= 1 << ASPECTS.indexOf(s); }));
    });
    return d;
  }
  function loadAvy() {
    if (avy || avyLoading) return avyLoading;
    avyLoading = fetch("data/avalanche.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => { janRaw = janText(d); janAt = Date.now(); avy = prepAreas(d); avyAt = Date.now(); refreshAvy(); return avyLive().catch(() => {}); })
      .catch((e) => { avyErr = e.message; renderForecast(); })
      .finally(() => { avyLoading = null; });
    return avyLoading;
  }
  // A read that failed (no signal when Skiing opened) is tried again when the signal is back, when the app is taken out
  // again and every minute while it's on screen (Skiing bug hunt 2026-12-10, B12a: the error stayed until the app was
  // closed, with the signal long back). Only after a failure: nothing is read twice at opening.
  const avyRetry = () => { if (avyErr && !avy && !avyLoading && sport === "ski") { avyErr = ""; loadAvy(); } };
  window.addEventListener("online", avyRetry);
  function inPoly(lat, lon, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ay, ax] = poly[i], [by, bx] = poly[j];
      if ((ay > lat) !== (by > lat) && lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  }
  function areaAt(lat, lon) {
    for (const a of (example ? exampleData() : avy)?.areas || []) {
      if (!a.box || lat < a.box[0] || lat > a.box[2] || lon < a.box[1] || lon > a.box[3]) continue;
      if (a.polys.some((p) => inPoly(lat, lon, p))) return a;
    }
    return null;
  }
  // The nearest area with a forecast, within 300 km: { a, km } (distance to its outline's corners, close enough). jp: the
  // nearest of Japan's areas, with a rating now or not, to its outline's sides (its corners can be 20 km apart).
  function nearestArea(lat, lon, jp) {
    let best = null;
    const k = Math.cos((lat * Math.PI) / 180);
    for (const a of avy?.areas || []) {
      if (!a.box || (jp ? !/^jan-/.test(a.id || "") : !a.forecast || !a.forecast.days?.length || fcExpired(a.forecast))) continue;
      if (lat < a.box[0] - 3 || lat > a.box[2] + 3 || lon < a.box[1] - 6 || lon > a.box[3] + 6) continue;
      for (const p of a.polys) for (let i = 0; i < p.length; i++) {
        let y = p[i][0] - lat, x = (p[i][1] - lon) * k;
        if (jp) { const [y1, x1] = p[(i + 1) % p.length], dy = y1 - lat - y, dx = (x1 - lon) * k - x, l = dy * dy + dx * dx, t = l ? Math.max(0, Math.min(1, -(y * dy + x * dx) / l)) : 0; y += t * dy; x += t * dx; }
        const km = Math.hypot(y, x) * 111;
        if (km <= 300 && (!best || km < best.km)) best = { a, km };
      }
    }
    return best;
  }
  // The day shown is a date, the same one on the whole map and in every card: bulletins can start on different days
  // (one issued this afternoon for tomorrow beside one still on today), and a day by its place in each list mixed them.
  // pickDate: a day picked on the card or asked for (a tour "tomorrow"), until it's past. Otherwise the first day of the
  // forecast in the middle of the map (or the nearest one). An area without that date shows nothing for it, never
  // another day's rating. Days without a date (none so far) go by their place in the list (day).
  function midForecast() {
    const c = map.getCenter(), at = areaAt(c.lat, c.lng);
    return (at && at.forecast && at.forecast.days && at.forecast.days.length ? at.forecast : !example && nearestArea(c.lat, c.lng)?.a.forecast) || null;
  }
  const midDay = () => { const f = midForecast(); return f ? fcDay(f) : localDay(); };   // today there
  let dayJan = false, dayGuess = false;   // dayGuess: the day shown is by the phone's own date (no forecast there, or a saved copy that doesn't name its zone)
  function syncDay() {
    if (avy && trimmedFor !== trimKey(avy)) { trimDays(avy); exampleCache = null; }   // Japan's ratings off every card at their end, not at the next minute's check
    const data = example ? exampleData() : avy;
    if (!data) return dayDate;
    const f = midForecast(), today = f ? fcDay(f) : localDay(), jan = !!f && isJan(f);
    if (pickDate && pickDate < today) pickDate = "";
    if (pickDate) return (dayDate = pickDate);
    // A less exposed way on the map keeps the day it was found for: moving the map to a forecast that starts on another
    // day doesn't find it again (a long search nobody asked for). A day picked on the card still does. A tour hidden
    // from the map (or not shown since the app opened) leaves the day alone.
    const sp = sport === "ski" && (plan.show || plan.on) ? safePath() : null, spDay = sp && sp.av && sp.av.date;
    if (spDay && spDay >= (today < localDay() ? today : localDay())) return (dayDate = spDay);
    // No forecast near (far from every area): the day already shown, or today.
    if (!f) {
      if (dayDate && dayDate >= localDay()) return dayDate;
      dayGuess = true;
      return (dayDate = localDay());
    }
    // Between Japan and Canada, a day apart: never the other country's day kept, nor the phone's own (a day ahead of B.C.).
    // A saved copy with no time zone goes by the phone's date too: the live bulletin, which has one, picks again (live
    // check 2026-12-25: a phone on Tokyo time kept Saturday from the saved copy once Friday's ratings came in).
    const zone = jan || !!f.tz, crossed = jan !== dayJan || (dayGuess && zone);
    dayJan = jan; dayGuess = !zone;
    // The day shown stays while the forecast in the middle has it (fewer changes going back and forth over a line).
    if (dayDate && !crossed && f.days.some((x) => x.date === dayDate)) return dayDate;
    const x = f.days[Math.min(day, f.days.length - 1)];
    return (dayDate = (x && x.date) || "");
  }
  const dayOf = (f) => {
    if (!f || !f.days || !f.days.length) return null;
    if (dayDate && f.days.every((x) => x.date)) return f.days.find((x) => x.date === dayDate) || null;
    return f.days[Math.min(day, f.days.length - 1)] || null;
  };
  // Avalanche Canada's early season bulletin (no danger ratings): readable on the cards even when its days are past.
  const isEarly = (f) => !!f && !!(f.early || /early.?season/i.test(f.title || ""));
  // A bulletin with no level on any day, in words: early season, no forecast (Avalanche Québec out of season), or no
  // rating given (Haines Pass 2026-11-27, which isn't the early season bulletin). A saved copy without the words: by
  // its title.
  const unratedLine = (f) => {
    const kinds = new Set((f.allDays || f.days || []).flatMap((x) => Object.values(x.no || {})));
    return kinds.has("early") || (!kinds.size && isEarly(f)) ? "No danger ratings yet: it's early season." : kinds.has("nofc") ? "No forecast for this area right now." : "This bulletin gives no danger ratings.";
  };
  const hasForecasts = () => (avy?.areas || []).some((a) => a.forecast && (a.forecast.days?.length || isEarly(a.forecast)));

  // A made-up forecast to try the shading out of season, clearly marked as an example.
  let exampleCache = null;
  function exampleData() {
    if (exampleCache) return exampleCache;
    const box = (s, w, n, e) => [s, w, s, e, n, e, n, w, s, w];
    const today = new Date();
    const dayN = (i) => { const d = new Date(today); d.setDate(d.getDate() + i); return { date: d.toLocaleDateString("en-CA"), label: d.toLocaleDateString(undefined, { weekday: "long" }) }; };
    const fc = (title, days, problems) => ({ title, url: "https://avalanche.ca/map", issued: today.toISOString(), validUntil: "", highlights: "Example only. This is not a real forecast.", days, problems, summaries: {} });
    return (exampleCache = prepAreas({ example: true, areas: [
      { id: "ex-s2s", name: "Sea to Sky (example)", rings: [box(49.25, -124.0, 50.62, -122.55)], forecast: fc("Sea to Sky (example)",
        [{ ...dayN(0), alp: 3, tln: 3, btl: 2 }, { ...dayN(1), alp: 3, tln: 2, btl: 1 }, { ...dayN(2), alp: 2, tln: 2, btl: 1 }],
        [{ type: "Wind Slab", aspects: ["n", "ne", "e"], elevations: ["alp", "tln"], likelihood: "Likely", size: "1-2", comment: "Example: fresh wind slabs on lee slopes below ridgecrests." },
          { type: "Persistent Slab", aspects: ["n", "ne", "e", "se", "s", "sw", "w", "nw"], elevations: ["alp"], likelihood: "Possible", size: "2-3", comment: "Example: a buried weak layer that can be triggered from thin spots." }]) },
      { id: "ex-sci", name: "South Coast Inland (example)", rings: [box(50.42, -122.55, 51.25, -121.7)], forecast: fc("South Coast Inland (example)",
        [{ ...dayN(0), alp: 2, tln: 2, btl: 1 }, { ...dayN(1), alp: 2, tln: 2, btl: 1 }, { ...dayN(2), alp: 2, tln: 1, btl: 1 }],
        [{ type: "Storm Slab", aspects: ["n", "ne", "e", "se", "s", "sw", "w", "nw"], elevations: ["alp", "tln"], likelihood: "Possible", size: "1-1.5", comment: "Example." }]) },
    ] }));
  }

  // Avalanche Canada's aspect and elevation diagram: rings for alpine (inside), treeline and below treeline (outside).
  function rose(p) {
    const R = [0, 13, 26, 39], cx = 40, cy = 40, pt = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)].map((v) => v.toFixed(1)).join(" ");
    let s = "";
    BANDS.forEach(([b], ring) => ASPECTS.forEach((asp, k) => {
      const a0 = ((k * 45 - 22.5) * Math.PI) / 180, a1 = ((k * 45 + 22.5) * Math.PI) / 180, r0 = R[ring], r1 = R[ring + 1];
      const on = p.ae ? p.ae.includes(`${asp}_${b}`) : p.elevations.includes(b) && p.aspects.includes(asp);
      const d = r0 ? `M${pt(r0, a0)} L${pt(r1, a0)} A${r1} ${r1} 0 0 1 ${pt(r1, a1)} L${pt(r0, a1)} A${r0} ${r0} 0 0 0 ${pt(r0, a0)}Z` : `M${cx} ${cy} L${pt(r1, a0)} A${r1} ${r1} 0 0 1 ${pt(r1, a1)}Z`;
      s += `<path d="${d}" fill="${on ? "#2a3b4c" : "#e8ecef"}" stroke="#fff" stroke-width="1"/>`;
    }));
    return `<svg viewBox="0 0 80 88" width="74" height="81" role="img" aria-label="${esc(p.type)}: ${esc(p.aspects.join(", ").toUpperCase())} aspects, ${esc(p.elevations.join(", "))}">${s}<text x="40" y="86" text-anchor="middle" font-size="8" fill="currentColor">N at top</text></svg>`;
  }
  // The Avalanche card (with Touring, or with the slope shading on): today's ratings for the area in the middle of the
  // map, then the problems, the forecaster's notes, riders' reports near the middle of the map and the colour key
  // folded under "More".
  let avMore = false;
  // The avalanche weather on the card: at the alpine height of the forecast area in the middle of the map.
  let cardWx = { key: "", html: "", at: 0 }, wxLast = null;   // wxLast: the last reading shown { key, lat, lon, ele, area, at, html }
  const WX_LIFE = 30 * 60000;   // as weatherRead's: an older one is read again, and never shown for another spot
  let wxOpen = false;
  function cardWeather(c, ele) {
    const lat = Math.round(c.lat * 10) / 10, lon = Math.round(c.lng * 10) / 10, key = `${lat},${lon},${ele}`;
    const opened = (h) => (wxOpen ? h.replace('<details class="av-wxd">', '<details class="av-wxd" open>') : h);
    // The forecast area this spot is in, as known now: the bulletin can come in after the weather (then the kept reading is
    // given its area, or the first move after opening would still blink to "Loading").
    const areaId = () => (areaAt(c.lat, c.lng) || {}).id || "";
    if (cardWx.key === key && Date.now() - cardWx.at < WX_LIFE) { if (wxLast && wxLast.key === key) wxLast.area = areaId(); return opened(cardWx.html); }
    // The map moved a little: the last reading stays until the new one is in, and its title says it is the last spot's (it
    // blinked back to "Loading" on every move, alex's recording 2027-01-01). Far away (over about 15 km), another forecast area or another height: loading, as before.
    const area = areaId(), near = wxLast && Date.now() - wxLast.at < WX_LIFE && wxLast.ele === ele && wxLast.area === area && Math.hypot(wxLast.lat - lat, (wxLast.lon - lon) * Math.cos(lat * Math.PI / 180)) < 0.15;
    const mine = cardWx = { key, at: Date.now(), html: near ? wxLast.html.replace("</summary>", ` <small class="av-wxold">map's last spot, reading the new one…</small></summary>`) : `<p class="sk-note">Loading the avalanche weather…</p>` };
    const put = (html) => { if (cardWx !== mine) return; cardWx.html = html; const el = $("avWx"); if (el) el.innerHTML = opened(html); };
    // Folded under its title (alex 2026-11-11: keep the panel simple at first); the orange number says how many warning
    // signs are inside. The danger ratings above stay in view.
    const show = (w) => { const a = avyWeather(w, ele), n = a && a.signs ? a.signs.length : 0;
      put(`<details class="av-wxd"><summary>Avalanche weather at ${fmtM(ele)}${n ? `<span class="av-wxn">${n}</span>` : ""}</summary>${signsHtml(a, ele)}${wxNote(w)}${w.readAt && !(w.check && w.check.saved) ? `<p class="sk-note"><span>Weather read</span> <span>${esc(issuedAt(w.readAt))}</span></p>` : ""}</details>`);
      if (cardWx === mine) wxLast = { key, lat, lon, ele, area: areaId(), at: w.readAt || Date.now(), html: cardWx.html }; };
    weather(lat, lon, ele, false, show).then(show).catch(() => put(""));
    return opened(cardWx.html);
  }
  $("avCard").addEventListener("toggle", (e) => { if (e.target.classList && e.target.classList.contains("av-wxd")) wxOpen = e.target.open; }, true);
  function renderForecast() {
    queueMicrotask(spawOnce);
    const card = $("avCard");
    // Shown in Skiing whatever the layers (alex 2026-11-29, Avalanche off in Layers: "We should see the avalanche
    // forcast"): Layers only colours the slopes (the card's Shade slopes). A route's details have their own.
    card.hidden = !(sport === "ski" && $("skDetail").hidden);
    if (card.hidden) return;
    const was = dayDate;
    if (syncDay() !== was) { refreshAvy(); return; }   // another day to show: the map too (refreshAvy draws this card)
    if (!avy && !example && !avyErr) loadAvy();
    if (!minData && !minErr && !minLoading) loadMin().then(renderForecast);
    const data = example ? exampleData() : avy;
    // Short: the day's three ratings and one line of what to do, with everything else one tap away (alex 2026-10-24).
    const shade = `<button type="button" class="av-pill" id="avShade" aria-pressed="${avyOn}"><i class="av-sw" aria-hidden="true"></i>${avyOn ? "Slopes shaded" : "Shade slopes"}</button>`;
    const top = (where) => `<div class="av-top"><h3>⚠ Avalanche</h3>${where ? `<span class="av-where">${where}</span>` : ""}</div>`;
    const c = map.getCenter(), site = avySite(c.lat, c.lng), wxAt = () => ((avy || example) && areaAt(c.lat, c.lng)?.bands || DEFAULT_BANDS).hi;
    const short = (where, msg, ex, extra) => { card.innerHTML = `${top(where)}<p class="av-line">${msg}</p>${jpAlerts(c.lat, c.lng)}${extra || ""}<div id="avWx">${cardWeather(c, wxAt())}</div>${ex ? `<div class="av-foot">${ex === "off" ? `<button type="button" class="av-pill" id="avExOff">Hide example</button>` : `<button type="button" class="av-pill" id="avEx">See an example</button>`}</div>` : ""}`; bindEx(); };
    // A read that failed for lack of signal says so, and is tried again (avyRetry); a file that isn't there says that.
    if (!data) return short("", avyErr ? (/^HTTP/.test(avyErr) ? "The forecast isn't on the site yet." : "Couldn't load the forecast. Check your signal.") : "Loading the forecast…", !!avyErr);
    if (!example && site !== AVY_SITE.jp && !hasForecasts()) return short("", `<span>No forecast right now.</span> <span>${site.season}</span>`, true);
    // Only the area under the map centre: the Chic-Chocs used to show Glacier's forecast. A forecast with no outline
    // (the data job can save one it found by a point) is never shown for a spot it can't be placed on (Skiing bug hunt
    // 2026-12-10, C3: better nothing than another area's rating).
    const area = (example ? null : areaAt(c.lat, c.lng)) || data.areas.find((a) => a.polys.some((p) => inPoly(c.lat, c.lng, p)));
    const f = area && area.forecast;
    // The example on, away from its two boxes (Skiing bug hunt 2026-12-10, B11): it said "No avalanche forecast covers
    // this spot" with nothing about the example and no way to hide it.
    if (example && !area) return short("", "The example forecast is on, and it only covers the map around Whistler. It is not a real forecast.", "off");
    if (site === AVY_SITE.jp && !example && !f) return short(area ? esc(area.name.replace(/ \(Japan\)$/, "")) : "", jpNone(area, c.lat, c.lng), false, localHtml(area, c.lat, c.lng));
    // Outside every forecast area (Whitehorse: Avalanche Canada covers the White Pass only, fix list item 45,
    // 2026-11-02): the nearest forecast, how far, its rating today, and riders' reports near the spot.
    if (!area) {
      // Its rating only when the day shown is today (the words say "today"), never from an expired bulletin.
      const nb = nearestArea(c.lat, c.lng), nd = nb && !fcExpired(nb.a.forecast) && dayOf(nb.a.forecast), r = nd && nd.date === fcDay(nb.a.forecast) ? Math.max(nd.alp || 0, nd.tln || 0, nd.btl || 0) : 0;
      const reps = minData ? (minData.reports || []).filter((m) => map.distance([m.lat, m.lon], c) <= 40000) : [];
      const seen = reps.filter((m) => m.av && m.av.seen).length;
      const days = (minData && minData.days) || 14, nm = nb ? (nb.a.forecast.title || nb.a.name) : "";
      const msg = [NO_AREA,
        nb && (r ? `The nearest is ${nm}, ${uKm(nb.km, 0)} away (${DANGER[r].label.replace(/^\d /, "").toLowerCase()} at its worst today): snow and danger can be very different here.`
          : `The nearest is ${nm}, ${uKm(nb.km, 0)} away: snow and danger can be very different here.`),
        minData && (reps.length ? `${reps.length} rider report${reps.length === 1 ? "" : "s"} within ${uKm(40, 0)} in the last ${days} days${seen ? `, ${seen} with avalanches` : ""}.` : `No rider reports within ${uKm(40, 0)} in the last ${days} days.`)].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join(" ") + ` <a href="https://avalanche.ca/map" target="_blank" rel="noopener">Check avalanche.ca</a>`;
      return short("", msg);
    }
    // Avalanche Canada's early season bulletin stays readable when its days are past (it's valid for weeks).
    const early = isEarly(f);
    // The warning shows here too: a still-valid bulletin with no days left can carry it (code review 2027-01-01).
    if (!f || (!f.days?.length && !early)) return short(esc(area.name), `<span>No forecast for this area right now.</span>`, false,
      // Its issue time comes with it (rule 9, Fable second look 2027-01-01).
      spawWarn(f) + (f && (f.highlights || f.spaw) && !fcExpired(f) ? `${f.highlights ? `<p class="sk-note"><span>${esc(f.highlights)}</span> ${siteLink(site)}</p>` : ""}<p class="sk-note av-issued">${issuedHtml(f)}</p>` : "") + localHtml(area, c.lat, c.lng));
    const d = dayOf(f), expired = fcExpired(f);
    const notes = Object.values(f.summaries || {}).filter(Boolean), rated = example || (f.days || []).some((x) => x.alp || x.tln || x.btl);
    // The row that opens the problems: a line icon (guarded: an old cached line-icons.js) and how many problems there are.
    const moreIcon = window.tfLineName ? window.tfLineName("warn", 18) : "", nProb = (f.problems || []).length;
    // A band with no level says Avalanche Canada's word for it (Early season, No rating...), in grey. A level's word through
    // dangerWord (Skiing bug hunt 2026-12-10, B10): the bare "High" went through the general French list and read "Haut",
    // on this card, the Today line and the native 3D card, where Avalanche Canada says "Élevé".
    const band = (b, n) => { const r = d[b] || 0, x = DANGER[r]; return `<div class="av-band" style="--c:${x.color};--t:${r >= 4 ? "#fff" : "#1a1a1a"}"><b>${esc(r ? dangerWord(r) : noWord(d, b))}</b><span>${n}</span></div>`; };
    // The day is always named (one day too: the native 3D card shows it), pressed when it's the one shown.
    card.innerHTML = `${example ? `<div class="av-warn">EXAMPLE, not a real forecast.</div>` : ""}
      ${expired ? expiredWarn(f, site) : staleWarn(f, site)}
      ${top(esc(f.title || area.name))}
      ${rated ? `<div class="av-days" role="group" aria-label="Day">${f.days.map((x, i) => `<button type="button" data-d="${i}" aria-pressed="${x === d}">${esc(x.label || x.date)}</button>`).join("")}</div>
      ${d ? `<div class="av-bands">${BANDS.map(([b, n]) => band(b, n)).join("")}</div>` : `<p class="av-line">This bulletin has no rating for ${esc(weekday(dayDate))}.</p>`}`
        : `<p class="av-line">${esc(unratedLine(f))}</p>`}
      ${jpAlerts(c.lat, c.lng)}
      <div id="avWx">${cardWeather(c, area.bands.hi)}</div>
      <details id="avMore"${avMore ? " open" : ""}><summary>${moreIcon}<span class="av-mt">${janF(f) ? "Notes and riders' reports" : rated ? "Problems, notes and riders' reports" : "Read the bulletin"}</span>${nProb ? `<span class="av-mn">${nProb} problem${nProb === 1 ? "" : "s"}</span>` : ""}</summary>
        ${f.highlights ? `<p><strong>${esc(f.highlights)}</strong></p>` : ""}
        ${((seen) => (f.problems || []).map((p) => `<div class="av-prob">${rose(p)}<div><b>${esc(p.type)}</b><p>${probWhere(p)}</p><p>${p.likelihood ? "Likelihood: " + esc(likely(p.likelihood)) : ""}${p.size ? " · Size " + esc(p.size) : ""}</p>${probNotes(p, seen)}${p.comment ? `<details><summary>More</summary><p>${esc(p.comment)}</p></details>` : ""}</div></div>`).join(""))(new Set())}
        ${(f.problems || []).length ? `<p class="sk-note">Each rose shows where a problem is: dark parts are the slopes facing that way (north at the top), the middle ring is the alpine, then treeline, then below treeline.</p>` : ""}
        ${adviceHtml(f)}
        ${localHtml(area, c.lat, c.lng)}
        ${notes.length ? `<h5>Forecaster's notes</h5>${notes.map((s) => `<p>${esc(s)}</p>`).join("")}` : ""}
        ${minHtml([{ lat: c.lat, lon: c.lng }])}
        ${avyOn ? `<h5>Slope colours</h5><ul class="av-legend">${DANGER.slice(1).map((x, i) => `<li><i style="background:${x.color}"></i>${janF(f) ? "" : `<i class="av-dk" style="background:${STRIPES(i + 1, 2)}"></i>`}${x.label}</li>`).join("")}</ul>
        ${janF(f) ? "" : `<p class="sk-note av-native">Stripes: the slope faces a direction ${esc(avyWho(f))} names in this bulletin's problems for its band. The colour under the stripes is still the band's rating.</p>`}
        ${allWays(f).length ? `<p class="sk-note av-native"><span>This bulletin's problems face every direction in these bands, so every shaded slope there is striped:</span> ${allWays(f).map((b) => `<b>${esc(b)}</b>`).join(", ")}</p>` : ""}
        <p class="sk-note av-native">Slopes of 25° and more, in the colour of ${esc(avyWhose(f))} rating for their band, never changed by the app. Treeline is about ${IMP() ? `${fmtM(area.bands.lo).replace(" ft", "")}-${fmtM(area.bands.hi)}` : `${area.bands.lo}-${area.bands.hi} m`} here (an estimate, so check both ratings near a band edge). Where you go is your decision and your risk.</p>
        <p class="sk-note av-native">Zoomed far out, this shading is coarse: it can colour ground that is not steep and miss small steep slopes. Zoom in to see a slope.</p>` : ""}
        ${janNote(f)}
      </details>
      <p class="sk-note av-native av-issued" data-issued>${example ? "<span>Example, not a real forecast.</span>" : f.issued ? `<span>Issued</span> <span>${esc(issuedAt(f.issued, janF(f)))}</span> <span>by ${esc(avyOwner(f, c.lat, c.lng))}, for the middle of the map.</span>` : `<span>From ${esc(avyOwner(f, c.lat, c.lng))}, for the middle of the map.</span>`}</p>
      <div class="av-foot">${shade}${example ? `<button type="button" class="av-pill" id="avExOff">Hide example</button>` : rated ? "" : `<button type="button" class="av-pill" id="avEx">Example</button>`}<a class="av-pill" href="${esc(f.url || site.url)}" target="_blank" rel="noopener">${site.host} ↗</a></div>`;
    card.querySelectorAll(".av-days button").forEach((b) => b.addEventListener("click", () => { const x = f.days[+b.dataset.d]; if (x && x.date) pickDate = x.date; else day = +b.dataset.d; refreshAvy(); }));
    $("avMore").addEventListener("toggle", (e) => { avMore = e.currentTarget.open; });
    bindEx();
  }
  // The avalanche card in one line, for the map's peek line on phones (hidden in the pane, where the full card is on top).
  function syncNow() {
    const card = $("avCard"), b = $("skNow");
    if (!b) return;
    const bands = [...card.querySelectorAll(".av-band")].map((x) => [x.querySelector("b")?.textContent || "", x.querySelector("span")?.textContent || "", x.getAttribute("style") || ""]);
    const line = card.querySelector(".av-line"), exp = card.querySelector(".av-expired");
    // The ratings' day, named when it isn't today (a day picked, a tour asked for tomorrow, an evening bulletin).
    const on = card.querySelector('.av-days button[aria-pressed="true"]'), dayT = on && dayDate && dayDate !== midDay() ? on.textContent.trim() : "";
    // An expired bulletin's ratings are on the card under its warning, never on this line as if current.
    const html = card.hidden ? "" : exp ? `<span>⚠ <b>Avalanche:</b> ${esc(exp.textContent.split(/\s?:\s/)[0].trim())}</span>`
      // The ratings in their colours, as on the card (alex 2026-11-25: "today avalanche forecast with the color"): the
      // card's own bands, copied as they are, so the line never says anything the card (Avalanche Canada) doesn't.
      // The simulated example says so on this line too (Skiing bug hunt 2026-12-10, B11: its ratings stood here unmarked).
      : bands.length ? `<span>⚠ <b>Avalanche</b>${example ? ` · <span>Example</span>` : ""}${dayT ? ` · <span class="sk-nb-day">${esc(dayT)}</span>` : ""}</span><span class="sk-nb-row">${bands.map(([r, n, st]) => `<span class="sk-nb" style="${esc(st)}"><b>${esc(r)}</b><small>${esc(n)}</small></span>`).join("")}</span>`
      : line ? `<span>⚠ <b>Avalanche:</b> ${esc(line.textContent.split(/\.\s/)[0].replace(/\.$/, ""))}</span>` : "";   // first sentence: the card under it has the rest
    if (b.innerHTML !== html) b.innerHTML = html;
    b.hidden = !html;
    // Another day's ratings: the box's "Today" heading goes, the line names the day (Skiing review 2026-12-01: "TODAY /
    // Avalanche · Wednesday" once Wednesday was picked). The map's line on phones copies this one: it goes by .sk-nb-day (alex's recording 2026-12-29, Monday
    // night: "TODAY / Avalanche · Tuesday").
    b.classList.toggle("sk-now-day", !!(dayT && bands.length));
  }
  new MutationObserver(syncNow).observe($("avCard"), { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  $("skNow").addEventListener("click", () => { const c = $("avCard"); if (!c.hidden && window.tfPanelScrollTo) window.tfPanelScrollTo(c); });
  function bindEx() {
    const b = $("avEx"); if (b) b.addEventListener("click", () => { example = true; refreshAvy(); });
    const off = $("avExOff"); if (off) off.addEventListener("click", () => { example = false; refreshAvy(); });
    const sh = $("avShade"); if (sh) sh.addEventListener("click", () => avyBtn.click());
  }

  // ---------- slope shading ----------
  // Terrain heights: AWS Terrain Tiles (Terrarium colour code), 256 px, up to zoom 14 here.
  const DEM = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  const demCache = new Map();
  // With no signal: what the browser still holds of it. 0.25 s, and once one takes longer none are asked for half a minute.
  let heldSlow = 0;
  function heldTile(url) {
    if (Date.now() - heldSlow < 30000) return Promise.reject(new Error("not saved"));
    const ac = new AbortController(), t = setTimeout(() => { heldSlow = Date.now(); ac.abort(); }, 250);
    return fetch(url, { cache: "force-cache", signal: ac.signal }).finally(() => clearTimeout(t));
  }
  window.addEventListener("online", () => { heldSlow = hungAt = 0; });
  function demTile(z, x, y) {
    const key = `${z}/${x}/${y}`;
    if (demCache.has(key)) { const p = demCache.get(key); demCache.delete(key); demCache.set(key, p); return p; }
    // An area's saved heights first, straight from its files; with no signal then what the browser still holds.
    // Through the page's offline helper each one waited behind the map's own pictures (alex 2026-12-28: This spot
    // stayed on "Reading the terrain…").
    const off = !navigator.onLine, F = (off || localStorage.getItem("tf-offline-areas")) && window.tfFiles, url = DEM(z, x, y);
    const p = (F ? F.offline.match(url, true).then((r) => r || (off ? heldTile(url) : fetch(url))) : fetch(url)).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); }).then(createImageBitmap).then((bmp) => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 256;
      const cx = cv.getContext("2d", { willReadFrequently: true });
      cx.drawImage(bmp, 0, 0, 256, 256);
      const px = cx.getImageData(0, 0, 256, 256).data, e = new Float32Array(65536);
      for (let i = 0; i < 65536; i++) e[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
      e.z = z;
      return e;
    });
    p.catch(() => demCache.delete(key));
    demCache.set(key, p);
    if (demCache.size > 80) demCache.delete(demCache.keys().next().value);
    return p;
  }
  // Heights for a tile. With no connection, Skiing's offline areas only have the terrain down to zoom 12 (OFFLINE_DEM_Z):
  // a closer tile is then cut from the one that holds it, up to 3 zooms out, and enlarged. E.z says which zoom the
  // heights really come from, so the slope maths can allow for the coarser detail.
  // from: zooms out to start at (the avalanche shading is painted past the terrain's own deepest zoom).
  async function dem(z, x, y, from = 0) {
    for (let up = from; ; up++) {
      try {
        const P = await demTile(z - up, x >> up, y >> up);
        if (!up) return P;
        const s = 2 ** up, ox = ((x % s) * 256) / s, oy = ((y % s) * 256) / s, E = new Float32Array(65536);
        for (let py = 0; py < 256; py++) for (let px = 0; px < 256; px++) {
          const fx = Math.min(254.999, ox + (px + 0.5) / s - 0.5), fy = Math.min(254.999, oy + (py + 0.5) / s - 0.5);
          const x0 = Math.max(0, Math.floor(fx)), y0 = Math.max(0, Math.floor(fy)), ax = Math.max(0, fx - x0), ay = Math.max(0, fy - y0), i = y0 * 256 + x0;
          E[py * 256 + px] = (P[i] * (1 - ax) + P[i + 1] * ax) * (1 - ay) + (P[i + 256] * (1 - ax) + P[i + 257] * ax) * ay;
        }
        E.z = z - up;
        return E;
      } catch (e) { if (up >= from + 3 || z - up <= 8) throw e; }
    }
  }
  // This spot: no signal is given 0.1 s, one that hangs instead of failing (one bar, Wi-Fi with no internet) 1 s, then the
  // coarser heights saved with an area, where there are some (after 0.1 s for the next half minute: a spot asks more than once).
  let hungAt = 0;
  async function demSpot(z, x, y) {
    const net = dem(z, x, y), F = window.tfFiles;
    if (!F || !localStorage.getItem("tf-offline-areas")) return net;
    let got = false;
    net.then(() => { got = true; }, () => {});
    const late = new Promise((ok) => setTimeout(ok, !navigator.onLine || Date.now() - hungAt < 30000 ? 100 : 1000)).then(async () => {
      for (let up = 1; up <= 3; up++) if (await F.offline.has(DEM(z - up, x >> up, y >> up))) { if (!got && navigator.onLine && Date.now() - hungAt >= 30000) hungAt = Date.now(); return dem(z, x, y, up); }
      return net;
    });
    return Promise.race([net, late]);
  }
  // The heights This spot reads (zoom 13), fetched once the map rests, close up: a tap then only counts, no download
  // (alex 2026-12-28, recording: "Reading the terrain…" for 4.2 s). The six nearest the middle at most, kept in demCache.
  // demTile, not demSpot: a slow one here must not make the next tap settle for an area's coarser saved heights.
  let aheadT = 0;
  const demAhead = () => { clearTimeout(aheadT); aheadT = setTimeout(() => {
    if (sport !== "ski" || map.getZoom() < 13 || !navigator.onLine || document.hidden || (navigator.connection && navigator.connection.saveData)) return;
    const b = map.getBounds(), c = map.getCenter(), n = 2 ** 13, X = (lo) => ((lo + 180) / 360) * n, Y = (la) => { const s = Math.sin((la * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n; };
    const mx = X(c.lng), my = Y(c.lat), far = ([x, y]) => (x + 0.5 - mx) ** 2 + (y + 0.5 - my) ** 2, near = [];
    for (let x = Math.floor(mx) - 2; x <= mx + 2; x++) for (let y = Math.floor(my) - 2; y <= my + 2; y++) if (x + 1 > X(b.getWest()) && x < X(b.getEast()) && y + 1 > Y(b.getNorth()) && y < Y(b.getSouth())) near.push([x, y]);
    near.sort((p, q) => far(p) - far(q)).slice(0, 6).forEach(([x, y]) => demTile(13, x, y).catch(() => {}));
    const gl = window.tfGlaciers; if (gl && gl.ensure) gl.ensure(c.lat, c.lng).catch(() => {});   // the card's glacier line
  }, 300); };
  map.on("moveend", demAhead); ["tf:sport", "online"].forEach((k) => window.addEventListener(k, demAhead)); document.addEventListener("visibilitychange", demAhead); demAhead();
  const tileLat = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / 2 ** z; return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };
  const tileLon = (x, z) => (x / 2 ** z) * 360 - 180;
  const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const COLORS = DANGER.map((d) => rgb(d.color)), DARK_RGB = DARK.map(rgb);
  // Problem-aspect stripes: one dark stripe STRIPE_W pixels wide every STRIPE pixels, running bottom-left to top-right
  // (the 3D maps: STRIPE_3D_W every STRIPE_3D).
  const STRIPE = 9, STRIPE_W = 4, STRIPE_3D = 16, STRIPE_3D_W = 7;
  // The deepest zoom of the terrain heights (Mapzen Terrain Tiles), and of the avalanche shading's own pictures.
  const DEM_MAX = 15, AVY_MAX = 16;
  // Pixels at low zoom are hundreds of metres wide, which flattens slopes: ask for a little less steepness there
  // (every painter multiplies its measured angle by 25 / minSlope(z): 1.03 at zoom 11, 1.1 at 10, 1.25 at 9, 1.3 at 8).
  // Skiing bug hunt 2026-12-10 (B1): measured on whole zoom 8 tiles at Whistler (8/40/86), Rogers Pass (8/44/85) and
  // Banff (8/45/85), 0.1 degree steps: these keep each angle class's share of the ground the same as at zoom 12
  // (25 degrees and up at Whistler: 51.9% at zoom 12; 51.8, 52.1, 52.3, 51.9% at zooms 11 to 8). The old 21, 17, 13
  // and 10 (x1.19, 1.47, 1.92, 2.5) showed 61, 69, 76 and 83% there, and 45 degrees and up on 40% of the ground at
  // zoom 9 against 4.7% zoomed in. Zooms 11 to 9 are Hiking's and Hunting's own numbers (measured 2026-12-01);
  // zoom 8 (only the avalanche shading is painted there) matched at 1.30 Whistler, 1.32 Rogers Pass, 1.34 Banff.
  // Only the angle test moves: the rating painted is still the band's own. ski-terrain.js keeps the same line.
  const minSlope = (z) => (z >= 12 ? 25 : 25 / (z === 11 ? 1.03 : z === 10 ? 1.1 : z === 9 ? 1.25 : 1.3));
  // The avalanche shading alone asks for less when zoomed out (alex 2026-12-11, "In between, with a zoom-in note"):
  // halfway between the measured numbers above and the old ones (x1.11, 1.29, 1.59, 1.9 at zooms 11 to 8). With the
  // measured numbers a zoom 10 pixel (about 100 m) left 9% of the real 30 degree ground unshaded, and zoom 8 22%; halfway
  // leaves 5% and 7% (the old ones 3% and 4%), and shades 56% and 72% of the Whistler square against 44% zoomed in
  // (the old ones 65% and 82%). The key says the shading is coarse when zoomed out. The rating painted is still the
  // band's own; Slope angle, Slope direction and Flat ground keep the measured numbers.
  const avySlope = (z) => (z >= 12 ? 25 : 25 / (z === 11 ? 1.11 : z === 10 ? 1.29 : z === 9 ? 1.59 : 1.9));
  // Ground layers painted here, for the iPhone's own 3D map (native-ground.js asks for the same pictures, so the colours
  // are the web's exactly): window.tfGround[id] = { paint(z, x, y) -> picture, on(), ver(), min, max, opacity, z, credit,
  // keep }, and "tf:ground" when one goes on or off or is drawn again.
  const groundAdd = (id, g) => { (window.tfGround = window.tfGround || {})[id] = g; };
  // The iPhone's own 3D map keeps the pictures on the phone between app opens, by their address (with the version), and
  // shows a kept one before asking again, or instead with no signal. Versions here that count from 0 at each page load
  // (the avalanche forecast, new snow, the snow forecast) carry this page load's own mark, so an address can never
  // bring back an earlier day's picture.
  const LOAD = Date.now().toString(36);
  const groundChanged = () => window.dispatchEvent(new Event("tf:ground"));
  // Under the phone's own map (native-map.js: html.tf-under) the flat map's layers are hidden: its painted layers wait
  // (an empty tile) instead of painting the same slopes a second time beside native 3D's own pictures, and are painted
  // as soon as the flat map shows again. done() a moment later: Leaflet only takes a tile once createTile has returned.
  const underNative = () => document.documentElement.classList.contains("tf-under");
  const flatWaiting = new Set();
  function flatTile(grid, fn, c, done) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 256;
    if (underNative()) { flatWaiting.add(grid); setTimeout(() => done(null, cv), 0); return cv; }
    fn(c.z, c.x, c.y).then((img) => { cv.getContext("2d").putImageData(img, 0, 0); done(null, cv); }, (e) => done(e, cv));
    return cv;
  }
  new MutationObserver(() => {
    if (!flatWaiting.size || underNative()) return;
    for (const g of flatWaiting) if (g._map) g.redraw();
    flatWaiting.clear();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  // wide: the 3D maps' stripes (web 3D and the phones' own 3D), wider and further apart than on the flat map, so a
  // slope seen at an angle still shows even stripes instead of thin wavy lines (alex 2026-11-26).
  // signal: native 3D no longer needs this picture (it moved on, or asked for a newer version): stops before the pixels.
  async function paint(z, x, y, wide, signal) {
    const P = wide ? STRIPE_3D : STRIPE, W = wide ? STRIPE_3D_W : STRIPE_W;
    const data = example ? exampleData() : avy;
    const out = new ImageData(256, 256);
    if (!data || (signal && signal.aborted)) return out;
    // The forecast areas reaching into the tile, in the order areaAt() reads them (the first one holding a point is
    // its area), each with the day shown (none once its bulletin has expired, alex 2026-11-21) and, for the point
    // tests, only its outline's edges level with the tile (the others can't change inPoly's answer here).
    const tN = tileLat(y, z), tS = tileLat(y + 1, z), tW = tileLon(x, z), tE = tileLon(x + 1, z), near = [];
    for (const a of data.areas) {
      if (!a.box || a.box[0] > tN || a.box[2] < tS || a.box[1] > tE || a.box[3] < tW) continue;
      const rings = a.polys.map((p) => {
        const r = [];
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (Math.max(p[i][0], p[j][0]) >= tS && Math.min(p[i][0], p[j][0]) <= tN) r.push(p[i][0], p[i][1], p[j][0], p[j][1]);
        return r;
      });
      near.push({ a, d: fcExpired(a.forecast) ? null : dayOf(a.forecast), rings });
    }
    if (!near.some((n) => n.d)) return out;
    // Each pixel's area, exactly areaAt()'s for its middle (a 16 px block's middle used to colour up to 16 px past a
    // region line with the neighbour's rating): per pixel row, where each outline crosses that latitude (inPoly()'s
    // very sums), then a pixel is inside where an odd number of crossings lie east of it. 0 = no area with a day here.
    const cell = new Uint16Array(65536), lats = new Float64Array(256), lons = new Float64Array(256);
    for (let i = 0; i < 256; i++) { lats[i] = tileLat(y + (i + 0.5) / 256, z); lons[i] = tileLon(x + (i + 0.5) / 256, z); }
    // The first row south of a latitude (rows run south), the first column at or east of a longitude.
    const rowBelow = (v) => { let lo = 0, hi = 256; while (lo < hi) { const m = (lo + hi) >> 1; if (lats[m] < v) hi = m; else lo = m + 1; } return lo; };
    const colFrom = (v) => { let lo = 0, hi = 256; while (lo < hi) { const m = (lo + hi) >> 1; if (lons[m] >= v) hi = m; else lo = m + 1; } return lo; };
    // Each edge crosses the rows whose latitude is from its south end up to (not at) its north end, inPoly()'s
    // (ay > lat) !== (by > lat): found once per edge, so a row only works out the edges on it.
    const outs = [];
    let most = 0;
    near.forEach((n, q) => n.rings.forEach((r) => {
      const from = [], to = [], at = [];
      for (let i = 0; i < r.length; i += 4) {
        const f = rowBelow(Math.max(r[i], r[i + 2])), t = rowBelow(Math.min(r[i], r[i + 2]));
        if (f < t) { from.push(f); to.push(t); at.push(i); }
      }
      if (!at.length) return;
      outs.push({ q, r, from, to, at, order: at.map((_, k) => k).sort((a, b) => from[a] - from[b]), next: 0, on: [] });
      most = Math.max(most, at.length);
    }));
    const xs = new Float64Array(most), claim = new Uint16Array(256);
    let any = false;
    for (let py = 0; py < 256; py++) {
      const lat = lats[py];
      claim.fill(0);
      for (const o of outs) {
        while (o.next < o.order.length && o.from[o.order[o.next]] <= py) o.on.push(o.order[o.next++]);
        let n = 0, k = 0;
        for (const e of o.on) {
          if (o.to[e] <= py) continue;   // south of it now
          o.on[k++] = e;
          const i = o.at[e], r = o.r, ay = r[i], ax = r[i + 1], by = r[i + 2], bx = r[i + 3];
          xs[n++] = ((bx - ax) * (lat - ay)) / (by - ay) + ax;
        }
        o.on.length = k;
        if (!n) continue;
        const c = xs.subarray(0, n).sort();
        // Inside: the runs of pixels with an odd number of crossings east of them, [c[w - 1], c[w]) with n - w odd.
        // The first area holding a pixel keeps it, as areaAt() (an area without a day too: nothing is drawn there).
        for (let w = n & 1 ? 0 : 1; w <= n; w += 2) {
          const p0 = w ? colFrom(c[w - 1]) : 0, p1 = w < n ? colFrom(c[w]) : 256;
          for (let px = p0; px < p1; px++) if (!claim[px]) claim[px] = o.q + 1;
        }
      }
      for (let px = 0; px < 256; px++) { const cl = claim[px]; if (cl && near[cl - 1].d) { cell[py * 256 + px] = cl; any = true; } }
    }
    if (!any) return out;
    // Painted down to zoom 16 from the terrain's zoom 15 heights, smoothed, so close up the stripes stay thin and the
    // edges smooth instead of a zoom 14 picture blown up (alex 2026-11-26: stripes looked thick and blocky up close).
    if (signal && signal.aborted) return out;
    const E = await dem(z, x, y, Math.max(0, z - DEM_MAX)), o = out.data, thr = avySlope(E.z), k = 25 / thr;
    if (signal && signal.aborted) return out;
    for (let py = 0; py < 256; py++) {
      const lat = lats[py], m = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);
      const y0 = py > 0 ? py - 1 : py, y1 = py < 255 ? py + 1 : py;
      for (let px = 0; px < 256; px++) {
        const n = cell[py * 256 + px];
        if (!n) continue;
        const i = py * 256 + px, e = E[i];
        if (e < 0) continue;
        const x0 = px > 0 ? px - 1 : px, x1 = px < 255 ? px + 1 : px;
        const dzdx = (E[py * 256 + x1] - E[py * 256 + x0]) / ((x1 - x0) * m), dzdy = (E[y1 * 256 + px] - E[y0 * 256 + px]) / ((y1 - y0) * m);
        const slope = (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI * k;
        if (slope < 25) continue;
        const { a, d } = near[n - 1];
        const band = e >= a.bands.hi ? "alp" : e >= a.bands.lo ? "tln" : "btl", r = d[band];
        if (!r) continue;
        // Downhill direction: east = -dz/dx, north = +dz/dy (pixel rows run south).
        const asp = ((Math.atan2(-dzdx, dzdy) * 180) / Math.PI + 360) % 360, sector = Math.round(asp / 45) % 8;
        const hit = a.mask[band] & (1 << sector);
        let alpha = slope < 30 ? 0.3 : slope < 45 ? 0.55 : 0.42;
        // Always the band's own rating (alex 2026-11-09: never show a level Avalanche Canada didn't give). Where the slope
        // faces a direction in today's problems for its band: diagonal stripes of the darker shade of that same colour
        // over it (alex 2026-11-26: the plain darker shade was too hard to tell apart, on satellite and winter ground
        // alike). Counted on the whole world's pixels at this zoom, so the stripes run on unbroken from tile to tile.
        // How far into a dark stripe this pixel is, softened over about a pixel at each edge: hard 1-pixel steps shimmered
        // into wavy lines on tilted 3D slopes (alex 2026-11-26), as the 3D map shrinks the pictures at an angle.
        // c: from the middle of the nearest dark stripe, wrapping round the period so both edges soften alike.
        let c = ((x << 8) + px + (y << 8) + py) % P + 0.5 - W / 2;
        if (c > P / 2) c -= P;
        const w = hit ? Math.max(0, Math.min(1, (W / 2 - Math.abs(c)) / Math.SQRT2 + 0.5)) : 0;
        const base = COLORS[r], dk = DARK_RGB[r];
        if (hit) alpha = Math.min(0.7, alpha + 0.12);
        const cr = base[0] + (dk[0] - base[0]) * w, cg = base[1] + (dk[1] - base[1]) * w, cb = base[2] + (dk[2] - base[2]) * w;
        alpha = alpha + (0.9 - alpha) * w;
        const j = i * 4;
        o[j] = cr; o[j + 1] = cg; o[j + 2] = cb; o[j + 3] = alpha * 255;
      }
    }
    return out;
  }

  // The iPhone's own 3D map (native 3D, step 8; native-ground.js and native-avalanche.js): the very same paint() as the
  // 2D and web 3D maps, sent as lossless PNGs, so the colours are Avalanche Canada's band ratings exactly, from one piece
  // of code (avalanche-rules). Only once this phone's app build draws the avalanche card beside it ("tf-native-avy", set
  // when the native map shows it): an older build would get the colours without the card and its warnings.
  const nativeAvyOk = () => { try { return localStorage.getItem("tf-native-avy") === "1"; } catch { return false; } };
  groundAdd("avy", { paint: (z, x, y, signal) => paint(z, x, y, true, signal), on: () => sport === "ski" && avyOn && nativeAvyOk() && !$("avCard").hidden, ver: () => LOAD + "." + ver, min: 8, max: AVY_MAX, opacity: 1, z: 360,
    credit: "Avalanche forecast: Avalanche Canada, Japan Avalanche Network · Terrain: Mapzen Terrain Tiles", keep: false });

  // 2D map layer
  map.createPane("avy").style.zIndex = 360;
  const AvyGrid = L.GridLayer.extend({
    createTile(c, done) { return flatTile(this, paint, c, done); },
  });
  const avyGrid = new AvyGrid({ pane: "avy", minZoom: 8, maxNativeZoom: AVY_MAX, maxZoom: 20, attribution: 'Avalanche forecast: <a href="https://avalanche.ca">Avalanche Canada</a>, <a href="https://nadare.jp">Japan Avalanche Network</a> · Terrain: <a href="https://registry.opendata.aws/terrain-tiles/">Mapzen Terrain Tiles</a>' });
  let avyGridErr = false;
  avyGrid.on("tileerror", () => { avyGridErr = true; });

  // Adds a layer to the 3D map now, or once it's free. isStyleLoaded() is false for as long as any tile is still
  // loading, and "styledata" only comes on a style change, so waiting on those (as before) could wait forever on a
  // 3D map that keeps loading tiles: the shading and slope layers then never showed in 3D (alex, 2026-10-24).
  // Each apply throws while the style isn't ready (getStyle() is empty then: it used to return quietly, so the layer was
  // never added until something else redrew it; Snow forecast stayed off a wide 3D view for minutes, alex 2026-10-29),
  // and is tried again on the next style change or idle, whichever comes first.
  function whenStyle(gl, apply) {
    try { apply(); } catch {
      const again = () => { try { apply(); } catch { return; } gl.off("styledata", again); gl.off("idle", again); };
      gl.on("styledata", again); gl.on("idle", again);
    }
  }
  // 3D map layer, through a tile protocol that paints the same tiles as PNGs.
  let ver = 0, protocol = false, paintWas = "";   // paintWas: paintKey() of the version painted (refreshAvy)
  function sync3d() {
    const gl = window.trailMap3d;
    if (!gl || !window.maplibregl) return;
    if (!protocol) {
      protocol = true;
      maplibregl.addProtocol("tfavy", async (params) => {
        const [z, x, y] = params.url.replace("tfavy://", "").split("?")[0].split("/").map(Number);
        // A picture, not PNG bytes: encoding a canvas on the page waits for the 3D map's drawing (see map3d.js tfdem).
        return { data: await createImageBitmap(await paint(z, x, y, true)) };
      });
    }
    const want = sport === "ski" && avyOn;
    const apply = () => {
      if (!gl.getStyle()) throw new Error("3D style not ready");
      const has = !!gl.getLayer("avy");
      if (!want) { if (has) gl.removeLayer("avy"); if (gl.getSource("avy")) gl.removeSource("avy"); return; }
      const tiles = [`tfavy://{z}/{x}/{y}?v=${ver}`];
      const src = gl.getSource("avy");
      if (src) { if (!src.tiles || src.tiles[0] !== tiles[0]) src.setTiles(tiles); }   // the same address: nothing to paint again
      else gl.addSource("avy", { type: "raster", tiles, tileSize: 256, minzoom: 8, maxzoom: AVY_MAX, attribution: "Avalanche forecast: <a href=\"https://avalanche.ca\">Avalanche Canada</a>, <a href=\"https://nadare.jp\">Japan Avalanche Network</a>" });
      if (!has) gl.addLayer({ id: "avy", type: "raster", source: "avy", paint: { "raster-fade-duration": 0 } }, gl.getLayer("osm-roads") ? "osm-roads" : undefined);
    };
    whenStyle(gl, apply);
  }
  window.addEventListener("tf:map3d", sync3d);

  // ---------- slope angle: any day, with or without a forecast ----------
  // The usual avalanche-terrain colours (as on CalTopo, onX and FATMAP): 27° is about where slabs start to slide,
  // 30-45° is where most avalanches start.
  // Or from 25°, cream to crimson (alex 2026-10-26; named "From 25°", never a competitor's name: alex 2026-12-17, N13). The Canadian colours stay the default: they're the ones
  // Avalanche Canada's courses and CalTopo use.
  const PALETTES = {
    ca: { label: "Canadian", bands: [[27, "27-29°", "#f2e14c", "27°"], [30, "30-34°", "#f59f00", "30°"], [35, "35-39°", "#e8392f", "35°"], [40, "40-44°", "#9c36b5", "40°"], [45, "45°+", "#1c3faa", "45°+"]], alpha: 150 },
    fatmap: { label: "From 25°", bands: [[25, "25-29°", "#fff3a8", "25°"], [30, "30-34°", "#fdc55d", "30°"], [35, "35-39°", "#f98e3d", "35°"], [40, "40-44°", "#e8402f", "40°"], [45, "45°+", "#c2185b", "45°+"]], alpha: 165 },
  };
  let slopePal = store.get("slopePal", "ca") === "fatmap" ? "fatmap" : "ca";
  let SLOPE = PALETTES[slopePal].bands, SLOPE_RGB = SLOPE.map((x) => rgb(x[2]));
  function setSlopePal(k) {
    slopePal = PALETTES[k] ? k : "ca"; store.set("slopePal", slopePal);
    SLOPE = PALETTES[slopePal].bands; SLOPE_RGB = SLOPE.map((x) => rgb(x[2]));
    $("skSlopeKey").innerHTML = "";
    delete thumbs.slope; thumbSlope();
    if (map.hasLayer(slopeGrid)) slopeGrid.redraw();
    const gl = window.trailMap3d;
    if (gl && gl.getSource && gl.getSource("skislope")) gl.getSource("skislope").setTiles([`tfslope://{z}/{x}/{y}?p=${slopePal}`]);
    renderSwitches(); refreshSlope(); renderBars();
  }
  async function paintSlope(z, x, y) {
    const out = new ImageData(256, 256), E = await dem(z, x, y), o = out.data, k = 25 / minSlope(E.z), a = PALETTES[slopePal].alpha;
    for (let py = 0; py < 256; py++) {
      const lat = tileLat(y + (py + 0.5) / 256, z), m = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);
      const y0 = py > 0 ? py - 1 : py, y1 = py < 255 ? py + 1 : py;
      for (let px = 0; px < 256; px++) {
        const i = py * 256 + px;
        if (E[i] < 0) continue;
        const x0 = px > 0 ? px - 1 : px, x1 = px < 255 ? px + 1 : px;
        const dzdx = (E[py * 256 + x1] - E[py * 256 + x0]) / ((x1 - x0) * m), dzdy = (E[y1 * 256 + px] - E[y0 * 256 + px]) / ((y1 - y0) * m);
        const slope = ((Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI) * k;
        if (slope < SLOPE[0][0]) continue;
        const c = SLOPE_RGB[slope >= 45 ? 4 : slope >= 40 ? 3 : slope >= 35 ? 2 : slope >= 30 ? 1 : 0], j = i * 4;
        o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = a;
      }
    }
    return out;
  }
  map.createPane("skislope").style.zIndex = 355;
  const SlopeGrid = L.GridLayer.extend({
    createTile(c, done) { return flatTile(this, paintSlope, c, done); },
  });
  const slopeGrid = new SlopeGrid({ pane: "skislope", minZoom: 9, maxNativeZoom: 14, maxZoom: 20, attribution: 'Slope angle: <a href="https://registry.opendata.aws/terrain-tiles/">Mapzen Terrain Tiles</a>' });
  let slopeProtocol = false;
  function syncSlope3d() {
    const gl = window.trailMap3d;
    if (!gl || !window.maplibregl) return;
    if (!slopeProtocol) {
      slopeProtocol = true;
      maplibregl.addProtocol("tfslope", async (params) => {
        const [z, x, y] = params.url.replace("tfslope://", "").split("?")[0].split("/").map(Number);
        return { data: await createImageBitmap(await paintSlope(z, x, y)) };   // a picture, not PNG bytes (see avy above)
      });
    }
    const want = sport === "ski" && shown.has("slope");
    const apply = () => {
      if (!gl.getStyle()) throw new Error("3D style not ready");
      const has = !!gl.getLayer("skislope");
      if (!want) { if (has) gl.removeLayer("skislope"); if (gl.getSource("skislope")) gl.removeSource("skislope"); return; }
      if (!gl.getSource("skislope")) gl.addSource("skislope", { type: "raster", tiles: [`tfslope://{z}/{x}/{y}?p=${slopePal}`], tileSize: 256, minzoom: 9, maxzoom: 14, attribution: "Slope angle: Mapzen Terrain Tiles" });
      if (!has) gl.addLayer({ id: "skislope", type: "raster", source: "skislope", paint: { "raster-fade-duration": 0 } }, gl.getLayer("avy") ? "avy" : gl.getLayer("osm-roads") ? "osm-roads" : undefined);
    };
    whenStyle(gl, apply);
  }
  window.addEventListener("tf:map3d", syncSlope3d);
  function refreshSlope() {
    const want = sport === "ski" && shown.has("slope");
    groundChanged();
    if (want && !map.hasLayer(slopeGrid)) slopeGrid.addTo(map);
    else if (!want && map.hasLayer(slopeGrid)) map.removeLayer(slopeGrid);
    syncSlope3d();
    const key = $("skSlopeKey");
    key.hidden = !want;
    if (want && !key.innerHTML) key.innerHTML = `<b>Slope angle</b>${SLOPE.map((x) => `<span><i style="background:${x[2]}"></i>${x[1]}</span>`).join("")}`;
  }

  groundAdd("skislope", { paint: paintSlope, on: () => sport === "ski" && shown.has("slope"), ver: () => slopePal + ".b1" /* .b1: kept pictures painted with the old zoom 9 to 11 angle numbers are not shown again (Skiing bug hunt 2026-12-10, B1) */, min: 9, max: 14, opacity: 1, z: 355, credit: "Slope angle: Mapzen Terrain Tiles", keep: true });

  // ---------- slope direction ----------
  // A map layer painted tile by tile from the terrain, on the flat map and on the 3D map (the same tiles as pictures).
  function paintedLayer(id, paintFn, o) {
    map.createPane(id).style.zIndex = o.z;
    const Grid = L.GridLayer.extend({
      createTile(c, done) { return flatTile(this, paintFn, c, done); },
    });
    const grid = new Grid({ pane: id, minZoom: o.minZoom, maxNativeZoom: o.maxNative || 14, maxZoom: 20, opacity: o.opacity || 1, attribution: o.attribution });
    let proto = false, want = false;
    const url = () => `tf${id}://{z}/{x}/{y}?v=${o.ver ? o.ver() : 0}`;
    function sync3d() {
      const gl = window.trailMap3d;
      if (!gl || !window.maplibregl) return;
      if (!proto) {
        proto = true;
        maplibregl.addProtocol("tf" + id, async (params) => {
          const [z, x, y] = params.url.replace(`tf${id}://`, "").split("?")[0].split("/").map(Number);
          return { data: await createImageBitmap(await paintFn(z, x, y)) };   // a picture, not PNG bytes (see avy above)
        });
      }
      const apply = () => {
        if (!gl.getStyle()) throw new Error("3D style not ready");
        const has = !!gl.getLayer(id);
        if (!want) { if (has) gl.removeLayer(id); if (gl.getSource(id)) gl.removeSource(id); return; }
        const src = gl.getSource(id);
        if (!src) gl.addSource(id, { type: "raster", tiles: [url()], tileSize: 256, minzoom: o.minZoom, maxzoom: o.maxNative || 14, attribution: o.attribution3d || "Terrain: Mapzen Terrain Tiles" });
        else if (src.tiles && src.tiles[0] !== url()) later3d(src);
        if (!has) gl.addLayer({ id, type: "raster", source: id, paint: { "raster-fade-duration": 0, "raster-opacity": o.opacity || 1 } }, gl.getLayer("avy") ? "avy" : gl.getLayer("osm-roads") ? "osm-roads" : undefined);
      };
      whenStyle(gl, apply);
    }
    // A new picture of the layer in 3D (Snow forecast after more points came in, the hourly update) loads every tile
    // of it again and repaints all the ground under it. At most once every 4 s, and not in the first 5 s back in the
    // app or while it's away: alex's iPhone restarted in 3D right after turning on Snow and rain forecast and right
    // after coming back to the app (2026-10-30), when everything else on the map is loading too.
    let lastSet = 0, setT = 0, shownAt = 0;
    document.addEventListener("visibilitychange", () => { if (!document.hidden) shownAt = Date.now(); });
    function later3d(src) {
      const wait = Math.max(lastSet + 4000, shownAt + 5000) - Date.now();
      if (wait <= 0 && !document.hidden) { lastSet = Date.now(); src.setTiles([url()]); return; }
      if (!setT) setT = setTimeout(() => { setT = 0; sync3d(); }, Math.max(wait, 1000));
    }
    window.addEventListener("tf:map3d", sync3d);
    // The iPhone's own 3D map asks for the same pictures (native-ground.js). "b1" (was "0"; Skiing bug hunt 2026-12-10, B1):
    // the phones keep these pictures between app opens by this version, and those painted with the old zoom 9 to 11
    // angle numbers must not come back.
    groundAdd(id, { paint: paintFn, on: () => want, ver: () => (o.ver ? LOAD + "." + o.ver() : "b1"), min: o.minZoom, max: o.maxNative || 14, opacity: o.opacity || 1, z: o.z, credit: o.attribution3d || "Terrain: Mapzen Terrain Tiles", keep: !o.ver });
    const set = (on) => {
      if (want !== on) groundChanged();
      want = on;
      if (on && !map.hasLayer(grid)) grid.addTo(map);
      else if (!on && map.hasLayer(grid)) map.removeLayer(grid);
      sync3d();
    };
    set.redraw = () => { if (map.hasLayer(grid)) grid.redraw(); sync3d(); groundChanged(); };   // after o.ver() changed
    return set;
  }
  // Slope direction (as CalTopo and onX shade it): slopes of 25° and more coloured by the way they face, so the
  // forecast's problem aspects (its rose) can be found on the map.
  const ASPECT_COLORS = ["#1c7ed6", "#0ca678", "#74b816", "#fab005", "#f76707", "#e03131", "#ae3ec9", "#5c5fd6"];
  const ASPECT_RGB = ASPECT_COLORS.map(rgb);
  async function paintAspect(z, x, y) {
    const out = new ImageData(256, 256), E = await dem(z, x, y), o = out.data, k = 25 / minSlope(E.z);
    for (let py = 0; py < 256; py++) {
      const lat = tileLat(y + (py + 0.5) / 256, z), m = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);
      const y0 = py > 0 ? py - 1 : py, y1 = py < 255 ? py + 1 : py;
      for (let px = 0; px < 256; px++) {
        const i = py * 256 + px;
        if (E[i] < 0) continue;
        const x0 = px > 0 ? px - 1 : px, x1 = px < 255 ? px + 1 : px;
        const dzdx = (E[py * 256 + x1] - E[py * 256 + x0]) / ((x1 - x0) * m), dzdy = (E[y1 * 256 + px] - E[y0 * 256 + px]) / ((y1 - y0) * m);
        if (((Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI) * k < 25) continue;
        const c = ASPECT_RGB[Math.round((((Math.atan2(-dzdx, dzdy) * 180) / Math.PI + 360) % 360) / 45) % 8], j = i * 4;
        o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = 140;
      }
    }
    return out;
  }
  const aspectLayer = paintedLayer("skiaspect", paintAspect, { z: 356, minZoom: 9, attribution: 'Slope direction: <a href="https://registry.opendata.aws/terrain-tiles/">Mapzen Terrain Tiles</a>' });
  function refreshTerrainLayers() {
    const a = sport === "ski" && shown.has("aspect");
    aspectLayer(a);
    const key = $("skLayerKey");
    key.hidden = !a;
    key.innerHTML = a ? `<div class="sk-keyrow"><b>Slope faces</b>${ASPECTS.map((s2, i) => `<span><i style="background:${ASPECT_COLORS[i]}"></i>${s2.toUpperCase()}</span>`).join("")}</div>` : "";
  }

  // ---------- flats and elevation bands (FATMAP's Flats and Elevation layers) ----------
  // Flats: ground under 5°, where you skate, pole or skin out (and a splitboard goes back to walk mode).
  const FLAT_DEG = 5, FLAT_RGB = rgb("#20c997");
  async function paintFlats(z, x, y) {
    const out = new ImageData(256, 256), E = await dem(z, x, y), o = out.data, k = 25 / minSlope(E.z);
    for (let py = 0; py < 256; py++) {
      const lat = tileLat(y + (py + 0.5) / 256, z), m = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** z);
      const y0 = py > 0 ? py - 1 : py, y1 = py < 255 ? py + 1 : py;
      for (let px = 0; px < 256; px++) {
        const i = py * 256 + px;
        if (E[i] < 0) continue;   // the sea
        const x0 = px > 0 ? px - 1 : px, x1 = px < 255 ? px + 1 : px;
        const dzdx = (E[py * 256 + x1] - E[py * 256 + x0]) / ((x1 - x0) * m), dzdy = (E[y1 * 256 + px] - E[y0 * 256 + px]) / ((y1 - y0) * m);
        if (((Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI) * k >= FLAT_DEG) continue;
        const j = i * 4;
        o[j] = FLAT_RGB[0]; o[j + 1] = FLAT_RGB[1]; o[j + 2] = FLAT_RGB[2]; o[j + 3] = 115;
      }
    }
    return out;
  }
  // Elevation bands: the forecast's below treeline, treeline and alpine, at the heights used for the forecast area
  // there (ski-terrain.js bandsFor), with a dark line where one band meets the next.
  const ELEV = [["btl", "Below treeline", "#40c057", 55], ["tln", "Treeline", "#fcc419", 75], ["alp", "Alpine", "#9775fa", 85]];
  const ELEV_RGB = ELEV.map((x) => rgb(x[2]));
  async function paintElev(z, x, y) {
    if (!avy && !avyErr) await (loadAvy() || Promise.resolve()).catch(() => {});
    const out = new ImageData(256, 256), E = await dem(z, x, y), o = out.data;
    if (elevFrom === null) elevFrom = elevWas;
    // The forecast area (its band heights) is looked up at the corners of each 16 px block: a block whose 4 corners
    // are in the same area takes that area's heights; one a forecast area line runs through looks up each pixel.
    // Skiing bug hunt 2026-12-10 (C5): it was looked up once, at the block's middle, so up to 16 px beside an area
    // line were drawn with the neighbour's band heights. 17 x 17 corner lookups in place of 16 x 16 middles.
    // areaAt()'s own answer (the first area in order whose outline holds the point, inPoly()'s sums), worked out from
    // only the outline edges level with this tile and not wholly west of it: the others can't change the answer here,
    // and the full outlines (thousands of points) for every pixel beside a line took up to 220 ms a tile. Measured
    // 2026-12-11 on 25 zoom 10 tiles around Whistler, outlines at 25 m: 1.8 ms a tile (6.9 ms the slowest, on an area
    // line), against 3.4 ms (3.8 ms) for the old one lookup per block on the full outlines.
    const tN = tileLat(y, z), tS = tileLat(y + 1, z), tW = tileLon(x, z), tE = tileLon(x + 1, z), near = [];
    for (const a of (avy && (example ? exampleData() : avy).areas) || []) {
      if (!a.box || a.box[0] > tN || a.box[2] < tS || a.box[1] > tE || a.box[3] < tW) continue;
      near.push([a, a.polys.map((p) => {
        const r = [];
        for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (Math.max(p[i][0], p[j][0]) >= tS && Math.min(p[i][0], p[j][0]) <= tN && Math.max(p[i][1], p[j][1]) >= tW) r.push(p[i][0], p[i][1], p[j][0], p[j][1]);
        return r;
      })]);
    }
    const areaHere = (lat, lon) => {
      for (const [a, rings] of near) {
        if (lat < a.box[0] || lat > a.box[2] || lon < a.box[1] || lon > a.box[3]) continue;
        for (const r of rings) {
          let inside = false;
          for (let i = 0; i < r.length; i += 4) if ((r[i] > lat) !== (r[i + 2] > lat) && lon < ((r[i + 3] - r[i + 1]) * (lat - r[i])) / (r[i + 2] - r[i]) + r[i + 1]) inside = !inside;
          if (inside) return a;
        }
      }
      return null;
    };
    const B = 16, C = B + 1, corner = new Array(C * C), bands = new Array(B * B);
    for (let cy = 0; cy < C; cy++) for (let cx = 0; cx < C; cx++) corner[cy * C + cx] = areaHere(tileLat(y + cy / B, z), tileLon(x + cx / B, z));
    for (let by = 0; by < B; by++) for (let bx = 0; bx < B; bx++) {
      const a = corner[by * C + bx];
      bands[by * B + bx] = a !== corner[by * C + bx + 1] || a !== corner[(by + 1) * C + bx] || a !== corner[(by + 1) * C + bx + 1] ? null : a ? a.bands : DEFAULT_BANDS;
    }
    // A line can enter and leave a block through one side and leave its 4 corners in the same area (review of PR 1267:
    // up to 235 px of a zoom 9 tile kept the neighbour's heights). So every block an outline edge passes through is
    // looked up pixel by pixel too: the edges are walked in steps of 2 px at most.
    const n2 = 2 ** z, pxOf = (lon) => ((lon + 180) / 360 * n2 - x) * 256, pyOf = (lat) => { const r = (lat * Math.PI) / 180; return ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * n2 - y) * 256; };
    for (const [, rings] of near) for (const r of rings) for (let i = 0; i < r.length; i += 4) {
      const x0 = pxOf(r[i + 1]), y0 = pyOf(r[i]), x1 = pxOf(r[i + 3]), y1 = pyOf(r[i + 2]);
      if (Math.max(x0, x1) < 0 || Math.min(x0, x1) > 256 || Math.max(y0, y1) < 0 || Math.min(y0, y1) > 256) continue;
      const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(len / 2));
      // only the part of a long edge that can be inside the tile
      let t0 = 0, t1 = 1;
      if (len > 512) { const dx = x1 - x0, dy = y1 - y0; for (const [p0, d] of [[x0, dx], [y0, dy]]) if (d) { const a = (-2 - p0) / d, b = (258 - p0) / d; t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b)); } }
      for (let k = Math.floor(t0 * n); k <= Math.ceil(t1 * n) && k <= n; k++) {
        const px = x0 + ((x1 - x0) * k) / n, py = y0 + ((y1 - y0) * k) / n;
        if (px >= 0 && px < 256 && py >= 0 && py < 256) bands[(py >> 4) * B + (px >> 4)] = null;
      }
    }
    const bandIx = (i, b) => (E[i] >= b.hi ? 2 : E[i] >= b.lo ? 1 : 0);
    const own = (px, py) => { const a = areaHere(tileLat(y + (py + 0.5) / 256, z), tileLon(x + (px + 0.5) / 256, z)); return a ? a.bands : DEFAULT_BANDS; };
    for (let py = 0; py < 256; py++) for (let px = 0; px < 256; px++) {
      const i = py * 256 + px;
      if (E[i] < 0) continue;
      const b = bands[(py >> 4) * B + (px >> 4)] || own(px, py), v = bandIx(i, b), j = i * 4;
      const edge = (px < 255 && bandIx(i + 1, b) !== v) || (py < 255 && bandIx(i + 256, b) !== v);
      if (edge) { o[j] = 33; o[j + 1] = 37; o[j + 2] = 41; o[j + 3] = 210; continue; }
      const c = ELEV_RGB[v];
      o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = ELEV[v][3];
    }
    return out;
  }
  const flatsLayer = paintedLayer("skiflats", paintFlats, { z: 354, minZoom: 11, attribution: 'Flats: <a href="https://registry.opendata.aws/terrain-tiles/">Mapzen Terrain Tiles</a>' });
  // Skiing bug hunt 2026-12-10 (C5): elevVer never went up, so bands painted before the forecast areas were read (or
  // with outlines or band heights since replaced) stayed on the map and on the phones' own 3D. Now a new version and
  // a repaint whenever the areas' outlines or band heights change (elevSync, called by refreshAvy), if a picture was
  // painted from the earlier ones (elevFrom: what the oldest picture since the last repaint was painted from), so the
  // first read of the forecast at opening repaints nothing.
  let elevVer = 0, elevWas = "", elevFrom = null;
  const elevSync = () => {
    const d = example ? exampleData() : avy;
    const sig = d && d.areas ? d.areas.map((a) => `${a.id}:${a.bands ? a.bands.lo + "-" + a.bands.hi : ""}:${a.box ? a.box.join(",") : ""}:${a.polys ? a.polys.reduce((n, p) => n + p.length, 0) : 0}`).join("|") : "";
    if (sig === elevWas) return;
    elevWas = sig;
    if (elevFrom === null || elevFrom === sig) return;
    elevFrom = null; elevVer++;
    elevLayer.redraw();
  };
  const elevLayer = paintedLayer("skielev", paintElev, { z: 353, minZoom: 9, ver: () => elevVer, attribution3d: "Elevation bands (estimate): avalanche forecast areas, Mapzen Terrain Tiles", attribution: 'Elevation bands (estimate): avalanche forecast areas, <a href="https://registry.opendata.aws/terrain-tiles/">Mapzen Terrain Tiles</a>' });

  // ---------- snow on the map: new snow and the snow forecast (FATMAP's Live snow) ----------
  // Open-Meteo's weather model (free, no key) on a grid of points, a tenth of a degree apart close up (coarser zoomed
  // out), asked 100 points at a time; each map tile blends the 4 grid points around each pixel. Kept for 2 hours.
  // Open-Meteo allows 600 places a minute from one phone or computer (loam, weather cards and this share it). The 3D map
  // asks for far more tiles than the flat one (out to Vancouver Island from Squamish: ~700 places in a few seconds), so
  // the last requests were refused and their squares stayed bare for an hour: dark patches and a dark far distance in the
  // pale snow tint, which looked like the map never loaded (alex, 2026-10-29). Now at most SNOW_PER_MIN places a minute
  // are asked, a refused or failed request is asked again (after the minute, up to 4 times), and a tile drawn before all
  // its points came is drawn again once they're in.
  // Open-Meteo also stops answering for the rest of the hour after 5,000 places (and the day after 10,000), shared with
  // loam and the weather cards; a refused request can't even be read, so the app can't tell which limit it was. A few
  // hours of panning the 3D map got there and Whistler stayed dark inside a pale tint (alex 2026-10-29: "it lag"). So
  // the grid is kept on the phone for 2 hours (opening the app again asks nothing), at most SNOW_PER_HOUR places an
  // hour are asked, refusals in a row wait longer each time (1, 10, then 30 minutes), and a square whose points are
  // missing is coloured from the points around it instead of left bare.
  const SNOW_CM = [[1, "#d0ebff"], [5, "#91a7ff"], [10, "#748ffc"], [20, "#9775fa"], [30, "#da77f2"], [50, "#f783ac"], [80, "#e64980"]];
  const SNOW_RGB = SNOW_CM.map(([v, c]) => [v, ...rgb(c)]);
  // Rain in the same layers, in greens (alex 2026-10-29: "if it is rain in the valley you can show it in the same layer
  // as snow"): where less than 1 cm of snow comes, the rain (mm) is coloured instead, so the valleys aren't left bare.
  const RAIN_MM = [[1, "#d3f9d8"], [5, "#8ce99a"], [10, "#51cf66"], [25, "#2f9e44"], [50, "#1b6e30"]];
  const RAIN_RGB = RAIN_MM.map(([v, c]) => [v, ...rgb(c)]);
  const MIX = "#ffe066", MIX_RGB = rgb(MIX);   // snow and rain mixed, each under its first step (paintSnowBy)
  const LOW = "#dee2e6", LOW_RGB = rgb(LOW);   // under 1 cm of snow and under 1 mm of rain
  // Tiles stop at zoom 10 (maxNative): the grid is 7-11 km between points, so closer tiles only drew the same colours
  // with 4x as many pieces, and every piece arriving repaints the 3D ground under it (half the 3D map's lag with Snow
  // forecast on, measured over Whistler).
  // Far away (the 3D map's horizon) a point every half degree is plenty, and every degree at zoom 7 and out.
  const snowStep = (z) => (z >= 9 ? 0.1 : z >= 8 ? 0.5 : 1);
  // tf:snowGrid2 since 2026-11-10 (the hours themselves, for the split by height); the old tf:snowGrid goes.
  // tf:snowGrid3 since the Skiing bug hunt 2026-12-10 (B2): the hours are now the middle of three models, and a grid
  // kept from before (one model's) must not be painted under the new key.
  const SNOW_KEEP_MS = 2 * 3600000, SNOW_SAVE = "tf:snowGrid3", SNOW_USE = "tf:snowUse";   // not synced settings
  try { localStorage.removeItem("tf:snowGrid"); localStorage.removeItem("tf:snowGrid2"); } catch {}
  // Skiing bug hunt 2026-12-10 (B2): the snow layers asked Open-Meteo with no model named, so every hour was one model's
  // (NOAA's GFS over the Coast: 14 mm of water in the last 24 h at 50.1, -122.9 on 2026-12-11, where Environment Canada's
  // GEM gave 32 and ECMWF 27). Now the same three models as every weather card (wxcheck.js: tfWx.withModels names them,
  // JMA in GEM's place in Japan), in the same single request per 100 places, and each hour's water, freezing level and
  // temperature is the middle value of the models that gave one (3 values x 3 models = 9 a place, under the 10 that
  // Open-Meteo counts as one call, so the places-a-minute sums above stay true). Open-Meteo has the freezing level
  // from GFS only for these models: it is used as before, next to Environment Canada's own snow level (slFill).
  const snowUrl = (u) => (window.tfWx && window.tfWx.withModels ? window.tfWx.withModels(u) : u);
  const snowMid = (cols, q) => {
    const v = [];
    for (const c of cols) if (typeof c[q] === "number" && isFinite(c[q])) v.push(c[q]);
    if (!v.length) return null;
    v.sort((a, b) => a - b);
    return v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  };
  // A span's total is the middle of the models' own totals, not the sum of each hour's middle (review of PR 1267: three
  // models with 12 mm each in hours 1-3, 3-5 and 5-7 add up to 8 mm hour by hour, under every model). The hours keep
  // their middle values (when it falls), and each span gets the factor that brings their sum to the middle total:
  // { k: { span: factor } }. Where the hours' middles hold nothing but the middle total does (the models agree on
  // the amount and not on one hour of it), the span takes the hours of the model with the middle total: { x: { span: rows } }.
  function snowFit(P, FZ, T, w) {
    const k = {}, x = {};
    for (const span in SNOW_SPANS) {
      const [a, b] = SNOW_SPANS[span];
      const tot = P.map((c, m) => { let t = 0, any = false; for (let q = a; q < b && q < c.length; q++) if (typeof c[q] === "number" && isFinite(c[q])) { t += c[q]; any = true; } return any ? [t, m] : null; }).filter(Boolean).sort((p, q) => p[0] - q[0]);
      if (!tot.length) continue;
      const mid = tot.length % 2 ? tot[tot.length >> 1][0] : (tot[tot.length / 2 - 1][0] + tot[tot.length / 2][0]) / 2;
      let sum = 0;
      for (const r of w) if (r[0] >= a && r[0] < b) sum += r[1];
      if (sum >= 0.5 || (sum > 0 && mid < 0.5)) { const f = mid / sum; if (Math.abs(f - 1) > 0.02) k[span] = Math.round(f * 1000) / 1000; }
      else if (mid >= 0.5) {
        const c = P[tot[tot.length >> 1][1]], rows = [];
        for (let q = a; q < b && q < c.length; q++) if (c[q] >= 0.05) { const fz = snowMid(FZ, q), t = snowMid(T, q); rows.push([q, Math.round(c[q] * (mid / tot[tot.length >> 1][0]) * 10) / 10, fz == null ? null : Math.round(fz / 10) * 10, t == null ? null : Math.round(t * 10) / 10]); }
        x[span] = rows;
      }
    }
    const out = {};
    if (Object.keys(k).length) out.k = k;
    if (Object.keys(x).length) out.x = x;
    return out;
  }
  // One value's hours from each model of an answer: its own key (no model named) or "name_model" keys.
  const snowCols = (h, name) => Object.keys(h).filter((x) => x === name || x.startsWith(name + "_")).map((x) => h[x]).filter(Array.isArray);
  // "step|i|j" -> { e: the point's height (m), w: its wet hours [hour (0 = 24 h ago, 24 = now), mm, freezing level m or
  // null, °C at height e, Environment Canada's snow level m or null (filled in when it comes, slFill)], at, t0: the
  // first hour (ms) } or { err, at }. Snow and rain at any height come from those (snowTable).
  const snowGrid = new Map();
  const snowAsk = new Map();    // waiting to be asked: key -> { lat, lon, done: [resolve], tries }
  // 450 a minute (was 250; Open-Meteo allows 600 a minute per phone, shared with the weather cards): a move to a new
  // area at zoom 10 asks about 150-300 places, and with 250 the second view of a session often waited a minute.
  const SNOW_PER_MIN = 450, SNOW_PER_HOUR = 2000, SNOW_TRIES = 4, SNOW_WAIT_MS = 800;
  let snowTimer = 0, snowVer = 0, snowPause = 0, snowRefused = 0, snowSaveT = 0;
  let snowSent = [];   // [time, places] in the last hour, kept on the phone so opening the app again counts them
  try {
    const now = Date.now();
    snowSent = (JSON.parse(localStorage.getItem(SNOW_USE)) || []).filter((x) => now - x[0] < 3600000);
    for (const [k, e, w, at, t0, kf, xf] of JSON.parse(localStorage.getItem(SNOW_SAVE)) || []) if (now - at < SNOW_KEEP_MS) snowGrid.set(k, { e, w, at, t0, ...(kf ? { k: kf } : {}), ...(xf ? { x: xf } : {}) });
  } catch {}
  const snowSave = () => {
    if (snowSaveT) return;
    snowSaveT = setTimeout(() => {
      snowSaveT = 0;
      const now = Date.now(), keep = [];
      for (const [k, v] of snowGrid) if (!v.err && now - v.at < SNOW_KEEP_MS) keep.push([k, v.e, v.w, v.at, v.t0, v.k || 0, v.x || 0]);
      // Each point keeps its wet hours (about 20 numbers a rainy day), so fewer points fit than before: the latest 1,500.
      try { localStorage.setItem(SNOW_SAVE, JSON.stringify(keep.slice(-1500))); localStorage.setItem(SNOW_USE, JSON.stringify(snowSent)); } catch {}
    }, 3000);
  };
  // A sooner call wins (the coarse points of a new view mustn't wait for the timer set for the next minute's room).
  let snowTimerAt = 0;
  const snowLater = (ms) => {
    const at = Math.max(Date.now() + ms, snowPause);
    if (snowTimer && snowTimerAt <= at) return;
    clearTimeout(snowTimer);
    snowTimerAt = at; snowTimer = setTimeout(snowFlush, at - Date.now());
  };
  function snowFlush() {
    snowTimer = 0;
    const now = Date.now();
    if (now < snowPause) return snowLater(snowPause - now);
    snowSent = snowSent.filter((x) => now - x[0] < 3600000);
    const used = (ms) => snowSent.reduce((a, x) => a + (now - x[0] < ms ? x[1] : 0), 0);
    const room = Math.min(SNOW_PER_MIN - used(60000), SNOW_PER_HOUR - used(3600000));
    // Close-up points first: a wide 3D view asks hundreds of far-away ones first, which used up the minute's places
    // before the mountains in front were asked (Whistler stayed bare for 2 minutes in a test).
    // alex 2026-11-14 recording ("weather dont load", Golden): the queue was in step order only, so after a move the
    // places of the views before went first, each minute's room used up on them, and the view on screen waited
    // minutes. Now the finest step first, then the closest to the middle of the map.
    // Close-up places well off the map now (a view left behind) wait in the queue until the map comes back to them.
    const c = map.getCenter(), far = (k, w) => (w.lat - c.lat) ** 2 + ((w.lon - c.lng) * Math.cos((c.lat * Math.PI) / 180)) ** 2;
    const near = map.getBounds().pad(0.75), wanted = ([k, w]) => parseFloat(k) >= 0.5 || near.contains([w.lat, w.lon]);
    // The half-degree points (a coarse first picture of a new area, see paintSnowBy) may go 100 over the minute's
    // room: a handful per view, still well under Open-Meteo's 600.
    const fine = [...snowAsk.entries()].filter(wanted).sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]) || far(...a) - far(...b));
    const all = fine.slice(0, Math.max(0, room));
    const extra = Math.min(SNOW_PER_MIN + 100 - used(60000), SNOW_PER_HOUR - used(3600000)) - all.length;
    if (extra > 0) all.push(...fine.slice(all.length).filter(([k]) => parseFloat(k) >= 0.5).slice(0, extra));
    for (const [k] of all) snowAsk.delete(k);
    if ([...snowAsk.entries()].some(wanted)) {
      // The next time some room frees up: a minute after the oldest of this minute's, or of this hour's when that's full.
      const full = SNOW_PER_HOUR - used(3600000) <= 0, from = snowSent.find((x) => now - x[0] < (full ? 3600000 : 60000));
      snowLater(from ? Math.max(1000, from[0] + (full ? 3600000 : 60000) - now) : 1000);
    }
    for (let s = 0; s < all.length; s += 100) {
      const part = all.slice(s, s + 100);
      snowSent.push([now, part.length]);
      fetch(snowUrl(`${WX}?latitude=${part.map(([, p]) => p.lat.toFixed(3)).join(",")}&longitude=${part.map(([, p]) => p.lon.toFixed(3)).join(",")}&hourly=precipitation,freezing_level_height,temperature_2m&past_hours=24&forecast_hours=73&timezone=GMT`))
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then((j) => {
          snowRefused = 0;
          const list = Array.isArray(j) ? j : [j];
          part.forEach(([k, p], i) => {
            const pt = list[i], h = pt && pt.hourly, w = [];
            const P = h ? snowCols(h, "precipitation") : [], FZ = h ? snowCols(h, "freezing_level_height") : [], T = h ? snowCols(h, "temperature_2m") : [];
            if (P.length) for (let q = 0; q < P[0].length; q++) {
              const mm = snowMid(P, q);
              if (!(mm >= 0.05)) continue;
              const fz = snowMid(FZ, q), t = snowMid(T, q);
              w.push([q, Math.round(mm * 10) / 10, fz == null ? null : Math.round(fz / 10) * 10, t == null ? null : Math.round(t * 10) / 10]);
            }
            const t0 = h && h.time ? Date.parse(h.time[0] + "Z") : null;
            const fit = P.length > 1 ? snowFit(P, FZ, T, w) : null;
            snowGrid.set(k, P.length ? { e: pt.elevation ?? null, w, at: Date.now(), t0, ...(fit || {}) } : { err: true, at: Date.now() });
            slFill(k);
            p.done.forEach((d) => d());
          });
          barsSoon();   // the key says when it was read
          snowSave();
        })
        .catch(() => {
          // Refused (too many this minute, hour or day) or no signal: asked again later, waiting longer after each
          // refusal in a row. The tiles already drew what they had (missing squares filled from around them).
          const wait = [65000, 600000, 1800000][Math.min(2, snowRefused++)];
          snowPause = Math.max(snowPause, Date.now() + wait);
          part.forEach(([k, p]) => {
            if (++p.tries < SNOW_TRIES) { const w = snowAsk.get(k); if (w) w.done.push(...p.done); else snowAsk.set(k, p); return; }
            snowGrid.set(k, { err: true, at: Date.now() - SNOW_KEEP_MS + 10 * 60000 }); p.done.forEach((d) => d());   // asked again in 10 min
          });
          snowSave();
          snowLater(snowPause - Date.now());
        });
    }
    snowSave();
  }
  // Environment Canada's snow level for a grid point's wet hours from now on, written into them when it comes; the
  // point's tables are worked out again and the tiles repainted.
  function slFill(k) {
    const v = snowGrid.get(k);
    if (!v || v.err || !v.t0 || v.slAsked) return;
    v.slAsked = true;
    const [st, i, j] = k.split("|").map(Number), now = Date.now();
    const rows = (v.w || []).filter((r) => r[4] === undefined && v.t0 + r[0] * 3600000 > now - 3 * 3600000);
    if (!rows.length) return;
    eccSnowLevels(i * st, j * st, rows.map((r) => v.t0 + r[0] * 3600000), st >= 0.5).then((sl) => {
      let any = false;
      rows.forEach((r, n) => { r[4] = sl[n] == null ? null : Math.round(sl[n] / 10) * 10; if (sl[n] != null) any = true; });
      if (any) { v.tb = null; snowSave(); snowRedraw(); }
    }).catch(() => {});
  }
  map.on("moveend", () => { if (snowAsk.size) snowLater(150); });   // places left waiting off the map, back on it
  function snowPoint(step, i, j) {
    const k = `${step}|${i}|${j}`, v = snowGrid.get(k);
    if (v && Date.now() - v.at < SNOW_KEEP_MS) { slFill(k); return Promise.resolve(v); }
    return new Promise((ok) => {
      const w = snowAsk.get(k) || { lat: i * step, lon: j * step, done: [], tries: 0 };
      w.done.push(() => ok(snowGrid.get(k)));
      snowAsk.set(k, w);
      snowLater(150);   // the tiles of one view are all asked for at once: all of them, so the close ones go first
    });
  }
  // Tiles drawn with points still missing are drawn again when those come (all of them at once, under a second later).
  // A tile doesn't wait longer than SNOW_WAIT_MS (one Open-Meteo answer): a waiting tile holds one of the map's
  // download places, which the Winter photos need too. It waited 3 s before, and the ground filled in slower after
  // each move (alex's recording, 2026-10-29); it now draws the coarse grid or the points around meanwhile.
  // When the points painted on screen were read: the oldest of them, 0 with none yet.
  function snowReadAt() {
    const st = snowStep(map.getZoom()), b = map.getBounds().pad(0.05), now = Date.now();
    let fine = 0, any = 0;   // (3D can paint another step than the flat map's zoom asks for)
    for (const [k, v] of snowGrid) {
      if (v.err || now - v.at >= SNOW_KEEP_MS) continue;
      const [s, i, j] = k.split("|").map(Number);
      if (!b.contains([i * s, j * s])) continue;
      if (!any || v.at < any) any = v.at;
      if (s === st && (!fine || v.at < fine)) fine = v.at;
    }
    return fine || any;
  }
  let snowAgain = 0;
  const snowRedraw = () => { if (!snowAgain) snowAgain = setTimeout(() => { snowAgain = 0; snowVer++; snowLayersRedraw(); }, 700); };
  // Snow (cm) and rain (mm) at every 100 m of height from 0 to 5,000 m at one grid point, over a span of its hours,
  // split hour by hour at each height by snowShare. Kept on the point (worked out once per span).
  // Skiing bug hunt 2026-12-10 (B2): an hour's water is what fell in the hour BEFORE its time, and hour 24 is the hour
  // the clock is in now. So the last 24 h are hours 1 to 24 (0 to 23 took in the hour 25 hours back and left out the
  // latest one), and the forecast starts at hour 25 (24 is already past, and was counted in both).
  const SNOW_SPANS = { f: [1, 25], n1: [25, 49], n2: [25, 73], n: [25, 97] }, SNOW_NL = 51;
  function snowTable(v, span) {
    const tb = v.tb || (v.tb = {});
    if (tb[span]) return tb[span];
    const [a, b] = SNOW_SPANS[span], out = new Float32Array(2 * SNOW_NL);
    const own = v.x && v.x[span], f = own ? 1 : (v.k && v.k[span]) || 1;   // snowFit: the span's total is the middle of the models' totals
    for (const [q, mm0, fz, t, sl] of own || v.w || []) {
      if (q < a || q >= b) continue;
      const mm = mm0 * f;
      for (let l = 0; l < SNOW_NL; l++) {
        const sh = snowShare(l * 100, fz, t, v.e, sl) ?? 0;
        out[l] += mm * sh * CM_PER_MM; out[SNOW_NL + l] += mm * (1 - sh);
      }
    }
    return (tb[span] = out);
  }
  // A table's snow and rain at height e: [cm, mm].
  const atHeight = (tb, e) => {
    const f = Math.max(0, Math.min(SNOW_NL - 1.001, e / 100)), l = Math.floor(f), t = f - l;
    return [tb[l] * (1 - t) + tb[l + 1] * t, tb[SNOW_NL + l] * (1 - t) + tb[SNOW_NL + l + 1] * t];
  };
  const mixTables = (ts, ws) => {
    const out = new Float32Array(2 * SNOW_NL);
    ts.forEach((tb, k) => { for (let l = 0; l < out.length; l++) out[l] += tb[l] * ws[k]; });
    return out;
  };
  const okPoint = (v) => v && !v.err && Date.now() - v.at < SNOW_KEEP_MS;
  // The half-degree (then one-degree) grid's blend at a spot, from the points already in, or null: [table, height].
  function snowCoarse(lat, lon, span) {
    for (const st of [0.5, 1]) {
      const fi = lat / st, fj = lon / st, i = Math.floor(fi), j = Math.floor(fj), ty = fi - i, tx = fj - j;
      const p = [[i, j], [i, j + 1], [i + 1, j], [i + 1, j + 1]].map(([a, b]) => snowGrid.get(`${st}|${a}|${b}`));
      if (!p.every(okPoint)) continue;
      const ws = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
      return [mixTables(p.map((v) => snowTable(v, span)), ws), p.reduce((s, v, k) => s + (v.e || 0) * ws[k], 0)];
    }
    return null;
  }
  // Missing points (not answered yet, or refused) take the average of the points next to them, a few rounds out, so a
  // missing point leaves no bare square in the tint. vals: tables (or null), hts: heights (NaN when missing).
  function snowFill(vals, hts, R, C) {
    for (let round = 0; round < 4; round++) {
      const miss = [];
      for (let q = 0; q < vals.length; q++) if (!vals[q]) miss.push(q);
      if (!miss.length || miss.length === vals.length) return;
      const next = miss.map((q) => {
        const r = (q / C) | 0, c = q % C, ts = [];
        let h = 0;
        for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || cc < 0 || rr >= R || cc >= C) continue;
          const v = vals[rr * C + cc];
          if (v) { ts.push(v); h += hts[rr * C + cc]; }
        }
        return ts.length ? [mixTables(ts, ts.map(() => 1 / ts.length)), h / ts.length] : null;
      });
      miss.forEach((q, m) => { if (next[m]) { vals[q] = next[m][0]; hts[q] = next[m][1]; } });
    }
  }
  const snowColor = (cm, scale = SNOW_RGB) => {
    if (!(cm >= scale[0][0])) return null;
    for (let q = scale.length - 1; q >= 0; q--) if (cm >= scale[q][0]) {
      const a = scale[q], b = scale[q + 1];
      if (!b) return a.slice(1);
      const t = (cm - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
    }
    return null;
  };
  // Each pixel is coloured for its own height (the terrain tile under it), not the grid points' heights: the snow and
  // rain at that height at the four points around, blended by distance. So a valley between two ridge points gets the
  // valley's rain and the ridges their snow.
  const paintSnowBy = (span) => async (z, x, y) => {
    const out = new ImageData(256, 256), o = out.data, s = snowStep(z);
    const top = tileLat(y, z), bottom = tileLat(y + 1, z), left = tileLon(x, z), right = tileLon(x + 1, z);
    const i0 = Math.floor(bottom / s), i1 = Math.ceil(top / s), j0 = Math.floor(left / s), j1 = Math.ceil(right / s);
    const R = i1 - i0 + 1, C = j1 - j0 + 1, vals = new Array(R * C).fill(null), hts = new Float32Array(R * C).fill(NaN), jobs = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) jobs.push(snowPoint(s, i, j).then((v) => {
      if (v && !v.err) { vals[(i - i0) * C + (j - j0)] = snowTable(v, span); hts[(i - i0) * C + (j - j0)] = v.e ?? NaN; }
    }));
    const all = Promise.all(jobs), heights = demTile(z, x, y).catch(() => null);
    let partial = false;
    await Promise.race([all, new Promise((ok) => setTimeout(() => { partial = true; ok(); }, SNOW_WAIT_MS))]);
    // Drawn again as each missing point comes, not only once all of them have: after a refusal the last ones can take
    // half an hour, and the ones already in should show.
    if (partial) jobs.forEach((j) => j.then(snowRedraw));
    // A close-up point still missing takes the far-away grid's value there when that's in (asked first after opening).
    // And when close-up points are missing, the half-degree points around the tile are asked too (a few, sent even
    // when the minute's room is used up): the tile has a first, coarser picture in seconds, not after a minute.
    if (s < 0.5 && vals.some((v) => !v)) {
      const a0 = Math.floor(bottom / 0.5), a1 = Math.ceil(top / 0.5), b0 = Math.floor(left / 0.5), b1 = Math.ceil(right / 0.5);
      for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) if (!okPoint(snowGrid.get(`0.5|${a}|${b}`))) snowPoint(0.5, a, b).then(snowRedraw);
    }
    if (s < 0.5) for (let q = 0; q < vals.length; q++) if (!vals[q]) {
      const v = snowCoarse((i0 + ((q / C) | 0)) * s, (j0 + (q % C)) * s, span);
      if (v) { vals[q] = v[0]; hts[q] = v[1]; }
    }
    snowFill(vals, hts, R, C);
    const E = await heights;
    for (let py = 0; py < 256; py++) {
      const fi = tileLat(y + (py + 0.5) / 256, z) / s - i0, ia = Math.floor(fi), ty = fi - ia;
      for (let px = 0; px < 256; px++) {
        const fj = tileLon(x + (px + 0.5) / 256, z) / s - j0, ja = Math.floor(fj), tx = fj - ja;
        const q = [ia * C + ja, ia * C + ja + 1, (ia + 1) * C + ja, (ia + 1) * C + ja + 1];
        if (q.some((k) => !vals[k])) continue;
        const ws = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
        // The pixel's height; without the terrain tile (no signal), the points' own heights blended.
        let e = E ? E[py * 256 + px] : q.reduce((t, k, m) => t + (hts[k] || 0) * ws[m], 0);
        if (E && e < 0) continue;   // the sea
        if (!(e >= 0)) e = 0;
        let sn = 0, rn = 0;
        for (let m = 0; m < 4; m++) { const [a, b] = atHeight(vals[q[m]], e); sn += a * ws[m]; rn += b * ws[m]; }
        // Under 1 cm of snow and under 1 mm of rain was left bare, and the dark valley photo under it looked like a hole
        // in the layer (alex 2026-11-11, by Pemberton: a dry patch in a wet day). Now: 1 mm of water or more as both
        // (where snow turns to rain) is "mix", and less than that is a pale "<1", so every spot shows an answer.
        const col = snowColor(sn) || snowColor(rn, RAIN_RGB) || (sn > 0.05 && rn > 0.05 && sn / CM_PER_MM + rn >= 1 ? MIX_RGB : LOW_RGB);
        const k = (py * 256 + px) * 4;
        o[k] = col[0]; o[k + 1] = col[1]; o[k + 2] = col[2]; o[k + 3] = 150;
      }
    }
    return out;
  };
  const snowAttr = 'Snow (estimate): middle value of 3 weather models through <a href="https://open-meteo.com/">Open-Meteo</a>, snow level: <a href="https://eccc-msc.github.io/open-data/">Environment and Climate Change Canada</a>';
  const snowTint = (id, span, z) => paintedLayer(id, paintSnowBy(span), { z, minZoom: 6, maxNative: 10, ver: () => snowVer, attribution: snowAttr, attribution3d: "Snow (estimate): middle value of 3 weather models through Open-Meteo, snow level: Environment and Climate Change Canada" });
  const freshLayer = snowTint("skifresh", "f", 352);
  // Snow and rain forecast for the next 24 h, 2 days or 3 days (alex 2026-11-10: "can we add 24h and 2 days with the
  // same setting that we cant have more than one activated at the same time": they're ground colours, one at a time).
  const FC_LAYERS = { snowfc1: snowTint("skisnowfc1", "n1", 351), snowfc2: snowTint("skisnowfc2", "n2", 351), snowfc: snowTint("skisnowfc", "n", 351) };
  const snowLayersRedraw = () => { freshLayer.redraw(); Object.values(FC_LAYERS).forEach((l) => l.redraw()); };
  // New numbers every hour: repaint the tiles then.
  setInterval(() => { if (sport === "ski" && ["fresh", ...Object.keys(FC_LAYERS)].some((k) => shown.has(k))) { snowVer++; snowLayersRedraw(); } }, 3600000);
  function refreshMoreLayers() {
    const on = (k) => sport === "ski" && shown.has(k);
    flatsLayer(on("flats")); elevLayer(on("elev")); freshLayer(on("fresh")); Object.entries(FC_LAYERS).forEach(([k, l]) => l(on(k)));
    renderBars();
  }

  // ---------- the colour keys on the map ----------
  // FATMAP showed a thin key across the top of the map for each shaded layer; here they sit at the top left, on the flat
  // and the 3D map. A tap opens the Layers menu (where the slope colours can be changed).
  const bars = L.control({ position: "topleft" });
  bars.onAdd = () => {
    const el = L.DomUtil.create("div", "sk-bars");
    el.id = "skBars"; el.hidden = true;
    L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el);
    el.addEventListener("click", (e) => {
      if (!e.target.closest(".sk-bar")) return;
      const lb = document.getElementById("layersBtn");
      if (lb && lb.getAttribute("aria-expanded") !== "true") lb.click();
    });
    return el;
  };
  bars.addTo(map);
  // The avalanche key's source, day and issue time for the forecast area in the middle of the map (Skiing bug hunt
  // 2026-12-17, N4: in the evening the map is painted with the next day's ratings and the key named neither).
  function avyKeySrc() {
    const c = map.getCenter(), a = areaAt(c.lat, c.lng), f = a && a.forecast, d = f && dayOf(f);
    if (!f || (!f.days?.length && !isEarly(f))) return "";   // no days left: the card says "No forecast", so the key names none
    // An expired bulletin paints no slopes: the key says so and when it ended, never a day (CI 2026-12-18 23:40Z: between
    // the bulletin's end at 3 p.m. and the next read, the key named no source at all).
    if (fcExpired(f)) return `<span class="bt" data-avy-src><span>${esc(cap(avyOwner(f, c.lat, c.lng)))}</span> · <span>Forecast expired</span> <span>${esc(issuedAt(f.validUntil, janF(f)))}</span></span>`;
    if (!d) return "";
    const day = d.date && d.date === fcDay(f) ? "Today" : d.label || d.date || "";
    return `<span class="bt" data-avy-src><span>${esc(example ? "Example, not a real forecast" : cap(avyOwner(f, c.lat, c.lng)))}</span>${day ? ` · <span>${esc(day)}</span>` : ""}${f.issued && !example ? ` · <span>issued</span> <span>${esc(issuedAt(f.issued, janF(f)))}</span>` : ""}</span>`;
  }
  let barsHtml = "", barsT = 0;
  const SNOW_KEYS = ["fresh", "snowfc1", "snowfc2", "snowfc"];
  const barsSoon = () => { if (!barsT) barsT = setTimeout(() => { barsT = 0; renderBars(); }, 300); };
  function renderBars() {
    const el = $("skBars");
    if (!el) return;
    const bar = (title, cells) => `<button type="button" class="sk-bar" title="Tap to change the layers"><span class="bt">${esc(title)}</span><span class="bc">${cells.map((c) => `<i style="background:${c[0]}"></i>`).join("")}</span><span class="bl">${cells.map((c) => `<span>${esc(c[1])}</span>`).join("")}</span></button>`;
    const out = [];
    if (sport === "ski") {
      // In Japan the ratings only (janNote): no stripes on the slopes, so none in the key.
      const jpKey = !example && avySite(map.getCenter().lat, map.getCenter().lng) === AVY_SITE.jp;
      // (Japan, no rating at the middle of the map: the scale alone said nothing of why; slopes beside it can have one; second look Z17)
      const avSrc = avyOn ? avyKeySrc() : "";
      if (avyOn) out.push(bar("Avalanche danger, slopes 25°+", DANGER.slice(1).map((d, i) => [jpKey ? d.color : `linear-gradient(${d.color} 50%,transparent 50%),${STRIPES(i + 1, 2)}`, dangerWord(i + 1).replace(/^Consid[ée]rable$/, "Consid.")])).replace("</button>", `${jpKey ? "" : `<span class="bt">Stripes: this bulletin's problems</span>`}${avSrc || (jpKey && avy ? `<span class="bt">No danger rating at the middle of the map right now.</span>` : "")}</button>`));
      if (shown.has("slope")) out.push(bar(slopePal === "fatmap" ? "Slope angle (from 25°)" : "Slope angle", SLOPE.map((s) => [s[2], s[3]])));
      if (shown.has("aspect")) out.push(bar("Slope direction, 25°+", ASPECTS.map((s, i) => [ASPECT_COLORS[i], s.toUpperCase()])));
      if (shown.has("flats")) out.push(bar(map.getZoom() < 11 ? "Flats: zoom in" : "Flats", [[`rgba(${FLAT_RGB.join(",")},.6)`, `under ${FLAT_DEG}°`]]));
      if (shown.has("elev")) out.push(bar("Elevation bands (estimate)", ELEV.map((e) => [e[2], e[1].replace("Below treeline", "Below TL")])));
      // Skiing bug hunt 2026-12-10: every step the map paints is in the key (the 80 cm colour was painted but missing
      // here: C5); the key says these are estimates and where they come from (B2); inches when picked (units.js).
      const imp = IMP(), inch = (v, per) => { const x = v / per; return String(x >= 10 ? Math.round(x) : Math.round(x * 10) / 10 || Math.round(x * 100) / 100); };
      const cm = SNOW_CM.map(([v, c], i) => [c, (imp ? inch(v, 2.54) : String(v)) + (i === SNOW_CM.length - 1 ? "+" : "")]);
      const mm = [[LOW, imp ? `<${inch(1, 25.4)}` : "<1"], [MIX, "mix"], ...RAIN_MM.map(([v, c], i) => [c, (imp ? inch(v, 25.4) : String(v)) + (i === RAIN_MM.length - 1 ? "+" : "")])];
      // When the painted forecast was read (rule: every condition says its source and how old it is; phone test 2026-12-25).
      const readAt = SNOW_KEYS.some((k) => shown.has(k)) ? snowReadAt() : 0;
      const src = `<span class="bt">${window.tfWx && window.tfWx.withModels ? "Estimate: middle of 3 models" : "Estimate: one model"} <span style="white-space:nowrap">(Open-Meteo)</span></span>${readAt ? `<span class="bt" data-snow-read><span>Weather read</span> <span>${esc(issuedAt(readAt))}</span></span>` : ""}</button>`;
      // Why This spot's Snow box can differ from the colours (alex's pick 2026-12-18, N15: moved here from This spot), once.
      // Only from zoom 9, where the snow tiles' points are 0.1° apart (snowStep); zoomed out they are far coarser.
      let blend = map.getZoom() < 9 ? "" : `<span class="bt">The map blends forecast points ${imp ? "4 to 7 mi" : "7 to 11 km"} apart; This spot shows the forecast for the spot itself.</span>`;
      const snowBars = (snow, rain) => { out.push(bar(imp ? snow.replace("(cm)", "(in)") : snow, cm).replace("</button>", src.replace("</button>", blend + "</button>")), bar(imp ? rain.replace("(mm)", "(in)") : rain, mm)); blend = ""; };
      if (shown.has("fresh")) snowBars("New snow, last 24 h (cm)", "Rain instead, last 24 h (mm)");
      if (shown.has("snowfc1")) snowBars("Snow forecast, next 24 h (cm)", "Rain instead, next 24 h (mm)");
      if (shown.has("snowfc2")) snowBars("Snow forecast, next 2 days (cm)", "Rain instead, next 2 days (mm)");
      if (shown.has("snowfc")) snowBars("Snow forecast, next 3 days (cm)", "Rain instead, next 3 days (mm)");
    }
    const html = out.join("");
    if (html !== barsHtml) { barsHtml = html; el.innerHTML = html; }   // (native 3D watches it: only real changes)
    el.hidden = !out.length;
  }
  map.on("zoomend", () => { if (sport === "ski") renderBars(); });
  map.on("moveend", () => { if (sport === "ski" && (avyOn || SNOW_KEYS.some((k) => shown.has(k)))) renderBars(); });   // the avalanche key names the middle area's day

  // The slope colours choice, in the Layers menu under the tiles while Slope angle is on.
  function renderPalRow() {
    const row = $("skPalRow");
    if (!row) return;
    row.hidden = !shown.has("slope");
    row.innerHTML = `Slope colours:${Object.entries(PALETTES).map(([k, p]) => `<button type="button" data-pal="${k}" aria-pressed="${k === slopePal}">${esc(p.label)}</button>`).join("")}`;
  }
  lm.addEventListener("click", (e) => { const b = e.target.closest("[data-pal]"); if (b) { e.preventDefault(); setSlopePal(b.dataset.pal); } });

  // ---------- picture tiles: small painted pieces of real mountain (Blackcomb and Spearhead) ----------
  const THUMB_AT = [50.075, -122.87], THUMB_Z = 12;
  let thumbsOn = false;
  const thumbXY = () => { const n = 2 ** THUMB_Z, r = (THUMB_AT[0] * Math.PI) / 180; return [Math.floor(((THUMB_AT[1] + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)]; };
  // Light on the snow from the north-west, a little blue in the shadows, like FATMAP's winter map.
  function snowBase(E, y) {
    const img = new ImageData(256, 256), o = img.data, lat = tileLat(y + 0.5, THUMB_Z), m = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** THUMB_Z);
    for (let py = 0; py < 256; py++) for (let px = 0; px < 256; px++) {
      const i = py * 256 + px, x0 = Math.max(0, px - 1), x1 = Math.min(255, px + 1), y0 = Math.max(0, py - 1), y1 = Math.min(255, py + 1);
      const dx = (E[py * 256 + x1] - E[py * 256 + x0]) / ((x1 - x0) * m), dy = (E[y1 * 256 + px] - E[y0 * 256 + px]) / ((y1 - y0) * m);
      const len = Math.hypot(dx, dy, 1), lit = Math.max(0, (dx * -0.5 + dy * 0.5 + 0.7) / len);   // light from the north-west, 45° up
      const v = 0.45 + 0.55 * Math.min(1, lit), j = i * 4;
      o[j] = 205 * v + 30; o[j + 1] = 215 * v + 30; o[j + 2] = 225 * v + 30; o[j + 3] = 255;
    }
    return img;
  }
  // Avalanche risk needs a forecast: the tile shows a made-up day (low below treeline, moderate at treeline,
  // considerable in the alpine), the way the layer looks in winter.
  function avyThumb(E, y) {
    const img = new ImageData(256, 256), o = img.data, lat = tileLat(y + 0.5, THUMB_Z), m = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / (256 * 2 ** THUMB_Z), k = 25 / minSlope(E.z);
    for (let py = 1; py < 255; py++) for (let px = 1; px < 255; px++) {
      const i = py * 256 + px, dx = (E[i + 1] - E[i - 1]) / (2 * m), dy = (E[i + 256] - E[i - 256]) / (2 * m);
      if (((Math.atan(Math.hypot(dx, dy)) * 180) / Math.PI) * k < 25) continue;
      const c = COLORS[E[i] >= DEFAULT_BANDS.hi ? 3 : E[i] >= DEFAULT_BANDS.lo ? 2 : 1], j = i * 4;
      o[j] = c[0]; o[j + 1] = c[1]; o[j + 2] = c[2]; o[j + 3] = 150;
    }
    return img;
  }
  let thumbBase = null;
  async function thumbOf(k, paintFn) {
    const [x, y] = thumbXY(), E = await dem(THUMB_Z, x, y);
    if (!thumbBase) { thumbBase = document.createElement("canvas"); thumbBase.width = thumbBase.height = 256; thumbBase.getContext("2d").putImageData(snowBase(E, y), 0, 0); }
    const over = document.createElement("canvas"); over.width = over.height = 256;
    over.getContext("2d").putImageData(await paintFn(E, x, y), 0, 0);
    const cv = document.createElement("canvas"); cv.width = cv.height = 112;
    const cx = cv.getContext("2d");
    cx.drawImage(thumbBase, 0, 0, 112, 112); cx.drawImage(over, 0, 0, 112, 112);
    thumbs[k] = cv.toDataURL("image/jpeg", 0.82);
  }
  const thumbSlope = () => thumbsOn && thumbOf("slope", (E, x, y) => paintSlope(THUMB_Z, x, y)).then(renderSwitches, () => {});
  function makeThumbs() {
    if (thumbsOn) return;
    thumbsOn = true;
    const jobs = [["avy", (E, x, y) => avyThumb(E, y)], ["slope", (E, x, y) => paintSlope(THUMB_Z, x, y)], ["aspect", (E, x, y) => paintAspect(THUMB_Z, x, y)],
      ["flats", (E, x, y) => paintFlats(THUMB_Z, x, y)], ["elev", (E, x, y) => paintElev(THUMB_Z, x, y)]];
    jobs.reduce((p, [k, f]) => p.then(() => thumbOf(k, f)).then(renderSwitches, () => {}), Promise.resolve());   // one at a time, each shown when ready
  }
  document.getElementById("layersBtn")?.addEventListener("click", () => { if (sport === "ski") makeThumbs(); });

  // What the slope colours are painted from (paint()): each area in order, its outline, band heights, problem
  // directions and the day shown there (none once expired), and the example. The pictures get a new version, so every
  // map paints them again, only when this changes: the same bulletin read again live (as the app opens) left the
  // colours as they were but had native 3D drop and paint every tile again, two or three times (alex 2026-11-29: the
  // colours took a long while to come in on the iPhone's 3D map).
  function paintKey() {
    const data = example ? exampleData() : avy;
    if (!data) return "";
    return (example ? "ex|" : "") + (data.areas || []).map((a) => {
      let n = 0, s = 0;   // every outline point in order, hashed (a regrouped area may keep its points in another order)
      for (const p of a.polys || []) { for (const q of p) { n++; s = (Math.imul(s, 31) + Math.round(q[0] * 1e6)) | 0; s = (Math.imul(s, 31) + Math.round(q[1] * 1e6)) | 0; } s = (Math.imul(s, 31) + 7) | 0; }
      const d = fcExpired(a.forecast) ? null : dayOf(a.forecast), b = a.bands || {}, m = a.mask || {};
      return [a.id, n, s, b.lo, b.hi, m.alp, m.tln, m.btl, d ? `${d.alp}.${d.tln}.${d.btl}` : "-"].join(":");
    }).join(";");
  }
  // The colours come off the moment the first bulletin runs out, not up to a minute later on the 60 s clock (2026-12-11
  // audit; the page under native 3D may not count as visible either).
  let expT = 0;
  function refreshAvy() {
    syncDay();   // the day to show (the map may have moved to a forecast starting on another day)
    clockWas = avyClock();
    clearTimeout(expT);
    const nextEnd = Math.min(...(avy?.areas || []).map((a) => (a.forecast && Date.parse(a.forecast.validUntil)) || 0).filter((t) => t > Date.now()));
    if (nextEnd < Infinity) expT = setTimeout(() => { if (avyClock() !== clockWas) refreshAvy(); }, Math.min(nextEnd - Date.now() + 1000, 2147483647));
    // A less exposed way on the map found for another day than the one now shown (a day picked): found again for it.
    if (sport === "ski" && (plan.show || plan.on) && plan.safe && plan.path && plan.path.key === planKey() && plan.path.av && plan.path.av.date != null && plan.path.av.date !== dayDate && !plan.wait && !plan.fail) { plan.path = null; planChanged(); }
    const key = paintKey(), fresh = key !== paintWas;
    if (fresh) { paintWas = key; ver++; }
    const want = sport === "ski" && avyOn;
    if (want && !avy && !example) loadAvy();
    // The flat map's tiles again also when some couldn't be painted (no signal then): the same forecast read again.
    if (want) { if (!map.hasLayer(avyGrid)) avyGrid.addTo(map); else if (fresh || avyGridErr) avyGrid.redraw(); }
    else if (map.hasLayer(avyGrid)) map.removeLayer(avyGrid);
    avyGridErr = false;
    sync3d();
    groundChanged();   // native 3D asks for the new pictures (a new day, example on or off, the forecast in)
    renderForecast();
    fillSpotAvy();
    if (sport === "ski") renderList();   // the trip planner lights follow the forecast and the day picked
    // The tour card's word follows the forecast and the day picked, and a way's card drops an expired forecast's colours
    // (not while its name is being typed).
    if (sport === "ski" && !plan.naming && (plan.pts.length > 1 || plan.safe && (plan.path || plan.fail))) renderPlan();
    if (selected && sport === "ski") { const d = $("skDetail"); if (!d.hidden) select(selected); }
    avyBtn.classList.toggle("on", avyOn);
    avyBtn.setAttribute("aria-pressed", String(avyOn));
    renderBars();
    elevSync();   // Elevation bands follow the forecast areas' outlines and band heights (Skiing bug hunt 2026-12-10, C5)
  }
  avyBtn.hidden = false;
  avyBtn.title = "Shade the slopes by the avalanche forecast (Avalanche Canada, or the Japan Avalanche Network in Japan)";
  avyBtn.addEventListener("click", () => {
    avyOn = !avyOn; store.set("avy", avyOn);
    const was = !!quiet.was;
    avyOn ? quietOthers() : bringBack();
    if ((avyOn && oneGround("avy").length) || was !== !!quiet.was) applySwitches();
    if (avyOn && map.getZoom() < 9) map.setZoom(10);
    refreshAvy();
  });

  // ---------- ski heatmap (data/ski-heat.json, data/ski-heat/<square>.json) ----------
  // Per map square: cells of CELL_LAT x CELL_LON degrees as [row, col, traces, ...] from the square's south-west corner.
  // data/ski-heat.json has ~33 m cells for every square; a square marked f also has ~11 m cells in its own file, fetched
  // the first time a tile from zoom 14 up needs it (where they are 1.5 px or more wide and drawn as smooth lines), so the
  // lines are sharp up close (alex 2026-12-10) and the first load stays small. Below zoom 14 the 33 m cells are always
  // used, so the far view looks the same before and after a zoom in. A tile waits for its squares' sharp files
  // (paintHeatAsync) instead of being drawn twice, so nothing redraws when one arrives.
  let heat = null, heatLoading = null, heatErr = "", heatVer = 0;
  const FINE_Z = 14;
  function loadHeat() {
    if (heat || heatLoading) return heatLoading;
    heatLoading = fetch("data/ski-heat.json", { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        const [cl, co] = d.cell || [0.0003, 0.00045];
        const squares = Object.entries(d.tiles || {}).filter(([, t]) => t && t.box && t.c && t.c.length);
        heat = { builtAt: d.builtAt || "", squares: squares.map(([key, t]) => ({ key, box: t.box, c: Int32Array.from(t.c), cl, co, f: !!t.f })),
          traces: Object.values(d.tiles || {}).reduce((a, t) => a + ((t && t.n) || 0), 0) };
        heatVer++; renderSwitches(); refreshHeat();
      })
      .catch((e) => { heatErr = e.message; renderSwitches(); })
      .finally(() => { heatLoading = null; });
    return heatLoading;
  }
  // A square's sharp cells (sq.fc, sq.fcl, sq.fco), fetched once for all the tiles that need them. A failed fetch (weak
  // signal) is tried again 30 s later.
  function loadFine(sq) {
    if (sq.fc) return Promise.resolve();
    if (sq.fineP) return sq.fineP;
    if (sq.fineFail && Date.now() - sq.fineFail < 30000) return Promise.reject(new Error("failed a moment ago"));
    sq.fineP = fetch(`data/ski-heat/${sq.key}.json`, { cache: "no-cache", signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined })
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then((d) => {
        if (!d || !d.c || !d.cell) throw new Error("no cells");
        [sq.fcl, sq.fco] = d.cell; sq.fc = Int32Array.from(d.c); sq.fineFail = 0;
      })
      .catch((e) => { sq.fineFail = Date.now(); throw e; })
      .finally(() => { sq.fineP = null; });
    return sq.fineP;
  }
  // The squares a tile touches (with 3 cells around it for the blur).
  function heatSquaresIn(top, bottom, left, right) {
    return heat.squares.filter((sq) => { const [s, w, nn, e] = sq.box; return !(s > top + 3 * sq.cl || nn < bottom - 3 * sq.cl || w > right + 3 * sq.co || e < left - 3 * sq.co); });
  }
  // A tile once the sharp files of its squares are in. strict (the phone's native 3D, which keeps pictures for a day):
  // a sharp file that can't come while the phone is online fails the tile, so it is asked again later instead of a
  // blurrier one being kept; with no connection at all (and not saved offline), the 33 m cells are drawn.
  async function paintHeatAsync(z, x, y, strict) {
    if (heat && z >= FINE_Z) {
      const want = heatSquaresIn(tileLat(y, z), tileLat(y + 1, z), tileLon(x, z), tileLon(x + 1, z)).filter((sq) => sq.f && !sq.fc);
      if (want.length) {
        const r = await Promise.allSettled(want.map(loadFine));
        if (strict && navigator.onLine !== false && r.some((x) => x.status === "rejected")) throw new Error("sharp heatmap file didn't come");
      }
    }
    return paintHeat(z, x, y);
  }
  const HEAT_RGB = HEAT.ramp.map(rgb);
  const mercY = (lat) => { const r = (lat * Math.PI) / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2; };
  const heatLevel = (v) => (v === 1 ? 1 : v === 2 ? 2 : v <= 5 ? 3 : 4);
  function paintHeat(z, x, y) {
    const out = new ImageData(256, 256);
    if (!heat) return out;
    const n = 2 ** z * 256, top = tileLat(y, z), bottom = tileLat(y + 1, z), left = tileLon(x, z), right = tileLon(x + 1, z);
    // Each square is drawn by the size of its own cells on screen: close up (a cell 1.5 px wide or more), squares of
    // colour look blocky (alex, 2026-10-24) and the sharp cells like stairs, so those are painted as smooth lines.
    const dots = [], smooth = [];
    for (const sq of heatSquaresIn(top, bottom, left, right)) {
      // The cells to draw: the sharp ones from zoom 14 once they're in, else the 33 m ones.
      const p = z >= FINE_Z && sq.fc ? { box: sq.box, c: sq.fc, cl: sq.fcl, co: sq.fco } : sq;
      ((p.co / 360) * n >= 1.5 ? smooth : dots).push(p);
    }
    if (dots.length) paintHeatDots(out, dots, z, x, y, n, top, bottom, left, right);
    if (smooth.length) paintHeatSmooth(out, smooth, z, x, y, top, bottom, left, right);
    return out;
  }
  function paintHeatDots(out, squares, z, x, y, n, top, bottom, left, right) {
    const buf = new Uint16Array(65536), MIN_PX = z <= 10 ? 3 : 2.5;
    let any = false;
    for (const sq of squares) {
      const [s, w] = sq.box, cl = sq.cl, co = sq.co, cw = (co / 360) * n;
      const c = sq.c, pad = (MIN_PX / n) * 360;   // a cell drawn MIN_PX wide reaches this far past its edge
      for (let i = 0; i < c.length; i += 3) {
        const lat0 = s + c[i] * cl, lon0 = w + c[i + 1] * co;
        if (lat0 > top + pad || lat0 + cl < bottom - pad || lon0 > right + pad || lon0 + co < left - pad) continue;
        // Zoomed out a cell is under a pixel: each is drawn MIN_PX wide around its middle, so a single trace still
        // shows as a line (alex 2026-10-26: "i dont see much on the map").
        const pxc = ((lon0 + co / 2 + 180) / 360) * n - x * 256, pyc = mercY(lat0 + cl / 2) * n - y * 256;
        const hw = Math.max(MIN_PX, cw) / 2, hh = Math.max(MIN_PX, mercY(lat0) * n - mercY(lat0 + cl) * n) / 2;
        const xa = Math.max(0, Math.floor(pxc - hw)), xb = Math.min(256, Math.ceil(pxc + hw));
        const ya = Math.max(0, Math.floor(pyc - hh)), yb = Math.min(256, Math.ceil(pyc + hh));
        const v = c[i + 2];
        for (let yy = ya; yy < yb; yy++) for (let xx = xa; xx < xb; xx++) { const j = yy * 256 + xx; if (buf[j] < v) buf[j] = v; }
        any = true;
      }
    }
    if (!any) return;
    const o = out.data;
    for (let j = 0; j < 65536; j++) {
      const v = buf[j];
      if (!v) continue;
      const k = heatLevel(v) - 1;
      o[j * 4] = HEAT_RGB[k][0]; o[j * 4 + 1] = HEAT_RGB[k][1]; o[j * 4 + 2] = HEAT_RGB[k][2]; o[j * 4 + 3] = k ? 235 : 190;
    }
  }
  // The cells as a smooth field, so a line of cells reads as a smooth line instead of a staircase of squares: the
  // cells are blurred a little (a Gaussian, 0.75 cell wide), then each pixel blends the 4 nearest cell centres. The
  // colour blends the trace counts of the cells around, so it fades from one count to the next instead of stepping.
  const HK = [0.015, 0.219, 0.532, 0.219, 0.015];
  function paintHeatSmooth(out, squares, z, x, y, top, bottom, left, right) {
    const o = out.data, best = new Float32Array(65536), col = new Float32Array(65536);
    // Where each pixel row and column falls (pixel rows follow Mercator, not degrees).
    const latOf = new Float64Array(256), lonOf = new Float64Array(256);
    for (let p = 0; p < 256; p++) { latOf[p] = tileLat(y + (p + 0.5) / 256, z); lonOf[p] = tileLon(x + (p + 0.5) / 256, z); }
    let any = false;
    for (const sq of squares) {
      const [s, w] = sq.box, cl = sq.cl, co = sq.co;
      // The square's cells that touch this tile (with 3 cells around it for the blur), on a small grid.
      const r0 = Math.floor((bottom - s) / cl) - 3, r1 = Math.ceil((top - s) / cl) + 3;
      const c0 = Math.floor((left - w) / co) - 3, c1 = Math.ceil((right - w) / co) + 3;
      const R = r1 - r0 + 1, C = c1 - c0 + 1, N = R * C, c = sq.c;
      const occ = new Float32Array(N), lev = new Float32Array(N);
      let has = false;
      for (let i = 0; i < c.length; i += 3) {
        const r = c[i] - r0, k = c[i + 1] - c0;
        if (r < 0 || k < 0 || r >= R || k >= C) continue;
        occ[r * C + k] = 1; lev[r * C + k] = heatLevel(c[i + 2]); has = true;
      }
      if (!has) continue;
      any = true;
      // Blur both, along rows then columns.
      const blur = (f) => {
        const t = new Float32Array(N), u = new Float32Array(N);
        for (let r = 0; r < R; r++) for (let k = 0; k < C; k++) {
          let v = 0;
          for (let d = -2; d <= 2; d++) { const kk = k + d; if (kk >= 0 && kk < C) v += f[r * C + kk] * HK[d + 2]; }
          t[r * C + k] = v;
        }
        for (let r = 0; r < R; r++) for (let k = 0; k < C; k++) {
          let v = 0;
          for (let d = -2; d <= 2; d++) { const rr = r + d; if (rr >= 0 && rr < R) v += t[rr * C + k] * HK[d + 2]; }
          u[r * C + k] = v;
        }
        return u;
      };
      const O = blur(occ), L = blur(lev);
      for (let py = 0; py < 256; py++) {
        const fr = (latOf[py] - s) / cl - 0.5 - r0, ra = Math.floor(fr), ty = fr - ra;
        if (ra < 0 || ra + 1 >= R) continue;
        for (let px = 0; px < 256; px++) {
          const fc = (lonOf[px] - w) / co - 0.5 - c0, ca = Math.floor(fc), tx = fc - ca;
          if (ca < 0 || ca + 1 >= C) continue;
          const i0 = ra * C + ca, i1 = i0 + C;
          const wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wc = (1 - tx) * ty, wd = tx * ty;
          const f = O[i0] * wa + O[i0 + 1] * wb + O[i1] * wc + O[i1 + 1] * wd, j = py * 256 + px;
          if (f < 0.2 || f <= best[j]) continue;
          best[j] = f;
          col[j] = (L[i0] * wa + L[i0 + 1] * wb + L[i1] * wc + L[i1 + 1] * wd) / f;   // the trace level of the cells around
        }
      }
    }
    if (!any) return;
    for (let j = 0; j < 65536; j++) {
      const f = best[j];
      if (f < 0.22) continue;
      const edge = Math.min(1, (f - 0.22) / 0.1);   // soft, anti-aliased edge
      const lv = Math.max(0, col[j] - 1), k = Math.min(2, Math.floor(lv)), t = Math.min(1, lv - k), A = HEAT_RGB[k], B = HEAT_RGB[k + 1];
      const a = edge * (lv < 1 ? 190 + 45 * lv : 235);
      if (a <= o[j * 4 + 3]) continue;   // a square drawn as dots already covers this pixel
      o[j * 4] = A[0] + (B[0] - A[0]) * t; o[j * 4 + 1] = A[1] + (B[1] - A[1]) * t; o[j * 4 + 2] = A[2] + (B[2] - A[2]) * t;
      o[j * 4 + 3] = a;
    }
  }
  map.createPane("skiheat").style.zIndex = 370;
  const HeatGrid = L.GridLayer.extend({
    createTile(c, done) {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 256;
      const put = (img) => { cv.getContext("2d").putImageData(img, 0, 0); done(null, cv); };
      if (c.z < FINE_Z) setTimeout(() => put(paintHeat(c.z, c.x, c.y)), 0);   // done() after createTile has returned
      else paintHeatAsync(c.z, c.x, c.y, false).then(put, () => put(paintHeat(c.z, c.x, c.y)));
      return cv;
    },
  });
  const heatGrid = new HeatGrid({ pane: "skiheat", minZoom: 7, maxNativeZoom: 16, maxZoom: 20, opacity: 0.85, attribution: 'Ski heatmap: <a href="https://www.openstreetmap.org/traces">OpenStreetMap public GPS traces</a> © OpenStreetMap contributors' });
  let heatProtocol = false;
  function syncHeat3d() {
    const gl = window.trailMap3d;
    if (!gl || !window.maplibregl) return;
    if (!heatProtocol) {
      heatProtocol = true;
      maplibregl.addProtocol("tfheat", async (params) => {
        const [z, x, y] = params.url.replace("tfheat://", "").split("?")[0].split("/").map(Number);
        return { data: await createImageBitmap(await paintHeatAsync(z, x, y, false)) };   // a picture, not PNG bytes (see avy above)
      });
    }
    const want = sport === "ski" && shown.has("heat") && !!heat;
    const apply = () => {
      if (!gl.getStyle()) throw new Error("3D style not ready");
      const has = !!gl.getLayer("skiheat");
      if (!want) { if (has) gl.removeLayer("skiheat"); if (gl.getSource("skiheat")) gl.removeSource("skiheat"); return; }
      const tiles = [`tfheat://{z}/{x}/{y}?v=${heatVer}`];
      if (gl.getSource("skiheat")) gl.getSource("skiheat").setTiles(tiles);
      else gl.addSource("skiheat", { type: "raster", tiles, tileSize: 256, minzoom: 7, maxzoom: 16, attribution: "Ski heatmap: OpenStreetMap public GPS traces" });
      if (!has) gl.addLayer({ id: "skiheat", type: "raster", source: "skiheat", paint: { "raster-fade-duration": 0, "raster-opacity": 0.85 } }, gl.getLayer("osm-roads") ? "osm-roads" : undefined);
    };
    whenStyle(gl, apply);
  }
  window.addEventListener("tf:map3d", syncHeat3d);
  // The phone's native 3D map draws the same pictures (native-ground.js asks for them by tile), as the web 3D map does
  // above (alex 2026-11-22: what works on the website must work on the phone too).
  // Its version is the data's build time, so a kept picture always matches the data it came from.
  groundAdd("skiheat", { paint: (z, x, y) => (heat ? paintHeatAsync(z, x, y, true) : null), on: () => sport === "ski" && shown.has("heat") && !!heat,
    ver: () => (heat && heat.builtAt.replace(/\D/g, "")) || String(heatVer), min: 7, max: 16, opacity: 0.85, z: 345, credit: "Ski heatmap: OpenStreetMap public GPS traces", keep: true });
  let heatGround = "";
  function refreshHeat() {
    const want = sport === "ski" && shown.has("heat");
    if (want && !heat && !heatErr) loadHeat();
    if (want && heat) { if (!map.hasLayer(heatGrid)) heatGrid.addTo(map); else heatGrid.redraw(); }
    else if (map.hasLayer(heatGrid)) map.removeLayer(heatGrid);
    syncHeat3d();
    const g = want && heat ? "on:" + heatVer : "";
    if (g !== heatGround) { heatGround = g; groundChanged(); }   // native 3D: on, off, or new traces came in
  }

  // ---------- your ski tours (rides saved in Record ride, ride.html) ----------
  const mineLayer = L.layerGroup();
  let mine = [];
  function loadRides() {
    return new Promise((resolve) => {
      let r;
      try { r = indexedDB.open("trail-finder-rides", 1); } catch { resolve([]); return; }
      r.onupgradeneeded = () => {   // same stores as ride.html
        const db = r.result;
        db.createObjectStore("rides", { keyPath: "id" });
        db.createObjectStore("photos", { keyPath: "id" }).createIndex("rideId", "rideId");
        db.createObjectStore("current", { keyPath: "id" });
      };
      r.onerror = () => resolve([]);
      r.onsuccess = () => {
        const db = r.result;
        try {
          const q = db.transaction("rides").objectStore("rides").getAll();
          q.onsuccess = () => { db.close(); resolve(q.result || []); };
          q.onerror = () => { db.close(); resolve([]); };
        } catch { db.close(); resolve([]); }
      };
    });
  }
  // A ski tour: the file says so, the name says so, or it was in winter and went high (bike parks and alpine trails are under snow).
  const SKI_SPORT = /ski|snow|board/i, SKI_NAME = /\b(ski\w*|skin\w*|splitboard\w*|snowshoe\w*|backcountry|pow(der)?)\b/i;
  function isSkiTour(r) {
    if (!r || !Array.isArray(r.points) || r.points.length < 2 || r.sport === "hunt" || r.sport === "fish" || r.sport === "moto") return false;
    if (window.tfRideFiles && window.tfRideFiles.kindOf) return window.tfRideFiles.kindOf(r) === "ski";   // My rides' own rule (H3)
    if (SKI_SPORT.test(r.sport || "") || SKI_NAME.test(r.title || "")) return true;
    const m = new Date(r.start).getMonth();
    if (!(m >= 10 || m <= 4)) return false;
    return r.points.some((p) => p[2] != null && p[2] >= 1300);
  }
  function loadMine() {
    return loadRides().then((all) => {
      mine = all.filter(isSkiTour).sort((a, b) => b.start - a.start);
      renderSwitches(); drawMine();
    });
  }
  function drawMine() {
    mineLayer.clearLayers();
    if (!shown.has("mine")) return;
    for (const r of mine) {
      const line = r.points.map((p) => [p[0], p[1]]);
      const when = new Date(r.start).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
      mineLayer.addLayer(L.polyline(line, { renderer: skiRenderer, color: "#fff", weight: 5, opacity: 0.7, interactive: false }));
      const l = L.polyline(line, { renderer: skiRenderer, color: MINE.color, weight: 2.5, opacity: 1 });
      l.bindTooltip(`${esc(r.title || "Ski tour")} · ${esc(when)}`, { sticky: true });
      l.on("click", (e) => { L.DomEvent.stopPropagation(e); const u = "ride.html#ride/" + encodeURIComponent(r.id); if (window.tfOver) window.tfOver.open(u); else location.href = u; });
      mineLayer.addLayer(l);
    }
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && sport === "ski") loadMine(); });
  window.addEventListener("tf:over-closed", () => { if (sport === "ski") loadMine(); });   // My tours closed over the map (page-over.js)

  // ---------- for other scripts ----------
  // navigate.js (recording a tour in Skiing): the slope under you. offline.js (Offline maps saved in Skiing): the
  // ski data files and the terrain tiles for slope shading, route heights and the avalanche shading, zooms 10 to
  // OFFLINE_DEM_Z (closer zooms are cut from those when offline, see dem()).
  const OFFLINE_DEM_Z = 12;
  window.tfSki = {
    planNow,   // the map's Plan button (index.html)
    layerOn: (k) => sport === "ski" && shown.has(k),   // sled-zones.js
    sledOn: () => sport === "ski" && shown.has("snowmobile"),   // index.html: the plain forest roads with the snowmobile trails
    hutPhotosOf: hutPhotos,   // the phone test reads it (wrong photos by name, 2026-12-06)
    compassOrder,   // the phone test reads it (riders' aspects out of compass order, Skiing bug hunt 2026-12-22)
    // index.html's Saved tab (Skiing): the saved tours.
    tours: () => {
      if (sport !== "ski") setSport("ski");
      const t = document.querySelector('#tabbar [data-nav="ski"]');
      if (window.matchMedia("(max-width: 760px)").matches && t && t.getAttribute("aria-current") !== "true") t.click();
      setTimeout(showTours, 0);
    },
    // Ask in plain words (ask.js): the named routes of these types (all when null) and the huts within maxKm of c
    // ([lat, lon]), nearest first, the way the list shows them (same-name pieces as one) with their risk light.
    near: async (c, maxKm, types) => {
      await loadSki();
      if (!ski) return { routes: [], huts: [] };
      const b = L.latLng(c[0], c[1]).toBounds(maxKm * 2000), lim = maxKm * 1000;
      // The terrain estimates too, 1.5 s at most (rated: false when they aren't in: Ask says so, not "none is Simple").
      loadTerrain();
      await Promise.all([loadCanIdx().then(() => loadCanada(b)), terrainOk ? null : Promise.race([terrainP, new Promise((ok) => setTimeout(ok, 1500))])]);
      const groups = new Map();
      for (const r of ski.routes || []) {
        if (!r.name || (types && !types.includes(r.type)) || !r.bounds || !b.intersects(r.bounds)) continue;
        const k = r.type + "|" + r.name.toLowerCase();
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push(r);
      }
      // Each place a name is used in, with its longest line's length (Skiing bug hunt 2026-12-10, A8a, A8b).
      const routes = [...groups.values()].flatMap(placesOf).map((g) => {
        // cls: hand-kept routes not in the nightly terrain file yet have their class read from the guidebooks (data/ski-hand/ "hand:cls")
        const r = g[0], risk = placeRisk(g), ln = g.lns ? g.lns[0] : g;
        return { id: r.id, name: nameOf(r), type: r.type, label: (TYPES[r.type] || TYPES.other).label, km: ln.reduce((s, y) => s + km(y), 0), lines: g.lns ? g.lns.length : 1, d: awayM(c[0], c[1], g),
          cls: risk ? risk.c : +(g.find((y) => y.tags && y.tags["hand:cls"]) || { tags: {} }).tags["hand:cls"] || 0, diff: r.diff || "", hand: g.some((y) => y.tags && y.tags["hand:cls"]), classic: g.some((y) => y.tags && y.tags["hand:classic"]), pill: [riskPill(risk), diffPill(r.diff)].filter(Boolean).join(" "), c: [r.lines[0][0][0], r.lines[0][0][1]] };
      }).filter((x) => x.d <= lim).sort((x, y) => x.d - y.d);
      const huts = (ski.huts || []).map((h) => ({ name: h.name || "Hut", kind: KIND[h.kind] || "Hut", lat: h.lat, lon: h.lon, d: ptAway(c[0], c[1], h) }))
        .filter((h) => h.d <= lim).sort((x, y) => x.d - y.d);
      return { routes, huts, rated: terrainOk };
    },
    showHut: async (lat, lon) => {
      if (sport !== "ski") setSport("ski");
      await loadSki();
      const h = [...(ski?.huts || []), ...(ski?.parking || [])].find((x) => Math.abs(x.lat - lat) < 1e-5 && Math.abs(x.lon - lon) < 1e-5);
      if (h) select(h, true); else map.setView([lat, lon], 14);
    },
    // notify.js (the bell's avalanche alerts): the forecast areas as this page has them, live bulletins and Avalanche
    // Canada's current outlines included (a regroup shows at once, not after the saved file's next rebuild), read live
    // again when over 10 minutes old. null (the bell reads the saved file) with the example on, before Skiing has
    // loaded the forecast in another sport (nothing loaded or redrawn for it there), or when the live read failed.
    avyAreas: async () => {
      if (example) return null;
      if (!avy) { if (sport !== "ski") return null; try { await loadAvy(); } catch {} }
      else if (Date.now() - avyAt > 10 * 60000) {
        if (!avyLoading && !avyBg) avyBg = avyLive(true).catch(() => {}).finally(() => { avyBg = null; });
        await (avyLoading || avyBg);
      }
      return avy && !example && avy.liveAt && Date.now() - avy.liveAt < 15 * 60000 ? avy.areas : null;
    },
    // today.js (Skiing today up high): the height where the forecast area's alpine starts (an estimate), or null.
    alpineAt: async (lat, lon) => {
      if (example) return null;   // never a height from the simulated example (as avyToday)
      if (!avy) { try { await loadAvy(); } catch {} }
      const a = avy ? areaAt(lat, lon) : null;
      return a && a.bands && a.bands.hi ? a.bands.hi : null;
    },
    // The Today card (today.js): Avalanche Canada's ratings for today at a point, each band exactly as given, or
    // { none } with the reason. Never the simulated example, never an old bulletin, never a day other than today.
    // jp, host: whose forecast it is (Japan: the Japan Avalanche Network, nadare.jp), so the card never names the wrong one.
    avyToday: async (lat, lon) => {
      const S = avySite(lat, lon), w = { jp: S === AVY_SITE.jp, host: S.host };
      if (example) return { none: "example", ...w };
      if (!avy) { try { await loadAvy(); } catch {} }
      if (!avy || example) return { none: "load", ...w };
      const a = areaAt(lat, lon), f = a && a.forecast;
      if (!a) return { none: "area", ...w };
      if (f) w.jp = isJan(f, lat, lon);
      if (!f) return { none: "forecast", area: a.name, ...w };
      if (fcExpired(f)) return { none: "old", area: a.name, ...w };
      // Today's ratings as given, whenever one band has one: a bulletin can rate the alpine and say "Early season"
      // lower down (Kananaskis, Banff and Glacier 2026-11-27, which read as having no rating at all).
      const d = (f.days || []).find((x) => x.date && x.date === fcDay(f));
      if (!d || !BANDS.some(([b]) => d[b])) {
        // "early" only for the early season bulletin (no level on any day), as avyFor().
        const rated = (f.days || []).some((x) => x.alp || x.tln || x.btl);
        const early = !rated && (d ? Object.values(d.no || {}).includes("early") || (!d.no && isEarly(f)) : !(f.days || []).length && isEarly(f));
        // In the evening the bulletin is already on the next day: said so, never "no rating here" (hunt 2026-12-17, N12).
        const later = !early && !d && (f.days || []).some((x) => x.date && x.date > fcDay(f) && (x.alp || x.tln || x.btl));
        return { none: early ? "early" : later ? "later" : "forecast", area: a.name, ...w };
      }
      const band = (b) => ({ r: d[b] || 0, label: bandLabel(d, b), color: DANGER[d[b] || 0].color });
      // until: when the bulletin runs out, so the card can take the ratings off then (today.js, also with no signal).
      return { ...w, area: f.title || a.name, owner: f.owner || "Avalanche Canada", url: f.url || "https://avalanche.ca/map", stale: !!avyStale(f), issued: f.issued || null, when: f.issued ? issuedAt(f.issued, janF(f)) : "",
        until: f.validUntil ? Date.parse(f.validUntil) || null : null, bands: BANDS.map(([b, name]) => ({ b, name, ...band(b) })) };
    },
    // slackcountry.js: today's danger at a line's top, for its go/caution light (null until the forecast is loaded, and
    // when the bulletin there has no day for today: in the evening it's already on tomorrow).
    dangerAt: (lat, lon, lo, hi) => {
      if (example) return null;   // never a light from the simulated example, as avyToday and alpineAt (Skiing bug hunt 2026-12-10, B11)
      if (!avy) loadAvy();
      const a = avy || example ? areaAt(lat, lon) : null, i = a && a.forecast && a.forecast.days ? a.forecast.days.findIndex((d) => d.date === fcDay(a.forecast)) : -1;
      return i >= 0 ? dangerAt(lat, lon, lo, hi, i) : null;
    },
    // freeride.js: every route loaded so far (home region and the Canada squares), loading the squares in bounds;
    // open one route's card.
    routes: () => (ski && ski.routes) || [],
    loadIn: async (b) => { await loadSki(); await loadCanIdx(); await loadCanada(b); return (ski && ski.routes) || []; },
    open: (r, fly) => { if (sport !== "ski") setSport("ski"); select(r, fly); const p = r.lines[0][Math.floor(r.lines[0].length / 2)]; cardInView($("skDetail"), p[0], p[1]); },
    slopeAt: async (lat, lon) => { const p = [{ lat, lon }]; await T.heights(p, 0, dem); return { slope: p[0].slope, e: p[0].e }; },
    // The 🔔 (notify.js): open a watched tour (by its route id) or a spot (a forecast area) in Skiing.
    show: async (k, c) => {
      if (sport !== "ski") setSport("ski");
      await loadSki();
      if (c && k && !(ski?.routes || []).some((x) => x.id === k)) { await loadCanIdx(); await loadCanada(L.latLngBounds([c, c]).pad(0.5)); }   // a tour elsewhere in Canada
      if (!c && k && !(ski?.routes || []).some((x) => x.id === k)) await loadHomeAll();   // no position kept: the home region's squares
      const r = k && (ski?.routes || []).find((x) => x.id === k);
      if (r) select(r, true); else if (c) map.setView(c, Math.max(map.getZoom(), k ? 13 : 10));
    },
  };
  // Plan a cabin trip (cabin-trip.js): the parts of Skiing a trip is built from.
  window.tfSki.trip = {
    loadSki: () => Promise.resolve(loadSki()).then(() => loadCanIdx()).then(() => ski),
    near: async (c, km) => { await loadSki(); await loadCanIdx(); const b = L.latLng(c[0], c[1]).toBounds(km * 2000); await loadCanada(b); return (ski?.routes || []).filter((r) => r.type !== "resort" && r.bounds && b.intersects(r.bounds)); },
    // No-go ground near c (after near() has loaded the squares): [{ pts: [[lat, lon], ...], name, why }].
    nogo: (c, km) => { const b = L.latLng(c[0], c[1]).toBounds(km * 2000); return (ski?.nogo || []).filter((n) => n.pts.some((p) => b.contains(p))); },
    info: (lines) => T.info(lines, dem),
    hours: (info) => tourHours(info),
    weather: (lat, lon, ele) => weather(lat, lon, ele),
    avy: () => (avy || example ? Promise.resolve() : avyErr ? Promise.reject(new Error(avyErr)) : loadAvy()),
    // The avalanche forecast on a date (yyyy-mm-dd) from lo to hi m: { r, band, area, d }, { none: "why" } without one.
    dangerOn: (lat, lon, lo, hi, date) => {
      const a = avy || example ? areaAt(lat, lon) : null, f = a && a.forecast;
      if (!f || !f.days || !f.days.length) return { none: "no forecast here today" };
      if (fcExpired(f)) return { none: "the forecast has expired" };
      const i = f.days.findIndex((d) => d.date === date);
      if (i < 0) return { none: date < f.days[0].date ? "past" : "not forecast yet" };
      return dangerAt(lat, lon, lo, hi, i);
    },
    example: () => example,
    nearSnow: (lat, lon) => { if (!snow && !snowErr) loadSnow(); return nearSnow(lat, lon); },
    showStation: (id) => { const st = (snow?.stations || []).find((x) => x.id === id); if (st) { if (!shown.has("snow")) { shown.add("snow"); applySwitches(); } showStation(st); } },
    // The way in as a tour (src "trip"): the same card as a mapped route, with its conditions, Flyover, GPX and Go.
    route: (line, name, info) => {
      const r = { id: "trip", src: "trip", type: "tour", name, tags: {}, g: [line.flat()], lines: [line], bounds: L.latLngBounds(line) };
      if (info) r.info = info;
      return r;
    },
    select: (r) => select(r, true),
    selectHut: (h) => select(h, true),
    selected: () => selected,
    // Draw your own way in with Plan a tour, from pts (the hut's end of it, or what was there).
    plan: (pts) => { riskThen(() => { if (pts) { plan.pts = pts.map((p) => [+p[0].toFixed(6), +p[1].toFixed(6)]); setTour(null); planChanged(); } setPlanning(true); }); },   // nothing of the tour changes before the agreement
    planPts: () => plan.pts.slice(),
    // A cabin trip's own tour opened again to change it (cabin-trip.js ✎): on the map, drawing, its points on the card.
    editTour: (id) => { if (!tours().some((t) => t.id === id)) return false; riskThen(() => { openTour(id); setPlanning(true); }); return true; },
    // A cabin trip's lines (cabin-trip.js): the planned tour as drawn (the less exposed way when it's on), its saved name and id.
    planLine: () => { const r = planRoute(); if (!r) return null; const t = tourOf(); return { line: r.lines[0].map((p) => [p[0], p[1]]), name: t ? t.n : tourName(), tour: t ? t.id : "" }; },
    planning: () => plan.on,
    planOffer: (o) => planOffer(o),
    planRouteLine: (r) => planRouteLine(r),
    planVia: (line, name) => planVia(line, name),
    // Ask in plain words (ask.js), a tour typed as a plan of the day ("start at the top of Showcase, ski DOA, finish in
    // Lakeside Bowl"): every named route within maxKm of c of any kind (tours, resort runs, off-piste bowls) with its
    // lines, then the tour made from its pieces (the same points as tapped, a line's end carrying { via, name }).
    namedNear: async (c, maxKm) => {
      await loadSki(); await loadCanIdx();
      const b = L.latLng(c[0], c[1]).toBounds(maxKm * 2000);
      await loadCanada(b);
      return ((ski && ski.routes) || []).filter((r) => r.name && r.bounds && b.intersects(r.bounds) && r.lines && r.lines.length)
        .map((r) => ({ id: r.id, name: nameOf(r), type: r.type, diff: r.diff || "", area: !!r.area, aka: (r.tags && r.tags["hand:aka"]) || "", lines: r.lines }));
    },
    // Trailhead parking near c (km), nearest first (ask.js: where a typed tour starts when no start is said).
    parkingNear: async (c, maxKm) => { await loadSki(); return ((ski && ski.parking) || []).map((h) => ({ lat: h.lat, lon: h.lon, name: h.name || "", d: map.distance(c, [h.lat, h.lon]) })).filter((h) => h.d <= maxKm * 1000).sort((a, b) => a.d - b.d); },
    heightAt: async (lat, lon) => { const p = [{ lat, lon }]; await T.heights(p, 0, dem); return p[0].e; },
    firstDay, planSet: function planSet(pts, o) {
      if (sport !== "ski") setSport("ski");
      // Ask's "Make this tour" and a typed plan: the tour agreement first (Skiing bug hunt 2026-12-10, B4), and a tour
      // on the map that isn't saved is asked about before it's replaced, as everywhere else (C8).
      if (!riskHas()) { riskThen(() => planSet(pts, o)); return; }
      if (!okToReplace()) return;
      snap();
      plan.pts = pts.map((p) => (p[2] ? [+p[0].toFixed(6), +p[1].toFixed(6), p[2].via ? { ...p[2], via: noBackLine(p[2].via) } : p[2]] : [+p[0].toFixed(6), +p[1].toFixed(6)]));
      plan.path = null; plan.fail = ""; plan.show = true; setTour(null);   // a new tour, not the saved one that was open
      // A new tour starts with the Less exposed way off, turned on per tour (alex 2026-11-06): Ask's "Make it the less
      // exposed way" is that choice for this tour, in the same tap as making it (alex 2026-11-07: fewer steps).
      plan.safe = !!(o && o.safe); store.set("skiSafe", plan.safe);
      if (plan.on) { plan.on = false; map.getContainer().classList.remove("sk-planning"); }
      map.fitBounds(L.latLngBounds(pts.flatMap((p) => [[p[0], p[1]], ...((p[2] && p[2].via) || [])])), { padding: [40, 40], maxZoom: 15 });
      planChanged();
      keepTour(true);   // kept at once, like ✓ Done
      // A tour asked for a day ("tomorrow", ask.js): the forecast of that day, for the less exposed way and the map.
      // Without one (today), a day picked or asked for before is forgotten: back to the day shown by default.
      if (!(o && o.date) && pickDate) { pickDate = dayDate = ""; refreshAvy(); }
      if (o && o.date) (avy || example ? Promise.resolve() : loadAvy()).then(() => {
        const ar = areaAt(pts[0][0], pts[0][1]), f = ar && ar.forecast, i = f && f.days ? f.days.findIndex((d) => d.date === o.date) : -1;
        if (i >= 0) { pickDate = o.date; if (o.date !== dayDate) { refreshAvy(); plan.path = null; planChanged(); } }
      }).catch(() => {});
      if (window.tfSnapTo) setTimeout(() => window.tfSnapTo("half"), 0);
      if (window.tfPanelScrollTo) setTimeout(() => window.tfPanelScrollTo($("skPlan")), 50);
    },
    loadJs: (n) => loadJs(n),
    // Ask (ask.js): the less exposed way in to a spot from the plowed road that gives it (as This spot's Safest way here).
    safeTo: (lat, lon) => { if (sport !== "ski") setSport("ski"); if (plan.on) setPlanning(false); safeTo(lat, lon); },
    // Ask (ask.js): the two ways to a place, drawn to pick from on the map.
    twoWays: (top, start, startName, name) => twoWays(top, start, startName, name),
    KIND, HUT_ABOUT, DANGER, BANDS, WICON, COMPASS, noWord, noWords,
  };
  // The lists of squares tfSkiOffline picks from (offline.js waits for them); false: one didn't come. Lists built outside
  // Skiing with one missing aren't kept past this save, so Skiing asks again when it opens (as warmSki does).
  window.tfSkiOfflineReady = async () => {
    await loadCanIdx();
    const all = !!canIdx && !canIdx.partial;
    if (!all) setTimeout(async () => { if (ski || skiLoading) return; canIdx = null; canIdxLoading = null; if (!(await homeIdx())) homeIdxP = null; });
    return all;
  };
  window.tfSkiOffline = (box) => {
    const tx = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
    const ty = (lat, z) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
    const tiles = [];
    for (let z = 10; z <= OFFLINE_DEM_Z; z++) for (let x = tx(box[1], z); x <= tx(box[3], z); x++) for (let y = ty(box[2], z); y <= ty(box[0], z); y++) tiles.push(DEM(z, x, y));
    const can = Object.entries(canIdx?.tiles || {}).filter(([, t]) => t.box[0] <= box[2] && t.box[2] >= box[0] && t.box[1] <= box[3] && t.box[3] >= box[1]).map(([k]) => k);
    // The whole data/ski.json only while the home regions aren't in squares yet (they come with can, above).
    const whole = Object.keys(canIdx?.tiles || {}).some((k) => k.startsWith(HOME_DIR)) ? [] : ["ski"];
    const data = [...[...whole, "ski-terrain", "avalanche", "avalanche-reports", "snow-stations", "snowmobile-clubs", "grooming", "sled-zones", "sled-parks", "ski-heat", "rogers-pass", "rogers-status", "freeride-lines", "slackcountry"].map((n) => "data/" + n), ...CAN_DIRS.map((d) => d + "index"),
      // The glaciers of the saved area's squares (glaciers.js, guarded).
      ...(window.tfGlaciers && window.tfGlaciers.files ? window.tfGlaciers.files(box) : []), ...can,
      // The heatmap's sharp files for the squares in the saved area (only once the heatmap has loaded: it's a switch).
      ...(heat ? heat.squares.filter((t) => t.f && t.box[0] <= box[2] && t.box[2] >= box[0] && t.box[1] <= box[3] && t.box[3] >= box[1]).map((t) => "data/ski-heat/" + t.key) : [])].map((n) => new URL(`${n}.json`, location.href).href);
    return { data, tiles };
  };

  // ---------- switching sport ----------
  // Each sport's own scripts load only the first time that sport is picked (alex's fix list 2026-10-28: the first open
  // was 2.4 MB of scripts for every sport), so MTB opens without Hunting, Fishing, Skiing's extras or Moto. They run
  // in this order (the order they used to have in index.html), after the page's own scripts, and each one draws
  // itself for the sport that's on when it arrives. Same ?v= as this script, for the same cache rule.
  const jsVer = (document.currentScript && new URL(document.currentScript.src).search) || "";
  const SPORT_JS = ["crownland", "hunting", "fish-bait", "fish-route", "fishing", "compass", "webcams", "lifts", "uphill", "sled-zones", "glaciers", "rogers", "slackcountry", "freeride", "ski-areas", "helicat", "trip-core", "cabin-trip", "camper", "japanese", "japan-snow", "jp-resorts", "jp-radar", "moto", "moto-trip", "moto-day", "moto-find", "hike", "hike-trip", "fishing-trip", "hunting-trip", "bike-trip"];
  const NEEDS = {
    hunt: ["crownland", "hunting", "compass", "trip-core", "hunting-trip"],
    fish: ["crownland", "fish-bait", "fish-route", "fishing", "trip-core", "fishing-trip"],
    ski: ["webcams", "lifts", "uphill", "sled-zones", "glaciers", "rogers", "slackcountry", "freeride", "ski-areas", "helicat", "trip-core", "cabin-trip", "camper", "japanese", "japan-snow", "jp-resorts", "jp-radar"],
    hike: ["trip-core", "hike", "hike-trip"],
    moto: ["crownland", "hunting", "trip-core", "moto", "moto-trip", "moto-day", "moto-find"],   // Moto's "Can I ride here" reads Hunting's parks and closures (window.tfHunt)
    mtb: ["trip-core", "bike-trip"],   // MTB's own scripts are in index.html; its Bike trips (bike-trip.js) come with it
  };
  const jsLoads = {}, preloads = {}, jsFails = {};
  // A script's address; after a failed download, a new one each try: Safari keeps the failure of an address and gives
  // it again at once, even with the signal back (2026-11-27 tough conditions test, the iPhone's engine).
  // Each script's own tag from the page's list (scripts/stamp.mjs, since 2026-11-30), else this script's.
  const verOf = (f) => (window.tfVer && window.tfVer[f] ? `?v=${window.tfVer[f]}` : jsVer);
  const jsSrc = (n) => { const v = verOf(`${n}.js`); return `${n}.js${v}${jsFails[n] ? `${v ? "&" : "?"}r=${jsFails[n]}` : ""}`; };
  const pageReady = new Promise((ok) => (document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", ok, { once: true }) : ok()));
  // For Skiing's extras that need a script loaded later (glaciers.js: skiers' crevasse reports from road-reports.js).
  window.tfSkiLoadJs = (n) => loadJs(n);
  // A crevasse or avalanche report saved with no signal posts once the phone is back online, even if This spot isn't
  // opened again (Fable review 2026-12-16): road-reports.js loads when one is waiting.
  const repWaiting = () => { try { return (localStorage.getItem("tf:roadRepQueue") || "[]") !== "[]"; } catch { return false; } };
  const repFlush = () => { if (navigator.onLine && repWaiting()) loadJs("road-reports").catch(() => {}); };
  window.addEventListener("online", repFlush);
  window.addEventListener("tf:sport", () => { if (sport === "ski") setTimeout(repFlush, 3000); });
  setTimeout(() => { if (sport === "ski") repFlush(); }, 5000);
  function loadJs(n) {
    if (jsLoads[n]) return jsLoads[n];
    preload(n);
    const src = jsSrc(n);
    return (jsLoads[n] = pageReady.then(() => new Promise((ok, no) => {
      // Each script on its own (not the browser's one ordered line): a download that never answers on a weak signal
      // held up every sport picked after it until the app was opened again (2026-11-27 tough conditions test).
      // loadSport keeps each sport's order.
      const el = document.createElement("script"); el.src = src; el.async = true;
      el.onload = ok; el.onerror = () => { delete jsLoads[n]; preloads[n] && preloads[n].remove(); delete preloads[n]; jsFails[n] = (jsFails[n] || 0) + 1; no(new Error(src)); };
      document.body.append(el);
    })));
  }
  // Starts a script's download now (it runs when loadJs adds it); a failed one is started afresh on the next try.
  function preload(n) {
    if (jsLoads[n] || preloads[n]) return;
    const pre = document.createElement("link"); pre.rel = "preload"; pre.as = "script"; pre.href = jsSrc(n);
    document.head.append(pre);
    preloads[n] = pre;
  }
  // A sport's scripts run one after the other, in SPORT_JS order, and all start downloading at once (preload). One that
  // fails stops the ones after it, which need it; loadSportAgain tries again from there. A download that never ends
  // holds up only the sports that need that script: once the offline helper (sw.js) has them, they come from the phone.
  const loadSport = (s) => {
    const list = SPORT_JS.filter((n) => (NEEDS[s] || []).includes(n));
    list.forEach(preload);
    return list.reduce((p, n) => p.then(() => loadJs(n)), Promise.resolve());
  };
  window.tfLoadSport = loadSport;
  // A cabin trip (or a hike trip) starting tomorrow or under way: that sport's files load a few seconds after the app
  // opens, whatever the sport, so the trip's forecast and offline copy update by themselves (trip-core.js refreshAhead, alex 2026-11-11).
  // Again when the account brings its trips (tf:settings-synced): one marked back or deleted on another device must lose
  // the reminder set on this phone too, whatever sport is open (kept: its script wasn't loaded, so it still rang; alarms
  // test 2027-01-02). tf:backSet:<sport>: the trips with a reminder set here (trip-core.js).
  const tripSports = (synced) => {
    try {
      const today = new Date().toLocaleDateString("en-CA"), day = (d, n) => { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("en-CA"); };
      // ...and a trip plan sent and not marked back (I'm back, trip-core.js), from 3 days before its return time to 3 days
      // after, so the I'm back reminder shows whatever sport is open.
      const back = (t) => { const pl = t.plan, o = pl && pl.sent && !pl.safe && pl.out ? new Date(pl.out).getTime() - Date.now() : NaN; return o > -3 * 864e5 && o < 3 * 864e5; };
      const list = (k) => JSON.parse(localStorage.getItem("tf:" + k)) || [], KIT = { skiTrips: "ski", hikeTrips: "hike", fishingTrips: "fish", huntTrips: "hunt", motoTrips: "moto", bikeTrips: "bike" };
      // (a sync may also have moved a trip's dates: any sport with a reminder set here looks at its own)
      const stale = (k) => (synced === true && list("backSet:" + KIT[k]).length > 0) || list("backSet:" + KIT[k]).some((id) => { const t = list(k).find((x) => x && x.id === id); return !t || !t.plan || t.plan.safe; });
      const soon = (k) => stale(k) || list(k).some((t) => t && ((t.hut || t.camps || (t.lines || []).length) && t.date && day(t.date, -1) <= today && today <= day(t.date, t.nights || 0) || back(t)));
      if (soon("skiTrips")) loadSport("ski").catch(() => {});
      if (soon("hikeTrips")) loadSport("hike").catch(() => {});   // a hike trip (hike-trip.js) the same way
      if (soon("fishingTrips")) loadSport("fish").catch(() => {});   // and a fishing trip (fishing-trip.js)
      if (soon("huntTrips")) loadSport("hunt").catch(() => {});   // and a hunting trip (hunting-trip.js)
      if (soon("motoTrips")) loadSport("moto").catch(() => {});   // and a moto trip (moto-trip.js)
      if (soon("bikeTrips")) loadSport("mtb").catch(() => {});   // and a bike trip (bike-trip.js)
    } catch (_) {}
  };
  setTimeout(tripSports, 6000);
  // A moto ride carried on with another sport open (the phone closed the app mid-ride): Adventure moto's script loads, for its check-in alarm.
  const motoRide = () => { try { const R = window.tfRide; if (!window.tfMoto && R && R.riding() && R.sport && R.sport() === "moto" && (JSON.parse(localStorage.getItem("tf:motoSafe")) || {}).on) loadSport("moto").catch(() => {}); } catch (_) {} };
  window.addEventListener("tf:ride", motoRide); setTimeout(motoRide, 3000);
  window.addEventListener("tf:settings-synced", (e) => { if (Array.isArray(e.detail) && e.detail.some((k) => /Trips$/.test(k))) setTimeout(() => tripSports(true), 500); });
  window.tfLoadMoto = () => loadSport("moto");
  // A sport's scripts that didn't come (the signal dropped just as the sport was picked, 2026-11-27 tough conditions
  // test: the sport's panel stayed without its Today card and tools) are asked for again while that sport is still on:
  // as soon as the signal is back, else after 5, 10, 20... s (at most 6 times). Each script draws itself when it arrives.
  // The Today card is put in once the scripts are there (today.js gives up waiting for the sport's panel after 15 s).
  const again = {};   // sport: a retry waiting (one per sport, however often it is picked)
  function loadSportAgain(s, n = 0) {
    if (n >= 6 || sport !== s || (!n && again[s])) { if (n >= 6 || sport !== s) delete again[s]; return; }
    let done = false;
    const go = () => {
      if (done) return; done = true; window.removeEventListener("online", go);
      if (sport !== s) { delete again[s]; return; }
      loadSport(s).then(() => { delete again[s]; if (sport === s && window.tfTodaySport && window.tfTodaySport.mount) window.tfTodaySport.mount(); }, () => loadSportAgain(s, n + 1));
    };
    again[s] = true;
    window.addEventListener("online", go);
    setTimeout(go, 5000 * 2 ** n);
  }
  // Sports picked on this device, last first (alex 2026-12-09: "for someone like me that could do different activity
  // every day"). The sport open now always counts as the most recent.
  const usedBefore = store.get("sport", null) != null;   // read before setSport saves the first one
  const recentSports = () => { const r = store.get("sportRecent", []); const a = (Array.isArray(r) ? r : []).filter((x, i, l) => SPORTS.includes(x) && l.indexOf(x) === i);
    return sport && !a.includes(sport) ? [sport, ...a] : a; };
  function setSport(s) {
    sport = SPORTS.includes(s) ? s : "mtb";
    loadSport(sport).catch(() => loadSportAgain(sport));
    store.set("sport", sport);
    sel.value = sport;
    for (const s of SPORTS) document.body.classList.toggle(`sport-${s}`, sport === s);
    document.body.classList.toggle("sport-alt", sport !== "mtb");
    if (window.tfSyncResultsCol) window.tfSyncResultsCol();   // wide desktop: no empty MTB results column in Skiing or Hunting
    const mtb = window.tfMtbLayers || [];
    if (sport === "mtb") mtb.forEach((l) => { if (!map.hasLayer(l)) l.addTo(map); });
    else mtb.forEach((l) => map.removeLayer(l));
    if (sport === "ski") {
      skiLayer.addTo(map); hutLayer.addTo(map); hutNames.addTo(map); hutPins.addTo(map); pinLayer.addTo(map); parkLayer.addTo(map); mineLayer.addTo(map); clubLayer.addTo(map); snowLayer.addTo(map);
      loadSki(); cullSki(); loadMine(); loadClubs(); if (shown.has("snow")) loadSnow(); renderSwitches(); renderList(); drawPlan(); renderPlan();
      if (plan.safe && plan.pts.length > 1 && !safePath() && !plan.wait && !plan.fail) planChanged();   // a way from another day (or the old demo forecast): today's
    } else {
      setPlanning(false);
      routeFocus(false);
      drawParking();
      drawHutPins();
      [skiLayer, hutLayer, hutNames, hutPins, pinLayer, parkLayer, mineLayer, clubLayer, hoverLayer, snowLayer, plan.layer].forEach((l) => map.removeLayer(l));
    }
    // The map's ▶ Ride button records a ski tour in Skiing (navigate.js). The same word as the phone's tab: Ride in
    // the riding sports, Record in the others (interface review 2026-11-02 item 6; Hunting and Fishing said Ride).
    const rideBtn = document.getElementById("navRideBtn");
    if (rideBtn) rideBtn.textContent = sport === "mtb" || sport === "moto" ? "▶ Ride" : "▶ Record";
    refreshAvy(); refreshHeat(); refreshSlope(); refreshTerrainLayers(); refreshMoreLayers();
    map.invalidateSize({ pan: false });   // the map is wider in Skiing and Hunting on a wide desktop (no results column)
    window.dispatchEvent(new CustomEvent("tf:sport", { detail: sport }));
  }
  // Recent sports count only what the person picks (Sport menu, quick row, welcome, the computer's list): opening a hut or
  // tour from search switches to Skiing without counting. The sport the app reopened in counts too on a device that used
  // the app before (its last sport), never a new device's season default.
  sel.addEventListener("change", () => {
    const was = sport, r = store.get("sportRecent", []), prev = Array.isArray(r) ? r : [];
    setSport(sel.value);
    if (was === sport) return;
    store.set("sportRecent", [sport, ...(prev.length || !usedBefore ? [] : [was]), ...prev].filter((x, i, l) => SPORTS.includes(x) && l.indexOf(x) === i));
  });

  // ---------- the sport button on the map (alex: "make the sport mode easier to access, put an icon on the map") ----------
  // Shows the current sport's icon; one tap opens the three sports, a second tap switches. On phones it is the first
  // chip of the map's chip row, on wide screens it sits at the top of the map tools; the same on the 3D map.
  // [icon, name, short name for the map button when the name is too long for it]
  const SPORT_UI = { mtb: ["🚵", "MTB"], ski: ["⛷", "Skiing"], hunt: ["🦌", "Hunting"], fish: ["🎣", "Fishing"], moto: ["🏍", "Adventure moto (ADV)", "ADV"], hike: ["🥾", "Hiking"] };
  // Line drawings like Layers, 3D and Me beside it (line-icons.js; interface review 2026-11-02 item 8).
  const line = (e, size) => (window.tfLine ? window.tfLine(e, size) : e);
  const tools = document.querySelector(".map-tools");
  let sportBtn = null, sportMenu = null;
  if (tools) {
    sportBtn = document.createElement("button");
    sportBtn.type = "button"; sportBtn.id = "sportMapBtn";
    sportBtn.setAttribute("aria-haspopup", "true"); sportBtn.setAttribute("aria-expanded", "false"); sportBtn.setAttribute("aria-controls", "sportMenu");
    sportMenu = document.createElement("div");
    sportMenu.className = "sport-menu"; sportMenu.id = "sportMenu"; sportMenu.hidden = true;
    sportMenu.setAttribute("role", "radiogroup"); sportMenu.setAttribute("aria-label", "Sport");
    sportMenu.innerHTML = `<div class="spm-head">Sport</div>` + SPORTS.map((s) =>
      `<button type="button" role="radio" data-sport="${s}" aria-checked="false"><span aria-hidden="true">${line(SPORT_UI[s][0], 22)}</span>${SPORT_UI[s][1]}</button>`).join("") + `<div class="spm-head" hidden>All sports</div>`;
    tools.prepend(sportBtn, sportMenu);
    const gap = document.getElementById("sportGap"); if (gap) gap.remove();
    const setOpen = (open) => {
      // The recent order again as it opens: the welcome can save the sports picked without a sport switch (the main one
      // already showing), and no switch redrew the menu (simpler first minutes, 2026-12-12).
      if (open) syncSportBtn();
      sportMenu.hidden = !open;
      sportBtn.setAttribute("aria-expanded", String(open));
      sportBtn.classList.toggle("open", open);
      tools.classList.toggle("menu-open", open);   // over the map key, like the Layers menu
    };
    sportBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const lb = document.getElementById("layersBtn");   // one menu at a time
      if (lb && lb.getAttribute("aria-expanded") === "true") lb.click();
      setOpen(sportMenu.hidden);
    });
    sportMenu.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-sport]");
      if (!b) return;
      setOpen(false);
      if (b.dataset.sport !== sport) { sel.value = b.dataset.sport; sel.dispatchEvent(new Event("change", { bubbles: true })); }
    });
    document.addEventListener("click", (e) => { if (!sportMenu.hidden && !sportMenu.contains(e.target) && !sportBtn.contains(e.target)) setOpen(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !sportMenu.hidden) { setOpen(false); sportBtn.focus(); } });
  }
  const syncSportBtn = () => {
    if (!sportBtn) return;
    const [icon, name, short] = SPORT_UI[sport];
    sportBtn.innerHTML = `<span class="spb-i" aria-hidden="true">${line(icon, 24)}</span><span class="spb-l" aria-hidden="true">${short || name}</span><span class="spb-c" aria-hidden="true">▾</span>`;
    sportBtn.setAttribute("aria-label", `Sport: ${name}. Change sport`);
    sportBtn.title = `Sport: ${name} (tap to change)`;
    sportMenu.querySelectorAll("button[data-sport]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.sport === sport)));
    // Recent sports first (alex 2026-12-09, picked with the quick row): the last 3 used under "Recent", then the rest.
    // One sport used so far: the plain list, as before.
    const rec = recentSports().slice(0, 3), grouped = rec.length > 1, heads = sportMenu.querySelectorAll(".spm-head");
    heads[0].textContent = grouped ? "Recent" : "Sport";
    heads[1].hidden = !grouped;
    const by = (x) => sportMenu.querySelector(`button[data-sport="${x}"]`);
    const order = grouped ? [heads[0], ...rec.map(by), heads[1], ...SPORTS.filter((x) => !rec.includes(x)).map(by)] : [heads[0], ...SPORTS.map(by), heads[1]];
    order.forEach((n) => sportMenu.append(n));
  };
  window.addEventListener("tf:sport", syncSportBtn);
  setSport(sport);

  // ---------- quick sport row at open (alex 2026-12-09, picked "quick row + recent first", with "Don't show again") ----------
  // Each time the app starts (not when it comes back from the background), the map opens straight on the last sport and a
  // small row of sports, recent first, shows over it for about 6 seconds: one tap switches, More opens the sport menu.
  // Never a window: a tap anywhere else or the time running out takes it away, and nothing waits for it. Not on a new
  // device (the welcome asks the sport) or before the terms are agreed, not for a shared link (it opens its own sport; a
  // #sport= link is already off the address, index.html), not while a window is open.
  // "Don't show again" (tf:sportRow = false) can be undone in You > Settings (index.html, "When the app opens").
  const sportRowStart = sportBtn && store.get("sportRow", true) !== false && !(window.tfWelcome && window.tfWelcome.pending) && !(window.tfTerms && window.tfTerms.pending)
    && !/^#\w+=/.test(location.hash) && !window.tfSportLink && !(window.tfLang && window.tfLang.switched) && (!navigator.webdriver || /[?&]sportrow\b/.test(location.search));   // tests: only the sport row's own check
  function showSportRow() {
    if (document.querySelector("dialog[open]") || document.getElementById("sportRow")) return;
    const host = document.querySelector(".mapwrap") || document.body;   // centred on the map, not the computer's side panel
    const rec = recentSports(), list = [...rec, ...SPORTS.filter((x) => !rec.includes(x))].slice(0, 4);
    const nm = (x) => SPORT_UI[x][2] || SPORT_UI[x][1];
    const dots = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>';
    const el = document.createElement("div");
    el.className = "sport-row"; el.id = "sportRow"; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Switch sport");
    el.innerHTML = `<div class="spr-top"><b><span>Opened in</span> <span>${esc(nm(sport))}</span></b><small>Tap another to switch</small></div>
      <div class="spr-btns">${list.map((x) => `<button type="button" data-sport="${x}" aria-pressed="${x === sport}">${line(SPORT_UI[x][0], 22)}<span>${esc(nm(x))}</span></button>`).join("")}<button type="button" data-more>${dots}<span>More</span></button></div>
      <div class="spr-bar" aria-hidden="true"><i></i></div><button type="button" class="spr-off" data-off>Don't show again</button>`;
    host.appendChild(el);
    let timer = 0;
    const off = (e) => { if (!el.contains(e.target)) hide(); };
    const opened = sport, onSport = (e) => { if (e.detail !== opened) hide(); };   // the same sport set again is no switch
    const hide = () => { clearTimeout(timer); document.removeEventListener("pointerdown", off, true); window.removeEventListener("tf:sport", onSport);
      el.classList.add("out"); setTimeout(() => el.remove(), 300); };
    // The 6 s count starts once the row is really on screen: a busy start can hold the page before its first frame.
    // Time the page spends busy (3D ground, data) doesn't count, so the row never goes before anyone could see it.
    let shown = 0, last = 0; const bar = el.querySelector(".spr-bar i");
    const tick = () => { const t = performance.now(); shown += Math.min(t - last, 300); last = t; if (document.querySelector("dialog[open]")) return hide(); /* What's new or another window came up */ if (bar) bar.style.transform = `scaleX(${Math.max(0, 1 - shown / 6000)})`; if (shown >= 6000) hide(); else timer = setTimeout(tick, 250); };
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!el.isConnected || el.classList.contains("out") || timer) return; last = performance.now(); timer = setTimeout(tick, 250); }));
    document.addEventListener("pointerdown", off, true);   // a tap on the map or any other button
    window.addEventListener("tf:sport", onSport);   // switched another way
    el.addEventListener("click", (e) => {
      e.stopPropagation();   // so the sport menu's tap-outside doesn't close it right away (More)
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.sport) { hide(); if (b.dataset.sport !== sport) { sel.value = b.dataset.sport; sel.dispatchEvent(new Event("change", { bubbles: true })); } }
      else if (b.dataset.more != null) { hide(); if (sportMenu.hidden) sportBtn.click(); }
      else if (b.dataset.off != null) {
        store.set("sportRow", false);
        clearTimeout(timer);
        el.innerHTML = `<p class="spr-note">${matchMedia("(max-width: 760px)").matches ? "Turned off. Turn it back on in You, Settings." : "Turned off. Turn it back on in Menu, Settings."}</p>`;
        timer = setTimeout(hide, 3500);
      }
    });
  }
  // After the map's first paint, so the usable map is never held up (2-second rule).
  if (sportRowStart) setTimeout(showSportRow, 300);
  window.tfSportRow = { show: showSportRow };
})();
