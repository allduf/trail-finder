// Uphill routes and closed areas in Skiing (alex 2026-12-02: "can you look on whistler blackcomb web site if they have
// somewhere the information of the open area ... so we can know when we can hik up", then "add the permanently closed
// area too" and "add that feature to all resort that have that information too").
// What a resort's own terrain status map says, read live from it and drawn on the flat map, the 3D map and native 3D
// (map3d.js and native-map.js copy these lines and their taps from the flat map):
//  - its uphill routes, coloured by the status the resort gives each one (open, experts only / caution, closed),
//  - its zones the resort marks closed today, and its permanently closed areas.
// Tapping one opens a box: the resort's status word and its map key's meaning, when the resort last set it, length or
// top height, and links to the resort's map and uphill rules. Nothing is estimated here: shapes and status are the
// resort's own, read from its map's public data service (ArcGIS, open to browsers), every 5 minutes while shown.
// A resort is added in SOURCES below (its layers, which field holds the name, the status and the time, and what each
// status number means in the resort's own legend). Each one needs the resort's written permission before launch.
// A "Uphill routes" switch in the Resorts group of the Skiing layers turns it on and off (on by default).
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const isSki = () => document.body.classList.contains("sport-ski");
  const EVERY = 5 * 60e3;
  let on = true;
  try { on = localStorage.getItem("tf:skiUphill") !== "false"; } catch {}

  // ---------- the resorts that publish it ----------
  // st: the status numbers in the resort's own data, as our words (open / caution / closed). key: the resort's own legend
  // line for that colour, quoted on the box. kind: route (a line), zone (an area shown only while closed), perm (an area
  // closed for good). early: a route the resort lists as early-season access.
  const WB = "https://services3.arcgis.com/XthfLqjm6BwtGUpE/arcgis/rest/services/";
  const SOURCES = [
    {
      id: "wb", name: "Whistler Blackcomb", box: [49.98, -123.03, 50.16, -122.82],
      map: "https://whistlerblackcombterrainmap.com/", rules: "https://www.whistlerblackcomb.com/mountain-info/backcountry",
      rule: "Whistler Blackcomb's rule: inside its ski area boundary, uphill travel only on its designated routes marked with signs.",
      // A closed or permanently closed area's box (alex 2026-12-03: "when we click on the zone it should tell that that
      // zone it close and why"). The map gives no reason per area: the resort's safety page, in its own words.
      safety: "https://www.whistlerblackcomb.com/mountain-info/mountain-safety",
      why: {
        closed: "The resort's map gives no reason for each zone. Its safety page says areas can be closed for avalanche danger, debris or control work; cliffs, fallen trees, ditches or holes; a race or event; or machinery operating.",
        perm: "The resort's map gives no reason for each permanently closed area. Its safety page lists permanent closures among its closed areas.",
      },
      closedRule: "Whistler Blackcomb's safety page: skiing and snowboarding in closed areas is strictly prohibited, and passes will be revoked for violation.",
      key: {
        route: { open: "Open", caution: "Use caution, access only through uphill travel routes", closed: "Closed" },
        zone: { open: "Open", caution: "Experts only, or a temporary boundary early and late in the season", closed: "Closed" },
      },
      // What the resort's backcountry page says about a single route (its own words, shortened).
      notes: {
        "South Route": "Whistler Blackcomb's page: an interim, time-restricted route, open only from 5 am to 9:30 am, and you must be clear to the bottom of Seventh Heaven by 9:30 am.",
        "East Col": "Whistler Blackcomb's page: requires a lift ticket and high alpine clearance.",
      },
      layers: [
        { kind: "route", url: WB + "Backcountry_Access/FeatureServer/0", name: "Name", m: "mountain", status: "status", time: "Timestamp", st: { 1: "open", 2: "caution", 3: "closed" } },
        { kind: "route", early: true, url: WB + "Early_Season_Uphill_Access/FeatureServer/0", name: "Name", m: "Mountain", status: "Status", time: "timestamp", st: { 1: "open", 2: "caution", 3: "closed" } },
        { kind: "zone", url: WB + "WB_Zones/FeatureServer/0", name: "Name", m: "mountain", status: "status", time: "Timestamp", top: "max_elev", st: { 1: "open", 2: "caution", 3: "closed" } },
        { kind: "zone", url: WB + "Lakeside_Zone/FeatureServer/0", name: "Name", m: "mountain", status: "status", time: "timestamp", top: "max_elev", st: { 1: "open", 2: "closed" } },
        { kind: "zone", url: WB + "Rockfall_Public_Restricted_Access_Zone/FeatureServer/0", name: "Name", m: "Mountain", status: "status", time: "EditDate", st: { 1: "open", 2: "caution", 3: "closed" } },
        { kind: "perm", url: WB + "Permanent_Closures/FeatureServer/0", name: "NAME", m: "MOUNTAIN" },
      ],
    },
    // Resorts that give their uphill status only on their own web page (no shapes): read by the lift status function
    // (supabase/functions/lift-status, ?up=), shown as one dot at the resort with the list of its routes on its box.
    // at: just off the bottom of the resort's lowest lift (data/ski-lifts.json).
    // lift: the resort is also in that function's lift list (an older copy of the function, without ?up=, answers
    // ?r= with that resort's lifts only, and nothing is drawn until the new one is deployed).
    { id: "bromont", name: "Bromont", at: [45.3020, -72.6385], lift: true, page: "https://www.bromontmontagne.com/conditions-detaillees/", rules: "https://www.bromontmontagne.com/randonnee-alpine/" },
    { id: "orford", name: "Mont Orford", at: [45.3112, -72.2112], lift: true, page: "https://montorford.com/en-ca/winter/uphill-condition" },
    { id: "msa", name: "Mont-Sainte-Anne", at: [47.0750, -70.9085], lift: true, page: "https://mont-sainte-anne.com/conditions-de-neige-ski-alpin/" },
    { id: "sutton", name: "Mont Sutton", at: [45.1040, -72.5640], lift: true, page: "https://montsutton.com/conditions/" },
    { id: "panorama", name: "Panorama", at: [50.4580, -116.2410], page: "https://www.panoramaresort.com/while-you-are-here/mountain-safety",
      rule: "Panorama's page: the designated uphill route is Stringer to all of Founder's Ridge terrain, 9 am to 4 pm in core winter. Taynton Trail, Deck's Cross, Messerli's Mile and Campbell's Canyon are closed to uphill traffic, and uphill travel is closed during the snowmaking season (first snowfall to January 21) and after the ski season." },
  ].map((s) => (s.at ? { ...s, list: true, box: [s.at[0] - 0.05, s.at[1] - 0.07, s.at[0] + 0.05, s.at[1] + 0.07] } : s));
  const FN = "super-service";   // the lift status function's name on the live project (lifts.js)
  const LWORD = { open: "Open", hold: "Opening in stages", closed: "Closed", scheduled: "Opens later", unknown: "Status not given" };

  const C = { open: "#2f9e44", caution: "#f08c00", closed: "#e03131", perm: "#5c0b0b" };
  // How strong the areas are filled, on every map and in the Key (alex 2026-12-29: "Lighter red, same outline", both maps:
  // runs and snow show through better; the outline and the permanent areas' crosshatch keep them marked).
  const FILL = { closed: 0.15, perm: 0.24 };
  // The resort's words: a route's middle status is "Use caution" on its legend, a zone's is "Experts only".
  const WORD = { open: "Open", caution: "Use caution", closed: "Closed", perm: "Permanently closed" };
  const wordOf = (x) => (x.kind === "zone" && x.s === "closed" ? "Closed today" : x.kind !== "route" && x.s === "caution" ? "Experts only" : WORD[x.s] || "Status not given");
  const keyOf = (x) => `${x.src}|${x.kind}|${x.early ? 1 : 0}|${x.m || ""}|${x.n}`;   // (same name on both mountains: two areas)
  const KIND = { route: "Uphill route", early: "Early season uphill route", zone: "Zone", perm: "Permanently closed area", list: "Uphill routes" };

  const css = document.createElement("style");
  css.textContent = `
.lm-ski .sk-slot button .uh-upd { display: block; color: var(--muted); font-size: .74rem; line-height: 1.25; font-weight: 400; }
dialog.uh-dlg { border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 14px 14px 12px; width: min(440px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.uh-dlg::backdrop { background: rgba(0,0,0,.45); }
dialog.uh-dlg h2 { margin: 0 40px 2px 0; font-family: var(--font-display); font-size: 1.25rem; overflow-wrap: anywhere; }
dialog.uh-dlg .uh-sub { margin: 0 0 10px; color: var(--muted); font-size: .86rem; }
dialog.uh-dlg .uh-x { position: absolute; top: 10px; right: 10px; width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 18px; cursor: pointer; }
dialog.uh-dlg .uh-state { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--c) 14%, transparent); border: 1px solid color-mix(in srgb, var(--c) 45%, transparent); }
dialog.uh-dlg .uh-state i { width: 14px; height: 14px; margin-top: 3px; border-radius: 50%; background: var(--c); flex: none; }
dialog.uh-dlg .uh-state b { font-size: 1.05rem; }
dialog.uh-dlg .uh-state small { display: block; margin-top: 2px; color: var(--muted); font-size: .84rem; line-height: 1.35; }
dialog.uh-dlg .uh-state .uh-who { margin: 0 0 1px; font-size: .76rem; font-weight: 600; text-transform: uppercase; letter-spacing: .03em; }
dialog.uh-dlg dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 12px 0 0; font-size: .9rem; }
dialog.uh-dlg dt { color: var(--muted); }
dialog.uh-dlg dd { margin: 0; font-weight: 600; }
dialog.uh-dlg .uh-rule { margin: 10px 0 0; font-size: .88rem; line-height: 1.4; }
dialog.uh-dlg .uh-foot { margin: 12px 0 0; font-size: .8rem; color: var(--muted); line-height: 1.45; }
dialog.uh-dlg .uh-foot a { color: var(--accent); font-weight: 600; }
.sk-key .uh-kline { display: inline-block; width: 22px; height: 0; border-top: 4px dashed; vertical-align: middle; }
.sk-key .uh-kdot { display: inline-block; width: 12px; height: 12px; border-radius: 50%; border: 2px solid #fff; background: linear-gradient(90deg, #2f9e44 50%, #e03131 50%); box-shadow: 0 0 0 1px #0005; vertical-align: middle; }
dialog.uh-dlg ul.uh-list { margin: 10px 0 0; padding: 0; list-style: none; font-size: .9rem; }
dialog.uh-dlg ul.uh-list li { display: flex; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid var(--line); }
dialog.uh-dlg ul.uh-list li i { width: 10px; height: 10px; border-radius: 50%; background: var(--c); flex: none; }
dialog.uh-dlg ul.uh-list li span:last-child { margin-left: auto; color: var(--muted); font-size: .84rem; text-align: right; }
dialog.uh-dlg h3.uh-g { margin: 12px 0 0; font-size: .86rem; color: var(--muted); }
dialog.uh-dlg h3.uh-why { margin: 12px 0 2px; font-size: .9rem; }
dialog.uh-dlg .uh-none { margin: 6px 0 0; font-size: .8rem; color: var(--muted); }
.uh-slot .uh-sh { margin: 12px 0 4px; font-size: .9rem; font-weight: 700; }
.uh-slot .uh-zones { display: flex; flex-wrap: wrap; gap: 6px; }
.uh-slot .uh-zones button { display: inline-flex; align-items: center; gap: 6px; min-height: 34px; padding: 5px 10px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--c) 45%, transparent); background: color-mix(in srgb, var(--c) 10%, transparent); color: var(--fg); font: inherit; font-size: .84rem; cursor: pointer; }
.uh-slot .uh-zones button i { width: 10px; height: 10px; border-radius: 3px; background: var(--c); flex: none; }
.uh-slot .uh-zones button small { color: var(--muted); font-size: .76rem; }
.uh-slot .uh-none { margin: 4px 0 0; font-size: .8rem; color: var(--muted); }
.uh-shut { margin: 8px 0; padding: 10px 12px; border-radius: 12px; border: 1px solid color-mix(in srgb, #e03131 50%, transparent); background: color-mix(in srgb, #e03131 12%, transparent); font-size: .88rem; line-height: 1.4; }
.uh-shut p { margin: 0 0 6px; } .uh-shut p:last-child { margin: 6px 0 0; } .uh-shut .uh-sh { font-size: 1rem; } .uh-shut .uh-zones { margin: 8px 0; } .uh-shut .uh-zones button { text-align: left; border-color: color-mix(in srgb, #e03131 45%, transparent); } .uh-shut .uh-zones button small { flex: none; } .uh-shut .uh-zones button i { box-shadow: 0 0 0 1px #fff6; }
/* In a closed area the card doesn't offer a tour there (closed means closed). */
#skSpot:has(.uh-shut) :is([data-act=plan], [data-act=safe]) { display: none; }
#skiPane #skSpot:has(.uh-shut) .sk-spotplan [data-act=slope] { grid-column: 1 / -1; }
.uh-shut a, .uh-slot > .uh-none a { color: var(--accent); font-weight: 600; }
#skiPane .uh-run { margin: 6px 0 0; }
.sk-key .uh-karea { display: inline-block; width: 18px; height: 12px; border-radius: 3px; vertical-align: middle; }
`;
  document.head.appendChild(css);

  // ---------- reading the resorts' maps ----------
  const live = {};   // source id -> { items: [...], at, err }
  let polling = null, timer = 0;
  const near = () => {
    if (map.getZoom() < 9) return [];
    const b = map.getBounds().pad(0.5);
    return SOURCES.filter((s) => b.intersects(L.latLngBounds([s.box[0], s.box[1]], [s.box[2], s.box[3]])));
  };
  // Only the fields used, the shapes in lat/lon to 5 decimals (about 1 m).
  const queryUrl = (ly) => `${ly.url}/query?where=1%3D1&outFields=${encodeURIComponent([ly.name, ly.m, ly.status, ly.time, ly.top].filter(Boolean).join(","))}&returnGeometry=true&outSR=4326&geometryPrecision=5&f=geojson`;
  // A resort's uphill list from the lift status function: one item, the dot at the resort.
  async function readList(s) {
    const acct = window.tfAccount;
    if (!acct || !acct.url) throw new Error("no answer from the server");
    // r: see "lift" above (an older function without ?up= then reads one resort's lifts, not every resort).
    const r = await fetch(`${acct.url}/functions/v1/${FN}?up=${s.id}&r=${s.lift ? s.id : "sutton"}`, { cache: "no-store" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const d = await r.json(), v = d && d.up && d.up[s.id];
    if (!v) return [];   // the function doesn't read uphill status yet
    // The resort's page didn't answer: its last answer (up to 30 min old, the function's), marked as such.
    const v2 = v.err && v.old ? v.old : v, stale = v2 !== v ? Date.parse(v2.readAt) || 0 : 0;
    const routes = (v2.routes || []).filter((x) => x && x.n).map((x) => ({ n: String(x.n), s: LWORD[x.s] ? x.s : "unknown", g: x.g ? String(x.g) : "" }));
    if (!routes.length) { if (v.err) throw new Error("no answer from the server"); return []; }
    const open = routes.filter((x) => x.s === "open").length, part = routes.some((x) => x.s === "hold");
    const sum = open ? "open" : part ? "caution" : routes.every((x) => x.s === "closed") ? "closed" : "";
    return [{ kind: "list", src: s.id, n: s.name, s: sum, routes, open, stale, t: v2.noDate ? 0 : Date.parse(v2.t) || 0, g: { type: "Point", coordinates: [s.at[1], s.at[0]] } }];
  }
  async function readSource(s) {
    if (s.list) return readList(s);
    // Each layer on its own: one the resort takes down (a season's layer) leaves the others drawn.
    const got = await Promise.allSettled(s.layers.map((ly) => fetch(queryUrl(ly), { signal: AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined })
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((d) => {
        if (!d || d.error || !Array.isArray(d.features)) throw new Error("no answer from the server");
        return d.features.filter((f) => f.geometry && f.properties).map((f) => {
          const p = f.properties, raw = ly.status ? String(p[ly.status] == null ? "" : p[ly.status]).trim() : "";
          const s2 = ly.kind === "perm" ? "perm" : ly.st[raw] || "";
          const t = ly.time ? +p[ly.time] : 0;
          return { kind: ly.kind, early: !!ly.early, src: s.id, n: String(p[ly.name] || "").trim(), m: String(p[ly.m] || "").trim().replace(/^Wh[a-z]{4,7}$/i, "Whistler"),
            s: s2, t: t > 0 ? t : 0, top: ly.top && +p[ly.top] > 0 ? +p[ly.top] : 0, g: f.geometry };
        });
      })));
    const ok = got.filter((r) => r.status === "fulfilled");
    if (!ok.length) throw got[0].reason;
    // Skiing bug hunt 2026-12-10: a layer that didn't answer read as "none marked closed": its kind is kept, so the
    // card says that part of the map didn't answer.
    const items = ok.flatMap((r) => r.value);
    items.failed = [...new Set(s.layers.filter((_, i) => got[i].status === "rejected").map((ly) => ly.kind))];
    return items;
  }
  // Skiing bug hunt 2026-12-10: a failed read set "at" to now, so the box said "Read just now" over items from an
  // older read, kept with no age limit. okAt stays the last good read; a failed read keeps the items only while that
  // read is under 30 minutes old (better nothing than an old status shown as current).
  // After a failed read the next move, tap or connection asks again, 15 s apart, not 5 minutes later (Skiing bug hunt
  // 2027-01-01, U1: one failed read at opening took the routes and the closed zones off the map until the timer).
  const AGAIN = 15e3, due = (v) => !v || Date.now() - v.at > (v.err ? AGAIN : EVERY);
  const KEEP = 30 * 60e3;
  const gotOk = (s, items) => { live[s.id] = { items, at: Date.now(), okAt: Date.now(), failed: items.failed || [] }; };
  const gotErr = (s, why) => { const v = live[s.id], fresh = !!(v && v.okAt && Date.now() - v.okAt < KEEP); live[s.id] = { items: fresh ? v.items : [], at: Date.now(), okAt: fresh ? v.okAt : 0, failed: fresh ? v.failed : [], err: 1, why: why || "" }; };
  async function poll(force) {
    if (polling) return force ? polling.then(() => poll(true)) : polling;
    const want = near().filter((s) => force || due(live[s.id]));
    if (!want.length) return;
    polling = Promise.all(want.map((s) => readSource(s)
      .then((items) => gotOk(s, items))
      .catch((e) => gotErr(s, window.tfErrText ? window.tfErrText(e) : ""))))
      .finally(() => { polling = null; draw(); fillSlots(); if (dlg.open && selected) { const x = near().flatMap((s) => (live[s.id] ? live[s.id].items : [])).find((y) => keyOf(y) === selected); if (x) openBox(x); } });
    return polling;
  }
  function schedule() {
    clearTimeout(timer);
    if (shown()) timer = setTimeout(() => poll(true).then(schedule, schedule), EVERY);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && shown()) poll(); });

  // ---------- the switch ----------
  const btn = document.createElement("button");
  btn.type = "button"; btn.id = "uphillBtn";
  btn.title = "Uphill routes and closed areas, with the status each resort gives on its own map or conditions page, where it publishes one";
  btn.textContent = "Uphill routes";
  function placeBtn() {
    if (btn.isConnected) return true;
    return !!window.tfSkiSlot && window.tfSkiSlot("resort", btn, { label: "Uphill routes", sym: "➚", bg: `linear-gradient(135deg, ${C.open} 33%, ${C.caution} 33% 66%, ${C.closed} 66%)` }) && (setNote(), true);
  }
  const fmtDay = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  // Skiing bug hunt 2026-12-10: a route's status set over 2 weeks ago (North Route "Open", set Nov 24, 2024) was drawn
  // green as today's. It keeps the resort's word, drawn grey, with the day the resort last set it.
  const OLD_SET = 14 * 864e5, GREY = "#868e96";
  const oldSet = (x) => x.kind === "route" && x.t > 0 && Date.now() - x.t > OLD_SET;
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : Math.round(m / 1440) === 1 ? "1 day ago" : `${Math.round(m / 1440)} days ago`; };
  const lastAt = () => Math.max(0, ...Object.values(live).filter((v) => !v.err).map((v) => v.okAt || 0));
  const anyErr = () => near().some((s) => live[s.id] && live[s.id].err);
  function noteText() {
    if (!on) return "";
    if (!near().length) return "";
    if (anyErr() || near().some((s) => live[s.id] && live[s.id].items.some((x) => x.stale))) return "Couldn't reach the resort's status";
    const t = lastAt();
    return t ? `Updated ${ago(t)}` : "Getting the live status…";
  }
  function setNote() {
    const b = btn.querySelector("b"); if (!b) return;
    let s = b.querySelector(".uh-upd");
    if (!s) { s = document.createElement("small"); s.className = "uh-upd"; b.append(s); }
    s.textContent = noteText();
  }
  function setBtn() { btn.setAttribute("aria-pressed", String(on)); btn.classList.toggle("on", on); setNote(); }
  btn.addEventListener("click", () => {
    on = !on;
    try { localStorage.setItem("tf:skiUphill", String(on)); } catch {}
    sync();
  });
  setInterval(() => { if (shown()) { setNote(); keyRender(); } }, 60e3);   // keeps "updated X min ago" right

  // ---------- the map key ----------
  const drawnKinds = () => { const k = new Set(); for (const v of Object.values(live)) for (const x of v.items) if (x.kind === "route" || x.kind === "list" || x.s === "closed" || x.s === "perm") k.add(x.kind === "route" || x.kind === "list" ? x.kind : x.s); return k; };
  (window.tfSkiKeyExtra = window.tfSkiKeyExtra || []).push(() => {
    if (!shown() || !near().length) return "";
    const k = drawnKinds();
    if (!k.size) return "";
    const line = (c, t) => `<li><span class="sk-kic"><i class="uh-kline" style="color:${c}"></i></span>${t}</li>`;
    const area = (c, a, t, x) => `<li><span class="sk-kic"><i class="uh-karea" style="background:${x ? `repeating-linear-gradient(45deg, ${c} 0 1px, transparent 1px 5px), repeating-linear-gradient(-45deg, ${c} 0 1px, transparent 1px 5px), ` : ""}color-mix(in srgb, ${c} ${a}%, transparent);border:2px solid ${c}"></i></span>${t}</li>`;   // x: crosshatched
    const old = k.has("route") && Object.values(live).some((v) => v.items.some(oldSet));
    return (k.has("route") ? line(C.open, "Uphill route open") + line(C.caution, "Uphill route, use caution") + line(C.closed, "Uphill route closed") + (old ? line(GREY, "Uphill route, status not updated by the resort for over 2 weeks") : "") : "")
      + (k.has("list") ? `<li><span class="sk-kic"><i class="uh-kdot"></i></span>Resort's uphill status: green some open, orange opening in stages, red all closed, grey not given</li>` : "")
      + (k.has("closed") ? area(C.closed, FILL.closed * 100, "Zone closed today") : "") + (k.has("perm") ? area(C.perm, FILL.perm * 100, "Permanently closed area", 1) : "")
      + `<li class="lg-note" style="list-style:none">Uphill routes and closed areas: the status each resort gives on its own map or conditions page</li>`;
  });
  const keyRender = () => { if (window.tfSkiKeyRender) window.tfSkiKeyRender(); };

  // ---------- drawing ----------
  // Areas under the ski runs (a run inside a closed zone keeps its own tap), routes over them and under the lifts.
  map.createPane("uphillAreas").style.zIndex = 415;
  map.createPane("uphill").style.zIndex = 425;
  const areaR = L.canvas({ pane: "uphillAreas", padding: 0.3, tolerance: 0 });
  const lineR = L.canvas({ pane: "uphill", padding: 0.3, tolerance: 12 });   // wide enough to tap a route with a finger
  // While a tour is being planned, a tap there is a point of the plan (winter.js), not this box.
  const planning = () => !!document.querySelector(".sk-planbar:not([hidden])");
  if (window.tfSkiTapThrough) { window.tfSkiTapThrough(areaR, { under: true, skip: planning }); window.tfSkiTapThrough(lineR, { skip: planning }); }
  const layer = L.layerGroup();
  let selected = null;
  // GeoJSON [lon, lat] to Leaflet [lat, lon]: a line's parts, or an area's polygons (rings).
  const flip = (c) => [c[1], c[0]];
  const lineParts = (g) => (g.type === "LineString" ? [g.coordinates] : g.type === "MultiLineString" ? g.coordinates : []).map((p) => p.map(flip)).filter((p) => p.length > 1);
  const polys = (g) => (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []).map((rs) => rs.map((r) => r.map(flip)));
  const sumText = (x) => (x.routes.length === 1 ? LWORD[x.routes[0].s] : `${x.open} of ${x.routes.length} open`);
  const label = (x) => (x.kind === "list" ? `${x.n} uphill: ${sumText(x)} (on its page)` : `${x.n || KIND[x.kind]}: ${wordOf(x)}${oldSet(x) ? ` (not updated since ${fmtDay(x.t)})` : ""}`);
  function draw() {
    layer.clearLayers();
    setNote(); keyRender();
    // With the switch off, an area picked from a lift's or run's list is still drawn while its box is open.
    const pick = !shown() && selected && isSki() ? Object.values(live).flatMap((v) => v.items).filter((x) => keyOf(x) === selected) : [];
    if (pick.length && !map.hasLayer(layer)) layer.addTo(map);
    if (!shown() && !pick.length) { if (map.hasLayer(layer)) map.removeLayer(layer); return; }
    const items = pick.length ? pick : near().flatMap((s) => (live[s.id] ? live[s.id].items : []));
    for (const x of items) {
      const sel = selected === keyOf(x), tap = (e) => { if (planning()) return; L.DomEvent.stopPropagation(e); openBox(x); };   // planning a tour: a point there
      if (x.kind === "list") {   // a resort with its uphill status on its own page: a dot at the resort
        // (the app's pin, as every tappable point: alex 2026-12-12 "change it everywhere"; a plain dot only on old cached line-icons.js)
        const ll = flip(x.g.coordinates), c = C[x.s] || "#868e96";
        const dot = window.tfPinDot ? window.tfPinDot(ll, { renderer: lineR, icon: "boot", c, side: sel ? 32 : 28, on: sel, title: label(x), tfSub: "Uphill routes" })
          : L.circleMarker(ll, { renderer: lineR, radius: sel ? 11 : 9, color: sel ? "#ffe14d" : "#fff", weight: 3, fillColor: c, fillOpacity: 1 });
        dot.bindTooltip(esc(label(x)), { sticky: true });
        dot.on("click", tap);
        layer.addLayer(dot);
        continue;
      }
      if (x.kind === "route") {
        const c = oldSet(x) ? GREY : C[x.s] || GREY;
        for (const p of lineParts(x.g)) {
          layer.addLayer(L.polyline(p, { renderer: lineR, color: "#fff", weight: sel ? 9 : 6.5, opacity: 0.95, interactive: false }));
          const ln = L.polyline(p, { renderer: lineR, color: sel ? "#ffe14d" : c, weight: sel ? 5 : 3.5, opacity: 1, dashArray: "7 5" });
          ln.bindTooltip(esc(label(x)), { sticky: true });
          ln.on("click", tap);
          layer.addLayer(ln);
        }
        continue;
      }
      if (x.s !== "perm" && x.s !== "closed") continue;   // zones show only while the resort marks them closed
      const perm = x.s === "perm", c = perm ? C.perm : C.closed;
      // Filled, so an area reads as closed at a glance in 3D too (alex 2026-12-03: "its hard to tell what zone is close and
      // what is permanently close should we fill it with red?"): closed today = bright red, dashed edge; permanently
      // closed = dark red, solid edge, a stronger fill.
      const pg = L.polygon(polys(x.g), { renderer: areaR, color: sel ? "#ffe14d" : c, weight: sel ? 3 : 2.5, opacity: 0.95, dashArray: perm ? null : "6 4",
        fillColor: c, fillOpacity: perm ? FILL.perm : FILL.closed, fill3d: true, closure: true, resort: true });
      pg.bindTooltip(esc(label(x)), { sticky: true });
      pg.on("click", tap);
      layer.addLayer(pg);
      // Permanently closed: a dark red crosshatch over the fill (alex 2026-12-03: "can you add strips line in the permanently
      // close area"). Both ways, never one-way diagonal stripes: those mean an avalanche problem aspect in Skiing. Drawn as
      // plain lines, so web 3D and native 3D copy them as they are.
      if (perm) for (const seg of x._hatch || (x._hatch = hatch(polys(x.g), HATCH_M)))
        layer.addLayer(L.polyline(seg, { renderer: areaR, color: c, weight: 1.6, opacity: 0.85, interactive: false, closure: true }));   // (moves with its area: area-order.js)
    }
  }
  // Crosshatch inside an area: lines every m metres at +45° and -45°, cut to the area (holes left out). polysLL: Leaflet
  // rings ([lat, lon]), one polygon or several. Worked out in local metres, turned, cut along each line, turned back.
  const HATCH_M = 70;
  function hatch(polysLL, m) {
    const rings = [];
    (function walk(a) { if (typeof a[0][0] === "number") rings.push(a); else a.forEach(walk); })(polysLL);
    if (!rings.length || !rings[0].length) return [];
    const lat0 = rings[0][0][0], lon0 = rings[0][0][1], kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
    const out = [];
    for (const ang of [Math.PI / 4, -Math.PI / 4]) {
      const cs = Math.cos(ang), sn = Math.sin(ang);
      const rot = rings.map((rg) => rg.map(([la, lo]) => { const x = (lo - lon0) * kx, y = (la - lat0) * ky; return [x * cs + y * sn, -x * sn + y * cs]; }));
      let lo = Infinity, hi = -Infinity;
      for (const rg of rot) for (const p of rg) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
      for (let v = Math.ceil(lo / m) * m; v <= hi; v += m) {
        const xs = [];
        for (const rg of rot) for (let i = 0, j = rg.length - 1; i < rg.length; j = i++) {
          const [x1, y1] = rg[i], [x2, y2] = rg[j];
          if ((y1 > v) !== (y2 > v)) xs.push(x1 + ((v - y1) * (x2 - x1)) / (y2 - y1));
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          out.push([xs[k], xs[k + 1]].map((u) => { const x = u * cs - v * sn, y = u * sn + v * cs; return [lat0 + y / ky, lon0 + x / kx]; }));
        }
      }
    }
    return out;
  }
  let lastNear = "";
  map.on("moveend", () => {
    if (!shown()) return;
    const k = near().map((s) => s.id).join();
    if (k !== lastNear) { lastNear = k; draw(); setNote(); if (k) poll(); }
  });
  const shown = () => on && isSki();
  function sync() {
    placeBtn(); setBtn();
    if (!isSki() && dlg.open) dlg.close();   // a box opened from a lift's list doesn't stay over another sport
    const want = shown();
    if (want && !map.hasLayer(layer)) layer.addTo(map);
    if (!want && map.hasLayer(layer)) map.removeLayer(layer);
    lastNear = want ? near().map((s) => s.id).join() : "";
    draw();
    if (want) { poll(); schedule(); } else clearTimeout(timer);
  }

  // ---------- the box ----------
  const dlg = document.createElement("dialog");
  dlg.className = "uh-dlg";
  dlg.setAttribute("aria-label", "Uphill route details");
  document.body.appendChild(dlg);
  const km = (a, b) => { const r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r; const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  const lengthKm = (x) => lineParts(x.g).reduce((t, p) => t + p.slice(1).reduce((s, q, i) => s + km(p[i], q), 0), 0);
  const fmtLen = (k) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.km(k) : (k >= 1 ? `${k.toFixed(1)} km` : `${Math.round(k * 100) * 10} m`));
  const linkA = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener"><span>${esc(t)}</span> ↗</a>`;
  const linkP = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;   // on a card: plain, as its other links
  // A resort with its uphill status on its own page: its routes, grouped as the resort groups them.
  function openList(x, s, v) {
    const groups = new Map();
    // By the resort's group, its case aside (Bromont writes "Versant du Midi" and "Versant du midi").
    const gk = (g) => g.toLowerCase(), names = new Map();
    for (const r of x.routes) { const k = gk(r.g); if (!groups.has(k)) { groups.set(k, []); names.set(k, r.g); } groups.get(k).push(r); }
    const list = [...groups].map(([k, rs]) => `${k && groups.size > 1 ? `<h3 class="uh-g">${esc(names.get(k))}</h3>` : ""}<ul class="uh-list">${rs.map((r) => `<li style="--c:${C[r.s === "hold" ? "caution" : r.s] || "#868e96"}"><i></i><span>${esc(r.n)}</span><span>${esc(LWORD[r.s])}</span></li>`).join("")}</ul>`).join("");
    const one = x.routes.length === 1;
    dlg.innerHTML = `<button type="button" class="uh-x" aria-label="Close">✕</button>
      <h2>${esc(s.name)}</h2>
      <p class="uh-sub">${esc(KIND.list)}</p>
      <div class="uh-state" style="--c:${C[x.s] || "#868e96"}"><i></i><div><small class="uh-who">${esc(s.name)}'s status</small><b>${esc(one ? `${x.routes[0].n}: ${LWORD[x.routes[0].s]}` : sumText(x))}</b></div></div>
      ${one ? "" : list}
      ${s.rule ? `<p class="uh-rule">${esc(s.rule)}</p>` : ""}
      <p class="uh-foot"><span>From the resort's own conditions page.</span> ${x.stale ? `<span>The page didn't answer just now: this is what it said ${esc(ago(x.stale))}.</span> ` : ""}${x.t ? `<span>Resort's report updated ${esc(ago(x.t))}.</span> ` : ""}${v.err && !x.stale && v.okAt ? `<span>The resort's page didn't answer just now: this is what it said ${esc(ago(v.okAt))}.</span> ` : v.okAt && !x.stale ? `<span>Read ${esc(ago(v.okAt))}.</span> ` : ""}<span>Status can change at any time: the resort's page and the signs on the mountain are the reference.</span><br>${linkA(s.page, "Resort's page")}${s.rules ? ` · ${linkA(s.rules, "Uphill rules")}` : ""}</p>`;
  }
  function openBox(x) {
    selected = keyOf(x);
    const s = SOURCES.find((y) => y.id === x.src) || SOURCES[0], v = live[s.id] || {};
    if (x.kind === "list") {
      openList(x, s, v);
      dlg.querySelector(".uh-x").onclick = () => dlg.close();
      if (!dlg.open) dlg.showModal();
      draw();
      return;
    }
    const kind = x.kind === "route" && x.early ? KIND.early : KIND[x.kind];
    const st = x.s || "", c = oldSet(x) ? GREY : C[st] || GREY;
    const word = wordOf(x);
    const legend = x.kind === "perm" ? "" : (s.key[x.kind === "route" ? "route" : "zone"] || {})[st];
    const rows = [
      x.m && ["Mountain", x.m],
      x.kind === "route" && ["Length", fmtLen(lengthKm(x))],
      x.top && ["Top of zone", `${x.top.toLocaleString("en-US")} m`],
      x.t && !oldSet(x) && ["Status set", fmtDay(x.t)],   // (an old one says its date in the status box above: phone test 2026-12-25)
    ].filter(Boolean);
    const shut = x.kind !== "route" && (st === "closed" || st === "perm");
    const lead = x.kind === "perm" ? `${s.name} marks this area as permanently closed.` : shut ? `${s.name} marks this zone as closed.` : "";
    dlg.innerHTML = `<button type="button" class="uh-x" aria-label="Close">✕</button>
      <h2>${esc(x.n || kind)}</h2>
      <p class="uh-sub"><span>${esc(kind)}</span> · <span>${esc(s.name)}</span></p>
      <div class="uh-state" style="--c:${c}"><i></i><div><small class="uh-who">${esc(s.name)}'s status</small><b>${esc(word)}</b>${oldSet(x) ? `<small>Status not updated by the resort since ${esc(fmtDay(x.t))}.</small>` : ""}${lead ? `<small>${esc(lead)}</small>` : ""}${legend && legend !== word ? `<small><span>On the resort's map key:</span> <span>${esc(legend)}</span></small>` : ""}</div></div>
      ${rows.length ? `<dl>${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl>` : ""}
      ${x.kind === "route" && s.notes && s.notes[x.n] ? `<p class="uh-rule">${esc(s.notes[x.n])}</p>` : ""}
      ${x.kind === "route" ? `<p class="uh-rule">${esc(s.rule)}</p>` : ""}
      ${shut && s.why && s.why[st] ? `<h3 class="uh-why">Why it's closed</h3><p class="uh-rule">${esc(s.why[st])}</p>${s.closedRule ? `<p class="uh-rule">${esc(s.closedRule)}</p>` : ""}<p class="uh-none">Outline exactly as on the resort's map. It is drawn roughly and can take in the edge of runs next to it: the signs and ropes on the mountain mark the closure.</p>` : ""}
      <p class="uh-foot"><span>From ${esc(s.name)}'s terrain status map, set by the resort.</span> ${v.err && v.okAt ? `<span>The resort's map didn't answer just now: this is what it showed ${esc(ago(v.okAt))}.</span> ` : v.okAt ? `<span>Read ${esc(ago(v.okAt))}.</span> ` : ""}<span>Status can change at any time: the resort's map and the signs on the mountain are the reference.</span><br>${linkA(s.map, "Terrain status map")} · ${shut && s.safety ? `${linkA(s.safety, "Mountain safety")} · ` : ""}${linkA(s.rules, "Uphill rules")}</p>`;
    dlg.querySelector(".uh-x").onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
    draw();
  }
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { selected = null; draw(); });

  // ---------- a resort's closed areas, on its lift and run cards (alex 2026-12-02: "when a click on resort in skiing.
  // i want to see the zone close and permenatly close in the resort") ----------
  // closedSlot(lat, lon): a place for the list, filled here once the resort's map has been read (read now if it
  // hasn't been, even with the Uphill routes switch off). Tapping a name shows that area on the map with its box.
  const srcAt = (lat, lon) => SOURCES.find((s) => !s.list && lat > s.box[0] && lat < s.box[2] && lon > s.box[1] && lon < s.box[3]);
  const closedOf = (s) => (live[s.id] ? live[s.id].items : []).filter((x) => x.kind !== "route" && (x.s === "closed" || x.s === "perm"))
    .sort((a, b) => (a.s === b.s ? a.n.localeCompare(b.n) : a.s === "closed" ? -1 : 1));
  function fillSlots() {
    fillShut();
    window.dispatchEvent(new Event("tf:uphill-read"));   // native 3D's slope card (native-avalanche.js)
    document.querySelectorAll(".uh-slot[data-src]").forEach((el) => {
      const s = SOURCES.find((y) => y.id === el.dataset.src), v = s && live[s.id];
      if (!v) return;
      // (the ones already named at the top of a run's card aren't listed again under it)
      const named = shutAt.line && el.closest("#uhRunClosed") ? closedOn(shutAt.line, s, 5).map(keyOf) : [];
      const seen = new Set(named), rows = closedOf(s).filter((x) => { const k = keyOf(x); if (seen.has(k)) return false; seen.add(k); return true; });
      if (named.length && !rows.length && !v.err && !(v.failed || []).some((k) => k !== "route")) { el.innerHTML = ""; return; }
      const head = `<p class="uh-sh"><span>Closed areas at ${esc(s.name)}</span></p>`;
      // A failed read says so; a list kept from an earlier read shows when that read was.
      const foot = v.err ? `<p class="uh-none"><span>The resort's terrain status map didn't answer just now.</span>${rows.length && v.okAt ? ` <span>This is what it showed ${esc(ago(v.okAt))}.</span>` : ""}</p>`
        : `<p class="uh-none"><span>From the resort's terrain status map</span> <span>(read ${esc(ago(v.okAt || v.at))})</span>.</p>`;
      const part = v.err ? [] : (v.failed || []).filter((k) => k !== "route"), miss = part.length > 1 ? "The resort's map didn't answer for its closed zones and permanently closed areas just now." : part[0] === "perm" ? "The resort's map didn't answer for its permanently closed areas just now." : part.length ? "The resort's map didn't answer for its closed zones just now." : "";
      el.innerHTML = head + (rows.length ? `<div class="uh-zones">${rows.map(zoneBtn).join("")}</div>` : v.err || miss ? "" : `<p class="uh-none">None marked closed on the resort's map.</p>`) + (miss ? `<p class="uh-none">${miss}</p>` : "") + foot;
    });
  }
  // Each resort's own read for the cards, apart from the map's poll (which only reads resorts in view), again
  // once the last read is over EVERY old.
  const slotReads = {};
  function readNow(s) {
    const v = live[s.id];
    if (!due(v) || slotReads[s.id]) return;
    slotReads[s.id] = readSource(s)
      .then((items) => gotOk(s, items), () => gotErr(s))
      .finally(() => { delete slotReads[s.id]; draw(); fillSlots(); });
  }
  function closedSlot(lat, lon) {
    const s = srcAt(lat, lon);
    if (!s) return "";
    readNow(s);
    setTimeout(fillSlots, 0);
    return `<div class="uh-slot" data-src="${esc(s.id)}"></div>`;
  }
  // ---------- a planned tour through a closed area (alex 2026-12-29: "Good you will fix everything?", the screen check of
  // alex's tour recording: the tour crossed zones the resort had closed and its card didn't say so; rule: closed leads) ----------
  // tourSlot(line): the block at the top of the tour's card, filled here from the resort's map (read now if it hasn't
  // been). It names the closed areas the line goes through; with none it stays empty (never an all-clear).
  // spotSlot(lat, lon): the same at the top of This spot's card (alex's recording 2026-12-29, 7th Heaven North, closed
  // that day: the card led with "Plan a tour from here" and never said it).
  const shutAt = { tour: null, spot: null, line: null, list: "" };   // the line (or the spot) each card shows; line: a run's or route's lines (a list of lines)
  // (Skiing bug hunt 2027-01-01, F7): a run or a freeride line inside a zone closed today said so only in the
  // list of every closed area of the resort. The resort draws its zones roughly, so a run counts from 75 m inside (or
  // half of its length), not when it only brushes an edge.
  const inArea = (la, lo, ps) => ps.some((rs) => { let c = false; for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][0] > la) !== (r[j][0] > la) && lo < ((r[j][1] - r[i][1]) * (la - r[i][0])) / (r[j][0] - r[i][0]) + r[i][1]) c = !c; return c; });
  const boxOf = (ps) => { const b = [90, -90, 180, -180]; for (const rs of ps) for (const [la, lo] of rs[0] || []) { if (la < b[0]) b[0] = la; if (la > b[1]) b[1] = la; if (lo < b[2]) b[2] = lo; if (lo > b[3]) b[3] = lo; } return b; };
  function tourPts(line, s) {   // a spot every 15 m, inside the resort's box
    if (line[0] && Array.isArray(line[0][0])) return line.flatMap((l) => tourPts(l, s));
    const out = [], ok = (p) => p[0] > s.box[0] && p[0] < s.box[2] && p[1] > s.box[1] && p[1] < s.box[3];
    line.forEach((b, i) => {
      const a = line[i - 1] || b, n = Math.min(4000, Math.max(1, Math.ceil(km(a, b) / 0.015)));
      for (let k = 1; k <= n; k++) { const p = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]; if (ok(p)) out.push(p); }
    });
    return out;
  }
  function closedOn(line, s, min = 1) {
    // (a run in pieces: the points of all of them count together)
    const pts = tourPts(line, s), seen = new Set(), need = Math.max(1, Math.min(min, Math.ceil(pts.length / 2)));
    return closedOf(s).filter((x) => { const k = keyOf(x); if (seen.has(k)) return false; const ps = polys(x.g), b = boxOf(ps); let n = 0;
      if (!pts.some((p) => p[0] >= b[0] && p[0] <= b[1] && p[1] >= b[2] && p[1] <= b[3] && inArea(p[0], p[1], ps) && ++n >= need)) return false; seen.add(k); return true; });
  }
  const tourSrcs = (line) => SOURCES.filter((s) => !s.list && tourPts(line, s).length);
  const zoneBtn = (x) => `<button type="button" data-uh-key="${esc(keyOf(x))}" style="--c:${x.s === "perm" ? C.perm : C.closed}"><i></i><span>${esc(x.n || KIND[x.kind])}</span><small>${esc(x.s === "perm" ? "Permanently closed" : "Closed today")}</small></button>`;
  function shutHtml(kind) {
    const line = shutAt[kind], spot = kind === "spot", tour = !spot, run = kind === "line";   // tour: a line, its zones named in the plural
    return tourSrcs(line).map((s) => {
      const v = live[s.id], link = linkP(s.map, "Terrain status map");
      if (!v) return kind !== "tour" ? "" : `<p class="uh-none"><span>Checking the closed areas on ${esc(s.name)}'s map…</span></p>`;
      const rows = closedOn(line, s, run ? 5 : 1), bad = !(run && (shutAt.list === s.id || (shutAt.tour && document.querySelector("#skPlan:not([hidden]) .uh-tour") && tourSrcs(shutAt.tour).includes(s)))) && (v.err || (v.failed || []).some((k) => k !== "route"));   // (the list under a run, or the planned tour's card, says it already)
      const miss = bad ? `<p class="uh-none"><span>${esc(s.name)}'s map didn't answer for all its closed areas just now.</span>${rows.length ? "" : ` ${link}`}</p>` : "";
      if (!rows.length) return miss;
      return `<div class="uh-shut" role="note"><p class="uh-sh"><b>${run ? "Goes through closed areas" : tour ? "This tour crosses closed areas" : "This spot is in a closed area"}</b></p><p>${tour ? `${esc(s.name)} marks them closed on its map.` : `${esc(s.name)} marks it closed on its map.`}</p>
        <div class="uh-zones">${rows.map(zoneBtn).join("")}</div>
        ${s.closedRule ? `<p>${esc(s.closedRule)}</p>` : ""}
        <p class="uh-none"><span>From the resort's terrain status map</span> <span>(read ${esc(ago(v.okAt || v.at))})</span>. ${link}${s.safety ? ` · ${linkP(s.safety, "Safety page")}` : ""}</p>${miss}</div>`;
    }).join("");
  }
  function fillShut() {
    for (const k of ["tour", "spot", "line"]) { const el = shutAt[k] && document.querySelector(`.uh-${k}`); if (el) el.innerHTML = shutHtml(k); }
  }
  function shutSlot(kind, line) {
    const ss = line && (line.length > 1 || kind === "line") ? tourSrcs(line) : [];
    // (a run's card under the tour's leaves out what that one says: filled again when the tour's card comes, changes or goes)
    if (kind === "tour" && shutAt.line && (ss.length || shutAt.tour)) setTimeout(fillShut, 0);
    shutAt[kind] = ss.length ? line : null;
    if (!ss.length) return "";
    ss.forEach(readNow);
    return `<div class="uh-${kind} uh-slot">${shutHtml(kind)}</div>`;
  }
  // The same for a slope tapped in native 3D (winter.js tfSkiAvySpot, whose card is read row by row): plain rows, "" with none.
  function spotLines(lat, lon) {
    const line = [[lat, lon], [lat, lon]];
    return tourSrcs(line).map((s) => {
      readNow(s);
      const v = live[s.id], rows = v ? closedOn(line, s) : [], link = `<p>${linkP(s.map, "Terrain status map")}</p>`;
      const miss = v && (v.err || (v.failed || []).some((k) => k !== "route")) ? `<p class="sk-note">${esc(s.name)}'s map didn't answer for all its closed areas just now.</p>` : "";
      if (!rows.length) return miss && miss + link;
      return `<p class="sk-warn"><span>This spot is in a closed area</span></p>${rows.map((x) => `<p><span>${esc(x.n || KIND[x.kind])}</span>: <span>${esc(x.s === "perm" ? "Permanently closed" : "Closed today")}</span></p>`).join("")}${s.closedRule ? `<p>${esc(s.closedRule)}</p>` : ""}
        <p class="sk-note"><span>From the resort's terrain status map</span> <span>(read ${esc(ago(v.okAt || v.at))})</span>.</p>${miss}${link}`;
    }).join("");
  }
  // A mapped uphill route's status for its card (winter.js), by its name on the resort's map, with the rule for old ones
  // (Skiing bug hunt 2027-01-01, F11: the card read the map by itself and showed a status set in 2024 as today's).
  async function routeSt(id, n) {
    const s = SOURCES.find((x) => x.id === id);
    if (!s) return null;
    readNow(s); if (slotReads[id]) await slotReads[id];
    const x = (live[id] ? live[id].items : []).find((y) => y.kind === "route" && y.n === n);
    return x ? { s: x.s, label: wordOf(x), old: oldSet(x) ? fmtDay(x.t) : "" } : null;
  }
  window.addEventListener("online", () => { if (shown()) poll(); });
  const tourSlot = (line) => shutSlot("tour", line), spotSlot = (lat, lon) => shutSlot("spot", [[lat, lon], [lat, lon]]);
  // A tap on a name: the lift's box closes, the map goes to the area, and the area's own box opens.
  document.addEventListener("click", (e) => {
    const b = e.target && e.target.closest && e.target.closest("[data-uh-key]");
    if (!b) return;
    const x = Object.values(live).flatMap((v) => v.items).find((y) => keyOf(y) === b.dataset.uhKey);
    if (!x) return;
    const d = b.closest("dialog"); if (d && d !== dlg && d.open) d.close();
    try { map.fitBounds(L.latLngBounds(polys(x.g).flat(2)), { padding: [40, 40], maxZoom: 15 }); } catch {}
    openBox(x);
  });
  // A ski run's details (winter.js "tf:ski-select"): the list under the resort's run status (lifts.js #lfRunSt).
  window.addEventListener("tf:ski-select", (e) => {
    const r = e.detail && e.detail.item;
    const old = $("uhRunClosed"); if (old) old.remove();
    const was = $("uhRunLead"); if (was) was.remove();
    shutAt.line = null;
    if (!r || !r.lines || !r.lines[0]) return;
    // The closed areas it goes through lead the card (closed means closed), on every kind of run and route.
    if (r.src === "plan") return;   // (the planned tour's own card says it)
    const mid = r.lines[0][Math.floor(r.lines[0].length / 2)], listed = (r.type === "resort" || r.type === "offpiste") && srcAt(mid[0], mid[1]);
    shutAt.list = listed ? listed.id : "";
    const lead = shutSlot("line", (e.detail.lines && e.detail.lines.length ? e.detail.lines : r.lines)), at = $("skRcTag");
    if (lead && at) { const el = document.createElement("div"); el.id = "uhRunLead"; el.innerHTML = lead; at.after(el); }
    if (r.type !== "resort" && r.type !== "offpiste") return;
    const p = r.lines[0][Math.floor(r.lines[0].length / 2)], html = closedSlot(p[0], p[1]);
    const tag = $("skRcTag"), detail = $("skDetail");
    if (!html || !tag || !detail || !detail.contains(tag)) return;
    const el = document.createElement("div"); el.id = "uhRunClosed"; el.className = "uh-run"; el.innerHTML = html;
    ($("lfRunSt") || $("uhRunLead") || $("szWater") || tag).after(el);   // (lifts.js puts its line right after the tag when it comes later: still above this)
  });

  let lastSki = isSki();
  new MutationObserver(() => { if (isSki() !== lastSki) { lastSki = isSki(); sync(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(() => { if (!btn.isConnected) placeBtn(); }).observe($("layersMenu") || document.body, { childList: true, subtree: true });
  window.tfUphill = { routeSt, closedSlot, tourSlot, spotSlot, spotLines, sources: () => SOURCES.map((s) => ({ id: s.id, name: s.name })), poll: () => poll(true), items: (id) => (live[id] ? live[id].items : []), open: (n) => { for (const v of Object.values(live)) { const x = v.items.find((y) => y.n === n); if (x) { openBox(x); return true; } } return false; } };
  sync();
  window.dispatchEvent(new Event("tf:uphill"));   // a tour card drawn before this file came asks again (winter.js)
})();
