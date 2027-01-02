// Snowmobile closures and community watersheds in Skiing (a tester via alex 2026-12-13: a snowmobile overlay with
// "watershed boundaries (Sproatt specifically)"; project rule "closed means closed").
// From data/sled-zones.json (scripts/build-sled-zones.mjs, BC's open map data, nightly with the closures job):
//  - the Sea to Sky Land and Resource Management Plan's non-motorized winter zones (RA1, RA1-A), which the Province
//    closes to motorized recreation every year from December 1 to May 31 (Notice of Rescission, December 19, 2023):
//    red while the closure is in effect, grey outside those dates. Whistler's 21 Mile Creek and the north side of
//    Sproatt are in the Callaghan zone.
//  - BC's community watersheds (drinking water sources), blue outlines: a designation, not a closure, and said so. A
//    closed zone names the watersheds lying mostly inside it (cw); watershed fills draw under the closures and only their dashed edges over them: the
//    tester "didn't see the Sproatt watershed closure area" because the Callaghan zone that holds it showed only its name.
//  - BC's legal snowmobile closures under the Wildlife Act's Motor Vehicle Prohibition Regulation (mv; alex 2026-12-13
//    "double-check everywhere"), each checked against the regulation's own words: red while closed to snowmobiles
//    (by the dates in w, minus the snowmobile exceptions in x), grey at other times of year, purple dashes where the
//    regulation lets snowmobiles in only on some trails or corridors (k "part"). The box quotes the regulation.
//  - BC's provincial parks, recreation areas and conservancies, and the national parks in BC (parks, from
//    data/sled-parks.json; alex 2026-12-13 "check with all provincial and federal parks too"): magenta dashes. BC's park
//    regulation lets a snowmobile in only where a sign allows or a park officer authorizes; a national park needs the
//    superintendent's written permission. The box quotes the rule.
// Tapping a spot opens a box that leads with the closure and its source, then any watershed there. A snowmobile
// trail's card leads with the closure when the trail goes into a closed zone. Drawn on the flat map; the web 3D map
// and native 3D copy the filled areas from it (map3d.js fill3d, native-map.js), so every device shows them.
// The "Snowmobile closures and watersheds" switch is winter.js's (key "sledzone", part of the Snowmobile view).
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const isSki = () => document.body.classList.contains("sport-ski");
  const on = () => isSki() && !!(window.tfSki && window.tfSki.layerOn && window.tfSki.layerOn("sledzone"));
  const MIN_Z = 8;
  // The closures' and parks' files (about 0.8 MB to download, 2.7 MB to read) wait at the app's start until the map
  // people see is drawn: the page's own load on the website, the phone's own map (native-map.js "tf:mapdrawn") in the apps,
  // at most 4 s. They were asked with everything else at Skiing's start and took their share of the connection from the
  // map itself (alex's iPhone: the phone's map drawn in 2.5-2.9 s from 2026-12-14, 1.7-2.0 s before; pre-launch check B5).
  // A tap that needs them (a card, This spot) still asks at once (load, loadAll).
  const app = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  let mapIn = performance.now() > 8000;   // (picked later than the app's start: nothing to wait for)
  if (!mapIn) {
    const go = () => { if (mapIn) return; mapIn = true; setTimeout(draw, 0); };
    if (document.readyState === "complete" && !app) mapIn = true;
    else { addEventListener(app ? "tf:mapdrawn" : "load", go, { once: true }); setTimeout(go, Math.max(0, 4000 - performance.now())); }   // at most 4 s: a stuck picture never hides the closures
  }

  // The order's words (Ministry of Water, Land and Resource Stewardship, Notice of Rescission, December 19, 2023).
  const ORDER = {
    url: "https://www2.gov.bc.ca/assets/gov/farming-natural-resources-and-industry/natural-resource-use/land-water-use/crown-land/notice_of_permission_rescission.pdf",
    name: "BC Ministry of Water, Land and Resource Stewardship, Notice of Rescission (December 19, 2023, Land Act)",
    rule: "Closed to snowmobiles and all other motorized recreation from December 1 to May 31 every year.",
    small: "All motorized recreation, every year from December 1 to May 31.",
    small1a: "All motorized recreation except aircraft drop-off and pick-up, every year from December 1 to May 31.",
    note: "The order does not apply to motorized access in exercise of an Aboriginal right.",
    mamquam: "The order makes an exception for motorized travel on this zone's roads (its Schedule C map).",
  };
  const PLAN = "https://catalogue.data.gov.bc.ca/dataset/5d859a89-f173-4006-82f9-16254de2c1fc";
  const CW = "https://catalogue.data.gov.bc.ca/dataset/bc57faf7-23e4-43fe-918a-e999936dbafa";
  const CW_INFO = "https://www2.gov.bc.ca/gov/content/environment/air-land-water/water/drinking-water/source-water/source-water-protection/community-watersheds";
  const C = { closed: "#e03131", off: "#868e96", ws: "#0b7285", part: "#7048e8", park: "#9a5a1f" };   // dark cyan: not the ski touring blue. park: brown, not the snowshoe purple (alex 2026-12-18, N14)
  // Parks: dark purple, never the snowmobile trails' and clubs' magenta (#c2255c, winter.js): a park's dashed edge read
  // like a sled trail (2026-12-16 hunt Q1, alex chose "own colour (dark purple)"). The phone test checks they differ.
  const REG = "https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/18_2024";
  const REG_MAPS = "https://www2.gov.bc.ca/gov/content/sports-culture/recreation/motor-vehicle-prohibitions/snowmobiling-in-bc/snowmobile-closures";
  const REG_NAME = "Wildlife Act, Motor Vehicle Prohibition Regulation (B.C. Reg. 18/2024)";
  // Parks' own rules, word for word.
  const PARK = {
    url: "https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/180_90_01",
    name: "Park, Conservancy and Recreation Area Regulation (B.C. Reg. 180/90), section 24(3)",
    words: "A person must not use or operate a snowmobile in a park, conservancy or recreation area except (a) in an area or on a trail as permitted by a sign or other device, or (b) as authorized by a park officer.",
    rule: "Snowmobiles only in an area or on a trail a sign allows, or as a park officer authorizes.",
    data: "https://catalogue.data.gov.bc.ca/dataset/1130248f-f1a3-4956-8b2e-38d29d3e4af7",
  };
  const NP = {
    url: "https://laws-lois.justice.gc.ca/eng/regulations/C.R.C.,_c._1126/",
    name: "National Parks Highway Traffic Regulations, section 41(1)",
    rule: "An over-snow vehicle needs the park superintendent's written permission (Parks Canada).",
    info: "https://parks.canada.ca/",
  };
  // Water supply areas closed to the public by who runs them (data age and closures check 2027-01-01, C7: a tour or a spot
  // in the Capilano watershed said only "drinking water source"). The outlines are DataBC's community watersheds, by their
  // ids here, with their boxes (so a card elsewhere never asks for the file). Seymour's outline takes in ground outside the
  // closed part (the Lower Seymour reserve), so it isn't named.
  const MV = { who: "Metro Vancouver", rule: "Metro Vancouver says its water supply areas are closed to public access.", url: "https://metrovancouver.org/services/water/the-regional-system" };
  const CRD = { who: "Capital Regional District", rule: "The Capital Regional District says there is no public access to this water supply area.", url: "https://www.crd.ca/service/drinking-water/watershed-protection/greater-victoria-water-supply-area" };
  const WATER = { "cw-16": { ...MV, b: [49.3881, -123.2081, 49.5595, -122.9991] }, "cw-208": { ...CRD, b: [48.4591, -123.6582, 48.5521, -123.581] }, "cw-150": { ...CRD, b: [48.5146, -123.7606, 48.6278, -123.6315] } };
  const PK_TYPE = { pp: "Provincial park", ra: "Recreation area", cons: "Conservancy", np: "National park" };
  // A regulation area's dates, as MMDD windows that can run over New Year.
  // By BC's calendar, whatever the phone's (hunt 2027-01-01, T1: on Tokyo time a closure ended a day early).
  const mmdd = (d = new Date()) => { const [, m, x] = d.toLocaleDateString("sv-SE", { timeZone: "America/Vancouver" }).split("-"); return +m * 100 + +x; };
  const inWin = (t, [a, b]) => (a <= b ? t >= a && t <= b : t >= a || t <= b);
  const mvNow = (x, t = mmdd()) => x.w.some((w) => inWin(t, w)) && !x.x.some((w) => inWin(t, w));
  const isNow = (x, now) => (x.sch ? !x.k && mvNow(x) : now);   // closed to snowmobiles today (Sea to Sky zones: Dec 1 to May 31)
  // Dec 1 to May 31.
  const inEffect = (d = new Date()) => { const t = mmdd(d); return t >= 1201 || t <= 531; };

  let data = null, loading = null, parks = null, parksP = null, zFail = false, pFail = false, lastTry = 0;   // *Fail: the last download of that file failed
  // A file, or null when it isn't there (404). A failed download (no signal, a server error) is thrown and never kept:
  // the next move or tap asks again (2026-12-16 hunt H1: one failed download on a weak signal hid every closure until
  // the app was opened again, with nothing saying so).
  const getJson = (f) => { const v = window.tfVer && window.tfVer[f]; return fetch(`${f}${v ? `?v=${v}` : ""}`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject(new Error(`HTTP ${r.status}`)))); };
  function loadParks() {
    if (parks || parksP) return parksP || Promise.resolve(parks);
    return (parksP = getJson("data/sled-parks.json").then((d) => { parks = d && Array.isArray(d.parks) ? d : { parks: [] }; parksP = null; pFail = false; if (data) { draw(); keyRender(); } window.dispatchEvent(new Event("tf:sled-zones")); return parks; },
      () => { parksP = null; pFail = true; keyRender(); return null; }));
  }
  function load(noParks) {
    // Parks come in their own file, asked at the same time; the closures draw as soon as theirs is in.
    if (noParks !== true) loadParks();
    if (data || loading) return loading || Promise.resolve(data);
    return (loading = getJson("data/sled-zones.json")
      .then((d) => { data = d && (d.closed || d.ws || d.mv) ? d : { closed: [], ws: [], mv: [] }; (data.mv || []).forEach(numName); loading = null; zFail = false; draw(); keyRender(); window.dispatchEvent(new Event("tf:sled-zones")); return data; },
        () => { loading = null; zFail = true; keyRender(); return null; }));
  }
  const pk = () => (parks && parks.parks) || [];
  // Both files (a staging area's lead needs the parks too): the closures, or null when they couldn't be downloaded (the
  // parks may still be missing then: parksOk()).
  const loadAll = () => Promise.all([load(), loadParks()]).then(() => data);

  // ---------- where a spot is ----------
  const inRing = (la, lo, r) => {
    let c = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ya, xa] = r[i], [yb, xb] = r[j];
      if ((ya > la) !== (yb > la) && lo < ((xb - xa) * (la - ya)) / (yb - ya) + xa) c = !c;
    }
    return c;
  };
  const inShape = (la, lo, x) => la >= x.b[0] && la <= x.b[2] && lo >= x.b[1] && lo <= x.b[3] && x.s.some((p) => inRing(la, lo, p[0]) && !p.slice(1).some((h) => inRing(la, lo, h)));
  // An area the regulation's layer names only by its number ("42", mv-329 north of Mackenzie: Skiing bug hunt N25) is
  // titled as a closed area with that number (scripts/build-sled-zones.mjs does the same).
  function numName(x) { if (/^\d+$/.test(String(x.n || "").trim())) x.n = `Closed area ${String(x.n).trim()}`; }
  const at = (la, lo) => (data ? { closed: (data.closed || []).filter((x) => inShape(la, lo, x)), mv: (data.mv || []).filter((x) => inShape(la, lo, x)), pk: pk().filter((x) => inShape(la, lo, x)), ws: (data.ws || []).filter((x) => inShape(la, lo, x)) } : { closed: [], mv: [], pk: [], ws: [] });

  // ---------- drawing ----------
  // Each area's shapes are made once and kept (by id): a pan only adds the ones coming into view and takes out the ones
  // leaving it, so the 3D maps (map3d.js, native-map.js) aren't sent every big outline again after each move.
  map.createPane("sledZones").style.zIndex = 414;   // under the ski runs and uphill areas (415)
  const R = L.canvas({ pane: "sledZones", padding: 0.3, tolerance: 0 });
  // Watersheds take a tap only on their edge (wider for a finger): a tap inside one keeps the map's own tap.
  const RE = L.canvas({ pane: "sledZones", padding: 0.3, tolerance: 10 });
  const planning = () => !!document.querySelector(".sk-planbar:not([hidden])");
  if (window.tfSkiTapThrough) { window.tfSkiTapThrough(R, { under: true, skip: planning }); window.tfSkiTapThrough(RE, { under: true, skip: planning }); }
  const layer = L.layerGroup();
  let picked = "", made = new Map(), madeFor = "";   // id -> its layers; madeFor: the season the styles were made for
  const boxIn = (b, v) => b[0] <= v.getNorth() && b[2] >= v.getSouth() && b[1] <= v.getEast() && b[3] >= v.getWest();
  const boxMeet = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
  // A tap in an area opens This spot like anywhere else (slope, avalanche rating, weather), led by the rules here and their
  // source (spotLead below); the full box opens from there. Before, the box opened instead of This spot, so a ski tourer
  // tapping anywhere in Garibaldi Park got only the snowmobile rule (Skiing bug hunt 2026-12-17, N1).
  // Handed on as the map's own tap, so its guards still apply (placing a point, recording, the double-tap wait). The 3D
  // maps fire this layer's click without passing it on to the map, so it is fired on the map here.
  const tap = (e) => {
    if (planning()) return;
    L.DomEvent.stopPropagation(e);
    const ll = e.latlng;
    if (window.tfSkiSpot) map.fire("click", { latlng: ll, layerPoint: map.latLngToLayerPoint(ll), containerPoint: map.latLngToContainerPoint(ll), originalEvent: e.originalEvent });
    else openBox(ll.lat, ll.lng);
  };
  const wsStyle = (sel) => ({ color: sel ? "#ffe14d" : C.ws, weight: sel ? 3 : 1.6 });
  const clStyle = (sel, now, part) => ({ color: sel ? "#ffe14d" : part ? C.part : now ? C.closed : C.off, weight: sel ? 3 : 2.2 });
  // The zone's name with the watersheds inside it, for its tooltip.
  const wsTip = (x) => (x.cw && x.cw.length ? `<br><span>${x.cw.length > 1 ? "Community watersheds in this zone:" : "Community watershed in this zone:"}</span> <span>${esc(x.cw.join(", "))}</span>` : "");
  const pkTip = (x) => (x.t === "np" ? "over-snow vehicles need Parks Canada's written permission" : "snowmobiles only where a sign allows or a park officer authorizes");
  function make(x, ws, now, park) {
    if (park) {
      const pg = L.polygon(x.s, { renderer: R, color: C.park, weight: 2, opacity: 0.9, dashArray: "8 5", fillColor: C.park, fillOpacity: 0.06, fill3d: true });
      pg.bindTooltip(`<span>${esc(x.n)}: ${pkTip(x)}</span>`, { sticky: true });
      pg.on("click", tap);
      return [pg];
    }
    if (ws) {
      const fill = L.polygon(x.s, { renderer: R, interactive: false, stroke: false, fillColor: C.ws, fillOpacity: 0.1, fill3d: true });
      const edge = L.polyline(x.s.map((p) => p[0]), { renderer: RE, ...wsStyle(false), opacity: 0.9, dashArray: "6 5" });
      edge.bindTooltip(`${esc(x.n)}: drinking water source`, { sticky: true });
      edge.on("click", tap);
      return [fill, edge];
    }
    const part = x.k === "part", cnow = isNow(x, now), c = part ? C.part : cnow ? C.closed : C.off;
    const pg = L.polygon(x.s, { renderer: R, ...clStyle(false, cnow, part), opacity: 0.95, dashArray: cnow ? null : "6 4", fillColor: c, fillOpacity: cnow ? 0.24 : part ? 0.05 : 0.08, fill3d: true, closure: true });   // closure: over every other area (area-order.js)
    const tip = x.sch ? (part ? "snowmobiles only where the regulation allows" : cnow ? "closed to snowmobiles now" : "closed to snowmobiles at other times of year")
      : now ? "closed to snowmobiles until May 31" : "closed to snowmobiles Dec 1 to May 31";
    pg.bindTooltip(`<span>${esc(x.n)}: ${tip}</span>${wsTip(x)}`, { sticky: true });
    pg.on("click", tap);
    return [pg];
  }
  function clear() { layer.clearLayers(); made = new Map(); }
  function draw() {
    const want = on() && map.getZoom() >= MIN_Z;
    if (!want) { if (map.hasLayer(layer)) map.removeLayer(layer); clear(); return; }
    // Asked again after a failed download, at most every 15 s while the map moves (a tap on a trail asks at once).
    const again = () => { if (Date.now() - lastTry < 15e3) return false; lastTry = Date.now(); return true; };
    if (!data) { if (mapIn && !loading && again()) load(); return; }
    if (!parks && !parksP && (!pFail || again())) loadParks();
    if (!map.hasLayer(layer)) layer.addTo(map);
    const v = map.getBounds().pad(0.3), now = inEffect(), season = `${now}${mmdd()}`;
    if (madeFor !== season) { clear(); madeFor = season; }
    const keep = new Set();
    // Watersheds first, then parks, then closures: a closure's red is never under a watershed's or a park's colour (alex
    // 2026-12-16, 3D at Mount Brew: the Brew watershed's cyan covered the closure). The 3D maps draw areas in the order
    // they were made; one coming into view later (after a move) goes under the closures too (area-order.js).
    // The watersheds' dashed edges draw over everything (their own canvas, and lines over fills in 3D).
    // A watershed or park is never drawn without the closures it overlaps (the film thread 2026-12-16: in a tilted 3D
    // fly-over the Brew watershed came into view before the Mount Brew closure and showed alone over closed ground).
    const wsIn = (data.ws || []).filter((x) => boxIn(x.b, v)), pkIn = pk().filter((x) => boxIn(x.b, v)), soft = wsIn.concat(pkIn);
    // (only within the ground the 3D maps copy, 2 screens each way: native-map.js, map3d.js on phones)
    const v2 = map.getBounds().pad(2);
    const clIn = (list) => list.filter((x) => boxIn(x.b, v) || (boxIn(x.b, v2) && soft.some((y) => boxMeet(x.b, y.b))));
    for (const [list, ws, park] of [[wsIn, true], [pkIn, false, true], [clIn(data.mv || []), false], [clIn(data.closed || []), false]]) for (const x of list) {
      keep.add(x.id);
      if (!made.has(x.id)) { const ls = make(x, ws, now, park); ls.forEach((l) => layer.addLayer(l)); made.set(x.id, { ls, ws, sel: false }); }
      const m = made.get(x.id), sel = picked === x.id;
      if (m.sel !== sel) { m.sel = sel; m.ls[m.ls.length - 1].setStyle(park ? { color: sel ? "#ffe14d" : C.park, weight: sel ? 3 : 2 } : ws ? wsStyle(sel) : clStyle(sel, isNow(x, now), x.k === "part")); }
    }
    for (const [id, m] of made) if (!keep.has(id)) { m.ls.forEach((l) => layer.removeLayer(l)); made.delete(id); }
  }
  let lastKey = "";
  const keySig = () => (on() && data && map.getZoom() >= MIN_Z ? keyHas(map.getBounds()).join() : "");
  // What the Key needs lines for in view: closed now, closed at other times, limits only, watersheds.
  function keyHas(v) {
    const now = inEffect(), cl = [...(data.closed || []), ...(data.mv || [])].filter((x) => boxIn(x.b, v));
    return [cl.some((x) => !x.k && isNow(x, now)), cl.some((x) => !x.k && !isNow(x, now)), cl.some((x) => x.k === "part"), (data.ws || []).some((x) => boxIn(x.b, v)), pk().some((x) => boxIn(x.b, v))];
  }
  map.on("moveend", () => {
    if (on()) draw(); else if (made.size) draw();
    const k = keySig(); if (k !== lastKey) { lastKey = k; keyRender(); }   // the Key's lines follow what's in view
  });
  window.addEventListener("tf:ski-layers", () => { draw(); lastKey = keySig(); keyRender(); });
  window.addEventListener("tf:sport", () => setTimeout(() => { draw(); lastKey = keySig(); keyRender(); if (!isSki() && dlg.open) dlg.close(); }, 0));

  // ---------- the map key ----------
  const keyRender = () => { if (window.tfSkiKeyRender) window.tfSkiKeyRender(); };
  // Said in the Key while a file couldn't be downloaded (closed means closed: never a map that only looks free of closures).
  const FAIL = "Snowmobile closures couldn't be downloaded (no connection?): they show once the connection is back.";
  const PFAIL = "Parks' snowmobile rules couldn't be downloaded (no connection?): they show once the connection is back.";
  const failNote = (t) => `<li class="lg-note" style="list-style:none" role="note"><span>${esc(t)}</span></li>`;
  (window.tfSkiKeyExtra = window.tfSkiKeyExtra || []).push(() => {
    if (!on() || map.getZoom() < MIN_Z) return "";
    if (!data) return zFail ? failNote(FAIL) : "";
    return keyLines() + (pFail && !parks ? failNote(PFAIL) : "");
  });
  const keyLines = () => {
    const [cn, co, cp, ws, pa] = keyHas(map.getBounds());
    const area = (c, a, t, dash) => `<li><span class="sk-kic"><i class="uh-karea" style="background:color-mix(in srgb, ${c} ${a}%, transparent);border:2px ${dash ? "dashed" : "solid"} ${c}"></i></span>${t}</li>`;
    return (cn ? area(C.closed, 30, "Closed to snowmobiles now") : "")
      + (co ? area(C.off, 10, "Closed to snowmobiles at other times of year", true) : "")
      + (cp ? area(C.part, 8, "Snowmobiles only on the trails or corridors a regulation allows", true) : "")
      + (pa ? area(C.park, 8, "Park: snowmobiles only where its rules allow", true) : "")
      + (ws ? area(C.ws, 10, "Community watershed (drinking water source)", true) : "")
      + (cn || co || cp || ws ? `<li class="lg-note" style="list-style:none">Closures and watersheds: BC Data Catalogue and BC Laws${data.builtAt ? `, read ${esc(readOn(data.builtAt))}` : ""}</li>` : "")
      + (pa ? `<li class="lg-note" style="list-style:none">Parks: BC Data Catalogue, BC Laws and Justice Laws${parks && parks.parksAt ? `, read ${esc(readOn(parks.parksAt))}` : ""}</li>` : "");
  };

  // ---------- the box ----------
  const dlg = document.createElement("dialog");
  dlg.className = "uh-dlg sz-dlg";
  dlg.setAttribute("aria-label", "Snowmobile closure details");
  document.body.appendChild(dlg);
  const css = document.createElement("style");
  css.textContent = `
dialog.sz-dlg h3.sz-h { margin: 14px 0 4px; font-size: .95rem; }
dialog.sz-dlg .sz-ws { margin-top: 8px; }
dialog.sz-dlg blockquote.sz-q { margin: 4px 0 8px; padding: 6px 10px; border-left: 3px solid var(--line, #ccc); font-size: .85rem; opacity: .9; }
#skDetail .sz-lead { margin: 6px 0 0; }
#skSpot .sz-spot { margin: 6px 0 8px; display: grid; gap: 6px; }
#skSpot .sz-spot .uh-state { display: flex; align-items: flex-start; gap: 10px; padding: 8px 10px; border-radius: 12px; background: color-mix(in srgb, var(--c) 14%, transparent); border: 1px solid color-mix(in srgb, var(--c) 45%, transparent); }
#skSpot .sz-spot .uh-state i { width: 12px; height: 12px; margin-top: 4px; border-radius: 50%; background: var(--c); flex: none; }
#skSpot .sz-spot .uh-state small { display: block; margin-top: 1px; color: var(--muted); font-size: .84rem; line-height: 1.35; }
#skSpot .sz-spot .uh-state .uh-who { margin: 0 0 1px; font-size: .74rem; font-weight: 600; text-transform: uppercase; letter-spacing: .03em; }
#skSpot .sz-spot .sk-note { margin: 0; }
#skiPane .sk-wbst.sz-park, #skDetail .sk-wbst.sz-park { background: #f8f0fc; color: #5f1d6e; }
`;
  document.head.appendChild(css);
  const linkA = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener"><span>${esc(t)}</span> ↗</a>`;
  const fmtDay = (iso) => { const t = Date.parse(iso); return t ? new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ""; };
  const readOn = (iso) => { const t = Date.parse(iso); return t ? new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ""; };
  function closedHtml(x, now, many) {
    const c = now ? C.closed : C.off;
    return `<div class="uh-state" style="--c:${c}"><i></i><div><small class="uh-who">Provincial closure</small><b>${now ? "Closed to snowmobiles now" : "Closed to snowmobiles from December 1"}</b><small>${esc(x.z === "RA1-A" ? ORDER.small1a : ORDER.small)}</small></div></div>
      ${cwLine(x)}
      <dl>${many ? `<dt>Zone</dt><dd>${esc(x.n)}</dd>` : ""}<dt>Type</dt><dd>${esc(x.z === "RA1-A" ? "RA1-A: non-motorized, aircraft access" : "RA1: non-motorized only")}</dd><dt>Plan</dt><dd>Sea to Sky Land and Resource Management Plan</dd></dl>
      <p class="uh-rule">${/mamquam lake south/i.test(x.n) ? `${esc(ORDER.mamquam)} ` : ""}${esc(ORDER.note)}</p>`;
  }
  // The watersheds a closed zone holds, named under its state (Callaghan: Twentyone Mile, Whistler's water at Sproatt).
  // A watershed the box already shows under "Also here" isn't named again (no doubles).
  let wsShown = new Set();
  const cwLine = (x) => {
    const cw = (x.cw || []).filter((n) => !wsShown.has(n));
    return cw.length ? `<p class="uh-rule sz-cw"><span>${cw.length > 1 ? "Community watersheds in this zone:" : "Community watershed in this zone:"}</span> <b>${esc(cw.join(", "))}</b></p>` : "";
  };
  const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const day = (t) => `${MO[Math.floor(t / 100) - 1]} ${t % 100}`;
  // A regulation area's dates in plain words.
  const winTxt = (w) => (w[0] === 101 && w[1] === 1231 ? "all year" : `${day(w[0])} to ${day(w[1])} every year`);
  function mvHtml(x, many, names) {
    const part = x.k === "part", cnow = isNow(x), c = part ? C.part : cnow ? C.closed : C.off;
    const state = part ? "Snowmobiles only where the regulation allows" : cnow ? "Closed to snowmobiles now" : "Closed to snowmobiles at other times of year";
    const dates = `<small><span>${esc(x.sch === "1" ? "Closed to motor vehicles" : "Closed to snowmobiles")}:</span> <span>${esc(x.w.map(winTxt).join(", "))}.</span>${x.x.length ? ` <span>Exception for snowmobiles:</span> <span>${esc(x.x.map(winTxt).join(", "))}.</span>` : ""}</small>`;
    const words = data.mvr && data.mvr[x.r];
    return `<div class="uh-state" style="--c:${c}"><i></i><div><small class="uh-who">Wildlife Act closure</small><b>${state}</b>${dates}</div></div>
      ${cwLine(x)}
      <dl>${many ? `<dt>${names.length > 1 ? "Areas" : "Area"}</dt><dd>${esc(x.g ? `${x.g}: ${names.join(", ")}` : names.join(", "))}</dd>` : x.g ? `<dt>Region</dt><dd>${esc(x.g)}</dd>` : ""}<dt>Under</dt><dd><span>Motor Vehicle Prohibition Regulation, Schedule</span> ${esc(x.sch)}</dd></dl>
      ${words ? `<p class="uh-rule"><span>${part ? "The regulation lets snowmobiles in only as its words and map say:" : "The regulation's words:"}</span></p><blockquote class="sz-q" lang="en">${esc(words)}</blockquote>` : ""}`;
  }
  // One block per kind of rule (BC's parks together, national parks together), each park named once (no doubles where
  // two parks' simplified outlines overlap at a shared border).
  const pkGroups = (list, many) => [list.filter((x) => x.t !== "np"), list.filter((x) => x.t === "np")].filter((g) => g.length)
    .map((g) => pkHtml(g.length > 1 ? Object.assign({}, g[0], { n: g.map((x) => x.n).join(", "), multi: true }) : g[0], many || g.length > 1)).join("");
  function pkHtml(x, many) {
    const np = x.t === "np";
    // The rule once: BC's in the regulation's own words, the national parks' in one line (its source under "Under").
    return `<div class="uh-state" style="--c:${C.park}"><i></i><div><small class="uh-who">${np ? "Parks Canada" : "BC Parks"}</small><b>${np ? "Over-snow vehicles only with written permission" : "Snowmobiles only where a sign allows"}</b>${np ? `<small>${esc(NP.rule)}</small>` : ""}</div></div>
      <dl>${many ? `<dt>${x.multi ? "Parks" : "Park"}</dt><dd>${esc(x.n)}</dd>${x.multi ? "" : `<dt>Type</dt><dd>${esc(PK_TYPE[x.t] || "Park")}</dd>`}` : ""}<dt>Under</dt><dd>${esc(np ? NP.name : PARK.name)}</dd></dl>
      ${np ? "" : `<p class="uh-rule"><span>The regulation's words:</span></p><blockquote class="sz-q" lang="en">${esc(PARK.words)}</blockquote>`}`;
  }
  // Whole sentences, each with its French (scripts/i18n/rules.d/sled-zones.js).
  const wsLine = (x, titled) => {
    const src = x.src ? ` (${esc(x.src)})` : "";
    const t = x.org ? `${titled ? "Supplies" : "Drinking water source for"} ${esc(x.org)}${src}.` : titled ? (x.src ? `Water from ${esc(x.src)}.` : "") : `Drinking water source${src}.`;
    return t ? `<small>${t}</small>` : "";
  };
  function wsHtml(x, titled) {
    return `<div class="uh-state sz-ws" style="--c:${C.ws}"><i></i><div><small class="uh-who">Community watershed</small><b>${esc(titled ? "Drinking water source" : x.n)}</b>${wsLine(x, titled)}</div></div>
      ${WATER[x.id] ? `<p class="uh-rule"><b>${esc(WATER[x.id].rule)}</b> ${linkA(WATER[x.id].url, WATER[x.id].who)}</p>` : `<p class="uh-rule">A community watershed designation on its own is not a closure. Other rules can apply to it; a closure order is shown above when there is one here.</p>`}
      <dl>${x.d ? `<dt>Designated</dt><dd>${esc(fmtDay(x.d))}</dd>` : ""}${x.law ? `<dt>Under</dt><dd>${esc(x.law)}</dd>` : ""}</dl>`;
  }
  function openBox(la, lo) {
    const h = at(la, lo);
    if (!h.closed.length && !h.mv.length && !h.pk.length && !h.ws.length) return;
    // Closed today first, then the rest.
    h.mv.sort((a, b) => isNow(b) - isNow(a));
    const now = inEffect(), first = h.closed[0] || h.mv[0] || h.pk[0] || h.ws[0];
    wsShown = new Set(h.ws.map((x) => x.n));
    picked = first.id;
    // The title names the area when there is one of its kind; several get a plain title and each its own name (names once).
    // Overlapping areas under the same section, state and dates show once, with their names together (no doubles).
    const groups = new Map();
    for (const x of h.mv) { const k = [x.r, x.k || "", isNow(x), JSON.stringify(x.w), JSON.stringify(x.x), x.g].join("|"); if (!groups.has(k)) groups.set(k, [x, []]); groups.get(k)[1].push(x.n); }
    const mvGroups = [...groups.values()];
    const nc = h.closed.length + mvGroups.length, one = h.closed[0] || h.mv[0];
    const np = h.pk.length, pkOnly = !nc && np;
    const title = nc === 1 && !np ? (h.closed.length ? one.n : mvGroups[0][1].length > 1 ? mvGroups[0][1].join(", ") : one.n) : nc > 1 && !np ? "No-snowmobile zones" : nc && np ? "Closures and parks" : pkOnly ? (np === 1 ? h.pk[0].n : "Parks") : h.ws.length === 1 ? first.n : "Community watersheds";
    dlg.innerHTML = `<button type="button" class="uh-x" aria-label="Close">✕</button>
      <h2>${esc(title)}</h2>
      ${nc && !np ? `<p class="uh-sub">${esc(nc > 1 ? "Provincial closures" : !h.mv.length ? "No-snowmobile zone" : h.mv[0].k === "part" ? "Snowmobile limits" : isNow(h.mv[0]) ? "No-snowmobile zone" : "Seasonal closure")}</p>` : pkOnly ? `<p class="uh-sub">${esc(np === 1 ? PK_TYPE[h.pk[0].t] || "Park" : "Park rules for snowmobiles")}</p>` : ""}
      ${h.closed.map((x) => closedHtml(x, now, nc + np > 1)).join("")}
      ${mvGroups.map(([x, names]) => mvHtml(x, nc + np > 1, names)).join("")}
      ${pkGroups(h.pk, nc + np > 1)}
      ${(nc || np) && h.ws.length ? `<h3 class="sz-h">Also here</h3>` : ""}
      ${h.ws.map((x) => wsHtml(x, !nc && !np && h.ws.length === 1)).join("")}
      <p class="uh-foot">${h.closed.length ? `<span>Closure: ${esc(ORDER.name)}.</span> <span>Zone outline from the Sea to Sky plan's map in the BC Data Catalogue${data.closedAt ? `, read ${esc(readOn(data.closedAt))}` : ""}.</span> ` : ""}${h.mv.length ? `<span>Closure: ${esc(REG_NAME)}, BC Laws${data.mvAt ? `, read ${esc(readOn(data.mvAt))}` : ""}.</span> <span>Area outline from the BC Data Catalogue (Motor Vehicle Prohibition Regulation areas).</span> <span>The regulation lists other exceptions (highways, trapping, some commercial use).</span> ` : ""}${np ? `<span>Park outlines from the BC Data Catalogue${parks && parks.parksAt ? `, read ${esc(readOn(parks.parksAt))}` : ""}.</span> ` : ""}${h.ws.length ? `<span>Watershed outline from the BC Data Catalogue (Community Watersheds)${data.wsAt ? `, read ${esc(readOn(data.wsAt))}` : ""}.</span> ` : ""}<span>Outlines are simplified and can be off by tens of metres: the official maps and the signs on the ground are the reference.</span><br>${[
        ...(h.closed.length ? [linkA(ORDER.url, "The order and its maps"), linkA(PLAN, "Sea to Sky plan zones")] : []),
        ...(h.mv.length ? [linkA(REG, "The regulation"), linkA(REG_MAPS, "Snowmobile closure maps")] : []),
        ...(h.pk.some((x) => x.t !== "np") ? [linkA(PARK.url, "The park regulation")] : []),
        ...(h.pk.length ? [linkA(PARK.data, "Park data")] : []),
        ...(h.pk.some((x) => x.t === "np") ? [linkA(NP.url, "The national park regulation")] : []),
        ...(h.ws.length ? [linkA(CW_INFO, "About community watersheds"), linkA(CW, "Watershed data")] : [])].join(" · ")}</p>`;
    dlg.querySelector(".uh-x").onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
    draw();
  }
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { picked = ""; draw(); });

  // ---------- a snowmobile trail's card leads with a closure it goes into ----------
  // (closed-lead rule: the rule and its source first, under the trail's name and type)
  // Every point of the trail, and every piece of it that crosses a zone's edge (a long straight piece can cut a corner).
  const cross = (a, b, c, d) => {
    const o = (p, q, r) => Math.sign((q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]));
    return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
  };
  const segIn = (p, q, x) => {
    if (Math.max(p[0], q[0]) < x.b[0] || Math.min(p[0], q[0]) > x.b[2] || Math.max(p[1], q[1]) < x.b[1] || Math.min(p[1], q[1]) > x.b[3]) return false;
    if (inShape(p[0], p[1], x) || inShape(q[0], q[1], x)) return true;
    return x.s.some((poly) => poly.some((r) => r.some((c, i) => i > 0 && cross(p, q, r[i - 1], c))));
  };
  function zonesOn(lines) {
    const hit = new Map();
    for (const ln of lines || []) for (let i = 0; i < ln.length; i++) {
      const p = ln[i], q = ln[i + 1] || p;
      for (const x of data.closed || []) if (!hit.has(x.id) && segIn(p, q, x)) hit.set(x.id, x);
      for (const x of data.mv || []) if (!x.k && !hit.has(x.id) && segIn(p, q, x)) hit.set(x.id, x);
    }
    return [...hit.values()];
  }
  function parksOn(lines) {
    const hit = new Map();
    for (const ln of lines || []) for (let i = 0; i < ln.length; i++) { const p = ln[i], q = ln[i + 1] || p; for (const x of pk()) if (!hit.has(x.id) && segIn(p, q, x)) hit.set(x.id, x); }
    return [...hit.values()];
  }
  // Only the trail picked last writes its line: a slower answer for one picked before is dropped (2026-12-16 hunt H2:
  // before the files were in, a first trail's closure could land on the card of a second one tapped right after).
  let selSeq = 0, selItem = null;
  // The rules here lead the card, right under the trail's type line and before the club's grooming line (#sbTrail):
  // closed means closed (2026-12-19 snowmobile hunt B2: a club trail into a zone showed "Club lists 8 of 13 trails open"
  // first). glaciers.js puts its line after this one, so the order is the same whichever file comes in first.
  const lead1 = (el, tag) => tag.after(el);
  const MV_RULE = "Closed to snowmobiles now, except where the regulation allows (its words and map are in the zone's box on the map).";
  window.addEventListener("tf:ski-select", (e) => lead(e.detail && e.detail.item));
  // A card that said the closures or parks weren't checked gets its line again once they come in.
  window.addEventListener("tf:sled-zones", () => { const el = $("szLead"); if (selItem && el && /not checked|couldn/.test(el.dataset.miss || "")) lead(selItem); });
  function lead(r) {
    const seq = ++selSeq;
    const old = $("szLead"); if (old) old.remove();
    selItem = r && r.type === "snowmobile" && r.lines ? r : null;
    if (!selItem) return;
    loadAll().then((ok) => {
      const tag = $("skRcTag");
      if (seq !== selSeq || !tag || $("szLead")) return;
      if (!ok) {   // (the parks alone missing: the closures lead as usual, with a line saying the parks weren't checked)
        // Couldn't be checked: said so, under the trail's name (never a card that only looks free of closures).
        const el = document.createElement("p");
        el.id = "szLead"; el.className = "sk-wbst sz-lead"; el.setAttribute("role", "note");
        el.dataset.miss = "not checked"; el.innerHTML = `<span>Closures not checked</span><small class="sk-note"><span>${esc(FAIL)}</span></small>`;
        lead1(el, tag);
        return;
      }
      let z = zonesOn(r.lines);
      const pz = parksOn(r.lines);
      // A park's rule and source (closed-lead rule), never called a closure; under a closure line when there is one too.
      const pp = pz.filter((x) => x.t !== "np"), nps = pz.filter((x) => x.t === "np");
      const pkNote = `${pp.length ? ` <span>${esc(PARK.rule)}</span> <span>Source: ${esc(PARK.name)}.</span> ${linkA(PARK.url, "The park regulation")}` : ""}${nps.length ? ` <span>${esc(NP.rule)}</span> <span>Source: ${esc(NP.name)}.</span>` : ""}`;
      // The parks' file missing (its download failed): said under the trail's name, or after its closure line.
      const pkMiss = !parks ? ` <span>${esc(PFAIL)}</span>` : "";
      if (!z.length && !pz.length && pkMiss) {
        const el = document.createElement("p");
        el.id = "szLead"; el.className = "sk-wbst sz-lead"; el.setAttribute("role", "note");
        el.dataset.miss = "not checked"; el.innerHTML = `<span>Parks not checked</span><small class="sk-note">${pkMiss}</small>`;
        lead1(el, tag);
        return;
      }
      if (!z.length && pz.length) {
        const el = document.createElement("p");
        el.id = "szLead"; el.className = "sk-wbst sz-park sz-lead"; el.setAttribute("role", "note");
        el.innerHTML = `<span>Goes into a park</span> <b>${esc(pz.map((x) => x.n).join(", "))}</b><small class="sk-note">${pkNote}</small>`;
        lead1(el, tag);
        return;
      }
      if (!z.length) return;
      // Only zones closed today are named when there are any; otherwise all, said to be not in effect today.
      const now = inEffect(), zt = z.filter((x) => isNow(x, now)), today = zt.length > 0;
      if (today) z = zt;
      const s2s = z.filter((x) => !x.sch), mv = z.filter((x) => x.sch);
      const el = document.createElement("p");
      el.id = "szLead"; el.className = "sk-wbst closed sz-lead"; el.setAttribute("role", "note");
      // A Wildlife Act area closed today says the regulation's exceptions are in its box, as a staging area's line does
      // (2026-12-19 snowmobile hunt C5: several let sleds use marked corridors, such as the Chappell Creek trail).
      el.innerHTML = `<span>${today ? "Goes into a no-snowmobile zone" : "Goes into a no-snowmobile zone (not in effect today)"}</span> <b>${esc(z.map((x) => x.n).join(", "))}</b><small class="sk-note">${s2s.length ? ` <span>${esc(ORDER.rule)}</span> <span>Source: ${esc(ORDER.name)}.</span> ${linkA(ORDER.url, "The order")}` : ""}${mv.length ? `${today ? ` <span>${esc(MV_RULE)}</span>` : ""} <span>Source: ${esc(REG_NAME)}.</span> ${linkA(REG, "The regulation")}` : ""}${pz.length ? ` <span>Also goes into a park:</span> <b>${esc(pz.map((x) => x.n).join(", "))}</b>${pkNote}` : ""}${pkMiss}</small>`;
      if (pkMiss) el.dataset.miss = "not checked";
      lead1(el, tag);
    });
  }

  // The closures in effect today at a spot, each with its rule and source in whole sentences (winter.js: a club's staging
  // area inside one leads its line with it; alex 2026-12-13, a pin north of Pemberton sat inside the South Creek zone).
  function closedAt(la, lo) {
    if (!data) return [];
    const h = at(la, lo), now = inEffect();
    return [
      ...(now ? h.closed.map((x) => ({ n: x.n, rule: ORDER.rule, src: ORDER.name })) : []),
      ...h.mv.filter((x) => !x.k && isNow(x)).map((x) => ({ n: x.g ? `${x.g}: ${x.n}` : x.n, rule: MV_RULE, src: REG_NAME })),
      ...h.pk.map((x) => ({ n: x.n, park: true, rule: x.t === "np" ? NP.rule : PARK.rule, src: x.t === "np" ? NP.name : PARK.name })),
    ];
  }
  // This spot (winter.js #skSpotZone) inside a closure, park or watershed while the layer is on: each rule here in one line
  // with its source, leading the card (closed means closed), and a button for the box with the rules' own words.
  function spotLead(la, lo) {
    const h = at(la, lo), now = inEffect();
    // Parks' file not read (no connection): say so rather than show a park as having no rule (review of the 2026-12-17 hunt).
    const pkMiss = !parks ? `<p class="sk-note">${esc(PFAIL)}</p>` : "";
    if (!h.closed.length && !h.mv.length && !h.pk.length && !h.ws.some((x) => !WATER[x.id])) return pkMiss ?   // (a closed water supply area leads on its own: waterSlot)
      `<div class="sz-spot">${pkMiss}</div>` : "";
    const row = (c, who, b, n) => `<div class="uh-state" style="--c:${c}"><i></i><div><small class="uh-who">${esc(who)}</small><b>${esc(b)}</b>${n ? `<small>${esc(n)}</small>` : ""}</div></div>`;
    const mv = h.mv.slice().sort((a, b) => isNow(b) - isNow(a)).map((x) => {
      const part = x.k === "part", cnow = isNow(x);
      return row(part ? C.part : cnow ? C.closed : C.off, "Wildlife Act closure", part ? "Snowmobiles only where the regulation allows" : cnow ? "Closed to snowmobiles now" : "Closed to snowmobiles at other times of year", x.n);
    });
    const rows = [...new Set([
      ...h.closed.map((x) => row(now ? C.closed : C.off, "Provincial closure", now ? "Closed to snowmobiles now" : "Closed to snowmobiles from December 1", x.n)),
      ...mv,
      ...h.pk.map((x) => (x.t === "np" ? row(C.park, "Parks Canada", "Over-snow vehicles only with written permission", x.n) : row(C.park, "BC Parks", "Snowmobiles only where a sign allows", x.n))),
      ...h.ws.filter((x) => !WATER[x.id]).map((x) => row(C.ws, "Community watershed", "Drinking water source", x.n)),
    ])];
    const src = [h.closed.length && ORDER.name, h.mv.length && REG_NAME, h.pk.some((x) => x.t !== "np") && PARK.name, h.pk.some((x) => x.t === "np") && NP.name, h.ws.some((x) => !WATER[x.id]) && "BC Data Catalogue (community watersheds)"].filter(Boolean);
    // One whole sentence per source, so each gets its French (2026-12-19 snowmobile hunt C2: joined with ";" the French
    // never matched and the ministry's name stayed in English on This spot).
    return `<div class="sz-spot">${rows.join("")}<p class="sk-note">${src.map((x) => `<span>Source: ${esc(x)}.</span>`).join(" ")}</p>${pkMiss}<button type="button" class="sk-lowlink sz-more">The rules' own words and maps</button></div>`;
  }
  // ---------- a closed water supply area leads This spot, a planned tour's card and a mapped route's (rule 13) ----------
  // waterSlot(kind, lines): a place at the top of the card, filled once the outlines are in (asked only when the spot or
  // the line is near one; the layer can be off). Same box as a resort's closed area (uphill.js .uh-shut), which also takes
  // "Plan a tour from here" off This spot.
  const waterAt = {};   // kind -> its card's lines
  const segs = (lines, fn) => { for (const ln of lines) for (let i = 0; i < ln.length; i++) if (fn(ln[i], ln[i + 1] || ln[i])) return true; return false; };
  const nearWater = (lines) => Object.keys(WATER).filter((id) => { const b = WATER[id].b; return segs(lines, (p, q) => Math.max(p[0], q[0]) >= b[0] && Math.min(p[0], q[0]) <= b[2] && Math.max(p[1], q[1]) >= b[1] && Math.min(p[1], q[1]) <= b[3]); });
  const waterIn = (lines) => { const ids = nearWater(lines); return ids.length && data ? (data.ws || []).filter((x) => ids.includes(x.id) && segs(lines, (p, q) => segIn(p, q, x))) : []; };
  const waterSrc = (W) => `${linkA(W.url, W.who)} <span>(outline: DataBC community watersheds${data.wsAt ? `, read ${esc(readOn(data.wsAt))}` : ""})</span>`;
  const WMISS = "Couldn't check the closed water supply areas near here (no connection?).";
  function waterHtml(kind) {
    const lines = waterAt[kind];
    if (!lines) return "";
    if (!data) return zFail ? `<p class="uh-none">${esc(WMISS)}</p>` : "";
    const hit = waterIn(lines), by = [...new Set(hit.map((x) => WATER[x.id].who))].map((w) => hit.filter((x) => WATER[x.id].who === w));
    return by.map((xs) => `<div class="uh-shut" role="note"><p class="uh-sh"><b>${kind === "spot" ? "This spot is in a closed water supply area" : kind === "tour" ? "This tour goes into a closed water supply area" : "Goes into a closed water supply area"}</b></p>
        <p>${xs.map((x) => `<span>${esc(x.n)}</span>`).join(", ")}</p><p>${esc(WATER[xs[0].id].rule)}</p><p class="uh-none">${waterSrc(WATER[xs[0].id])}</p></div>`).join("");
  }
  const fillWater = () => { for (const k in waterAt) document.querySelectorAll(`.sz-water[data-kind="${k}"]`).forEach((el) => { const h = waterHtml(k); if (el.innerHTML !== h) el.innerHTML = h; }); };
  let waterTry = 0;
  const askWater = () => { waterTry = Date.now(); if (!data) load(true).then(() => { fillWater(); window.dispatchEvent(new Event("tf:uphill-read")); }); };   // (the event: native 3D's slope card reads its rows again)
  function waterSlot(kind, lines) {
    waterAt[kind] = lines && lines.length && nearWater(lines).length ? lines : null;
    if (!waterAt[kind]) return "";
    askWater();
    return `<div class="uh-slot sz-water" data-kind="${kind}">${waterHtml(kind)}</div>`;
  }
  // The same for a slope tapped in native 3D (winter.js tfSkiAvySpot), as plain rows like uphill.js spotLines.
  function waterLines(lat, lon) {
    const lines = [[[lat, lon]]];
    if (!nearWater(lines).length) return "";
    if (!data) { if (zFail && Date.now() - waterTry > 15e3) askWater(); if (zFail) return `<p class="sk-note">${esc(WMISS)}</p>`; askWater(); return ""; }
    return waterIn(lines).map((x) => `<p class="sk-warn"><span>This spot is in a closed water supply area</span></p><p><span>${esc(x.n)}</span></p><p>${esc(WATER[x.id].rule)}</p><p class="sk-note">${waterSrc(WATER[x.id])}</p>`).join("");
  }
  window.addEventListener("online", () => { if (zFail && !data && waterTry) askWater(); });
  window.addEventListener("tf:ski-select", (e) => {
    const r = e.detail && e.detail.item, old = $("szWater"), tag = $("skRcTag");
    if (old) old.remove();
    const html = r && r.lines && r.src !== "plan" && tag ? waterSlot("line", e.detail.lines && e.detail.lines.length ? e.detail.lines : r.lines) : "";
    if (!html) return;
    const el = document.createElement("div"); el.id = "szWater"; el.innerHTML = html; tag.after(el);
  });
  window.addEventListener("tf:ski-spot", (e) => {
    const d = e.detail || {}, key = `${d.lat},${d.lon}`;
    const put = () => {
      const el = $("skSpotZone");
      if (!el || el.dataset.at !== key || !on()) return;
      el.innerHTML = spotLead(d.lat, d.lon);
      const b = el.querySelector(".sz-more"); if (b) b.addEventListener("click", () => openBox(d.lat, d.lon));
    };
    const el = $("skSpotZone"); if (el) el.dataset.at = key;
    if (!on()) return;
    if (data && parks) put(); else loadAll().then(put, put);   // parks' rules too, before the lead is drawn
  });
  window.tfSledZones = { waterSlot, waterLines, colors: C, parksOk: () => !!parks, load, loadAll, reload: () => { data = null; loading = null; parks = null; parksP = null; zFail = pFail = false; return load(); }, at, closedAt, inEffect, open: openBox, spotLead, data: () => data, ready: () => !!(data && parks) };   // reload: the phone test's stand-in data
  window.dispatchEvent(new Event("tf:uphill"));   // a card drawn before this file came asks again (winter.js)
  draw();
})();
