// Ready-made loops for each riding area (alex, 2026-10-24: "ready-made loops for each area, with distance, climb and ride
// time", like other apps' ride plans). For a riding area (data/riding-areas.json), up to four loops built from its rated
// trails: an easy one (green and blue), a classic (blue and black, the longest and official trails first), a technical
// one (black and double black) and a big day (five trails). Each is a Pick trails plan (planner.js): opening it builds
// the real ride (the climbs on roads and climbing trails, each trail ridden its way, back to the start) with its exact
// distance, climb, ride time, GPX and Ride it. The list shows an estimate first: each trail's drop from the terrain
// tiles (as the planner reads them), climbed back up at about 7 %, timed like the planner (ride-stats.js).
// Distance and Time (alex, 2026-10-25) grow each loop to the length you want, keeping its level; ↻ Different loop
// starts it from another trail, and ✕ on a trail leaves it out of the area's loops (rebuilt around your length).
// alex (2026-10-26): "when proposing a loop. always start from a parking lot close to those trail. and dont include
// bikepark trail in it. bikepark trails are only accessible by the lifts": each loop starts and ends at the parking lot
// nearest its trails (tfParkingFor, index.html), and bike park trails (tfLiftOnly) are never in one.
// Used by Where to ride today (status.js: tfLoops.show(el, area)).
(() => {
  "use strict";
  if (!window.tfZoneTrails || !window.tfPlan) return;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const kmTo = (a, b) => Math.hypot((a[1] - b[1]) * 111.32 * Math.cos(a[0] * Math.PI / 180), (a[0] - b[0]) * 110.57);
  const lineM = (g) => { let s = 0; for (let i = 1; i < g.length; i++) s += kmTo(g[i - 1], g[i]) * 1000; return s; };
  const LV = { green: ["●", "#2f9e44", "Green"], blue: ["■", "#1c6fe0", "Blue"], black: ["◆", "#1b1b1b", "Black"], dbl: ["◆◆", "#d6202a", "Double black"], pro: ["▲", "#e8590c", "Pro line"] };
  const ROADISH = /\b(road|fsr|rd|highway|hwy|service|pipeline|powerline|power line|connector|access|climb|uphill|valley trail|greenway|rail trail)\b/i;
  const SAMPLES = 8;     // heights read along each trail
  const GRADE = 0.07;   // the climbs back up: about 7 % on average (forest roads and climbing trails)

  const css = document.createElement("style");
  css.textContent = `
.lp-list { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.lp-list li button.lp-open { width: 100%; text-align: left; font: inherit; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--panel); color: var(--fg); cursor: pointer; display: flex; flex-direction: column; gap: 2px; }
.lp-list b { font-size: .95rem; } .lp-list small { color: var(--muted); font-size: .8rem; }
.lp-lv { display: inline-block; font-weight: 800; margin-right: 3px; }
.lp-note { margin: 6px 0 0; color: var(--muted); font-size: .78rem; }
.lp-list li { border: 1px solid var(--line); border-radius: 10px; background: var(--panel); padding: 0 0 8px; }
.lp-list li button.lp-open { border: 0; background: none; padding: 8px 10px 4px; border-radius: 10px 10px 0 0; }
.lp-short { color: #b45309; }
.lp-lot { margin: 0; padding: 0 10px 4px; font-size: .82rem; color: var(--muted); } .lp-lot b { color: var(--fg); font-weight: 600; }
.lp-trails { display: flex; flex-wrap: wrap; gap: 5px; padding: 2px 10px 0; }
.lp-t { display: inline-flex; align-items: center; gap: 2px; font-size: .82rem; padding: 2px 2px 2px 8px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip, #fff); }
.lp-t button { flex: none; width: 30px; font: inherit; border: 0; background: none; color: var(--muted); cursor: pointer; min-width: 30px; min-height: 30px; padding: 0; font-size: .85rem; }
.lp-row { padding: 6px 10px 0; }
.lp-other, .lp-skip button, .lp-want button { font: inherit; font-size: .82rem; font-weight: 600; padding: 5px 10px; min-height: 32px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip, #fff); color: var(--fg); cursor: pointer; }
.lp-other:disabled { opacity: .5; cursor: default; }
.lp-want { margin: 8px 0 0; display: flex; flex-direction: column; gap: 6px; }
.lp-want p { margin: 0; display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.lp-want b { font-size: .8rem; min-width: 62px; }
.lp-want button[aria-pressed="true"] { background: var(--accent, #1c6fe0); border-color: var(--accent, #1c6fe0); color: var(--accent-fg, #fff); }
dialog.lp-dlg { border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--fg); padding: 16px; width: min(520px, calc(100vw - 24px)); max-height: calc(100dvh - 32px); overflow: auto; box-sizing: border-box; box-shadow: 0 10px 40px rgba(0,0,0,.3); font: inherit; }
dialog.lp-dlg::backdrop { background: rgba(0,0,0,.45); }
dialog.lp-dlg h2 { margin: 0; font-family: var(--font-display); font-size: 1.3rem; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
dialog.lp-dlg h2 button { font: inherit; border: 0; background: none; color: var(--muted); font-size: 1.2rem; cursor: pointer; padding: 2px 6px; min-width: 36px; min-height: 36px; }
.lp-from { margin: 4px 0 0; color: var(--muted); font-size: .85rem; }
.lp-areas { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 0; }
.lp-areas button { font: inherit; font-size: .85rem; font-weight: 600; padding: 6px 12px; min-height: 36px; border-radius: 999px; border: 1px solid var(--line); background: var(--chip, #fff); color: var(--fg); cursor: pointer; }
.lp-areas button small { color: var(--muted); font-weight: 500; }
.lp-areas button[aria-pressed="true"] { background: var(--accent, #1c6fe0); border-color: var(--accent, #1c6fe0); color: var(--accent-fg, #fff); }
.lp-areas button[aria-pressed="true"] small { color: inherit; opacity: .85; }
.lp-skip { margin: 8px 0 0; font-size: .8rem; color: var(--muted); display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }`;
  document.head.append(css);

  // The trails a loop can be made of: named, rated (not a pro line), 300 m or more, not a road, connector, climbing
  // trail or bike park trail (lift access only). A name can have pieces all around the area: the loop takes the ones joined to the longest piece, as a tap on
  // it in Pick trails would (pick, len: their ids and length).
  function candidates(area, trails, withLift) {
    const R = (area.r ? area.r / 1000 : 4) + 1;
    return trails.filter((t) => t.c && kmTo(t.c, area.c) <= R && t.lvl && t.lvl !== "pro" && t.m >= 300 && !ROADISH.test(t.name) && (withLift || !t.lift))
      .map((t) => { const g = t.id != null && window.tfPlan.groupOf ? window.tfPlan.groupOf(t.id, t.ids) : null; return { ...t, pick: g ? g.ids : t.ids, len: g ? g.m : lineM(t.geom) }; })
      .filter((t) => t.len >= 300
      && !(window.tfDir && t.tags && (window.tfDir.of(t.tags, t.geom, t.ids[0]) || {}).dir === "climb"))
      // Official and MTB-tagged trails first, then longer ones (riders' classics are usually both).
      .map((t) => ({ ...t, score: (t.off ? 2 : 0) + (t.cat === "mtb" ? 1 : 0) + Math.min(3, t.len / 1000) }))
      .sort((a, b) => b.score - a.score);
  }
  // How long you want to ride (alex, 2026-10-25: "tell how long distance and time you want the ride to be"), kept
  // between visits: km and hours, either or both (null: any). With both, a loop stops growing at the first one reached.
  const WANT_KEY = "tf:loopWant", SKIP_KEY = "tf:loopSkip", MAX_PICKS = 10;
  const KMS = [10, 15, 20, 30, 40, 60], HOURS = [1, 1.5, 2, 3, 4, 5];
  const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || "null"); localStorage.setItem(k, JSON.stringify(v)); } catch {} return null; };
  const want = Object.assign({ km: null, h: null }, store(WANT_KEY) || {});
  // Trails you don't want in a loop, per area (✕ on a trail): every loop of the area is rebuilt without them.
  const skipAll = store(SKIP_KEY) || {};
  const skipOf = (area) => new Set(skipAll[area.name] || []);
  const setSkip = (area, set) => { if (set.size) skipAll[area.name] = [...set]; else delete skipAll[area.name]; store(SKIP_KEY, skipAll); };

  // Each trail's drop from the terrain tiles, read once per area for the trails a loop can use (null when unknown).
  const dropsOf = new Map();
  async function withDrops(cand) {
    const need = cand.filter((t) => !dropsOf.has(t.ids[0]));
    if (need.length) {
      // SAMPLES points along each trail, not only its ends: a rolling trail climbs and drops on the way, which its two ends
      // alone counted as almost nothing (Fable MTB review 2026-12-04: a Lost Lake loop listed 40 m up, rode 199 m).
      const along = (g) => { const n = Math.min(SAMPLES, g.length); return Array.from({ length: n }, (_, k) => g[Math.round(k * (g.length - 1) / Math.max(1, n - 1))]); };
      const pts = need.map((t) => along(t.geom)), flat = pts.flat();
      const hs = window.tfPlan.heights ? await window.tfPlan.heights(flat).catch(() => flat.map(() => null)) : flat.map(() => null);
      let at = 0;
      need.forEach((t, i) => {
        const h = hs.slice(at, at += pts[i].length);
        if (h.some((x) => x == null)) { dropsOf.set(t.ids[0], null); return; }
        let up = 0, down = 0;
        for (let k = 1; k < h.length; k++) { const d = h[k] - h[k - 1]; if (d > 0) up += d; else down -= d; }
        dropsOf.set(t.ids[0], Math.max(up, down));
      });
    }
    cand.forEach((t) => { t.drop = dropsOf.get(t.ids[0]); });
  }
  // Distance, climb and time, estimated: each trail's drop, climbed back at GRADE (about 8 % of a trail's length when
  // the tiles didn't answer).
  // lot: the parking lot, ridden to the trails and back.
  // The rides between the trails: from each trail to the nearest end of one before it, as the crow flies x 1.4 (roads
  // and connectors wind).
  const endsOf = (t) => [t.geom[0], t.geom[t.geom.length - 1]];
  function linksM(set) {
    let m = 0;
    for (let i = 1; i < set.length; i++) {
      let d = Infinity;
      for (let j = 0; j < i; j++) for (const a of endsOf(set[i])) for (const b of endsOf(set[j])) d = Math.min(d, kmTo(a, b));
      m += d * 1400;
    }
    return m;
  }
  function estOf(set, lot) {
    const up = Math.round(set.reduce((s, t) => s + Math.max(20, t.drop != null ? t.drop : t.len * 0.08), 0) / 10) * 10;
    const m = set.reduce((s, t) => s + t.len, 0) + up / GRADE + linksM(set) + (lot ? 2 * lot.d : 0);
    const rs = window.tfRideStats, h = rs && rs.timeFor ? rs.timeFor(m, up).h : null;
    return { km: m / 1000, up, h, time: h != null && rs.fmtHours ? rs.fmtHours(h) : null, known: set.some((t) => t.drop != null) };
  }
  // How far a loop is from what you asked: 1 = right on, below 1 = short, above = long (the first limit reached).
  const fill = (e) => Math.max(want.km ? e.km / want.km : 0, want.h && e.h != null ? e.h / want.h : 0);
  const hasWant = () => !!(want.km || (want.h && window.tfRideStats));

  // Grows a loop from a first trail: the nearest trail of the level to any already in it (within spread km), until
  // it's as long as you asked, stopping where adding one more would be further off than leaving it out.
  function grow(first, pool, K) {
    const set = [first], names = new Set([first.name]);
    const near = (t) => Math.min(...set.map((s) => kmTo(s.c, t.c)));
    if (!hasWant()) {
      for (const t of pool) { if (set.length >= K.n) break; if (!names.has(t.name) && kmTo(t.c, first.c) <= K.spread) { set.push(t); names.add(t.name); } }
      return set.length >= Math.min(2, K.n) ? set : null;
    }
    while (set.length < MAX_PICKS) {
      const f = fill(estOf(set));
      if (f >= 1) break;
      let best = null, bd = Infinity;
      for (const t of pool) { if (names.has(t.name)) continue; const d = near(t); if (d <= K.spread && d - t.score * 0.15 < bd) { bd = d - t.score * 0.15; best = t; } }
      if (!best) break;
      const f2 = fill(estOf([...set, best]));
      if (f2 - 1 > 1 - f && set.length >= 2) break;
      set.push(best); names.add(best.name);
    }
    return set.length >= 2 ? set : null;
  }
  const sigOf = (set) => set.map((t) => t.name).sort().join("|");
  // The loops at one level, best first; each "Different loop" moves on to the next one (another first trail).
  function options(cand, K) {
    // No length asked: no single trail longer than 40 % of the kind's usual length (a 17 km trail is a Big day), unless
    // that leaves the kind with no loop at all.
    const all = cand.filter(K.keep), short = hasWant() || !K.aim ? all : all.filter((t) => !(t.len > K.aim * 400));
    const got = short === all ? [] : grown(short, K);
    return got.length ? got : grown(all, K);
  }
  function grown(pool, K) {
    const out = [], seen = new Set();
    for (const first of pool.slice(0, 12)) {
      const set = grow(first, pool, K);
      if (!set) continue;
      const sig = sigOf(set);
      if (!seen.has(sig)) { seen.add(sig); out.push(set); }
      if (out.length >= 6) break;
    }
    return out;
  }
  const KINDS = [
    { k: "easy", name: "Easy loop", keep: (t) => t.lvl === "green" || t.lvl === "blue", n: 2, spread: 2, aim: 12 },
    { k: "classic", name: "Classic loop", keep: (t) => t.lvl === "blue" || t.lvl === "black", n: 3, spread: 2.5, aim: 20 },
    { k: "tech", name: "Technical loop", keep: (t) => t.lvl === "black" || t.lvl === "dbl", n: 3, spread: 2.5, aim: 20 },
    { k: "big", name: "Big day", keep: (t) => t.lvl !== "dbl", n: 5, spread: 4 },
  ];
  // Where a loop starts and ends: the parking lot nearest its trails, within 3 km, else 8 km (null: none mapped).
  const lots = new Map();
  function lotFor(set) {
    const k = sigOf(set);
    if (!lots.has(k)) {
      const lines = set.map((t) => t.geom), find = window.tfParkingFor;
      // A lot with no name on the map is named after the loop trail it's at.
      const named = (o) => {
        if (!o || o.name !== "Parking lot") return o;
        const at = set.map((t) => ({ t, d: Math.min(...t.geom.map((q) => kmTo(q, o.ll))) })).sort((a, b) => a.d - b.d)[0];
        // "by" only for a lot within 1 km of that trail. Past that (the 8 km search: Mount Elphinstone's lot is 4.5 km
        // from its nearest loop trail) the name says how far it is, an estimate (MTB bug hunt pass 5, 2026-12-18, C6).
        return at.d > 1 ? { ...o, far: true, name: `Parking lot about ${fmtM(at.d * 1000)} from ${at.t.name}` } : { ...o, name: `Parking lot by ${at.t.name}` };
      };
      // No lot found is not kept: it can be a failed download, read again next time (MTB bug hunt 2026-12-15, M10).
      const p = !find ? Promise.resolve(null) : find(lines, 3000).then((o) => o || find(lines, 8000)).then(named).catch(() => null);
      const q = p.then((o) => { if (!o && lots.get(k) === q) lots.delete(k); return o; });
      lots.set(k, q);
    }
    return lots.get(k);
  }
  // The area's loops: one per level (the Big day becomes a Mixed loop once you set a length). shift[k] is how many
  // times you asked for a different one at that level.
  // Trails not to suggest today (MTB review 2026-12-09, A1: Westside's Technical loop and Big day used Lord of the
  // Squirrels, closed for the winter, and Lost Lake's long loops ran over snowed trails): a closure in force now, as the
  // trail's card leads with (closures.js closedNow), or likely under snow (5 cm or more at its middle, the estimate Where
  // to ride today counts). The list never waits for snow readings: without them it shows at once and is drawn again
  // when they come (2-second rule).
  // Map of name -> "closed" reason or "snow".
  // A riding area that is mostly a bike park: named one, or most of its rated trails (300 m or more, not pro lines)
  // within 2 km of its middle are lift-only. Shared with Where to ride today (status.js), which then shows no Loops
  // button (MTB review 2026-12-09, B2), so the two always agree.
  function parkOf(area, list) {
    const core = list.filter((t) => t.c && kmTo(t.c, area.c) <= 2 && t.lvl && t.lvl !== "pro" && (t.len || t.m || 0) >= 300);
    return /\bbike ?park\b/i.test(area.name) || (core.length > 0 && core.filter((t) => t.lift).length * 2 > core.length);
  }
  const todayCache = new Map();
  // day ("YYYY-MM-DD", from Ask: "a loop tomorrow"): the snow estimated for that day, not now (alex's recording
  // 2027-01-01: asked for tomorrow, the answer spoke of snow "now" and "today"). Snow keeps a trail out from 15 cm
  // (alex 2027-01-01: "when there is 15cm or more on the ground we can't ride"); it was 5 cm.
  const dayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const later = (day) => !!day && day > dayStr();
  const dayWord = (day) => { if (!later(day)) return "now"; const t = new Date(); t.setDate(t.getDate() + 1); return day === dayStr(t) ? "tomorrow" : `on ${new Date(day + "T12:00").toLocaleDateString("en-CA", { weekday: "long" })}`; };
  async function notToday(list, day) {
    const out = new Map();
    if (!list.length) return out;
    const C = window.tfClosures && window.tfClosures.closedNow ? window.tfClosures.closedNow : null;
    // Snow: what answers in 0.4 s (cells already read); later, the list is drawn again once it comes (show: late).
    // A day the snow forecast doesn't reach (or a spot with no reading that day) keeps the snow on the ground now.
    const nowAll = () => (window.tfSnowAt ? window.tfSnowAt(list.map((t) => t.c)).catch(() => null) : Promise.resolve(null));
    let when = null;   // the day the snow was read for; null: now
    const snowAll = later(day) && window.tfLoamDay ? window.tfLoamDay(list.map((t) => t.c), day).then((r) => r.map((x) => (x ? x.snow : null))).catch(() => null)
      .then(async (d) => { if (d && d.some((v) => v != null)) when = day; if (d && d.every((v) => v != null)) return d; const n = await nowAll(); return d && n ? d.map((v, i) => (v != null ? v : n[i])) : d || n; })
      : nowAll();
    const snowP = Promise.race([snowAll, new Promise((ok) => setTimeout(() => ok(null), 400))]);
    // The park reports file gets 0.6 s the first time (the map tags and the RMOW rule need no file; Where to ride today
    // has usually read it already).
    const [closed, snow] = await Promise.all([C ? Promise.all(list.map((t) => C(t, 600).catch(() => null))) : list.map(() => null), snowP]);
    const cm = window.tfSnowRideCm || 15, some = window.tfSnowCm || 5;
    const thin = new Set();
    const asOf = window.tfSnowAsOf ? window.tfSnowAsOf(list.map((t) => t.c)) : [];
    let at = Date.now();   // the oldest reading used: one from the ready-made file or kept on the phone has its own time
    const src = snow && window.tfSnowSrcAt ? window.tfSnowSrcAt(list.map((t) => t.c)) : null, srcs = new Set();
    list.forEach((t, i) => { if (closed[i]) out.set(t.name, closed[i]); else if (snow && snow[i] != null && snow[i] >= cm) { out.set(t.name, "snow"); srcs.add(src ? src[i] : "om"); if (asOf[i]) at = Math.min(at, asOf[i]); } else if (snow && snow[i] != null && snow[i] >= some) thin.add(t.name); });
    out.thin = thin;   // trails kept that likely have some snow, under the limit
    out.when = when;
    // Where the snow figure comes from and when it was read (MTB bug hunt L9, rule 9), as Where to ride today names it.
    if (srcs.size) out.snowBy = { src: !srcs.has("om") ? (!srcs.has("st") ? "Environment Canada snow analysis" : srcs.has("ec") ? "Environment Canada snow analysis and stations" : "Environment Canada snow station nearby") : srcs.has("ec") || srcs.has("st") ? "Environment Canada snow analysis and Open-Meteo snow depth" : "Open-Meteo snow depth", at };
    out.full = !!snow;   // false: snow not read in time, so this isn't kept for the next rebuild
    if (!snow) out.late = snowAll.then((v) => !!v);   // true once the snow readings are in: build again
    return out;
  }
  let areasP = null;
  const areasList = () => areasP || (areasP = fetch("data/riding-areas.json").then((r) => r.json()).then((f) => f.areas || f || []).catch(() => { areasP = null; return []; }));
  async function build(area, shift = {}, day) {
    // No trail at all for the area's zone: its trail file did not download (a zone with a riding area always has some).
    const trails = (await window.tfZoneTrails(area.zone).catch(() => null)) || [], failed = !trails.length;
    const skip = skipOf(area);
    // A riding area that is mostly a bike park (Whistler Bike Park) gets no loop: its trails are lift access only.
    // (named one, or most rated trails within 2 km of its middle are bike park trails).
    // Only the area's own trails: those nearer its middle than any other riding area's, as Where to ride today counts
    // them (status.js). Lost Lake's Classic was Rainbow-side trails and Smoke Bluffs got Diamond Head's (Fable MTB review
    // 2026-12-04). An area left with too few keeps the trails around it.
    const others = (await areasList()).filter((a) => a.name !== area.name && a.zone === area.zone && Array.isArray(a.c));
    const near = candidates(area, trails, true), mine = near.filter((t) => !others.some((a) => kmTo(t.c, a.c) < kmTo(t.c, area.c)));
    const all = mine.filter((t) => !t.lift).length >= 6 ? mine : near;
    const park = parkOf(area, near);
    const pick = (list) => (park ? [] : list.filter((t) => !t.lift && !skip.has(t.name)).slice(0, 80));
    const cand0 = pick(all), wide0 = all === near ? cand0 : pick(near);
    // Read once per area for 10 minutes: "Different loop", ✕ and the length chips rebuild without asking again.
    const ck = `${area.name}|${area.zone}|${later(day) ? day : ""}`, hit = todayCache.get(ck), list = [...new Set([...cand0, ...wide0])];
    const fresh = hit && Date.now() - hit.at < 6e5 && list.every((t) => hit.names.has(t.name));
    const offToday = fresh ? hit.m : await notToday(list, day);
    if (!fresh && offToday.full) todayCache.set(ck, { at: Date.now(), m: offToday, names: new Set(list.map((t) => t.name)) });
    const cand = cand0.filter((t) => !offToday.has(t.name)), wide = wide0 === cand0 ? cand : wide0.filter((t) => !offToday.has(t.name));
    await withDrops(wide === cand ? cand : [...new Set([...cand, ...wide])]);
    const seen = new Set(), out = [];
    for (const K of KINDS) {
      let opts = options(cand, K).filter((s) => !seen.has(sigOf(s)));
      // A length asked that the area's own trails can't reach (all well short): the trails around it too.
      if (hasWant() && wide !== cand) {
        const lotsO = await Promise.all(opts.map(lotFor));
        if (!opts.length || opts.every((set, j) => fill(estOf(set, lotsO[j])) < 0.6)) opts = options(wide, K).filter((s) => !seen.has(sigOf(s)));
      }
      if (!opts.length) continue;
      // With a length asked, the closest first, counting the ride from the parking lot and back (alex 2026-12-01: a 1 h
      // Technical loop at Westside came out near 3 h while a closer one was further down the list).
      if (hasWant()) {
        const lotsK = await Promise.all(opts.map(lotFor));
        const off = opts.map((set, j) => Math.abs(Math.log(Math.max(0.01, fill(estOf(set, lotsK[j]))))));
        opts = opts.map((set, j) => [set, off[j]]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
      } else if (K.aim && opts.length > 1) {
        // No length asked: the loop nearest the kind's usual length first (MTB review 2026-12-09, B6: Lost Lake's Classic
        // and Technical loops came out 42-51 km with a long trail in them). Big day stays as big as it grows.
        const off = opts.map((set) => Math.abs(Math.log(Math.max(0.01, estOf(set).km / K.aim))));   // trails only: no parking lookups
        opts = opts.map((set, j) => [set, off[j]]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
      }
      const i = (shift[K.k] || 0) % opts.length, set = opts[i];
      seen.add(sigOf(set));
      out.push({ ...K, name: K.k === "big" && hasWant() ? "Mixed loop" : K.name, trails: set, alt: opts.length, at: i });
    }
    await Promise.all(out.map(async (l) => { l.lot = await lotFor(l.trails); l.est = estOf(l.trails, l.lot); }));
    out.lift = park;
    out.off = Object.assign(new Map([...offToday].filter(([n]) => cand0.some((t) => t.name === n))), { snowBy: offToday.snowBy || null, when: offToday.when || null,
      thin: cand0.filter((t) => offToday.thin && offToday.thin.has(t.name)).length });   // the area's own trails only, as the left-out list   // the area's own trails left out today
    out.own = cand0.length;
    out.failed = failed;
    out.late = offToday.late || null;
    return out;
  }
  // Kept for other callers: the estimate of a loop built here.
  async function estimate(loop) { await withDrops(loop.trails); const e = estOf(loop.trails, loop.lot); return e.known ? e : null; }
  function entryOf(area, loop) {
    const pts = loop.trails.flatMap((t) => t.geom).concat(loop.lot ? [loop.lot.ll] : []), lat = pts.map((p) => p[0]), lon = pts.map((p) => p[1]);
    return { name: `${area.name}: ${loop.name}`, mode: "pick", how: "pedal",
      box: [Math.min(...lat), Math.min(...lon), Math.max(...lat), Math.max(...lon)].map((x) => +x.toFixed(5)),
      pick: { picks: loop.trails.map((t) => ({ name: t.name, ids: t.pick, pedal: false })), start: loop.lot ? loop.lot.ll : null, startName: loop.lot ? loop.lot.name : null, back: true, order: "auto", homePedal: false } };
  }
  const lvl = (k) => (LV[k] ? `<span class="lp-lv" style="color:${LV[k][1]}" title="${LV[k][2]}">${LV[k][0]}</span>` : "");
  const fmtM = (m) => (window.tfUnits && window.tfUnits.imp() ? window.tfUnits.dist(m) : (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`));
  const hrs = (h) => (h % 1 ? `${Math.floor(h)} h 30` : `${h} h`);
  const chips = (kind, vals, cur, fmt) => `<button type="button" data-${kind}="" aria-pressed="${cur == null}">Any</button>` +
    vals.map((v) => `<button type="button" data-${kind}="${v}" aria-pressed="${cur === v}">${fmt(v)}</button>`).join("");

  // "← Loops" on the planner: the dialog the list sits in opens again as it was left (same area, chips and scroll).
  function backTo(b) {
    const dlg = b.closest("dialog");
    if (!dlg) return null;
    const kept = [];
    for (let x = b.parentElement; x; x = x.parentElement) if (x.scrollTop) kept.push([x, x.scrollTop]);
    return () => {
      if (!dlg.open) { try { dlg.showModal(); } catch { dlg.setAttribute("open", ""); } }
      kept.forEach(([x, top]) => { x.scrollTop = top; });
    };
  }
  // Fills el with the area's loops. onOpen runs before the planner opens (status.js closes its dialog).
  // kinds: only these loops ("easy", "classic", "tech", "big"), as Ask passes for a level asked (Fable MTB review
  // 2026-12-04: under a Green chip it listed Technical loops too).
  async function show(el, area, onOpen, kinds, day) {
    const shift = {};
    // The count lives on el, not in this call (MTB bug hunt M8): tapping a second area while the first is still building
    // must not let the first area's loops land in the box.
    const draw = async () => {
      const my = el.lpGen = (el.lpGen || 0) + 1;
      const box = el.querySelector(".lp-loops") || el;
      box.innerHTML = `<p class="lp-note">Building loops…</p>`;
      const all = await build(area, shift, day);
      if (my !== el.lpGen) return;
      const only = Array.isArray(kinds) && kinds.length && !all.lift ? all.filter((l) => kinds.includes(l.k)) : [];
      const loops = only.length ? Object.assign(only, { lift: all.lift }) : all;
      const skip = skipOf(area), wantEl = el.querySelector(".lp-want");
      if (wantEl) wantEl.hidden = !!loops.lift || !loops.length;   // no length to pick in a bike park, or with no loop to fit it (alex's recording 2027-01-01: two rows of buttons above "no loop is suggested")
      // Left out today (A1): the closed ones by name with the reason, the snowed ones counted.
      const offs = loops.off || all.off || new Map(), shut = [...offs].filter(([, r]) => r !== "snow"), snowN = [...offs.values()].filter((r) => r === "snow").length;
      const byWhy = new Map(); shut.forEach(([n, r]) => byWhy.set(r, [...(byWhy.get(r) || []), n]));
      const today = loops.lift || (!offs.size && !offs.thin) ? "" : `${[...byWhy].map(([r, ns]) => `<p class="lp-note">Left out, ${esc(r)}: ${ns.slice(0, 5).map(esc).join(", ")}${ns.length > 5 ? ` and ${ns.length - 5} more` : ""}.</p>`).join("")}${snowN ? `<p class="lp-note">Left out: ${snowN} trail${snowN > 1 ? "s" : ""} with likely too much snow to ride ${dayWord(offs.when)} (${window.tfSnowRideCm || 15} cm or more, estimate${offs.snowBy ? `, ${esc(offs.snowBy.src)}, read at ${esc(window.tfAsOf ? window.tfAsOf(offs.snowBy.at) : "")}` : ""}).</p>` : ""}${offs.thin ? `<p class="lp-note">${offs.thin} trail${offs.thin > 1 ? "s" : ""} kept likely ${offs.thin > 1 ? "have" : "has"} ${window.tfSnowCm || 5} to ${(window.tfSnowRideCm || 15) - 1} cm of snow ${dayWord(offs.when)} (estimate).</p>` : ""}`;
      const skipped = skip.size ? `<p class="lp-skip">Left out: ${[...skip].map((n) => `<button type="button" data-back="${esc(n)}" title="Put it back in the loops">${esc(n)} ↺</button>`).join(" ")}</p>` : "";
      // Snow readings that come after the list is drawn: drawn again with them (a failed read draws nothing more).
      if (all.late) all.late.then((ok) => { if (ok && my === el.lpGen) draw(); });
      if (!loops.length) { box.innerHTML = `<p class="lp-note">${loops.lift ? `${esc(area.name)} is a bike park: its trails are only reached by the lifts, so no pedal loop here.` : all.failed ? "Couldn't load the trails. Try again with signal."
        // (Only when some trails were left out today: with none rated, or the file not loaded, 0 >= 0 said "most are closed
        // or likely under snow" at Britannia Beach in any season. MTB bug hunt pass 5, 2026-12-18, C4.)
        : offs.size && offs.size * 2 >= (loops.own || all.own || 0) ? `Most rated trails around ${esc(area.name)} are closed or likely have too much snow to ride ${dayWord(offs.when)} (estimate), so no loop is suggested.` : `Not enough rated trails mapped around ${esc(area.name)} to build a loop${skip.size ? " without the ones you left out" : ""}.`}</p>${today}${skipped}`; wire(box, loops); return; }
      box.innerHTML = `<ol class="lp-list">${loops.map((l, i) => {
        const e = l.est, short = hasWant() && fill(e) < 0.8, long = hasWant() && fill(e) > 1.25;
        return `<li><button type="button" class="lp-open" data-l="${i}"><b>🔁 ${esc(l.name)}</b>
        <small class="lp-est">${e.known ? "About" : "Roughly"} ${e.km.toFixed(e.km < 10 ? 1 : 0)} km · ↑ ${e.up} m${e.time ? ` · ${e.time}` : ""}${short ? ` · <span class="lp-short">shorter than you asked: no more trails of this level close by</span>` : long ? ` · <span class="lp-short">longer than you asked: no closer loop of this level here</span>` : ""}</small></button>
        <p class="lp-lot">${l.lot ? `🅿 Start and finish: <b>${esc(l.lot.name)}</b>${l.lot.d > 150 && !l.lot.far ? ` · ${fmtM(l.lot.d)} from the trails` : ""}` : "🅿 No parking lot mapped near these trails: starts at their lowest end"}</p>
        <div class="lp-trails">${l.trails.map((t) => `<span class="lp-t">${lvl(t.lvl)}${esc(t.name)}<button type="button" data-skip="${esc(t.name)}" aria-label="Leave out ${esc(t.name)}" title="Leave this trail out: the loops are rebuilt without it">✕</button></span>`).join("")}</div>
        <div class="lp-row"><button type="button" class="lp-other" data-other="${l.k}"${l.alt < 2 ? ` disabled title="No other ${esc(l.name.toLowerCase())} here"` : ""}>↻ Different loop${l.alt > 1 ? ` <small>${l.at + 1} of ${l.alt}</small>` : ""}</button></div></li>`;
      }).join("")}</ol>${today}${skipped}
      <p class="lp-note">Estimates. Each loop starts and ends at the public parking lot (or trailhead) nearest its trails on the map, so check the signs there, and leaves out bike park trails (lift access only). ✕ leaves a trail out and rebuilds the loop around your length. Tap a loop to plan it: the climbs, the order, its distance and climb (also estimates), GPX and ▶ Ride it; ← Loops on it brings you back here.</p>`;
      wire(box, loops);
    };
    const wire = (box, loops) => {
      box.querySelectorAll("[data-l]").forEach((b) => b.addEventListener("click", () => {
        const back = backTo(b);
        if (onOpen) onOpen();
        window.tfPlan.openRoute(entryOf(area, loops[+b.dataset.l]), false, back);
      }));
      box.querySelectorAll("[data-other]").forEach((b) => b.addEventListener("click", () => { shift[b.dataset.other] = (shift[b.dataset.other] || 0) + 1; draw(); }));
      box.querySelectorAll("[data-skip]").forEach((b) => b.addEventListener("click", () => { const s = skipOf(area); s.add(b.dataset.skip); setSkip(area, s); draw(); }));
      box.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => { const s = skipOf(area); s.delete(b.dataset.back); setSkip(area, s); draw(); }));
    };
    const head = () => `<div class="lp-want"><p><b>Distance</b>${chips("km", KMS, want.km, (v) => `${v} km`)}</p>
      ${window.tfRideStats ? `<p><b>Time</b>${chips("h", HOURS, want.h, hrs)}</p>` : ""}</div><div class="lp-loops"></div>`;
    el.innerHTML = head();
    el.querySelector(".lp-want").addEventListener("click", (ev) => {
      const b = ev.target.closest("button");
      if (!b) return;
      const k = "km" in b.dataset ? "km" : "h" in b.dataset ? "h" : null;
      if (!k) return;
      want[k] = b.dataset[k] === "" ? null : +b.dataset[k];
      store(WANT_KEY, want);
      b.parentNode.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      Object.keys(shift).forEach((x) => delete shift[x]);
      draw();
    });
    draw();
  }
  // Ask in plain words (ask.js): "a 2-hour loop" sets the same length as the Distance and Time chips.
  const setWant = (o) => { want.km = o.km || null; want.h = o.h || null; store(WANT_KEY, want); };
  // Suggested loops from the Ride page (alex picked "Yes, add it" 2026-12-09, MTB review U3: loops were only inside
  // Trails > Where to ride today > an area > Loops). The riding areas nearest you (the dot on the map, else the middle
  // of the map: no location prompt, so it opens at once), nearest first; the first one's loops show straight away.
  const NEAR_KM = 40, NEAR_MAX = 5;
  let dlg = null, nearGen = 0;
  async function near() {
    const my = ++nearGen;   // a second tap while the first still loads: only the newest draws
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "lp-dlg";
      dlg.setAttribute("aria-labelledby", "lpDlgH");
      dlg.innerHTML = `<h2 id="lpDlgH">Suggested loops <button type="button" data-x aria-label="Close">✕</button></h2><p class="lp-from"></p><div class="lp-areas"></div><div class="lp-box"></div>`;
      document.body.append(dlg);
      dlg.querySelector("[data-x]").addEventListener("click", () => dlg.close());
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    }
    if (!dlg.open) { try { dlg.showModal(); } catch { dlg.setAttribute("open", ""); } }
    const T = window.tfToday, you = T && T.you ? T.you() : null, mid = T && T.center ? T.center() : window.tfLeaflet ? window.tfLeaflet.getCenter() : null;
    const from = you || mid, box = dlg.querySelector(".lp-box"), row = dlg.querySelector(".lp-areas");
    dlg.querySelector(".lp-from").textContent = you ? `Riding areas nearest you, within ${NEAR_KM} km.` : `Riding areas nearest the middle of the map (location not shared), within ${NEAR_KM} km.`;
    row.innerHTML = ""; box.innerHTML = `<p class="lp-note">Loading…</p>`;
    if (!from) { box.innerHTML = `<p class="lp-note">Couldn't tell where you are. Move the map to a riding town and try again.</p>`; return; }
    const c = [from.lat, from.lng];
    const list = await areasList();
    if (my !== nearGen) return;
    if (!list.length) { box.innerHTML = `<p class="lp-note">Couldn't load the riding areas. Try again with signal.</p>`; return; }
    const areas = list.filter((a) => Array.isArray(a.c) && !/\bbike ?park\b/i.test(a.name)).map((a) => ({ ...a, km: kmTo(a.c, c) }))
      .filter((a) => a.km <= NEAR_KM).sort((x, y) => x.km - y.km).slice(0, NEAR_MAX);
    if (!areas.length) { box.innerHTML = `<p class="lp-note">No riding areas within ${NEAR_KM} km. Move the map to a riding town and try again.</p>`; return; }
    row.innerHTML = areas.map((a, i) => `<button type="button" data-a="${i}" aria-pressed="${i === 0}">${esc(a.name)} <small>${Math.round(a.km)} km</small></button>`).join("");
    const pick = (i) => {
      row.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.a === i)));
      show(box, areas[i], () => dlg.close());
    };
    row.onclick = (e) => { const b = e.target.closest("button[data-a]"); if (b) pick(+b.dataset.a); };
    pick(0);
  }
  window.tfLoops = { build, show, near, estimate, entryOf, setWant, parkOf, want: () => ({ ...want }) };
})();
