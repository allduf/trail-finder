// Live lift status in Skiing (alex 2026-10-25: "add lift status on the active map. green open orange standby and red
// close", and "when you click on the chair lift on the map show an information box with what you think is important like
// the waiting time"). Every lift of the resorts in the app is drawn on the flat map and the 3D map, coloured by the
// resort's own live status: green open, orange on standby / on hold, red closed, grey when the resort doesn't publish
// one we can read. Tapping a lift opens a box: status, wait time, hours, what kind of lift, length, vertical, ride time,
// and the runs that start at its top.
// Lifts: data/ski-lifts.json (scripts/build-ski-lifts.mjs, from OpenStreetMap). Status: the Supabase function
// "lift-status" (supabase/functions/lift-status), which reads each resort's own lift status page; the browser can't
// read most resort sites itself. Read every 3 minutes while the map shows lifts, only for the resorts near the map.
// A "Lift status" switch in the Resorts group of the Skiing layers turns it on and off (on by default).
(() => {
  "use strict";
  const map = window.tfLeaflet;
  if (!map || !window.L) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const isSki = () => document.body.classList.contains("sport-ski");
  const FN = "super-service";   // the Supabase function's name (supabase/functions/lift-status, the name Supabase gave it)
  const EVERY = 3 * 60e3;
  let on = true;
  try { on = localStorage.getItem("tf:skiLifts") !== "false"; } catch {}

  const C = { open: "#2f9e44", hold: "#f08c00", closed: "#e03131", scheduled: "#e03131", unknown: "#868e96", none: "#868e96" };
  const WORD = { open: "Open", hold: "Standby / on hold", closed: "Closed", scheduled: "Opens later today", unknown: "Status not given", none: "No live status" };
  const KIND = { gondola: "Gondola", cable_car: "Cable car (tram)", chair_lift: "Chairlift", mixed_lift: "Chairlift and gondola", "t-bar": "T-bar", "j-bar": "J-bar",
    platter: "Platter (Poma)", drag_lift: "Drag lift", rope_tow: "Rope tow", magic_carpet: "Magic carpet" };
  const DIFF = { novice: ["●", "#2f9e44"], easy: ["●", "#2f9e44"], intermediate: ["■", "#1971c2"], advanced: ["◆", "var(--fg)"], expert: ["◆◆", "var(--fg)"], freeride: ["◆", "#d9480f"], extreme: ["◆◆", "#c92a2a"] };

  const css = document.createElement("style");
  css.textContent = `
.lm-ski .sk-slot button .lf-upd { display: block; color: var(--muted); font-size: .74rem; line-height: 1.25; font-weight: 400; }
dialog.lf-dlg { border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 14px 14px 12px; width: min(440px, calc(100vw - 24px)); max-height: calc(100dvh - 24px); overflow: auto; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.lf-dlg::backdrop { background: rgba(0,0,0,.45); }
dialog.lf-dlg h2 { margin: 0 40px 2px 0; font-family: var(--font-display); font-size: 1.25rem; overflow-wrap: anywhere; }
dialog.lf-dlg .lf-sub { margin: 0 0 10px; color: var(--muted); font-size: .86rem; }
dialog.lf-dlg .lf-x { position: absolute; top: 10px; right: 10px; width: 36px; height: 36px; border-radius: 50%; border: 1px solid var(--line); background: var(--bg); color: var(--fg); font-size: 18px; cursor: pointer; }
dialog.lf-dlg .lf-state { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--c) 14%, transparent); border: 1px solid color-mix(in srgb, var(--c) 45%, transparent); }
dialog.lf-dlg .lf-state i { width: 14px; height: 14px; border-radius: 50%; background: var(--c); flex: none; }
dialog.lf-dlg .lf-state b { font-size: 1.05rem; }
dialog.lf-dlg .lf-state span { margin-left: auto; text-align: right; font-size: .86rem; }
dialog.lf-dlg .lf-state span strong { display: block; font-size: 1.15rem; }
dialog.lf-dlg dl { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; margin: 12px 0 0; font-size: .9rem; }
dialog.lf-dlg dt { color: var(--muted); }
dialog.lf-dlg dd { margin: 0; font-weight: 600; }
dialog.lf-dlg h3 { margin: 14px 0 6px; font-size: .9rem; }
dialog.lf-dlg .lf-runs { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }
dialog.lf-dlg .lf-runs li { font-size: .82rem; padding: 4px 9px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); }
dialog.lf-dlg .lf-runs li i { font-style: normal; margin-right: 4px; color: var(--d); }
dialog.lf-dlg .lf-note { margin: 10px 0 0; padding: 10px 12px; border-radius: 12px; border: 1px solid color-mix(in srgb, #f08c00 45%, transparent); background: color-mix(in srgb, #f08c00 10%, transparent); font-size: .9rem; line-height: 1.4; }
dialog.lf-dlg .lf-note b { display: block; margin-bottom: 2px; }
dialog.lf-dlg .lf-note p { margin: 0; }
dialog.lf-dlg .lf-note a { color: var(--accent); font-weight: 600; }
dialog.lf-dlg .lf-note small { display: block; margin-top: 4px; color: var(--muted); font-size: .78rem; }
dialog.lf-dlg .lf-foot { margin: 12px 0 0; font-size: .8rem; color: var(--muted); }
dialog.lf-dlg .lf-foot a { color: var(--accent); font-weight: 600; }
dialog.lf-dlg .lf-tag { display: inline-block; margin: 0 0 10px; padding: 3px 9px; border-radius: 999px; background: var(--chip); border: 1px solid var(--line); font-size: .78rem; font-weight: 600; }
dialog.lf-dlg .lf-ski { margin: 10px 0 0; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line); font-size: .9rem; }
dialog.lf-dlg .lf-ski.ok { background: color-mix(in srgb, #2f9e44 12%, transparent); border-color: color-mix(in srgb, #2f9e44 45%, transparent); }
dialog.lf-dlg .lf-ski.no { background: color-mix(in srgb, #e03131 12%, transparent); border-color: color-mix(in srgb, #e03131 45%, transparent); }
dialog.lf-dlg .lf-ski b { display: block; margin-bottom: 2px; }
dialog.lf-dlg .lf-p { margin: 0 0 6px; font-size: .9rem; line-height: 1.4; }
dialog.lf-dlg ul.lf-list { margin: 0 0 6px; padding-left: 18px; font-size: .88rem; line-height: 1.4; }
dialog.lf-dlg .lf-btns { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 6px; }
dialog.lf-dlg .lf-btns button, dialog.lf-dlg .lf-btns a { min-height: 36px; padding: 6px 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip); color: var(--fg); font: inherit; font-size: .86rem; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
dialog.lf-dlg .lf-btns button.big { font-weight: 600; background: var(--bg); }
dialog.lf-dlg dl.lf-today { grid-template-columns: 1fr; gap: 2px; }
dialog.lf-dlg .lf-today dt { margin-top: 6px; font-size: .8rem; }
dialog.lf-dlg .lf-today dd { font-weight: 400; overflow-wrap: anywhere; }
#skiPane .sk-wbst.closed { background: #ffe3e3; color: #8a1c1c; }
#skiPane #lfRunSt > span { display: block; font-size: .78rem; font-weight: 600; opacity: .8; }
#skiPane .sk-wbst .lf-runsub { display: block; margin-top: 2px; font-weight: 400; font-size: .8rem; color: var(--muted); }
#skiPane .sk-wbst .lf-runsub a { color: var(--accent); font-weight: 600; }
.sk-key .lf-kline { display: inline-block; width: 22px; height: 5px; border-radius: 3px; vertical-align: middle; box-shadow: 0 0 0 1.5px #fff; }
`;
  document.head.appendChild(css);

  // ---------- data ----------
  let data = null, lifts = [], resorts = {};
  const load = () => (data = data || fetch("data/ski-lifts.json?v=4230").then((r) => r.json()).then((d) => {
    resorts = d.resorts || {}; lifts = d.lifts || [];
    return d;
  }).catch(() => { data = null; return null; }));
  // Lifts drawn hanging in the air on the 3D maps, cable between its towers above the valley instead of on the ground
  // (alex 2026-12-13: "Do it only for the peak to peak for now. I want to test it"; 2026-12-19: every Whistler
  // Blackcomb chair and gondola, scripts/build-lift-air.mjs): data/lift-air.json, by lift id. Peak 2 Peak only comes back
  // in one step: copy data/lift-air-p2p-only.json over it (the phone test accepts that file too); none: take a lift
  // out; on one device, localStorage "tf:liftAir" = "0". The flat map draws the same line as before; map3d.js lifts it (air3d: metres above sea per
  // point, airTowers), native-air-lifts.js sends it to native 3D.
  let air = null;
  const airOn = () => { try { return localStorage.getItem("tf:liftAir") !== "0"; } catch { return true; } };
  const airOfFile = (d, out = {}) => {
    for (const [id, a] of Object.entries((d && d.lifts) || {})) {
      if (!Array.isArray(a.p) || a.p.length < 2) continue;
      out[id] = { g: a.p.map((q) => [q[1], q[0]]), z: a.p.map((q) => q[2]), up: a.p.map((q) => q[3]), t: (a.t || []).map((q) => [q[0], q[1], q[3], q[2], q[4] == null ? q[2] : q[4]]), c: cabins(a.p, +a.cabin || 0), kd: a.kind === "chair" ? "chair" : id === "32774598" ? "big" : "cabin",
        // the phones' real 3D cable (native-air-cable.js): its height over the ground they draw, and the chairs' spacing
        hp: a.p.map((q) => (q[4] == null ? q[2] : q[4] + q[3])), ev: +a.cabin || 0 };
    }
    return out;
  };
  const loadAir = () => (air = air || fetch("data/lift-air.json?v=2").then((r) => (r.ok ? r.json() : null)).then((d) => airOfFile(d)).catch(() => { air = null; return {}; }));
  // Every other resort (alex 2026-12-24: "Do all", "Make sure it doesnt lag"): one small file per resort in
  // data/lift-air/ (scripts/build-lift-air.mjs --all; only lifts with all their towers mapped, the rest stay flat),
  // fetched only once that resort's lifts are on screen from AIR_Z in (the resorts in view, never a whole region), and
  // drawn in the air only from AIR_Z in. data/lift-air/index.json: resort id -> its file, or for lifts of no resort
  // (Japan's "jp") a list of [file, south, west, north, east], one per square, of which only those in view are fetched.
  const AIR_Z = 11;
  // On for everyone since a real iPhone 16 Pro timed it at Hakuba Happo One (2026-12-24, Real iPhone run 51593719402,
  // with the thinner cable of PR 1494): 60 frames a second turning with and without, 57 against 59 in a full spin, about
  // 30 MB more, 3D opening no slower (alex: "Make sure it doesnt lag"). Off on a device with localStorage
  // "tf:liftAirAll" = "0" (the Real iPhone test sets it on and off); to take it off for everyone, return false here.
  const airAll = () => { try { return localStorage.getItem("tf:liftAirAll") !== "0"; } catch { return true; } };
  let airIdx = null;
  const airGot = new Set(), airFail = new Map();   // files fetched (or on their way); files that failed -> when
  const airIndex = () => (airIdx = airIdx || fetch(`data/lift-air/index.json`).then((r) => (r.ok ? r.json() : null)).then((d) => (d && d.resorts) || {}).catch(() => { airIdx = null; return {}; }));
  const airFar = new Set();   // lift ids from those files: in the air only from AIR_Z in
  function airResorts(rs, view) {
    airIndex().then((idx) => {
      const files = new Set();
      for (const r of rs) {
        const f = idx[r];
        if (typeof f === "string") files.add(f);
        else if (Array.isArray(f)) for (const [name, s, w, n, e] of f) if (view.intersects([[s, w], [n, e]])) files.add(name);
      }
      // (a file that failed, with no signal or a Wi-Fi sign-in page, waits a minute: never fetched again on each redraw)
      const want = [...files].filter((f) => !airGot.has(f) && !(Date.now() - (airFail.get(f) || 0) < 60e3));
      if (!want.length) return;
      let added = 0;
      Promise.all(want.map((f) => {
        airGot.add(f);
        return fetch(`data/lift-air/${f}.json`).then((x) => (x.ok ? x.json() : null)).then((d) => {
          const got = airOfFile(d);
          for (const id of Object.keys(got)) if (!airLifts[id]) { airLifts[id] = got[id]; airFar.add(id); added++; }
        }).catch(() => { airGot.delete(f); airFail.set(f, Date.now()); });
      })).then(() => { if (added && shown() && map.getZoom() >= AIR_Z) draw(); });   // (only when lifts came: never a loop)
    });
  }
  // Cabins hanging on the cable every `every` m (none for 0), clear of the stations: [lng, lat, metres above sea of
  // the cable there, metres above the ground].
  function cabins(p, every) {
    const out = [];
    if (!(every > 0)) return out;
    const kx = Math.cos((p[0][1] * Math.PI) / 180) * 111320, at = [0];
    for (let i = 1; i < p.length; i++) at.push(at[i - 1] + Math.hypot((p[i][0] - p[i - 1][0]) * kx, (p[i][1] - p[i - 1][1]) * 110540));
    const len = at[at.length - 1];
    for (let d = every / 2, i = 1; d < len - every / 4; d += every) {
      while (i < p.length - 1 && at[i] < d) i++;
      const t = (d - at[i - 1]) / Math.max(1e-6, at[i] - at[i - 1]), q = (k) => p[i - 1][k] + (p[i][k] - p[i - 1][k]) * t;
      out.push([q(0), q(1), q(2), q(3)]);
    }
    return out;
  }
  let airLifts = {};
  // Those lifts are in the air only from AIR_Z in, and only the nearest to the middle of the view up to AIR_PTS cable
  // points in all (Whistler Blackcomb's 26 lifts have about 4,100, where lifts on or off made no difference on a real
  // iPhone, 2026-12-23): the website's 3D map and the phones never carry more than there. airNear: drawLifts sets it.
  const AIR_PTS = 4200;
  let airNear = new Set();
  const airOf = (l) => (airOn() && (!airFar.has(String(l.id)) || airNear.has(String(l.id))) && airLifts[l.id]) || null;
  // Gondolas that are a way up to the backcountry, not ski resorts (data/access-lifts.json; alex 2026-11-03: the Sea
  // to Sky Gondola for Sky Pilot): their box says what they are, if skis may go up today, hours, tickets, the routes
  // and lines they reach, webcams, parking and the rules.
  let access = null;
  const triedLive = {};
  const loadAccess = () => (access = access || (window.tfFrDesc || ((n, p) => p))("access-lifts", fetch("data/access-lifts.json?v=__V__").then((r) => r.json())).then((d) => d.lifts || {}).catch(() => { access = null; return {}; }));
  // Notes on single lifts from other sources than OpenStreetMap (data/lift-notes.json, hand-edited; alex 2026-11-14:
  // Hakuba Norikura's Alps No.11 lift needs a signed waiver). Matched by the lift's OpenStreetMap way id.
  let notes = null;
  const loadNotes = () => (notes = notes || fetch("data/lift-notes.json?v=4920").then((r) => r.json()).then((d) => {
    const m = {};
    for (const n of d.notes || []) m[String(n.osm)] = n;
    return m;
  }).catch(() => { notes = null; return {}; }));
  let noteMap = {};
  loadNotes().then((m) => { noteMap = m; if (dlg.open && selected) open(selected); });
  // Opening day the resort announced (data/ski-opening.json, hand-edited; Skiing feature review, alex chose 2026-12-01):
  // shown while the resort is closed for the season or hasn't posted its lift report yet. Only before that day.
  let opening = null;   // read the first time a card needs it
  function openingHtml(rid) {
    if (!opening) {
      opening = {};
      fetch("data/ski-opening.json", { cache: "no-cache" }).then((r) => (r.ok ? r.json() : {})).then((d) => { opening = d.resorts || {}; if (dlg.open && selected && opening[selected.r]) open(selected); }).catch(() => { opening = null; });
      return "";
    }
    const o = opening[rid];
    // The phone's own calendar (it is likely near the resort), so an eastern resort's day doesn't outlast it.
    if (!o || !/^\d{4}-\d\d-\d\d$/.test(o.date || "") || o.date < new Date().toLocaleDateString("sv-SE")) return "";
    const fr = window.tfLang && window.tfLang.lang === "fr";
    const day = new Date(o.date + "T12:00:00").toLocaleDateString(fr ? "fr-CA" : "en-CA", { weekday: "short", month: "short", day: "numeric" });
    return `<p class="lf-sub" style="margin:8px 0 0"><span>Opening day planned by the resort:</span> <b>${esc(day)}</b> <span>(snow permitting, it can change).</span>${o.src ? ` <a href="${esc(o.src)}" target="_blank" rel="noopener">Source ↗</a>` : ""}</p>`;
  }
  const noteOf = (l) => noteMap[String(l.id).replace(/^\D+/, "")] || null;
  function noteHtml(l) {
    const n = noteOf(l);
    if (!n) return "";
    return `<div class="lf-note">${n.title ? `<b>${esc(n.title)}</b>` : ""}<p>${esc(n.text)}</p>${n.link ? `<a href="${esc(n.link)}" target="_blank" rel="noopener"><span>${esc(n.linkText || "More from the resort")}</span> ↗</a>` : ""}<small>Source: <span>${esc(n.src || "")}</span>.${n.checked ? ` Checked <span>${esc(n.checked)}</span>.` : ""}</small></div>`;
  }
  // Live status, per resort: { t, lifts: [{ n, s, w, o, c }], err } from the function, and when we got it.
  const live = {};
  let gotAt = 0, liveErr = "", timer = 0, busy = false;
  const near = () => {
    const b = map.getBounds().pad(0.5);
    return Object.entries(resorts).filter(([, r]) => r.live && b.contains([r.lat, r.lon])).map(([id]) => id);
  };
  const nearJp = () => { const J = window.tfJpResorts, b = map.getBounds(); return !!(J && J.liveFor) && Object.entries(resorts).some(([id, r]) => id.startsWith("jp:") && b.contains([r.lat, r.lon]) && J.liveFor(id)); };
  async function poll(force, only) {
    if (!only) {
      clearTimeout(timer);
      if (!shown()) return;
      timer = setTimeout(() => poll(), EVERY);
    }
    if (document.hidden || (busy && !only)) return;
    const ids = (only || near()).filter((id) => force || !live[id] || Date.now() - live[id].at > EVERY - 5000);
    if (!ids.length) { draw(); return; }
    const acct = window.tfAccount;
    if (!acct || !acct.url) { liveErr = "Live status is not set up"; draw(); return; }
    if (!only) busy = true;
    try {
      // A plain GET with no extra headers, so the browser doesn't have to ask first.
      const r = await fetch(`${acct.url}/functions/v1/${FN}?r=${ids.join(",")}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const d = await r.json();
      for (const [id, v] of Object.entries(d.resorts || {})) live[id] = { ...v, at: Date.now() };
      for (const id of ids) if (!(d.resorts || {})[id]) live[id] = { lifts: [], at: Date.now(), missing: 1 };   // not read by the function yet
      gotAt = Date.now(); liveErr = "";
    } catch (e) {
      liveErr = gotAt ? "Couldn't reach the lift status: tries again in 3 min" : "Live status isn't available yet";
    } finally { if (!only) busy = false; }
    draw();
    if (dlg.open && selected && (resorts[selected.r] || {}).access && live[selected.r] && ids.includes(selected.r)) openAccess(selected);   // today's status came in
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && shown() && Date.now() - gotAt > EVERY) poll(); });
  // Skiing bug hunt 2026-12-10: also when a near resort's status is older than one poll (panned away and back), at most once a minute.
  let lastTry = 0;
  map.on("moveend", () => { if (shown() && near().some((id) => !live[id] || (Date.now() - live[id].at > EVERY && Date.now() - lastTry > 60e3))) { lastTry = Date.now(); poll(); } });

  // Whistler Blackcomb (Vail's feed) keeps a lift that hasn't started at its opening time as "scheduled", while its own
  // page says standby: Harmony showed red here on 2026-12-04 while WB listed it on standby (alex). Past the lift's
  // opening time (resort time) it is shown on standby; past its closing time, closed for the day; before, scheduled.
  // Skiing bug hunt 2026-12-10: MtnPowder (Tremblant, Blue Mountain) keeps "scheduled" the same way and gives "8:30 AM"
  // times, so it gets the same rule in the resort's own time zone (Tremblant showed "Opens later today" at 9:41 pm).
  const SCHED = { vail: 1, mtnpowder: 1 };
  // Each live resort's time zone: the Alberta resorts and the BC ones on Mountain time (Golden, Fernie, Kimberley),
  // Ontario and Quebec on Eastern (Searchmont too), the rest of BC on Pacific.
  const MT = { khmr: 1, fernie: 1, kimberley: 1, nakiska: 1, louise: 1, norquay: 1 };
  const zoneOf = (id) => { const r = resorts[id] || {}; return MT[id] ? "America/Edmonton" : r.lon > -90 ? "America/Toronto" : "America/Vancouver"; };
  const dayIn = (t, id) => new Date(t).toLocaleDateString("sv-SE", { timeZone: zoneOf(id) });
  // A report is today's when it is from today's date at the resort (Skiing bug hunt 2026-12-10: a report from two days
  // before showed as "Open today"). By the date alone: a morning report still stands for the evening's night skiing
  // (review of PR 1267: a 12-hour limit turned Stoneham's 8 am report grey at 8:30 pm). The function's time when the
  // page has none.
  const fresh = (v, id) => { const t = v && Date.parse(v.t); return !!t && dayIn(t, id) === dayIn(Date.now(), id); };
  const lastRep = (w, t, id) => `<span>The resort last reported:</span> <span>${esc(w)}</span> <span>(${esc(id ? fmtClock(t, id) : fmtD(t))})</span>`;   // id: today's report, by its time
  const fmtD = (t) => new Date(t).toLocaleDateString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { month: "short", day: "numeric" });
  const fmtClock = (t, id) => new Date(t).toLocaleTimeString(window.tfLang && window.tfLang.lang === "fr" ? "fr-CA" : "en-CA", { hour: "numeric", minute: "2-digit", timeZone: zoneOf(id) });
  // "08:30", "8:30 AM", "3:30 p.m." to minutes after midnight, or NaN.
  // "5pm" and "5 p.m." too: the Sea to Sky Gondola's page gives hours without minutes (review of the 2026-12-17 hunt).
  const hm = (s) => { const m = /^(\d\d?)(?::(\d\d))?\s*(?:([ap])\.?\s*m\.?)?$/i.exec(String(s || "").trim()); if (!m || (m[2] == null && !m[3])) return NaN; const h = +m[1] % (m[3] ? 12 : 24) + (m[3] && /p/i.test(m[3]) ? 12 : 0); return h * 60 + +(m[2] || 0); };
  const nowMin = (id) => hm(new Date().toLocaleTimeString("en-GB", { timeZone: zoneOf(id), hour: "2-digit", minute: "2-digit", hour12: false }));
  // Evening (resort time) with a report over 6 hours old: what it said is this morning's, not now (Skiing bug hunt
  // 2026-12-17, N2: Revelstoke's 3 lifts green "Open" at 9:53 pm from a 14-hour-old report).
  // Resorts with night skiing keep this morning's report until 10:30 pm, after their night lifts stop (review of PR 1267:
  // Stoneham's 8 am report grey at 8:30 pm while its night lifts ran).
  const NIGHT = { bigwhite: 1, bluemtn: 1, bromont: 1, msa: 1, stoneham: 1, relais: 1, msl: 1, horseshoe: 1, vsc: 1, owlshead: 1, garceau: 1 };
  // Before 7 am (resort time) no lift runs yet, so a report saying "running" is yesterday's or read in the night (live
  // check 2026-12-18: Big White's lifts green "Open" at 2 am).
  // The report's own time of day at the resort, in minutes. A report read before 5 am is from the night: what it says
  // running may still be yesterday's (live check 2026-12-18: Big White's lifts green "Open" at 2 am).
  const repMin = (t, id) => hm(new Date(t).toLocaleTimeString("en-GB", { timeZone: zoneOf(id), hour: "2-digit", minute: "2-digit", hour12: false }));
  const nightRep = (v, id) => { const t = v && Date.parse(v.t); return !!t && repMin(t, id) < 5 * 60; };
  // A page with no time on it (v.noDate: its t is when the function read it, always "now") goes by the clock alone: after
  // the lifts' usual end and before 7 am, what it says may be the day's that is over (Skiing bug hunt 2027-01-01, F1: Mt
  // Norquay's 6 lifts green "Open" at 10:45 pm).
  const staleAt = (v, id) => { const t = v && Date.parse(v.t); if (v && v.noDate) return nowMin(id) >= (NIGHT[id] ? 22.5 : 17) * 60 || nowMin(id) < 7 * 60; return !!t && (nightRep(v, id) || (nowMin(id) >= (NIGHT[id] ? 22.5 : 17) * 60 && Date.now() - t > 6 * 36e5)); };
  // Read before a lift's opening time and looked at before it too: the lift hasn't started yet, whatever the report says.
  // A report read after the opening time (a lift started early) is taken as it is.
  const beforeOpen = (x, id) => { const o = hm(x.o), t = Date.parse(x.t); return !isNaN(o) && !!t && nowMin(id) < o && repMin(t, id) < o; };
  function late(x, src, id) {
    const o = hm(x.o), c = hm(x.c), now = nowMin(id);
    if (!isNaN(o) && !isNaN(c) && c > o) {
      // Hours given, from any resort: past closing time, closed for today (Skiing bug hunt 2026-12-17, N2/N3: Big White's
      // Alpine T-bar and the Sea to Sky Gondola stayed green "Open" at night; only Vail's and MtnPowder's were checked).
      if (/^(open|hold|scheduled)$/.test(x.s) && now >= c) return { ...x, s: "closed", day: 1 };
      // Before its opening time, a lift isn't running yet, whatever the report says (live check 2026-12-18, 2 am).
      if (/^(open|hold)$/.test(x.s) && beforeOpen(x, id)) return { ...x, s: "scheduled", before: 1 };
      if (x.s === "scheduled" && SCHED[src] && now >= o) return { ...x, s: "hold", late: 1 };
      return x;
    }
    // No hours: a lift running in this morning's report, read in the evening, is shown grey with what it said and when.
    if ((x.s === "open" || x.s === "hold") && staleAt(x, id)) return { ...x, s: "none", old: x.s, w: null, stale: 1, night: nightRep(x, id) ? 1 : 0 };
    return x;
  }
  const norm = (s) => String(s || "").toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  // The resort's status for one lift: by the name the build matched (st), else by the same name.
  function statusOf(l) {
    const v = live[l.r];
    if (!resorts[l.r] || !resorts[l.r].live) return { s: "none" };
    if (!v || !v.lifts) return { s: "none", wait: true };
    // Skiing bug hunt 2026-12-10: the function couldn't read the resort's page ({ lifts: [], err }): say so.
    if (v.err) return { s: "none", err: 1 };
    // A report that isn't today's (resort time) is never shown as today's status: grey, with what it said and when.
    const old = (y) => (fresh(v, l.r) ? y : { ...y, s: "none", old: y.s, w: null });
    // Vail's feed adds the zone to a few names ("Scampland Carpet - Whistler - CLC -Whistler Kids Only"): the part
    // before " - " matches too, when the full name doesn't and only one lift has it (two zones' "Kids Carpet" stay unread)
    // (Skiing bug hunt N17).
    const st = norm(l.st || l.n), lead = st ? v.lifts.filter((y) => norm(String(y.n).split(" - ")[0]) === st) : [];
    const x = st ? v.lifts.find((y) => norm(y.n) === st) || (lead.length === 1 ? lead[0] : null) : null;
    // The Sea to Sky Gondola's page read with no date: before its morning post it is yesterday's (same hunt, F2: a green
    // "Skis and boards can go up today" at 8:30 am from the day before). Shown as the page's words, never as today's.
    if (x && v.noDate && x.s === "closed" && fresh(v, l.r) && resorts[l.r].access && nowMin(l.r) < 9 * 60 + 30) return { ...x, t: v.t, maybeOld: 1 };   // (closed stays closed, and the card says the page may be yesterday's)
    if (x && v.noDate && resorts[l.r].access && nowMin(l.r) < 9 * 60 + 30) return { ...x, s: "none", old: x.s, w: null, nodate: 1 };
    if (x) return fresh(v, l.r) ? late({ ...x, t: v.t, noDate: v.noDate }, v.src, l.r) : old({ ...x, t: v.t });
    // A resort that only says how many lifts run (Ski Garceau: "0/2 Remontées mécaniques"): none running = this one is
    // closed, all running = open; some = we can't tell which (never guessed).
    const cnt = v.sum && (/^(magic_carpet|rope_tow)$/.test(l.k) ? v.sum.carpets || v.sum.lifts : v.sum.lifts);
    if (cnt && cnt[1] > 0) return old(cnt[0] === 0 ? { s: "closed", t: v.t, byCount: cnt } : cnt[0] >= cnt[1] ? { s: "open", t: v.t, byCount: cnt } : { s: "unknown", t: v.t, some: cnt });
    return { s: "none", t: v.t, empty: !v.lifts.length };
  }
  // Today's counts at a resort, in words ("0 of 38 runs open · 0 of 2 chairlifts running"), when the resort gives them.
  function sumText(v) {
    if (!v) return "";
    const sm = v.sum || {}, out = [];
    const runs = sm.runs || (v.runs && v.runs.length ? [v.runs.filter((x) => x.s === "open").length, v.runs.length] : null);
    if (runs) out.push(`${runs[0]} of ${runs[1]} runs open`);
    // Lifts with no status read aren't counted as not running (Skiing bug hunt 2027-01-01, F9: Kicking Horse "0 of 5 lifts
    // running" while its report only said "Auto").
    const ls = v.lifts || [], unk = sm.lifts ? 0 : ls.filter((x) => x.s === "unknown").length;
    const lf = sm.lifts || (ls.length > unk ? [ls.filter((x) => x.s === "open").length, ls.length - unk] : null);
    if (lf && unk) out.push(`${lf[0]} ${lf[0] === 1 ? "lift" : "lifts"} running, ${unk} with no status given`);
    else if (lf) out.push(`${lf[0]} of ${lf[1]} ${sm.carpets ? "chairlifts" : "lifts"} running`);
    if (sm.carpets) out.push(`${sm.carpets[0]} of ${sm.carpets[1]} magic carpets`);
    return out.join(" · ");
  }
  // Every lift of a resort closed and no update for 5 days: the resort is closed for the season.
  const season = (id) => { const v = live[id]; return !!(v && v.lifts && v.lifts.length && v.lifts.every((x) => x.s === "closed") && v.t && Date.now() - Date.parse(v.t) > 5 * 864e5); };

  // ---------- Layers switch ----------
  const btn = document.createElement("button");
  btn.type = "button"; btn.id = "liftsBtn";
  btn.title = "Every lift at the ski resorts, coloured by the resort's live lift status: green open, orange standby, red closed. Tap a lift for its wait time and details";
  btn.textContent = "🚡 Lift status";
  function placeBtn() {
    if (btn.isConnected) return true;
    return !!window.tfSkiSlot && window.tfSkiSlot("resort", btn, { label: "Lift status", sym: "🚡", bg: `linear-gradient(135deg, ${C.open} 33%, ${C.hold} 33% 66%, ${C.closed} 66%)` }) && (setNote(), true);
  }
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : Math.round(m / 1440) === 1 ? "1 day ago" : `${Math.round(m / 1440)} days ago`; };
  function noteText() {
    if (!on) return "";
    if (liveErr) return liveErr;
    return gotAt ? `Updated ${ago(gotAt)}` : near().length ? "Getting the live status…" : `Live for ${Object.values(resorts).filter((r) => r.live).length} resorts`;
  }
  function setNote() {
    const b = btn.querySelector("b"); if (!b) return;
    let s = b.querySelector(".lf-upd");
    if (!s) { s = document.createElement("small"); s.className = "lf-upd"; b.append(s); }
    s.textContent = noteText();
  }
  function setBtn() { btn.setAttribute("aria-pressed", String(on)); btn.classList.toggle("on", on); setNote(); }
  btn.addEventListener("click", () => {
    on = !on;
    try { localStorage.setItem("tf:skiLifts", String(on)); } catch {}
    sync();
  });
  setInterval(() => { if (shown()) { setNote(); keyRender(); } }, 60e3);   // keeps "updated X min ago" right

  // ---------- the map key ----------
  (window.tfSkiKeyExtra = window.tfSkiKeyExtra || []).push(() => {
    if (!shown()) return "";
    const li = (c, t) => `<li><span class="sk-kic"><i class="lf-kline" style="background:${c}"></i></span>${t}</li>`;
    return li(C.open, "Lift open") + li(C.hold, "Lift on standby / on hold") + li(C.closed, "Lift closed") + li(C.none, "Lift, no live status")
      // No resort near has a live report the app reads (Niseko, Canmore): "loading" stayed for good (phone test round 6).
      // A Japanese resort in view has its status on its own card (jp-resorts.js).
      + (!near().length ? `<li class="lg-note" style="list-style:none">${nearJp() ? "Today's lift status is on the resort's own card: tap the resort's name on the map." : "No live lift report for the resorts near here"}</li>`
        : `<li class="lg-note" style="list-style:none">Lift status ${esc(liveErr ? liveErr.toLowerCase() : gotAt ? "updated " + ago(gotAt) : "loading")}, from each resort's own lift report</li>`);
  });
  const keyRender = () => { if (window.tfSkiKeyRender) window.tfSkiKeyRender(); };

  // ---------- drawing ----------
  // The 3D map copies these lines and their taps from the flat map (map3d.js), so they're only drawn here.
  map.createPane("lifts").style.zIndex = 430;   // over the ski runs (420)
  const renderer = L.canvas({ pane: "lifts", padding: 0.3, tolerance: 12 });   // wide enough to tap a lift with a finger
  if (window.tfSkiTapThrough) window.tfSkiTapThrough(renderer);   // so the ski runs and slackcountry lines below still take taps
  const layer = L.layerGroup();
  let selected = null;
  const colorOf = (l) => C[statusOf(l).s] || C.none;
  let airDrawn = [];
  // The lifts drawn in the air now, for native 3D (native-air-lifts.js): [{ id, c (colour), a: { g, z, up, t, c }, k, n }].
  window.tfLiftAir = () => airDrawn;
  function draw() {
    layer.clearLayers();
    // (k too: lines drawn again have new taps, which the blocks on the phones must carry)
    const airWas = airDrawn.length ? JSON.stringify(airDrawn.map((x) => x.id + x.c + x.k)) : "";
    airDrawn = [];
    try { drawLifts(); } finally {
      if ((airDrawn.length ? JSON.stringify(airDrawn.map((x) => x.id + x.c + x.k)) : "") !== airWas) window.dispatchEvent(new Event("tf:liftair"));
    }
  }
  function drawLifts() {
    setNote(); keyRender();
    if (!shown()) return;
    const small = map.getZoom() < 12;
    // Only the lifts around the view (about 1,000 lifts across Canada since 2026-11-10), none when zoomed out to a province.
    drawnBox = map.getBounds().pad(1);
    if (map.getZoom() < 8) return;
    const near = map.getZoom() >= AIR_Z ? new Set() : null;   // resorts on screen close up: their air lifts are fetched
    const view = map.getBounds();
    airNear = near ? nearestAir(drawnBox) : new Set();
    for (const l of lifts) {
      // (the whole line, not its first point: a lift whose bottom is off screen still shows, and takes taps: the web 3D
      // map lost Peak 2 Peak's cable after a card closed, close up over Fitzsimmons Creek, 2026-12-19)
      if (!drawnBox.intersects(l.bb || (l.bb = L.latLngBounds(l.g)))) continue;
      if (small && /^(magic_carpet|rope_tow)$/.test(l.k)) continue;
      if (near && l.r && view.intersects(l.bb)) near.add(l.r);
      const c = colorOf(l), sel = selected === l, st = statusOf(l);
      const sched = st.s === "scheduled", a = airOf(l), g = a ? a.g : l.g;
      layer.addLayer(L.polyline(g, { renderer, color: "#fff", weight: sel ? 10 : 7, opacity: 0.95, interactive: false, air3d: a && a.z }));
      const ln = L.polyline(g, { renderer, color: sel ? "#ffe14d" : c, weight: sel ? 6 : 4, opacity: 1, dashArray: sched ? "8 6" : null, air3d: a && a.z, airTowers: a && a.t, airCabins: a && a.c, airKind: a && a.kd });
      ln.bindTooltip(`${esc(l.n || KIND[l.k] || "Lift")}: ${esc(WORD[st.s])}${st.w > 0 && st.s === "open" ? `, ${st.w} min wait` : ""}`, { sticky: true });
      ln.on("click", (e) => { if (document.querySelector(".sk-planbar:not([hidden])")) return; L.DomEvent.stopPropagation(e); open(l); });   // planning a tour: a point there
      layer.addLayer(ln);
      if (a) airDrawn.push({ id: l.id, c: sel ? "#ffe14d" : c, a, k: L.stamp(ln), n: l.n || KIND[l.k] || "Lift" });   // k: its tap on native 3D (native-map.js hits)
      if (!small) for (const p of [g[0], g[g.length - 1]]) layer.addLayer(L.circleMarker(p, { renderer, radius: 3.5, color: "#fff", weight: 1.5, fillColor: c, fillOpacity: 1, interactive: false }));
    }
    if (near && near.size && airOn() && airAll()) airResorts(near, view);
  }
  let drawnBox = null;
  // The lifts of data/lift-air/ to put in the air around box: nearest to the middle of the view first, up to AIR_PTS
  // cable points with Whistler Blackcomb's own (data/lift-air.json) in the box counted first.
  function nearestAir(box) {
    const out = new Set();
    if (!airFar.size) return out;
    const mid = map.getCenter(), far = (g) => { let d = Infinity; for (const q of g) d = Math.min(d, Math.abs(q[0] - mid.lat) + Math.abs(q[1] - mid.lng)); return d; };
    const cand = [];
    let pts = 0;
    for (const [id, a] of Object.entries(airLifts)) {
      if (!box.intersects(a.bb || (a.bb = L.latLngBounds(a.g)))) continue;
      if (airFar.has(id)) cand.push([far(a.g), id, a.g.length]); else pts += a.g.length;
    }
    cand.sort((x, y) => x[0] - y[0]);
    for (const [, id, n] of cand) { if (pts + n > AIR_PTS) break; pts += n; out.add(id); }
    return out;
  }
  map.on("moveend", () => {
    if (!shown()) return;
    if (drawnBox && !drawnBox.contains(map.getBounds())) return draw();
    // a small move close up: the resorts that came into view get their lifts in the air (a redraw once they're in)
    if (map.getZoom() >= AIR_Z && airOn() && airAll() && airIdx) {
      const view = map.getBounds(), rs = new Set();
      for (const l of lifts) if (l.r && l.bb && view.intersects(l.bb)) rs.add(l.r);
      if (rs.size) airResorts(rs, view);
      // (and the nearest ones put in the air again once the view has moved to another resort in the box: Fable review)
      const now = nearestAir(drawnBox);
      if (now.size !== airNear.size || [...now].some((id) => !airNear.has(id))) draw();
    }
  });
  let zBand = map.getZoom() >= 12;
  let zFar = map.getZoom() < 8;
  let zAir = map.getZoom() >= AIR_Z;
  map.on("zoomend", () => { const b = map.getZoom() >= 12, f = map.getZoom() < 8, a = map.getZoom() >= AIR_Z; if (b !== zBand || f !== zFar || a !== zAir) { zBand = b; zFar = f; zAir = a; if (shown()) draw(); } });
  const shown = () => on && isSki() && lifts.length > 0;
  async function sync() {
    placeBtn(); setBtn();
    // (the lifts never wait for it: once it's in, the lifts drawn in the air are drawn again)
    if (on && isSki()) { if (!air) loadAir().then((a) => { Object.assign(airLifts, a || {}); if (Object.keys(airLifts).length && shown()) draw(); }); await load(); }
    const want = shown();
    if (want && !map.hasLayer(layer)) layer.addTo(map);
    if (!want && map.hasLayer(layer)) map.removeLayer(layer);
    draw();
    if (want) poll(); else clearTimeout(timer);
  }

  // ---------- the lift's box ----------
  const dlg = document.createElement("dialog");
  dlg.className = "lf-dlg";
  dlg.setAttribute("aria-label", "Lift details");
  document.body.appendChild(dlg);
  const fmtLen = (m) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.dist(m) : (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 10) * 10} m`));
  const fmtEle = (m) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.ele(m) : `${Math.round(m).toLocaleString()} m`);   // Skiing bug hunt 2026-12-10: feet when imperial is on
  const fmtT = (s) => String(s).replace(/^0(\d)/, "$1").replace(/\s+/g, "").toLowerCase();
  // Ride time: the mapped one, else from usual speeds (gondolas and fast chairs about 5 m/s, fixed chairs 2.3 m/s).
  function rideMin(l) {
    if (l.dur) { const m = /^(\d+)(?::(\d+))?/.exec(l.dur); if (m) return Math.max(1, Math.round(+m[1] + (+m[2] || 0) / 60)); }
    const v = /gondola|cable_car|mixed/.test(l.k) ? 5.5 : l.k === "chair_lift" ? (l.fast || /express/i.test(l.n) ? 5 : 2.3) : /bar|platter|drag/.test(l.k) ? 3 : 1;
    return Math.max(1, Math.round(l.len / v / 60));
  }
  function kindText(l) {
    const seats = +l.seats > 0 ? (l.k === "gondola" || l.k === "cable_car" ? `${l.seats}-person cabins` : `${l.seats} ${+l.seats === 1 ? "seat" : "seats"}`) : "";
    const fast = l.k === "chair_lift" && (l.fast || /express/i.test(l.n)) ? "high-speed" : "";
    return [KIND[l.k] || "Lift", [seats, fast, l.bubble ? "bubble" : "", l.heated ? "heated" : ""].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
  }
  // A Japanese resort's card can have a live list (jp-resorts.js) while this layer has none: the lift's box said Niseko
  // publishes no lift status, one tap from the card that showed it (phone test round 6).
  const jpCard = (l) => !!(window.tfJpResorts && window.tfJpResorts.liveFor && window.tfJpResorts.liveFor(l.r));
  function open(l) {
    selected = l;
    if ((resorts[l.r] || {}).access) { openAccess(l); return; }
    const r = resorts[l.r] || {}, st = statusOf(l), v = live[l.r];
    const c = C[st.s] || C.none, waiting = st.s === "none" && st.wait && !liveErr;
    const wait = st.w != null && st.s === "open" ? (st.w > 0 ? `<span><strong>${st.w} min</strong>wait</span>` : `<span><strong>No wait</strong>walk on</span>`) : "";
    const hours = st.o || st.c ? `${st.o ? fmtT(st.o) : "?"} – ${st.c ? fmtT(st.c) : "?"}` : "";
    const why = st.err ? "Couldn't read the resort's lift report just now." : st.stale && v && v.noDate ? "The resort's page has no time on it: it may be from earlier today or yesterday." : st.stale ? (st.night ? "Read during the night: it may still be yesterday's report." : "That was this morning's report; lifts may have closed since.") : st.before ? `The resort's report was read before its opening time, ${esc(st.o)}.` : st.old ? "No lift report from today yet." : st.late ? "Past its opening time and not running yet: the resort lists it as scheduled." : st.day ? "Closed for today: past its closing time." : st.some ? `${esc(r.name || "The resort")} says ${st.some[0]} of its ${st.some[1]} lifts run today but not which ones.` : st.byCount ? `${esc(r.name || "The resort")} says ${st.byCount[0]} of its ${st.byCount[1]} lifts run today.` : st.s !== "none" ? "" : !r.live && jpCard(l) ? "Today's lift status is on the resort's own card: tap the resort's name on the map." : !r.live || (v && v.missing) ? `${esc(r.name || "This resort")} doesn't publish a lift status the app can read yet.` : liveErr ? esc(liveErr) + "." : waiting ? "Getting the live status…" : st.empty ? `The app found no lifts in ${esc(r.name || "the resort")}'s lift report.` : "This lift isn't in the resort's lift report.";
    const today1 = fresh(v, l.r), head = st.stale && v.noDate ? `<span>The resort's page says:</span> <span>${esc(WORD[st.old] || WORD.unknown)}</span>` : st.stale ? lastRep(WORD[st.old] || WORD.unknown, Date.parse(st.t), l.r) : st.old ? lastRep(WORD[st.old] || WORD.unknown, Date.parse(st.t)) : esc(WORD[st.s]);
    const seasonNote = (season(l.r) ? `<p class="lf-sub" style="margin:8px 0 0">Every lift was closed in the resort's last lift report, ${esc(fmtD(Date.parse(v.t)))}, with no report since.</p>` : "")
      // Every lift closed in the resort's report (any age), no report yet, or no live status: never over a report of
      // lifts running (a resort can open early).
      + (st.err ? "" : !r.live || st.empty || (v && v.lifts && v.lifts.length && v.lifts.every((x) => x.s === "closed")) ? openingHtml(l.r) : "");
    const runs = (l.runs || []).map(([n, d]) => { const x = DIFF[d]; return `<li>${x ? `<i style="--d:${x[1]}" aria-label="${esc(d)}">${x[0]}</i>` : ""}${esc(n)}</li>`; }).join("");
    const rows = [
      ["Lift", kindText(l)],
      hours && [season(l.r) ? "Usual hours" : st.old && !st.stale ? `Hours on ${fmtD(Date.parse(st.t))}` : "Hours today", hours],
      l.len && ["Length", fmtLen(l.len)],
      l.hi != null && l.hi - l.lo >= 1 && ["Vertical", `${fmtEle(Math.max(0, l.hi - l.lo))} (${fmtEle(l.lo)} → ${fmtEle(l.hi)})`],   // no "0 m (229 m → 229 m)" from missing heights (N16)
      l.len && ["Ride", `about ${rideMin(l)} min`],
      +l.cap > 0 && ["Carries", `${(+l.cap).toLocaleString()} people an hour`],
    ].filter(Boolean);
    dlg.innerHTML = `<button type="button" class="lf-x" aria-label="Close">✕</button>
      <h2>${esc(l.n || KIND[l.k] || "Lift")}</h2>
      <p class="lf-sub">${esc(r.name || "")}</p>
      <div class="lf-state" style="--c:${c}"><i></i><div><b>${head}</b>${why ? `<div class="lf-sub" style="margin:2px 0 0">${why}</div>` : ""}</div>${wait}</div>
      ${noteHtml(l)}${seasonNote}${sumText(v) && !v.err ? `<p class="lf-sub" style="margin:8px 0 0"><b>${today1 && v.noDate && staleAt(v, l.r) ? "On the page of" : today1 ? (staleAt(v, l.r) || (v.lifts || []).some((y) => beforeOpen({ ...y, t: v.t }, l.r)) ? `In the report of ${esc(fmtClock(Date.parse(v.t), l.r))} at` : "Today at") : `On ${esc(fmtD(Date.parse(v.t)))} at`} ${esc(r.name || "the resort")}:</b> <span>${esc(sumText(v))}</span></p>` : ""}
      <dl>${rows.map(([a, b]) => `<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join("")}</dl>
      ${window.tfUphill && window.tfUphill.closedSlot ? window.tfUphill.closedSlot(l.g[0][0], l.g[0][1]) : ""}
      ${runs ? `<h3>Runs from the top</h3><ul class="lf-runs">${runs}</ul>` : ""}
      <p class="lf-foot">${v && v.noDate ? `The resort's report has no time on it: checked ${esc(ago(v.at))}. ` : st.t || (v && v.t) ? `Resort's lift report updated ${esc(ago(Date.parse(st.t || v.t)))}${v && v.at ? `, checked ${esc(ago(v.at))}` : ""}. ` : ""}${r.page ? `<a href="${esc(r.page)}" target="_blank" rel="noopener">${esc(r.name)} lift status ↗</a>` : ""}<br>Lift line, length and heights from OpenStreetMap.</p>`;
    dlg.querySelector(".lf-x").onclick = () => dlg.close();
    if (!dlg.open) dlg.showModal();
    draw();
    // A lift away from where the map last looked (from the search): read its resort now, then fill the box again.
    // Skiing bug hunt 2026-12-10: also when what we have is older than one poll (once per poll time, so a failed read doesn't loop).
    if (r.live && (!v || Date.now() - v.at > EVERY) && !(Date.now() - (triedLive[l.r] || 0) < EVERY)) { triedLive[l.r] = Date.now(); poll(false, [l.r]).then(() => { if (dlg.open && selected === l) open(l); }); }
  }
  // Today's line of the operator's timetable (yyyy-mm-dd in Vancouver time; the dates are inclusive).
  const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Vancouver" });
  const hoursOn = (a, d) => { const wd = new Date(d + "T12:00:00Z").getUTCDay(); return (a.hours || []).find((h) => h.from <= d && d <= h.to && (!h.days || h.days.includes(wd))) || null; };   // days: 0 Sunday to 6 Saturday
  const hoursToday = (a) => hoursOn(a, today());
  // The first day after today the timetable isn't closed on.
  const nextOpen = (a) => { const t0 = Date.parse(today() + "T12:00:00Z"); for (let i = 1; i < 200; i++) { const d = new Date(t0 + i * 864e5).toISOString().slice(0, 10), h = hoursOn(a, d); if (h && !h.closed) return { from: d, t: h.t }; } return null; };
  const fmtDay = (s) => fmtD(Date.parse(s + "T12:00:00"));   // the app's language, not the phone's (hunt 2026-12-17, N27)
  const linkA = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)} ↗</a>`;
  async function openAccess(l) {
    const all = await loadAccess(), a = all[l.r] || {};
    if (selected !== l) return;
    const r = resorts[l.r] || {}, st = statusOf(l), v = live[l.r], sch = hoursToday(a), nx = nextOpen(a);
    const fromLive = st.s === "open" || st.s === "closed";
    const s = fromLive ? st.s : sch ? (sch.closed ? "closed" : "open") : "none";
    const hrs = fromLive && st.o ? `${fmtT(st.o)} to ${st.c ? fmtT(st.c) : "?"}${st.down ? `, last ride down ${fmtT(st.down)}` : ""}` : sch ? sch.t : "";
    // Past the timetable's closing time (no live page today): closed for today (Skiing bug hunt 2026-12-17, N3).
    const shut = !fromLive && s === "open" && sch && (() => { const m = /to\s+(\d\d?)(?::(\d\d))?\s*([ap])\.?m/i.exec(sch.t || ""); return m && nowMin(l.r) >= hm(`${m[1]}:${m[2] || "00"} ${m[3]}m`); })();
    const dayOver = st.day || shut;
    const c = C[dayOver ? "closed" : s] || C.none;
    const head = dayOver ? "Closed for today: past closing time" : s === "open" ? "Open today" : s === "closed" ? "Closed today" : "Hours not known";
    // Skiing bug hunt 2026-12-10: the gondola's page from Dec 9 showed as "Open today" on Dec 10. Only today's page (the
    // fresh() check in statusOf) counts as live; an older one is named with its date, over the timetable.
    const oldOn = st.old && st.t ? fmtD(Date.parse(st.t)) : "";
    const why = fromLive ? (v && v.noDate ? [`From the gondola's own page, checked ${ago(v.at)}. No date could be read on it.`, st.maybeOld ? "Its page may still be yesterday's: it is updated in the morning." : ""].filter(Boolean) : `From the gondola's own page${v && v.t ? `, updated ${ago(Date.parse(v.t))}` : ""}.`)
      : st.nodate ? [sch ? `From the gondola's timetable (checked ${fmtDay(a.checked)}).` : "", "Its page may still be yesterday's: it is updated in the morning."].filter(Boolean)
      : !oldOn && !st.err ? (sch ? `From the gondola's timetable (checked ${fmtDay(a.checked)}): its live page isn't read yet.` : "Check the gondola's Daily Conditions page.")
      : [sch ? `From the gondola's timetable (checked ${fmtDay(a.checked)}).` : "", oldOn ? `The gondola's page was last updated ${oldOn}.` : "Couldn't read the gondola's page just now."].filter(Boolean);
    const closedNote = s === "closed" && sch && sch.closed && nx ? `<p class="lf-sub" style="margin:8px 0 0">Opens again ${esc(fmtDay(nx.from))}: ${esc(nx.t)}.</p>` : "";
    const ski = st.ski && v && v.noDate ? `<div class="lf-ski"><b>Skis up today?</b><span>The gondola's page says, with no date read:</span> ${esc(st.ski)} ${linkA("https://www.seatoskygondola.com/daily-conditions/", "Daily Conditions")}</div>`
      : st.ski && oldOn ? `<div class="lf-ski"><b>Skis up today?</b><span>The gondola's page said on ${esc(oldOn)}:</span> ${esc(st.ski)} ${linkA("https://www.seatoskygondola.com/daily-conditions/", "Daily Conditions")}</div>`
      : st.ski && dayOver ? `<div class="lf-ski"><b>Skis up today?</b><span>The gondola's page said this morning:</span> ${esc(st.ski)} ${linkA("https://www.seatoskygondola.com/daily-conditions/", "Daily Conditions")}</div>`
      : st.ski
      ? `<div class="lf-ski ${st.skiOk ? "ok" : "no"}"><b>${st.skiOk ? "✓ Skis and boards can go up today" : "✕ No skis or boards up today"}</b>${esc(st.ski)}</div>`
      : `<div class="lf-ski"><b>Skis up today?</b>The gondola posts it every morning on ${linkA("https://www.seatoskygondola.com/daily-conditions/", "Daily Conditions")}. No skis or boards go up when the South Coast avalanche forecast is High or Extreme.</div>`;
    const rows = st.rows || {};
    const todayRows = ["Access Road", "Sky Pilot Valley Trail", "Skyline Ridge Trail", "Nordic Skiing", "Snowshoeing"].filter((k) => rows[k]).map((k) => [k === "Access Road" ? "Backcountry Access Road" : k, rows[k]]);
    const routes = (a.routes || []).map((id) => `<button type="button" class="big" data-route="${esc(id)}">⛷ ${esc(id === "hand-s2s-skypilot-valley" ? "Sky Pilot Valley approach" : id === "hand-s2s-skyline" ? "Skyline Ridge" : id)}</button>`).join("");
    const lines = (a.lines || []).map((n) => `<button type="button" data-line="${esc(n)}">${esc(n)}</button>`).join("");
    const cams = (a.cams || []).map((id) => `<button type="button" class="big" data-cam="${esc(id)}">📷 ${esc(id === "s2sg-exitgully" ? "Exit Gully cam (backcountry)" : id === "s2sg-summit" ? "Summit cam" : id)}</button>`).join("");
    const rideRows = [
      ["Lift", kindText(l)],
      hrs && ["Hours today", hrs],
      l.len && ["Length", fmtLen(l.len)],
      l.hi != null && ["Vertical", (() => { const hi = (a.top && a.top.ele) || l.hi; return `${fmtEle(Math.max(0, hi - l.lo))} (${fmtEle(l.lo)} → ${fmtEle(hi)})`; })()],
      ["Ride", `about ${l.dur || rideMin(l)} min`],
    ].filter(Boolean);
    const sec = (h, body) => (body ? `<h3>${esc(h)}</h3>${body}` : "");
    dlg.innerHTML = `<button type="button" class="lf-x" aria-label="Close">✕</button>
      <h2>${esc(l.n || a.name || "Gondola")}</h2>
      <span class="lf-tag">🚡 Backcountry access gondola · not a ski resort</span>
      <div class="lf-state" style="--c:${c}"><i></i><div><b>${esc(head)}</b><div class="lf-sub" style="margin:2px 0 0">${esc(hrs)}${hrs ? "<br>" : ""}${Array.isArray(why) ? why.map((x) => `<span>${esc(x)}</span>`).join(" ") : esc(why)}</div></div></div>
      ${noteHtml(l)}${closedNote}${ski}
      ${todayRows.length ? `<h3>${v && v.noDate ? "On the way up, from the gondola's page (no date read)" : oldOn ? `On the way up, from the gondola's page on ${esc(oldOn)}` : dayOver ? "On the way up, from this morning's page" : "Today on the way up"}</h3><dl class="lf-today" style="margin-top:0">${todayRows.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join("")}</dl>` : ""}
      ${sec("Routes from the top", routes ? `<div class="lf-btns">${routes}</div>` : "")}
      ${sec("Lines in the bowls", lines ? `<div class="lf-btns">${lines}</div>` : "")}
      ${sec("Webcams and weather", (cams ? `<div class="lf-btns">${cams}</div>` : "") + ((a.weather || []).length ? `<ul class="lf-list">${a.weather.map((w) => `<li>${linkA(w.u, w.t)}</li>`).join("")}</ul>` : ""))}
      ${sec("What it is", a.what ? `<p class="lf-p">${esc(a.what)}</p>` : "")}
      ${sec("The backcountry", a.terrain ? `<p class="lf-p">${esc(a.terrain)}</p>` : "")}
      ${sec("Groomed access road", a.road ? `<p class="lf-p">${esc(a.road)}</p>` : "")}
      ${sec("Rules for skiers and boarders", (a.ski || []).length ? `<ul class="lf-list">${a.ski.map((x) => `<li>${esc(x)}</li>`).join("")}${a.uphill ? `<li>${esc(a.uphill)}</li>` : ""}</ul>` : "")}
      ${sec("Tickets", (a.tickets || []).length ? `<dl style="margin-top:0">${a.tickets.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join("")}</dl>${a.ticketNote ? `<p class="lf-sub" style="margin:6px 0 0">${esc(a.ticketNote)}</p>` : ""}` : "")}
      ${sec("Parking", a.parking ? `<p class="lf-p">${esc(a.parking)}</p>` : "")}
      ${sec("The gondola", `<dl style="margin-top:0">${rideRows.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join("")}</dl>`)}
      ${a.emergency ? `<p class="lf-ski no" style="margin-top:14px"><b>Emergency</b>${esc(a.emergency).replace("911", '<a href="tel:911">911</a>').replace(esc(a.phone || "#none#"), `<a href="tel:${esc((a.phone || "").replace(/\D/g, ""))}">${esc(a.phone || "")}</a>`)}</p>` : ""}
      ${sec("More from the gondola", (a.links || []).length ? `<ul class="lf-list">${a.links.map((x) => `<li>${linkA(x.u, x.t)}</li>`).join("")}</ul>` : "")}
      <p class="lf-foot">Facts from ${esc(r.name || "the operator")}'s own pages (checked ${esc(fmtDay(a.checked || today()))})${v && v.at && fromLive ? `, live status checked ${esc(ago(v.at))}` : ""}. Gondola line from OpenStreetMap.</p>`;
    dlg.querySelector(".lf-x").onclick = () => dlg.close();
    const go = (fn) => () => { dlg.close(); fn(); };
    // A route or line: its card, as when it's tapped on the map (the routes around the top load first).
    const openRoute = async (want) => {
      const S = window.tfSki; if (!S || !S.loadIn) return;
      const top = l.g[l.g.length - 1], rs = await S.loadIn(L.latLng(top[0], top[1]).toBounds(16000));
      const x = rs.find((y) => want(y) && y.lines);
      if (x) S.open(x, true);
    };
    dlg.querySelectorAll("[data-route]").forEach((b) => (b.onclick = go(() => openRoute((y) => y.id === b.dataset.route))));
    dlg.querySelectorAll("[data-cam]").forEach((b) => (b.onclick = go(() => window.tfWebcams && window.tfWebcams.open(b.dataset.cam))));
    dlg.querySelectorAll("[data-line]").forEach((b) => (b.onclick = go(() => openRoute((y) => norm(y.name) === norm(b.dataset.line)))));
    if (!dlg.open) dlg.showModal();
    draw();
    if ((!live[l.r] || Date.now() - live[l.r].at > EVERY) && r.live && !(Date.now() - (triedLive[l.r] || 0) < EVERY)) { triedLive[l.r] = Date.now(); poll(false, [l.r]); }   // the Lift status switch may be off: still read today's status
  }
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => { selected = null; draw(); });

  // ---------- a run's status on its card ----------
  // A ski run's card (winter.js) says if the run is open today when its resort's own report names it (alex 2026-11-10:
  // "there is no lift status?"): by the same name only (accents, "Le"/"La", I/II/III and dashes don't count), never a
  // guess. A run the report doesn't name still gets the resort's counts, and is closed when every run there is.
  const ROMAN = { i: "1", ii: "2", iii: "3", iv: "4", v: "5" };
  const runKey = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/['’`]/g, " ")
    .split(/[^a-z0-9]+/).filter(Boolean).map((w) => ROMAN[w] || w).filter((w, i) => !(i === 0 && /^(le|la|les|l|the)$/.test(w))).join(" ");
  const RUN_C = { open: "open", closed: "closed" };
  const SURF = { "Damée": "Groomed", "À bosse": "Moguls", "À bosses": "Moguls", "Neige naturelle": "Natural snow" };
  function nearResort(lat, lon) {
    let best = null, bd = 1e9;
    for (const [id, r] of Object.entries(resorts)) {
      if (!r.live || r.access) continue;
      const d = Math.hypot(lat - r.lat, (lon - r.lon) * Math.cos((lat * Math.PI) / 180));
      if (d < bd) { bd = d; best = id; }
    }
    return bd < 0.045 ? best : null;   // about 5 km
  }
  async function runCard(r) {
    if (!r || r.type !== "resort" || !r.lines || !r.lines[0]) return;
    await load();
    const p = r.lines[0][Math.floor(r.lines[0].length / 2)], id = nearResort(p[0], p[1]);
    if (!id) return;
    const tag = $("skRcTag");
    if (!tag || !document.getElementById("skDetail").contains(tag)) return;
    let el = $("lfRunSt");
    if (!el) { el = document.createElement("p"); el.id = "lfRunSt"; el.className = "sk-wbst"; ($("uhRunLead") || $("szWater") || tag).after(el); }
    const name = resorts[id].name;
    el.innerHTML = `<span>Today at ${esc(name)}</span> <b>…</b>`;
    if (!live[id] || Date.now() - live[id].at > EVERY) await poll(true, [id]);
    if (!el.isConnected) return;
    const v = live[id];
    if (!v || v.err || (!v.runs && !v.sum)) {
      el.innerHTML = `<span>Today at ${esc(name)}</span> <b>${v && v.err ? "Couldn't read the resort's report" : "No run status from the resort"}</b>`;
      return;
    }
    const k = runKey(r.name), x = k && (v.runs || []).find((y) => runKey(y.n) === k);
    const runs = (v.sum && v.sum.runs) || (v.runs ? [v.runs.filter((y) => y.s === "open").length, v.runs.length] : null);
    const s = x ? x.s : runs && runs[1] > 0 && runs[0] === 0 ? "closed" : "";
    // Skiing bug hunt 2026-12-10: the report's own time on the line, and a report that isn't today's (resort time) is
    // named with its date, never "Today" and never in the open/closed colours.
    const now1 = fresh(v, id) && !(v.noDate && staleAt(v, id)), when1 = v.noDate || !v.t ? "" : now1 ? fmtClock(Date.parse(v.t), id) : fmtD(Date.parse(v.t));
    el.className = `sk-wbst ${now1 ? RUN_C[s] || "" : ""}`;
    el.innerHTML = (now1 ? `<span>Today at ${esc(name)}</span> <b>${s === "open" ? "Run open" : s === "closed" ? "Run closed" : x ? esc(WORD[s] || "Status not given") : "This run isn't in the resort's report"}</b>`
      : `<span>${esc(name)}</span> <b>${s === "open" || s === "closed" || x ? lastRep(s === "open" ? "Run open" : s === "closed" ? "Run closed" : WORD[s] || "Status not given", Date.parse(v.t)).replace(/ <span>\([^<]*<\/span>$/, (m) => (v.noDate ? "" : m)) : "This run isn't in the resort's report"}</b>`)
      + `<small class="lf-runsub"><span>${esc([x && (SURF[x.g] || x.g), sumText(v)].filter(Boolean).join(" · "))}</span><br><span>${when1 ? `From the resort's own report of ${esc(when1)}, checked ${esc(ago(v.at))}:` : `From the resort's own report, checked ${esc(ago(v.at))}:`}</span> <a href="${esc(resorts[id].page || v.page || "#")}" target="_blank" rel="noopener">their page ↗</a></small>`;
  }
  window.addEventListener("tf:ski-select", (e) => { runCard(e.detail && e.detail.item).catch(() => {}); });

  let lastSki = isSki();
  new MutationObserver(() => { if (isSki() !== lastSki) { lastSki = isSki(); sync(); } }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(() => { if (!btn.isConnected) placeBtn(); }).observe($("layersMenu") || document.body, { childList: true, subtree: true });
  // More lifts from a loaded square (Japan: jp/w/ squares, scripts/build-japan.mjs), with their resorts (no live status).
  const add = (t) => load().then(() => {
    const have = new Set(lifts.map((l) => l.id));
    lifts.push(...(t.lifts || []).filter((l) => !have.has(l.id)));
    Object.assign(resorts, t.resorts || {});
    sync();
    window.dispatchEvent(new CustomEvent("tf:jp-lifts"));   // jp-resorts.js names the resorts on the map
  });
  window.tfLifts = { add, all: () => ({ lifts, resorts }), open: (name) => load().then(() => { const l = lifts.find((x) => x.n === name); if (l) open(l); }), poll: () => poll(true), refresh: (id) => poll(true, [id]), _l: (name) => lifts.find((x) => x.n === name) };
  sync();
})();
